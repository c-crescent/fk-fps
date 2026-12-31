import type { Tuning } from '../content/tuning'
import { MOVES, ROLL } from '../content/upgrades'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Physics } from './physics'
import { COYOTE, type Player } from './player'

const DASH_BUFFER = 0.2

/** The movement skill: a plain dash, and everything its upgrade tree turns it into. */
export class Moves {
  /** Dashes ready to use. */
  stock = 1
  /** Jet pack fuel, 0 to 1. */
  fuel = 1
  thrusting = false
  climbing = false
  /** Travelling back to where the dash started. */
  returning = false
  /** Set on the step a skill is used; whoever reads it clears it. */
  used = false
  /** Deadeye's basic skill: works like the dash, but shorter, quicker and low to the ground. */
  roll = false
  /** On the way down in a Slam, and the height it began at. */
  slamming = false
  private slamFrom = 0
  /** Something the skill left on you still lasts, such as Afterguard. */
  lasting = false
  /** Rebound: seconds left to jump back up, and how high. */
  private reboundFor = 0; private reboundHeight = 0
  private nodes: ReadonlySet<string> = new Set()
  private buffer = 0
  private dirX = 0; private dirZ = 0
  private inAir = false; private airDashed = false
  /** An air dash adds to the speed you already have. */
  private airSpeed = 0
  private startY = 0
  /** Seconds left to go back, and where you have been since the dash began (x, y, z triples). */
  private returnFor = 0
  private readonly trail: number[] = []
  /** Seconds of flight left without fuel. */
  private flight = 0
  /** Ran out of fuel: needs a fresh press, so holding on does not splutter. */
  private dry = false
  private sinceJet = 9; private sinceUse = 9; private puff = 0

  constructor(private p: Player, private physics: Physics) {}

  /** Call whenever the build changes. */
  learn(path: readonly string[]): void { this.nodes = new Set(path); this.reset() }
  reset(): void {
    this.stock = this.most; this.fuel = 1; this.buffer = this.returnFor = this.flight = this.reboundFor = 0
    this.p.dashTimer = this.p.dashJumpCooldown = 0
    this.thrusting = this.climbing = this.returning = this.inAir = this.airDashed = this.slamming = this.lasting = false
    this.trail.length = 0
  }

  /** Ends whatever is going on, without giving anything back. */
  halt(): void { this.p.dashTimer = this.returnFor = this.flight = this.reboundFor = 0; this.climbing = this.returning = this.thrusting = this.slamming = false; this.trail.length = 0 }
  private has(id: string): boolean { return this.nodes.has(id) }
  /** The skill or something it started is still going on, a second press included. The wait only counts once it is over. */
  get busy(): boolean { return this.p.dashTimer > 0 || this.flight > 0 || this.slamming || this.returnFor > 0 || this.returning || this.reboundFor > 0 || this.lasting }
  get most(): number { return this.has('rollThree') ? 3 : this.has('rollTwo') || this.has('leapCharge') || this.has('farCharge') ? 2 : 1 }
  /** In the middle of a roll that nothing can hurt. */
  get safe(): boolean { return this.p.dashTimer > 0 && this.has('rollSafe') }
  private get jet(): boolean { return this.has('jetPack') }
  private get timed(): boolean { return this.has('jetTimed') }
  private dashTime(t: Tuning): number { return this.inAir ? MOVES.airDashTime : this.has('farDash') ? t.farTime : this.has('dashJump') ? t.dashJumpTime : t.dashTime }
  private wait(t: Tuning): number { return this.jet ? t.jetCooldown : t.dashJumpCooldown }

