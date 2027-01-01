import { beforeAll, describe, expect, it } from 'vitest'
import { KITS, type KitId } from '../src/content/kits'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand } from '../src/sim/command'
import { initPhysics } from '../src/sim/physics'
import { readRun, type RunState } from '../src/sim/run'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())

const start = (kit: KitId = 'vector', seed = 5) => new World({ ...DEFAULT_TUNING }, { seed, kit, fight: true, upgrades: true })
/** Through storage and back into a new world, as after reopening the page. */
const reopen = (w: World, seed = 99): World => {
  const run = readRun(JSON.parse(JSON.stringify(w.saved())))
  expect(run).not.toBeNull()
  return new World({ ...DEFAULT_TUNING }, { seed, fight: true, upgrades: true, run: run! })
}
const until = (w: World, done: () => boolean, each = () => {}) => {
  for (let i = 0; i < 120 * 20 && !done(); i++) { each(); w.step(newCommand()) }
  expect(done()).toBe(true)
}
/** Lets the next wave come and destroys all of it. */
const clear = (w: World) => {
  const f = w.fight!, next = f.wave + 1
  until(w, () => f.wave === next && f.aliveCount > 0)
  const rest = f as unknown as { queue: unknown[]; due: number }; rest.queue.length = rest.due = 0
  until(w, () => !!w.offer || w.wonFor >= 0, () => { for (const m of f.machines) if (m.alive) m.damage(1e9) })
}
const pickTree = (w: World) => w.choose(Math.max(0, w.offer!.findIndex((c) => c.type === 'tree')))

describe('saved runs', () => {
  it.each(Object.keys(KITS) as KitId[])('%s: a run reopened before every fight and every card goes exactly the same way', (kit) => {
    const a = start(kit)
    let b = start(kit)
    expect(a.saved()).toBeNull()                      // nothing to lose yet
    for (let wave = 1; wave <= 9; wave++) {
      clear(a); clear(b)
      b = reopen(b, wave)
      expect([b.room, b.fight!.wave, b.offer]).toEqual([a.room, wave, null])
      until(b, () => !!b.offer)
      expect(b.offer).toEqual(a.offer)
      b = reopen(b); until(b, () => !!b.offer)        // closing the page does not deal new cards
      expect(b.offer).toEqual(a.offer)
      pickTree(a); pickTree(b)
      b = reopen(b)
      expect(b.build.state()).toEqual(a.build.state())
      expect(b.build.summary()).toEqual(a.build.summary())
      expect([b.room, b.fight!.wave, b.player.hp, b.runId]).toEqual([a.room, wave, a.player.hp, a.runId])
      expect(b.tuning).toEqual(a.tuning)
      expect(b.weapon.ammo).toBe(b.weapon.size(b.tuning))
      expect([b.rifle.altName, b.third.label, b.player.moves.constructor]).toEqual([a.rifle.altName, a.third.label, a.player.moves.constructor])
    }
    until(b, () => !!b.fight!.boss)
    expect(b.fight!.boss!.kind).toBe('kestrel')
  }, 60000)

  it('in the middle of a wave: back to its start, without the health lost since', () => {
    const w = start(); clear(w); pickTree(w)
    until(w, () => w.fight!.aliveCount > 0)
    w.player.hp = 37; w.revived = true; w.stats.kills += 5
    const b = reopen(w)
    expect([b.fight!.wave, b.fight!.aliveCount, b.player.hp, b.revived]).toEqual([1, 0, 37, true])
    expect(b.stats.kills).toBe(w.checkpoint!.stats.kills)
    // Health won back in a wave you have to fight again does not count either
    b.player.hp = 90
    expect(b.saved()!.hp).toBe(37)
  })

  it('death ends the run for good', () => {
    const w = start(); clear(w); pickTree(w)
    expect(w.saved()).not.toBeNull()
    w.player.hp = 0.01
    until(w, () => w.deadFor >= 0)
    expect(w.saved()).toBeNull()
  })

  it('after the Kestrel it goes on in cycle 2 at full health, and in cycle 3 after the Adder; after the Swordmaster nothing is left', () => {
    const w = start(); clear(w); pickTree(w)
    w.fight!.wave = 9; w.enter(3); clear(w)
    w.player.hp = 12
    const b = reopen(w)
    expect([b.room, b.fight!.wave, b.player.hp, b.wonFor]).toEqual([0, 10, b.tuning.health, -1])
    until(b, () => b.fight!.wave === 11 && b.fight!.aliveCount > 0)
    b.fight!.wave = 19; b.enter(4); for (const m of b.fight!.machines) if (m.alive) m.damage(1e9)
    clear(b); const d = reopen(b); expect([d.room, d.fight!.wave, d.player.hp]).toEqual([0, 20, d.tuning.health])
    d.fight!.wave = 29; d.enter(5); for (const m of d.fight!.machines) if (m.alive) m.damage(1e9)
    clear(d)
    expect(d.saved()).toBeNull()
  })

  it('refuses damaged saves and anything this version does not have', () => {
    const w = start(); clear(w); pickTree(w)
    const good = JSON.stringify(w.saved()), broken = (change: (r: any) => void) => { const r = JSON.parse(good) as RunState; change(r); return readRun(r) }
    expect(broken(() => {})).not.toBeNull()
    for (const raw of [null, 3, 'x', {}, []]) expect(readRun(raw)).toBeNull()
    for (const change of [
      (r: any) => { r.kit = 'nobody' }, (r: any) => { r.wave = 30 }, (r: any) => { r.wave = 1.5 }, (r: any) => { r.hp = null }, (r: any) => { r.hp = 0 }, (r: any) => { delete r.stats }, (r: any) => { delete r.build },
      (r: any) => { r.build.paths.weapon = ['gone'] }, (r: any) => { r.build.seen.weapon = ['gone'] }, (r: any) => { r.build.owned = ['toString'] }, (r: any) => { r.build.sums = [['gone', 1]] }, (r: any) => { r.build.missed = {} },
      (r: any) => { r.wave = 10; r.choosing = true },
    ]) expect(broken(change), String(change)).toBeNull()
  })
})
