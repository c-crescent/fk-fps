import { beforeAll, describe, expect, it } from 'vitest'
import { LAST_WAVE, ROOMS } from '../src/content/rooms'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { armed, SEGMENTS, SPACING, SPLIT_AT, VENT, type Adder, type Chain, type ChainState } from '../src/sim/adder'
import { newCommand, type Command } from '../src/sim/command'
import type { Machine } from '../src/sim/machine'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
const DEN = 4, FULL = DEFAULT_TUNING.adderHealth
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command) => boolean | void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (each?.(c)) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = c.alt = false }
  return seconds
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length
/** Only the Adder: no helpers, no shock traps. */
function duel(x = 0, z = 0, tuning = {}, seed = 3): { w: World; a: Adder } {
  const w = new World({ ...DEFAULT_TUNING, health: 1e6, trapEvery: 1e9, ...tuning }, { seed, fight: true, room: DEN }), a = w.fight!.adders[0]!
  w.fight!.nextIn(1e9); w.player.teleport(x, 0.05, z); a.spawn(0, 0, z > 0 ? -18 : 18, w.tuning)
  return { w, a }
}
/** Both halves, or the whole snake. */
const alive = (w: World) => w.fight!.adders.filter((a) => a.alive)
const lost = (w: World) => w.tuning.health - w.player.hp
const until = (w: World, a: Adder, state: ChainState, seconds = 60): Chain => { let c: Chain | undefined; const t = run(w, seconds, {}, () => !!(c = a.chains.find((q) => q.state === state && q.time >= 0))); expect(t, `never reached ${state}`).toBeLessThan(seconds); w.player.hp = w.tuning.health; return c! }
it('Drain Field reaches the tail, not only the head', () => {
  const w = new World({ ...DEFAULT_TUNING, health: 1e6, trapEvery: 1e9 }, { seed: 3, kit: 'reaver', special: ['harvest', 'harvestDrain'], fight: true, room: DEN }), a = w.fight!.adders[0]!
  w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 0); a.spawn(0, 0, 18, w.tuning)
  run(w, 3); const tail = a.segments[SEGMENTS - 1]!, d = Math.hypot(tail.x, tail.z) || 1; w.player.teleport(tail.x - (tail.x / d) * 2.5, 0.05, tail.z - (tail.z / d) * 2.5)
  expect(Math.hypot(a.x - w.player.x, a.z - w.player.z)).toBeGreaterThan(12)
  const c = { ...newCommand(), special: true }, before = a.hp; w.step(c); run(w, 0.6); expect(a.hp).toBeLessThan(before)
})
const SPOTS: [number, number][] = [[0, 0], [0, 20], [8, 10.2], [-10.3, 8], [23, 23], [-23, 0], [8, 0], [-8, -10.3]]

