import { beforeAll, describe, expect, it } from 'vitest'
import { ROOMS, startAt } from '../src/content/rooms'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command) => boolean | void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (each?.(c)) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = c.alt = false }
  return seconds
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length
/** An empty fight with the player somewhere. */
const empty = (x: number, y: number, z: number, tuning = {}, extra = {}) => { const w = new World({ ...DEFAULT_TUNING, health: 1e4, ...tuning }, { seed: 3, fight: true, ...extra }); w.fight!.nextIn(1e9); w.player.teleport(x, y + 0.05, z); return w }
const lost = (w: World) => w.tuning.health - w.player.hp
/** Heading away from a point. */
const away = (w: World, m: { x: number; z: number }) => Math.atan2(m.x - w.player.x, m.z - w.player.z)

describe('squib', () => {
  const duel = (dz = 6, tuning = {}) => { const w = empty(0, 0, 18, tuning), s = w.fight!.squibs[0]!; s.spawn(0, 0, 18 - dz, w.tuning); return { w, s } }
  it('runs up, warns for 0.8 s, then goes off; standing still hurts, and nobody gets a kill for it', () => {
    const { w, s } = duel(); expect(run(w, 5, {}, () => s.state === 'fuse')).toBeLessThan(3); expect(count(w, 'fuse')).toBe(1); expect(s.zone!.radius).toBe(3.2)
    expect(run(w, 2, {}, () => !s.alive)).toBeCloseTo(0.8, 1); expect(lost(w)).toBe(22); expect(w.stats.kills).toBe(0); expect(s.zone!.on).toBe(false)
  })
  it('running away 0.3 s after the warning is enough, in every direction and also through a crowd', () => {
    for (const turn of [0, 0.8, -0.8, 1.5, -1.5]) for (const runSpeed of [9.5, 9.5 * 0.65]) {
      const { w, s } = duel(6, { runSpeed }); run(w, 5, {}, () => s.state === 'fuse'); run(w, 0.3); run(w, 1, { yaw: away(w, s) + turn, forward: 1 }); expect(s.alive).toBe(false); expect(lost(w), `turn ${turn} at ${runSpeed}`).toBe(0)
    }
  })
  it('its blast hurts machines and sets off other squibs, whoever set it off', () => {
    const { w, s } = duel(2); const f = w.fight!, near = f.scrappers[0]!, other = f.squibs[1]!, big = f.stompers[0]!, far = f.scrappers[1]!
    run(w, 0.1); near.spawn(2.5, 0, 16, w.tuning); other.spawn(-2.5, 0, 16, w.tuning); big.spawn(0, 0, 12.6, w.tuning); far.spawn(10, 0, 16, w.tuning)
    s.damage(1e9); w.fight!.boom(s.x, s.y, s.z); expect(near.alive).toBe(false); expect(other.alive).toBe(false); expect(far.alive).toBe(true); expect(big.hp).toBe(740); expect(w.stats.kills).toBe(2); expect(lost(w)).toBe(0)
  })
  it('shooting or punching one never hurts you', () => {
    const { w, s } = duel(1.2, { squibRange: 0 }); run(w, 0.5); run(w, 0.1, { melee: true }); expect(s.alive).toBe(false); expect(w.stats.kills).toBe(1); expect(count(w, 'boom')).toBe(1); run(w, 1); expect(lost(w)).toBe(0)
  })
  it('three rifle hits on the body, one on the canister', () => {
    expect(Math.ceil(DEFAULT_TUNING.squibHealth / DEFAULT_TUNING.damage)).toBe(3); expect(DEFAULT_TUNING.squibHealth).toBeLessThanOrEqual(DEFAULT_TUNING.damage * DEFAULT_TUNING.weakPointMultiplier)
  })
  it('reaches you in every room', () => {
    for (const [room, at] of [[0, [-19, 3, -15]], [1, [3, 3, 3.6]], [2, [15, 3, 0]]] as const) {
      const w = empty(at[0], at[1], at[2], {}, { room }), s = w.fight!.squibs[0]!; s.spawn(...ROOMS[room]!.enemySpawns[0]!, w.tuning); expect(run(w, 25, {}, () => s.state === 'fuse'), `room ${room}`).toBeLessThan(25)
    }
  })
})

