import { beforeAll, describe, expect, it } from 'vitest'
import { LAST_WAVE, ROOMS } from '../src/content/rooms'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { armed, SPLIT_AT, VENT, type Adder, type Chain, type ChainState } from '../src/sim/adder'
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
/** Only the Adder, no helpers. */
function duel(x = 0, z = 0, tuning = {}, seed = 3): { w: World; a: Adder } {
  const w = new World({ ...DEFAULT_TUNING, health: 1e6, ...tuning }, { seed, fight: true, room: DEN }), a = w.fight!.adders[0]!
  w.fight!.nextIn(1e9); w.player.teleport(x, 0.05, z); a.spawn(0, 0, z > 0 ? -18 : 18, w.tuning)
  return { w, a }
}
const lost = (w: World) => w.tuning.health - w.player.hp
const until = (w: World, a: Adder, state: ChainState, seconds = 60): Chain => { let c: Chain | undefined; const t = run(w, seconds, {}, () => !!(c = a.chains.find((q) => q.state === state && q.time >= 0))); expect(t, `never reached ${state}`).toBeLessThan(seconds); w.player.hp = w.tuning.health; return c! }
const SPOTS: [number, number][] = [[0, 0], [0, 20], [8, 10.2], [-10.3, 8], [23, 23], [-23, 0], [8, 0], [-8, -10.3]]

describe('Adder: body', () => {
  it.each(SPOTS)('player at %d, %d: keeps attacking and stays in one piece, clear of walls and pillars', (x, z) => {
    for (const hp of [FULL, FULL * 0.2]) {
      const { w, a } = duel(x, z); a.hp = hp; let attacks = 0, was = false, idle = 0, longest = 0, near = 99, gap = 0; const seen = new Set<string>()
      run(w, 40, {}, () => {
        if (a.attacking && !was) attacks++; was = a.attacking; if (a.rising <= 0) idle = was ? 0 : idle + 1; longest = Math.max(longest, idle)
        for (const c of a.chains) { seen.add(c.state); c.segs.forEach((s, i) => { if (i) gap = Math.max(gap, Math.abs(Math.hypot(s.x - c.segs[i - 1]!.x, s.z - c.segs[i - 1]!.z) - 2)) }) }
        for (const s of a.segments) { if (Math.abs(s.x) > 22.7 || Math.abs(s.z) > 22.7 || !Number.isFinite(s.x)) throw new Error('left the arena'); for (const b of w.physics.towers) near = Math.min(near, Math.hypot(Math.max(0, Math.abs(s.x - b.x) - b.hx), Math.max(0, Math.abs(s.z - b.z) - b.hz))) }
      })
      process.stdout.write(`adder ${hp < FULL ? 'halves' : 'whole'} vs ${x},${z}: ${attacks} attacks, longest pause ${(longest / 120).toFixed(1)} s, gap off by ${gap.toFixed(2)}, pillars ${near.toFixed(2)} m, ${lost(w).toFixed(0)} damage in 40 s standing still, ${[...seen]}\n`)
      expect(attacks).toBeGreaterThan(8); expect(longest / 120).toBeLessThan(8); expect(near).toBeGreaterThan(0.8); expect(gap, "neighbours 2 m apart, closer only in the tightest turns").toBeLessThan(1.15); expect(a.chains.length).toBe(hp < FULL ? 2 : 1)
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
    for (const i of [0, 1, 3, 5, 7, 4]) for (const top of [true, false]) {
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
    const { w, a } = duel(0, 14); run(w, 3, {}, () => a.rising <= 0); run(w, 0.02); const s = a.segments[7]!; let hp = a.hp; w.fight!.boom(s.x, 0, s.z + 2); expect(a.hp).toBe(hp - 60)
    a.step = () => {}; w.player.teleport(s.x, 0.05, s.z + 1.6); run(w, 0.1); hp = a.hp; run(w, 0.05, { yaw: 0, melee: true }); expect(a.hp).toBe(hp - 100)
  })
  it('grenade upgrades work on its tail as well: sticky rides along, acid burns, slowing passes on', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 3, fight: true, room: DEN, special: ['sticky', 'acid'] }), a = w.fight!.adders[0]!, tail = a.segments[7]!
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
    { const { w, a } = duel(0, 0); until(w, a, 'coil'); expect(a.zone!.radius).toBe(4); expect(run(w, 4, {}, () => count(w, 'discharge') > 0)).toBeCloseTo(2, 1); expect(lost(w)).toBe(25); const c = a.chains[0]!
      const round = c.segs.map((s) => Math.hypot(s.x - a.zone!.x, s.z - a.zone!.z)); process.stdout.write(`coil: segments at ${round.map((d) => d.toFixed(1))} m\n`); expect(round.filter((d) => d < 5.5).length).toBeGreaterThan(5) }
    let out = 0
    for (let i = 0; i < 8; i++) for (const late of [0.3, 0.8]) { const { w, a } = duel(0, 0); until(w, a, 'coil'); run(w, late); run(w, 2.2 - late, { yaw: (i / 8) * Math.PI * 2, forward: 1 }, (c) => { c.jump = w.player.grounded && a.segments.some((s) => Math.hypot(s.x - w.player.x, s.z - w.player.z) < 2.4) }); if (!lost(w)) out++ }
    process.stdout.write(`coil: ${out} of 16 straight runs with a jump get out\n`); expect(out).toBeGreaterThanOrEqual(14)
  })
  it('hiding behind a pillar does not work for long', () => {
    const { w, a } = duel(8, 10.3); let hits = 0; run(w, 30, {}, () => { hits = count(w, 'rush') }); expect(hits).toBeGreaterThan(2); expect(a.alive).toBe(true)
  })
})

