// Тепловая карта полей: шкалы цвета, интерполяция IDW, геометрия. Без зависимостей.
import type { FieldPoint, HeatMetric } from '@/lib/types/map/field-point';

type Rgb = [number, number, number];

const RAMPS: Record<HeatMetric, Rgb[]> = {
  // светлый → тёмно-красный
  temperature: [[254, 229, 217], [252, 174, 145], [251, 106, 74], [203, 24, 29], [103, 0, 13]],
  // светлый → тёмно-синий
  humidity: [[239, 243, 255], [189, 215, 231], [107, 174, 214], [33, 113, 181], [8, 48, 107]],
  // RdYlGn: низкий NDVI красный, высокий зелёный. Шкала абсолютная, −0.1…0.8.
  ndvi: [[215, 48, 39], [254, 224, 139], [217, 239, 139], [102, 189, 99], [0, 104, 55]],
};

export const METRIC_META: Record<HeatMetric, { title: string; unit: string; digits: number }> = {
  temperature: { title: 'Температура', unit: '°C', digits: 1 },
  humidity: { title: 'Влажность', unit: '%', digits: 0 },
  ndvi: { title: 'NDVI', unit: 'NDVI', digits: 2 },
};

/** NDVI красится по фиксированной шкале снимка, а не по разбросу текущих полей. */
export const NDVI_COLOR_RANGE: ColorRange = { min: -0.1, max: 0.8 };

/** Снимок живёт дольше почасовой погоды: последний ясный пролёт может быть не сегодня. */
export const NDVI_STALE_MS = 60 * 24 * 60 * 60 * 1000;

/** Данные старше этого срока считаются несвежими. */
export const STALE_MS = 24 * 60 * 60 * 1000;

export interface ColorRange {
  min: number;
  max: number;
}

export function formatValue(metric: HeatMetric, value: number): string {
  const { digits, unit } = METRIC_META[metric];
  return `${value.toFixed(digits)} ${unit}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function isFresh(point: FieldPoint, reference: Date, maxAgeMs = STALE_MS): boolean {
  return reference.getTime() - new Date(point.measuredAt).getTime() <= maxAgeMs;
}

/** Общий диапазон шкалы по всем точкам на экране. */
export function colorRange(values: number[]): ColorRange | null {
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function rampColor(metric: HeatMetric, value: number, range: ColorRange): Rgb {
  const stops = RAMPS[metric];
  // Один уровень на всех полях: шкала вырождена, берём середину.
  const t = range.max - range.min < 1e-9 ? 0.5 : Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)));
  const pos = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(pos));
  const f = pos - i;
  return [0, 1, 2].map(c => Math.round(stops[i][c] + (stops[i + 1][c] - stops[i][c]) * f)) as Rgb;
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0');

/** Цвет в формате Yandex Maps «RRGGBBAA». */
export function toYandexColor(rgb: Rgb, alpha = 0.78): string {
  return `#${hex2(rgb[0])}${hex2(rgb[1])}${hex2(rgb[2])}${hex2(Math.round(alpha * 255))}`;
}

