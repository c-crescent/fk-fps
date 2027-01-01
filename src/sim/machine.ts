import type RAPIER from '@dimforge/rapier3d-compat'
import type { MachineKind } from '../content/machines'
import type { Tuning } from '../content/tuning'
import { DUAL, GRENADE, ROLL } from '../content/upgrades'
import type { EventQueue } from './events'
import type { Nav } from './nav'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'
import type { Summon, Summons } from './summons'

export const GRAVITY = 27
export const THINK_EVERY = 10

export interface Shape { radius: number; height: number; headY: number; headRadius: number; headForward?: number; halfWidth?: number; halfLength?: number; heavy?: boolean }
/** Too big to be knocked about. Slim ones say so themselves. */
export const isHeavy = (m: { shape: Shape }): boolean => m.shape.radius > 0.7 || !!m.shape.heavy

/** Something to aim at: the player, or the ghost of where they were. */
export interface Aim { x: number; y: number; z: number; vx: number; vz: number }

/** A marked circle on the floor that goes off when it has filled up. `fill` runs from 0 to 1. */
export interface Zone { on: boolean; x: number; y: number; z: number; slopeX: number; slopeZ: number; radius: number; fill: number }

/** A marked piece of floor in front of a machine: with `half`, a fan that wide to each side (radians); without, a lane `wide` metres to each side. */
export interface Fan { on: boolean; x: number; y: number; z: number; slopeX: number; slopeZ: number; yaw: number; half: number; wide: number; reach: number; fill: number }

/** What a machine can see and use during a fight. */
export interface FightContext {
  tick: number
  t: Tuning
  nav: Nav
  /** Paths wide enough for big machines. */
  bigNav: Nav
  /** For slim machines too tall to pass under a ramp. */
  tallNav: Nav
  physics: Physics
  player: Player
  /** Where the player was a moment ago; Afterimage makes machines aim there. */
  ghost: Aim
  machines: readonly Machine[]
  /** The player's turrets and drones: what an attack hits them with goes through here. */
  summons: Summons
  events: EventQueue
  /** `shell` marks mortar blasts, which Block can stop. */
  hurt(amount: number, x: number, z: number, shell?: boolean): void
  fire(x: number, y: number, z: number, at: Aim, damage?: number, speed?: number): void
  /** A Squib's blast, which hurts other machines. */
  boom(x: number, y: number, z: number): void
  /** Sends a wave of light flying in a direction of length 1. */
  slash(x: number, y: number, z: number, dx: number, dy: number, dz: number): void
  /** Leaves a shock trap on the floor. */
  plant: (x: number, z: number) => void
  /** Drops a cluster bomb. */
  bomb(x: number, y: number, z: number, at: Aim): void
  stomp(x: number, y: number, z: number, range: number): void
  lob(x: number, y: number, z: number, lead: number, at: Aim): void
}

/** Everything machines share: body, health, path following, keeping apart. Subclasses decide what to do. */
/** Where one piece of a machine is; for most kinds, the machine itself. */
export interface Part { x: number; y: number; z: number; yaw: number }

