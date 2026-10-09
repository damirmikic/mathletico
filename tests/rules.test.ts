import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { accuracy, advance, answer, createMatch, finish, formatClock, formatMinute, goalAgainst, goalFor, isFullTime, save, stars, streakMultiplier } from '../src/game/rules'
describe('match rules', () => {
  it('scores correct answers by tier, speed and streak', () => {
    let m = createMatch('easy')
    const slow = answer(m, true, 1, 10, 10)
    expect(slow.points).toBe(CONFIG.score.base)
    const fast = answer(m, true, 2, 0, 10)
    expect(fast.points).toBe(Math.round((CONFIG.score.base * 2 * (1 + CONFIG.score.speedBonus)) / 5) * 5)
    m = slow.state
    expect(m.streak).toBe(1)
    const second = answer(m, true, 1, 10, 10)
    expect(second.points).toBe(Math.round((CONFIG.score.base * streakMultiplier(1)) / 5) * 5)
    expect(second.state.bestStreak).toBe(2)
  })
  it('resets the streak on a wrong answer and awards nothing', () => {
    let m = answer(createMatch('medium'), true, 1, 1, 10).state
    const wrong = answer(m, false, 3, 1, 10)
    expect(wrong.points).toBe(0)
    m = wrong.state
    expect(m.streak).toBe(0)
    expect(m.bestStreak).toBe(1)
    expect(m.answered).toBe(2)
    expect(accuracy(m)).toBe(0.5)
  })
  it('caps the streak multiplier', () => {
    expect(streakMultiplier(100)).toBe(CONFIG.score.streakMax)
  })
  it('tracks goals, saves and the clock', () => {
    let m = createMatch('hard')
    m = goalFor(m)
    m = goalAgainst(m)
    m = save(m)
    expect(m.us).toBe(1)
    expect(m.them).toBe(1)
    expect(m.saves).toBe(1)
    expect(m.points).toBe(CONFIG.score.goal + CONFIG.score.save)
    m = advance(m, CONFIG.match.minutes - 1)
    expect(isFullTime(m)).toBe(false)
    m = advance(m, 2)
    expect(isFullTime(m)).toBe(true)
  })
  it('decides the outcome and bonus at full time, then freezes the match', () => {
    const win = finish(goalFor(createMatch('easy')))
    expect(win.outcome).toBe('win')
    expect(win.resultBonus).toBe(CONFIG.score.win)
    expect(win.phase).toBe('over')
    expect(goalFor(win).us).toBe(1)
    expect(finish(createMatch('easy')).outcome).toBe('draw')
    expect(finish(goalAgainst(createMatch('easy'))).resultBonus).toBe(0)
  })
  it('awards stars for a win, accuracy and a clean sheet', () => {
    let m = answer(createMatch('easy'), true, 1, 1, 10).state
    m = finish(goalFor(m))
    expect(stars(m)).toBe(3)
    expect(stars(finish(createMatch('easy')))).toBe(0)
    let lossy = answer(createMatch('easy'), false, 1, 1, 10).state
    lossy = finish(goalAgainst(goalFor(goalFor(lossy))))
    expect(stars(lossy)).toBe(1)
  })
  it('formats the match clock', () => {
    expect(formatMinute(0)).toBe("0'")
    expect(formatMinute(45.7)).toBe("45'")
    expect(formatMinute(97)).toBe(`${CONFIG.match.minutes}'`)
    expect(formatClock(125)).toBe('2:05')
  })
})
