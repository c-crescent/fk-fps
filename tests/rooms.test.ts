import { beforeAll, describe, expect, it } from 'vitest'
import { LAST_WAVE, roomOf, ROOMS } from '../src/content/rooms'
import { waveGroup } from '../src/content/machines'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { pathsOf } from '../src/sim/fight'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command) => boolean | void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (each?.(c)) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = c.alt = false }
  return seconds
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length
/** Places worth standing on in each room: floor, high ground and corners. */
const SPOTS: [number, number, number][][] = [
  [[0, 0, 20], [-19, 3, -10], [19, 3, -12], [9, 0, -18]],
  [[0, 0, 20], [0, 3, 3], [-6, 3, -3], [23, 0, 0], [-22, 0, -21], [0, 0, -20]],
  [[0, 0, 25], [-18, 3, 0], [18, 3, 10], [0, 3, 7], [0, 3, -7], [0, 0, 0], [0, 0, 7], [19, 0, -27]],
]
const inside = (w: World, a: { x: number; y: number; z: number }) => a.y > -0.1 && a.y < 11 && Math.abs(a.x) < ROOMS[w.room]!.walls.x && Math.abs(a.z) < ROOMS[w.room]!.walls.z

describe.each([0, 1, 2])('room %i', (room) => {
  it('connects every spawn point to every part of it, for small and big machines', () => {
    const t0 = performance.now(), { nav, bigNav } = pathsOf(room), ms = performance.now() - t0
    process.stdout.write(`room ${room + 1}: paths built in ${ms.toFixed(0)} ms\n`)
    for (const [map, reach] of [[nav, 1.6], [bigNav, 2.6]] as const) for (const goal of [...SPOTS[room]!, ROOMS[room]!.spawn]) {
      if (map === bigNav && room === 0) continue        // the first room has its own tests for this
      map.aim(...goal)
      for (const s of ROOMS[room]!.enemySpawns) {
        let n = map.nodeAt(...s), hops = 0
        while (n >= 0 && map.next[n] !== n && hops++ < 400) n = map.next[n]!
        expect(n, `from ${s} to ${goal}`).toBeGreaterThanOrEqual(0)
        expect(Math.hypot(map.x[n]! - goal[0], map.y[n]! - goal[1], map.z[n]! - goal[2]), `from ${s} to ${goal}`).toBeLessThan(reach)
      }
    }
  })
  it('always has a spawn point at a fair distance', () => {
    for (const s of SPOTS[room]!) expect(ROOMS[room]!.enemySpawns.filter((e) => { const d = Math.hypot(e[0] - s[0], e[2] - s[2]); return d > 13 && d < 30 }).length).toBeGreaterThan(2)
  })
  it.each(['scrappers', 'stompers', 'rams'] as const)('%s really walk to you wherever you stand', (kind) => {
    for (const [k, spot] of SPOTS[room]!.entries()) {
      const w = new World({ ...DEFAULT_TUNING, health: 1e6, stomperSpeed: 5, ramSpeed: 6 }, { seed: 4, fight: true, room }), f = w.fight!; f.nextIn(1e9); w.player.teleport(spot[0], spot[1] + 0.05, spot[2])
      const m = f[kind][0]!, from = ROOMS[room]!.enemySpawns.reduce((a, b) => (Math.hypot(b[0] - spot[0], b[2] - spot[2]) > Math.hypot(a[0] - spot[0], a[2] - spot[2]) ? b : a)); m.spawn(...from, w.tuning)
      const t = run(w, 40, {}, () => Math.hypot(m.x - w.player.x, m.z - w.player.z) < 6.5 && Math.abs(m.y - w.player.y) < 1.2)
      expect(t, `${kind} from ${from} to spot ${k}: ended at ${m.x.toFixed(1)} ${m.y.toFixed(1)} ${m.z.toFixed(1)}`).toBeLessThan(40)
    }
  }, 60000)
})

describe('late waves in the new rooms', () => {
  it.each([[1, 4], [1, 6], [2, 7], [2, 9]])('room index %i, wave %i: every kind takes part and nobody leaves', (room, wave) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: wave, fight: true, room, wave }), f = w.fight!, acted = new Set<string>(); let i = 0, bad = 0
    run(w, 45, {}, (c) => {
      c.yaw = i / 300; c.forward = i % 400 < 260 ? 1 : 0; c.right = Math.sin(i / 90) > 0 ? 1 : -1; c.jump = i % 170 === 0; c.movement = i % 330 === 0; i++
      for (const m of f.machines) if (m.alive) { if (m.attacking) acted.add(m.kind); if (!inside(w, m)) bad++ }
      if (!inside(w, w.player)) bad++
    })
    expect(bad).toBe(0); for (const [kind, n] of Object.entries(waveGroup(wave))) if (n) expect(acted, kind).toContain(kind)
  }, 60000)
  it('high-speed leaps never get you out', () => {
    for (const room of [1, 2]) for (const yaw of [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]) for (const path of [['dashJump'], ['farDash']]) {
      const w = new World({ ...DEFAULT_TUNING, dashJumpCooldown: 0, dashJumpSpeed: 40, farSpeed: 40 }, { seed: 1, fight: true, room, movement: path }); w.fight!.nextIn(1e9); let i = 0
      run(w, 4, { yaw, forward: 1 }, (c) => { c.movement = true; c.jump = i++ % 100 === 0; if (!inside(w, w.player)) throw new Error(`outside room ${room}: ${w.player.x} ${w.player.y} ${w.player.z}`) })
    }
  }, 60000)
})

