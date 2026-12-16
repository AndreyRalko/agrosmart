'use client';

import { describeMetric, VALUE_SOURCE_LABEL } from '@/lib/utils/sensors';
import type { FieldSensor } from '@/lib/types/field/sensor';
import { secondaryButtonClass } from '@/components/ui/form';

interface SensorPopupProps {
  sensor: FieldSensor;
  fieldNo: string;
  moving: boolean;
  busy: boolean;
  onEnterValues: () => void;
  onToggleMove: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Карточка датчика поверх карты: значения с источником и временем, действия. */
export default function SensorPopup({ sensor, fieldNo, moving, busy, onEnterValues, onToggleMove, onDelete, onClose }: SensorPopupProps) {
  return (
    <div className="absolute top-3 right-3 z-20 w-80 bg-white border border-neutral-200 shadow-md p-4 text-sm">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div>
          <div className="font-semibold text-neutral-900">{sensor.name}</div>
          <div className="text-xs text-neutral-500">Поле №{fieldNo} · значения: {VALUE_SOURCE_LABEL[sensor.value_source].toLowerCase()}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Закрыть" className="text-neutral-400 hover:text-neutral-700">✕</button>
      </div>
      <dl className="space-y-1.5 mb-3">
        <div>
          <dt className="text-xs text-neutral-500">Температура</dt>
          <dd className="text-neutral-900">{describeMetric(sensor, 'temperature')}</dd>
        </div>
        <div>
          <dt className="text-xs text-neutral-500">Влажность</dt>
          <dd className="text-neutral-900">{describeMetric(sensor, 'humidity')}</dd>
        </div>
        <div className="text-xs text-neutral-400">{Number(sensor.lat).toFixed(6)}, {Number(sensor.lon).toFixed(6)}</div>
      </dl>
      {moving && <p className="mb-2 text-xs text-amber-700">Перетащите оранжевый маркер на новое место внутри поля.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onEnterValues} disabled={busy} className={secondaryButtonClass}>Ввести значения</button>
        <button type="button" onClick={onToggleMove} disabled={busy} className={secondaryButtonClass}>{moving ? 'Готово' : 'Переместить'}</button>
        <button type="button" onClick={onDelete} disabled={busy} className="px-4 py-2 border border-red-200 text-red-600 text-sm font-medium hover:bg-red-50 disabled:text-neutral-400 transition-colors">Удалить</button>
      </div>
    </div>
  );
}
