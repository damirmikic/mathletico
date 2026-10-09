import { describe, expect, it } from 'vitest'
import { rng } from '../src/game/math'
import { FIELD_PLAYERS, PITCH, SHOT_RANGE, THEIR_GOAL, dist, planAttack, restartPoint, shotFrom, shotTier } from '../src/game/tactics'
const onPitch = (p: { x: number; z: number }) => Math.abs(p.x) < PITCH.halfWidth && Math.abs(p.z) < PITCH.halfLength
describe('attack planning', () => {
  it('places full teams on the pitch and offers at least one pass', () => {
    const r = rng(42)
    for (let i = 0; i < 400; i += 1) {
      const at = { x: (r() - 0.5) * 50, z: -44 + r() * 86 }
      const plan = planAttack(at, r)
      expect(plan.mates).toHaveLength(FIELD_PLAYERS)
      expect(plan.rivals).toHaveLength(FIELD_PLAYERS)
      expect(plan.passes.length).toBeGreaterThanOrEqual(1)
      expect(plan.passes.length).toBeLessThanOrEqual(3)
      for (const p of [...plan.mates, ...plan.rivals]) expect(onPitch(p)).toBe(true)
      for (const pass of plan.passes) {
        expect(plan.mates[pass.receiver]).toEqual(pass.target)
        expect(pass.receiver).toBeGreaterThan(0)
        expect(plan.rivals[pass.interceptor]).toBeDefined()
      }
    }
  })
  it('orders passes by difficulty and keeps receivers apart', () => {
    const r = rng(8)
    for (let i = 0; i < 200; i += 1) {
      const plan = planAttack({ x: 0, z: -20 + r() * 20 }, r)
      const tiers = plan.passes.map(p => p.tier)
      expect([...tiers].sort()).toEqual(tiers)
      for (let a = 0; a < plan.passes.length; a += 1) {
        for (let b = a + 1; b < plan.passes.length; b += 1) expect(dist(plan.passes[a].target, plan.passes[b].target)).toBeGreaterThanOrEqual(6)
      }
    }
  })
  it('makes longer passes advance further from midfield', () => {
    const plan = planAttack({ x: 0, z: -10 }, rng(3))
    const gain = (k: string) => plan.passes.find(p => p.kind === k)!.target.z - plan.mates[0].z
    expect(gain('long')).toBeGreaterThan(gain('short'))
    expect(gain('through')).toBeGreaterThan(gain('long'))
  })
  it('offers a shot only in range, harder from further out', () => {
    expect(shotFrom({ x: 0, z: -10 })).toBeNull()
    expect(shotFrom({ x: 0, z: THEIR_GOAL.z - SHOT_RANGE + 1 })).not.toBeNull()
    expect(shotFrom({ x: 0, z: 40 })!.tier).toBe(1)
    expect(shotTier(22)).toBe(2)
    expect(shotTier(30)).toBe(3)
    expect(planAttack({ x: 0, z: 35 }, rng(1)).shot).not.toBeNull()
  })
  it('restarts from the centre spot or our own half', () => {
    expect(restartPoint('kickoff', rng(1))).toEqual({ x: 0, z: -1 })
    const r = rng(2)
    for (let i = 0; i < 50; i += 1) expect(restartPoint('save', r).z).toBeLessThan(-30)
  })
})
