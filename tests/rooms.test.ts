import { beforeAll, describe, expect, it } from 'vitest'
import { LAST_WAVE, roomOf, ROOMS, waveNumber } from '../src/content/rooms'
import { waveGroup as group } from '../src/content/machines'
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
  [[0, 0, 20], [-19, 3, -10], [19, 3, -12], [9, 0, -18], [9, 3, -18]],
  [[0, 0, 20], [0, 3, 3], [-6, 3, -3], [23, 0, 0], [-22, 0, -21], [0, 0, -20]],
  [[0, 0, 25], [-18, 3, 0], [18, 3, 10], [0, 3, 7], [0, 3, -7], [7, 0, 0], [0, 0, 7], [19, 0, -27]],
  [[0, 0, 19], [0, 0, 0], [13.5, 0, 0], [-5.5, 0, -12], [20, 0, 20]],
]
const inside = (w: World, a: { x: number; y: number; z: number }) => a.y > (w.room === 2 ? -4 : -0.1) && a.y < 11 && Math.abs(a.x) < ROOMS[w.room]!.walls.x && Math.abs(a.z) < ROOMS[w.room]!.walls.z

describe.each([0, 1, 2, 3])('room %i', (room) => {
  it('connects every spawn point to every part of it, for small and big machines', () => {
    const t0 = performance.now(), { nav, bigNav } = pathsOf(room), ms = performance.now() - t0
    process.stdout.write(`room ${room + 1}: paths built in ${ms.toFixed(0)} ms\n`)
    for (const [map, reach] of [[nav, 1.6], [bigNav, 2.6]] as const) for (const goal of [...SPOTS[room]!, ROOMS[room]!.spawn]) {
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

describe('standing right below a machine', () => {
  it.each([[0, 'gunners', -16.7, -0.9, -16.7, 2.5, -0.5], [0, 'gunners', 16.9, -3.9, 16.6, 2.3, -3.6], [2, 'scrappers', 20, -14.3, 19.7, 2.4, -14.6], [2, 'scrappers', -0.9, -5.2, -0.1, 3, -5.3], [2, 'stompers', 1.4, 5, 1.4, 3, 5.5], [2, 'rams', 3.4, -5, 3.7, 3, -5.6], [2, 'stompers', -18.7, 14.9, -20.3, 0.9, 18.7], [1, 'gunners', -9.1, 1.5, 3.1, 0, 5.4]] as const)('is no hiding place: room index %i, %s', (room, kind, x, z, mx, my, mz) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 3, fight: true, room }), f = w.fight!, m = f[kind][0]!; f.nextIn(1e9); w.player.teleport(x, 0.05, z); m.spawn(mx, my, mz, w.tuning)
    run(w, 15); expect(m.y).toBeLessThan(0.5); expect(Math.hypot(m.x - mx, m.z - mz)).toBeGreaterThan(0.8)
  })
})

const waveGroup = (wave: number) => group(waveNumber(wave))
describe('late waves', () => {
  it.each([[0, 4], [0, 6], [0, 9], [0, 12], [0, 16], [1, 4], [1, 6], [2, 7], [2, 9], [0, 13], [1, 16], [2, 19]])('room index %i, wave %i: every kind takes part and nobody leaves', (room, wave) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: wave, fight: true, room, wave }), f = w.fight!, acted = new Set<string>(), acts: Record<string, number> = {}, was = new Map<object, boolean>(); let i = 0, bad = 0
    run(w, 45, {}, (c) => {
      c.yaw = i / 300; c.forward = i % 400 < 260 ? 1 : 0; c.right = Math.sin(i / 90) > 0 ? 1 : -1; c.jump = i % 170 === 0; c.movement = i % 330 === 0; i++
      for (const m of f.machines) if (m.alive) {
        const on = m.attacking
        if (on && !was.get(m)) { acted.add(m.kind); acts[m.kind] = (acts[m.kind] ?? 0) + 1 }
        was.set(m, on)
        if (!inside(w, m) && !(m.kind === 'kestrel' && m.y > 5)) bad++   // the Kestrel flies in from above
      }
      if (!inside(w, w.player)) bad++
    })
    expect(bad).toBe(0)
    const g = waveGroup(wave)
    for (const [kind, n] of Object.entries(g)) if (n) { expect(acted, kind).toContain(kind); if (['ram', 'stomper', 'mortar'].includes(kind)) expect(acts[kind] ?? 0, kind).toBeGreaterThan(1) }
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
  it('three waves per room, a card after each, then the boss and the win', () => {
    const w = start(), rooms: number[] = []; let cards = 0
    for (let wave = 1; wave <= LAST_WAVE; wave++) {
      clear(w); expect(w.fight!.wave).toBe(wave); rooms.push(w.room); if (w.offer) { cards++; w.choose(0) }
    }
    expect(rooms).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2, 3]); expect(cards).toBe(9); expect(w.wonFor).toBeGreaterThanOrEqual(0); expect(count(w, 'won')).toBe(1)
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
    let n = 0; w.physics.world.forEachCollider((c) => { if (!c.parent()) n++ }); expect(n).toBe(ROOMS[1]!.boxes.filter((b) => b.only !== 'visible').length + ROOMS[1]!.drums!.length)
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
  it('starting later puts you in that wave\'s room, in either cycle', () => {
    expect([1, 3, 4, 6, 7, 9, 10, 11, 13, 14, 17, 19, 20].map(roomOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 0, 0, 1, 2, 2, 4]); expect(start({ wave: 7 }).room).toBe(2)
    expect([1, 9, 11, 12, 19].map(waveNumber)).toEqual([1, 9, 10, 11, 18])
    const w = start({ wave: 13 }); clear(w); expect(w.offer).not.toBeNull(); w.choose(0); expect(w.room).toBe(1); expect(count(w, 'room')).toBe(1)
  })
  it('after a boss you can carry on: same build, full health, nine more cards, another boss; after the third it is over', () => {
    const w = start({ wave: LAST_WAVE, weapon: ['burst'] }), rooms: number[] = []; expect(w.canGoOn).toBe(false); clear(w); expect(w.canGoOn).toBe(true); w.player.hp = 5; w.goOn()
    expect(w.wonFor).toBe(-1); expect(w.player.hp).toBe(w.tuning.health); expect(w.build.summary().length).toBe(1); expect(w.room).toBe(0); let cards = 0
    for (let wave = LAST_WAVE + 1; wave <= 3 * LAST_WAVE; wave++) { if (wave === 2 * LAST_WAVE + 1) { expect(w.canGoOn).toBe(true); w.goOn() } clear(w); expect(w.fight!.wave).toBe(wave); rooms.push(w.room); if (w.offer) { cards++; w.choose(0) } }
    expect(rooms).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2, 4, 0, 0, 0, 1, 1, 1, 2, 2, 2, 5]); expect(cards).toBe(18); expect(w.wonFor).toBeGreaterThanOrEqual(0); expect(w.canGoOn).toBe(false); w.goOn(); expect(w.room).toBe(5)
  })
  it('the Kestrel comes back as one of the crowd', () => {
    const w = start({ wave: 11 }), k = w.fight!.kestrels[0]!; k.boss = true; run(w, 40, {}, () => k.alive); expect(k.alive).toBe(true); expect(k.maxHp).toBe(900); expect(w.fight!.boss).toBeNull()
  })
  it('a shell still in the air cannot take the win away', () => {
    const w = new World({ ...DEFAULT_TUNING }, { seed: 11, fight: true, upgrades: true, wave: LAST_WAVE }); w.player.hp = 1
    run(w, 90, {}, () => { for (const m of w.fight!.machines) if (m.alive) m.damage(1e6); w.player.hp = 1; return count(w, 'waveClear') > 0 })
    w.fight!.bolts.fire(w.player.x, 1, w.player.z - 6, w.player, w.tuning, w.events); run(w, 2); expect(w.deadFor).toBe(-1); expect(w.wonFor).toBeGreaterThan(0)
  })
})

