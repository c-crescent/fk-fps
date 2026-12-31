import { beforeAll, describe, expect, it } from 'vitest'
import { DEADEYE_TREES, DUAL, REVOLVER } from '../src/content/upgrades'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { FIRE, FROST, SHOCK } from '../src/sim/dual'
import { DT, initPhysics } from '../src/sim/physics'
import { PLAYER } from '../src/sim/player'
import { World, type WorldOptions } from '../src/sim/world'

beforeAll(initPhysics)
/** `each` may change the command before every step. */
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command, i: number) => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { const c = { ...newCommand(), ...cmd }; each?.(c, i); w.step(c); w.events.clear() }
}
/** A fight with nobody in it, except who you put there. */
const arena = (special: string[], o: Partial<WorldOptions> = {}, tuning = {}) => {
  const w = new World({ ...DEFAULT_TUNING, health: 1e6, dualTime: 1e5, ...tuning }, { seed: 4, kit: 'deadeye', fight: true, room: 3, special, ...o })
  w.fight!.nextIn(1e9); w.player.teleport(0, 0.05, 20); run(w, 0.2); return w
}
type Kind = 'scrappers' | 'gunners' | 'stompers' | 'kestrels'
/** Stands still where you put it. `ahead` metres in front of you, `aside` to the right. */
const put = (w: World, i: number, ahead: number, aside = 0, hp = 1e6, kind: Kind = 'scrappers') => {
  const m = w.fight![kind][i]!; m.spawn(aside, 0.05, w.player.z - ahead, w.tuning); m.hp = m.maxHp = hp
  const at = { x: m.x, y: m.y, z: m.z }, tick = m['tickTimers'].bind(m)
  m.step = ((dt: number) => { tick(dt); m.px = m.x = at.x; m.py = m.y = at.y; m.pz = m.z = at.z }) as typeof m.step
  w.physics.step(); return m
}
const aimAt = (w: World, m: { x: number; z: number }, y: number): Partial<Command> => ({ yaw: Math.atan2(w.player.x - m.x, w.player.z - m.z), pitch: Math.atan2(y - w.player.y - PLAYER.eye, Math.hypot(m.x - w.player.x, m.z - w.player.z)) })
const lost = (m: { hp: number; maxHp: number }) => m.maxHp - m.hp
const dual = (w: World) => run(w, DT, { special: true })
/** Both guns up, and aiming if the build can. */
const ready = (w: World) => { dual(w); run(w, DT, { alt: true }); run(w, 0.3); return w }
/** Fires exactly one bullet. */
const one = (w: World, at: Partial<Command>) => { const n = w.stats.shots; for (let i = 0; i < 400 && w.stats.shots === n; i++) run(w, DT, { ...at, fire: true }); expect(w.stats.shots).toBe(n + 1) }
/** Makes every bullet this element. */
const only = (w: World, element: number) => { const d = w.dual!, load = d.load.bind(d); d.load = () => { load(); d.element = element } }

describe('Fall-off', () => {
  const hit = (kit: 'vector' | 'deadeye', ahead: number, special: string[] = [], weapon: string[] = [], aim = false) => {
    const w = arena(special, { kit, weapon }, { revolverDamage: 100, damage: 100 }); w.player.teleport(0, 0.05, 21); run(w, 0.2); const m = put(w, 0, ahead, 0, 1e6, 'stompers'); if (aim) ready(w)
    const at = { ...aimAt(w, m, m.centerY - 0.6), altHeld: weapon[0] === 'sniper' }; run(w, 0.5, at); one(w, at); return lost(m) / (weapon[0] === 'sniper' ? REVOLVER.sniperDamage : 1) }
  it('every gun does full damage up close and less far away, but never under the least', () => {
    for (const kit of ['vector', 'deadeye'] as const) { expect(hit(kit, 12)).toBeCloseTo(100); const mid = hit(kit, 28), far = hit(kit, 42); expect(mid).toBeLessThan(85); expect(mid).toBeGreaterThan(70); expect(far).toBeLessThan(mid); expect(far).toBeGreaterThanOrEqual(59.9) }
  })
  it('the Sniper loses nothing; aiming down sights wins most of it back', () => {
    expect(hit('deadeye', 40, [], ['sniper'])).toBeCloseTo(100); expect(100 - hit('deadeye', 40, ['ads'], [], true)).toBeCloseTo((100 - hit('deadeye', 40)) * DUAL.adsLoss, 1)
  })
})

