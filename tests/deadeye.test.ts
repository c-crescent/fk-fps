import { beforeAll, describe, expect, it } from 'vitest'
import { KITS } from '../src/content/kits'
import { DEADEYE_TREES, REVOLVER } from '../src/content/upgrades'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { Build } from '../src/sim/build'
import { newCommand, type Command } from '../src/sim/command'
import { DT, initPhysics } from '../src/sim/physics'
import { PLAYER } from '../src/sim/player'
import { Revolver } from '../src/sim/revolver'
import { Rng } from '../src/sim/rng'
import { World, type WorldOptions } from '../src/sim/world'

beforeAll(initPhysics)
const make = (o: Partial<WorldOptions> = {}, tuning = {}) => new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 4, kit: 'deadeye', ...o })
/** `each` may change the command before every step. */
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command, i: number) => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { const c = { ...newCommand(), ...cmd }; each?.(c, i); w.step(c); w.events.clear() }
}
/** Clicks many times a second. */
const click = (c: Command, i: number) => { c.fire = i % 10 < 5 }

describe('Revolver', () => {
  it('fires once per click, however long you hold', () => {
    const w = make(); run(w, 2, { fire: true }); expect(w.stats.shots).toBe(1)
    run(w, 0.05); run(w, 1, { fire: true }); expect(w.stats.shots).toBe(2)
  })
  it('a click a moment too early still fires', () => {
    const w = make(); run(w, 0.02, { fire: true }); run(w, 0.13); run(w, 0.02, { fire: true }); expect(w.stats.shots).toBe(1)
    run(w, 0.2); expect(w.stats.shots).toBe(2)
  })
  it('six shots, then a reload, at no more than the set rate', () => {
    const w = make(); let first = -1, last = 0
    run(w, 1.6, {}, (c, i) => { click(c, i); if (w.stats.shots === 1 && first < 0) first = i; if (w.stats.shots < 6) last = i })
    expect(w.stats.shots).toBe(6); expect((last - first) * DT).toBeCloseTo(5 / 3.5, 1)
    run(w, 0.3); expect(w.weapon.reloading).toBeGreaterThan(0); run(w, 1.2); expect(w.weapon.ammo).toBe(6)
  })
  it('a strike while holding the trigger does not fire a second shot', () => {
    const w = make(); run(w, 0.5, { fire: true }); run(w, 0.02, { fire: true, melee: true }); run(w, 1, { fire: true }); expect(w.stats.shots).toBe(1)
  })
  it('deals about as much over time as the rifle', () => {
    const over = (kit: 'vector' | 'deadeye') => { const w = make({ kit }); run(w, 60, { pitch: 0.4 }, kit === 'deadeye' ? click : (c) => { c.fire = true }); return w.stats.shots * w.tuning.damage / 60 }
    const a = over('vector'), b = over('deadeye'); process.stdout.write(`sustained damage per second: rifle ${a.toFixed(0)}, revolver ${b.toFixed(0)}\n`); expect(b / a).toBeGreaterThan(0.85); expect(b / a).toBeLessThan(1.15)
  })
})

/** A fight with nobody in it, except who you put there. */
const arena = (weapon: string[], tuning = {}, seed = 4) => { const w = make({ fight: true, room: 3, weapon, seed }, { health: 1e6, ...tuning }); w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 20); run(w, 0.2); return w }
type Kind = 'scrappers' | 'stompers'
/** Stands still where you put it. `ahead` metres in front of you, `aside` to the right. */
const put = (w: World, i: number, ahead: number, aside = 0, kind: Kind = 'scrappers', hp = 1e6) => {
  const m = w.fight![kind][i]!; m.spawn(aside, 0.05, w.player.z - ahead, w.tuning); m.hp = m.maxHp = hp
  const at = { x: m.x, y: m.y, z: m.z }; m.step = (() => { m.px = m.x = at.x; m.py = m.y = at.y; m.pz = m.z = at.z }) as typeof m.step
  w.physics.step(); return m
}
const aimAt = (w: World, m: { x: number; z: number }, y: number): Partial<Command> => ({ yaw: Math.atan2(w.player.x - m.x, w.player.z - m.z), pitch: Math.atan2(y - w.player.y - PLAYER.eye, Math.hypot(m.x - w.player.x, m.z - w.player.z)) })
const lost = (m: { hp: number; maxHp: number }) => m.maxHp - m.hp
const gun = (w: World) => w.rifle as Revolver
const count = (w: World, seconds: number, cmd: Partial<Command>, type: string, each?: (c: Command, i: number) => void) => { let n = 0; for (let i = 0; i < Math.round(seconds / DT); i++) { const c = { ...newCommand(), ...cmd }; each?.(c, i); w.events.clear(); w.step(c); for (let k = 0; k < w.events.count; k++) if (w.events.items[k]!.type === type) n++ } return n }