describe('a run', () => {
  const start = (extra = {}) => new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 11, fight: true, upgrades: true, ...extra })
  /** Destroys everything until cards or the end show up. */
  const clear = (w: World) => run(w, 90, {}, () => { for (const m of w.fight!.machines) if (m.alive) m.damage(1e6); return !!w.offer || w.wonFor >= 0 })
  it('three waves per room, a card after each of the first eight, then the win', () => {
    const w = start(), rooms: number[] = []; let cards = 0
    for (let wave = 1; wave <= LAST_WAVE; wave++) {
      clear(w); expect(w.fight!.wave).toBe(wave); rooms.push(w.room); if (w.offer) { cards++; w.choose(0) }
    }
    expect(rooms).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]); expect(cards).toBe(8); expect(w.wonFor).toBeGreaterThanOrEqual(0); expect(count(w, 'won')).toBe(1)
    const x = w.player.x; run(w, 10, { forward: 1, right: 1 }); expect(w.player.x).toBe(x); expect(w.fight!.wave).toBe(LAST_WAVE); expect(w.fight!.aliveCount).toBe(0); expect(w.wonFor).toBeGreaterThan(9)
  })
  it('a new room brings your build and health along, but nothing in the air, and gives you time to look around', () => {
    const w = start({ wave: 3, special: ['sticky', 'acid'], weapon: ['burst', 'burstLauncher'], movement: ['farDash', 'farReturn'] }); w.player.hp = 77; clear(w); w.player.hp = 77
    const f = w.fight!; f.bolts.fire(0, 1, 0, w.player, w.tuning, w.events); f.shocks.fire(0, 0, 0, 20); w.special.pools[0]!.on = w.special.items[0]!.on = w.rifle.rounds[0]!.on = true
    w.offer = [{ type: 'utility', category: 'utility', id: 'knockback', title: '', text: '' }]; w.choose(0)
    expect(w.room).toBe(1); expect(w.player.hp).toBe(77); expect(w.build.summary()).toEqual(expect.arrayContaining(['Acid', 'Grenade Launcher', 'Backwards Dash', 'Knockback']))
    expect([f.bolts.items, f.shocks.items, w.special.pools, w.special.items, w.rifle.rounds].flat().some((i) => i.on)).toBe(false)
    expect([w.player.x, w.player.z]).toEqual([ROOMS[1]!.spawn[0], ROOMS[1]!.spawn[2]]); run(w, 3); expect(f.wave).toBe(3); expect(w.player.grounded).toBe(true); expect(w.player.y).toBeLessThan(0.1); run(w, 1.5); expect(f.wave).toBe(4)
  })
  it('the old room is really gone and the new one really there', () => {
    const w = start(); const old = w.physics.wallDistance(0, 1, 0, 0, 0, -1, 40); w.enter(1); expect(w.physics.wallDistance(0, 1, 20, 1, 0, 0, 40)).toBeCloseTo(26, 1); expect(w.physics.wallDistance(0, 6, 0, 0, -1, 0, 9)).toBeCloseTo(3, 1); expect(old).toBeLessThan(5)
    let n = 0; w.physics.world.forEachCollider((c) => { if (!c.parent()) n++ }); expect(n).toBe(ROOMS[1]!.boxes.filter((b) => b.only !== 'visible').length)
  })
  it('a ram never charges across the gap beside a bridge', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 4, fight: true, room: 2 }), r = w.fight!.rams[0]!; w.fight!.nextIn(1e9); w.player.teleport(0, 3.05, 7); r.spawn(-16, 3, 12.5, w.tuning)
    let low = 9, charges = 0; run(w, 25, {}, () => { if (r.state === 'aim' && r.time < 0.01) charges++; low = Math.min(low, r.y) }); process.stdout.write(`ram on the bridge: ${charges} charges\n`); expect(charges).toBeGreaterThan(0); expect(low).toBeGreaterThan(-0.1)
  })
  it('more machines attack at once in later rooms', () => {
    const most = [0, 1, 2].map((room) => {
      const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 2, fight: true, room }), f = w.fight!; f.nextIn(1e9); const [x, , z] = ROOMS[room]!.spawn
      for (let i = 0; i < 8; i++) f.scrappers[i]!.spawn(x + Math.sin(i * 0.8) * 3, 0, z - 1 + Math.cos(i * 0.8) * 3, w.tuning)
      let n = 0; run(w, 12, {}, () => { n = Math.max(n, f.scrappers.filter((s) => s.attacking).length) }); return n
    })
    process.stdout.write(`scrappers attacking at once: ${most}\n`); expect(most[0]).toBe(DEFAULT_TUNING.scrapperTurns); expect(most[1]).toBeLessThanOrEqual(4); expect(most[2]).toBeGreaterThan(most[0]!)
  })
  it('starting later puts you in that wave\'s room; going past the end stays there', () => {
    expect([1, 3, 4, 6, 7, 9, 12].map(roomOf)).toEqual([0, 0, 1, 1, 2, 2, 2]); expect(start({ wave: 7 }).room).toBe(2)
    const w = start({ wave: 10 }); clear(w); expect(w.offer).not.toBeNull(); w.choose(0); expect(w.room).toBe(2); expect(count(w, 'room')).toBe(0)
  })
  it('a shell still in the air cannot take the win away', () => {
    const w = new World({ ...DEFAULT_TUNING }, { seed: 11, fight: true, upgrades: true, wave: 9 }); w.player.hp = 1
    run(w, 90, {}, () => { for (const m of w.fight!.machines) if (m.alive) m.damage(1e6); w.player.hp = 1; return count(w, 'waveClear') > 0 })
    w.fight!.bolts.fire(w.player.x, 1, w.player.z - 6, w.player, w.tuning, w.events); run(w, 2); expect(w.deadFor).toBe(-1); expect(w.wonFor).toBeGreaterThan(0)
  })
})
