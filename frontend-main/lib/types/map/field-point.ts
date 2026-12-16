// Точка замера на поле в общем формате: не зависит от источника данных.

export type HeatMetric = 'temperature' | 'humidity' | 'ndvi';

export interface FieldPoint {
  fieldId: number;
  lat: number;
  lon: number;
  value: number;
  unit: string;
  /** ISO-время замера. */
  measuredAt: string;
  source: 'weather' | 'sensor';
  /** Подпись источника для попапа, например «Прогноз погоды». */
  label: string;
  /** Для source === 'sensor': id датчика и происхождение значения (погода / вручную / устройство). */
  sensorId?: number;
  readingSource?: 'weather' | 'manual' | 'device';
}

/** Поле с готовым контуром [lat, lon]: углы TL, TR, BR, BL. */
export interface FieldGeometry {
  id: number;
  no: string;
  square: number;
  polygon: [number, number][];
}