  /** For the HUD. */
  get label(): string {
    const name = this.jet ? 'Jet Pack' : this.returnFor > 0 && this.p.dashTimer <= 0 ? 'Return' : this.has('farDash') ? 'Far Dash' : this.has('dashJump') ? 'Dash Jump' : this.reboundFor > 0 ? 'Rebound' : this.roll ? 'Roll' : 'Dash'
    return this.most > 1 ? `${name} ${this.stock}` : name
  }
  /** 1 when ready; drains while in use, then fills up again. */
  ready(t: Tuning): number {
    const p = this.p
    if (this.jet && !this.timed) return this.fuel
    if (this.flight > 0) return this.flight / this.flightTime(t)
    if (p.dashTimer > 0) return Math.min(1, p.dashTimer / this.dashTime(t))
    if (this.returnFor > 0) return this.returnFor / MOVES.returnTime
    if (this.reboundFor > 0) return this.reboundFor / ROLL.reboundTime
    if (this.stock >= this.most) return 1
    const part = 1 - Math.min(1, p.dashJumpCooldown / (this.wait(t) || 1))
    return (this.stock + part) / this.most
  }
  /** What is going on right now, for the row at the crosshair: a second press you may still make, something that runs out, or jet fuel. */
  now(t: Tuning): { kind: 'again' | 'run' | 'fuel'; left: number } | null {
    if (this.flight > 0) return { kind: 'run', left: this.flight / this.flightTime(t) }
    if (this.jet && !this.timed) return this.fuel < 1 ? { kind: 'fuel', left: this.fuel } : null
    if (this.returnFor > 0) return { kind: 'again', left: this.returnFor / MOVES.returnTime }
    return this.reboundFor > 0 ? { kind: 'again', left: this.reboundFor / ROLL.reboundTime } : null
  }
  /** Kills can shorten the wait. */
  refund(seconds: number, t: Tuning): void {
    if (this.jet && !this.timed) this.fuel = Math.min(1, this.fuel + seconds / (t.jetRefill || 1))
    else this.p.dashJumpCooldown = Math.max(0, this.p.dashJumpCooldown - seconds)
  }
  private flightTime(t: Tuning): number { return t.jetFuel * MOVES.timedFlight }

  /**
   * Runs the skill for one step, given the wished direction. Returns true when it has set the player's whole velocity,
   * so running, friction and gravity must not.
   */
  step(cmd: Command, wx: number, wz: number, t: Tuning, dt: number, events: EventQueue): boolean {
    const p = this.p, onGround = p.grounded || p.sinceGround < COYOTE
    this.sinceUse += dt
    if (p.grounded) this.airDashed = false
    if (!this.busy && this.stock < this.most) {
      p.dashJumpCooldown -= dt
      if (p.dashJumpCooldown <= 0) { this.stock++; p.dashJumpCooldown = this.stock < this.most ? this.wait(t) : 0 }
    }
    if (this.jet) return this.fly(cmd, wx, wz, t, dt, events)

    if (this.returning) return true
    if (this.returnFor > 0) {
      if (cmd.movement) { this.returning = true; this.returnFor = p.dashTimer = 0; this.climbing = false; events.push('return'); return true }
      if (p.dashTimer <= 0) this.returnFor = Math.max(0, this.returnFor - dt)
      this.trail.push(p.x, p.y, p.z)
    }

    this.buffer = cmd.movement ? DASH_BUFFER : Math.max(0, this.buffer - dt)
    if (this.slamming) { p.vy = -ROLL.slamSpeed; return true }
    if (this.reboundFor > 0) {
      // A press just before the slam landed counts too
      if (this.buffer > 0) {
        this.reboundFor = this.buffer = p.jumpBuffer = 0
        p.vy = Math.sqrt(2 * t.gravity * this.reboundHeight); p.grounded = false; p.sinceGround = COYOTE
        events.push('leap')
        return false
      }
      this.reboundFor = Math.max(0, this.reboundFor - dt)
    }
    if (this.buffer > 0 && p.dashTimer <= 0 && !onGround && this.stock > 0 && this.has('slam')) { this.drop(t, events); return true }
    if (this.buffer > 0 && p.dashTimer <= 0) {
      // From the ground only; a press just before landing still counts. Air Dash adds a free one per time in the air.
      const air = !onGround && this.has('leapAir') && !this.airDashed
      if (air || (onGround && this.stock > 0)) this.start(cmd, wx, wz, air, t, events)
    }
    if (p.dashTimer <= 0) return false

    p.dashTimer -= dt
    if (p.dashTimer < 1e-9) p.dashTimer = 0
    if (this.climbing) return this.climb(t, events)
    if (this.has('farSteer')) this.steer(wx, wz, t.dashJumpSteer * (Math.PI / 180) * dt)
    const speed = this.inAir ? this.airSpeed : this.has('farDash') ? t.farSpeed : t.dashJumpSpeed
    p.vx = this.dirX * speed; p.vz = this.dirZ * speed
    // In the air it keeps you rising, and holds your height instead of falling
    p.vy = this.inAir ? Math.max(0, p.vy - t.gravity * dt) : p.vy - t.gravity * dt
    if (p.jumpBuffer <= 0) return true
    if (this.has('dashJump') && !this.inAir) {
      // Jump cancels the dash at any point and keeps its speed
      p.dashTimer = p.jumpBuffer = 0
      p.vy = Math.sqrt(2 * t.gravity * t.dashJumpHeight)
      p.sinceGround = COYOTE; p.grounded = false
      p.airJumpsLeft = t.airJumps + (this.has('leapJump') ? 1 : 0)
      events.push('leap')
    } else if (onGround || p.airJumpsLeft > 0) {
      // An ordinary jump also gets you out, at running speed on the ground and at full speed in the air
      p.dashTimer = 0
      if (this.inAir) return true
      p.vx = this.dirX * Math.min(speed, t.runSpeed); p.vz = this.dirZ * Math.min(speed, t.runSpeed)
    }
    return true
  }

