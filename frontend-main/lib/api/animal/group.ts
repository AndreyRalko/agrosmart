import { api } from '../client';
import type {
  AnimalGroup,
  AnimalGroupListResponse,
  AnimalGroupType,
  AnimalGroupWrite,
  AnimalMilkSummary,
  GroupMilkSummary,
  HerdMilkSummary,
  MilkYield,
  MilkYieldCreate,
} from '@/lib/types/animal/group';


// Эти маршруты заданы явно в backend/agro/urls.py с префиксом /api/ (не через router).
const BASE = '/api/animal';

export const GROUP_TYPE_LABELS: Record<AnimalGroupType, string> = {
  dairy: 'Дойные коровы',
  dry: 'Сухостойные коровы',
  heifers: 'Нетели',
  calves: 'Телята',
  bulls: 'Быки',
  other: 'Другое',
};

export const GROUP_TYPES = Object.keys(GROUP_TYPE_LABELS) as AnimalGroupType[];

export function getAnimalGroups(page = 1, pageSize = 100): Promise<AnimalGroupListResponse> {
  return api.get<AnimalGroupListResponse>(`${BASE}/groups/?page=${page}&page_size=${pageSize}`);
}

/** Все группы: бэк отдаёт список постранично (максимум 100 на страницу), собираем все страницы. */
export async function getAllAnimalGroups(): Promise<AnimalGroup[]> {
  const all: AnimalGroup[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const data = await getAnimalGroups(page, 100);
    all.push(...(data.results ?? []));
    if (!data.next) break;
  }
  return all;
}

export function createAnimalGroup(data: AnimalGroupWrite): Promise<AnimalGroup> {
  return api.post<AnimalGroup>(`${BASE}/groups/`, data);
}

export function updateAnimalGroup(id: number, data: Partial<AnimalGroupWrite>): Promise<AnimalGroup> {
  return api.patch<AnimalGroup>(`${BASE}/groups/${id}/`, data);
}

export function deleteAnimalGroup(id: number): Promise<void> {
  return api.delete<void>(`${BASE}/groups/${id}/`);
}

export function getHerdMilkSummary(days = 30, animalId?: number): Promise<HerdMilkSummary> {
  const query = new URLSearchParams({ days: String(days) });
  if (animalId) query.set('animal', String(animalId));
  return api.get<HerdMilkSummary>(`${BASE}/milk-summary/?${query.toString()}`);
}

export function getGroupMilkSummary(id: number, days = 30): Promise<GroupMilkSummary> {
  return api.get<GroupMilkSummary>(`${BASE}/groups/${id}/milk-summary/?days=${days}`);
}

// ---- Надои животного (массив без пагинации, до 1000 записей) ----

export function getMilkYields(animalId: number, dateFrom?: string, dateTo?: string): Promise<MilkYield[]> {
  const query = new URLSearchParams();
  if (dateFrom) query.append('date_from', dateFrom);
  if (dateTo) query.append('date_to', dateTo);
  const qs = query.toString();
  return api.get<MilkYield[]>(`${BASE}/${animalId}/milk-yield/${qs ? `?${qs}` : ''}`);
}

export function createMilkYield(animalId: number, data: MilkYieldCreate): Promise<MilkYield> {
  return api.post<MilkYield>(`${BASE}/${animalId}/milk-yield/`, data);
}

export function getAnimalMilkSummary(animalId: number, days = 30): Promise<AnimalMilkSummary> {
  return api.get<AnimalMilkSummary>(`${BASE}/${animalId}/milk-summary/?days=${days}`);
}
