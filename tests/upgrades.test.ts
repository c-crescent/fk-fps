import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { GRENADE, MOVES, RIFLE, STATS, TRADED, TREES, UTILITIES, UTILITY, type Category, type StatId, type UtilityId } from '../src/content/upgrades'
import { ROOMS } from '../src/content/rooms'
import { Build, statText } from '../src/sim/build'
import { newCommand, type Command } from '../src/sim/command'
import { DT, initPhysics, STEP_HZ } from '../src/sim/physics'
import { Rng } from '../src/sim/rng'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
const make = (own: UtilityId[] = [], tuning = {}, seed = 3) => {
  const w = new World({ ...DEFAULT_TUNING, ...tuning }, { seed, fight: true, upgrades: true }); w.fight!.nextIn(1e9)
  for (const id of own) give(w, id)
  w.fight!.nextIn(1e9); w.player.teleport(0, 0, 20)
  return w
}
const give = (w: World, id: UtilityId) => { w.offer = [{ type: 'utility', category: 'utility', id, title: '', text: '' }]; w.choose(0) }
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command) => boolean | void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (each?.(c)) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = c.alt = false }
  return seconds
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length
const hit = (w: World, amount: number, shell = false) => (w as unknown as { hurt: (a: number, x: number, z: number, s: boolean) => void }).hurt(amount, 0, 0, shell)

describe('offers', () => {
  it('show 3 different categories, and none is missing 3 times in a row', () => {
    for (let seed = 0; seed < 300; seed++) {
      const b = new Build(new Rng(seed)), rng = new Rng(seed + 999), gone: Record<string, number> = { weapon: 0, special: 0, movement: 0, utility: 0, stats: 0 }
      for (let n = 0; n < 9; n++) {
        const cards = b.offer(), has = new Set<Category>(cards.map((c) => c.category))
        expect(has.size).toBe(3)
        for (const c of Object.keys(gone)) { gone[c] = has.has(c as Category) ? 0 : gone[c]! + 1; expect(gone[c], `${c}, seed ${seed}`).toBeLessThan(3) }
        b.take(cards[Math.floor(rng.next() * 3)]!)
      }
    }
  })
  it('still work long after every utility is owned', () => {
    const b = new Build(new Rng(1))
    for (let n = 0; n < 200; n++) { const cards = b.offer(); expect(cards.length).toBe(3); b.take(cards.find((c) => c.category === 'utility') ?? cards.find((c) => c.category === 'stats') ?? cards[0]!) }
    expect(b.owned.size).toBe(Object.keys(UTILITIES).length)
    for (const id of Object.keys(STATS) as StatId[]) { expect(b.sum(id)).toBeGreaterThan(-0.51); if (STATS[id].how === 'shorter') expect(b.sum(id)).toBeLessThan(0.61) }
  })
  it('never repeat a utility you own, nor one you just turned down', () => {
    for (let seed = 0; seed < 50; seed++) {
      const b = new Build(new Rng(seed)); let last = ''
      for (let n = 0; n < 30; n++) for (const c of b.offer()) if (c.type === 'utility') { expect(b.has(c.id)).toBe(false); expect(c.id).not.toBe(last); last = c.id }
    }
  })
  it('trade two different stats, in every combination', () => {
    const b = new Build(new Rng(5)), pairs = new Set<string>()
    for (let n = 0; n < 6000; n++) for (const c of b.offer()) if (c.type === 'stat' && c.category === 'stats') { expect(c.up).not.toBe(c.down); pairs.add(`${c.up}/${c.down}`) }
    expect(pairs.size).toBe(TRADED.length * (TRADED.length - 1))
  })
  it('raise about 50% more than they lower', () => { for (const id of TRADED) { const r = STATS[id].up / STATS[id].down; expect(r).toBeGreaterThanOrEqual(1.49); expect(r).toBeLessThan(1.7) } })
  it('read naturally', () => {
    expect(statText('damage', 0.05)).toBe('+5% weapon damage'); expect(statText('health', -0.04)).toBe('−4 max health')
    expect(statText('specialCooldown', 0.06)).toBe('6% shorter special cooldown'); expect(statText('specialCooldown', -0.04)).toBe('4% longer special cooldown')
  })
})

describe('numbers', () => {
  it('change from the base, stack, and follow live tuning', () => {
    const b = new Build(new Rng(1)), base = { ...DEFAULT_TUNING }, out = { ...base }
    for (let i = 0; i < 2; i++) b.take({ type: 'stat', category: 'stats', title: '', up: 'reload', down: 'health' })
    b.take({ type: 'stat', category: 'stats', title: '', up: 'magazine', down: 'specialCooldown' }); b.apply(base, out)
    expect(out.reloadTime).toBeCloseTo(1.1 / 1.18); expect(out.health).toBe(92); expect(out.magazine).toBe(33); expect(out.grenadeCooldown).toBeCloseTo(6.24)
    base.health = 200; b.apply(base, out); expect(out.health).toBe(184); expect(base.magazine).toBe(30)
  })
  it('still kill a Scrapper in two rifle hits after three damage losses', () => { expect(2 * DEFAULT_TUNING.damage * (1 - 3 * STATS.damage.down)).toBeGreaterThanOrEqual(DEFAULT_TUNING.scrapperHealth) })
})

describe('choosing', () => {
  it('comes after each wave, stops the game, then starts the next wave', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 4, fight: true, upgrades: true })
    for (let wave = 1; wave <= 4; wave++) {
      run(w, 60, {}, () => { for (const m of w.fight!.machines) if (m.alive) m.damage(1e6); return !!w.offer })
      expect(w.offer?.length).toBe(3); expect(w.fight!.wave).toBe(wave)
      const tick = w.tick; run(w, 5); expect(w.tick).toBe(tick)
      w.choose(7); expect(w.offer).not.toBeNull(); w.choose(1); expect(w.offer).toBeNull(); expect(w.build.picks).toBe(wave)
      const t = run(w, 10, {}, () => w.fight!.wave > wave); const wait = wave === 3 ? 3.5 : 2 /* longer in a new room */; expect(Math.abs(t - wait)).toBeLessThan(0.3)
    }
  })
  it('never happens when upgrades are off', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 4, fight: true })
    run(w, 30, {}, () => { for (const m of w.fight!.machines) if (m.alive) m.damage(1e6); expect(w.offer).toBeNull() }); expect(w.fight!.wave).toBeGreaterThan(3)
  })
  it('gives the health a bigger maximum adds', () => {
    const w = make(); w.player.hp = 50; w.offer = [{ type: 'stat', category: 'stats', title: '', up: 'health', down: 'damage' }]; w.choose(0)
    expect(w.tuning.health).toBe(106); expect(w.player.hp).toBe(56)
  })
})

