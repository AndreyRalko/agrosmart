'use client';

import { useCallback, useEffect, useState } from 'react';
import { deleteAnimalGroup, getAnimalGroups, GROUP_TYPE_LABELS } from '@/lib/api/animal/group';
import { useTranslation } from '@/lib/hooks/useTranslation';
import { parseDrfError } from '@/lib/utils/drf-errors';
import type { AnimalGroup } from '@/lib/types/animal/group';
import GroupSidebar from '@/components/animal/GroupSidebar';
import GroupMilkPanel from '@/components/animal/GroupMilkPanel';
import { ErrorBox, primaryButtonClass, secondaryButtonClass, tdClass, thClass } from '@/components/ui/form';

const PAGE_SIZE = 20;

export default function AnimalGroupsPage() {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<AnimalGroup[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<{ group: AnimalGroup | null } | null>(null);
  const [milkGroup, setMilkGroup] = useState<AnimalGroup | null>(null);

  const load = useCallback(async (p: number) => {
    setLoading(true);
    setError('');
    try {
      const data = await getAnimalGroups(p, PAGE_SIZE);
      setGroups(data.results ?? []);
      setCount(data.count ?? 0);
    } catch (err) {
      setError(parseDrfError(err, [], 'Не удалось загрузить группы').message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(page); }, [load, page]);

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  const handleDelete = async (g: AnimalGroup) => {
    const warn = g.animals_count > 0 ? `\n\nЖивотные группы (${g.animals_count}) останутся без группы.` : '';
    if (!confirm(`Удалить группу «${g.name}»?${warn}`)) return;
    setActionError('');
    try {
      await deleteAnimalGroup(g.id);
      // Если удалили последнюю запись страницы — уходим на предыдущую.
      if (groups.length === 1 && page > 1) setPage(page - 1);
      else await load(page);
    } catch (err) {
      setActionError(parseDrfError(err, [], 'Не удалось удалить группу').message);
    }
  };

  return (
    <div className="p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Группы животных</h1>
          <p className="text-sm text-neutral-500 mt-1">Группы используются в рационах и сводках по надою</p>
        </div>
        <button onClick={() => setEditing({ group: null })} className={primaryButtonClass}>{t('create')}</button>
      </div>

      <ErrorBox message={actionError} />

      {loading ? (
        <div className="bg-white border border-neutral-200 p-8"><p className="text-sm text-neutral-500">{t('loading')}</p></div>
      ) : error ? (
        <div className="bg-white border border-neutral-200 p-8">
          <p className="text-sm text-red-600 whitespace-pre-line mb-4">{error}</p>
          <button onClick={() => load(page)} className={secondaryButtonClass}>Повторить</button>
        </div>
      ) : (
        <>
          <div className="bg-white border border-neutral-200 overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200">
              <thead className="bg-neutral-50">
                <tr>
                  <th className={thClass}>Название</th>
                  <th className={thClass}>Тип</th>
                  <th className={thClass}>Животных</th>
                  <th className={thClass}>{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {groups.map(g => (
                  <tr key={g.id} className="hover:bg-neutral-50">
                    <td className={`${tdClass} font-medium`}>{g.name}</td>
                    <td className={tdClass}>{GROUP_TYPE_LABELS[g.group_type] ?? g.group_type}</td>
                    <td className={tdClass}>{g.animals_count}</td>
                    <td className={tdClass}>
                      <div className="flex flex-wrap gap-3 text-xs">
                        <button onClick={() => setMilkGroup(g)} className="text-neutral-700 hover:text-neutral-900 underline">Надой</button>
                        <button onClick={() => setEditing({ group: g })} className="text-neutral-700 hover:text-neutral-900 underline">{t('edit')}</button>
                        <button onClick={() => handleDelete(g)} className="text-red-600 hover:text-red-800 underline">{t('delete')}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {groups.length === 0 && <div className="p-8 text-center text-sm text-neutral-500">Групп пока нет</div>}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4 text-sm text-neutral-600">
              <span>Страница {page} из {totalPages} · всего {count}</span>
              <div className="flex gap-2">
                <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={secondaryButtonClass}>Назад</button>
                <button disabled={page >= totalPages} onClick={() => setPage(page + 1)} className={secondaryButtonClass}>Далее</button>
              </div>
            </div>
          )}
        </>
      )}

      <GroupSidebar
        isOpen={editing !== null}
        group={editing?.group ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => load(page)}
      />
      <GroupMilkPanel group={milkGroup} onClose={() => setMilkGroup(null)} />
    </div>
  );
}
