import type { Tuning } from '../content/tuning'
import { Shooter } from './gunner'
import type { FightContext, Shape } from './machine'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.4, height: 2.3, headY: 2.4, headRadius: 0.29 }
export const RIFLE = { up: 1.75, forward: 1.5 }
const CHEST = 1.05, THICK = 0.06
/** The line blinks for this long before the shot. */
export const BLINK = 0.5
/** Out of its sight for this long, it gives up the shot. */
const PATIENCE = 0.35
export type SniperState = 'spawn' | 'move' | 'aim' | 'recover'

/**
 * Keeps far away and hits the instant it fires: there is no shot to dodge. Its line slides after you, slower than you run, so running one way or
 * getting behind something is safe, while standing still or hopping back and forth is not. The opposite of the Lancer, which shoots ahead of you.
 */
export class Sniper extends Shooter {
  readonly kind = 'sniper'
  protected readonly muzzle = RIFLE.up
  state: SniperState = 'spawn'
  /** The line of fire, from the muzzle until the room stops it. */
  readonly ray = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, length: 0 }
  private rest = 0
  private blind = 0
  private readonly spot = { x: 0, y: 0, z: 0 }

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }
  get attacking(): boolean { return this.alive && this.state === 'aim' }
  protected begin(t: Tuning): void { this.hp = t.sniperHealth; this.sees = false; this.rest = this.rng.range(0.5, 1.5); this.enter('spawn') }
  protected override interrupt(): void { if (this.attacking) this.enter('move') }
  private enter(s: SniperState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, events, player: p } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt * this.tempo)
    const dx = at.x - this.x, dz = at.z - this.z, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0, grip = 9

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.45) this.enter('move')
        break
      case 'move':
        if (this.shouldThink(ctx.tick)) this.decide(ctx, dx, dz, dist, t.sniperRange)
        if (mayAttack && this.sees && this.rest <= 0) {
          this.enter('aim'); this.blind = 0
          Object.assign(this.spot, { x: at.x, y: at.y + CHEST, z: at.z }); this.point(ctx)
          events.push('snipe', this.x, this.y + RIFLE.up, this.z, 0, 0, 0, t.sniperAim / this.tempo)
          break
        }
        wx = this.wishX * t.sniperSpeed; wz = this.wishZ * t.sniperSpeed
        break
      case 'aim': {
        grip = 14
        const s = this.spot, x = at.x - s.x, y = at.y + CHEST - s.y, z = at.z - s.z, d = Math.hypot(x, y, z), k = Math.min(1, (t.sniperTrack * dt * this.tempo) / (d || 1))
        s.x += x * k; s.y += y * k; s.z += z * k
        this.point(ctx)
        this.blind = this.physics.sees(this.x, this.y + RIFLE.up, this.z, at.x, at.y + PLAYER.eye * 0.75, at.z) ? 0 : this.blind + dt
        if (this.blind > PATIENCE) { this.rest = 0.8; this.enter('move'); break }
        const hot = t.sniperAim - BLINK
        if (this.time >= hot && this.time - dt * this.tempo < hot) events.push('snipeHot', this.x, this.y + RIFLE.up, this.z)
        if (this.time >= t.sniperAim) {
          const r = this.ray
          if (this.touches(p)) ctx.hurt(t.sniperDamage, this.x, this.z, true)
          ctx.summons.beam(r, THICK, t.sniperDamage)
          events.push('crack', r.x + r.dx * r.length, r.y + r.dy * r.length, r.z + r.dz * r.length, r.dx, r.dy, r.dz, r.length)
          this.rest = t.sniperRest * this.rng.range(0.85, 1.25)
          this.side = this.rng.next() < 0.5 ? -1 : 1
          this.enter('recover')
        }
        break
      }
      case 'recover':
        if (this.time > 0.6) this.enter('move')
        break
    }
    this.move(wx, wz, grip, dt, ctx)
    const r = this.ray
    this.face(this.attacking ? Math.atan2(r.dx, r.dz) : this.sees || this.state !== 'move' ? Math.atan2(dx, dz) : Math.atan2(this.vx, this.vz), dt)
  }

  /** From the rifle through the spot it aims at. */
  private point(ctx: FightContext): void {
    const s = this.spot, r = this.ray, flat = Math.hypot(s.x - this.x, s.z - this.z) || 1, out = Math.min(RIFLE.forward, flat * 0.5)
    r.x = this.x + ((s.x - this.x) / flat) * out; r.y = this.y + RIFLE.up; r.z = this.z + ((s.z - this.z) / flat) * out
    const dx = s.x - r.x, dy = s.y - r.y, dz = s.z - r.z, l = Math.hypot(dx, dy, dz) || 1
    r.dx = dx / l; r.dy = dy / l; r.dz = dz / l
    r.length = ctx.physics.wallDistance(r.x, r.y, r.z, r.dx, r.dy, r.dz, 90)
  }
  private touches(p: Player): boolean {
    const r = this.ray
    let y = p.y + PLAYER.height / 2, d = 99
    for (let i = 0; i < 2; i++) {
      const k = Math.max(0, Math.min(r.length, (p.x - r.x) * r.dx + (y - r.y) * r.dy + (p.z - r.z) * r.dz)), by = r.y + r.dy * k
      y = Math.max(p.y + PLAYER.radius, Math.min(p.y + PLAYER.height - PLAYER.radius, by))
      d = Math.hypot(p.x - r.x - r.dx * k, y - by, p.z - r.z - r.dz * k)
    }
    return d < PLAYER.radius + THICK
  }
}
