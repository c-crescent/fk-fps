import type RAPIER from '@dimforge/rapier3d-compat'
import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import type { Nav } from './nav'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'

export const SCRAPPER = { radius: 0.4, height: 1.2, headY: 1.18, headRadius: 0.28 }
const GRAVITY = 27, THINK_EVERY = 10

export type ScrapperState = 'off' | 'spawn' | 'chase' | 'windup' | 'lunge' | 'recover'

/** Small melee machine: runs you down, winds up briefly, then lunges where you were standing. */
export class Scrapper {
  x = 0; y = -50; z = 0; px = 0; py = -50; pz = 0
  yaw = 0; pyaw = 0
  hp = 0
  flash = 0
  state: ScrapperState = 'off'
  /** Seconds spent in the current state. */
  time = 0
  /** Distance walked, for leg animation. */
  stride = 0
  readonly body: RAPIER.RigidBody
  readonly torso: RAPIER.Collider
  readonly head: RAPIER.Collider
  private vx = 0; private vy = 0; private vz = 0
  private goX = 0; private goZ = 0
  private lungeX = 0; private lungeZ = 0
  private hasHit = false
  private side = 1
  private checkX = 0; private checkZ = 0; private checkTime = 0; private detour = 0
  private readonly want = { x: 0, y: 0, z: 0 }
  private readonly moved = { x: 0, y: 0, z: 0 }

  constructor(private physics: Physics, private rng: Rng, private index: number) {
    const made = physics.addCapsule(SCRAPPER.radius, SCRAPPER.height, GROUP.enemy)
    this.body = made.body; this.torso = made.collider
    this.head = physics.addBall(made.body, SCRAPPER.headRadius, SCRAPPER.headY - SCRAPPER.height / 2, GROUP.enemy)
    this.solid(false)
  }

  get alive(): boolean { return this.state !== 'off' }
  get attacking(): boolean { return this.state === 'windup' || this.state === 'lunge' }
  private solid(on: boolean): void { this.torso.setEnabled(on); this.head.setEnabled(on) }
  private enter(s: ScrapperState): void { this.state = s; this.time = 0 }

  spawn(x: number, y: number, z: number, t: Tuning): void {
    this.x = this.px = this.checkX = x; this.y = this.py = y + 0.03; this.z = this.pz = this.checkZ = z
    this.vx = this.vy = this.vz = this.flash = this.detour = this.checkTime = 0
    this.hp = t.scrapperHealth
    this.side = this.rng.next() < 0.5 ? -1 : 1
    this.enter('spawn'); this.solid(true); this.sync(true)
  }
  remove(): void { this.enter('off'); this.solid(false) }

  /** Returns true if this hit destroyed it. */
  damage(amount: number): boolean {
    if (!this.alive) return false
    this.hp -= amount; this.flash = 1
    if (this.hp > 0) return false
    this.remove()
    return true
  }