describe('Sniper', () => {
  it('hits exactly through the scope and wide without it; Combat Rifle narrows that', () => {
    const off = (nodes: string[], alt: boolean) => { const w = arena(nodes, { magazine: 6 }); let most = 0
      for (let i = 0; i < 25 / DT; i++) { const c = { ...newCommand(), altHeld: alt, pitch: 0.1 }; if (i > 60) c.fire = i % 10 < 5; w.events.clear(); const punchX = w.weapon.punchYaw, punchY = w.weapon.punchPitch; w.step(c)
        for (let k = 0; k < w.events.count; k++) { const e = w.events.items[k]!; if (e.type === 'shot') most = Math.max(most, Math.hypot(Math.asin(e.ny) - 0.1 - punchY, Math.atan2(-e.nx, -e.nz) - punchX) * 180 / Math.PI) } }
      return most }
    expect(off(['sniper'], true)).toBeLessThan(0.7); expect(off(['sniper'], false)).toBeGreaterThan(3); const hip = off(['sniper', 'sniperHip'], false); expect(hip).toBeLessThan(1.6)
  })
  it('more damage per shot, fewer shots, more in the end', () => {
    const w = arena(['sniper']), m = put(w, 0, 10), at = aimAt(w, m, m.centerY); run(w, 0.4, { ...at, altHeld: true }); expect(gun(w).scope).toBe(1)
    run(w, 0.3, { ...at, altHeld: true, fire: true }); expect(lost(m)).toBeCloseTo(70 * REVOLVER.sniperDamage); run(w, 0.4, at); expect(gun(w).scope).toBe(0)
  })
  it('Charged Shot: grows while zoomed, up to its limit, and starts over after a shot or without the scope', () => {
    const w = arena(['sniper', 'sniperCharge']), m = put(w, 0, 10), at = { ...aimAt(w, m, m.centerY), altHeld: true }
    run(w, 5, at); expect(gun(w).charge).toBe(1); run(w, DT, { ...at, fire: true }); expect(lost(m)).toBeCloseTo(70 * REVOLVER.sniperDamage * REVOLVER.chargeDamage); expect(gun(w).charge).toBe(0)
    run(w, 1, at); expect(gun(w).charge).toBeGreaterThan(0.5); run(w, DT); expect(gun(w).charge).toBe(0)
  })
  it('Quick Scope: zooms in faster, and reloads faster only after a zoomed shot', () => {
    const zoom = (nodes: string[]) => { const w = arena(nodes); let i = 0; while (gun(w).scope < 1) { run(w, DT, { altHeld: true }); i++ } return i * DT }
    expect(zoom(['sniper', 'sniperQuick'])).toBeLessThan(zoom(['sniper']) / 2)
    const reload = (altHeld: boolean) => { const w = arena(['sniper', 'sniperQuick']); run(w, 0.5, { altHeld }); run(w, 0.1, { altHeld, fire: true }); run(w, DT, { altHeld, reload: true }); return w.weapon.reloading }
    expect(reload(false)).toBeCloseTo(1.2); expect(reload(true)).toBeCloseTo(1.2 * REVOLVER.quickReload)
  })
  it('dual wielding doubles the damage instead of adding a gun, then ends', () => {
    const w = arena(['sniper']), m = put(w, 0, 10), at = { ...aimAt(w, m, m.centerY), altHeld: true }; run(w, 0.4, at); w.weapon.ammo = 1
    run(w, DT, { ...at, special: true }); expect(w.weapon.guns).toBe(1); expect(w.weapon.ammo).toBe(6); run(w, 0.3, { ...at, fire: true }); expect(lost(m)).toBeCloseTo(140 * REVOLVER.sniperDamage); expect(w.stats.shots).toBe(1)
    run(w, 5, at); expect(w.weapon.power).toBe(1)
  })
  it('chosen in the middle of dual wielding, the second gun goes away at once', () => {
    const w = arena([]); run(w, DT, { special: true }); expect(w.weapon.guns).toBe(2); w.offer = [{ type: 'tree', category: 'weapon', id: 'sniper', title: '', text: '' }]; w.choose(0); expect(w.weapon.guns).toBe(1); expect(w.weapon.power).toBe(2); expect(w.weapon.ammo).toBe(6)
  })
})

