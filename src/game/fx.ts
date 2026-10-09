import * as THREE from 'three'

const MAX = 400
const GRAVITY = 14

type Particle = { pos: THREE.Vector3; vel: THREE.Vector3; life: number; max: number; spin: number; size: number }

/** Confetti bursts for goals and saves: one instanced mesh, fixed pool, no allocation per frame. */
export class Effects {
  readonly mesh: THREE.InstancedMesh
  private readonly parts: Particle[] = []
  private readonly dummy = new THREE.Object3D()
  private readonly color = new THREE.Color()
  private next = 0

  constructor() {
    const geo = new THREE.PlaneGeometry(0.22, 0.14)
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false })
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX)
    this.mesh.frustumCulled = false
    for (let i = 0; i < MAX; i += 1) {
      this.parts.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, max: 1, spin: 0, size: 1 })
      this.mesh.setColorAt(i, this.color.set('#ffffff'))
    }
    this.clear()
  }

  burst(at: THREE.Vector3, color: string, count: number, speed: number): void {
    const base = new THREE.Color(color)
    for (let n = 0; n < count; n += 1) {
      const i = this.next
      this.next = (this.next + 1) % MAX
      const p = this.parts[i]
      p.pos.copy(at)
      const a = Math.random() * Math.PI * 2
      const up = 0.4 + Math.random() * 0.9
      const s = speed * (0.4 + Math.random() * 0.6)
      p.vel.set(Math.cos(a) * s * 0.7, up * s, Math.sin(a) * s * 0.7)
      p.max = p.life = 1.2 + Math.random() * 1.2
      p.spin = (Math.random() - 0.5) * 18
      p.size = 0.7 + Math.random() * 0.8
      this.mesh.setColorAt(i, this.color.copy(base).offsetHSL((Math.random() - 0.5) * 0.06, 0, (Math.random() - 0.5) * 0.25))
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i += 1) {
      const p = this.parts[i]
      if (p.life <= 0) continue
      p.life -= dt
      p.vel.y -= GRAVITY * dt
      p.vel.multiplyScalar(1 - 1.6 * dt) // air drag makes confetti flutter down
      p.pos.addScaledVector(p.vel, dt)
      if (p.pos.y < 0.02) {
        p.pos.y = 0.02
        p.vel.set(0, 0, 0)
      }
      const fade = Math.min(1, p.life / 0.4)
      this.dummy.position.copy(p.pos)
      this.dummy.rotation.set(p.life * p.spin, p.life * p.spin * 0.7, 0)
      this.dummy.scale.setScalar(Math.max(0.0001, p.size * fade))
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  clear(): void {
    this.dummy.scale.setScalar(0.0001)
    this.dummy.updateMatrix()
    for (let i = 0; i < MAX; i += 1) {
      this.parts[i].life = 0
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
