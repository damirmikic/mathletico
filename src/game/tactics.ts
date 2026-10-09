import type { Rng, Tier } from './math'
/**
 * Pure attack planning on a 2D pitch (x = width, z = length). We always attack toward +z.
 * Given the ball holder, it places teammates and opponents and offers up to three passes of
 * rising difficulty plus a shot when the goal is in range. No three.js here: unit tested.
 */
export type Vec2 = { x: number; z: number }
export type PassKind = 'short' | 'long' | 'through'
export type PassOption = { kind: PassKind; tier: Tier; receiver: number; target: Vec2; interceptor: number; intercept: Vec2 }
export type ShotOption = { tier: Tier; distance: number }
export type AttackPlan = {
  holder: number
  /** Field players of our team (index 0..5); the goalkeeper is separate. */
  mates: Vec2[]
  /** Opponent field players (index 0..5); their goalkeeper is separate. */
  rivals: Vec2[]
  passes: PassOption[]
  shot: ShotOption | null
}
export const PITCH = { halfLength: 50, halfWidth: 32, goalHalfWidth: 3.66, goalHeight: 2.44 }
export const FIELD_PLAYERS = 6
export const OUR_GOAL: Vec2 = { x: 0, z: -PITCH.halfLength }
export const THEIR_GOAL: Vec2 = { x: 0, z: PITCH.halfLength }
/** Shots are offered within this distance of the opponent goal. */
export const SHOT_RANGE = 34
const MAX_Z = 41
const MIN_Z = -44
const MAX_X = 27
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const range = (r: Rng, lo: number, hi: number) => lo + r() * (hi - lo)
const inside = (p: Vec2): Vec2 => ({ x: clamp(p.x, -MAX_X, MAX_X), z: clamp(p.z, MIN_Z, MAX_Z) })
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z)
export function shotTier(distance: number): Tier {
  return distance < 18 ? 1 : distance < 27 ? 2 : 3
}
export function shotFrom(holder: Vec2): ShotOption | null {
  const distance = dist(holder, THEIR_GOAL)
  return distance <= SHOT_RANGE ? { tier: shotTier(distance), distance } : null
}
/** Plan the attack for a ball holder at `at`. */
export function planAttack(at: Vec2, r: Rng): AttackPlan {
  const holderPos = inside(at)
  const side = holderPos.x > 4 ? -1 : holderPos.x < -4 ? 1 : r() < 0.5 ? -1 : 1
  const wanted: Array<{ kind: PassKind; tier: Tier; target: Vec2 }> = [
    { kind: 'short', tier: 1, target: inside({ x: holderPos.x + side * range(r, 7, 11), z: holderPos.z + range(r, 5, 9) }) },
    { kind: 'long', tier: 2, target: inside({ x: holderPos.x - side * range(r, 11, 18), z: holderPos.z + range(r, 14, 20) }) },
    { kind: 'through', tier: 3, target: inside({ x: holderPos.x * 0.35 + range(r, -7, 7), z: holderPos.z + range(r, 24, 30) }) },
  ]
  // Near the box forward runs are capped: drop options that would barely move or stack up.
  const kept: typeof wanted = []
  for (const w of wanted) {
    const gain = w.target.z - holderPos.z
    const tooClose = kept.some(k => dist(k.target, w.target) < 6) || dist(w.target, holderPos) < 6
    if (tooClose) continue
    if (w.kind !== 'short' && gain < 4) continue
    kept.push(w)
  }
  const mates: Vec2[] = [holderPos]
  const passes: PassOption[] = []
  const rivals: Vec2[] = []
  for (const w of kept) {
    mates.push(w.target)
    // The defender who intercepts a failed pass waits near the lane, ~60% of the way.
    const t = range(r, 0.5, 0.65)
    const lane = { x: holderPos.x + (w.target.x - holderPos.x) * t, z: holderPos.z + (w.target.z - holderPos.z) * t }
    const len = Math.max(1, dist(holderPos, w.target))
    const nx = -(w.target.z - holderPos.z) / len
    const nz = (w.target.x - holderPos.x) / len
    const off = (r() < 0.5 ? -1 : 1) * range(r, 2.2, 3.4)
    rivals.push(inside({ x: lane.x + nx * off, z: lane.z + nz * off }))
    passes.push({ kind: w.kind, tier: w.tier, receiver: mates.length - 1, target: w.target, interceptor: rivals.length - 1, intercept: lane })
  }
  // Support players behind the ball and a deeper defender.
  while (mates.length < FIELD_PLAYERS) {
    const i = mates.length
    const deep = i === FIELD_PLAYERS - 1
    mates.push(inside(deep
      ? { x: -holderPos.x * 0.4 + range(r, -6, 6), z: holderPos.z - range(r, 18, 24) }
      : { x: holderPos.x + range(r, -14, 14), z: holderPos.z - range(r, 6, 13) }))
  }
  // One presser on the ball, the rest hold a line between the ball and their goal.
  rivals.push(inside({ x: holderPos.x + range(r, -2, 2), z: holderPos.z + range(r, 2.5, 4) }))
  while (rivals.length < FIELD_PLAYERS) {
    const k = rivals.length
    rivals.push(inside({ x: ((k % 3) - 1) * range(r, 9, 14) + holderPos.x * 0.3, z: Math.min(44, holderPos.z + range(r, 10, 18)) }))
  }
  return { holder: 0, mates, rivals, passes, shot: shotFrom(holderPos) }
}
/** Where a new attack starts: kick-off at the centre spot, or a defender after a save. */
export function restartPoint(kind: 'kickoff' | 'save', r: Rng): Vec2 {
  return kind === 'kickoff' ? { x: 0, z: -1 } : { x: range(r, -14, 14), z: range(r, -38, -33) }
}
