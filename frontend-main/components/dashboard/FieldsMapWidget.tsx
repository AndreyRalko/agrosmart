'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getAllFields } from '@/lib/api/field/field';
import { loadWeatherPoints } from '@/lib/api/integration/weather-points';
import { getNdviHistory } from '@/lib/api/ndvi/ndvi';
import { buildFieldPolygons } from '@/lib/utils/field-map';
import { polygonCenter } from '@/lib/utils/heatmap';
import type { FieldGeometry, FieldPoint, HeatMetric } from '@/lib/types/map/field-point';

const FieldHeatMap = dynamic(() => import('@/components/maps/FieldHeatMap'), {
  ssr: false,
  loading: () => <div className="w-full h-[420px] bg-neutral-100 animate-pulse rounded-lg" />,
});

const LAYERS: { value: HeatMetric; label: string }[] = [
  { value: 'ndvi', label: 'NDVI' },
  { value: 'temperature', label: 'Температура' },
  { value: 'humidity', label: 'Влажность' },
];

function emptyPoints(): Record<HeatMetric, FieldPoint[]> {
  return { temperature: [], humidity: [], ndvi: [] };
}

export default function FieldsMapWidget() {
  const router = useRouter();
  const [geometries, setGeometries] = useState<FieldGeometry[]>([]);
  const [fieldCount, setFieldCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState<HeatMetric[]>([]);
  const [fill, setFill] = useState<HeatMetric | null>(null);
  const [points, setPoints] = useState(emptyPoints);
  const [layerError, setLayerError] = useState('');
  const [layerLoading, setLayerLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError('');
        const fields = await getAllFields();
        if (cancelled) return;
        setFieldCount(fields.length);
        const polygons = buildFieldPolygons(fields);
        setGeometries(polygons.flatMap((polygon) => {
          if (polygon.fieldId == null) return [];
          const field = fields.find((item) => item.id === polygon.fieldId);
          return [{
            id: polygon.fieldId,
            no: field?.no ?? '',
            square: field?.square ?? 0,
            polygon: polygon.coordinates,
          }];
        }));
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Не удалось загрузить поля');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const weatherOn = metrics.includes('temperature') || metrics.includes('humidity');
  const ndviOn = metrics.includes('ndvi');

  useEffect(() => {
    if (!weatherOn && !ndviOn) return;
    if (geometries.length === 0) return;
    let cancelled = false;
    setLayerLoading(true);
    setLayerError('');

    (async () => {
      const next = emptyPoints();
      try {
        if (weatherOn) {
          const weather = await loadWeatherPoints(geometries, null);
          next.temperature = weather.points.temperature;
          next.humidity = weather.points.humidity;
        }
        if (ndviOn) {
          const rows = await Promise.all(geometries.map(async (field) => {
            try {
              const history = await getNdviHistory(field.id);
              const last = history.points[history.points.length - 1];
              if (!last) return null;
              const [lat, lon] = polygonCenter(field.polygon);
              const point: FieldPoint = {
                fieldId: field.id,
                lat,
                lon,
                value: last.ndvi_mean,
                unit: 'NDVI',
                measuredAt: `${last.date}T12:00:00`,
                source: 'weather',
                label: 'Sentinel-2',
              };
              return point;
            } catch {
              return null;
            }
          }));
          next.ndvi = rows.filter((row): row is FieldPoint => row != null);
        }
        if (!cancelled) setPoints(next);
      } catch (err) {
        if (!cancelled) setLayerError(err instanceof Error ? err.message : 'Не удалось загрузить слой');
      } finally {
        if (!cancelled) setLayerLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [weatherOn, ndviOn, geometries]);

  const reference = useMemo(() => new Date(), [points]);

  const toggleLayer = (metric: HeatMetric) => {
    const on = metrics.includes(metric);
    const nextMetrics = on ? metrics.filter((item) => item !== metric) : [...metrics, metric];
    const nextFill = on
      ? (fill === metric ? nextMetrics[nextMetrics.length - 1] ?? null : fill)
      : metric;
    setMetrics(nextMetrics);
    setFill(nextFill);
  };

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-neutral-900">Поля</h2>
        <Link href="/fields" className="text-sm text-neutral-500 hover:text-neutral-900 transition-colors">
          Все поля →
        </Link>
      </div>

      <div className="bg-white border border-neutral-200 p-4">
        {loading && <div className="w-full h-[420px] bg-neutral-100 animate-pulse rounded-lg" />}

        {error && !loading && <p className="text-sm text-red-600 py-8 text-center">{error}</p>}

        {!loading && !error && fieldCount === 0 && (
          <div className="py-12 text-center">
            <p className="text-sm text-neutral-500 mb-3">Поля ещё не добавлены</p>
            <Link href="/fields" className="text-sm font-medium text-neutral-900 hover:underline">
              Перейти к полям
            </Link>
          </div>
        )}

        {!loading && !error && fieldCount > 0 && geometries.length === 0 && (
          <div className="py-12 text-center">
            <p className="text-sm text-neutral-500 mb-3">У полей нет координат для отображения на карте</p>
            <Link href="/fields" className="text-sm font-medium text-neutral-900 hover:underline">
              Настроить координаты
            </Link>
          </div>
        )}

        {!loading && !error && geometries.length > 0 && (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-4 text-sm text-neutral-700" role="group" aria-label="Слои карты">
              {LAYERS.map((layer) => (
                <label key={layer.value} className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={metrics.includes(layer.value)}
                    onChange={() => toggleLayer(layer.value)}
                    className="w-4 h-4 accent-neutral-900"
                  />
                  {layer.label}
                </label>
              ))}
              {layerLoading && <span className="text-neutral-500">Загрузка слоя…</span>}
            </div>
            {layerError && <p className="mb-3 text-sm text-red-600">{layerError}</p>}
            <FieldHeatMap
              fields={geometries}
              metrics={metrics}
              fillMetric={fill}
              points={points}
              reference={reference}
              height="420px"
              onFieldClick={() => router.push('/fields')}
            />
            <p className="text-xs text-neutral-500 mt-3">
              На карте: {geometries.length} из {fieldCount} полей. Заливка — последний включённый слой, остальные значения показываются рядом.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
