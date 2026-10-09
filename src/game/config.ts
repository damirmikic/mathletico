/**
 * All gameplay tuning in one place. Change numbers here before touching game code; tests read
 * the same values so rule changes stay covered.
 */
export const DEFAULT_CONFIG = {
  match: {
    /** Match length in game minutes. Every action advances the clock. */
    minutes: 90,
    passMinutes: 4,
    shotMinutes: 3,
    defenseMinutes: 5,
    restartMinutes: 2,
  },
  problem: {
    /** Seconds to answer, by difficulty tier of the action (easy / medium / hard). */
    timeEasy: 12,
    timeMedium: 16,
    timeHard: 22,
    /** "More time" setting multiplies the limits. */
    relaxedFactor: 1.5,
  },
  score: {
    /** Points per correct answer = base × tier × speed factor × streak multiplier. */
    base: 100,
    /** Extra share of the points for an instant answer, falling linearly to 0 at the limit. */
    speedBonus: 0.5,
    streakStep: 0.1,
    streakMax: 2,
    goal: 500,
    save: 200,
    win: 1000,
    draw: 300,
  },
  motion: {
    /** Ball speed for passes and shots, and how fast players run to new positions (m/s). */
    passSpeed: 24,
    shotSpeed: 34,
    runSpeed: 8,
  },
  camera: {
    height: 19,
    distance: 23,
    fov: 46,
  },
} as const
// Gameplay always reads active values here. Source defaults remain immutable for
// Tweak Reset and Save with Manus; Apply never writes source or local storage.
type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