describe('Aim Down Sights', () => {
  const held = (w: World) => w.dual!.aiming
  it('a click switches it on and another off; only while dual wielding', () => {
    const w = arena(['ads'], {}, { dualTime: 2 }); run(w, DT, { alt: true }); run(w, 0.3); expect(held(w)).toBe(false)
    dual(w); run(w, 0.2); expect(held(w)).toBe(false); run(w, DT, { alt: true }); run(w, 0.3); expect(held(w)).toBe(true); run(w, DT, { alt: true }); run(w, 0.3); expect(held(w)).toBe(false)
    run(w, DT, { alt: true }); run(w, 0.3); expect(held(w)).toBe(true); run(w, 2); expect(held(w)).toBe(false); expect(w.dual!.aim).toBe(0)
  })
  it('with the setting, only while held', () => {
    const w = arena(['ads']); dual(w); run(w, DT, { alt: true, altHeld: true, holdAim: true }); run(w, 0.3, { altHeld: true, holdAim: true }); expect(held(w)).toBe(true); run(w, 0.3, { holdAim: true }); expect(held(w)).toBe(false)
  })
  it('without the upgrade the button does nothing', () => { const w = ready(arena([])); expect(held(w)).toBe(false); expect(w.dual!.aim).toBe(0) })
  it('Fanning moves to Q for as long as it lasts, and drawing the guns does not fan', () => {
    for (const branch of [[], ['fanSteady']]) {
      const w = arena(['ads'], { weapon: ['fanning', ...branch] }, { dualTime: 4 }); dual(w); run(w, 0.3); expect(w.stats.shots).toBe(0)
      run(w, DT, { alt: true }); run(w, 0.3); expect(w.stats.shots).toBe(0); expect(held(w)).toBe(true); run(w, DT, { special: true }); run(w, 0.6); expect(w.stats.shots).toBe(12)
      run(w, 3); expect(w.weapon.guns).toBe(1); run(w, 1.5); run(w, DT, { alt: true }); run(w, 0.6); expect(w.stats.shots).toBe(18)
    }
    const w = arena(['executioner'], { weapon: ['fanning'] }); dual(w); run(w, DT, { alt: true }); run(w, 0.4); expect(w.stats.shots).toBe(12)
  })
  it("the Sniper's scope counts as aiming", () => {
    const w = arena(['ads', 'adsPierce'], { weapon: ['sniper'] }), a = put(w, 0, 6), b = put(w, 1, 9), at = aimAt(w, a, a.centerY); dual(w); one(w, at); expect(held(w)).toBe(false)
    run(w, 0.5, { ...at, altHeld: true }); expect(held(w)).toBe(true); expect(w.dual!.aim).toBe(0); const before = lost(b); one(w, { ...at, altHeld: true }); expect(lost(b)).toBeGreaterThan(before)
  })
  it('Pierce: every machine in line, once each, only while aiming', () => {
    const w = arena(['ads', 'adsPierce']), all = [5, 7, 9].map((d, i) => put(w, i, d)), at = { yaw: 0, pitch: Math.atan2(all[1]!.centerY - 0.05 - PLAYER.eye, 7) }
    dual(w); run(w, 0.1); one(w, at); expect(all.map(lost).filter((l) => l > 0).length).toBe(1)
    run(w, DT, { alt: true }); run(w, 0.5); const was = all.map(lost), hits = w.stats.hits; one(w, at); all.forEach((m, i) => { const d = lost(m) - was[i]!; expect(d === 0 ? 0 : d % 35).toBeCloseTo(0); expect(d).toBeGreaterThanOrEqual(70) }); expect(w.stats.hits).toBe(hits + 1)
  })
  it('Critical Hits: about three in ten do double, aimed or not', () => {
    const w = arena(['ads', 'adsCrit']), m = put(w, 0, 6, 0, 1e9, 'stompers'), at = aimAt(w, m, m.centerY - 0.6), seen = new Map<number, number>(); dual(w)
    for (let i = 0; i < 400; i++) { const hp = m.hp; one(w, at); const d = Math.round(hp - m.hp); seen.set(d, (seen.get(d) ?? 0) + 1) }
    expect([...seen.keys()].sort((a, b) => a - b)).toEqual([70, 140]); expect(seen.get(140)! / 400).toBeGreaterThan(0.23); expect(seen.get(140)! / 400).toBeLessThan(0.37)
  })
  it('Volatile: what you destroy while aiming explodes for a share of its full health, and that can set off the next', () => {
    const go = (aim: boolean) => { const w = arena(['ads', 'adsBlast']), a = put(w, 0, 6, 0, 60), near = put(w, 1, 6, 2.5), far = put(w, 2, 6, 11), weak = put(w, 3, 6, -2.5, 20), beyond = put(w, 4, 6, -7)
      dual(w); if (aim) run(w, DT, { alt: true }); run(w, 0.3); one(w, aimAt(w, a, a.centerY)); expect(a.alive).toBe(false); return { near: lost(near), far: lost(far), weak: weak.alive, beyond: lost(beyond) } }
    expect(go(false)).toEqual({ near: 0, far: 0, weak: true, beyond: 0 }); const r = go(true); expect(r.near).toBeGreaterThan(14); expect(r.near).toBeLessThan(31 + 11); expect(r.far).toBe(0); expect(r.weak).toBe(false); expect(r.beyond).toBeGreaterThan(0); expect(r.beyond).toBeLessThan(11)
  })
})

