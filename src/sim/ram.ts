import type { Tuning } from '../content/tuning'
import { Machine, type FightContext, type Shape } from './machine'
import { GROUP, type Physics } from './physics'
import { PLAYER } from './player'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.8, height: 1.65, headY: 0.95, headRadius: 0.38, headForward: -1.35, halfWidth: 0.8, halfLength: 1.3 }
/** The long body: middle height, half height, half length. */
const HULL = { y: 0.95, h: 0.6 }
export const LENGTH = SHAPE.halfLength!
/** The heading is locked for this long before it launches, so a sidestep always works. */
export const LOCK = 0.3
/** How far past the player it means to go. */
const OVERRUN = 8
const CRASH = 1.5, BRAKE = 0.7
export type RamState = 'spawn' | 'drive' | 'aim' | 'rush' | 'crash' | 'brake'

/** Long, low machine: lines you up, locks its heading, then charges in a straight line. Its engine is at the back. */
export class Ram extends Machine {
  readonly kind = 'ram'
  state: RamState = 'spawn'
  /** Length of the marked lane while aiming, from the middle of the body. */
  lane = 0
  /** Slope under the wheels, for drawing. */
  pitch = 0
  private rest = 0
  private travelled = 0
  private hasHit = false
  /** Seconds left of insisting on a fully clear lane, after a charge that only hit a wall. */
  private wary = 0
  private ghost = false

  constructor(physics: Physics, rng: Rng, index: number) {
    super(physics, rng, index, SHAPE)
    this.hull = physics.addBox(this.body, SHAPE.halfWidth!, HULL.h, LENGTH, GROUP.heavy)
    this.hull.setTranslationWrtParent({ x: 0, y: HULL.y - SHAPE.height / 2, z: 0 })
    this.hull.setEnabled(false)
  }

  get attacking(): boolean { return this.alive && (this.state === 'aim' || this.state === 'rush') }
  protected begin(t: Tuning): void { this.hp = t.ramHealth; this.rest = 0.5; this.lane = this.pitch = this.wary = 0; this.ghost = false; this.enter('spawn') }
  protected override interrupt(): void { if (this.state === 'aim') { this.enter('drive'); this.loose = true } }
  private enter(s: RamState): void { this.state = s; this.time = 0 }

  /** While charging it passes through the player instead of pinning them. */
  override get blocks(): boolean { return this.alive && !this.ghost }

  /** Free distance in a direction across the full width, measured from the middle of the body. */
  private free(ctx: FightContext, most: number, yaw = this.yaw): number {
    const s = Math.sin(yaw), c = Math.cos(yaw)
    let d = most
    for (const o of [0, -0.7, 0.7]) d = Math.min(d, ctx.physics.wallDistance(this.x + c * o, this.y + 0.8, this.z - s * o, s, 0, c, d))
    // A pit ends the lane like a wall does
    if (ctx.physics.pits.length) for (let q = 1; q < d; q += 0.25) if (ctx.physics.inPit(this.x + s * q, this.z + c * q, 0.4)) return q
    return d
  }

  /** Floor all the way: it never charges across a gap beside a bridge. The last stretch does not count, so standing at an edge or a wall is no shelter. */
  private floorTo(ctx: FightContext, at: { x: number; z: number }, dist: number): boolean {
    for (let d = 1.5; d < dist - 1; d += 1.5) {
      const k = d / dist
      if (ctx.physics.wallDistance(this.x + (at.x - this.x) * k, this.y + 1, this.z + (at.z - this.z) * k, 0, -1, 0, 2.6) >= 2.6) return false
    }
    return true
  }

