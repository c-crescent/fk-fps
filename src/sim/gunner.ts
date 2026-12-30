import type { Tuning } from '../content/tuning'
import { Machine, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import { PLAYER } from './player'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.42, height: 2.35, headY: 2.42, headRadius: 0.3 }
export const MUZZLE = { up: 1.78, forward: 0.75 }
export type GunnerState = 'spawn' | 'move' | 'windup' | 'recover'

/** Shared by machines that keep their distance and shoot: where to stand. */
export abstract class Shooter extends Machine {
  /** Can see the player. */
  sees = false
  /** Height its shots leave from. */
  protected abstract readonly muzzle: number
  protected wishX = 0; protected wishZ = 0

  /** Close in without a view, back off when crowded, otherwise drift sideways. */
  protected decide(ctx: FightContext, dx: number, dz: number, dist: number, range: number): void {
    const { tallNav: nav, physics } = ctx, p = this.fooled ? ctx.ghost : ctx.player, ux = dx / dist, uz = dz / dist
    this.sees = physics.sees(this.x, this.y + this.muzzle, this.z, p.x, p.y + PLAYER.eye * 0.75, p.z)
    if (!this.sees || dist > range) {
      this.followPath(nav, p)
      const l = Math.hypot(this.goX, this.goZ) || 1
      this.wishX = this.goX / l; this.wishZ = this.goZ / l
      return
    }
    const back = dist < range * 0.55 ? 1 : 0
    // Try: preferred side, other side, straight back, then stand still
    for (let i = 0; i < 3; i++) {
      const s = i === 0 ? this.side : i === 1 ? -this.side : 0, k = i === 2 ? 1 : back
      const x = -uz * s * 0.8 - ux * k, z = ux * s * 0.8 - uz * k, l = Math.hypot(x, z)
      if (l < 0.01 || !nav.clear(this.x, this.y, this.z, this.x + (x / l) * 1.8, this.z + (z / l) * 1.8)) continue
      if (i === 1) this.side = -this.side
      const pace = back ? 1 : 0.55
      this.wishX = (x / l) * pace; this.wishZ = (z / l) * pace
      return
    }
    this.wishX = this.wishZ = 0
  }
}

/** Ranged machine: keeps its distance, stops to charge, then shoots at where you are standing. */
export class Gunner extends Shooter {
  readonly kind = 'gunner'
  protected readonly muzzle = MUZZLE.up
  state: GunnerState = 'spawn'
  private rest = 0

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }
  get attacking(): boolean { return this.alive && this.state === 'windup' }
  protected begin(t: Tuning): void { this.hp = t.gunnerHealth; this.sees = false; this.rest = this.rng.range(0.3, 1); this.enter('spawn') }
  protected override interrupt(): void { if (this.state === 'windup') this.enter('move') }
  private enter(s: GunnerState): void { this.state = s; this.time = 0 }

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
        if (this.shouldThink(ctx.tick)) this.decide(ctx, dx, dz, dist, t.gunnerRange)
        if (mayAttack && this.sees && this.rest <= 0 && dist < t.gunnerRange * 1.5) {
          this.enter('windup'); events.push('charge', this.x, this.y + MUZZLE.up, this.z, 0, 0, 0, t.gunnerWindup / this.tempo)
          break
        }
        wx = this.wishX * t.gunnerSpeed; wz = this.wishZ * t.gunnerSpeed
        break
      case 'windup':
        grip = 14
        if (this.time >= t.gunnerWindup) {
          const f = MUZZLE.forward
          ctx.fire(this.x + (dx / dist) * f, this.y + MUZZLE.up, this.z + (dz / dist) * f, at)
          this.rest = t.gunnerRest * this.rng.range(0.85, 1.25)
          this.side = this.rng.next() < 0.5 ? -1 : 1
          this.enter('recover')
        }
        break
      case 'recover':
        if (this.time > 0.35) this.enter('move')
        break
    }
    this.move(wx, wz, grip, dt, ctx)
    this.face(this.sees || this.state !== 'move' ? Math.atan2(dx, dz) : Math.atan2(this.vx, this.vz), dt)
  }
}
