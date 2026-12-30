import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import { DT, type Physics } from './physics'
import type { Aim } from './machine'
import type { Player } from './player'

export interface Shell {
  on: boolean
  /** Where it lands, and the slope of the floor there. */
  x: number; y: number; z: number; slopeX: number; slopeZ: number
  /** Where it was fired. */
  sx: number; sy: number; sz: number
  t: number; time: number; radius: number; whistled: boolean
}
/** Feet higher than this above the mark are safe, so a leap over the blast works. */
const BLAST_HEIGHT = 1.6
const EDGE = 0.8

/** Mortar shells. The marked circle is the whole truth: inside when it fills up hurts, outside never does. */
export class Shells {
  readonly items: Shell[] = Array.from({ length: 8 }, () => ({ on: false, x: 0, y: 0, z: 0, slopeX: 0, slopeZ: 0, sx: 0, sy: 0, sz: 0, t: 0, time: 1, radius: 1, whistled: false }))
  constructor(private physics: Physics) {}
  clear(): void { for (const s of this.items) s.on = false }

  private floor(x: number, from: number, z: number): number { return from - this.physics.wallDistance(x, from, z, 0, -1, 0, 14) }

  /** `lead` aims ahead of a moving player: 0 is where they are, 1 where they would be when it lands. */
  fire(sx: number, sy: number, sz: number, p: Aim, lead: number, t: Tuning): void {
    const s = this.items.find((i) => !i.on)
    if (!s) return
    const v = Math.hypot(p.vx, p.vz), k = (lead * t.shellTime * Math.min(v, t.runSpeed)) / (v || 1)
    const mx = this.physics.walls.x - EDGE, mz = this.physics.walls.z - EDGE, from = p.y + 1
    let x = Math.max(-mx, Math.min(mx, p.x + p.vx * k)), z = Math.max(-mz, Math.min(mz, p.z + p.vz * k)), y = this.floor(x, from, z)
    // Ahead is inside something solid: aim at the player instead
    if (y > from - 0.05) { x = p.x; z = p.z; y = this.floor(x, from, z) }
    // Over a pit there is no floor to mark: land on its nearest edge
    const pit = this.physics.pits.find((q) => y < -1 && Math.abs(x - q.x) <= q.w / 2 && Math.abs(z - q.z) <= q.d / 2)
    if (pit) {
      const ex = pit.w / 2 + 0.8 - Math.abs(x - pit.x), ez = pit.d / 2 + 0.8 - Math.abs(z - pit.z)
      if (ex < ez) x += ex * (x < pit.x ? -1 : 1); else z += ez * (z < pit.z ? -1 : 1)
      y = this.floor(x, 1, z)
    }
    const slope = this.physics.slopeAt(x, y, z)
    Object.assign(s, { on: true, x, y, z, slopeX: slope.x, slopeZ: slope.z, sx, sy, sz, t: 0, time: t.shellTime, radius: t.shellRadius, whistled: false })
  }

  step(p: Player, t: Tuning, events: EventQueue, hurt: (amount: number, x: number, z: number) => void): void {
    for (const s of this.items) {
      if (!s.on) continue
      s.t += DT
      if (!s.whistled && s.time - s.t < 0.75) { s.whistled = true; events.push('whistle', s.x, s.y + 2, s.z) }
      if (s.t < s.time) continue
      s.on = false
      events.push('shellLand', s.x, s.y + 0.1, s.z, 0, 1, 0, s.radius)
      const up = p.y - (s.y + (p.x - s.x) * s.slopeX + (p.z - s.z) * s.slopeZ)
      if (Math.hypot(p.x - s.x, p.z - s.z) < s.radius && up < BLAST_HEIGHT && up > -1) hurt(t.shellDamage, s.x, s.z)
    }
  }
}