describe('Executioner', () => {
  it('half again as much damage below half health, only while dual wielding', () => {
    const w = arena(['executioner']), m = put(w, 0, 6, 0, 1000), at = aimAt(w, m, m.centerY), hit = () => { const hp = m.hp; run(w, 0.4); one(w, at); return hp - m.hp }
    m.hp = 400; run(w, 0.1); expect(hit()).toBeCloseTo(70); dual(w); expect(hit()).toBeCloseTo(70 * DUAL.hurtDamage); m.hp = 900; expect(hit()).toBeCloseTo(70)
  })
  it('Execute: finishes what it leaves below the limit, and bosses at a lower one', () => {
    const go = (hp: number, boss: boolean) => { const w = arena(['executioner', 'execFinish']), m = put(w, 0, 8, 0, 10000, boss ? 'kestrels' : 'stompers'); if (boss) (m as unknown as { boss: boolean }).boss = true; w.fight!.bosses.length = 0; m.hp = hp; dual(w)
      const h = { x: m.x, y: m.centerY, z: m.z, nx: 0, ny: 0, nz: 1, d: 8, foe: m, weak: false, solid: true }; w.rifle['f'].wound(m, w.dual!.sharpen(m, 100, h), m.x, m.centerY, m.z, 0, 0, 1, 0, 0, -1, false); return m.alive }
    expect(go(2200, false)).toBe(true); expect(go(2100, false)).toBe(false); expect(go(2100, true)).toBe(true); expect(go(700, true)).toBe(false)
  })
  it('Killing Spree: each kill adds damage up to the limit, until a reload', () => {
    const w = arena(['executioner', 'execRage']), big = put(w, 0, 6, 3, 1e6, 'stompers'); dual(w)
    const strike = () => { const hp = big.hp; one(w, aimAt(w, big, big.centerY - 0.6)); return (hp - big.hp) / 70 }
    expect(strike()).toBeCloseTo(1); for (let n = 1; n <= 7; n++) { const m = put(w, n, 5, -3, 10); w.dual!['f'].burn(m, 50); expect(m.alive).toBe(false); if (n === 2) expect(strike()).toBeCloseTo(1.4) }
    expect(strike()).toBeCloseTo(2); run(w, DT, { reload: true }); run(w, 1.4); expect(strike()).toBeCloseTo(1)
  })
  it('Frenzy: faster on the same machine, faster still after a kill, over when you switch or run out of time', () => {
    const w = arena(['executioner', 'execHaste'], {}, { dualTime: 6 }), a = put(w, 0, 6), b = put(w, 1, 6, 4), at = aimAt(w, a, a.centerY); dual(w); one(w, at); expect(w.weapon.fury).toBe(1); one(w, at); one(w, at); expect(w.weapon.fury).toBeCloseTo(1 + 2 * DUAL.hasteHit)
    one(w, aimAt(w, b, b.centerY)); expect(w.weapon.fury).toBe(1); one(w, at); one(w, at); a.hp = 1; one(w, at); expect(w.weapon.fury).toBeCloseTo(1 + DUAL.hasteHit + DUAL.hasteKill); expect(w.weapon.bloom).toBeLessThan(2); one(w, aimAt(w, b, b.centerY)); expect(w.weapon.fury).toBeCloseTo(1 + DUAL.hasteHit + DUAL.hasteKill)
    run(w, 7); expect(w.weapon.fury).toBe(1)
  })
})