describe('utilities', () => {
  it('Double Jump: one more jump in the air', () => {
    const jumps = (own: UtilityId[]) => { const w = make(own); run(w, 0.2); run(w, 0.25, { jump: true }); run(w, 0.25, { jump: true }); run(w, 0.05, { jump: true }); return count(w, 'jump') + count(w, 'airjump') }
    expect(jumps([])).toBe(1); expect(jumps(['doubleJump'])).toBe(2)
  })
  it('Knockback: throws back small machines you did not hit', () => {
    const gap = (own: UtilityId[]) => {
      const w = make(own); const [a, b] = w.fight!.scrappers; a!.spawn(0, 0, 18, w.tuning); b!.spawn(0.9, 0, 17.6, w.tuning); run(w, 0.3); run(w, 0.4, { melee: true })
      expect(a!.alive && b!.alive).toBe(false); return Math.hypot((b!.alive ? b! : a!).x - w.player.x, (b!.alive ? b! : a!).z - w.player.z)
    }
    expect(gap(['knockback'])).toBeGreaterThan(gap([]) + 2.5)
  })
  it('Finisher: destroys a weakened big machine and heals three times as much', () => {
    const strike = (own: UtilityId[], left: number) => {
      const w = make(own); const s = w.fight!.stompers[0]!; s.spawn(0, 0, 17.2, w.tuning); run(w, 0.1); s.hp = s.maxHp * left; w.player.hp = 20; run(w, 0.05); run(w, 0.02, { melee: true })
      return { gone: !s.alive, hp: w.player.hp }
    }
    expect(strike(['finisher'], 0.28)).toEqual({ gone: true, hp: 50 }); expect(strike(['finisher'], 0.5).gone).toBe(false); expect(strike([], 0.28).gone).toBe(false)
  })
  it('Revive: saves you once, with three safe seconds', () => {
    const w = make(['revive']); hit(w, 500); expect(w.player.hp).toBe(1); expect(w.deadFor).toBe(-1); hit(w, 500); expect(w.deadFor).toBe(-1)
    run(w, 2.9); hit(w, 5); expect(w.deadFor).toBe(-1); run(w, 0.2); hit(w, 5); expect(w.deadFor).toBe(0)
  })
  it('Momentum: kills shorten the movement cooldown, big ones more', () => {
    const left = (own: UtilityId[], big: boolean) => {
      const w = make(own), m = big ? w.fight!.stompers[0]! : w.fight!.scrappers[0]!; m.spawn(0, 0, big ? 17.2 : 18.3, w.tuning); run(w, 0.05); m.hp = 1
      w.player.dashJumpCooldown = 1.5; run(w, 1 / STEP_HZ, { melee: true }); expect(m.alive).toBe(false); return w.player.dashJumpCooldown
    }
    const none = left([], false), small = left(['momentum'], false); expect(small).toBeCloseTo(none - 0.3); expect(left(['momentum'], true)).toBe(0)
  })
  it('Overhealth: a dash grants 15, spent first, gone after 4 seconds, never stacking', () => {
    const w = make(['overhealth']); run(w, 0.2); run(w, 0.1, { movement: true }); expect(w.player.over).toBe(15); hit(w, 10); expect(w.player.hp).toBe(100); expect(w.player.over).toBe(5)
    hit(w, 10); expect(w.player.hp).toBe(95); run(w, 3.5, { movement: true }); run(w, 0.1, { movement: true }); expect(w.player.over).toBe(15); run(w, 4.2); expect(w.player.over).toBe(0)
  })
  it('Shield: takes the hit first and returns after 5 quiet seconds', () => {
    const w = make(['shield']); expect(w.player.shield).toBe(25); hit(w, 10); expect(w.player.hp).toBe(100); expect(w.player.shield).toBe(15); hit(w, 20); expect(w.player.hp).toBe(95); expect(w.player.shield).toBe(0)
    run(w, 4.8); expect(w.player.shield).toBe(0); run(w, 2.6); expect(w.player.shield).toBe(25)
  })
  it('Timed Reload: a press in the zone finishes at once, a miss changes nothing', () => {
    const reload = (own: UtilityId[], press: number) => {
      const w = make(own); w.weapon.ammo = 3; run(w, 1 / STEP_HZ, { reload: true }); let at = 0
      return run(w, 3, {}, (c) => { at += 1 / STEP_HZ; if (Math.abs(at - press) < 0.5 / STEP_HZ) c.reload = true; return w.weapon.ammo === 30 })
    }
    const mid = (1.1 * (UTILITY.reloadFrom + UTILITY.reloadTo)) / 2
    expect(reload(['timedReload'], mid)).toBeLessThan(0.7); expect(reload(['timedReload'], 0.2)).toBeCloseTo(1.1, 1); expect(reload([], mid)).toBeCloseTo(1.1, 1)
  })
  it('Block: sends a gunner shot back into the gunner', () => {
    const duel = (own: UtilityId[], yaw = 0) => {
      const w = make(own), g = w.fight!.gunners[0]!; w.player.teleport(0, 0, 24); g.spawn(0, 0, 10, w.tuning)
      run(w, 5, { yaw }, (c) => { c.melee = w.fight!.bolts.items.some((b) => b.on && !b.mine && Math.abs(b.z - w.player.z) < 5); return !g.alive || w.player.hp < 100 })
      return { gunner: g.alive, hp: w.player.hp, blocks: count(w, 'block') }
    }
    expect(duel(['block'])).toEqual({ gunner: false, hp: 100, blocks: 1 }); expect(duel([]).hp).toBe(86); expect(duel(['block'], Math.PI).hp).toBe(86)
  })
  it('Block: stops mortar blasts, then has to recharge', () => {
    const w = make(['block']); run(w, 0.05, { melee: true }); hit(w, 25, true); expect(w.player.hp).toBe(100); hit(w, 12); expect(w.player.hp).toBe(88)
    run(w, 1); run(w, 0.05, { melee: true }); hit(w, 25, true); expect(w.player.hp).toBe(63); run(w, 4); run(w, 0.05, { melee: true }); hit(w, 25, true); expect(w.player.hp).toBe(63)
  })
  it('all nine together survive a long fight inside the room', () => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6, startWave: 9 }, { seed: 8, fight: true, upgrades: true })
    for (const id of Object.keys(UTILITIES) as UtilityId[]) give(w, id)
    let k = 0
    run(w, 40, { fire: true }, (c) => {
      if (w.offer) w.choose(0)
      const p = w.player, m = w.fight!.machines.find((x) => x.alive); c.forward = k % 300 < 200 ? 1 : -1; c.right = k % 170 < 85 ? 1 : -1
      if (m) c.yaw = Math.atan2(p.x - m.x, p.z - m.z)
      c.melee = k % 70 === 0; c.jump = k % 95 === 0; c.movement = k % 210 === 0; c.special = k % 400 === 0; k++
      for (const a of [p, ...w.fight!.machines.filter((x) => x.alive)]) /* only a pit may swallow someone */ if (!((a.y > -0.1 || w.physics.inPit(a.x, a.z, 0)) && Math.abs(a.x) < 26 && Math.abs(a.z) < 30)) throw new Error(`outside: ${a.x} ${a.y} ${a.z}`)
    })
    expect(w.stats.kills).toBeGreaterThan(5)
  }, 30000)
})

describe('trees', () => {
  it('show every variant before any repeats, never the same twice in a row, then its branches, then plain gains', () => {
    for (let seed = 0; seed < 100; seed++) {
      const b = new Build(new Rng(seed)), weapon = () => { for (;;) { const c = b.offer().find((x) => x.category === 'weapon'); if (c) return c } }
      const ids = (n: number) => Array.from({ length: n }, () => { const c = weapon(); if (c.type !== 'tree') throw new Error('not a tree card'); return c })
      const first = ids(7), names = first.map((c) => c.id)
      expect(new Set(names.slice(0, 3)).size).toBe(3); names.forEach((n, i) => { if (i) expect(n).not.toBe(names[i - 1]) })
      const v = TREES.weapon.find((n) => n.id === names[6])!; b.take(first[6]!)
      const second = ids(3); expect(new Set(second.map((c) => c.id))).toEqual(new Set(v.next!.map((n) => n.id))); expect(second[0]!.from).toBe(v.title)
      b.take(second[2]!); expect(weapon().type).toBe('stat'); expect(b.summary().slice(0, 2)).toEqual([v.title, second[2]!.title])
    }
  })
})