describe('Fanning', () => {
  it('fires everything left in a quick burst, then reloads; not during a reload', () => {
    const w = arena(['fanning']); run(w, DT, { fire: true }); run(w, 0.4); run(w, DT, { alt: true }); expect(w.stats.shots).toBe(2); run(w, 0.3); expect(w.stats.shots).toBe(6); expect(w.weapon.ammo).toBe(0)
    run(w, 0.5); expect(w.weapon.reloading).toBeGreaterThan(0); run(w, DT, { alt: true }); run(w, 1); expect(w.stats.shots).toBe(6); expect(w.weapon.ammo).toBe(6)
  })
  it('all of it hits a big machine up close, and only part of it far away; Tight Cone reaches farther', () => {
    const hits = (nodes: string[], ahead: number) => { let n = 0; for (let seed = 1; seed <= 12; seed++) { const w = arena(nodes, {}, seed), m = put(w, 0, ahead); const at = aimAt(w, m, m.centerY); run(w, DT, { ...at, alt: true }); run(w, 0.4, at); n += w.stats.hits } return n / 72 }
    expect(hits(['fanning'], 2)).toBeGreaterThan(0.95); expect(hits(['fanning'], 14)).toBeLessThan(0.4); expect(hits(['fanning', 'fanTight'], 14)).toBeGreaterThan(0.75)
  })
  it('Tight Cone cannot hit weak points, plain fanning can', () => {
    const weak = (nodes: string[]) => { const w = arena(nodes), m = put(w, 0, 1.5), h = m.head.translation(); const at = aimAt(w, h, h.y); run(w, DT, { ...at, alt: true }); run(w, 0.4, at); return { weak: w.stats.weakHits, lost: lost(m), hits: w.stats.hits } }
    expect(weak(['fanning']).weak).toBeGreaterThan(0); const t = weak(['fanning', 'fanTight']); expect(t.weak).toBe(0); expect(t.hits).toBe(6); expect(t.lost).toBeCloseTo(420)
  })
  it('every bullet goes where the crosshair is, and each kicks it in a new random direction; Tight Cone kicks far less', () => {
    const fan = (nodes: string[], seed: number, guns = 1) => { const w = arena(nodes, {}, seed), kicks: [number, number][] = []; let off = 0; if (guns === 2) run(w, DT, { special: true })
      for (let i = 0; i < 0.5 / DT && w.stats.shots < 6 * guns; i++) { const x = w.weapon.punchYaw, y = w.weapon.punchPitch; w.events.clear(); w.step({ ...newCommand(), alt: i === 0 })
        for (let k = 0; k < w.events.count; k++) { const e = w.events.items[k]!; if (e.type === 'shot') { expect(Math.atan2(-e.nx, -e.nz)).toBeCloseTo(x, 6); expect(Math.asin(e.ny)).toBeCloseTo(y, 6); if (w.weapon.busy) kicks.push([w.weapon.punchYaw - x, w.weapon.punchPitch - y]); off += (x * x + y * y) / (6 * guns) } } }
      // After the last one the aim starts to sink back at once, which would blur its kick
      expect(w.stats.shots).toBe(6 * guns); expect(kicks.length).toBeGreaterThanOrEqual(5); return { kicks, off } }
    const all = (nodes: string[], guns = 1) => Array.from({ length: 40 }, (_, s) => fan(nodes, s + 1, guns)), mean = (r: { off: number }[]) => Math.sqrt(r.reduce((a, b) => a + b.off, 0) / r.length) * 180 / Math.PI
    const plain = all(['fanning']), kicks = plain.flatMap((r) => r.kicks)
    for (const [x, y] of kicks) { const d = Math.hypot(x, y) * 180 / Math.PI / REVOLVER.fanKick; expect(d).toBeGreaterThan(0.699); expect(d).toBeLessThan(1.301) }
    // As many up as down, left as right
    for (const side of [0, 1] as const) { const share = kicks.filter((k) => k[side] > 0).length / kicks.length; expect(share).toBeGreaterThan(0.4); expect(share).toBeLessThan(0.6) }
    expect(mean(all(['fanning', 'fanTight']))).toBeLessThan(mean(plain) / 3); const two = mean(all(['fanning'], 2)) / mean(plain); expect(two).toBeGreaterThan(0.75); expect(two).toBeLessThan(1.3)
  })
  it('Steady Hand: climbs in a straight vertical line, the same every time, and pulling down holds it on one spot', () => {
    const fan = (pull: number, seed: number) => { const w = arena(['fanning', 'fanSteady'], {}, seed), at: [number, number][] = []; let start = 0
      for (let i = 0; i < 0.5 / DT; i++) { const c = { ...newCommand(), alt: i === 0, pitch: -pull * w.weapon.punchPitch }; w.events.clear(); w.step(c); for (let k = 0; k < w.events.count; k++) { const e = w.events.items[k]!; if (e.type === 'shot') { at.push([Math.atan2(-e.nx, -e.nz), Math.asin(e.ny)]); start ||= i } } }
      return at }
    const a = fan(0, 1); expect(a.length).toBe(6); fan(0, 2).forEach(([, y], i) => expect(y).toBeCloseTo(a[i]![1], 6)); for (const [x] of a) expect(Math.abs(x)).toBeLessThan(1e-6)
    a.forEach(([, y], i) => expect(y * 180 / Math.PI).toBeCloseTo(i * REVOLVER.fanClimb, 3)); for (const [, y] of fan(1, 1)) expect(Math.abs(y)).toBeLessThan(1e-3)
  })
  it('Steady Hand: a trigger or reload press cannot interrupt it, and it reloads after', () => {
    const w = arena(['fanning', 'fanSteady']); run(w, DT, { alt: true }); run(w, 0.5, { reload: true }, click); expect(w.stats.shots).toBe(6); run(w, 1.5); expect(w.weapon.ammo).toBe(6); expect(w.weapon.busy).toBe(false); expect(w.weapon.punchPitch).toBeLessThan(0.01)
  })
  it('Ricochet: bounces once to another machine', () => {
    const second = (nodes: string[]) => { const w = arena(nodes), a = put(w, 0, 3), b = put(w, 1, 4, 5); const at = aimAt(w, a, a.centerY); run(w, DT, { ...at, alt: true }); run(w, 0.4, at); return { a: lost(a), b: lost(b) } }
    expect(second(['fanning']).b).toBe(0); const r = second(['fanning', 'fanRicochet']); expect(r.a).toBeGreaterThan(0); expect(r.b).toBeGreaterThan(70); expect(r.b).toBeLessThanOrEqual(6 * 70 * REVOLVER.ricochetDamage * 2.5)
  })
  it('with two guns, fans all twelve, and Steady Hand climbs no higher than with one', () => {
    for (const nodes of [['fanning'], ['fanning', 'fanSteady']]) { const w = arena(nodes); run(w, DT, { special: true }); run(w, DT, { alt: true }); let top = 0; run(w, 0.45, {}, () => { top = Math.max(top, w.weapon.punchPitch) }); expect(w.stats.shots).toBe(12); if (nodes[1]) expect(top * 180 / Math.PI).toBeLessThanOrEqual(6 * REVOLVER.fanClimb) }
  })
})

