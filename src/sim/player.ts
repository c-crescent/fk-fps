import type RAPIER from '@dimforge/rapier3d-compat'
import { RANGE } from '../content/range'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import { GROUP, type Physics } from './physics'

export const PLAYER = { radius: 0.4, height: 1.8, eye: 1.62 }
const COYOTE = 0.09, JUMP_BUFFER = 0.12, DASH_BUFFER = 0.2

/** An upright box the player cannot walk into. */
export interface Obstacle {
  readonly blocks: boolean
  readonly x: number; readonly y: number; readonly z: number; readonly yaw: number
  readonly shape: { height: number; radius: number; halfWidth?: number; halfLength?: number }
}
const GAP = 0.03, MAX_PUSH = 0.16

/** `x,y,z` is the feet position. */
export class Player {
  x = 0; y = 0; z = 0
  px = 0; py = 0; pz = 0            // previous step, for smoothing between steps
  vx = 0; vy = 0; vz = 0
  grounded = false
  /** Seconds until the Dash Jump is ready again. */
  dashJumpCooldown = 0
  /** Time left in the dash. */
  dashTimer = 0
  hp: number
  /** Temporary extra health, spent before anything else. */
  over = 0
  shield = 0
  /** Pushing through small machines right now. */
  crowded = false
  /** Big machines, set by the fight. */
  obstacles: readonly Obstacle[] = []
  /** Hides the sudden height change of stairs from the camera; decays to zero. */
  stepOffset = 0; prevStepOffset = 0

  private airJumpsLeft = 0
  private dashX = 0; private dashZ = 0
  private sinceGround = 0
  private jumpBuffer = 0
  private dashBuffer = 0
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

    if (this.dashTimer <= 0) this.dashJumpCooldown = Math.max(0, this.dashJumpCooldown - dt)
    this.jumpBuffer = cmd.jump ? JUMP_BUFFER : Math.max(0, this.jumpBuffer - dt)

    // Starts from the ground only; a press just before landing still counts
    this.dashBuffer = cmd.movement ? DASH_BUFFER : Math.max(0, this.dashBuffer - dt)
    if (this.dashBuffer > 0 && this.dashJumpCooldown <= 0 && this.dashTimer <= 0 && (this.grounded || this.sinceGround < COYOTE)) {
      this.dashBuffer = 0
      // Towards the keys you hold, or straight ahead
      const l = Math.hypot(wx, wz)
      this.dashX = l > 0.01 ? wx / l : -sin
      this.dashZ = l > 0.01 ? wz / l : -cos
      this.dashTimer = t.dashJumpTime
      this.dashJumpCooldown = t.dashJumpCooldown     // starts counting once the dash is over
      events.push('dash')
    }
    if (this.dashTimer > 0) {
      this.dashTimer -= dt
      if (this.dashTimer < 1e-9) this.dashTimer = 0
      this.steerDash(wx, wz, t.dashJumpSteer * (Math.PI / 180) * dt)
      this.vx = this.dashX * t.dashJumpSpeed; this.vz = this.dashZ * t.dashJumpSpeed
      this.vy -= t.gravity * dt
      if (this.jumpBuffer > 0) {
        // Jump cancels the dash at any point and keeps its speed.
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

  /** Turns the dash towards the held keys, a limited amount per step. */
  private steerDash(wx: number, wz: number, most: number): void {
    if (Math.hypot(wx, wz) < 0.01) return
    const turn = Math.atan2(this.dashX * wz - this.dashZ * wx, this.dashX * wx + this.dashZ * wz)
    const a = Math.max(-most, Math.min(most, turn)), c = Math.cos(a), s = Math.sin(a), x = this.dashX
    this.dashX = x * c - this.dashZ * s; this.dashZ = x * s + this.dashZ * c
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

  /**
   * Bends this step's movement so it ends outside a big machine. Done here rather than by the physics library, which
   * refuses all movement once two moving bodies touch. Works from any starting point, so it can never hold the player.
   */
  private makeWay(o: Obstacle): void {
    const { want } = this, foot = this.y + want.y
    if (foot > o.y + o.shape.height || foot + PLAYER.height < o.y) return
    const s = Math.sin(o.yaw), c = Math.cos(o.yaw), dx = this.x + want.x - o.x, dz = this.z + want.z - o.z
    const side = dx * c - dz * s, along = dx * s + dz * c       // in the machine's own directions
    const hw = o.shape.halfWidth ?? o.shape.radius, hl = o.shape.halfLength ?? o.shape.radius, reach = PLAYER.radius + GAP
    const outS = Math.abs(side) - hw, outA = Math.abs(along) - hl
    let nS = 0, nA = 0, push: number
    if (outS > 0 || outA > 0) {
      const eS = Math.max(0, outS), eA = Math.max(0, outA), d = Math.hypot(eS, eA)
      push = reach - d
      if (push <= 0) return
      nS = (eS / d) * Math.sign(side); nA = (eA / d) * Math.sign(along)
    } else if (outS > outA) { nS = side < 0 ? -1 : 1; push = reach - outS } else { nA = along < 0 ? -1 : 1; push = reach - outA }
    push = Math.min(push, MAX_PUSH)
    const nx = nS * c + nA * s, nz = nA * c - nS * s
    want.x += nx * push; want.z += nz * push
    const into = this.vx * nx + this.vz * nz
    if (into < 0) { this.vx -= into * nx; this.vz -= into * nz }
  }

  private move(t: Tuning, dt: number, events: EventQueue): void {
    const { want, moved } = this
    const wasGrounded = this.grounded, fallSpeed = -this.vy
    want.x = this.vx * dt; want.y = this.vy * dt; want.z = this.vz * dt
    const kcc = this.physics.playerController
    // Pressing down into the floor makes the controller drop a step now and then; its ground snap already holds us down
    if (wasGrounded && this.vy <= 0) want.y = 0
    for (const o of this.obstacles) if (o.blocks) this.makeWay(o)
    kcc.computeColliderMovement(this.collider, want, undefined, GROUP.playerMoves)
    kcc.computedMovement(moved)
    moved.y = this.physics.keepAbove(this.x + moved.x, this.y, this.z + moved.z, moved.y)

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
    // Running flat into a wall ends the dash instead of pinning you there
    if (this.dashTimer > 0 && Math.hypot(moved.x, moved.z) < 0.25 * t.dashJumpSpeed * dt) this.dashTimer = 0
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
