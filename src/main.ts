import './styles/main.css'
import '@fontsource-variable/nunito/wght.css'
import '@fontsource-variable/nunito/wght-italic.css'
import { Audio } from './engine/audio'
import { I18n, resolveLocale } from './engine/i18n'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { LEGACY_SAVE_KEY, SAVE_KEY, SaveStore, type Level, type SaveData } from './engine/save'
import type { Game } from './game/game'
import { matchKits } from './game/kits'
import { CONFIG } from './game/config'
import { settleMatch } from './game/rewards'
import { buy } from './game/shop'
import { setupPwa } from './engine/pwa'
import { Ui } from './ui/ui'
setupPwa()
async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const firstRun = safeGet(SAVE_KEY) === null && safeGet(LEGACY_SAVE_KEY) === null
  const save = new SaveStore()
  const i18n = new I18n(resolveLocale(save.data.locale, navigator.languages))
  const input = new Input(canvas)
  const audio = new Audio()
  let game: Game | undefined
  let lastLevel: Level = save.data.level
  let resultsTimer = 0
  const applySettings = (d: SaveData) => {
    audio.setVolumes(d.musicVolume, d.sfxVolume, d.muted)
    if (game) game.reducedMotion = d.reducedMotion
  }
  /** Team colours drive the 3D kits, the crowd and the HUD labels. */
  const applyTeam = (d: SaveData) => {
    const { us, them } = matchKits(d.kit)
    const root = document.documentElement.style
    root.setProperty('--us', us.shirt)
    root.setProperty('--us-ink', us.ink)
    root.setProperty('--them', them.shirt)
    root.setProperty('--them-ink', them.ink)
    game?.setTeam(d.kit, d.shirtNumber, d.playerName)
  }
  const startMatch = (level: Level) => {
    if (!game) return
    lastLevel = level
    audio.unlock()
    audio.startMusic()
    window.clearTimeout(resultsTimer)
    game.start(level, save.data.relaxed, !save.data.tutorialDone)
    ui.show('hud')
    loop.resetAccumulator()
  }
  const pause = () => {
    if (game?.mode !== 'playing') return
    game.pause()
    ui.show('pause')
  }
  const resume = () => {
    if (game?.mode !== 'paused') return
    game.resume()
    ui.show('hud')
    loop.resetAccumulator()
  }
  const ui = new Ui(i18n, save, audio, input, {
    play: level => startMatch(level),
    restart: () => startMatch(lastLevel),
    resume,
    pause,
    quit: () => {
      window.clearTimeout(resultsTimer)
      game?.toTitle()
      ui.show('title')
    },
    settings: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      applySettings(save.data)
      if (patch.locale) i18n.set(patch.locale)
      if (qualityChanged) game?.setQuality(save.data.quality)
      if (patch.kit !== undefined || patch.shirtNumber !== undefined || patch.playerName !== undefined) applyTeam(save.data)
      if (patch.relaxed !== undefined && game) game.relaxed = save.data.relaxed
      if (patch.ball !== undefined) game?.setBall(save.data.ball)
    },
    buy: item => {
      const wallet = buy(save.data, item)
      if (!wallet) return false
      save.update(wallet)
      return true
    },
    power: id => {
      const n = save.data.powers[id]
      if (!game || game.stage !== 'problem' || n <= 0) return false
      save.update({ powers: { ...save.data.powers, [id]: n - 1 } })
      if (id === 'time') game.addTime(CONFIG.power.extraTime)
      return true
    },
    pass: index => game?.choosePass(index),
    shot: () => game?.chooseShot(),
    answer: value => game?.submit(value),
  })
  ui.show('boot')
  applySettings(save.data)
  applyTeam(save.data)
  // Boot: the UI above is already on screen; three.js and the game load as a separate chunk
  // behind the progress bar.
  let loaded = 0
  const track = <T>(p: Promise<T>): Promise<T> => p.then(v => (ui.setBootProgress(0.1 + (++loaded / 3) * 0.9), v))
  ui.setBootProgress(0.1)
  const [{ Game }, { Renderer, suggestQuality }] = await Promise.all([
    track(import('./game/game')),
    track(import('./engine/renderer')),
    // Canvas textures (shirt numbers, boards, name tag) need the font before they are drawn.
    track(Promise.all([document.fonts.load("800 46px 'Nunito Variable'"), document.fonts.load("italic 800 40px 'Nunito Variable'")]).then(() => document.fonts.ready)),
  ])
  if (firstRun) {
    save.update({ quality: suggestQuality() })
    ui.refreshSettings()
  }
  const renderer = new Renderer(canvas, save.data.quality)
  game = new Game(renderer, audio, {
    choose: choices => ui.showChoices(choices),
    problem: (problem, context, limit) => ui.showProblem(problem, context, limit),
    feedback: (correct, problem, points, timeout) => ui.feedback(correct, problem, points, timeout),
    banner: kind => ui.banner(kind),
    busy: () => ui.busy(),
    popup: (text, at, kind) => ui.popup(text, at, kind),
    hint: hint => ui.hint(hint),
    tutorialDone: () => save.update({ tutorialDone: true }),
    coach: change => ui.coach(change),
    coins: (amount, at) => ui.coins(amount, at),
    offsideLine: on => ui.offsideLine(on),
    end: match => {
      // Pay out at the final whistle, so leaving during the replay still keeps the reward.
      const { career, summary } = settleMatch(save.data, match)
      save.update(career)
      // Let the final whistle play out, but only if the player is still watching that match.
      window.clearTimeout(resultsTimer)
      resultsTimer = window.setTimeout(() => {
        if (game?.mode === 'ended' && game.match === match) ui.showResults(match, summary)
      }, 2400)
    },
  })
  game.reducedMotion = save.data.reducedMotion
  applyTeam(save.data)
  game.setBall(save.data.ball)
  const g = game
  const loop = new GameLoop({
    step: dt => g.step(dt),
    render: (alpha, frameSeconds) => {
      input.update()
      if (input.consume('pause')) {
        if (g.mode === 'playing') pause()
        else if (g.mode === 'paused' && ui.screen === 'pause') resume()
      }
      ui.frame(frameSeconds)
      loop.paused = g.mode === 'paused'
      g.render(alpha, frameSeconds)
      if (g.mode === 'playing' || g.mode === 'ended' || g.mode === 'paused') ui.updateHud(g.match, g.timerFraction, g.timeLeft)
      input.endFrame()
    },
  })
  loop.start()
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('game:pause', pause)
  // Clicking a numbered team-mate in the scene picks that pass.
  canvas.addEventListener('click', e => {
    if (g.mode !== 'playing') return
    const rect = canvas.getBoundingClientRect()
    const index = g.optionAtScreen(e.clientX - rect.left, e.clientY - rect.top)
    if (index >= 0) {
      audio.play('ui')
      g.choosePass(index)
    }
  })
  window.setTimeout(() => ui.show('title'), 250)
  // Debug/test hook (read-only use): smoke tests inspect match state through it.
  ;(window as unknown as { __game: unknown }).__game = { game: g, ui, input, save }
}
function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
boot().catch(err => {
  console.error(err)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">Failed to start: ${String((err as Error)?.message ?? err).replace(/[<>&]/g, '')}</div>`
})
