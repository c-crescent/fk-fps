import type { Tuning } from '../content/tuning'
import { Machine, type Aim, type FightContext, type Shape } from './machine'
import type { Physics } from './physics'
import { PLAYER } from './player'
import type { Rng } from './rng'

/** Its pale mask and the back of its helmet are the weak point: in reach from every side. */
const SHAPE: Shape = { radius: 0.72, height: 2.75, headY: 2.85, headRadius: 0.36, halfWidth: 0.7, halfLength: 0.6 }
/** The heading of a dash or a slash is fixed for this long before it comes. */
export const LOCK = 0.22
/** Half the width of a dash's lane and of a slash's fan, without the player's own size. */
export const DASH_WIDE = 1.1, SLASH_HALF = 1.1
/** Below this share of its health it draws a second sword. */
export const SECOND_AT = 0.3
const LAND = 0.55, DRAW = 1.3, SKID = 0.45, CUT_TIME = 0.16, DIZZY = 0.9, WAVE_GAP = 0.42, BURN = 0.4
/** Walks after you this long for a slash before it dashes instead. */
const PATIENCE = 1.4
/** It wants this much space before it sends a slash along the floor. */
const ROOM_FOR_WAVE = 6.5
type Attack = 'dash' | 'slash' | 'spin' | 'wave'
const ONE: Attack[] = ['dash', 'slash', 'wave', 'dash', 'spin'], TWO: Attack[] = ['dash', 'spin', 'wave', 'slash']
export type SwordmasterState = 'spawn' | 'stalk' | 'draw' | 'crouch' | 'dash' | 'skid' | 'raise' | 'cut' | 'wind' | 'spin' | 'dizzy' | 'lift' | 'send'

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** A duellist: dashes through you, cuts three times in front of it, spins after you, and sends slashes along the floor. Every move shows its area first. */
export class Swordmaster extends Machine {
  readonly kind = 'swordmaster'
  boss = true
  /** Has drawn its second sword. */
  charged = false
  state: SwordmasterState = 'spawn'
  /** Which cut of a series this is, from 0. */
  turn = 0
  private rest = 0
  private attackNo = 0
  private waited = 0
  private lane = 0
  private hasHit = false
  private ghost = false
  private burned = 0
  private sees = false

  constructor(physics: Physics, rng: Rng, index: number) { super(physics, rng, index, SHAPE) }

  get attacking(): boolean { return this.alive && !['spawn', 'stalk', 'draw', 'skid', 'dizzy'].includes(this.state) }
  /** While it dashes or spins it passes through the player instead of pinning them. */
  override get blocks(): boolean { return this.alive && !this.ghost }
  override shove(): void {}
  override stun(): void {}
  override toss(): void {}

  protected begin(t: Tuning): void {
    this.hp = t.swordmasterHealth; this.charged = this.ghost = this.sees = false
    this.attackNo = this.turn = this.waited = 0; this.rest = 1
    this.yaw = this.pyaw = Math.atan2(-this.x, -this.z); this.y = this.py = 9
    this.enter('spawn')
  }
  private enter(s: SwordmasterState): void { this.state = s; this.time = 0 }
  private settle(t: Tuning): void { this.rest = t.swordmasterRest * (this.charged ? 0.5 : 1) * this.rng.range(0.9, 1.15); this.waited = 0; this.attackNo++; this.unmark() }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    const dx = at.x - this.x, dz = at.z - this.z, dist = Math.hypot(dx, dz) || 0.001, to = Math.atan2(dx, dz)
    let wx = 0, wz = 0, grip = 12, turn = 7
    if (this.state === 'spawn') {
      // Drops in from the roof
      const k = Math.min(1, this.time / LAND)
      this.y = 9 * (1 - k * k); this.yaw = to
      if (k >= 1) { this.y = 0.03; this.enter('stalk'); events.push('stomp', this.x, 0, this.z) }
      this.sync(false)
      return
    }
    if (this.shouldThink(ctx.tick)) { this.sees = this.physics.sees(this.x, this.y + 1.6, this.z, at.x, at.y + PLAYER.eye * 0.75, at.z); this.followPath(ctx.bigNav, at) }

