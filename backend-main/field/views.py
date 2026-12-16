import logging

from django.db import IntegrityError, transaction
from django.utils.dateparse import parse_date, parse_datetime
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.drf_permissions import ModulePermission

from .filters import FieldFilter
from .models import Field, FieldSensor, FieldSensorReading
from .serializers import (
    FieldSerializerRead, FieldSerializerWrite,
    FieldSensorSerializer, FieldSensorWriteSerializer,
    FieldSensorReadingSerializer, FieldSensorReadingCreateSerializer,
)

logger = logging.getLogger(__name__)


def latest_readings(sensor_ids, at=None) -> dict:
    ids = list(sensor_ids)
    if not ids:
        return {}
    qs = FieldSensorReading.objects.filter(sensor_id__in=ids)
    if at is not None:
        qs = qs.filter(measured_at__lte=at)
    out = {}
    for reading in qs.order_by("sensor_id", "-measured_at", "-id"):
        if reading.sensor_id not in out:
            out[reading.sensor_id] = reading
        if len(out) == len(set(ids)):
            break
    return out


def latest_metrics(sensor_ids, at=None) -> dict:
    ids = list(sensor_ids)
    out = {sid: {"temperature": None, "humidity": None} for sid in ids}
    if not ids:
        return out
    for metric in ("temperature", "humidity"):
        qs = FieldSensorReading.objects.filter(sensor_id__in=ids, **{f"{metric}__isnull": False})
        if at is not None:
            qs = qs.filter(measured_at__lte=at)
        seen = set()
        for reading in qs.order_by("sensor_id", "-measured_at", "-id"):
            if reading.sensor_id in seen:
                continue
            seen.add(reading.sensor_id)
            out[reading.sensor_id][metric] = {
                "value": getattr(reading, metric),
                "measured_at": reading.measured_at,
                "source": reading.source,
            }
            if len(seen) == len(set(ids)):
                break
    return out


def sensor_context(sensors, at=None) -> dict:
    ids = [s.id for s in sensors]
    return {"latest": latest_readings(ids, at), "metrics": latest_metrics(ids, at)}


def _parse_dt(raw, name, end_of_day=False):
    if raw is None:
        return None
    value = parse_datetime(raw)
    if value is None:
        day = parse_date(raw)
        if day is None:
            raise ValidationError({name: "Invalid date or datetime (ISO 8601)."})
        value = timezone.datetime.combine(day, timezone.datetime.max.time() if end_of_day else timezone.datetime.min.time())
    return timezone.make_aware(value) if timezone.is_naive(value) else value


def _fetch_weather_after_commit(sensor_id):
    def run():
        try:
            from integration.tasks import fetch_weather_for_sensor
            fetch_weather_for_sensor.delay(sensor_id)
        except Exception:
            logger.exception("Could not enqueue weather fetch for sensor %s", sensor_id)

    transaction.on_commit(run)


