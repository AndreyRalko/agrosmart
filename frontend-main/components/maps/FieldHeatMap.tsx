'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useRef, useState } from 'react';
import { loadYmaps } from '@/lib/utils/ymaps';
import {
  METRIC_META, NDVI_COLOR_RANGE, NDVI_STALE_MS, STALE_MS, colorRange, computeIdwRaster, formatDateTime, formatValue, hatchPatternDataUrl, isFresh,
  legendGradient, polygonCenter, rampColor, renderIdwDataUrl, toYandexColor,
} from '@/lib/utils/heatmap';
import { sensorMetric } from '@/lib/utils/sensors';
import type { FieldGeometry, FieldPoint, HeatMetric } from '@/lib/types/map/field-point';
import type { FieldSensor } from '@/lib/types/field/sensor';

interface FieldHeatMapProps {
  fields: FieldGeometry[];
  /** Включённые слои (порядок не важен). Пусто — обычная карта. */
  metrics: HeatMetric[];
  /** Слой, по которому идёт заливка и строится легенда (один из metrics). */
  fillMetric: HeatMetric | null;
  /** Точки по метрикам, любого возраста: свежесть проверяется здесь. */
  points: Record<HeatMetric, FieldPoint[]>;
  /** Момент, относительно которого проверяется свежесть (сейчас или выбранное время). */
  reference: Date;
  height?: string;
  onFieldClick?: (fieldId: number) => void;
  /** Датчики для маркеров (значения уже на нужный момент). */
  sensors?: FieldSensor[];
  /** Режим добавления датчика: клик по карте/полю отдаёт координаты вместо открытия поля. */
  addMode?: boolean;
  /** Датчик, который сейчас можно перетаскивать. */
  movingSensorId?: number | null;
  onMapClick?: (lat: number, lon: number) => void;
  onSensorClick?: (sensorId: number) => void;
  onSensorMove?: (sensorId: number, lat: number, lon: number) => void;
}

