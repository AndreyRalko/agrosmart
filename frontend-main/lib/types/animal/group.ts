// Типы групп животных и надоев.
// Источник правды — backend/animal/models.py, milk_serializers.py, milk_views.py.
// Decimal приходит строкой ("12.50"); значения сводок — числом или строкой Decimal, поэтому везде Number().

export type AnimalGroupType = 'dairy' | 'dry' | 'heifers' | 'calves' | 'bulls' | 'other';

export interface AnimalGroup {
  id: number;
  name: string;
  group_type: AnimalGroupType;
  animals_count: number;
  created_at: string;
}

export interface AnimalGroupWrite {
  name: string;
  group_type: AnimalGroupType;
}

/** Краткий вид группы внутри Animal. */
export interface AnimalGroupShort {
  id: number;
  name: string;
  group_type: AnimalGroupType;
}

export interface AnimalGroupListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: AnimalGroup[];
}

export type MilkShift = 'morning' | 'day' | 'evening' | 'total';

export interface MilkYield {
  id: number;
  animal: number;
  date: string;
  shift: MilkShift;
  liters: string;
  created_at: string;
}

export interface MilkYieldCreate {
  date: string;
  shift: MilkShift;
  liters: string;
}

export interface MilkSummaryDay {
  date: string;
  liters: string | number;
}

export interface AnimalMilkSummary {
  animal: number;
  period_days: number;
  days_with_data: number;
  avg_daily_liters: string | number | null;
  daily: MilkSummaryDay[];
  latest_quality: {
    report_date: string;
    fat_percent: string;
    protein_percent: string;
    lactose_percent: string | null;
    somatic_cells: number | null;
    urea_mg_dl: string | null;
  } | null;
}

export interface HerdMilkSummary {
  period_days: number;
  days_with_data: number;
  animals_with_data: number;
  avg_daily_liters: string | number | null;
  daily: MilkSummaryDay[];
}

export interface GroupMilkSummary {
  group: number;
  name: string;
  animals_count: number;
  animals_with_data: number;
  period_days: number;
  avg_daily_liters_per_animal: string | number | null;
  animals: { animal: number; tag: string; avg_daily_liters: string | number }[];
  daily_total: MilkSummaryDay[];
}
