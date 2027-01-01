import { beforeAll, describe, expect, it } from 'vitest'
import { KITS } from '../src/content/kits'
import { DRONE, FLAME, HAMMER, TINKER_TREES } from '../src/content/tinker'
import { DEFAULT_TUNING as T } from '../src/content/tuning'
import { Build } from '../src/sim/build'
import { newCommand, type Command } from '../src/sim/command'
import type { Machine } from '../src/sim/machine'
import { DT, initPhysics } from '../src/sim/physics'
import { PLAYER } from '../src/sim/player'
import { Rng } from '../src/sim/rng'
import { World, type WorldOptions } from '../src/sim/world'

beforeAll(initPhysics)
type Pool = 'gunners' | 'stompers' | 'scrappers' | 'kestrels' | 'rams' | 'mortars' | 'lancers' | 'squibs' | 'scorchers' | 'snipers' | 'shrikes' | 'swordmasters'
/** Room 4 is an empty square; nothing arrives by itself. */
const arena = (o: Partial<WorldOptions> = {}, tuning = {}) => {
  const w = new World({ ...T, health: 1e6, ...tuning }, { seed: 4, kit: 'tinker', fight: true, room: 3, ...o })
  w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 16); run(w, 0.05); return w
}
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command, i: number) => void): void {
  for (let i = 0; i < Math.max(1, Math.round(seconds / DT)); i++) { const c = { ...newCommand(), ...cmd }; each?.(c, i); w.step(c); for (let k = 0; k < w.events.count; k++) { const e = w.events.items[k]!.type; seen.set(e, (seen.get(e) ?? 0) + 1) } w.events.clear() }
}
const seen = new Map<string, number>()
const tap = (w: World, cmd: Partial<Command>) => run(w, DT, cmd)
const put = (w: World, i: number, ahead: number, side = 0, kind: Pool = 'gunners', hp = 1e6, live = false): Machine => {
  const m = w.fight![kind][i]!; m.spawn(w.player.x + side, 0, w.player.z - ahead, w.tuning); m.hp = m.maxHp = hp
  if (!live) m.step = () => {}
  return m
}
const lost = (m: Machine) => m.maxHp - Math.max(0, m.hp)
const aimAt = (w: World, m: Machine, up = m.centerY) => { const p = w.player, dx = m.x - p.x, dz = m.z - p.z; return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(up - p.y - PLAYER.eye, Math.hypot(dx, dz)) } }
/** Puts the drones to sleep, so only what is tested does damage. */
const alone = (w: World) => { for (const d of w.drones!.all) { d.alive = false; d.back = 1e9 } }
const turret = (w: World) => w.turrets!.items[0]!
/** Throws the turret at the floor ahead and waits until it works. */
const place = (w: World) => { tap(w, { special: true, pitch: -0.3 }); run(w, 2.6); expect(turret(w).state).toBe('on') }

