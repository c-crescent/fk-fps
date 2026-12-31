import { pushes, type Gun } from '../render/grips'

const FILES = import.meta.glob<string>('../assets/reloads/*.wav', { query: '?inline', import: 'default', eager: true })
/** Every cut of the reload recordings, by its name. */
export const RELOAD_CLIPS: ReadonlyMap<string, string> = new Map(Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url]))

/** Seconds from the start of a cut to the hit in it: that is what has to land on the animation. */
const HIT: Record<string, number> = {
  'revolver-open': 0.015, 'revolver-cases': 0.03, 'revolver-load': 0.172, 'revolver-shut': 0.072, 'revolver-spin': 0.035,
  'rifle-out': 0.02, 'rifle-fetch': 0.012, 'rifle-in': 0.16, 'shotgun-ready': 0.017, 'shotgun-back': 0.149, 'shotgun-forward': 0.11, shell: 0.075,
}
/** A cut, and the part of the reload (0 to 1) at which its hit lands. */
export interface Cue { at: number; clip: string }
/** How a gun is reloaded: by hand, or swapped for a new one. */
export type How = 'hand' | 'swap'
const SHELL_TAKES = 7

/** What a reload sounds like, in step with what src/render/grips.ts shows. `rounds` is how many rounds it loads. */
export function cues(gun: Gun, how: How, rounds: number): Cue[] {
  if (gun === 'flame') return []
  if (how === 'swap') return [{ at: 0.78, clip: 'shotgun-ready' }]
  // The spin comes right behind the shut, as in the recording
  if (gun === 'revolver') return [{ at: 0.13, clip: 'revolver-open' }, { at: 0.26, clip: 'revolver-cases' }, { at: 0.49, clip: 'revolver-load' }, { at: 0.735, clip: 'revolver-shut' }, { at: 0.8, clip: 'revolver-spin' }]
  if (gun === 'rifle') return [{ at: 0.115, clip: 'rifle-out' }, { at: 0.27, clip: 'rifle-fetch' }, { at: 0.48, clip: 'rifle-in' }]
  return [{ at: 0.05, clip: 'shotgun-ready' }, ...pushes(rounds).map((p, i) => ({ at: p.in, clip: `shell-${1 + (i % SHELL_TAKES)}` })), { at: 0.81, clip: 'shotgun-back' }, { at: 0.87, clip: 'shotgun-forward' }]
}
/** The one cut that says the gun is ready, for a reload that ends early or happens at once. */
export const READY: Record<Gun, string | null> = { flame: null, revolver: 'revolver-shut', rifle: 'rifle-out', shotgun: 'shotgun-back' }
const hit = (clip: string) => HIT[clip.startsWith('shell-') ? 'shell' : clip]!

/** Follows one gun's reload and says which cuts start now. */
export class ReloadTrack {
  private list: Cue[] = []; private last = 0; private next = 0
  /** Every cut of the reload that is going on has started, so its end needs no sound of its own. */
  get told(): boolean { return this.last > 0 && this.next >= this.list.length }

  /** `k` is how far the reload is, 0 when there is none; `seconds` is how long it takes in all. */
  step(k: number, seconds: number, gun: Gun, how: How, rounds: number): string[] {
    if (k <= 0) { this.last = 0; return [] }
    if (this.last <= 0 || k < this.last) { this.list = cues(gun, how, rounds); this.next = 0 }
    this.last = k
    const out: string[] = []
    for (let c; (c = this.list[this.next]) && c.at - hit(c.clip) / seconds <= k; this.next++) out.push(c.clip)
    return out
  }
}