describe('Golden Bullet', () => {
  /** Damage of every shot, one cylinder per row, as multiples of the revolver's. */
  const cylinders = (nodes: string[], rows: number, seed = 4) => {
    const w = arena(nodes, {}, seed), m = put(w, 0, 10, 0, 'scrappers', 1e9), at = aimAt(w, m, m.centerY), all: number[][] = []
    for (let r = 0; r < rows; r++) { const row: number[] = []; for (let s = 0; s < 6; s++) { const before = m.hp; while (m.hp === before) { run(w, DT, { ...at, fire: true }); run(w, DT, at) } row.push(Math.round((before - m.hp) / 7) / 10) } all.push(row); run(w, 1.6, at) }
    return all
  }
  it('exactly one in every cylinder, in any place', () => {
    const rows = cylinders(['golden'], 60), places = new Set<number>(); for (const r of rows) { expect(r.filter((d) => d === REVOLVER.gold).length).toBe(1); expect(r.filter((d) => d === 1).length).toBe(5); places.add(r.indexOf(REVOLVER.gold)) }
    expect(places.size).toBe(6)
  })
  it('Silver Bullet: right after the golden one, which is never the last', () => {
    const rows = cylinders(['golden', 'goldSilver'], 50), places = new Set<number>(); for (const r of rows) { const g = r.indexOf(REVOLVER.gold); places.add(g); expect(r[g + 1]).toBe(REVOLVER.silver); expect(r.filter((d) => d === 1).length).toBe(4) }
    expect([...places].sort()).toEqual([0, 1, 2, 3, 4])
  })
  it('a bigger cylinder still has it in the first 6 shots, or 5 with Silver Bullet, for one gun and two', () => {
    for (const [nodes, most] of [[['golden'], 6], [['golden', 'goldSilver'], 5]] as const) for (const guns of [1, 2]) {
      const places = new Set<number>()
      for (let seed = 1; seed <= 40; seed++) {
        const w = arena([...nodes], { revolverMagazine: 10 }, seed), kinds: string[] = []; if (guns === 2) run(w, DT, { special: true })
        expect(w.weapon.ammo).toBe(10 * guns)
        for (let i = 0; i < 4 / DT && kinds.length < 10 * guns; i++) { const n = w.stats.shots; run(w, DT, { fire: guns === 2 || i % 10 < 5 }); if (w.stats.shots > n) kinds.push(w.weapon.bullet) }
        const one = kinds.filter((_, i) => i % guns === 0), g = one.indexOf('gold'); expect(one.length).toBe(10); expect(one.filter((k) => k === 'gold').length).toBe(1); places.add(g + 1)
        expect(one.indexOf('silver')).toBe(most === 5 ? g + 1 : -1)
      }
      expect([...places].sort()).toEqual([1, 2, 3, 4, 5, 6].slice(0, most))
    }
  })
  it('when dual wielding ends in the middle of a cylinder, it is among the rounds left', () => {
    for (let seed = 0; seed < 20; seed++) {
      const w = arena(['golden'], { revolverMagazine: 10 }, seed); run(w, DT, { special: true }); run(w, 3, {}, (c) => { c.fire = w.weapon.ammo > 4 })
      while (w.weapon.guns === 2) run(w, DT)
      expect(w.weapon.ammo).toBe(4); expect(count(w, 3, {}, 'gold', (c, i) => { c.fire = w.weapon.ammo > 0 && w.stats.shots < 20 && i % 10 < 5 })).toBe(1)
    }
  })
  it('two guns hold a golden bullet in the same place, also after a reload, and silver follows', () => {
    for (let seed = 1; seed < 25; seed++) {
      const w = arena(['golden', 'goldSilver'], {}, seed); run(w, DT, { special: true }); const all: { kind: string; left: boolean }[] = [], places = new Set<string>()
      for (let i = 0; i < 4.9 / DT && all.length < 18; i++) { const n = w.stats.shots; run(w, DT, { fire: true }); if (w.stats.shots > n) all.push({ kind: w.weapon.bullet, left: w.weapon.second }) }
      expect(all.length).toBeGreaterThan(12)
      for (const left of [true, false]) { const one = all.slice(0, 12).filter((s) => s.left === left).map((s) => s.kind); expect(one.length).toBe(6); expect(one.filter((k) => k === 'gold').length).toBe(1); expect(one.indexOf('silver')).toBe(one.indexOf('gold') + 1); places.add(one.join()) }
      expect(places.size).toBe(1)
      const next = all.slice(12); for (let i = 0; i + 1 < next.length; i += 2) expect(next[i]!.kind).toBe(next[i + 1]!.kind)
    }
  })
  it('only silver is announced', () => {
    const w = arena(['golden', 'goldSilver']); let gold = 0
    for (let i = 0; i < 20 / DT; i++) { const n = w.stats.shots, said = w.weapon.known; run(w, DT, { fire: i % 10 < 5 }); expect(said).not.toBe('gold'); if (w.stats.shots > n) { expect(said === 'silver').toBe(w.weapon.bullet === 'silver'); if (w.weapon.bullet === 'gold') gold++ } }
    expect(gold).toBeGreaterThan(5)
  })
  it('an early reload hides a new one, and reloading right after gold is not worth it', () => {
    const w = arena(['golden']); run(w, 0.2, { fire: true }); run(w, DT, { reload: true }); run(w, 1.4); expect(count(w, 1.6, {}, 'gold', click)).toBe(1)
    const over = (early: boolean) => { const s = arena(['golden'], {}, 9), m = put(s, 0, 10, 0, 'scrappers', 1e9), at = aimAt(s, m, m.centerY); let after = -1; run(s, 240, at, (c, i) => { click(c, i); if (early && s.weapon.bullet === 'gold' && s.weapon.reloading <= 0) { if (after < 0) after = 0; if (++after * DT > 0.2) { c.reload = true; c.fire = false } } else after = -1 }); return lost(m) / 240 }
    const all = over(false), early = over(true); process.stdout.write(`golden bullet: ${all.toFixed(0)} per second, ${early.toFixed(0)} when reloading right after gold\n`); expect(early).toBeLessThan(all)
  })
  it('Golden Weak Point: twice as much again, only there', () => {
    const best = (nodes: string[], head: boolean) => { const w = arena(nodes), m = put(w, 0, 5, 0, 'scrappers', 1e9), h = m.head.translation(), at = aimAt(w, head ? h : m, head ? h.y : m.centerY - 0.1); run(w, 30, at, (c, i) => { c.fire = i % 120 < 5 }); return lost(m) }
    const bonus = best(['golden', 'goldWeak'], true) / best(['golden'], true); expect(bonus).toBeGreaterThan(1.25); expect(best(['golden', 'goldWeak'], false)).toBeCloseTo(best(['golden'], false))
  })
  it('Chain: the golden bullet, and only that one, reaches a second machine', () => {
    const w = arena(['golden', 'goldChain']), a = put(w, 0, 8, 0, 'stompers', 1e9), b = put(w, 0, 9, 6); expect(count(w, 30, aimAt(w, a, a.centerY), 'leg', click)).toBeGreaterThan(5)
    expect((lost(b) / (70 * REVOLVER.gold * REVOLVER.chainDamage)) % 1).toBeCloseTo(0)
  })
  it('chosen in the middle of a cylinder, it is among the rounds left', () => {
    for (let seed = 0; seed < 20; seed++) { const w = arena([], {}, seed); run(w, DT, { fire: true }); run(w, 0.4); w.offer = [{ type: 'tree', category: 'weapon', id: 'golden', title: '', text: '' }]; w.choose(0); expect(count(w, 1.8, {}, 'gold', (c, i) => { c.fire = w.weapon.ammo > 0 && w.stats.shots < 6 && i % 10 < 5 })).toBe(1) }
  })
})

