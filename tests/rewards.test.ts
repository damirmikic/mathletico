import { describe, expect, it } from 'vitest'
import { claimDaily, dayKey, division, divisionProgress, DIVISIONS, matchReward, newTrophies, settleMatch } from '../src/game/rewards'
import { createMatch, finish, offside, pickCoins, type MatchState } from '../src/game/rules'
import { CONFIG } from '../src/game/config'
const played = (patch: Partial<MatchState>) => finish({ ...createMatch('easy'), ...patch })
const career = { coins: 0, league: 0, record: { w: 0, d: 0, l: 0 }, trophies: [] }
describe('match rewards', () => {
  it('pays for the result, goals, stars and pitch coins, scaled by level', () => {
    const win = matchReward(played({ us: 2, them: 0, answered: 10, correct: 9, coins: 10 }))
    // win 50 + 2 goals 20 + 3 stars 45 + pitch 10
    expect(win.coins).toBe(125)
    expect(win.league).toBe(CONFIG.rewards.leagueWin)
    const hard = matchReward(finish({ ...createMatch('hard'), us: 2, them: 0, answered: 10, correct: 9, coins: 10 }))
    expect(hard.coins).toBe(Math.round(125 * 1.5))
    expect(matchReward(played({ us: 1, them: 1 })).league).toBe(1)
    const loss = matchReward(played({ us: 0, them: 2 }))
    expect(loss).toEqual({ lines: [{ key: 'result.loss', coins: CONFIG.rewards.loss }], coins: CONFIG.rewards.loss, league: 0 })
  })
  it('pays nothing for unfinished or modified matches', () => {
    expect(matchReward(createMatch('easy')).coins).toBe(0)
    expect(matchReward({ ...played({ us: 3 }), unranked: true }).coins).toBe(0)
  })
  it('counts offsides and pitch coins only while playing', () => {
    const m = offside(pickCoins(createMatch('easy'), 5))
    expect(m.offsides).toBe(1)
    expect(m.coins).toBe(5)
    expect(offside(finish(m)).offsides).toBe(1)
  })
})
describe('league and trophies', () => {
  it('moves up divisions with league points', () => {
    expect(division(0)).toBe(0)
    expect(division(DIVISIONS[1])).toBe(1)
    expect(division(999)).toBe(DIVISIONS.length - 1)
    expect(divisionProgress(DIVISIONS[1] + 3).fraction).toBeCloseTo(3 / (DIVISIONS[2] - DIVISIONS[1]))
    expect(divisionProgress(999)).toEqual({ division: DIVISIONS.length - 1, next: null, fraction: 1 })
  })
  it('awards each trophy once', () => {
    const m = played({ us: 3, them: 0, answered: 8, correct: 8, bestStreak: 8 })
    const got = newTrophies(m, { record: { w: 1, d: 0, l: 0 }, league: 3 }, [])
    expect(got).toEqual(expect.arrayContaining(['firstWin', 'hatTrick', 'cleanSheet', 'perfect', 'fairPlay']))
    expect(got).not.toContain('streak10')
    expect(newTrophies(m, { record: { w: 1, d: 0, l: 0 }, league: 3 }, got)).toEqual([])
    expect(newTrophies(played({ us: 1, offsides: 2, answered: 9, correct: 9 }), { record: { w: 1, d: 0, l: 0 }, league: 3 }, [])).not.toContain('fairPlay')
  })
  it('settles a match into the career', () => {
    const { career: next, summary } = settleMatch(career, played({ us: 1, them: 0 }))
    expect(next.record).toEqual({ w: 1, d: 0, l: 0 })
    expect(next.league).toBe(3)
    expect(next.trophies).toContain('firstWin')
    expect(next.coins).toBe(summary.reward.coins + summary.trophyCoins)
    const promoted = settleMatch({ ...career, league: DIVISIONS[1] - 1 }, played({ us: 1 })).summary
    expect(promoted.divisionAfter).toBe(promoted.divisionBefore + 1)
    expect(settleMatch(career, { ...played({ us: 1 }), unranked: true }).career).toEqual(career)
  })
})
describe('daily reward', () => {
  it('can be claimed once a day and grows with consecutive days', () => {
    expect(claimDaily('', 0, '2026-10-30')).toEqual({ coins: CONFIG.rewards.daily, streak: 1 })
    expect(claimDaily('2026-10-30', 1, '2026-10-30')).toBeNull()
    expect(claimDaily('2026-10-31', 2, '2026-11-01')).toEqual({ coins: CONFIG.rewards.daily + CONFIG.rewards.dailyStep * 2, streak: 3 })
    expect(claimDaily('2026-10-28', 5, '2026-10-30')!.streak).toBe(1)
    expect(claimDaily('2026-10-29', 99, '2026-10-30')!.streak).toBe(CONFIG.rewards.dailyMaxStreak)
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})
