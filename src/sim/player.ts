import type RAPIER from '@dimforge/rapier3d-compat'
import { RANGE } from '../content/range'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import { GROUP, type Physics } from './physics'

export const PLAYER = { radius: 0.4, height: 1.8, eye: 1.62 }
const COYOTE = 0.09, JUMP_BUFFER = 0.12

/** `x,y,z` is the feet position. */
export class Player {
  x = 0; y = 0; z = 0
  px = 0; py = 0; pz = 0            // previous step, for smoothing between steps
  vx = 0; vy = 0; vz = 0
  grounded = false
  /** Seconds until the Dash Jump is ready again. */
  dashJumpCooldown = 0
  /** Time left in the flat first half of a Dash Jump. */
  dashTimer = 0
  hp: number
  /** Pushing through small machines right now. */
  crowded = false
  /** Hides the sudden height change of stairs from the camera; decays to zero. */
  stepOffset = 0; prevStepOffset = 0

  private airJumpsLeft = 0
  private dashX = 0; private dashZ = 0
  private sinceGround = 0
  private jumpBuffer = 0
  private readonly body: RAPIER.RigidBody
  private readonly collider: RAPIER.Collider
  private readonly want = { x: 0, y: 0, z: 0 }
  private readonly moved = { x: 0, y: 0, z: 0 }

  constructor(private physics: Physics, t: Tuning, spawn: readonly [number, number, number]) {
    const made = physics.addCapsule(PLAYER.radius, PLAYER.height, GROUP.player)
    this.body = made.body; this.collider = made.collider
    this.hp = t.health
    this.teleport(spawn[0], spawn[1], spawn[2])
  }

  get colliderRef(): RAPIER.Collider { return this.collider }

  teleport(x: number, y: number, z: number): void {
    this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z
    this.vx = this.vy = this.vz = this.dashJumpCooldown = this.dashTimer = this.stepOffset = this.prevStepOffset = 0
    this.want.x = x; this.want.y = y + PLAYER.height / 2; this.want.z = z
    this.body.setTranslation(this.want, true)
    this.body.setNextKinematicTranslation(this.want)
  }

  step(cmd: Command, t: Tuning, dt: number, events: EventQueue): void {
    this.px = this.x; this.py = this.y; this.pz = this.z
    this.prevStepOffset = this.stepOffset
    this.stepOffset *= Math.exp(-14 * dt)

    const sin = Math.sin(cmd.yaw), cos = Math.cos(cmd.yaw)
    let wx = -sin * cmd.forward + cos * cmd.right
    let wz = -cos * cmd.forward - sin * cmd.right
    const wl = Math.hypot(wx, wz)
    if (wl > 1) { wx /= wl; wz /= wl }

    this.dashJumpCooldown = Math.max(0, this.dashJumpCooldown - dt)
    this.jumpBuffer = cmd.jump ? JUMP_BUFFER : Math.max(0, this.jumpBuffer - dt)

    if (cmd.movement && this.dashJumpCooldown <= 0) {
      // Towards the keys you hold, or straight ahead
      const l = Math.hypot(wx, wz)
      this.dashX = l > 0.01 ? wx / l : -sin
      this.dashZ = l > 0.01 ? wz / l : -cos
      this.dashTimer = t.dashJumpRun
      this.dashJumpCooldown = t.dashJumpCooldown
      events.push('dash')
    }
    if (this.dashTimer > 0) {
      // First half: a flat burst. It always ends in a jump that keeps its speed; pressing jump only ends it early.
      this.dashTimer -= dt
      this.vx = this.dashX * t.dashJumpSpeed; this.vz = this.dashZ * t.dashJumpSpeed; this.vy = 0
      if (this.dashTimer <= 1e-9 || this.jumpBuffer > 0) {
        this.dashTimer = this.jumpBuffer = 0
        this.vy = Math.sqrt(2 * t.gravity * t.dashJumpHeight)
        this.sinceGround = COYOTE
        this.grounded = false
        events.push('leap')
      }
    } else {
      if (this.grounded) this.applyFriction(t, dt)
      this.accelerate(wx, wz, t.runSpeed * (this.crowded ? t.crowdDrag : 1), this.grounded ? t.groundAccel : t.airAccel, dt)
      this.vy -= t.gravity * dt
    }

    if (this.jumpBuffer > 0) {
      const fromGround = this.grounded || this.sinceGround < COYOTE
      if (fromGround || this.airJumpsLeft > 0) {
        if (!fromGround) this.airJumpsLeft--
        this.vy = Math.sqrt(2 * t.gravity * t.jumpHeight)
        this.jumpBuffer = 0
        this.sinceGround = COYOTE
        this.grounded = false
        events.push(fromGround ? 'jump' : 'airjump')
      }
    }

    this.move(t, dt, events)
  }

