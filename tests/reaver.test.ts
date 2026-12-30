import { beforeAll, describe, expect, it } from 'vitest'
import { KITS } from '../src/content/kits'
import { BLINK, REAP, REAVER_TREES, SHOTGUN } from '../src/content/reaver'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { STATS } from '../src/content/upgrades'
import { Blink } from '../src/sim/blink'
import { Build } from '../src/sim/build'
import { newCommand, type Command } from '../src/sim/command'
import { DT, initPhysics } from '../src/sim/physics'
import { PLAYER } from '../src/sim/player'
import { Rng } from '../src/sim/rng'
import { Shotgun } from '../src/sim/shotgun'
import { World, type WorldOptions } from '../src/sim/world'

beforeAll(initPhysics)
const make = (o: Partial<WorldOptions> = {}, tuning = {}) => new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 4, kit: 'reaver', ...o })
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command, i: number) => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { const c = { ...newCommand(), ...cmd }; each?.(c, i); w.step(c); w.events.clear() }
}
/** One press. */
const tap = (w: World, cmd: Partial<Command>) => run(w, DT, cmd)
/** A fight with nobody in it, except who you put there. */
const arena = (o: Partial<WorldOptions> = {}, tuning = {}) => { const w = make({ fight: true, room: 3, ...o }, tuning); w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 16); run(w, 0.2); return w }
type Kind = 'scrappers' | 'gunners' | 'stompers' | 'rams'
/** `ahead` metres in front of the player, `aside` to the right. Stands still unless it is `loose`. */
const put = (w: World, i: number, ahead: number, aside = 0, kind: Kind = 'scrappers', hp = 1e6, loose = false) => {
  const m = w.fight![kind][i]!; m.spawn(aside, 0.05, w.player.z - ahead, w.tuning); m.hp = m.maxHp = hp
  if (!loose) { const at = { x: m.x, y: m.y, z: m.z }; m.step = (() => { m.px = m.x = at.x; m.py = m.y = at.y; m.pz = m.z = at.z }) as typeof m.step }
  else delete (m as { step?: unknown }).step
  w.physics.step(); return m
}
type M = ReturnType<typeof put>
const aimAt = (w: World, m: { x: number; z: number }, y: number): Partial<Command> => ({ yaw: Math.atan2(w.player.x - m.x, w.player.z - m.z), pitch: Math.atan2(y - w.player.y - PLAYER.eye, Math.hypot(m.x - w.player.x, m.z - w.player.z)) })
const lost = (m: M) => m.maxHp - m.hp
const BODY = 0.65
const hurt = (w: World, amount: number) => (w as unknown as { hurt(a: number, x: number, z: number): void }).hurt(amount, 0, 0)

describe('Shotgun', () => {
  it('all ten pellets hit up close, most miss far away', () => {
    const at = (d: number) => { const w = arena(), m = put(w, 0, d, 0, 'gunners'); tap(w, { ...aimAt(w, m, 1.2), fire: true }); const l = lost(m); w.dispose(); return l }
    expect(at(3)).toBeCloseTo(150); expect(at(8)).toBeGreaterThan(80); expect(at(16)).toBeLessThan(100); expect(at(16)).toBeGreaterThan(10)
  })
  it('one shot destroys a Scrapper at 10 m and a Gunner at 7, also after three damage losses', () => {
    for (const k of [1, 1 - 3 * STATS.damage.down]) for (const [kind, d, hp] of [['scrappers', 10, 36], ['gunners', 7, 80]] as const) for (let seed = 1; seed < 9; seed++) {
      const w = arena({ seed }, { shotgunDamage: 15 * k }), m = put(w, 0, d, 0, kind, hp); tap(w, { ...aimAt(w, m, kind === 'gunners' ? 1.4 : 0.7), fire: true }); expect(m.alive).toBe(false); w.dispose()
    }
  })
  it('counts a machine once per shot, and pellets that hit nothing alive are not lost on it', () => {
    const w = arena(), a = put(w, 0, 6, -0.45, 'scrappers', 36), b = put(w, 1, 6, 0.45, 'scrappers', 36); tap(w, { ...aimAt(w, { x: 0, z: a.z }, 0.7), fire: true }); expect([a.alive, b.alive]).toEqual([false, false]); expect(w.stats).toMatchObject({ shots: 1, hits: 1, kills: 2 })
  })
  it('six shells while held, then a reload', () => {
    const w = make(); run(w, 3.6, { fire: true }); expect(w.stats.shots).toBe(6); run(w, 0.6, { fire: true }); expect(w.weapon.reloading).toBeGreaterThan(0); run(w, 1.3); expect(w.weapon.ammo).toBe(6)
  })
})

