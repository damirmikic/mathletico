/** Pure camera framing: where to stand so that every point lands inside a part of the screen. No three.js here: unit tested. */
export type Vec3 = { x: number; y: number; z: number }
/** Half the view size at distance 1. */
export type Lens = { tanX: number; tanY: number }
/** Allowed area in screen units: -1..1, left to right and bottom to top. */
export type SafeArea = { left: number; right: number; bottom: number; top: number }

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(a.x, a.y, a.z)
  return { x: a.x / n, y: a.y / n, z: a.z / n }
}

/**
 * Camera position, looking along `dir`, that is as close as possible while all `points` stay in `safe`.
 * The first point is never nearer than `minDistance`, measured along the view.
 */
export function frameShot(points: Vec3[], dir: Vec3, lens: Lens, safe: SafeArea, minDistance: number): Vec3 {
  const forward = unit(dir)
  const right = unit(cross(forward, { x: 0, y: 1, z: 0 }))
  const up = cross(right, forward)
  // On each axis a point stays inside when lo <= (offset - camera) / (depth + back) <= hi,
  // where `back` is how far the camera stands behind the origin.
  const axis = (along: Vec3, lo: number, hi: number) => {
    const most = Math.max(...points.map(p => dot(p, along) - hi * dot(p, forward)))
    const least = Math.min(...points.map(p => dot(p, along) - lo * dot(p, forward)))
    return { back: (most - least) / (hi - lo), at: (back: number) => (most - hi * back + least - lo * back) / 2 }
  }
  const h = axis(right, safe.left * lens.tanX, safe.right * lens.tanX)
  const v = axis(up, safe.bottom * lens.tanY, safe.top * lens.tanY)
  const back = Math.max(h.back, v.back, minDistance - dot(points[0], forward))
  const x = h.at(back)
  const y = v.at(back)
  return {
    x: right.x * x + up.x * y - forward.x * back,
    y: right.y * x + up.y * y - forward.y * back,
    z: right.z * x + up.z * y - forward.z * back,
  }
}
