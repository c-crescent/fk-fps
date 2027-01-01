import type { EventQueue } from './events'
import type { Aim } from './machine'

/** Something of the Tinker's that fights beside the player and can be destroyed: a turret or a drone. Machines aim at it like at the player, so `y` is where its feet would be. */
export class Summon implements Aim {
  x = 0; y = -90; z = 0; px = 0; py = -90; pz = 0
  vx = 0; vz = 0
  alive = false
  hp = 0; most = 1
  /** 1 right after a hit, fades to 0. */
  flash = 0
  /** Seconds in which the attack that just hit it, such as a charge or a laser, cannot hit it again. */
  spared = 0
  /** Its body: a column this wide, from and to these heights above `y`. */
  radius = 0.45; low = 0; high = 1.35
  /** Out of reach from the floor. */
  flying = false
  constructor(readonly kind: 'turret' | 'drone') {}
  get middle(): number { return this.y + (this.low + this.high) / 2 }
  jump(x: number, y: number, z: number): void { this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z; this.vx = this.vz = 0 }
  mend(amount: number): number { const got = this.alive ? Math.min(amount, this.most - this.hp) : 0; this.hp += got; return got }
}

/** Everything that belongs to the player and can be hit. Each attack of the machines asks here who else stands in it, with the same rules as for the player. */
export class Summons {
  readonly list: Summon[] = []
  /** Set by whoever owns them: one was destroyed. */
  lost: (s: Summon) => void = () => {}
  constructor(private events: EventQueue) {}

  step(dt: number): void { for (const s of this.list) { s.flash = Math.max(0, s.flash - dt * 6); s.spared = Math.max(0, s.spared - dt) } }

  harm(s: Summon, amount: number): void {
    if (!s.alive || amount <= 0) return
    s.hp -= amount; s.flash = 1
    this.events.push('summonHurt', s.x, s.middle, s.z, 0, 0, 0, amount)
    if (s.hp > 0) return
    s.hp = 0; s.alive = false
    this.lost(s)
  }
  /** A blast or ring on the floor: hurts everything within `radius` whose feet are less than `up` above it. */
  circle(x: number, y: number, z: number, radius: number, amount: number, up = 1.6, sees?: (s: Summon) => boolean): void {
    for (const s of this.list) if (s.alive && Math.hypot(s.x - x, s.z - z) < radius && s.y + s.low - y < up && s.y + s.high > y - 1 && (!sees || sees(s))) this.harm(s, amount)
  }
  /** A ring that grew from `from` to `to` in this step, so it passes everything exactly once. */
  ring(x: number, y: number, z: number, from: number, to: number, up: number, amount: number): void {
    for (const s of this.list) { const d = Math.hypot(s.x - x, s.z - z); if (s.alive && d > from && d <= to && s.y + s.low - y < up && s.y - y > -0.6) this.harm(s, amount) }
  }
  /** Everything a fan of fire or a blade passes over; the caller knows its shape. */
  fan(y: number, up: number, amount: number, inside: (s: Summon) => boolean): void {
    for (const s of this.list) if (s.alive && s.y + s.low - y < up && s.y + s.high > y - 1 && inside(s)) this.harm(s, amount)
  }
  /** The first one touched by a small thing at this point. */
  at(x: number, y: number, z: number, wide: number): Summon | null {
    for (const s of this.list) if (s.alive && y > s.y + s.low - wide && y < s.y + s.high + wide && Math.hypot(s.x - x, s.z - z) < s.radius + wide) return s
    return null
  }
  /** Everything in the way of a long body, once per charge. */
  box(x: number, y: number, z: number, yaw: number, wide: number, long: number, tall: number, amount: number): void {
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    for (const s of this.list) {
      if (!s.alive || s.spared > 0 || s.y + s.low > y + tall || s.y + s.high < y) continue
      const dx = s.x - x, dz = s.z - z
      if (Math.abs(dx * cos - dz * sin) < wide + s.radius && Math.abs(dx * sin + dz * cos) < long + s.radius) { s.spared = 1.2; this.harm(s, amount) }
    }
  }
  /** Everything along a line, at most twice a second. */
  beam(r: { x: number; y: number; z: number; dx: number; dy: number; dz: number; length: number }, wide: number, amount: number): void {
    for (const s of this.list) {
      if (!s.alive || s.spared > 0) continue
      const k = Math.max(0, Math.min(r.length, (s.x - r.x) * r.dx + (s.middle - r.y) * r.dy + (s.z - r.z) * r.dz)), y = Math.max(s.y + s.low, Math.min(s.y + s.high, r.y + r.dy * k))
      if (Math.hypot(s.x - r.x - r.dx * k, y - r.y - r.dy * k, s.z - r.z - r.dz * k) < s.radius + wide) { s.spared = 0.5; this.harm(s, amount) }
    }
  }
}