describe('Blink', () => {
  const go = (cmd: Partial<Command> = {}, o: Partial<WorldOptions> = {}, before?: (w: World) => void) => { const w = arena(o); before?.(w); const { x, y, z } = w.player; tap(w, { ...cmd, movement: true }); return { w, x: w.player.x - x, y: w.player.y - y, z: w.player.z - z } }
  it('five metres at once, the way you move or forwards', () => {
    expect(go().z).toBeCloseTo(-5, 1); expect(go({ right: 1 }).x).toBeCloseTo(5, 1); expect(go({ forward: -1 }).z).toBeGreaterThan(3)
    const { w } = go(); expect(w.player.grounded).toBe(true); expect(w.player.moves.stock).toBe(0); run(w, 1.9); expect(w.player.moves.stock).toBe(1)
  })
  it('passes machines, small and big, and stops at walls', () => {
    const { z } = go({}, {}, (w) => { put(w, 0, 2); put(w, 0, 3, 0, 'stompers') }); expect(z).toBeCloseTo(-5, 1)
    const { w } = go({ yaw: Math.PI }, {}, (v) => { v.player.teleport(0, 0.05, 19); run(v, 0.1) }); expect(w.player.z).toBeLessThanOrEqual(22 - PLAYER.radius)
    const r = go({ yaw: 0 }, {}, (v) => { v.player.teleport(5.5, 0.05, 13); run(v, 0.1) }); expect(r.w.player.z).toBeGreaterThan(9.5 + 1.2)
  })
  it('works in the air and keeps speed and height', () => {
    const w = arena(); run(w, 0.2, { forward: 1 }, (c, i) => { c.jump = i === 0 }); const { y, vz, z } = w.player; expect(y).toBeGreaterThan(0.8); tap(w, { forward: 1, movement: true }); expect(z - w.player.z).toBeGreaterThan(4.9); expect(w.player.y).toBeCloseTo(y, 0); expect(w.player.vz).toBeCloseTo(vz, 0)
  })
  it('never leaves a room or ends in something solid', () => {
    for (let room = 0; room < 4; room++) for (const movement of [[], ['long'], ['long', 'longGhost'], ['long', 'longClose']]) {
      const w = make({ fight: true, room, wave: 3, movement }, { blinkCooldown: 0.05, health: 1e6 }), rng = new Rng(room + 1); let yaw = 0, pitch = 0
      for (let i = 0; i < 2400; i++) {
        if (i % 30 === 0) { yaw = rng.next() * 6.3; pitch = rng.range(-0.5, 0.9) }
        w.step({ ...newCommand(), forward: 1, yaw, pitch, movement: i % 15 === 0 }); w.events.clear(); const p = w.player
        expect(Math.abs(p.x)).toBeLessThanOrEqual(w.physics.walls.x); expect(Math.abs(p.z)).toBeLessThanOrEqual(w.physics.walls.z); expect(p.y).toBeGreaterThan(-5)
      }
      // Whatever it ended up in, you can walk away
      const p = w.player; let far = 0; for (let k = 0; k < 4; k++) { const { x, z } = p; run(w, 0.5, { forward: 1, yaw: k * 1.57 }); far = Math.max(far, Math.hypot(p.x - x, p.z - z)) } expect(far).toBeGreaterThan(1.5)
      w.dispose()
    }
  })
})

