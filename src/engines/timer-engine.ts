import type { SolveRecord, Statistics, Checkpoint } from '../types';

export type TimerMode = 'individual' | 'continuous';

export interface TimerState {
  isRunning: boolean;
  isStopped: boolean;
  startTime: number | null;
  elapsedTime: number; // in milliseconds
  lastSplitTime: number | null;
  checkpointTimes: number[]; // milliseconds
  checkpointLabels: string[];
  mode: TimerMode;
  lapNumber: number;
}

export interface TimerEvent {
  type: 'start' | 'stop' | 'lap' | 'checkpoint' | 'reset';
  time: number;
  elapsed: number;
}

export class TimerEngine {
  private mode: TimerMode;
  private state: TimerState;
  private listeners: ((event: TimerEvent) => void)[] = [];
  private timeoutId: number | null = null;

  constructor(mode: TimerMode = 'individual', checkpointCount = 2, checkpointLabels: string[] = []) {
    this.mode = mode;
    this.state = {
      isRunning: false,
      isStopped: true,
      startTime: null,
      elapsedTime: 0,
      lastSplitTime: null,
      checkpointTimes: [],
      checkpointLabels: checkpointLabels.slice(),
      mode,
      lapNumber: 0,
    };
  }

  getState(): TimerState {
    return { ...this.state };
  }

  addListener(listener: (event: TimerEvent) => void) {
    this.listeners.push(listener);
  }

  removeListener(listener: (event: TimerEvent) => void) {
    this.listeners = this.listeners.filter(l => l !== listener);
  }

  private notify(event: TimerEvent) {
    this.listeners.forEach(listener => listener(event));
  }

  start(): void {
    if (this.state.isRunning) return;

    this.state.isRunning = true;
    this.state.isStopped = false;
    this.state.startTime = performance.now();
    this.state.elapsedTime = 0;
    this.state.lastSplitTime = 0;
    this.state.checkpointTimes = [];
    this.state.lapNumber = 0;

    this.notify({
      type: 'start',
      time: performance.now(),
      elapsed: 0,
    });

    this.runLoop();
  }

  private runLoop(): void {
    if (!this.state.isRunning) return;

    const now = performance.now();
    const delta = now - (this.state.startTime || now);
    this.state.elapsedTime = Math.round(delta);

    this.notify({
      type: 'tick',
      time: now,
      elapsed: this.state.elapsedTime,
    });

    this.timeoutId = window.requestAnimationFrame(() => this.runLoop());
  }

  stop(): number {
    if (!this.state.isRunning) return this.state.elapsedTime;

    if (this.timeoutId) {
      window.cancelAnimationFrame(this.timeoutId);
      this.timeoutId = null;
    }

    this.state.isRunning = false;
    this.state.isStopped = true;

    // Record final elapsed time
    const finalTime = this.state.elapsedTime;

    this.notify({
      type: 'stop',
      time: performance.now(),
      elapsed: finalTime,
    });

    return finalTime;
  }

  recordLap(): { split: number; cumulative: number } {
    if (!this.state.isRunning) {
      return { split: this.state.elapsedTime, cumulative: this.state.elapsedTime };
    }

    const current = this.state.elapsedTime;
    this.state.checkpointTimes.push(current);
    this.state.lapNumber++;

    const cumulative = this.state.checkpointTimes.reduce(
      (sum, t) => sum + t, 0
    );

    this.notify({
      type: 'lap',
      time: performance.now(),
      elapsed: current,
    });

    return { split: current, cumulative };
  }

  recordCheckpoint(label: string): { split: number; cumulative: number } {
    if (!this.state.isRunning) {
      return { split: this.state.elapsedTime, cumulative: this.state.elapsedTime };
    }

    const current = this.state.elapsedTime;
    
    // If we already have checkpoints, the split is from the previous checkpoint
    const previousCheckpoint = this.state.checkpointTimes.length > 0 
      ? this.state.checkpointTimes[this.state.checkpointTimes.length - 1] 
      : 0;
    
    const split = current - previousCheckpoint;
    const cumulative = current;

    this.state.checkpointTimes.push(current);
    this.state.checkpointLabels.push(label);

    this.notify({
      type: 'checkpoint',
      time: performance.now(),
      elapsed: current,
    });

    return { split, cumulative };
  }

  reset(): void {
    if (this.timeoutId) {
      window.cancelAnimationFrame(this.timeoutId);
      this.timeoutId = null;
    }

    this.state.isRunning = false;
    this.state.isStopped = true;
    this.state.elapsedTime = 0;
    this.state.startTime = null;
    this.state.lastSplitTime = null;
    this.state.checkpointTimes = [];
    this.state.lapNumber = 0;

    this.notify({
      type: 'reset',
      time: performance.now(),
      elapsed: 0,
    });
  }

  getSplitDisplay(checkpointIndex: number): { split: string; cumulative: string } {
    const cumulative = this.state.checkpointTimes[checkpointIndex] || 0;
    const split = checkpointIndex > 0 
      ? (this.state.checkpointTimes[checkpointIndex] || 0) - (this.state.checkpointTimes[checkpointIndex - 1] || 0)
      : cumulative;

    return {
      split: formatTimeMS(split),
      cumulative: formatTimeMS(cumulative),
    };
  }

  getStateString(): string {
    return formatTimeMS(this.state.elapsedTime);
  }

  stopAndReset(): number {
    const finalTime = this.stop();
    this.reset();
    return finalTime;
  }

  dispose(): void {
    if (this.timeoutId) {
      window.cancelAnimationFrame(this.timeoutId);
      this.timeoutId = null;
    }
    this.listeners = [];
  }
}

function formatTimeMS(ms: number): string {
  if (ms === 0) return '0.00';
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const centiseconds = Math.round((ms % 1000) / 10);
  
  if (minutes > 0) {
    return `${minutes}:${seconds.toFixed(2).split('.')[1]}`;
  }
  return `${seconds.toFixed(2)}`;
}