  /** `mayAttack` is the director's permission. Returns the damage dealt to the player on this step. */
  step(dt: number, tick: number, t: Tuning, nav: Nav, p: Player, others: readonly Scrapper[], mayAttack: boolean, events: EventQueue): number {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw
    this.flash = Math.max(0, this.flash - dt * 8)
    this.time += dt
    const dx = p.x - this.x, dz = p.z - this.z, dy = p.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    let wx = 0, wz = 0, grip = 12, dealt = 0

    switch (this.state) {
      case 'spawn':
        if (this.time > 0.45) this.enter('chase')
        break
      case 'chase': {
        if (mayAttack && dist < t.scrapperRange && dy > -1.2 && dy < 2.2) {
          this.enter('windup'); events.push('windup', this.x, this.y + 0.8, this.z)
          break
        }
        if ((tick + this.index) % THINK_EVERY === 0) this.think(nav, p, dist, dx, dz)
        let k = 1
        if (dist < 3.4 && Math.abs(dy) < 1.5 && this.detour <= 0) {
          // Waiting for a turn: circle just out of reach instead of piling up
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
          this.vy = Math.sqrt(2 * GRAVITY * Math.max(0.12, Math.min(1.6, dy + 0.1)))
          this.hasHit = false
          this.enter('lunge'); events.push('lunge', this.x, this.y + 0.6, this.z)
        }
        break
      case 'lunge':
        wx = this.lungeX * 13; wz = this.lungeZ * 13; grip = 60
        if (!this.hasHit && dist < PLAYER.radius + SCRAPPER.radius + 0.3 && dy > -1.3 && dy < 1.2) {
          this.hasHit = true; dealt = t.scrapperDamage
        }
        if (this.time > 0.22) this.enter('recover')
        break
      case 'recover':
        grip = 7
        if (this.time > 0.6) this.enter('chase')
        break
      case 'off': return 0
    }

    // Keep apart from each other and from the player's body
    if (this.state !== 'lunge') {
      for (const o of others) {
        if (o === this || !o.alive) continue
        const ox = this.x - o.x, oz = this.z - o.z, d2 = ox * ox + oz * oz
        if (d2 > 1.2 || d2 < 1e-6 || Math.abs(this.y - o.y) > 1) continue
        const d = Math.sqrt(d2), push = (1.1 - d) * 9
        wx += (ox / d) * push; wz += (oz / d) * push
      }
    }
    const touch = PLAYER.radius + SCRAPPER.radius + 0.06
    if (dist < touch && dy > -1.7 && dy < 1) {
      const push = (touch - dist) * 40
      wx = -(dx / dist) * push; wz = -(dz / dist) * push; grip = 60
    }

    const e = 1 - Math.exp(-grip * dt)
    this.vx += (wx - this.vx) * e; this.vz += (wz - this.vz) * e
    this.vy -= GRAVITY * dt
    const { want, moved } = this
    want.x = this.vx * dt; want.y = this.vy * dt; want.z = this.vz * dt
    const kcc = this.physics.botController
    kcc.computeColliderMovement(this.torso, want, undefined, GROUP.enemyMoves)
    kcc.computedMovement(moved)
    if (this.vy <= 0 && kcc.computedGrounded()) this.vy = 0
    else if (this.vy > 0 && moved.y < want.y * 0.5) this.vy = 0
    this.x += moved.x; this.y += moved.y; this.z += moved.z
    this.stride += Math.hypot(moved.x, moved.z)

    const face = this.state === 'lunge' ? Math.atan2(this.lungeX, this.lungeZ)
      : dist < 6 || this.state !== 'chase' ? Math.atan2(dx, dz) : Math.atan2(this.vx, this.vz)
    const turn = face - this.yaw
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 12)
    this.sync(false)
    return dealt
  }

  private think(nav: Nav, p: Player, dist: number, dx: number, dz: number): void {
    const dt = THINK_EVERY / 120
    this.checkTime += dt; this.detour -= dt
    if (this.checkTime > 0.8) {
      // Hardly moved while trying to reach the player: step sideways for a moment
      if (dist > 4 && Math.hypot(this.x - this.checkX, this.z - this.checkZ) < 0.5) {
        this.detour = 0.4; this.side = -this.side
        const a = this.rng.next() * Math.PI * 2
        this.goX = Math.sin(a); this.goZ = Math.cos(a)
      }
      this.checkX = this.x; this.checkZ = this.z; this.checkTime = 0
    }
    if (this.detour > 0) return
    if (dist < 14 && Math.abs(p.y - this.y) < 1.5 && nav.clear(this.x, this.y, this.z, p.x, p.z)) { this.goX = dx; this.goZ = dz; return }
    const here = nav.nodeAt(this.x, this.y, this.z)
    if (here < 0) { this.goX = -this.x; this.goZ = -this.z; return }
    let to = nav.next[here]!
    if (to < 0) { this.goX = dx; this.goZ = dz; return }
    // Look a little further ahead when the way is straight, which rounds off the grid's corners
    for (let i = 0; i < 3; i++) {
      const further = nav.next[to]!
      if (further < 0 || !nav.clear(this.x, this.y, this.z, nav.x[further]!, nav.z[further]!)) break
      to = further
    }
    this.goX = nav.x[to]! - this.x; this.goZ = nav.z[to]! - this.z
  }

  private sync(jump: boolean): void {
    this.want.x = this.x; this.want.y = this.y + SCRAPPER.height / 2; this.want.z = this.z
    if (jump) this.body.setTranslation(this.want, true)
    this.body.setNextKinematicTranslation(this.want)
  }
}