describe('Reap', () => {
  it('halves damage, heals from damage at a limited rate, then recharges', () => {
    const w = arena(), m = put(w, 0, 3, 0, 'stompers'); w.player.hp = 40; hurt(w, 10); expect(w.player.hp).toBe(30)
    tap(w, { special: true }); hurt(w, 10); expect(w.player.hp).toBe(25)
    run(w, 1.9, { ...aimAt(w, m, 1.4), fire: true }); expect(w.player.hp).toBeGreaterThan(25 + 10); expect(w.player.hp).toBeLessThanOrEqual(25 + 2 * REAP.healRate)
    run(w, 3.3); expect(w.reap!.active).toBe(0); const { hp } = w.player; tap(w, { special: true }); run(w, 0.5, { ...aimAt(w, m, 1.4), fire: true }); expect(w.player.hp).toBe(hp)
    run(w, 11.6); expect(w.reap!.ready(w.tuning)).toBe(1)
  })
  it('counts no overkill, and falling into a pit costs the same', () => {
    const w = arena(), m = put(w, 0, 3, 0, 'scrappers', 20); w.player.hp = 50; tap(w, { special: true }); tap(w, { ...aimAt(w, m, BODY), fire: true }); run(w, 1); expect(w.player.hp).toBeCloseTo(50 + 10 + 1, 0)
    const v = make({ fight: true, room: 2 }); v.fight!.nextIn(1e9); tap(v, { special: true }); v.player.teleport(0, -3.6, 0); tap(v, {}); expect(v.player.hp).toBe(75)
  })
  it('never throws a grenade', () => { const w = arena(); run(w, 0.5, { special: true }); expect(w.special.items.some((g) => g.on)).toBe(false) })
})

