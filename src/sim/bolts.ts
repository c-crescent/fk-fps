import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'

const POOL = 32, RADIUS = 0.16

export interface Bolt { on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; left: number; passed: boolean }

/** Gunner shots: fast, visible, fly straight. Walls never move, so where each one ends is known when it is fired. */
export class Bolts {
  readonly items: Bolt[] = Array.from({ length: POOL }, () =>
    ({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, left: 0, passed: false }))

  constructor(private physics: Physics) {}

  fire(x: number, y: number, z: number, p: Player, t: Tuning, events: EventQueue): void {
    const b = this.items.find((i) => !i.on)
    if (!b) return
    const dx = p.x - x, dy = p.y + 1.05 - y, dz = p.z - z, l = Math.hypot(dx, dy, dz) || 1, v = t.boltSpeed / l
    b.on = true; b.passed = false
    b.x = b.px = x; b.y = b.py = y; b.z = b.pz = z
    b.vx = dx * v; b.vy = dy * v; b.vz = dz * v
    b.left = this.physics.wallDistance(x, y, z, dx / l, dy / l, dz / l, 80) / t.boltSpeed
    events.push('bolt', x, y, z)
  }

  step(dt: number, p: Player, t: Tuning, events: EventQueue, hurt: (amount: number, x: number, z: number) => void): void {
    for (const b of this.items) {
      if (!b.on) continue
      b.px = b.x; b.py = b.y; b.pz = b.z
      const h = Math.min(dt, b.left)
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h
      b.left -= dt
      // Distance to the player's upright capsule
      const cy = Math.max(p.y + PLAYER.radius, Math.min(p.y + PLAYER.height - PLAYER.radius, b.y))
      const dx = b.x - p.x, dy = b.y - cy, dz = b.z - p.z, d = Math.hypot(dx, dy, dz)
      if (d < PLAYER.radius + RADIUS) {
        b.on = false
        hurt(t.boltDamage, b.x - b.vx, b.z - b.vz)
      } else if (b.left <= 0) {
        b.on = false
        const l = Math.hypot(b.vx, b.vy, b.vz)
        events.push('boltWall', b.x, b.y, b.z, -b.vx / l, -b.vy / l, -b.vz / l)
      } else if (!b.passed && d < 2 && dx * b.vx + dy * b.vy + dz * b.vz > 0) {
        b.passed = true
        events.push('whiz', b.x, b.y, b.z)
      }
    }
  }
}
