import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { STATS, TRADED, UTILITIES, UTILITY, type Category, type StatId, type UtilityId } from '../src/content/upgrades'
import { Build, statText } from '../src/sim/build'
import { newCommand, type Command } from '../src/sim/command'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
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
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (each?.(c)) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = false }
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
      const t = run(w, 10, {}, () => w.fight!.wave > wave); expect(t).toBeGreaterThan(1.8); expect(t).toBeLessThan(2.3)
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
      for (const a of [p, ...w.fight!.machines.filter((x) => x.alive)]) if (!(a.y > -0.1 && Math.abs(a.x) < 24 && Math.abs(a.z) < 28)) throw new Error(`outside: ${a.x} ${a.y} ${a.z}`)
    })
    expect(w.stats.kills).toBeGreaterThan(5)
  }, 30000)
})