describe('Revolver tree', () => {
  const paths = DEADEYE_TREES.weapon.flatMap((v) => [[v.id], ...v.next!.map((n) => [v.id, n.id])])
  it.each(paths.map((p) => [p.join(' ')]))('%s: survives a real fight and replays identically', (path) => {
    const go = () => { const w = make({ fight: true, wave: 9, room: 2, weapon: path.split(' '), seed: 6 }, { health: 1e6 })
      run(w, 20, {}, (c, i) => { const p = w.player, m = w.fight!.machines.find((x) => x.alive && w.physics.sees(p.x, p.y + PLAYER.eye, p.z, x.x, x.centerY, x.z)); if (m) Object.assign(c, aimAt(w, m, m.centerY)); click(c, i); c.alt = i % 50 === 0; c.altHeld = i % 300 < 200; c.right = i % 200 < 100 ? 1 : -1; c.special = i % 100 === 0; c.movement = i % 170 === 0 })
      const r = { hash: w.hash(), kills: w.stats.kills }; w.dispose(); return r }
    const a = go(); expect(a.kills).toBeGreaterThan(4); expect(go()).toEqual(a)
  }, 60000)
  it('every path is stronger than the plain revolver at what it is for', () => {
    const over = (path: string[], how: 'click' | 'fan' | 'scope') => { const w = arena(path, {}, 3), m = put(w, 1, 5, 0, 'scrappers', 1e9), other = put(w, 0, 6, 5, 'scrappers', 1e9), at = aimAt(w, m, m.centerY); run(w, 60, at, (c, i) => { if (how === 'fan') { c.alt = i % 5 === 0; if (path[1] === 'fanSteady') c.pitch -= w.weapon.punchPitch } else click(c, i); c.altHeld = how === 'scope' }); return (lost(m) + lost(other)) / 60 }
    const plain = over([], 'click'); const all: number[] = []; let text = `sustained: plain ${plain.toFixed(0)}`
    for (const p of paths) { const d = over(p, p[0] === 'fanning' ? 'fan' : p[0] === 'sniper' ? 'scope' : 'click'); text += `, ${p.at(-1)} ${d.toFixed(0)}`; all.push(d / plain) }
    process.stdout.write(text + '\n'); for (const r of all) { expect(r).toBeGreaterThan(1.2); expect(r).toBeLessThan(4) }
  }, 60000)
})

