import * as THREE from 'three'
import type { Audio } from '../engine/audio'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import { opponentKeeper } from './clubs'
import { CONFIG } from './config'
import { frameShot } from './framing'
import { Effects } from './fx'
import { generateProblem, timeLimit, type Level, type Problem, type Tier } from './math'
import { KITS, matchKits, squadNumbers, type Kit, type KitId } from './kits'
import { Ball, Coin, Footballer, Lane, Marker, NameTag, OffsideLine } from './players'
import { Pitch } from './pitch'
import { coachAnswer, createCoach, shiftBonus, type Coach } from './coach'
import { advance, answer, createMatch, finish, goalAgainst, goalFor, isFullTime, offside, pickCoins, recordMistake, save, tickReal, type MatchState } from './rules'
import { BALLS, type BallId } from './shop'
import { FIELD_PLAYERS, PITCH, planAttack, restartPoint, type AttackPlan, type PassOption, type ShotOption, type Vec2 } from './tactics'
import { tuning } from './tuning'
export type Mode = 'attract' | 'playing' | 'paused' | 'ended'
export type Stage = 'intro' | 'choose' | 'problem' | 'action' | 'over'
export type Hint = 'choose' | 'solve' | 'defend'
export type ActionKind = 'pass' | 'shot' | 'defense'
export type Context = { kind: 'pass'; option: PassOption } | { kind: 'shot'; shot: ShotOption } | { kind: 'defense'; tier: Tier }
/** `coin`: a coin waits over the receiver. Offside is not shown here; the player reads the line on the pitch. */
export type Choice = { kind: 'pass'; index: number; pass: PassOption; coin: boolean } | { kind: 'shot'; shot: ShotOption }
export type Banner = 'kickoff' | 'goal' | 'conceded' | 'save' | 'saved' | 'miss' | 'intercept' | 'counter' | 'fulltime' | 'theirKickoff' | 'offside'
export type GameHooks = {
  /** A new attack is ready: show the action cards. */
  choose(choices: Choice[]): void
  /** A math problem for the selected action. */
  problem(problem: Problem, context: Context, limit: number): void
  /** The answer was judged (also on timeout). */
  feedback(correct: boolean, problem: Problem, points: number, timeout: boolean): void
  /** `scorer` is the star player's name when he scored. */
  banner(kind: Banner, scorer?: string): void
  /** Hide action cards and problem board while the scene plays out. */
  busy(): void
  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'hurt'): void
  hint(hint: Hint | null): void
  tutorialDone(): void
  /** The coach moved difficulty up (+1) or down (-1). */
  coach(change: 1 | -1, shift: number): void
  /** Coins picked up on the pitch, at a screen position. */
  coins(amount: number, at: { x: number; y: number }): void
  /** Whether the offside line is on screen while the player chooses. */
  offsideLine(on: boolean): void
  end(match: MatchState): void
}
type Step = { dur: number; start?(): void; update?(k: number): void; end?(): void }
type Command = { type: 'pass'; index: number } | { type: 'shot' } | { type: 'answer'; value: number } | { type: 'time'; seconds: number }
const v3 = (p: Vec2, y = 0) => new THREE.Vector3(p.x, y, p.z)
/**
 * One match: owns the stadium, both teams, the ball, the broadcast camera and the match rules.
 * The UI sends commands (choose a pass/shot, answer); fixed steps process them and run the
 * scripted action timeline. `main.ts` drives it from the fixed-step loop.
 */
