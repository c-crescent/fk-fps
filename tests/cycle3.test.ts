import { beforeAll, describe, expect, it } from 'vitest'
import { KINDS, ROLES, waveGroup, type MachineKind } from '../src/content/machines'
import { LAST_WAVE, ROOMS, startAt } from '../src/content/rooms'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import type { Machine } from '../src/sim/machine'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { SECOND_AT, type SwordmasterState } from '../src/sim/swordmaster'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
const HALL = 5, FULL = DEFAULT_TUNING.swordmasterHealth
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command) => boolean | void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (each?.(c)) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = c.alt = false }
  return seconds
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length
/** An empty fight with the player somewhere. */
const empty = (x: number, y: number, z: number, tuning = {}, extra = {}) => { const w = new World({ ...DEFAULT_TUNING, health: 1e4, ...tuning }, { seed: 3, fight: true, ...extra }); w.fight!.nextIn(1e9); w.player.teleport(x, y + 0.05, z); return w }
const lost = (w: World) => w.tuning.health - w.player.hp
const towards = (w: World, m: { x: number; z: number }) => Math.atan2(w.player.x - m.x, w.player.z - m.z)
const away = (w: World, m: { x: number; z: number }) => Math.atan2(m.x - w.player.x, m.z - w.player.z)

describe('scorcher', () => {
  const duel = (dist = 6, tuning = {}) => { const w = empty(0, 0, 14, tuning), m = w.fight!.scorchers[0]!; m.spawn(0, 0, 14 - dist, w.tuning); return { w, m } }
  it('walks up slowly, warns, then burns whoever stands in the flame again and again', () => {
    const { w, m } = duel(14); expect(run(w, 10, {}, () => m.state === 'light')).toBeGreaterThan(2.5); expect(count(w, 'torch')).toBe(1); expect(m.fan!.on).toBe(true)
    expect(run(w, 3, {}, () => m.state === 'burn')).toBeCloseTo(0.7, 1); expect(lost(w)).toBe(0)
    run(w, 4, {}, () => m.state === 'recover'); expect(lost(w)).toBe(60); expect(m.fan!.on).toBe(false)
  })
  it('backing out of its reach works, and so does running round it, at every speed', () => {
    for (const runSpeed of [9.5, 9.5 * 0.65]) {
      const a = duel(5, { runSpeed }); run(a.w, 5, {}, () => a.m.state === 'light'); run(a.w, 0.3); run(a.w, 3.2, {}, (c) => { c.yaw = away(a.w, a.m); c.forward = 1; return a.m.state === 'recover' }); expect(lost(a.w), `away at ${runSpeed}`).toBeLessThanOrEqual(runSpeed > 9 ? 0 : 6)
      const b = duel(4, { runSpeed }); run(b.w, 5, {}, () => b.m.state === 'light'); run(b.w, 0.15); run(b.w, 4, {}, (c) => { const d = Math.hypot(b.w.player.x - b.m.x, b.w.player.z - b.m.z); c.yaw = towards(b.w, b.m); c.right = 1; c.forward = d > 3.2 ? 0.3 : d < 2.4 ? -0.3 : 0; return b.m.state === 'recover' })
      process.stdout.write(`scorcher, circling at ${runSpeed}: ${lost(b.w)} damage\n`); expect(lost(b.w), `round at ${runSpeed}`).toBeLessThanOrEqual(12)
    }
  })
  it('a wall stops the flame', () => {
    const { w, m } = duel(5); run(w, 5, {}, () => m.state === 'burn'); const hp = w.player.hp, sees = w.physics.sees.bind(w.physics)
    run(w, 0.3); expect(w.player.hp).toBeLessThan(hp); w.physics.sees = () => false; const then = w.player.hp; run(w, 1); expect(w.player.hp).toBe(then); w.physics.sees = sees
  })
  it('its tank is weak from behind, not from in front', () => {
    for (const behind of [true, false]) {
      const { w, m } = duel(6, { spread: 0 }); run(w, 1); const body = m as unknown as { sync(jump: boolean): void }; m.step = () => {}; m.yaw = m.pyaw = behind ? Math.PI : 0; body.sync(true); run(w, 0.05)
      const p = w.player, d = p.z - m.z - (behind ? 0.85 : -0.85); run(w, 0.05, { yaw: 0, pitch: Math.atan2(1.35 - p.y - 1.62, d), fire: true }); expect(m.hp).toBeLessThan(450); expect(w.stats.weakHits > 0, `behind: ${behind}`).toBe(behind)
    }
  })
})

