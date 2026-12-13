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

  const update = (nextPuzzles: PuzzleType[], nextAttempts: number[]) => {
    onChange({ ...config, puzzles: nextPuzzles, attempts: nextAttempts });
  };

  const addPuzzle = (puzzle: PuzzleType) => {
    update([...puzzles, puzzle], [...attempts, 5]);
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
    [np[index], np[j]] = [np[j], np[index]];
    [na[index], na[j]] = [na[j], na[index]];
    update(np, na);
  };

  const reorder = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= puzzles.length || to >= puzzles.length) return;
    const np = puzzles.slice();
    const na = attempts.slice();
    const [p] = np.splice(from, 1);
    const [a] = na.splice(from, 1);
    np.splice(to, 0, p);
    na.splice(to, 0, a);
    update(np, na);
  };

  const total = attempts.reduce((s, n) => s + (Number(n) || 0), 0);
  const isCombined = config.mode === 'continuous';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="panel-title">Session Setup</h2>
          <p className="text-sm muted mt-1">
            {isCombined
              ? 'Combined challenge: one scramble per selected puzzle, all shown at once. Space starts one master timer and records splits in this order.'
              : 'Individual mode: solves are timed separately. Scrambles are generated per attempt in interleaved order.'}
          </p>
        </div>
        <div className="text-sm muted">
          {isCombined ? <><span className="font-medium text-foreground">{puzzles.length}</span> puzzles in challenge</> : <>Total attempts: <span className="font-medium text-foreground">{total}</span></>}
        </div>
      </div>

      <div className="space-y-2">
        {puzzles.length === 0 && (
          <div className="text-sm muted border border-dashed border-border rounded-xl p-4">No puzzles yet. Add one below.</div>
        )}
        {puzzles.map((puzzle, index) => (
          <div
            key={`${index}-${puzzle}`}
            className={`grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)_140px_auto] gap-2 items-center rounded-xl p-3 surface-soft border ${dragIndex === index ? 'border-blue-400' : 'border-border'}`}
            draggable={!disabled}
            onDragStart={() => setDragIndex(index)}
            onDragOver={(e) => { e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (dragIndex !== null) reorder(dragIndex, index); setDragIndex(null); }}
            onDragEnd={() => setDragIndex(null)}
          >
            <div className="flex items-center gap-2 md:pt-5">
              <span className="cursor-grab text-muted-foreground select-none" title="Drag to reorder">⋮⋮</span>
              <span className="text-xs muted w-5">{index + 1}</span>
            </div>
            <label className="block">
              <span className="text-xs muted">Puzzle</span>
              <select className="select mt-1" value={puzzle} disabled={disabled} onChange={(e) => changePuzzle(index, e.target.value as PuzzleType)}>
                {PUZZLE_TYPES.map((p) => <option key={p} value={p}>{getPuzzleName(p)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs muted">{isCombined ? 'Attempts (individual mode)' : 'Attempts'}</span>
              <input className="input mt-1" type="number" min={1} max={200} value={attempts[index] ?? 5} disabled={disabled} onChange={(e) => changeAttempts(index, Number(e.target.value))} />
            </label>
            <div className="flex gap-2 justify-end md:pt-5">
              <button className="btn btn-sm" onClick={() => move(index, -1)} disabled={disabled || index === 0} title="Move up">Up</button>
              <button className="btn btn-sm" onClick={() => move(index, 1)} disabled={disabled || index === puzzles.length - 1} title="Move down">Down</button>
              <button className="btn btn-sm btn-danger" onClick={() => removePuzzle(index)} disabled={disabled}>Remove</button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <label className="text-sm muted">Add puzzle</label>
        <select className="select" style={{ width: 'auto' }} disabled={disabled} defaultValue="3x3" onChange={(e) => { addPuzzle(e.target.value as PuzzleType); e.currentTarget.value = '3x3'; }}>
          {PUZZLE_TYPES.map((p) => <option key={p} value={p}>{getPuzzleName(p)}</option>)}
        </select>
        <span className="text-xs muted">Drag rows to reorder. {isCombined ? 'Order = solving/split order.' : 'Order affects interleaved scramble plan.'}</span>
      </div>

      {disabled && <div className="text-xs text-amber-700 dark:text-amber-400">Session is active/running; reset session to edit puzzle configuration.</div>}
    </div>
  );
}
