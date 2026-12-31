import { THREAT } from '../content/machines'
import { REAP } from '../content/reaver'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import type { Physics } from './physics'
import type { Player } from './player'

export interface Reaping {
  player: Player; events: EventQueue; physics: Physics
  readonly machines: readonly Machine[]
  blast(x: number, y: number, z: number, radius: number, damage: number): void
  /** Damage over time: no hit sparks. */
  burn(m: Machine, amount: number): void
}

/** Reaver's special: for a few seconds you take less damage and heal from the damage you do. */
export class Reap {
  /** Seconds left. */
  active = 0
  get label(): string { return this.releasable ? 'Q: Release' : 'Reap' }
  /** Extra health that Overfill gave; part of the player's `over`. */
  extra = 0
  private extraFor = 0
  private cooldown = 0
  /** Seconds since it began. */
  private spent = 0
  /** Health earned by damage, handed out at a limited rate. */
  private owed = 0
  /** Payback: damage it stopped. */
  private stopped = 0
  /** Bloodlust: extra fire rate and reload speed, as a fraction. */
  rush = 0
  private tick = 0
  private nodes: ReadonlySet<string> = new Set()

  constructor(private f: Reaping) {}

  /** Call whenever this part of the build changes. */
  learn(path: readonly string[]): void { this.nodes = new Set(path) }
  private has(id: string): boolean { return this.nodes.has(id) }
  /** Drains while in use, then fills up again. */
  ready(t: Tuning): number { return this.active > 0 ? Math.min(1, this.active / t.reapTime) : 1 - Math.min(1, this.cooldown / (t.reapCooldown || 1)) }
  /** Release: Q spends the extra health right now, instead of starting Reap. */
  get releasable(): boolean { return this.has('overBlast') && this.extra >= 1 && (this.active > 0 || this.cooldown > 0) }
  /** Reach of Drain Field while it works, or 0. */
  get draining(): number { return this.active > 0 && this.has('harvestDrain') ? REAP.drainReach : 0 }
  /** Multiplies all damage the player does. */
  get power(): number { return this.has('overPower') && this.extra > 0 && this.f.player.over > 0 ? REAP.surge : 1 }

  step(dt: number, cmd: Command, t: Tuning): void {
    const { player: p, events } = this.f
    // Release first, so the press that starts a new Reap is never the one that spends the last one's health
    if (cmd.special && this.releasable) this.release()
    else if (cmd.special && this.active <= 0 && this.cooldown <= 0) {
      this.active = t.reapTime; this.spent = this.owed = this.stopped = this.rush = this.tick = 0
      events.push('reap', p.x, p.y + 1, p.z)
    }
    if (this.active > 0) {
      this.spent += dt
      const give = Math.min(this.owed, REAP.healRate * dt)
      this.owed -= give; this.heal(give, t)
      if (this.has('harvestDrain') && (this.tick -= dt) <= 0) this.drain()
      if (this.has('ironRun')) this.barge()
      if ((this.active -= dt) <= 0) this.end(t)
    } else {
      if (this.cooldown > 0 && (this.cooldown -= dt) <= 0) { this.cooldown = 0; events.push('specialReady') }
      if (this.extraFor > 0 && !this.has('overKeep') && (this.extraFor -= dt) <= 0) { p.over = Math.max(0, p.over - this.extra); this.extra = 0 }
    }
    p.stride = this.active > 0 && this.has('ironRun') ? REAP.run : 1
    p.sturdy = this.active > 0 && this.has('ironHide')
  }
  private end(t: Tuning): void {
    const { player: p, events } = this.f, back = this.has('ironPay') ? Math.min(REAP.paybackMost, this.stopped * REAP.payback) : 0
    this.active = this.owed = this.stopped = this.rush = 0; this.cooldown = t.reapCooldown; this.extraFor = REAP.extraTime
    events.push('reapEnd')
    if (back > 0) { events.push('explode', p.x, p.y + 1, p.z, 0, 1, 0, REAP.paybackRadius); this.f.blast(p.x, p.y + 1, p.z, REAP.paybackRadius, back) }
  }

  // --- Health ---

  /** Health back from anywhere. While Reap lasts, Overfill keeps what does not fit. */
  heal(amount: number, t: Tuning): void {
    const p = this.f.player, fits = Math.min(amount, Math.max(0, t.health - p.hp))
    p.hp += fits
    if (this.active <= 0 || !this.has('overfill') || amount <= fits) return
    this.extra = Math.min(REAP.extra, this.extra + amount - fits); p.over = Math.max(p.over, this.extra)
  }
  /** The player did this much damage; overkill does not count. */
  drink(amount: number, t: Tuning): void { if (this.active > 0) this.owed += amount * t.reapSteal }
  /** What is left of a hit on the player. */
  soften(amount: number, t: Tuning): number {
    if (this.active <= 0) return amount
    const off = amount * (this.has('ironHide') ? REAP.hide : t.reapResist)
    this.stopped += off
    return amount - off
  }
  /** After a hit: extra health that is gone was Overfill's too. */
  hit(): void { this.extra = Math.min(this.extra, this.f.player.over) }
  /** Second Wind: true if it saved the player. */
  save(t: Tuning): boolean {
    if (this.active <= 0 || !this.has('ironWind')) return false
    this.end(t)
    return true
  }
  private release(): void {
    const { player: p, events } = this.f, damage = this.extra * REAP.release
    p.over = Math.max(0, p.over - this.extra); this.extra = 0
    events.push('explode', p.x, p.y + 1, p.z, 0, 1, 0, REAP.releaseRadius)
    this.f.blast(p.x, p.y + 1, p.z, REAP.releaseRadius, damage)
  }

  // --- Machines ---

  died(m: Machine): void {
    const points = THREAT[m.kind]
    if (this.active > 0) {
      if (this.has('harvest')) this.active = Math.max(this.active, Math.min(this.active + points * REAP.perPoint, REAP.most - this.spent))
      if (this.has('harvestRush')) this.rush = Math.min(REAP.rushMost, this.rush + REAP.rush)
    } else if (this.has('harvestEarly') && this.cooldown > 0) this.cooldown = Math.max(1e-6, this.cooldown - points * REAP.early)
  }
  private near(m: Machine, reach: number): boolean {
    const p = this.f.player, at = m.nearest(p.x, p.z)
    return m.alive && Math.hypot(at.x - p.x, m.centerY - p.y - 1, at.z - p.z) < reach + m.shape.radius && this.f.physics.sees(p.x, p.y + 1, p.z, at.x, m.centerY, at.z)
  }
  private drain(): void {
    this.tick += REAP.drainTick
    for (const m of this.f.machines) if (this.near(m, REAP.drainReach)) this.f.burn(m, REAP.drain * REAP.drainTick)
  }
  private barge(): void {
    const p = this.f.player
    if (Math.hypot(p.vx, p.vz) < 3) return
    for (const m of this.f.machines) {
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz) || 1
      if (m.alive && m.shape.radius <= 0.7 && d < REAP.shoveReach && Math.abs(m.y - p.y) < 1.8 && dx * p.vx + dz * p.vz > 0) m.shove((dx / d) * REAP.shoveSpeed, (dz / d) * REAP.shoveSpeed, REAP.shoveTime)
    }
  }
}
