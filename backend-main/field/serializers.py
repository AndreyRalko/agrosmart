from rest_framework import serializers
from rest_framework.validators import UniqueValidator
from .models import Field
from django.utils.translation import gettext_lazy as _


class FieldSerializerShort(serializers.ModelSerializer):
    class Meta:
        model = Field
        fields =  (
            "id",
            "no",
        )

class FieldSerializerRead(serializers.ModelSerializer):
    class Meta:
        model = Field
        fields = (
            "id",
            "no",
            "square",
            "pos_top_left_lat",
            "pos_top_left_lon",
            "pos_top_right_lat",
            "pos_top_right_lon",
            "pos_bottom_left_lat",
            "pos_bottom_left_lon",
            "pos_bottom_right_lat",
            "pos_bottom_right_lon",
        )



class FieldSerializerWrite(serializers.ModelSerializer):
    no = serializers.CharField(
        max_length=255,
        validators=[
            UniqueValidator(
                queryset=Field.objects.all(),
                message=_("Field with this number already exists.")
            )
        ]
    )

    class Meta:
        model = Field
        fields = (
            "id",
            "no",
            "square",
            "pos_top_left_lat",
            "pos_top_left_lon",
            "pos_top_right_lat",
            "pos_top_right_lon",
            "pos_bottom_left_lat",
            "pos_bottom_left_lon",
            "pos_bottom_right_lat",
            "pos_bottom_right_lon",
        )


from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from .geometry import field_polygon, point_in_polygon
from .models import FieldSensor, FieldSensorReading

TEMPERATURE_RANGE = (Decimal("-60"), Decimal("70"))
HUMIDITY_RANGE = (Decimal("0"), Decimal("100"))
MAX_FUTURE = timedelta(minutes=5)


def _check_range(value, bounds, label):
    if value is not None and not (bounds[0] <= value <= bounds[1]):
        raise serializers.ValidationError(
            _("%(label)s must be between %(min)s and %(max)s.") % {"label": label, "min": bounds[0], "max": bounds[1]}
        )
    return value


class ReadingValuesMixin:
    def validate_temperature(self, value):
        return _check_range(value, TEMPERATURE_RANGE, _("Temperature"))

    def validate_humidity(self, value):
        return _check_range(value, HUMIDITY_RANGE, _("Humidity"))


class FieldSensorReadingSerializer(serializers.ModelSerializer):
    class Meta:
        model = FieldSensorReading
        fields = ("id", "sensor", "temperature", "humidity", "measured_at", "source")
        read_only_fields = fields


class FieldSensorReadingCreateSerializer(ReadingValuesMixin, serializers.ModelSerializer):
    temperature = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, allow_null=True)
    humidity = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, allow_null=True)
    measured_at = serializers.DateTimeField(required=False)

    class Meta:
        model = FieldSensorReading
        fields = ("temperature", "humidity", "measured_at")

    def validate_measured_at(self, value):
        if value > timezone.now() + MAX_FUTURE:
            raise serializers.ValidationError(_("Measurement time cannot be in the future."))
        return value

    def validate(self, attrs):
        if attrs.get("temperature") is None and attrs.get("humidity") is None:
            raise serializers.ValidationError(_("Provide temperature and/or humidity."))
        return attrs


class FieldSensorSerializer(serializers.ModelSerializer):
    last_reading = serializers.SerializerMethodField()
    last_temperature = serializers.SerializerMethodField()
    last_humidity = serializers.SerializerMethodField()

    class Meta:
        model = FieldSensor
        fields = (
            "id", "field", "name", "lat", "lon", "value_source", "is_active", "created_at",
            "last_reading", "last_temperature", "last_humidity",
        )
        read_only_fields = fields

    def get_last_reading(self, obj):
        reading = self.context.get("latest", {}).get(obj.id)
        return FieldSensorReadingSerializer(reading).data if reading else None

    def _metric(self, obj, name):
        item = (self.context.get("metrics", {}).get(obj.id) or {}).get(name)
        if not item:
            return None
        return {
            "value": serializers.DecimalField(max_digits=6, decimal_places=2).to_representation(item["value"]),
            "measured_at": serializers.DateTimeField().to_representation(item["measured_at"]),
            "source": item["source"],
        }

    def get_last_temperature(self, obj):
        return self._metric(obj, "temperature")

    def get_last_humidity(self, obj):
        return self._metric(obj, "humidity")


class FieldSensorWriteSerializer(ReadingValuesMixin, serializers.ModelSerializer):
    lat = serializers.DecimalField(max_digits=9, decimal_places=6, min_value=Decimal("-90"), max_value=Decimal("90"))
    lon = serializers.DecimalField(max_digits=9, decimal_places=6, min_value=Decimal("-180"), max_value=Decimal("180"))
    temperature = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, allow_null=True, write_only=True)
    humidity = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, allow_null=True, write_only=True)

    class Meta:
        model = FieldSensor
        fields = ("id", "name", "lat", "lon", "value_source", "is_active", "temperature", "humidity")

    def _field(self):
        return self.instance.field if self.instance is not None else self.context["field"]

    def validate(self, attrs):
        if self.instance is not None and ("temperature" in attrs or "humidity" in attrs):
            raise serializers.ValidationError(_("Values are set via the readings endpoint."))

        lat = attrs.get("lat", getattr(self.instance, "lat", None))
        lon = attrs.get("lon", getattr(self.instance, "lon", None))
        if "lat" in attrs or "lon" in attrs or self.instance is None:
            polygon = field_polygon(self._field())
            if polygon is None:
                raise serializers.ValidationError({"lat": _("The field contour is not set.")})
            if not point_in_polygon(lat, lon, polygon):
                raise serializers.ValidationError({"lat": _("The point must be inside the field contour.")})
        return attrs
