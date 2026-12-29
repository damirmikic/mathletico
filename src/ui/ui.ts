import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import { defaultSave, insertScore, type Level, type SaveData, type SaveStore } from '../engine/save'
import type { Banner, Choice, Context, Hint } from '../game/game'
import { KIT_IDS, KITS, isKit } from '../game/kits'
import { applyUpdate, installMode, onInstallChange, onUpdateReady, promptInstall, updateReady } from '../engine/pwa'
import type { Problem } from '../game/math'
import { accuracy, formatClock, formatMinute, stars, type MatchState, type Mistake } from '../game/rules'
import { claimDaily, dayKey, divisionProgress, TROPHY_IDS, trophyCoins, type MatchSummary } from '../game/rewards'
import { BALL_IDS, BALLS, KIT_PRICES, owns, POWER_IDS, price, type Item, type PowerId } from '../game/shop'
import { CONFIG } from '../game/config'
import { canJoin, clubKey, CLUB_IDS, CLUB_NEEDS, CLUB_PAY, CLUBS, form, isClub, SIGNING_BONUS, type ClubId } from '../game/clubs'
import type { Article } from '../game/news'
export type Screen = 'boot' | 'title' | 'team' | 'level' | 'hud' | 'pause' | 'settings' | 'leaderboard' | 'results' | 'shop' | 'career' | 'news' | 'transfers'
type ShopTab = 'kit' | 'ball' | 'power'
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
  /** Spend coins; false when it cannot be bought. */
  buy(item: Item): boolean
  /** Use one power-up from the stock; false when none are left. */
  power(id: PowerId): boolean
  /** Move the star to another club; false when that club does not want him yet. */
  transfer(id: ClubId): boolean
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const LEVELS: Level[] = ['easy', 'medium', 'hard']
const ICON = {
  pass: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c4-7 10-10 16-10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="m15 3 5 4-5 4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shot: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="15" cy="11" r="3.2" fill="currentColor"/><path d="M3 21h18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  coin: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#ffd23f" stroke="#8a5a00" stroke-width="2"/><circle cx="12" cy="12" r="6" fill="none" stroke="#8a5a00" stroke-width="1.6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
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
  private toastTimer = 0
  private shopTab: ShopTab = 'kit'
  private shopReturn: Screen = 'title'
  private summary: MatchSummary | null = null
  /** Power-ups already used on the current problem. */
  private used = new Set<PowerId>()
  private opponent: ClubId = 'sabirak'
  private newsReturn: Screen = 'title'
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
          <div class="update" hidden>
            <span data-t="update.ready"></span>
            <button class="btn btn-small btn-primary" data-nav data-act="update" data-t="update.reload"></button>
          </div>
          <div class="wallet"></div>
          <div class="menu">
            <button class="btn btn-primary" data-nav data-act="toLevel" data-t="title.play"></button>
            <button class="btn btn-daily" data-nav data-act="daily"></button>
            <div class="menu-grid">
              <button class="btn" data-nav data-act="team" data-t="title.team"></button>
              <button class="btn" data-nav data-act="shop" data-t="title.shop"></button>
              <button class="btn" data-nav data-act="career" data-t="title.career"></button>
              <button class="btn btn-news" data-nav data-act="news"><span data-t="title.news"></span><i class="badge"></i></button>
              <button class="btn" data-nav data-act="transfers" data-t="title.transfers"></button>
              <button class="btn" data-nav data-act="leaderboard" data-t="title.leaderboard"></button>
            </div>
            <button class="btn btn-small" data-nav data-act="settings" data-t="title.settings"></button>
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
                <div class="kits">${KIT_IDS.map(id => `<button class="kit" data-nav data-kit="${id}" style="--k:${KITS[id].shirt};--t:${KITS[id].trim}">${ICON.lock}</button>`).join('')}</div>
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
          <div class="hud-points"><small data-t="hud.points"></small><b class="pts">0</b><span class="streak"></span><span class="hud-coins">${ICON.coin}<b>0</b></span></div>
          <div class="scoreboard">
            <span class="team us"></span>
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
          <p class="dock-warn" data-t="choose.offsideWarn"></p>
          <div class="cards"></div>
        </div>
        <div class="board">
          <div class="board-head"><span class="board-label"></span><span class="powers"></span><span class="tier-pill"></span></div>
          <div class="timer"><i></i><span class="secs"></span></div>
          <div class="expr"></div>
          <div class="answers"></div>
          <div class="typed">
            <div class="typed-field"><span class="typed-value"></span><i class="caret"></i></div>
            <div class="keypad"></div>
            <p class="typed-hint"></p>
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
      <section class="screen results" data-screen="results"><div class="modal wide results-body"></div></section>
      <section class="screen shop" data-screen="shop"><div class="modal wide shop-body"></div></section>
      <section class="screen career" data-screen="career"><div class="modal wide career-body"></div></section>
      <section class="screen news" data-screen="news"><div class="modal wide paper"></div></section>
      <section class="screen transfers" data-screen="transfers"><div class="modal wide transfers-body"></div></section>
      <div class="toast"></div>`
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
    this.input.onMethodChange(() => this.renderHints())
    onUpdateReady(() => this.renderUpdate())
  }
  private relabel(): void {
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach(el => (el.textContent = this.t(el.dataset.t!)))
    this.renderSettings()
    this.renderLeaderboard()
    this.renderTeam()
    this.renderWallet()
    if (this.screen === 'shop') this.renderShop()
    if (this.screen === 'career') this.renderCareer()
    if (this.screen === 'news') this.renderNews()
    if (this.screen === 'transfers') this.renderTransfers()
    if (this.screen === 'results' && this.pendingMatch) this.renderResults(this.pendingMatch)
    if (this.choices.length) this.showChoices(this.choices)
    this.renderHints()
  }
  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.root.querySelector<T>(sel)!
  }
  // ─── screens ─────────────────────────────────────────────────────────
  show(screen: Screen): void {
    this.screen = screen
    for (const [name, el] of this.screens) el.classList.toggle('is-active', name === screen || (name === 'hud' && (screen === 'pause' || screen === 'results' || (screen === 'settings' && this.settingsReturn === 'pause'))))
    if (screen === 'leaderboard') this.renderLeaderboard()
    if (screen === 'title') this.renderWallet()
    if (screen === 'shop') this.renderShop()
    if (screen === 'career') this.renderCareer()
    if (screen === 'news') this.renderNews()
    if (screen === 'transfers') this.renderTransfers()
    if (screen === 'settings') this.renderSettings()
    if (screen === 'team') {
      this.q<HTMLInputElement>('.team-name').value = this.save.data.playerName
      this.renderTeam()
    }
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
      this.audio.play('ui')
      if (!this.save.data.ownedKits.includes(el.dataset.kit)) {
        // Locked kit: open the shop on the kits tab.
        this.openShop('kit', 'team')
        return
      }
      this.actions.settings({ kit: el.dataset.kit })
      this.renderTeam()
      return
    }
    if (el.dataset.tab) {
      this.shopTab = el.dataset.tab as ShopTab
      this.audio.play('ui')
      this.renderShop()
      this.root.querySelector<HTMLElement>(`[data-tab="${this.shopTab}"]`)?.focus({ preventScroll: true })
      return
    }
    if (el.dataset.item) {
      this.shopItem(el.dataset.item)
      return
    }
    if (el.dataset.club && isClub(el.dataset.club)) {
      const club = el.dataset.club
      if (this.actions.transfer(club)) {
        this.audio.play('goal')
        this.toast(this.t('transfers.done', { club: this.t(clubKey(club)) }))
      } else this.audio.play('wrong')
      this.renderTransfers()
      this.renderWallet()
      this.root.querySelector<HTMLElement>(`[data-club="${club}"]`)?.focus({ preventScroll: true })
      return
    }
    if (el.dataset.power) {
      this.usePower(el.dataset.power as PowerId)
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
      case 'shop': this.openShop(this.shopTab, this.screen === 'results' ? 'results' : 'title'); break
      case 'career': this.show('career'); break
      case 'news': this.newsReturn = this.screen === 'results' ? 'results' : 'title'; this.show('news'); break
      case 'transfers': this.show('transfers'); break
      case 'daily': this.claimDaily(); break
      case 'settings': this.settingsReturn = this.screen === 'pause' ? 'pause' : 'title'; this.show('settings'); break
      case 'resume': this.actions.resume(); break
      case 'restart': this.actions.restart(); break
      case 'quit': this.actions.quit(); break
      case 'pause': this.actions.pause(); break
      case 'saveScore': this.saveScore(); break
      case 'update': applyUpdate(); break
      case 'install': void promptInstall().then(ok => { this.justInstalled = ok; this.renderInstall() }); break
      case 'review': this.reviewing = !this.reviewing; if (this.pendingMatch) this.renderResults(this.pendingMatch, this.savedRank); this.navItems()[0]?.focus({ preventScroll: true }); break
      case 'retry': this.actions.restart(); break
      case 'menu': this.actions.quit(); break
    }
  }
  private back(): void {
    if (this.screen === 'settings') this.show(this.settingsReturn)
    else if (this.screen === 'pause') this.actions.resume()
    else if (this.screen === 'level' || this.screen === 'leaderboard' || this.screen === 'career' || this.screen === 'transfers') this.show('title')
    else if (this.screen === 'news') this.show(this.newsReturn)
    else if (this.screen === 'shop') this.show(this.shopReturn)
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
      if (e.key.toLowerCase() === 'f') return this.usePower('fifty')
      if (e.key.toLowerCase() === 't') return this.usePower('time')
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
    return this.t(clubKey(this.opponent, 'short'))
  }
  private clubName(): string {
    return this.t(clubKey(this.save.data.club, 'short'))
  }
  setOpponent(id: ClubId): void {
    this.opponent = id
    this.renderTeam()
  }
  updateHud(m: MatchState, timerFraction: number, timeLeft: number): void {
    this.q('.pts').textContent = String(m.points)
    const streak = this.q('.streak')
    streak.textContent = m.streak >= 2 ? this.t('hud.streak', { n: m.streak }) : ''
    streak.classList.toggle('is-on', m.streak >= 2)
    const coins = this.q('.hud-coins')
    coins.classList.toggle('is-on', m.coins > 0)
    coins.querySelector('b')!.textContent = String(m.coins)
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
        ${c.kind === 'pass' && c.coin ? `<span class="card-coin" title="${esc(this.t('choose.coin'))}">${ICON.coin}</span>` : ''}
      </button>`
    }).join('')
    this.q('.dock').classList.add('is-on')
  }
  showProblem(problem: Problem, context: Context, _limit: number): void {
    this.problem = problem
    this.typed = ''
    this.lastTick = -1
    this.used = new Set()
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
    this.renderPowers()
    if (typeMode) {
      this.q('.keypad').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok']
        .map(k => `<button class="kp ${k === 'ok' ? 'kp-ok' : k === 'del' ? 'kp-del' : ''}" data-nav data-key="${k}">${k === 'del' ? '⌫' : k === 'ok' ? '✓' : k}</button>`).join('')
      this.renderTyped()
    }
    const first = this.navItems().find(el => board.contains(el))
    if (first && this.input.method === 'gamepad') first.focus({ preventScroll: true })
  }
  private renderPowers(): void {
    const typeMode = this.save.data.answerMode === 'type'
    this.q('.powers').innerHTML = POWER_IDS.map(id => {
      const n = this.save.data.powers[id]
      const off = n <= 0 || this.used.has(id) || (id === 'fifty' && typeMode)
      return `<button class="power" data-power="${id}" ${off ? 'disabled' : ''} title="${esc(this.t(`power.${id}.desc`, { s: CONFIG.power.extraTime }))}">${esc(this.t(`power.${id}`, { s: CONFIG.power.extraTime }))}<i>${n}</i></button>`
    }).join('')
  }
  private usePower(id: PowerId): void {
    const problem = this.problem
    if (!problem || this.used.has(id)) return
    if (id === 'fifty' && this.save.data.answerMode === 'type') return
    if (!this.actions.power(id)) return
    this.used.add(id)
    this.audio.play('ui')
    if (id === 'fifty') {
      // Hide two wrong answers, chosen at random.
      const wrong = [...this.root.querySelectorAll<HTMLButtonElement>('.answer')].filter(b => Number(b.dataset.choice) !== problem.answer)
      wrong.sort(() => Math.random() - 0.5).slice(0, 2).forEach(b => { b.disabled = true; b.classList.add('is-out') })
    }
    this.renderPowers()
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
  offsideLine(on: boolean): void {
    this.q('.dock-warn').classList.toggle('is-on', on)
  }
  coins(amount: number, at: { x: number; y: number }): void {
    this.popup(this.t('coins.plus', { n: amount }), at, 'coin')
  }
  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'hurt' | 'coin'): void {
    const el = document.createElement('div')
    el.className = `popup ${kind}`
    el.textContent = text
    el.style.left = `${at.x}px`
    el.style.top = `${at.y}px`
    this.q('.popups').appendChild(el)
    window.setTimeout(() => el.remove(), 1100)
  }
  /** Every hint that names a key or a tap; redrawn when the language or the player's device changes. */
  private renderHints(): void {
    this.q('.controls-hint').textContent = this.t(this.input.method === 'keyboard' ? 'controls.keys' : `controls.${this.input.method}`)
    // Only a keyboard has Enter; touch and gamepad confirm with the ✓ key on the keypad.
    this.q('.typed-hint').textContent = this.t(this.input.method === 'keyboard' ? 'problem.typeHint' : 'problem.typeHintTap')
    this.hint(this.hintKey)
  }
  hint(hint: Hint | null): void {
    this.hintKey = hint
    const el = this.q('.hint')
    // These two say how to answer, so touch and gamepad have their own wording.
    const device = this.input.method !== 'keyboard' && (hint === 'choose' || hint === 'solve') ? `.${this.input.method}` : ''
    el.textContent = hint ? this.t(`hint.${hint}${device}`) : ''
    el.classList.toggle('is-on', !!hint)
  }
  // ─── results ─────────────────────────────────────────────────────────
  showResults(m: MatchState, summary: MatchSummary | null = null): void {
    this.pendingMatch = m
    this.summary = summary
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
      [this.t('results.offsides'), String(m.offsides)],
      [this.t('results.time'), formatClock(m.elapsed)],
      [this.t('results.bonus'), `+${m.resultBonus}`],
    ]
    this.q('.results-body').innerHTML = `<div class="results-scroll">
      <div class="result-head ${m.outcome}"><h2>${esc(head)}</h2>
        <div class="stars">${[0, 1, 2].map(i => `<span class="${i < s ? 'on' : ''}">★</span>`).join('')}</div>
      </div>
      <div class="final-score"><span>${esc(this.clubName())}</span><b>${m.us} : ${m.them}</b><span>${esc(this.opponentName())}</span></div>
      ${this.reviewing ? '' : this.renderHeadline()}
      ${this.reviewing ? this.renderReview(m.mistakes) : `<div class="results-cols"><div><table class="stats">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}
        <tr class="total"><td>${esc(this.t('results.total'))}</td><td>${m.points}</td></tr></table></div>
      ${this.renderRewards()}</div>
      ${savedRank !== null ? `<p class="note ok">${esc(savedRank >= 0 ? this.t('results.saved', { rank: savedRank + 1 }) : this.t('results.notRanked'))}</p>`
        : m.unranked ? `<p class="note">${esc(this.t('results.unranked'))}</p>` : `
        <label class="name-row"><span>${esc(this.t('results.name'))}</span>
          <input class="name-input" maxlength="16" value="${esc(this.save.data.playerName)}" />
          <button class="btn btn-small" data-nav data-act="saveScore">${esc(this.t('results.save'))}</button></label>`}`}
      </div>
      <div class="row">
        <button class="btn btn-small review-btn" data-nav data-act="review">${esc(this.reviewing ? this.t('results.stats') : this.t('results.review', { n: m.mistakes.length }))}</button>
        <button class="btn btn-small" data-nav data-act="shop">${esc(this.t('title.shop'))}</button>
        <button class="btn" data-nav data-act="menu">${esc(this.t('results.menu'))}</button>
        <button class="btn btn-primary" data-nav data-act="retry">${esc(this.t('results.retry'))}</button>
      </div>`
  }
  /** Offer the new version on the main menu only, never in the middle of a match. */
  private renderUpdate(): void {
    const ready = updateReady()
    this.q('.update').hidden = !ready
    if (ready && this.screen === 'title') {
      this.audio.play('ui')
      this.q<HTMLElement>('[data-act="update"]').focus({ preventScroll: true })
    }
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
      const id = el.dataset.kit as keyof typeof KITS
      const locked = !d.ownedKits.includes(id)
      el.classList.toggle('is-selected', id === d.kit)
      el.classList.toggle('is-locked', locked)
      const name = this.t(`kit.${id}`)
      el.title = locked ? `${name} — ${this.t('team.locked', { n: KIT_PRICES[id] })}` : name
      el.setAttribute('aria-label', el.title)
    })
    this.q('.vs').textContent = this.t('team.vs', { team: this.opponentName() })
    this.q('.scoreboard .team.them').textContent = this.opponentName()
    this.q('.scoreboard .team.us').textContent = this.clubName()
    this.q('.team .sub').textContent = this.t('team.subtitle', { club: this.t(clubKey(d.club)) })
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
  // ─── coins, shop, career ─────────────────────────────────────────────
  private coinTag(n: number): string {
    return `<span class="coin-tag">${ICON.coin}<b>${n}</b></span>`
  }
  private renderWallet(): void {
    const d = this.save.data
    const { division } = divisionProgress(d.league)
    this.q('.wallet').innerHTML = `${this.coinTag(d.coins)}<span class="div-chip div-${division}">${esc(this.t(`division.${division}`))} · ${d.league}</span>`
    const unread = this.unread()
    const badge = this.q('.btn-news .badge')
    badge.textContent = unread ? String(unread) : ''
    badge.hidden = !unread
    const daily = claimDaily(d.dailyDay, d.dailyStreak, dayKey(new Date()))
    const btn = this.q('.btn-daily')
    btn.hidden = !daily
    if (daily) btn.innerHTML = `${ICON.coin} ${esc(this.t('daily.claim', { n: daily.coins }))}`
  }
  private claimDaily(): void {
    const d = this.save.data
    const today = dayKey(new Date())
    const daily = claimDaily(d.dailyDay, d.dailyStreak, today)
    if (!daily) return
    this.actions.settings({ coins: d.coins + daily.coins, dailyDay: today, dailyStreak: daily.streak })
    this.audio.play('goal')
    this.toast(this.t('daily.got', { n: daily.coins, d: daily.streak }))
    this.renderWallet()
    this.navItems()[0]?.focus({ preventScroll: true })
  }
  private toast(text: string): void {
    const el = this.q('.toast')
    el.textContent = text
    el.classList.add('is-on')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => el.classList.remove('is-on'), 2600)
  }
  private openShop(tab: ShopTab, from: Screen): void {
    this.shopTab = tab
    this.shopReturn = from
    this.show('shop')
  }
  private shopItems(): Item[] {
    if (this.shopTab === 'kit') return KIT_IDS.map(id => ({ kind: 'kit', id }))
    if (this.shopTab === 'ball') return BALL_IDS.map(id => ({ kind: 'ball', id }))
    return POWER_IDS.map(id => ({ kind: 'power', id }))
  }
  private renderShop(): void {
    const d = this.save.data
    const tabs: ShopTab[] = ['kit', 'ball', 'power']
    const items = this.shopItems().map((item, i) => {
      const bought = owns(d, item)
      const equipped = (item.kind === 'kit' && d.kit === item.id) || (item.kind === 'ball' && d.ball === item.id)
      const cost = price(item)
      let preview = ''
      let name = ''
      let state = ''
      if (item.kind === 'kit') {
        const k = KITS[item.id]
        preview = `<span class="swatch kit-swatch" style="--k:${k.shirt};--t:${k.trim}"></span>`
        name = this.t(`kit.${item.id}`)
      } else if (item.kind === 'ball') {
        const b = BALLS[item.id]
        preview = `<span class="swatch ball-swatch" style="--b:${b.base};--s:${b.spots}"></span>`
        name = this.t(`ball.${item.id}`)
      } else {
        preview = `<span class="swatch power-swatch">${esc(this.t(`power.${item.id}`, { s: CONFIG.power.extraTime }))}</span>`
        name = this.t(`power.${item.id}.name`)
      }
      if (item.kind === 'power') state = bought ? this.t('shop.max') : `${this.t('shop.have', { n: d.powers[item.id] })}`
      else state = equipped ? this.t('shop.equipped') : bought ? this.t('shop.equip') : ''
      const poor = !bought && d.coins < cost
      return `<button class="shop-item ${equipped ? 'is-equipped' : ''} ${poor ? 'is-poor' : ''}" data-nav data-item="${i}">
        ${preview}<b>${esc(name)}</b>
        ${item.kind === 'power' ? `<small>${esc(this.t(`power.${item.id}.desc`, { s: CONFIG.power.extraTime }))}</small>` : ''}
        <span class="shop-state">${state ? `<em>${esc(state)}</em>` : ''}${bought ? '' : this.coinTag(cost)}</span>
      </button>`
    }).join('')
    this.q('.shop-body').innerHTML = `
      <h2>${esc(this.t('shop.title'))}</h2>
      <div class="shop-head">${this.coinTag(d.coins)}
        <div class="seg">${tabs.map(tab => `<button data-nav data-tab="${tab}" class="${tab === this.shopTab ? 'is-on' : ''}">${esc(this.t(`shop.${tab}`))}</button>`).join('')}</div>
      </div>
      <div class="shop-grid">${items}</div>
      <div class="row"><button class="btn" data-nav data-act="back">${esc(this.t('back'))}</button></div>`
  }
  private shopItem(index: string): void {
    const item = this.shopItems()[Number(index)]
    if (!item) return
    const d = this.save.data
    if (item.kind !== 'power' && owns(d, item)) {
      this.audio.play('ui')
      this.actions.settings(item.kind === 'kit' ? { kit: item.id } : { ball: item.id })
    } else if (this.actions.buy(item)) {
      this.audio.play('correct')
      this.toast(this.t('shop.bought'))
      if (item.kind === 'kit') this.actions.settings({ kit: item.id })
      else if (item.kind === 'ball') this.actions.settings({ ball: item.id })
    } else {
      this.audio.play('wrong')
      if (!owns(d, item)) this.toast(this.t('shop.tooPoor'))
    }
    this.renderShop()
    this.renderTeam()
    this.root.querySelector<HTMLElement>(`[data-item="${index}"]`)?.focus({ preventScroll: true })
  }
  private renderCareer(): void {
    const d = this.save.data
    const p = divisionProgress(d.league)
    const next = p.next === null ? this.t('career.top') : this.t('career.next', { n: p.next - d.league, div: this.t(`division.${p.division + 1}`) })
    this.q('.career-body').innerHTML = `
      <h2>${esc(this.t('career.title'))}</h2>
      <div class="career-div div-${p.division}"><small>${esc(this.t('career.division'))}</small><b>${esc(this.t(`division.${p.division}`))}</b></div>
      <div class="progress"><i style="width:${Math.round(p.fraction * 100)}%"></i></div>
      <p class="note">${esc(next)}</p>
      <div class="career-stats">
        <span><b>${d.league}</b><small>${esc(this.t('career.points'))}</small></span>
        <span><b>${d.record.w}</b><small>${esc(this.t('career.wins'))}</small></span>
        <span><b>${d.record.d}</b><small>${esc(this.t('career.draws'))}</small></span>
        <span><b>${d.record.l}</b><small>${esc(this.t('career.losses'))}</small></span>
      </div>
      <p class="note">${esc(this.t('career.rules', { w: CONFIG.rewards.leagueWin, d: CONFIG.rewards.leagueDraw }))}</p>
      <h3 class="review-title">${esc(this.t('career.trophies', { n: d.trophies.length, total: TROPHY_IDS.length }))}</h3>
      <ul class="trophies">${TROPHY_IDS.map(id => `<li class="${d.trophies.includes(id) ? 'is-won' : ''}"><span class="cup">🏆</span>
        <span><b>${esc(this.t(`trophy.${id}`))}</b><small>${esc(this.t(`trophy.${id}.desc`))}</small></span>${this.coinTag(trophyCoins(id))}</li>`).join('')}</ul>
      <div class="row"><button class="btn" data-nav data-act="back">${esc(this.t('back'))}</button></div>`
  }
  /** Article text with its variables; '@key' variables are themselves translated. */
  private articleText(a: Article, part: 'title' | 'body'): string {
    const vars = Object.fromEntries(Object.entries(a.vars).map(([k, v]) => [k, typeof v === 'string' && v.startsWith('@') ? this.t(v.slice(1)) : v]))
    return this.t(`news.${a.kind}.${a.variant}.${part}`, vars)
  }
  private unread(): number {
    return this.save.data.news.filter(a => a.at > this.save.data.newsRead).length
  }
  private renderHeadline(): string {
    const lead = this.summary && this.summary.reward.lines.length ? this.save.data.news[0] : undefined
    if (!lead) return ''
    return `<button class="headline" data-nav data-act="news"><small>${esc(this.t('news.paper'))}</small><b>${esc(this.articleText(lead, 'title'))}</b><span>${esc(this.t('news.read'))} →</span></button>`
  }
  private renderNews(): void {
    const d = this.save.data
    const read = d.newsRead
    const date = (at: number) => new Date(at).toLocaleDateString(this.i18n.locale === 'sr' ? 'sr-Latn-RS' : 'en-GB', { day: 'numeric', month: 'long' })
    const items = d.news.map((a, i) => `<article class="story ${i === 0 ? 'lead' : ''} ${a.at > read ? 'is-new' : ''} k-${a.kind.split('.')[0]}">
        <small>${esc(date(a.at))}${a.at > read ? ` · <em>${esc(this.t('news.new'))}</em>` : ''}</small>
        <h3>${esc(this.articleText(a, 'title'))}</h3>
        <p>${esc(this.articleText(a, 'body'))}</p>
      </article>`).join('')
    this.q('.paper').innerHTML = `
      <header class="masthead"><h2>${esc(this.t('news.paper'))}</h2><small>${esc(this.t('news.motto'))}</small></header>
      ${d.news.length ? `<div class="stories">${items}</div>` : `<p class="note">${esc(this.t('news.empty'))}</p>`}
      <div class="row"><button class="btn" data-nav data-act="back">${esc(this.t('back'))}</button></div>`
    // Opening the paper marks everything as read (the "new" tags stay until it is closed).
    if (this.unread() > 0) this.actions.settings({ newsRead: Date.now() })
    this.renderWallet()
  }
  private renderTransfers(): void {
    const d = this.save.data
    const div = divisionProgress(d.league).division
    const f = form(d.ratings)
    const stars = (tier: number) => '★'.repeat(tier + 1)
    const cards = CLUB_IDS.map(id => {
      const c = CLUBS[id]
      const k = KITS[c.kit]
      const need = CLUB_NEEDS[c.tier]
      const here = id === d.club
      const ok = canJoin(id, div, d.ratings)
      const offer = ok && !here && d.offered.includes(id)
      const bonus = d.joinedClubs.includes(id) ? 0 : SIGNING_BONUS[c.tier]
      const needs = [need.division > 0 ? this.t('transfers.needDivision', { div: this.t(`division.${need.division}`) }) : '', need.form > 0 ? this.t('transfers.needForm', { n: need.form }) : ''].filter(Boolean).join(' · ')
      return `<button class="club ${here ? 'is-here' : ''} ${ok ? '' : 'is-locked'} ${offer ? 'is-offer' : ''}" data-nav ${here ? 'disabled' : ''} data-club="${id}">
        <span class="crest" style="--k:${k.shirt};--t:${k.trim}">${esc(this.t(clubKey(id, 'short')).slice(0, 1))}</span>
        <span class="club-text"><b>${esc(this.t(clubKey(id)))}</b><small class="lv-stars">${stars(c.tier)}</small>
          <small>${esc(this.t('transfers.pay', { n: `×${CLUB_PAY[c.tier]}` }))}${bonus ? ` · ${esc(this.t('transfers.bonus'))} ${this.coinTag(bonus)}` : ''}</small>
          ${here ? `<em>${esc(this.t('transfers.current'))}</em>` : ok ? `<em>${esc(this.t(offer ? 'transfers.offer' : 'transfers.join'))}</em>` : `<small class="need">${ICON.lock} ${esc(needs)}</small>`}
        </span>
      </button>`
    }).join('')
    this.q('.transfers-body').innerHTML = `
      <h2>${esc(this.t('transfers.title'))}</h2>
      <p class="sub">${esc(this.t('transfers.subtitle'))}</p>
      <div class="career-stats transfer-stats">
        <span><b>${esc(this.clubName())}</b><small>${esc(this.t('transfers.club'))}</small></span>
        <span><b>${esc(this.t(`division.${div}`))}</b><small>${esc(this.t('career.division'))}</small></span>
        <span><b>${f ? f.toFixed(1) : '—'}</b><small>${esc(this.t('transfers.form', { n: d.ratings.length }))}</small></span>
      </div>
      <div class="clubs">${cards}</div>
      <div class="row"><button class="btn" data-nav data-act="back">${esc(this.t('back'))}</button></div>`
  }
  private renderRewards(): string {
    const s = this.summary
    if (!s || s.reward.lines.length === 0) return ''
    const lines = s.reward.lines.map(l => `<tr><td>${esc(this.t(`reward.${l.key}`, { n: l.n ?? 0 }))}</td><td>${this.coinTag(l.coins)}</td></tr>`).join('')
    const trophies = s.trophies.map(id => `<tr class="trophy-row"><td>🏆 ${esc(this.t(`trophy.${id}`))}</td><td>${this.coinTag(trophyCoins(id))}</td></tr>`).join('')
    const total = s.reward.coins + s.trophyCoins
    const p = divisionProgress(this.save.data.league)
    const promoted = s.divisionAfter > s.divisionBefore
    return `<div><h3 class="review-title">${esc(this.t('results.rewards'))}</h3>
      <table class="stats rewards">${lines}${trophies}
        <tr class="total"><td>${esc(this.t('results.coinsTotal'))}</td><td>${this.coinTag(total)}</td></tr>
        <tr><td>${esc(this.t('results.league'))}</td><td>+${s.reward.league} · ${esc(this.t(`division.${p.division}`))}</td></tr></table>
      <div class="progress"><i style="width:${Math.round(p.fraction * 100)}%"></i></div>
      ${promoted ? `<p class="note ok promoted">${esc(this.t('results.promoted', { div: this.t(`division.${s.divisionAfter}`) }))}</p>` : ''}</div>`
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