describe('rifle tree', () => {
  const armed = (path: string[], tuning = {}) => {
    const w = make([], tuning)
    for (const id of path) { w.offer = [{ type: 'tree', category: 'weapon', id, title: '', text: '' }]; w.choose(0) }
    w.fight!.nextIn(1e9); w.player.teleport(0, 0, 24); return w
  }
  /** Stands still and takes any amount of damage. */
  const dummy = (w: World, i: number, x: number, z: number, hp = 1e5, y = 0) => { const m = w.fight!.gunners[i]!; m.spawn(x, y, z, w.tuning); m.hp = m.maxHp = hp; m.step = () => {}; return m }
  const lost = (m: { hp: number; maxHp: number }) => m.maxHp - m.hp
  const still = { spread: 0, spreadPerShot: 0, recoilUp: 0, recoilSide: 0 }
  const LOW = -0.05   // hits the body, not the head
  const rail = (path: string[], place: (w: World) => void) => { const w = armed(path, still); place(w); run(w, 0.1); w.rifle.charge = 1; run(w, 0.1, { alt: true, pitch: LOW }); return w }

  it('Railgun: 20 hits charge it, weak points count double, right mouse fires it once', () => {
    const w = armed(['railgun'], still), m = dummy(w, 0, 0, 14); run(w, 0.05, { alt: true }); expect(lost(m)).toBe(0)
    run(w, 5, { fire: true, pitch: LOW }, () => w.rifle.charge >= 1); expect(w.stats.hits).toBe(20); const before = lost(m)
    run(w, 0.1, { alt: true, pitch: LOW }); expect(lost(m) - before).toBeCloseTo(200); expect(w.rifle.charge).toBe(0); run(w, 0.1, { alt: true, pitch: LOW }); expect(lost(m) - before).toBeCloseTo(200)
    const h = armed(['railgun'], still); dummy(h, 0, 0, 14); const up = Math.atan2(2.42 - 1.62, 10); run(h, 5, { fire: true, pitch: up }, () => h.rifle.charge >= 1); expect(h.stats.weakHits).toBe(10)
  })
  it('Railgun: fires from 20% charge, with that share of its damage', () => {
    for (const [charge, dealt] of [[0.15, 0], [0.2, 40], [0.5, 100]] as const) {
      const w = armed(['railgun'], still), m = dummy(w, 0, 0, 14); run(w, 0.1); w.rifle.charge = charge
      expect(w.rifle.altUsable).toBe(dealt > 0); run(w, 0.1, { alt: true, pitch: LOW }); expect(lost(m)).toBeCloseTo(dealt); expect(w.rifle.charge).toBe(dealt ? 0 : charge)
    }
    const w = armed(['railgun'], still); dummy(w, 0, 0, 14); run(w, 5, { fire: true, pitch: LOW }, () => w.rifle.altUsable); expect(w.stats.hits).toBe(4)
  })
  describe('Railgun width', () => {
    const shoot = (charge: number, place: (w: World) => void, cmd: Partial<Command> = {}, path = ['railgun']) => { const w = armed(path, still); place(w); run(w, 0.1); w.rifle.charge = charge; run(w, 0.1, { alt: true, pitch: LOW, ...cmd }) }
    /** How far beside a Gunner's surface a shot still hits it. */
    const reach = (charge: number) => {
      let most = -1
      for (let gap = 0.02; gap < 0.8; gap += 0.02) { let m!: ReturnType<typeof dummy>; shoot(charge, (w) => { m = dummy(w, 0, m0 + gap, 14) }); if (lost(m) > 0) most = gap }
      return most
    }
    const m0 = 0.42
    it('grows with the charge, up to half a metre', () => {
      const [least, half, full] = [0.2, 0.5, 1].map(reach) as [number, number, number]
      expect(least).toBeGreaterThan(0.05); expect(least).toBeLessThan(0.13); expect(half).toBeGreaterThan(0.2); expect(half).toBeLessThan(0.28); expect(full).toBeGreaterThan(0.44); expect(full).toBeLessThan(0.53)
    })
    it('takes what the crosshair is on before anything beside it, and a body shot stays one', () => {
      let near!: ReturnType<typeof dummy>, far!: ReturnType<typeof dummy>
      shoot(1, (w) => { near = dummy(w, 0, 0.7, 16); far = dummy(w, 1, 0, 12) }); expect(lost(near)).toBe(0); expect(lost(far)).toBeCloseTo(200)
    })
    it('a near miss beside the weak point hits it', () => {
      let m!: ReturnType<typeof dummy>; shoot(1, (w) => { m = dummy(w, 0, 0, 14) }, { pitch: Math.atan2(2.42 + 0.3 + 0.2 - 1.62, 10) }); expect(lost(m)).toBeCloseTo(200 * DEFAULT_TUNING.weakPointMultiplier)
    })
    it('does not reach behind you or through walls', () => {
      let m!: ReturnType<typeof dummy>; shoot(1, (w) => { m = dummy(w, 0, 0, 24.9) }); expect(lost(m)).toBe(0)
      // A thin wall along the shot, between its line and the machine; without it the same shot hits
      for (const wall of [true, false]) {
        shoot(1, (w) => { m = dummy(w, 0, 0.75, 14); if (wall) w.physics.enter({ ...ROOMS[0]!, boxes: [...ROOMS[0]!.boxes, { at: [0.2, 2, 14], size: [0.1, 4, 6] } as never] }) })
        expect(lost(m) > 0).toBe(!wall)
      }
    })
    it('Pierce also takes every machine beside its line, once each', () => {
      const all: ReturnType<typeof dummy>[] = []; shoot(1, (w) => { all.push(dummy(w, 0, 0.7, 18), dummy(w, 1, -0.7, 15), dummy(w, 2, 0, 12)) }, {}, ['railgun', 'railPierce'])
      for (const m of all) expect([200, 200 * DEFAULT_TUNING.weakPointMultiplier].some((d) => Math.abs(lost(m) - d) < 0.01)).toBe(true)
    })
  })
  it('Fork: also hits up to three machines behind the first, never those in front of it', () => {
    let all: ReturnType<typeof dummy>[] = []
    rail(['railgun', 'railFork'], (w) => { all = [dummy(w, 0, 0, 16), dummy(w, 1, -3, 11), dummy(w, 2, 3, 11), dummy(w, 3, 5, 20)] })
    expect(lost(all[0]!)).toBeCloseTo(200); for (const m of all.slice(1, 3)) expect(lost(m)).toBeGreaterThanOrEqual(120); expect(lost(all[3]!)).toBe(0)
  })
  it('Pierce: goes through a whole line; without it the shot stops at the first', () => {
    const line = (path: string[]) => { let all: ReturnType<typeof dummy>[] = []; rail(path, (w) => { all = [dummy(w, 0, 0, 18), dummy(w, 1, 0, 15), dummy(w, 2, 0, 12)] }); return all.map((m) => lost(m) > 0) }
    expect(line(['railgun'])).toEqual([true, false, false]); expect(line(['railgun', 'railPierce'])).toEqual([true, true, true])
  })
  it('Bounce: off a machine to the next one, and off a wall', () => {
    let a!: ReturnType<typeof dummy>, b!: ReturnType<typeof dummy>
    rail(['railgun', 'railBounce'], (w) => { a = dummy(w, 0, 0, 16); b = dummy(w, 1, 6, 19) }); expect(lost(a)).toBeCloseTo(200); expect(lost(b)).toBeGreaterThanOrEqual(200)
    const w = armed(['railgun', 'railBounce'], still); w.player.teleport(18, 0, 24); const m = dummy(w, 0, 18, 12); run(w, 0.1); w.rifle.charge = 1
    // Aims at the side wall halfway between the two
    run(w, 0.05, { alt: true, yaw: -Math.atan2(24 - 18, 6), pitch: -0.03 }); expect(w.events.items.slice(0, w.events.count).filter((e) => e.type === 'rail').length).toBe(2); expect(lost(m)).toBeGreaterThanOrEqual(200)
  })
  const dps = (path: string[], tuning = {}) => {
    const w = armed(path, { ...still, magazine: 3000, ...tuning }), m = dummy(w, 0, 0, 14); run(w, 0.2, { pitch: LOW }); const from = w.weapon.ammo; run(w, 6, { fire: true, pitch: LOW }); return { dps: lost(m) / 6, perRound: lost(m) / (from - w.weapon.ammo), w }
  }
  it('Burst: more damage per second and per round than the plain rifle', () => {
    const plain = dps([]), burst = dps(['burst']); expect(plain.dps).toBeGreaterThan(195); expect(plain.dps).toBeLessThan(206)
    expect(burst.dps / plain.dps).toBeGreaterThan(1.15); expect(burst.dps / plain.dps).toBeLessThan(1.35); expect(burst.perRound).toBeCloseTo(26)
  })
  it('Burst: one click fires exactly three, and empties the magazine cleanly', () => {
    const w = armed(['burst'], still); run(w, 1 / STEP_HZ, { fire: true }); run(w, 0.5); expect(w.stats.shots).toBe(3); expect(w.weapon.ammo).toBe(27)
    w.weapon.ammo = 2; run(w, 1 / STEP_HZ, { fire: true }); run(w, 0.3); expect(w.stats.shots).toBe(5); expect(w.weapon.reloading).toBeGreaterThan(0); run(w, 1.2); expect(w.weapon.ammo).toBe(30)
  })
  it('Area Damage: hits neighbors, fires slower, ignores weak points', () => {
    const w = armed(['burst', 'burstArea'], still), a = dummy(w, 0, 0, 14), b = dummy(w, 1, 1.6, 14), far = dummy(w, 2, 8, 14); run(w, 2, { fire: true, pitch: Math.atan2(0.8, 10) })
    expect(w.stats.weakHits).toBe(0); expect(lost(a)).toBeGreaterThan(200); expect(lost(b)).toBeGreaterThan(lost(a) * 0.4); expect(lost(b)).toBeLessThan(lost(a)); expect(lost(far)).toBe(0)
    expect(dps(['burst', 'burstArea']).dps).toBeLessThan(dps(['burst']).dps * 0.75)
  })
  it('Grenade Launcher: contact grenades with a blast, three rounds each', () => {
    const w = armed(['burst', 'burstLauncher'], still), a = dummy(w, 0, 0, 14), b = dummy(w, 1, 1.8, 14); run(w, 1 / STEP_HZ, { fire: true, pitch: LOW }); expect(w.weapon.ammo).toBe(27); expect(lost(a)).toBe(0)
    run(w, 0.6); expect(lost(a)).toBeCloseTo(84); expect(lost(b)).toBeGreaterThan(40); expect(count(w, 'pop')).toBe(1)
    run(w, 3, { pitch: 1.2, fire: true }); run(w, 5); expect(w.rifle.rounds.every((r) => !r.on)).toBe(true)
  })
  it('Explosive Third: one blast per burst', () => {
    const w = armed(['burst', 'burstThird'], still), a = dummy(w, 0, 0, 14), b = dummy(w, 1, 1.6, 14); for (let i = 0; i < 4; i++) { run(w, 1 / STEP_HZ, { fire: true, pitch: LOW }); run(w, 0.5, { pitch: LOW }) }
    expect(w.stats.shots).toBe(12); expect(count(w, 'pop')).toBe(4); expect(lost(a)).toBeGreaterThan(12 * 26 + 100); expect(lost(b)).toBeGreaterThan(100)
  })
  it('Lock-on: hits while aiming well beside the target, for 3 seconds, then recharges', () => {
    const w = armed(['lockOn']), m = dummy(w, 0, 0, 10); run(w, 0.3, { fire: true, yaw: 0.25 }); expect(lost(m)).toBe(0)
    run(w, 0.05, { alt: true, yaw: 0.25 }); const h = w.stats.hits, s = w.stats.shots; run(w, 1.5, { fire: true, yaw: 0.25 }); expect(w.stats.hits - h).toBe(w.stats.shots - s); expect(lost(m)).toBeGreaterThan(200); expect(w.stats.weakHits).toBe(0)
    run(w, 1.6, { yaw: 0.25 }); expect(w.rifle.active).toBe(0); expect(w.rifle.marks.length).toBe(0); run(w, 1, { alt: true }); expect(w.rifle.active).toBe(0); run(w, 3.1); run(w, 0.1, { alt: true }); expect(w.rifle.active).toBeGreaterThan(0)
  })
  it('Lock-on: leaves machines outside its cone or behind walls alone', () => {
    const w = armed(['lockOn']); dummy(w, 0, 12, 22); run(w, 0.1, { alt: true }); expect(w.rifle.marks.length).toBe(0)
  })
  it('Headshots: only when aiming close to the weak point', () => {
    const at = (pitch: number) => { const w = armed(['lockOn', 'lockHead'], still); dummy(w, 0, 0, 12); run(w, 0.05, { alt: true, pitch }); run(w, 1, { fire: true, pitch }); return w.stats.weakHits / w.stats.hits }
    expect(at(Math.atan2(0.8, 12) + 0.04)).toBe(1); expect(at(-0.15)).toBe(0)
  })
  it('Through Walls: half damage behind cover, nothing without it', () => {
    const behind = (path: string[]) => {
      const w = armed(path, { ...still, falloffLeast: 1 })
      // The first spot on the floor that a wall hides from the player
      let m!: ReturnType<typeof dummy>
      for (let z = 10; z > -26 && !m; z--) for (let x = -6; x <= 6 && !m; x++) if (!w.physics.sees(0, 1.62, 24, x, 1.36, z) && w.physics.wallDistance(x, 3, z, 0, -1, 0, 5) > 2.9) m = dummy(w, 0, x, z)
      const yaw = Math.atan2(-m.x, 24 - m.z) ; run(w, 0.05, { alt: true, yaw }); const n = w.stats.shots; run(w, 1, { fire: true, yaw }); return lost(m) / (w.stats.shots - n)
    }
    expect(behind(['lockOn', 'lockWalls'])).toBeCloseTo(10); expect(behind(['lockOn'])).toBe(0)
  })
  describe('Missile Volley', () => {
    const VOLLEY = ['lockOn', 'lockVolley'], hold = { altHeld: true }, each = DEFAULT_TUNING.damage * RIFLE.volleyDamage
    const flat = { pitch: LOW }
    it('sweeping marks each small machine once; letting go sends one missile to each', () => {
      const w = armed(VOLLEY), all = [-6, -2, 2, 6].map((x, i) => dummy(w, i, x, 12, 80)); let yaw = 0.6
      run(w, 0.7, { ...hold, ...flat }, (c) => { yaw -= 1.2 / (0.7 * STEP_HZ); c.yaw = yaw }); expect(w.rifle.marks.map((m) => m.n)).toEqual([1, 1, 1, 1]); expect(count(w, 'missile')).toBe(0)
      // Looking away does not matter any more
      run(w, 2, { yaw: 3 }); expect(count(w, 'missile')).toBe(4); expect(all.every((m) => !m.alive)).toBe(true); expect(w.stats.kills).toBe(4); expect(w.stats.shots).toBe(0)
    })
    it('big machines take up to six, one after the other, and never more than it takes to destroy them', () => {
      const w = armed(VOLLEY), m = dummy(w, 0, 0, 12); run(w, 0.3, { ...hold, ...flat }); expect(w.rifle.salvo.count).toBe(2); run(w, 2, { ...hold, ...flat }); expect(w.rifle.salvo.count).toBe(6)
      run(w, 2); expect(lost(m)).toBeCloseTo(6 * each); expect(w.rifle.marks).toHaveLength(0)
      const two = armed(VOLLEY); dummy(two, 0, 0, 12, 110); run(two, 2, { ...hold, ...flat }); expect(two.rifle.salvo.count).toBe(2)
    })
    it('waits 6 seconds, counted from the last missile; a hold over nothing costs nothing', () => {
      const w = armed(VOLLEY); run(w, 0.5, { ...hold, yaw: 3 }); run(w, 0.1); expect(w.rifle.altUsable).toBe(true); expect(w.rifle.salvo.out).toBe(false)
      const m = dummy(w, 0, 0, 0); run(w, 0.02, { alt: true, ...flat }); expect(w.rifle.salvo.out).toBe(true); run(w, 3, hold, () => { if (w.rifle.salvo.out) expect(w.rifle.cooldown).toBe(0); return !w.rifle.salvo.out })
      expect(lost(m)).toBeCloseTo(each); expect(w.rifle.cooldown).toBeCloseTo(RIFLE.volleyCooldown); run(w, RIFLE.volleyCooldown - 0.1, { ...hold, ...flat }); expect(w.rifle.salvo.aiming).toBe(false); run(w, 0.2, { ...hold, ...flat }); expect(w.rifle.salvo.aiming).toBe(true)
    })
    it('hits machines close by, far off and high up without circling them', () => {
      for (const [x, z, y] of [[0, 21.8, 0], [1.5, 20, 0], [0, 14, 5], [0, -8, 6]] as const) {
        const w = armed(VOLLEY), m = dummy(w, 0, x, z, 1e5, y), yaw = Math.atan2(-x, 24 - z), pitch = Math.atan2(m.centerY - 1.62, 24 - z)
        run(w, 1.5, { ...hold, yaw, pitch }); expect(w.rifle.salvo.count).toBe(6); run(w, 0.02, { yaw, pitch }); const s = run(w, 4, { yaw, pitch }, () => !w.rifle.salvo.out); expect(s).toBeLessThan(1.8); expect(lost(m), `${x} ${y} ${z}`).toBeCloseTo(6 * each)
      }
    })
    it('a destroyed machine frees its marks, also when it comes back in the same body', () => {
      const w = armed(VOLLEY), m = dummy(w, 0, 0, 12); run(w, 2, { ...hold, ...flat }); w.rifle.died(m, w.tuning); m.spawn(10, 0, 0, w.tuning); expect(w.rifle.salvo.count).toBe(0)
      run(w, 0.1, { yaw: 3 }); expect(w.rifle.salvo.out).toBe(false)
      const f = armed(VOLLEY), n = dummy(f, 0, 0, -10); run(f, 2, { ...hold, ...flat }); run(f, 0.5); f.rifle.died(n, f.tuning); n.x = 15; run(f, 5); expect(f.rifle.salvo.out).toBe(false); expect(lost(n)).toBe(0)
    })
    it('a stun does not let go of the marks, and a new room does', () => {
      const w = armed(VOLLEY); dummy(w, 0, 0, 12); run(w, 0.5, { ...hold, ...flat }); w.player.stunFor = 0.4; run(w, 0.6, { ...hold, ...flat }); expect(w.rifle.salvo.aiming).toBe(true); expect(count(w, 'missile')).toBe(0)
      run(w, 0.1); expect(w.rifle.salvo.out).toBe(true); w.enter(1); expect(w.rifle.salvo.count).toBe(0); run(w, 0.05); expect(w.rifle.cooldown).toBeGreaterThan(5)
    })
    it('walls hide machines from it, and a lock that was running ends when you take it', () => {
      const w = armed(VOLLEY); dummy(w, 0, 12, 22); run(w, 0.5, { ...hold, ...flat }); expect(w.rifle.marks).toHaveLength(0)
      const l = armed(['lockOn']); dummy(l, 0, 0, 12); run(l, 0.1, { alt: true, ...flat }); expect(l.rifle.active).toBeGreaterThan(0)
      l.offer = [{ type: 'tree', category: 'weapon', id: 'lockVolley', title: '', text: '' }]; l.choose(0); expect(l.rifle.active).toBe(0); expect(l.rifle.cooldown).toBe(RIFLE.lockCooldown); expect(l.rifle.marks).toHaveLength(0)
    })
  })
  it('every path survives a real fight and replays identically', () => {
    for (const v of TREES.weapon) for (const n of v.next!) {
      const play = () => {
        const w = armed([v.id, n.id], { health: 1e6, startWave: 6 }); w.fight!.nextIn(0.1); let k = 0
        run(w, 12, { fire: true }, (c) => {
          if (w.offer) w.choose(0)
          const p = w.player, m = w.fight!.machines.find((x) => x.alive); c.alt = k % 60 === 0; c.altHeld = k++ % 60 < 40; c.right = k % 200 < 100 ? 1 : -1
          if (m) { c.yaw = Math.atan2(p.x - m.x, p.z - m.z); c.pitch = Math.atan2(m.centerY - p.y - 1.62, Math.hypot(p.x - m.x, p.z - m.z)) }
        })
        return w
      }
      const a = play(); expect(a.stats.kills, n.id).toBeGreaterThan(3); expect(play().hash(), n.id).toBe(a.hash())
    }
  }, 60000)
})

