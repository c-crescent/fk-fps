import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Weapon } from './weapon'

/** Deadeye's special: a second revolver for a few seconds. Both start loaded and fire in turn while you hold the trigger. */
export class Dual {
  /** Seconds left with two guns. */
  active = 0
  private cooldown = 0
  readonly label = 'Dual Wield'

  constructor(private weapon: Weapon, private events: EventQueue) {}

  /** Drains while in use, then fills up again. */
  ready(t: Tuning): number { return this.active > 0 ? Math.min(1, this.active / t.dualTime) : 1 - Math.min(1, this.cooldown / (t.dualCooldown || 1)) }

  step(dt: number, cmd: Command, t: Tuning): void {
    if (this.active > 0) {
      if ((this.active -= dt) <= 0) { this.active = 0; this.cooldown = t.dualCooldown; this.weapon.hands(1, t); this.events.push('dualEnd') }
      return
    }
    if (this.cooldown > 0 && (this.cooldown -= dt) <= 0) { this.cooldown = 0; this.events.push('specialReady') }
    if (cmd.special && this.cooldown <= 0) { this.active = t.dualTime; this.weapon.hands(2, t); this.events.push('dual') }
  }
}
