import * as THREE from 'three'
import type { Quality } from './save'

const PRESETS: Record<Quality, { pixelRatio: number; shadows: boolean; shadowMap: number; antialias: boolean }> = {
  low: { pixelRatio: 0.75, shadows: false, shadowMap: 512, antialias: false },
  medium: { pixelRatio: 1.25, shadows: true, shadowMap: 1024, antialias: true },
  high: { pixelRatio: 2, shadows: true, shadowMap: 2048, antialias: true },
}

/** Guess a starting preset from the device: phones and low-core machines start lower. */
export function suggestQuality(): Quality {
  const cores = navigator.hardwareConcurrency ?? 4
  const coarse = matchMedia('(pointer: coarse)').matches
  const small = Math.min(screen.width, screen.height) < 700
  if (coarse && small) return cores >= 8 ? 'medium' : 'low'
  if (cores <= 4) return 'medium'
  return 'high'
}

/** WebGL renderer wrapper: sizing, quality presets and colour management. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer
  shadowMapSize: number
  private quality: Quality
  private width = 0
  private height = 0

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality
    // Antialiasing is a context-creation option; keep it on unless the device starts on Low.
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: PRESETS[quality].antialias, powerPreference: 'high-performance' })
    this.gl.outputColorSpace = THREE.SRGBColorSpace
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1.05
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.shadowMapSize = PRESETS[quality].shadowMap
    this.applyQuality(quality)
  }

  applyQuality(quality: Quality): void {
    this.quality = quality
    const p = PRESETS[quality]
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.pixelRatio))
    this.gl.shadowMap.enabled = p.shadows
    this.shadowMapSize = p.shadowMap
    this.width = 0 // force a resize on the next frame
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (w !== this.width || h !== this.height) {
      this.width = w
      this.height = h
      this.gl.setSize(w, h, false)
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.aspect = w / Math.max(1, h)
        // Portrait screens: widen the view so the play stays in frame.
        camera.zoom = camera.aspect < 1 ? Math.max(0.55, camera.aspect) : 1
        camera.updateProjectionMatrix()
      }
    }
    this.gl.render(scene, camera)
  }

  get currentQuality(): Quality {
    return this.quality
  }
}