describe('dash tree', () => {
  const mover = (path: string[], tuning = {}) => { const w = new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 7, movement: path }); w.player.teleport(-3, 0.05, 26); run(w, 0.3); return w }
  const top = (w: World, seconds: number, cmd: Partial<Command>, high = { y: 0 }) => { run(w, seconds, cmd, () => { high.y = Math.max(high.y, w.player.y) }); return high.y }

  it('plain dash: straight, about half as far, and a jump out of it loses the speed', () => {
    const w = mover([]), z = w.player.z; run(w, 0.1, { movement: true, forward: 1 }); run(w, 0.37, { right: 1 }); expect(Math.abs(w.player.vx)).toBeLessThan(0.1); expect(w.player.dashTimer).toBeGreaterThan(0)
    run(w, 0.05); const far = z - w.player.z; expect(far).toBeGreaterThan(6.5); expect(far).toBeLessThan(8.5)
    const j = mover([]); run(j, 0.2, { movement: true }); run(j, 0.05, { jump: true }); expect(count(j, 'leap')).toBe(0); expect(count(j, 'jump')).toBe(1); expect(-j.player.vz).toBeLessThanOrEqual(DEFAULT_TUNING.runSpeed + 0.1); expect(j.player.dashTimer).toBe(0)
  })
  it.each(['leapCharge', 'farCharge'])('%s: two dashes, each of which comes back', (id) => {
    const dashes = (path: string[]) => { const w = mover(path, { dashJumpSpeed: 3, farSpeed: 3 }); run(w, 1.1, { movement: true }); run(w, 0.2, { movement: true }); return w }
    const first = id === 'leapCharge' ? 'dashJump' : 'farDash'; expect(count(dashes([first]), 'dash')).toBe(1)
    const w = dashes([first, id]); expect(count(w, 'dash')).toBe(2); expect(w.player.moves.stock).toBe(0); run(w, 2.5); expect(w.player.moves.stock).toBe(1); run(w, 1.6); expect(w.player.moves.stock).toBe(2)
  })
  it('Air Dash: builds on the leap, once per time in the air', () => {
    const w = mover(['dashJump', 'leapAir']); run(w, 0.15, { movement: true }); run(w, 0.15, { jump: true }); const up = w.player.vy, y = w.player.y; expect(-w.player.vz).toBeGreaterThan(14.5)
    run(w, 0.05, { movement: true }); expect(count(w, 'dash')).toBe(2); expect(-w.player.vz).toBeCloseTo(DEFAULT_TUNING.dashJumpSpeed + MOVES.airDashAdds, 0); expect(w.player.vy).toBeGreaterThan(up - 2); expect(w.player.vy).toBeLessThan(up)
    run(w, 0.4); expect(-w.player.vz).toBeGreaterThan(21); expect(w.player.y).toBeGreaterThan(y + 1); run(w, 0.05, { movement: true }); expect(count(w, 'dash')).toBe(2)
    // Sideways, it turns all of that speed; falling, it holds your height; a jump out of it keeps the speed
    const s = mover(['dashJump', 'leapAir', ], { airJumps: 1 }); run(s, 0.15, { movement: true }); run(s, 0.6, { jump: true }); expect(s.player.vy).toBeLessThan(0); const h = s.player.y
    run(s, 0.2, { movement: true, right: 1 }); expect(s.player.vx).toBeGreaterThan(21); expect(Math.abs(s.player.y - h)).toBeLessThan(0.05); run(s, 0.05, { jump: true }); expect(count(s, 'airjump')).toBe(1); expect(s.player.vx).toBeGreaterThan(21)
    const plain = mover(['dashJump']); run(plain, 0.15, { movement: true }); run(plain, 0.25, { jump: true }); run(plain, 0.1, { movement: true }); expect(count(plain, 'dash')).toBe(1)
  })
  it('Jump After Dash: three jumps with Double Jump, two without, and only after a leap', () => {
    const jumps = (path: string[], airJumps: number, dash: boolean) => { const w = mover(path, { airJumps }); if (dash) run(w, 0.15, { movement: true }); for (let i = 0; i < 5; i++) run(w, 0.15, { jump: true }); return count(w, 'leap') + count(w, 'jump') + count(w, 'airjump') }
    expect(jumps(['dashJump', 'leapJump'], 1, true)).toBe(3); expect(jumps(['dashJump', 'leapJump'], 0, true)).toBe(2); expect(jumps(['dashJump'], 0, true)).toBe(1); expect(jumps(['dashJump', 'leapJump'], 1, false)).toBe(2)
  })
  it('Farther Dash: much farther on the flat', () => {
    const w = mover(['farDash']), z = w.player.z; run(w, 1, { movement: true }); expect(z - w.player.z).toBeGreaterThan(18); expect(count(w, 'leap')).toBe(0)
  })
  it('Farther Dash: goes up a wall and over the top; the plain dash does not', () => {
    // The block in the middle is 4.8 m high, its near side at z = -15.5
    const go = (path: string[]) => { const w = mover(path); w.player.teleport(3, 0.05, -11); run(w, 0.2); run(w, 1.2, { movement: true }); return w.player }
    const up = go(['farDash']); expect(up.y).toBeCloseTo(4.8, 1); expect(up.z).toBeLessThan(-15.3); expect(go([]).y).toBeLessThan(0.1)
  })
  it('Farther Dash: cannot climb out of the room, and Space pushes off the wall', () => {
    const w = mover(['farDash']); w.player.teleport(19, 0.05, 20); run(w, 0.2); expect(top(w, 2, { movement: true, right: 1 })).toBeLessThan(7); expect(w.player.x).toBeLessThan(24)
    const j = mover(['farDash']); j.player.teleport(21, 0.05, 20); run(j, 0.2); run(j, 1, { movement: true, right: 1 }, () => j.player.moves.climbing && j.player.y > 1); run(j, 0.1, { jump: true }); expect(j.player.vx).toBeLessThan(-5); expect(j.player.dashTimer).toBe(0)
  })
  it('Steered Dash: turns with the keys', () => {
    const turn = (path: string[]) => { const w = mover(path); w.player.teleport(-10, 0.05, 24); run(w, 0.2); run(w, 0.1, { movement: true, forward: 1 }); run(w, 0.45, { right: 1 }); return w.player.vx }
    expect(turn(['farDash', 'farSteer'])).toBeGreaterThan(20); expect(turn(['farDash'])).toBeLessThan(1)
  })
  it('Backwards Dash: a second press goes back to the start, for two seconds, from anywhere', () => {
    const w = mover(['farDash', 'farReturn']), { x, z } = w.player; run(w, 1.05, { movement: true }); run(w, 0.8, { right: 1 }); expect(z - w.player.z).toBeGreaterThan(15); expect(w.player.moves.label).toBe('Return')
    run(w, 1.2, { movement: true }); expect(count(w, 'return')).toBe(1); expect(Math.hypot(w.player.x - x, w.player.z - z)).toBeLessThan(0.2); expect(w.player.grounded).toBe(true)
    const late = mover(['farDash', 'farReturn']); run(late, 1.05, { movement: true }); run(late, 2.1); run(late, 0.2, { movement: true }); expect(count(late, 'return')).toBe(0)
    const wall = mover(['farDash', 'farReturn']); wall.player.teleport(3, 0.05, -11); run(wall, 0.2); run(wall, 1, { movement: true }); expect(wall.player.y).toBeGreaterThan(4); run(wall, 1, { movement: true }); expect(wall.player.y).toBeLessThan(0.1); expect(wall.player.z).toBeCloseTo(-11, 0)
  })
  it('Jet Pack: flies while held, burns fuel, refills on the ground only', () => {
    const w = mover(['jetPack']); let up = 0; const hold = { movement: true, movementHeld: true }
    run(w, 3, { ...hold, forward: 1 }, () => { if (w.player.moves.thrusting) up++ }); expect(up / STEP_HZ).toBeCloseTo(DEFAULT_TUNING.jetFuel, 1)
    const f = mover(['jetPack']); const high = top(f, 1.5, hold); expect(high).toBeGreaterThan(5); expect(high).toBeLessThan(8); const left = f.player.moves.fuel; run(f, 0.3); expect(f.player.moves.fuel).toBe(left); run(f, 4.5); expect(f.player.moves.fuel).toBe(1); expect(count(f, 'dash')).toBe(0)
  })
  it('Burst Start: a much faster start', () => {
    const early = (path: string[]) => { const w = mover(path); run(w, 0.3, { movement: true, movementHeld: true, forward: 1 }); return { y: w.player.y, v: -w.player.vz } }
    const a = early(['jetPack']), b = early(['jetPack', 'jetBurst']); expect(b.y).toBeGreaterThan(a.y * 1.3); expect(b.v).toBeGreaterThan(a.v + 1)
  })
  it('No Fuel: three seconds of flight, then a cooldown', () => {
    const w = mover(['jetPack', 'jetTimed']); let up = 0; const see = () => { if (w.player.moves.thrusting) up++ }
    run(w, 4, { movement: true, movementHeld: true }, see); expect(up / STEP_HZ).toBeCloseTo(DEFAULT_TUNING.jetFuel * MOVES.timedFlight, 1); up = 0
    run(w, 1, { movement: true, movementHeld: true }, see); expect(up).toBe(0); run(w, 4); run(w, 0.5, { movement: true, movementHeld: true }, see); expect(up).toBeGreaterThan(50)
  })
  it('Hover: slower, lasts longer, stays a few metres up', () => {
    const w = mover(['jetPack', 'jetHover']); let up = 0, high = 0
    run(w, 6, { movement: true, movementHeld: true, forward: 1 }, () => { if (w.player.moves.thrusting) { up++; high = Math.max(high, w.player.y); if (up > 120) expect(Math.hypot(w.player.vx, w.player.vz)).toBeLessThan(8) } })
    expect(up / STEP_HZ).toBeCloseTo(DEFAULT_TUNING.jetFuel * MOVES.hoverFuel, 1); expect(high).toBeGreaterThan(2.5); expect(high).toBeLessThan(8)
  })
  it('Momentum also gives fuel back', () => {
    const w = mover(['jetPack']); w.player.moves.fuel = 0.2; w.player.moves.refund(1.5, w.tuning); expect(w.player.moves.fuel).toBeCloseTo(0.2 + 1.5 / DEFAULT_TUNING.jetRefill)
  })
  it.each(TREES.movement.flatMap((v) => [[v.id], ...v.next!.map((n) => [v.id, n.id])]).map((p) => [p.join(' ')]))('%s: a wild fight never leaves the room', (path) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6, startWave: 9, dashJumpCooldown: 0.3, jetCooldown: 0.5, jetRefill: 0.5 }, { seed: 5, fight: true, movement: path.split(' ') }), rng = new Rng(4); let k = 0, yaw = 0
    run(w, 25, { fire: true }, (c) => {
      if (k % 60 === 0) { yaw = rng.next() * 6.3; c.forward = rng.next() < 0.7 ? 1 : 0; c.right = Math.floor(rng.next() * 3) - 1; c.movementHeld = rng.next() < 0.6 }
      c.yaw = yaw; c.jump = rng.next() < 0.015; c.movement = rng.next() < 0.02; k++
      const p = w.player; if (!(p.y > -0.1 && p.y < 11 && Math.abs(p.x) < 24 && Math.abs(p.z) < 28)) throw new Error(`outside: ${p.x} ${p.y} ${p.z}`)
    })
    expect(w.fight!.machines.some((m) => m.alive)).toBe(true)
  }, 30000)
})