describe('Dodge roll', () => {
  const roll = (cmd: Partial<Command>) => { const w = make({ fight: true, room: 3 }); w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 0); run(w, 0.3); const x = w.player.x, z = w.player.z; run(w, DT, { ...cmd, movement: true }); run(w, 0.36, cmd); return { w, x: w.player.x - x, z: w.player.z - z } }
  it('goes about six metres the way you are moving, or forwards', () => {
    expect(roll({ right: 1 }).x).toBeGreaterThan(5.8); expect(roll({ right: 1 }).x).toBeLessThan(7); expect(roll({}).z).toBeLessThan(-5.8); expect(roll({ forward: -1 }).z).toBeGreaterThan(5.8)
  })
  it('is not available in the air, and has a cooldown', () => {
    const { w } = roll({}); expect(w.player.moves.label).toBe('Roll'); expect(w.player.moves.stock).toBe(0); run(w, 1.2); expect(w.player.moves.stock).toBe(1)
    run(w, 0.3, {}, (c, i) => { c.jump = i === 0 }); run(w, DT, { movement: true }); expect(w.player.dashTimer).toBe(0)
  })
  it('you can shoot while rolling', () => { const w = make(); run(w, DT, { movement: true }); run(w, 0.1, { fire: true }); expect(w.player.dashTimer).toBeGreaterThan(0); expect(w.stats.shots).toBe(1) })
})

