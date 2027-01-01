import { beforeAll, describe, expect, it } from 'vitest'
import { DRUM, LAST_WAVE, ROOMS, SAW, VENT } from '../src/content/rooms'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { pathsOf } from '../src/sim/fight'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { PLAYER } from '../src/sim/player'
import { World, type WorldOptions } from '../src/sim/world'

beforeAll(() => initPhysics())
function run(w: World, seconds: number, cmd: Partial<Command> = {}, until?: () => boolean): number {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (until?.()) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.melee = c.special = false }
  return seconds
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length
const at = (room: number, x: number, y: number, z: number, extra: Partial<WorldOptions> = {}, tuning = {}) => {
  const w = new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 5, fight: true, room, ...extra }); w.fight!.nextIn(1e9); w.player.teleport(x, y + 0.05, z); w.player.hp = w.tuning.health; return w
}
const look = (w: World, [x, y, z]: readonly number[]): Partial<Command> => { const p = w.player, dx = x! - p.x, dz = z! - p.z; return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(y! + 0.6 - p.y - PLAYER.eye, Math.hypot(dx, dz)) } }
/** The same room in cycle 2. */
const later = { wave: LAST_WAVE + 1 }

describe('where hazards stand', () => {
  it.each([0, 1, 2])('room %i: on level floor, off the start, and clear of everything solid', (room) => {
    const r = ROOMS[room]!, w = at(room, ...r.spawn, later); w.physics.step()
    const level = (x: number, y: number, z: number) => 1.5 - w.physics.wallDistance(x, y + 1.5, z, 0, -1, 0, 5)
    for (const [x, , z] of [...r.drums!, ...r.vents!.map((v) => v.at), ...r.saws!.flatMap((s) => [s.a, s.b])]) expect(Math.hypot(x - r.spawn[0], z - r.spawn[2])).toBeGreaterThan(4)
    for (const [x, y, z] of r.drums!) for (const [ox, oz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]] as const) expect(level(x + ox, y, z + oz), `drum ${x} ${z}`).toBeLessThan(3)
    for (const v of r.vents!) for (let a = 0; a < 6.2; a += 0.5) expect(level(v.at[0] + Math.sin(a) * VENT.radius, v.at[1], v.at[2] + Math.cos(a) * VENT.radius), `vent ${v.at}`).toBeCloseTo(0, 2)
    for (const s of r.saws!) for (let k = 0; k <= 1; k += 0.02) { const x = s.a[0] + (s.b[0] - s.a[0]) * k, z = s.a[2] + (s.b[2] - s.a[2]) * k; for (const o of [-0.5, 0.5]) expect(level(x + (s.a[0] === s.b[0] ? o : 0), 0, z + (s.a[0] === s.b[0] ? 0 : o)), `saw ${x} ${z}`).toBeCloseTo(0, 2) }
    for (const s of r.enemySpawns) for (const d of r.drums!) expect(Math.hypot(s[0] - d[0], s[2] - d[2])).toBeGreaterThan(1.5)
    expect(pathsOf(room).nav.count).toBeGreaterThan(500)
  })
  it('the bosses have none, and cycle 2 has more than cycle 1', () => {
    for (const r of ROOMS.slice(3)) expect([r.tiles, r.drums, r.vents, r.saws].every((h) => !h?.length)).toBe(true)
    for (const room of [0, 1, 2]) { const n = (w: World) => w.hazards.vents.length + w.hazards.saws.length; expect(n(at(room, 0, 0, 20, later))).toBeGreaterThan(n(at(room, 0, 0, 20))) }
  })
})

