import type { Tuning } from '../content/tuning'
import { DUAL } from '../content/upgrades'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import type { Physics } from './physics'
import type { Foe, Hit } from './rifle'
import type { Rng } from './rng'
import { TARGET } from './targets'
import type { Weapon } from './weapon'

/** What dual wielding needs from the world around it. */
export interface Stage {
  weapon: Weapon; events: EventQueue; rng: Rng; physics: Physics
  readonly machines: readonly Machine[]
  blast(x: number, y: number, z: number, radius: number, damage: number, skip?: Foe): void
  /** Damage over time: no hit sparks. */
  burn(m: Machine, amount: number): void
}
/** What a bullet is made of with Adaptive Bullets. */
export const FIRE = 0, FROST = 1, SHOCK = 2
const FIRE_TICK = 0.25

const most = (f: Foe): number => ('kind' in f ? f.maxHp : TARGET.hp)
const middle = (f: Foe): number => ('kind' in f ? f.centerY : f.y + 0.9)
const boss = (f: Foe): boolean => 'boss' in f && f.boss === true

/** Deadeye's special: a second revolver for a few seconds. Both start loaded and fire in turn while you hold the trigger. Its tree changes what the bullets do meanwhile. */
export class Dual {
  /** Seconds left with two guns. */
  active = 0
  private cooldown = 0
  readonly label = 'Dual Wield'
  private nodes: ReadonlySet<string> = new Set()
  /** How far the guns are raised to your eyes, 0 to 1, now and one step ago. */
  aim = 0; prevAim = 0
  private raised = false
  /** Set by the Sniper: looking through its scope counts as aiming. */
  scoped = false
  /** Q was pressed again, which fans the guns while the right mouse button aims. */
  again = false
  /** Executioner: kills since the last reload, and the extra fire rate as a fraction. */
  kills = 0; fury = 0
  private last: Foe | null = null
  /** Of the bullet in the air: its element, or -1, and whether it is a critical hit. */
  element = -1
  private critical = false

  constructor(private f: Stage) {}

  /** Call whenever this part of the build changes. */
  learn(path: readonly string[]): void { this.nodes = new Set(path) }
  private has(id: string): boolean { return this.nodes.has(id) }

  /** The right mouse button aims down the sights right now. The Sniper has its scope for that. */
  get sights(): boolean { return this.active > 0 && this.has('ads') && !this.f.weapon.solo }
  get aiming(): boolean { return this.active > 0 && this.has('ads') && (this.f.weapon.solo ? this.scoped : this.aim > 0.5) }
  get pierces(): boolean { return this.aiming && this.has('adsPierce') }
  /** How much of the damage lost over distance is still lost. */
  get loss(): number { return this.aiming ? DUAL.adsLoss : 1 }

  /** Drains while in use, then fills up again. */
  ready(t: Tuning): number { return this.active > 0 ? Math.min(1, this.active / t.dualTime) : 1 - Math.min(1, this.cooldown / (t.dualCooldown || 1)) }

  step(dt: number, cmd: Command, t: Tuning): void {
    const { weapon, events } = this.f
    this.smoulder(dt)
    this.again = this.active > 0 && cmd.special
    if (this.active > 0) {
      if ((this.active -= dt) <= 0) { this.active = 0; this.cooldown = t.dualCooldown; this.calm(); weapon.hands(1, t); events.push('dualEnd') }
    } else {
      if (this.cooldown > 0 && (this.cooldown -= dt) <= 0) { this.cooldown = 0; events.push('specialReady') }
      if (cmd.special && this.cooldown <= 0) { this.active = t.dualTime; weapon.hands(2, t); events.push('dual') }
    }
    if (weapon.reloading > 0) this.kills = 0
    this.look(dt, cmd)
  }
  private calm(): void { this.kills = this.fury = 0; this.last = null; this.again = false; this.f.weapon.fury = 1 }

  // --- Aiming ---

  private look(dt: number, cmd: Command): void {
    const was = this.raised
    this.raised = this.sights && (cmd.holdAim ? cmd.altHeld : cmd.alt ? !was : was)
    if (this.raised && !was) this.f.events.push('scope')
    this.prevAim = this.aim
    this.aim = Math.max(0, Math.min(1, this.aim + (this.raised ? dt : -dt) / DUAL.adsTime))
  }

  // --- Bullets ---

