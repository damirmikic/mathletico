import { CONFIG } from './config'
import { stars, type MatchState } from './rules'
/**
 * Career progress outside a single match: coins for every match, league points and divisions,
 * one-off trophies and the daily reward. Pure (no DOM, no storage) and unit tested.
 */
export type Record3 = { w: number; d: number; l: number }
export type RewardLine = { key: string; coins: number; n?: number }
export type Reward = { lines: RewardLine[]; coins: number; league: number }

/** `pay` is the club's multiplier (bigger clubs pay more). */
export function matchReward(m: MatchState, rules = CONFIG, pay = 1): Reward {
  if (m.phase !== 'over' || m.unranked) return { lines: [], coins: 0, league: 0 }
  const r = rules.rewards
  const lines: RewardLine[] = [{ key: `result.${m.outcome}`, coins: m.outcome === 'win' ? r.win : m.outcome === 'draw' ? r.draw : r.loss }]
  const add = (key: string, n: number, each: number) => { if (n > 0) lines.push({ key, n, coins: n * each }) }
  add('goals', m.us, r.goal)
  add('stars', stars(m), r.star)
  add('saves', m.saves, r.save)
  add('streak', Math.floor(m.bestStreak / 5), r.streak5)
  if (m.coins > 0) lines.push({ key: 'pitch', coins: m.coins })
  const subtotal = lines.reduce((sum, l) => sum + l.coins, 0)
  const factor = m.level === 'hard' ? r.hard : m.level === 'medium' ? r.medium : 1
  if (factor > 1) lines.push({ key: `level.${m.level}`, coins: Math.round(subtotal * (factor - 1)) })
  if (pay > 1) lines.push({ key: 'club', coins: Math.round(subtotal * factor * (pay - 1)) })
  const league = m.outcome === 'win' ? r.leagueWin : m.outcome === 'draw' ? r.leagueDraw : 0
  return { lines, coins: lines.reduce((sum, l) => sum + l.coins, 0), league }
}

/** League points needed for each division, lowest first. */
export const DIVISIONS = [0, 9, 24, 45, 75] as const
export function division(points: number): number {
  let d = 0
  DIVISIONS.forEach((need, i) => { if (points >= need) d = i })
  return d
}
/** Progress toward the next division: 1 at the top division. */
export function divisionProgress(points: number): { division: number; next: number | null; fraction: number } {
  const d = division(points)
  const next = DIVISIONS[d + 1] ?? null
  if (next === null) return { division: d, next, fraction: 1 }
  return { division: d, next, fraction: (points - DIVISIONS[d]) / (next - DIVISIONS[d]) }
}

export type TrophyId = 'firstWin' | 'hatTrick' | 'cleanSheet' | 'streak10' | 'perfect' | 'collector' | 'fairPlay' | 'master' | 'wins5' | 'wins20' | 'champion'
type Career = { record: Record3; league: number }
const TROPHY_RULES: Record<TrophyId, { coins: number; met(m: MatchState, c: Career): boolean }> = {
  firstWin: { coins: 30, met: m => m.outcome === 'win' },
  hatTrick: { coins: 50, met: m => m.us >= 3 },
  cleanSheet: { coins: 40, met: m => m.outcome === 'win' && m.them === 0 },
  streak10: { coins: 60, met: m => m.bestStreak >= 10 },
  perfect: { coins: 80, met: m => m.answered >= 8 && m.correct === m.answered },
  collector: { coins: 40, met: m => m.coins >= 3 * CONFIG.rewards.pitchCoin },
  fairPlay: { coins: 30, met: m => m.outcome === 'win' && m.offsides === 0 && m.answered >= 8 },
  master: { coins: 100, met: m => m.outcome === 'win' && m.level === 'hard' },
  wins5: { coins: 75, met: (_, c) => c.record.w >= 5 },
  wins20: { coins: 150, met: (_, c) => c.record.w >= 20 },
  champion: { coins: 250, met: (_, c) => division(c.league) === DIVISIONS.length - 1 },
}
export const TROPHY_IDS = Object.keys(TROPHY_RULES) as TrophyId[]
export const isTrophy = (v: unknown): v is TrophyId => typeof v === 'string' && v in TROPHY_RULES
export const trophyCoins = (id: TrophyId) => TROPHY_RULES[id].coins

/** Trophies earned by this match (career already includes it) that are not owned yet. */
export function newTrophies(m: MatchState, career: Career, owned: readonly TrophyId[]): TrophyId[] {
  if (m.phase !== 'over' || m.unranked) return []
  return TROPHY_IDS.filter(id => !owned.includes(id) && TROPHY_RULES[id].met(m, career))
}

export type CareerState = Career & { coins: number; trophies: TrophyId[] }
export type MatchSummary = {
  reward: Reward
  trophies: TrophyId[]
  /** Coins from new trophies (not in `reward.coins`). */
  trophyCoins: number
  divisionBefore: number
  divisionAfter: number
}
/** Fold a finished match into the career: coins, league points, record and trophies. */
export function settleMatch(c: CareerState, m: MatchState, rules = CONFIG, pay = 1): { career: CareerState; summary: MatchSummary } {
  const reward = matchReward(m, rules, pay)
  const key = m.outcome === 'win' ? 'w' : m.outcome === 'draw' ? 'd' : 'l'
  const record = reward.lines.length > 0 ? { ...c.record, [key]: c.record[key] + 1 } : c.record
  const league = c.league + reward.league
  const trophies = newTrophies(m, { record, league }, c.trophies)
  const bonus = trophies.reduce((sum, id) => sum + trophyCoins(id), 0)
  return {
    career: { coins: c.coins + reward.coins + bonus, league, record, trophies: [...c.trophies, ...trophies] },
    summary: { reward, trophies, trophyCoins: bonus, divisionBefore: division(c.league), divisionAfter: division(league) },
  }
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dayNumber = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}
/** The daily reward for `today`, or null if it was already claimed. Missing a day resets the streak. */
export function claimDaily(last: string, streak: number, today: string, rules = CONFIG): { coins: number; streak: number } | null {
  if (last === today) return null
  const consecutive = /^\d{4}-\d{2}-\d{2}$/.test(last) && dayNumber(today) - dayNumber(last) === 1
  const next = consecutive ? Math.min(rules.rewards.dailyMaxStreak, streak + 1) : 1
  return { coins: rules.rewards.daily + rules.rewards.dailyStep * (next - 1), streak: next }
}
