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
  rewards: {
    /** Coins for playing a match, by result. */
    win: 50,
    draw: 20,
    loss: 10,
    goal: 10,
    star: 15,
    save: 5,
    /** Every 5 correct answers in a row. */
    streak5: 10,
    /** A coin on the pitch, collected by a correct pass to that player. */
    pitchCoin: 5,
    pitchCoinChance: 0.3,
    /** Result coins are multiplied by level. */
    medium: 1.25,
    hard: 1.5,
    /** League points per result. */
    leagueWin: 3,
    leagueDraw: 1,
    daily: 25,
    /** Extra daily coins per consecutive day, up to `dailyMaxStreak` days. */
    dailyStep: 5,
    dailyMaxStreak: 7,
  },
  power: {
    /** Seconds added by the "extra time" power-up. */
    extraTime: 8,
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
    /** Space (CSS px) kept free of pass targets for the HUD, the cards and the edges. `hint`: top space while a tutorial message shows. */
    frame: {
      portrait: { top: 190, hint: 190, bottom: 240, side: 26 },
      /** Landscape phones, matching the 520px height rules in main.css. */
      short: { top: 58, hint: 102, bottom: 112, side: 40 },
      wide: { top: 72, hint: 132, bottom: 176, side: 48 },
    },
    /** Height above the grass (m) that must stay visible: a player, his number and the bonus coin over it. */
    targetHeight: 6.5,
  },
} as const
// Gameplay always reads active values here. Source defaults remain immutable for
// Tweak Reset and Save with Manus; Apply never writes source or local storage.
type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