describe('Adder: body', () => {
  it.each(SPOTS)('player at %d, %d: keeps attacking and stays in one piece, clear of walls and pillars', (x, z) => {
    for (const hp of [FULL, FULL * 0.2]) {
      const { w, a } = duel(x, z); a.hp = hp; let attacks = 0, was = false, idle = 0, longest = 0, near = 99, gap = 0; const seen = new Set<string>(), any = () => alive(w).some((q) => q.attacking)
      run(w, 40, {}, () => {
        if (any() && !was) attacks++; was = any(); if (a.rising <= 0) idle = was ? 0 : idle + 1; longest = Math.max(longest, idle)
        for (const c of alive(w).flatMap((q) => q.chains)) { seen.add(c.state); c.segs.forEach((s, i) => { if (i) gap = Math.max(gap, Math.abs(Math.hypot(s.x - c.segs[i - 1]!.x, s.z - c.segs[i - 1]!.z) - SPACING)) }) }
        for (const s of alive(w).flatMap((q) => q.chains[0]!.segs)) { if (Math.abs(s.x) > 22.7 || Math.abs(s.z) > 22.7 || !Number.isFinite(s.x)) throw new Error('left the arena'); for (const b of w.physics.towers) near = Math.min(near, Math.hypot(Math.max(0, Math.abs(s.x - b.x) - b.hx), Math.max(0, Math.abs(s.z - b.z) - b.hz))) }
      })
      process.stdout.write(`adder ${hp < FULL ? 'halves' : 'whole'} vs ${x},${z}: ${attacks} attacks, longest pause ${(longest / 120).toFixed(1)} s, gap off by ${gap.toFixed(2)}, pillars ${near.toFixed(2)} m, ${lost(w).toFixed(0)} damage in 40 s standing still, ${[...seen]}\n`)
      expect(attacks).toBeGreaterThan(6); expect(longest / 120).toBeLessThan(8); expect(near).toBeGreaterThan(0.8); expect(gap, "neighbours keep their distance, closer only in the tightest turns").toBeLessThan(0.58 * SPACING); expect(alive(w).length).toBe(hp < FULL ? 2 : 1)
    }
  }, 60000)
  it('stuns and launches do nothing to it, and a Protected roll goes through its bite', () => {
    const { w, a } = duel(0, 14); run(w, 3, {}, () => a.rising <= 0); const m: Machine = a; m.stun(1); m.toss(13); expect(a.helpless).toBe(false)
    for (const movement of [[], ['rollSafe']]) {
      const v = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 3, fight: true, room: DEN, kit: 'deadeye', movement }), b = v.fight!.adders[0]!
      v.fight!.nextIn(1e9); v.player.teleport(0, 0.05, 14); b.spawn(0, 0, -18, v.tuning); until(v, b, 'strike')
      const c = b.chains[0]!, h = c.segs[0]!; v.player.teleport(h.x, 0.05, h.z); c.hit = false; const hp = v.player.hp; run(v, 0.03, { movement: true, forward: 1 })
      expect(c.hit).toBe(true); expect(v.player.hp < hp).toBe(!movement.length)
    }
  }, 30000)
  it('is a wall you can jump over, and never holds you', () => {
    const cross = (jump: boolean) => { const { w, a } = duel(0, 14); run(w, 2, {}, () => a.rising <= 0); a.step = () => {}; w.player.teleport(0, 0.05, -14); run(w, 1.2, { forward: 1 }, (c) => { c.jump = jump && w.player.z < -16 && w.player.grounded }); return w.player.z }
    expect(cross(false)).toBeGreaterThan(-17.2); expect(cross(true)).toBeLessThan(-19)
  })
  it('every vent counts as weak, the body does not, and all of it is one machine', () => {
    for (const i of [0, 1, 3, 5, 7, 11, 4]) for (const top of [true, false]) {
      if (top && !armed(i)) continue
      const { w, a } = duel(0, 14, { spread: 0 }); run(w, 3, {}, () => a.rising <= 0); run(w, 0.05); a.step = () => {}; const s = a.segments[i]!, p = w.player; p.teleport(s.x, 0.05, s.z + 6); run(w, 0.1)
      run(w, 0.05, { yaw: 0, pitch: Math.atan2((top ? VENT.y + 0.1 : 0.5) - p.y - 1.62, 6), fire: true }); expect(w.stats.weakHits > 0 ? 1 : 0, `segment ${i}`).toBe(top ? 1 : 0); expect(a.hp).toBeLessThan(FULL)
    }
  })
  it('a vent can be hit from almost everywhere', () => {
    const { w, a } = duel(0, 0); let open = 0, all = 0
    run(w, 60, { right: 1, forward: 0.4 }, (c) => {
      c.yaw += 0.004; if (w.tick % 10 || a.rising > 0) return
      const p = w.player, eye = p.y + 1.62
      if (!a.segments.some((s) => w.physics.sees(p.x, eye, p.z, s.x, 0.8, s.z))) return   // all of it behind a pillar
      all++
      if (a.segments.some((s) => { if (!armed(s.index)) return false; const dx = s.x - p.x, dy = VENT.y + 0.12 - eye, dz = s.z - p.z, l = Math.hypot(dx, dy, dz), hit = w.physics.castPast(p.x, eye, p.z, dx / l, dy / l, dz / l, 60)?.collider.handle; return hit === a.head.handle || a.parts.some((q) => q.weak && q.collider.handle === hit) })) open++
    })
    process.stdout.write(`a vent in view ${(100 * open / all).toFixed(1)}% of the time\n`); expect(open / all).toBeGreaterThan(0.95)
  })
  it('blasts, melee and squibs reach the nearest segment', () => {
    const { w, a } = duel(0, 14); run(w, 3, {}, () => a.rising <= 0); run(w, 0.02); const s = a.segments[SEGMENTS - 1]!; let hp = a.hp; w.fight!.boom(s.x, 0, s.z + 2); expect(a.hp).toBe(hp - 60)
    a.step = () => {}; w.player.teleport(s.x, 0.05, s.z + 1.6); run(w, 0.1); hp = a.hp; run(w, 0.05, { yaw: 0, melee: true }); expect(a.hp).toBe(hp - 100)
  })
  it('grenade upgrades work on its tail as well: sticky rides along, acid burns, slowing passes on', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 3, fight: true, room: DEN, special: ['sticky', 'acid'] }), a = w.fight!.adders[0]!, tail = a.segments[SEGMENTS - 1]!
    w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 14); a.spawn(0, 0, -18, w.tuning); run(w, 3, {}, () => a.rising <= 0)
    w.player.teleport(tail.x, 0.05, tail.z + 5); run(w, 0.02); const p = w.player, g = w.special.live
    run(w, 0.02, { special: true, yaw: Math.atan2(p.x - tail.x, p.z - tail.z), pitch: -0.35 }); Object.assign(g, { x: tail.x, y: 2.6, z: tail.z, vx: 0, vy: -6, vz: 0 }); run(w, 1, {}, () => w.special.live.stuck)
    expect(w.special.live.stuck).toBe(true); expect(w.special.live.to).toBe(a); let far = 0; run(w, 5, {}, () => { if (g.on) far = Math.max(far, Math.hypot(g.x - tail.x, g.z - tail.z)); return !w.special.items.some((q) => q.on) })
    expect(far).toBeLessThan(1.5); expect(a.slowFor).toBeGreaterThan(0)
    // A pool under the tail, far from every other piece
    a.step = () => {}; const pool = w.special.pools[0]!, hp = a.hp; w.special.pools.forEach((q) => { q.on = false }); Object.assign(pool, { on: true, x: tail.x, y: 0, z: tail.z, slopeX: 0, slopeZ: 0, left: 2, tick: 0 }); run(w, 1); expect(a.hp).toBeLessThan(hp)
  })
})