describe('Shotgun tree', () => {
  const armed = (weapon: string[], tuning = {}, room = 3) => arena({ weapon, room }, tuning)
  it('Both Barrels: two shells at once, a longer wait, and one shell when there is only one', () => {
    const w = armed(['both']), m = put(w, 0, 3, 0, 'gunners'); tap(w, { ...aimAt(w, m, 1.2), alt: true }); expect(lost(m)).toBeCloseTo(300); expect(w.weapon.ammo).toBe(4)
    run(w, 0.8, { fire: true }); expect(w.weapon.ammo).toBe(4); w.weapon.ammo = 1; run(w, 0.3); const was = lost(m); tap(w, { ...aimAt(w, m, 1.2), alt: true }); expect(lost(m) - was).toBeLessThan(151); expect(w.weapon.ammo).toBe(0)
  })
  it('Point Blank: 60% more up close, nothing extra at 8 m', () => {
    const at = (d: number, weapon: string[]) => { const w = armed(weapon), m = put(w, 0, d, 0, 'rams'); tap(w, { ...aimAt(w, m, 0.95), fire: true }); return lost(m) }
    expect(at(4, ['both', 'bothPoint']) / at(4, ['both'])).toBeCloseTo(1.6); expect(at(10, ['both', 'bothPoint']) / at(10, ['both'])).toBeCloseTo(1)
  })
  it('Kickback: a leap from the floor, never over the beams', () => {
    const w = armed(['both', 'bothKick']); let top = 0; run(w, 1, { pitch: -1.55 }, (c, i) => { c.alt = i === 0; top = Math.max(top, w.player.y) }); expect(top).toBeGreaterThan(2); expect(top).toBeLessThan(3.2)
    run(w, 2); for (let i = 0; i < 480; i++) { w.step({ ...newCommand(), pitch: -1.55, alt: true, jump: i % 10 === 0 }); expect(w.player.y).toBeLessThan(SHOTGUN.kickCeiling + 0.5) }
  })
  it('Blast Wave: throws small machines, which hurt what they hit and themselves', () => {
    const w = armed(['both', 'bothWave']), a = put(w, 0, 4, 0, 'gunners', 1e6, true), b = put(w, 1, 8.8, 0, 'gunners'), z = a.z; tap(w, { pitch: 0.4, alt: true }); run(w, 0.4); expect(z - a.z).toBeGreaterThan(1.2); expect(lost(a)).toBeCloseTo(60); expect(lost(b)).toBeCloseTo(60)
    const v = armed(['both', 'bothWave']), big = put(v, 0, 4, 0, 'stompers'); tap(v, { pitch: 0.4, alt: true }); run(v, 0.4); expect(lost(big)).toBe(0)
  })
  it('Slug: one exact bullet, the same at any distance', () => {
    const at = (d: number) => { const w = armed(['slug']); w.player.teleport(0, 0.05, 20); run(w, 0.1); const m = put(w, 0, d, 0, 'gunners'); tap(w, { ...aimAt(w, m, 1.2), alt: true }); expect(w.weapon.ammo).toBe(5); return lost(m) }
    expect(at(5)).toBeCloseTo(130); expect(at(38)).toBeCloseTo(130)
  })
  it('Return Shell: only weak point hits are free', () => {
    const w = armed(['slug', 'slugReturn']), m = put(w, 0, 8, 0, 'gunners'); tap(w, { ...aimAt(w, m, 2.45), alt: true }); expect(lost(m)).toBeCloseTo(325); expect(w.weapon.ammo).toBe(6); run(w, 1); tap(w, { ...aimAt(w, m, 1.2), alt: true }); expect(w.weapon.ammo).toBe(5)
  })
  it('Harpoon: small machines come to you, you go to big ones', () => {
    const w = armed(['slug', 'slugHarpoon']), a = put(w, 0, 14, 0, 'gunners', 1e6, true); tap(w, { ...aimAt(w, a, 1.2), alt: true }); run(w, 0.6); const near = w.player.z - a.z; expect(near).toBeLessThan(5); expect(near).toBeGreaterThan(1.5)
    const v = armed(['slug', 'slugHarpoon']), b = put(v, 0, 16, 0, 'stompers'); tap(v, { ...aimAt(v, b, 1.3), alt: true }); run(v, 0.9); expect(v.player.z - b.z).toBeLessThan(5.5); expect(v.player.z - b.z).toBeGreaterThan(1.5); expect(Math.hypot(v.player.vx, v.player.vz)).toBeLessThan(9.6)
  })
  it('Splinter: hits everything else within four metres', () => {
    const w = armed(['slug', 'slugSplinter']), a = put(w, 0, 10, 0), b = put(w, 1, 10, 3), c = put(w, 2, 10, -7); tap(w, { ...aimAt(w, a, BODY), alt: true }); expect([lost(a), lost(b), lost(c)].map(Math.round)).toEqual([130, 45, 0])
  })
  it('Drum: 18 shells, faster, weaker, slower to load', () => {
    const w = armed(['drum']), m = put(w, 0, 3, 0, 'gunners'); expect(w.weapon.ammo).toBe(18); tap(w, { ...aimAt(w, m, 1.2), fire: true }); expect(lost(m)).toBeCloseTo(82.5); run(w, 1.02, { fire: true }); expect(w.stats.shots).toBe(4); tap(w, { reload: true }); expect(w.weapon.reloading).toBeCloseTo(1.5, 1)
  })
  it('Spin-Up: faster and faster until you let go', () => {
    const shots = (weapon: string[]) => { const w = armed(weapon); run(w, 2.5, { fire: true }); return w.stats.shots }
    expect(shots(['drum', 'drumSpin'])).toBeGreaterThan(shots(['drum']) + 2); const w = armed(['drum', 'drumSpin']); run(w, 1, { fire: true }); expect(w.weapon.fury).toBeGreaterThan(1.2); run(w, 0.05); expect(w.weapon.fury).toBe(1)
  })
  it('Drum Feed: kills load shells, never more than fit', () => {
    const w = armed(['drum', 'drumFeed']); w.weapon.ammo = 10; const m = put(w, 0, 3, 0, 'scrappers', 10); tap(w, { ...aimAt(w, m, BODY), fire: true }); expect(w.weapon.ammo).toBe(12)
    w.weapon.ammo = 17; const b = put(w, 0, 4, 0, 'stompers', 10); run(w, 0.4); tap(w, { ...aimAt(w, b, 1.3), fire: true }); expect(b.alive).toBe(false); expect(w.weapon.ammo).toBe(18)
  })
  it('Shred: each hit adds to the next, up to half, and it wears off', () => {
    const w = armed(['drum', 'drumShred'], { shotgunMagazine: 40 }), m = put(w, 0, 3, 0, 'rams'), hit = () => { const was = lost(m); run(w, 0.3); tap(w, { ...aimAt(w, m, 0.95), fire: true }); return (lost(m) - was) / 82.5 }
    expect(hit()).toBeCloseTo(1); expect(hit()).toBeCloseTo(1.05); for (let i = 0; i < 12; i++) hit(); expect(hit()).toBeCloseTo(1.5); run(w, 2.1); expect(hit()).toBeCloseTo(1)
  })
})

