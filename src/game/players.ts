import * as THREE from 'three'
import { KITS, type Kit } from './kits'
/**
 * Procedural low-poly footballers with a code-driven run cycle, kick, keeper dive and
 * celebration. Simulation moves `pos` toward `target`; `animate()` turns that motion into limbs.
 */
export const PLAYER_SCALE = 1.45
export type Team = 'us' | 'them'
const geo = {
  leg: new THREE.CapsuleGeometry(0.1, 0.58, 4, 8).translate(0, -0.39, 0),
  shoe: new THREE.BoxGeometry(0.15, 0.1, 0.28).translate(0, -0.78, 0.05),
  shorts: new THREE.BoxGeometry(0.44, 0.26, 0.26),
  torso: new THREE.CapsuleGeometry(0.21, 0.34, 4, 10),
  arm: new THREE.CapsuleGeometry(0.065, 0.42, 4, 6).translate(0, -0.27, 0),
  sleeve: new THREE.CylinderGeometry(0.09, 0.085, 0.16, 8).translate(0, -0.06, 0),
  head: new THREE.SphereGeometry(0.155, 14, 10),
  hair: new THREE.SphereGeometry(0.165, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
  number: new THREE.PlaneGeometry(0.26, 0.26),
  shadow: new THREE.CircleGeometry(0.42, 20),
}
const SKIN = ['#f1c7a3', '#d9a57c', '#a8714d', '#7a4b2f', '#f6d5b8']
const HAIR = ['#2b1d14', '#5a3a1e', '#111111', '#c8913f', '#7a2e12']
const matCache = new Map<string, THREE.MeshStandardMaterial>()
const mat = (color: string, rough = 0.75) => {
  const key = `${color}/${rough}`
  let m = matCache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough })
    matCache.set(key, m)
  }
  return m
}
const numberTex = new Map<string, THREE.Texture>()
function numberTexture(n: number, color: string): THREE.Texture {
  const key = `${n}/${color}`
  let t = numberTex.get(key)
  if (!t) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    g.font = "800 46px 'Nunito Variable', system-ui, sans-serif"
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = color
    g.fillText(String(n), 32, 36)
    t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    numberTex.set(key, t)
  }
  return t
}
export class Footballer {
  readonly root = new THREE.Group()
  readonly pos = new THREE.Vector3()
  readonly target = new THREE.Vector3()
  /** Overrides the default run speed while set (sprints, counter attacks). */
  speed = 0
  facing = 0
  /** Angle to face when standing still (toward the ball by default). */
  lookAt: THREE.Vector3 | null = null
  private readonly body = new THREE.Group()
  private readonly legL = new THREE.Group()
  private readonly legR = new THREE.Group()
  private readonly armL = new THREE.Group()
  private readonly armR = new THREE.Group()
  private readonly velocity = new THREE.Vector3()
  private phase = Math.random() * 10
  private kickT = 0
  private celebrateT = 0
  private dive = { t: 0, dir: 0 }
  /** Meshes recoloured by `paint()`, by kit role. */
  private readonly parts = { socks: [] as THREE.Mesh[], shorts: [] as THREE.Mesh[], shirt: [] as THREE.Mesh[], trim: [] as THREE.Mesh[] }
  private readonly num: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private kit: Kit
  constructor(readonly team: Team, public number: number, readonly keeper = false) {
    const colors = team === 'us' ? KITS.blue : KITS.red
    this.kit = colors
    const shirt = keeper ? colors.keeper : colors.shirt
    const skin = SKIN[number % SKIN.length]
    const hair = HAIR[(number * 7) % HAIR.length]
    const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, y = 0, x = 0, z = 0) => {
      const mesh = new THREE.Mesh(g, m)
      mesh.position.set(x, y, z)
      mesh.castShadow = true
      parent.add(mesh)
      return mesh
    }
    for (const [leg, x] of [[this.legL, -0.11], [this.legR, 0.11]] as const) {
      leg.position.set(x, 0.86, 0)
      this.parts.socks.push(add(leg, geo.leg, mat(colors.socks)))
      add(leg, geo.shoe, mat('#141414', 0.5))
      // Bare knee above the sock.
      const knee = add(leg, new THREE.CapsuleGeometry(0.095, 0.12, 3, 6), mat(skin))
      knee.position.y = -0.2
      this.body.add(leg)
    }
    const shorts = add(this.body, geo.shorts, mat(keeper ? '#1d1d1d' : colors.shorts), 0.95)
    if (!keeper) this.parts.shorts.push(shorts)
    const torso = add(this.body, geo.torso, mat(shirt, 0.6), 1.32)
    this.parts.shirt.push(torso)
    torso.scale.set(1.15, 1, 0.72)
    // Trim band across the chest.
    const band = add(this.body, new THREE.CylinderGeometry(0.245, 0.245, 0.07, 14), mat(keeper ? '#141414' : colors.trim, 0.6), 1.42)
    band.scale.set(1.0, 1, 0.68)
    if (!keeper) this.parts.trim.push(band)
    for (const [arm, x] of [[this.armL, -0.3], [this.armR, 0.3]] as const) {
      arm.position.set(x, 1.53, 0)
      const forearm = add(arm, geo.arm, mat(keeper ? shirt : skin))
      if (keeper) this.parts.shirt.push(forearm)
      this.parts.shirt.push(add(arm, geo.sleeve, mat(shirt, 0.6)))
      if (keeper) {
        const glove = add(arm, new THREE.SphereGeometry(0.085, 8, 6), mat('#ffffff', 0.5))
        glove.position.y = -0.55
      }
      this.body.add(arm)
    }
    add(this.body, geo.head, mat(skin, 0.6), 1.8)
    add(this.body, geo.hair, mat(hair, 0.9), 1.83)
    this.num = new THREE.Mesh(geo.number, new THREE.MeshBasicMaterial({ map: numberTexture(number, keeper ? '#141414' : colors.trim), transparent: true }))
    this.num.position.set(0, 1.36, -0.165)
    this.num.rotation.y = Math.PI
    this.body.add(this.num)
    const shadow = new THREE.Mesh(geo.shadow, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.02
    this.root.add(this.body, shadow)
    this.root.scale.setScalar(PLAYER_SCALE)
  }
  /** Dress the player in `kit` (keepers wear the kit's keeper colour) and optionally a new number. */
  paint(kit: Kit, number = this.number): void {
    this.kit = kit
    this.number = number
    const shirt = this.keeper ? kit.keeper : kit.shirt
    for (const m of this.parts.shirt) m.material = mat(shirt, 0.6)
    for (const m of this.parts.socks) m.material = mat(kit.socks)
    for (const m of this.parts.shorts) m.material = mat(kit.shorts)
    for (const m of this.parts.trim) m.material = mat(kit.trim, 0.6)
    this.num.material.map = numberTexture(number, this.keeper ? '#141414' : kit.trim)
    this.num.material.needsUpdate = true
  }
  get colors(): Kit {
    return this.kit
  }
  place(x: number, z: number): void {
    this.pos.set(x, 0, z)
    this.target.copy(this.pos)
    this.root.position.copy(this.pos)
  }
  /** Fixed-step movement toward `target`. */
  step(dt: number, runSpeed: number): void {
    const to = new THREE.Vector3().subVectors(this.target, this.pos)
    to.y = 0
    const d = to.length()
    const speed = this.speed || runSpeed
    if (d > 0.02) {
      const move = Math.min(d, speed * dt)
      to.multiplyScalar(move / d)
      this.pos.add(to)
      this.velocity.copy(to).divideScalar(dt)
    } else {
      this.velocity.multiplyScalar(0.8)
    }
  }
  get moving(): number {
    return this.velocity.length()
  }
  kick(): void {
    this.kickT = 1
  }
  celebrate(): void {
    this.celebrateT = 2.4
  }
  diveTo(dir: number): void {
    this.dive = { t: 1, dir: Math.sign(dir) || 1 }
  }
  /** Turn the latest simulated motion into a pose. */
  animate(dt: number): void {
    const speed = this.velocity.length()
    let wantFacing = this.facing
    if (speed > 0.6) wantFacing = Math.atan2(this.velocity.x, this.velocity.z)
    else if (this.lookAt) wantFacing = Math.atan2(this.lookAt.x - this.pos.x, this.lookAt.z - this.pos.z)
    let delta = wantFacing - this.facing
    delta = Math.atan2(Math.sin(delta), Math.cos(delta))
    this.facing += delta * Math.min(1, dt * 10)
    const run = Math.min(1, speed / 7)
    this.phase += dt * (4 + speed * 1.15)
    const swing = Math.sin(this.phase) * 0.95 * run
    this.legL.rotation.x = swing
    this.legR.rotation.x = -swing
    this.armL.rotation.x = -swing * 0.8
    this.armR.rotation.x = swing * 0.8
    this.armL.rotation.z = -0.12
    this.armR.rotation.z = 0.12
    this.body.position.y = Math.abs(Math.sin(this.phase)) * 0.06 * run
    this.body.rotation.x = run * 0.18
    this.body.rotation.z = 0
    this.body.position.x = 0
    if (this.kickT > 0) {
      this.kickT = Math.max(0, this.kickT - dt * 3.2)
      const k = Math.sin((1 - this.kickT) * Math.PI)
      this.legR.rotation.x = -1.5 * k + 0.6 * (1 - k) * (this.kickT > 0.6 ? 1 : 0)
      this.armL.rotation.x = 0.9 * k
      this.body.rotation.x = -0.15 * k
    }
    if (this.celebrateT > 0) {
      this.celebrateT = Math.max(0, this.celebrateT - dt)
      const jump = Math.abs(Math.sin(this.celebrateT * 7)) * 0.35
      this.body.position.y = jump
      this.armL.rotation.z = -2.6
      this.armR.rotation.z = 2.6
      this.armL.rotation.x = 0
      this.armR.rotation.x = 0
    }
    if (this.dive.t > 0) {
      this.dive.t = Math.max(0, this.dive.t - dt * 1.1)
      const k = Math.sin(Math.min(1, (1 - this.dive.t) * 2.2) * Math.PI * 0.5)
      this.body.rotation.z = -this.dive.dir * 1.25 * k
      this.body.position.x = this.dive.dir * 0.9 * k
      this.body.position.y = 0.35 * k
      this.armL.rotation.z = -2.8 * k
      this.armR.rotation.z = 2.8 * k
    }
    this.root.position.copy(this.pos)
    this.root.rotation.y = this.facing
  }
  /** Spot in front of the player's feet where a dribbled ball sits. */
  feet(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.pos.x + Math.sin(this.facing) * 0.75, 0.3, this.pos.z + Math.cos(this.facing) * 0.75)
  }
  /** Approximate chest height in world space (for popups and labels). */
  chest(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.pos.x, 2.4 * PLAYER_SCALE, this.pos.z)
  }
}
export class Ball {
  readonly mesh: THREE.Mesh
  readonly shadow: THREE.Mesh
  readonly pos = new THREE.Vector3(0, 0.3, 0)
  private flight: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; height: number } | null = null
  private spin = 0
  private readonly canvas = ballCanvas()
  private readonly tex = new THREE.CanvasTexture(this.canvas)
  constructor() {
    this.tex.colorSpace = THREE.SRGBColorSpace
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.45 }))
    this.mesh.castShadow = true
    this.shadow = new THREE.Mesh(geo.shadow, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false }))
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.scale.setScalar(0.7)
  }
  get flying(): boolean {
    return this.flight !== null
  }
  /** Where a ball in flight will land (null when it is not flying). */
  get landing(): THREE.Vector3 | null {
    return this.flight?.to ?? null
  }
  /** Repaint the panels for a ball design from the shop. */
  paint(base: string, spots: string): void {
    ballCanvas(base, spots, this.canvas)
    this.tex.needsUpdate = true
  }
  /** Launch along an arc; resolves when it lands (driven by fixed steps). */
  launch(to: THREE.Vector3, speed: number, height: number): number {
    const from = this.pos.clone()
    const dur = Math.max(0.35, from.distanceTo(to) / speed)
    this.flight = { from, to: to.clone(), t: 0, dur, height }
    return dur
  }
  step(dt: number): void {
    const f = this.flight
    if (!f) return
    f.t = Math.min(f.dur, f.t + dt)
    const k = f.t / f.dur
    const prev = this.pos.clone()
    this.pos.lerpVectors(f.from, f.to, k)
    this.pos.y += Math.sin(Math.PI * k) * f.height
    this.spin += prev.distanceTo(this.pos) / 0.3
    if (f.t >= f.dur) this.flight = null
  }
  /** Follow a dribbling player's feet. */
  hold(at: THREE.Vector3, dt: number): void {
    const prev = this.pos.clone()
    this.pos.lerp(at, Math.min(1, dt * 14))
    this.spin += prev.distanceTo(this.pos) / 0.3
  }
  animate(): void {
    this.mesh.position.copy(this.pos)
    this.mesh.rotation.x = this.spin
    this.shadow.position.set(this.pos.x, 0.025, this.pos.z)
    const h = Math.max(0, this.pos.y - 0.3)
    this.shadow.scale.setScalar(0.7 + h * 0.08)
    ;(this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.32 - h * 0.04)
  }
}
function ballCanvas(base = '#ffffff', spotColor = '#16161c', c = document.createElement('canvas')): HTMLCanvasElement {
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, 256, 128)
  g.fillStyle = spotColor
  const spots = [[32, 24], [96, 24], [160, 24], [224, 24], [0, 64], [64, 64], [128, 64], [192, 64], [256, 64], [32, 104], [96, 104], [160, 104], [224, 104]]
  for (const [x, y] of spots) {
    g.beginPath()
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2
      g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13)
    }
    g.fill()
  }
  return c
}
/** Floating number label + ground ring that marks a pass option (or the ball holder). */
export class Marker {
  readonly group = new THREE.Group()
  private readonly ring: THREE.Mesh
  private readonly label: THREE.Sprite
  private time = Math.random() * 3
  constructor(text: string, color: string, private readonly pulse = true) {
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.25, 36), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.ring.position.y = 0.04
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = '#0b1530'
    g.beginPath()
    g.arc(64, 64, 54, 0, Math.PI * 2)
    g.fill()
    g.lineWidth = 10
    g.strokeStyle = color
    g.stroke()
    g.fillStyle = '#ffffff'
    g.font = '800 64px ManusCC0, system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 64, 70)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }))
    this.label.scale.setScalar(1.6)
    this.label.position.y = 2.25 * PLAYER_SCALE + 0.9
    this.label.renderOrder = 10
    this.label.visible = text !== ''
    this.group.add(this.ring, this.label)
    this.group.visible = false
  }
  update(dt: number, at: THREE.Vector3): void {
    this.time += dt
    this.group.position.set(at.x, 0, at.z)
    const s = this.pulse ? 1 + Math.sin(this.time * 5) * 0.1 : 1
    this.ring.scale.set(s, s, s)
    this.label.position.y = 2.25 * PLAYER_SCALE + 0.9 + Math.sin(this.time * 3) * 0.15
  }
}
/** Flat dashed arrow on the grass showing a pass lane. */
export class Lane {
  readonly mesh: THREE.Mesh
  private readonly tex: THREE.Texture
  constructor(color: string) {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 16
    const g = c.getContext('2d')!
    g.fillStyle = color
    g.beginPath()
    g.moveTo(8, 3)
    g.lineTo(36, 3)
    g.lineTo(50, 8)
    g.lineTo(36, 13)
    g.lineTo(8, 13)
    g.fill()
    this.tex = new THREE.CanvasTexture(c)
    this.tex.wrapS = THREE.RepeatWrapping
    this.tex.colorSpace = THREE.SRGBColorSpace
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.7), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }))
    this.mesh.visible = false
  }
  set(from: THREE.Vector3, to: THREE.Vector3): void {
    const dx = to.x - from.x
    const dz = to.z - from.z
    const len = Math.max(0.1, Math.hypot(dx, dz) - 2.4)
    this.mesh.scale.set(len, 1, 1)
    this.mesh.position.set((from.x + to.x) / 2, 0.06, (from.z + to.z) / 2)
    this.mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(-dz, dx))
    this.tex.repeat.set(len / 1.6, 1)
  }
  update(dt: number): void {
    this.tex.offset.x -= dt * 1.4
  }
}