describe('Adder: attacks', () => {
  it('broadside: 0.7 s of warning, then twelve shots; standing still hurts, strafing hardly does', () => {
    const go = (right: number, seed: number) => { const { w, a } = duel(0, 0, {}, seed); until(w, a, 'guns'); const from = count(w, 'bolt'); if (!right) expect(run(w, 2, {}, () => count(w, 'bolt') > from)).toBeCloseTo(0.7, 1); const yaw = Math.atan2(w.player.x - a.x, w.player.z - a.z); run(w, 3, { yaw, right }, () => a.chains[0]!.state === 'crawl'); run(w, 0.5, { yaw, right }); expect(count(w, 'bolt') - from).toBe(12); return lost(w) }
    let worst = 0; for (const seed of [3, 4, 5]) { expect(go(0, seed)).toBeGreaterThan(50); for (const side of [1, -1]) worst = Math.max(worst, go(side, seed)) } process.stdout.write(`broadside, strafing: at most ${worst} damage\n`); expect(worst).toBeLessThanOrEqual(16)
  })
  it('strike: 0.9 s of warning with the lane locked for the last 0.3 s; a sidestep then is enough', () => {
    for (const [x, z] of [[0, 0], [0, 12], [14, 0]] as const) {
      { const { w, a } = duel(x, z), c = until(w, a, 'rear'); expect(run(w, 2, {}, () => c.state === 'strike')).toBeCloseTo(0.9, 1); run(w, 1); expect(lost(w), 'standing still').toBe(30) }
      for (const right of [1, -1]) { const { w, a } = duel(x, z), c = until(w, a, 'rear'); run(w, 0.6); const h = c.segs[0]!, yaw = h.yaw + Math.PI; run(w, 0.3); expect(h.yaw).toBeCloseTo(yaw - Math.PI, 1); w.player.hp = w.tuning.health
        const again = duel(x, z), q = until(again.w, again.a, 'rear'); run(again.w, 0.6); run(again.w, 1.2, { yaw: q.segs[0]!.yaw, right }); expect(lost(again.w), `aside ${right} at ${x},${z}`).toBe(0) }
    }
  })
  it('coil: marked 2 s ahead, hurts inside, and there is always a way out', () => {
    { const { w, a } = duel(0, 0); until(w, a, 'coil'); expect(a.zone!.radius).toBe(5.3); expect(run(w, 4, {}, () => count(w, 'discharge') > 0)).toBeCloseTo(2.3, 1); expect(lost(w)).toBe(25); const c = a.chains[0]!
      const round = c.segs.map((s) => Math.hypot(s.x - a.zone!.x, s.z - a.zone!.z)); process.stdout.write(`coil: segments at ${round.map((d) => d.toFixed(1))} m\n`); expect(round.filter((d) => d < 6.5).length).toBeGreaterThan(9) }
    let out = 0
    for (let i = 0; i < 8; i++) for (const late of [0.3, 0.8]) { const { w, a } = duel(0, 0); until(w, a, 'coil'); run(w, late); run(w, 2.5 - late, { yaw: (i / 8) * Math.PI * 2, forward: 1 }, (c) => { c.jump = w.player.grounded && a.segments.some((s) => Math.hypot(s.x - w.player.x, s.z - w.player.z) < 3) }); if (!lost(w)) out++ }
    process.stdout.write(`coil: ${out} of 16 straight runs with a jump get out\n`); expect(out).toBeGreaterThanOrEqual(14)
  })
  it('hiding behind a pillar does not work for long', () => {
    const { w, a } = duel(8, 10.3); let hits = 0; run(w, 30, {}, () => { hits = count(w, 'rush') }); process.stdout.write(`hiding for 30 s: ${hits} strikes, ${lost(w)} damage\n`); expect(hits).toBeGreaterThan(0); expect(lost(w)).toBeGreaterThan(100); expect(a.alive).toBe(true)
  })
})

