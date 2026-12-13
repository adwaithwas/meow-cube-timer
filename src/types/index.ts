export type PuzzleType =
  | '2x2'
  | '3x3'
  | '4x4'
  | '5x5'
  | '6x6'
  | '7x7'
  | '3x3oh'
  | 'pyraminx'
  | 'skewb'
  | 'megaminx'
  | 'square-1'
  | 'clock';

export type TimerMode = 'individual' | 'continuous';
export type Penalty = 'none' | '+2' | 'dnf';
export type SessionStatus = 'idle' | 'active' | 'complete';

export interface Scramble {
  id: string;
  puzzle: PuzzleType;
  notation: string;
  generatedAt: number;
}

export interface SessionConfig {
  id: string;
  name: string;
  puzzles: PuzzleType[];
  attempts: number[];
  mode: TimerMode;
  checkpointCount: number;
  checkpointLabels: string[];
  createdAt: number;
}

export interface SolveRecord {
  id: string;
  sessionId: string;
  puzzle: PuzzleType;
  scrambleId: string;
  scrambleNotation: string;
  time: number; // ms, includes +2 already applied for stats? store raw + penalty
  rawTime: number;
  timestamp: number;
  penalty: Penalty;
  isCompleted: boolean;
}

export interface SessionData {
  id: string;
  name: string;
  config: SessionConfig;
  scrambles: Scramble[];
  solved: string[]; // solve ids (legacy/simple)
  checkpoints: any[];
  currentAttemptIndex: number;
  status: SessionStatus;
  startTime: number | null;
}

export interface Statistics {
  bestSingle: number | null;
  worstSingle: number | null;
  currentSingle: number | null;
  mo3: number | null;
  ao5: number | null;
  ao12: number | null;
  sessionMean: number | null;
  totalSolves: number;
  dnfCount: number;
  plus2Count: number;
  bestMo3?: number | null;
  bestAo5?: number | null;
  bestAo12?: number | null;
}