export abstract class Machine {
  abstract readonly kind: MachineKind
  x = 0; y = -50; z = 0; px = 0; py = -50; pz = 0
  yaw = 0; pyaw = 0
  hp = 0
  maxHp = 1
  /** Low enough for a Finisher; pulses white. */
  ripe = false
  private pulse = 0
  /** Seconds left of what the player's grenades did to it. */
  slowFor = 0; frostFor = 0; markFor = 0
  /** Movement speed while slowed, as a fraction. */
  slowTo = GRENADE.slow
  /** And of Deadeye's Adaptive Bullets: frost hits so far, seconds shocked, and the fire with the damage it still has to do. */
  chill = 0; shockFor = 0
  fireFor = 0; fireLeft = 0; fireTick = 0; fireSource = 0; fireSpreads = false
  markTime = 0; markWeak = false; markKeep = false; markGhost = false
  /** Speed of its attacks and whether they go for the ghost. Both are fixed when an attack starts, so a warning never changes partway. */
  tempo = 1
  fooled = false
  /** Goes for the player's lure instead of the player. */
  lured = false
  /** The turret or drone it goes for instead of the player. Settled before an attack starts, like the two above. */
  quarry: Summon | null = null
  /** Seconds left of taking more damage from turrets and drones. */
  brittleFor = 0
  /** Seconds left stunned, and how long it then cannot be stunned again. */
  stunFor = 0
  private steady = 0
  /** Thrown into the air by a Slam and not back on the floor yet. */
  private tossed = false
  private shoved = 0; private shoveX = 0; private shoveZ = 0
  /** 1 right after a hit, fades to 0. */
  flash = 0
  alive = false
  /** The circle its attack marks, for kinds that have one. */
  zone: Zone | null = null
  /** The fan or lane its attack marks, for kinds that have one. */
  fan: Fan | null = null
  /** Seconds spent in the current state. */
  time = 0
  /** Distance walked, for leg animation. */
  stride = 0
  readonly body: RAPIER.RigidBody
  readonly torso: RAPIER.Collider
  readonly head: RAPIER.Collider
  /** Extra solid part for machines wider than their capsule. */
  hull: RAPIER.Collider | null = null
  /** Second weak point, for machines with a pair of them. */
  twin: RAPIER.Collider | null = null
  /** Solid parts beyond these, for machines made of several bodies. */
  readonly parts: { collider: RAPIER.Collider; weak: boolean }[] = []
  protected vx = 0; protected vy = 0; protected vz = 0
  /** Direction the path suggests; not normalised. */
  protected goX = 0; protected goZ = 0
  protected side = 1
  protected detour = 0
  private grounded = false
  /** Rooted to the spot: only gravity moves it. */
  protected planted = false
  /** Makes room for other big machines. */
  protected loose = true
  /** Seconds spent pushing against something without getting anywhere. */
  protected blockedFor = 0
  private checkX = 0; private checkZ = 0; private checkTime = 0
  private readonly spin = { x: 0, y: 0, z: 0, w: 1 }
  private readonly want = { x: 0, y: 0, z: 0 }
  private readonly moved = { x: 0, y: 0, z: 0 }

  constructor(protected physics: Physics, protected rng: Rng, readonly index: number, readonly shape: Shape) {
    const group = isHeavy(this) ? GROUP.heavy : GROUP.enemy
    const made = physics.addCapsule(shape.radius, shape.height, group)
    this.body = made.body; this.torso = made.collider
    this.head = physics.addBall(made.body, shape.headRadius, shape.headY - shape.height / 2, group, shape.headForward ?? 0)
    this.solid(false)
  }

  /** In the middle of an attack the player must answer. */
  abstract get attacking(): boolean
  protected abstract begin(t: Tuning): void
  /** `mayAttack` is the director's permission to start an attack now. */
  abstract step(dt: number, ctx: FightContext, mayAttack: boolean): void

  /** What it is after right now. */
  protected prey(ctx: FightContext): Aim { return this.lured ? ctx.player.lure : this.quarry ?? (this.fooled ? ctx.ghost : ctx.player) }
  /** Decides about the lure. An attack that has begun may turn to it, but never back to the player. */
  tempt(p: Player): void {
    const l = p.lure
    if (l.left <= 0) { if (!this.attacking) this.lured = false; return }
    if (this.lured || (this.attacking && (this.kind === 'kestrel' || this.kind === 'magnet' || this.kind === 'adder' || this.kind === 'swordmaster'))) return
    // An illusion draws every second machine, and all that stand closer to it than to you
    this.lured = l.all || this.index % 2 === 0 || Math.hypot(l.x - this.x, l.z - this.z) < Math.hypot(p.x - this.x, p.z - this.z)
  }

  /** Whether the player has to walk around it. */
  get blocks(): boolean { return this.alive && !!this.shape.halfWidth }
  /** The part of it closest to a point, for blasts and melee. */
  nearest(_x: number, _z: number): Part { return this }
  /** Height of the body's centre, where aimed attacks should go. */
  get centerY(): number { return this.y + this.shape.height * 0.58 }
  private solid(on: boolean): void { this.torso.setEnabled(on); this.head.setEnabled(on); this.hull?.setEnabled(on); this.twin?.setEnabled(on); for (const p of this.parts) p.collider.setEnabled(on) }