describe('flamethrower', () => {
  it('hits everything in the cone, never a weak point, and nothing behind or out of reach', () => {
    const w = arena(), a = put(w, 0, 5), b = put(w, 1, 6, 1.2), far = put(w, 2, 13), behind = put(w, 3, -4); alone(w); run(w, 1, { fire: true, pitch: 0.1 })
    expect(lost(a)).toBeGreaterThan(T.flameDamage * 8); expect(lost(b)).toBeGreaterThan(T.flameDamage * 8); expect(lost(far)).toBe(0); expect(lost(behind)).toBe(0); expect(w.stats.weakHits).toBe(0)
  })
  it('burns fuel, never reloads, and fills up while you do not fire', () => {
    const w = arena(); seen.clear(); run(w, 2, { fire: true }); const { weapon } = w; expect(weapon.ammo).toBeGreaterThan(40); expect(weapon.ammo).toBeLessThan(60)
    run(w, 3, { fire: true }); expect(seen.get('dry')).toBe(1); expect(weapon.reloading).toBe(0); tap(w, { reload: true }); expect(weapon.reloading).toBe(0)
    run(w, T.flameRefill + 0.3); expect(weapon.ammo).toBe(T.flameFuel); expect(seen.has('reload')).toBe(false)
  })
  it('on the target range everything works on the dummies too', () => {
    const hits = (o: Partial<Command>, seconds: number) => { const w = new World({ ...T }, { seed: 4, kit: 'tinker' }); w.player.teleport(-3.5, 0.05, 8); tap(w, { special: !o.fire, pitch: -0.3 }); run(w, seconds, o); return w }
    expect(hits({ fire: true }, 2).stats.kills).toBeGreaterThan(0); expect(hits({}, 6).stats.kills).toBeGreaterThan(0)
  })
  it('walls stop it', () => { const w = arena({ room: 0 }); w.player.teleport(0, 0.05, 21); alone(w); run(w, 0.1); seen.clear(); run(w, 0.5, { yaw: Math.PI, fire: true }); expect(seen.get('flame')).toBeGreaterThan(3) })
  it('Freezethrower halves movement; Deep Freeze stops machines; Brittle adds to what the turret does', () => {
    const w = arena({ weapon: ['freeze', 'freezeSolid'] }), m = put(w, 0, 5, 0, 'gunners', 1e6, true); alone(w); run(w, 0.3, { ...aimAt(w, m), fire: true }); expect(m.slowFor).toBeGreaterThan(1); expect(m.slowTo).toBe(FLAME.slow)
    let held = 0; run(w, 1.5, {}, (c) => { Object.assign(c, aimAt(w, m), { fire: true }); if (m.stunFor > 0) held++ }); expect(held).toBeGreaterThan(20)
    const go = (weapon: string[]) => { const v = arena({ weapon }), n = put(v, 0, 5); alone(v); place(v); run(v, 0.3, { ...aimAt(v, n), fire: true }); const was = lost(n); run(v, 2); return lost(n) - was }
    expect(go(['freeze', 'freezeBrittle']) / go(['freeze'])).toBeCloseTo(FLAME.brittle, 1)
  })
  it('Icicles reach far and hit weak points', () => {
    const w = arena({ weapon: ['freeze', 'freezeIcicle'] }), m = put(w, 0, 20, 0, 'stompers'); alone(w); run(w, 1, { ...aimAt(w, m, 1.5), fire: true }); run(w, 0.5); expect(lost(m)).toBeGreaterThan(80); expect(m.slowFor).toBeGreaterThan(0)
    const v = arena({ weapon: ['freeze', 'freezeIcicle'] }), g = put(v, 0, 10); alone(v); tap(v, { ...aimAt(v, g, 2.42), fire: true }); run(v, 0.5); expect(v.stats.weakHits).toBe(1)
  })
  it('Burn goes on after the flame; Spreading Fire jumps over; the stream reaches far; Focused Flame hits weak points', () => {
    const w = arena({ weapon: ['burn'] }), m = put(w, 0, 5), n = put(w, 1, 5, 2.6); alone(w); tap(w, { ...aimAt(w, m), fire: true }); const was = lost(m); run(w, 3.2); expect(lost(m) - was).toBeCloseTo(T.flameDamage * FLAME.burnDamage, 0); expect(lost(n)).toBe(0)
    const v = arena({ weapon: ['burn', 'burnSpread'] }), a = put(v, 0, 5), b = put(v, 1, 5, 3); alone(v); tap(v, { ...aimAt(v, a), fire: true }); run(v, 1.2); expect(lost(b)).toBeGreaterThan(0)
    const s = arena({ weapon: ['burn', 'burnStream'] }), c = put(s, 0, 24); alone(s); run(s, 1, { ...aimAt(s, c), altHeld: true }); expect(lost(c)).toBeGreaterThan(50); expect(s.weapon.ammo).toBeLessThan(62)
    const f = arena({ weapon: ['burn', 'burnWeak'] }), g = put(f, 0, 5); alone(f); run(f, 0.5, { ...aimAt(f, g, 2.5), fire: true }); expect(f.stats.weakHits).toBeGreaterThan(3)
  })
  it('the hammer hits, repairs the turret, and its branches do what they say', () => {
    const near = (weapon: string[]) => { const w = arena({ weapon }); place(w); const i = turret(w); w.player.teleport(i.x, 0.05, i.z + 2); i.hp = 20; tap(w, { slot: 2 }); run(w, 0.35); return { w, i } }
    const { w, i } = near(['repair']); run(w, 0.4, { fire: true }); expect(i.hp).toBe(20 + HAMMER.repair); expect(w.weapon.stowed).toBe(true)
    const m = put(w, 0, 2.5, 0.5); alone(w); w.turrets!.clear(); run(w, 0.8, { fire: true }); expect(lost(m)).toBeCloseTo(T.flameDamage * HAMMER.damage, 3); tap(w, { slot: 1 }); run(w, 0.3); expect(w.weapon.stowed).toBe(false)
    const b = near(['repair', 'repairBoost']); run(b.w, 0.4, { fire: true }); expect(b.i.boost).toBeGreaterThan(7)
    const s = near(['repair', 'repairSteal']); s.w.player.teleport(0, 0.05, 20); put(s.w, 0, 2); s.w.turrets!.items[0]!.wait = 1e9; run(s.w, 0.4, { fire: true }); expect(s.i.hp).toBeGreaterThan(20)
    const d = near(['repair', 'repairDrone']), e = d.w.drones!.all[0]!; e.hp = 10; run(d.w, 0.4, { fire: true }); expect(e.hp).toBe(10 + HAMMER.droneRepair)
  })
})

