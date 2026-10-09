/**
 * Fixed 60 Hz simulation with variable-rate rendering. `step` gets a constant dt; `render` gets the
 * interpolation factor and the real frame time. Long stalls (tab switch, debugger) are clamped so
 * the simulation never tries to catch up on seconds of missed steps.
 */
export const STEP = 1 / 60
const MAX_FRAME = 0.25

export class GameLoop {
  paused = false
  private acc = 0
  private last = 0
  private running = false

  constructor(private readonly callbacks: { step(dt: number): void; render(alpha: number, frameSeconds: number): void }) {}

  start(): void {
    if (this.running) return
    this.running = true
    this.last = performance.now()
    const frame = (now: number) => {
      if (!this.running) return
      const dt = Math.min(MAX_FRAME, (now - this.last) / 1000)
      this.last = now
      if (this.paused) this.acc = 0
      else {
        this.acc += dt
        while (this.acc >= STEP) {
          this.callbacks.step(STEP)
          this.acc -= STEP
        }
      }
      this.callbacks.render(this.acc / STEP, dt)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }

  stop(): void {
    this.running = false
  }

  /** Drop accumulated time, e.g. after resuming, so the game does not jump forward. */
  resetAccumulator(): void {
    this.acc = 0
    this.last = performance.now()
  }
}
