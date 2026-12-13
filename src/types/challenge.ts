import type { PuzzleType } from './index';

export interface ChallengeSplit {
  puzzle: PuzzleType;
  scrambleId: string;
  scrambleNotation: string;
  splitMs: number;
  cumulativeMs: number;
}

export interface ChallengeRecord {
  id: string;
  sessionId: string;
  sessionName: string;
  puzzles: PuzzleType[];
  scrambles: { puzzle: PuzzleType; notation: string; id: string }[];
  splits: ChallengeSplit[];
  totalMs: number;
  timestamp: number;
}
