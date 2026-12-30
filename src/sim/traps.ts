import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import type { Physics } from './physics'
import type { Player } from './player'

/** Most of them at once. */
export const TRAPS = 6
/** How fast someone caught in the air is pulled to the floor. */
export const PULL_DOWN = 34
/** After a stun, how long no other trap can catch you. */
const GRACE = 1.4

export interface Trap { on: boolean; x: number; z: number; px: number; pz: number; /** Seconds since it was planted. */ time: number }

/** Shock traps the Adder leaves behind: they arm, creep towards the player, and run out. The field reaches up to the roof, so jumping over one does not help. */
export class Traps {
  readonly items: Trap[] = Array.from({ length: TRAPS }, () => ({ on: false, x: 0, z: 0, px: 0, pz: 0, time: 0 }))
  private grace = 0
  constructor(private physics: Physics) {}

  clear(): void { for (const i of this.items) i.on = false; this.grace = 0 }

  plant(x: number, z: number, t: Tuning, events: EventQueue): void {
    const i = this.items.find((o) => !o.on)
    if (!i) return
    Object.assign(i, { on: true, x, z, px: x, pz: z, time: 0 })
    events.push('plant', x, 0.2, z, 0, 0, 0, t.trapArm)
  }

  /** `zap` hurts and stuns the player, and says whether it could. */
  step(dt: number, p: Player, t: Tuning, events: EventQueue, zap: (x: number, z: number) => boolean): void {
    const { walls, towers } = this.physics
    if (p.stunFor <= 0) this.grace = Math.max(0, this.grace - dt)
    for (const i of this.items) {
      if (!i.on) continue
      i.px = i.x; i.pz = i.z
      const before = i.time; i.time += dt
      if (i.time < t.trapArm) continue
      if (before < t.trapArm) events.push('trapOn', i.x, 0.5, i.z)
      if (i.time >= t.trapArm + t.trapLife) { i.on = false; continue }
      const dx = p.x - i.x, dz = p.z - i.z, d = Math.hypot(dx, dz) || 0.001, go = Math.min(d, t.trapSpeed * dt)
      i.x += (dx / d) * go; i.z += (dz / d) * go
      // They keep apart, or a few would end up as one
      for (const o of this.items) if (o !== i && o.on) {
        const ox = i.x - o.x, oz = i.z - o.z, l = Math.hypot(ox, oz) || 0.001, room = t.trapRadius * 2.4
        if (l < room) { const push = Math.min(room - l, t.trapSpeed * dt); i.x += (ox / l) * push; i.z += (oz / l) * push }
      }
      const edge = t.trapRadius * 0.8
      for (const b of towers) {
        const ex = i.x - Math.max(b.x - b.hx, Math.min(b.x + b.hx, i.x)), ez = i.z - Math.max(b.z - b.hz, Math.min(b.z + b.hz, i.z)), l = Math.hypot(ex, ez)
        if (l < edge && l > 0.001) { i.x += (ex / l) * (edge - l); i.z += (ez / l) * (edge - l) }
      }
      i.x = Math.max(-walls.x + edge, Math.min(walls.x - edge, i.x)); i.z = Math.max(-walls.z + edge, Math.min(walls.z - edge, i.z))
      // However high above it
      if (this.grace <= 0 && Math.hypot(p.x - i.x, p.z - i.z) < t.trapRadius && zap(i.x, i.z)) { i.on = false; this.grace = GRACE }
    }
  }
}
