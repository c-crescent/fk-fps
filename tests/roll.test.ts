import { beforeAll, describe, expect, it } from 'vitest'
import { DEADEYE_TREES, ROLL } from '../src/content/upgrades'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import type { Machine } from '../src/sim/machine'
import { DT, initPhysics } from '../src/sim/physics'
import { PLAYER } from '../src/sim/player'
import { World, type WorldOptions } from '../src/sim/world'

beforeAll(initPhysics)
/** `each` may change the command before every step. */
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command, i: number) => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { const c = { ...newCommand(), ...cmd }; each?.(c, i); w.step(c); w.events.clear() }
}
/** A fight with nobody in it, except who you put there. */
const arena = (movement: string[], o: Partial<WorldOptions> = {}, tuning = {}) => {
  const w = new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 4, kit: 'deadeye', fight: true, room: 3, movement, ...o })
  w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 15); run(w, 0.2); return w
}
type Kind = 'scorchers' | 'snipers' | 'shrikes' | 'squibs' | 'lancers' | 'magnets' | 'scrappers' | 'gunners' | 'stompers' | 'rams' | 'mortars' | 'kestrels'
/** A real machine, `ahead` metres in front of you, that behaves as usual. */
const add = (w: World, kind: Kind, ahead: number, aside = 0, hp = 1e6): Machine => { const m = w.fight![kind][0]!; m.spawn(w.player.x + aside, 0.05, w.player.z - ahead, w.tuning); m.hp = m.maxHp = hp; w.physics.step(); return m }
/** The same, but it only stands there. */
const put = (w: World, kind: Kind, i: number, ahead: number, aside = 0, hp = 1e6): Machine => {
  const m = w.fight![kind][i]!; m.spawn(w.player.x + aside, 0.05, w.player.z - ahead, w.tuning); m.hp = m.maxHp = hp
  m.step = ((dt: number, ctx: Parameters<Machine['step']>[1]) => m.hold(dt, ctx)) as Machine['step']; w.physics.step(); return m
}
const lost = (m: Machine) => m.maxHp - m.hp
const roll = (w: World, cmd: Partial<Command> = {}) => run(w, DT, { ...cmd, movement: true })
const hurt = (w: World, amount = 20) => { const hp = w.player.hp; w['hurt'](amount, 0, 0); return hp - w.player.hp }
/** Jumps, slams at the top, and waits for the floor. Returns the height of the fall. */
const slam = (w: World, y = 0) => {
  if (y) { w.player.place(w.player.x, y, w.player.z); w.player.vy = 0; w.player.sinceGround = 1; w.physics.step() } else run(w, 0.32, {}, (c, i) => { c.jump = i === 0 })
  const top = w.player.y; roll(w); expect(w.player.moves.slamming).toBe(true)
  for (let i = 0; i < 200 && w.player.moves.slamming; i++) run(w, DT)
  expect(w.player.moves.slamming).toBe(false); return top - w.player.y
}