describe('sniper', () => {
  const duel = (dist = 24, tuning = {}) => { const w = empty(0, 0, 20, { sniperSpeed: 0.001, ...tuning }), m = w.fight!.snipers[0]!; w.fight!.nextIn(1e9); m.spawn(0, 0, 20 - dist, w.tuning); return { w, m } }
  const shot = (w: World, m: { state: string }, move: (c: Command, t: number) => void) => { expect(run(w, 6, {}, () => m.state === 'aim')).toBeLessThan(6); let t = 0; run(w, 3, {}, (c) => { move(c, t += 1 / STEP_HZ); return m.state === 'recover' }); run(w, 0.05) }
  it('aims for 1.8 s, blinks, and hits at once whoever stands still', () => {
    const { w, m } = duel(); run(w, 6, {}, () => m.state === 'aim'); expect(count(w, 'snipe')).toBe(1); expect(run(w, 3, {}, () => m.state === 'recover')).toBeCloseTo(1.8, 1); expect(count(w, 'snipeHot')).toBe(1); expect(count(w, 'crack')).toBe(1); expect(lost(w)).toBe(30)
  })
  it('running one way is safe even if you start late; hopping back and forth on the spot is not', () => {
    for (const side of [1, -1]) { const { w, m } = duel(); shot(w, m, (c, t) => { c.right = t > 1.1 ? side : 0 }); expect(lost(w), `side ${side}`).toBe(0) }
    const { w, m } = duel(); shot(w, m, (c, t) => { c.right = Math.floor(t / 0.15) % 2 ? 1 : -1 }); expect(lost(w)).toBe(30)
  })
  it('gives up when you get behind something', () => {
    const { w, m } = duel(); run(w, 6, {}, () => m.state === 'aim'); w.physics.sees = () => false; run(w, 0.5); expect(m.state).toBe('move'); run(w, 2); expect(lost(w)).toBe(0); expect(count(w, 'crack')).toBe(0)
  })
  it("Block stops its shot", () => {
    const w = empty(0, 0, 20, { sniperSpeed: 0.001 }), m = w.fight!.snipers[0]!; w.build.take({ type: 'utility', category: 'utility', id: 'block', title: '', text: '' }); m.spawn(0, 0, -4, w.tuning); shot(w, m, (c, t) => { c.melee = Math.abs(t - 1.7) < 0.005 }); expect(count(w, 'crack')).toBe(1); expect(lost(w)).toBe(0)
  })
})

describe('shrike', () => {
  const duel = (x = 0, z = 14, tuning = {}) => { const w = empty(x, 0, z, tuning), m = w.fight!.shrikes[0]!; m.spawn(x, 0, z - 9, w.tuning); return { w, m } }
  it('circles overhead, marks a spot, dives, and is stuck there for a moment', () => {
    const { w, m } = duel(); expect(run(w, 10, {}, () => m.state === 'mark')).toBeLessThan(6); expect(m.y).toBeGreaterThan(4); expect(count(w, 'screech')).toBe(1)
    expect(run(w, 3, {}, () => m.state === 'stuck')).toBeLessThan(1.5); expect(lost(w)).toBe(14); expect(m.y).toBeLessThan(0.4); expect(run(w, 3, {}, () => m.state !== 'stuck')).toBeCloseTo(1.2, 1); run(w, 3, {}, () => m.state === 'circle'); expect(m.y).toBeGreaterThan(4)
  })
  it('running any way is enough, at every speed', () => {
    for (const runSpeed of [9.5, 9.5 * 0.65]) for (const yaw of [0, 1.6, 3.1, -1.6]) {
      const { w, m } = duel(0, 14, { runSpeed }); run(w, 10, {}, () => m.state === 'mark'); run(w, 0.5); run(w, 2, { yaw, forward: 1 }, () => m.state === 'stuck'); expect(m.state).toBe('stuck'); expect(lost(w), `${yaw} at ${runSpeed}`).toBe(0)
    }
  })
  it('thrown about by a steam vent, it drops to the floor and flies up again', () => {
    const { w, m } = duel(); run(w, 2, {}, () => m.state === 'circle'); m.toss(6); run(w, 4, {}, () => m.y < 0.3); expect(m.y).toBeLessThan(0.3); run(w, 5, {}, () => m.y > 5); expect(m.y).toBeGreaterThan(5)
  })
  it('a whole flock keeps diving in every arena, at most two at once, and stays inside', () => {
    for (let room = 0; room < ROOMS.length; room++) {
      const w = empty(0, 0, 12, {}, { room }), f = w.fight!; for (const [i, s] of f.shrikes.slice(0, 6).entries()) s.spawn(...ROOMS[room]!.enemySpawns[i % ROOMS[room]!.enemySpawns.length]!, w.tuning)
      let most = 0; run(w, 15, {}, () => { most = Math.max(most, f.shrikes.filter((s) => s.attacking).length); for (const s of f.shrikes) if (s.alive && (Math.abs(s.x) > w.physics.walls.x || Math.abs(s.z) > w.physics.walls.z || s.y < -0.1 || !Number.isFinite(s.y))) throw new Error(`room ${room}: out`) })
      process.stdout.write(`flock in room ${room}: ${count(w, 'peck')} dives in 15 s\n`); expect(count(w, 'peck') + lost(w) / 14, `room ${room}`).toBeGreaterThan(4); expect(most).toBeLessThanOrEqual(2)
    }
  })
})

