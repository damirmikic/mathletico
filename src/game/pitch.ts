import * as THREE from 'three'
import { KITS, type Kit } from './kits'
import { PITCH } from './tactics'
/**
 * The stadium: striped grass with painted lines, two goals with nets, advertising boards, stands
 * full of an instanced crowd and four floodlight towers. Everything is procedural (canvas
 * textures + primitives), so the game ships no model files.
 */
const MARGIN_X = 8
const MARGIN_Z = 8
const GRASS_W = PITCH.halfWidth * 2 + MARGIN_X * 2
const GRASS_L = PITCH.halfLength * 2 + MARGIN_Z * 2
export class Pitch {
  readonly scene = new THREE.Scene()
  readonly sun: THREE.DirectionalLight
  /** Goal nets, indexed by the side they sit on (+1 = their goal, -1 = ours). */
  private readonly nets = new Map<1 | -1, THREE.Group>()
  private netShake = { side: 1 as 1 | -1, t: 0 }
  private readonly crowd: THREE.InstancedMesh
  private readonly seats: Array<{ x: number; y: number; z: number; phase: number; facing: number; rival: boolean; pick: number }> = []
  private excitement = 0
  private time = 0
  private readonly dummy = new THREE.Object3D()
  private readonly target: THREE.Mesh
  constructor(shadowMapSize: number) {
    this.scene.background = skyTexture()
    this.scene.fog = new THREE.Fog('#bfe2ff', 120, 260)
    const hemi = new THREE.HemisphereLight('#e8f4ff', '#2f6b2a', 1.15)
    this.scene.add(hemi)
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.3)
    this.sun.position.set(-40, 70, -25)
    this.sun.castShadow = true
    const s = this.sun.shadow
    s.mapSize.set(shadowMapSize, shadowMapSize)
    s.camera.left = -62
    s.camera.right = 62
    s.camera.top = 62
    s.camera.bottom = -62
    s.camera.near = 10
    s.camera.far = 180
    s.bias = -0.0004
    s.normalBias = 0.04
    this.scene.add(this.sun, this.sun.target)
    this.buildGround()
    this.buildGoal(1)
    this.buildGoal(-1)
    this.buildBoards()
    this.crowd = this.buildStands()
    this.buildFloodlights()
    // Pulsing target ring in the opponent goal mouth, shown while a shot is on offer.
    this.target = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.05, 40), new THREE.MeshBasicMaterial({ color: '#c6ff3d', transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false }))
    this.target.position.set(0, 1.25, PITCH.halfLength + 0.05)
    this.target.visible = false
    this.scene.add(this.target)
  }
  /** Dress the crowd in both teams' colours. */
  setKits(us: Kit, them: Kit): void {
    this.paintCrowd(this.crowd, us, them)
  }
  private paintCrowd(mesh: THREE.InstancedMesh, us: Kit, them: Kit): void {
    const home = [us.shirt, us.shirt, us.shirt, us.trim, '#ffffff', us.shorts, '#ffd166', '#13254f', them.shirt, '#f4a6b0']
    const away = [them.shirt, them.shirt, them.trim]
    const c = new THREE.Color()
    this.seats.forEach((seat, i) => {
      const palette = seat.rival ? away : home
      mesh.setColorAt(i, c.set(palette[Math.floor(seat.pick * palette.length)]))
    })
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  showShotTarget(on: boolean): void {
    this.target.visible = on
  }
  /** Make the crowd jump (1 = goal celebration); decays over a few seconds. */
  cheer(amount: number): void {
    this.excitement = Math.max(this.excitement, amount)
  }
  shakeNet(side: 1 | -1): void {
    this.netShake = { side, t: 1 }
  }
  update(dt: number): void {
    this.time += dt
    this.excitement = Math.max(0.12, this.excitement - dt * 0.28)
    const ex = this.excitement
    for (let i = 0; i < this.seats.length; i += 1) {
      const seat = this.seats[i]
      const bounce = Math.max(0, Math.sin(this.time * (5 + ex * 6) + seat.phase)) * ex * 0.55
      this.dummy.position.set(seat.x, seat.y + bounce, seat.z)
      this.dummy.rotation.set(0, seat.facing, 0)
      this.dummy.scale.set(1, 1 + ex * 0.25 * Math.max(0, Math.sin(seat.phase * 3 + this.time * 4)), 1)
      this.dummy.updateMatrix()
      this.crowd.setMatrixAt(i, this.dummy.matrix)
    }
    this.crowd.instanceMatrix.needsUpdate = true
    if (this.netShake.t > 0) {
      this.netShake.t = Math.max(0, this.netShake.t - dt * 1.6)
      const net = this.nets.get(this.netShake.side)!
      const k = this.netShake.t
      net.scale.z = 1 + Math.sin(k * 26) * 0.35 * k
    }
    if (this.target.visible) {
      const p = 1 + Math.sin(this.time * 6) * 0.12
      this.target.scale.set(p, p, p)
      this.target.rotation.z += dt
    }
  }
  private buildGround(): void {
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(260, 300), new THREE.MeshStandardMaterial({ color: '#2a6b31', roughness: 1 }))
    outer.rotation.x = -Math.PI / 2
    outer.position.y = -0.02
    outer.receiveShadow = true
    this.scene.add(outer)
    const tex = new THREE.CanvasTexture(grassCanvas())
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(GRASS_W, GRASS_L), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }))
    grass.rotation.x = -Math.PI / 2
    grass.receiveShadow = true
    this.scene.add(grass)
  }
  private buildGoal(side: 1 | -1): void {
    const g = new THREE.Group()
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 })
    const w = PITCH.goalHalfWidth
    const h = PITCH.goalHeight
    const depth = 2.2
    const post = new THREE.CylinderGeometry(0.08, 0.08, h, 10)
    for (const x of [-w, w]) {
      const m = new THREE.Mesh(post, white)
      m.position.set(x, h / 2, 0)
      m.castShadow = true
      g.add(m)
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, w * 2 + 0.16, 10), white)
    bar.rotation.z = Math.PI / 2
    bar.position.set(0, h, 0)
    bar.castShadow = true
    g.add(bar)
    const net = new THREE.Group()
    const netTex = new THREE.CanvasTexture(netCanvas())
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping
    const netMat = (rx: number, ry: number) => {
      const t = netTex.clone()
      t.repeat.set(rx, ry)
      t.needsUpdate = true
      return new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 })
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h), netMat(w * 2 * 3, h * 3))
    back.position.set(0, h / 2, depth)
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, depth), netMat(w * 2 * 3, depth * 3))
    roof.rotation.x = Math.PI / 2
    roof.position.set(0, h, depth / 2)
    net.add(back, roof)
    for (const x of [-w, w]) {
      const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(depth, h), netMat(depth * 3, h * 3))
      sideNet.rotation.y = Math.PI / 2
      sideNet.position.set(x, h / 2, depth / 2)
      net.add(sideNet)
    }
    g.add(net)
    this.nets.set(side, net)
    g.position.z = side * PITCH.halfLength
    if (side < 0) g.rotation.y = Math.PI
    this.scene.add(g)
  }
  private buildBoards(): void {
    const tex = new THREE.CanvasTexture(boardCanvas())
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.RepeatWrapping
    const make = (length: number, x: number, z: number, rotY: number) => {
      const t = tex.clone()
      t.repeat.set(length / 16, 1)
      t.needsUpdate = true
      const mat = new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.6 })
      const m = new THREE.Mesh(new THREE.BoxGeometry(length, 1, 0.2), mat)
      m.position.set(x, 0.5, z)
      m.rotation.y = rotY
      m.castShadow = true
      this.scene.add(m)
    }
    const bx = PITCH.halfWidth + 4
    const bz = PITCH.halfLength + 4.5
    make(GRASS_L - 2, -bx, 0, Math.PI / 2)
    make(GRASS_L - 2, bx, 0, -Math.PI / 2)
    for (const s of [-1, 1]) {
      make(28, -22, s * bz, s > 0 ? Math.PI : 0)
      make(28, 22, s * bz, s > 0 ? Math.PI : 0)
    }
  }
  private buildStands(): THREE.InstancedMesh {
    const concrete = new THREE.MeshStandardMaterial({ color: '#d9dde6', roughness: 0.9 })
    const seatMats = [new THREE.MeshStandardMaterial({ color: '#1f5bff', roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: '#25306b', roughness: 0.7 })]
    const rows = 7
    const stepH = 1.1
    const stepD = 1.9
    const addStand = (length: number, cx: number, cz: number, facing: number, start: number) => {
      // facing: angle the crowd looks toward the pitch; outward direction is opposite.
      const ox = -Math.sin(facing)
      const oz = -Math.cos(facing)
      for (let r = 0; r < rows; r += 1) {
        const d = start + r * stepD
        const step = new THREE.Mesh(new THREE.BoxGeometry(length, stepH * (r + 1), stepD), r % 2 ? seatMats[1] : seatMats[0])
        step.position.set(cx + ox * d, (stepH * (r + 1)) / 2, cz + oz * d)
        step.rotation.y = facing
        step.receiveShadow = true
        this.scene.add(step)
        for (let a = -length / 2 + 0.6; a < length / 2 - 0.4; a += 0.95) {
          if (Math.random() < 0.12) continue
          const tx = Math.cos(facing)
          const tz = -Math.sin(facing)
          this.seats.push({ x: cx + ox * d + tx * a, y: stepH * (r + 1) + 0.38, z: cz + oz * d + tz * a, phase: Math.random() * Math.PI * 2, facing, rival: false, pick: Math.random() })
        }
      }
      const back = new THREE.Mesh(new THREE.BoxGeometry(length, stepH * rows + 4, 1), concrete)
      const d = start + rows * stepD + 0.4
      back.position.set(cx + ox * d, (stepH * rows + 4) / 2, cz + oz * d)
      back.rotation.y = facing
      this.scene.add(back)
    }
    const sideStart = GRASS_W / 2 + 2.5
    const endStart = GRASS_L / 2 + 2.5
    addStand(GRASS_L, -1, 0, Math.PI / 2, sideStart - 1)
    addStand(GRASS_L, 1, 0, -Math.PI / 2, sideStart - 1)
    addStand(GRASS_W, 0, 1, Math.PI, endStart - 1)
    addStand(GRASS_W, 0, -1, 0, endStart - 1)
    const geo = new THREE.BoxGeometry(0.55, 0.75, 0.4)
    geo.translate(0, 0, 0)
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 })
    const mesh = new THREE.InstancedMesh(geo, mat, this.seats.length)
    this.seats.forEach(seat => {
      // Our fans fill the near side; rivals cluster behind their goal.
      seat.rival = seat.z > GRASS_L / 2 && Math.random() < 0.7
    })
    this.paintCrowd(mesh, KITS.blue, KITS.red)
    mesh.castShadow = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.scene.add(mesh)
    return mesh
  }
  private buildFloodlights(): void {
    const pole = new THREE.MeshStandardMaterial({ color: '#8a93a6', roughness: 0.5, metalness: 0.4 })
    const lamp = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fffbe6', emissiveIntensity: 2.2, toneMapped: false })
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const g = new THREE.Group()
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.7, 34, 8), pole)
        p.position.y = 17
        const head = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 0.5), pole)
        head.position.y = 35
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.6), lamp)
        panel.position.set(0, 35, 0.27)
        g.add(p, head, panel)
        g.position.set(sx * (GRASS_W / 2 + 18), 0, sz * (GRASS_L / 2 + 16))
        g.lookAt(0, 0, 0)
        g.rotation.x = 0
        this.scene.add(g)
      }
    }
  }
}
function skyTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#3f8fe8')
  grad.addColorStop(0.55, '#9fd0ff')
  grad.addColorStop(1, '#e6f4ff')
  g.fillStyle = grad
  g.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
