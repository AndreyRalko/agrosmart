import type { AnimalGroupShort } from './group';

export interface AnimalBreed {
  id: number;
  name: string;
}

export interface Animal {
  id: number;
  breed: AnimalBreed;
  group: AnimalGroupShort | null;
  birthday: string;
  tag: string;
  daily_yield_litre: number;
}

export interface AnimalCreate {
  breed_id: number;
  group_id?: number | null;
  birthday: string;
  tag: string;
  daily_yield_litre: number;
}

export interface AnimalUpdate {
  breed_id?: number;
  group_id?: number | null;
  birthday?: string;
  tag?: string;
  daily_yield_litre?: number;
}

export interface AnimalListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Animal[];
}