class FieldViewSet(viewsets.ModelViewSet):
    queryset = Field.objects.all().order_by("id")
    filter_backends = [DjangoFilterBackend]
    filterset_class = FieldFilter
    module_key = "fields"
    permission_classes = [IsAuthenticated, ModulePermission]

    def get_serializer_class(self):
        if self.action in ("list", "retrieve"):
            return FieldSerializerRead
        return FieldSerializerWrite

    def _write_then_read(self, request, instance=None, partial=False, status_code=200):
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        obj = serializer.save()

        return Response(
            FieldSerializerRead(obj, context=self.get_serializer_context()).data,
            status=status_code
        )

    def create(self, request, *args, **kwargs):
        return self._write_then_read(request, instance=None, partial=False, status_code=201)

    def update(self, request, *args, **kwargs):
        return self._write_then_read(request, instance=self.get_object(), partial=False)

    def partial_update(self, request, *args, **kwargs):
        return self._write_then_read(request, instance=self.get_object(), partial=True)

    @extend_schema(
        methods=["GET"], tags=["field-sensor"], responses=FieldSensorSerializer(many=True),
        summary="Датчики поля с последним значением",
    )
    @extend_schema(
        methods=["POST"], tags=["field-sensor"], request=FieldSensorWriteSerializer, responses={201: FieldSensorSerializer},
        summary="Добавить датчик",
    )
    @action(detail=True, methods=["get", "post"], url_path="sensors", filter_backends=[], pagination_class=None)
    def sensors(self, request, pk=None):
        field = self.get_object()
        if request.method == "GET":
            sensors = list(field.sensors.all())
            return Response(FieldSensorSerializer(sensors, many=True, context=sensor_context(sensors)).data)

        serializer = FieldSensorWriteSerializer(data=request.data, context={"field": field})
        serializer.is_valid(raise_exception=True)
        values = {k: serializer.validated_data.pop(k, None) for k in ("temperature", "humidity")}
        with transaction.atomic():
            sensor = serializer.save(field=field)
            if values["temperature"] is not None or values["humidity"] is not None:
                FieldSensorReading.objects.create(
                    sensor=sensor, measured_at=timezone.now(), source=FieldSensorReading.Source.MANUAL, **values
                )
            if sensor.value_source == FieldSensor.ValueSource.WEATHER:
                _fetch_weather_after_commit(sensor.id)
        return Response(
            FieldSensorSerializer(sensor, context=sensor_context([sensor])).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(
        tags=["field-sensor"], responses=FieldSensorSerializer(many=True),
        parameters=[
            OpenApiParameter("at", OpenApiTypes.DATETIME, description="Значения не позже этого момента (ISO 8601)"),
            OpenApiParameter("include_inactive", OpenApiTypes.BOOL, description="Добавить неактивные датчики"),
        ],
        summary="Последние значения всех датчиков поля",
    )
    @action(detail=True, methods=["get"], url_path="sensors/latest", filter_backends=[], pagination_class=None)
    def sensors_latest(self, request, pk=None):
        field = self.get_object()
        at = _parse_dt(request.query_params.get("at"), "at")
        sensors = field.sensors.all()
        if request.query_params.get("include_inactive") not in ("1", "true", "True"):
            sensors = sensors.filter(is_active=True)
        sensors = list(sensors)
        return Response(FieldSensorSerializer(sensors, many=True, context=sensor_context(sensors, at)).data)


class FieldSensorViewSet(
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    queryset = FieldSensor.objects.select_related("field").order_by("id")
    filter_backends = []
    module_key = "fields"
    permission_classes = [IsAuthenticated, ModulePermission]

    def get_serializer_class(self):
        if self.action in ("update", "partial_update"):
            return FieldSensorWriteSerializer
        return FieldSensorSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action == "retrieve" and str(self.kwargs.get("pk", "")).isdigit():
            context.update(sensor_context([FieldSensor(id=int(self.kwargs["pk"]))]))
        return context

    @extend_schema(tags=["field-sensor"], request=FieldSensorWriteSerializer, responses=FieldSensorSerializer)
    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        sensor = self.get_object()
        before = (sensor.lat, sensor.lon, sensor.value_source)
        serializer = FieldSensorWriteSerializer(sensor, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            sensor = serializer.save()
            moved_or_switched = (sensor.lat, sensor.lon, sensor.value_source) != before
            if sensor.value_source == FieldSensor.ValueSource.WEATHER and moved_or_switched:
                _fetch_weather_after_commit(sensor.id)
        return Response(FieldSensorSerializer(sensor, context=sensor_context([sensor])).data)

    @extend_schema(
        methods=["GET"], tags=["field-sensor"], responses=FieldSensorReadingSerializer(many=True),
        parameters=[
            OpenApiParameter("from", OpenApiTypes.DATETIME, description="С момента (ISO 8601 или дата)"),
            OpenApiParameter("to", OpenApiTypes.DATETIME, description="По момент включительно (ISO 8601 или дата)"),
        ],
    )
    @extend_schema(
        methods=["POST"], tags=["field-sensor"], request=FieldSensorReadingCreateSerializer,
        responses={201: FieldSensorReadingSerializer},
    )
    @action(detail=True, methods=["get", "post"], url_path="readings")
    def readings(self, request, pk=None):
        sensor = self.get_object()
        if request.method == "GET":
            qs = sensor.readings.all()
            start = _parse_dt(request.query_params.get("from"), "from")
            end = _parse_dt(request.query_params.get("to"), "to", end_of_day=True)
            if start:
                qs = qs.filter(measured_at__gte=start)
            if end:
                qs = qs.filter(measured_at__lte=end)
            page = self.paginate_queryset(qs)
            return self.get_paginated_response(FieldSensorReadingSerializer(page, many=True).data)

        serializer = FieldSensorReadingCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        measured_at = serializer.validated_data.pop("measured_at", None) or timezone.now()
        try:
            with transaction.atomic():
                reading = FieldSensorReading.objects.create(
                    sensor=sensor, measured_at=measured_at, source=FieldSensorReading.Source.MANUAL,
                    **serializer.validated_data,
                )
        except IntegrityError:
            raise ValidationError({"measured_at": "A manual reading for this time already exists."})
        return Response(FieldSensorReadingSerializer(reading).data, status=status.HTTP_201_CREATED)
