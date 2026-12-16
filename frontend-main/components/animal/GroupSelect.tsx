'use client';

import { useEffect, useState } from 'react';
import { getAllAnimalGroups, GROUP_TYPE_LABELS } from '@/lib/api/animal/group';
import type { AnimalGroup } from '@/lib/types/animal/group';
import { inputClass, inputErrorClass } from '@/components/ui/form';

/** Все группы животных (для выпадающих списков). */
export function useAnimalGroups() {
  const [groups, setGroups] = useState<AnimalGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getAllAnimalGroups()
      .then(list => { if (alive) setGroups(list); })
      .catch(() => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  return { groups, loading, failed };
}

interface GroupSelectProps {
  groups: AnimalGroup[];
  value: number | null;
  onChange: (id: number | null) => void;
  loading?: boolean;
  failed?: boolean;
  error?: boolean;
  emptyLabel?: string;
}

/** Выбор группы животных; пустое значение — «без группы». */
export default function GroupSelect({ groups, value, onChange, loading, failed, error, emptyLabel = 'Без группы' }: GroupSelectProps) {
  return (
    <>
      <select
        value={value ?? ''}
        disabled={loading}
        onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
        className={error ? inputErrorClass : inputClass}
      >
        <option value="">{loading ? 'Загрузка…' : emptyLabel}</option>
        {groups.map(g => (
          <option key={g.id} value={g.id}>{g.name} · {GROUP_TYPE_LABELS[g.group_type]} · {g.animals_count} гол.</option>
        ))}
        {value !== null && !groups.some(g => g.id === value) && <option value={value}>Группа #{value}</option>}
      </select>
      {failed && <p className="mt-1 text-xs text-red-600">Не удалось загрузить группы животных</p>}
    </>
  );
}