describe('lancer', () => {
  const duel = (dist = 18, tuning = {}) => { const w = empty(0, 0, 20, { lancerSpeed: 0.001, ...tuning }), m = w.fight!.lancers[0]!; m.spawn(0, 0, 20 - dist, w.tuning); return { w, m } }
  /** Strafes right from before the line appears; `then` takes over this long after the lock. */
  const strafe = (dist: number, delay: number, then: Partial<Command>, start = 1) => {
    const { w, m } = duel(dist, { lancerRange: 30 }); w.player.teleport(-3, 0.05, 20); let since = -1
    // Starts running when the line appears, so there is room for it
    run(w, 4, {}, (c) => {
      if (m.state === 'lock' && since < 0) since = 0; if (since >= 0) since += 1 / STEP_HZ
      c.yaw = 0; c.right = m.state === 'aim' || since >= 0 ? start : 0; c.forward = 0
      if (since > delay) Object.assign(c, { right: 0, forward: 0 }, then)
      return since > 1.2
    })
    return lost(w)
  }
  it('warns for 0.95 s with a line that stops moving before the shot', () => {
    const { w, m } = duel(); run(w, 5, {}, () => m.state === 'aim'); expect(run(w, 3, { right: 1 }, () => m.state === 'lock')).toBeCloseTo(0.6, 1); const r = { ...m.ray }
    expect(run(w, 3, { right: 1 }, () => { expect({ ...m.ray }).toEqual(r); return count(w, 'bolt') > 0 })).toBeCloseTo(0.35, 1)
  })
  it.each([18, 10, 6])('from %i m: running on gets you hit, stopping or turning back does not', (dist) => {
    expect(strafe(dist, 0, { right: 1 }), 'running on').toBe(18)
    expect(strafe(dist, 0.2, {}), 'stopping').toBe(0); expect(strafe(dist, 0.2, { right: -1 }), 'turning back').toBe(0); expect(strafe(dist, 0.2, { right: 1, movement: true }), 'dashing on').toBe(0)
  })
  it('standing still gets you hit, stepping aside after the lock does not', () => {
    for (const dist of [18, 10, 6]) { expect(strafe(dist, 9, {}, 0), `still ${dist}`).toBe(18); expect(strafe(dist, 0.15, { right: 1 }, 0), `aside ${dist}`).toBe(0) }
  })
  it('needs to see you, and takes turns with gunners', () => {
    const w = empty(0, 0, 20), f = w.fight!; for (let i = 0; i < 4; i++) { f.lancers[i]!.spawn(-6 + i * 4, 0, 4, w.tuning); f.gunners[i]!.spawn(-5 + i * 4, 0, 2, w.tuning) }
    let most = 0; run(w, 15, {}, () => { most = Math.max(most, [...f.lancers, ...f.gunners].filter((m) => m.attacking).length) }); expect(most).toBe(DEFAULT_TUNING.gunnerTurns)
  })
})

