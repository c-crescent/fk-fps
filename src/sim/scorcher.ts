import type { Tuning } from '../content/tuning'
import { Machine, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import { PLAYER } from './player'
import type { Rng } from './rng'

/** The fuel tank on its back is the weak point: get round it. */
export const TANK = { up: 1.35, back: 0.85, radius: 0.42 }
const SHAPE: Shape = { radius: 0.75, height: 2.1, headY: TANK.up, headRadius: TANK.radius, headForward: -TANK.back, halfWidth: 0.8, halfLength: 0.75 }
export const NOZZLE = { up: 1.15, forward: 1.05 }
/** Half the angle of the flame, and how high it burns. */
export const SPREAD = 0.3, FLAME_HEIGHT = 2
/** Seconds between two burns. */
const TICK = 0.25, RECOVER = 0.9
export type ScorcherState = 'spawn' | 'walk' | 'light' | 'burn' | 'recover'

/** Slow and sturdy: walks up to you and sweeps a wide flame after you. It turns slower than you run, so back out of its reach or run round behind it. */
export class Scorcher extends Machine {
  readonly kind = 'scorcher'
  state: ScorcherState = 'spawn'
  /** How steeply the flame points up or down, for drawing. */
  tilt = 0
  private rest = 0
  private burned = 0

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }
  get attacking(): boolean { return this.alive && (this.state === 'light' || this.state === 'burn') }
  protected begin(t: Tuning): void { this.hp = t.scorcherHealth; this.rest = 0.5; this.tilt = 0; this.enter('spawn') }
  protected override interrupt(): void { if (this.state === 'light') { this.enter('walk'); this.unmark() } }
  private enter(s: ScorcherState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt * this.tempo)
    const dx = at.x - this.x, dz = at.z - this.z, dy = at.y - this.y, dist = Math.hypot(dx, dz) || 0.001, to = Math.atan2(dx, dz)
    let wx = 0, wz = 0, turn = 200, heading = to

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.6) this.enter('walk')
        break
      case 'walk': {
        if (this.shouldThink(ctx.tick)) {
          const off = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw))
          if (mayAttack && this.rest <= 0 && dist < t.scorcherReach * 0.85 && Math.abs(dy) < 1.5 && Math.abs(off) < 0.6 && this.reaches(at)) {
            this.sweep(SPREAD, 0, t.scorcherReach); this.enter('light')
            events.push('torch', this.x, this.y + NOZZLE.up, this.z, 0, 0, 0, t.scorcherWindup / this.tempo)
            break
          }
          this.followPath(ctx.bigNav, at)
        }
        if (dist < 2.5 && Math.abs(dy) < 1) break
        const l = Math.hypot(this.goX, this.goZ) || 1
        wx = (this.goX / l) * t.scorcherSpeed; wz = (this.goZ / l) * t.scorcherSpeed
        if (dist > t.scorcherReach) heading = Math.atan2(wx, wz)
        break
      }
      case 'light':
        turn = t.scorcherTurn
        this.fan!.fill = this.time / t.scorcherWindup
        if (this.time >= t.scorcherWindup) { this.burned = 0; this.enter('burn') }
        break
      case 'burn':
        turn = t.scorcherTurn
        // Keeps coming while it burns
        if (dist > 2.5) { wx = Math.sin(this.yaw) * t.scorcherSpeed * 0.7; wz = Math.cos(this.yaw) * t.scorcherSpeed * 0.7 }
        while (this.time >= this.burned * TICK && this.burned * TICK < t.scorcherBurn) {
          this.burned++; events.push('scorch', this.x, this.y + NOZZLE.up, this.z)
          if (this.inFan(p) && Math.abs(p.y - this.y - 0.2) < FLAME_HEIGHT && this.reaches(p)) ctx.hurt(t.scorcherDamage, this.x, this.z)
          ctx.summons.fan(this.y, FLAME_HEIGHT, t.scorcherDamage, (s) => this.inFan(s, s.radius) && this.reaches(s))
        }
        if (this.time >= t.scorcherBurn) { this.unmark(); this.rest = t.scorcherRest * this.rng.range(0.9, 1.2); this.enter('recover') }
        break
      case 'recover':
        turn = 60
        if (this.time > RECOVER) this.enter('walk')
        break
    }
    if (this.overlap(p, this.x + wx * dt, this.z + wz * dt, this.yaw) > this.overlap(p, this.x, this.z, this.yaw)) wx = wz = 0
    this.move(wx, wz, 7, dt, ctx, false)
    const before = this.yaw, was = this.overlap(p, this.x, this.z, before), most = turn * (Math.PI / 180) * dt * this.tempo, off = Math.atan2(Math.sin(heading - before), Math.cos(heading - before))
    this.yaw += Math.max(-most, Math.min(most, off))
    if (this.overlap(p, this.x, this.z, this.yaw) > was) this.yaw = before
    if (this.attacking) {
      this.tilt += (Math.max(-0.3, Math.min(0.3, Math.atan2(dy, Math.max(2, dist)))) - this.tilt) * Math.min(1, dt * 6)
      Object.assign(this.fan!, { x: this.x, y: this.y, z: this.z, yaw: this.yaw })
    }
  }

  /** Walls stop the flame. */
  private reaches(at: { x: number; y: number; z: number }): boolean { return this.physics.sees(this.x, this.y + NOZZLE.up, this.z, at.x, at.y + PLAYER.height / 2, at.z) }
}
