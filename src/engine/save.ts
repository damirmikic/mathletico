import { clampNumber, isKit, type KitId } from '../game/kits'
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
  }
}
const clamp01 = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback)
const isLevel = (v: unknown): v is Level => v === 'easy' || v === 'medium' || v === 'hard'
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
    kit: isKit(data.kit) ? data.kit : base.kit,
    leaderboard: board
      .filter((e): e is ScoreEntry => !!e && typeof e === 'object' && typeof (e as ScoreEntry).name === 'string' && Number.isFinite((e as ScoreEntry).score))
      .map(e => ({ name: e.name.slice(0, 16), score: Math.max(0, Math.floor(e.score)), us: count(e.us), them: count(e.them), level: isLevel(e.level) ? e.level : 'easy', at: Number.isFinite(e.at) ? e.at : 0 }))
      .slice(0, LEADERBOARD_SIZE),
  }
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
