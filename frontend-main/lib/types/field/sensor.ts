// Датчики поля. Контракт: backend/field/serializers.py (FieldSensorSerializer и др.).
// Decimal-значения приходят строками.

export type SensorValueSource = 'weather' | 'manual';
export type ReadingSource = 'weather' | 'manual' | 'device';

/** Последнее непустое значение одной величины с источником и временем. */
export interface SensorMetric {
  value: string;
  measured_at: string;
  source: ReadingSource;
}

export interface SensorReading {
  id: number;
  sensor: number;
  temperature: string | null;
  humidity: string | null;
  measured_at: string;
  source: ReadingSource;
}

export interface FieldSensor {
  id: number;
  field: number;
  name: string;
  lat: string;
  lon: string;
  value_source: SensorValueSource;
  is_active: boolean;
  created_at: string;
  /** Самая свежая запись целиком (в ней может не быть одной из величин). */
  last_reading: SensorReading | null;
  last_temperature: SensorMetric | null;
  last_humidity: SensorMetric | null;
}

export interface SensorCreate {
  name: string;
  lat: string;
  lon: string;
  value_source: SensorValueSource;
  is_active?: boolean;
  /** Необязательные начальные значения — станут первым ручным показанием. */
  temperature?: string | null;
  humidity?: string | null;
}

export type SensorUpdate = Partial<Omit<SensorCreate, 'temperature' | 'humidity'>>;

export interface SensorReadingCreate {
  temperature?: string | null;
  humidity?: string | null;
  /** ISO; по умолчанию — сейчас. */
  measured_at?: string;
}

export interface SensorReadingListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: SensorReading[];
}
