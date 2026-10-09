import { describe, expect, it } from 'vitest'
import { parseSave } from '../src/engine/save'
import { KIT_IDS, KITS, clampNumber, matchKits, squadNumbers } from '../src/game/kits'

describe('kits', () => {
  it('pairs every kit with a different, existing rival', () => {
    for (const id of KIT_IDS) {
      const { us, them, themId } = matchKits(id)
      expect(themId).not.toBe(id)
      expect(KIT_IDS).toContain(themId)
      expect(us.shirt).not.toBe(them.shirt)
      // Keepers must stand out from both outfield kits.
      expect([us.shirt, them.shirt]).not.toContain(us.keeper)
      expect([us.shirt, them.shirt]).not.toContain(them.keeper)
    }
  })
  it('uses valid hex colours', () => {
    for (const kit of Object.values(KITS)) {
      for (const c of [kit.shirt, kit.trim, kit.shorts, kit.socks, kit.keeper, kit.ink]) expect(c).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })
  it('gives the star his number and nobody else repeats it', () => {
    for (const star of [1, 7, 10, 99]) {
      const n = squadNumbers(star)
      expect(n).toHaveLength(6)
      expect(n[0]).toBe(star)
      expect(new Set(n).size).toBe(6)
    }
  })
  it('clamps shirt numbers to 1–99', () => {
    expect(clampNumber(0)).toBe(1)
    expect(clampNumber(150)).toBe(99)
    expect(clampNumber(7.4)).toBe(7)
    expect(clampNumber('x')).toBe(10)
  })
  it('saves and restores the team, falling back on bad data', () => {
    const ok = parseSave(JSON.stringify({ version: 1, kit: 'green', shirtNumber: 9, playerName: 'Luka' }))
    expect(ok.kit).toBe('green')
    expect(ok.shirtNumber).toBe(9)
    expect(ok.playerName).toBe('Luka')
    const bad = parseSave(JSON.stringify({ version: 1, kit: 'gold', shirtNumber: -4 }))
    expect(bad.kit).toBe('blue')
    expect(bad.shirtNumber).toBe(1)
    expect(parseSave(JSON.stringify({ version: 1 })).shirtNumber).toBe(10)
  })
})
