import type { SolveRecord, Statistics } from '../types';

export function effectiveTimeMs(record: SolveRecord): number | null {
  if (record.penalty === 'dnf') return null;
  const base = typeof record.rawTime === 'number' ? record.rawTime : record.time;
  if (record.penalty === '+2') return base + 2000;
  return base;
}

function averageOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function trimmedAverage(times: (number | null)[], window: number): number | null {
  if (times.length < window) return null;
  const slice = times.slice(times.length - window);
  const dnfs = slice.filter((t) => t === null).length;
  // Standard WCA: for ao5/ao12 more than 1 DNF => DNF (null)
  if (dnfs > 1) return null;
  // Replace DNF with Infinity for sorting/trimming
  const numeric = slice.map((t) => (t === null ? Number.POSITIVE_INFINITY : t));
  numeric.sort((a, b) => a - b);
  // trim best and worst
  const trimmed = numeric.slice(1, -1);
  if (trimmed.some((v) => !Number.isFinite(v))) return null; // should not happen with dnfs>1 guard
  return averageOf(trimmed);
}

function meanOfLast(times: (number | null)[], window: number): number | null {
  if (times.length < window) return null;
  const slice = times.slice(times.length - window);
  if (slice.some((t) => t === null)) return null;
  return averageOf(slice as number[]);
}

function rollingTrimmedBest(times: (number | null)[], window: number): number | null {
  let best: number | null = null;
  for (let i = window; i <= times.length; i++) {
    const v = trimmedAverage(times.slice(0, i), window);
    if (v !== null && (best === null || v < best)) best = v;
  }
  return best;
}

function rollingMeanBest(times: (number | null)[], window: number): number | null {
  let best: number | null = null;
  for (let i = window; i <= times.length; i++) {
    const v = meanOfLast(times.slice(0, i), window);
    if (v !== null && (best === null || v < best)) best = v;
  }
  return best;
}

export function computeStatistics(records: SolveRecord[]): Statistics {
  const totalSolves = records.length;
  const dnfCount = records.filter((r) => r.penalty === 'dnf').length;
  const plus2Count = records.filter((r) => r.penalty === '+2').length;

  const effective = records.map(effectiveTimeMs);
  const valid = effective.filter((t): t is number => t !== null && Number.isFinite(t));

  const bestSingle = valid.length ? Math.min(...valid) : null;
  const worstSingle = valid.length ? Math.max(...valid) : null;
  const currentSingle = effective.length ? effective[effective.length - 1] ?? null : null;
  const mo3 = meanOfLast(effective, 3);
  const ao5 = trimmedAverage(effective, 5);
  const ao12 = trimmedAverage(effective, 12);
  const sessionMean = valid.length ? averageOf(valid) : null;

  return {
    bestSingle,
    worstSingle,
    currentSingle,
    mo3,
    ao5,
    ao12,
    sessionMean,
    totalSolves,
    dnfCount,
    plus2Count,
    bestAo5: rollingTrimmedBest(effective, 5),
    bestAo12: rollingTrimmedBest(effective, 12),
    bestMo3: rollingMeanBest(effective, 3),
  };
}

export interface TotalsStats {
  count: number;
  bestSingle: number | null;
  currentSingle: number | null;
  mean: number | null;
  bestMo3: number | null;
  mo3: number | null;
  bestAo5: number | null;
  ao5: number | null;
  bestAo12: number | null;
  ao12: number | null;
}

export function computeTotalsStats(totals: number[]): TotalsStats {
  const times: (number | null)[] = totals.filter((t) => Number.isFinite(t));
  const valid = times.filter((t): t is number => t !== null && Number.isFinite(t));
  return {
    count: totals.length,
    bestSingle: valid.length ? Math.min(...valid) : null,
    currentSingle: times.length ? times[times.length - 1] ?? null : null,
    mean: valid.length ? averageOf(valid) : null,
    bestMo3: rollingMeanBest(times, 3),
    mo3: meanOfLast(times, 3),
    bestAo5: rollingTrimmedBest(times, 5),
    ao5: trimmedAverage(times, 5),
    bestAo12: rollingTrimmedBest(times, 12),
    ao12: trimmedAverage(times, 12),
  };
}

export function formatTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '-';
  if (!Number.isFinite(ms)) return 'DNF';
  if (ms < 0) return '-';
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes > 0) {
    const secStr = seconds.toFixed(2).padStart(5, '0');
    return `${minutes}:${secStr}`;
  }
  return seconds.toFixed(2);
}

export function formatTimeMs(ms: number): string {
  return formatTime(ms);
}
