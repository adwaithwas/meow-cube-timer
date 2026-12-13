import { randomScrambleForEvent } from 'cubing/scramble';
import { setSearchDebug } from 'cubing/search';
import type { PuzzleType, Scramble } from '../types';

setSearchDebug({ prioritizeEsbuildWorkaroundForWorkerInstantiation: true });

export const PUZZLE_TYPES: PuzzleType[] = [
  '2x2',
  '3x3',
  '4x4',
  '5x5',
  '6x6',
  '7x7',
  '3x3oh',
  'pyraminx',
  'skewb',
  'megaminx',
  'square-1',
  'clock',
];

const PUZZLE_MAP: Record<PuzzleType, string> = {
  '2x2': '222',
  '3x3': '333',
  '4x4': '444',
  '5x5': '555',
  '6x6': '666',
  '7x7': '777',
  '3x3oh': '333oh',
  'pyraminx': 'pyram',
  'skewb': 'skewb',
  'megaminx': 'minx',
  'square-1': 'sq1',
  'clock': 'clock',
};

const PuzzleNames: Record<PuzzleType, string> = {
  '2x2': '2x2',
  '3x3': '3x3',
  '4x4': '4x4',
  '5x5': '5x5',
  '6x6': '6x6',
  '7x7': '7x7',
  '3x3oh': '3x3 OH',
  'pyraminx': 'Pyraminx',
  'skewb': 'Skewb',
  'megaminx': 'Megaminx',
  'square-1': 'Square-1',
  'clock': 'Clock',
};

export async function generateScramble(puzzle: PuzzleType): Promise<Scramble> {
  const eventName = PUZZLE_MAP[puzzle];
  if (!eventName) {
    throw new Error(`Unsupported puzzle: ${puzzle}`);
  }

  const alg = await randomScrambleForEvent(eventName);
  const notation = alg.toString();

  return {
    id: crypto.randomUUID(),
    puzzle,
    notation,
    generatedAt: Date.now(),
  };
}

export function getPuzzleName(puzzle: PuzzleType): string {
  return PuzzleNames[puzzle] || puzzle;
}

export function getSupportedPuzzles(): PuzzleType[] {
  return PUZZLE_TYPES.slice();
}
