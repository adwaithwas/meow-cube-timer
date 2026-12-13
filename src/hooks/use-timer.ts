import React from 'react';

interface TimerState {
  isRunning: boolean;
  isStopped: boolean;
  startTime: number | null;
  elapsedTime: number; // in milliseconds
  lastSplitTime: number | null;
  checkpointTimes: number[]; // milliseconds since session start
  checkpointLabels: string[];
  mode: 'individual' | 'continuous';
  lapNumber: number;
}

export function useTimer(initialMode: 'individual' | 'continuous' = 'individual') {
  const [timerState, setTimerState] = React.useState<TimerState>({
    isRunning: false,
    isStopped: true,
    startTime: null,
    elapsedTime: 0,
    lastSplitTime: null,
    checkpointTimes: [],
    checkpointLabels: [],
    mode: initialMode,
    lapNumber: 0,
  });

  // Start the timer
  const start = useCallback(() => {
    setTimerState((prev) => ({
      ...prev,
      isRunning: true,
      isStopped: false,
      startTime: performance.now(),
      elapsedTime: 0,
    }));
  }, []);

  // Stop the timer
  const stop = useCallback(() => {
    setTimerState((prev) => {
      const elapsed = prev.elapsedTime;
      return {
        ...prev,
        isRunning: false,
        isStopped: true,
        elapsedTime: elapsed,
      };
    });
  }, []);

  // Reset the timer
  const reset = useCallback(() => {
    setTimerState({
      isRunning: false,
      isStopped: true,
      startTime: null,
      elapsedTime: 0,
      lastSplitTime: null,
      checkpointTimes: [],
      checkpointLabels: [],
      mode: initialMode,
      lapNumber: 0,
    });
  }, [initialMode]);

  // Record a checkpoint/split
  const recordCheckpoint = useCallback((label: string) => {
    if (!timerState.isRunning) {
      // If not running, return current elapsed time
      return { split: timerState.elapsedTime, cumulative: timerState.elapsedTime };
    }

    const current = timerState.elapsedTime;
    const previousCheckpoint = timerState.checkpointTimes[timerState.checkpointTimes.length - 1] || 0;
    const split = current - previousCheckpoint;
    const cumulative = current;

    const newCheckpointTimes = [...timerState.checkpointTimes, current];
    const newCheckpointLabels = [...timerState.checkpointLabels, label];

    setTimerState({
      ...timerState,
      checkpointTimes: newCheckpointTimes,
      checkpointLabels: newCheckpointLabels,
      lapNumber: timerState.lapNumber + 1,
    });

    return { split, cumulative };
  }, [timerState]);

  // Get split display for a specific checkpoint index
  const getSplitDisplay = useCallback((checkpointIndex: number) => {
    const cumulative = timerState.checkpointTimes[checkpointIndex] || 0;
    const split = checkpointIndex > 0
      ? (timerState.checkpointTimes[checkpointIndex] || 0) - (timerState.checkpointTimes[checkpointIndex - 1] || 0)
      : cumulative;

    const format = (ms: number) => {
      if (ms === 0) return '0.00';
      const totalSeconds = ms / 1000;
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      return `${minutes}:${seconds.toFixed(2).split('.')[1]}`;
    };

    return {
      split: format(split),
      cumulative: format(cumulative),
    };
  }, [timerState]);

  // Get timer display string
  const getDisplayTime = useCallback(() => {
    const minutes = Math.floor(timerState.elapsedTime / 60000);
    const seconds = (timerState.elapsedTime % 60000) / 1000;
    const centiseconds = Math.round((timerState.elapsedTime % 1000) / 10);
    
    if (minutes > 0) {
      return `${minutes}:${seconds.toFixed(2).split('.')[1]}`;
    }
    return `${seconds.toFixed(2)}`;
  }, [timerState.elapsedTime]);

  // Toggle running/stopped state
  const toggle = useCallback(() => {
    setTimerState((prev) => ({
      ...prev,
      isRunning: !prev.isRunning,
      isStopped: !prev.isRunning ? false : prev.isStopped,
    }));
  }, []);

  return {
    timerState,
    start,
    stop,
    reset,
    recordCheckpoint,
    getSplitDisplay,
    getDisplayTime,
    toggle,
  };
}