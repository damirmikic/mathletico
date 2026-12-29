import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { frameShot, safeArea, type Vec3 } from '../src/game/framing'
import { rng } from '../src/game/math'
import { planAttack } from '../src/game/tactics'

const DIR = { x: 23, y: -19, z: 8.36 }
const SAFE = { left: -0.88, right: 0.88, bottom: -0.43, top: 0.55 }
/** The same zoom the renderer picks: portrait screens widen the view. */
const zoom = (aspect: number) => (aspect < 1 ? Math.max(0.55, aspect) : 1)

/** Project through a real three.js camera, so the maths is checked independently. */
function project(points: Vec3[], position: Vec3, aspect: number): Vector3[] {
  const cam = new PerspectiveCamera(46, aspect, 0.5, 600)
  cam.zoom = zoom(aspect)
  cam.updateProjectionMatrix()
  cam.position.set(position.x, position.y, position.z)
  cam.lookAt(position.x + DIR.x, position.y + DIR.y, position.z + DIR.z)
  cam.updateMatrixWorld()
  return points.map(p => new Vector3(p.x, p.y, p.z).project(cam))
}
const lens = (aspect: number) => {
  const tanY = Math.tan((23 * Math.PI) / 180) / zoom(aspect)
  return { tanX: tanY * aspect, tanY }
}

describe('pass framing', () => {
  it('keeps the holder and every receiver between the messages on every screen', () => {
    const r = rng(7)
    const screens = [[390, 844], [360, 640], [412, 915], [844, 390], [667, 375], [1280, 720], [1920, 1080], [1024, 768]]
    for (const [w, h, hint] of screens.flatMap(([w, h]) => [[w, h, 0], [w, h, 1]])) {
      const aspect = w / h
      const safe = safeArea(w, h, hint === 1, CONFIG.camera.frame)!
      expect(safe).not.toBeNull()
      let outside = 0
      for (let i = 0; i < 200; i += 1) {
        const plan = planAttack({ x: (r() - 0.5) * 50, z: -44 + r() * 86 }, r)
        const points = [plan.mates[0], ...plan.passes.map(p => p.target)].flatMap(p => [{ x: p.x, y: 0, z: p.z }, { x: p.x, y: CONFIG.camera.targetHeight, z: p.z }])
        const at = frameShot(points, DIR, lens(aspect), safe, 31)
        const e = 1e-6
        if (project(points, at, aspect).some(v => v.z >= 1 || v.x < safe.left - e || v.x > safe.right + e || v.y < safe.bottom - e || v.y > safe.top + e)) outside += 1
      }
      expect(outside, `${w}x${h}`).toBe(0)
    }
  })
  it('gives up when the messages leave no room', () => {
    expect(safeArea(400, 200, true, CONFIG.camera.frame)).toBeNull()
  })
  it('never moves closer than the minimum distance', () => {
    const at = frameShot([{ x: 0, y: 0, z: 0 }], DIR, lens(0.46), SAFE, 31)
    const len = Math.hypot(DIR.x, DIR.y, DIR.z)
    expect(-(at.x * DIR.x + at.y * DIR.y + at.z * DIR.z) / len).toBeCloseTo(31)
  })
})
