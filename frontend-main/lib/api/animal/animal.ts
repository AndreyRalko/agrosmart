import { api } from '../client';
import type { Animal, AnimalCreate, AnimalUpdate, AnimalListResponse } from '@/lib/types/animal/animal';

export async function getAnimals(tag?: string): Promise<AnimalListResponse> {
  const params = tag ? `?tag=${encodeURIComponent(tag)}` : '';
  return api.get<AnimalListResponse>(`/animal/${params}`);
}

export interface AnimalPageParams {
  tag?: string;
  group?: number;
  noGroup?: boolean;
  page?: number;
  pageSize?: number;
}

export async function getAnimalsPage(params: AnimalPageParams): Promise<AnimalListResponse> {
  const query = new URLSearchParams();
  if (params.tag) query.append('tag', params.tag);
  if (params.group !== undefined) query.append('group', String(params.group));
  if (params.noGroup) query.append('no_group', 'true');
  if (params.page) query.append('page', String(params.page));
  if (params.pageSize) query.append('page_size', String(params.pageSize));
  const qs = query.toString();
  return api.get<AnimalListResponse>(`/animal/${qs ? `?${qs}` : ''}`);
}

export async function createAnimal(data: AnimalCreate): Promise<Animal> {
  return api.post<Animal>('/animal/', data);
}

export async function updateAnimal(id: number, data: AnimalUpdate): Promise<Animal> {
  return api.patch<Animal>(`/animal/${id}/`, data);
}

export async function deleteAnimal(id: number): Promise<void> {
  return api.delete<void>(`/animal/${id}/`);
}