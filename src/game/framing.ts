/** Pure camera framing: where to stand so that every point lands inside a part of the screen. No three.js here: unit tested. */
export type Vec3 = { x: number; y: number; z: number }
/** Half the view size at distance 1. */
export type Lens = { tanX: number; tanY: number }
/** Allowed area in screen units: -1..1, left to right and bottom to top. */
export type SafeArea = { left: number; right: number; bottom: number; top: number }
export type Margins = { top: number; hint: number; bottom: number; side: number }
/** Landscape screens up to this height (CSS px) use the compact layout. */
const SHORT = 520

/** The part of a `w` x `h` screen that the HUD and the cards leave free, or null when that is too little to use. */
export function safeArea(w: number, h: number, hint: boolean, frame: { portrait: Margins; short: Margins; wide: Margins }): SafeArea | null {
  const m = w < h ? frame.portrait : h <= SHORT ? frame.short : frame.wide
  const side = 1 - (2 * m.side) / w
  const safe = { left: -side, right: side, bottom: -1 + (2 * m.bottom) / h, top: 1 - (2 * (hint ? m.hint : m.top)) / h }
  return safe.top - safe.bottom < 0.2 ? null : safe
}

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
