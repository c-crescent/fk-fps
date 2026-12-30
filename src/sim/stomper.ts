import type { Tuning } from '../content/tuning'
import { Machine, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.95, height: 2.5, headY: 1.5, headRadius: 0.38, headForward: 0.9 }
/** Where the raised foot comes down, relative to the middle. */
export const FOOT = { side: 0.75, forward: 1.15 }
export const RECOVER = 0.8
export type StomperState = 'spawn' | 'walk' | 'raise' | 'recover'

/** Big, slow machine: raises a leg, then slams it down to send a ring along the floor. */
export class Stomper extends Machine {
  readonly kind = 'stomper'
  state: StomperState = 'spawn'
  private rest = 0

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }
  get attacking(): boolean { return this.alive && this.state === 'raise' }
  protected begin(t: Tuning): void { this.hp = t.stomperHealth; this.rest = 0.5; this.enter('spawn') }
  private enter(s: StomperState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt)
    const dx = p.x - this.x, dz = p.z - this.z, dy = p.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0, turn = 3

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.6) this.enter('walk')
        break
      case 'walk': {
        if (mayAttack && this.rest <= 0 && dist < t.shockRange * 0.85 && dy > -0.6 && dy < 2.6) {
          this.enter('raise'); events.push('raise', this.x, this.y + 1.5, this.z)
          break
        }
        if (this.shouldThink(ctx.tick)) this.followPath(ctx.bigNav, p)
        // Close enough: hold the ground instead of walking over the player
        if (dist < 4.5 && Math.abs(dy) < 1) break
        const l = Math.hypot(this.goX, this.goZ) || 1
        wx = (this.goX / l) * t.stomperSpeed; wz = (this.goZ / l) * t.stomperSpeed
        break
      }
      case 'raise':
        turn = 1.2
        if (this.time >= t.stomperWindup) {
          const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
          const x = this.x + s * FOOT.forward - c * FOOT.side, z = this.z + c * FOOT.forward + s * FOOT.side
          ctx.stomp(x, this.y, z)
          events.push('stomp', x, this.y, z)
          this.rest = t.stomperRest * this.rng.range(0.9, 1.2)
          this.enter('recover')
        }
        break
      case 'recover':
        turn = 0
        if (this.time > RECOVER) this.enter('walk')
        break
    }
    this.move(wx, wz, 7, dt, ctx, false)
    this.face(Math.hypot(wx, wz) > 0.1 && dist > 14 ? Math.atan2(wx, wz) : Math.atan2(dx, dz), dt, turn)
  }
}