describe('fuel drums', () => {
  const near = (extra: Partial<WorldOptions> = {}) => { const w = at(0, 8.7, 0, 0.5, extra, { health: 1000 }); run(w, 0.1); return w }
  it('a shot lights it, and 0.8 s later it goes off once and hurts what stands around it', () => {
    const w = near(), d = w.hazards.drums[1]!, m = w.fight!.stompers[0]!; m.spawn(8.7, 0, -6.5, w.tuning); m.step = () => {}; const hp = m.hp
    w.player.teleport(4, 0.05, -4.6); run(w, 0.1); run(w, 0.3, { ...look(w, d.at), fire: true }, () => d.state === 'lit'); expect(d.state).toBe('lit')
    const shot = hp - m.hp; expect(run(w, 2, {}, () => d.state === 'gone')).toBeCloseTo(DRUM.fuse, 1)
    expect(hp - m.hp - shot).toBeGreaterThan(DRUM.machineDamage / 2); run(w, 2); expect(count(w, 'drumBlast')).toBe(1)
  })
  it('hurts you up close, not from further away, and not through a wall', () => {
    for (const [x, z, hurt] of [[6, -9, true], [3.5, -9, false], [11.6, -9, false]] as const) { const w = at(0, x, 0, z), d = w.hazards.drums[1]!; w.hazards.reach(8.7, 1, -9, 0.1); expect(d.state).toBe('lit'); run(w, 1.2); expect(w.player.hp, `${x}`).toBe(hurt ? 100 - DRUM.damage : 100) }
  })
  it.each([['vector', 'fire'], ['deadeye', 'fire'], ['reaver', 'fire'], ['tinker', 'fire'], ['vector', 'melee'], ['vector', 'special']] as const)('%s: %s lights it', (kit, key) => {
    const w = at(0, 8.7, 0, key === 'special' ? -4.5 : -7, { kit }), d = w.hazards.drums[1]!; run(w, 0.3); run(w, 3, { ...look(w, d.at), [key]: true }, () => d.state !== 'idle'); expect(d.state).toBe('lit')
  })
  it('one sets off the next, and a machine destroyed by it counts as yours', () => {
    const w = at(0, 0, 0, 20), [a, b] = w.hazards.drums; (b!.at as number[])[0] = -6; const s = w.fight!.scrappers[0]!; s.spawn(-7, 0, -10.5, w.tuning); s.step = () => {}
    try { w.hazards.reach(-9.2, 0.5, -9, 0.2) ; expect(a!.state).toBe('lit'); run(w, 2.2); expect(count(w, 'drumBlast')).toBe(2); expect(w.stats.kills).toBe(1) } finally { (b!.at as number[])[0] = 8.7 }
  })
  it('it is solid until it goes off, comes back with the next wave, and never around you', () => {
    const w = at(0, 8.7, 0, -6, {}, { health: 1e6 }), d = w.hazards.drums[1]!; run(w, 2, { forward: 1 }); expect(w.player.z).toBeGreaterThan(-8.4)
    w.hazards.reach(8.7, 1, -9, 0.2); run(w, 1); expect(d.state).toBe('gone'); w.player.teleport(8.7, 0.05, -9); w.fight!.nextIn(0.1); run(w, 1, {}, () => d.back); expect(d.back).toBe(true); run(w, 0.5); expect(d.state).toBe('gone')
    w.player.teleport(0, 0.05, 20); for (const m of w.fight!.machines) if (m.alive) m.damage(1e9); run(w, 0.2); expect(d.state).toBe('idle')
  })
})

describe('steam vents', () => {
  it('hiss for 0.9 s, then throw you onto the high ground for a little health', () => {
    const w = at(1, 6, 0, 6.8), v = w.hazards.vents[0]!; run(w, 6, {}, () => v.state === 'warn'); expect(run(w, 2, {}, () => v.state === 'blow')).toBeCloseTo(VENT.warn, 1); let top = 0
    run(w, 1.5, { forward: 1 }, () => { top = Math.max(top, w.player.y); return top > 2 && w.player.grounded }); expect(top).toBeGreaterThan(4); expect(top).toBeLessThan(5); expect(w.player.hp).toBe(100 - VENT.damage)
    expect(w.player.y).toBeGreaterThan(2.95); expect(w.player.grounded).toBe(true)
  })
  it('walking across in time costs nothing; small machines fly, big ones only get hurt', () => {
    const w = at(1, 6, 0, 6.8), v = w.hazards.vents[0]!, f = w.fight!; run(w, 6, {}, () => v.state === 'warn'); run(w, 0.5, { right: 1 }); const g = f.gunners[0]!, s = f.stompers[0]!; g.spawn(6, 0, 6.8, w.tuning); s.spawn(-6, 0, -6.8, w.tuning); g.step = s.step = () => {}; let up = 0, big = 0; const hp = s.hp
    run(w, 4, {}, () => { up = Math.max(up, g.y); big = Math.max(big, s.y); return false }); expect(w.player.hp).toBe(100); expect(up).toBeGreaterThan(1.5); expect(big).toBeLessThan(0.5); expect(hp - s.hp).toBe(VENT.machineDamage)
  })
})

describe('saws', () => {
  const s = ROOMS[2]!.saws![0]!
  it('cuts once per pass, and a jump clears it', () => {
    const w = at(2, 0, 0, s.a[2]), b = w.hazards.saws[0]!; run(w, 4, {}, () => w.player.hp < 100); expect(w.player.hp).toBe(100 - SAW.damage); run(w, 1); expect(w.player.hp).toBe(75); run(w, 4); expect(w.player.hp).toBe(50)
    const j = at(2, 0, 0, s.a[2]), c = j.hazards.saws[0]!; run(j, 4, {}, () => c.x > -2.4); run(j, 0.7, { jump: true }); expect(c.x).toBeGreaterThan(1.5); expect(j.player.hp).toBe(100); expect(b).not.toBe(c)
  })
  it('stays in its slot, turns round at both ends, and cuts machines too', () => {
    const w = at(2, 0, 0, 25, {}, { health: 1e6 }), b = w.hazards.saws[0]!, m = w.fight!.gunners[0]!; m.spawn(0, 0, s.a[2], w.tuning); m.step = () => {}; let low = 99, high = -99
    run(w, 9, {}, () => { low = Math.min(low, b.x); high = Math.max(high, b.x); return false }); expect(low).toBeCloseTo(s.a[0]); expect(high).toBeCloseTo(s.b[0]); expect(b.z).toBe(s.a[2]); expect(m.alive).toBe(false); expect(w.stats.kills).toBe(1)
  })
  it('cuts a turret once per pass', () => {
    const w = at(2, 0, 0, 25, { kit: 'tinker' }), t = w.fight!.summons.list.find((q) => q.kind === 'turret')!; t.jump(0, 0, s.a[2]); t.alive = true; t.hp = t.most = 1000; run(w, 3); expect(t.hp).toBe(1000 - SAW.damage)
  })
})
