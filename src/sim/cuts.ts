import type { Tuning } from '../content/tuning'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Summons } from './summons'

export const CUTS = 6
/** Half its width, and how high your feet have to be to clear it. */
export const CUT = { wide: 1.5, height: 0.8 }
export interface Cut { on: boolean; x: number; y: number; z: number; px: number; pz: number; yaw: number; left: number; hit: boolean }

/** The Swordmaster's flying slashes: wide blades of light that run along the floor until a wall stops them. Jump over, or step aside. */
export class Cuts {
  readonly items: Cut[] = Array.from({ length: CUTS }, () => ({ on: false, x: 0, y: 0, z: 0, px: 0, pz: 0, yaw: 0, left: 0, hit: false }))
  summons: Summons | null = null
  constructor(private physics: Physics) {}

  clear(): void { for (const c of this.items) c.on = false }

  fire(x: number, y: number, z: number, yaw: number): void {
    const c = this.items.find((i) => !i.on)
    if (!c) return
    Object.assign(c, { on: true, x, y, z, px: x, pz: z, yaw, hit: false, left: this.physics.wallDistance(x, y + 0.5, z, Math.sin(yaw), 0, Math.cos(yaw), 60) })
  }

  step(dt: number, p: Player, t: Tuning, hurt: (amount: number, x: number, z: number, shell?: boolean) => void): void {
    for (const c of this.items) {
      if (!c.on) continue
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), go = Math.min(c.left, t.waveSpeed * dt)
      c.px = c.x; c.pz = c.z
      c.x += s * go; c.z += k * go; c.left -= go
      const dx = p.x - c.x, dz = p.z - c.z, along = dx * s + dz * k, side = Math.abs(dx * k - dz * s)
      if (!c.hit && side < CUT.wide + PLAYER.radius * 0.7 && along < PLAYER.radius && along > -go - PLAYER.radius * 0.5 && p.y - c.y < CUT.height && p.y - c.y > -1.5) {
        c.hit = true; hurt(t.waveDamage, c.x - s, c.z - k, true)
      }
      this.summons?.box(c.x, c.y, c.z, c.yaw, CUT.wide, 0.3, CUT.height, t.waveDamage)
      if (c.left <= 0.001) c.on = false
    }
  }
}