describe('magnet', () => {
  const duel = (dist = 5, tuning = {}, extra = {}, x = 0, z = 14) => { const w = empty(x, 0, z, { magnetSpeed: 0.001, ...tuning }, extra), m = w.fight!.magnets[0]!; m.spawn(x, 0, z - dist, w.tuning); return { w, m } }
  it('hums, pulls you in, then bursts', () => {
    const { w, m } = duel(9); expect(run(w, 4, {}, () => m.state === 'hum')).toBeLessThan(3); expect(m.zone!.radius).toBe(6); expect(run(w, 3, {}, () => m.state === 'pull')).toBeCloseTo(0.8, 1); expect(w.player.z).toBeCloseTo(14, 1)
    expect(run(w, 3, {}, () => m.state === 'recover')).toBeCloseTo(1.5, 1); expect(w.player.z).toBeCloseTo(9.5, 0); expect(lost(w)).toBe(28)
  })
  it('running straight away works from right beside it, 0.3 s late and through a crowd', () => {
    for (const dist of [1.7, 3, 5, 9]) for (const runSpeed of [9.5, 9.5 * 0.65]) { const { w, m } = duel(dist, { runSpeed }); run(w, 4, {}, () => m.state === 'hum'); run(w, 0.3); run(w, 2.6, { yaw: away(w, m), forward: 1 }); expect(count(w, 'discharge')).toBe(1); expect(lost(w), `from ${dist} at ${runSpeed}`).toBe(0) }
  })
  it('walls stop the pull and the burst', () => {
    const { w, m } = duel(5); run(w, 4, {}, () => m.state === 'pull'); const sees = w.physics.sees.bind(w.physics); w.physics.sees = () => false; run(w, 0.2); const z = w.player.z; run(w, 1.6); w.physics.sees = sees; expect(w.player.z).toBeCloseTo(z, 1); expect(lost(w)).toBe(0)
  })
  it('never starts on a player with no way out, and never drags one into the pit', () => {
    const { w, m } = duel(3, {}, {}, 0, 24); run(w, 0.1); const wd = w.physics.wallDistance.bind(w.physics); w.physics.wallDistance = (x, y, z, dx, dy, dz, max) => dy === 0 ? 1 : wd(x, y, z, dx, dy, dz, max); w.physics.sees = () => true
    run(w, 5); expect(m.state).toBe('walk')
    const p = empty(0, 0, 5.6, { magnetSpeed: 0.001 }, { room: 2 }), q = p.fight!.magnets[0]!; q.spawn(0, 0, -5.8, p.tuning); let low = 9
    ;(q as unknown as { rest: number }).rest = 0; run(p, 8, {}, () => { low = Math.min(low, p.player.y) }); expect(low).toBeGreaterThan(-0.1)
  })
  it('both coils count as weak, the body does not', () => {
    for (const [side, weak] of [[1.3, 1], [-1.3, 1], [0, 0]] as const) {
      const { w, m } = duel(7, { spread: 0 }); run(w, 1); m.step = () => {}; const p = w.player, x = m.x + side, y = side ? 1.45 : 1.2
      run(w, 0.05, { yaw: Math.atan2(p.x - x, p.z - m.z), pitch: Math.atan2(y - 1.62 - p.y, 7), fire: true }); expect(w.stats.hits).toBeGreaterThan(0); expect(w.stats.weakHits > 0 ? 1 : 0, `side ${side}`).toBe(weak)
    }
  })
  it('walks to you in every room', () => {
    for (const [room, at] of [[0, [-19, 3, -15]], [1, [3, 3, 3.6]], [2, [15, 3, 0]]] as const) {
      const w = empty(at[0], at[1], at[2], { magnetSpeed: 6 }, { room }), m = w.fight!.magnets[0]!; m.spawn(...ROOMS[room]!.enemySpawns[0]!, w.tuning); expect(run(w, 40, {}, () => m.state === 'hum'), `room ${room}`).toBeLessThan(40)
    }
  })
})

describe('starting further on', () => {
  it('gives as many random cards as a run would have by then, from cycle 2 on', () => {
    expect([4, 7, 10, 11, 14, 17, 20].map((n) => startAt(n).cards)).toEqual([0, 0, 0, 9, 12, 15, 18])
    for (const kit of ['vector', 'deadeye'] as const) for (const seed of [1, 2, 3, 4]) {
      const w = new World(DEFAULT_TUNING, { seed, kit, fight: true, upgrades: true, ...startAt(20) })
      expect(w.build.picks).toBe(18); expect(w.room).toBe(4); expect(w.player.hp).toBe(w.tuning.health); expect(w.weapon.ammo).toBe(w.tuning.magazine); w.dispose()
    }
  })
})