describe('Adaptive Bullets', () => {
  it('an even third each, and clearly more of the chosen one; none without the second gun', () => {
    const share = (nodes: string[], element: number) => { const w = arena(nodes); let n = 0; w.dual!.load(); expect(w.dual!.element).toBe(-1); dual(w); for (let i = 0; i < 3000; i++) { w.dual!.load(); if (w.dual!.element === element) n++ } return n / 3000 }
    for (const [node, e] of [['adaptFire', FIRE], ['adaptFrost', FROST], ['adaptShock', SHOCK]] as const) { expect(share(['adaptive'], e)).toBeCloseTo(1 / 3, 1); expect(share(['adaptive', node], e)).toBeGreaterThan(0.55); expect(share(['adaptive', node], e)).toBeLessThan(0.65) }
  })
  it('fire does all of its damage over time, also for hits on a machine already burning, and after the guns are away', () => {
    const w = arena(['adaptive'], {}, { dualTime: 1 }), m = put(w, 0, 6), at = aimAt(w, m, m.centerY); only(w, FIRE); dual(w); one(w, at); expect(lost(m)).toBeCloseTo(70); run(w, 0.6); const some = lost(m) - 70; expect(some).toBeGreaterThan(3); expect(some).toBeLessThan(15)
    one(w, at); run(w, 5); expect(w.dual!.active).toBe(0); expect(lost(m)).toBeCloseTo(140 * (1 + DUAL.fireDamage)); expect(m.fireFor).toBe(0)
  })
  it('Wildfire: a burning machine that dies sets its neighbours on fire, and that fire stops there', () => {
    const go = (nodes: string[]) => { const w = arena(nodes), a = put(w, 0, 6, 0, 100), b = put(w, 1, 6, 4, 30), c = put(w, 2, 6, 8.5); only(w, FIRE); dual(w); const at = aimAt(w, a, a.centerY); one(w, at); run(w, 0.3); one(w, at); expect(a.alive).toBe(false); run(w, 4); return { b: b.alive, c: lost(c) } }
    expect(go(['adaptive'])).toEqual({ b: true, c: 0 }); expect(go(['adaptive', 'adaptFire'])).toEqual({ b: false, c: 0 })
  })
  it('frost slows real movement, and Deep Freeze slows it further with every hit, up to its limit', () => {
    const w = arena(['adaptive', 'adaptFrost']), m = put(w, 0, 6), at = aimAt(w, m, m.centerY); only(w, FROST); dual(w); const speeds: number[] = []; for (let i = 0; i < 7; i++) { one(w, at); speeds.push(m.slowTo) }
    expect(speeds[0]).toBeCloseTo(DUAL.frost); for (let i = 1; i < 5; i++) expect(speeds[i]).toBeLessThan(speeds[i - 1]!); expect(speeds[6]).toBe(speeds[4]); expect(speeds[6]).toBeGreaterThan(0.1); run(w, 3.2); expect(m.slowFor).toBe(0); one(w, at); expect(m.slowTo).toBeCloseTo(DUAL.frost)
    const v = arena(['adaptive']), n = put(v, 0, 6); only(v, FROST); dual(v); for (let i = 0; i < 3; i++) one(v, aimAt(v, n, n.centerY)); expect(n.slowTo).toBeCloseTo(DUAL.frost)
    const walk = (slow: number) => { const x = arena([]), s = x.fight!.scrappers[0]!; s.spawn(0, 0.05, -8, x.tuning); run(x, 0.3); if (slow) { s.slowFor = 9; s.slowTo = slow } const z = s.z; run(x, 1); return s.z - z }; expect(walk(0.4) / walk(0)).toBeCloseTo(0.4, 1)
  })
  it('lightning: a shocked machine takes more from everything, not from the bullet that did it', () => {
    const w = arena(['adaptive']), m = put(w, 0, 6), at = aimAt(w, m, m.centerY); only(w, SHOCK); dual(w); one(w, at); expect(lost(m)).toBeCloseTo(70); one(w, at); expect(lost(m)).toBeCloseTo(70 + 70 * DUAL.shockDamage)
    const hp = m.hp; w.dual!['f'].burn(m, 100); expect(hp - m.hp).toBeCloseTo(100 * DUAL.shockDamage); run(w, 3.2); expect(m.shockFor).toBe(0)
  })
  it('Overload: some hits on shocked machines explode and hurt others too', () => {
    const go = (nodes: string[]) => { const w = arena(nodes), m = put(w, 0, 6, 0, 1e9), o = put(w, 1, 6, 2.5, 1e9); only(w, SHOCK); dual(w); for (let i = 0; i < 100; i++) one(w, aimAt(w, m, m.centerY)); return lost(o) }
    expect(go(['adaptive'])).toBe(0); const o = go(['adaptive', 'adaptShock']); expect(o).toBeGreaterThan(100 * 0.15 * 28); expect(o).toBeLessThan(100 * 0.5 * 56 * 1.25)
  })
  it('a machine that comes back is clean', () => { const w = arena(['adaptive']), m = put(w, 0, 6); Object.assign(m, { fireFor: 3, shockFor: 3, slowFor: 3, chill: 4 }); m.spawn(0, 0, 0, w.tuning); expect([m.fireFor, m.shockFor, m.slowFor, m.chill]).toEqual([0, 0, 0, 0]) })
})

