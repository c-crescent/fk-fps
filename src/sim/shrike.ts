import type { Tuning } from '../content/tuning'
import { Machine, type Aim, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import type { Rng } from './rng'

/** Its glowing head is the weak point, and points at you when it dives. */
export const BEAK = { up: 0.36, forward: 0.42, radius: 0.22 }
const SHAPE: Shape = { radius: 0.34, height: 0.7, headY: BEAK.up, headRadius: BEAK.radius, headForward: BEAK.forward }
/** Flight height; each bird keeps its own a little above this. */
const ALTITUDE = 5.6, LAYERS = 5, MARGIN = 1, ROOMY = 1
/** The circle stops following you for this long before the dive. */
export const LOCK = 0.25
const STUCK = 1.2, NEAR = 3, FAR = 13, ORBIT = 7.5
/** Feet higher than this above the circle are safe, as with mortar shells. */
const BLAST_HEIGHT = 1.6
export type ShrikeState = 'spawn' | 'circle' | 'mark' | 'dive' | 'stuck' | 'climb'

/** Drone bird: circles overhead in a flock, marks a spot and dives at it beak first. After that it is stuck in the floor for a moment. */
export class Shrike extends Machine {
  readonly kind = 'shrike'
  state: ShrikeState = 'spawn'
  /** Nose down, for drawing. */
  pitch = 0
  private rest = 0
  private angle = 0
  private readonly high: number
  private readonly from = { x: 0, y: 0, z: 0 }
  private readonly dir = { x: 0, y: 0, z: 0, left: 0 }

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE); this.high = ALTITUDE + (index % LAYERS) * 0.4 }
  get attacking(): boolean { return this.alive && (this.state === 'mark' || this.state === 'dive') }
  protected begin(t: Tuning): void {
    this.hp = t.shrikeHealth; this.y = this.py = this.high + 2; this.pitch = 0
    this.rest = this.rng.range(0.6, 2); this.angle = this.rng.range(0, Math.PI * 2); this.enter('spawn')
  }
  protected override interrupt(): void { if (this.state === 'mark') { Object.assign(this.from, { x: this.x, y: this.y, z: this.z }); this.enter('climb'); this.unmark() } }
  private enter(s: ShrikeState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt * this.tempo)
    const dx = at.x - this.x, dz = at.z - this.z, dist = Math.hypot(dx, dz) || 0.001
    let heading = Math.atan2(dx, dz), nose = 0

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.45) this.enter('circle')
        break
      case 'circle': {
        this.angle += (this.side * t.shrikeSpeed * 0.8 * dt) / ORBIT
        this.glide(at.x + Math.sin(this.angle) * ORBIT, this.high, at.z + Math.cos(this.angle) * ORBIT, t.shrikeSpeed, dt, ctx)
        if (Math.hypot(this.vx, this.vz) > 1) heading = Math.atan2(this.vx, this.vz)
        if (this.rng.next() < 0.1 * dt) this.side = -this.side
        if (mayAttack && this.rest <= 0 && this.shouldThink(ctx.tick) && dist > NEAR && dist < FAR && this.y > this.high - 1 && this.aim(at, t)) {
          this.enter('mark'); events.push('screech', this.x, this.y, this.z, 0, 0, 0, t.shrikeWindup / this.tempo)
        }
        break
      }
      case 'mark': {
        // Hangs in the air, beak on you
        this.glide(this.x, this.high + 0.4, this.z, 2, dt, ctx)
        const locked = this.time >= t.shrikeWindup - LOCK, z = this.zone!
        if (!locked && !this.aim(at, t)) { this.unmark(); this.rest = 0.6; this.enter('circle'); break }
        const far = Math.hypot(z.x - this.x, z.y - this.y, z.z - this.z) || 1, fall = far / t.shrikeDive
        heading = Math.atan2(z.x - this.x, z.z - this.z); nose = Math.asin((this.y - z.y) / far)
        z.fill = this.time / (t.shrikeWindup + fall)
        if (this.time >= t.shrikeWindup) {
          Object.assign(this.from, { x: this.x, y: this.y, z: this.z })
          Object.assign(this.dir, { x: (z.x - this.x) / far, y: (z.y + 0.05 - this.y) / far, z: (z.z - this.z) / far, left: far })
          this.enter('dive')
        }
        break
      }
      case 'dive': {
        const d = this.dir, step = Math.min(d.left, t.shrikeDive * this.tempo * dt), z = this.zone!
        this.x += d.x * step; this.y += d.y * step; this.z += d.z * step; d.left -= step
        heading = Math.atan2(d.x, d.z); nose = Math.asin(-d.y)
        z.fill = Math.min(1, (t.shrikeWindup + this.time) / (t.shrikeWindup + this.time + d.left / t.shrikeDive))
        if (d.left > 0.001) break
        const up = p.y - (z.y + (p.x - z.x) * z.slopeX + (p.z - z.z) * z.slopeZ)
        if (Math.hypot(p.x - z.x, p.z - z.z) < t.shrikeRadius && up < BLAST_HEIGHT && up > -1) ctx.hurt(t.shrikeDamage, this.x, this.z)
        ctx.summons.circle(z.x, z.y, z.z, t.shrikeRadius, t.shrikeDamage, BLAST_HEIGHT)
        events.push('peck', this.x, this.y, this.z, 0, 1, 0, t.shrikeRadius)
        this.unmark(); this.rest = t.shrikeRest * this.rng.range(0.85, 1.3); this.enter('stuck')
        break
      }
      case 'stuck':
        heading = this.yaw; nose = this.pitch
        if (this.time > STUCK) this.enter('climb')
        break
      case 'climb': {
        // Back the way it came, which is known to be free
        const f = this.from, d = Math.hypot(f.x - this.x, f.y - this.y, f.z - this.z), step = t.shrikeSpeed * dt * this.pace
        if (f.y < 1 || d <= step || this.time > 3) { this.enter('circle'); break }
        this.x += ((f.x - this.x) / d) * step; this.y += ((f.y - this.y) / d) * step; this.z += ((f.z - this.z) / d) * step
        nose = -0.6
        break
      }
    }
    this.pitch += (nose - this.pitch) * Math.min(1, dt * 14)
    this.face(heading, dt, this.state === 'dive' ? 40 : 8)
    this.stride += dt
    this.sync(false)
  }

  private get pace(): number { return this.slowFor > 0 ? this.slowTo : 1 }

  /** Puts its circle on the floor under its target. False if it has no clear way there. */
  private aim(at: Aim, t: Tuning): boolean {
    const { physics } = this, drop = physics.wallDistance(at.x, at.y + 0.5, at.z, 0, -1, 0, 9), y = at.y + 0.5 - drop
    if (drop >= 9 || physics.inPit(at.x, at.z) || !physics.sees(this.x, this.y + 0.3, this.z, at.x, y + 0.4, at.z)) return false
    const fill = this.zone?.on ? this.zone.fill : 0
    this.mark(at.x, y, at.z, t.shrikeRadius); this.zone!.fill = fill
    return true
  }

  /** No gravity and no floor: flies towards a place, round pillars and apart from the rest of the flock. */
  private glide(gx: number, gy: number, gz: number, speed: number, dt: number, ctx: FightContext): void {
    const { walls, towers } = this.physics, lx = walls.x - MARGIN, lz = walls.z - MARGIN
    gx = Math.max(-lx, Math.min(lx, gx)); gz = Math.max(-lz, Math.min(lz, gz))
    const dx = gx - this.x, dz = gz - this.z, l = Math.hypot(dx, dz) || 1, v = Math.min(speed * this.pace, l * 4), e = 1 - Math.exp(-4 * dt)
    let wx = (dx / l) * v, wz = (dz / l) * v
    for (const o of ctx.machines) {
      if (o === this || !o.alive || o.kind !== 'shrike') continue
      const ox = this.x - o.x, oz = this.z - o.z, d = Math.hypot(ox, oz)
      if (d < 1.8 && d > 0.01 && Math.abs(o.y - this.y) < 1.5) { wx += (ox / d) * (1.8 - d) * 5; wz += (oz / d) * (1.8 - d) * 5 }
    }
    this.vx += (wx - this.vx) * e; this.vz += (wz - this.vz) * e
    let x = this.x + this.vx * dt, z = this.z + this.vz * dt
    for (const b of towers) {
      const ex = x - Math.max(b.x - b.hx, Math.min(b.x + b.hx, x)), ez = z - Math.max(b.z - b.hz, Math.min(b.z + b.hz, z)), d = Math.hypot(ex, ez)
      if (d >= ROOMY) continue
      const nx = d > 0.01 ? ex / d : 1, nz = d > 0.01 ? ez / d : 0, push = Math.min(ROOMY - d, 12 * dt), along = Math.hypot(this.vx, this.vz) * dt * 0.7 * this.side
      x += nx * push - nz * along; z += nz * push + nx * along
    }
    this.x = Math.max(-lx, Math.min(lx, x)); this.z = Math.max(-lz, Math.min(lz, z))
    this.vy = 0; this.y += Math.max(-4 * dt, Math.min(6 * dt * this.pace, gy - this.y))
  }
}
