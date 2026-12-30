import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'

/** A kit's third slot. Each kit brings its own. */
export interface Special {
  readonly name: string
  /** 0 just used, 1 ready. */
  ready(t: Tuning): number
  step(dt: number, cmd: Command, player: Player, t: Tuning, events: EventQueue, blast: Blast): void
}
export type Blast = (x: number, y: number, z: number, radius: number, damage: number) => void

const GRAVITY = 20, FUSE = 1.1

/** Rifle kit: bounces off the room, goes off on contact with a machine or when the fuse ends. */
export class Grenade implements Special {
  readonly name = 'Grenade'
  readonly live = { on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, fuse: 0 }
  private cooldown = 0

  constructor(private physics: Physics, private machineAt: (collider: number) => Machine | null) {}
  ready(t: Tuning): number { return 1 - Math.min(1, this.cooldown / (t.grenadeCooldown || 1)) }

  step(dt: number, cmd: Command, p: Player, t: Tuning, events: EventQueue, blast: Blast): void {
    const g = this.live, was = this.cooldown
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (was > 0 && this.cooldown === 0) events.push('specialReady')
    if (cmd.special && this.cooldown <= 0 && !g.on) {
      const cp = Math.cos(cmd.pitch), fx = -Math.sin(cmd.yaw) * cp, fy = Math.sin(cmd.pitch), fz = -Math.cos(cmd.yaw) * cp
      g.on = true; g.fuse = FUSE
      g.x = g.px = p.x; g.y = g.py = p.y + PLAYER.eye - 0.1; g.z = g.pz = p.z
      // Keeps your own speed, so it always flies ahead of you even in mid-leap
      g.vx = fx * t.grenadeSpeed + p.vx * 0.6; g.vy = fy * t.grenadeSpeed + 3.2; g.vz = fz * t.grenadeSpeed + p.vz * 0.6
      this.cooldown = t.grenadeCooldown
      events.push('throw')
    }
    if (!g.on) return
    g.px = g.x; g.py = g.y; g.pz = g.z
    g.fuse -= dt; g.vy -= GRAVITY * dt
    let left = dt, boom = g.fuse <= 0
    for (let i = 0; i < 3 && left > 1e-5 && !boom; i++) {
      const v = Math.hypot(g.vx, g.vy, g.vz)
      if (v < 0.01) break
      const hit = this.physics.castPast(g.x, g.y, g.z, g.vx / v, g.vy / v, g.vz / v, v * left + 0.12)
      const go = hit ? Math.max(0, hit.timeOfImpact - 0.12) : v * left
      g.x += (g.vx / v) * go; g.y += (g.vy / v) * go; g.z += (g.vz / v) * go
      left -= go / v
      if (!hit) break
      if (this.machineAt(hit.collider.handle)) { boom = true; break }
      const n = hit.normal, into = g.vx * n.x + g.vy * n.y + g.vz * n.z
      if (into < -3) events.push('bounce', g.x, g.y, g.z)
      // Reflect, losing speed into the surface and a little along it
      g.vx = (g.vx - 1.45 * into * n.x) * 0.82; g.vy = (g.vy - 1.45 * into * n.y) * 0.82; g.vz = (g.vz - 1.45 * into * n.z) * 0.82
    }
    // Also goes off when a machine runs into it
    if (!boom && this.nearMachine(g.x, g.y, g.z)) boom = true
    if (!boom) return
    g.on = false
    events.push('explode', g.x, g.y, g.z, 0, 1, 0, t.grenadeRadius)
    blast(g.x, g.y, g.z, t.grenadeRadius, t.grenadeDamage)
  }

  machines: readonly Machine[] = []
  private nearMachine(x: number, y: number, z: number): boolean {
    for (const m of this.machines) {
      if (m.alive && Math.hypot(m.x - x, m.z - z) < m.shape.radius + 0.2 && y > m.y - 0.1 && y < m.y + m.shape.height + 0.3) return true
    }
    return false
  }
}
