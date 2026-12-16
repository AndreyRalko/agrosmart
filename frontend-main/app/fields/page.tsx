'use client';

import { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { getAllFields } from '@/lib/api/field/field';
import { loadFieldPoints } from '@/lib/api/field/field-points';
import { deleteFieldSensor, updateFieldSensor } from '@/lib/api/field/sensor';
import { useTranslation } from '@/lib/hooks/useTranslation';
import { parseDrfError } from '@/lib/utils/drf-errors';
import { pointInPolygon } from '@/lib/utils/heatmap';
import type { Field } from '@/lib/types/field/field';
import type { FieldGeometry, FieldPoint, HeatMetric } from '@/lib/types/map/field-point';
import type { FieldSensor } from '@/lib/types/field/sensor';
import CreateFieldSidebar from '@/components/field/CreateFieldSidebar';
import EditFieldSidebar from '@/components/field/EditFieldSidebar';
import SensorFormModal from '@/components/field/SensorFormModal';
import SensorPopup from '@/components/field/SensorPopup';
import SensorValuesModal from '@/components/field/SensorValuesModal';

// Динамический импорт карты
const FieldHeatMap = dynamic(() => import('@/components/maps/FieldHeatMap'), {
  ssr: false,
  loading: () => <div className="w-full h-[500px] bg-neutral-100 animate-pulse rounded-lg" />
});

const LAYER_KEY = 'fields.heatmap.layers';
const LAYER_OPTIONS: { value: HeatMetric; label: string }[] = [
  { value: 'temperature', label: 'Температура' },
  { value: 'humidity', label: 'Влажность' },
];
const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** metrics — включённые слои, fill — слой заливки (включённый последним). */
interface LayerState {
  metrics: HeatMetric[];
  fill: HeatMetric | null;
}
const isMetric = (v: unknown): v is HeatMetric => v === 'temperature' || v === 'humidity';

function readStoredLayers(): LayerState {
  try {
    const raw = JSON.parse(localStorage.getItem(LAYER_KEY) ?? 'null');
    const metrics: HeatMetric[] = Array.isArray(raw?.metrics) ? raw.metrics.filter(isMetric) : [];
    const fill: HeatMetric | null = isMetric(raw?.fill) && metrics.includes(raw.fill) ? raw.fill : metrics[metrics.length - 1] ?? null;
    return { metrics, fill };
  } catch {
    return { metrics: [], fill: null };
  }
}

export default function FieldsPage() {
  const { t } = useTranslation();
  const [fields, setFields] = useState<Field[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreateSidebarOpen, setIsCreateSidebarOpen] = useState(false);
  const [isEditSidebarOpen, setIsEditSidebarOpen] = useState(false);
  const [selectedField, setSelectedField] = useState<Field | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [searchNo, setSearchNo] = useState('');
  const [showMap, setShowMap] = useState(false);

  // Слой тепловой карты
  const [layers, setLayers] = useState<LayerState>(readStoredLayers);
  const [atDate, setAtDate] = useState('');
  const [atHour, setAtHour] = useState(12);
  const [weather, setWeather] = useState<Record<HeatMetric, FieldPoint[]>>({ temperature: [], humidity: [], ndvi: [] });
  const [weatherReference, setWeatherReference] = useState<Date>(() => new Date());
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState('');
  const [weatherFailed, setWeatherFailed] = useState(0);
  const [weatherReload, setWeatherReload] = useState(0);

  // Датчики на карте
  const [sensors, setSensors] = useState<FieldSensor[]>([]);
  const [addMode, setAddMode] = useState(false);
  const [sensorForm, setSensorForm] = useState<{ fieldId?: number; lat?: number; lon?: number } | null>(null);
  const [selectedSensorId, setSelectedSensorId] = useState<number | null>(null);
  const [movingSensorId, setMovingSensorId] = useState<number | null>(null);
  const [valuesSensor, setValuesSensor] = useState<FieldSensor | null>(null);
  const [sensorBusy, setSensorBusy] = useState(false);
  const [sensorHint, setSensorHint] = useState('');

  useEffect(() => {
    loadFields();
  }, []);

  const toggleLayer = (metric: HeatMetric) => {
    const on = layers.metrics.includes(metric);
    const metrics = on ? layers.metrics.filter(m => m !== metric) : [...layers.metrics, metric];
    // Заливка — по последней включённой
    const fill = on ? (layers.fill === metric ? metrics[metrics.length - 1] ?? null : layers.fill) : metric;
    const next = { metrics, fill };
    setLayers(next);
    try {
      localStorage.setItem(LAYER_KEY, JSON.stringify(next));
    } catch {
      // localStorage недоступен (приватный режим и т.п.) — выбор просто не запоминается
    }
  };
  const anyLayer = layers.metrics.length > 0;

  // Выбранный момент; пустая дата — последние значения
  const at = useMemo(() => {
    if (!atDate) return null;
    const d = new Date(`${atDate}T${String(atHour).padStart(2, '0')}:00:00`);
    return isNaN(d.getTime()) ? null : d;
  }, [atDate, atHour]);

  const loadFields = async (no?: string) => {
    try {
      setLoading(true);
      setFields(await getAllFields(no));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load fields';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSuccess = () => {
    loadFields();
  };

  const handleEditSuccess = () => {
    loadFields();
  };

  const handleEditClick = (field: Field) => {
    setSelectedField(field);
    setIsEditSidebarOpen(true);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadFields(searchNo || undefined);
  };

  const handleClearSearch = () => {
    setSearchNo('');
    loadFields();
  };

  const toggleSort = () => {
    setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
  };

  const sortedFields = [...fields].sort((a, b) => {
    return sortOrder === 'asc' ? a.id - b.id : b.id - a.id;
  });

  // Функция для создания координат из пары lat/lon полей
  const makeCoordinates = (lat: string, lon: string): [number, number] | null => {
    try {
      const latNum = parseFloat(lat);
      const lonNum = parseFloat(lon);
      if (!isNaN(latNum) && !isNaN(lonNum) && latNum !== 0 && lonNum !== 0) {
        return [latNum, lonNum];
      }
    } catch (e) {
      console.error('Failed to parse coordinates:', lat, lon);
    }
    return null;
  };

  // Создаем маркеры и полигоны для карты
  const getMapData = () => {
    const polygons: Array<{
      coordinates: [number, number][];
      hint?: string;
      balloon?: string;
      fieldId: number;
    }> = [];

    fields.forEach(field => {
      const topLeft = makeCoordinates(field.pos_top_left_lat, field.pos_top_left_lon);
      const topRight = makeCoordinates(field.pos_top_right_lat, field.pos_top_right_lon);
      const bottomLeft = makeCoordinates(field.pos_bottom_left_lat, field.pos_bottom_left_lon);
      const bottomRight = makeCoordinates(field.pos_bottom_right_lat, field.pos_bottom_right_lon);

      if (topLeft && topRight && bottomLeft && bottomRight) {
        // Добавляем полигон поля
        polygons.push({
          coordinates: [topLeft, topRight, bottomRight, bottomLeft],
          hint: `Поле №${field.no}`,
          balloon: `<strong>Поле №${field.no}</strong><br/>Площадь: ${field.square} га<br/><em>Нажмите для редактирования</em>`,
          fieldId: field.id
        });
      }
    });

    // Вычисляем центр карты (среднее всех координат)
    let center: [number, number] = [43.238293, 76.889709]; // Алматы по умолчанию
    
    if (polygons.length > 0) {
      const allCoords = polygons.flatMap(p => p.coordinates);
      const avgLat = allCoords.reduce((sum, c) => sum + c[0], 0) / allCoords.length;
      const avgLng = allCoords.reduce((sum, c) => sum + c[1], 0) / allCoords.length;
      center = [avgLat, avgLng];
    }

    return { polygons, center };
  };

  const mapData = getMapData();

  const geometries = useMemo<FieldGeometry[]>(
    () => mapData.polygons.map(p => ({
      id: p.fieldId,
      no: fields.find(f => f.id === p.fieldId)?.no ?? '',
      square: fields.find(f => f.id === p.fieldId)?.square ?? 0,
      polygon: p.coordinates,
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fields],
  );

  // Значения на карте: датчики поля, а для полей без датчиков (при включённом слое) — погода центра
  useEffect(() => {
    if (!showMap || geometries.length === 0) return;
    let cancelled = false;
    setWeatherLoading(true);
    setWeatherError('');
    loadFieldPoints(geometries, at, { weatherFallback: anyLayer })
      .then(res => {
        if (cancelled) return;
        setWeather(res.points);
        setSensors(res.sensors);
        setWeatherFailed(res.failed);
        setWeatherReference(at ?? new Date());
      })
      .catch(err => {
        if (!cancelled) setWeatherError(parseDrfError(err, [], 'Не удалось загрузить данные карты').message);
      })
      .finally(() => { if (!cancelled) setWeatherLoading(false); });
    return () => { cancelled = true; };
  }, [showMap, anyLayer, geometries, at, weatherReload]);

  const reloadMapData = () => setWeatherReload(n => n + 1);
  const selectedSensor = sensors.find(s => s.id === selectedSensorId) ?? null;

  // Клик по карте в режиме добавления: определяем поле по точке; вне полей — подсказка
  const handleMapClick = (lat: number, lon: number) => {
    const field = geometries.find(g => pointInPolygon(lat, lon, g.polygon));
    if (!field) {
      setSensorHint('Точка вне полей: датчик можно поставить только внутри контура поля.');
      return;
    }
    setSensorHint('');
    setAddMode(false);
    setSensorForm({ fieldId: field.id, lat, lon });
  };

  // Перетаскивание маркера: точка должна остаться внутри своего поля, иначе маркер возвращается на место
  const handleSensorMove = async (sensorId: number, lat: number, lon: number) => {
    const sensor = sensors.find(s => s.id === sensorId);
    const field = geometries.find(g => g.id === sensor?.field);
    const revert = () => setSensors(prev => [...prev]);
    if (!sensor || !field) return revert();
    if (!pointInPolygon(lat, lon, field.polygon)) {
      setSensorHint('Датчик нельзя вынести за контур своего поля.');
      return revert();
    }
    setSensorBusy(true);
    try {
      await updateFieldSensor(sensorId, { lat: lat.toFixed(6), lon: lon.toFixed(6) });
      setSensorHint('');
      reloadMapData();
    } catch (err) {
      setSensorHint(parseDrfError(err, ['lat', 'lon'], 'Не удалось переместить датчик').message);
      revert();
    } finally {
      setSensorBusy(false);
    }
  };

  const handleSensorDelete = async (sensor: FieldSensor) => {
    if (!window.confirm(`Удалить датчик «${sensor.name}» вместе с историей значений?`)) return;
    setSensorBusy(true);
    try {
      await deleteFieldSensor(sensor.id);
      setSelectedSensorId(null);
      setMovingSensorId(null);
      reloadMapData();
    } catch (err) {
      setSensorHint(parseDrfError(err, [], 'Не удалось удалить датчик').message);
    } finally {
      setSensorBusy(false);
    }
  };

  const handlePolygonClick = (fieldId: number) => {
    const field = fields.find(f => f.id === fieldId);
    if (field) {
      handleEditClick(field);
    }
  };

  if (loading) {
    return (
      <div className="p-4 md:p-8">
        <h1 className="text-xl font-semibold text-neutral-900 mb-6">Поля</h1>
        <div className="bg-white border border-neutral-200 p-8">
          <p className="text-sm text-neutral-500">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 md:p-8">
        <h1 className="text-xl font-semibold text-neutral-900 mb-6">Поля</h1>
        <div className="bg-white border border-neutral-200 p-8">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8">
      <div className="mb-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold text-neutral-900">Поля</h1>
          <div className="flex gap-2">
            <button
              onClick={() => setShowMap(!showMap)}
              className="px-4 py-2 bg-white border border-neutral-300 text-neutral-700 text-sm font-medium hover:bg-neutral-50 flex items-center gap-2 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
              </svg>
              {showMap ? 'Скрыть карту' : 'Показать карту'}
            </button>
            <button
              onClick={() => setIsCreateSidebarOpen(true)}
              className="px-4 py-2 bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800 flex items-center gap-2 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              {t('create')}
            </button>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="flex-1 relative">
            <input
              type="text"
              value={searchNo}
              onChange={(e) => setSearchNo(e.target.value)}
              placeholder="Поиск по номеру поля..."
              className="w-full px-3 py-2 bg-white border border-neutral-300 text-neutral-900 text-sm focus:outline-none focus:border-neutral-900 transition-colors pr-8"
            />
            {searchNo && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800 transition-colors"
          >
            {t('search')}
          </button>
        </form>
      </div>

      {/* Карта */}
      {showMap && (
        <div className="mb-6 bg-white border border-neutral-200 p-4">
          <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded text-sm text-blue-900">
            💡 <strong>Совет:</strong> Нажмите на любое поле на карте, чтобы открыть его редактирование
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-4 text-sm text-neutral-700" role="group" aria-label="Слои карты">
              {LAYER_OPTIONS.map(o => (
                <label key={o.value} className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={layers.metrics.includes(o.value)}
                    onChange={() => toggleLayer(o.value)}
                    className="w-4 h-4 accent-neutral-900"
                  />
                  {o.label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => { setAddMode(m => !m); setSensorHint(''); setMovingSensorId(null); }}
                className={`px-3 py-1.5 border text-sm transition-colors ${addMode ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'}`}
              >
                {addMode ? 'Отменить добавление' : 'Добавить датчик'}
              </button>
              <button
                type="button"
                onClick={() => { setAddMode(false); setSensorForm({}); }}
                disabled={geometries.length === 0}
                className="px-3 py-1.5 border border-neutral-300 bg-white text-sm text-neutral-700 hover:bg-neutral-50 disabled:text-neutral-400"
              >
                Датчик по координатам
              </button>
            </div>
            {anyLayer && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-neutral-700">
                <input
                  type="date"
                  value={atDate}
                  onChange={e => setAtDate(e.target.value)}
                  aria-label="Дата"
                  className="px-2 py-1.5 bg-white border border-neutral-300 text-sm focus:outline-none focus:border-neutral-900"
                />
                <select
                  value={atHour}
                  onChange={e => setAtHour(Number(e.target.value))}
                  disabled={!atDate}
                  aria-label="Час"
                  className="px-2 py-1.5 bg-white border border-neutral-300 text-sm focus:outline-none focus:border-neutral-900 disabled:opacity-50"
                >
                  {HOURS.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                </select>
                {atDate ? (
                  <button type="button" onClick={() => setAtDate('')} className="px-2 py-1.5 border border-neutral-300 bg-white hover:bg-neutral-50">
                    Сейчас
                  </button>
                ) : (
                  <span className="text-neutral-500">последние значения</span>
                )}
                {weatherLoading && <span className="text-neutral-500">Загрузка…</span>}
              </div>
            )}
          </div>
          {addMode && <p className="mb-3 text-sm text-neutral-700">Кликните по полю на карте, чтобы поставить датчик.</p>}
          {sensorHint && <p className="mb-3 text-sm text-amber-700">{sensorHint}</p>}
          {weatherError && (
            <div className="mb-3 p-3 bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-3">
              <span className="whitespace-pre-line">{weatherError}</span>
              <button type="button" onClick={() => setWeatherReload(n => n + 1)} className="px-3 py-1 border border-red-300 bg-white hover:bg-red-100">
                Повторить
              </button>
            </div>
          )}
          {!weatherError && weatherFailed > 0 && (
            <p className="mb-3 text-sm text-amber-700">Не удалось получить данные по полям: {weatherFailed}</p>
          )}
          <div className="relative">
            <FieldHeatMap
              fields={geometries}
              metrics={layers.metrics}
              fillMetric={layers.fill}
              points={weather}
              reference={weatherReference}
              height="500px"
              onFieldClick={handlePolygonClick}
              sensors={sensors}
              addMode={addMode}
              movingSensorId={movingSensorId}
              onMapClick={handleMapClick}
              onSensorClick={id => { setSelectedSensorId(id); setMovingSensorId(null); }}
              onSensorMove={handleSensorMove}
            />
            {selectedSensor && (
              <SensorPopup
                sensor={selectedSensor}
                fieldNo={geometries.find(g => g.id === selectedSensor.field)?.no ?? ''}
                moving={movingSensorId === selectedSensor.id}
                busy={sensorBusy}
                onEnterValues={() => setValuesSensor(selectedSensor)}
                onToggleMove={() => setMovingSensorId(id => (id === selectedSensor.id ? null : selectedSensor.id))}
                onDelete={() => handleSensorDelete(selectedSensor)}
                onClose={() => { setSelectedSensorId(null); setMovingSensorId(null); }}
              />
            )}
          </div>
          {anyLayer && (
            <p className="mt-2 text-xs text-neutral-500">
              Источник: значения датчиков поля; для полей без датчиков — прогноз погоды, одна точка на поле (центр).
            </p>
          )}
        </div>
      )}

      {/* Мобильная версия */}
      <div className="md:hidden space-y-3">
        {sortedFields.map((field) => (
          <div key={field.id} className="bg-white border border-neutral-200 p-4">
            <div className="flex items-start justify-between mb-3">
              <div className="flex-1">
                <div className="text-xs text-neutral-500 mb-1">ID: {field.id}</div>
                <div className="text-sm font-medium text-neutral-900">
                  Поле №{field.no}
                </div>
              </div>
              <button
                onClick={() => handleEditClick(field)}
                className="text-neutral-600 hover:text-neutral-900 transition-colors ml-2"
                aria-label={t('edit')}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
            </div>
            <div className="space-y-1 text-xs">
              <div>
                <span className="text-neutral-500">Площадь:</span>{' '}
                <span className="text-neutral-900">{field.square}</span>
              </div>
              <div className="mt-2 pt-2 border-t border-neutral-200">
                <div className="text-neutral-600 font-medium mb-1">Координаты:</div>
                <div className="grid grid-cols-2 gap-1">
                  <div>
                    <span className="text-neutral-500">Верх лево:</span>{' '}
                    <span className="text-neutral-900">{field.pos_top_left_lat}, {field.pos_top_left_lon}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500">Верх право:</span>{' '}
                    <span className="text-neutral-900">{field.pos_top_right_lat}, {field.pos_top_right_lon}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500">Низ лево:</span>{' '}
                    <span className="text-neutral-900">{field.pos_bottom_left_lat}, {field.pos_bottom_left_lon}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500">Низ право:</span>{' '}
                    <span className="text-neutral-900">{field.pos_bottom_right_lat}, {field.pos_bottom_right_lon}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}

        {sortedFields.length === 0 && (
          <div className="bg-white border border-neutral-200 p-8 text-center text-sm text-neutral-500">
            {t('noData')}
          </div>
        )}
      </div>
      
      {/* Десктопная версия */}
      <div className="hidden md:block bg-white border border-neutral-200">
        <table className="min-w-full divide-y divide-neutral-200">
          <thead className="bg-neutral-50">
            <tr>
              <th 
                className="px-6 py-3 text-left text-xs font-medium text-neutral-600 uppercase tracking-wider cursor-pointer hover:bg-neutral-100 transition-colors select-none"
                onClick={toggleSort}
              >
                <div className="flex items-center gap-2">
                  ID
                  <svg 
                    className={`w-4 h-4 transition-transform ${sortOrder === 'desc' ? 'rotate-180' : ''}`}
                    fill="none" 
                    stroke="currentColor" 
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                  </svg>
                </div>
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-neutral-600 uppercase tracking-wider">
                Номер
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-neutral-600 uppercase tracking-wider">
                Площадь
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-neutral-600 uppercase tracking-wider">
                Координаты
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-neutral-600 uppercase tracking-wider">
                {t('actions')}
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-neutral-200">
            {sortedFields.map((field) => (
              <tr key={field.id} className="hover:bg-neutral-50 transition-colors">
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm text-neutral-900">{field.id}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm font-medium text-neutral-900">{field.no}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm text-neutral-900">{field.square}</div>
                </td>
                <td className="px-6 py-4">
                  <div className="text-xs text-neutral-600 space-y-0.5">
                    <div>↖ {field.pos_top_left_lat}, {field.pos_top_left_lon} | ↗ {field.pos_top_right_lat}, {field.pos_top_right_lon}</div>
                    <div>↙ {field.pos_bottom_left_lat}, {field.pos_bottom_left_lon} | ↘ {field.pos_bottom_right_lat}, {field.pos_bottom_right_lon}</div>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <button
                    onClick={() => handleEditClick(field)}
                    className="text-neutral-600 hover:text-neutral-900 transition-colors"
                    aria-label={t('edit')}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {sortedFields.length === 0 && (
          <div className="p-8 text-center text-sm text-neutral-500">
            {t('noData')}
          </div>
        )}
      </div>

      <CreateFieldSidebar
        isOpen={isCreateSidebarOpen}
        onClose={() => setIsCreateSidebarOpen(false)}
        onSuccess={handleCreateSuccess}
      />

      {sensorForm && (
        <SensorFormModal
          key={`${sensorForm.fieldId ?? 'x'}-${sensorForm.lat ?? ''}-${sensorForm.lon ?? ''}`}
          fields={geometries}
          fixedFieldId={sensorForm.fieldId}
          initial={sensorForm.lat !== undefined && sensorForm.lon !== undefined ? { lat: sensorForm.lat, lon: sensorForm.lon } : null}
          onClose={() => setSensorForm(null)}
          onSaved={() => { setSensorForm(null); reloadMapData(); }}
        />
      )}
      {valuesSensor && (
        <SensorValuesModal sensor={valuesSensor} onClose={() => setValuesSensor(null)} onSaved={() => { setValuesSensor(null); reloadMapData(); }} />
      )}

      <EditFieldSidebar
        isOpen={isEditSidebarOpen}
        field={selectedField}
        onClose={() => setIsEditSidebarOpen(false)}
        onSuccess={handleEditSuccess}
        onSensorsChanged={reloadMapData}
      />
    </div>
  );
}