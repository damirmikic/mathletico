/**
 * Adaptive difficulty. The coach watches recent answers and shifts problems along the difficulty
 * ladder (math.ts): fast, correct streaks move it up, repeated misses move it down. Pure and unit
 * tested; the game keeps one Coach per match.
 */
export type Coach = {
  /** Rungs added to every problem, between MIN_SHIFT and MAX_SHIFT. */
  shift: number
  /** Answers since the last change: 2 = fast and correct, 1 = correct, 0 = wrong or timeout. */
  window: number[]
  /** Highest shift reached this match (shown on the results screen). */
  peak: number
}

export const MIN_SHIFT = -2
export const MAX_SHIFT = 2
/** Correct answers in the first half of the time limit count as fast. */
const FAST = 0.5

export function createCoach(): Coach {
  return { shift: 0, window: [], peak: 0 }
}

/** Record an answer; `used` is the share of the time limit spent (0..1). Returns the change, if any. */
export function coachAnswer(c: Coach, correct: boolean, used: number): { coach: Coach; change: -1 | 0 | 1 } {
  const window = [...c.window, correct ? (used <= FAST ? 2 : 1) : 0].slice(-5)
  const last3 = window.slice(-3)
  // Two misses out of the last three: ease off quickly so nobody gets stuck.
  if (last3.filter(v => v === 0).length >= 2 && c.shift > MIN_SHIFT) {
    return { coach: { ...c, shift: c.shift - 1, window: [] }, change: -1 }
  }
  // Four correct in a row, at least three of them fast: step up.
  const last4 = window.slice(-4)
  if (last4.length === 4 && last4.every(v => v > 0) && last4.filter(v => v === 2).length >= 3 && c.shift < MAX_SHIFT) {
    const shift = c.shift + 1
    return { coach: { shift, window: [], peak: Math.max(c.peak, shift) }, change: 1 }
  }
  return { coach: { ...c, window }, change: 0 }
}

/** Points multiplier for the current shift: harder problems are worth more. */
export function shiftBonus(shift: number): number {
  return 1 + 0.15 * shift
}
