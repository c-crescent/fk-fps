type SoundName = 'shot' | 'hit' | 'weak' | 'kill' | 'wall' | 'dry' | 'reload' | 'reloaded' | 'jump' | 'dash' | 'land' | 'step'

const noise = () => Math.random() * 2 - 1
const TAU = Math.PI * 2

/** Every sound is generated in code: nothing to download or license. t is seconds, p is 0..1 through the sound. */
const RECIPES: Record<SoundName, [seconds: number, make: () => (t: number, p: number) => number]> = {
  shot: [0.22, () => { let lp = 0, ph = 0; return (t, p) => {
    lp += (noise() - lp) * (0.75 * (1 - p) ** 3 + 0.05)
    ph += (55 + 190 * Math.exp(-t * 45)) / 44100
    return Math.tanh((lp * 1.5 * Math.exp(-t * 24) + Math.sin(ph * TAU) * 1.2 * Math.exp(-t * 19)) * 1.5) * 0.7
  } }],
  hit: [0.06, () => (t) => (Math.sin(t * TAU * 1150) * 0.6 + noise() * 0.3) * Math.exp(-t * 70)],
  weak: [0.16, () => (t) => (Math.sin(t * TAU * 1760) + Math.sin(t * TAU * 2637) * 0.6) * 0.42 * Math.exp(-t * 28)],
  kill: [0.42, () => { let lp = 0; return (t, p) => {
    lp += (noise() - lp) * (0.4 * (1 - p) ** 2 + 0.02)
    return Math.tanh(lp * 2.4 * Math.exp(-t * 9) + Math.sin(TAU * (90 * t + 7 * (1 - Math.exp(-t * 22)))) * Math.exp(-t * 11)) * 0.7
  } }],
  wall: [0.07, () => (t) => noise() * 0.4 * Math.exp(-t * 75)],
  dry: [0.05, () => (t) => (noise() * 0.3 + Math.sin(t * TAU * 2100) * 0.3) * Math.exp(-t * 130)],
  reload: [0.12, () => (t) => noise() * 0.35 * (Math.exp(-t * 90) + (t > 0.06 ? Math.exp(-(t - 0.06) * 90) : 0))],
  reloaded: [0.1, () => (t) => (noise() * 0.45 + Math.sin(t * TAU * 420) * 0.5) * Math.exp(-t * 55)],
  jump: [0.12, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * 0.12; return lp * 1.1 * Math.sin(p * Math.PI) } }],
  dash: [0.28, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * (0.1 + 0.4 * (1 - p)); return lp * Math.sin(Math.PI * p ** 0.5) * 0.7 } }],
  land: [0.14, () => { let lp = 0; return (t) => { lp += (noise() - lp) * 0.1; return (lp + Math.sin(t * TAU * 75) * 0.6) * Math.exp(-t * 30) } }],
  step: [0.07, () => { let lp = 0; return (t) => { lp += (noise() - lp) * 0.16; return lp * 0.9 * Math.exp(-t * 48) } }],
}

export class Sound {
  private ctx?: AudioContext
  private master?: GainNode
  private readonly buffers = new Map<SoundName, AudioBuffer>()
  private volume = 0.6

  /** Browsers only allow sound after a click. */
  start(): void {
    try {
      if (!this.ctx) {
        const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' })
        const limiter = ctx.createDynamicsCompressor()
        this.master = ctx.createGain(); this.master.gain.value = this.volume
        this.master.connect(limiter).connect(ctx.destination)
        for (const [name, [seconds, make]] of Object.entries(RECIPES) as [SoundName, (typeof RECIPES)[SoundName]][]) {
          const buffer = ctx.createBuffer(1, Math.ceil(seconds * 44100), 44100)
          const data = buffer.getChannelData(0), fn = make()
          for (let i = 0; i < data.length; i++) data[i] = fn(i / 44100, i / data.length) * Math.min(1, (data.length - i) / 200)
          this.buffers.set(name, buffer)
        }
      }
      void this.ctx.resume()
    } catch { this.ctx = undefined }   // no sound device: play silently
  }
  setVolume(v: number): void { this.volume = v; if (this.master) this.master.gain.value = v }

  /** pan: -1 left to 1 right. */
  play(name: SoundName, gain = 1, pan = 0, wobble = 0.06): void {
    const { ctx, master } = this, buffer = this.buffers.get(name)
    if (!ctx || !master || !buffer || ctx.state !== 'running') return
    const src = ctx.createBufferSource(), g = ctx.createGain()
    src.buffer = buffer
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * wobble
    g.gain.value = gain
    src.connect(g)
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(master) } else g.connect(master)
    src.start()
  }
}
