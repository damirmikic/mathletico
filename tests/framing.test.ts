import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { frameShot, type Vec3 } from '../src/game/framing'
import { rng } from '../src/game/math'
import { planAttack } from '../src/game/tactics'

const DIR = { x: 23, y: -19, z: 8.36 }
const SAFE = { left: -0.88, right: 0.88, bottom: -0.43, top: 0.55 }
const ZOOM = 0.55

/** Project through a real three.js camera, so the maths is checked independently. */
function project(points: Vec3[], position: Vec3, aspect: number): Vector3[] {
  const cam = new PerspectiveCamera(46, aspect, 0.5, 600)
  cam.zoom = ZOOM
  cam.updateProjectionMatrix()
  cam.position.set(position.x, position.y, position.z)
  cam.lookAt(position.x + DIR.x, position.y + DIR.y, position.z + DIR.z)
  cam.updateMatrixWorld()
  return points.map(p => new Vector3(p.x, p.y, p.z).project(cam))
}
const lens = (aspect: number) => {
  const tanY = Math.tan((23 * Math.PI) / 180) / ZOOM
  return { tanX: tanY * aspect, tanY }
}

describe('portrait pass framing', () => {
  it('keeps the holder and every receiver inside the safe area', () => {
    const r = rng(7)
    for (const aspect of [390 / 844, 360 / 640, 412 / 915]) {
      for (let i = 0; i < 1000; i += 1) {
        const plan = planAttack({ x: (r() - 0.5) * 50, z: -44 + r() * 86 }, r)
        const points = [plan.mates[0], ...plan.passes.map(p => p.target)].flatMap(p => [{ x: p.x, y: 0, z: p.z }, { x: p.x, y: CONFIG.camera.targetHeight, z: p.z }])
        const at = frameShot(points, DIR, lens(aspect), SAFE, 31)
        for (const v of project(points, at, aspect)) {
          expect(v.z).toBeLessThan(1)
          expect(v.x).toBeGreaterThanOrEqual(SAFE.left - 1e-6)
          expect(v.x).toBeLessThanOrEqual(SAFE.right + 1e-6)
          expect(v.y).toBeGreaterThanOrEqual(SAFE.bottom - 1e-6)
          expect(v.y).toBeLessThanOrEqual(SAFE.top + 1e-6)
        }
      }
    }
  })
  it('never moves closer than the minimum distance', () => {
    const at = frameShot([{ x: 0, y: 0, z: 0 }], DIR, lens(0.46), SAFE, 31)
    const len = Math.hypot(DIR.x, DIR.y, DIR.z)
    expect(-(at.x * DIR.x + at.y * DIR.y + at.z * DIR.z) / len).toBeCloseTo(31)
  })
})
