/**
 * Pure math problem generator. No DOM or three.js: every problem has an integer answer and four
 * distinct non-negative answer choices. Difficulty comes from the player's level (chosen before
 * the match) and the tier of the action (a short pass is easier than a through ball).
 */
export type Level = 'easy' | 'medium' | 'hard'
export type Tier = 1 | 2 | 3
/** How the question is asked: `a + b = ?`, `? + b = c` or `3x + 5 = 20, x = ?`. */
export type Ask = 'result' | 'missing' | 'x'
export type Problem = {
  /** Display expression using ×, ÷ and − glyphs, e.g. "7 × 8". */
  text: string
  ask: Ask
  answer: number
  choices: number[]
  level: Level
  tier: Tier
}
export type Rng = () => number
/** Small deterministic PRNG (mulberry32) so tests and replays are reproducible. */
export function rng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard']
const int = (r: Rng, min: number, max: number) => min + Math.floor(r() * (max - min + 1))
const pick = <T>(r: Rng, items: readonly T[]): T => items[Math.floor(r() * items.length)]
type Raw = { text: string; ask: Ask; answer: number; near?: number[] }
const add = (a: number, b: number): Raw => ({ text: `${a} + ${b}`, ask: 'result', answer: a + b, near: [a + b + 10, a + b - 10, a - b] })
const sub = (a: number, b: number): Raw => ({ text: `${a} − ${b}`, ask: 'result', answer: a - b, near: [a + b, a - b + 10, a - b - 10] })
const mul = (a: number, b: number): Raw => ({ text: `${a} × ${b}`, ask: 'result', answer: a * b, near: [a * (b + 1), a * (b - 1), (a + 1) * b, a + b] })
const div = (q: number, b: number): Raw => ({ text: `${q * b} ÷ ${b}`, ask: 'result', answer: q, near: [q + 2, q - 2, q * 2] })
const missingAdd = (a: number, b: number): Raw => ({ text: `? + ${b} = ${a + b}`, ask: 'missing', answer: a, near: [a + b, b, a + 10] })
const missingSub = (c: number, b: number): Raw => ({ text: `? − ${b} = ${c}`, ask: 'missing', answer: b + c, near: [c - b, c, b + c + 10] })
const missingMul = (a: number, b: number): Raw => ({ text: `? × ${b} = ${a * b}`, ask: 'missing', answer: a, near: [a * b - b, a + 1, a - 1, b] })
/**
 * The difficulty ladder: 9 rungs, three per level, one per action tier. The coach can shift a
 * problem up or down the ladder (see coach.ts), so a Rookie on a hot streak meets Pro problems
 * and a struggling Master gets a breather, while points still follow the chosen action's tier.
 */
