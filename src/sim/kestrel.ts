import RAPIER from '@dimforge/rapier3d-compat'
import type { Tuning } from '../content/tuning'
import { Machine, type Aim, type FightContext, type Shape } from './machine'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'

/** Gun pods hang clear of the body under each wing, so one is in view from every side. They are the weak points. */
export const POD = { side: 1.35, up: 0.32, forward: 0.55, radius: 0.32, half: 0.85 }
/** `y` is its underside. */
const SHAPE: Shape = { radius: 0.72, height: 1.5, headY: POD.up, headRadius: POD.radius, headForward: POD.forward, halfWidth: 2.6, halfLength: 1.8 }
export const WING = { x: 2.6, y: 0.1, z: 0.6, up: 0.9 }
/** Where the shots leave: barrels under the wings, the laser from the nose. */
export const BARREL = { side: POD.side, up: POD.up, forward: POD.forward + POD.half + 0.4 }, NOSE = { up: 0.45, forward: 2 }
/** Flight height of the underside, and how far its middle stays from walls and pillars. */
const ALTITUDE = 4.9, MARGIN = 3, ROOMY = 2.7
/** Bombing runs pass over the player, but no closer to a wall than this. */
const PASS = 5, BEFORE = 11, AFTER = 13, SHORTEST = 7
const NARROW = [0, 1.5, -1.5, 3, -3, 4.5, -4.5], WIDE = [...NARROW, 6, -6, 7.5, -7.5]
const TURN = 2.7, TURN_FIRING = 1.3
const GUN_ARC = 0.7, SHOTS_SPREAD = 0.35
const TRACK = 1, LOCK = 0.4, BEAM = 1.8, AWAY = 1.5, SURGE = 1.3
export const LASER = { track: TRACK, lock: LOCK, beam: BEAM, radius: 0.3 }
/** Only as a boss: below this share of its health it is supercharged. */
export const CHARGE_AT = 0.3
type Attack = 'guns' | 'bomb' | 'laser'
const CALM: Attack[] = ['guns', 'guns', 'bomb'], CHARGED: Attack[] = ['laser', 'guns', 'laser', 'bomb']
export type KestrelState = 'spawn' | 'hover' | 'spin' | 'guns' | 'setup' | 'run' | 'away' | 'track' | 'lock' | 'beam' | 'surge'

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Gunship: circles above the player for a clear shot. Its attacks decide when it stops turning. The guns under its wings are its weak points. */
export class Kestrel extends Machine {
  readonly kind = 'kestrel'
  state: KestrelState = 'spawn'
  /** Set before spawn(): full health and the supercharge. */
  boss = false
  charged = false
  /** Can see the player. */
  sees = false
  /** Floor below it, for its shadow. */
  floorY = 0
  /** The laser: from the nose along a direction until the room stops it. */
  readonly ray = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, length: 0 }
  private rest = 0
  private turnNo = 0
  private blind = 0
  private shots = 0
  private tries = 0
  private burned = 0
  private goalFor = 0
  private readonly goal = { x: 0, z: 0 }
  private readonly run = { dx: 0, dz: 1, left: 0, after: 0, dropped: false }
  private readonly aimed = { x: 0, y: 0, z: 0, vx: 0, vz: 0 }

  constructor(physics: Physics, rng: Rng, index: number) {
    super(physics, rng, index, SHAPE)
    this.torso.setShape(new RAPIER.Cuboid(0.75, 0.55, 1.75))
    this.hull = physics.addBox(this.body, WING.x, WING.y, WING.z, GROUP.heavy)
    this.hull.setTranslationWrtParent({ x: 0, y: WING.up - SHAPE.height / 2, z: 0 })
    this.hull.setEnabled(false)
    this.twin = physics.addBall(this.body, POD.radius, 0, GROUP.heavy)
    for (const [pod, side] of [[this.head, POD.side], [this.twin, -POD.side]] as const) {
      pod.setShape(physics.capsuleShape(POD.half - POD.radius, POD.radius))
      pod.setRotationWrtParent({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 })
      pod.setTranslationWrtParent({ x: side, y: POD.up - SHAPE.height / 2, z: POD.forward })
    }
    this.twin.setEnabled(false)
  }

  get attacking(): boolean { return this.alive && this.state !== 'spawn' && this.state !== 'hover' && this.state !== 'setup' && this.state !== 'surge' }
  /** Still has the bomb of this run. */
  get carrying(): boolean { return !this.run.dropped }
  /** It flies over your head: nothing to walk around, and too heavy to push. */
  override get blocks(): boolean { return false }
  override shove(): void {}
  override stun(): void {}
  override toss(): void {}

  protected begin(t: Tuning): void {
    this.hp = this.boss ? t.kestrelBossHealth : t.kestrelHealth
    this.y = this.py = ALTITUDE + 9; this.charged = this.sees = false
    this.yaw = this.pyaw = Math.atan2(-this.x, -this.z)
    this.turnNo = this.blind = this.goalFor = this.tries = 0; this.rest = 1; this.ray.length = 0
    this.enter('spawn')
  }
  private enter(s: KestrelState): void { this.state = s; this.time = 0 }
  private settle(t: Tuning): void { this.rest = t.kestrelRest * (this.charged ? 0.5 : 1) * this.rng.range(0.9, 1.15); this.goalFor = 0; this.enter('hover') }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx
    this.tickTimers(dt)
    const at = this.prey(ctx), toPlayer = Math.atan2(at.x - this.x, at.z - this.z)
    this.rest = Math.max(0, this.rest - dt * this.tempo); this.goalFor -= dt; this.burned -= dt
    if (this.shouldThink(ctx.tick)) {
      this.sees = this.physics.sees(this.x, this.y + NOSE.up, this.z, p.x, p.y + PLAYER.eye * 0.75, p.z)
      this.floorY = this.y - this.physics.wallDistance(this.x, this.y, this.z, 0, -1, 0, 20)
    }
    this.blind = this.sees ? 0 : this.blind + dt
    let speed = 0, turn = TURN

    switch (this.state) {
      case 'spawn': {
        const k = Math.min(1, this.time / 1.5)
        this.y = ALTITUDE + 9 * (1 - k) ** 2
        if (k >= 1) this.enter('hover')
        break
      }
      case 'hover':
        speed = t.kestrelSpeed
        if (this.goalFor <= 0 || Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < 1) this.circle(p)
        if (this.boss && !this.charged && this.hp <= this.maxHp * CHARGE_AT) { this.charged = true; this.turnNo = 0; this.enter('surge'); events.push('surge', this.x, this.y, this.z); break }
        if (this.rest <= 0) this.choose(ctx, at, toPlayer, mayAttack)
        break
      case 'surge':
        if (this.time >= SURGE) { this.settle(t); this.rest = 0.2 }
        break

      case 'spin':
        speed = t.kestrelSpeed * 0.4; turn = TURN_FIRING * 1.5
        if (this.time >= t.kestrelWindup) { this.shots = 0; this.enter('guns') }
        break
      case 'guns':
        speed = t.kestrelSpeed * 0.4; turn = TURN_FIRING
        if (this.time >= (this.shots / t.kestrelShots) * t.kestrelBurst) this.shoot(ctx, at)
        if (this.shots >= t.kestrelShots) this.settle(t)
        break

      case 'setup':
        speed = t.kestrelSpeed * 1.7
        if (this.time > 5) { this.tries = 9; this.settle(t); break }
        if (Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < 1 && mayAttack && Math.abs(wrap(toPlayer - this.yaw)) < 0.5) {
          // The player moved meanwhile: aim the run afresh, or look for another way in
          if (this.lane(this.x, this.z, at) || (this.tries > 0 && this.lane(this.x, this.z, at, true))) { this.yaw = Math.atan2(this.run.dx, this.run.dz); this.tries = 0; this.run.dropped = false; this.enter('run'); events.push('dive', this.x, this.y, this.z) }
          else if (++this.tries > 4 || !this.plan(at)) this.settle(t)
        }
        break
      case 'run': {
        const r = this.run
        r.left -= t.kestrelRun * dt
        if (!r.dropped && r.left < 4) { r.dropped = true; ctx.bomb(this.x, this.y, this.z, at); events.push('bomb', this.x, this.y, this.z) }
        if (r.left <= 0) this.enter('away')
        break
      }
      case 'away':
        this.run.after -= Math.hypot(this.vx, this.vz) * dt
        if (this.time >= AWAY) this.settle(t)
        break

      case 'track':
        this.point(ctx, at, 1.1)
        if (this.time >= TRACK) { this.enter('lock') }
        break
      case 'lock':
        if (this.time >= LOCK) { this.burned = 0; this.enter('beam'); events.push('beam', this.ray.x, this.ray.y, this.ray.z) }
        break
      case 'beam':
        this.follow(ctx, at, (t.laserTurn * Math.PI / 180) * dt * this.tempo)
        if (this.burned <= 0 && this.touches(p)) { this.burned = 0.5; ctx.hurt(t.laserDamage, this.x, this.z) }
        ctx.summons.beam(this.ray, LASER.radius, t.laserDamage)
        if (this.time >= BEAM) { this.ray.length = 0; this.settle(t) }
        break
    }

    const s = this.state, locked = s === 'run' || s === 'away' || s === 'lock' || s === 'beam'
    if (!locked) {
      // At a steady rate, not faster the further it has to go: getting behind it buys real time
      const off = wrap(toPlayer - this.yaw), most = turn * dt * this.tempo
      this.yaw += Math.max(-most, Math.min(most, off))
    }
    this.fly(dt, speed, t)
  }

  private choose(ctx: FightContext, at: Aim, toPlayer: number, mayAttack: boolean): void {
    const order = this.charged ? CHARGED : CALM, { events } = ctx
    let next = order[this.turnNo % order.length]!
    // Hiding from its guns brings the bomb. After a run that found no way in, it goes back to shooting
    if (this.blind > (this.tries ? 3 : 1.2)) { next = 'bomb'; this.tries = 0 }
    else if (next === 'bomb' && this.tries > 0) next = 'guns'
    if (next === 'bomb') {
      if (this.plan(at)) { this.turnNo++; this.enter('setup') } else this.tries = 1
      return
    }
    if (!mayAttack || !this.sees || Math.abs(wrap(toPlayer - this.yaw)) > 0.5) return
    this.turnNo++; this.tries = 0
    if (next === 'guns') { this.enter('spin'); events.push('spin', this.x, this.y, this.z) } else { this.point(ctx, at, 1.1); this.enter('track'); events.push('track', this.x, this.y, this.z) }
  }

  /** Picks the next place to hover: a clear view of the player, some way round from here. */
  private circle(p: Player): void {
    this.goalFor = 1.6
    let best = Infinity
    const from = Math.atan2(this.x - p.x, this.z - p.z)
    for (let i = 0; i < 32; i++) {
      const a = from + this.side * (i % 16) * (Math.PI / 8), r = i < 16 ? 13 : 9
      const x = this.within(p.x + Math.sin(a) * r, 'x'), z = this.within(p.z + Math.cos(a) * r, 'z')
      if (!this.free(x, z)) continue
      const view = this.physics.sees(x, ALTITUDE + NOSE.up, z, p.x, p.y + PLAYER.eye * 0.75, p.z)
      const cost = (view ? 0 : 60) + Math.abs(Math.hypot(x - this.x, z - this.z) - 6) + (i % 16 > 8 ? 2 : 0) + (i < 16 ? 0 : 3)
      if (cost < best) { best = cost; this.goal.x = x; this.goal.z = z }
    }
    if (this.rng.next() < 0.2) this.side = -this.side
  }

  private within(v: number, axis: 'x' | 'z', margin = MARGIN): number { const m = this.physics.walls[axis] - margin; return Math.max(-m, Math.min(m, v)) }
  private free(x: number, z: number): boolean { return !this.physics.towers.some((b) => Math.hypot(Math.max(0, Math.abs(x - b.x) - b.hx), Math.max(0, Math.abs(z - b.z) - b.hz)) < ROOMY) }

  /** Finds somewhere to start a straight run over the player from, and heads there. */
  private plan(at: Aim): boolean {
    const { x: px, z: pz } = this.passing(at)
    let best = Infinity
    for (let i = 0; i < 24; i++) for (const aside of [0, 2, -2, 4, -4]) {
      const a = (i / 24) * Math.PI * 2, x = this.within(px - Math.sin(a) * BEFORE + Math.cos(a) * aside, 'x'), z = this.within(pz - Math.cos(a) * BEFORE - Math.sin(a) * aside, 'z')
      const cost = Math.hypot(x - this.x, z - this.z) + Math.abs(aside)
      if (cost >= best || Math.hypot(px - x, pz - z) < 6 || !this.free(x, z) || !this.lane(x, z, at)) continue
      best = cost; this.goal.x = x; this.goal.z = z
    }
    return best < Infinity
  }

  /** Where a run crosses: over the player, but further in from walls and corners so there is room to fly on. */
  private passing(at: Aim): { x: number; z: number } {
    const x = this.within(at.x, 'x', PASS), z = this.within(at.z, 'z', PASS), { walls } = this.physics
    const k = Math.min(1, 1.15 / (Math.abs(x) / walls.x + Math.abs(z) / walls.z || 1))
    return { x: x * k, z: z * k }
  }

  /** A straight way from here past the player and on, clear of pillars. Prefers right overhead, then a little to the side. */
  private lane(x: number, z: number, at: Aim, loose = false): boolean {
    const { x: px, z: pz } = this.passing(at), l = Math.hypot(px - x, pz - z)
    if (l < 5) return false
    const ux = (px - x) / l, uz = (pz - z) / l
    for (const aside of loose ? WIDE : NARROW) {
      const tx = px + uz * aside - x, tz = pz - ux * aside - z, d = Math.hypot(tx, tz), dx = tx / d, dz = tz / d
      let far = 0
      while (far < d + AFTER) {
        const nx = x + dx * (far + 0.75), nz = z + dz * (far + 0.75)
        if (nx !== this.within(nx, 'x') || nz !== this.within(nz, 'z') || !this.free(nx, nz)) break
        far += 0.75
      }
      if (far < d + (loose ? SHORTEST / 2 : SHORTEST)) continue
      Object.assign(this.run, { dx, dz, left: d, after: far - d })
      return true
    }
    return false
  }

  private shoot(ctx: FightContext, at: Aim): void {
    const { t } = ctx, s = Math.sin(this.yaw), c = Math.cos(this.yaw), side = this.shots++ % 2 ? BARREL.side : -BARREL.side
    const x = this.x + s * BARREL.forward + c * side, y = this.y + BARREL.up, z = this.z + c * BARREL.forward - s * side
    // The guns swivel only so far: from behind or below it cannot hit you
    const dist = Math.max(3, Math.hypot(at.x - x, at.z - z)), off = wrap(Math.atan2(at.x - x, at.z - z) - this.yaw), a = this.yaw + Math.max(-GUN_ARC, Math.min(GUN_ARC, off))
    const m = this.aimed, wild = () => this.rng.range(-SHOTS_SPREAD, SHOTS_SPREAD)
    m.x = x + Math.sin(a) * dist + wild(); m.y = at.y + wild(); m.z = z + Math.cos(a) * dist + wild()
    ctx.fire(x, y, z, m, t.kestrelDamage)
  }

  /** Points the laser at the player as far as it can swivel. */
  private point(ctx: FightContext, at: Aim, arc: number): void {
    const r = this.ray, s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    r.x = this.x + s * NOSE.forward; r.y = this.y + NOSE.up; r.z = this.z + c * NOSE.forward
    const dist = Math.max(2, Math.hypot(at.x - r.x, at.z - r.z)), a = this.yaw + Math.max(-arc, Math.min(arc, wrap(Math.atan2(at.x - r.x, at.z - r.z) - this.yaw)))
    const dy = at.y + 0.9 - r.y, l = Math.hypot(dist, dy)
    r.dx = (Math.sin(a) * dist) / l; r.dy = dy / l; r.dz = (Math.cos(a) * dist) / l
    r.length = ctx.physics.wallDistance(r.x, r.y, r.z, r.dx, r.dy, r.dz, 80)
  }

  /** The beam creeps after the player, slower than they run. Only the laser swivels: the heading stays locked. */
  private follow(ctx: FightContext, at: Aim, most: number): void {
    const r = this.ray, x = at.x - r.x, y = at.y + 0.9 - r.y, z = at.z - r.z, l = Math.hypot(x, y, z) || 1
    const angle = Math.acos(Math.max(-1, Math.min(1, (x * r.dx + y * r.dy + z * r.dz) / l)))
    // Behind it there is nothing to swivel towards
    if (angle < 1e-4 || Math.abs(wrap(Math.atan2(x, z) - this.yaw)) > 1.3) return
    const k = Math.min(1, most / angle), a = Math.sin((1 - k) * angle) / Math.sin(angle), b = Math.sin(k * angle) / Math.sin(angle) / l
    r.dx = r.dx * a + x * b; r.dy = r.dy * a + y * b; r.dz = r.dz * a + z * b
    r.length = ctx.physics.wallDistance(r.x, r.y, r.z, r.dx, r.dy, r.dz, 80)
  }

  private touches(p: Player): boolean {
    const r = this.ray
    let y = p.y + PLAYER.height / 2, d = 99
    for (let i = 0; i < 2; i++) {
      const k = Math.max(0, Math.min(r.length, (p.x - r.x) * r.dx + (y - r.y) * r.dy + (p.z - r.z) * r.dz)), by = r.y + r.dy * k
      y = Math.max(p.y + PLAYER.radius, Math.min(p.y + PLAYER.height - PLAYER.radius, by))
      d = Math.hypot(p.x - r.x - r.dx * k, y - by, p.z - r.z - r.dz * k)
    }
    return d < PLAYER.radius + LASER.radius
  }

  /** No gravity and no floor: glides towards its goal and slides around whatever is tall enough to be in the way. */
  private fly(dt: number, speed: number, t: Tuning): void {
    if (this.state === 'run') { this.vx = this.run.dx * t.kestrelRun; this.vz = this.run.dz * t.kestrelRun }
    else if (this.state === 'away') { const v = Math.max(0, Math.min(t.kestrelRun, this.run.after * 2.4)); this.vx = this.run.dx * v; this.vz = this.run.dz * v }
    else if (this.state === 'lock' || this.state === 'beam') this.vx = this.vz = 0
    else {
      const gx = this.goal.x - this.x, gz = this.goal.z - this.z, l = Math.hypot(gx, gz) || 1
      let v = Math.min(speed, l * 3)
      if (this.slowFor > 0 && !this.attacking) v *= this.slowTo
      const e = 1 - Math.exp(-4.5 * dt)
      this.vx += ((gx / l) * v - this.vx) * e; this.vz += ((gz / l) * v - this.vz) * e
    }
    let x = this.x + this.vx * dt, z = this.z + this.vz * dt
    if (this.state !== 'spawn') for (const b of this.physics.towers) {
      const ex = x - Math.max(b.x - b.hx, Math.min(b.x + b.hx, x)), ez = z - Math.max(b.z - b.hz, Math.min(b.z + b.hz, z)), d = Math.hypot(ex, ez)
      if (d >= ROOMY - 0.05) continue
      const nx = d > 0.01 ? ex / d : 1, nz = d > 0.01 ? ez / d : 0, push = Math.min(ROOMY - d, 12 * dt)
      // Out, and round the side it is already heading for
      const way = this.vx * -nz + this.vz * nx, k = (Math.abs(way) > 0.3 ? Math.sign(way) : this.side) * Math.hypot(this.vx, this.vz) * dt * 0.7
      x += nx * push - nz * k; z += nz * push + nx * k
    }
    x = this.within(x, 'x'); z = this.within(z, 'z')
    this.stride += Math.hypot(x - this.x, z - this.z)
    this.x = x; this.z = z
    this.sync(false)
  }
}
