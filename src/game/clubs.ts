import { KITS, type KitId } from './kits'
import type { Rng } from './math'
import { accuracy, type MatchState } from './rules'
/**
 * Clubs the star can play for, the opponents met in matches and the transfer rules: bigger clubs
 * want a higher league and good recent form. Pure data and rules (no DOM), unit tested.
 */
export type ClubId = 'mathletico' | 'sabirak' | 'ostatak' | 'delilac' | 'razlomak' | 'integral' | 'algebra' | 'koren' | 'geometrija'
export type Club = {
  /** Proper name, the same in every language. */
  name: string
  short: string
  kit: KitId
  /** 0 (local club) … 4 (elite club). */
  tier: number
}
export const CLUBS: Record<ClubId, Club> = {
  mathletico: { name: 'Mathletico', short: 'MATHLETICO', kit: 'blue', tier: 0 },
  sabirak: { name: 'Sporting Sabirak', short: 'SABIRAK', kit: 'green', tier: 0 },
  ostatak: { name: 'Olimpik Ostatak', short: 'OSTATAK', kit: 'yellow', tier: 1 },
  delilac: { name: 'Dinamo Delilac', short: 'DELILAC', kit: 'red', tier: 1 },
  razlomak: { name: 'Real Razlomak', short: 'RAZLOMAK', kit: 'white', tier: 2 },
  integral: { name: 'Inter Integral', short: 'INTEGRAL', kit: 'black', tier: 2 },
  algebra: { name: 'Atletiko Algebra', short: 'ALGEBRA', kit: 'orange', tier: 3 },
  koren: { name: 'Rojal Koren', short: 'KOREN', kit: 'purple', tier: 3 },
  geometrija: { name: 'Galaktik Geometrija', short: 'GEOMETRIJA', kit: 'sky', tier: 4 },
}
export const CLUB_IDS = Object.keys(CLUBS) as ClubId[]
export const isClub = (v: unknown): v is ClubId => typeof v === 'string' && v in CLUBS

/** What a club of each tier asks for: league division reached and average match rating (form). */
export const CLUB_NEEDS = [
  { division: 0, form: 0 },
  { division: 1, form: 6 },
  { division: 2, form: 6.5 },
  { division: 3, form: 7 },
  { division: 4, form: 7.5 },
] as const
/** Bigger clubs pay more: coins after every match are multiplied by this. */
export const CLUB_PAY = [1, 1.1, 1.2, 1.35, 1.5] as const
/** One-off signing bonus the first time the star joins a club. */
export const SIGNING_BONUS = [0, 60, 120, 200, 300] as const
/** Matches that count toward form, and how many are needed before big clubs look at you. */
export const FORM_MATCHES = 5
export const FORM_MIN_MATCHES = 3

/** Newspaper match rating for the star, 1–10 in half points. */
export function matchRating(m: MatchState): number {
  let r = 6 + (accuracy(m) - 0.7) * 6 + Math.min(3, m.us) * 0.5 + m.saves * 0.1
  if (m.outcome === 'win') r += 0.5
  if (m.outcome === 'loss') r -= 0.5
  if (m.answered === 0) r = 5
  return Math.max(1, Math.min(10, Math.round(r * 2) / 2))
}
/** Keep the latest ratings (newest last). */
export function pushRating(ratings: number[], rating: number): number[] {
  return [...ratings, rating].slice(-FORM_MATCHES)
}
/** Average of recent ratings, or 0 until enough matches are played. */
export function form(ratings: number[]): number {
  if (ratings.length < FORM_MIN_MATCHES) return 0
  return Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
}
export function canJoin(id: ClubId, division: number, ratings: number[]): boolean {
  const need = CLUB_NEEDS[CLUBS[id].tier]
  return division >= need.division && (need.form === 0 || form(ratings) >= need.form)
}
/** Clubs that want the star now and have not made an offer before. */
export function newOffers(current: ClubId, offered: readonly ClubId[], division: number, ratings: number[]): ClubId[] {
  return CLUB_IDS.filter(id => id !== current && !offered.includes(id) && CLUBS[id].tier > 0 && canJoin(id, division, ratings))
}

/** An opponent from around the star's level (never his own club). */
export function pickOpponent(own: ClubId, division: number, r: Rng): ClubId {
  const near = CLUB_IDS.filter(id => id !== own && Math.abs(CLUBS[id].tier - division) <= 1)
  const pool = near.length ? near : CLUB_IDS.filter(id => id !== own)
  return pool[Math.floor(r() * pool.length) % pool.length]
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
/** Rough colour distance (0 = identical). */
export function colorDistance(a: string, b: string): number {
  const [x, y] = [rgb(a), rgb(b)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}
/** Outfield shirts must be clearly different; a keeper only needs to be told apart from the other shirts. */
const SHIRTS_APART = 120
const KEEPER_APART = 75
/** Two kits clash when shirts, or a keeper and the other team's shirt, look alike. */
export function kitsClash(a: KitId, b: KitId): boolean {
  const [ka, kb] = [KITS[a], KITS[b]]
  return colorDistance(ka.shirt, kb.shirt) < SHIRTS_APART || colorDistance(ka.keeper, kb.shirt) < KEEPER_APART || colorDistance(kb.keeper, ka.shirt) < KEEPER_APART
}
/** Two keepers closer than this look alike, so the opponent's wears the first spare shirt that fits. */
const KEEPERS_APART = 80
const SPARE_KEEPERS = ['#ff5fd2', '#5ff2ff']
/** The opponent keeper's shirt colour: his kit's own, or a spare when it looks like our keeper's. */
export function opponentKeeper(ours: KitId, theirs: KitId): string {
  const [us, them] = [KITS[ours], KITS[theirs]]
  if (colorDistance(us.keeper, them.keeper) >= KEEPERS_APART) return them.keeper
  const fits = (c: string) => colorDistance(c, us.keeper) >= KEEPERS_APART && [us, them].every(k => colorDistance(c, k.shirt) >= KEEPER_APART)
  return SPARE_KEEPERS.find(fits) ?? them.keeper
}
/** The opponent wears its club kit unless it clashes with ours; then our kit's tested rival. */
export function opponentKit(ours: KitId, club: ClubId): KitId {
  const kit = CLUBS[club].kit
  return kitsClash(ours, kit) ? KITS[ours].rival : kit
}