describe('Dual Wield tree', () => {
  const paths = DEADEYE_TREES.special.flatMap((v) => [[v.id], ...v.next!.map((n) => [v.id, n.id])])
  const guns = [[], ['sniper', 'sniperCharge'], ['fanning', 'fanRicochet'], ['golden', 'goldChain']]
  it.each(paths.map((p) => [p.join(' ')]))('%s: survives real fights with every kind of revolver, and replays identically', (path) => {
    guns.forEach((weapon, k) => {
      const go = () => { const w = new World({ ...DEFAULT_TUNING, health: 1e6, dualCooldown: 2 }, { seed: 6 + k, kit: 'deadeye', fight: true, wave: 9, room: k % 3, weapon, special: path.split(' ') })
        run(w, 10, {}, (c, i) => { const p = w.player, m = w.fight!.machines.find((x) => x.alive && w.physics.sees(p.x, p.y + PLAYER.eye, p.z, x.x, x.centerY, x.z)); if (m) Object.assign(c, aimAt(w, m, m.centerY)); c.fire = w.weapon.guns === 2 || i % 10 < 5; c.alt = i % 150 === 0; c.altHeld = i % 300 < 200; c.right = i % 200 < 100 ? 1 : -1; c.special = i % 100 === 0
          for (const x of w.fight!.machines) if (!Number.isFinite(x.hp + x.x + x.z)) throw new Error('not a number') })
        const r = { hash: w.hash(), kills: w.stats.kills }; w.dispose(); return r }
      const a = go(); expect(a.kills).toBeGreaterThan(1); expect(go()).toEqual(a)
    })
  })
  it('taken in the middle of a run, it works at once', () => { const w = arena([]); dual(w); w.offer = [{ type: 'tree', category: 'special', id: 'ads', title: '', text: '' }]; w.choose(0); run(w, DT, { alt: true }); run(w, 0.3); expect(w.dual!.aiming).toBe(true) })
  it('says how strong every path is while it lasts', () => {
    /** A second in a loose crowd that keeps being refilled, at the same total health for all. */
    const over = (path: string[], hp: number, ahead: number) => { const w = arena(path, {}, {}), at: [number, number][] = [[0, 0], [2, 1], [-2, 1], [1, 3], [-4, 2]], all = at.map(([x, z], i) => put(w, i, ahead + z, x, hp)); let done = 0; ready(w)
      const last = all.map((m) => m.hp)
      run(w, 40, {}, (c) => { all.forEach((m, i) => { done += last[i]! - Math.max(0, m.hp); if (!m.alive) { const [x, z] = at[i]!; m.spawn(x, 0.05, w.player.z - ahead - z, w.tuning); m.hp = m.maxHp = hp } last[i] = m.hp }); const m = all.find((q) => q.alive)!; Object.assign(c, aimAt(w, m, m.centerY), { fire: true }) }); return done / 40 }
    const all: [string, string, number][] = []
    for (const [name, hp, ahead] of [['small machines close by', 80, 7], ['big ones close by', 800, 7], ['big ones far away', 800, 30]] as const) {
      const plain = over([], hp, ahead); let text = `dual wielding, ${name}: plain ${plain.toFixed(0)}`
      for (const p of paths) { const d = over(p, hp, ahead); text += `, ${p.at(-1)} ${d.toFixed(0)}`; all.push([name, p.join(' '), d / plain]) }
      process.stdout.write(text + '\n')
    }
    for (const [name, path, k] of all) { expect(k, `${path}, ${name}`).toBeGreaterThan(0.9); expect(k, `${path}, ${name}`).toBeLessThan(4) }
  })
})
