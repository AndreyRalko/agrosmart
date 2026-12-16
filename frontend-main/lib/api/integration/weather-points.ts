import { getIntegrations } from './integration';
import { getLastIntegrationDataFieldOrNull } from './integration-data-field';
import { polygonCenter } from '@/lib/utils/heatmap';
import type { FieldGeometry, FieldPoint, HeatMetric } from '@/lib/types/map/field-point';

const WEATHER_API = 'tomorrow.io';
const SOURCE_LABEL = 'Прогноз погоды';
const CONCURRENCY = 6;

let weatherIntegrationId: number | null = null;

/** Интеграция погоды — по полю api (на бэке оно уникально), без хардкода id. */
export async function findWeatherIntegrationId(): Promise<number> {
  if (weatherIntegrationId !== null) return weatherIntegrationId;
  const { results } = await getIntegrations({ page_size: 100 });
  const found = results.filter(i => i.api === WEATHER_API);
  if (found.length !== 1) throw new Error(`Интеграция погоды (${WEATHER_API}) не найдена`);
  weatherIntegrationId = found[0].id;
  return weatherIntegrationId;
}

export interface WeatherPoints {
  points: Record<HeatMetric, FieldPoint[]>;
  /** Сколько полей не удалось запросить (не считая «данных нет»). */
  failed: number;
  firstError: unknown;
}

/**
 * Последние значения погоды на момент `at` (по умолчанию — сейчас) в общем формате FieldPoint.
 * У записи интеграции нет координат: на бэке запрос делается по центру контура, его и берём.
 */
export async function loadWeatherPoints(fields: FieldGeometry[], at: Date | null): Promise<WeatherPoints> {
  const integrationId = await findWeatherIntegrationId();
  const dt = (at ?? new Date()).toISOString();
  const points: Record<HeatMetric, FieldPoint[]> = { temperature: [], humidity: [], ndvi: [] };
  let failed = 0;
  let firstError: unknown = null;

  const queue = [...fields];
  const worker = async () => {
    for (let field = queue.shift(); field; field = queue.shift()) {
      try {
        const rec = await getLastIntegrationDataFieldOrNull({ integration_id: integrationId, field_id: field.id, dt });
        if (!rec) continue;
        const [lat, lon] = polygonCenter(field.polygon);
        const d = rec.data as Record<string, number | null | undefined>;
        const base = { fieldId: field.id, lat, lon, measuredAt: rec.time, source: 'weather' as const, label: SOURCE_LABEL };
        if (typeof d.temperature_c === 'number') points.temperature.push({ ...base, value: d.temperature_c, unit: '°C' });
        if (typeof d.humidity_percent === 'number') points.humidity.push({ ...base, value: d.humidity_percent, unit: '%' });
      } catch (err) {
        failed += 1;
        firstError ??= err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

  if (failed > 0 && failed === fields.length) throw firstError;
  return { points, failed, firstError };
}