describe('Dual wielding', () => {
  it('loads both guns, fires them in turn while held, twice as fast', () => {
    const w = make(); w.weapon.ammo = 1; run(w, DT, { special: true }); expect(w.weapon.ammo).toBe(12); const hands: boolean[] = []
    for (let i = 0; i < 1 / DT; i++) { w.events.clear(); w.step({ ...newCommand(), fire: true }); for (let k = 0; k < w.events.count; k++) if (w.events.items[k]!.type === 'shot') hands.push(w.events.items[k]!.weak) }
    expect(hands.length).toBeGreaterThanOrEqual(7); hands.forEach((h, i) => expect(h).toBe(i % 2 === 0))
  })
  it('cuts a reload short, ends on time, leaves at most one full cylinder, and recharges', () => {
    const w = make(); w.weapon.ammo = 2; run(w, 0.1, { reload: true }); expect(w.weapon.reloading).toBeGreaterThan(0)
    run(w, DT, { special: true }); expect(w.weapon.reloading).toBe(0); run(w, 4.8); expect(w.weapon.guns).toBe(2); run(w, 0.4); expect(w.weapon.guns).toBe(1); expect(w.weapon.ammo).toBe(6)
    run(w, 1, { special: true }); expect(w.weapon.guns).toBe(1); run(w, 9.5); expect(w.dual!.ready(w.tuning)).toBe(1); run(w, DT, { special: true }); expect(w.weapon.guns).toBe(2)
  })
  it('never throws a grenade', () => { const w = make({ fight: true }); run(w, 0.5, { special: true }); expect(w.special.items.some((g) => g.on)).toBe(false) })
})

