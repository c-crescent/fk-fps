import type { Tuning } from '../content/tuning'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Summons } from './summons'

export const CUTS = 6
/** Half its width, half its height, and how far its tips trail behind the middle. */
export const CUT = { wide: 2.8, tall: 1, bow: 1.5 }
/** `dx, dy, dz` is where it flies, in any direction. `ox, oy, oz` is where it was sent from. */
export interface Cut { on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; dx: number; dy: number; dz: number; ox: number; oy: number; oz: number; left: number; hit: boolean }

/** The Swordmaster's wave slashes: big blades of light that fly straight to where they were aimed, up into the air too, until a wall stops them. Step aside, or get behind a pillar. */
export class Cuts {
  readonly items: Cut[] = Array.from({ length: CUTS }, () => ({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, dx: 0, dy: 0, dz: 1, ox: 0, oy: 0, oz: 0, left: 0, hit: false }))
  summons: Summons | null = null
  constructor(private physics: Physics) {}

  clear(): void { for (const c of this.items) c.on = false }

  /** The direction has length 1. */
  fire(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const c = this.items.find((i) => !i.on)
    if (!c) return
    Object.assign(c, { on: true, x, y, z, px: x, py: y, pz: z, dx, dy, dz, ox: x, oy: y, oz: z, hit: false, left: this.physics.wallDistance(x, y, z, dx, dy, dz, 70) })
  }

  /** Whether it passed an upright body in the last `go` metres, with nothing solid between that and where it was sent from. */
  private passes(c: Cut, go: number, x: number, z: number, low: number, high: number, radius: number): boolean {
    const flat = Math.hypot(c.dx, c.dz) || 1e-6, rx = c.dz / flat, rz = -c.dx / flat
    const y = Math.max(low, Math.min(high, c.y)), ex = x - c.x, ey = y - c.y, ez = z - c.z
    const side = ex * rx + ez * rz, off = side / CUT.wide
    if (Math.abs(side) > CUT.wide + radius * 0.7) return false
    const along = ex * c.dx + ey * c.dy + ez * c.dz + CUT.bow * off * off, up = ey * flat - (ex * c.dx + ez * c.dz) / flat * c.dy
    return along < radius && along > -go - radius * 0.5 && Math.abs(up) < CUT.tall * Math.sqrt(Math.max(0, 1 - off * off)) + radius * 0.5 && this.physics.sees(c.ox, c.oy, c.oz, x, y, z)
  }

  step(dt: number, p: Player, t: Tuning, hurt: (amount: number, x: number, z: number, shell?: boolean) => void): void {
    for (const c of this.items) {
      if (!c.on) continue
      const go = Math.min(c.left, t.waveSpeed * dt)
      c.px = c.x; c.py = c.y; c.pz = c.z
      c.x += c.dx * go; c.y += c.dy * go; c.z += c.dz * go; c.left -= go
      if (!c.hit && this.passes(c, go, p.x, p.z, p.y + 0.3, p.y + PLAYER.height - 0.3, PLAYER.radius)) { c.hit = true; hurt(t.waveDamage, c.x - c.dx, c.z - c.dz, true) }
      for (const s of this.summons?.list ?? []) if (s.alive && s.spared <= 0 && this.passes(c, go, s.x, s.z, s.y + s.low, s.y + s.high, s.radius)) { s.spared = 1.2; this.summons!.harm(s, t.waveDamage) }
      if (c.left <= 0.001) c.on = false
    }
  }
}