describe('Swordmaster', () => {
  const duel = (x = 0, z = 12, tuning = {}, seed = 3, extra = {}) => { const w = new World({ ...DEFAULT_TUNING, health: 1e6, ...tuning }, { seed, fight: true, room: HALL, ...extra }), m = w.fight!.swordmasters[0]!; w.fight!.nextIn(1e9); w.player.teleport(x, 0.05, z); m.spawn(0, 0, z > 0 ? -12 : 12, w.tuning); return { w, m } }
  /** Waits for a state, with no damage counted so far. */
  const until = (w: World, m: { state: string }, state: SwordmasterState) => { expect(run(w, 40, {}, () => m.state === state), `never reached ${state}`).toBeLessThan(40); w.player.hp = w.tuning.health }
  it('drops in, then uses every attack, never leaves the hall and never stands still for long', () => {
    for (const hp of [FULL, FULL * 0.2]) for (const [x, z] of [[0, 12], [12, 0], [-18, -20], [0, -2]] as const) {
      const { w, m } = duel(x, z); run(w, 1); m.hp = hp; const seen = new Set<string>(); let idle = 0, longest = 0
      run(w, 30, {}, () => { seen.add(m.state); idle = m.attacking ? 0 : idle + 1; longest = Math.max(longest, idle); if (Math.abs(m.x) > w.physics.walls.x || Math.abs(m.z) > w.physics.walls.z || !Number.isFinite(m.x)) throw new Error('left the hall') })
      process.stdout.write(`swordmaster ${hp < FULL ? 'two swords' : 'one'} vs ${x},${z}: ${lost(w)} damage in 30 s standing still, longest pause ${(longest / 120).toFixed(1)} s, ${[...seen].join(' ')}\n`)
      for (const s of ['dash', 'cut', 'spin', 'send']) expect(seen, `${hp} at ${x},${z}`).toContain(s)
      expect(longest / 120).toBeLessThan(5); expect(lost(w)).toBeGreaterThan(30); expect(m.charged).toBe(hp < FULL * SECOND_AT)
    }
  })
  it('a dash, a slash, a spin and a flying slash each hurt', () => {
    for (const [from, to, damage] of [['crouch', 'skid', 'bladeDashDamage'], ['raise', 'cut', 'slashDamage'], ['lift', 'skid', 'waveDamage']] as const) {
      const { w, m } = duel(); until(w, m, from); run(w, 5, {}, () => m.state === to); run(w, from === 'lift' ? 0.6 : 0.05); expect(lost(w), from).toBe(DEFAULT_TUNING[damage])
    }
    const { w, m } = duel(); until(w, m, 'spin'); run(w, 5, {}, () => m.state === 'dizzy'); expect(lost(w)).toBeGreaterThanOrEqual(24)
  })
  it('every attack can be dodged on foot, at every speed', () => {
    for (const runSpeed of [9.5, 9.5 * 0.65]) {
      const dash = duel(0, 12, { runSpeed }); until(dash.w, dash.m, 'crouch'); let yaw = away(dash.w, dash.m); run(dash.w, 0.35); run(dash.w, 2, { yaw: yaw + Math.PI / 2, forward: 1 }, () => dash.m.state === 'skid'); expect(lost(dash.w), `dash at ${runSpeed}`).toBe(0)
      const wave = duel(0, 12, { runSpeed }); until(wave.w, wave.m, 'lift'); yaw = away(wave.w, wave.m); run(wave.w, 0.3); run(wave.w, 2, { yaw: yaw + Math.PI / 2, forward: 1 }); expect(lost(wave.w), `wave at ${runSpeed}`).toBe(0)
      const slash = duel(0, 12, { runSpeed }); until(slash.w, slash.m, 'raise'); run(slash.w, 0.15); run(slash.w, 3, {}, (c) => { c.yaw = away(slash.w, slash.m); c.forward = 1; return slash.m.state === 'skid' }); process.stdout.write(`slashes, backing off at ${runSpeed}: ${lost(slash.w)}\n`); expect(lost(slash.w), `slash at ${runSpeed}`).toBeLessThanOrEqual(runSpeed > 9 ? 0 : 16)
      const spin = duel(0, 12, { runSpeed }); until(spin.w, spin.m, 'wind'); run(spin.w, 0.15); run(spin.w, 4.5, {}, (c) => { c.yaw = away(spin.w, spin.m) + 1; c.forward = 1; return spin.m.state === 'dizzy' }); process.stdout.write(`spin, running at ${runSpeed}: ${lost(spin.w)}\n`); expect(lost(spin.w), `spin at ${runSpeed}`).toBeLessThanOrEqual(runSpeed > 9 ? 0 : 36)
    }
  })
  it('a flying slash can be jumped', () => {
    const { w, m } = duel(); until(w, m, 'send'); run(w, 2, {}, (c) => { const s = w.fight!.cuts.items.find((i) => i.on); c.jump = !!s && Math.hypot(s.x - w.player.x, s.z - w.player.z) < 5 }); expect(lost(w)).toBe(0)
  })
  it('cannot be stunned, pushed or launched, and never pins the player', () => {
    const { w, m } = duel(); run(w, 2); const any: Machine = m; any.stun(2); any.toss(9); expect(m.helpless).toBe(false); let held = 0
    let steps = 0
    run(w, 30, { forward: 1 }, (c) => { c.yaw = Math.floor(steps++ / 90) * 2.4; const p = w.player, d = Math.hypot(p.x - m.x, p.z - m.z); held = d < 0.9 && Math.hypot(p.vx, p.vz) < 0.5 ? held + 1 : 0; if (held > 90) throw new Error('stuck on it') })
  })
  it('helpers keep coming, and fall with it', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 5, fight: true, upgrades: true, wave: 3 * LAST_WAVE }), f = w.fight!
    run(w, 20); expect(f.boss).toBe(f.swordmasters[0]); expect(w.room).toBe(HALL); expect(f.aliveCount).toBeGreaterThan(2); expect(f.aliveCount).toBeLessThanOrEqual(8)
    f.boss!.damage(1e9); run(w, 0.5); expect(f.aliveCount).toBe(0); expect(w.canGoOn).toBe(false)
  })
})

