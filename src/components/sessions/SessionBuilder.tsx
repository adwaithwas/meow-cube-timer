import React from 'react';
import type { SessionConfig, PuzzleType } from '../../types';
import { PUZZLE_TYPES, getPuzzleName } from '../../engines/scramble-engine';

interface Props {
  config: SessionConfig;
  onChange: (config: SessionConfig) => void;
  disabled?: boolean;
}

export function SessionBuilder({ config, onChange, disabled }: Props) {
  const puzzles = config.puzzles || [];
  const attempts = config.attempts || [];
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [newPuzzle, setNewPuzzle] = React.useState<PuzzleType | ''>('');
  const isCombined = config.mode === 'continuous';
  const availablePuzzles = PUZZLE_TYPES.filter((p) => !puzzles.includes(p));
  const canAdd = newPuzzle !== '' && !puzzles.includes(newPuzzle);

  const update = (nextPuzzles: PuzzleType[], nextAttempts: number[]) => {
    onChange({ ...config, puzzles: nextPuzzles, attempts: nextAttempts });
  };

  const addPuzzle = () => {
    if (newPuzzle === '' || puzzles.includes(newPuzzle)) return;
    update([...puzzles, newPuzzle], [...attempts, 5]);
    setNewPuzzle('');
  };

  const removePuzzle = (index: number) => {
    update(puzzles.filter((_, i) => i !== index), attempts.filter((_, i) => i !== index));
  };

  const changePuzzle = (index: number, puzzle: PuzzleType) => {
    const next = puzzles.slice();
    next[index] = puzzle;
    update(next, attempts);
  };

  const changeAttempts = (index: number, value: number) => {
    const next = attempts.slice();
    next[index] = Math.max(1, Math.min(200, Math.floor(value) || 1));
    update(puzzles, next);
  };

  const move = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= puzzles.length) return;
    const np = puzzles.slice();
    const na = attempts.slice();
    const p1 = np[index];
    const p2 = np[j];
    const a1 = na[index];
    const a2 = na[j];
    if (p1 === undefined || p2 === undefined || a1 === undefined || a2 === undefined) return;
    np[index] = p2;
    np[j] = p1;
    na[index] = a2;
    na[j] = a1;
    update(np, na);
  };

  const reorder = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= puzzles.length || to >= puzzles.length) return;
    const np = puzzles.slice();
    const na = attempts.slice();
    const removedPuzzle = np.splice(from, 1)[0];
    const removedAttempt = na.splice(from, 1)[0];
    if (removedPuzzle === undefined || removedAttempt === undefined) return;
    np.splice(to, 0, removedPuzzle);
    na.splice(to, 0, removedAttempt);
    update(np, na);
  };

  const total = puzzles.reduce((sum, _, index) => sum + (attempts[index] ?? 5), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h2 className="panel-title">Session Setup</h2>
          <p className="text-sm muted mt-1">
            {isCombined
              ? 'Combined challenge: one scramble per selected puzzle, solved under one master timer. Splits are recorded in the order below. Attempts do not apply.'
              : 'Individual mode: each solve is timed separately. Attempts determine how many individual solves are generated for each puzzle, interleaved in the order below.'}
          </p>
        </div>
        <div className="text-sm muted shrink-0">
          {isCombined ? <><span className="font-medium text-[var(--fg-strong)]">{puzzles.length}</span> puzzles in challenge</> : <>Total attempts: <span className="font-medium text-[var(--fg-strong)]">{total}</span></>}
        </div>
      </div>

      <div className="space-y-2">
        {puzzles.length === 0 && (
          <div className="text-sm muted border border-dashed border-[var(--border)] rounded-[var(--radius-card)] p-4">No puzzles yet. Add one below.</div>
        )}
        {puzzles.map((puzzle, index) => (
          <div
            key={`${index}-${puzzle}`}
            className={`rounded-[var(--radius-card)] p-3 surface-soft border ${dragIndex === index ? 'border-[var(--accent-2-border)]' : 'border-[var(--border)]'}`}
            draggable={!disabled}
            onDragStart={() => setDragIndex(index)}
            onDragOver={(e) => { e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (dragIndex !== null) reorder(dragIndex, index); setDragIndex(null); }}
            onDragEnd={() => setDragIndex(null)}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="cursor-grab text-[var(--fg-muted)] select-none" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
                <span className="text-xs muted tabular shrink-0">{index + 1}</span>
                <span className="text-sm font-medium text-[var(--fg-strong)] break-words">{getPuzzleName(puzzle)}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button className="btn btn-ghost btn-sm px-2" onClick={() => move(index, -1)} disabled={disabled || index === 0} title="Move up" aria-label={`Move ${getPuzzleName(puzzle)} up`}>↑</button>
                <button className="btn btn-ghost btn-sm px-2" onClick={() => move(index, 1)} disabled={disabled || index === puzzles.length - 1} title="Move down" aria-label={`Move ${getPuzzleName(puzzle)} down`}>↓</button>
                <button className="btn btn-sm btn-danger" onClick={() => removePuzzle(index)} disabled={disabled} aria-label={`Remove ${getPuzzleName(puzzle)}`}>Remove</button>
              </div>
            </div>
            <div className={`mt-3 grid gap-2 ${isCombined ? '' : 'sm:grid-cols-[minmax(0,1fr)_8.5rem]'}`}>
              <label className="block min-w-0">
                <span className="text-xs muted">Puzzle</span>
                <select className="select mt-1" value={puzzle} disabled={disabled} onChange={(e) => changePuzzle(index, e.target.value as PuzzleType)}>
                  {PUZZLE_TYPES.map((p) => <option key={p} value={p}>{getPuzzleName(p)}</option>)}
                </select>
              </label>
              {!isCombined && (
                <label className="block">
                  <span className="text-xs muted">Attempts</span>
                  <input className="input mt-1" type="number" min={1} max={200} value={attempts[index] ?? 5} disabled={disabled} onChange={(e) => changeAttempts(index, Number(e.target.value))} />
                </label>
              )}
            </div>
          </div>
        ))}
      </div>

      {!isCombined && puzzles.length > 0 && (
        <p className="text-xs muted">Attempts determine how many individual solves are generated for each puzzle.</p>
      )}

      <div className="rounded-[var(--radius-card)] border border-[var(--border)] p-3 space-y-2">
        <span className="text-xs muted">Add puzzle</span>
        <div className="flex flex-col sm:flex-row gap-2">
          <select className="select min-w-0" value={newPuzzle} disabled={disabled} onChange={(e) => setNewPuzzle(e.target.value as PuzzleType | '')}>
            <option value="" disabled>Select a puzzle</option>
            {availablePuzzles.map((p) => <option key={p} value={p}>{getPuzzleName(p)}</option>)}
          </select>
          <button className="btn btn-primary w-full sm:w-auto shrink-0" onClick={addPuzzle} disabled={disabled || !canAdd}>+ Add Puzzle</button>
        </div>
        {availablePuzzles.length === 0 && (
          <p className="text-xs muted">All puzzle types are already in this session.</p>
        )}
      </div>

      <p className="text-xs muted">Drag rows to reorder. {isCombined ? 'Order sets the solving and split order.' : 'Order sets the interleaved scramble plan.'}</p>

      {disabled && <div className="text-xs text-[var(--accent)]">Session is active/running; reset session to edit puzzle configuration.</div>}
    </div>
  );
}
