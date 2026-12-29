/**
 * Menu-level input: which device the player is using (for hints and focus) plus a few edge
 * actions from keyboard and gamepad. In-match keys (1–4, typing) are handled by the UI directly.
 * Actions are latched until `consume()`d or the frame ends.
 */
export type Action = 'pause' | 'confirm' | 'back'
export type Method = 'keyboard' | 'gamepad' | 'touch'

const PAD_BUTTONS: Array<[number, Action]> = [[0, 'confirm'], [1, 'back'], [9, 'pause']]

export class Input {
  method: Method
  /** Gamepad left stick / d-pad, y up. */
  readonly move = { x: 0, y: 0 }
  private readonly latched = new Set<Action>()
  private padPrev = new Set<number>()
  private readonly methodListeners = new Set<() => void>()

  constructor(canvas: HTMLCanvasElement) {
    this.method = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard'
    window.addEventListener('keydown', e => {
      this.setMethod('keyboard')
      if (e.key === 'Escape' && !e.repeat) this.latched.add('pause')
    })
    window.addEventListener('pointerdown', e => this.setMethod(e.pointerType === 'touch' ? 'touch' : 'keyboard'))
    canvas.addEventListener('contextmenu', e => e.preventDefault())
  }

  private setMethod(method: Method): void {
    if (this.method === method) return
    this.method = method
    document.documentElement.dataset.input = method
    for (const fn of this.methodListeners) fn()
  }

  /** Called after the player switches device, so hints on screen can follow. */
  onMethodChange(fn: () => void): void {
    this.methodListeners.add(fn)
  }

  /** Poll gamepads once per frame. */
  update(): void {
    const pad = [...(navigator.getGamepads?.() ?? [])].find(p => p?.connected)
    if (!pad) {
      this.move.x = 0
      this.move.y = 0
      return
    }
    const dead = (v: number) => (Math.abs(v) < 0.3 ? 0 : v)
    const b = (i: number) => !!pad.buttons[i]?.pressed
    const x = dead(pad.axes[0] ?? 0) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0)
    const y = -dead(pad.axes[1] ?? 0) + (b(12) ? 1 : 0) - (b(13) ? 1 : 0)
    const now = new Set<number>()
    pad.buttons.forEach((btn, i) => { if (btn.pressed) now.add(i) })
    if (x !== 0 || y !== 0 || now.size > 0) this.setMethod('gamepad')
    this.move.x = Math.max(-1, Math.min(1, x))
    this.move.y = Math.max(-1, Math.min(1, y))
    for (const [i, action] of PAD_BUTTONS) if (now.has(i) && !this.padPrev.has(i)) this.latched.add(action)
    this.padPrev = now
  }

  consume(action: Action): boolean {
    return this.latched.delete(action)
  }

  endFrame(): void {
    this.latched.clear()
  }
}