/** Floating name above the star player, drawn in his team's colours. */
/** The offside line across the pitch, drawn like a TV graphic while the player picks a pass. */
export class OffsideLine {
  readonly mesh: THREE.Mesh
  constructor(width: number) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.22), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }))
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.visible = false
  }
  show(z: number): void {
    this.mesh.position.set(0, 0.05, z)
    this.mesh.visible = true
  }
}
/** A spinning gold coin over a team-mate: a correct pass to him collects it. */
export class Coin {
  readonly mesh: THREE.Mesh
  private time = 0
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 28), new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#8a5a00', emissiveIntensity: 0.6, metalness: 0.7, roughness: 0.3 }))
    // Stand the disc on its edge; spinning about world Y then shows both faces.
    this.mesh.rotation.z = Math.PI / 2
    this.mesh.visible = false
  }
  update(dt: number, at: THREE.Vector3): void {
    this.time += dt
    this.mesh.position.set(at.x, 2.25 * PLAYER_SCALE + 2.4 + Math.sin(this.time * 3) * 0.15, at.z)
    this.mesh.rotation.y = this.time * 3
  }
}
export class NameTag {
  readonly sprite: THREE.Sprite
  private readonly canvas = document.createElement('canvas')
  private readonly tex: THREE.CanvasTexture
  constructor() {
    this.canvas.width = 512
    this.canvas.height = 112
    this.tex = new THREE.CanvasTexture(this.canvas)
    this.tex.colorSpace = THREE.SRGBColorSpace
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, depthTest: false, transparent: true }))
    this.sprite.renderOrder = 10
  }
  set(name: string, kit: Kit, number: number): void {
    const g = this.canvas.getContext('2d')!
    const text = `${number} · ${name}`
    g.clearRect(0, 0, 512, 112)
    g.font = "800 58px 'Nunito Variable', system-ui, sans-serif"
    const w = Math.min(496, g.measureText(text).width + 56)
    const x = (512 - w) / 2
    g.fillStyle = 'rgba(11,21,48,0.55)'
    g.beginPath()
    g.roundRect(x, 18, w, 84, 42)
    g.fill()
    g.fillStyle = kit.shirt
    g.beginPath()
    g.roundRect(x, 10, w, 84, 42)
    g.fill()
    g.lineWidth = 6
    g.strokeStyle = kit.trim
    g.stroke()
    g.fillStyle = kit.ink
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 256, 55, 460)
    this.tex.needsUpdate = true
    this.sprite.scale.set(4.4, 4.4 * (112 / 512), 1)
  }
  update(at: THREE.Vector3): void {
    this.sprite.position.set(at.x, 2.25 * PLAYER_SCALE + 0.2, at.z)
  }
}
