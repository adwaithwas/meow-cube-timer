import React from 'react';
import type { PuzzleType, Scramble, SessionStatus } from '../../types';
import type { ChallengeSplit } from '../../types/challenge';
import { getPuzzleName } from '../../engines/scramble-engine';
import { formatTime } from '../../engines/statistics-engine';

interface Props {
  isCombined: boolean;
  puzzles: PuzzleType[];
  scrambles: Scramble[];
  splits: ChallengeSplit[];
  sessionStatus: SessionStatus;
  challengePuzzleIndex: number;
  currentIndividualPuzzle: PuzzleType;
  currentIndividualScramble: Scramble | null;
  attemptNumber: number;
  attemptTotal: number;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}

function CopyButton({ id, text, copiedId, onCopy }: { id: string; text: string; copiedId: string | null; onCopy: (id: string, text: string) => void }) {
  return (
    <button
      className="text-[10px] uppercase tracking-[0.12em] text-[var(--fg-muted)] hover:text-[var(--fg-strong)] transition-colors"
      onClick={() => onCopy(id, text)}
      aria-label="Copy scramble"
    >
      {copiedId === id ? 'Copied' : 'Copy'}
    </button>
  );
}

export function ScrambleBoard({
  isCombined,
  puzzles,
  scrambles,
  splits,
  sessionStatus,
  challengePuzzleIndex,
  currentIndividualPuzzle,
  currentIndividualScramble,
  attemptNumber,
  attemptTotal,
  copiedId,
  onCopy,
}: Props) {
  if (!isCombined) {
    return (
      <div className="scramble scramble-solo">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-sm font-medium truncate">{getPuzzleName(currentIndividualPuzzle)}</span>
            {attemptTotal > 0 && (
              <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--fg-muted)] whitespace-nowrap">
                attempt {attemptNumber} / {attemptTotal}
              </span>
            )}
          </div>
          {currentIndividualScramble && (
            <CopyButton id={currentIndividualScramble.id} text={currentIndividualScramble.notation} copiedId={copiedId} onCopy={onCopy} />
          )}
        </div>
        <div className="scramble-text mt-2">
          {currentIndividualScramble
            ? currentIndividualScramble.notation
            : <span className="text-[var(--fg-muted)]">No scramble yet. Generate scrambles to begin.</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {puzzles.map((puzzle, i) => {
        const scramble = scrambles[i];
        const split = splits[i];
        const isActive = sessionStatus === 'active' && !split && challengePuzzleIndex === i;
        const isDone = !!split;
        return (
          <div key={`${puzzle}-${i}`} className={`scramble ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-[10px] tabular text-[var(--fg-muted)]">{i + 1}</span>
                <span className="text-sm font-medium truncate">{getPuzzleName(puzzle)}</span>
              </div>
              <span className={`pill ${isDone ? 'pill-done' : isActive ? '' : 'pill-pending'}`}>
                {split ? formatTime(split.splitMs) : isActive ? 'Current' : 'Queued'}
              </span>
            </div>
            <div className="scramble-text mt-2">
              {scramble ? scramble.notation : <span className="text-[var(--fg-muted)]">Not generated</span>}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 min-h-[1rem]">
              <span className="text-[10px] tabular text-[var(--fg-muted)]">
                {split ? `split ${formatTime(split.splitMs)} · total ${formatTime(split.cumulativeMs)}` : ''}
              </span>
              {scramble && <CopyButton id={scramble.id} text={scramble.notation} copiedId={copiedId} onCopy={onCopy} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