describe('Double Roll', () => {
  /** How many rolls start while the key is pressed over and over for a moment. */
  const rolls = (nodes: string[]) => { const w = arena(nodes, {}, { rollCooldown: 5 }); let n = 0; run(w, 2, {}, (c, i) => { c.movement = i % 4 === 0; c.right = i % 100 < 50 ? 1 : -1; if (w.player.moves.stock < (rolls as { last?: number }).last!) n++; (rolls as { last?: number }).last = w.player.moves.stock }); return { n, most: w.player.moves.most, label: w.player.moves.label } }
  it('holds two, Triple Roll three, and they come back one by one', () => {
    expect(rolls([]).n).toBe(1); expect(rolls(['rollTwo'])).toEqual({ n: 2, most: 2, label: 'Roll 0' }); expect(rolls(['rollTwo', 'rollThree']).n).toBe(3)
    const w = arena(['rollTwo', 'rollThree']); for (let i = 0; i < 3; i++) { roll(w); run(w, 0.36) } const from = w.player.moves.stock; run(w, 1.15); expect(w.player.moves.stock).toBe(from + 1); run(w, 3); expect(w.player.moves.stock).toBe(3); expect(w.player.moves.ready(w.tuning)).toBe(1)
  })
  /** Rolls sideways into the platform of the first room, which is 3 m high. */
  const wall = (nodes: string[]) => { const w = arena(nodes, { room: 0 }); w.player.teleport(-12.5, 0.05, -6); run(w, 0.2); let top = 0; roll(w, { yaw: Math.PI / 2, forward: 1 }); run(w, 1, { yaw: Math.PI / 2, forward: 1 }, () => { top = Math.max(top, w.player.y) }); return { top, y: w.player.y, x: w.player.x } }
  it('Climbing Roll: up onto a platform, which a plain roll never does', () => {
    expect(wall(['rollTwo']).top).toBeLessThan(0.6); const c = wall(['rollTwo', 'rollClimb']); expect(c.y).toBeCloseTo(3, 0); expect(c.x).toBeLessThan(-15)
  })
  it('Climbing Roll: stops well below the top of the room’s walls', () => { const w = arena(['rollTwo', 'rollClimb']); w.player.teleport(0, 0.05, 20.5); run(w, 0.2); let top = 0; roll(w, { forward: -1 }); run(w, 1.5, { forward: -1 }, () => { top = Math.max(top, w.player.y) }); expect(top).toBeGreaterThan(2.5); expect(top).toBeLessThan(ROLL.climbMost + 0.6); expect(w.player.grounded).toBe(true) })
})

describe('Flash Roll', () => {
  const nodes = ['rollTwo', 'rollFlash']
  it('stuns what is close and in sight, big machines for less time; not the Kestrel, and nothing without the upgrade', () => {
    const w = arena(nodes), near = add(w, 'scrappers', 4), far = add(w, 'gunners', 11), big = add(w, 'stompers', 5, 3), boss = add(w, 'kestrels', 1); run(w, 0.02); boss.y = 2; roll(w)
    expect(near.stunFor).toBeCloseTo(ROLL.flashSmall, 1); expect(big.stunFor).toBeCloseTo(ROLL.flashBig, 1); expect(far.stunFor).toBe(0); expect(boss.stunFor).toBe(0)
    const v = arena(['rollTwo']), m = add(v, 'scrappers', 4); roll(v); expect(m.stunFor).toBe(0)
  })
  it('a stunned machine stands still, takes normal damage, then carries on, and cannot be stunned again at once', () => {
    const w = arena(nodes, {}, { health: 1e6, rollCooldown: 0.1 }), m = add(w, 'scrappers', 5); run(w, 0.6); roll(w, { right: 1 }); run(w, 0.4); const { x, z } = m; run(w, 0.7); expect(Math.hypot(m.x - x, m.z - z)).toBeLessThan(0.1); m.damage(70); expect(lost(m)).toBe(70)
    run(w, 0.6); expect(m.stunFor).toBe(0); expect(Math.hypot(m.x - x, m.z - z)).toBeGreaterThan(0.3); m.stun(1); expect(m.stunFor).toBe(0); run(w, ROLL.flashRest); m.stun(1); expect(m.stunFor).toBe(1)
  })
  it.each(['scrappers', 'gunners', 'stompers', 'rams', 'mortars', 'squibs', 'lancers', 'magnets', 'scorchers', 'snipers', 'shrikes'] as const)('%s: breaks off a warning, which later starts over in full', (kind) => {
    const w = arena([], {}, { health: 1e6 }), m = add(w, kind, kind === 'scrappers' || kind === 'squibs' ? 2 : kind === 'magnets' || kind === 'scorchers' ? 5 : 9); for (let i = 0; i < 1200 && !m.attacking; i++) run(w, DT)
    expect(m.attacking).toBe(true); run(w, 0.1); m.stun(1); expect(m.attacking).toBe(false); const { x, z } = m; let early = false; run(w, 0.95, {}, () => { early ||= m.attacking }); expect(early).toBe(false); expect(Math.hypot(m.x - x, m.z - z)).toBeLessThan(0.6)
    for (let i = 0; i < 2400 && !m.attacking; i++) run(w, DT); expect(m.attacking).toBe(true); expect(m.time).toBeLessThan(0.05)
  })
  it('an attack already under way ends first', () => { const w = arena([], {}, { health: 1e6 }), m = w.fight!.rams[0]!; add(w, 'rams', 14); for (let i = 0; i < 2400 && m.state !== 'rush'; i++) run(w, DT); m.stun(1); run(w, DT); expect(m.state).toBe('rush'); for (let i = 0; i < 600 && m.attacking; i++) run(w, DT); run(w, 0.2); expect(m.stunFor).toBeLessThan(1); expect(m.stunFor).toBeGreaterThan(0.5) })
})

