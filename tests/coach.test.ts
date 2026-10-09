import { describe, expect, it } from 'vitest'
import { MAX_SHIFT, MIN_SHIFT, coachAnswer, createCoach, shiftBonus, type Coach } from '../src/game/coach'
import { MAX_MISTAKES, answer, createMatch, finish, recordMistake } from '../src/game/rules'

function feed(c: Coach, answers: Array<[boolean, number]>): { coach: Coach; changes: number[] } {
  const changes: number[] = []
  for (const [correct, used] of answers) {
    const r = coachAnswer(c, correct, used)
    c = r.coach
    if (r.change) changes.push(r.change)
  }
  return { coach: c, changes }
}

describe('coach', () => {
  it('steps up after four correct answers with at least three fast', () => {
    const { coach, changes } = feed(createCoach(), [[true, 0.2], [true, 0.3], [true, 0.8], [true, 0.1]])
    expect(changes).toEqual([1])
    expect(coach.shift).toBe(1)
    expect(coach.peak).toBe(1)
    expect(coach.window).toEqual([])
  })
  it('does not step up for slow correct answers', () => {
    const { coach } = feed(createCoach(), [[true, 0.9], [true, 0.8], [true, 0.7], [true, 0.6]])
    expect(coach.shift).toBe(0)
  })
  it('eases off after two misses in three answers', () => {
    const { coach, changes } = feed(createCoach(), [[false, 1], [true, 0.4], [false, 0.5]])
    expect(changes).toEqual([-1])
    expect(coach.shift).toBe(-1)
  })
  it('stays within its bounds', () => {
    const fast = Array.from({ length: 40 }, () => [true, 0.1] as [boolean, number])
    expect(feed(createCoach(), fast).coach.shift).toBe(MAX_SHIFT)
    const wrong = Array.from({ length: 40 }, () => [false, 1] as [boolean, number])
    expect(feed(createCoach(), wrong).coach.shift).toBe(MIN_SHIFT)
  })
  it('pays more for harder problems', () => {
    expect(shiftBonus(0)).toBe(1)
    expect(shiftBonus(2)).toBeGreaterThan(shiftBonus(1))
    expect(shiftBonus(-2)).toBeLessThan(1)
    const plain = answer(createMatch('easy'), true, 2, 5, 10).points
    const harder = answer(createMatch('easy'), true, 2, 5, 10, undefined, shiftBonus(2)).points
    expect(harder).toBeGreaterThan(plain)
  })
})

describe('mistake review', () => {
  it('keeps the latest distinct mistakes, bounded', () => {
    let m = createMatch('easy')
    for (let i = 0; i < MAX_MISTAKES + 3; i += 1) m = recordMistake(m, { text: `${i} + 1`, ask: 'result', answer: i + 1, given: null })
    m = recordMistake(m, { text: `${MAX_MISTAKES + 2} + 1`, ask: 'result', answer: 0, given: 3 })
    expect(m.mistakes).toHaveLength(MAX_MISTAKES)
    expect(m.mistakes[0].text).toBe(`${MAX_MISTAKES + 2} + 1`)
    expect(m.mistakes[0].given).toBeNull()
  })
  it('stops recording after full time', () => {
    const over = finish(createMatch('easy'))
    expect(recordMistake(over, { text: '1 + 1', ask: 'result', answer: 2, given: 3 }).mistakes).toHaveLength(0)
  })
})