    switch (this.state) {
      case 'stalk': {
        this.rest -= dt * this.tempo
        if (!this.charged && this.hp <= this.maxHp * SECOND_AT) { this.charged = true; this.attackNo = -1; this.enter('draw'); events.push('secondSword', this.x, this.y + 1.8, this.z); break }
        if (this.rest <= 0 && mayAttack && this.choose(ctx, at, dist, dt)) break
        const near = this.rest <= 0 && this.coming() === 'slash'
        if (!this.sees || dist > (near ? t.slashReach * 0.6 : 8)) {
          const l = Math.hypot(this.goX, this.goZ) || 1
          wx = (this.goX / l) * t.swordmasterSpeed; wz = (this.goZ / l) * t.swordmasterSpeed
        } else if (this.coming() === 'wave' && dist < ROOM_FOR_WAVE) {
          // Steps back to send one along the floor
          wx = (-dx / dist) * t.swordmasterSpeed; wz = (-dz / dist) * t.swordmasterSpeed
        } else if (!near) {
          // Circles you, sword ready
          if (this.blockedFor > 0.15) { this.side = -this.side; this.blockedFor = 0 }
          const out = dist < 5 ? -0.8 : 0.1, x = (-dz / dist) * this.side + (dx / dist) * out, z = (dx / dist) * this.side + (dz / dist) * out, l = Math.hypot(x, z)
          wx = (x / l) * t.swordmasterSpeed * 0.55; wz = (z / l) * t.swordmasterSpeed * 0.55
        }
        break
      }
      case 'draw':
        if (this.time >= DRAW) { this.settle(t); this.rest = 0.2; this.enter('stalk') }
        break

      case 'crouch': {
        const full = this.turn ? t.dashWindup * 0.62 : t.dashWindup
        turn = this.time < full - LOCK ? 9 : 0
        this.lane = this.free(this.yaw, Math.min(t.bladeDashRange, Math.max(9, dist + 5)))
        this.sweep(0, DASH_WIDE, this.lane + 0.6); this.fan!.fill = this.time / full
        if (this.time >= full) { this.unmark(); this.hasHit = false; this.ghost = true; this.enter('dash'); events.push('bladeDash', this.x, this.y + 1.2, this.z, Math.sin(this.yaw), 0, Math.cos(this.yaw)) }
        break
      }
      case 'dash':
        turn = 0; grip = 400
        wx = Math.sin(this.yaw) * t.bladeDashSpeed * this.tempo; wz = Math.cos(this.yaw) * t.bladeDashSpeed * this.tempo
        break
      case 'skid':
        turn = 3; grip = 14
        if (this.time >= SKID) this.enter('stalk')
        break

      case 'raise': {
        const full = this.turn ? t.slashWindup * 0.75 : t.slashWindup
        turn = this.time < full - LOCK ? 9 : 0
        // Steps in, slower than you run
        if (this.time < full - LOCK && dist > 3) { wx = (dx / dist) * 6; wz = (dz / dist) * 6 }
        this.sweep(SLASH_HALF, 0, t.slashReach); this.fan!.fill = this.time / full
        if (this.time >= full) {
          events.push('bladeCut', this.x, this.y + 1.2, this.z, Math.sin(this.yaw), 0, Math.cos(this.yaw), this.turn)
          if (this.inFan(p) && Math.abs(p.y - this.y) < 2.4 && this.reaches(p)) ctx.hurt(t.slashDamage, this.x, this.z)
          ctx.summons.fan(this.y, 2.4, t.slashDamage, (s) => this.inFan(s, s.radius) && this.reaches(s))
          this.unmark(); this.enter('cut')
        }
        break
      }
      case 'cut':
        turn = 0
        if (this.time >= CUT_TIME) {
          if (++this.turn < t.slashCuts) { this.enter('raise'); events.push('bladeRaise', this.x, this.y + 2, this.z, 0, 0, 0, 1) } else { this.settle(t); this.enter('skid') }
        }
        break

      case 'wind':
        this.round(t); this.zone!.fill = this.time / t.spinWindup
        if (this.time >= t.spinWindup) { this.burned = 0; this.ghost = true; this.enter('spin') }
        break
      case 'spin': {
        turn = 0; grip = 5
        const l = this.sees ? dist : Math.hypot(this.goX, this.goZ) || 1, x = this.sees ? dx : this.goX, z = this.sees ? dz : this.goZ, v = t.spinSpeed * (this.charged ? 1.12 : 1) * this.tempo
        if (dist > 0.5) { wx = (x / l) * v; wz = (z / l) * v }
        if (this.time >= this.burned * BURN && this.time < t.spinTime) {
          this.burned++; events.push('bladeSpin', this.x, this.y + 1.2, this.z)
          if (Math.hypot(p.x - this.x, p.z - this.z) < t.spinRadius && Math.abs(p.y - this.y) < 2.4 && this.reaches(p)) ctx.hurt(t.spinDamage, this.x, this.z)
          ctx.summons.circle(this.x, this.y, this.z, t.spinRadius, t.spinDamage, 2.4, (s) => this.reaches(s))
        }
        this.round(t); this.zone!.fill = 1
        if (this.time >= t.spinTime) { this.settle(t); this.enter('dizzy') }
        break
      }
      case 'dizzy':
        turn = 0
        if (this.time >= DIZZY) this.enter('stalk')
        break

      case 'lift': {
        const full = this.turn ? WAVE_GAP : t.waveWindup
        turn = this.time < full - LOCK ? 9 : 0
        this.sweep(0, 1.5, Math.min(40, this.free(this.yaw, 40, 0) + 0.6)); this.fan!.fill = this.time / full
        if (this.time >= full) {
          const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
          ctx.slash(this.x + s * 0.9, this.y, this.z + c * 0.9, this.yaw)
          events.push('bladeWave', this.x + s, this.y + 0.6, this.z + c, s, 0, c, this.turn)
          this.unmark(); this.enter('send')
        }
        break
      }
      case 'send':
        turn = 0
        if (this.time >= CUT_TIME) { if (++this.turn < (this.charged ? 3 : 1)) this.enter('lift'); else { this.settle(t); this.enter('skid') } }
        break
    }