describe('Protected', () => {
  it('nothing hurts during the roll, everything does before and after', () => {
    const w = arena(['rollSafe']); expect(hurt(w)).toBe(20); roll(w); expect(hurt(w)).toBe(0); run(w, 0.3); expect(hurt(w)).toBe(0); run(w, 0.1); expect(hurt(w)).toBe(20)
    const v = arena([]); roll(v); expect(hurt(v)).toBe(20)
  })
  it('rolls through a charging Ram without being knocked aside', () => {
    const go = (nodes: string[]) => { const w = arena(nodes, {}, { health: 1000, rollCooldown: 9 }), m = w.fight!.rams[0]!; add(w, 'rams', 14); let least = 1e9
      for (let i = 0; i < 2400 && m.state !== 'crash' && m.state !== 'brake'; i++) { const d = m.z - w.player.z; least = Math.min(least, Math.abs(d)); run(w, DT, { forward: 1, movement: m.state === 'rush' && Math.abs(d) < 6 }, (c) => { if (m.state !== 'rush') c.forward = 0 }) }
      expect(least).toBeLessThan(1); return 1000 - w.player.hp }
    expect(go(['rollSafe'])).toBe(0); expect(go([])).toBe(30)
  })
  it('Combat Roll: throws small machines back once per roll, not big ones', () => {
    const go = (nodes: string[]) => { const w = arena(nodes), a = put(w, 'scrappers', 0, 1.8, 0.6), b = put(w, 'stompers', 0, 3, -3); const at = { x: a.x, z: a.z }, big = { x: b.x, z: b.z }; roll(w, { forward: 1 }); run(w, 0.5); return { small: Math.hypot(a.x - at.x, a.z - at.z), big: Math.hypot(b.x - big.x, b.z - big.z) } }
    const with_ = go(['rollSafe', 'rollShove']); expect(with_.small).toBeGreaterThan(3); expect(with_.big).toBeLessThan(0.05); expect(go(['rollSafe']).small).toBeLessThan(with_.small - 1.5)
  })
  it('Afterguard: the wait for the next roll starts when it is over', () => {
    const w = arena(['rollSafe', 'rollGuard']); roll(w); run(w, 0.4 + ROLL.guardTime + 0.9); expect(w.player.moves.stock).toBe(0); expect(w.roll.guardFor).toBe(0); run(w, 0.3); expect(w.player.moves.stock).toBe(1)
  })
  it('Afterguard: half damage for a while after the roll', () => {
    const w = arena(['rollSafe', 'rollGuard']); expect(hurt(w)).toBe(20); roll(w); run(w, 0.36); expect(hurt(w)).toBe(10); run(w, ROLL.guardTime - 0.1); expect(hurt(w)).toBe(10); run(w, 0.2); expect(hurt(w)).toBe(20)
  })
  it('Free Reload: full when the roll ends, also in the middle of a reload, with one gun or two', () => {
    const w = arena(['rollSafe', 'rollReload']); w.weapon.ammo = 2; roll(w); run(w, 0.2); expect(w.weapon.ammo).toBe(2); run(w, 0.2); expect(w.weapon.ammo).toBe(6)
    run(w, 1.2); w.weapon.ammo = 1; run(w, DT, { reload: true }); roll(w); run(w, 0.36); expect(w.weapon.ammo).toBe(6); expect(w.weapon.reloading).toBe(0)
    run(w, 1.2); run(w, DT, { special: true }); w.weapon.ammo = 3; roll(w); run(w, 0.36); expect(w.weapon.ammo).toBe(12)
    const v = arena(['rollSafe']); v.weapon.ammo = 2; roll(v); run(v, 0.4); expect(v.weapon.ammo).toBe(2)
  })
  it('a roll straight into a wall counts too', () => { const w = arena(['rollSafe', 'rollReload']); w.player.teleport(0, 0.05, 21.5); run(w, 0.5, { forward: -1 }); w.weapon.ammo = 2; roll(w, { forward: -1 }); run(w, 0.05, { forward: -1 }); expect(w.weapon.ammo).toBe(6) })
  it('Free Reload hides a new Golden Bullet every time, and ends a Killing Spree like any reload', () => {
    const w = arena(['rollSafe', 'rollReload'], { weapon: ['golden'] }), places = new Set<number>(); for (let i = 0; i < 40; i++) { roll(w); run(w, 1.6); places.add([...w.weapon['chambers'].keys()][0]!) } expect(places.size).toBe(6)
    const v = arena(['rollSafe', 'rollReload'], { special: ['executioner', 'execRage'] }); run(v, DT, { special: true }); v.dual!.kills = 3; roll(v); run(v, 0.36); expect(v.dual!.kills).toBe(3); v.weapon.ammo = 5; run(v, 1.2); roll(v); run(v, 0.36); expect(v.dual!.kills).toBe(0)
  })
})

