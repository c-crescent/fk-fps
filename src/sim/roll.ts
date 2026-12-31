import type { Tuning } from '../content/tuning'
import { ROLL, UTILITY } from '../content/upgrades'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import type { Physics } from './physics'
import type { Player } from './player'
import type { Foe } from './rifle'
import type { Weapon } from './weapon'

/** What the roll needs from the world around it. */
export interface Floor {
  player: Player; weapon: Weapon; events: EventQueue; physics: Physics
  readonly machines: readonly Machine[]
  /** `touch` is called for every machine in reach, just before it is damaged. */
  blast(x: number, y: number, z: number, radius: number, damage: number, skip: Foe | undefined, touch: (m: Machine) => void): void
  /** Free Reload put rounds into the gun. */
  reloaded(): void
}

/** What Deadeye's Dodge Roll tree does to everything but the player's own movement, which is in Moves. */
export class Roll {
  /** Afterguard: seconds left of taking less damage. */
  guardFor = 0
  private nodes: ReadonlySet<string> = new Set()
  private rolling = false
  /** Thrown back by this roll already. */
  private readonly shoved = new Set<Machine>()

  constructor(private f: Floor) {}

  /** Call whenever this part of the build changes. */
  learn(path: readonly string[]): void { this.nodes = new Set(path); this.clear() }
  /** A new room: a roll cut short by it does not count as finished. */
  clear(): void { this.rolling = false; this.guardFor = 0; this.shoved.clear() }
  private has(id: string): boolean { return this.nodes.has(id) }
  /** Share of incoming damage that gets through. */
  get taken(): number { return this.guardFor > 0 ? ROLL.guard : 1 }

  /** Call right after the player has moved. */
  step(dt: number, t: Tuning): void {
    const { player: p } = this.f
    this.guardFor = Math.max(0, this.guardFor - dt)
    const height = p.moves.landed()
    if (height >= 0) this.slam(height)
    // A roll straight into a wall begins and ends in one step, and still counts
    const began = p.moves.roll && p.moves.used && !p.moves.slamming && height < 0
    if (began) { this.rolling = true; this.shoved.clear(); if (this.has('rollFlash')) this.flash() }
    if (this.rolling) {
      if (this.has('rollShove')) this.shove()
      if (p.dashTimer <= 0) { this.rolling = false; this.done(t) }
    }
    p.moves.lasting = this.guardFor > 0
  }

  private done(t: Tuning): void {
    if (this.has('rollGuard')) this.guardFor = ROLL.guardTime
    if (!this.has('rollReload')) return
    const { weapon: w, events } = this.f
    if (w.reloading > 0 || w.ammo < w.size(t)) this.f.reloaded()
    w.refill(t, events)
  }

  private flash(): void {
    const { player: p, events, machines, physics } = this.f, y = p.y + 1
    events.push('flash', p.x, y, p.z, 0, 1, 0, ROLL.flashReach)
    for (const m of machines) {
      if (!m.alive || Math.hypot(m.x - p.x, m.centerY - y, m.z - p.z) > ROLL.flashReach + m.shape.radius || !physics.sees(p.x, y, p.z, m.x, m.centerY, m.z)) continue
      m.stun(m.shape.halfWidth ? ROLL.flashBig : ROLL.flashSmall)
    }
  }

  /** Small machines only, once each per roll. */
  private shove(): void {
    const { player: p, machines, physics } = this.f
    for (const m of machines) {
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz) || 1
      if (!m.alive || m.shape.halfWidth || this.shoved.has(m) || d > ROLL.shoveReach || Math.abs(m.y - p.y) > 1.8 || !physics.sees(p.x, p.y + 1, p.z, m.x, m.centerY, m.z)) continue
      this.shoved.add(m)
      m.shove((dx / d) * UTILITY.shoveSpeed, (dz / d) * UTILITY.shoveSpeed, UTILITY.shoveTime)
    }
  }

  private slam(height: number): void {
    const { player: p, events } = this.f, fall = Math.min(height, ROLL.slamMost)
    // The x of the direction carries how hard it was, 0 to 1
    events.push('slam', p.x, p.y, p.z, fall / ROLL.slamMost, 1, 0, ROLL.slamRadius)
    this.f.blast(p.x, p.y + 0.3, p.z, ROLL.slamRadius, ROLL.slamDamage + ROLL.slamPerMetre * fall, undefined, (m) => {
      if (this.has('slamLaunch') && !m.shape.halfWidth) m.toss(ROLL.launchUp)
      if (this.has('slamSlow')) m.slow(ROLL.slow, ROLL.slowTime)
    })
  }
}