  private start(cmd: Command, wx: number, wz: number, air: boolean, t: Tuning, events: EventQueue): void {
    const p = this.p, l = Math.hypot(wx, wz)
    // Towards the keys you hold, or straight ahead
    this.dirX = l > 0.01 ? wx / l : -Math.sin(cmd.yaw)
    this.dirZ = l > 0.01 ? wz / l : -Math.cos(cmd.yaw)
    this.buffer = 0; this.inAir = air; this.climbing = false; this.startY = p.y
    if (air) { this.airDashed = true; this.airSpeed = Math.min(MOVES.airDashMost, Math.max(t.dashJumpSpeed, Math.hypot(p.vx, p.vz) + MOVES.airDashAdds)) }
    else { if (this.stock === this.most) p.dashJumpCooldown = this.wait(t); this.stock-- }
    p.dashTimer = this.dashTime(t)
    if (this.has('farReturn')) { this.returnFor = MOVES.returnTime; this.trail.length = 0; this.trail.push(p.x, p.y, p.z) }
    this.used = true
    events.push(this.roll ? 'roll' : 'dash')
  }

  // --- Slam ---

  /** Straight down from wherever you are, keeping a little of your speed. */
  private drop(t: Tuning, events: EventQueue): void {
    const p = this.p
    if (this.stock === this.most) p.dashJumpCooldown = this.wait(t)
    this.stock--; this.buffer = 0
    this.slamming = this.used = true; this.slamFrom = p.y
    p.vx *= 0.3; p.vz *= 0.3; p.vy = -ROLL.slamSpeed
    events.push('roll')
  }
  /** Call after the player has moved. Returns how far a Slam fell once it hits the floor, or -1. */
  landed(): number {
    const p = this.p
    // Not falling any further also counts, so an odd corner cannot hold the player in it
    if (!this.slamming || (!p.grounded && p.y < p.py - 0.01)) return -1
    const height = Math.max(0, this.slamFrom - p.y)
    this.slamming = false
    if (this.has('slamRebound')) { this.reboundFor = ROLL.reboundTime; this.reboundHeight = height }
    return height
  }

  /** Turns the dash towards the held keys, a limited amount per step. */
  private steer(wx: number, wz: number, most: number): void {
    if (Math.hypot(wx, wz) < 0.01) return
    const turn = Math.atan2(this.dirX * wz - this.dirZ * wx, this.dirX * wx + this.dirZ * wz)
    const a = Math.max(-most, Math.min(most, turn)), c = Math.cos(a), s = Math.sin(a), x = this.dirX
    this.dirX = x * c - this.dirZ * s; this.dirZ = x * s + this.dirZ * c
  }

  // --- Walls ---

  private wallAhead(): boolean {
    const p = this.p
    return [0.1, 0.9].some((up) => this.physics.wallDistance(p.x, p.y + up, p.z, this.dirX, 0, this.dirZ, 0.85) < 0.84)
  }
  /** The dash ran into something: go up it, or stop instead of pinning the player there. */
  blocked(): void {
    if (this.climbing) return
    if ((this.has('farDash') || this.has('rollClimb')) && this.wallAhead()) {
      this.climbing = true
      // A roll is too short to share its time with a climb
      if (this.has('rollClimb')) this.p.dashTimer = Math.max(this.p.dashTimer, ROLL.climbTime)
    }
    else this.p.dashTimer = 0
  }
  private climb(t: Tuning, events: EventQueue): boolean {
    const p = this.p, end = () => { this.climbing = false; p.dashTimer = 0 }
    if (p.jumpBuffer > 0) {
      // Push off the wall
      end(); p.jumpBuffer = 0
      p.vx = -this.dirX * MOVES.wallJump; p.vz = -this.dirZ * MOVES.wallJump; p.vy = Math.sqrt(2 * t.gravity * t.jumpHeight)
      events.push('jump')
    } else if (!this.wallAhead()) {
      // Over the top
      end(); p.vx = this.dirX * 8; p.vz = this.dirZ * 8; p.vy = 3.5
    } else {
      p.vx = this.dirX * 3; p.vz = this.dirZ * 3; p.vy = MOVES.climbSpeed; p.grounded = false; p.sinceGround = COYOTE
      if (p.dashTimer <= 0 || p.y > this.startY + (this.roll ? ROLL.climbMost : MOVES.climbMost)) { end(); p.vy = 2 }
    }
    return true
  }

