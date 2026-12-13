import React from 'react';
import { formatTime } from '../../engines/statistics-engine';

interface TimerPanelProps {
  mode: 'individual' | 'continuous';
  timerState: {
    isRunning: boolean;
    isStopped: boolean;
    startTime: number | null;
    elapsedTime: number;
    lastSplitTime: number | null;
    checkpointTimes: number[];
    checkpointLabels: string[];
    mode: 'individual' | 'continuous';
    lapNumber: number;
  };
  onToggle: () => void;
  onReset: () => void;
}

export function TimerPanel({ mode, timerState, onToggle, onReset }: TimerPanelProps) {
  const displayTime = timerState.elapsedTime > 0 ? formatTime(timerState.elapsedTime) : '0.00';
  const displayLap = `Attempt ${timerState.lapNumber + 1}`;
  
  return (
    <div className="timer-container">
      <div className="timer-display">
        <div className="timer-time">{displayTime}</div>
        <div className="timer-label">{displayLap}</div>
      </div>
      
      <div className="timer-controls">
        <button 
          onClick={onToggle}
          className="btn timer-btn-start"
          aria-label={timerState.isRunning ? 'Stop timer' : 'Start timer'}
        >
          {timerState.isRunning ? 'Stop' : 'Start'}
        </button>
        <button 
          onClick={onReset}
          className="btn timer-btn-reset"
          aria-label="Reset timer"
        >
          Reset
        </button>
      </div>
    </div>
  );
}