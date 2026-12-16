'use client';

import { FormEvent, useState } from 'react';
import { createFieldSensor } from '@/lib/api/field/sensor';
import { parseDrfError } from '@/lib/utils/drf-errors';
import { pointInPolygon } from '@/lib/utils/heatmap';
import type { FieldGeometry } from '@/lib/types/map/field-point';
import type { SensorValueSource } from '@/lib/types/field/sensor';
import {
  ErrorBox, FieldError, inputClass, inputErrorClass, primaryButtonClass, secondaryButtonClass,
} from '@/components/ui/form';

interface SensorFormModalProps {
  fields: FieldGeometry[];
  /** Поле уже выбрано (клик по карте или карточка поля) — менять нельзя. */
  fixedFieldId?: number;
  initial?: { lat: number; lon: number } | null;
  onClose: () => void;
  onSaved: () => void;
}

const KNOWN = ['name', 'lat', 'lon', 'value_source', 'temperature', 'humidity'];

/** Число из поля ввода: пусто → null, нечисло → NaN. Запятая допустима. */
function toNumber(raw: string): number | null {
  const v = raw.trim().replace(',', '.');
  return v === '' ? null : Number(v);
}

export default function SensorFormModal({ fields, fixedFieldId, initial, onClose, onSaved }: SensorFormModalProps) {
  const [fieldId, setFieldId] = useState<number>(fixedFieldId ?? fields[0]?.id ?? 0);
  const [name, setName] = useState('');
  const [lat, setLat] = useState(initial ? initial.lat.toFixed(6) : '');
  const [lon, setLon] = useState(initial ? initial.lon.toFixed(6) : '');
  const [source, setSource] = useState<SensorValueSource>('weather');
  const [temperature, setTemperature] = useState('');
  const [humidity, setHumidity] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const latN = toNumber(lat);
    const lonN = toNumber(lon);
    const tempN = toNumber(temperature);
    const humN = toNumber(humidity);
    const field = fields.find(f => f.id === fieldId);

    if (!name.trim()) next.name = 'Укажите название';
    if (!field) next.field = 'Выберите поле';
    if (latN === null || Number.isNaN(latN) || latN < -90 || latN > 90) next.lat = 'Широта: число от −90 до 90';
    if (lonN === null || Number.isNaN(lonN) || lonN < -180 || lonN > 180) next.lon = 'Долгота: число от −180 до 180';
    if (!next.lat && !next.lon && field && !pointInPolygon(latN!, lonN!, field.polygon)) {
      next.lat = 'Точка должна быть внутри контура поля';
    }
    if (source === 'manual') {
      if (tempN === null && humN === null) next.temperature = 'Укажите температуру и/или влажность';
      if (tempN !== null && (Number.isNaN(tempN) || tempN < -60 || tempN > 70)) next.temperature = 'Температура: от −60 до +70';
      if (humN !== null && (Number.isNaN(humN) || humN < 0 || humN > 100)) next.humidity = 'Влажность: от 0 до 100';
    }
    setErrors(next);
    setMessage('');
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await createFieldSensor(fieldId, {
        name: name.trim(),
        lat: latN!.toFixed(6),
        lon: lonN!.toFixed(6),
        value_source: source,
        ...(source === 'manual' ? {
          temperature: tempN === null ? null : tempN.toFixed(2),
          humidity: humN === null ? null : humN.toFixed(2),
        } : {}),
      });
      onSaved();
    } catch (err) {
      const parsed = parseDrfError(err, KNOWN, 'Не удалось добавить датчик');
      setErrors(parsed.fields);
      setMessage(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="bg-white w-full max-w-md max-h-full overflow-y-auto p-6 space-y-4">
        <h2 className="text-lg font-semibold text-neutral-900">Добавить датчик</h2>
        <ErrorBox message={message} />

        <div>
          <label className="block text-sm font-medium text-neutral-700 mb-1.5">Поле</label>
          <select
            value={fieldId}
            onChange={e => setFieldId(Number(e.target.value))}
            disabled={fixedFieldId !== undefined}
            className={errors.field ? inputErrorClass : inputClass}
          >
            {fields.map(f => <option key={f.id} value={f.id}>Поле №{f.no}</option>)}
          </select>
          <FieldError message={errors.field} />
        </div>

        <div>
          <label className="block text-sm font-medium text-neutral-700 mb-1.5">Название</label>
          <input value={name} onChange={e => setName(e.target.value)} className={errors.name ? inputErrorClass : inputClass} placeholder="Например: Север, у дороги" />
          <FieldError message={errors.name} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1.5">Широта</label>
            <input value={lat} onChange={e => setLat(e.target.value)} inputMode="decimal" className={errors.lat ? inputErrorClass : inputClass} placeholder="43.238293" />
            <FieldError message={errors.lat} />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1.5">Долгота</label>
            <input value={lon} onChange={e => setLon(e.target.value)} inputMode="decimal" className={errors.lon ? inputErrorClass : inputClass} placeholder="76.889709" />
            <FieldError message={errors.lon} />
          </div>
        </div>

        <fieldset>
          <legend className="block text-sm font-medium text-neutral-700 mb-1.5">Значения</legend>
          <div className="flex gap-4 text-sm text-neutral-700">
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="value_source" checked={source === 'weather'} onChange={() => setSource('weather')} /> Из погоды
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="value_source" checked={source === 'manual'} onChange={() => setSource('manual')} /> Вручную
            </label>
          </div>
          <FieldError message={errors.value_source} />
        </fieldset>

        {source === 'weather' ? (
          <p className="text-xs text-neutral-500">Значения подтянутся из погоды по координатам датчика и будут обновляться не чаще раза в час.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1.5">Температура, °C</label>
              <input value={temperature} onChange={e => setTemperature(e.target.value)} inputMode="decimal" className={errors.temperature ? inputErrorClass : inputClass} />
              <FieldError message={errors.temperature} />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1.5">Влажность, %</label>
              <input value={humidity} onChange={e => setHumidity(e.target.value)} inputMode="decimal" className={errors.humidity ? inputErrorClass : inputClass} />
              <FieldError message={errors.humidity} />
            </div>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className={`${secondaryButtonClass} flex-1`}>Отмена</button>
          <button type="submit" disabled={saving} className={`${primaryButtonClass} flex-1`}>{saving ? 'Сохранение…' : 'Добавить'}</button>
        </div>
      </form>
    </div>
  );
}
