"""Погода для датчиков полей: запрос интеграции по координатам датчика, запись FieldSensorReading(source=weather)."""
import logging
import time
from collections import defaultdict
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Iterable, Optional

import requests
from django.utils import timezone

from field.models import FieldSensor, FieldSensorReading
from .integration_services import get_integration_service
from .models import Integration, IntegrationLog, IntegrationSource
from .redact import redact_text

logger = logging.getLogger(__name__)

RETRY_CNT = 3
GRID = Decimal("0.01")


def find_weather_integration() -> Optional[Integration]:
    # api уникален на бэке, значит интеграция погоды однозначна
    return Integration.objects.filter(api=IntegrationSource.TOMORROW_IO).first()


def cell_key(sensor: FieldSensor) -> tuple[Decimal, Decimal]:
    """Датчики с координатами, округлёнными до 0.01°, делят один запрос."""
    return (sensor.lat.quantize(GRID, rounding=ROUND_HALF_UP), sensor.lon.quantize(GRID, rounding=ROUND_HALF_UP))


def _hour_start(now):
    return now.replace(minute=0, second=0, microsecond=0)


def sensors_to_refresh(sensor_ids: Optional[Iterable[int]], force: bool, now) -> list[FieldSensor]:
    """Активные weather-датчики; без force — только те, у кого нет weather-значения, записанного в текущем часу."""
    qs = FieldSensor.objects.filter(is_active=True, value_source=FieldSensor.ValueSource.WEATHER).select_related("field")
    if sensor_ids is not None:
        qs = qs.filter(id__in=list(sensor_ids))
    sensors = list(qs)
    if force or not sensors:
        return sensors
    fresh = set(
        FieldSensorReading.objects.filter(
            sensor__in=sensors, source=FieldSensorReading.Source.WEATHER, created_at__gte=_hour_start(now)
        ).values_list("sensor_id", flat=True)
    )
    return [s for s in sensors if s.id not in fresh]


def _request_weather(integration: Integration, service, lat: float, lon: float, sensors: list[FieldSensor]):
    """Один запрос к API с повторами; пишет IntegrationLog. Возвращает (log, json) или None."""
    params = dict(integration.params_hard or {})
    body = dict(integration.body_hard or {})
    headers = dict(integration.headers_hard or {})
    service.request_body_enrichment(params, body, headers, lat, lon)
    kwargs = {k: v for k, v in (("params", params), ("json", body), ("headers", headers)) if v}
    meta = {"sensor_ids": [s.id for s in sensors], "lat": lat, "lon": lon}

    resp = None
    try:
        for attempt in range(RETRY_CNT):
            resp = requests.request(service.get_http_method(), service.get_endpoint(), **kwargs, timeout=30)
            if resp.status_code == 200:
                break
            IntegrationLog.objects.create(
                integration=integration, status=IntegrationLog.Status.FAILED,
                error_type=IntegrationLog.ErrorType.API_HTTP, http_status=resp.status_code,
                error={**meta, "stage": f"sensor-http-{attempt + 1}", "response_text_snippet": redact_text(resp.text[:2000])},
            )
            if resp.status_code == 429:
                time.sleep(3)
        else:
            return None
        data = resp.json()
    except requests.exceptions.RequestException as e:
        IntegrationLog.objects.create(
            integration=integration, status=IntegrationLog.Status.FAILED, error_type=IntegrationLog.ErrorType.API_TRANSPORT,
            error={**meta, "stage": "sensor-request", "message": redact_text(str(e))[:500]},
        )
        return None
    except ValueError as e:
        IntegrationLog.objects.create(
            integration=integration, status=IntegrationLog.Status.FAILED, error_type=IntegrationLog.ErrorType.API_BAD_JSON,
            http_status=resp.status_code if resp is not None else None,
            error={**meta, "stage": "sensor-json", "message": str(e)},
        )
        return None

    log = IntegrationLog.objects.create(
        integration=integration, status=IntegrationLog.Status.OK, http_status=resp.status_code, result=data, error=meta,
    )
    return log, data


def _current_values(rows, now) -> Optional[tuple[object, Optional[Decimal], Optional[Decimal]]]:
    """Последняя точка прогноза не позже now (как /integration-data-field/last/)."""
    past = [r for r in rows if r.time <= now]
    if not past:
        return None
    row = max(past, key=lambda r: r.time)

    def dec(value):
        return None if value is None else Decimal(str(round(float(value), 2)))

    temperature, humidity = dec(row.data.get("temperature_c")), dec(row.data.get("humidity_percent"))
    if temperature is None and humidity is None:
        return None
    return row.time, temperature, humidity


def refresh_weather_sensors(sensor_ids: Optional[Iterable[int]] = None, force: bool = False, integration: Optional[Integration] = None) -> dict:
    """
    Обновляет значения weather-датчиков. Без force — не чаще раза в час на датчик.
    Датчики в одной ячейке 0.01° получают одно значение одним запросом.
    """
    integration = integration or find_weather_integration()
    if integration is None or integration.api != IntegrationSource.TOMORROW_IO:
        logger.warning("Weather integration (tomorrow.io) not found; sensors not refreshed")
        return {"requests": 0, "readings": 0, "skipped": "no weather integration"}

    now = timezone.now()
    groups: dict[tuple[Decimal, Decimal], list[FieldSensor]] = defaultdict(list)
    for sensor in sensors_to_refresh(sensor_ids, force, now):
        groups[cell_key(sensor)].append(sensor)

    service = get_integration_service(integration.api)
    requests_made = readings_written = failed = 0
    for (lat, lon), sensors in groups.items():
        requests_made += 1
        result = _request_weather(integration, service, float(lat), float(lon), sensors)
        if result is None:
            failed += 1
            continue
        log, data = result
        try:
            rows = service.response_body_store_preparation(log, integration, sensors[0].field, data)
        except Exception:
            failed += 1
            continue
        values = _current_values(rows, now)
        if values is None:
            continue
        measured_at, temperature, humidity = values
        created = FieldSensorReading.objects.bulk_create(
            [
                FieldSensorReading(
                    sensor=s, temperature=temperature, humidity=humidity,
                    measured_at=measured_at, source=FieldSensorReading.Source.WEATHER,
                )
                for s in sensors
            ],
            ignore_conflicts=True,
        )
        readings_written += len(created)
    return {"requests": requests_made, "failed": failed, "readings": readings_written}