describe('grenade tree', () => {
  const armed = (path: string[], tuning = {}, extra = {}) => { const w = new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 3, fight: true, special: path, ...extra }); w.fight!.nextIn(1e9); w.player.teleport(0, 0, 24); run(w, 0.2); return w }
  type Kind = 'scrappers' | 'gunners' | 'stompers' | 'rams' | 'mortars'
  const put = (w: World, x: number, z: number, hp = 1e5, kind: Kind = 'gunners', i = 0) => { const m = w.fight![kind][i]!; m.spawn(x, 0, z, w.tuning); m.hp = m.maxHp = hp; return m }
  /** Stands still, but its timers run. */
  const dummy = (w: World, i: number, x: number, z: number, hp = 1e5) => { const m = put(w, x, z, hp, 'gunners', i); m.step = (dt) => { (m as unknown as { tickTimers: (d: number) => void }).tickTimers(dt) }; return m }
  const lost = (m: { hp: number; maxHp: number }) => m.maxHp - m.hp
  const DOWN = -0.12
  const bang = (w: World, pitch = DOWN) => { run(w, 0.1, { special: true, pitch }); run(w, 3, { pitch }, () => count(w, 'explode') > 0) }

  it('Sticky: sticks to the machine it hits, moves with it and slows it by half', () => {
    const w = armed(['sticky']), m = dummy(w, 0, 0, 14); run(w, 0.1, { special: true }); run(w, 1, {}, () => w.special.live.stuck)
    expect(w.special.live.to).toBe(m); m.x += 1; const x = w.special.live.x; run(w, 0.05); expect(w.special.live.x).toBeCloseTo(x + 1, 1); expect(m.slowFor).toBe(0)
    run(w, 0.6); expect(count(w, 'explode')).toBe(1); expect(lost(m)).toBeGreaterThan(80); expect(m.slowFor).toBeGreaterThan(3.7); expect(m.frostFor).toBe(0)
    const speed = (slow: number) => { const v = armed([], { health: 1e6 }), s = put(v, 0, -10, 1e5, 'scrappers'); run(v, 0.8); s.slowFor = slow; const from = s.stride; run(v, 1); return s.stride - from }
    expect(speed(4) / speed(0)).toBeCloseTo(0.5, 1)
  })
  it('Sticky: sticks to walls too, and goes off when a machine comes near', () => {
    const w = armed(['sticky']); run(w, 0.1, { special: true, yaw: Math.PI }); run(w, 0.4, { yaw: Math.PI }, () => w.special.live.stuck); expect(w.special.live.stuck).toBe(true); expect(w.special.live.z).toBeGreaterThan(27.5); expect(count(w, 'bounce')).toBe(0)
  })
  const warning = (kind: Kind, setup: (m: ReturnType<typeof put>) => void, during: (m: ReturnType<typeof put>) => void = () => {}) => {
    const w = armed([], { health: 1e6 }), m = put(w, 0, kind === 'scrappers' ? 18 : 12, 1e5, kind); setup(m)
    let n = 0, started = false; run(w, 14, {}, () => { const st = (m as unknown as { state: string }).state, on = ['windup', 'raise', 'aim', 'load'].includes(st); if (on) { n++; if (!started) { started = true; during(m) } } return started && !on }); return n / STEP_HZ
  }
  it.each(['scrappers', 'gunners', 'stompers', 'rams', 'mortars'] as Kind[])('Frost: %s warn longer, never partway through a warning', (kind) => {
    const normal = warning(kind, () => {}), slowed = warning(kind, (m) => { m.frostFor = 99 })
    expect(slowed / normal).toBeCloseTo(1 / GRENADE.frostPace, 1)
    expect(warning(kind, () => {}, (m) => { m.frostFor = 99 })).toBeCloseTo(normal, 1); expect(warning(kind, (m) => { m.frostFor = 99 }, (m) => { m.frostFor = 0 })).toBeCloseTo(slowed, 1)
  })
  it('Frost: a slowed lunge covers the same ground', () => {
    const far = (frost: number) => { const w = armed([], { health: 1e6 }), s = put(w, 0, 18, 1e5, 'scrappers'); s.frostFor = frost; run(w, 9, {}, () => s.state === 'lunge'); const from = s.stride; run(w, 2, {}, () => s.state !== 'lunge'); return s.stride - from }
    expect(far(99)).toBeCloseTo(far(0), 0)
  })
  it('Acid: hurts and slows everything standing in it for five seconds, nothing outside', () => {
    const w = armed(['sticky', 'acid']), a = dummy(w, 0, 0, 14), b = dummy(w, 1, 8, 14); bang(w); const hit = lost(a); run(w, 5.5)
    expect(lost(a) - hit).toBeGreaterThan(180); expect(lost(a) - hit).toBeLessThanOrEqual(GRENADE.acidDamage * GRENADE.acidTime); expect(lost(b)).toBe(0); expect(b.slowFor).toBe(0); expect(a.slowFor).toBeGreaterThan(3); expect(w.special.pools.some((p) => p.on)).toBe(false)
    const k = armed(['sticky', 'acid']), weak = dummy(k, 0, 0, 14, 150); bang(k); expect(weak.alive).toBe(true); run(k, 5); expect(weak.alive).toBe(false); expect(k.stats.kills).toBe(1)
  })
  it('Spread: slowed machines pass it on when they die, again and again', () => {
    const go = (path: string[]) => { const w = armed(path), a = dummy(w, 0, 0, 14, 10), b = dummy(w, 1, 5.5, 14), c = dummy(w, 2, 11, 14); bang(w); expect(a.alive).toBe(false); return { w, b, c } }
    expect(go(['sticky']).b.slowFor).toBe(0); const { w, b, c } = go(['sticky', 'spread']); expect(b.slowFor).toBeGreaterThan(3); expect(c.slowFor).toBe(0)
    b.hp = 1; w.rifle['f'].wound(b, 5, b.x, 1, b.z, 0, 1, 0, 0, 0, 1, false); expect(c.slowFor).toBeGreaterThan(3)
  })
  it('Cluster: five splinters, nine with More Clusters, that spread out before they burst', () => {
    for (const [path, n] of [[['cluster'], 5], [['cluster', 'clusterMore'], 9]] as const) {
      const w = armed([...path]), a = dummy(w, 0, 0, 14); bang(w); expect(w.special.items.filter((g) => g.on && g.mini).length).toBe(n); const first = lost(a)
      const far: number[] = []; run(w, 2, {}, () => { for (const g of w.special.items) if (g.on) far.push(Math.hypot(g.x, g.z - 14)) }); expect(count(w, 'pop')).toBe(n); expect(Math.max(...far)).toBeGreaterThan(2); expect(lost(a)).toBeGreaterThanOrEqual(first)
    }
  })
  it('Extra Charge: two grenades, each of which comes back', () => {
    const w = armed(['cluster', 'clusterCharge']); run(w, 0.1, { special: true }); run(w, 0.1, { special: true }); run(w, 0.1, { special: true }); expect(count(w, 'throw')).toBe(2)
    expect(w.special.stock).toBe(0); run(w, 8); expect(w.special.stock).toBe(1); run(w, 6); expect(w.special.stock).toBe(2)
  })
  it('Cooldowns count once a skill is over: splinters, acid, the way back of a dash', () => {
    const wait = (path: string[]) => { const w = armed(path); run(w, DT, { special: true }); let over = 0, s = 0; while (w.special.stock < 1 && s < 30) { run(w, DT); s += DT; if (w.special.busy) over = s } return { over, after: s - over } }
    for (const path of [[], ['cluster'], ['sticky', 'acid']]) { const { over, after } = wait(path); expect(after).toBeCloseTo(DEFAULT_TUNING.grenadeCooldown, 1); expect(over).toBeGreaterThan(path[1] ? 5 : 0.5) }
    const d = new World({ ...DEFAULT_TUNING }, { seed: 7, movement: ['farDash', 'farReturn'] }); d.player.teleport(-3, 0.05, 26); run(d, 0.3); run(d, DT, { movement: true })
    run(d, 2.2); expect(d.player.moves.busy).toBe(true); run(d, 1.5); expect(d.player.moves.stock).toBe(0); run(d, 1); expect(d.player.moves.stock).toBe(1)
  })
  it('Boost: a throw at your feet launches you, unhurt and under the roof', () => {
    const w = armed(['cluster', 'clusterBoost']); let top = 0; run(w, 2, { special: true, pitch: -1.5 }, () => { top = Math.max(top, w.player.y) }); expect(top).toBeGreaterThan(3.5); expect(top).toBeLessThan(8); expect(w.player.hp).toBe(100)
    const plain = armed(['cluster']); top = 0; run(plain, 2, { special: true, pitch: -1.5 }, () => { top = Math.max(top, plain.player.y) }); expect(top).toBeLessThan(0.1)
  })
  it('Mark: survivors take 40% more for five seconds, not from the grenade itself', () => {
    const w = armed(['mark']), plain = armed([]), a = dummy(w, 0, 0, 14), b = dummy(plain, 0, 0, 14); bang(w); bang(plain); expect(lost(a)).toBeCloseTo(lost(b), 3)
    const hp = a.hp; a.damage(100, true); expect(hp - a.hp).toBeCloseTo(140); run(w, 5.1); const later = a.hp; a.damage(100); expect(later - a.hp).toBe(100)
  })
  it('Weak Points: another 40% on weak points only', () => {
    const w = armed(['mark', 'markWeak']), a = dummy(w, 0, 0, 14); bang(w); let hp = a.hp; a.damage(100, true); expect(hp - a.hp).toBeCloseTo(196); hp = a.hp; a.damage(100); expect(hp - a.hp).toBeCloseTo(140)
  })
  it('Longer Duration: nine seconds, started over by weak point hits only', () => {
    const w = armed(['mark', 'markLong']), a = dummy(w, 0, 0, 14); bang(w); expect(a.markFor).toBeGreaterThan(8.8); run(w, 5); a.damage(1); expect(a.markFor).toBeLessThan(4.1); a.damage(1, true); expect(a.markFor).toBe(9)
  })
  it('Afterimage: gunners shoot where you were a second ago, and still hit you if you stand still', () => {
    const go = (marked: boolean, strafe: number) => { const w = armed([]), g = put(w, 0, 4); w.player.teleport(-6, 0, 24); if (marked) { g.markFor = 99; g.markGhost = true }
      let aim = NaN; run(w, 6, { right: strafe }, () => { const b = w.fight!.bolts.items.find((q) => q.on); if (b) { aim = b.x + (b.vx * (w.player.z - b.z)) / b.vz - w.player.x; return true } }); run(w, 1.5); return { aim, hp: w.player.hp } }
    expect(go(true, 0).hp).toBeLessThan(100); expect(Math.abs(go(false, 0.5).aim)).toBeLessThan(1); expect(go(true, 0.5).aim).toBeLessThan(-3)
  })
  it('Afterimage: the ghost trails by one second; mortars shell it and stomper rings reach half as far', () => {
    const w = armed([], { health: 1e6 }); run(w, 1.5, { right: 1 }); const x = w.player.x; run(w, 1); expect(w.fight!.ghost.x).toBeCloseTo(x, 0); expect(w.fight!.haunted).toBe(false)
    const m = armed([], { health: 1e6 }), mo = put(m, 0, 4, 1e5, 'mortars'); mo.markFor = 99; mo.markGhost = true; let k = 0
    run(m, 9, {}, (c) => { c.right = Math.floor(k++ / 200) % 2 ? 1 : -1; const s = m.fight!.shells.items.find((i) => i.on); if (!s) return; expect(Math.hypot(s.x - m.fight!.ghost.x, s.z - m.fight!.ghost.z)).toBeLessThan(0.3); return true }); expect(m.fight!.haunted).toBe(true); expect(count(m, 'lob')).toBe(1)
    for (const marked of [false, true]) { const s = armed([], { health: 1e6 }), st = put(s, 0, 16, 1e5, 'stompers'); if (marked) { st.markFor = 99; st.markGhost = true } let far = 0; run(s, 12, {}, () => { for (const r of s.fight!.shocks.items) if (r.on) far = Math.max(far, r.r) }); expect(far).toBeCloseTo(DEFAULT_TUNING.shockRange * (marked ? 0.5 : 1), 0) }
  })
  it.each(TREES.special.flatMap((v) => [[v.id], ...v.next!.map((n) => [v.id, n.id])]).map((p) => [p.join(' ')]))('%s: a long fight works and nobody leaves the room', (path) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6, startWave: 9, grenadeCooldown: 1.5 }, { seed: 6, fight: true, special: path.split(' ') }); let k = 0
    run(w, 25, { fire: true }, (c) => {
      const p = w.player, m = w.fight!.machines.find((x) => x.alive); c.forward = k % 300 < 200 ? 1 : -1; c.right = k % 170 < 85 ? 1 : -1
      if (m) { c.yaw = Math.atan2(p.x - m.x, p.z - m.z); c.pitch = k % 700 < 200 ? -1.3 : Math.atan2(m.centerY - p.y - 1.62, Math.hypot(m.x - p.x, m.z - p.z)) }
      c.special = k % 60 === 0; c.jump = k % 95 === 0; k++
      for (const a of [p, ...w.fight!.machines.filter((x) => x.alive)]) if (!(a.y > -0.1 && a.y < 11 && Math.abs(a.x) < 24 && Math.abs(a.z) < 28)) throw new Error(`outside: ${a.x} ${a.y} ${a.z}`)
    })
    expect(w.stats.kills).toBeGreaterThan(4); expect(count(w, 'explode')).toBeGreaterThan(0)
  }, 30000)
})
