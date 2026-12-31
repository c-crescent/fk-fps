import type { Tuning } from '../content/tuning'
import { GRENADE } from '../content/upgrades'
import { Machine, type FightContext, type Shape } from './machine'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'

/** The two coils on its sides are the weak points. */
export const COIL = { side: 1.3, up: 1.45, radius: 0.42 }
const SHAPE: Shape = { radius: 0.9, height: 2.1, headY: COIL.up, headRadius: COIL.radius, headForward: 0.001, halfWidth: 1.15, halfLength: 0.95 }
const HULL = { y: 1.15, h: 0.8 }
const BURST_HEIGHT = 2.5
/** You need this much room to run out of the burst, in at least one direction. */
const RUNWAY = 8
export const RECOVER = 0.9
export type MagnetState = 'spawn' | 'walk' | 'hum' | 'pull' | 'recover'

/** Heavy machine that drags you in and then bursts: run straight away from it, or get something solid in between. */
export class Magnet extends Machine {
  readonly kind = 'magnet'
  state: MagnetState = 'spawn'
  private rest = 0
  private reach = 1

  constructor(physics: Physics, rng: Rng, index: number) {
    super(physics, rng, index, SHAPE)
    this.hull = physics.addBox(this.body, SHAPE.halfWidth! - 0.15, HULL.h, SHAPE.halfLength!, GROUP.heavy)
    this.hull.setTranslationWrtParent({ x: 0, y: HULL.y - SHAPE.height / 2, z: 0 })
    this.hull.setEnabled(false)
    this.twin = physics.addBall(this.body, COIL.radius, 0, GROUP.heavy)
    for (const [coil, side] of [[this.head, COIL.side], [this.twin, -COIL.side]] as const) coil.setTranslationWrtParent({ x: side, y: COIL.up - SHAPE.height / 2, z: 0 })
    this.twin.setEnabled(false)
  }

  get attacking(): boolean { return this.alive && (this.state === 'hum' || this.state === 'pull') }
  protected begin(t: Tuning): void { this.hp = t.magnetHealth; this.rest = 0.8; this.enter('spawn') }
  protected override interrupt(): void { if (this.attacking) { this.enter('walk'); this.planted = false; this.zone!.on = false } }
  private enter(s: MagnetState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.lured ? p.lure : p
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt * this.tempo)
    const dx = at.x - this.x, dz = at.z - this.z, dy = at.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.6) this.enter('walk')
        break
      case 'walk': {
        // It does not aim, so a ghost halves its reach, as with the Stomper
        const reach = this.fooled ? GRENADE.ghostRing : 1
        if (this.shouldThink(ctx.tick)) {
          if (mayAttack && this.rest <= 0 && dist < t.magnetRange * reach && Math.abs(dy) < 2 && this.fair(ctx, t.magnetRadius * reach)) {
            this.reach = reach
            this.mark(this.x, this.y, this.z, t.magnetRadius * reach)
            this.enter('hum'); events.push('hum', this.x, this.y + 1.4, this.z, 0, 0, 0, (t.magnetWindup + t.magnetPull) / this.tempo)
            break
          }
          this.followPath(ctx.bigNav, at)
        }
        if (dist < 4 && Math.abs(dy) < 1) break
        const l = Math.hypot(this.goX, this.goZ) || 1
        wx = (this.goX / l) * t.magnetSpeed; wz = (this.goZ / l) * t.magnetSpeed
        break
      }
      case 'hum':
        this.zone!.fill = this.time / (t.magnetWindup + t.magnetPull)
        if (this.time >= t.magnetWindup) this.enter('pull')
        break
      case 'pull':
        this.zone!.fill = (t.magnetWindup + this.time) / (t.magnetWindup + t.magnetPull)
        if (dist > 1.6 && dist < (t.magnetRange + 4) * this.reach && Math.abs(dy) < 4 && this.reaches(p)) { p.pullX -= (dx / dist) * t.magnetForce; p.pullZ -= (dz / dist) * t.magnetForce }
        if (this.time >= t.magnetPull) {
          this.zone!.on = false
          if (dist < t.magnetRadius * this.reach && Math.abs(dy) < BURST_HEIGHT && this.reaches(p)) ctx.hurt(t.magnetDamage, this.x, this.z)
          ctx.summons.circle(this.x, this.y, this.z, t.magnetRadius * this.reach, t.magnetDamage, BURST_HEIGHT, (s) => this.physics.sees(this.x, this.y + 1.6, this.z, s.x, s.middle, s.z))
          events.push('discharge', this.x, this.y + 1, this.z, 0, 0, 0, t.magnetRadius * this.reach)
          this.rest = t.magnetRest * this.rng.range(0.9, 1.2)
          this.enter('recover')
        }
        break
      case 'recover':
        if (this.time > RECOVER) this.enter('walk')
        break
    }
    this.planted = this.attacking || this.state === 'recover'
    if (this.overlap(p, this.x + wx * dt, this.z + wz * dt, this.yaw) > this.overlap(p, this.x, this.z, this.yaw)) wx = wz = 0
    this.move(wx, wz, 7, dt, ctx, false)
    if (this.planted) return
    const before = this.yaw, was = this.overlap(p, this.x, this.z, before)
    this.face(Math.atan2(dx, dz), dt, 3)
    if (this.overlap(p, this.x, this.z, this.yaw) > was) this.yaw = before
  }

  /** Walls stop the pull and the burst. */
  private reaches(p: Player): boolean { return this.physics.sees(this.x, this.y + 1.6, this.z, p.x, p.y + PLAYER.height / 2, p.z) }

  /** Only starts when it can reach you and some straight way out of the circle is free. */
  private fair(ctx: FightContext, radius: number): boolean {
    const { player: p, physics } = ctx
    if (!this.reaches(p)) return false
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a)
      let far = Math.min(RUNWAY, physics.wallDistance(p.x, p.y + 0.5, p.z, s, 0, c, RUNWAY + 0.5) - 0.5)
      // Not through the machine, and not over a pit
      for (let d = 0.5; d < far; d += 0.5) if (physics.inPit(p.x + s * d, p.z + c * d, 0.3) || Math.hypot(p.x + s * d - this.x, p.z + c * d - this.z) < 1.5) { far = d - 0.5; break }
      if (Math.hypot(p.x + s * far - this.x, p.z + c * far - this.z) > radius + 0.5) return true
    }
    return false
  }
}
