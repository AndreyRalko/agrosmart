'use client';

import LineChart from '@/components/ui/LineChart';
import type { MilkSummaryDay } from '@/lib/types/animal/group';

/** Суточные надои (л) линией по датам; даты приходят как YYYY-MM-DD. */
export default function MilkChart({ title, days }: { title: string; days: MilkSummaryDay[] }) {
  const points = days
    .map(d => ({ t: new Date(`${d.date}T00:00:00`).getTime(), v: Number(d.liters) }))
    .filter(p => Number.isFinite(p.t) && Number.isFinite(p.v));
  return <LineChart title={title} unit="л" color="#2563eb" points={points} />;
}
