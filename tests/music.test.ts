import { describe, expect, it } from 'vitest'
import song from '../src/assets/music/song.json'
import { LAST_WAVE } from '../src/content/rooms'
import { Director, type Scene } from '../src/platform/music'

const BOSS_WAVE = LAST_WAVE   // the Kestrel
const scene = (wave: number, remaining: number, bosses: { charged: boolean }[] = []) => ({ deadFor: -1, wonFor: -1, fight: { wave, remaining, bosses } })
describe('Music: what it follows', () => {
  it('is calm before a wave, builds up as the machines fall, and is calm again with the cards', () => {
    const d = new Director(), s = scene(0, 0), f = s.fight, heard: unknown[] = []
    heard.push(d.at(s)); f.wave = 1
    for (f.remaining = 10; f.remaining >= 0; f.remaining--) { const m = d.at(s); if (m !== heard.at(-1)) heard.push(m) }
    expect(heard).toEqual(['pick', 'wave', 'mid', 'end', 'pick'])
    f.wave = 2; f.remaining = 12; expect(d.at(s)).toBe('wave')
  })
  it('never steps back within a wave', () => {
    const d = new Director(), s = scene(1, 10); d.at(s)
    s.fight.remaining = 3; expect(d.at(s)).toBe('end')
    s.fight.remaining = 8; expect(d.at(s)).toBe('end')
  })
  it('has its own part for a boss, more of it once the boss is charged or split, and ends with it', () => {
    const d = new Director(), boss = { charged: false }, s = scene(BOSS_WAVE, 1, [boss])
    expect(d.at(s)).toBe('boss'); s.fight.remaining = 7; expect(d.at(s)).toBe('boss')
    boss.charged = true; expect(d.at(s)).toBe('last')
    s.fight.bosses.length = 0; expect(d.at(s)).toBe('pick')
  })
  it('stops when you die and in the target range, is calm after a win, and starts over with a new run', () => {
    const d = new Director(), s: Scene = scene(1, 10); d.at(s); (s.fight as { remaining: number }).remaining = 2; expect(d.at(s)).toBe('end')
    s.deadFor = 0; expect(d.at(s)).toBeNull()
    expect(d.at({ deadFor: -1, wonFor: -1, fight: null })).toBeNull()
    expect(d.at(scene(1, 9))).toBe('wave')
    expect(d.at({ ...scene(BOSS_WAVE, 0), wonFor: 1 })).toBe('pick')
  })
  it('the loop is a whole number of bars at 126 beats a minute', () => {
    expect(song.samples / 44100 / song.bars).toBeCloseTo((60 / 126) * 4, 4)
  })
})