  private applyFriction(t: Tuning, dt: number): void {
    const speed = Math.hypot(this.vx, this.vz)
    if (speed < 0.01) { this.vx = this.vz = 0; return }
    const k = Math.max(0, speed - Math.max(speed, 2) * t.friction * dt) / speed
    this.vx *= k; this.vz *= k
  }

  /** Pushes towards the wished direction but never slows existing momentum, so leaps carry. */
  private accelerate(wx: number, wz: number, maxSpeed: number, accel: number, dt: number): void {
    const l = Math.hypot(wx, wz)
    if (l < 0.01) return
    const target = maxSpeed * l, dx = wx / l, dz = wz / l
    const room = target - (this.vx * dx + this.vz * dz)
    if (room <= 0) return
    const add = Math.min(accel * target * dt, room)
    const before = Math.hypot(this.vx, this.vz)
    this.vx += dx * add; this.vz += dz * add
    // Turning may not add speed beyond the faster of current speed and run speed
    const after = Math.hypot(this.vx, this.vz), cap = Math.max(before, maxSpeed)
    if (after > cap) { this.vx *= cap / after; this.vz *= cap / after }
  }

  private move(t: Tuning, dt: number, events: EventQueue): void {
    const { want, moved } = this
    const wasGrounded = this.grounded, fallSpeed = -this.vy
    want.x = this.vx * dt; want.y = this.vy * dt; want.z = this.vz * dt
    const kcc = this.physics.playerController
    kcc.computeColliderMovement(this.collider, want, undefined, GROUP.playerMoves)
    kcc.computedMovement(moved)

    // Remove speed into walls we actually stopped against (steps we climbed do not count)
    for (let i = 0, n = kcc.numComputedCollisions(); i < n; i++) {
      const c = kcc.computedCollision(i)
      if (!c) continue
      const nx = c.normal1.x, nz = c.normal1.z
      if (Math.abs(c.normal1.y) > 0.3) continue
      const into = this.vx * nx + this.vz * nz
      if (into >= 0) continue
      if (moved.x * nx + moved.z * nz < 0.5 * into * dt) continue
      this.vx -= into * nx; this.vz -= into * nz
    }
    if (this.vy > 0 && moved.y < want.y * 0.5) this.vy = 0

    this.x += moved.x; this.y += moved.y; this.z += moved.z
    // The room has no roof: an invisible limit above the walls keeps long leaps inside
    const mx = RANGE.walls.x - PLAYER.radius, mz = RANGE.walls.z - PLAYER.radius
    if (Math.abs(this.x) > mx) { this.x = Math.sign(this.x) * mx; this.vx = 0 }
    if (Math.abs(this.z) > mz) { this.z = Math.sign(this.z) * mz; this.vz = 0 }
    this.grounded = this.vy <= 0 && kcc.computedGrounded()

    if (this.grounded) {
      if (!wasGrounded && fallSpeed > 3) events.push('land', this.x, this.y, this.z, 0, 1, 0, fallSpeed)
      const rise = moved.y
      if (wasGrounded && Math.abs(rise) > 0.06) this.stepOffset = Math.max(-0.5, Math.min(0.5, this.stepOffset - rise))
      this.vy = 0
      this.sinceGround = 0
      this.airJumpsLeft = t.airJumps
    } else this.sinceGround += dt

    want.x = this.x; want.y = this.y + PLAYER.height / 2; want.z = this.z
    this.body.setNextKinematicTranslation(want)
  }
}