  spawn(x: number, y: number, z: number, t: Tuning): void {
    this.x = this.px = this.checkX = x; this.y = this.py = y + 0.03; this.z = this.pz = this.checkZ = z
    this.vx = this.vy = this.vz = this.flash = this.detour = this.checkTime = this.time = 0
    this.side = this.rng.next() < 0.5 ? -1 : 1
    this.alive = true; this.grounded = this.planted = false; this.blockedFor = 0
    this.unmark()
    this.begin(t)
    this.slowFor = this.frostFor = this.markFor = this.shockFor = this.fireFor = this.chill = 0; this.tempo = 1; this.fooled = this.lured = false; this.quarry = null; this.brittleFor = 0
    this.maxHp = this.hp; this.ripe = false; this.shoved = this.stunFor = this.steady = 0; this.tossed = false
    this.solid(true); this.sync(true)
  }

  /** Thrown back for a moment, whatever it was doing. */
  shove(vx: number, vz: number, seconds: number): void { this.shoveX = vx; this.shoveZ = vz; this.shoved = seconds }

  /** Breaks off an attack that is still only a warning. One already under way goes on to its end. */
  protected interrupt(): void {}
  /** Holds it still for a moment, once an attack already under way is over. */
  stun(seconds: number): void {
    if (!this.alive || this.stunFor > 0 || this.steady > 0) return
    this.interrupt(); this.stunFor = seconds
  }
  /** Throws it up; it can do nothing until it lands. */
  toss(up: number): void {
    if (!this.alive) return
    this.interrupt(); this.vy = up; this.grounded = false; this.tossed = true
  }
  get helpless(): boolean { return (this.stunFor > 0 || this.tossed) && !this.attacking }
  /** Takes the place of step() while helpless. Weak points and damage work as always. */
  hold(dt: number, ctx: FightContext): void {
    this.tickTimers(dt)
    if (this.stunFor > 0 && (this.stunFor -= dt) <= 0) { this.stunFor = 0; this.steady = ROLL.flashRest }
    this.move(0, 0, 10, dt, ctx, !this.shape.halfWidth)
    if (this.grounded) this.tossed = false
  }
  /** Slows its walking, never undoing something stronger. */
  slow(to: number, seconds: number): void {
    this.slowTo = this.slowFor > 0 ? Math.min(this.slowTo, to) : to
    this.slowFor = Math.max(this.slowFor, seconds)
  }

  /** Returns true if this hit destroyed it. */
  damage(amount: number, weak = false): boolean {
    if (!this.alive) return false
    if (this.markFor > 0) {
      amount *= GRENADE.markDamage * (weak && this.markWeak ? GRENADE.markWeak : 1)
      if (weak && this.markKeep) this.markFor = this.markTime
    }
    if (this.shockFor > 0) amount *= DUAL.shockDamage
    this.hp -= amount; this.flash = 1
    if (this.hp > 0) return false
    this.alive = false
    this.unmark()
    this.solid(false)
    return true
  }

  protected tickTimers(dt: number): void {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw
    this.flash = Math.max(0, this.flash - dt * 8)
    if (this.ripe) { this.pulse += dt * 14; this.flash = Math.max(this.flash, 0.4 + 0.4 * Math.sin(this.pulse)) }
    this.shoved = Math.max(0, this.shoved - dt); this.steady = Math.max(0, this.steady - dt)
    this.slowFor = Math.max(0, this.slowFor - dt); this.frostFor = Math.max(0, this.frostFor - dt); this.markFor = Math.max(0, this.markFor - dt); this.shockFor = Math.max(0, this.shockFor - dt); this.brittleFor = Math.max(0, this.brittleFor - dt)
    if (this.slowFor <= 0) this.chill = 0
    if (!this.attacking) { this.tempo = this.frostFor > 0 ? GRENADE.frostPace : 1; this.fooled = this.markFor > 0 && this.markGhost }
    this.time += dt * this.tempo
  }

  protected shouldThink(tick: number): boolean { return (tick + this.index) % THINK_EVERY === 0 }

