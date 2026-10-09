import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import { defaultSave, insertScore, type Level, type SaveData, type SaveStore } from '../engine/save'
import type { Banner, Choice, Context, Hint } from '../game/game'
import { KIT_IDS, KITS, isKit, matchKits } from '../game/kits'
import { installMode, onInstallChange, promptInstall } from '../engine/pwa'
import type { Problem } from '../game/math'
import { accuracy, formatClock, formatMinute, stars, type MatchState, type Mistake } from '../game/rules'
export type Screen = 'boot' | 'title' | 'team' | 'level' | 'hud' | 'pause' | 'settings' | 'leaderboard' | 'results'
export type UiActions = {
  play(level: Level): void
  restart(): void
  resume(): void
  quit(): void
  pause(): void
  settings(patch: Partial<SaveData>): void
  pass(index: number): void
  shot(): void
  answer(value: number): void
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const LEVELS: Level[] = ['easy', 'medium', 'hard']
const ICON = {
  pass: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-7 10-10 16-10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="m15 3 5 4-5 4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shot: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="15" cy="11" r="3.2" fill="currentColor"/><path d="M3 21h18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>',
  ball: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="#fff" stroke="#0b1530" stroke-width="4"/><path d="m32 18 11 8-4 13H25l-4-13z" fill="#0b1530"/><path d="M32 4v14M43 26l17-5M39 39l9 15M25 39l-9 15M21 26 4 21" stroke="#0b1530" stroke-width="3"/></svg>',
}
/**
 * All DOM UI: menus, level select, HUD, action cards, the problem board, banners, results.
 * The game never touches the DOM; it reports through hooks that call the methods below.
 */
export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private readonly screens = new Map<Screen, HTMLElement>()
  private settingsReturn: Screen = 'title'
  private pendingMatch: MatchState | null = null
  private choices: Choice[] = []
  private problem: Problem | null = null
  private typed = ''
  private bannerTimer = 0
  private feedbackTimer = 0
  private hintKey: Hint | null = null
  private navCooldown = 0
  private lastTick = -1
  private reviewing = false
  private teamPrompted = false
  private justInstalled = false
  private teamReturn: Screen = 'title'
  private coachTimer = 0
  constructor(
    private readonly i18n: I18n,
    private readonly save: SaveStore,
    private readonly audio: Audio,
    private readonly input: Input,
    private readonly actions: UiActions,
  ) {
    this.root = document.getElementById('ui')!
    this.build()
    i18n.onChange(() => this.relabel())
    window.addEventListener('keydown', e => this.onKey(e))
  }
  private t(key: string, vars?: Record<string, string | number>): string {
    return this.i18n.t(key, vars)
  }
  // ─── construction ─────────────────────────────────────────────────────
  private build(): void {
    this.root.innerHTML = `
      <section class="screen boot" data-screen="boot">
        <div class="boot-card">
          <div class="boot-ball">${ICON.ball}</div>
          <div class="boot-bar"><i></i></div>
          <p data-t="boot.loading"></p>
        </div>
      </section>
      <section class="screen title" data-screen="title">
        <div class="title-wrap">
          <h1 class="logo"><span class="logo-math">Math</span><span class="logo-kick">letico</span></h1>
          <p class="tagline" data-t="title.tagline"></p>
          <div class="menu">
            <button class="btn btn-primary" data-nav data-act="toLevel" data-t="title.play"></button>
            <button class="btn" data-nav data-act="team" data-t="title.team"></button>
            <button class="btn" data-nav data-act="leaderboard" data-t="title.leaderboard"></button>
            <button class="btn" data-nav data-act="settings" data-t="title.settings"></button>
          </div>
          <p class="title-hint" data-t="title.hint"></p>
          <div class="install">
            <button class="btn btn-small install-btn" data-nav data-act="install" data-t="install.button"></button>
            <p class="install-ios" data-t="install.ios"></p>
            <p class="install-done" data-t="install.done"></p>
          </div>
        </div>
        <div class="chalk-eq" aria-hidden="true"><span>7 × 8</span><span>12 + 9</span><span>3x = 21</span><span>48 ÷ 6</span></div>
      </section>
      <section class="screen team" data-screen="team">
        <div class="modal wide">
          <h2 data-t="team.title"></h2>
          <p class="sub" data-t="team.subtitle"></p>
          <div class="team-grid">
            <div class="jersey"></div>
            <div class="team-form">
              <label class="field"><span data-t="team.name"></span><input class="team-name" data-nav maxlength="12" autocomplete="off" spellcheck="false" /></label>
              <div class="field"><span data-t="team.number"></span>
                <div class="stepper"><button data-nav data-num="-1" aria-label="−1">−</button><b class="num-value"></b><button data-nav data-num="1" aria-label="+1">+</button></div>
              </div>
              <div class="field"><span data-t="team.colors"></span>
                <div class="kits">${KIT_IDS.map(id => `<button class="kit" data-nav data-kit="${id}" style="--k:${KITS[id].shirt};--t:${KITS[id].trim}"></button>`).join('')}</div>
              </div>
              <p class="vs"></p>
            </div>
          </div>
          <div class="row"><button class="btn btn-primary" data-nav data-act="teamDone" data-t="team.done"></button></div>
        </div>
      </section>
      <section class="screen level" data-screen="level">
        <div class="modal wide">
          <h2 data-t="level.title"></h2>
          <p class="sub" data-t="level.subtitle"></p>
          <div class="levels">
            ${LEVELS.map((lv, i) => `<button class="level-card" data-nav data-level="${lv}"><span class="lv-stars">${'★'.repeat(i + 1)}</span><b data-t="level.${lv}"></b><span data-t="level.${lv}.desc"></span></button>`).join('')}
          </div>
          <div class="row">
            <button class="btn" data-nav data-act="back" data-t="back"></button>
            <button class="btn btn-primary" data-nav data-act="start" data-t="level.start"></button>
          </div>
        </div>
      </section>
      <section class="screen hud" data-screen="hud">
        <div class="hud-top">
          <div class="hud-points"><small data-t="hud.points"></small><b class="pts">0</b><span class="streak"></span></div>
          <div class="scoreboard">
            <span class="team us" data-t="team.us"></span>
            <b class="goals us">0</b><i>:</i><b class="goals them">0</b>
            <span class="team them"></span>
            <span class="minute">0'</span>
          </div>
          <button class="icon-btn pause-btn" data-act="pause" aria-label="Pause">${ICON.pause}</button>
        </div>
        <div class="hint"></div>
        <div class="banner"><b></b><small></small></div>
        <div class="dock">
          <p class="dock-title" data-t="choose.title"></p>
          <div class="cards"></div>
        </div>
        <div class="board">
          <div class="board-head"><span class="board-label"></span><span class="tier-pill"></span></div>
          <div class="timer"><i></i><span class="secs"></span></div>
          <div class="expr"></div>
          <div class="answers"></div>
          <div class="typed">
            <div class="typed-field"><span class="typed-value"></span><i class="caret"></i></div>
            <div class="keypad"></div>
            <p class="typed-hint" data-t="problem.typeHint"></p>
          </div>
        </div>
        <div class="feedback"><b></b><span></span></div>
        <div class="coach-toast"></div>
        <div class="controls-hint"></div>
        <div class="popups"></div>
      </section>
      <section class="screen pause" data-screen="pause">
        <div class="modal">
          <h2 data-t="pause.title"></h2>
          <div class="menu">
            <button class="btn btn-primary" data-nav data-act="resume" data-t="pause.resume"></button>
            <button class="btn" data-nav data-act="restart" data-t="pause.restart"></button>
            <button class="btn" data-nav data-act="settings" data-t="title.settings"></button>
            <button class="btn" data-nav data-act="quit" data-t="pause.quit"></button>
          </div>
        </div>
      </section>
      <section class="screen settings" data-screen="settings"><div class="modal wide settings-body"></div></section>
      <section class="screen leaderboard" data-screen="leaderboard"><div class="modal wide board-list"></div></section>
      <section class="screen results" data-screen="results"><div class="modal wide results-body"></div></section>`
    this.root.querySelectorAll<HTMLElement>('[data-screen]').forEach(el => this.screens.set(el.dataset.screen as Screen, el))
    this.root.addEventListener('click', e => this.onClick(e))
    const nameInput = this.q<HTMLInputElement>('.team-name')
    nameInput.addEventListener('input', () => {
      const name = nameInput.value.trim()
      if (name) this.actions.settings({ playerName: name })
      this.renderTeam()
    })
    this.relabel()
    this.markLevel()
    this.renderInstall()
    onInstallChange(() => this.renderInstall())
  }
  private relabel(): void {
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach(el => (el.textContent = this.t(el.dataset.t!)))
    this.renderSettings()
    this.renderLeaderboard()
    this.renderTeam()
    if (this.screen === 'results' && this.pendingMatch) this.renderResults(this.pendingMatch)
    if (this.choices.length) this.showChoices(this.choices)
    this.q('.controls-hint').textContent = this.t(this.input.method === 'touch' ? 'controls.touch' : 'controls.keys')
    this.hint(this.hintKey)
  }
  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.root.querySelector<T>(sel)!
  }
  // ─── screens ─────────────────────────────────────────────────────────
  show(screen: Screen): void {
    this.screen = screen
    for (const [name, el] of this.screens) el.classList.toggle('is-active', name === screen || (name === 'hud' && (screen === 'pause' || screen === 'results' || (screen === 'settings' && this.settingsReturn === 'pause'))))
    if (screen === 'leaderboard') this.renderLeaderboard()
    if (screen === 'settings') this.renderSettings()
    if (screen === 'team') {
      this.q<HTMLInputElement>('.team-name').value = this.save.data.playerName
      this.renderTeam()
    }
    if (screen === 'hud') this.q('.controls-hint').textContent = this.t(this.input.method === 'touch' ? 'controls.touch' : 'controls.keys')
    const first = this.navItems()[0]
    if (first && screen !== 'hud') first.focus({ preventScroll: true })
  }
  setBootProgress(p: number): void {
    this.q('.boot-bar i').style.width = `${Math.round(p * 100)}%`
  }
  refreshSettings(): void {
    this.renderSettings()
  }
  private markLevel(): void {
    this.root.querySelectorAll<HTMLElement>('[data-level]').forEach(el => el.classList.toggle('is-selected', el.dataset.level === this.save.data.level))
  }
  private onClick(e: MouseEvent): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button, [data-act]')
    if (!el) return
    this.audio.unlock()
    const act = el.dataset.act
    if (el.dataset.level) {
      this.actions.settings({ level: el.dataset.level as Level })
      this.markLevel()
      this.audio.play('ui')
      if (e.detail >= 2) this.actions.play(this.save.data.level)
      return
    }
    if (el.dataset.card !== undefined) {
      const c = this.choices[Number(el.dataset.card)]
      if (c) this.pick(c)
      return
    }
    if (el.dataset.choice !== undefined) {
      this.actions.answer(Number(el.dataset.choice))
      return
    }
    if (el.dataset.key !== undefined) {
      this.typeKey(el.dataset.key)
      return
    }
    if (el.dataset.kit && isKit(el.dataset.kit)) {
      this.actions.settings({ kit: el.dataset.kit })
      this.audio.play('ui')
      this.renderTeam()
      return
    }
    if (el.dataset.num) {
      const n = this.save.data.shirtNumber + Number(el.dataset.num)
      this.actions.settings({ shirtNumber: n < 1 ? 99 : n > 99 ? 1 : n })
      this.audio.play('ui')
      this.renderTeam()
      return
    }
    if (el.dataset.set) {
      this.applySetting(el.dataset.set, el.dataset.value ?? '')
      return
    }
    if (act) this.audio.play('ui')
    switch (act) {
      case 'toLevel':
        // First match with the default name: set up your player before kick-off.
        if (!this.teamPrompted && this.save.data.playerName === defaultSave().playerName) {
          this.teamPrompted = true
          this.teamReturn = 'level'
          this.show('team')
        } else this.show('level')
        break
      case 'team': this.teamReturn = 'title'; this.show('team'); break
      case 'teamDone': this.show(this.teamReturn); break
      case 'start': this.actions.play(this.save.data.level); break
      case 'back': this.back(); break
      case 'leaderboard': this.show('leaderboard'); break
      case 'settings': this.settingsReturn = this.screen === 'pause' ? 'pause' : 'title'; this.show('settings'); break
      case 'resume': this.actions.resume(); break
      case 'restart': this.actions.restart(); break
      case 'quit': this.actions.quit(); break
      case 'pause': this.actions.pause(); break
      case 'saveScore': this.saveScore(); break
      case 'install': void promptInstall().then(ok => { this.justInstalled = ok; this.renderInstall() }); break
      case 'review': this.reviewing = !this.reviewing; if (this.pendingMatch) this.renderResults(this.pendingMatch, this.savedRank); this.navItems()[0]?.focus({ preventScroll: true }); break
      case 'retry': this.actions.restart(); break
      case 'menu': this.actions.quit(); break
    }
  }
  private back(): void {
    if (this.screen === 'settings') this.show(this.settingsReturn)
    else if (this.screen === 'pause') this.actions.resume()
    else if (this.screen === 'level' || this.screen === 'leaderboard') this.show('title')
    else if (this.screen === 'team') this.show(this.teamReturn)
  }
  private pick(c: Choice): void {
    this.audio.play('ui')
    if (c.kind === 'pass') this.actions.pass(c.index)
    else this.actions.shot()
  }
  private onKey(e: KeyboardEvent): void {
    const typing = (e.target as HTMLElement | null)?.matches?.('input')
    if (typing) {
      if (e.key === 'Enter' && this.screen === 'results') this.saveScore()
      else if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLElement).blur()
      return
    }
    if ((e.key === 'Backspace' || e.key === 'Escape') && this.screen !== 'hud' && this.screen !== 'pause') {
      this.back()
      return
    }
    if (this.screen !== 'hud') return
    const board = this.q('.board').classList.contains('is-on')
    if (board && this.problem) {
      if (this.save.data.answerMode === 'type') {
        if (/^[0-9]$/.test(e.key)) this.typeKey(e.key)
        else if (e.key === 'Backspace') this.typeKey('del')
        else if (e.key === 'Enter') this.typeKey('ok')
        else if (e.key === '-') this.typeKey('-')
        return
      }
      const n = Number(e.key)
      if (n >= 1 && n <= 4) this.actions.answer(this.problem.choices[n - 1])
      return
    }
    if (this.q('.dock').classList.contains('is-on')) {
      const n = Number(e.key)
      if (n >= 1 && n <= this.choices.length) this.pick(this.choices[n - 1])
      else if (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'š') {
        const shot = this.choices.find(c => c.kind === 'shot')
        if (shot) this.pick(shot)
      }
    }
  }
  // ─── per-frame ───────────────────────────────────────────────────────
  /** Gamepad / keyboard-arrow menu navigation and transient timers. */
  frame(dt: number): void {
    this.navCooldown = Math.max(0, this.navCooldown - dt)
    if (this.screen === 'boot') return
    const items = this.navItems()
    if (items.length && this.input.method === 'gamepad') {
      const { x, y } = this.input.move
      const dir = Math.abs(y) > 0.5 ? -Math.sign(y) : Math.abs(x) > 0.5 ? Math.sign(x) : 0
      if (dir !== 0 && this.navCooldown === 0) {
        const idx = items.indexOf(document.activeElement as HTMLElement)
        items[(idx + dir + items.length) % items.length].focus({ preventScroll: true })
        this.navCooldown = 0.18
        this.audio.play('ui')
      }
      if (this.input.consume('confirm')) {
        const el = document.activeElement as HTMLElement
        if (items.includes(el)) el.click()
        else items[0].focus()
      }
    }
    if (this.input.consume('back')) this.back()
  }
  private navItems(): HTMLElement[] {
    const el = this.screens.get(this.screen)
    if (!el) return []
    return [...el.querySelectorAll<HTMLElement>('[data-nav]')].filter(b => b.offsetParent !== null && !(b as HTMLButtonElement).disabled)
  }
  private opponentName(): string {
    return this.t(`kit.${matchKits(this.save.data.kit).themId}`)
  }
  updateHud(m: MatchState, timerFraction: number, timeLeft: number): void {
    this.q('.pts').textContent = String(m.points)
    const streak = this.q('.streak')
    streak.textContent = m.streak >= 2 ? this.t('hud.streak', { n: m.streak }) : ''
    streak.classList.toggle('is-on', m.streak >= 2)
    this.q('.goals.us').textContent = String(m.us)
    this.q('.goals.them').textContent = String(m.them)
    this.q('.minute').textContent = formatMinute(m.minute)
    if (this.problem) {
      const bar = this.q('.timer i')
      bar.style.transform = `scaleX(${timerFraction.toFixed(4)})`
      bar.classList.toggle('is-low', timerFraction < 0.3)
      const secs = Math.ceil(timeLeft)
      this.q('.timer .secs').textContent = this.t('problem.seconds', { s: secs })
      if (timerFraction < 0.3 && secs !== this.lastTick && this.screen === 'hud') {
        this.lastTick = secs
        this.audio.play('tick')
      }
    }
  }
  // ─── hooks from the game ─────────────────────────────────────────────
  showChoices(choices: Choice[]): void {
    this.choices = choices
    this.problem = null
    this.q('.board').classList.remove('is-on')
    const cards = this.q('.cards')
    cards.innerHTML = choices.map((c, i) => {
      const tier = c.kind === 'pass' ? c.pass.tier : c.shot.tier
      const label = c.kind === 'pass' ? this.t(`choose.${c.pass.kind}`) : this.t('choose.shot')
      const detail = c.kind === 'pass' ? '' : this.t('choose.distance', { m: Math.round(c.shot.distance) })
      return `<button class="card ${c.kind} tier-${tier}" data-nav data-card="${i}">
        <span class="key">${c.kind === 'shot' ? 'S' : i + 1}</span>
        <span class="card-icon">${c.kind === 'pass' ? ICON.pass : ICON.shot}</span>
        <span class="card-text"><b>${esc(label)}</b><small>${esc(this.t(`tier.${tier}`))}${detail ? ` · ${esc(detail)}` : ''}</small></span>
      </button>`
    }).join('')
    this.q('.dock').classList.add('is-on')
  }
  showProblem(problem: Problem, context: Context, _limit: number): void {
    this.problem = problem
    this.typed = ''
    this.lastTick = -1
    this.q('.dock').classList.remove('is-on')
    const board = this.q('.board')
    board.className = `board is-on tier-${problem.tier} ctx-${context.kind}`
    const label = context.kind === 'pass' ? this.t('problem.pass') : context.kind === 'shot' ? this.t('problem.shot') : this.t('problem.defense')
    this.q('.board-label').textContent = label
    this.q('.tier-pill').textContent = this.t(`tier.${problem.tier}`)
    const text = esc(problem.text).replace('?', '<em>?</em>')
    this.q('.expr').innerHTML = problem.ask === 'result' ? `${text} = <em>?</em>` : problem.ask === 'missing' ? text : `${text}<small>x = <em>?</em></small>`
    const typeMode = this.save.data.answerMode === 'type'
    board.classList.toggle('mode-type', typeMode)
    this.q('.answers').innerHTML = typeMode ? '' : problem.choices.map((v, i) => `<button class="answer" data-nav data-choice="${v}"><span class="key">${i + 1}</span>${v}</button>`).join('')
    if (typeMode) {
      this.q('.keypad').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok']
        .map(k => `<button class="kp ${k === 'ok' ? 'kp-ok' : k === 'del' ? 'kp-del' : ''}" data-nav data-key="${k}">${k === 'del' ? '⌫' : k === 'ok' ? '✓' : k}</button>`).join('')
      this.renderTyped()
    }
    const first = this.navItems().find(el => board.contains(el))
    if (first && this.input.method === 'gamepad') first.focus({ preventScroll: true })
  }
  private typeKey(k: string): void {
    if (!this.problem) return
    if (k === 'del') this.typed = this.typed.slice(0, -1)
    else if (k === 'ok') {
      if (this.typed !== '' && this.typed !== '-') this.actions.answer(Number(this.typed))
      return
    } else if (k === '-') this.typed = this.typed.startsWith('-') ? this.typed.slice(1) : `-${this.typed}`
    else if (this.typed.replace('-', '').length < 5) this.typed += k
    this.audio.play('ui')
    this.renderTyped()
  }
  private renderTyped(): void {
    this.q('.typed-value').textContent = this.typed
  }
  feedback(correct: boolean, problem: Problem, points: number, timeout: boolean): void {
    // Mark the chosen and correct answers on the board before it hides.
    const fb = this.q('.feedback')
    fb.className = `feedback is-on ${correct ? 'ok' : 'bad'}`
    fb.querySelector('b')!.textContent = this.t(correct ? 'feedback.correct' : timeout ? 'feedback.timeout' : 'feedback.wrong')
    fb.querySelector('span')!.textContent = correct ? (points ? `+${points}` : '') : this.t('feedback.answer', { a: problem.answer })
    clearTimeout(this.feedbackTimer)
    this.feedbackTimer = window.setTimeout(() => fb.classList.remove('is-on'), correct ? 1100 : 1900)
  }
  busy(): void {
    this.problem = null
    this.choices = []
    this.q('.dock').classList.remove('is-on')
    this.q('.board').classList.remove('is-on')
  }
  banner(kind: Banner, scorer?: string): void {
    const el = this.q('.banner')
    el.className = `banner is-on b-${kind}`
    el.querySelector('b')!.textContent = this.t(`banner.${kind}`)
    el.querySelector('small')!.textContent = scorer ? this.t('banner.scorer', { name: scorer }) : ''
    clearTimeout(this.bannerTimer)
    const long = kind === 'goal' || kind === 'fulltime' || kind === 'conceded'
    this.bannerTimer = window.setTimeout(() => el.classList.remove('is-on'), long ? 2300 : 1300)
  }
  coach(change: 1 | -1): void {
    const el = this.q('.coach-toast')
    el.textContent = this.t(change > 0 ? 'coach.up' : 'coach.down')
    el.className = `coach-toast is-on ${change > 0 ? 'up' : 'down'}`
    clearTimeout(this.coachTimer)
    this.coachTimer = window.setTimeout(() => el.classList.remove('is-on'), 2600)
  }
  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'hurt'): void {
    const el = document.createElement('div')
    el.className = `popup ${kind}`
    el.textContent = text
    el.style.left = `${at.x}px`
    el.style.top = `${at.y}px`
    this.q('.popups').appendChild(el)
    window.setTimeout(() => el.remove(), 1100)
  }
  hint(hint: Hint | null): void {
    this.hintKey = hint
    const el = this.q('.hint')
    const touch = this.input.method === 'touch' && (hint === 'choose' || hint === 'solve')
    el.textContent = hint ? this.t(`hint.${hint}${touch ? '.touch' : ''}`) : ''
    el.classList.toggle('is-on', !!hint)
  }
  // ─── results ─────────────────────────────────────────────────────────
  showResults(m: MatchState): void {
    this.pendingMatch = m
    this.savedRank = null
    this.reviewing = false
    this.renderResults(m)
    this.show('results')
    this.audio.play(m.outcome === 'loss' ? 'conceded' : 'goal')
  }
  private savedRank: number | null = null
  private renderResults(m: MatchState, savedRank: number | null = this.savedRank): void {
    this.savedRank = savedRank
    const s = stars(m)
    const head = this.t(`results.${m.outcome ?? 'draw'}`)
    const acc = Math.round(accuracy(m) * 100)
    const rows: Array<[string, string]> = [
      [this.t('results.correct'), `${m.correct} / ${m.answered} (${acc}%)`],
      [this.t('results.streak'), String(m.bestStreak)],
      [this.t('results.saves'), String(m.saves)],
      [this.t('results.time'), formatClock(m.elapsed)],
      [this.t('results.bonus'), `+${m.resultBonus}`],
    ]
    this.q('.results-body').innerHTML = `
      <div class="result-head ${m.outcome}"><h2>${esc(head)}</h2>
        <div class="stars">${[0, 1, 2].map(i => `<span class="${i < s ? 'on' : ''}">★</span>`).join('')}</div>
      </div>
      <div class="final-score"><span>${esc(this.t('team.us'))}</span><b>${m.us} : ${m.them}</b><span>${esc(this.opponentName())}</span></div>
      ${this.reviewing ? this.renderReview(m.mistakes) : `<table class="stats">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}
        <tr class="total"><td>${esc(this.t('results.total'))}</td><td>${m.points}</td></tr></table>
      ${savedRank !== null ? `<p class="note ok">${esc(savedRank >= 0 ? this.t('results.saved', { rank: savedRank + 1 }) : this.t('results.notRanked'))}</p>`
        : m.unranked ? `<p class="note">${esc(this.t('results.unranked'))}</p>` : `
        <label class="name-row"><span>${esc(this.t('results.name'))}</span>
          <input class="name-input" maxlength="16" value="${esc(this.save.data.playerName)}" />
          <button class="btn btn-small" data-nav data-act="saveScore">${esc(this.t('results.save'))}</button></label>`}`}
      <div class="row">
        <button class="btn btn-small review-btn" data-nav data-act="review">${esc(this.reviewing ? this.t('results.stats') : this.t('results.review', { n: m.mistakes.length }))}</button>
        <button class="btn" data-nav data-act="menu">${esc(this.t('results.menu'))}</button>
        <button class="btn btn-primary" data-nav data-act="retry">${esc(this.t('results.retry'))}</button>
      </div>`
  }
  private renderInstall(): void {
    const mode = installMode()
    const el = this.q('.install')
    el.dataset.mode = this.justInstalled ? 'done' : mode
  }
  /** Jersey preview (back of the shirt: name over number) and the selected kit/number. */
  private renderTeam(): void {
    const d = this.save.data
    const kit = KITS[d.kit]
    const name = esc(d.playerName.toUpperCase())
    this.q('.jersey').innerHTML = `<svg viewBox="0 0 200 220" role="img" aria-label="${name} ${d.shirtNumber}">
      <path d="M62 12 22 32 2 82l34 15 10-26v138h108V71l10 26 34-15-20-50-40-20q-38 22-76 0z" fill="${kit.shirt}" stroke="rgba(0,0,0,0.35)" stroke-width="3" stroke-linejoin="round"/>
      <path d="M62 12q38 22 76 0" fill="none" stroke="${kit.trim}" stroke-width="7" stroke-linecap="round"/>
      <path d="M4 79l31 14M196 79l-31 14" stroke="${kit.trim}" stroke-width="7" stroke-linecap="round"/>
      <text x="100" y="74" text-anchor="middle" font-size="22" font-weight="800" letter-spacing="1.5" fill="${kit.trim}" ${d.playerName.length > 8 ? 'textLength="96" lengthAdjust="spacingAndGlyphs"' : ''}>${name}</text>
      <text x="100" y="168" text-anchor="middle" font-size="84" font-weight="900" fill="${kit.trim}">${d.shirtNumber}</text>
    </svg>`
    this.q('.num-value').textContent = String(d.shirtNumber)
    this.root.querySelectorAll<HTMLElement>('[data-kit]').forEach(el => {
      el.classList.toggle('is-selected', el.dataset.kit === d.kit)
      el.setAttribute('aria-label', this.t(`kit.${el.dataset.kit}`))
      el.title = this.t(`kit.${el.dataset.kit}`)
    })
    this.q('.vs').textContent = this.t('team.vs', { team: this.opponentName() })
    this.q('.scoreboard .team.them').textContent = this.opponentName()
  }
  private renderReview(mistakes: Mistake[]): string {
    if (mistakes.length === 0) return `<p class="note ok review-empty">${esc(this.t('results.perfect'))}</p>`
    const solved = (m: Mistake) => m.ask === 'result' ? `${m.text} = <em>${m.answer}</em>`
      : m.ask === 'missing' ? esc(m.text).replace('?', `<em>${m.answer}</em>`)
        : `${esc(m.text)} <span class="arrow">→</span> x = <em>${m.answer}</em>`
    return `<h3 class="review-title">${esc(this.t('results.reviewTitle'))}</h3><ul class="review">${mistakes.map(m => `
      <li><b>${solved(m)}</b><small>${esc(m.given === null ? this.t('results.noAnswer') : this.t('results.yourAnswer', { a: m.given }))}</small></li>`).join('')}</ul>`
  }
  private saveScore(): void {
    const m = this.pendingMatch
    if (!m || m.unranked) return
    const input = this.root.querySelector<HTMLInputElement>('.name-input')
    const name = (input?.value.trim() || this.save.data.playerName).slice(0, 16)
    const { board, rank } = insertScore(this.save.data.leaderboard, { name, score: m.points, us: m.us, them: m.them, level: m.level, at: Date.now() })
    this.actions.settings({ playerName: name, leaderboard: board })
    this.audio.play('correct')
    this.pendingMatch = { ...m, unranked: true }
    this.renderResults(this.pendingMatch, rank)
    this.navItems()[0]?.focus({ preventScroll: true })
  }
  private renderLeaderboard(): void {
    const list = this.save.data.leaderboard
    this.q('.board-list').innerHTML = `
      <h2>${esc(this.t('leaderboard.title'))}</h2>
      ${list.length === 0 ? `<p class="sub">${esc(this.t('leaderboard.empty'))}</p>` : `
      <table class="scores"><thead><tr><th>${esc(this.t('col.rank'))}</th><th>${esc(this.t('col.name'))}</th><th>${esc(this.t('col.result'))}</th><th>${esc(this.t('col.level'))}</th><th>${esc(this.t('col.points'))}</th></tr></thead>
      <tbody>${list.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.name)}</td><td>${e.us} : ${e.them}</td><td>${esc(this.t(`level.${e.level}`))}</td><td>${e.score}</td></tr>`).join('')}</tbody></table>`}
      <div class="row"><button class="btn" data-nav data-act="back">${esc(this.t('back'))}</button></div>`
  }
  // ─── settings ────────────────────────────────────────────────────────
  private renderSettings(): void {
    const d = this.save.data
    const seg = (key: string, value: string, options: Array<[string, string]>) =>
      `<div class="seg">${options.map(([v, label]) => `<button data-nav data-set="${key}" data-value="${v}" class="${v === value ? 'is-on' : ''}">${esc(label)}</button>`).join('')}</div>`
    const slider = (key: string, value: number) => `<input type="range" min="0" max="1" step="0.05" value="${value}" data-slider="${key}" />`
    const toggle = (key: string, on: boolean) => seg(key, on ? '1' : '0', [['1', this.t('on')], ['0', this.t('off')]])
    this.q('.settings-body').innerHTML = `
      <h2>${esc(this.t('settings.title'))}</h2>
      <div class="settings-grid">
        <h3>${esc(this.t('settings.game'))}</h3>
        <label>${esc(this.t('settings.answerMode'))}</label>${seg('answerMode', d.answerMode, [['choices', this.t('answer.choices')], ['type', this.t('answer.type')]])}
        <label>${esc(this.t('settings.relaxed'))}</label>${toggle('relaxed', d.relaxed)}
        <h3>${esc(this.t('settings.audio'))}</h3>
        <label>${esc(this.t('settings.music'))}</label>${slider('musicVolume', d.musicVolume)}
        <label>${esc(this.t('settings.sfx'))}</label>${slider('sfxVolume', d.sfxVolume)}
        <label>${esc(this.t('settings.mute'))}</label>${toggle('muted', d.muted)}
        <h3>${esc(this.t('settings.display'))}</h3>
        <label>${esc(this.t('settings.quality'))}</label>${seg('quality', d.quality, [['low', this.t('quality.low')], ['medium', this.t('quality.medium')], ['high', this.t('quality.high')]])}
        <label>${esc(this.t('settings.reducedMotion'))}</label>${toggle('reducedMotion', d.reducedMotion)}
        <label>${esc(this.t('settings.language'))}</label>${seg('locale', this.i18n.locale, [['sr', 'Srpski'], ['en', 'English']])}
      </div>
      <div class="row"><button class="btn" data-nav data-act="back">${esc(this.t('back'))}</button></div>`
    this.q('.settings-body').querySelectorAll<HTMLInputElement>('[data-slider]').forEach(el => {
      el.addEventListener('input', () => this.actions.settings({ [el.dataset.slider!]: Number(el.value) } as Partial<SaveData>))
    })
  }
  private applySetting(key: string, value: string): void {
    this.audio.play('ui')
    const bool = value === '1'
    const patch: Partial<SaveData> =
      key === 'answerMode' ? { answerMode: value as SaveData['answerMode'] }
        : key === 'quality' ? { quality: value as SaveData['quality'] }
          : key === 'locale' ? { locale: value as SaveData['locale'] }
            : { [key]: bool }
    this.actions.settings(patch)
    this.renderSettings()
    const again = this.root.querySelector<HTMLElement>(`[data-set="${key}"][data-value="${value}"]`)
    again?.focus({ preventScroll: true })
  }
}
