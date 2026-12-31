import type { Tuning } from '../content/tuning'
import type { Player } from './player'
import type { Summons } from './summons'

/** How high the ring stands. Feet above this are safe; a normal jump clears it with room to spare. */
export const SHOCK_HEIGHT = 0.55
const HALF_WIDTH = 0.45

export interface Shock { on: boolean; x: number; y: number; z: number; r: number; pr: number; hit: boolean; range: number }

/** Rings that race outwards along the floor. Cover does not stop them; jumping or higher ground does. */
export class Shocks {
  readonly items: Shock[] = Array.from({ length: 4 }, () => ({ on: false, x: 0, y: 0, z: 0, r: 0, pr: 0, hit: false, range: 1 }))

  summons: Summons | null = null

  clear(): void { for (const s of this.items) s.on = false }
  fire(x: number, y: number, z: number, range: number): void {
    const s = this.items.find((i) => !i.on)
    if (s) Object.assign(s, { on: true, x, y, z, r: 0.6, pr: 0.6, hit: false, range })
  }

  step(dt: number, p: Player, t: Tuning, hurt: (amount: number, x: number, z: number) => void): void {
    for (const s of this.items) {
      if (!s.on) continue
      s.pr = s.r
      s.r += t.shockSpeed * dt
      const d = Math.hypot(p.x - s.x, p.z - s.z), up = p.y - s.y
      if (!s.hit && Math.abs(d - s.r) < HALF_WIDTH && up < SHOCK_HEIGHT && up > -0.6) { s.hit = true; hurt(t.shockDamage, s.x, s.z) }
      this.summons?.ring(s.x, s.y, s.z, s.pr, s.r, SHOCK_HEIGHT, t.shockDamage)
      if (s.r > s.range) s.on = false
    }
  }
}
