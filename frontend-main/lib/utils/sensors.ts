import { formatValue } from '@/lib/utils/heatmap';
import type { HeatMetric } from '@/lib/types/map/field-point';
import type { FieldSensor, ReadingSource, SensorMetric } from '@/lib/types/field/sensor';

export const READING_SOURCE_LABEL: Record<ReadingSource, string> = {
  weather: 'погода',
  manual: 'вручную',
  device: 'устройство',
};

export const VALUE_SOURCE_LABEL = { weather: 'Из погоды', manual: 'Вручную' } as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** «14:20» для сегодняшнего времени, «05.11 14:20» для остальных дней. */
export function formatShortTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay ? time : `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${time}`;
}

/** «вручную, 14:20» / «погода, 15:00». */
export function describeSource(source: ReadingSource, measuredAt: string): string {
  return `${READING_SOURCE_LABEL[source]}, ${formatShortTime(measuredAt)}`;
}

export function sensorMetric(sensor: FieldSensor, metric: HeatMetric): SensorMetric | null {
  if (metric === 'temperature') return sensor.last_temperature;
  if (metric === 'humidity') return sensor.last_humidity;
  return null;
}

/** «28.7 °C · вручную, 14:20» или «нет значения». */
export function describeMetric(sensor: FieldSensor, metric: HeatMetric): string {
  const m = sensorMetric(sensor, metric);
  return m ? `${formatValue(metric, Number(m.value))} · ${describeSource(m.source, m.measured_at)}` : 'нет значения';
}
