import type { Tuning } from '../content/tuning'
import { GRENADE } from '../content/upgrades'
import { Machine, type FightContext, type Shape } from './machine'
import { GROUP, type Physics } from './physics'
import type { Player } from './player'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.95, height: 2.5, headY: 1.5, headRadius: 0.38, headForward: 0.9, halfWidth: 1.45, halfLength: 0.95 }
/** The wide body: middle height, half height and half depth. */
const HULL = { y: 1.3, h: 0.95, d: 0.75 }
/** Where the two front feet come down, ahead of the middle. */
export const FOOT = 0.9
/** How far it leans back when fully reared up, in radians. */
export const REAR = 0.6
/** The hind hips: the body turns around this point when it rears up. */
const HIP = { y: 1, z: -0.75 }

/** Where a point of the resting body ends up at a given tilt. Drawing and hitbox both use it, so they always agree. */
export function tilted(y: number, z: number, tilt: number): { y: number; z: number } {
  const c = Math.cos(tilt), s = Math.sin(tilt), u = y - HIP.y, f = z - HIP.z
  return { y: HIP.y + u * c + f * s, z: HIP.z + f * c - u * s }
}
export const RECOVER = 0.8
export type StomperState = 'spawn' | 'walk' | 'raise' | 'recover'

/** Big, slow machine: rears up on its hind legs, then slams both front legs down to send a ring along the floor. */
export class Stomper extends Machine {
  readonly kind = 'stomper'
  state: StomperState = 'spawn'
  private rest = 0
  /** Radians the body leans back; negative while the front is dipped after a slam. */
  tilt = 0; ptilt = 0

  constructor(physics: Physics, rng: Rng, index: number) {
    super(physics, rng, index, SHAPE)
    this.hull = physics.addBox(this.body, SHAPE.halfWidth!, HULL.h, HULL.d, GROUP.heavy)
    this.hull.setEnabled(false)
    this.poseColliders()
  }

  get attacking(): boolean { return this.alive && this.state === 'raise' }
  protected begin(t: Tuning): void { this.hp = t.stomperHealth; this.rest = 0.5; this.tilt = this.ptilt = 0; this.enter('spawn') }
  /** Drops back onto its front feet without a ring. */
  protected override interrupt(): void { if (this.state === 'raise') { this.enter('walk'); this.planted = false; this.tilt = 0; this.poseColliders() } }
  override hold(dt: number, ctx: FightContext): void { this.ptilt = this.tilt; super.hold(dt, ctx) }
  private enter(s: StomperState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.lured ? p.lure : this.quarry ?? p
    this.tickTimers(dt)
    this.ptilt = this.tilt
    this.rest = Math.max(0, this.rest - dt * this.tempo)
    const dx = at.x - this.x, dz = at.z - this.z, dy = at.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    // It does not aim, so a ghost halves its reach instead
    const range = t.shockRange * (this.fooled ? GRENADE.ghostRing : 1)
    let wx = 0, wz = 0, turn = 3

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.6) this.enter('walk')
        break
      case 'walk': {
        if (mayAttack && this.rest <= 0 && dist < range * 0.85 && dy > -0.6 && dy < 2.6) {
          this.enter('raise'); events.push('raise', this.x, this.y + 1.5, this.z)
          break
        }
        if (this.shouldThink(ctx.tick)) this.followPath(ctx.bigNav, at)
        // Close enough: hold the ground instead of walking over the player, but only where it can also slam
        if (dist < 4.5 && dy > -0.6 && dy < 1) break
        const l = Math.hypot(this.goX, this.goZ) || 1
        wx = (this.goX / l) * t.stomperSpeed; wz = (this.goZ / l) * t.stomperSpeed
        break
      }
      case 'raise':
        turn = 0
        if (this.time >= t.stomperWindup) {
          const x = this.x + Math.sin(this.yaw) * FOOT, z = this.z + Math.cos(this.yaw) * FOOT
          ctx.stomp(x, this.y, z, range)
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
    // Up on two legs it cannot step or turn: rooted until it has recovered
    this.planted = this.state === 'raise' || this.state === 'recover'
    if (this.overlap(p, this.x + wx * dt, this.z + wz * dt, this.yaw) > this.overlap(p, this.x, this.z, this.yaw)) wx = wz = 0
    this.move(wx, wz, 7, dt, ctx, false)
    this.lean(t.stomperWindup, dt)
    if (turn > 0) this.turn(Math.hypot(wx, wz) > 0.1 && dist > 14 ? Math.atan2(wx, wz) : Math.atan2(dx, dz), dt, turn, p)
  }

  /** Turns, unless that would swing the wide body into the player. */
  private turn(angle: number, dt: number, rate: number, p: Player): void {
    const before = this.yaw, was = this.overlap(p, this.x, this.z, before)
    this.face(angle, dt, rate)
    if (this.overlap(p, this.x, this.z, this.yaw) > was) this.yaw = before
  }

  /** Up fast, hang in the air, then down in the last instant. */
  private lean(windup: number, dt: number): void {
    if (this.state === 'raise') {
      const k = Math.min(1, this.time / (windup * 0.55))
      this.tilt = REAR * (1 - (1 - k) ** 2) * Math.max(0, Math.min(1, (windup - this.time) / 0.07))
    } else this.tilt = this.state === 'recover' ? -0.12 * Math.max(0, 1 - this.time / RECOVER) : 0
    if (this.tilt === this.ptilt && this.time > dt) return
    this.poseColliders()
  }

  private poseColliders(): void {
    const core = tilted(SHAPE.headY, SHAPE.headForward!, this.tilt), hull = tilted(HULL.y, 0, this.tilt), half = -this.tilt / 2
    this.head.setTranslationWrtParent({ x: 0, y: core.y - SHAPE.height / 2, z: core.z })
    this.hull!.setTranslationWrtParent({ x: 0, y: hull.y - SHAPE.height / 2, z: hull.z })
    this.hull!.setRotationWrtParent({ x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) })
  }
}