describe('Slam', () => {
  it('only in the air, only with the upgrade, and uses the roll', () => {
    const w = arena(['slam']), h = slam(w); expect(h).toBeGreaterThan(1.2); expect(h).toBeLessThan(1.6); expect(w.player.moves.stock).toBe(0); expect(w.player.grounded).toBe(true)
    run(w, 1.2); expect(w.player.moves.stock).toBe(1); roll(w); expect(w.player.moves.slamming).toBe(false); expect(w.player.dashTimer).toBeGreaterThan(0)
    const v = arena([]); run(v, 0.3, {}, (c, i) => { c.jump = i === 0 }); roll(v); expect(v.player.moves.slamming).toBe(false)
  })
  it('hurts everything around, more from higher up, to a limit', () => {
    const from = (y: number) => { const w = arena(['slam']), m = put(w, 'scrappers', 0, 1), far = put(w, 'scrappers', 1, 7); slam(w, y); expect(lost(far)).toBe(0); return lost(m) }
    const low = from(1), mid = from(3), high = from(5), top = from(8); process.stdout.write(`slam next to a Scrapper: ${[low, mid, high, top].map((d) => d.toFixed(0)).join(', ')} from 1, 3, 5 and 8 m\n`)
    expect(mid).toBeGreaterThan(low * 1.4); expect(high).toBeGreaterThan(mid * 1.2); expect(top).toBeCloseTo(high, 0); expect(top).toBeLessThanOrEqual(ROLL.slamDamage + ROLL.slamPerMetre * ROLL.slamMost)
  })
  it('Launch: small machines go up, can do nothing until they land, then carry on; big ones stay', () => {
    const w = arena(['slam', 'slamLaunch'], {}, { health: 1e6 }), m = add(w, 'scrappers', 2.5), b = add(w, 'stompers', 3, -3); run(w, 0.3); slam(w); expect(m.helpless).toBe(true); let top = 0, did = false; run(w, 0.8, {}, () => { top = Math.max(top, m.y); did ||= m.attacking }); expect(top).toBeGreaterThan(2); expect(did).toBe(false); expect(b.y).toBeLessThan(0.2)
    run(w, 0.8); expect(m.helpless).toBe(false); for (let i = 0; i < 600 && !m.attacking; i++) run(w, DT); expect(m.attacking).toBe(true)
  })
  it('Slow: half speed for a while, but never undoes a stronger slow', () => {
    const w = arena(['slam', 'slamSlow']), m = put(w, 'scrappers', 0, 2), n = put(w, 'scrappers', 1, 2, 1.5); slam(w); expect(m.slowTo).toBe(ROLL.slow); expect(m.slowFor).toBeGreaterThan(2.8); run(w, 3.1); expect(m.slowFor).toBe(0)
    n.slowFor = 1; n.slowTo = 0.2; slam(w); expect(n.slowTo).toBe(0.2); expect(m.slowTo).toBe(ROLL.slow)
  })
  it('Rebound: back up to the same height, within its time, and without a new roll', () => {
    const go = (nodes: string[], wait: number, y = 0) => { const w = arena(nodes), h = slam(w, y); run(w, wait); let top = 0; roll(w); const again = w.player.moves.slamming || w.player.dashTimer > 0; run(w, 0.8, {}, () => { top = Math.max(top, w.player.y) }); return { h, top, again } }
    const low = go(['slam', 'slamRebound'], 0.2), high = go(['slam', 'slamRebound'], 0.5, 5); expect(low.top).toBeCloseTo(low.h, 0); expect(high.top).toBeGreaterThan(4.6); expect(high.top).toBeLessThan(5.3); expect(low.again).toBe(false)
    expect(go(['slam'], 0.2).top).toBeLessThan(0.3); expect(go(['slam', 'slamRebound'], 1.3).again).toBe(false); const late = go(['slam', 'slamRebound'], 2.3); expect(late.again).toBe(true); expect(late.top).toBeLessThan(0.3)
  })
  it('Rebound: a second slam from the top needs a fresh roll, and then hits just as hard', () => {
    const go = (refund: boolean) => { const w = arena(['slam', 'slamRebound']), m = put(w, 'stompers', 0, 2); slam(w, 3); const first = lost(m); roll(w); run(w, 0.4); if (refund) { w.player.moves.refund(9, w.tuning); run(w, DT) } roll(w); const again = w.player.moves.slamming; run(w, 0.3); return { first, again, second: lost(m) - first } }
    expect(go(false).again).toBe(false); const r = go(true); expect(r.again).toBe(true); expect(r.second).toBeGreaterThan(r.first * 0.85)
  })
  it('a new room or a pit ends it without a slam', () => { const w = arena(['slam']); run(w, 0.3, {}, (c, i) => { c.jump = i === 0 }); roll(w); w.enter(1); expect(w.player.moves.slamming).toBe(false); run(w, 0.5); expect(w.player.grounded).toBe(true); expect(w.player.moves.stock).toBe(1) })
})