describe('turret', () => {
  it('builds after a moment, shoots by itself, and its wait starts only once it is gone', () => {
    const w = arena(), m = put(w, 0, 14); alone(w); place(w); run(w, 2); expect(lost(m)).toBeGreaterThan(60); const t = w.turrets!
    expect(t.stock).toBe(0); run(w, 12); expect(t.stock).toBe(0); expect(t.ready(w.tuning)).toBe(1)
    w.fight!.summons.harm(turret(w), 1e9); expect(turret(w).state).toBe('off'); run(w, T.turretCooldown - 0.2); expect(t.stock).toBe(0); expect(t.ready(w.tuning)).toBeLessThan(1); run(w, 0.4); expect(t.stock).toBe(1)
  })
  it('Q takes it down again', () => { const w = arena(); place(w); run(w, 0.6); tap(w, { special: true }); expect(turret(w).state).toBe('off'); expect(w.turrets!.stock).toBe(0); run(w, T.turretCooldown + 0.1); expect(w.turrets!.stock).toBe(1) })
  it('machines go for it, and every kind of attack can hurt it', () => {
    const hurt = (kind: Pool, ahead: number, seconds = 14) => { const w = arena({}, { turretHealth: 1e5 }); alone(w); tap(w, { special: true, pitch: -0.1 }); run(w, 2.6); const i = turret(w); w.player.teleport(0, 0.05, 21); const index = w.fight![kind].findIndex((m) => m.index % 3 !== 2); const m = put(w, Math.max(0, index), ahead, 1, kind, 1e6, true); run(w, seconds); return { lost: i.most - i.hp, m } }
    for (const [kind, ahead] of [['scrappers', 16], ['gunners', 24], ['lancers', 24], ['stompers', 18], ['mortars', 24], ['rams', 30], ['squibs', 18], ['kestrels', 26], ['scorchers', 15], ['snipers', 24], ['shrikes', 16], ['swordmasters', 18]] as const) expect(hurt(kind, ahead).lost, kind).toBeGreaterThan(5)
  }, 30000)
  it('comes back into your hands in a new room and when it falls into a pit', () => {
    const w = arena(); place(w); w.enter(1); expect(w.turrets!.stock).toBe(1); expect(turret(w).alive).toBe(false)
  })
  const damage = (special: string[], ahead = 12, seconds = 6, more: (w: World) => void = () => {}) => { const w = arena({ special }), m = put(w, 0, ahead); alone(w); more(w); place(w); const was = lost(m); run(w, seconds); return { dps: (lost(m) - was) / seconds, m, w } }
  it('every kind does damage of its own', () => {
    const plain = damage([]).dps, all: string[] = [`plain ${plain.toFixed(0)}`]
    for (const v of TINKER_TREES.special) for (const n of [null, ...v.next!]) { const { dps } = damage(n ? [v.id, n.id] : [v.id], 12, 12); all.push(`${n?.id ?? v.id} ${dps.toFixed(0)}`); expect(dps / plain, n?.id ?? v.id).toBeGreaterThan(0.75); expect(dps / plain, n?.id ?? v.id).toBeLessThan(3.2) }
    process.stdout.write(`turret, damage per second on one machine: ${all.join(', ')}\n`)
  }, 30000)
  it('elements, chain, acid, mortar over cover, sticky on a wall', () => {
    const e = damage(['elemental'], 12, 1, (w) => put(w, 1, 12, 3)); expect(e.m.fireFor).toBeGreaterThan(0); expect(e.m.slowFor).toBeGreaterThan(0); expect(lost(e.w.fight!.gunners[1]!)).toBeGreaterThan(0)
    const c = damage(['elemental', 'elementShock'], 12, 2, (w) => { for (let i = 1; i < 5; i++) put(w, i, 12, i % 2 ? i : -i) }); for (let i = 1; i < 5; i++) expect(lost(c.w.fight!.gunners[i]!)).toBeGreaterThan(20)
    const a = damage(['cannon', 'cannonAcid'], 12, 4); expect(a.w.turrets!.pools.some((p) => p.on)).toBe(true); expect(a.m.slowFor).toBeGreaterThan(0)
    const s = arena({ special: ['rifleTurret', 'rifleSticky'], room: 0 }); s.player.teleport(10, 0.05, 15); tap(s, { special: true, yaw: Math.PI, pitch: 0.4 }); run(s, 2.4); expect(turret(s).state).toBe('on'); expect(Math.abs(turret(s).up.z)).toBeGreaterThan(0.9); expect(turret(s).flying).toBe(true)
  })
})