describe('Adder: split', () => {
  const halves = (x = 0, z = 0) => { const { w, a } = duel(x, z); run(w, 5); a.hp = FULL * (SPLIT_AT - 0.01); run(w, 0.05); return { w, a, b: w.fight!.adders[1]! } }
  it('at 30% health it becomes two snakes of six at once, each with its own half of the rest', () => {
    const { w, a } = duel(0, 0); run(w, 5); a.hp = FULL * (SPLIT_AT + 0.01); run(w, 3); expect(alive(w)).toEqual([a])
    const was = a.segments.map((s) => [s.x, s.z] as const); a.hp = FULL * (SPLIT_AT - 0.01); run(w, 0.02); const b = w.fight!.adders[1]!
    expect(alive(w)).toEqual([a, b]); expect(count(w, 'split')).toBe(1); expect(a.charged && b.charged).toBe(true)
    for (const q of [a, b]) { expect(q.chains[0]!.segs.length).toBe(6); expect(q.hp).toBeCloseTo(FULL * (SPLIT_AT - 0.01) / 2, 0); expect(q.maxHp).toBe(q.hp) }
    b.chains[0]!.segs.forEach((s, i) => expect(Math.hypot(s.x - was[6 + i]![0], s.z - was[6 + i]![1])).toBeLessThan(0.5))
  })
  it('each half is hurt and destroyed by itself, and the other fights on', () => {
    for (const first of [0, 1]) {
      const { w, a, b } = halves(), [one, other] = first ? [b, a] : [a, b], hp = other.hp; one.damage(500); expect(one.hp).toBeCloseTo(one.maxHp - 500); expect(other.hp).toBe(hp)
      one.damage(1e6); let hits = 0; run(w, 20, {}, () => { if (other.attacking) hits++ }); expect(one.alive).toBe(false); expect(other.alive).toBe(true); expect(hits).toBeGreaterThan(100)
      const s = one.chains[0]!.segs[1]!; expect(s.blocks).toBe(false); expect(w.physics.castPast(s.x, 3, s.z, 0, -1, 0, 2.5)?.collider.handle).not.toBe(one.torso.handle)
    }
  })
  it('a shot counts for the half it hits', () => {
    const { w, a, b } = halves(); run(w, 2); a.step = b.step = () => {}
    for (const [q, i] of [[a, 1], [a, 3], [b, 1], [b, 5]] as const) {
      const s = q.segments[i]!, p = w.player, d = Math.sin(s.yaw) ** 2 > 0.5 ? [0, 1.6] : [1.6, 0], from = [a.hp, b.hp]; p.teleport(s.x + d[0]!, 0.05, s.z + d[1]!); w.tuning.spread = 0; run(w, 0.3)
      run(w, 0.05, { yaw: Math.atan2(p.x - s.x, p.z - s.z), pitch: Math.atan2(VENT.y - p.y - 1.62, 1.6), fire: true }); expect(q.hp, `${q === a ? 'front' : 'tail'} ${i}`).toBeLessThan(from[q === a ? 0 : 1]!); expect((q === a ? b : a).hp).toBe(from[q === a ? 1 : 0])
    }
  })
  it('never coils then, strikes from both heads one after the other, and fires six shots at a time', () => {
    const { w } = halves(); let both = 0, shots = 0, burst = 0; const starts: number[] = [], was = new Map<Chain, string>()
    run(w, 60, {}, () => { for (const q of alive(w)) { expect(q.zone?.on ?? false).toBe(false); for (const c of q.chains) { if (c.state === 'strike' && was.get(c) !== 'strike') starts.push(w.tick / 120); if (c.state === 'guns') { burst = Math.max(burst, c.shots); shots++ } was.set(c, c.state) } } })
    for (let i = 1; i < starts.length; i++) { const gap = starts[i]! - starts[i - 1]!; if (gap < 1) { both++; expect(gap).toBeGreaterThan(0.55) } }
    process.stdout.write(`halves: ${starts.length} strikes, ${both} pairs in 60 s\n`); expect(both).toBeGreaterThan(2); expect(shots).toBeGreaterThan(0); expect(burst).toBeLessThanOrEqual(6)
  })
})