    if (!this.ghost && this.overlap(p, this.x + wx * dt, this.z + wz * dt, this.yaw) > this.overlap(p, this.x, this.z, this.yaw)) wx = wz = this.vx = this.vz = 0
    this.loose = this.state !== 'dash'
    this.move(wx, wz, grip, dt, ctx, false)
    if (this.state === 'dash') this.cutThrough(ctx)
    else if (this.ghost && this.state !== 'spin' && this.overlap(p, this.x, this.z, this.yaw) <= 0) this.ghost = false   // solid again once you are clear of it
    if (turn) this.yaw += Math.max(-turn * dt * this.tempo, Math.min(turn * dt * this.tempo, wrap(to - this.yaw)))
    if (this.fan?.on) Object.assign(this.fan, { x: this.x, y: this.y, z: this.z, yaw: this.yaw })
  }

  private coming(): Attack { const order = this.charged ? TWO : ONE; return order[Math.max(0, this.attackNo) % order.length]! }

  /** Starts the next attack in its order, or the one that fits better from here. */
  private choose(ctx: FightContext, at: Aim, dist: number, dt: number): boolean {
    const { t, events } = ctx
    let next = this.coming()
    this.waited += dt
    if (next === 'slash' && dist > t.slashReach * 0.75) { if (this.waited < PATIENCE) return false; next = 'dash' }
    if (next === 'wave' && dist < ROOM_FOR_WAVE - 0.5 && this.waited < 0.8) return false   // still stepping back, unless something is behind it
    if (!this.sees) return false
    this.turn = 0
    const to = Math.atan2(at.x - this.x, at.z - this.z)
    if (next === 'dash' && this.free(to, 4) < 3) next = 'wave'
    if (next === 'spin' && dist > 14) next = 'dash'
    if (next === 'dash') { this.enter('crouch'); events.push('crouch', this.x, this.y + 1.5, this.z, 0, 0, 0, t.dashWindup / this.tempo) }
    else if (next === 'slash') { this.enter('raise'); events.push('bladeRaise', this.x, this.y + 2, this.z) }
    else if (next === 'spin') { this.enter('wind'); this.round(t); this.zone!.fill = 0; events.push('crouch', this.x, this.y + 1.5, this.z, 0, 0, 0, t.spinWindup / this.tempo) }
    else { this.enter('lift'); events.push('bladeRaise', this.x, this.y + 2, this.z) }
    return true
  }
  /** Its circle goes where it goes. */
  private round(t: Tuning): void { if (!this.zone?.on) this.mark(this.x, this.y, this.z, t.spinRadius); else Object.assign(this.zone, { x: this.x, y: this.y, z: this.z }) }

  /** The lane's whole width counts, and everything it passes in one step. */
  private cutThrough(ctx: FightContext): void {
    const { t, player: p, events } = ctx, s = Math.sin(this.yaw), c = Math.cos(this.yaw), gone = Math.hypot(this.x - this.px, this.z - this.pz)
    this.lane -= gone
    const dx = p.x - this.x, dz = p.z - this.z, along = dx * s + dz * c, side = Math.abs(dx * c - dz * s)
    if (!this.hasHit && side < DASH_WIDE + PLAYER.radius * 0.5 && along < 1 && along > -gone - 0.5 && p.y - this.y < 2.2 && p.y - this.y > -1.5) { this.hasHit = true; ctx.hurt(t.bladeDashDamage, this.x, this.z) }
    ctx.summons.box(this.x, this.y, this.z, this.yaw, DASH_WIDE, 1, 2.2, t.bladeDashDamage)
    const stopped = this.time > 0.06 && gone < (t.bladeDashSpeed * this.tempo) / 120 * 0.4
    if (this.lane > 0 && !stopped) return
    this.vx *= 0.25; this.vz *= 0.25
    // With two swords it comes back for more
    if (this.charged && ++this.turn < t.dashChain && p.stunFor <= 0) { this.enter('crouch'); events.push('crouch', this.x, this.y + 1.5, this.z, 0, 0, 0, t.dashWindup * 0.62) } else { this.settle(t); this.enter('skid') }
  }

  /** How far it can go in a direction before a wall or pillar. */
  private free(yaw: number, most: number, wide = 0.7): number {
    const s = Math.sin(yaw), c = Math.cos(yaw)
    let d = most + 0.9
    for (const o of wide ? [0, -wide, wide] : [0]) d = Math.min(d, this.physics.wallDistance(this.x + c * o, this.y + 0.9, this.z - s * o, s, 0, c, d))
    return Math.max(0, Math.min(most, d - 0.9))
  }
  /** Pillars stop a blade. */
  private reaches(at: { x: number; y: number; z: number }): boolean { return this.physics.sees(this.x, this.y + 1.3, this.z, at.x, at.y + PLAYER.height / 2, at.z) }
}