const DEFAULT_CENTER: [number, number] = [43.238293, 76.889709];
const EMPTY_POINTS: FieldPoint[] = [];
const FRESH_MS: Record<HeatMetric, number> = {
  temperature: STALE_MS,
  humidity: STALE_MS,
  ndvi: NDVI_STALE_MS,
};
const NO_SENSORS: FieldSensor[] = [];
const NO_DATA_TEXT = 'Нет свежих данных';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export default function FieldHeatMap({
  fields, metrics, fillMetric, points, reference, height = '500px', onFieldClick,
  sensors = NO_SENSORS, addMode = false, movingSensorId = null, onMapClick, onSensorClick, onSensorMove,
}: FieldHeatMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const fitKey = useRef('');
  const clickRef = useRef(onFieldClick);
  const [ymaps, setYmaps] = useState<any>(null);
  const [mapError, setMapError] = useState('');

  const addModeRef = useRef(addMode);
  const mapClickRef = useRef(onMapClick);
  const sensorClickRef = useRef(onSensorClick);
  const sensorMoveRef = useRef(onSensorMove);

  useEffect(() => { clickRef.current = onFieldClick; }, [onFieldClick]);
  useEffect(() => { addModeRef.current = addMode; }, [addMode]);
  useEffect(() => { mapClickRef.current = onMapClick; }, [onMapClick]);
  useEffect(() => { sensorClickRef.current = onSensorClick; }, [onSensorClick]);
  useEffect(() => { sensorMoveRef.current = onSensorMove; }, [onSensorMove]);

  // Инициализация карты один раз
  useEffect(() => {
    let cancelled = false;
    loadYmaps()
      .then(ym => {
        if (cancelled || !mapRef.current || mapInstance.current) return;
        mapInstance.current = new ym.Map(mapRef.current, {
          center: DEFAULT_CENTER,
          zoom: 13,
          controls: ['zoomControl', 'fullscreenControl', 'geolocationControl', 'typeSelector'],
        });
        // Клик мимо полей: в режиме добавления отдаёт координаты (проверка «внутри поля» — у вызывающего)
        mapInstance.current.events.add('click', (e: any) => {
          if (!addModeRef.current) return;
          const [lat, lon] = e.get('coords');
          mapClickRef.current?.(lat, lon);
        });
        setYmaps(ym);
      })
      .catch(() => { if (!cancelled) setMapError('Не удалось загрузить карту'); });
    return () => {
      cancelled = true;
      if (mapInstance.current) { mapInstance.current.destroy(); mapInstance.current = null; }
    };
  }, []);

  // Курсор-прицел в режиме добавления датчика
  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !ymaps || !addMode) return;
    const accessor = map.cursors.push('crosshair');
    return () => accessor.remove();
  }, [ymaps, addMode]);

  const metric: HeatMetric | null = fillMetric && metrics.includes(fillMetric) ? fillMetric : null;
  const otherMetrics = metric ? metrics.filter(item => item !== metric) : [];
  const fillPoints = metric ? points[metric] : EMPTY_POINTS;
  const fresh = fillPoints.filter(p => isFresh(p, reference, metric ? FRESH_MS[metric] : STALE_MS));
  const range = metric === 'ndvi' ? NDVI_COLOR_RANGE : colorRange(fresh.map(p => p.value));

  useEffect(() => {
    const map = mapInstance.current;
    if (!map || !ymaps) return;

    map.geoObjects.removeAll();
    map.setType(metrics.length > 0 ? 'yandex#satellite' : 'yandex#map');

    const byField = new Map<number, FieldPoint[]>();
    for (const p of fillPoints.filter(p => isFresh(p, reference, metric ? FRESH_MS[metric] : STALE_MS))) {
      byField.set(p.fieldId, [...(byField.get(p.fieldId) ?? []), p]);
    }
    const hatch = metric ? hatchPatternDataUrl() : null;

    for (const field of fields) {
      const hint = `Поле №${field.no}`;
      const base = { hintContent: hint };
      const onObjectClick = (e: any) => {
        if (addModeRef.current) {
          const [lat, lon] = e.get('coords');
          mapClickRef.current?.(lat, lon);
        } else {
          clickRef.current?.(field.id);
        }
      };
      const cursor = addMode ? 'crosshair' : clickRef.current ? 'pointer' : 'default';
      const click = (poly: any) => {
        poly.events.add('click', onObjectClick);
        poly.options.set('cursor', cursor);
      };
      const fieldPts = byField.get(field.id) ?? [];

      if (!metric || !range) {
        // Без слоя (или нет ни одной свежей точки) — прежний вид: зелёный контур, поля без данных при активном слое серые.
        const noData = !!metric;
        const poly = new ymaps.Polygon([field.polygon], base, noData
          ? { fillColor: '#A3A3A388', strokeColor: '#FFFFFF', strokeWidth: 2, ...(hatch ? { fillImageHref: hatch, fillMethod: 'tile' } : {}) }
          : { fillColor: '#00AA0040', strokeColor: '#00AA00', strokeWidth: 2, opacity: 0.7 });
        click(poly);
        map.geoObjects.add(poly);
        const [lat, lon] = polygonCenter(field.polygon);
        const label = new ymaps.Placemark([lat, lon],
          { iconContent: noData ? NO_DATA_TEXT : field.no, hintContent: hint },
          { preset: noData ? 'islands#grayStretchyIcon' : 'islands#greenStretchyIcon', cursor });
        label.events.add('click', onObjectClick);
        map.geoObjects.add(label);
        continue;
      }

      if (fieldPts.length === 0) {
        const poly = new ymaps.Polygon([field.polygon], base,
          { fillColor: '#A3A3A388', strokeColor: '#FFFFFF', strokeWidth: 2, ...(hatch ? { fillImageHref: hatch, fillMethod: 'tile' } : {}) });
        click(poly);
        map.geoObjects.add(poly);
        const [lat, lon] = polygonCenter(field.polygon);
        map.geoObjects.add(new ymaps.Placemark([lat, lon], { iconContent: NO_DATA_TEXT, hintContent: hint }, { preset: 'islands#grayStretchyIcon' }));
        continue;
      }

      // Заливка: 1 точка — сплошной цвет, 2+ — IDW внутри контура
      let fill: Record<string, unknown> = { fillColor: toYandexColor(rampColor(metric, fieldPts[0].value, range)) };
      if (fieldPts.length > 1) {
        const raster = computeIdwRaster(field.polygon, fieldPts, metric, range);
        const url = renderIdwDataUrl(field.polygon, raster);
        if (url) fill = { fillImageHref: url, fillMethod: 'stretch', fillColor: '#00000000' };
      }
      const poly = new ymaps.Polygon([field.polygon], base, { ...fill, strokeColor: '#FFFFFF', strokeWidth: 2 });
      click(poly);
      map.geoObjects.add(poly);

      for (const p of fieldPts) {
        if (p.source === 'sensor') continue; // датчики рисуются отдельными маркерами ниже
        const companions = otherMetrics.flatMap(other => {
          const companion = points[other]?.find(o => o.fieldId === p.fieldId && Math.abs(o.lat - p.lat) < 1e-9 && Math.abs(o.lon - p.lon) < 1e-9 && isFresh(o, reference, FRESH_MS[other]));
          return companion ? [{ metric: other, point: companion }] : [];
        });
        const text = [formatValue(metric, p.value), ...companions.map(item => formatValue(item.metric, item.point.value))].join(' · ');
        const rows = [`${esc(METRIC_META[metric].title)}: ${esc(formatValue(metric, p.value))}`];
        for (const item of companions) rows.push(`${esc(METRIC_META[item.metric].title)}: ${esc(formatValue(item.metric, item.point.value))}`);
        const balloon = `<div style="font-size:13px;line-height:1.5">
          <strong>Поле №${esc(field.no)}</strong><br/>
          Источник: ${esc(p.label)}<br/>
          ${rows.join('<br/>')}<br/>
          Время замера: ${esc(formatDateTime(p.measuredAt))}</div>`;
        map.geoObjects.add(new ymaps.Placemark([p.lat, p.lon],
          { iconContent: text, hintContent: `${hint}: ${text}`, balloonContent: balloon },
          { preset: 'islands#blackStretchyIcon' }));
      }
    }

    // Маркеры датчиков: значения по включённым слоям (только свежие) или имя, если слой выключен
    const isFreshAt = (iso: string) => reference.getTime() - new Date(iso).getTime() <= STALE_MS;
    for (const sensor of sensors) {
      const lat = Number(sensor.lat);
      const lon = Number(sensor.lon);
      const parts: string[] = [];
      for (const m of metric ? metrics : []) {
        const v = sensorMetric(sensor, m);
        if (v && isFreshAt(v.measured_at)) parts.push(formatValue(m, Number(v.value)));
      }
      const text = !metric ? sensor.name : parts.length > 0 ? parts.join(' · ') : `${sensor.name}: нет данных`;
      const moving = sensor.id === movingSensorId;
      const placemark = new ymaps.Placemark([lat, lon],
        { iconContent: text, hintContent: `${sensor.name} (поле №${fields.find(f => f.id === sensor.field)?.no ?? ''})` },
        { preset: moving ? 'islands#orangeStretchyIcon' : 'islands#blueStretchyIcon', draggable: moving, cursor: moving ? 'move' : 'pointer', zIndex: 900 });
      placemark.events.add('click', () => sensorClickRef.current?.(sensor.id));
      placemark.events.add('dragend', () => {
        const [newLat, newLon] = placemark.geometry.getCoordinates();
        sensorMoveRef.current?.(sensor.id, newLat, newLon);
      });
      map.geoObjects.add(placemark);
    }

    // Масштаб подгоняем только при смене набора полей, а не при каждом обновлении данных
    const key = fields.map(f => f.id).join(',');
    if (fields.length > 0 && key !== fitKey.current) {
      const bounds = map.geoObjects.getBounds();
      if (bounds) { map.setBounds(bounds, { checkZoomRange: true, zoomMargin: 40 }); fitKey.current = key; }
    }
  }, [ymaps, fields, fillPoints, points, metric, otherMetrics, metrics, range?.min, range?.max, reference, sensors, addMode, movingSensorId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative">
      <div ref={mapRef} style={{ width: '100%', height }} className="rounded-lg overflow-hidden bg-neutral-100" />
      {mapError && <p className="absolute inset-0 flex items-center justify-center text-sm text-red-600">{mapError}</p>}
      {metric && range && (
        <div className="absolute bottom-8 left-3 z-10 bg-white/90 border border-neutral-200 px-3 py-2 text-xs text-neutral-700 w-52">
          <div className="font-medium mb-1">
            {METRIC_META[metric].unit && METRIC_META[metric].unit !== METRIC_META[metric].title
              ? `${METRIC_META[metric].title}, ${METRIC_META[metric].unit}`
              : METRIC_META[metric].title}
          </div>
          <div className="h-2.5 w-full" style={{ background: legendGradient(metric) }} />
          <div className="flex justify-between mt-1">
            <span>{formatValue(metric, range.min)}</span>
            <span>{formatValue(metric, range.max)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
