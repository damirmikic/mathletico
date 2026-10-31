import type { KitId } from './kits'
/**
 * The shop: kits, ball designs and power-ups bought with coins earned in matches. Pure data and
 * pure purchase logic (no DOM, no three.js) so the UI, the save and tests share it.
 */
export type BallId = 'classic' | 'gold' | 'neon' | 'retro' | 'fire' | 'galaxy'
export type Ball = { base: string; spots: string; price: number }
export const BALLS: Record<BallId, Ball> = {
  classic: { base: '#ffffff', spots: '#16161c', price: 0 },
  retro: { base: '#e9d6a8', spots: '#6b3a1a', price: 60 },
  neon: { base: '#c6ff3d', spots: '#1f5bff', price: 90 },
  fire: { base: '#ff8a1f', spots: '#b3001b', price: 120 },
  gold: { base: '#ffd23f', spots: '#8a5a00', price: 200 },
  galaxy: { base: '#2a1257', spots: '#4fc3ff', price: 250 },
}
export const BALL_IDS = Object.keys(BALLS) as BallId[]
export const isBall = (v: unknown): v is BallId => typeof v === 'string' && v in BALLS

/** Kits with price 0 are open from the start. */
export const KIT_PRICES: Record<KitId, number> = {
  blue: 0, red: 0, green: 0, white: 0, yellow: 80, sky: 80, orange: 120, purple: 150, black: 200,
}
export const FREE_KITS = (Object.keys(KIT_PRICES) as KitId[]).filter(id => KIT_PRICES[id] === 0)

export type PowerId = 'fifty' | 'time'
/** 50:50 removes two wrong answers; extra time adds seconds to one problem. */
export const POWERS: Record<PowerId, { price: number }> = { fifty: { price: 30 }, time: { price: 20 } }
export const POWER_IDS = Object.keys(POWERS) as PowerId[]
export const MAX_POWER = 20

export type Item = { kind: 'kit'; id: KitId } | { kind: 'ball'; id: BallId } | { kind: 'power'; id: PowerId }
export type Wallet = { coins: number; ownedKits: KitId[]; ownedBalls: BallId[]; powers: Record<PowerId, number> }

export function price(item: Item): number {
  return item.kind === 'kit' ? KIT_PRICES[item.id] : item.kind === 'ball' ? BALLS[item.id].price : POWERS[item.id].price
}
export function owns(w: Wallet, item: Item): boolean {
  if (item.kind === 'kit') return w.ownedKits.includes(item.id)
  if (item.kind === 'ball') return w.ownedBalls.includes(item.id)
  return w.powers[item.id] >= MAX_POWER
}
/** Buy an item; null when it is already owned (or the power-up stack is full) or too expensive. */
export function buy(w: Wallet, item: Item): Wallet | null {
  const cost = price(item)
  if (owns(w, item) || w.coins < cost) return null
  const coins = w.coins - cost
  if (item.kind === 'kit') return { ...w, coins, ownedKits: [...w.ownedKits, item.id] }
  if (item.kind === 'ball') return { ...w, coins, ownedBalls: [...w.ownedBalls, item.id] }
  return { ...w, coins, powers: { ...w.powers, [item.id]: w.powers[item.id] + 1 } }
}
