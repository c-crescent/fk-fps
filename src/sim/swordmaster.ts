import type { Tuning } from '../content/tuning'
import { CUT } from './cuts'
import { GRAVITY, Machine, type Aim, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import { PLAYER } from './player'
import type { Rng } from './rng'

/** Slim, but as heavy as the big ones. The glowing sensor on top is the weak point: in reach from every side. */
const SHAPE: Shape = { radius: 0.42, height: 2.55, headY: 2.5, headRadius: 0.3, halfWidth: 0.45, halfLength: 0.45, heavy: true }
/** The aim of a dash or a wave is fixed for this long before it comes. */
export const LOCK = { swipe: 0.15, dash: 0.12, wave: 0.3 }
/** Half the width of a dash's lane and of a swipe's fan, without the player's own size. */
export const DASH_WIDE = 0.9, SWIPE_HALF = 1.1
/** Below this share of its health it draws a second sword, and Threshold never ends. */
export const SECOND_AT = 0.3
const LAND = 0.55, DRAW = 1.3, SKID = 0.45, CUT_TIME = 0.16, DIZZY = 0.9, WAVE_GAP = 0.5, BURN = 0.4, VEIL = 0.6
/** Gap between two dashes of a chain: only long enough to take aim again. */
const AGAIN = 0.16
/** A dash ends this far short of you. Someone higher than `HIGH` above it is out of range too, however close. */
const STOP = 3.5, HIGH = 3.5
/** Walks after you this long for a cyclone before it sends a wave instead. */
const PATIENCE = 1.4
/** Hangs in the air for this long after a dash up there, and stays below the roof beams. */
const HANG = 0.7, CEILING = 6
/** Stays visible for this long after a skill. */
const LINGER = 0.25
/** Where its waves leave from, above its feet. */
const CHEST = 1.5
type Attack = 'wave' | 'spin' | 'veil'
const ONE: Attack[] = ['wave', 'spin', 'veil', 'wave', 'wave', 'spin', 'wave'], TWO: Attack[] = ['wave', 'spin']
export type SwordmasterState = 'spawn' | 'stalk' | 'draw' | 'veil' | 'crouch' | 'dash' | 'skid' | 'raise' | 'cut' | 'wind' | 'spin' | 'dizzy' | 'lift' | 'send'

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v))

/**
 * A slim machine built around a sword. Out of range it dashes after you, again and again and into the air if it has to; in range it swipes at you, sends
 * big aimed waves and spins towards you. Threshold leaves only its outline, and lets it teleport. Every attack shows its area first.
 */