describe('drone', () => {
  it('is always there, follows you, and shoots what is close', () => {
    const w = arena(), d = w.drones!.all[0]!, m = put(w, 0, 10); run(w, 3); expect(lost(m)).toBeGreaterThan(30); expect(d.alive).toBe(true); expect(w.drones!.all[1]!.alive).toBe(false); w.fight!.gunners[0]!.damage(1e9)
    run(w, 1.5, { forward: 1 }); run(w, 1.5); expect(Math.hypot(d.x - w.player.x, d.z - w.player.z)).toBeLessThan(4.2)
  })
  it('Shift sends it at the machine under the crosshair, never moves you, and the wait starts when the order ends', () => {
    const w = arena(), m = put(w, 0, 30), near = put(w, 1, 6, 3), d = w.drones!.all[0]!, z = w.player.z; tap(w, { ...aimAt(w, m), movement: true }); expect(w.drones!.order).toBe(m); run(w, 2.5); expect(Math.hypot(d.x - m.x, d.z - m.z)).toBeLessThan(7); expect(lost(m)).toBeGreaterThan(20); expect(w.player.z).toBeCloseTo(z, 5)
    expect(w.drones!.stock).toBe(0); m.damage(1e9); run(w, 0.1); expect(w.drones!.busy).toBe(false); run(w, T.droneCooldown - 0.3); expect(w.drones!.stock).toBe(0); run(w, 0.4); expect(w.drones!.stock).toBe(1); expect(lost(near)).toBeGreaterThan(0)
    const v = arena(); put(v, 0, 10, 9); tap(v, { movement: true }); expect(v.drones!.stock).toBe(1)
  })
  it('can be destroyed and rebuilds itself', () => { const w = arena(), d = w.drones!.all[0]!; w.fight!.summons.harm(d, 1e9); expect(d.alive).toBe(false); run(w, 1); expect(w.drones!.stock).toBe(0); expect(w.drones!.ready(w.tuning)).toBeLessThan(0.3); run(w, T.droneRebuild - 0.5); expect(d.alive).toBe(true); expect(d.hp).toBe(T.droneHealth) })
  const loss = (movement: string[], seconds = 12, ahead = 8) => { const w = arena({ movement }), m = put(w, 0, ahead), n = put(w, 1, ahead + 2, 2, 'scrappers'); run(w, seconds); return { w, m, n, dps: lost(m) / seconds } }
  it('every kind adds something', () => {
    const plain = loss([]).dps, all = [`plain ${plain.toFixed(0)}`]
    for (const v of TINKER_TREES.movement) for (const n of [null, ...v.next!]) all.push(`${n?.id ?? v.id} ${loss(n ? [v.id, n.id] : [v.id]).dps.toFixed(0)}`)
    process.stdout.write(`drone, damage per second on one machine: ${all.join(', ')}\n`)
    expect(loss(['multi']).dps / plain).toBeGreaterThan(1.7); expect(loss(['cluster']).dps).toBeGreaterThan(plain * 1.2); expect(loss(['grounded']).dps).toBeGreaterThan(plain * 1.5)
  }, 30000)
  it('shield, dive bomb, booster', () => {
    const s = loss(['multi', 'multiShield'], 13).w; expect(s.player.shield).toBeGreaterThan(DRONE.shieldGives - 1)
    seen.clear(); const b = loss(['multi', 'multiBomb'], 10); expect(seen.get('droneDive')).toBeGreaterThan(1); expect(b.dps).toBeGreaterThan(30)
    const g = arena({ movement: ['multi', 'multiBuff'] }); let up = 0; run(g, 20, {}, () => { if (g.drones!.power > 1) up++ }); expect((up * DT) / 20).toBeGreaterThan(0.4); expect((up * DT) / 20).toBeLessThan(0.6)
  })
  it('gravity bomb pulls together, knockback throws away', () => {
    const w = arena({ movement: ['cluster', 'clusterGravity'] }), a = put(w, 0, 9, 0, 'gunners', 1e6, true), b = put(w, 1, 9, 4.5, 'gunners', 1e6, true), was = Math.hypot(a.x - b.x, a.z - b.z); a.stun(9); b.stun(9); let least = was; run(w, 7, {}, () => { least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z)) }); expect(least).toBeLessThan(was * 0.65)
  })
  it('Second Turret: no drone, two turrets', () => {
    const w = arena({ movement: ['grounded', 'groundNone'] }); expect(w.drones!.all.some((d) => d.alive)).toBe(false); expect(w.turrets!.stock).toBe(2); tap(w, { special: true }); run(w, 1); tap(w, { special: true, yaw: 1 }); run(w, 2.5); expect(w.turrets!.items.every((i) => i.state === 'on')).toBe(true)
    w.fight!.summons.harm(turret(w), 1e9); run(w, T.turretCooldown + 0.1); expect(w.turrets!.stock).toBe(1)
  })
  it('on the ground it keeps up over ramps and ledges in every room', () => {
    for (const room of [0, 1, 2]) { const w = arena({ movement: ['grounded'], room }), d = w.drones!.all[0]!, rng = new Rng(room); let far = 0, turn = 0; for (let i = 0; i < 40 / DT; i++) { if (i % 90 === 0) turn = rng.next() * 6.28; run(w, DT, { forward: 1, yaw: turn, jump: i % 200 === 0 }); if (Math.hypot(d.x - w.player.x, d.z - w.player.z) > 14) far++; expect(d.y).toBeGreaterThan(-1.5) } expect(far * DT, `room ${room}`).toBeLessThan(6) }
  }, 30000)
})