  /** Decides what the next bullet is. Call once for each. */
  load(): void {
    this.element = -1; this.critical = false
    if (this.active <= 0) return
    const { rng } = this.f
    if (this.has('adsCrit')) this.critical = rng.next() < DUAL.critChance
    if (!this.has('adaptive')) return
    const more = this.has('adaptFire') ? FIRE : this.has('adaptFrost') ? FROST : this.has('adaptShock') ? SHOCK : -1
    this.element = more >= 0 && rng.next() < DUAL.extraChance ? more : Math.floor(rng.next() * 3)
  }
  /** What a hit does in the end. */
  sharpen(foe: Foe, amount: number, h: Hit): number {
    if (this.active <= 0) return amount
    const { events } = this.f
    if (this.critical) { amount *= DUAL.critDamage; events.push('crit', h.x, h.y, h.z, h.nx, h.ny, h.nz) }
    if (!this.has('executioner')) return amount
    if (foe.hp < most(foe) * 0.5) amount *= DUAL.hurtDamage
    if (this.has('execRage')) amount *= 1 + DUAL.rage * Math.min(this.kills, DUAL.rageMost)
    const left = foe.hp - amount
    if (this.has('execFinish') && left > 0 && left <= most(foe) * (boss(foe) ? DUAL.finishBoss : DUAL.finish)) {
      events.push('execute', foe.x, middle(foe), foe.z)
      return foe.hp + 1
    }
    return amount
  }
  /** After a hit. `shocked` tells whether it already was before this bullet; `damage` is that of a plain shot. */
  landed(foe: Foe, damage: number, h: Hit, shocked: boolean): void {
    if (this.active <= 0) return
    if (this.has('execHaste') && foe.alive) {
      // Turning to another machine while the last one still stands starts over
      if (foe === this.last) this.hurry(DUAL.hasteHit); else if (this.last?.alive) this.hurry(-this.fury)
      this.last = foe
    }
    if (!('kind' in foe)) return
    if (foe.alive) {
      if (this.element === FIRE) this.ignite(foe, damage * DUAL.fireDamage, this.has('adaptFire'))
      if (this.element === FROST) {
        foe.chill = this.has('adaptFrost') ? Math.min(DUAL.frostMost, foe.chill + 1) : 1
        foe.slowFor = DUAL.frostTime; foe.slowTo = DUAL.frost - DUAL.frostMore * (foe.chill - 1)
      }
      if (this.element === SHOCK) foe.shockFor = DUAL.shockTime
    }
    if (shocked && this.has('adaptShock') && this.f.rng.next() < DUAL.arcChance) this.boom(h.x + h.nx * 0.1, h.y + h.ny * 0.1, h.z + h.nz * 0.1, DUAL.arcRadius, damage * DUAL.arcDamage)
  }
  private hurry(by: number): void { this.fury = Math.min(DUAL.hasteMost, this.fury + by); this.f.weapon.fury = 1 + this.fury }
  private boom(x: number, y: number, z: number, radius: number, damage: number): void {
    this.f.events.push('pop', x, y, z, 0, 1, 0, radius)
    this.f.blast(x, y, z, radius, damage)
  }

  /** Everything that happens when something is destroyed, whatever did it. */
  died(foe: Foe): void {
    if ('kind' in foe && foe.fireFor > 0 && foe.fireSpreads) this.spread(foe)
    if (this.active <= 0) return
    if (this.has('execRage')) this.kills++
    if (this.has('execHaste')) this.hurry(DUAL.hasteKill)
    if (this.aiming && this.has('adsBlast')) this.boom(foe.x, middle(foe), foe.z, DUAL.corpseRadius, most(foe) * DUAL.corpseDamage)
  }

  // --- Fire ---

  /** Adds to a fire that is already burning, so no hit is wasted. */
  private ignite(m: Machine, damage: number, spreads: boolean): void {
    if (m.fireFor <= 0) { m.fireLeft = 0; m.fireTick = FIRE_TICK; m.fireSpreads = false }
    m.fireLeft += damage; m.fireFor = DUAL.fireTime; m.fireSpreads ||= spreads
    m.fireSource = Math.max(m.fireSpreads ? m.fireSource : 0, damage)
  }
  private smoulder(dt: number): void {
    for (const m of this.f.machines) {
      if (!m.alive || m.fireFor <= 0) continue
      if ((m.fireTick -= dt) > 0) continue
      m.fireTick += FIRE_TICK
      const part = Math.min(1, FIRE_TICK / m.fireFor) * m.fireLeft
      m.fireLeft -= part
      this.f.burn(m, part)
      m.fireFor = Math.max(0, m.fireFor - FIRE_TICK)
    }
  }
  /** Fire that was passed on is not passed on again. */
  private spread(m: Machine): void {
    let any = false
    for (const o of this.f.machines) {
      if (o === m || !o.alive) continue
      const at = o.nearest(m.x, m.z), from = m.nearest(at.x, at.z)
      if (Math.hypot(at.x - from.x, at.z - from.z) > DUAL.spreadReach || !this.f.physics.sees(from.x, m.centerY, from.z, at.x, o.centerY, at.z)) continue
      this.ignite(o, m.fireSource, false); any = true
    }
    if (any) this.f.events.push('spread', m.x, m.centerY, m.z, 0, 1, 0, DUAL.spreadReach)
  }
}
