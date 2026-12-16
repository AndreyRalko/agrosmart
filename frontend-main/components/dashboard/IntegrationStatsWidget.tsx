'use client';

import { useState, useEffect } from 'react';
import { getIntegrationRunSummary, type IntegrationRunSummary } from '@/lib/api/integration/integration-log';

export default function IntegrationStatsWidget() {
  const [summary, setSummary] = useState<IntegrationRunSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      setLoading(true);
      setError('');
      setSummary(await getIntegrationRunSummary());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить сводку');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-neutral-200 rounded-lg p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-neutral-200 rounded w-1/3"></div>
          <div className="h-20 bg-neutral-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-neutral-200 rounded-lg p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-neutral-900">Интеграции (24ч)</h3>
        <button
          onClick={loadStats}
          className="text-neutral-500 hover:text-neutral-900 transition-colors"
          title="Обновить"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      </div>

      {error && (
        <p className="text-sm text-red-600">{error}</p>
      )}

      {summary && (
        <>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <div className="text-2xl font-bold text-green-600">{summary.success.toLocaleString('ru-RU')}</div>
              <div className="text-xs text-neutral-600 mt-1">Успешных</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-red-600">{summary.failed.toLocaleString('ru-RU')}</div>
              <div className="text-xs text-neutral-600 mt-1">Неуспешных</div>
            </div>
          </div>

          {summary.integrations.length > 0 && (
            <div className="border-t border-neutral-200 pt-3 space-y-2">
              <div className="flex justify-end text-[11px] text-neutral-400">успешных / неуспешных</div>
              {summary.integrations.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-neutral-800 truncate">{item.name}</span>
                  <span className="shrink-0 tabular-nums">
                    <span className="text-green-700">{item.success}</span>
                    <span className="mx-1 text-neutral-300">/</span>
                    <span className={item.failed > 0 ? 'text-red-600' : 'text-neutral-500'}>{item.failed}</span>
                  </span>
                </div>
              ))}
            </div>
          )}

          {summary.total === 0 && (
            <p className="text-sm text-neutral-500 mt-3">За последние 24 часа запросов не было</p>
          )}
        </>
      )}
    </div>
  );
}
