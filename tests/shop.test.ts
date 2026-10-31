import { describe, expect, it } from 'vitest'
import { buy, FREE_KITS, MAX_POWER, owns, price, type Wallet } from '../src/game/shop'
import { defaultSave, parseSave } from '../src/engine/save'
const wallet = (coins: number): Wallet => ({ coins, ownedKits: [...FREE_KITS], ownedBalls: ['classic'], powers: { fifty: 0, time: 0 } })
describe('shop', () => {
  it('buys kits and balls once, only with enough coins', () => {
    const item = { kind: 'kit', id: 'black' } as const
    expect(buy(wallet(price(item) - 1), item)).toBeNull()
    const after = buy(wallet(price(item)), item)!
    expect(after.coins).toBe(0)
    expect(owns(after, item)).toBe(true)
    expect(buy({ ...after, coins: 999 }, item)).toBeNull()
    expect(buy(wallet(500), { kind: 'ball', id: 'gold' })!.ownedBalls).toEqual(['classic', 'gold'])
  })
  it('stacks power-ups up to the limit', () => {
    const item = { kind: 'power', id: 'time' } as const
    expect(buy(wallet(100), item)!.powers.time).toBe(1)
    expect(buy({ ...wallet(100), powers: { fifty: 0, time: MAX_POWER } }, item)).toBeNull()
  })
})
describe('career save', () => {
  it('starts with free kits, the classic ball and some coins', () => {
    const d = defaultSave()
    expect(d.ownedKits).toEqual(FREE_KITS)
    expect(d.ball).toBe('classic')
    expect(d.coins).toBeGreaterThan(0)
  })
  it('keeps an old save\'s paid kit and rejects unowned or unknown items', () => {
    const d = parseSave(JSON.stringify({ version: 1, kit: 'black', ball: 'gold', ownedBalls: ['neon', 'bogus'], coins: -5, trophies: ['firstWin', 'nope', 'firstWin'], powers: { fifty: 1e6 } }))
    expect(d.ownedKits).toContain('black')
    expect(d.ownedBalls).toEqual(['classic', 'neon'])
    expect(d.ball).toBe('classic')
    expect(d.coins).toBe(0)
    expect(d.trophies).toEqual(['firstWin'])
    expect(d.powers.fifty).toBe(MAX_POWER)
  })
})