export class Game {
  mode: Mode = 'attract'
  stage: Stage = 'intro'
  match: MatchState = createMatch('easy')
  reducedMotion = false
  problem: Problem | null = null
  context: Context | null = null
  timeLeft = 0
  limit = 0
  relaxed = false
  coach: Coach = createCoach()
  /** Recently shown problem texts, so the same sum does not come up twice in a row. */
  private recent: string[] = []
  readonly camera: THREE.PerspectiveCamera
  private readonly pitch: Pitch
  private readonly us: Footballer[] = []
  private readonly them: Footballer[] = []
  private readonly usKeeper = new Footballer('us', 1, true)
  private readonly themKeeper = new Footballer('them', 1, true)
  private readonly ball = new Ball()
  private owner: Footballer | null = null
  private plan: AttackPlan | null = null
  /** From planning an attack until the player's choice is played: portrait screens frame all its targets. */
  private framing = false
  /** Our footballer at each plan slot (slot 0 = ball holder). */
  private slots: Footballer[] = []
  private rivalSlots: Footballer[] = []
  private readonly markers: Marker[] = [new Marker('1', '#4ade80'), new Marker('2', '#ffd166'), new Marker('3', '#ff6b6b')]
  private readonly holderMarker = new Marker('', '#ffffff', false)
  private readonly lanes: Lane[] = [new Lane('#4ade80'), new Lane('#ffd166'), new Lane('#ff6b6b')]
  private readonly fx = new Effects()
  private readonly offsideLine = new OffsideLine(PITCH.halfWidth * 2)
  private readonly coin = new Coin()
  /** Index of the pass with a coin over its receiver, or -1. */
  private coinPass = -1
  private timeline: Step[] = []
  private stepT = 0
  private stepStarted = false
  private commands: Command[] = []
  private time = 0
  private readonly focus = new THREE.Vector3()
  private readonly camPos = new THREE.Vector3(-30, 20, -10)
  private readonly camLook = new THREE.Vector3()
  private shake = 0
  private tutorial = false
  private random: () => number = Math.random
  /** The player's own footballer: wears his name and number, takes kick-offs, leads the line. */
  private star!: Footballer
  private starName = ''
  private readonly nameTag = new NameTag()
  private kits: { us: Kit; them: Kit } = { us: KITS.blue, them: KITS.red }
  constructor(
    private readonly renderer: Renderer,
    private readonly audio: Audio,
    private readonly hooks: GameHooks,
  ) {
    this.pitch = new Pitch(renderer.shadowMapSize)
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 16 / 9, 0.5, 600)
    const scene = this.pitch.scene
    for (let i = 0; i < FIELD_PLAYERS; i += 1) {
      this.us.push(new Footballer('us', [7, 10, 9, 11, 8, 4][i]))
      this.them.push(new Footballer('them', [6, 5, 8, 3, 10, 2][i]))
    }
    for (const p of [...this.us, ...this.them, this.usKeeper, this.themKeeper]) {
      scene.add(p.root)
      p.lookAt = this.ball.pos
    }
    this.star = this.us[0]
    scene.add(this.ball.mesh, this.ball.shadow, this.fx.mesh, this.holderMarker.group, this.nameTag.sprite, this.offsideLine.mesh, this.coin.mesh)
    for (const m of this.markers) scene.add(m.group)
    for (const l of this.lanes) scene.add(l.mesh)
    this.lineUp()
  }
  // ─── lifecycle ─────────────────────────────────────────────────────────
  start(level: Level, relaxed: boolean, tutorial: boolean): void {
    tuning.activate('run')
    this.match = { ...createMatch(level), unranked: tuning.unranked }
    this.relaxed = relaxed
    this.tutorial = tutorial
    this.coach = createCoach()
    this.recent = []
    this.mode = 'playing'
    this.commands = []
    this.problem = null
    this.context = null
    this.fx.clear()
    this.lineUp()
    this.clearOptions()
    this.hooks.hint(null)
    this.kickoff('us')
  }
  pause(): void {
    if (this.mode === 'playing') this.mode = 'paused'
  }
  resume(): void {
    if (this.mode === 'paused') this.mode = 'playing'
  }
  toTitle(): void {
    this.mode = 'attract'
    this.timeline = []
    this.clearOptions()
    this.hooks.hint(null)
    this.lineUp()
  }
  setQuality(quality: Quality): void {
    this.renderer.applyQuality(quality)
    const size = this.renderer.shadowMapSize
    const shadow = this.pitch.sun.shadow
    shadow.map?.dispose()
    shadow.map = null
    shadow.mapSize.set(size, size)
    this.pitch.scene.traverse(obj => {
      const material = (obj as THREE.Mesh).material
      for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true
    })
  }
  /** Dress both teams (the opponent's club kit, or our kit's rival) and put the player's name and number on the star. */
  setTeam(kit: KitId, number: number, name: string, themKit: KitId = matchKits(kit).themId): void {
    const us = KITS[kit]
    const them = KITS[themKit]
    this.kits = { us, them }
    const numbers = squadNumbers(number)
    this.us.forEach((p, i) => p.paint(us, numbers[i]))
    this.usKeeper.paint(us)
    this.them.forEach(p => p.paint(them))
    this.themKeeper.paint({ ...them, keeper: opponentKeeper(kit, themKit) })
    this.pitch.setKits(us, them)
    this.starName = name
    this.nameTag.set(name, us, number)
  }
  setBall(id: BallId): void {
    this.ball.paint(BALLS[id].base, BALLS[id].spots)
  }
  // ─── commands from the UI ─────────────────────────────────────────────
  choosePass(index: number): void {
    this.commands.push({ type: 'pass', index })
  }
  chooseShot(): void {
    this.commands.push({ type: 'shot' })
  }
  submit(value: number): void {
    this.commands.push({ type: 'answer', value })
  }
  /** Extra-time power-up for the current problem. */
  addTime(seconds: number): void {
    this.commands.push({ type: 'time', seconds })
  }
  /** Screen-space pass targets so clicks on players in the scene can pick a pass. */
  optionAtScreen(x: number, y: number): number {
    if (this.stage !== 'choose' || !this.plan) return -1
    let best = -1
    let bestD = 70
    this.plan.passes.forEach((p, i) => {
      const s = this.project(v3(p.target, 1.6))
      const d = Math.hypot(s.x - x, s.y - y)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    return best
  }
  // ─── simulation ───────────────────────────────────────────────────────
  step(dt: number): void {
    const playing = this.mode === 'playing'
    const commands = this.commands
    this.commands = []
    if (playing) {
      this.match = tickReal(this.match, dt)
      this.match.unranked ||= tuning.unranked
      for (const c of commands) this.handle(c)
      if (this.stage === 'problem') {
        this.timeLeft = Math.max(0, this.timeLeft - dt)
        if (this.timeLeft <= 0 && this.problem) this.resolve(null)
      }
      this.runTimeline(dt)
    }
    const run = CONFIG.motion.runSpeed
    for (const p of [...this.us, ...this.them, this.usKeeper, this.themKeeper]) p.step(dt, run)
    this.ball.step(dt)
    if (this.owner && !this.ball.flying) this.ball.hold(this.owner.feet(), dt)
  }
  private handle(c: Command): void {
    if (c.type === 'answer') {
      if (this.stage === 'problem' && this.problem) this.resolve(c.value)
      return
    }
    if (c.type === 'time') {
      if (this.stage === 'problem' && this.problem) {
        this.timeLeft += c.seconds
        this.limit += c.seconds
      }
      return
    }
    if (this.stage !== 'choose' || !this.plan) return
    if (c.type === 'pass') {
      const option = this.plan.passes[c.index]
      if (option?.offside) this.playOffside(option)
      else if (option) this.ask({ kind: 'pass', option }, option.tier)
    } else if (this.plan.shot) {
      this.ask({ kind: 'shot', shot: this.plan.shot }, this.plan.shot.tier)
    }
  }
  private ask(context: Context, tier: Tier): void {
    tuning.activate('problem')
    this.context = context
    this.problem = generateProblem(this.match.level, tier, this.random, this.coach.shift, new Set(this.recent))
    this.recent = [this.problem.text, ...this.recent].slice(0, 12)
    this.limit = timeLimit(tier, CONFIG.problem, this.relaxed)
    this.timeLeft = this.limit
    this.stage = 'problem'
    this.clearOptions(context.kind === 'pass' ? context.option : null)
    this.pitch.showShotTarget(context.kind === 'shot')
    this.audio.play('ui')
    this.hooks.problem(this.problem, context, this.limit)
    if (this.tutorial) this.hooks.hint(context.kind === 'defense' ? 'defend' : 'solve')
  }
  private resolve(value: number | null): void {
    const problem = this.problem!
    const context = this.context!
    const correct = value !== null && value === problem.answer
    const used = this.limit - this.timeLeft
    const result = answer(this.match, correct, problem.tier, used, this.limit, CONFIG, shiftBonus(this.coach.shift))
    this.match = result.state
    if (!correct) this.match = recordMistake(this.match, { text: problem.text, ask: problem.ask, answer: problem.answer, given: value })
    const coached = coachAnswer(this.coach, correct, used / Math.max(0.001, this.limit))
    this.coach = coached.coach
    this.problem = null
    this.stage = 'action'
    this.framing = false
    this.pitch.showShotTarget(false)
    this.clearOptions()
    this.hooks.feedback(correct, problem, result.points, value === null)
    this.hooks.busy()
    this.audio.play(correct ? 'correct' : 'wrong')
    if (this.tutorial && context.kind !== 'pass') {
      // Tutorial ends after the first shot or defence.
      this.tutorial = false
      this.hooks.tutorialDone()
    }
    this.hooks.hint(null)
    if (coached.change !== 0) this.hooks.coach(coached.change, this.coach.shift)
    if (context.kind === 'pass') this.playPass(context.option, correct)
    else if (context.kind === 'shot') this.playShot(correct)
    else this.playDefense(correct)
  }
  // ─── scripted sequences ───────────────────────────────────────────────
  private playPass(option: PassOption, correct: boolean): void {
    this.match = advance(this.match, CONFIG.match.passMinutes)
    const passer = this.owner!
    const receiver = this.slots[option.receiver]
    const interceptor = this.rivalSlots[option.interceptor]
    const lofted = option.kind !== 'short'
    if (correct) {
      receiver.target.copy(v3(option.target))
      const coin = this.plan?.passes[this.coinPass] === option
      this.queue(
        { dur: 0.22, start: () => passer.kick() },
        {
          dur: 0.1, start: () => {
            this.owner = null
            this.audio.play('kick')
            const dur = this.ball.launch(receiver.feet().setY(0.3), CONFIG.motion.passSpeed, lofted ? 1.2 + option.tier : 0.15)
            this.timeline[0].dur = dur
          },
        },
        {
          dur: 0.15, start: () => {
            this.owner = receiver
            this.audio.play('trap')
            if (coin) this.collectCoin(receiver)
          },
        },
        { dur: 0, start: () => this.attack(receiver.pos.clone(), receiver) },
      )
    } else {
      const cut = v3(option.intercept)
      interceptor.target.copy(cut)
      interceptor.speed = 14
      this.queue(
        { dur: 0.22, start: () => passer.kick() },
        {
          dur: 0.1, start: () => {
            this.owner = null
            this.audio.play('kick')
            const dur = this.ball.launch(cut.clone().setY(0.3), CONFIG.motion.passSpeed * 0.9, lofted ? 0.8 + option.tier * 0.6 : 0.15)
            this.timeline[0].dur = dur
          },
        },
        {
          dur: 0.8, start: () => {
            this.owner = interceptor
            interceptor.speed = 0
            this.hooks.banner('intercept')
            this.audio.play('whistleShort')
            this.pitch.cheer(0.4)
          },
        },
        // A risky pass that goes wrong leaves the defence open: the counter is as hard as the pass.
        { dur: 0, start: () => this.counter(interceptor, option.tier) },
      )
    }
  }
  /** A pass to a player beyond the line: the flag goes up and they restart with a free kick. */
  private playOffside(option: PassOption): void {
    this.match = advance(this.match, CONFIG.match.passMinutes)
    this.stage = 'action'
    this.framing = false
    this.clearOptions()
    this.hooks.busy()
    this.hooks.hint(null)
    const passer = this.owner!
    const receiver = this.slots[option.receiver]
    this.queue(
      { dur: 0.22, start: () => passer.kick() },
      {
        dur: 0.1, start: () => {
          this.owner = null
          this.audio.play('kick')
          this.timeline[0].dur = this.ball.launch(receiver.feet().setY(0.3), CONFIG.motion.passSpeed, option.kind === 'short' ? 0.15 : 1.2 + option.tier)
        },
      },
      {
        dur: 1.6, start: () => {
          this.owner = receiver
          this.match = offside(this.match)
          this.offsideLine.show(this.plan?.offsideLine ?? option.target.z)
          this.hooks.banner('offside')
          this.audio.play('whistle')
          this.pitch.cheer(0.3)
        },
      },
      {
        dur: 0, start: () => {
          this.offsideLine.mesh.visible = false
          const taker = this.nearest(this.them, receiver.pos)
          taker.place(receiver.pos.x, receiver.pos.z + 1)
          this.ball.pos.copy(taker.feet())
          // A set free kick against a retreating defence: an easy defence problem.
          this.counter(taker, 1)
        },
      },
    )
  }
  private collectCoin(receiver: Footballer): void {
    const amount = CONFIG.rewards.pitchCoin
    this.match = pickCoins(this.match, amount)
    this.coin.mesh.visible = false
    this.coinPass = -1
    this.audio.play('correct')
    this.fx.burst(receiver.chest(), '#ffd23f', 24, 5)
    this.hooks.coins(amount, this.project(receiver.chest().setY(3.5)))
  }
  private playShot(correct: boolean): void {
    this.match = advance(this.match, CONFIG.match.shotMinutes)
    const shooter = this.owner!
    const gk = this.themKeeper
    const side = this.random() < 0.5 ? -1 : 1
    const goalLine = PITCH.halfLength
    if (correct) {
      const spot = new THREE.Vector3(side * (PITCH.goalHalfWidth - 0.7), 0.6 + this.random() * 1.4, goalLine + 1.2)
      this.queue(
        { dur: 0.25, start: () => shooter.kick() },
        {
          dur: 0.1, start: () => {
            this.owner = null
            this.audio.play('shot')
            const dur = this.ball.launch(spot, CONFIG.motion.shotSpeed, 0.6)
            this.timeline[0].dur = dur
            gk.diveTo(-side)
            gk.target.set(-side * 1.6, 0, gk.pos.z)
          },
        },
        {
          dur: 2.6, start: () => {
            this.match = goalFor(this.match)
            this.hooks.banner('goal', shooter === this.star ? this.starName : undefined)
            this.audio.play('goal')
            this.pitch.cheer(1)
            this.pitch.shakeNet(1)
            this.shake = 0.9
            this.fx.burst(spot.clone(), '#c6ff3d', 60, 9)
            this.fx.burst(spot.clone(), this.kits.us.shirt, 40, 7)
            for (const p of this.us) {
              p.celebrate()
              p.target.set(shooter.pos.x + (this.random() - 0.5) * 6, 0, shooter.pos.z - 2 - this.random() * 4)
            }
            shooter.target.set(shooter.pos.x * 0.6, 0, goalLine - 6)
          },
        },
        { dur: 0, start: () => this.kickoff('them') },
      )
    } else {
      const saved = this.random() < 0.55
      const spot = saved
        ? new THREE.Vector3(side * 1.6, 1.0, goalLine - 0.4)
        : new THREE.Vector3(side * (PITCH.goalHalfWidth + 1.6 + this.random() * 2), 1 + this.random() * 2.5, goalLine + 4)
      this.queue(
        { dur: 0.25, start: () => shooter.kick() },
        {
          dur: 0.1, start: () => {
            this.owner = null
            this.audio.play('shot')
            const dur = this.ball.launch(spot, CONFIG.motion.shotSpeed, saved ? 0.5 : 1.4)
            this.timeline[0].dur = dur
            if (saved) {
              gk.diveTo(side)
              gk.target.set(side * 1.6, 0, gk.pos.z)
            } else gk.diveTo(-side)
          },
        },
        {
          dur: 1.1, start: () => {
            this.hooks.banner(saved ? 'saved' : 'miss')
            this.pitch.cheer(0.5)
            this.audio.play('crowdOoh')
            if (saved) this.owner = gk
          },
        },
        {
          dur: 0, start: () => {
            // The keeper releases to a team-mate who launches the counter attack.
            const runner = this.nearest(this.them, new THREE.Vector3(0, 0, goalLine - 12))
            runner.place(runner.pos.x, runner.pos.z)
            this.ball.pos.copy(gk.feet())
            this.owner = runner
            this.ball.launch(runner.feet().setY(0.3), CONFIG.motion.passSpeed, 1.5)
            this.counter(runner, 2)
          },
        },
      )
    }
  }
  private playDefense(correct: boolean): void {
    this.match = advance(this.match, CONFIG.match.defenseMinutes)
    const shooter = this.owner!
    const gk = this.usKeeper
    const side = this.random() < 0.5 ? -1 : 1
    const goalLine = -PITCH.halfLength
    if (correct) {
      const spot = new THREE.Vector3(side * 1.7, 1.1, goalLine + 0.5)
      this.queue(
        { dur: 0.25, start: () => shooter.kick() },
        {
          dur: 0.1, start: () => {
            this.owner = null
            this.audio.play('shot')
            const dur = this.ball.launch(spot, CONFIG.motion.shotSpeed, 0.5)
            this.timeline[0].dur = dur
            gk.diveTo(-side)
            gk.target.set(side * 1.7, 0, gk.pos.z)
          },
        },
        {
          dur: 1.6, start: () => {
            this.owner = gk
            this.match = save(this.match)
            this.hooks.banner('save')
            this.audio.play('save')
            this.pitch.cheer(0.8)
            this.fx.burst(spot.clone(), '#c6ff3d', 36, 6)
          },
        },
        {
          dur: 0, start: () => {
            const start = restartPoint('save', this.random)
            const receiver = this.nearest(this.us, v3(start))
            receiver.target.copy(v3(start))
            this.attack(start, receiver, gk)
          },
        },
      )
    } else {
      const spot = new THREE.Vector3(side * (PITCH.goalHalfWidth - 0.7), 0.7 + this.random() * 1.2, goalLine - 1.2)
      this.queue(
        { dur: 0.25, start: () => shooter.kick() },
        {
          dur: 0.1, start: () => {
            this.owner = null
            this.audio.play('shot')
            const dur = this.ball.launch(spot, CONFIG.motion.shotSpeed, 0.6)
            this.timeline[0].dur = dur
            gk.diveTo(side)
            gk.target.set(-side * 1.4, 0, gk.pos.z)
          },
        },
        {
          dur: 2.2, start: () => {
            this.match = goalAgainst(this.match)
            this.hooks.banner('conceded')
            this.audio.play('conceded')
            this.pitch.shakeNet(-1)
            this.pitch.cheer(0.3)
            this.shake = 0.5
            this.fx.burst(spot.clone(), this.kits.them.shirt, 40, 7)
            for (const p of this.them) p.celebrate()
          },
        },
        { dur: 0, start: () => this.kickoff('us') },
      )
    }
  }
  /** Kick-off from the centre spot. Our kick-off starts an attack; theirs a counter attack. */
  private kickoff(team: 'us' | 'them'): void {
    if (this.fullTime()) return
    this.lineUp(team)
    const taker = team === 'us' ? this.star : this.them[0]
    this.owner = taker
    this.ball.pos.copy(taker.feet())
    this.stage = 'intro'
    this.framing = false
    this.hooks.busy()
    this.queue(
      { dur: 1.3, start: () => { this.hooks.banner(team === 'us' ? 'kickoff' : 'theirKickoff'); this.audio.play('whistle') } },
      // From their kick-off our defence is set, so the first chance is an easier one.
      { dur: 0, start: () => (team === 'us' ? this.attack(restartPoint('kickoff', this.random), taker) : this.counter(taker, 1)) },
    )
  }
  /** Plan a new attack around `holder` and wait for the player's choice. */
  private attack(at: Vec2 | THREE.Vector3, holder: Footballer, passFrom?: Footballer): void {
    if (this.fullTime()) return
    const plan = planAttack({ x: at.x, z: at.z }, this.random)
    this.plan = plan
    this.framing = true
    this.coinPass = plan.passes.length && this.random() < CONFIG.rewards.pitchCoinChance ? Math.floor(this.random() * plan.passes.length) : -1
    // The star runs onto the most forward pass, so he gets the scoring chances.
    const lead = plan.passes.length ? plan.passes.reduce((a, b) => (b.target.z > a.target.z ? b : a)).receiver : -1
    this.slots = this.assign(this.us, plan.mates, holder, holder !== this.star && lead > 0 ? { slot: lead, player: this.star } : undefined)
    this.rivalSlots = this.assign(this.them, plan.rivals)
    this.usKeeper.target.set(plan.mates[0].x * 0.08, 0, -PITCH.halfLength + 1.5)
    this.themKeeper.target.set(plan.mates[0].x * 0.12, 0, PITCH.halfLength - 1.2)
    this.stage = 'action'
    if (passFrom) {
      // Keeper distributes the ball to the defender first.
      this.queue({
        dur: 0.1, start: () => {
          passFrom.kick()
          this.owner = null
          this.audio.play('kick')
          this.timeline[0].dur = this.ball.launch(holder.target.clone().setY(0.3), CONFIG.motion.passSpeed, 2)
        },
      }, { dur: 0, start: () => (this.owner = holder) })
    }
    // Wait until everyone has reached the new shape (sprinting if needed), at most 2.4 s.
    let waited = 0
    this.queue({ dur: 2.4, update: () => {
      waited += 1
      const settled = [...this.slots, ...this.rivalSlots].every(p => p.pos.distanceTo(p.target) < 0.4)
      if (settled && waited > 30 && !this.ball.flying) this.timeline[0].dur = 0
    } }, {
      dur: 0, start: () => {
        this.stage = 'choose'
        this.showOptions()
        const choices: Choice[] = plan.passes.map((pass, index) => ({ kind: 'pass', index, pass, coin: index === this.coinPass }))
        if (plan.shot) choices.push({ kind: 'shot', shot: plan.shot })
        this.hooks.choose(choices)
        if (this.tutorial) this.hooks.hint('choose')
      },
    })
  }
  /** The opponents break toward our goal; the player must defend with a math problem. */
  private counter(carrier: Footballer, tier: Tier): void {
    if (this.fullTime()) return
    this.stage = 'action'
    this.framing = false
    this.plan = null
    this.clearOptions()
    this.hooks.busy()
    this.hooks.banner('counter')
    const end = new THREE.Vector3((this.random() - 0.5) * 16, 0, -PITCH.halfLength + 19)
    const dur = 2.6
    carrier.target.copy(end)
    carrier.speed = Math.max(9, carrier.pos.distanceTo(end) / dur)
    // Everyone streams back toward our goal.
    for (const p of this.them) if (p !== carrier) p.target.set(THREE.MathUtils.clamp(p.pos.x * 0.7 + (this.random() - 0.5) * 10, -26, 26), 0, end.z + 6 + this.random() * 18)
    for (const p of this.us) p.target.set(THREE.MathUtils.clamp(p.pos.x * 0.6, -24, 24), 0, -PITCH.halfLength + 8 + this.random() * 20)
    for (const p of [...this.us, ...this.them]) if (p !== carrier) p.speed = THREE.MathUtils.clamp(p.pos.distanceTo(p.target) / dur, CONFIG.motion.runSpeed, 16)
    this.usKeeper.target.set(end.x * 0.15, 0, -PITCH.halfLength + 2)
    this.queue(
      { dur, start: () => { this.owner = carrier } },
      {
        dur: 0, start: () => {
          carrier.speed = 0
          carrier.target.copy(carrier.pos)
          this.ask({ kind: 'defense', tier }, tier)
        },
      },
    )
  }
  private fullTime(): boolean {
    if (!isFullTime(this.match)) return false
    this.timeline = []
    this.stage = 'over'
    this.match = finish(this.match)
    this.mode = 'ended'
    this.clearOptions()
    this.hooks.busy()
    this.hooks.hint(null)
    this.hooks.banner('fulltime')
    this.audio.play('fulltime')
    if (this.match.outcome === 'win') {
      this.pitch.cheer(1)
      for (const p of this.us) p.celebrate()
    }
    this.hooks.end(this.match)
    return true
  }
  // ─── helpers ─────────────────────────────────────────────────────────
  private queue(...steps: Step[]): void {
    this.timeline.push(...steps)
  }
  private runTimeline(dt: number): void {
    let guard = 0
    while (this.timeline.length && guard++ < 16) {
      const s = this.timeline[0]
      if (!this.stepStarted) {
        this.stepStarted = true
        this.stepT = 0
        s.start?.()
        // start() may replace the timeline (full time) — re-read the head.
        if (this.timeline[0] !== s) {
          this.stepStarted = false
          continue
        }
      }
      if (s.dur > 0) {
        this.stepT += dt
        s.update?.(Math.min(1, this.stepT / s.dur))
        if (this.stepT < s.dur) return
      }
      s.end?.()
      this.timeline.shift()
      this.stepStarted = false
      dt = 0
    }
  }
  /** Assign footballers to plan slots: `first` takes slot 0, others by nearest distance. */
  private assign(team: Footballer[], spots: Vec2[], first?: Footballer, fixed?: { slot: number; player: Footballer }): Footballer[] {
    const free = team.filter(p => p !== first && p !== fixed?.player)
    const out: Footballer[] = []
    spots.forEach((spot, i) => {
      let p: Footballer
      if (i === 0 && first) p = first
      else if (fixed && i === fixed.slot) p = fixed.player
      else {
        const target = v3(spot)
        free.sort((a, b) => a.pos.distanceToSquared(target) - b.pos.distanceToSquared(target))
        p = free.shift()!
      }
      p.target.copy(v3(spot))
      // Sprint so the new shape forms in about a second.
      p.speed = Math.min(22, Math.max(CONFIG.motion.runSpeed, p.pos.distanceTo(p.target) / 1.1))
      out.push(p)
    })
    return out
  }
  private nearest(team: Footballer[], to: THREE.Vector3): Footballer {
    return [...team].sort((a, b) => a.pos.distanceToSquared(to) - b.pos.distanceToSquared(to))[0]
  }
  /** Starting formation (also the title-screen backdrop). */
  private lineUp(kickoff: 'us' | 'them' = 'us'): void {
    const ours: Vec2[] = [{ x: 0, z: -1 }, { x: -12, z: -6 }, { x: 12, z: -6 }, { x: -6, z: -18 }, { x: 6, z: -18 }, { x: 0, z: -30 }]
    const theirs: Vec2[] = [{ x: 0, z: 1 }, { x: -12, z: 6 }, { x: 12, z: 6 }, { x: -6, z: 18 }, { x: 6, z: 18 }, { x: 0, z: 30 }]
    if (kickoff === 'them') {
      ours[0] = { x: 0, z: -9.5 }
    } else theirs[0] = { x: 0, z: 9.5 }
    this.us.forEach((p, i) => { p.place(ours[i].x, ours[i].z); p.speed = 0 })
    this.them.forEach((p, i) => { p.place(theirs[i].x, theirs[i].z); p.speed = 0 })
    this.usKeeper.place(0, -PITCH.halfLength + 1.5)
    this.themKeeper.place(0, PITCH.halfLength - 1.2)
    this.owner = kickoff === 'us' ? this.us[0] : this.them[0]
    this.ball.pos.set(0, 0.3, 0)
    this.timeline = []
    this.stepStarted = false
  }
  private showOptions(): void {
    if (!this.plan) return
    const holder = this.slots[0]
    this.holderMarker.group.visible = true
    this.plan.passes.forEach((p, i) => {
      const m = this.markers[i]
      m.group.visible = true
      const lane = this.lanes[i]
      lane.mesh.visible = true
      lane.set(holder.pos, v3(p.target))
    })
    this.pitch.showShotTarget(!!this.plan.shot)
    // Offside only exists in the opponent half.
    const line = this.plan.offsideLine > 0
    if (line) this.offsideLine.show(this.plan.offsideLine)
    this.hooks.offsideLine(line)
    this.coin.mesh.visible = this.coinPass >= 0
  }
  /** Hide pass markers, keeping the chosen one (if any) visible during the problem. */
  private clearOptions(keep: PassOption | null = null): void {
    this.markers.forEach((m, i) => {
      const chosen = keep && this.plan?.passes[i] === keep
      m.group.visible = !!chosen
      this.lanes[i].mesh.visible = !!chosen
    })
    this.holderMarker.group.visible = !!keep
    if (!keep) this.pitch.showShotTarget(false)
    this.offsideLine.mesh.visible = false
    this.hooks.offsideLine(false)
    this.coin.mesh.visible = !!keep && this.plan?.passes[this.coinPass] === keep
  }
  // ─── rendering ───────────────────────────────────────────────────────
  render(_alpha: number, frameSeconds: number): void {
    this.time += frameSeconds
    for (const p of [...this.us, ...this.them, this.usKeeper, this.themKeeper]) p.animate(frameSeconds)
    this.ball.animate()
    if (this.plan) {
      this.plan.passes.forEach((p, i) => this.markers[i].update(frameSeconds, this.slots[p.receiver].pos))
      this.holderMarker.update(frameSeconds, this.slots[0].pos)
      const coinAt = this.plan.passes[this.coinPass]
      if (coinAt) this.coin.update(frameSeconds, this.slots[coinAt.receiver].pos)
    }
    for (const l of this.lanes) l.update(frameSeconds)
    this.nameTag.update(this.star.root.position)
    this.fx.update(frameSeconds)
    this.pitch.update(frameSeconds)
    this.updateCamera(frameSeconds)
    this.renderer.render(this.pitch.scene, this.camera)
  }
  private updateCamera(dt: number): void {
    const cam = this.camera
    if (cam.fov !== CONFIG.camera.fov) {
      cam.fov = CONFIG.camera.fov
      cam.updateProjectionMatrix()
    }
    if (this.mode === 'attract') {
      const t = this.time * 0.05 + 0.6
      cam.position.set(Math.sin(t) * 70, 26 + Math.sin(this.time * 0.2) * 3, Math.cos(t) * 70)
      cam.lookAt(0, 0, 0)
      this.camPos.copy(cam.position)
      this.camLook.set(0, 0, 0)
      return
    }
    // Broadcast camera: elevated on the near touchline, moving with the ball and its carrier.
    const t = this.cameraTarget()
    const live = this.mode === 'playing' || this.mode === 'ended'
    // Exponential smoothing, the same at any frame rate; fast enough to keep up with shots.
    this.focus.lerp(new THREE.Vector3(THREE.MathUtils.clamp(t.x, -PITCH.halfWidth + 4, PITCH.halfWidth - 4), 0, THREE.MathUtils.clamp(t.z, -PITCH.halfLength + 3, PITCH.halfLength - 3)), live ? 1 - Math.exp(-dt * 6) : 0)
    const d = CONFIG.camera.distance
    const wantPos = new THREE.Vector3(this.focus.x * 0.6 - d, CONFIG.camera.height, this.focus.z - d * 0.32)
    const wantLook = new THREE.Vector3(this.focus.x, 0, this.focus.z + 1)
    this.framePortrait(wantPos, wantLook)
    const k = live ? 1 - Math.exp(-dt * 5) : 0
    this.camPos.lerp(wantPos, k)
    this.camLook.lerp(wantLook, k)
    cam.position.copy(this.camPos)
    if (this.shake > 0 && !this.reducedMotion) {
      this.shake = Math.max(0, this.shake - dt * 1.4)
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.8
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.8
    }
    cam.lookAt(this.camLook)
  }
  /** A tall screen is too narrow for the normal shot, so step back until the holder and every receiver fit between the HUD and the cards. */
  private framePortrait(pos: THREE.Vector3, look: THREE.Vector3): void {
    const { clientWidth: w, clientHeight: h } = this.renderer.canvas
    if (!this.framing || !this.plan || w >= h) return
    const c = CONFIG.camera
    const tanY = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) / this.camera.zoom
    const side = 1 - (2 * c.portraitSide) / w
    const safe = { left: -side, right: side, bottom: -1 + (2 * c.portraitBottom) / h, top: 1 - (2 * c.portraitTop) / h }
    if (safe.top - safe.bottom < 0.2) return // too short to fit anything between the HUD and the cards
    const dir = new THREE.Vector3(c.distance, -c.height, c.distance * 0.32 + 1)
    const points = [this.plan.mates[0], ...this.plan.passes.map(p => p.target)].flatMap(p => [{ x: p.x, y: 0, z: p.z }, { x: p.x, y: c.targetHeight, z: p.z }])
    pos.copy(frameShot(points, dir, { tanX: (tanY * w) / h, tanY }, safe, dir.length()))
    look.copy(pos).add(dir)
  }
  /** What the camera follows: the ball in flight (leaning toward where it lands), otherwise its carrier. */
  private cameraTarget(): THREE.Vector3 {
    const ball = this.ball.pos
    const landing = this.ball.landing
    if (landing) return ball.clone().lerp(landing, 0.4)
    const at = (this.owner?.pos ?? ball).clone()
    // While the player picks a pass, look a little up-field so the targets stay in view.
    if (this.stage === 'choose' && this.plan) at.z += 6
    return at
  }
  project(world: THREE.Vector3): { x: number; y: number } {
    const v = world.clone().project(this.camera)
    const canvas = this.renderer.canvas
    return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight }
  }
  /** Seconds left on the current problem, as a 0..1 fraction (for the UI timer). */
  get timerFraction(): number {
    return this.limit > 0 ? this.timeLeft / this.limit : 0
  }
  /** Test hook: deterministic random source. */
  seed(fn: () => number): void {
    this.random = fn
  }
}
