'use client';

import { useEffect, useState } from 'react';
import { getHerdMilkSummary } from '@/lib/api/animal/group';
import type { HerdMilkSummary } from '@/lib/types/animal/group';
import MilkChart from '@/components/animal/MilkChart';

const PERIODS = [7, 30, 90];

export default function MilkYieldChart() {
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState<HerdMilkSummary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getHerdMilkSummary(days)
      .then((data) => {
        if (!cancelled) {
          setSummary(data);
          setError('');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSummary(null);
          setError(err instanceof Error ? err.message : 'Не удалось загрузить надои');
        }
      });
    return () => { cancelled = true; };
  }, [days]);

  const average = summary?.avg_daily_liters == null
    ? null
    : Number(summary.avg_daily_liters).toLocaleString('ru-RU', { maximumFractionDigits: 1 });

  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <div className="text-sm font-medium text-neutral-900">Надой стада</div>
          <div className="text-xs text-neutral-500 mt-0.5">
            {average == null ? 'Нет данных за период' : `${average} л/сут в среднем · ${summary?.animals_with_data ?? 0} животных`}
          </div>
        </div>
        <div className="flex gap-2">
          {PERIODS.map((period) => (
            <button
              key={period}
              type="button"
              onClick={() => setDays(period)}
              className={`px-3 py-1.5 text-sm border transition-colors ${days === period ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'}`}
            >
              {period} дн.
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
      <MilkChart title="Надой за сутки" days={summary?.daily ?? []} />
    </div>
  );
}