  /** Updates goX/goZ to lead towards the player. Call when shouldThink() says so. */
  protected followPath(nav: Nav, p: Aim): void {
    const dt = THINK_EVERY / 120, dx = p.x - this.x, dz = p.z - this.z, dist = Math.hypot(dx, dz)
    this.checkTime += dt; this.detour -= dt
    if (this.checkTime > 0.8) {
      // Hardly moved while trying to reach the player: step sideways for a moment
      if (dist > 4 && Math.hypot(this.x - this.checkX, this.z - this.checkZ) < (this.slowFor > 0 ? 0.5 * this.slowTo : 0.5)) {
        this.detour = 0.4; this.side = -this.side
        const a = this.rng.next() * Math.PI * 2
        this.goX = Math.sin(a); this.goZ = Math.cos(a)
      }
      this.checkX = this.x; this.checkZ = this.z; this.checkTime = 0
    }
    if (this.detour > 0) return
    if (dist < 14 && Math.abs(p.y - this.y) < 1.5 && nav.clear(this.x, this.y, this.z, p.x, p.z)) { this.goX = dx; this.goZ = dz; return }
    const here = nav.nodeAt(this.x, this.y, this.z)
    let to = here < 0 ? -1 : nav.next[here]!
    if (to < 0) {
      // Pushed somewhere it does not fit, such as under a ramp: back to the closest floor with a way to the player
      const n = nav.closest(this.x, this.y, this.z)
      this.goX = n < 0 ? dx : nav.x[n]! - this.x; this.goZ = n < 0 ? dz : nav.z[n]! - this.z
      return
    }
    // Look a little further ahead when the way is straight, which rounds off the grid's corners
    for (let i = 0; i < 3; i++) {
      const further = nav.next[to]!
      if (further < 0 || !nav.clear(this.x, this.y, this.z, nav.x[further]!, nav.z[further]!, nav.y[further]!)) break
      to = further
    }
    this.goX = nav.x[to]! - this.x; this.goZ = nav.z[to]! - this.z
  }

  /** Knocked or leaping: the only ways a machine ends up in a pit. Big ones never do. */
  protected get reckless(): boolean { return this.shoved > 0 }

  /** Moves towards the wished velocity, keeping apart from other machines and out of the player's body. */
  protected move(wx: number, wz: number, grip: number, dt: number, ctx: FightContext, crowd = true): void {
    const p = ctx.player, dx = p.x - this.x, dz = p.z - this.z, dy = p.y - this.y, dist = Math.hypot(dx, dz) || 0.001
    if (this.slowFor > 0 && !this.attacking) { wx *= this.slowTo; wz *= this.slowTo }
    // Big machines ignore small ones but never stand inside each other
    if (!this.planted && this.loose) {
      for (const o of ctx.machines) {
        if (o === this || !o.alive || (!crowd && !o.shape.halfWidth)) continue
        const ox = this.x - o.x, oz = this.z - o.z, d2 = ox * ox + oz * oz, room = (this.shape.halfWidth ?? this.shape.radius) + (o.shape.halfWidth ?? o.shape.radius) + 0.3
        if (d2 > room * room || d2 < 1e-6 || Math.abs(this.y - o.y) > 1) continue
        const d = Math.sqrt(d2), push = (room - d) * 9
        wx += (ox / d) * push; wz += (oz / d) * push
      }
    }
    const touch = PLAYER.radius + this.shape.radius + 0.06
    if (!this.shape.halfWidth && dist < touch && dy > -1.7 && dy < this.shape.height) {
      const push = (touch - dist) * 40
      wx = -(dx / dist) * push; wz = -(dz / dist) * push; grip = 60
    }
    // Small ones keep out of a turret's way, unless they are leaping at it
    if (!this.shape.halfWidth && crowd) for (const s of ctx.summons.list) {
      if (!s.alive || s.flying || Math.abs(s.y - this.y) > 1) continue
      const ox = this.x - s.x, oz = this.z - s.z, d = Math.hypot(ox, oz) || 0.001, room = s.radius + this.shape.radius + 0.1
      if (d < room) { wx += (ox / d) * (room - d) * 30; wz += (oz / d) * (room - d) * 30 }
    }
    if (this.shoved > 0) { wx = this.shoveX; wz = this.shoveZ; grip = 60 }
    if (this.planted) wx = wz = this.vx = this.vz = 0
    const e = 1 - Math.exp(-grip * dt)
    this.vx += (wx - this.vx) * e; this.vz += (wz - this.vz) * e
    this.vy -= GRAVITY * dt
    const { want, moved } = this
    want.x = this.vx * dt; want.y = this.grounded && this.vy <= 0 ? 0 : this.vy * dt; want.z = this.vz * dt
    if (this.physics.pits.length && (this.shape.halfWidth || !this.reckless)) {
      const edge = 0.25 + (this.shape.halfWidth ?? 0) * 0.5, pit = (x: number, z: number) => this.physics.inPit(x, z, edge)
      if (!pit(this.x, this.z)) {
        if (pit(this.x + want.x, this.z)) want.x = this.vx = 0
        if (pit(this.x + want.x, this.z + want.z)) want.z = this.vz = 0
      }
    }
    const kcc = this.physics.botController
    kcc.computeColliderMovement(this.torso, want, undefined, GROUP.enemyMoves)
    kcc.computedMovement(moved)
    moved.y = this.physics.keepAbove(this.x + moved.x, this.y, this.z + moved.z, moved.y)
    this.grounded = this.vy <= 0 && kcc.computedGrounded()
    if (this.grounded) this.vy = 0
    else if (this.vy > 0 && moved.y < want.y * 0.5) this.vy = 0
    this.x += moved.x; this.y += moved.y; this.z += moved.z
    const went = Math.hypot(moved.x, moved.z)
    this.stride += went
    this.blockedFor = went < 0.4 * Math.hypot(wx, wz) * dt ? this.blockedFor + dt : 0
    this.sync(false)
  }