describe('Adder: split', () => {
  it('at 30% health it becomes two snakes of four that share the rest', () => {
    const { w, a } = duel(0, 0); run(w, 5); a.hp = FULL * (SPLIT_AT + 0.01); run(w, 6); expect(a.chains.length).toBe(1); a.hp = FULL * (SPLIT_AT - 0.01); run(w, 15, {}, () => a.chains.length === 2); expect(a.chains.map((c) => c.segs.map((s) => s.index))).toEqual([[0, 1, 2, 3], [4, 5, 6, 7]]); expect(count(w, 'split')).toBe(1); expect(a.charged).toBe(true)
    const from = { ...a.segments[4]! }; run(w, 0.02); expect(Math.hypot(a.segments[4]!.x - from.x, a.segments[4]!.z - from.z)).toBeLessThan(0.5)
  })
  it('never coils then, strikes from both heads one after the other, and fires six shots at a time', () => {
    const { w, a } = duel(0, 0); a.hp = FULL * 0.2; let both = 0, starts: number[] = [], shots = 0, burst = 0; const was = new Map<Chain, string>()
    run(w, 60, {}, () => { expect(a.zone?.on ?? false).toBe(false); for (const c of a.chains) { if (c.state === 'strike' && was.get(c) !== 'strike') starts.push(w.tick / 120); if (c.state === 'guns') { burst = Math.max(burst, c.shots); shots++ } was.set(c, c.state) } })
    for (let i = 1; i < starts.length; i++) { const gap = starts[i]! - starts[i - 1]!; if (gap < 1) { both++; expect(gap).toBeGreaterThan(0.55) } }
    process.stdout.write(`halves: ${starts.length} strikes, ${both} pairs in 60 s\n`); expect(both).toBeGreaterThan(2); expect(shots).toBeGreaterThan(0); expect(burst).toBeLessThanOrEqual(6)
  })
})

describe('the second boss fight', () => {
  const boss = (tuning = {}, seed = 5, extra = {}) => new World({ ...DEFAULT_TUNING, health: 1e6, ...tuning }, { seed, fight: true, upgrades: true, wave: 2 * LAST_WAVE, ...extra })
  it('brings two Scrappers and a Squib at a time, and ends when the Adder falls', () => {
    const w = boss(), f = w.fight!; let most = 0; const seen = new Set<string>()
    run(w, 40, {}, () => { let n = 0; for (const m of f.machines) if (m.alive) { seen.add(m.kind); if (m.kind !== 'adder') n++ } most = Math.max(most, n) }); expect(ROOMS[w.room]!.name).toBe('Adder'); expect(most).toBe(3); expect([...seen].sort()).toEqual(['adder', 'scrapper', 'squib'])
    f.boss!.damage(1e9); run(w, 0.05); expect(f.boss).toBeNull(); expect(f.aliveCount).toBe(0); run(w, 2); expect(w.wonFor).toBeGreaterThan(0); expect(count(w, 'won')).toBe(1)
  })
  it('replays identically', () => { const go = () => { const w = boss(); let i = 0; run(w, 25, {}, (c) => { c.yaw = i++ / 200; c.forward = 1; c.fire = i % 3 === 0 }); return w.hash() }; expect(go()).toBe(go()) })
  it('a simple player who strafes and shoots can win: how long does it take?', () => {
    const out: string[] = []
    for (const [name, weak, power] of [['body only', 0, 2.5], ['vents, a third misses', 1, 2.5], ['no upgrades, vents, a third misses', 1, 1]] as const) {
      const w = boss({ damage: 20 * power }, 8), a = w.fight!.adders[0]!; let i = 0
      const t = run(w, 240, {}, (c) => { i++; const p = w.player, eye = p.y + 1.62; let s = a.segments[1]!, best = 99; for (const q of a.segments) if (armed(q.index)) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < best && w.physics.sees(p.x, eye, p.z, q.x, VENT.y, q.z)) { best = d; s = q } }
        c.yaw = Math.atan2(p.x - s.x, p.z - s.z) + (weak && Math.floor(i / 30) % 3 === 0 ? 0.12 : 0); c.pitch = Math.atan2((weak ? VENT.y : 0.5) - eye, Math.hypot(s.x - p.x, s.z - p.z)); c.fire = a.alive; c.right = Math.sin(i / 260) > 0 ? 1 : -1; c.forward = best > 12 ? 1 : 0; c.reload = w.weapon.ammo === 0; c.jump = i % 200 === 0; return w.wonFor >= 0 })
      out.push(`${name}: ${t.toFixed(0)} s, ${lost(w).toFixed(0)} damage taken`)
    }
    process.stdout.write(`adder: ${out.join('; ')}\n`)
  }, 60000)
})
