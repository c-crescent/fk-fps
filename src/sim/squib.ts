import type { Tuning } from '../content/tuning'
import { Machine, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import type { Rng } from './rng'

/** The canister on its back is the weak point: higher than the body, so it shows from every side. */
const SHAPE: Shape = { radius: 0.38, height: 0.95, headY: 1.12, headRadius: 0.27 }
/** Feet higher than this above the circle are safe, as with mortar shells. */
const BLAST_HEIGHT = 1.6
export type SquibState = 'spawn' | 'chase' | 'fuse'

/** Small runner with an explosive canister: catches up with you, stops, and goes off. Its blast hurts other machines too. */
export class Squib extends Machine {
  readonly kind = 'squib'
  state: SquibState = 'spawn'
  private open = false

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }
  get attacking(): boolean { return this.alive && this.state === 'fuse' }
  protected begin(t: Tuning): void { this.hp = t.squibHealth; this.open = false; this.enter('spawn') }
  protected override interrupt(): void { if (this.state === 'fuse') { this.enter('chase'); this.zone!.on = false } }
  private enter(s: SquibState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    const dx = at.x - this.x, dz = at.z - this.z, dy = at.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.45) this.enter('chase')
        break
      case 'chase': {
        if (this.shouldThink(ctx.tick)) {
          this.open = dist < 5 && ctx.physics.sees(this.x, this.y + 0.9, this.z, at.x, at.y + 1, at.z)
          this.followPath(ctx.nav, at)
        }
        if (mayAttack && this.open && dist < t.squibRange && Math.abs(dy) < 1.2) {
          this.enter('fuse'); this.mark(this.x, this.y, this.z, t.squibRadius); events.push('fuse', this.x, this.y + 0.8, this.z, 0, 0, 0, t.squibFuse / this.tempo)
          break
        }
        let k = 1
        if (!mayAttack && this.open && dist < 3.4 && Math.abs(dy) < 1.5 && this.detour <= 0) {
          // Waiting for a turn: circles just out of reach, like a Scrapper
          if (this.blockedFor > 0.15) { this.side = -this.side; this.blockedFor = 0 }
          const out = dist < 2.6 ? -0.6 : 0.2
          this.goX = (-dz / dist) * this.side + (dx / dist) * out; this.goZ = (dx / dist) * this.side + (dz / dist) * out
          k = 0.6
        }
        const l = Math.hypot(this.goX, this.goZ) || 1
        wx = (this.goX / l) * t.squibSpeed * k; wz = (this.goZ / l) * t.squibSpeed * k
        break
      }
      case 'fuse':
        if (this.time >= t.squibFuse) { this.goOff(ctx); return }
        break
    }
    this.move(wx, wz, this.state === 'fuse' ? 30 : 10, dt, ctx)
    // The circle is the whole truth, so it goes along if you shove the Squib away
    if (this.state === 'fuse') Object.assign(this.zone!, { x: this.x, y: this.y, z: this.z, fill: this.time / t.squibFuse })
    this.face(dist < 6 || this.state !== 'chase' ? Math.atan2(dx, dz) : Math.atan2(this.vx, this.vz), dt)
  }

  /** Its own fuse ran out: nobody's kill, so nobody is healed by it. */
  private goOff(ctx: FightContext): void {
    const { t, player: p } = ctx, z = this.zone!, up = p.y - (this.y + (p.x - this.x) * z.slopeX + (p.z - this.z) * z.slopeZ)
    this.damage(1e9)
    if (Math.hypot(p.x - this.x, p.z - this.z) < t.squibRadius && up < BLAST_HEIGHT && up > -1) ctx.hurt(t.squibDamage, this.x, this.z, true)
    ctx.summons.circle(this.x, this.y, this.z, t.squibRadius, t.squibDamage, BLAST_HEIGHT)
    ctx.boom(this.x, this.y, this.z)
  }
}