export function toCss(rgb: Rgb): string {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

/** CSS-градиент легенды (слева направо: min → max). */
export function legendGradient(metric: HeatMetric): string {
  return `linear-gradient(to right, ${RAMPS[metric].map(toCss).join(', ')})`;
}

/** Центр контура: среднее вершин (так же считает бэкенд: integration/tasks.py:field_center). */
export function polygonCenter(polygon: [number, number][]): [number, number] {
  const n = polygon.length;
  return [polygon.reduce((s, c) => s + c[0], 0) / n, polygon.reduce((s, c) => s + c[1], 0) / n];
}

export function pointInPolygon(lat: number, lon: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [yi, xi] = polygon[i];
    const [yj, xj] = polygon[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export interface IdwPoint {
  lat: number;
  lon: number;
  value: number;
}

/** IDW (веса 1/d^power) в локальной метрике: долгота масштабируется cos(широты). */
export function idwValue(points: IdwPoint[], lat: number, lon: number, lat0: number, power = 2): number {
  const k = Math.cos((lat0 * Math.PI) / 180);
  let num = 0;
  let den = 0;
  for (const p of points) {
    const dy = p.lat - lat;
    const dx = (p.lon - lon) * k;
    const d2 = dx * dx + dy * dy;
    if (d2 < 1e-18) return p.value;
    const w = 1 / Math.pow(d2, power / 2);
    num += w * p.value;
    den += w;
  }
  return num / den;
}

export interface IdwRaster {
  width: number;
  height: number;
  /** RGBA, строки сверху вниз (север сверху). */
  data: Uint8ClampedArray<ArrayBuffer>;
  bbox: { south: number; west: number; north: number; east: number };
}

/**
 * Растр IDW по описывающему прямоугольнику контура. maskToPolygon — обнулить альфу вне контура
 * (на карте контур дополнительно режется canvas-clip, это нужно для проверок без DOM).
 */
export function computeIdwRaster(
  polygon: [number, number][],
  points: IdwPoint[],
  metric: HeatMetric,
  range: ColorRange,
  longSide = 192,
  maskToPolygon = false,
): IdwRaster {
  const lats = polygon.map(c => c[0]);
  const lons = polygon.map(c => c[1]);
  const bbox = { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lons), east: Math.max(...lons) };
  const lat0 = (bbox.south + bbox.north) / 2;
  const spanY = Math.max(bbox.north - bbox.south, 1e-9);
  const spanX = Math.max((bbox.east - bbox.west) * Math.cos((lat0 * Math.PI) / 180), 1e-9);
  const width = spanX >= spanY ? longSide : Math.max(2, Math.round((longSide * spanX) / spanY));
  const height = spanX >= spanY ? Math.max(2, Math.round((longSide * spanY) / spanX)) : longSide;
  const data = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  for (let y = 0; y < height; y++) {
    const lat = bbox.north - ((y + 0.5) / height) * (bbox.north - bbox.south);
    for (let x = 0; x < width; x++) {
      const lon = bbox.west + ((x + 0.5) / width) * (bbox.east - bbox.west);
      const o = (y * width + x) * 4;
      if (maskToPolygon && !pointInPolygon(lat, lon, polygon)) continue;
      const [r, g, b] = rampColor(metric, idwValue(points, lat, lon, lat0), range);
      data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 200;
    }
  }
  return { width, height, data, bbox };
}

/** PNG data-URL растра IDW, обрезанный по контуру через canvas clip. Только в браузере. */
export function renderIdwDataUrl(polygon: [number, number][], raster: IdwRaster): string | null {
  const { width, height, data, bbox } = raster;
  const tmp = document.createElement('canvas');
  tmp.width = width; tmp.height = height;
  const tctx = tmp.getContext('2d');
  const out = document.createElement('canvas');
  out.width = width; out.height = height;
  const ctx = out.getContext('2d');
  if (!tctx || !ctx) return null;
  tctx.putImageData(new ImageData(data, width, height), 0, 0);
  ctx.beginPath();
  polygon.forEach(([lat, lon], i) => {
    const x = ((lon - bbox.west) / (bbox.east - bbox.west)) * width;
    const y = ((bbox.north - lat) / (bbox.north - bbox.south)) * height;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(tmp, 0, 0);
  return out.toDataURL('image/png');
}

/** Штриховка для полей без свежих данных (data-URL тайла). Только в браузере. */
export function hatchPatternDataUrl(): string | null {
  const c = document.createElement('canvas');
  c.width = 12; c.height = 12;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = 'rgba(163,163,163,0.55)';
  ctx.fillRect(0, 0, 12, 12);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2, 14); ctx.lineTo(14, -2);
  ctx.moveTo(-2, 8); ctx.lineTo(8, -2);
  ctx.moveTo(4, 14); ctx.lineTo(14, 4);
  ctx.stroke();
  return c.toDataURL('image/png');
}