  // --- Way back ---

  /** Moves the player back along the way they came. False when this step should be an ordinary one. */
  goBack(dt: number): boolean {
    if (!this.returning) return false
    const p = this.p, tr = this.trail
    let left = MOVES.returnSpeed * dt, x = p.x, y = p.y, z = p.z
    while (left > 0 && tr.length) {
      const i = tr.length - 3, dx = tr[i]! - x, dy = tr[i + 1]! - y, dz = tr[i + 2]! - z, d = Math.hypot(dx, dy, dz)
      if (d > left) { const k = left / d; x += dx * k; y += dy * k; z += dz * k; break }
      x = tr[i]!; y = tr[i + 1]!; z = tr[i + 2]!; left -= d; tr.length = i
    }
    p.vx = p.vy = p.vz = 0
    p.place(x, y, z)
    if (!tr.length) this.returning = false
    return true
  }

  // --- Jet pack ---

  private fly(cmd: Command, wx: number, wz: number, t: Tuning, dt: number, events: EventQueue): boolean {
    const p = this.p, hover = this.has('jetHover')
    this.sinceJet += dt
    let on = cmd.movementHeld || cmd.movement
    if (this.timed) {
      if (cmd.movement && this.flight <= 0 && this.stock > 0) { this.stock--; p.dashJumpCooldown = this.wait(t); this.flight = this.flightTime(t) }
      on &&= this.flight > 0
      this.flight = Math.max(0, this.flight - dt)
    } else {
      if (cmd.movement) this.dry = false
      on &&= !this.dry && this.fuel > (this.thrusting ? 0 : 0.08)
    }
    if (on && !this.thrusting) {
      events.push('jetStart')
      if (p.grounded || this.sinceUse > 3) { this.used = true; this.sinceUse = 0 }
      if (this.has('jetBurst') && this.sinceJet > MOVES.burstGap) {
        this.fuel = Math.max(0.01, this.fuel - MOVES.burstFuel)
        // Only as hard as the ceiling allows, so it never throws you over the roof beams
        p.vy = Math.max(p.vy, Math.min(MOVES.burstUp, Math.sqrt(2 * t.gravity * Math.max(0, MOVES.ceiling - p.y)))); p.vx += wx * MOVES.burstSide; p.vz += wz * MOVES.burstSide
        events.push('leap')
      }
      p.vy = Math.max(p.vy, 3); this.sinceJet = 0
    }
    this.thrusting = on
    if (!on) {
      if (p.grounded) this.fuel = Math.min(1, this.fuel + dt / (t.jetRefill || 0.01))
      return false
    }
    if (!this.timed && (this.fuel = Math.max(0, this.fuel - dt / (t.jetFuel * (hover ? MOVES.hoverFuel : 1)))) === 0) this.dry = true
    // Rises to a ceiling, so nobody leaves the fight; Hover settles a few metres above whatever is below
    let climb = p.y > MOVES.ceiling ? 0 : t.jetClimb
    if (hover) climb = Math.max(-2, Math.min(3.5, (MOVES.hoverHeight + 0.5 - Math.min(p.y + 0.5, this.physics.wallDistance(p.x, p.y + 0.5, p.z, 0, -1, 0, 20))) * 3))
    if (p.vy < climb) p.vy = Math.min(climb, p.vy + MOVES.thrust * dt); else p.vy = Math.max(climb, p.vy - t.gravity * dt)
    const top = t.jetSpeed * (hover ? MOVES.hoverSpeed : 1), v = Math.hypot(p.vx, p.vz)
    if (v > top) { const k = Math.max(top, v - 6 * dt) / v; p.vx *= k; p.vz *= k }
    p.accelerate(wx, wz, top, MOVES.jetGrip, dt)
    p.grounded = false; p.sinceGround = COYOTE
    if ((this.puff -= dt) <= 0) { this.puff = 0.08; events.push('jet', p.x, p.y + 0.5, p.z) }
    return true
  }
}
