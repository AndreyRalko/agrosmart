'use client';

import { useEffect, useState } from 'react';
import { getGroupMilkSummary, GROUP_TYPE_LABELS } from '@/lib/api/animal/group';
import { parseDrfError } from '@/lib/utils/drf-errors';
import type { AnimalGroup, GroupMilkSummary } from '@/lib/types/animal/group';
import SidePanel from '@/components/ui/SidePanel';
import { ErrorBox, formatNumber, secondaryButtonClass, tdClass, thClass } from '@/components/ui/form';
import MilkChart from './MilkChart';

const PERIODS = [7, 30, 90];

/** Сводка по надою группы: средний надой на голову, суточный итог группы, надой по животным. */
export default function GroupMilkPanel({ group, onClose }: { group: AnimalGroup | null; onClose: () => void }) {
  const [days, setDays] = useState(30);
  // Результат хранится вместе с ключом запроса: «загрузка» — когда ключ результата не совпадает с текущим.
  const [result, setResult] = useState<{ key: string; data: GroupMilkSummary | null; error: string } | null>(null);
  const key = group ? `${group.id}:${days}` : '';

  useEffect(() => {
    if (!group) return;
    let alive = true;
    const k = `${group.id}:${days}`;
    getGroupMilkSummary(group.id, days)
      .then(d => { if (alive) setResult({ key: k, data: d, error: '' }); })
      .catch(err => { if (alive) setResult({ key: k, data: null, error: parseDrfError(err, [], 'Не удалось загрузить сводку по надою').message }); });
    return () => { alive = false; };
  }, [group, days]);

  const current = result && result.key === key ? result : null;
  const loading = group !== null && current === null;
  const data = current?.data ?? null;
  const error = current?.error ?? '';

  return (
    <SidePanel isOpen={group !== null} title={group ? `Надой: ${group.name}` : ''} onClose={onClose} width={560}>
      {group && (
        <div className="space-y-4">
          <p className="text-sm text-neutral-500">{GROUP_TYPE_LABELS[group.group_type]} · {group.animals_count} гол.</p>
          <div className="flex gap-2">
            {PERIODS.map(p => (
              <button key={p} type="button" onClick={() => setDays(p)} className={`${secondaryButtonClass} ${days === p ? '!border-neutral-900 !text-neutral-900' : ''}`}>
                {p} дн.
              </button>
            ))}
          </div>
          <ErrorBox message={error} />
          {loading && <p className="text-sm text-neutral-500">Загрузка…</p>}
          {data && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="border border-neutral-200 p-3">
                  <p className="text-xs text-neutral-500">Средний надой на голову</p>
                  <p className="text-lg font-semibold text-neutral-900">{formatNumber(data.avg_daily_liters_per_animal)} л/сут</p>
                </div>
                <div className="border border-neutral-200 p-3">
                  <p className="text-xs text-neutral-500">Животных с данными</p>
                  <p className="text-lg font-semibold text-neutral-900">{data.animals_with_data} из {data.animals_count}</p>
                </div>
              </div>
              <MilkChart title="Надой группы за сутки" days={data.daily_total} />
              {data.animals.length > 0 ? (
                <div className="border border-neutral-200 overflow-x-auto">
                  <table className="min-w-full divide-y divide-neutral-200">
                    <thead className="bg-neutral-50">
                      <tr><th className={thClass}>Метка</th><th className={thClass}>Средний надой, л/сут</th></tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {data.animals.map(a => (
                        <tr key={a.animal}><td className={tdClass}>{a.tag}</td><td className={tdClass}>{formatNumber(a.avg_daily_liters)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-neutral-500">За выбранный период надоев нет.</p>
              )}
            </>
          )}
        </div>
      )}
    </SidePanel>
  );
}
