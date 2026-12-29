import { clampNumber, isKit, type KitId } from '../game/kits'
import { isTrophy, type Record3, type TrophyId } from '../game/rewards'
import { FREE_KITS, isBall, MAX_POWER, type BallId, type PowerId } from '../game/shop'
import { FORM_MATCHES, isClub, type ClubId } from '../game/clubs'
import { ARTICLE_KINDS, MAX_ARTICLES, translateClubs, VARIANTS, type Article } from '../game/news'
/**
 * Versioned local save. Everything the player keeps between sessions lives in one JSON record so
 * it is easy to migrate. Corrupt or foreign data falls back to defaults instead of crashing.
 */
export type Locale = 'sr' | 'en'
export type Quality = 'low' | 'medium' | 'high'
export type Level = 'easy' | 'medium' | 'hard'
export type AnswerMode = 'choices' | 'type'
export type ScoreEntry = { name: string; score: number; us: number; them: number; level: Level; at: number }
export type SaveData = {
  version: 1
  /** '' = never chosen; the game uses Serbian until the player picks another language. */
  locale: Locale | ''
  musicVolume: number
  sfxVolume: number
  muted: boolean
  quality: Quality
  reducedMotion: boolean
  tutorialDone: boolean
  level: Level
  answerMode: AnswerMode
  /** "More time" assist: longer limits for every problem. */
  relaxed: boolean
  /** The player's own footballer: name (also used on the leaderboard), shirt number, team kit. */
  playerName: string
  shirtNumber: number
  kit: KitId
  leaderboard: ScoreEntry[]
  /** Career: coins to spend in the shop, league points, results and trophies. */
  coins: number
  league: number
  record: Record3
  trophies: TrophyId[]
  ownedKits: KitId[]
  ownedBalls: BallId[]
  ball: BallId
  powers: Record<PowerId, number>
  /** Last day (YYYY-MM-DD) the daily reward was claimed, and how many days in a row. */
  dailyDay: string
  dailyStreak: number
  /** The club the star plays for, clubs he has played for (signing bonus is paid once) and offers already reported. */
  club: ClubId
  joinedClubs: ClubId[]
  offered: ClubId[]
  /** Latest match ratings (newest last), for form. */
  ratings: number[]
  /** The sports paper, newest first, and when it was last opened (ms). */
  news: Article[]
  newsRead: number
}
export const SAVE_KEY = 'mathletico.save'
/** Saves from before the rename; read once if no new save exists. */
export const LEGACY_SAVE_KEY = 'mathkick.save'
export const LEADERBOARD_SIZE = 10
export function defaultSave(): SaveData {
  return {
    version: 1,
    locale: '',
    musicVolume: 0.6,
    sfxVolume: 0.8,
    muted: false,
    quality: 'high',
    reducedMotion: false,
    tutorialDone: false,
    level: 'easy',
    answerMode: 'choices',
    relaxed: false,
    playerName: 'IGRAČ',
    shirtNumber: 10,
    kit: 'blue',
    leaderboard: [],
    coins: 50,
    league: 0,
    record: { w: 0, d: 0, l: 0 },
    trophies: [],
    ownedKits: [...FREE_KITS],
    ownedBalls: ['classic'],
    ball: 'classic',
    powers: { fifty: 1, time: 1 },
    dailyDay: '',
    dailyStreak: 0,
    club: 'mathletico',
    joinedClubs: ['mathletico'],
    offered: [],
    ratings: [],
    news: [],
    newsRead: 0,
  }
}
const clamp01 = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)
const isLevel = (v: unknown): v is Level => v === 'easy' || v === 'medium' || v === 'hard'
const whole = (v: unknown, fallback: number, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : fallback)
const list = <T>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? [...new Set(v.filter(ok))] : [])
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(99, Math.floor(v))) : 0)
/** Parse untrusted stored JSON into a valid SaveData (pure; unit tested). */
export function parseSave(raw: string | null): SaveData {
  const base = defaultSave()
  if (!raw) return base
  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
    data = parsed as Record<string, unknown>
  } catch {
    return base
  }
  if (data.version !== 1) return base
  const board = Array.isArray(data.leaderboard) ? data.leaderboard : []
  const kit = isKit(data.kit) ? data.kit : base.kit
  const record = data.record && typeof data.record === 'object' ? data.record as Record<string, unknown> : {}
  const powers = data.powers && typeof data.powers === 'object' ? data.powers as Record<string, unknown> : {}
  // Saves from before the shop keep their chosen kit even if it is now a paid one.
  const ownedKits = [...new Set([...FREE_KITS, ...list(data.ownedKits, isKit), kit])]
  const ownedBalls = [...new Set(['classic' as const, ...list(data.ownedBalls, isBall)])]
  const club = isClub(data.club) ? data.club : base.club
  const ball = isBall(data.ball) && ownedBalls.includes(data.ball) ? data.ball : base.ball
  return {
    version: 1,
    locale: data.locale === 'sr' || data.locale === 'en' ? data.locale : '',
    musicVolume: clamp01(data.musicVolume, base.musicVolume),
    sfxVolume: clamp01(data.sfxVolume, base.sfxVolume),
    muted: data.muted === true,
    quality: data.quality === 'low' || data.quality === 'medium' || data.quality === 'high' ? data.quality : base.quality,
    reducedMotion: data.reducedMotion === true,
    tutorialDone: data.tutorialDone === true,
    level: isLevel(data.level) ? data.level : base.level,
    answerMode: data.answerMode === 'type' ? 'type' : 'choices',
    relaxed: data.relaxed === true,
    playerName: typeof data.playerName === 'string' && data.playerName.trim() ? data.playerName.trim().slice(0, 16) : base.playerName,
    shirtNumber: data.shirtNumber === undefined ? base.shirtNumber : clampNumber(data.shirtNumber),
    kit,
    leaderboard: board
      .filter((e): e is ScoreEntry => !!e && typeof e === 'object' && typeof (e as ScoreEntry).name === 'string' && Number.isFinite((e as ScoreEntry).score))
      .map(e => ({ name: e.name.slice(0, 16), score: Math.max(0, Math.floor(e.score)), us: count(e.us), them: count(e.them), level: isLevel(e.level) ? e.level : 'easy', at: Number.isFinite(e.at) ? e.at : 0 }))
      .slice(0, LEADERBOARD_SIZE),
    coins: whole(data.coins, base.coins),
    league: whole(data.league, 0),
    record: { w: whole(record.w, 0), d: whole(record.d, 0), l: whole(record.l, 0) },
    trophies: list(data.trophies, isTrophy),
    ownedKits,
    ownedBalls,
    ball,
    powers: { fifty: whole(powers.fifty, base.powers.fifty, MAX_POWER), time: whole(powers.time, base.powers.time, MAX_POWER) },
    dailyDay: typeof data.dailyDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dailyDay) ? data.dailyDay : '',
    dailyStreak: whole(data.dailyStreak, 0, 99),
    club,
    joinedClubs: [...new Set(['mathletico' as const, club, ...list(data.joinedClubs, isClub)])],
    offered: list(data.offered, isClub),
    ratings: (Array.isArray(data.ratings) ? data.ratings : []).filter((r): r is number => typeof r === 'number' && r >= 1 && r <= 10).slice(-FORM_MATCHES),
    news: (Array.isArray(data.news) ? data.news : []).filter(isArticle).slice(0, MAX_ARTICLES).map(translateClubs),
    newsRead: whole(data.newsRead, 0, Number.MAX_SAFE_INTEGER),
  }
}
function isArticle(v: unknown): v is Article {
  if (!v || typeof v !== 'object') return false
  const a = v as Article
  return ARTICLE_KINDS.includes(a.kind) && Number.isInteger(a.variant) && a.variant >= 0 && a.variant < VARIANTS[a.kind] && Number.isFinite(a.at)
    && !!a.vars && typeof a.vars === 'object' && Object.values(a.vars).every(x => typeof x === 'string' || typeof x === 'number')
}
/** Insert a match into a bounded, deterministically ordered leaderboard (more points, then earlier). */
export function insertScore(board: ScoreEntry[], entry: ScoreEntry): { board: ScoreEntry[]; rank: number } {
  const next = [...board, entry].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, LEADERBOARD_SIZE)
  return { board: next, rank: next.indexOf(entry) }
}
export class SaveStore {
  data: SaveData
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage) {
    let raw: string | null = null
    try {
      raw = this.storage?.getItem(SAVE_KEY) ?? this.storage?.getItem(LEGACY_SAVE_KEY) ?? null
    } catch {
      raw = null
    }
    this.data = parseSave(raw)
  }
  update(patch: Partial<SaveData>): void {
    this.data = { ...this.data, ...patch }
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      // Private browsing or quota: the game keeps working with in-memory settings.
    }
  }
}
