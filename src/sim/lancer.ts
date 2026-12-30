import type { Tuning } from '../content/tuning'
import { Shooter } from './gunner'
import type { FightContext, Shape } from './machine'
import type { Physics } from './physics'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.4, height: 2.5, headY: 2.6, headRadius: 0.29 }
export const LANCE = { up: 1.95, forward: 1.1 }
/** Bolts aim this far above the feet they are given. */
const CHEST = 1.05
/** How quickly the line swings, per second. It trails by one over this, which its aim makes up for. */
const SWING = 16
export type LancerState = 'spawn' | 'move' | 'aim' | 'lock' | 'recover'

/** Tall rifleman that shoots where you are going: running on gets you hit, stopping or turning back does not. */
export class Lancer extends Shooter {
  readonly kind = 'lancer'
  protected readonly muzzle = LANCE.up
  state: LancerState = 'spawn'
  /** The line along which it will shoot, from the muzzle until the room stops it. */
  readonly ray = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, length: 0 }
  private rest = 0
  private readonly goal = { x: 0, y: 0, z: 0, vx: 0, vz: 0 }

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }
  get attacking(): boolean { return this.alive && (this.state === 'aim' || this.state === 'lock') }
  protected begin(t: Tuning): void { this.hp = t.lancerHealth; this.sees = false; this.rest = this.rng.range(0.3, 1.2); this.enter('spawn') }
  protected override interrupt(): void { if (this.attacking) this.enter('move') }
  private enter(s: LancerState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, events } = ctx, at = this.fooled ? ctx.ghost : ctx.player
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt * this.tempo)
    const dx = at.x - this.x, dz = at.z - this.z, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0, grip = 9

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.45) this.enter('move')
        break
      case 'move':
        if (this.shouldThink(ctx.tick)) this.decide(ctx, dx, dz, dist, t.lancerRange)
        if (mayAttack && this.sees && this.rest <= 0 && dist < t.lancerRange * 1.6) {
          this.enter('aim'); this.aim(ctx, 1)
          events.push('sight', this.x, this.y + LANCE.up, this.z, 0, 0, 0, (t.lancerAim + t.lancerLock) / this.tempo)
          break
        }
        wx = this.wishX * t.lancerSpeed; wz = this.wishZ * t.lancerSpeed
        break
      case 'aim':
        grip = 14
        this.aim(ctx, 1 - Math.exp(-SWING * dt))
        if (this.time >= t.lancerAim) { this.enter('lock'); events.push('sightLock', this.x, this.y + LANCE.up, this.z) }
        break
      case 'lock':
        grip = 30
        if (this.time >= t.lancerLock) {
          const r = this.ray, g = this.goal
          g.x = r.x + r.dx * 10; g.y = r.y + r.dy * 10 - CHEST; g.z = r.z + r.dz * 10
          ctx.fire(r.x, r.y, r.z, g, t.lanceDamage, t.lanceSpeed)
          this.rest = t.lancerRest * this.rng.range(0.85, 1.25)
          this.side = this.rng.next() < 0.5 ? -1 : 1
          this.enter('recover')
        }
        break
      case 'recover':
        if (this.time > 0.45) this.enter('move')
        break
    }
    this.move(wx, wz, grip, dt, ctx)
    const r = this.ray
    this.face(this.attacking ? Math.atan2(r.dx, r.dz) : this.sees || this.state !== 'move' ? Math.atan2(dx, dz) : Math.atan2(this.vx, this.vz), dt)
  }

  /** Swings the line towards where the player will be if they keep running: `k` is how much of the way this step. */
  private aim(ctx: FightContext, k: number): void {
    const { t, physics } = ctx, at = this.fooled ? ctx.ghost : ctx.player, g = this.goal, r = this.ray
    const flight = Math.hypot(at.x - this.x, at.z - this.z) / t.lanceSpeed, v = Math.hypot(at.vx, at.vz)
    // Never more than running speed, so a dash always outruns it
    const lead = ((t.lancerLock / this.tempo + flight + 1 / SWING) * Math.min(v, t.runSpeed)) / (v || 1), mx = physics.walls.x - 0.4, mz = physics.walls.z - 0.4
    const x = Math.max(-mx, Math.min(mx, at.x + at.vx * lead)), z = Math.max(-mz, Math.min(mz, at.z + at.vz * lead))
    g.x += (x - g.x) * k; g.y += (at.y + CHEST - g.y) * k; g.z += (z - g.z) * k
    const flat = Math.hypot(g.x - this.x, g.z - this.z) || 1
    r.x = this.x + ((g.x - this.x) / flat) * LANCE.forward; r.y = this.y + LANCE.up; r.z = this.z + ((g.z - this.z) / flat) * LANCE.forward
    const dx = g.x - r.x, dy = g.y - r.y, dz = g.z - r.z, l = Math.hypot(dx, dy, dz) || 1
    r.dx = dx / l; r.dy = dy / l; r.dz = dz / l
    r.length = physics.wallDistance(r.x, r.y, r.z, r.dx, r.dy, r.dz, 80)
  }
}
