import React from 'react';
import { computeStatistics, formatTime } from '../../engines/statistics-engine';
import type { SolveRecord } from '../../types';

interface Props {
  solves: SolveRecord[];
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-control)] border border-[var(--border)] surface-soft p-3">
      <div className="text-[9px] uppercase tracking-[0.12em] text-[var(--fg-muted)]">{label}</div>
      <div className="tabular text-[15px] font-medium text-[var(--accent)] mt-1">{value}</div>
    </div>
  );
}

export function StatisticsPanel({ solves }: Props) {
  const stats = React.useMemo(() => computeStatistics(solves), [solves]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <StatCard label="Best" value={formatTime(stats.bestSingle)} />
        <StatCard label="Current" value={formatTime(stats.currentSingle)} />
        <StatCard label="Worst" value={formatTime(stats.worstSingle)} />
        <StatCard label="Mean" value={formatTime(stats.sessionMean)} />
        <StatCard label="Mo3" value={formatTime(stats.mo3)} />
        <StatCard label="Best Mo3" value={formatTime(stats.bestMo3 ?? null)} />
        <StatCard label="Ao5" value={formatTime(stats.ao5)} />
        <StatCard label="Best Ao5" value={formatTime(stats.bestAo5 ?? null)} />
        <StatCard label="Ao12" value={formatTime(stats.ao12)} />
        <StatCard label="Best Ao12" value={formatTime(stats.bestAo12 ?? null)} />
        <StatCard label="Solves" value={String(stats.totalSolves)} />
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-2 flex items-center justify-between">
          <span className="text-[var(--fg-muted)]">+2</span>
          <span className="tabular">{stats.plus2Count}</span>
        </div>
        <div className="rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-2 flex items-center justify-between">
          <span className="text-[var(--fg-muted)]">DNF</span>
          <span className="tabular">{stats.dnfCount}</span>
        </div>
      </div>
    </div>
  );
}
