import type { Tuning } from '../content/tuning'
import { Machine, type FightContext, type Shape } from './machine'
import type { Nav } from './nav'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'

const SHAPE: Shape = { radius: 0.85, height: 1.75, headY: 2.05, headRadius: 0.4, headForward: 0.1, halfWidth: 1.05, halfLength: 1.05 }
/** The cannon that serves as its head: always tilted this far from straight up, in radians. */
export const CANNON = { y: SHAPE.headY, z: SHAPE.headForward!, tilt: 0.45, half: 0.7 }
const HULL = { y: 1.05, h: 0.6 }
/** Closer than this it cannot aim. Farther than FAR it comes nearer. */
export const NEAR = 7
const FAR = 24
/** How far ahead of a running player each shell of a salvo aims: where you are, then more and more where you are going. */
const LEADS = [0, 0.4, 0.75]
const MUZZLE = { up: CANNON.y + Math.cos(CANNON.tilt) * CANNON.half, forward: CANNON.z + Math.sin(CANNON.tilt) * CANNON.half }
export type MortarState = 'spawn' | 'walk' | 'load' | 'fire'

/** Squat artillery: keeps its distance and lobs shells over cover onto marked floor. Its head is a cannon aimed at the sky. */
export class Mortar extends Machine {
  readonly kind = 'mortar'
  state: MortarState = 'spawn'
  /** 1 right after a shot, fades to 0. */
  kick = 0
  private rest = 0
  private shots = 0
  private backing = false

  constructor(physics: Physics, rng: Rng, index: number) {
    super(physics, rng, index, SHAPE)
    this.hull = physics.addBox(this.body, SHAPE.halfWidth!, HULL.h, SHAPE.halfLength!, GROUP.heavy)
    this.hull.setTranslationWrtParent({ x: 0, y: HULL.y - SHAPE.height / 2, z: 0 })
    this.hull.setEnabled(false)
    // The whole cannon is the weak point, not just a ball in the middle of it
    this.head.setShape(physics.capsuleShape(CANNON.half - SHAPE.headRadius, SHAPE.headRadius))
    this.head.setRotationWrtParent({ x: Math.sin(CANNON.tilt / 2), y: 0, z: 0, w: Math.cos(CANNON.tilt / 2) })
  }

  get attacking(): boolean { return this.alive && (this.state === 'load' || this.state === 'fire') }
  protected begin(t: Tuning): void { this.hp = t.mortarHealth; this.rest = 0.8; this.kick = 0; this.backing = false; this.enter('spawn') }
  /** Shells it has already fired still come down. */
  protected override interrupt(): void { if (this.attacking) { this.enter('walk'); this.planted = false } }
  private enter(s: MortarState): void { this.state = s; this.time = 0 }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.fooled ? ctx.ghost : p
    this.tickTimers(dt)
    this.rest = Math.max(0, this.rest - dt * this.tempo); this.kick = Math.max(0, this.kick - dt * 4)
    const dx = at.x - this.x, dz = at.z - this.z, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.6) this.enter('walk')
        break
      case 'walk': {
        if (mayAttack && this.rest <= 0 && dist > NEAR) {
          this.shots = 0; this.enter('load'); events.push('load', this.x, this.y + 1.5, this.z)
          break
        }
        if (this.shouldThink(ctx.tick)) {
          const near = Math.hypot(p.x - this.x, p.z - this.z)
          this.backing = near < NEAR + 3
          if (this.backing) this.backOff(ctx.bigNav, p, near)
          // The last one standing comes out of hiding, so that you never have to look for it
          else if (dist > FAR || (ctx.machines.every((m) => m === this || !m.alive) && !this.physics.sees(this.x, this.y + 1.5, this.z, p.x, p.y + PLAYER.eye * 0.75, p.z))) this.followPath(ctx.bigNav, p)
          else this.goX = this.goZ = 0
        }
        const l = Math.hypot(this.goX, this.goZ)
        if (l > 0.01) { wx = (this.goX / l) * t.mortarSpeed; wz = (this.goZ / l) * t.mortarSpeed }
        break
      }
      case 'load':
        if (this.time >= t.mortarWindup) this.enter('fire')
        break
      case 'fire':
        if (this.time >= this.shots * t.mortarGap) {
          const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
          const x = this.x + s * MUZZLE.forward, y = this.y + MUZZLE.up, z = this.z + c * MUZZLE.forward
          ctx.lob(x, y, z, LEADS[this.shots % LEADS.length]!, at)
          events.push('lob', x, y, z)
          this.kick = 1
          if (++this.shots >= t.mortarShells) { this.rest = t.mortarRest * this.rng.range(0.9, 1.2); this.enter('walk') }
        }
        break
    }
    if (this.overlap(p, this.x + wx * dt, this.z + wz * dt, this.yaw) > this.overlap(p, this.x, this.z, this.yaw)) wx = wz = 0
    this.planted = this.attacking
    this.move(wx, wz, 7, dt, ctx, false)
    const before = this.yaw, was = this.overlap(p, this.x, this.z, before)
    this.face(Math.atan2(dx, dz), dt, 3)
    if (this.overlap(p, this.x, this.z, this.yaw) > was) this.yaw = before
  }

  /** Picks the walkable direction that gains the most distance; stays put when cornered. */
  private backOff(nav: Nav, p: Player, dist: number): void {
    this.goX = this.goZ = 0
    let best = dist + 0.3
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = Math.sin(a) * 2.5, z = Math.cos(a) * 2.5
      const d = Math.hypot(p.x - this.x - x, p.z - this.z - z)
      if (d > best && nav.clear(this.x, this.y, this.z, this.x + x, this.z + z)) { best = d; this.goX = x; this.goZ = z }
    }
  }
}
