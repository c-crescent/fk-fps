import type RAPIER from '@dimforge/rapier3d-compat'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import { Moves } from './moves'
import { GROUP, type Physics } from './physics'

export const PLAYER = { radius: 0.4, height: 1.8, eye: 1.62 }
/** For this long after leaving the ground, it still counts as standing on it. */
export const COYOTE = 0.09
const JUMP_BUFFER = 0.12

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
  /** Seconds until the next dash is ready. */
  dashJumpCooldown = 0
  /** Time left in the dash. */
  dashTimer = 0
  hp: number
  /** Temporary extra health, spent before anything else. */
  over = 0
  shield = 0
  /** Seconds left stunned by a shock trap: no moving, jumping or shooting. */
  stunFor = 0
  /** Speed at which something drags the player along, for one step. */
  pullX = 0; pullZ = 0
  /** Pushing through small machines right now. */
  crowded = false
  /** Big machines, set by the fight. */
  obstacles: readonly Obstacle[] = []
  /** Hides the sudden height change of stairs from the camera; decays to zero. */
  stepOffset = 0; prevStepOffset = 0

  /** Something machines go for instead of you, while `left` lasts: an illusion, or with `all` the spot where every one of them last saw you. */
  readonly lure = { x: 0, y: 0, z: 0, vx: 0, vz: 0, left: 0, all: false }

  /** The movement skill. */
  moves: Moves
  /** Multiplies running speed. */
  stride = 1
  /** Crowds do not slow you down. */
  sturdy = false
  airJumpsLeft = 0
  sinceGround = 0
  jumpBuffer = 0
  private readonly body: RAPIER.RigidBody
  private readonly collider: RAPIER.Collider
  private readonly want = { x: 0, y: 0, z: 0 }
  private readonly moved = { x: 0, y: 0, z: 0 }

  constructor(private physics: Physics, t: Tuning, spawn: readonly [number, number, number]) {
    const made = physics.addCapsule(PLAYER.radius, PLAYER.height, GROUP.player)
    this.body = made.body; this.collider = made.collider
    this.hp = t.health
    this.moves = new Moves(this, physics)
    this.teleport(spawn[0], spawn[1], spawn[2])
  }

  get colliderRef(): RAPIER.Collider { return this.collider }

  teleport(x: number, y: number, z: number): void {
    this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z
    this.vx = this.vy = this.vz = this.stepOffset = this.prevStepOffset = 0
    this.moves.reset(); this.stunFor = 0
    this.want.x = x; this.want.y = y + PLAYER.height / 2; this.want.z = z
    this.body.setTranslation(this.want, true)
    this.body.setNextKinematicTranslation(this.want)
  }
  /** Back on solid ground after a fall. Unlike teleport(), nothing recharges. */
  putBack(x: number, y: number, z: number): void {
    this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z
    this.vx = this.vy = this.vz = 0
    this.moves.halt(); this.place(x, y, z)
  }
  /** Puts the player somewhere on the next step, without ordinary movement. */
  place(x: number, y: number, z: number): void {
    this.x = x; this.y = y; this.z = z; this.grounded = false
    this.want.x = x; this.want.y = y + PLAYER.height / 2; this.want.z = z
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

    this.jumpBuffer = cmd.jump ? JUMP_BUFFER : Math.max(0, this.jumpBuffer - dt)
    if (!this.moves.step(cmd, wx, wz, t, dt, events)) {
      if (this.grounded) this.applyFriction(t, dt)
      this.accelerate(wx, wz, t.runSpeed * this.stride * (this.crowded && !this.sturdy ? t.crowdDrag : 1), this.grounded ? t.groundAccel : t.airAccel, dt)
      this.vy -= t.gravity * dt
    }
    if (this.moves.goBack(dt)) return

    if (this.jumpBuffer > 0 && this.dashTimer <= 0 && !this.moves.slamming) {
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
  accelerate(wx: number, wz: number, maxSpeed: number, accel: number, dt: number): void {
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
    // Nothing drags you into a pit
    if ((this.pullX || this.pullZ) && !this.physics.inPit(this.x + want.x + this.pullX * dt, this.z + want.z + this.pullZ * dt, PLAYER.radius + 0.15)) { want.x += this.pullX * dt; want.z += this.pullZ * dt }
    this.pullX = this.pullZ = 0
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
    if (this.dashTimer > 0 && Math.hypot(moved.x, moved.z) < 0.25 * t.dashJumpSpeed * dt) this.moves.blocked()
    // The room has no roof: an invisible limit above the walls keeps long leaps inside
    const mx = this.physics.walls.x - PLAYER.radius, mz = this.physics.walls.z - PLAYER.radius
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