describe('Reap tree', () => {
  const reaping = (special: string[], tuning = {}, o = {}) => { const w = arena({ special, ...o }, tuning); tap(w, { special: true }); return w }
  const kill = (w: World, i = 0, kind: Kind = 'scrappers') => { const m = put(w, i, 3, 0, kind, 1); w.weapon.ammo = 6; run(w, 0.7); tap(w, { ...aimAt(w, m, kind === 'scrappers' ? BODY : 1.3), fire: true }); expect(m.alive).toBe(false) }
  it('Overfill: healing beyond full becomes extra health and fades', () => {
    const w = reaping(['overfill']); kill(w); expect(w.player.over).toBeGreaterThanOrEqual(10); expect(w.player.over).toBeLessThan(11); hurt(w, 8); expect(w.player.hp).toBe(100); expect(w.player.over).toBeLessThan(7); run(w, 5); expect(w.player.over).toBeGreaterThan(5); run(w, 6); expect(w.player.over).toBe(0)
    const v = reaping(['overfill', 'overKeep']); kill(v); run(v, 15); expect(v.player.over).toBeGreaterThanOrEqual(10)
  })
  it('Power Surge: more damage only with extra health', () => {
    const w = reaping(['overfill', 'overPower']), m = put(w, 1, 3, 0, 'gunners'); tap(w, { ...aimAt(w, m, 1.2), fire: true }); expect(lost(m)).toBeCloseTo(150); m.hp = 0.5; run(w, 0.8); tap(w, { ...aimAt(w, m, 1.2), fire: true }); run(w, 0.7); const n = put(w, 2, 3, 0, 'gunners'); tap(w, { ...aimAt(w, n, 1.2), fire: true }); expect(lost(n)).toBeCloseTo(187.5)
  })
  it('Release: Q spends the extra health as a blast', () => {
    const w = reaping(['overfill', 'overBlast']); kill(w); const m = put(w, 1, 2.5); tap(w, { special: true }); expect(lost(m)).toBeGreaterThan(30); expect(lost(m)).toBeLessThan(56); expect(w.player.over).toBeLessThan(0.5); expect(w.player.hp).toBe(100)
  })
  it('Iron Hide: three quarters off; Payback gives it back', () => {
    const w = reaping(['ironHide', 'ironPay']); hurt(w, 20); expect(w.player.hp).toBe(95); const m = put(w, 0, 1.5); run(w, 5.1); expect(lost(m)).toBeGreaterThan(60); expect(lost(m)).toBeLessThanOrEqual(90)
  })
  it('Unstoppable: faster, and small machines give way', () => {
    const w = reaping(['ironHide', 'ironRun']); w.player.teleport(0, 0.05, 20); run(w, 0.8, { forward: 1 }); expect(-w.player.vz).toBeCloseTo(9.5 * REAP.run, 0); const m = put(w, 0, 2, 0.2, 'gunners', 1e6, true), { x, z } = m; run(w, 0.3, { forward: 1 }); expect(Math.hypot(m.x - x, m.z - z)).toBeGreaterThan(1); run(w, 5); run(w, 0.5, { forward: 1, yaw: Math.PI }); expect(w.player.vz).toBeLessThan(9.6)
  })
  it('Second Wind: saves you once and ends Reap; Revive stays for later', () => {
    const w = reaping(['ironHide', 'ironWind']); hurt(w, 1e4); expect(w.player.hp).toBe(1); expect(w.reap!.active).toBe(0); expect(w.deadFor).toBe(-1); run(w, 1.1); hurt(w, 1e4); expect(w.deadFor).toBe(0)
  })
  it('Harvest: kills make it last longer, up to ten seconds', () => {
    const w = reaping(['harvest']); const was = w.reap!.active; kill(w, 0, 'stompers'); expect(w.reap!.active).toBeGreaterThan(was); let t = 0; while (w.reap!.active > 0 && t < 20) { kill(w, 1); t += 0.7 } expect(t).toBeGreaterThan(8); expect(t).toBeLessThan(10.8)
  })
  it('Bloodlust: faster per kill, up to 40%, and over with Reap', () => {
    const w = reaping(['harvest', 'harvestRush']); kill(w); expect(w.reap!.rush).toBeCloseTo(0.08); for (let i = 0; i < 6; i++) kill(w); expect(w.reap!.rush).toBeCloseTo(0.4); tap(w, { reload: true }); expect(w.weapon.reloading).toBeCloseTo(1.2 / 1.4, 1); run(w, 11); expect(w.weapon.fury).toBe(1)
  })
  it('Release: the label and Shred say when they work', () => {
    const w = reaping(['overfill', 'overBlast']); expect(w.reap!.label).toBe('Reap'); w.reap!.heal(20, w.tuning); expect(w.reap!.label).toBe('Q: Release'); tap(w, { special: true }); expect(w.player.over).toBe(0); expect(w.reap!.label).toBe('Reap')
    const v = arena({ weapon: ['drum', 'drumShred'] }), m = put(v, 0, 5, 0, 'stompers'); run(v, 1.5, { ...aimAt(v, m, 1.4), fire: true }); expect((v.rifle as Shotgun).shredded).toBeGreaterThan(0.15); run(v, 2.2); expect((v.rifle as Shotgun).shredded).toBe(0)
  })
  it('Drain Field: takes health from those near you and heals', () => {
    const w = reaping(['harvest', 'harvestDrain']); w.player.hp = 50; const m = put(w, 0, 4), far = put(w, 1, 12); run(w, 2); expect(lost(m)).toBeCloseTo(40, -1); expect(lost(far)).toBe(0); expect(w.player.hp).toBeGreaterThan(51)
  })
  it('Early Harvest: kills shorten the wait', () => { const w = reaping(['harvest', 'harvestEarly']); run(w, 5.1); const was = w.reap!.ready(w.tuning); kill(w, 0, 'stompers'); expect(w.reap!.ready(w.tuning) - was).toBeCloseTo((0.7 + 3) / 12, 1) })
})

