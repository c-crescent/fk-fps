import { beforeAll, describe, expect, it } from 'vitest'
import { KITS } from '../src/content/kits'
import { ARMS, BLINK, REAP, REAVER_TREES } from '../src/content/reaver'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { STATS } from '../src/content/upgrades'
import type { ShieldArm, SwordArm, TwinArm } from '../src/sim/arms'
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
    for (let room = 0; room < 4; room++) for (const movement of [[], ['nova', 'novaPower'], ['tracer', 'tracerDecoy'], ['tracer', 'tracerCharge']]) {
      const w = make({ fight: true, room, wave: 3, movement }, { blinkCooldown: 0.05, health: 1e6 }), rng = new Rng(room + 1); let yaw = 0, pitch = 0
      for (let i = 0; i < 2400; i++) {
        if (i % 30 === 0) { yaw = rng.next() * 6.3; pitch = rng.range(-0.5, 0.9) }
        w.step({ ...newCommand(), forward: 1, yaw, pitch, movement: i % (movement[1] === 'tracerCharge' ? 130 : 15) === 0 }); w.events.clear(); const p = w.player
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
  const armed = (weapon: string[], tuning = {}, room = 3) => arena({ weapon, room }, tuning), front = (w: World) => (w as unknown as { hurt(a: number, x: number, z: number): void }).hurt
  /** Something hits the player from `ahead` metres in front (or behind, below 0). */
  const struck = (w: World, amount: number, ahead = 5, aside = 0) => front(w)(amount, w.player.x + aside, w.player.z - ahead)
  const shield = (w: World) => (w.rifle as Shotgun).arm as ShieldArm, sword = (w: World) => (w.rifle as Shotgun).arm as SwordArm, twin = (w: World) => ((w.rifle as Shotgun).arm as TwinArm).twin
  const HOLD = { altHeld: true }, BOTH = { altHeld: true, fire: true }

  it('Shield: stops everything from the front only, and no shooting behind it', () => {
    const w = armed(['shield']); run(w, 0.1, HOLD); struck(w, 40); expect(w.player.hp).toBe(100); expect(shield(w).hp).toBe(60); struck(w, 10, -5); expect(w.player.hp).toBe(90); struck(w, 10, 0, 5); expect(w.player.hp).toBe(80)
    run(w, 1, BOTH); expect(w.stats.shots).toBe(0); run(w, 0.1, { fire: true }); expect(w.stats.shots).toBe(1); struck(w, 10); expect(w.player.hp).toBe(70)
  })
  it('Shield: breaks, is gone for a while, and comes back whole; lowered, it mends', () => {
    const w = armed(['shield']); run(w, 0.1, HOLD); struck(w, 1000); expect(w.player.hp).toBe(100); expect(shield(w).gone).toBeGreaterThan(0); run(w, 1, HOLD); struck(w, 10); expect(w.player.hp).toBe(90)
    run(w, 7.2); expect(shield(w).usable).toBe(true); expect(shield(w).hp).toBe(100); run(w, 0.1, HOLD); struck(w, 50); run(w, 2.5); expect(shield(w).hp).toBe(50); run(w, 1.6); expect(shield(w).hp).toBeGreaterThan(70)
    run(w, 6, HOLD); expect(shield(w).hp).toBeLessThan(90)
  })
  it('Shield: real attacks are stopped, but not electric floors', () => {
    const w = armed(['shield']), g = put(w, 0, 8, 0, 'gunners', 1e6, true); w.fight!.nextIn(1e9); run(w, 6, HOLD, (c) => Object.assign(c, aimAt(w, g, 1.2))); expect(w.player.hp).toBe(100); expect(shield(w).hp).toBeLessThan(100)
    ;(w as unknown as { hurtBelow(a: number, x: number, z: number): void }).hurtBelow(10, w.player.x, w.player.z - 1); expect(w.player.hp).toBe(90)
  })
  it('Shield: holding fire and then raising it does not use Throw or Vault', () => { const w = armed(['shield', 'shieldVault']); run(w, 0.5, { fire: true }); run(w, 0.3, BOTH); expect(shield(w).up).toBe(true); expect(w.player.grounded).toBe(true) })
  it('Throw: hits, bounces into another machine however it moves, and comes back', () => {
    const w = armed(['shield', 'shieldThrow']), a = put(w, 0, 8), b = put(w, 1, 9, 6), c = put(w, 2, 9, -9); run(w, 0.2, HOLD); tap(w, { ...aimAt(w, a, 1), ...BOTH }); expect(shield(w).disc).not.toBeNull(); run(w, 0.2, BOTH); struck(w, 10); expect(w.player.hp).toBe(90); expect(w.stats.shots).toBe(0)
    run(w, 1.6); expect([a, b, c].map((m) => Math.round(lost(m)))).toEqual([90, 90, 0]); expect(shield(w).disc).toBeNull(); expect(shield(w).usable).toBe(true)
  })
  it('Throw: off a wall it finds a machine too, and returns when there is none', () => {
    const w = armed(['shield', 'shieldThrow']); w.player.teleport(0, 0.05, 18); run(w, 0.1); const a = put(w, 0, 0, 5); run(w, 0.2, { ...HOLD, yaw: Math.PI }); tap(w, { ...BOTH, yaw: Math.PI }); run(w, 1.5); expect(lost(a)).toBeCloseTo(90); expect(shield(w).usable).toBe(true)
    const v = armed(['shield', 'shieldThrow']); run(v, 0.2, HOLD); tap(v, BOTH); run(v, 3); expect(shield(v).usable).toBe(true)
  })
  it('Vault: a leap forward that hurts where it lands, then a wait', () => {
    const w = armed(['shield', 'shieldVault']), { z } = w.player, a = put(w, 0, 9.5, 2.5), far = put(w, 1, 3, 8); run(w, 0.1, HOLD); tap(w, BOTH); let top = 0; run(w, 1.2, HOLD, () => { top = Math.max(top, w.player.y) }); expect(top).toBeGreaterThan(1); expect(z - w.player.z).toBeGreaterThan(7); expect(lost(a)).toBeGreaterThan(60); expect(lost(far)).toBe(0)
    const at = w.player.y; tap(w, BOTH); run(w, 0.2, HOLD); expect(w.player.y).toBeCloseTo(at, 1)
  })
  it('Enhanced: shoots with the shield up', () => { const w = armed(['shield', 'shieldFire']); run(w, 1, BOTH); struck(w, 10); expect(w.player.hp).toBe(100); expect(w.stats.shots).toBe(2) })

  const OUT = { slot: 2 } as const, GUN = { slot: 1 } as const, CUT = { fire: true, pitch: 1.2 }
  const drawn = (path: string[]) => { const w = armed(path); tap(w, OUT); run(w, 0.3); return w }

  it('Sword: 2 takes it out and 1 brings the shotgun back; neither works at the same time', () => {
    const w = armed(['sword']), a = put(w, 0, 2); run(w, 0.5, { altHeld: true }); expect(lost(a)).toBe(0); expect(sword(w).out).toBe(false)
    tap(w, OUT); expect(sword(w).out).toBe(true); run(w, 2, CUT); expect(w.stats.shots).toBe(0); expect(lost(a)).toBeGreaterThan(200)
    const had = lost(a); tap(w, GUN); run(w, 0.2, CUT); expect(w.stats.shots).toBe(0); run(w, 0.3, CUT); expect(w.stats.shots).toBe(1); expect(lost(a)).toBe(had)
    const v = make(); tap(v, OUT); run(v, 0.3, { fire: true }); expect(v.stats.shots).toBe(1)
  })
  it('Sword: a slow cut that lands after a wind-up, on everything in a wide arc', () => {
    const w = drawn(['sword']), a = put(w, 0, 2, 0.8), side = put(w, 1, 0, 3), back = put(w, 2, -2.5), far = put(w, 3, 6), all = () => [a, side, back, far].map((m) => Math.round(lost(m)))
    tap(w, CUT); run(w, 0.25); expect(all()).toEqual([0, 0, 0, 0]); run(w, 0.15); expect(all()).toEqual([240, 240, 0, 0]); run(w, 3, CUT); expect(lost(a)).toBeCloseTo(240 * 4)
  })
  it('Sword: a reload waits while the shotgun is away; changing weapons drops a cut', () => {
    const w = armed(['sword']), a = put(w, 0, 2); w.weapon.ammo = 2; tap(w, { reload: true }); run(w, 0.5); const left = w.weapon.reloading; expect(left).toBeGreaterThan(0.5); tap(w, OUT); run(w, 3); expect(w.weapon.ammo).toBe(2); expect(w.weapon.reloading).toBeCloseTo(left, 1)
    tap(w, CUT); run(w, 0.1); tap(w, GUN); run(w, 0.24); expect(lost(a)).toBe(0); run(w, 0.8); expect(w.weapon.ammo).toBe(6)
  })
  it('Two Swords: faster and stronger over time, with a shorter reach', () => {
    const go = (path: string[], ahead: number) => { const w = drawn(path), m = put(w, 0, ahead); run(w, 6, CUT); return lost(m) }
    expect(go(['sword', 'swordTwo'], 2) / go(['sword'], 2)).toBeGreaterThan(1.4); expect(go(['sword'], 3.5)).toBeGreaterThan(0); expect(go(['sword', 'swordTwo'], 3.5)).toBe(0)
    const w = drawn(['sword', 'swordTwo']), m = put(w, 0, 2); tap(w, CUT); run(w, 0.13); expect(lost(m)).toBeCloseTo(180)
  })
  it('Reloading Cuts: 3 shells for every machine cut, never more than fit', () => {
    const w = drawn(['sword', 'swordFeed']); put(w, 0, 2); w.weapon.ammo = 1; tap(w, CUT); run(w, 0.5); expect(w.weapon.ammo).toBe(4); put(w, 1, 2, 1); tap(w, { ...CUT }); run(w, 1); tap(w, CUT); run(w, 0.5); expect(w.weapon.ammo).toBe(6)
    const v = drawn(['sword']); put(v, 0, 2); v.weapon.ammo = 1; run(v, 2, CUT); expect(v.weapon.ammo).toBe(1)
  })
  it('Dash Cut: far, through machines small and big, never through walls, then a wait; only with the sword out', () => {
    const DASH = { altHeld: true }, w = drawn(['sword', 'swordDash']), { z } = w.player, a = put(w, 0, 2.5), b = put(w, 0, 6.5, 0, 'stompers'); run(w, 0.4, DASH); expect(z - w.player.z).toBeGreaterThan(11.5); expect(lost(a)).toBeCloseTo(240); expect(lost(b)).toBeCloseTo(240)
    const at = w.player.z; run(w, 1); tap(w, DASH); run(w, 0.3); expect(Math.abs(w.player.z - at)).toBeLessThan(3); run(w, 3); tap(w, DASH); run(w, 0.3); expect(Math.abs(w.player.z - at)).toBeGreaterThan(5)
    const v = drawn(['sword', 'swordDash']); v.player.teleport(0, 0.05, 20); run(v, 0.1); run(v, 0.5, { ...DASH, yaw: Math.PI }); expect(v.player.z).toBeLessThanOrEqual(22 - PLAYER.radius)
    const g = armed(['sword', 'swordDash']), from = g.player.z; run(g, 0.5, DASH); expect(g.player.z).toBeCloseTo(from, 1)
  })

  it('Double: two guns, two magazines, and a longer reload', () => {
    const w = armed(['double']), m = put(w, 0, 3, 0, 'gunners'); tap(w, { ...aimAt(w, m, 1.2), ...HOLD }); expect(lost(m)).toBeCloseTo(150); expect([twin(w).ammo, w.weapon.ammo]).toEqual([5, 6]); tap(w, { ...aimAt(w, m, 1.2), fire: true }); expect([twin(w).ammo, w.weapon.ammo]).toEqual([5, 5])
    tap(w, { reload: true }); tap(w, { reload: true }); expect(w.weapon.reloading).toBeCloseTo(1.8, 1); expect(twin(w).reloading).toBeCloseTo(1.8, 1); run(w, 1.9); expect([twin(w).ammo, w.weapon.ammo]).toEqual([6, 6]); run(w, 6, HOLD); expect(w.weapon.ammo).toBe(6)
  })
  it('Double: each gun reloads on its own, and the other keeps firing', () => {
    const w = armed(['double']); w.weapon.ammo = 4; twin(w).ammo = 2; tap(w, { reload: true }); expect(twin(w).reloading).toBeGreaterThan(0); expect(w.weapon.reloading).toBe(0); run(w, 1, { fire: true }); expect(w.weapon.ammo).toBe(2); expect(twin(w).reloading).toBeGreaterThan(0)
    tap(w, { reload: true }); expect(w.weapon.reloading).toBeGreaterThan(1.7); run(w, 0.9); expect(twin(w).ammo).toBe(6); expect(w.weapon.reloading).toBeGreaterThan(0); run(w, 0.5, HOLD); expect(twin(w).ammo).toBe(5); run(w, 1); expect(w.weapon.ammo).toBe(6)
    const v = armed(['double']); v.weapon.ammo = 1; run(v, 0.8, { fire: true }); expect(v.weapon.reloading).toBeGreaterThan(0); expect(twin(v).reloading).toBe(0); run(v, 0.1, HOLD); expect(twin(v).ammo).toBe(5)
  })
  it('Double: Bloodlust counts for both guns', () => { const w = arena({ weapon: ['double'] }); w.reap!.rush = 0.4; run(w, 0.02); expect(twin(w).fury).toBeCloseTo(1.4) })
  it('Long Shot: both at once, tight, and each still fires alone', () => {
    const at = (d: number, cmd: Partial<Command>) => { const w = armed(['double', 'doubleLong']); w.player.teleport(0, 0.05, 20); run(w, 0.1); const m = put(w, 0, d, 0, 'gunners'); run(w, 0.1, { ...aimAt(w, m, 1.2), ...cmd }); return { hit: lost(m), ammo: [twin(w).ammo, w.weapon.ammo], shots: w.stats.shots } }
    const both = at(20, BOTH), one = at(20, { fire: true }); expect(both.ammo).toEqual([5, 5]); expect(both.shots).toBe(1); expect(one.ammo).toEqual([6, 5]); expect(both.hit).toBeGreaterThan(one.hit * 3.5); expect(at(3, BOTH).hit).toBeCloseTo(300); expect(at(3, HOLD).ammo).toEqual([5, 6])
    const w = armed(['double', 'doubleLong']); run(w, 0.02, { fire: true }); run(w, 0.1); expect(w.stats.shots).toBe(1); run(w, 0.8); run(w, 0.02, { fire: true }); run(w, 0.05, BOTH); expect([twin(w).ammo, w.weapon.ammo]).toEqual([5, 4]); run(w, 0.8, { fire: true }); expect(w.weapon.ammo).toBe(4)
  })
  it('Throwaway: each reload throws that gun, which explodes, and a full one follows', () => {
    const w = armed(['double', 'doubleToss']), m = put(w, 0, 6, 0, 'gunners'); w.weapon.ammo = 1; run(w, 0.02, { yaw: 2, fire: true }); run(w, 0.8); expect(lost(m)).toBeGreaterThan(100); expect(w.weapon.reloading).toBeGreaterThan(0); expect(twin(w).ammo).toBe(6); run(w, 1.9); expect(w.weapon.ammo).toBe(6)
    const v = armed(['double', 'doubleToss']), n = put(v, 0, 6, 0, 'gunners'); v.weapon.ammo = twin(v).ammo = 3; tap(v, { reload: true }); tap(v, { reload: true }); run(v, 1); expect(lost(n)).toBeGreaterThan(250); const was = lost(n); run(v, 3); expect(lost(n)).toBe(was)
  })
  it('Back Blast: hits what is behind you and launches you up and forward, below the beams', () => {
    const w = armed(['double', 'doubleBack']), behind = put(w, 0, -3, 0, 'gunners'), ahead = put(w, 1, 9, 5, 'gunners'), { z } = w.player; let top = 0; run(w, 0.05, BOTH); run(w, 1, {}, () => { top = Math.max(top, w.player.y) }); expect(lost(behind)).toBeGreaterThan(200); expect(lost(ahead)).toBe(0); expect(top).toBeGreaterThan(1.2); expect(z - w.player.z).toBeGreaterThan(5); expect([twin(w).ammo, w.weapon.ammo]).toEqual([5, 5])
    for (let i = 0; i < 900; i++) { w.weapon.ammo = twin(w).ammo = 6; w.step({ ...newCommand(), ...(i % 20 < 6 ? BOTH : {}), yaw: i / 60 }); expect(w.player.y).toBeLessThan(ARMS.backCeiling + 0.6) }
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
  it('Release: the label says when it works', () => {
    const w = reaping(['overfill', 'overBlast']); expect(w.reap!.label).toBe('Reap'); w.reap!.heal(20, w.tuning); expect(w.reap!.label).toBe('Q: Release'); tap(w, { special: true }); expect(w.player.over).toBe(0); expect(w.reap!.label).toBe('Reap')
  })
  it('Drain Field: takes health from those near you and heals', () => {
    const w = reaping(['harvest', 'harvestDrain']); w.player.hp = 50; const m = put(w, 0, 4), far = put(w, 1, 12); run(w, 2); expect(lost(m)).toBeCloseTo(40, -1); expect(lost(far)).toBe(0); expect(w.player.hp).toBeGreaterThan(51)
  })
  it('Early Harvest: kills shorten the wait', () => { const w = reaping(['harvest', 'harvestEarly']); run(w, 5.1); const was = w.reap!.ready(w.tuning); kill(w, 0, 'stompers'); expect(w.reap!.ready(w.tuning) - was).toBeCloseTo((0.7 + 3) / 12, 1) })
})

describe('Blink tree', () => {
  const off = (movement: string[], tuning = {}, more: Partial<WorldOptions> = {}) => arena({ movement, ...more }, tuning), B = { movement: true }
  const blink = (w: World) => w.player.moves as Blink, spare = (id: string, more = {}) => off(['spare', id], {}, more)
  it('Burst: hurts what is around where you land, not where you left', () => {
    const w = off(['nova']), a = put(w, 0, 6), b = put(w, 1, 5, 7), c = put(w, 2, -2); tap(w, B); expect(lost(a)).toBeGreaterThan(40); expect(lost(a)).toBeLessThanOrEqual(60); expect(lost(b)).toBe(0); expect(lost(c)).toBe(0)
  })
  it('Full Force: as much as a shotgun blast, and weapon damage counts', () => {
    const at = (tuning: object) => { const w = off(['nova', 'novaPower'], tuning), m = put(w, 0, 5.4); tap(w, B); return lost(m) }
    expect(at({})).toBeGreaterThan(120); expect(at({})).toBeLessThanOrEqual(150); expect(at({ shotgunDamage: 30 }) / at({})).toBeCloseTo(2)
  })
  it('Stun: holds them for a second, and not again at once; Launch: throws small ones up', () => {
    const w = off(['nova', 'novaStun']), m = put(w, 0, 6, 0, 'gunners', 1e6, true), big = put(w, 0, 7, 3, 'stompers', 1e6, true); tap(w, B); expect(m.stunFor).toBeGreaterThan(0.9); expect(big.stunFor).toBeGreaterThan(0.9); const { x, z } = m; run(w, 0.9); expect(Math.hypot(m.x - x, m.z - z)).toBeLessThan(0.3); run(w, 0.3); m.stun(1); expect(m.stunFor).toBe(0)
    const v = off(['nova', 'novaLaunch']), a = put(v, 0, 6, 0, 'scrappers', 1e6, true), b = put(v, 0, 7, 3, 'stompers', 1e6, true); let top = 0, high = 0; tap(v, B); run(v, 1, {}, () => { top = Math.max(top, a.y); high = Math.max(high, b.y) }); expect(top).toBeGreaterThan(0.9); expect(high).toBeLessThan(0.3)
  })
  it('Delayed: the tracer flies where you look; press again to go there, or never', () => {
    const w = off(['tracer']), { z } = w.player; tap(w, B); expect(w.player.z).toBeCloseTo(z, 1); run(w, 1); const at = blink(w).tracer!; expect(z - at.z).toBeCloseTo(14, 0); expect(at.y).toBeLessThan(0.3); const there = at.z; tap(w, B); expect(Math.abs(w.player.z - there)).toBeLessThan(0.3); expect(blink(w).tracer).toBeNull()
    const v = off(['tracer']); tap(v, B); run(v, 3.1); expect(blink(v).tracer).toBeNull(); expect(v.player.z).toBeCloseTo(z, 1); expect(blink(v).stock).toBe(0); run(v, 1.8); expect(blink(v).stock).toBe(1)
  })
  it('The wait for the next Blink starts when all of it is over: tracer, illusion, cover, charge', () => {
    for (const [path, lasts] of [[['tracer', 'tracerDecoy'], BLINK.decoyTime], [['tracer', 'tracerVanish'], BLINK.unseenTime], [['tracer', 'tracerCharge'], BLINK.chargeTime]] as const) {
      const w = off([...path]); tap(w, B); if (path[1] !== 'tracerCharge') { run(w, 0.5); tap(w, B) }
      run(w, lasts - 0.1); expect(blink(w).busy).toBe(true); run(w, 1.7); expect(blink(w).stock).toBe(0); run(w, 0.4); expect(blink(w).stock).toBe(1)
    }
  })
  it('Delayed: upwards onto a ledge, down along the floor, and it waits at walls', () => {
    const w = make({ fight: true, room: 1, movement: ['tracer'] }); w.fight!.nextIn(1e9); w.player.teleport(13, 0.05, 3); run(w, 0.1); const up = { yaw: Math.PI / 2, pitch: 0.6 }; tap(w, { ...up, ...B }); run(w, 0.55, up); tap(w, { ...up, ...B }); run(w, 1); expect(w.player.y).toBeGreaterThan(2.9)
    const v = off(['tracer']); tap(v, { pitch: -0.5, ...B }); run(v, 1); expect(blink(v).tracer!.y).toBeLessThan(0.3); expect(16 - blink(v).tracer!.z).toBeGreaterThan(10)
    const u = off(['tracer']); tap(u, { yaw: Math.PI, ...B }); run(u, 2.5); const t = blink(u).tracer!; expect(t.z - t.pz).toBeLessThan(0.01); tap(u, B); expect(u.player.z).toBeGreaterThan(20); expect(u.player.z).toBeLessThanOrEqual(22 - PLAYER.radius)
    const s = off(['tracer']); tap(s, { pitch: 1.5, ...B }); run(s, 2); expect(blink(s).tracer!.y).toBeLessThanOrEqual(BLINK.tracerCeiling)
  })
  it('Illusion: some machines go for it, and it stops their shots', () => {
    const w = off(['tracer', 'tracerDecoy']), at = { x: w.player.x, z: w.player.z }, near = put(w, 1, 3, 1, 'gunners', 1e6, true), far = put(w, 3, 24, 1, 'gunners', 1e6, true); w.player.hp = 1e4; tap(w, B); run(w, 1.1); tap(w, B); run(w, 0.05); expect(near.lured).toBe(true); expect(far.lured).toBe(false)
    expect(w.player.lure).toMatchObject(at); let hit = 0; for (let i = 0; i < 2.5 / DT; i++) { w.step(newCommand()); for (let k = 0; k < w.events.count; k++) { const e = w.events.items[k]!; if (e.type === 'boltWall' && Math.hypot(e.x - at.x, e.z - at.z) < 0.8) hit++ } w.events.clear() }
    expect(hit).toBeGreaterThan(0); run(w, 4); expect(near.lured).toBe(false)
  })
  it('Vanish: nobody begins an attack or knows where you are, for two seconds', () => {
    const w = off(['tracer', 'tracerVanish']); for (let i = 0; i < 3; i++) put(w, i, 12 + i, i * 2 - 2, 'gunners', 1e6, true); w.player.hp = 1e4; tap(w, B); run(w, 0.4); tap(w, B); const f = w.fight!, before = f.machines.filter((m) => m.attacking); let begun = 0
    run(w, 1.9, { right: 1 }, () => { begun += f.machines.filter((m) => m.attacking && !before.includes(m)).length }); expect(begun).toBe(0); expect(f.gunners[0]!.lured).toBe(true); run(w, 3); expect(f.gunners[0]!.lured).toBe(false); expect(f.gunners.slice(0, 3).some((g) => g.attacking || w.player.hp < 1e4)).toBe(true)
  })
  it('Stampede: three seconds where you look, small machines fly aside, and a press ends it', () => {
    const w = off(['tracer', 'tracerCharge']), { z } = w.player, a = put(w, 0, 5, 0.3, 'gunners', 1e6, true); tap(w, B); run(w, 0.6); expect(z - w.player.z).toBeGreaterThan(8); expect(blink(w).tracer).toBeNull(); expect(Math.hypot(a.x - 0.3, a.z - (z - 5))).toBeGreaterThan(3); run(w, 0.5, { yaw: 1.5 }); const { x } = w.player; run(w, 0.2, { yaw: 1.5 }); expect(x - w.player.x).toBeGreaterThan(2)
    tap(w, B); expect(blink(w).charging).toBe(0); run(w, 0.5); expect(Math.hypot(w.player.vx, w.player.vz)).toBeLessThan(1); tap(w, B); expect(blink(w).charging).toBe(0); const v = off(['tracer', 'tracerCharge']); tap(v, B); run(v, 2.9); expect(blink(v).charging).toBeGreaterThan(0); run(v, 0.2); expect(blink(v).charging).toBe(0)
  })
  it('Extra Charge: two Blinks', () => { const u = off(['spare']); expect(blink(u).label).toBe('Blink 2'); tap(u, B); run(u, 0.3); tap(u, B); expect(blink(u).stock).toBe(0); run(u, 3.6); expect(blink(u).stock).toBe(2) })
  it('Parry: the attack after a Blink sends a shot back, the one after that does not', () => {
    const go = (blinks: boolean) => { const w = spare('spareParry'), m = put(w, 0, 12, 0, 'gunners'); w.player.hp = 1e4; if (blinks) tap(w, { ...B, forward: -1 }); run(w, 0.1); const p = w.player; w.fight!.bolts.fire(m.x, 1.78, m.z, p, w.tuning, w.events); const b = w.fight!.bolts.items.find((i) => i.on)!; for (let i = 0; i < 200 && Math.abs(b.z - p.z) > 3.5; i++) tap(w, {}); tap(w, { fire: true, pitch: 1.4 }); run(w, 1.5); return { hurt: 1e4 - p.hp, back: lost(m) } }
    expect(go(true)).toEqual({ hurt: 0, back: 80 }); expect(go(false).hurt).toBeGreaterThan(0)
  })
  it('Stunning Hit and Pull: whatever the next attack hits, once', () => {
    const w = spare('spareStun'), m = put(w, 0, 8, 0, 'gunners', 1e6, true); w.player.hp = 1e4; tap(w, { ...B, forward: -1 }); expect(blink(w).edge).toBe('Stun'); tap(w, { ...aimAt(w, m, 1.2), fire: true }); expect(m.stunFor).toBeGreaterThan(0.9); expect(blink(w).edge).toBeNull()
    const v = spare('sparePull'), a = put(v, 0, 9, 0, 'gunners', 1e6, true); v.player.hp = 1e4; tap(v, B); const d = () => Math.hypot(a.x - v.player.x, a.z - v.player.z); tap(v, { ...aimAt(v, a, 1.2), fire: true }); run(v, 0.5); expect(d()).toBeLessThan(3.6); expect(d()).toBeGreaterThan(1.5)
    const u = spare('sparePull'), big = put(u, 0, 12, 0, 'stompers', 1e6, true); tap(u, { ...B, forward: -1 }); tap(u, { ...aimAt(u, big, 1.4), fire: true }); const was = big.z; run(u, 0.4); expect(big.z - was).toBeGreaterThan(1.5); expect(big.z - was).toBeLessThan(5)
  })
  it('the added effect also works with a sword and by hand', () => {
    const w = spare('spareStun', { weapon: ['sword'] }), m = put(w, 0, 6.5, 0, 'gunners', 1e6, true); tap(w, { slot: 2 }); run(w, 0.3); tap(w, B); tap(w, { fire: true }); run(w, 0.35); expect(m.stunFor).toBeGreaterThan(0.9)
    const v = spare('spareStun'), n = put(v, 0, 6.3, 0, 'gunners', 1e6, true); tap(v, B); tap(v, { melee: true }); expect(n.stunFor).toBeGreaterThan(0.9)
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
      if (to) { c.yaw = Math.atan2(p.x - to.x, p.z - to.z) + err; c.pitch = Math.atan2(to.y - eye, best); c.fire = kit === 'vector' || best < 16; c.alt = i % 90 === 0; c.altHeld = i % 120 < 70; c.special = i % 200 === 0; c.movement = i % 260 === 0 && best > 6 } else c.yaw = i * DT
      if (best < 3) c.melee = true
      if (path?.weapon?.[0] === 'sword') c.slot = best < 4 ? 2 : 1
      w.step(c); w.events.clear(); if (p.y < -5 || Math.abs(p.x) > 60) throw new Error('left the room')
    }
    const r = { s: Math.round(i * DT), hash: w.hash() }; w.dispose(); return r
  }
  it.each([3, 6, 9, 10])('wave %d can be won in about the time Vector needs', (wave) => {
    const total = (kit: 'vector' | 'reaver') => [5, 6].map((s) => fight(kit, wave, s).s).reduce((a, b) => a + b) / 2, r = total('reaver'), v = total('vector'); process.stdout.write(`wave ${wave}: Reaver ${r} s, Vector ${v} s\n`); expect(r / v).toBeLessThan(2); expect(r / v).toBeGreaterThan(0.4)
  }, 60000)
  it('says how strong every shotgun path is, and each adds something', () => {
    // One machine 2.5 m away with two others beside it, the way the class is meant to fight
    const dps = (path: string, cmd: (i: number) => Partial<Command>) => { const w = arena({ weapon: path.split(' ').filter(Boolean) }), m = put(w, 0, 2.5, 0, 'gunners'), at = aimAt(w, m, 1.2); run(w, 20, {}, (c, i) => Object.assign(c, at, cmd(i))); const d = lost(m) / 20; w.dispose(); return Math.round(d) }
    const both = () => ({ fire: true, altHeld: true }), fire = () => ({ fire: true }), cut = () => ({ fire: true, slot: 2 as const }), plain = dps('', fire)
    const all = { shieldFire: dps('shield shieldFire', both), shieldThrow: dps('shield shieldThrow', (i) => ({ fire: i % 340 > 12, altHeld: i % 340 < 24 })), sword: dps('sword', cut), swordTwo: dps('sword swordTwo', cut), swordFeed: dps('sword swordFeed', (i) => ({ fire: true, slot: i % 720 < 260 ? 2 : 1 })), double: dps('double', both), doubleLong: dps('double doubleLong', both), doubleToss: dps('double doubleToss', both) }
    process.stdout.write(`sustained on one machine: plain ${plain}, ${Object.entries(all).map(([k, v]) => `${k} ${v}`).join(', ')}\n`)
    for (const v of Object.values(all)) { expect(v / plain).toBeGreaterThan(0.95); expect(v / plain).toBeLessThan(2.6) }
  }, 60000)
  it('every path plays the same twice', () => {
    const all = (Object.keys(REAVER_TREES) as (keyof typeof REAVER_TREES)[]).map((k) => REAVER_TREES[k].flatMap((v) => v.next!.map((n) => [v.id, n.id])))
    for (let i = 0; i < 9; i++) { const path = { weapon: all[0]![i]!, special: all[1]![i]!, movement: all[2]![i]! }; expect(fight('reaver', 4, i + 1, path).hash).toBe(fight('reaver', 4, i + 1, path).hash) }
  }, 60000)
})
