import type RAPIER from '@dimforge/rapier3d-compat'
import type { TargetSpec } from '../content/range'
import { RANGE } from '../content/range'
import { GROUP, type Physics } from './physics'
import type { Rng } from './rng'

export const TARGET = { radius: 0.42, height: 1.5, headY: 1.62, headRadius: 0.25, hp: 100, respawn: 1.6 }

/** A training dummy: stands still, slides on a rail, or roams the room (stress test). */
export class Target {
  x = 0; y = 0; z = 0; px = 0; py = 0; pz = 0
  yaw = 0; pyaw = 0
  hp = TARGET.hp
  alive = true
  /** 1 right after a hit, fades to 0. */
  flash = 0
  /** Grows 0 to 1 after respawning. */
  grow = 1
  get floating(): boolean { return this.spec?.kind === 'rail' && !!this.spec.floating }
  readonly body: RAPIER.RigidBody
  readonly torso: RAPIER.Collider
  readonly head: RAPIER.Collider
  private timer = 0
  private phase = 0
  private vy = 0
  private goalX = 0; private goalZ = 0; private goalTime = 0
  private readonly v = { x: 0, y: 0, z: 0 }
  private readonly m = { x: 0, y: 0, z: 0 }

  constructor(private physics: Physics, private rng: Rng, private spec: TargetSpec | null, x: number, z: number) {
    const made = physics.addCapsule(TARGET.radius, TARGET.height, GROUP.heavy)
    this.body = made.body; this.torso = made.collider
    this.head = physics.addBall(made.body, TARGET.headRadius, TARGET.headY - TARGET.height / 2, GROUP.heavy)
    if (spec) this.place(...spec.at)
    else this.place(x, 0.05, z)
    if (spec?.kind === 'rail') this.phase = rng.next()
  }

  private place(x: number, y: number, z: number): void {
    this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z
    this.syncBody(true)
  }

  private syncBody(jump = false): void {
    this.v.x = this.x; this.v.y = this.y + TARGET.height / 2; this.v.z = this.z
    if (jump) this.body.setTranslation(this.v, true)
    this.body.setNextKinematicTranslation(this.v)
  }

  /** Returns true if this hit destroyed it. */
  damage(amount: number): boolean {
    if (!this.alive) return false
    this.hp -= amount
    this.flash = 1
    if (this.hp > 0) return false
    this.alive = false
    this.timer = TARGET.respawn
    this.setSolid(false)
    return true
  }

  private setSolid(on: boolean): void { this.torso.setEnabled(on); this.head.setEnabled(on) }

  /** Returns true on the step it comes back. */
  step(dt: number, playerX: number, playerZ: number): boolean {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw
    this.flash = Math.max(0, this.flash - dt * 8)
    this.grow = Math.min(1, this.grow + dt * 5)
    let back = false
    if (!this.alive) {
      this.timer -= dt
      if (this.timer <= 0 && Math.hypot(this.x - playerX, this.z - playerZ) > 2.5) {
        this.alive = back = true
        this.hp = TARGET.hp; this.grow = 0; this.flash = 0
        this.setSolid(true)
      }
    }
    if (this.spec?.kind === 'rail') this.stepRail(dt)
    else if (!this.spec && this.alive) this.stepRoam(dt)
    if (this.spec) this.yaw = this.pyaw = Math.atan2(playerX - this.x, playerZ - this.z)
    return back
  }

  private stepRail(dt: number): void {
    const s = this.spec as Extract<TargetSpec, { kind: 'rail' }>
    const len = Math.hypot(s.to[0] - s.at[0], s.to[1] - s.at[1], s.to[2] - s.at[2])
    this.phase = (this.phase + (s.speed * dt) / (2 * len)) % 1
    const k = 1 - Math.abs(this.phase * 2 - 1)
    const e = k * k * (3 - 2 * k) * 0.35 + k * 0.65
    this.x = s.at[0] + (s.to[0] - s.at[0]) * e
    this.y = s.at[1] + (s.to[1] - s.at[1]) * e
    this.z = s.at[2] + (s.to[2] - s.at[2]) * e
    this.syncBody()
  }

  private stepRoam(dt: number): void {
    this.goalTime -= dt
    let dx = this.goalX - this.x, dz = this.goalZ - this.z
    if (this.goalTime <= 0 || dx * dx + dz * dz < 1) {
      this.goalX = this.rng.range(-RANGE.bounds.x, RANGE.bounds.x)
      this.goalZ = this.rng.range(-RANGE.bounds.z, RANGE.bounds.z)
      this.goalTime = this.rng.range(1.5, 4)
      dx = this.goalX - this.x; dz = this.goalZ - this.z
    }
    const l = Math.hypot(dx, dz) || 1, speed = 5.5
    this.vy -= 27 * dt
    this.v.x = (dx / l) * speed * dt; this.v.y = this.vy * dt; this.v.z = (dz / l) * speed * dt
    const kcc = this.physics.botController
    kcc.computeColliderMovement(this.torso, this.v)
    kcc.computedMovement(this.m)
    if (kcc.computedGrounded()) this.vy = 0
    this.x += this.m.x; this.y += this.m.y; this.z += this.m.z
    const turn = Math.atan2(dx, dz) - this.yaw
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 9)
    this.syncBody()
  }
}
