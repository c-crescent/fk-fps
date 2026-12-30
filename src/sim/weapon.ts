import { RIFLE, UTILITY } from '../content/upgrades'
import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import type { Rng } from './rng'

const RAD = Math.PI / 180

/** Automatic rifle: timing, ammo, spread and recoil. Hit detection lives in World. */
export class Weapon {
  ammo: number
  reloading = 0
  bloom = 0                        // extra spread, degrees
  punchPitch = 0; punchYaw = 0     // view recoil, radians
  prevPunchPitch = 0; prevPunchYaw = 0
  private cooldown = 0
  private wasFiring = false
  /** Timed Reload: a second press inside the zone finishes at once. */
  timed = false
  /** Shots per burst, or 0 for full automatic. */
  burst = 0
  /** Multiplies the fire rate; rounds used per shot. */
  rate = 1; cost = 1
  /** The shot that just left the gun was the last of its burst. */
  lastOfBurst = false
  private left = 0

  constructor(t: Tuning, private rng: Rng) { this.ammo = t.magazine }

  /** Returns true if a shot leaves the gun on this step. */
  step(fire: boolean, reload: boolean, t: Tuning, dt: number, events: EventQueue, endless: boolean): boolean {
    this.prevPunchPitch = this.punchPitch; this.prevPunchYaw = this.punchYaw
    const recover = Math.exp(-t.recoilRecovery * dt)
    this.punchPitch *= recover; this.punchYaw *= recover
    this.bloom *= Math.exp(-t.spreadRecovery * dt)
    // A burst always finishes, even if you let go
    const firing = fire || this.left > 0
    // Carry the remainder while firing, so the average fire rate is exact at any step rate
    this.cooldown = Math.max(firing ? -dt : 0, this.cooldown - dt)

    if (this.reloading > 0) {
      this.reloading -= dt
      const done = 1 - this.reloading / t.reloadTime
      if (this.timed && reload && done >= UTILITY.reloadFrom && done <= UTILITY.reloadTo) this.reloading = 0
      if (this.reloading <= 0) { this.reloading = 0; this.ammo = t.magazine; events.push('reloaded') }
    } else if ((reload && this.ammo < t.magazine) || (this.ammo <= 0 && !fire)) {
      this.left = 0
      this.startReload(t, events)
    }

    let shot = false
    if (firing && this.reloading <= 0 && this.cooldown <= 1e-9) {
      if (this.ammo > 0) {
        shot = true
        if (!endless) this.ammo = Math.max(0, this.ammo - this.cost)
        const every = 1 / (t.fireRate * this.rate)
        if (this.burst) {
          if (this.left <= 0) this.left = this.burst
          this.left = Math.min(this.left - 1, this.ammo)
          this.lastOfBurst = this.left <= 0
          this.cooldown += this.left > 0 ? RIFLE.burstGap : every * this.burst - RIFLE.burstGap * (this.burst - 1)
        } else this.cooldown += every
      } else {
        if (!this.wasFiring) events.push('dry')
        this.startReload(t, events)
      }
    }
    this.wasFiring = fire
    return shot
  }

  private startReload(t: Tuning, events: EventQueue): void {
    this.reloading = t.reloadTime
    events.push('reload', 0, 0, 0, 0, 0, 0, t.reloadTime)
  }

  spreadDegrees(t: Tuning): number { return t.spread + this.bloom }

  /** Called after the shot has been traced, so the first bullet goes exactly where you aimed. */
  kick(t: Tuning): void {
    this.bloom = Math.min(t.spreadMax, this.bloom + t.spreadPerShot)
    this.punchPitch += t.recoilUp * RAD * this.rng.range(0.8, 1.2)
    this.punchYaw += t.recoilSide * RAD * this.rng.range(-1, 1)
  }
}
