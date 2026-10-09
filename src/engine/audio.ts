/**
 * Web Audio: two buses (music = crowd ambience, sfx) under a master gain. Every sound is
 * synthesized at runtime, so the game ships no audio files. Browsers only allow audio after a
 * user gesture, so `unlock()` is called from the first click/key and everything before is silent.
 */
export type Sfx =
  | 'ui' | 'kick' | 'trap' | 'shot' | 'goal' | 'conceded' | 'save' | 'correct' | 'wrong'
  | 'whistle' | 'whistleShort' | 'fulltime' | 'crowdOoh' | 'tick'

export class Audio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private music: GainNode | null = null
  private sfx: GainNode | null = null
  private crowdGain: GainNode | null = null
  private noise: AudioBuffer | null = null
  private volumes = { music: 0.6, sfx: 0.8, muted: false }
  private crowdLevel = 0.35

  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      this.ctx = new Ctor()
      this.master = this.ctx.createGain()
      this.music = this.ctx.createGain()
      this.sfx = this.ctx.createGain()
      this.music.connect(this.master)
      this.sfx.connect(this.master)
      this.master.connect(this.ctx.destination)
      this.noise = this.makeNoise(2)
      this.applyVolumes()
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  setVolumes(music: number, sfx: number, muted: boolean): void {
    this.volumes = { music, sfx, muted }
    this.applyVolumes()
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.master || !this.music || !this.sfx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.volumes.muted ? 0 : 1, t, 0.02)
    this.music.gain.setTargetAtTime(this.volumes.music, t, 0.05)
    this.sfx.gain.setTargetAtTime(this.volumes.sfx, t, 0.02)
  }

  /** Looping stadium crowd: band-passed noise with a slow swell. Safe to call repeatedly. */
  startMusic(): void {
    if (!this.ctx || !this.music || !this.noise || this.crowdGain) return
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 900
    band.Q.value = 0.6
    const low = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 2400
    this.crowdGain = ctx.createGain()
    this.crowdGain.gain.value = 0
    src.connect(band).connect(low).connect(this.crowdGain).connect(this.music)
    // Slow LFO so the crowd breathes instead of hissing.
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    lfo.frequency.value = 0.13
    lfoGain.gain.value = 0.06
    lfo.connect(lfoGain).connect(this.crowdGain.gain)
    lfo.start()
    src.start()
    this.crowd(this.crowdLevel)
  }

  /** Set the crowd's base loudness (0..1). Swells (goals, chances) are added on top by `play`. */
  crowd(level: number): void {
    this.crowdLevel = level
    if (!this.ctx || !this.crowdGain) return
    this.crowdGain.gain.setTargetAtTime(0.12 + level * 0.28, this.ctx.currentTime, 0.6)
  }

  private swell(peak: number, hold: number): void {
    if (!this.ctx || !this.crowdGain) return
    const g = this.crowdGain.gain
    const t = this.ctx.currentTime
    g.cancelScheduledValues(t)
    g.setTargetAtTime(0.12 + peak * 0.6, t, 0.08)
    g.setTargetAtTime(0.12 + this.crowdLevel * 0.28, t + hold, 0.9)
  }

  play(name: Sfx): void {
    if (!this.ctx || !this.sfx || this.volumes.muted) return
    const t = this.ctx.currentTime
    switch (name) {
      case 'ui': return this.tone(t, 660, 0.05, 'triangle', 0.18, 880)
      case 'tick': return this.tone(t, 1250, 0.035, 'square', 0.07)
      case 'kick': return this.thump(t, 150, 0.12, 0.7)
      case 'trap': return this.thump(t, 110, 0.08, 0.35)
      case 'shot': this.thump(t, 190, 0.16, 1); return this.burst(t, 0.12, 2400, 0.25)
      case 'correct':
        this.tone(t, 523, 0.09, 'triangle', 0.22)
        this.tone(t + 0.08, 659, 0.09, 'triangle', 0.22)
        return this.tone(t + 0.16, 784, 0.16, 'triangle', 0.24)
      case 'wrong':
        this.tone(t, 220, 0.16, 'sawtooth', 0.12, 160)
        return this.tone(t + 0.14, 165, 0.24, 'sawtooth', 0.12, 110)
      case 'whistle': return this.whistle(t, 0.55)
      case 'whistleShort': return this.whistle(t, 0.22)
      case 'fulltime':
        this.whistle(t, 0.3)
        this.whistle(t + 0.42, 0.3)
        this.whistle(t + 0.84, 0.75)
        return this.swell(0.8, 2.5)
      case 'goal':
        this.swell(1, 3.2)
        this.burst(t, 1.8, 1100, 0.35)
        ;[523, 659, 784, 1047].forEach((f, i) => this.tone(t + i * 0.09, f, 0.22, 'square', 0.09))
        return
      case 'save':
        this.swell(0.7, 1.6)
        this.thump(t, 90, 0.14, 0.6)
        return this.burst(t, 0.9, 1000, 0.22)
      case 'conceded':
        this.swell(0.45, 1.2)
        return this.tone(t, 330, 0.5, 'triangle', 0.14, 196)
      case 'crowdOoh':
        this.swell(0.6, 0.9)
        return this.burst(t, 0.8, 520, 0.22)
    }
  }

  // ─── synth helpers ────────────────────────────────────────────────────
  private tone(t: number, freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g).connect(this.sfx!)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  /** Foot on ball: a fast pitch-dropping sine plus a click of noise. */
  private thump(t: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.frequency.setValueAtTime(freq, t)
    osc.frequency.exponentialRampToValueAtTime(freq * 0.35, t + dur)
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g).connect(this.sfx!)
    osc.start(t)
    osc.stop(t + dur + 0.02)
    this.burst(t, 0.03, 3000, vol * 0.3)
  }

  /** Filtered noise burst (crowd roar, net, swish). */
  private burst(t: number, dur: number, freq: number, vol: number): void {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = 0.8
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.08, dur * 0.3))
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.sfx!)
    src.start(t, Math.random() * 1)
    src.stop(t + dur + 0.05)
  }

  /** Referee's pea whistle: a high square wave with fast vibrato. */
  private whistle(t: number, dur: number): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const vib = ctx.createOscillator()
    const vibGain = ctx.createGain()
    const g = ctx.createGain()
    const f = ctx.createBiquadFilter()
    osc.type = 'square'
    osc.frequency.value = 2900
    vib.frequency.value = 38
    vibGain.gain.value = 140
    vib.connect(vibGain).connect(osc.frequency)
    f.type = 'bandpass'
    f.frequency.value = 3000
    f.Q.value = 2
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02)
    g.gain.setValueAtTime(0.16, t + dur - 0.05)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(f).connect(g).connect(this.sfx!)
    osc.start(t)
    vib.start(t)
    osc.stop(t + dur + 0.02)
    vib.stop(t + dur + 0.02)
  }

  private makeNoise(seconds: number): AudioBuffer {
    const ctx = this.ctx!
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
    const data = buf.getChannelData(0)
    // Pink-ish noise (Paul Kellet's economy filter) sounds far more like a crowd than white noise.
    let b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < data.length; i += 1) {
      const w = Math.random() * 2 - 1
      b0 = 0.99765 * b0 + w * 0.099046
      b1 = 0.963 * b1 + w * 0.2965164
      b2 = 0.57 * b2 + w * 1.0526913
      data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2
    }
    return buf
  }
}
