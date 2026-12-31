import type { Tuning } from '../content/tuning'
import { Machine, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import { PLAYER } from './player'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.4, height: 1.2, headY: 1.18, headRadius: 0.28 }
export type ScrapperState = 'spawn' | 'chase' | 'windup' | 'lunge' | 'recover'

/** Small melee machine: runs you down, winds up briefly, then lunges where you were standing. */
export class Scrapper extends Machine {
  readonly kind = 'scrapper'
  state: ScrapperState = 'spawn'
  private lungeX = 0; private lungeZ = 0
  private hasHit = false
  /** Nothing solid between it and the player. */
  private open = false

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }
  get attacking(): boolean { return this.alive && (this.state === 'windup' || this.state === 'lunge') }
  protected begin(t: Tuning): void { this.hp = t.scrapperHealth; this.open = false; this.enter('spawn') }
  protected override get reckless(): boolean { return super.reckless || this.state === 'lunge' }
  protected override interrupt(): void { if (this.state === 'windup') this.enter('chase') }
  private enter(s: ScrapperState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    const dx = at.x - this.x, dz = at.z - this.z, dy = at.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0, grip = 12

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.45) this.enter('chase')
        break
      case 'chase': {
        if (this.shouldThink(ctx.tick)) {
          this.open = dist < 5 && ctx.physics.sees(this.x, this.y + 0.9, this.z, at.x, at.y + 1, at.z)
          this.followPath(ctx.nav, at)
        }
        if (mayAttack && this.open && dist < t.scrapperRange && dy > -1.2 && dy < 2.2) {
          this.enter('windup'); events.push('windup', this.x, this.y + 0.8, this.z)
          break
        }
        let k = 1
        if (!mayAttack && this.open && dist < 3.4 && Math.abs(dy) < 1.5 && this.detour <= 0) {
          // Waiting for a turn: circle just out of reach instead of piling up; turn round when something is in the way
          if (this.blockedFor > 0.15) { this.side = -this.side; this.blockedFor = 0 }
          const out = dist < 2.6 ? -0.6 : 0.2
          this.goX = (-dz / dist) * this.side + (dx / dist) * out; this.goZ = (dx / dist) * this.side + (dz / dist) * out
          k = 0.6
        }
        const l = Math.hypot(this.goX, this.goZ) || 1
        wx = (this.goX / l) * t.scrapperSpeed * k; wz = (this.goZ / l) * t.scrapperSpeed * k
        break
      }
      case 'windup':
        grip = 16
        // Hops back if it is too close, which brings the warning up into view
        if (dist < 2.4) { wx = -(dx / dist) * 7; wz = -(dz / dist) * 7 }
        if (this.time >= t.scrapperWindup) {
          // Aims once, here. Anything you do from now on dodges it.
          this.lungeX = dx / dist; this.lungeZ = dz / dist
          this.vy = Math.sqrt(2 * 27 * Math.max(0.12, Math.min(1.6, dy + 0.1)))
          this.hasHit = false
          this.enter('lunge'); events.push('lunge', this.x, this.y + 0.6, this.z)
        }
        break
      case 'lunge':
        wx = this.lungeX * 13 * this.tempo; wz = this.lungeZ * 13 * this.tempo; grip = 60
        if (!this.hasHit && Math.hypot(p.x - this.x, p.z - this.z) < PLAYER.radius + SHAPE.radius + 0.3 && p.y - this.y > -1.3 && p.y - this.y < 1.2) {
          this.hasHit = true; ctx.hurt(t.scrapperDamage, this.x, this.z)
        }
        if (!this.hasHit) { const s = ctx.summons.at(this.x, this.y + 0.7, this.z, SHAPE.radius + 0.3); if (s) { this.hasHit = true; ctx.summons.harm(s, t.scrapperDamage) } }
        if (this.time > 0.22) this.enter('recover')
        break
      case 'recover':
        grip = 7
        if (this.time > 0.6) this.enter('chase')
        break
    }
    this.move(wx, wz, grip, dt, ctx, this.state !== 'lunge')
    this.face(this.state === 'lunge' ? Math.atan2(this.lungeX, this.lungeZ)
      : dist < 6 || this.state !== 'chase' ? Math.atan2(dx, dz) : Math.atan2(this.vx, this.vz), dt)
  }
}