describe('Blink tree', () => {
  const off = (movement: string[], tuning = {}) => arena({ movement }, tuning)
  it('Cut Through: damages what you pass, and nothing else', () => {
    const w = off(['cut']), a = put(w, 0, 2), b = put(w, 1, 4, 0.4, 'gunners'), c = put(w, 2, 3, 4); tap(w, { movement: true }); expect([lost(a), lost(b), lost(c)].map(Math.round)).toEqual([BLINK.cut, BLINK.cut, 0])
  })
  it('Chain Cut: a kill makes it ready at once', () => { const w = off(['cut', 'cutChain']); put(w, 0, 2, 0, 'scrappers', 36); tap(w, { movement: true }); expect(w.player.moves.stock).toBe(1); run(w, 0.3); tap(w, { movement: true }); expect(w.player.moves.stock).toBe(0) })
  it('Stagger: they stop for a second, then go on and cannot be stopped again at once', () => {
    const w = off(['cut', 'cutStagger']), m = put(w, 0, 2, 0, 'scrappers', 1e6, true); tap(w, { movement: true }); run(w, 0.3); const { x, z } = m; run(w, 0.5); expect(Math.hypot(m.x - x, m.z - z)).toBeLessThan(0.2); expect(m.attacking).toBe(false); run(w, 1); m.stun(1); expect(m.stunFor).toBe(0); expect(Math.hypot(m.x - x, m.z - z)).toBeGreaterThan(1)
  })
  it('Quick Load: two shells for each', () => { const w = off(['cut', 'cutLoad']); w.weapon.ammo = 1; put(w, 0, 2); put(w, 1, 4); tap(w, { movement: true }); expect(w.weapon.ammo).toBe(5) })
  it('Long Blink: nine metres where you look, up onto ledges; two with Second Charge', () => {
    const w = off(['long']), { z } = w.player; tap(w, { movement: true }); expect(z - w.player.z).toBeCloseTo(9, 1)
    const v = make({ fight: true, room: 1, movement: ['long'] }); v.fight!.nextIn(1e9); v.player.teleport(9.5, 0.05, 3); run(v, 0.1); tap(v, { yaw: Math.PI / 2, pitch: 0.75, movement: true }); run(v, 1); expect(v.player.y).toBeGreaterThan(2.9)
    const u = off(['long', 'longCharge']); expect(u.player.moves.label).toBe('Blink 2'); tap(u, { movement: true }); run(u, 0.3); tap(u, { movement: true }); expect(u.player.moves.stock).toBe(0)
  })
  it('Close In: lands in front of the machine you aim at', () => {
    const w = off(['long', 'longClose']), m = put(w, 0, 15, 0, 'stompers'); tap(w, { ...aimAt(w, m, 1.4), movement: true }); expect(w.player.z - m.z).toBeCloseTo(2.5 + 1.45, 0)
  })
  it('Ghost Walk: through a pillar, which stops the others', () => {
    const go = (movement: string[]) => { const w = off(movement); w.player.teleport(5.5, 0.05, 13); run(w, 0.1); tap(w, { movement: true }); return w.player.z }
    expect(go(['long', 'longGhost'])).toBeLessThan(5); expect(go(['long'])).toBeGreaterThan(10)
  })
  it('Rift: gathers small machines, slows big ones, and ends', () => {
    const w = off(['rift']); const a = put(w, 0, -3, 2, 'gunners', 1e6, true), b = put(w, 1, 1, -4, 'gunners', 1e6, true), big = put(w, 0, 4, 1, 'stompers', 1e6, true), at = { x: w.player.x, z: w.player.z }, far = (m: M) => Math.hypot(m.x - at.x, m.z - at.z)
    tap(w, { right: 1, movement: true }); run(w, 0.2); expect(big.slowFor).toBeGreaterThan(0); run(w, 0.7); expect(far(a)).toBeLessThan(2); expect(far(b)).toBeLessThan(2); run(w, 1); expect((w.player.moves as Blink).rifts.some((r) => r.on)).toBe(false)
  })
  it('Collapse explodes, Twin opens two, Deep lasts', () => {
    const w = off(['rift', 'riftBurst']), m = put(w, 0, 1.5); tap(w, { right: 1, movement: true }); run(w, 1.4); expect(lost(m)).toBe(0); run(w, 0.2); expect(lost(m)).toBeGreaterThan(60)
    const open = (movement: string[], after = 0.1) => { const v = off(movement); tap(v, { movement: true }); run(v, after); return (v.player.moves as Blink).rifts.filter((r) => r.on).length }
    expect(open(['rift', 'riftTwin'])).toBe(2); expect(open(['rift', 'riftDeep'], 3.5)).toBe(1); expect(open(['rift'], 3.5)).toBe(0)
  })
})

