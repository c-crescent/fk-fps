import type { EventQueue } from './events'
import type { Machine } from './machine'
import type { Physics } from './physics'

const TICK = 0.25

/** Burning machines: damage over time that can pass from one to another. Shared by Deadeye's Adaptive Bullets and the Tinker. */
export class Fire {
  constructor(private f: { readonly machines: readonly Machine[]; physics: Physics; events: EventQueue; /** Damage over time: no hit sparks. */ burn(m: Machine, amount: number): void }) {}

  /** Adds to a fire that is already burning, so no hit is wasted; with `renew` it only starts the fire over, for weapons that touch many times a second. */
  ignite(m: Machine, damage: number, time: number, spreads: boolean, renew = false): void {
    if (m.fireFor <= 0) { m.fireLeft = 0; m.fireTick = TICK; m.fireSpreads = false }
    m.fireLeft = renew ? Math.max(m.fireLeft, damage) : m.fireLeft + damage; m.fireFor = time; m.fireSpreads ||= spreads
    m.fireSource = Math.max(m.fireSpreads ? m.fireSource : 0, damage)
  }
  step(dt: number): void {
    for (const m of this.f.machines) {
      if (!m.alive || m.fireFor <= 0) continue
      if ((m.fireTick -= dt) > 0) continue
      m.fireTick += TICK
      const part = Math.min(1, TICK / m.fireFor) * m.fireLeft
      m.fireLeft -= part
      this.f.burn(m, part)
      m.fireFor = Math.max(0, m.fireFor - TICK)
    }
  }
  /** Fire that was passed on is not passed on again. `fresh`: only to machines that are not burning. */
  spread(m: Machine, reach: number, time: number, fresh = false): void {
    let any = false
    for (const o of this.f.machines) {
      if (o === m || !o.alive || (fresh && o.fireFor > 0)) continue
      const at = o.nearest(m.x, m.z), from = m.nearest(at.x, at.z)
      if (Math.hypot(at.x - from.x, at.z - from.z) > reach || !this.f.physics.sees(from.x, m.centerY, from.z, at.x, o.centerY, at.z)) continue
      this.ignite(o, m.fireSource, time, false); any = true
    }
    if (any) this.f.events.push('spread', m.x, m.centerY, m.z, 0, 1, 0, reach)
  }
}
