import { afterEach, describe, expect, it, vi } from 'vitest'
import { Input, type Method } from '../src/engine/input'
/** Input with a fake window, so tests can send it key and pointer events. */
function fakeInput() {
  const on: Record<string, (e: object) => void> = {}
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: object) => void) => { on[type] = fn } })
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
  const input = new Input({ addEventListener: () => {} } as unknown as HTMLCanvasElement)
  return { input, send: (type: string, e: object) => on[type](e) }
}
afterEach(() => vi.unstubAllGlobals())
describe('input device', () => {
  it('reports every switch once, when the new device is already current', () => {
    const { input, send } = fakeInput()
    const seen: Method[] = []
    input.onMethodChange(() => seen.push(input.method))
    send('pointerdown', { pointerType: 'touch' })
    expect(seen).toEqual([])
    send('keydown', { key: '1' })
    send('keydown', { key: '2' })
    vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, axes: [0, 0], buttons: [{ pressed: true }] }] })
    input.update()
    input.update()
    send('pointerdown', { pointerType: 'touch' })
    expect(seen).toEqual(['keyboard', 'gamepad', 'touch'])
  })
})