describe('Reaver in a run', () => {
  it('offers only its own upgrades, and every other card changes a number it uses', () => {
    for (let seed = 1; seed < 80; seed++) {
      const b = new Build(new Rng(seed), KITS.reaver)
      for (let n = 0; n < 9; n++) { const o = b.offer(); for (const c of o) { if (c.type === 'tree') expect(JSON.stringify(REAVER_TREES[c.category])).toContain(`"id":"${c.id}"`); if (c.type === 'stat') expect(['blastDamage', 'blastRadius', 'dualTime', 'dashTime']).not.toContain(c.up) } b.take(o[n % 3]!) }
    }
  })
  it('stat cards change its numbers', () => {
    const b = new Build(new Rng(1), KITS.reaver), out = { ...DEFAULT_TUNING }; for (const up of ['damage', 'specialCooldown', 'movementCooldown', 'reapTime', 'blinkDistance'] as const) b.take({ type: 'stat', category: 'stats', title: '', up })
    b.apply(DEFAULT_TUNING, out); expect(out.damage).toBeCloseTo(15.75); expect(out.reapCooldown).toBeCloseTo(11.28); expect(out.dashJumpCooldown).toBeCloseTo(1.692); expect(out.reapTime).toBeCloseTo(5.4); expect(out.blinkDistance).toBeCloseTo(5.4)
  })

  /** A plain player: keeps close, aims at the closest machine with some error, uses everything on cooldown. */
  const fight = (kit: 'vector' | 'reaver', wave: number, seed = 5, path: Partial<WorldOptions> = {}) => {
    const w = make({ kit, seed, fight: true, upgrades: true, wave, ...path }, { health: 1e6 }), rng = new Rng(seed); let i = 0, err = 0
    for (; i < 150 / DT && !w.offer && w.wonFor < 0; i++) {
      const p = w.player, eye = p.y + PLAYER.eye, c = { ...newCommand(), right: Math.sin(i * DT * 0.7) > 0 ? 1 : -1 }; let best = 1e9, to: { x: number; y: number; z: number } | null = null
      for (const m of w.fight!.machines) if (m.alive) { const d = Math.hypot(m.x - p.x, m.z - p.z); if (d < best && w.physics.sees(p.x, eye, p.z, m.x, m.centerY, m.z)) { best = d; to = { x: m.x, y: m.centerY, z: m.z } } }
      if (i % 24 === 0) err = rng.next() < 0.3 ? 0.12 : 0
      c.forward = kit === 'reaver' ? (best > 6 ? 1 : 0) : 0.5
      if (to) { c.yaw = Math.atan2(p.x - to.x, p.z - to.z) + err; c.pitch = Math.atan2(to.y - eye, best); c.fire = kit === 'vector' || best < 16; c.alt = i % 90 === 0; c.special = i % 200 === 0; c.movement = i % 260 === 0 && best > 6 } else c.yaw = i * DT
      if (best < 3) c.melee = true
      w.step(c); w.events.clear(); if (p.y < -5 || Math.abs(p.x) > 60) throw new Error('left the room')
    }
    const r = { s: Math.round(i * DT), hash: w.hash() }; w.dispose(); return r
  }
  it.each([3, 6, 9, 10])('wave %d can be won in about the time Vector needs', (wave) => {
    const total = (kit: 'vector' | 'reaver') => [5, 6].map((s) => fight(kit, wave, s).s).reduce((a, b) => a + b) / 2, r = total('reaver'), v = total('vector'); process.stdout.write(`wave ${wave}: Reaver ${r} s, Vector ${v} s\n`); expect(r / v).toBeLessThan(2); expect(r / v).toBeGreaterThan(0.4)
  }, 60000)
  it('says how strong every shotgun path is on a big machine, and each beats the plain gun', () => {
    const dps = (path: string, weak = false) => { const w = arena({ weapon: path.split(' ').filter(Boolean) }), m = put(w, 0, 4, 0, 'gunners'), at = aimAt(w, m, weak ? 2.45 : 1.2), alt = /both|slug/.test(path); run(w, 20, { ...at, [alt ? 'altHeld' : 'fire']: true }); const d = lost(m) / 20; w.dispose(); return Math.round(d) }
    const plain = dps(''), all = Object.fromEntries(['both', 'both bothPoint', 'drum', 'drum drumSpin', 'drum drumShred'].map((p) => [p, dps(p)])), slug = { slug: dps('slug', true), 'slug slugReturn': dps('slug slugReturn', true) }
    process.stdout.write(`sustained: plain ${plain}, ${Object.entries({ ...all, ...slug }).map(([k, v]) => `${k.split(' ').at(-1)} ${v}`).join(', ')} (slugs on the weak point)\n`)
    for (const v of Object.values(all)) { expect(v / plain).toBeGreaterThan(1.2); expect(v / plain).toBeLessThan(2.6) }
  }, 60000)
  it('every path plays the same twice', () => {
    const all = (Object.keys(REAVER_TREES) as (keyof typeof REAVER_TREES)[]).map((k) => REAVER_TREES[k].flatMap((v) => v.next!.map((n) => [v.id, n.id])))
    for (let i = 0; i < 9; i++) { const path = { weapon: all[0]![i]!, special: all[1]![i]!, movement: all[2]![i]! }; expect(fight('reaver', 4, i + 1, path).hash).toBe(fight('reaver', 4, i + 1, path).hash) }
  }, 60000)
})