/** Mown stripes and regulation markings, drawn at ~19 px per metre. */
function grassCanvas(): HTMLCanvasElement {
  const s = 19
  const c = document.createElement('canvas')
  c.width = Math.round(GRASS_W * s)
  c.height = Math.round(GRASS_L * s)
  const g = c.getContext('2d')!
  const px = (x: number) => (x + GRASS_W / 2) * s
  const pz = (z: number) => (z + GRASS_L / 2) * s
  const stripe = 5
  for (let z = -GRASS_L / 2, i = 0; z < GRASS_L / 2; z += stripe, i += 1) {
    g.fillStyle = i % 2 ? '#3f9b3c' : '#4aae45'
    g.fillRect(0, pz(z), c.width, stripe * s + 1)
  }
  // Subtle noise so the grass does not look flat.
  for (let i = 0; i < 9000; i += 1) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,40,0,0.05)'
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2)
  }
  g.strokeStyle = 'rgba(255,255,255,0.92)'
  g.fillStyle = 'rgba(255,255,255,0.92)'
  g.lineWidth = 0.14 * s
  const L = PITCH.halfLength
  const W = PITCH.halfWidth
  g.strokeRect(px(-W), pz(-L), W * 2 * s, L * 2 * s)
  g.beginPath()
  g.moveTo(px(-W), pz(0))
  g.lineTo(px(W), pz(0))
  g.stroke()
  g.beginPath()
  g.arc(px(0), pz(0), 9.15 * s, 0, Math.PI * 2)
  g.stroke()
  const dot = (x: number, z: number, r = 0.3) => {
    g.beginPath()
    g.arc(px(x), pz(z), r * s, 0, Math.PI * 2)
    g.fill()
  }
  dot(0, 0)
  for (const side of [-1, 1]) {
    const line = side * L
    const into = -side
    // Penalty area, goal area, spot and arc.
    g.strokeRect(px(-20.16), pz(Math.min(line, line + into * 16.5)), 40.32 * s, 16.5 * s)
    g.strokeRect(px(-9.16), pz(Math.min(line, line + into * 5.5)), 18.32 * s, 5.5 * s)
    const spot = line + into * 11
    dot(0, spot)
    const angle = Math.acos(5.5 / 9.15)
    g.beginPath()
    if (side > 0) g.arc(px(0), pz(spot), 9.15 * s, Math.PI + Math.PI / 2 - angle, Math.PI + Math.PI / 2 + angle)
    else g.arc(px(0), pz(spot), 9.15 * s, Math.PI / 2 - angle, Math.PI / 2 + angle)
    g.stroke()
    for (const cx of [-W, W]) {
      g.beginPath()
      g.arc(px(cx), pz(line), 1 * s, 0, Math.PI * 2)
      g.stroke()
    }
  }
  return c
}
function netCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')!
  g.strokeStyle = 'rgba(255,255,255,0.9)'
  g.lineWidth = 2
  g.strokeRect(0, 0, 32, 32)
  return c
}
function boardCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = '#0d1f4d'
  g.fillRect(0, 0, 1024, 64)
  g.fillStyle = '#c6ff3d'
  g.fillRect(0, 0, 1024, 6)
  g.fillRect(0, 58, 1024, 6)
  g.font = "italic 800 40px 'Nunito Variable', system-ui, sans-serif"
  g.textBaseline = 'middle'
  g.fillStyle = '#ffffff'
  g.fillText('MATHLETICO', 30, 34)
  g.fillStyle = '#c6ff3d'
  g.fillText('+  −  ×  ÷', 330, 34)
  g.fillStyle = '#ff4d5e'
  g.fillRect(640, 6, 384, 52)
  g.fillStyle = '#ffffff'
  g.fillText('7 × 8 = 56', 700, 34)
  return c
}
