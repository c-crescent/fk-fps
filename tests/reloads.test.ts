import { expect, it } from 'vitest'
import { cues, READY, RELOAD_CLIPS, ReloadTrack, type How } from '../src/platform/reloads'
import { pushes, type Gun } from '../src/render/grips'

/** Plays a whole reload at 60 frames a second. */
function run(gun: Gun, how: How, rounds: number, seconds: number): string[] {
  const track = new ReloadTrack(), out: string[] = []
  for (let t = 0.001; t < seconds; t += 1 / 60) out.push(...track.step(t / seconds, seconds, gun, how, rounds))
  expect(track.told).toBe(true)
  return out
}

it('every cue has its recording', () => {
  for (const gun of ['rifle', 'revolver', 'shotgun'] as const) for (const how of ['hand', 'swap'] as const) for (const n of [1, 6, 12]) for (const c of cues(gun, how, n)) expect(RELOAD_CLIPS.has(c.clip), c.clip).toBe(true)
  for (const clip of Object.values(READY)) if (clip) expect(RELOAD_CLIPS.has(clip)).toBe(true)
})
it('plays each cut once and in order, however fast the reload is', () => {
  for (const seconds of [0.3, 1.2, 3]) expect(run('revolver', 'hand', 6, seconds)).toEqual(['revolver-open', 'revolver-cases', 'revolver-load', 'revolver-shut', 'revolver-spin'])
})
it('the shotgun has one shell sound for each push, on the moment it goes in', () => {
  for (const n of [1, 3, 6, 9]) {
    expect(run('shotgun', 'hand', n, 1.2).filter((c) => c.startsWith('shell-'))).toHaveLength(pushes(n).length)
    expect(cues('shotgun', 'hand', n).filter((c) => c.clip.startsWith('shell-')).map((c) => c.at)).toEqual(pushes(n).map((p) => p.in))
  }
})
it('a shotgun that is swapped for a new one has no shells or pump', () => { expect(run('shotgun', 'swap', 6, 1.2)).toEqual(['shotgun-ready']) })
it('a reload that ends early still has its end to tell, and the next one starts over', () => {
  const track = new ReloadTrack()
  expect(track.step(0.3, 1.1, 'rifle', 'hand', 20)).toEqual(['rifle-out', 'rifle-fetch'])
  expect(track.told).toBe(false)
  track.step(0, 1.1, 'rifle', 'hand', 20)
  expect(track.step(0.12, 1.1, 'rifle', 'hand', 20)).toEqual(['rifle-out'])
})
it('the flamethrower has none', () => { expect(cues('flame', 'hand', 5)).toEqual([]) })
