'use client';

import { FormEvent, useEffect, useState } from 'react';
import { createAnimalGroup, updateAnimalGroup, GROUP_TYPE_LABELS, GROUP_TYPES } from '@/lib/api/animal/group';
import { useTranslation } from '@/lib/hooks/useTranslation';
import { parseDrfError } from '@/lib/utils/drf-errors';
import type { AnimalGroup, AnimalGroupType } from '@/lib/types/animal/group';
import SidePanel from '@/components/ui/SidePanel';
import { ErrorBox, FieldError, inputClass, inputErrorClass } from '@/components/ui/form';

interface GroupSidebarProps {
  isOpen: boolean;
  /** null — создание. */
  group: AnimalGroup | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function GroupSidebar({ isOpen, group, onClose, onSaved }: GroupSidebarProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [groupType, setGroupType] = useState<AnimalGroupType>('dairy');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    setName(group?.name ?? '');
    setGroupType(group?.group_type ?? 'dairy');
    setError('');
    setFieldErrors({});
  }, [isOpen, group]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFieldErrors({ name: 'Обязательное поле' });
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = { name: name.trim(), group_type: groupType };
      if (group) await updateAnimalGroup(group.id, data);
      else await createAnimalGroup(data);
      onSaved();
      onClose();
    } catch (err) {
      const parsed = parseDrfError(err, ['name', 'group_type'], 'Не удалось сохранить группу');
      setFieldErrors(parsed.fields);
      setError(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  const label = 'block text-sm font-medium text-neutral-700 mb-1.5';

  return (
    <SidePanel isOpen={isOpen} title={group ? 'Редактировать группу' : 'Новая группа'} onClose={onClose}>
      <ErrorBox message={error} />
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label className={label}>Название {t('requiredField')}</label>
          <input
            type="text"
            maxLength={255}
            value={name}
            onChange={e => { setName(e.target.value); setFieldErrors(p => ({ ...p, name: '' })); }}
            className={fieldErrors.name ? inputErrorClass : inputClass}
          />
          <FieldError message={fieldErrors.name} />
        </div>
        <div>
          <label className={label}>Тип группы</label>
          <select value={groupType} onChange={e => setGroupType(e.target.value as AnimalGroupType)} className={fieldErrors.group_type ? inputErrorClass : inputClass}>
            {GROUP_TYPES.map(k => <option key={k} value={k}>{GROUP_TYPE_LABELS[k]}</option>)}
          </select>
          <FieldError message={fieldErrors.group_type} />
        </div>
        <div className="flex gap-3 pt-6">
          <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 border border-neutral-300 text-sm font-medium text-neutral-700 hover:bg-neutral-50 transition-colors">
            {t('cancel')}
          </button>
          <button type="submit" disabled={saving} className="flex-1 px-4 py-2.5 bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800 disabled:bg-neutral-400 transition-colors">
            {saving ? t('saving') : group ? t('save') : t('create')}
          </button>
        </div>
      </form>
    </SidePanel>
  );
}
