import { beforeAll, describe, expect, it } from 'vitest'
import { KITS } from '../src/content/kits'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { Build } from '../src/sim/build'
import { newCommand, type Command } from '../src/sim/command'
import { DT, initPhysics } from '../src/sim/physics'
import { PLAYER } from '../src/sim/player'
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
  it('offers no Vector upgrades, and every card changes a number the class uses', () => {
    for (let seed = 1; seed < 80; seed++) {
      const b = new Build(new Rng(seed), KITS.deadeye)
      for (let n = 0; n < 9; n++) for (const c of [b.offer()].flatMap((o) => (b.take(o[n % 3]!), o))) {
        expect(c.type).not.toBe('tree'); if (c.type === 'stat') { expect(['blastDamage', 'blastRadius']).not.toContain(c.up); expect(c.title).not.toMatch(/Rifle|Grenade/) }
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
