import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { LEVELS, RUNGS, generateProblem, makeChoices, rng, rungOf, timeLimit, type Problem, type Tier } from '../src/game/math'
/** Evaluate a generated problem from its text, independently of the generator. */
function evaluate(expr: string): number {
  const js = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/(\d+)²/g, '($1**2)')
  return Function(`return (${js})`)() as number
}
function solve(p: Problem): number {
  if (p.ask === 'result') return evaluate(p.text)
  // "? × 6 = 42" or "3x + 5 = 20": find the unknown by brute force.
  const [left, right] = p.text.split('=')
  for (let n = 0; n <= 2000; n += 1) {
    const filled = p.ask === 'missing' ? left.replace('?', String(n)) : left.replace(/(\d+)x/, `$1 × ${n}`)
    if (evaluate(filled) === evaluate(right)) return n
  }
  return NaN
}
describe('math problems', () => {
  it('always produce an integer answer that matches the expression', () => {
    const r = rng(1234)
    for (const level of LEVELS) {
      for (const tier of [1, 2, 3] as Tier[]) {
        for (let i = 0; i < 300; i += 1) {
          const p = generateProblem(level, tier, r)
          expect(Number.isInteger(p.answer)).toBe(true)
          expect(p.answer).toBeGreaterThanOrEqual(0)
          expect(solve(p)).toBe(p.answer)
          expect(p.tier).toBe(tier)
          expect(p.level).toBe(level)
        }
      }
    }
  })
  it('offers four distinct non-negative choices including the answer', () => {
    const r = rng(99)
    for (const level of LEVELS) {
      for (const tier of [1, 2, 3] as Tier[]) {
        for (let i = 0; i < 200; i += 1) {
          const p = generateProblem(level, tier, r)
          expect(p.choices).toHaveLength(4)
          expect(new Set(p.choices).size).toBe(4)
          expect(p.choices).toContain(p.answer)
          for (const c of p.choices) expect(c).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })
  it('keeps beginner sums small and uses the times table on medium tier 2', () => {
    const r = rng(7)
    for (let i = 0; i < 200; i += 1) {
      expect(generateProblem('easy', 1, r).answer).toBeLessThanOrEqual(18)
      const m = generateProblem('medium', 2, r)
      expect(m.text).toMatch(/^(\d+|\?) × \d+( = \d+)?$/)
      expect(m.answer).toBeLessThanOrEqual(100)
    }
  })
  it('is deterministic for a given seed', () => {
    const a = generateProblem('hard', 3, rng(5))
    const b = generateProblem('hard', 3, rng(5))
    expect(a).toEqual(b)
  })
  it('fills choices even for answer 0', () => {
    const c = makeChoices(0, [], rng(3))
    expect(c).toHaveLength(4)
    expect(new Set(c).size).toBe(4)
    expect(c).toContain(0)
    expect(Math.min(...c)).toBeGreaterThanOrEqual(0)
  })
  it('gives harder tiers more time and applies the relaxed assist', () => {
    expect(timeLimit(1, CONFIG.problem, false)).toBe(CONFIG.problem.timeEasy)
    expect(timeLimit(3, CONFIG.problem, false)).toBeGreaterThan(timeLimit(2, CONFIG.problem, false))
    expect(timeLimit(2, CONFIG.problem, true)).toBeCloseTo(CONFIG.problem.timeMedium * CONFIG.problem.relaxedFactor)
  })
  it('stays correct across every coach shift', () => {
    const r = rng(42)
    for (const level of LEVELS) {
      for (const tier of [1, 2, 3] as Tier[]) {
        for (let shift = -2; shift <= 2; shift += 1) {
          for (let i = 0; i < 60; i += 1) {
            const p = generateProblem(level, tier, r, shift)
            expect(solve(p)).toBe(p.answer)
            expect(p.tier).toBe(tier)
          }
        }
      }
    }
  })
  it('maps level, tier and shift onto the ladder and clamps the ends', () => {
    expect(rungOf('easy', 1)).toBe(0)
    expect(rungOf('medium', 2)).toBe(4)
    expect(rungOf('hard', 3)).toBe(RUNGS - 1)
    expect(rungOf('easy', 1, -2)).toBe(0)
    expect(rungOf('hard', 3, 2)).toBe(RUNGS - 1)
    expect(rungOf('easy', 3, 2)).toBe(4)
  })
  it('avoids recently shown problems', () => {
    const r = rng(11)
    const seen = new Set<string>()
    let repeats = 0
    for (let i = 0; i < 40; i += 1) {
      const p = generateProblem('medium', 2, r, 0, seen)
      if (seen.has(p.text)) repeats += 1
      seen.add(p.text)
    }
    expect(repeats).toBe(0)
  })
})