  /** How deep the player would be inside this machine's box at a given place and heading; 0 when clear. */
  protected overlap(p: Player, x: number, z: number, yaw: number): number {
    if (p.y > this.y + this.shape.height || p.y + PLAYER.height < this.y) return 0
    const dx = p.x - x, dz = p.z - z, s = Math.sin(yaw), c = Math.cos(yaw), room = PLAYER.radius + 0.03, halfLength = this.shape.halfLength ?? this.shape.radius
    return Math.max(0, Math.min((this.shape.halfWidth ?? this.shape.radius) + room - Math.abs(dx * c - dz * s), halfLength + room - Math.abs(dx * s + dz * c)))
  }

  /** Marks a circle on the floor around a point. */
  protected mark(x: number, y: number, z: number, radius: number): void {
    const slope = this.physics.slopeAt(x, y, z)
    this.zone = Object.assign(this.zone ?? ({} as Zone), { on: true, x, y, z, slopeX: slope.x, slopeZ: slope.z, radius, fill: 0 })
  }

  /** Marks a fan or a lane from its feet. */
  protected sweep(half: number, wide: number, reach: number): void {
    const slope = this.physics.slopeAt(this.x, this.y, this.z)
    this.fan = Object.assign(this.fan ?? ({} as Fan), { on: true, x: this.x, y: this.y, z: this.z, slopeX: slope.x, slopeZ: slope.z, yaw: this.yaw, half, wide, reach, fill: 0 })
  }
  /** Whether someone this wide stands in its fan. */
  protected inFan(at: { x: number; z: number }, wide = PLAYER.radius): boolean {
    const f = this.fan!, dx = at.x - f.x, dz = at.z - f.z, d = Math.hypot(dx, dz)
    if (d > f.reach + wide * 0.5) return false
    const off = Math.atan2(dx, dz) - f.yaw
    return d < wide || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < f.half + Math.asin(Math.min(1, (wide * 0.5) / d))
  }
  protected unmark(): void { if (this.zone) this.zone.on = false; if (this.fan) this.fan.on = false }

  protected face(angle: number, dt: number, rate = 12): void {
    const turn = angle - this.yaw
    this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * rate)
  }

  protected sync(jump: boolean): void {
    this.want.x = this.x; this.want.y = this.y + this.shape.height / 2; this.want.z = this.z
    if (jump) this.body.setTranslation(this.want, true)
    this.body.setNextKinematicTranslation(this.want)
    if (this.shape.headForward) {
      // The weak point sits off-centre, so the body has to turn with the machine
      this.spin.y = Math.sin(this.yaw / 2); this.spin.w = Math.cos(this.yaw / 2)
      this.body.setNextKinematicRotation(this.spin)
    }
  }
}