describe('hazards', () => {
  const at = (room: number, x: number, y: number, z: number, tuning = {}, extra = {}) => { const w = new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 5, fight: true, room, ...extra }); w.fight!.nextIn(1e9); w.player.teleport(x, y + 0.05, z); return w }
  const tile = (w: World, i = 0) => w.hazards.tiles[i]!
  it('room 1 has no tiles or pits; every tile lies on level floor that machines can reach', () => {
    expect(ROOMS[0]!.tiles ?? []).toEqual([]); expect(ROOMS[0]!.pits ?? []).toEqual([])
    for (const room of [1, 2]) for (const t of ROOMS[room]!.tiles!) { const w = at(room, ...ROOMS[room]!.spawn)
      for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) expect(1 - w.physics.wallDistance(t.at[0] + sx * t.size[0] * 0.49, t.at[1] + 1, t.at[2] + sz * t.size[1] * 0.49, 0, -1, 0, 5), `${t.at}`).toBeCloseTo(0, 2)
      expect(pathsOf(room).nav.nodeAt(...t.at)).toBeGreaterThanOrEqual(0); expect(Math.hypot(t.at[0] - ROOMS[room]!.spawn[0], t.at[2] - ROOMS[room]!.spawn[2])).toBeGreaterThan(3.5) }
  })
  it('a tile warns for 0.8 s, hits once, then rests', () => {
    const w = at(1, -11.5, 0, 0); const armed = run(w, 1, {}, () => tile(w).state === 'armed'); expect(armed).toBeLessThan(0.3); expect(w.player.hp).toBe(100)
    const wait = run(w, 2, {}, () => w.player.hp < 100); expect(wait).toBeCloseTo(0.8, 1); expect(w.player.hp).toBe(85); run(w, 2); expect(w.player.hp).toBe(85); expect(count(w, 'shock')).toBe(1); run(w, 2.5); expect(w.player.hp).toBe(70)
  })
  it.each([['walking off', { forward: 1 }, 0], ['a normal jump at the right time', {}, 0.72]] as const)('%s avoids it', (_n, cmd, jump) => {
    const w = at(1, -11.5, 0, 0); run(w, 1, {}, () => tile(w).state === 'armed'); if (jump) { run(w, jump); run(w, 0.55, { jump: true }) } else run(w, 1.5, cmd); expect(count(w, 'shock')).toBe(1); expect(w.player.hp).toBe(100)
  })
  it('running straight across never hurts, and machines alone never set it off', () => {
    const w = at(1, -11.5, 0, 6); run(w, 2.5, { forward: 1 }); expect(count(w, 'shock')).toBe(1); expect(w.player.hp).toBe(100)
    const m = at(1, 0, 0, 20); m.fight!.scrappers[0]!.spawn(-11.5, 0, 0, m.tuning); run(m, 0.6); expect(tile(m).state).toBe('idle')
  })
  it('machines on it are hit too, and count as your kills', () => {
    const w = at(1, -11.5, 0, 0, { health: 1000, scrapperSpeed: 0 }), s = w.fight!.scrappers[0]!; run(w, 0.2); s.spawn(-12.8, 0, 1, w.tuning); s.step = () => {}; run(w, 1.5); expect(s.alive).toBe(false); expect(w.stats.kills).toBe(1)
  })
  it('the pit costs 25 health and puts you back beside it, without recharging anything', () => {
    const w = at(2, 0, 0, 6.5); run(w, 0.2); w.special.stock = 0; w.player.moves.stock = 0; w.player.dashJumpCooldown = 99; run(w, 0.5, { forward: 1 }); run(w, 3, {}, () => w.player.hp < 100)
    expect(w.player.hp).toBe(75); expect(w.player.moves.stock).toBe(0); expect(w.physics.inPit(w.player.x, w.player.z)).toBe(false); run(w, 0.3); expect(w.player.grounded).toBe(true); expect(Math.abs(w.player.z)).toBeLessThan(7); run(w, 2); expect(w.player.hp).toBe(75); expect(count(w, 'fell')).toBe(1)
  })
  it('a last fall is a normal death, and a Dash Jump clears the pit', () => {
    const w = at(2, 0, 0, 6.5); w.player.hp = 10; run(w, 0.5, { forward: 1 }); run(w, 2); expect(w.deadFor).toBeGreaterThan(0)
    const j = at(2, 0, 0, 7, {}, { movement: ['dashJump'] }); run(j, 0.2); run(j, 0.08, { movement: true }); run(j, 1.2, { jump: true }); expect(j.player.z).toBeLessThan(-4.5); expect(count(j, 'fell')).toBe(0)
  })
  it('machines walk around the pit; only a knock or a lunge takes a small one down', () => {
    const w = at(2, 0, 0, 6.8, { health: 1e6, scrapperDamage: 0 }), f = w.fight!; [f.gunners[0]!, f.gunners[1]!, f.rams[0]!, f.stompers[0]!].forEach((m, i) => m.spawn(-9 + i * 6, 0, -13, w.tuning)); run(w, 30); expect(f.machines.filter((m) => m.alive).length).toBe(4)
    const k = at(2, 0, 0, 20), s = k.fight!.gunners[0]!; s.spawn(0, 0, 5.2, k.tuning); s.shove(0, -14, 0.4); run(k, 2); expect(s.alive).toBe(false); expect(k.stats.kills).toBe(1)
  })
  it('a mortar shells the edge, not the void, when you are over the pit', () => {
    const w = at(2, 0, 0, 9); w.fight!.shells.fire(0, 3, 20, { x: 1, y: 1, z: 3, vx: 0, vz: 0 }, 0, w.tuning); const s = w.fight!.shells.items[0]!; expect(s.y).toBeCloseTo(0, 1); expect(w.physics.inPit(s.x, s.z)).toBe(false)
  })
  it('Hover carries you over the pit', () => {
    const w = at(2, 0, 0, 8, {}, { movement: ['jetPack', 'jetHover'] }); run(w, 0.2); run(w, 1, { movement: true, movementHeld: true }); run(w, 2.6, { movementHeld: true, forward: 1 }); expect(count(w, 'fell')).toBe(0); expect(w.player.z).toBeLessThan(-4.5)
  })
})

