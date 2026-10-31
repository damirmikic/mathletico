import { CONFIG } from './config'
import type { Ask, Level, Tier } from './math'
/**
 * Pure match rules: points, streaks, goals, clock and the final result. No three.js, no DOM — the
 * scene reports events and reads the resulting state, and unit tests cover every rule here.
 */
export type Outcome = 'win' | 'draw' | 'loss'
/** A missed problem, kept for the review on the results screen. `given` is null on a timeout. */
export type Mistake = { text: string; ask: Ask; answer: number; given: number | null }
export const MAX_MISTAKES = 8
export type MatchState = {
  unranked: boolean
  phase: 'playing' | 'over'
  outcome?: Outcome
  level: Level
  minute: number
  us: number
  them: number
  points: number
  streak: number
  bestStreak: number
  answered: number
  correct: number
  saves: number
  /** Passes flagged offside. */
  offsides: number
  /** Coins picked up on the pitch during the match (paid out at full time). */
  coins: number
  /** Real seconds spent playing (for the results screen). */
  elapsed: number
  /** Result bonus (already included in `points`), kept separate for the results screen. */
  resultBonus: number
  mistakes: Mistake[]
}
export function createMatch(level: Level): MatchState {
  return {
    unranked: false, phase: 'playing', level, minute: 0, us: 0, them: 0, points: 0, streak: 0, bestStreak: 0,
    answered: 0, correct: 0, saves: 0, offsides: 0, coins: 0, elapsed: 0, resultBonus: 0, mistakes: [],
  }
}
export function streakMultiplier(streak: number, rules = CONFIG): number {
  return Math.min(rules.score.streakMax, 1 + rules.score.streakStep * streak)
}
/**
 * Record an answer. `used`/`limit` are seconds; a timeout is simply a wrong answer.
 * Points for a correct answer use the streak before this answer; `bonus` scales them for the
 * coach's difficulty shift.
 */
export function answer(s: MatchState, correct: boolean, tier: Tier, used: number, limit: number, rules = CONFIG, bonus = 1): { state: MatchState; points: number } {
  if (s.phase !== 'playing') return { state: s, points: 0 }
  if (!correct) return { state: { ...s, answered: s.answered + 1, streak: 0 }, points: 0 }
  const speed = 1 + rules.score.speedBonus * Math.max(0, 1 - used / Math.max(0.001, limit))
  const points = Math.round((rules.score.base * tier * speed * streakMultiplier(s.streak, rules) * bonus) / 5) * 5
  const streak = s.streak + 1
  return {
    state: { ...s, answered: s.answered + 1, correct: s.correct + 1, streak, bestStreak: Math.max(s.bestStreak, streak), points: s.points + points },
    points,
  }
}
/** Remember a missed problem (most recent first, bounded) for the post-match review. */
export function recordMistake(s: MatchState, mistake: Mistake): MatchState {
  if (s.phase !== 'playing' || s.mistakes.some(m => m.text === mistake.text)) return s
  return { ...s, mistakes: [mistake, ...s.mistakes].slice(0, MAX_MISTAKES) }
}
export function goalFor(s: MatchState, rules = CONFIG): MatchState {
  return s.phase === 'playing' ? { ...s, us: s.us + 1, points: s.points + rules.score.goal } : s
}
export function goalAgainst(s: MatchState): MatchState {
  return s.phase === 'playing' ? { ...s, them: s.them + 1 } : s
}
export function save(s: MatchState, rules = CONFIG): MatchState {
  return s.phase === 'playing' ? { ...s, saves: s.saves + 1, points: s.points + rules.score.save } : s
}
/** The flag goes up: no points, and the streak survives (it was a decision, not a wrong answer). */
export function offside(s: MatchState): MatchState {
  return s.phase === 'playing' ? { ...s, offsides: s.offsides + 1 } : s
}
export function pickCoins(s: MatchState, coins: number): MatchState {
  return s.phase === 'playing' ? { ...s, coins: s.coins + coins } : s
}
export function advance(s: MatchState, minutes: number): MatchState {
  return s.phase === 'playing' ? { ...s, minute: s.minute + minutes } : s
}
export function tickReal(s: MatchState, dt: number): MatchState {
  return s.phase === 'playing' ? { ...s, elapsed: s.elapsed + dt } : s
}
export function isFullTime(s: MatchState, rules = CONFIG): boolean {
  return s.minute >= rules.match.minutes
}
/** Blow the final whistle: decide the outcome and add the result bonus. */
export function finish(s: MatchState, rules = CONFIG): MatchState {
  if (s.phase !== 'playing') return s
  const outcome: Outcome = s.us > s.them ? 'win' : s.us === s.them ? 'draw' : 'loss'
  const resultBonus = outcome === 'win' ? rules.score.win : outcome === 'draw' ? rules.score.draw : 0
  return { ...s, phase: 'over', outcome, resultBonus, points: s.points + resultBonus, minute: Math.max(s.minute, rules.match.minutes) }
}
export function accuracy(s: MatchState): number {
  return s.answered === 0 ? 0 : s.correct / s.answered
}
/** Results stars: 1 for a win, +1 for 80% accuracy, +1 for a clean sheet win. */
export function stars(s: MatchState): number {
  if (s.outcome !== 'win') return 0
  let n = 1
  if (accuracy(s) >= 0.8) n += 1
  if (s.them === 0) n += 1
  return n
}
/** Match clock shown on the scoreboard: 0' … 90' (stoppage time shows as 90+). */
export function formatMinute(minute: number, rules = CONFIG): string {
  const m = Math.floor(minute)
  return m >= rules.match.minutes ? `${rules.match.minutes}'` : `${m}'`
}
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