describe('Adder: shock traps', () => {
  const field = (x: number, z: number, y = 0.05, extra = {}) => { const w = new World({ ...DEFAULT_TUNING, health: 1000, ...extra }, { seed: 3, fight: true, room: DEN }); w.fight!.nextIn(1e9); w.player.teleport(x, y, z); return { w, traps: w.fight!.traps, p: w.player } }
  const plant = (w: World, x: number, z: number) => w.fight!.traps.plant(x, z, w.tuning, w.events)
  it('are planted along its way every few seconds, never while it stands still, and run out', () => {
    const { w, a } = duel(0, 0, { trapSpeed: 0, trapEvery: DEFAULT_TUNING.trapEvery }); let most = 0, planted = 0, still = 0
    run(w, 60, {}, () => { w.player.stunFor = 0; const n = w.fight!.traps.items.filter((i) => i.on).length; most = Math.max(most, n); for (let i = 0; i < w.events.count; i++) if (w.events.items[i]!.type === 'plant') { planted++; if (a.chains[0]!.state !== 'crawl') still++ } w.events.clear() })
    process.stdout.write(`traps: ${planted} in 60 s, at most ${most} at once\n`); expect(planted).toBeGreaterThan(6); expect(still).toBe(0); expect(most).toBeLessThanOrEqual(6)
    const { w: v, traps } = field(20, 20); plant(v, -10, 0); run(v, DEFAULT_TUNING.trapArm + DEFAULT_TUNING.trapLife - 0.1); expect(traps.items.some((i) => i.on)).toBe(true); run(v, 0.2); expect(traps.items.some((i) => i.on)).toBe(false)
  })
  it('do nothing until armed, then creep towards you slowly, round pillars', () => {
    const { w, traps, p } = field(0, 0); plant(w, 0, 0); run(w, 0.75); expect(p.hp).toBe(1000); expect(p.stunFor).toBe(0); run(w, 0.1); expect(p.hp).toBe(988); expect(p.stunFor).toBeGreaterThan(0.7); expect(traps.items.some((i) => i.on)).toBe(false)
    const far = field(0, 10), i = (plant(far.w, 0, 0), far.traps.items[0]!); run(far.w, 0.75); expect(i.z).toBe(0); run(far.w, 3.05); expect(i.z).toBeCloseTo(5.4, 0)
    const b = w.physics.towers[0]!, s = field(b.x + 6, b.z), j = (plant(s.w, b.x - 6, b.z), s.traps.items[0]!); run(s.w, 9, {}, () => { expect(Math.max(Math.abs(j.x - b.x) - b.hx, Math.abs(j.z - b.z) - b.hz)).toBeGreaterThan(0) })
  })
  it('stun: no walking, jumping, dashing or shooting for a moment, looking around still works; then no other trap for a while', () => {
    const { w, p } = field(0, 0); plant(w, 0, 0); plant(w, 0, 0); run(w, 1, {}, () => p.stunFor > 0); const ammo = w.weapon.ammo, hp = p.hp
    run(w, 0.6, { forward: 1, fire: true }, (c) => { c.jump = c.movement = true }); expect(Math.hypot(p.x, p.z)).toBeLessThan(0.05); expect(p.y).toBeLessThan(0.1); expect(w.weapon.ammo).toBe(ammo)
    run(w, 0.4, { forward: 1, fire: true }); expect(p.stunFor).toBe(0); expect(p.z).toBeLessThan(-0.3); expect(w.weapon.ammo).toBeLessThan(ammo); expect(p.hp).toBe(hp)
  })
  it('catch you in the air as well, and pull you down', () => {
    for (const y of [1.5, 3, 6]) {
      const { w, p, traps } = field(0, 6); plant(w, 0, 0); run(w, 0.9); const i = traps.items[0]!; p.teleport(i.x, y, i.z); run(w, 0.02); expect(p.stunFor, `at ${y} m`).toBeGreaterThan(0); run(w, 0.25); expect(p.y).toBeLessThan(0.1); expect(p.grounded).toBe(true)
    }
  })
  it('jumping straight over one gets you caught; walking round does not', () => {
    const go = (x: number) => { const { w, p } = field(x, 5); plant(w, 0, 0); run(w, 0.8); run(w, 1.2, { forward: 1 }, (c) => { c.jump = p.grounded && p.z < 3.2 && p.z > 2 }); return p }
    expect(go(0).hp).toBe(988); const p = go(3); expect(p.hp).toBe(1000); expect(p.z).toBeLessThan(-3)
  })
  it('are gone after the fight and in the next room', () => { const { w, traps } = field(20, 20); plant(w, 0, 0); w.fight!.enter(0); expect(traps.items.some((i) => i.on)).toBe(false) })
  it('nothing starts a big attack on you while you are stunned', () => {
    const { w } = duel(0, 0); let begun = 0, was = false; run(w, 30, {}, () => { w.player.stunFor = 0.5; const now = alive(w).some((q) => q.attacking); if (now && !was) begun++; was = now }); expect(begun).toBe(0)
  })
})

