import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import type { Aim, Machine } from './machine'
import type { Physics } from './physics'
import type { Summons } from './summons'
import { PLAYER, type Player } from './player'

const POOL = 32, RADIUS = 0.1

export interface Bolt { on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; left: number; damage: number; passed: boolean; /** Sent back by a Block. */ mine: boolean }

/** Gunner shots: fast, visible, fly straight. Walls never move, so where each one ends is known when it is fired. */
export class Bolts {
  readonly items: Bolt[] = Array.from({ length: POOL }, () =>
    ({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, left: 0, damage: 0, passed: false, mine: false }))
  /** What a returned shot can hit, and what happens then. */
  machines: readonly Machine[] = []
  strike: (m: Machine, x: number, y: number, z: number, vx: number, vz: number) => void = () => {}

  /** The player's turrets and drones, which stop shots with their own bodies. */
  summons: Summons | null = null

  constructor(private physics: Physics) {}
  clear(): void { for (const b of this.items) b.on = false }

  fire(x: number, y: number, z: number, p: Aim, t: Tuning, events: EventQueue, damage = t.boltDamage, speed = t.boltSpeed): void {
    const b = this.items.find((i) => !i.on)
    if (!b) return
    const dx = p.x - x, dy = p.y + 1.05 - y, dz = p.z - z, l = Math.hypot(dx, dy, dz) || 1, v = speed / l
    b.on = true; b.damage = damage; b.passed = b.mine = false
    b.x = b.px = x; b.y = b.py = y; b.z = b.pz = z
    b.vx = dx * v; b.vy = dy * v; b.vz = dz * v
    b.left = this.physics.wallDistance(x, y, z, dx / l, dy / l, dz / l, 80) / speed
    events.push('bolt', x, y, z)
  }

  /** Sends shots that are close and in front of you back where they came from. */
  deflect(p: Player, yaw: number, reach: number): boolean {
    let any = false
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
    for (const b of this.items) {
      if (!b.on || b.mine) continue
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz), l = Math.hypot(b.vx, b.vy, b.vz)
      if (d > reach || Math.abs(b.y - p.y - 1) > 2 || dx * fx + dz * fz < 0.2 * d || dx * b.vx + dz * b.vz > 0) continue
      b.vx *= -1.4; b.vy *= -1.4; b.vz *= -1.4; b.mine = b.passed = any = true
      b.left = this.physics.wallDistance(b.x, b.y, b.z, b.vx / l / 1.4, b.vy / l / 1.4, b.vz / l / 1.4, 80) / (l * 1.4)
    }
    return any
  }

  step(dt: number, p: Player, events: EventQueue, hurt: (amount: number, x: number, z: number) => void): void {
    // An illusion stops shots like you would
    const lure = p.lure.left > 0 && !p.lure.all ? p.lure : null
    for (const b of this.items) {
      if (!b.on) continue
      b.px = b.x; b.py = b.y; b.pz = b.z
      const h = Math.min(dt, b.left)
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h
      b.left -= dt
      const struck = b.mine ? this.machines.find((m) => m.alive && Math.hypot(m.x - b.x, m.z - b.z) < m.shape.radius + 0.25 && b.y > m.y - 0.1 && b.y < m.y + m.shape.height + 0.3) : undefined
      if (struck) { b.on = false; this.strike(struck, b.x, b.y, b.z, b.vx, b.vz); continue }
      const own = b.mine ? null : this.summons?.at(b.x, b.y, b.z, RADIUS)
      if (own) {
        b.on = false; this.summons!.harm(own, b.damage)
        const l = Math.hypot(b.vx, b.vy, b.vz)
        events.push('boltWall', b.x, b.y, b.z, -b.vx / l, -b.vy / l, -b.vz / l)
        continue
      }
      // Distance to the player's upright capsule
      const cy = Math.max(p.y + PLAYER.radius, Math.min(p.y + PLAYER.height - PLAYER.radius, b.y))
      const dx = b.x - p.x, dy = b.y - cy, dz = b.z - p.z, d = Math.hypot(dx, dy, dz)
      if (!b.mine && d < PLAYER.radius + RADIUS) {
        b.on = false
        hurt(b.damage, b.x - b.vx, b.z - b.vz)
      } else if (b.left <= 0 || (lure && !b.mine && b.y > lure.y && b.y < lure.y + PLAYER.height && Math.hypot(b.x - lure.x, b.z - lure.z) < PLAYER.radius + RADIUS)) {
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
