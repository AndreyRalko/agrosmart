import { api } from '../client';
import type {
  FieldSensor,
  SensorCreate,
  SensorReading,
  SensorReadingCreate,
  SensorReadingListResponse,
  SensorUpdate,
} from '@/lib/types/field/sensor';

// Пути сверены с backend/field/views.py. Списки датчиков поля — массивы без пагинации.

export function getFieldSensors(fieldId: number): Promise<FieldSensor[]> {
  return api.get<FieldSensor[]>(`/field/${fieldId}/sensors/`);
}

/** Последние значения активных датчиков поля одним запросом; at — значения не позже этого момента. */
export function getFieldSensorsLatest(fieldId: number, at?: Date | null): Promise<FieldSensor[]> {
  const qs = at ? `?at=${encodeURIComponent(at.toISOString())}` : '';
  return api.get<FieldSensor[]>(`/field/${fieldId}/sensors/latest/${qs}`);
}

export function createFieldSensor(fieldId: number, data: SensorCreate): Promise<FieldSensor> {
  return api.post<FieldSensor>(`/field/${fieldId}/sensors/`, data);
}

export function updateFieldSensor(id: number, data: SensorUpdate): Promise<FieldSensor> {
  return api.patch<FieldSensor>(`/field/sensors/${id}/`, data);
}

export function deleteFieldSensor(id: number): Promise<void> {
  return api.delete<void>(`/field/sensors/${id}/`);
}

export function createSensorReading(sensorId: number, data: SensorReadingCreate): Promise<SensorReading> {
  return api.post<SensorReading>(`/field/sensors/${sensorId}/readings/`, data);
}

export function getSensorReadings(
  sensorId: number,
  params?: { from?: string; to?: string; page?: number; page_size?: number },
): Promise<SensorReadingListResponse> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.page_size) qs.set('page_size', String(params.page_size));
  const query = qs.toString();
  return api.get<SensorReadingListResponse>(`/field/sensors/${sensorId}/readings/${query ? `?${query}` : ''}`);
}