describe('the second boss fight', () => {
  const boss = (tuning = {}, seed = 5, extra = {}) => new World({ ...DEFAULT_TUNING, health: 1e6, ...tuning }, { seed, fight: true, upgrades: true, wave: 2 * LAST_WAVE, ...extra })
  it('sends group after group, some of which shoot, whether or not you deal with them, and ends when both halves fall', () => {
    const w = boss(), f = w.fight!; let most = 0, came = 0, last = 0, quiet = 0; const seen = new Set<string>()
    run(w, 60, {}, () => { let n = 0; for (const m of f.machines) if (m.alive) { seen.add(m.kind); if (m.kind !== 'adder') n++ } most = Math.max(most, n); if (n > last) { came += n - last; quiet = 0 } quiet += 1 / 120; last = n; if (w.tick % 2400 === 0) for (const m of f.machines) if (m.alive && m.kind !== 'adder') { m.damage(1e9); last = 0 } })
    expect(ROOMS[w.room]!.name).toBe('Adder'); process.stdout.write(`adder helpers: ${came} in 60 s, at most ${most} at once\n`); expect(came).toBeGreaterThan(12); expect(most).toBeLessThanOrEqual(7); expect(most).toBeGreaterThan(4); expect([...seen].sort()).toEqual(['adder', 'gunner', 'lancer', 'scrapper', 'squib'])
    f.adders[0]!.hp = 5000; run(w, 0.05); expect(f.bosses.length).toBe(2); f.adders[0]!.damage(1e9); run(w, 1); expect(f.boss).toBe(f.adders[1]); expect(w.wonFor).toBe(-1); expect(f.aliveCount).toBeGreaterThan(1)
    f.boss!.damage(1e9); run(w, 0.05); expect(f.boss).toBeNull(); expect(f.aliveCount).toBe(0); expect(f.traps.items.some((i) => i.on)).toBe(false); run(w, 2); expect(w.wonFor).toBeGreaterThan(0); expect(count(w, 'won')).toBe(1)
  })
  it('replays identically', () => { const go = () => { const w = boss(); let i = 0; run(w, 25, {}, (c) => { c.yaw = i++ / 200; c.forward = 1; c.fire = i % 3 === 0 }); return w.hash() }; expect(go()).toBe(go()) })
  it('a simple player who strafes and shoots can win: how long does it take?', () => {
    const out: string[] = []
    for (const [name, weak, power] of [['body only', 0, 2.5], ['vents, a third misses', 1, 2.5], ['no upgrades, vents, a third misses', 1, 1]] as const) {
      const w = boss({ damage: 20 * power }, 8), a = w.fight!.adders[0]!; let i = 0
      const t = run(w, 240, {}, (c) => { i++; const p = w.player, eye = p.y + 1.62; let s = a.segments[1]!, best = 99; for (const q of alive(w).flatMap((h) => h.chains[0]!.segs)) if (armed(q.index)) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < best && w.physics.sees(p.x, eye, p.z, q.x, VENT.y, q.z)) { best = d; s = q } }
        c.yaw = Math.atan2(p.x - s.x, p.z - s.z) + (weak && Math.floor(i / 30) % 3 === 0 ? 0.12 : 0); c.pitch = Math.atan2((weak ? VENT.y : 0.5) - eye, Math.hypot(s.x - p.x, s.z - p.z)); c.fire = !!w.fight!.boss; c.right = Math.sin(i / 260) > 0 ? 1 : -1; c.forward = best > 12 ? 1 : 0; c.reload = w.weapon.ammo === 0; c.jump = i % 200 === 0; return w.wonFor >= 0 })
      out.push(`${name}: ${t.toFixed(0)} s, ${lost(w).toFixed(0)} damage taken`)
    }
    process.stdout.write(`adder: ${out.join('; ')}\n`)
  }, 60000)
})
