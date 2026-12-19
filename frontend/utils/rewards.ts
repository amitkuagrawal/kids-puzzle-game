import { LevelProgress } from './localStorage';

/** Coins earned for each completed puzzle. */
export const COINS_PER_PUZZLE = 10;

const PUZZLES_PER_LEVEL = 5;

/** Total coins, derived from saved level progress so nothing extra needs storing. */
export const coinsFromProgress = (progress: LevelProgress): number =>
  Object.values(progress.levelCompletions || {}).reduce((sum, n) => sum + (n || 0), 0) *
  COINS_PER_PUZZLE;

/** How far through the current level the child is, from 0 to 1. */
export const levelFill = (progress: LevelProgress): number => {
  const done = progress.levelCompletions?.[progress.currentLevel] || 0;
  return Math.min(done / PUZZLES_PER_LEVEL, 1);
};