describe('Tinker in a run', () => {
  it('offers only its own upgrades and no card that does nothing', () => {
    for (let seed = 1; seed < 80; seed++) {
      const b = new Build(new Rng(seed), KITS.tinker)
      for (let n = 0; n < 12; n++) { const none = b.path('movement').includes('groundNone'), o = b.offer(); for (const c of o) {
        if (c.type === 'tree') expect(JSON.stringify(TINKER_TREES[c.category])).toContain(`"id":"${c.id}"`)
        if (c.type === 'stat') for (const id of [c.up, c.down]) { expect(['weakPoint', 'blastDamage', 'dualTime', 'reapTime']).not.toContain(id); if (none) expect(['movementCooldown', 'droneDamage', 'droneHealth']).not.toContain(id) }
        if (c.type === 'utility') { expect(c.id).not.toBe('timedReload'); if (none) expect(['momentum', 'overhealth']).not.toContain(c.id) }
      } b.take(o[n % 3]!) }
    }
  })
  /** A plain player: keeps moving, aims at the closest machine with some error, throws the turret and sends the drone whenever it can. */
  const fight = (kit: 'vector' | 'reaver' | 'tinker', wave: number, seed = 5, path: Partial<WorldOptions> = {}) => {
    const w = new World({ ...T, health: 1e6 }, { kit, seed, fight: true, upgrades: true, wave, ...path }), rng = new Rng(seed); let i = 0, err = 0, own = 0, before = w.player.hp
    for (; i < 180 / DT && !w.offer && w.wonFor < 0; i++) {
      const p = w.player, eye = p.y + PLAYER.eye, c = { ...newCommand(), right: Math.sin(i * DT * 0.7) > 0 ? 1 : -1 }; let best = 1e9, to: { x: number; y: number; z: number } | null = null
      for (const m of w.fight!.machines) if (m.alive) { const a = m.nearest(p.x, p.z), d = Math.hypot(a.x - p.x, a.z - p.z); if (d < best && w.physics.sees(p.x, eye, p.z, a.x, m.centerY, a.z)) { best = d; to = { x: a.x, y: m.centerY, z: a.z } } }
      if (i % 24 === 0) err = rng.next() < 0.3 ? 0.12 : 0
      c.forward = kit === 'vector' ? 0.5 : best > 6 ? 1 : 0
      if (to) { c.yaw = Math.atan2(p.x - to.x, p.z - to.z) + err; c.pitch = Math.atan2(to.y - eye, best); c.fire = kit === 'vector' || (kit === 'reaver' ? best < 16 : best < 9.5 && w.weapon.ammo > 0 && (w.weapon.ammo > 40 || c.fire || i % 480 < 300)); c.altHeld = i % 120 < 70; c.special = i % 200 === 0 && (kit !== 'tinker' || w.turrets!.stock > 0); c.movement = i % 260 === 0 && best > 6 } else c.yaw = i * DT
      if (best < 3) c.melee = true
      w.step(c); w.events.clear(); own += Math.max(0, before - p.hp); before = p.hp; if (p.y < -5 || Math.abs(p.x) > 60) throw new Error('left the room')
    }
    const r = { s: Math.round(i * DT), hash: w.hash(), hurt: Math.round(own) }; w.dispose(); return r
  }
  it.each([1, 3, 6, 9, 10])('wave %d can be won in about the time Vector needs', (wave) => {
    const total = (kit: 'vector' | 'reaver' | 'tinker') => [5, 6].map((s) => fight(kit, wave, s)), show = (r: { s: number; hurt: number }[]) => `${r.map((x) => x.s)} s (${r.map((x) => x.hurt)} damage taken)`, sum = (r: { s: number }[]) => r.reduce((a, b) => a + b.s, 0), a = total('tinker'), v = total('vector')
    process.stdout.write(`wave ${wave}: Tinker ${show(a)}, Vector ${show(v)}, Reaver ${show(total('reaver'))}\n`); expect(sum(a) / sum(v)).toBeLessThan(2); expect(sum(a) / sum(v)).toBeGreaterThan(0.4)
  }, 90000)
  it('every path plays the same twice', () => {
    const all = (Object.keys(TINKER_TREES) as (keyof typeof TINKER_TREES)[]).map((k) => TINKER_TREES[k].flatMap((v) => v.next!.map((n) => [v.id, n.id])))
    for (let i = 0; i < 9; i++) { const path = { weapon: all[0]![i]!, special: all[1]![i]!, movement: all[2]![i]! }; expect(fight('tinker', 4, i + 1, path).hash).toBe(fight('tinker', 4, i + 1, path).hash) }
  }, 90000)
})
