import React, { useRef, useState } from 'react';
import { formatTime } from '../../engines/statistics-engine';

interface TimerPanelProps {
  mode: 'individual' | 'continuous';
  sessionState: 'idle' | 'ready' | 'active' | 'complete';
  totalCheckpoints: number;
  timerState: {
    isRunning: boolean;
    isPaused: boolean;
    isStopped: boolean;
    startTime: number | null;
    elapsedTime: number;
    lastSplitTime: number | null;
    checkpointTimes: number[];
    checkpointLabels: string[];
    mode: 'individual' | 'continuous';
    lapNumber: number;
  };
  onTimerTap: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  currentPuzzle?: string;
  currentScramble?: string;
}

export function TimerPanel({
  mode,
  sessionState,
  totalCheckpoints,
  timerState,
  onTimerTap,
  onPause,
  onResume,
  onReset,
  currentPuzzle,
  currentScramble,
}: TimerPanelProps) {
  const [focusMode, setFocusMode] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const displayTime = timerState.elapsedTime > 0 ? formatTime(timerState.elapsedTime) : '00:00.00';
  const isCombined = mode === 'continuous';
  const displayLabel = isCombined
    ? `Split ${Math.min(timerState.lapNumber + 1, Math.max(1, totalCheckpoints))} / ${Math.max(1, totalCheckpoints)}`
    : `Attempt ${timerState.lapNumber + 1}`;

  const statusText = timerState.isRunning
    ? isCombined
      ? 'Tap or press Space to record split'
      : 'Tap or press Space to stop'
    : timerState.isPaused
      ? 'Paused — tap Resume to continue'
      : sessionState === 'ready'
        ? 'READY — Tap or press Space to start'
        : 'Tap or press Space to start';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    pointerStartRef.current = null;
    // Ignore drags/scrolls (> 10px movement)
    if (dx > 10 || dy > 10) return;
    if (timerState.isPaused) return;
    onTimerTap();
  };

  const timerSurface = (
    <div
      role="button"
      tabIndex={0}
      aria-label={statusText}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={`w-full rounded-[var(--radius-card)] border border-[var(--border)] surface-soft select-none touch-manipulation cursor-pointer flex flex-col items-center justify-center text-center transition-colors ${
        focusMode ? 'min-h-[65vh] p-6' : 'min-h-[200px] sm:min-h-[240px] p-6'
      } ${timerState.isRunning ? 'border-[var(--accent-2-border)]' : ''}`}
    >
      {focusMode && currentPuzzle && (
        <div className="mb-4 space-y-1 max-w-xl">
          <div className="text-sm font-semibold text-[var(--fg-strong)]">{currentPuzzle}</div>
          {currentScramble && (
            <div className="text-xs sm:text-sm font-mono muted break-words">{currentScramble}</div>
          )}
        </div>
      )}
      <div className="text-5xl sm:text-7xl font-mono font-bold tabular text-[var(--fg-strong)] tracking-tight">
        {displayTime}
      </div>
      <div className="mt-2 text-sm font-medium muted">{displayLabel}</div>
      <div className="mt-3 text-xs muted">{statusText}</div>
    </div>
  );

  const controls = (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {timerState.isRunning && (
        <button
          type="button"
          onClick={onPause}
          className="btn btn-ghost"
          aria-label="Pause timer"
        >
          Pause
        </button>
      )}
      {timerState.isPaused && (
        <button
          type="button"
          onClick={onResume}
          className="btn btn-primary"
          aria-label="Resume timer"
        >
          Resume
        </button>
      )}
      <button
        type="button"
        onClick={onReset}
        className="btn btn-ghost"
        aria-label="Reset timer"
      >
        Reset
      </button>
      <button
        type="button"
        onClick={() => setFocusMode((prev) => !prev)}
        className="btn btn-ghost"
        aria-label={focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode'}
      >
        {focusMode ? 'Exit Focus' : 'Focus Mode'}
      </button>
    </div>
  );

  if (focusMode) {
    return (
      <div className="fixed inset-0 z-50 bg-[var(--bg)] p-4 sm:p-8 flex flex-col justify-between gap-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-[var(--fg-strong)]">Focus Mode</span>
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            className="btn btn-ghost btn-sm"
          >
            Close
          </button>
        </div>
        <div className="flex-1 flex items-center justify-center">{timerSurface}</div>
        {controls}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {timerSurface}
      {controls}
    </div>
  );
}