  private otherInLane(ctx: FightContext, reach: number): boolean {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    return ctx.machines.some((o) => {
      if (o === this || !o.alive || !o.shape.halfWidth || o.y - this.y > 2) return false
      const x = o.x - this.x, z = o.z - this.z, along = x * s + z * c
      return along > 0 && along < reach && Math.abs(x * c - z * s) < SHAPE.halfWidth! + o.shape.halfWidth
    })
  }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt * this.tempo)
    this.wary = Math.max(0, this.wary - dt)
    const dx = at.x - this.x, dz = at.z - this.z, dy = at.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), toPlayer = Math.atan2(dx, dz), rate = t.ramTurn * (Math.PI / 180)
    let wx = 0, wz = 0, grip = 7

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.6) this.enter('drive')
        break
      case 'drive': {
        const level = Math.abs(dy) < 1, ahead = (dx * s + dz * c) / dist
        const lane = level && dist < t.rushRange ? this.free(ctx, dist + OVERRUN, toPlayer) : 0, open = lane > dist - (this.wary > 0 ? 0 : 1.5) && this.floorTo(ctx, at, dist)
        if (mayAttack && this.rest <= 0 && open && dist > 1.6 && ahead > 0.96 && !this.otherInLane(ctx, lane)) {
          this.lane = lane; this.enter('aim'); events.push('rev', this.x, this.y + 1, this.z)
          break
        }
        if (this.shouldThink(ctx.tick)) this.followPath(ctx.bigNav, at)
        if (level && open && dist < 5 && ahead < 0.5) {
          // You are beside or behind it: drive on to make room, then come around
          if (this.free(ctx, 4) > 3) { wx = s * t.ramSpeed; wz = c * t.ramSpeed }
          this.swing(toPlayer, dt, rate, p)
        } else if (level && dist < 18 && open) {
          this.swing(toPlayer, dt, rate, p)
        } else {
          // Wheels: turn towards the path first, then roll
          const l = Math.hypot(this.goX, this.goZ) || 1, gx = this.goX / l, gz = this.goZ / l, k = Math.max(0, gx * s + gz * c) ** 2
          wx = gx * k * t.ramSpeed; wz = gz * k * t.ramSpeed
          this.swing(Math.atan2(gx, gz), dt, rate * 1.4, p)
        }
        break
      }
      case 'aim':
        // Follows you at first, then commits
        if (this.time < t.ramWindup - LOCK) this.swing(toPlayer, dt, rate, p)
        this.lane = this.free(ctx, dist + OVERRUN)
        if (this.time >= t.ramWindup) {
          this.travelled = 0; this.hasHit = false; this.ghost = true
          this.enter('rush'); events.push('rush', this.x, this.y + 0.8, this.z)
        }
        break
      case 'rush': {
        const v = Math.min(t.rushSpeed, 6 + this.time * 90) * this.tempo
        wx = s * v; wz = c * v; grip = 200
        break
      }
      case 'crash':
        // Stunned against the wall, then backs off to get room to turn
        if (this.time > CRASH - 0.6) { wx = -s * 2.5; wz = -c * 2.5 }
        if (this.time > CRASH) this.enter('drive')
        break
      case 'brake':
        grip = 6
        if (this.free(ctx, 4) < LENGTH + 0.25) this.vx = this.vz = 0
        if (this.time > BRAKE) this.enter('drive')
        break
    }

    const bump = this.overlap(p, this.x, this.z, this.yaw)
    if (!this.ghost && this.overlap(p, this.x + wx * dt, this.z + wz * dt, this.yaw) > bump) wx = wz = this.vx = this.vz = 0
    this.loose = this.state !== 'rush' && this.state !== 'aim'
    this.move(wx, wz, grip, dt, ctx, false)
    const gone = Math.hypot(this.x - this.px, this.z - this.pz)
    if (gone > 0.01) this.pitch += (Math.atan2(this.y - this.py, gone) * Math.sign((this.x - this.px) * s + (this.z - this.pz) * c) - this.pitch) * Math.min(1, dt * 10)

    if (this.state === 'rush') this.rush(ctx, s, c, gone)
    else if (this.ghost && bump <= 0) this.ghost = false      // solid again once you are clear of it
  }

  private rush(ctx: FightContext, s: number, c: number, gone: number): void {
    const { t, player: p, events } = ctx
    this.travelled += gone
    ctx.summons.box(this.x, this.y, this.z, this.yaw, SHAPE.halfWidth!, LENGTH, 1.3, t.rushDamage)
    if (!this.hasHit && p.y < this.y + 1.3 && this.overlap(p, this.x, this.z, this.yaw) > 0.12) {
      this.hasHit = true
      // Rolled right through it
      if (p.moves.safe) return
      // Knocks you aside, never along the lane or into the wall ahead
      const side = (p.x - this.x) * c - (p.z - this.z) * s >= 0 ? 1 : -1
      p.dashTimer = 0; p.vx = c * side * 9 + s * 4; p.vz = -s * side * 9 + c * 4; p.vy = 5; p.grounded = false
      ctx.hurt(t.rushDamage, this.x, this.z)
    }
    if (this.free(ctx, 4) < LENGTH + 0.2 || (this.time > 0.15 && gone < Math.hypot(this.vx, this.vz) / 120 * 0.5)) {
      this.vx = -s * 3; this.vz = -c * 3
      if (!this.hasHit) this.wary = 7
      this.rest = t.ramRest; this.enter('crash')
      events.push('crash', this.x + s * LENGTH, this.y + 0.8, this.z + c * LENGTH, -s, 0.3, -c)
    } else if (this.travelled > this.lane) { this.rest = t.ramRest; this.enter('brake') }
  }

  /** Turns at a steady rate, unless that would swing the long body into the player. */
  private swing(angle: number, dt: number, rate: number, p: FightContext['player']): void {
    const before = this.yaw, was = this.overlap(p, this.x, this.z, before)
    const d = Math.atan2(Math.sin(angle - before), Math.cos(angle - before))
    this.yaw += Math.max(-rate * dt, Math.min(rate * dt, d))
    if (!this.ghost && this.overlap(p, this.x, this.z, this.yaw) > was) this.yaw = before
  }
}
export const RAM_WIDTH = (SHAPE.halfWidth! + PLAYER.radius) * 2
