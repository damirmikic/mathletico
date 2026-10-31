import type { Rng, Tier } from './math'
/**
 * Pure attack planning on a 2D pitch (x = width, z = length). We always attack toward +z.
 * Given the ball holder, it places teammates and opponents and offers up to three passes of
 * rising difficulty plus a shot when the goal is in range. No three.js here: unit tested.
 */
export type Vec2 = { x: number; z: number }
export type PassKind = 'short' | 'long' | 'through'
/** `offside`: the receiver stands beyond the defensive line, so the referee will flag the pass. */
export type PassOption = { kind: PassKind; tier: Tier; receiver: number; target: Vec2; interceptor: number; intercept: Vec2; offside: boolean }
export type ShotOption = { tier: Tier; distance: number }
export type AttackPlan = {
  holder: number
  /** Field players of our team (index 0..5); the goalkeeper is separate. */
  mates: Vec2[]
  /** Opponent field players (index 0..5); their goalkeeper is separate. */
  rivals: Vec2[]
  passes: PassOption[]
  shot: ShotOption | null
  /** Depth (z) of the second-last defender, counting their goalkeeper: the offside line. */
  offsideLine: number
}
export const PITCH = { halfLength: 50, halfWidth: 32, goalHalfWidth: 3.66, goalHeight: 2.44 }
export const FIELD_PLAYERS = 6
export const OUR_GOAL: Vec2 = { x: 0, z: -PITCH.halfLength }
export const THEIR_GOAL: Vec2 = { x: 0, z: PITCH.halfLength }
/** Shots are offered within this distance of the opponent goal. */
export const SHOT_RANGE = 34
/** Where their goalkeeper stands (always the last defender). */
export const THEIR_KEEPER_Z = PITCH.halfLength - 1.2
/** Share of attacks where the defence steps up and leaves the most forward runner offside. */
export const OFFSIDE_CHANCE = 0.3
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
/** The offside line: the second-last opponent from their goal line (the keeper is usually the last). */
export function offsideLine(defenders: number[]): number {
  const sorted = [...defenders].sort((a, b) => b - a)
  return sorted[1] ?? sorted[0] ?? PITCH.halfLength
}
/**
 * Law 11: a player is offside when, at the moment of the pass, he is in the opponent half, ahead of
 * the ball and ahead of the second-last defender. Level with the line is onside.
 */
export function isOffside(receiver: Vec2, ball: Vec2, defenders: number[]): boolean {
  return receiver.z > 0 && receiver.z > ball.z && receiver.z > offsideLine(defenders)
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
    passes.push({ kind: w.kind, tier: w.tier, receiver: mates.length - 1, target: w.target, interceptor: rivals.length - 1, intercept: lane, offside: false })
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
  // The back line: usually behind every runner, but sometimes it steps up past the most forward one.
  const sorted = [...passes].sort((a, b) => b.target.z - a.target.z)
  const front = sorted[0]
  const rest = Math.max(holderPos.z, ...sorted.slice(1).map(p => p.target.z))
  let line = Math.min(46, (front?.target.z ?? holderPos.z) + range(r, 1.5, 3.5))
  // Only a long or through ball can be caught offside, and there is always an onside pass left.
  if (front && front.kind !== 'short' && sorted.length > 1 && front.target.z > 2 && r() < OFFSIDE_CHANCE) {
    const trap = front.target.z - range(r, 1.5, 3)
    if (trap > rest + 1.5) line = trap
  }
  for (const p of rivals) p.z = Math.min(p.z, line)
  rivals[FIELD_PLAYERS - 1].z = line
  const defenders = [...rivals.map(p => p.z), THEIR_KEEPER_Z]
  for (const p of passes) p.offside = isOffside(p.target, holderPos, defenders)
  return { holder: 0, mates, rivals, passes, shot: shotFrom(holderPos), offsideLine: offsideLine(defenders) }
}
/** Where a new attack starts: kick-off at the centre spot, or a defender after a save. */
export function restartPoint(kind: 'kickoff' | 'save', r: Rng): Vec2 {
  return kind === 'kickoff' ? { x: 0, z: -1 } : { x: range(r, -14, 14), z: range(r, -38, -33) }
}