describe('tall machines and ramps', () => {
  it.each([['gunners', -21.1, 13.4], ['gunners', 21.5, -14], ['lancers', -21.5, 14], ['lancers', 14, -13.5]] as const)('%s next to a ramp at %d, %d find their way out', (kind, x, z) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e9 }, { seed: 3, fight: true, room: 2 }), f = w.fight!, m = f[kind][0]!
    f.nextIn(1e9); w.player.teleport(x > 0 ? -12 : 12, 0.05, z > 0 ? -25 : 25); m.spawn(x, 0, z, w.tuning)
    let i = 0; while (i < 25 * 120 && !m.attacking) { w.step(newCommand()); w.events.clear(); i++ }
    expect(m.attacking).toBe(true)
  }, 30000)
})

describe('the last Mortar', () => {
  it('comes out from behind cover when it is the only one left', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e9 }, { seed: 3, fight: true, room: 0 }), f = w.fight!, m = f.mortars[0]!, p = w.player
    f.nextIn(1e9); p.teleport(4, 0.05, -27.5); m.spawn(-0.3, 0, -11.2, w.tuning)
    const seen = () => w.physics.sees(p.x, p.y + 1.6, p.z, m.x, m.centerY, m.z)
    run(w, 1); expect(seen(), 'hidden at first').toBe(false)
    let i = 0; while (i < 25 * 120 && !seen()) { w.step(newCommand()); w.events.clear(); i++ }
    expect(seen()).toBe(true)
  }, 30000)
})

describe('no hiding place', () => {
  it.each([[0, -20.8, -0.1, 'scrappers', -10, 5], [1, 0, 5.4, 'scrappers', 9.5, 14.6], [1, 0, 5.4, 'squibs', 9.5, 14.6]] as const)('room %d, under the ramp at %d, %d: %s come in after you', (room, x, z, kind, mx, mz) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e9 }, { seed: 1, fight: true, room }); w.fight!.nextIn(1e9); w.player.teleport(x, 0.03, z); w.fight![kind][0]!.spawn(mx, 0, mz, w.tuning)
    run(w, 15); expect(w.player.hp).toBeLessThan(1e9)
  })
})
