import { api } from '../client';
import type { Field, FieldCreate, FieldUpdate, FieldListResponse } from '@/lib/types/field/field';

export async function getFields(no?: string): Promise<FieldListResponse> {
  const params = no ? `?no=${encodeURIComponent(no)}` : '';
  return api.get<FieldListResponse>(`/field/${params}`);
}

const MAX_PAGE_SIZE = 100;

export async function getAllFields(no?: string): Promise<Field[]> {
  const all: Field[] = [];
  for (let page = 1; ; page += 1) {
    const params = new URLSearchParams({ page: String(page), page_size: String(MAX_PAGE_SIZE) });
    if (no) params.set('no', no);
    const data = await api.get<FieldListResponse>(`/field/?${params.toString()}`);
    all.push(...(data.results || []));
    if (!data.next) return all;
  }
}

export async function createField(data: FieldCreate): Promise<Field> {
  return api.post<Field>('/field/', data);
}

export async function updateField(id: number, data: FieldUpdate): Promise<Field> {
  return api.patch<Field>(`/field/${id}/`, data);
}

export async function deleteField(id: number): Promise<void> {
  return api.delete<void>(`/field/${id}/`);
}