export class Swordmaster extends Machine {
  readonly kind = 'swordmaster'
  boss = true
  /** Has drawn its second sword. */
  charged = false
  state: SwordmasterState = 'spawn'
  /** Which swipe or wave of a series, or dash of a chain, this is, from 0. */
  turn = 0
  /** Seconds of Threshold left. */
  veil = 0
  /** Where its dash or wave goes: from `x, y, z` in a direction of length 1, `far` metres. */
  readonly aim = { on: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, far: 0, wide: 0, fill: 0 }
  private seenFor = 0
  private blinkIn = 0
  private hang = 0
  private rest = 0
  /** Until its next swipe. Swipes fill the time between its skills. */
  private swipeIn = 0
  private attackNo = 0
  private waited = 0
  private lane = 0
  private hasHit = false
  private ghost = false
  private burned = 0
  private sees = false

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }

  get attacking(): boolean { return this.alive && !['spawn', 'stalk', 'draw', 'veil', 'skid', 'dizzy'].includes(this.state) }
  /** Only its outline shows. Skills other than the dash give it away for a moment; its swipe does not. */
  get hidden(): boolean { return this.veil > 0 && this.seenFor <= 0 && !this.givesAway }
  private get givesAway(): boolean { return ['lift', 'send', 'wind', 'spin', 'draw'].includes(this.state) }
  /** Off the floor, for drawing. */
  get aloft(): boolean { return this.y > 0.5 }
  /** While it dashes or spins it passes through the player instead of pinning them. */
  override get blocks(): boolean { return this.alive && !this.ghost }
  override shove(): void {}
  override stun(): void {}
  override toss(): void {}

  protected begin(t: Tuning): void {
    this.hp = t.swordmasterHealth; this.charged = this.ghost = this.sees = this.aim.on = false
    this.attackNo = this.turn = this.waited = this.veil = this.seenFor = this.blinkIn = this.hang = this.swipeIn = 0; this.rest = 1
    this.yaw = this.pyaw = Math.atan2(-this.x, -this.z); this.y = this.py = 9
    this.enter('spawn')
  }
  private enter(s: SwordmasterState): void { this.state = s; this.time = 0 }
  private settle(t: Tuning): void { this.rest = t.swordmasterRest * (this.charged ? 0.5 : 1) * this.rng.range(0.9, 1.15); this.waited = 0; this.attackNo++; this.unmark() }
  protected override unmark(): void { super.unmark(); if (this.aim) this.aim.on = false }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    const dx = at.x - this.x, dz = at.z - this.z, dist = Math.hypot(dx, dz) || 0.001, to = Math.atan2(dx, dz)
    // `fly` is its speed up or down; null leaves that to gravity
    let wx = 0, wz = 0, grip = 12, turn = 7, fly: number | null = null
    if (this.state === 'spawn') {
      // Drops in from the roof
      const k = Math.min(1, this.time / LAND)
      this.y = 9 * (1 - k * k); this.yaw = to
      if (k >= 1) { this.y = 0.03; this.enter('stalk'); events.push('stomp', this.x, 0, this.z) }
      this.sync(false)
      return
    }
    if (this.veil > 0 && !this.charged && !this.attacking) this.veil = Math.max(0, this.veil - dt)
    if (this.givesAway) this.seenFor = LINGER; else this.seenFor = Math.max(0, this.seenFor - dt)
    this.blinkIn -= dt * this.tempo; this.swipeIn -= dt * this.tempo; this.hang = Math.max(0, this.hang - dt)
    if (this.shouldThink(ctx.tick)) { this.sees = this.physics.sees(this.x, this.y + 1.6, this.z, at.x, at.y + PLAYER.eye * 0.75, at.z); this.followPath(ctx.bigNav, at) }

    switch (this.state) {
      case 'stalk': {
        this.rest -= dt * this.tempo
        if (this.hang > 0) fly = 0
        if (!this.charged && this.hp <= this.maxHp * SECOND_AT) { this.charged = true; this.attackNo = -1; this.enter('draw'); events.push('secondSword', this.x, this.y + 1.8, this.z); break }
        if (this.veil > 0 && this.blinkIn <= 0 && this.teleport(ctx, at)) return
        // Out of range: after you at once, however often that takes
        if (this.outOfRange(at, dist, t) && p.stunFor <= 0) { if (this.target(at, t) > 2) { this.turn = 0; this.crouch(ctx); break } } else if (this.rest <= 0 && mayAttack && this.choose(ctx, dist, dt)) break
        const swipe = this.swipeIn <= 0 && this.sees
        if (swipe && mayAttack && dist < t.swipeReach * 0.75 && Math.abs(at.y - this.y) < 2) { this.turn = 0; this.enter('raise'); events.push('bladeRaise', this.x, this.y + 2, this.z); break }
        const near = swipe || (this.rest <= 0 && this.coming() === 'spin')
        if (!this.sees || dist > (near ? t.swipeReach * 0.6 : 8)) {
          const l = Math.hypot(this.goX, this.goZ) || 1
          wx = (this.goX / l) * t.swordmasterSpeed; wz = (this.goZ / l) * t.swordmasterSpeed
        } else if (!near) {
          // Circles you, sword ready
          if (this.blockedFor > 0.15) { this.side = -this.side; this.blockedFor = 0 }
          const out = dist < 5 ? -0.8 : 0.1, x = (-dz / dist) * this.side + (dx / dist) * out, z = (dx / dist) * this.side + (dz / dist) * out, l = Math.hypot(x, z)
          wx = (x / l) * t.swordmasterSpeed * 0.55; wz = (z / l) * t.swordmasterSpeed * 0.55
        }
        break
      }
      case 'draw':
        if (this.time >= DRAW) { this.settle(t); this.rest = 0.2; this.cloak(Infinity, ctx); this.enter('stalk') }
        break
      case 'veil':
        if (this.time >= VEIL) { this.settle(t); this.rest = 0.2; this.enter('stalk') }
        break

      case 'crouch': {
        const full = this.turn ? AGAIN : t.dashWindup
        turn = 14
        if (this.aloft) fly = 0
        if (this.time < full - LOCK.dash || this.turn) this.lane = this.target(at, t)
        this.show(0.9, this.lane, DASH_WIDE, this.time / full)
        if (this.time >= full) {
          const { dx: ax, dy, dz: az } = this.aim
          this.unmark(); this.hasHit = false; this.ghost = true; this.enter('dash'); events.push('bladeDash', this.x, this.y + 1.2, this.z, ax, dy, az)
        }
        break
      }
      case 'dash': {
        const v = t.bladeDashSpeed * this.tempo
        turn = 0; grip = 400
        wx = this.aim.dx * v; wz = this.aim.dz * v; fly = this.aim.dy * v
        break
      }
      case 'skid':
        turn = 3; grip = 14
        if (this.hang > 0) fly = 0
        if (this.time >= SKID) this.enter('stalk')
        break

      case 'raise': {
        const full = this.turn ? t.swipeWindup * 0.75 : t.swipeWindup
        turn = this.time < full - LOCK.swipe ? 9 : 0
        if (this.aloft) fly = 0
        // Steps in, slower than you run
        if (turn && dist > 2.5) { wx = (dx / dist) * 4; wz = (dz / dist) * 4 }
        this.sweep(SWIPE_HALF, 0, t.swipeReach); this.fan!.fill = this.time / full
        if (this.time >= full) {
          events.push('bladeCut', this.x, this.y + 1.2, this.z, Math.sin(this.yaw), 0, Math.cos(this.yaw), this.turn)
          if (this.inFan(p) && Math.abs(p.y - this.y) < 2.4 && this.reaches(p)) ctx.hurt(t.swipeDamage, this.x, this.z)
          ctx.summons.fan(this.y, 2.4, t.swipeDamage, (s) => this.inFan(s, s.radius) && this.reaches(s))
          this.unmark(); this.enter('cut')
        }
        break
      }
      case 'cut':
        turn = 0
        if (this.aloft) fly = 0
        // With two swords, one swipe from each side
        if (this.time >= CUT_TIME) { if (++this.turn < (this.charged ? 2 : 1)) this.enter('raise'); else { this.swipeIn = t.swipeEvery * this.rng.range(0.9, 1.15); this.enter('stalk') } }
        break

      case 'wind': case 'spin': {
        // Drifts after you all the time, and up to you if it is in the air
        const warn = this.state === 'wind', l = this.sees ? dist : Math.hypot(this.goX, this.goZ) || 1, v = t.spinSpeed * (this.charged ? 1.25 : 1) * (warn ? 0.5 : 1) * this.tempo
        turn = warn ? 7 : 0; grip = 5
        if (dist > 1.5) { wx = ((this.sees ? dx : this.goX) / l) * v; wz = ((this.sees ? dz : this.goZ) / l) * v }
        if (this.aloft) fly = clamp((Math.max(0, at.y) - this.y) * 3, v)
        this.round(t); this.zone!.fill = warn ? this.time / t.spinWindup : 1
        if (warn) { if (this.time >= t.spinWindup) { this.burned = 0; this.ghost = true; this.enter('spin') } break }
        if (this.time >= this.burned * BURN && this.time < t.spinTime) {
          this.burned++; events.push('bladeSpin', this.x, this.y + 1.2, this.z)
          if (Math.hypot(p.x - this.x, p.z - this.z) < t.spinRadius && Math.abs(p.y - this.y) < 2.4 && this.reaches(p)) ctx.hurt(t.spinDamage, this.x, this.z)
          ctx.summons.circle(this.x, this.y, this.z, t.spinRadius, t.spinDamage, 2.4, (s) => this.reaches(s))
        }
        if (this.time >= t.spinTime) { this.settle(t); this.enter('dizzy') }
        break
      }
      case 'dizzy':
        turn = 0
        if (this.time >= DIZZY) this.enter('stalk')
        break

      case 'lift': {
        const full = this.turn ? WAVE_GAP : t.waveWindup, a = this.aim
        turn = this.time < full - LOCK.wave ? 9 : 0
        if (this.aloft) fly = 0
        // Straight at the middle of you, wherever that is
        if (turn) this.point(at.x - this.x, at.y + PLAYER.height * 0.5 - this.y - CHEST, at.z - this.z)
        this.show(CHEST, Math.min(40, this.physics.wallDistance(this.x, this.y + CHEST, this.z, a.dx, a.dy, a.dz, 40)), CUT.wide, this.time / full)
        if (this.time >= full) {
          ctx.slash(this.x + a.dx * 0.9, this.y + CHEST + a.dy * 0.9, this.z + a.dz * 0.9, a.dx, a.dy, a.dz)
          events.push('bladeWave', this.x + a.dx, this.y + CHEST + a.dy, this.z + a.dz, a.dx, a.dy, a.dz, this.turn)
          this.unmark(); this.enter('send')
        }
        break
      }
      case 'send':
        turn = 0
        if (this.aloft) fly = 0
        if (this.time >= CUT_TIME) { if (++this.turn < (this.charged ? t.waveChain : 1)) this.enter('lift'); else { this.settle(t); this.hang = 0; this.enter('skid') } }
        break
    }

    if (!this.ghost && this.overlap(p, this.x + wx * dt, this.z + wz * dt, this.yaw) > this.overlap(p, this.x, this.z, this.yaw)) wx = wz = this.vx = this.vz = 0
    this.loose = this.state !== 'dash'
    // move() pulls it down first
    if (fly !== null) this.vy = fly + GRAVITY * dt
    this.move(wx, wz, grip, dt, ctx, false)
    if (fly !== null) this.vy = 0
    if (this.state === 'dash') this.cutThrough(ctx, at)
    else if (this.ghost && this.state !== 'spin' && this.overlap(p, this.x, this.z, this.yaw) <= 0) this.ghost = false   // solid again once you are clear of it
    if (turn) this.yaw += clamp(wrap(to - this.yaw), turn * dt * this.tempo)
    if (this.fan?.on) { Object.assign(this.fan, { x: this.x, z: this.z }); if (this.state === 'raise') this.fan.yaw = this.yaw }
  }

  private coming(): Attack { const order = this.charged ? TWO : ONE; return order[Math.max(0, this.attackNo) % order.length]! }

  /** Starts the next attack in its order, or the one that fits better from here. */
  private choose(ctx: FightContext, dist: number, dt: number): boolean {
    const { t, events } = ctx
    let next = this.coming()
    this.waited += dt
    if (next === 'veil') { this.cloak(t.veilTime, ctx); this.enter('veil'); return true }
    if (next === 'spin' && dist > t.spinRadius + 1) { if (this.waited < PATIENCE) return false; next = 'wave' }
    if (!this.sees) return false
    this.turn = 0
    if (next === 'spin') { this.enter('wind'); this.round(t); this.zone!.fill = 0; events.push('crouch', this.x, this.y + 1.5, this.z, 0, 0, 0, t.spinWindup / this.tempo) }
    else { this.enter('lift'); events.push('bladeRaise', this.x, this.y + 2, this.z) }
    return true
  }

  /** Its circle goes where it goes, on the floor below it. */
  private round(t: Tuning): void { const y = this.floor(); if (!this.zone?.on) this.mark(this.x, y, this.z, t.spinRadius); else Object.assign(this.zone, { x: this.x, y, z: this.z }) }
  private floor(): number { return this.aloft ? this.y + 0.5 - this.physics.wallDistance(this.x, this.y + 0.5, this.z, 0, -1, 0, 14) : this.y }

  // --- Aiming in the air as well ---

  private point(x: number, y: number, z: number): void { const l = Math.hypot(x, y, z) || 1, a = this.aim; a.dx = x / l; a.dy = y / l; a.dz = z / l }
  /** Shows where the aim goes: a strip in the air, and its shadow on the floor. */
  private show(high: number, far: number, wide: number, fill: number): void {
    const a = this.aim, y = this.y
    Object.assign(a, { on: true, x: this.x, y: y + high, z: this.z, far, wide, fill })
    this.y = this.floor(); this.sweep(0, wide, Math.max(0.5, far * Math.hypot(a.dx, a.dz))); this.y = y
    this.fan!.yaw = Math.atan2(a.dx, a.dz); this.fan!.fill = fill
  }

  // --- Dash ---

  private outOfRange(at: Aim, dist: number, t: Tuning): boolean { return this.sees && (Math.hypot(dist, at.y - this.y) > t.bladeRange || at.y - this.y > HIGH) }
  /** Aims the next dash and returns how far it can go. */
  private target(at: Aim, t: Tuning): number {
    const dx = at.x - this.x, dz = at.z - this.z
    // A mere hop is no reason to leave the floor
    let dy = Math.min(CEILING, Math.max(0, at.y)) - this.y
    if (!this.aloft && dy < 2) dy = 0
    this.point(dx, dy, dz)
    return this.free(Math.min(t.bladeDashRange, Math.max(0, Math.hypot(dx, dy, dz) - STOP)))
  }
  private crouch({ t, events }: FightContext): void {
    this.enter('crouch')
    if (!this.turn) events.push('crouch', this.x, this.y + 1.5, this.z, 0, 0, 0, t.dashWindup / this.tempo)
  }
  /** The lane's whole width counts, and everything it passes in one step. */
  private cutThrough(ctx: FightContext, at: Aim): void {
    const { t, player: p } = ctx, sx = this.x - this.px, sz = this.z - this.pz, flat = sx * sx + sz * sz, gone = Math.hypot(sx, this.y - this.py, sz)
    this.lane -= gone
    const k = flat > 1e-9 ? Math.max(0, Math.min(1, ((p.x - this.px) * sx + (p.z - this.pz) * sz) / flat)) : 0
    if (!this.hasHit && Math.hypot(p.x - this.px - sx * k, p.z - this.pz - sz * k) < DASH_WIDE + PLAYER.radius * 0.5 && p.y - this.y < 2.3 && p.y - this.y > -1.6) { this.hasHit = true; ctx.hurt(t.bladeDashDamage, this.x, this.z) }
    ctx.summons.box(this.x, this.y, this.z, this.yaw, DASH_WIDE, 1, 2.2, t.bladeDashDamage)
    const stopped = this.time > 0.06 && gone < (t.bladeDashSpeed * this.tempo) / 120 * 0.4
    if (this.lane > 0 && !stopped) return
    this.vx *= 0.2; this.vz *= 0.2
    this.sees = this.physics.sees(this.x, this.y + 1.6, this.z, at.x, at.y + PLAYER.eye * 0.75, at.z)
    if (!stopped && p.stunFor <= 0 && this.outOfRange(at, Math.hypot(at.x - this.x, at.z - this.z), t) && this.target(at, t) > 2) { this.turn++; this.crouch(ctx); return }
    this.unmark(); this.hang = this.aloft ? HANG : 0; this.enter('stalk')
  }
  /** How far it can go along its aim before a wall or pillar. */
  private free(most: number): number {
    const { dx, dy, dz } = this.aim, flat = Math.hypot(dx, dz) || 1, wide = 0.45
    let d = most + 0.6
    for (const o of [0, -wide, wide]) d = Math.min(d, this.physics.wallDistance(this.x + (dz / flat) * o, this.y + 0.9, this.z - (dx / flat) * o, dx, dy, dz, d))
    return Math.max(0, Math.min(most, d - 0.6))
  }

  // --- Threshold ---

  private cloak(seconds: number, { events }: FightContext): void { this.veil = seconds; this.blinkIn = VEIL + 0.3; this.seenFor = 0; events.push('veil', this.x, this.y + 1.3, this.z) }
  /** To another side of you, in plain view and never right on top of you. */
  private teleport({ t, events }: FightContext, at: Aim): boolean {
    const { walls } = this.physics, high = at.y > HIGH ? Math.min(CEILING, at.y) : 0
    for (let i = 0; i < 8; i++) {
      const a = this.rng.range(0, Math.PI * 2), d = this.rng.range(5, Math.min(9, t.bladeRange)), x = at.x + Math.sin(a) * d, z = at.z + Math.cos(a) * d
      if (Math.abs(x) > walls.x - 1.5 || Math.abs(z) > walls.z - 1.5 || Math.hypot(x - this.x, z - this.z) < 4) continue
      // Floor under it, and room around it
      const drop = this.physics.wallDistance(x, high + 1, z, 0, -1, 0, 14), y = high ? high : 1 - drop
      if (Math.abs(high ? 0 : y) > 0.1 || this.physics.towers.some((b) => Math.abs(x - b.x) < b.hx + 1 && Math.abs(z - b.z) < b.hz + 1) || !this.physics.sees(x, y + 1.6, z, at.x, at.y + 1.2, at.z)) continue
      events.push('phase', this.x, this.y + 1.3, this.z, x, y + 1.3, z)
      this.x = this.px = x; this.y = this.py = y + 0.03; this.z = this.pz = z; this.vx = this.vy = this.vz = 0
      this.yaw = this.pyaw = Math.atan2(at.x - x, at.z - z)
      this.hang = high ? HANG : 0; this.sees = true; this.ghost = false
      this.blinkIn = t.blinkEvery * (this.charged ? 0.7 : 1); this.rest = Math.max(this.rest, 0.3)
      this.sync(true)
      return true
    }
    this.blinkIn = 0.3
    return false
  }

  /** Pillars stop a blade. */
  private reaches(at: { x: number; y: number; z: number }): boolean { return this.physics.sees(this.x, this.y + 1.3, this.z, at.x, at.y + PLAYER.height / 2, at.z) }
}
