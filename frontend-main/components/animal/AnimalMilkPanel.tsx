'use client';

import { FormEvent, useEffect, useState } from 'react';
import { createMilkYield, getAnimalMilkSummary, getMilkYields } from '@/lib/api/animal/group';
import { todayAlmatyIso } from '@/lib/utils/almaty-date';
import { parseDrfError } from '@/lib/utils/drf-errors';
import type { Animal } from '@/lib/types/animal/animal';
import type { AnimalMilkSummary, MilkShift, MilkYield } from '@/lib/types/animal/group';
import SidePanel from '@/components/ui/SidePanel';
import { ErrorBox, FieldError, formatNumber, inputClass, inputErrorClass, primaryButtonClass, secondaryButtonClass, tdClass, thClass } from '@/components/ui/form';
import MilkChart from './MilkChart';

const SHIFT_LABELS: Record<MilkShift, string> = {
  morning: 'Утро',
  day: 'День',
  evening: 'Вечер',
  total: 'За сутки',
};
const SHIFTS = Object.keys(SHIFT_LABELS) as MilkShift[];
const PERIODS = [7, 30, 90];

interface Loaded {
  key: string;
  summary: AnimalMilkSummary | null;
  yields: MilkYield[];
  error: string;
}

function daysAgoIso(days: number): string {
  const d = new Date(`${todayAlmatyIso()}T00:00:00`);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Надои животного: средний суточный надой, график, последнее качество молока, таблица записей и форма ввода. */
export default function AnimalMilkPanel({ animal, onClose }: { animal: Animal | null; onClose: () => void }) {
  const [days, setDays] = useState(30);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const [date, setDate] = useState('');
  const [shift, setShift] = useState<MilkShift>('total');
  const [liters, setLiters] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const key = animal ? `${animal.id}:${days}:${version}` : '';

  useEffect(() => {
    if (!animal) return;
    let alive = true;
    const k = `${animal.id}:${days}:${version}`;
    Promise.allSettled([getAnimalMilkSummary(animal.id, days), getMilkYields(animal.id, daysAgoIso(days - 1))])
      .then(([sum, list]) => {
        if (!alive) return;
        const errors: string[] = [];
        if (sum.status === 'rejected') errors.push(parseDrfError(sum.reason, [], 'Не удалось загрузить сводку').message);
        if (list.status === 'rejected') errors.push(parseDrfError(list.reason, [], 'Не удалось загрузить записи надоя').message);
        setLoaded({
          key: k,
          summary: sum.status === 'fulfilled' ? sum.value : null,
          yields: list.status === 'fulfilled' ? list.value : [],
          error: errors.join('\n'),
        });
      });
    return () => { alive = false; };
  }, [animal, days, version]);

  // Форма начинается заново для каждого открытия панели.
  const animalId = animal?.id ?? null;
  useEffect(() => {
    if (animalId === null) return;
    setDate(todayAlmatyIso());
    setShift('total');
    setLiters('');
    setFormError('');
    setFieldErrors({});
    setDays(30);
  }, [animalId]);

  const current = loaded && loaded.key === key ? loaded : null;
  const loading = animal !== null && current === null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!animal) return;
    const errs: Record<string, string> = {};
    if (!date) errs.date = 'Укажите дату';
    const n = Number(liters);
    if (liters.trim() === '' || !Number.isFinite(n) || n < 0) errs.liters = 'Укажите литры (не меньше 0)';
    if (Object.keys(errs).length) { setFieldErrors(errs); return; }

    setSaving(true);
    setFormError('');
    try {
      await createMilkYield(animal.id, { date, shift, liters: liters.trim() });
      setLiters('');
      setFieldErrors({});
      setVersion(v => v + 1);
    } catch (err) {
      const parsed = parseDrfError(err, ['date', 'shift', 'liters'], 'Не удалось сохранить надой');
      setFieldErrors(parsed.fields);
      setFormError(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  const label = 'block text-xs font-medium text-neutral-700 mb-1.5';
  const q = current?.summary?.latest_quality ?? null;

  return (
    <SidePanel isOpen={animal !== null} title={animal ? `Надои: ${animal.tag}` : ''} onClose={onClose} width={560}>
      {animal && (
        <div className="space-y-5">
          <form onSubmit={handleSubmit} className="space-y-3 border border-neutral-200 p-4" noValidate>
            <p className="text-sm font-medium text-neutral-900">Добавить надой</p>
            <ErrorBox message={formError} />
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={label}>Дата</label>
                <input type="date" value={date} max={todayAlmatyIso()} onChange={e => setDate(e.target.value)} className={fieldErrors.date ? inputErrorClass : inputClass} />
                <FieldError message={fieldErrors.date} />
              </div>
              <div>
                <label className={label}>Смена</label>
                <select value={shift} onChange={e => setShift(e.target.value as MilkShift)} className={fieldErrors.shift ? inputErrorClass : inputClass}>
                  {SHIFTS.map(s => <option key={s} value={s}>{SHIFT_LABELS[s]}</option>)}
                </select>
                <FieldError message={fieldErrors.shift} />
              </div>
              <div>
                <label className={label}>Литры</label>
                <input type="number" min="0" step="0.01" value={liters} onChange={e => setLiters(e.target.value)} className={fieldErrors.liters ? inputErrorClass : inputClass} />
                <FieldError message={fieldErrors.liters} />
              </div>
            </div>
            <p className="text-xs text-neutral-500">«За сутки» нельзя совмещать со сменами за тот же день. Записи пока нельзя изменить или удалить.</p>
            <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? 'Сохранение…' : 'Добавить'}</button>
          </form>

          <div className="flex gap-2">
            {PERIODS.map(p => (
              <button key={p} type="button" onClick={() => setDays(p)} className={`${secondaryButtonClass} ${days === p ? '!border-neutral-900 !text-neutral-900' : ''}`}>
                {p} дн.
              </button>
            ))}
          </div>

          <ErrorBox message={current?.error ?? ''} />
          {loading && <p className="text-sm text-neutral-500">Загрузка…</p>}

          {current?.summary && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="border border-neutral-200 p-3">
                  <p className="text-xs text-neutral-500">Средний суточный надой</p>
                  <p className="text-lg font-semibold text-neutral-900">{formatNumber(current.summary.avg_daily_liters)} л</p>
                </div>
                <div className="border border-neutral-200 p-3">
                  <p className="text-xs text-neutral-500">Дней с данными</p>
                  <p className="text-lg font-semibold text-neutral-900">{current.summary.days_with_data} из {current.summary.period_days}</p>
                </div>
              </div>
              <MilkChart title="Надой за сутки" days={current.summary.daily} />

              <div className="border border-neutral-200 p-3 text-sm">
                <p className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-2">Последнее качество молока</p>
                {q ? (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <dt className="text-neutral-500">Дата отчёта</dt><dd className="text-neutral-900">{q.report_date}</dd>
                    <dt className="text-neutral-500">Жирность</dt><dd className="text-neutral-900">{formatNumber(q.fat_percent)} %</dd>
                    <dt className="text-neutral-500">Белок</dt><dd className="text-neutral-900">{formatNumber(q.protein_percent)} %</dd>
                    <dt className="text-neutral-500">Лактоза</dt><dd className="text-neutral-900">{q.lactose_percent === null ? '—' : `${formatNumber(q.lactose_percent)} %`}</dd>
                    <dt className="text-neutral-500">Соматические клетки</dt><dd className="text-neutral-900">{q.somatic_cells === null ? '—' : `${formatNumber(q.somatic_cells, 0)} тыс/мл`}</dd>
                    <dt className="text-neutral-500">Мочевина</dt><dd className="text-neutral-900">{q.urea_mg_dl === null ? '—' : `${formatNumber(q.urea_mg_dl)} мг/дл`}</dd>
                  </dl>
                ) : (
                  <p className="text-xs text-neutral-500">Отчётов о качестве пока нет.</p>
                )}
              </div>
            </>
          )}

          {current && (
            <div className="border border-neutral-200 overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200">
                <thead className="bg-neutral-50">
                  <tr><th className={thClass}>Дата</th><th className={thClass}>Смена</th><th className={thClass}>Литры</th></tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {current.yields.map(y => (
                    <tr key={y.id}>
                      <td className={tdClass}>{y.date}</td>
                      <td className={tdClass}>{SHIFT_LABELS[y.shift] ?? y.shift}</td>
                      <td className={tdClass}>{formatNumber(y.liters)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {current.yields.length === 0 && <div className="p-6 text-center text-sm text-neutral-500">За выбранный период записей нет</div>}
            </div>
          )}
        </div>
      )}
    </SidePanel>
  );
}
