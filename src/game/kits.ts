/**
 * Team kits. The player picks one for Mathletico; the opponent wears that kit's rival so the two
 * teams never clash. Pure data (no three.js) so the UI, the 3D scene and tests share it.
 */
export type KitId = 'blue' | 'red' | 'green' | 'yellow' | 'orange' | 'purple' | 'black' | 'white' | 'sky'
export type Kit = {
  shirt: string
  /** Chest band and shirt number. */
  trim: string
  shorts: string
  socks: string
  keeper: string
  /** Text colour that reads on the shirt colour (UI labels, jersey preview). */
  ink: string
  rival: KitId
}

export const KITS: Record<KitId, Kit> = {
  blue: { shirt: '#1f5bff', trim: '#c6ff3d', shorts: '#0d1f4d', socks: '#1f5bff', keeper: '#c6ff3d', ink: '#ffffff', rival: 'red' },
  red: { shirt: '#ff4d5e', trim: '#fff1e0', shorts: '#fff1e0', socks: '#ff4d5e', keeper: '#2fd0a8', ink: '#ffffff', rival: 'blue' },
  green: { shirt: '#1fae5b', trim: '#ffffff', shorts: '#0f3d24', socks: '#1fae5b', keeper: '#ff9f1c', ink: '#ffffff', rival: 'white' },
  yellow: { shirt: '#ffd23f', trim: '#0b1530', shorts: '#0b1530', socks: '#ffd23f', keeper: '#ff4d5e', ink: '#0b1530', rival: 'purple' },
  orange: { shirt: '#ff8a1f', trim: '#ffffff', shorts: '#1b1b1b', socks: '#ff8a1f', keeper: '#9b5cff', ink: '#ffffff', rival: 'blue' },
  purple: { shirt: '#7b3fe4', trim: '#ffd23f', shorts: '#2a1257', socks: '#7b3fe4', keeper: '#ff8a1f', ink: '#ffffff', rival: 'yellow' },
  black: { shirt: '#1d1f26', trim: '#c6ff3d', shorts: '#1d1f26', socks: '#1d1f26', keeper: '#ff8a1f', ink: '#c6ff3d', rival: 'white' },
  white: { shirt: '#f4f6fb', trim: '#1f5bff', shorts: '#1f5bff', socks: '#f4f6fb', keeper: '#ffd23f', ink: '#1f5bff', rival: 'red' },
  sky: { shirt: '#4fc3ff', trim: '#0b1530', shorts: '#ffffff', socks: '#4fc3ff', keeper: '#ffd23f', ink: '#0b1530', rival: 'orange' },
}
export const KIT_IDS = Object.keys(KITS) as KitId[]
export const isKit = (v: unknown): v is KitId => typeof v === 'string' && v in KITS

/** Our kit and the opponent's for a chosen kit id. */
export function matchKits(id: KitId): { us: Kit; them: Kit; themId: KitId } {
  const themId = KITS[id].rival
  return { us: KITS[id], them: KITS[themId], themId }
}

/** The shirt numbers of the six outfield players: the star wears `star`, nobody else repeats it. */
export function squadNumbers(star: number): number[] {
  const pool = [7, 10, 9, 11, 8, 4, 5, 6, 3, 2]
  return [star, ...pool.filter(n => n !== star).slice(0, 5)]
}

export const clampNumber = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(99, Math.round(v))) : 10)