describe('cycle 3', () => {
  it('brings one new machine in per room, each in the first wave there', () => {
    const first = (k: MachineKind) => { for (let n = 1; n <= 27; n++) if (waveGroup(n)[k]) return n; return 0 }
    expect([first('scorcher'), first('sniper'), first('shrike'), first('swordmaster')]).toEqual([19, 22, 25, 0])
    for (let n = 19; n <= 27; n++) { const g = waveGroup(n), roles = KINDS.filter((k) => g[k] > 0).map((k) => ROLES[k]); expect(roles).toContain('melee'); expect(roles).toContain('ranged') }
  })
  it('a wave of it can be replayed exactly, and every machine gets in', () => {
    for (const wave of [21, 29, 30]) {
      const play = () => {
        const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 9, fight: true, upgrades: true, ...startAt(wave) }), f = w.fight!; let sum = 0, steps = 0
        run(w, 25, {}, (c) => { c.yaw = Math.sin(steps / 300) * 3; c.forward = 1; c.fire = steps % 240 < 120; steps++; if (w.offer) w.choose(0); for (const m of f.machines) if (m.alive) sum = (sum * 31 + m.x * 7 + m.y + m.z * 3) % 1e6 })
        return [sum, w.player.x, w.player.hp, f.wave]
      }
      const a = play(); expect(play()).toEqual(a); expect(Number.isFinite(a[0])).toBe(true)
    }
  })
})