describe('Deadeye in a run', () => {
  it('offers only its own upgrades, and every other card changes a number the class uses', () => {
    for (let seed = 1; seed < 80; seed++) {
      const b = new Build(new Rng(seed), KITS.deadeye)
      for (let n = 0; n < 9; n++) for (const c of [b.offer()].flatMap((o) => (b.take(o[n % 3]!), o))) {
        if (c.type === 'tree') { expect(JSON.stringify(DEADEYE_TREES[c.category])).toContain(`"id":"${c.id}"`) } if (c.type === 'stat') { expect(['blastDamage', 'blastRadius']).not.toContain(c.up); expect(c.title).not.toMatch(/Rifle|Grenade/) }
      }
    }
  })
  it('upgrades change the revolver, the roll and dual wielding', () => {
    const b = new Build(new Rng(1), KITS.deadeye), out = { ...DEFAULT_TUNING }
    for (const up of ['damage', 'magazine', 'specialCooldown', 'movementCooldown', 'dashTime', 'dualTime'] as const) b.take({ type: 'stat', category: 'stats', title: '', up })
    b.apply(DEFAULT_TUNING, out); expect(out.damage).toBeCloseTo(73.5); expect(out.magazine).toBe(7); expect(out.dualCooldown).toBeCloseTo(9.4); expect(out.dashJumpCooldown).toBeCloseTo(1.034); expect(out.dashTime).toBeCloseTo(0.378); expect(out.dualTime).toBeCloseTo(5.4)
  })
  it('Vector is unchanged', () => { const out = { ...DEFAULT_TUNING }; new Build(new Rng(1)).apply(DEFAULT_TUNING, out); expect(out).toEqual(DEFAULT_TUNING) })

  /** A plain player: circles, aims at the closest machine with some error, uses everything on cooldown. */
  const fight = (kit: 'vector' | 'deadeye', wave: number, miss: number, seed = 5) => {
    const w = make({ kit, seed, fight: true, upgrades: true, wave }, { health: 1e6 }); let i = 0, err = 0; const rng = new Rng(seed)
    for (; i < 150 / DT && !w.offer && w.wonFor < 0; i++) {
      const p = w.player, eye = p.y + PLAYER.eye, c = { ...newCommand(), forward: 0.5, right: Math.sin(i * DT * 0.7) > 0 ? 1 : -1 }
      let best = 1e9, to: { x: number; y: number; z: number } | null = null
      for (const m of w.fight!.machines) if (m.alive) { const d = Math.hypot(m.x - p.x, m.z - p.z); if (d < best && w.physics.sees(p.x, eye, p.z, m.x, m.centerY, m.z)) { best = d; to = { x: m.x, y: m.centerY, z: m.z } } }
      if (i % 24 === 0) err = rng.next() < miss ? 0.12 : 0
      if (to) { c.yaw = Math.atan2(p.x - to.x, p.z - to.z) + err; c.pitch = Math.atan2(to.y - eye, best); if (kit === 'deadeye' && !w.dual!.active) click(c, i); else c.fire = true; c.special = i % 200 === 0; c.movement = i % 260 === 0 } else c.yaw = i * DT
      if (best < 3) c.melee = true
      w.step(c); w.events.clear()
      if (p.y < -5 || Math.abs(p.x) > 60) throw new Error('left the room')
    }
    const r = { s: Math.round(i * DT), hash: w.hash() }; w.dispose(); return r
  }
  it.each([3, 5, 7, 9, 10])('wave %d can be won in about the time Vector needs', (wave) => {
    const total = (kit: 'vector' | 'deadeye') => { const all = [5, 6, 7].map((seed) => fight(kit, wave, 0.3, seed).s); expect(Math.max(...all)).toBeLessThan(150); return { s: all.reduce((x, y) => x + y) / 3 } }, d = total('deadeye'), v = total('vector'); process.stdout.write(`wave ${wave}: Deadeye ${d.s.toFixed(0)} s, Vector ${v.s.toFixed(0)} s\n`)
    expect(d.s / v.s).toBeLessThan(1.8); expect(d.s / v.s).toBeGreaterThan(0.45)
  }, 60000)
  it('the same run plays out the same twice', () => { expect(fight('deadeye', 4, 0.3).hash).toBe(fight('deadeye', 4, 0.3).hash) }, 60000)
})
