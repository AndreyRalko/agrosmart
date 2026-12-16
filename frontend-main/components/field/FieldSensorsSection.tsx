'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { deleteFieldSensor, getFieldSensors } from '@/lib/api/field/sensor';
import { parseDrfError } from '@/lib/utils/drf-errors';
import { describeMetric, VALUE_SOURCE_LABEL } from '@/lib/utils/sensors';
import type { Field } from '@/lib/types/field/field';
import type { FieldGeometry } from '@/lib/types/map/field-point';
import type { FieldSensor } from '@/lib/types/field/sensor';
import SensorFormModal from '@/components/field/SensorFormModal';
import SensorValuesModal from '@/components/field/SensorValuesModal';
import { ErrorBox } from '@/components/ui/form';

/** Контур поля [lat, lon]: TL, TR, BR, BL; null, если какой-то угол не задан. */
function fieldGeometry(field: Field): FieldGeometry | null {
  const corners = [
    [field.pos_top_left_lat, field.pos_top_left_lon],
    [field.pos_top_right_lat, field.pos_top_right_lon],
    [field.pos_bottom_right_lat, field.pos_bottom_right_lon],
    [field.pos_bottom_left_lat, field.pos_bottom_left_lon],
  ].map(([a, b]) => [parseFloat(a), parseFloat(b)] as [number, number]);
  if (corners.some(([a, b]) => !Number.isFinite(a) || !Number.isFinite(b) || (a === 0 && b === 0))) return null;
  return { id: field.id, no: field.no, square: field.square, polygon: corners };
}

/** Список датчиков в карточке поля: значения с источником и временем, ввод значений, добавление, удаление. */
export default function FieldSensorsSection({ field, onChanged }: { field: Field; onChanged?: () => void }) {
  const [sensors, setSensors] = useState<FieldSensor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [valuesFor, setValuesFor] = useState<FieldSensor | null>(null);
  const geometry = useMemo(() => fieldGeometry(field), [field]);

  const load = useCallback(async () => {
    try {
      setSensors(await getFieldSensors(field.id));
      setError('');
    } catch (err) {
      setError(parseDrfError(err, [], 'Не удалось загрузить датчики').message);
    } finally {
      setLoading(false);
    }
  }, [field.id]);

  useEffect(() => { load(); }, [load]);

  const remove = async (sensor: FieldSensor) => {
    if (!window.confirm(`Удалить датчик «${sensor.name}» вместе с историей значений?`)) return;
    try {
      await deleteFieldSensor(sensor.id);
      await load();
      onChanged?.();
    } catch (err) {
      setError(parseDrfError(err, [], 'Не удалось удалить датчик').message);
    }
  };

  return (
    <div className="border-t border-neutral-200 pt-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-neutral-900">Датчики</h3>
        <button
          type="button"
          onClick={() => setAdding(true)}
          disabled={!geometry}
          title={geometry ? undefined : 'Сначала задайте контур поля'}
          className="px-3 py-1.5 border border-neutral-300 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:text-neutral-400"
        >
          + Добавить
        </button>
      </div>
      <ErrorBox message={error} />
      {loading ? (
        <p className="text-xs text-neutral-500">Загрузка…</p>
      ) : sensors.length === 0 ? (
        <p className="text-xs text-neutral-500">Датчиков нет. Без них карта берёт погоду по центру поля.</p>
      ) : (
        <ul className="space-y-2">
          {sensors.map(s => (
            <li key={s.id} className="border border-neutral-200 p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-neutral-900">
                    {s.name}{!s.is_active && <span className="ml-2 text-neutral-400">(отключён)</span>}
                  </div>
                  <div className="text-neutral-500">Значения: {VALUE_SOURCE_LABEL[s.value_source].toLowerCase()} · {Number(s.lat).toFixed(5)}, {Number(s.lon).toFixed(5)}</div>
                </div>
                <div className="flex gap-3 shrink-0">
                  <button type="button" onClick={() => setValuesFor(s)} className="text-neutral-600 hover:text-neutral-900 underline">Ввести значения</button>
                  <button type="button" onClick={() => remove(s)} className="text-red-600 hover:text-red-800 underline">Удалить</button>
                </div>
              </div>
              <div className="mt-2 space-y-0.5 text-neutral-700">
                <div>Температура: {describeMetric(s, 'temperature')}</div>
                <div>Влажность: {describeMetric(s, 'humidity')}</div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {adding && geometry && (
        <SensorFormModal
          fields={[geometry]}
          fixedFieldId={field.id}
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); load(); onChanged?.(); }}
        />
      )}
      {valuesFor && (
        <SensorValuesModal sensor={valuesFor} onClose={() => setValuesFor(null)} onSaved={() => { setValuesFor(null); load(); onChanged?.(); }} />
      )}
    </div>
  );
}
