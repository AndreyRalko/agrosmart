'use client';

import { FormEvent, useState } from 'react';
import { createSensorReading } from '@/lib/api/field/sensor';
import { parseDrfError } from '@/lib/utils/drf-errors';
import type { FieldSensor } from '@/lib/types/field/sensor';
import {
  ErrorBox, FieldError, inputClass, inputErrorClass, primaryButtonClass, secondaryButtonClass,
} from '@/components/ui/form';

interface SensorValuesModalProps {
  sensor: FieldSensor;
  onClose: () => void;
  onSaved: () => void;
}

function toNumber(raw: string): number | null {
  const v = raw.trim().replace(',', '.');
  return v === '' ? null : Number(v);
}

/** Ручной ввод значений датчика (в том числе для датчика «из погоды»: свежее по времени значение побеждает). */
export default function SensorValuesModal({ sensor, onClose, onSaved }: SensorValuesModalProps) {
  const [temperature, setTemperature] = useState('');
  const [humidity, setHumidity] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const t = toNumber(temperature);
    const h = toNumber(humidity);
    if (t === null && h === null) next.temperature = 'Укажите температуру и/или влажность';
    if (t !== null && (Number.isNaN(t) || t < -60 || t > 70)) next.temperature = 'Температура: от −60 до +70';
    if (h !== null && (Number.isNaN(h) || h < 0 || h > 100)) next.humidity = 'Влажность: от 0 до 100';
    setErrors(next);
    setMessage('');
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await createSensorReading(sensor.id, {
        ...(t !== null ? { temperature: t.toFixed(2) } : {}),
        ...(h !== null ? { humidity: h.toFixed(2) } : {}),
      });
      onSaved();
    } catch (err) {
      const parsed = parseDrfError(err, ['temperature', 'humidity', 'measured_at'], 'Не удалось сохранить значения');
      setErrors(parsed.fields);
      setMessage(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="bg-white w-full max-w-sm p-6 space-y-4">
        <h2 className="text-lg font-semibold text-neutral-900">Ввести значения</h2>
        <p className="text-sm text-neutral-500">Датчик «{sensor.name}». Значения запишутся на текущий момент как ручные.</p>
        <ErrorBox message={message} />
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
        <FieldError message={errors.measured_at} />
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className={`${secondaryButtonClass} flex-1`}>Отмена</button>
          <button type="submit" disabled={saving} className={`${primaryButtonClass} flex-1`}>{saving ? 'Сохранение…' : 'Сохранить'}</button>
        </div>
      </form>
    </div>
  );
}