export const RUNGS = 9
export function rungOf(level: Level, tier: Tier, shift = 0): number {
  return Math.max(0, Math.min(RUNGS - 1, LEVELS.indexOf(level) * 3 + tier - 1 + shift))
}
const RUNG_GENERATORS: ReadonlyArray<ReadonlyArray<(r: Rng) => Raw>> = [
  // 0 · Rookie 1: sums within 18, number bonds to 10, doubles
  [r => add(int(r, 1, 9), int(r, 1, 9)), r => missingAdd(int(r, 1, 9), 10 - int(r, 1, 9)), r => { const a = int(r, 2, 9); return add(a, a) }],
  // 1 · Rookie 2: subtraction within 20, bridging 10
  [r => { const a = int(r, 10, 20); return sub(a, int(r, 2, a - 1)) }, r => add(int(r, 6, 12), int(r, 4, 8)), r => missingAdd(int(r, 2, 10), int(r, 2, 10))],
  // 2 · Rookie 3: two-digit sums and differences, missing numbers
  [r => add(int(r, 11, 39), int(r, 3, 19)), r => { const a = int(r, 21, 50); return sub(a, int(r, 3, 19)) }, r => missingAdd(int(r, 3, 12), int(r, 3, 9)), r => missingSub(int(r, 3, 15), int(r, 2, 9))],
  // 3 · Pro 1: sums to 100, three terms
  [r => add(int(r, 12, 59), int(r, 11, 39)), r => { const a = int(r, 40, 99); return sub(a, int(r, 11, a - 10)) }, r => {
    const a = int(r, 10, 40); const b = int(r, 5, 30); const c = int(r, 2, Math.min(25, a + b))
    return { text: `${a} + ${b} − ${c}`, ask: 'result', answer: a + b - c, near: [a + b + c, a + b - c + 10, a - b + c] }
  }],
  // 4 · Pro 2: times tables, missing factor
  [r => mul(int(r, 2, 10), int(r, 2, 10)), r => mul(int(r, 2, 10), int(r, 2, 10)), r => missingMul(int(r, 2, 10), int(r, 2, 10))],
  // 5 · Pro 3: division, a × b + c, brackets
  [r => div(int(r, 2, 10), int(r, 2, 10)), r => {
    const a = int(r, 2, 9); const b = int(r, 2, 9); const c = int(r, 2, 20)
    return { text: `${a} × ${b} + ${c}`, ask: 'result', answer: a * b + c, near: [a * (b + c), a * b + c + 10, a * b] }
  }, r => {
    const a = int(r, 2, 8); const b = int(r, 2, 8); const c = int(r, 2, 6)
    return { text: `(${a} + ${b}) × ${c}`, ask: 'result', answer: (a + b) * c, near: [a + b * c, (a + b) * (c + 1), a * c + b] }
  }],
  // 6 · Master 1: bigger tables, squares
  [r => mul(int(r, 3, 12), int(r, 3, 12)), r => mul(int(r, 6, 12), int(r, 6, 12)), r => {
    const a = int(r, 2, 15)
    return { text: `${a}²`, ask: 'result', answer: a * a, near: [a * 2, a * a + a, (a + 1) * (a + 1)] }
  }],
  // 7 · Master 2: two-digit × one-digit, long division, missing factor
  [r => mul(int(r, 12, 49), int(r, 3, 9)), r => div(int(r, 11, 19), int(r, 3, 9)), r => missingMul(int(r, 6, 15), int(r, 3, 12))],
  // 8 · Master 3: equations, order of operations
  [r => {
    const a = int(r, 2, 9); const x = int(r, 2, 12); const b = int(r, 1, 20)
    return { text: `${a}x + ${b} = ${a * x + b}`, ask: 'x', answer: x, near: [x + 1, x - 1, a * x, x + 2] }
  }, r => {
    const a = int(r, 5, 40); const b = int(r, 2, 9); const c = int(r, 2, 9)
    return { text: `${a} + ${b} × ${c}`, ask: 'result', answer: a + b * c, near: [(a + b) * c, a + b + c, a + b * c + 10] }
  }, r => {
    const c = int(r, 2, 9); const b = int(r, 2, 9); const a = b + int(r, 2, 9)
    return { text: `(${a} − ${b}) × ${c}`, ask: 'result', answer: (a - b) * c, near: [a - b * c, (a - b) * (c + 1), a * c - b] }
  }],
]
/** Four distinct non-negative choices including the answer, in random order. */
export function makeChoices(answer: number, near: number[], r: Rng): number[] {
  const out = new Set<number>([answer])
  const candidates = [...near, answer + 1, answer - 1, answer + 2, answer - 2, answer + 10, answer - 10, answer + 3]
    .filter(n => Number.isInteger(n) && n >= 0 && n !== answer)
  // Prefer the plausible mistakes first, then fill with neighbours.
  for (const n of shuffle(candidates.slice(0, near.length), r)) if (out.size < 4) out.add(n)
  for (const n of shuffle(candidates.slice(near.length), r)) if (out.size < 4) out.add(n)
  let k = 4
  while (out.size < 4) out.add(answer + k++)
  return shuffle([...out], r)
}
function shuffle<T>(items: T[], r: Rng): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
/**
 * A problem for an action of `tier` at the player's `level`. `shift` moves it along the difficulty
 * ladder (adaptive coach); `avoid` holds recently shown texts so the same sum does not repeat.
 */
export function generateProblem(level: Level, tier: Tier, r: Rng = Math.random, shift = 0, avoid: ReadonlySet<string> = new Set()): Problem {
  const gens = RUNG_GENERATORS[rungOf(level, tier, shift)]
  let raw = pick(r, gens)(r)
  for (let tries = 0; tries < 8 && avoid.has(raw.text); tries += 1) raw = pick(r, gens)(r)
  return { text: raw.text, ask: raw.ask, answer: raw.answer, choices: makeChoices(raw.answer, raw.near ?? [], r), level, tier }
}
/** Seconds allowed for a tier, with the optional "more time" assist. */
export function timeLimit(tier: Tier, limits: { timeEasy: number; timeMedium: number; timeHard: number; relaxedFactor: number }, relaxed: boolean): number {
  const base = tier === 1 ? limits.timeEasy : tier === 2 ? limits.timeMedium : limits.timeHard
  return relaxed ? base * limits.relaxedFactor : base
}
