import { getFieldSensorsLatest } from './sensor';
import { loadWeatherPoints } from '@/lib/api/integration/weather-points';
import type { FieldGeometry, FieldPoint, HeatMetric } from '@/lib/types/map/field-point';
import type { FieldSensor } from '@/lib/types/field/sensor';

const CONCURRENCY = 6;
const UNITS: Record<HeatMetric, string> = { temperature: '°C', humidity: '%', ndvi: 'NDVI' };

export interface FieldPointsResult {
  points: Record<HeatMetric, FieldPoint[]>;
  /** Активные датчики всех полей с последними значениями на момент at. */
  sensors: FieldSensor[];
  /** Сколько полей не удалось загрузить (датчики или погода). */
  failed: number;
  firstError: unknown;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function sensorPoints(sensor: FieldSensor, metric: HeatMetric): FieldPoint[] {
  if (metric === 'ndvi') return [];
  const m = metric === 'temperature' ? sensor.last_temperature : sensor.last_humidity;
  if (!m) return [];
  return [{
    fieldId: sensor.field,
    lat: Number(sensor.lat),
    lon: Number(sensor.lon),
    value: Number(m.value),
    unit: UNITS[metric],
    measuredAt: m.measured_at,
    source: 'sensor',
    label: `Датчик «${sensor.name}»`,
    sensorId: sensor.id,
    readingSource: m.source,
  }];
}

/**
 * Точки для карты: значения датчиков поля; для поля, у которого по величине нет ни одного датчика со значением,
 * при weatherFallback — погода центра поля (как до появления датчиков).
 */
export async function loadFieldPoints(
  fields: FieldGeometry[],
  at: Date | null,
  opts: { weatherFallback: boolean },
): Promise<FieldPointsResult> {
  const points: Record<HeatMetric, FieldPoint[]> = { temperature: [], humidity: [], ndvi: [] };
  const sensors: FieldSensor[] = [];
  let failed = 0;
  let firstError: unknown = null;

  const results = await mapLimit(fields, CONCURRENCY, async field => {
    try {
      return { field, list: await getFieldSensorsLatest(field.id, at) };
    } catch (err) {
      failed += 1;
      firstError ??= err;
      return { field, list: null as FieldSensor[] | null };
    }
  });
  if (fields.length > 0 && failed === fields.length) throw firstError;

  const needWeather = new Set<number>();
  for (const { field, list } of results) {
    if (!list) continue;
    sensors.push(...list);
    for (const metric of ['temperature', 'humidity'] as HeatMetric[]) {
      const own = list.flatMap(s => sensorPoints(s, metric));
      points[metric].push(...own);
      if (own.length === 0) needWeather.add(field.id);
    }
  }

  if (opts.weatherFallback && needWeather.size > 0) {
    try {
      const weather = await loadWeatherPoints(fields.filter(f => needWeather.has(f.id)), at);
      failed += weather.failed;
      firstError ??= weather.firstError;
      for (const metric of ['temperature', 'humidity'] as HeatMetric[]) {
        const hasOwn = new Set(points[metric].map(p => p.fieldId));
        points[metric].push(...weather.points[metric].filter(p => !hasOwn.has(p.fieldId)));
      }
    } catch (err) {
      failed += needWeather.size;
      firstError ??= err;
    }
  }

  return { points, sensors, failed, firstError };
}