describe('Dodge Roll tree', () => {
  const paths = DEADEYE_TREES.movement.flatMap((v) => [[v.id], ...v.next!.map((n) => [v.id, n.id])])
  it('has three variants with three branches each', () => { expect(paths.length).toBe(12); expect(new Set(paths.map((p) => p.at(-1))).size).toBe(12) })
  it('grants Overhealth on a roll and on a slam', () => { for (const air of [false, true]) { const w = arena(['slam']); w.build.owned.add('overhealth'); if (air) slam(w); else roll(w); expect(w.player.over).toBeGreaterThan(0) } })
  it('taken in the middle of a run, it works at once', () => { const w = arena([]); w.offer = [{ type: 'tree', category: 'movement', id: 'rollTwo', title: '', text: '' }]; w.choose(0); expect(w.player.moves.stock).toBe(2) })
  it.each(paths.map((p) => [p.join(' ')]))('%s: survives real fights in every room and replays identically', (path) => {
    for (let room = 0; room < 4; room++) {
      const go = () => { const w = new World({ ...DEFAULT_TUNING, health: 1e6, rollCooldown: 0.5 }, { seed: 6 + room, kit: 'deadeye', fight: true, wave: 9, room, movement: path.split(' ') })
        run(w, 10, { forward: 1 }, (c, i) => { const p = w.player, m = w.fight!.machines.find((x) => x.alive && w.physics.sees(p.x, p.y + PLAYER.eye, p.z, x.x, x.centerY, x.z)); if (m) { c.yaw = Math.atan2(p.x - m.x, p.z - m.z); c.pitch = Math.atan2(m.centerY - p.y - PLAYER.eye, Math.hypot(m.x - p.x, m.z - p.z)) } else c.yaw = i / 90
          c.fire = i % 10 < 5; c.right = i % 200 < 100 ? 1 : -1; c.jump = i % 90 === 0; c.movement = i % 45 === 30; c.special = i % 100 === 0
          if (p.y < -5 || Math.abs(p.x) > 40 || Math.abs(p.z) > 40) throw new Error('left the room'); for (const x of w.fight!.machines) if (x.alive && (!Number.isFinite(x.hp + x.x + x.z) || x.y > 16)) throw new Error('lost a machine') })
        const r = { hash: w.hash(), kills: w.stats.kills }; w.dispose(); return r }
      const a = go(); expect(a.kills).toBeGreaterThan(0); expect(go()).toEqual(a)
    }
  }, 60000)
})
