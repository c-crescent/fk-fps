import song from '../assets/music/song.json'
import { isBoss } from '../content/rooms'

/** What the music follows: cards and breaks, a wave in three steps, and a boss in two. */
export type Moment = 'pick' | 'wave' | 'mid' | 'end' | 'boss' | 'last'
type Layer = 'cards' | 'start' | 'more' | 'full' | 'boss' | 'last'
const LAYERS: readonly Layer[] = ['cards', 'start', 'more', 'full', 'boss', 'last']
/** How loud each layer is at each moment. */
const MIX: Record<Moment, Partial<Record<Layer, number>>> = song.mix
/** Share of a wave's machines still to destroy at which the next step starts. */
const MID_AT = 0.65, END_AT = 0.3

export interface Scene {
  deadFor: number
  wonFor: number
  fight: { wave: number; remaining: number; bosses: readonly { charged: boolean }[] } | null
}
/** Decides which moment of the song a fight is in. Within a wave it only ever builds up. */
export class Director {
  private fight: Scene['fight'] = null
  private wave = 0
  private most = 0
  private step = 0

  /** null: no music. */
  at({ fight, deadFor, wonFor }: Scene): Moment | null {
    if (!fight || deadFor >= 0) return null
    if (fight !== this.fight || fight.wave !== this.wave) { this.fight = fight; this.wave = fight.wave; this.most = this.step = 0 }
    if (wonFor >= 0) return 'pick'
    if (fight.bosses.length) {
      // The moment the Kestrel supercharges or the Adder splits
      if (fight.bosses.some((b) => b.charged)) this.step = 1
      return this.step ? 'last' : 'boss'
    }
    const left = fight.remaining
    if (!left || isBoss(fight.wave)) return 'pick'
    this.most = Math.max(this.most, left)
    this.step = Math.max(this.step, left <= this.most * END_AT ? 2 : left <= this.most * MID_AT ? 1 : 0)
    return (['wave', 'mid', 'end'] as const)[this.step]!
  }
}

const FILES = import.meta.glob<string>('../assets/music/*.mp3', { query: '?inline', import: 'default', eager: true })
/** The loop starts this far into each file, see SOURCES.md there. */
const LEAD = 0.2, LOOP = song.samples / 44100
export const BAR = LOOP / song.bars

interface Playing { from: number; out: GainNode; gains: Record<Layer, GainNode>; sources: AudioBufferSourceNode[] }

/** Plays the song: six layers that loop together, mixed by moment. Changes wait for the next bar. */
export class Music {
  /** What plays now, or from the next bar on. */
  moment: Moment | null = null
  private playing: Playing | null = null
  private layers?: Record<Layer, AudioBuffer>
  private readonly volume: GainNode
  private readonly room: GainNode
  private held = 1

  constructor(private readonly ctx: AudioContext, out: AudioNode, volume: number) {
    this.volume = ctx.createGain(); this.room = ctx.createGain()
    this.room.connect(this.volume).connect(out)
    this.volume.gain.value = Music.gain(volume)
    // Until the layers are decoded, a fight has no music; then it starts where the fight is
    void Promise.all(LAYERS.map((l) => ctx.decodeAudioData(bytes(FILES[`../assets/music/${l}.mp3`]!)))).then((all) => {
      this.layers = Object.fromEntries(LAYERS.map((l, i) => [l, all[i]])) as Record<Layer, AudioBuffer>
    }).catch((e: unknown) => console.warn('No music:', e))
  }
  /** 0.7 is the level at which the song was mixed; the default of 0.5 keeps it under the guns. */
  private static gain(v: number): number { return (v / 0.7) ** 1.6 }
  setVolume(v: number): void { this.volume.gain.setTargetAtTime(Music.gain(v), this.ctx.currentTime, 0.02) }

  /** Call every frame. level: 1 in a fight, lower while it is paused, 0 when nobody can hear it. */
  update(moment: Moment | null, level: number): void {
    if (!this.layers || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    if (level !== this.held) { this.held = level; this.room.gain.cancelScheduledValues(now); this.room.gain.setTargetAtTime(level, now, 0.08) }
    if (moment === this.moment) return
    const was = this.moment, old = this.playing
    this.moment = moment
    if (!moment) { if (old) this.drop(old, now, 0.25); this.playing = null; return }
    const at = old ? old.from + Math.max(0, Math.ceil((now + 0.04 - old.from) / BAR)) * BAR : now + 0.05
    // A wave, a boss and a break each start from the first bar; the steps inside them go on
    const goesOn = old && ((was === 'wave' || was === 'mid') && (moment === 'mid' || moment === 'end') || was === 'boss' && moment === 'last')
    if (goesOn) {
      for (const l of LAYERS) { const g = old.gains[l].gain, v = MIX[moment][l] ?? 0; g.cancelScheduledValues(now); g.setTargetAtTime(v, at, v ? 0.02 : 0.12) }
      return
    }
    this.playing = this.launch(moment, at)
    if (old) this.drop(old, at, moment === 'pick' ? 0.35 : 0.05)
  }

  private launch(moment: Moment, from: number): Playing {
    const { ctx } = this, out = ctx.createGain(), sources: AudioBufferSourceNode[] = []
    out.connect(this.room)
    const gains = Object.fromEntries(LAYERS.map((l) => {
      const src = ctx.createBufferSource(), g = ctx.createGain()
      src.buffer = this.layers![l]; src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + LOOP
      g.gain.value = MIX[moment][l] ?? 0
      src.connect(g).connect(out); src.start(from, LEAD); sources.push(src)
      return [l, g]
    })) as Record<Layer, GainNode>
    return { from, out, gains, sources }
  }
  private drop(p: Playing, at: number, fade: number): void {
    p.out.gain.setTargetAtTime(0, at, fade)
    for (const s of p.sources) s.stop(at + fade * 7)
    p.sources[0]!.onended = () => p.out.disconnect()
  }
}

const bytes = (url: string): ArrayBuffer => {
  const raw = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out.buffer
}
