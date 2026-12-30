import RAPIER from '@dimforge/rapier3d-compat'
import { BLINK } from '../content/reaver'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import { Moves } from './moves'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Weapon } from './weapon'

/** What Blink needs from the world around it. */
export interface Rim {
  player: Player; physics: Physics; events: EventQueue; weapon: Weapon
  readonly machines: readonly Machine[]
  /** Damage with hit sparks, from the player. */
  cut(m: Machine, amount: number, dx: number, dz: number): void
  blast(x: number, y: number, z: number, radius: number, damage: number): void
}
export interface Rift { on: boolean; x: number; y: number; z: number; left: number; reach: number; time: number }

const BUFFER = 0.2, STEP = 0.25

/** Reaver's movement skill: gone from here and there at once, past machines but not walls. */
export class Blink extends Moves {
  readonly rifts: Rift[] = Array.from({ length: 6 }, () => ({ on: false, x: 0, y: 0, z: 0, left: 0, reach: 0, time: 0 }))
  private path: ReadonlySet<string> = new Set()
  private wait_ = 0
  private to: { x: number; y: number; z: number } | null = null
  private readonly body = new RAPIER.Capsule(PLAYER.height / 2 - PLAYER.radius, PLAYER.radius - 0.03)

  constructor(private r: Rim) { super(r.player, r.physics) }

  override learn(path: readonly string[]): void { this.path = new Set(path); super.learn(path) }
  override reset(): void { super.reset(); this.to = null; this.wait_ = 0; for (const f of this.rifts ?? []) f.on = false }
  override halt(): void { super.halt(); this.to = null }
  override get most(): number { return this.path?.has('longCharge') ? 2 : 1 }
  override get label(): string { return this.most > 1 ? `Blink ${this.stock}` : 'Blink' }
  override ready(t: Tuning): number { return this.stock >= this.most ? 1 : (this.stock + 1 - Math.min(1, this.r.player.dashJumpCooldown / (t.dashJumpCooldown || 1))) / this.most }
  override blocked(): void {}

  /** Never sets the player's velocity: you keep the speed you had. */
  override step(cmd: Command, wx: number, wz: number, t: Tuning, dt: number, _events: EventQueue): boolean {
    const p = this.r.player
    if (this.stock < this.most && (p.dashJumpCooldown -= dt) <= 0) { this.stock++; p.dashJumpCooldown = this.stock < this.most ? t.dashJumpCooldown : 0 }
    for (const f of this.rifts) if (f.on) this.pull(f, dt)
    this.wait_ = cmd.movement ? BUFFER : Math.max(0, this.wait_ - dt)
    if (this.wait_ > 0 && this.stock > 0) this.go(cmd, wx, wz, t)
    return false
  }
  override goBack(_dt: number): boolean {
    if (!this.to) return false
    const { x, y, z } = this.to, p = this.r.player, ground = p.grounded
    this.to = null
    p.place(x, y, z)
    // Still on the floor: an ordinary jump works right away
    if (ground && this.r.physics.wallDistance(x, y + 0.5, z, 0, -1, 0, 1) < 0.62) { p.grounded = true; p.vy = 0 }
    return true
  }

  private go(cmd: Command, wx: number, wz: number, t: Tuning): void {
    const { player: p, events, weapon } = this.r, l = Math.hypot(wx, wz), long = this.path.has('long')
    let dx = l > 0.01 ? wx / l : -Math.sin(cmd.yaw), dy = 0, dz = l > 0.01 ? wz / l : -Math.cos(cmd.yaw)
    // Long Blink goes where you look, unless the keys say sideways or back
    if (long && cmd.right === 0 && cmd.forward >= 0) {
      const c = Math.cos(cmd.pitch)
      dx = -Math.sin(cmd.yaw) * c; dz = -Math.cos(cmd.yaw) * c; dy = Math.sin(cmd.pitch)
      if (dy < 0 && p.grounded) { dy = 0; dx = -Math.sin(cmd.yaw); dz = -Math.cos(cmd.yaw) }
    }
    const far = t.blinkDistance * (long ? BLINK.long : 1)
    const to = (this.path.has('longClose') && this.closeIn(cmd)) || this.reachable(dx, dy, dz, far)
    if (this.stock === this.most) p.dashJumpCooldown = t.dashJumpCooldown
    this.stock--; this.wait_ = 0; this.used = true; this.to = to
    const { x, y, z } = p
    // Upwards it carries you over the edge instead of dropping you at once
    if (to.y > y + 0.5) p.vy = Math.max(p.vy, 2)
    events.push('blink', x, y, z, to.x, to.y, to.z)
    if (this.path.has('rift')) { this.open(x, y, z); if (this.path.has('riftTwin')) this.open(to.x, to.y, to.z) }
    if (!this.path.has('cut')) return
    const ax = to.x - x, ay = to.y - y, az = to.z - z, d2 = ax * ax + az * az || 1, d = Math.sqrt(d2)
    for (const m of this.r.machines) {
      if (!m.alive) continue
      const k = Math.max(0, Math.min(1, ((m.x - x) * ax + (m.z - z) * az) / d2)), py = y + ay * k
      if (Math.hypot(m.x - x - ax * k, m.z - z - az * k) > (m.shape.halfWidth ?? m.shape.radius) + 0.5 || py > m.y + m.shape.height || py + PLAYER.height < m.y) continue
      if (this.path.has('cutLoad')) weapon.load(BLINK.shells, t)
      this.r.cut(m, BLINK.cut, ax / d, az / d)
      if (m.alive && this.path.has('cutStagger')) m.stun(BLINK.stagger)
      if (!m.alive && this.path.has('cutChain')) { this.stock = this.most; p.dashJumpCooldown = 0 }
    }
  }

  /** As far as the room lets you go that way. */
  reachable(dx: number, dy: number, dz: number, far: number, ghost = this.path.has('longGhost')): { x: number; y: number; z: number } {
    const p = this.r.player, { physics } = this.r, kcc = physics.playerController
    kcc.computeColliderMovement(p.colliderRef, { x: dx * far, y: dy * far, z: dz * far }, undefined, GROUP.playerMoves)
    const m = kcc.computedMovement(), to = this.inside(p.x + m.x, p.y + m.y, p.z + m.z)
    // Slid up a wall and over its top: carry on inwards, so you land on the ledge instead of falling back
    const flat = Math.hypot(dx, dz)
    if (dy > 0.1 && to.y > p.y + 0.5 && flat > 0.01) for (let left = far * flat - Math.hypot(to.x - p.x, to.z - p.z); left > STEP; left -= STEP) {
      const n = this.inside(to.x + (dx / flat) * STEP, to.y, to.z + (dz / flat) * STEP)
      if (!this.free(n.x, n.y, n.z)) break
      to.x = n.x; to.z = n.z
    }
    const went = Math.hypot(to.x - p.x, to.y - p.y, to.z - p.z)
    if (!ghost || went > far - 0.3) return to
    // The farthest free spot that no wall thicker than the limit lies in front of
    let best = to, bestD = Math.max(0, (to.x - p.x) * dx + (to.y - p.y) * dy + (to.z - p.z) * dz), solid = 0
    for (let d = STEP; d <= far + 1e-6; d += STEP) {
      const x = p.x + dx * d, y = p.y + dy * d + 0.05, z = p.z + dz * d, held = this.inside(x, y, z)
      if (held.x !== x || held.z !== z) break
      if (!this.free(x, y, z)) { if ((solid += STEP) > BLINK.wall + 2 * PLAYER.radius) break; continue }
      solid = 0
      if (d > bestD) { bestD = d; best = { x, y, z } }
    }
    return best
  }
  private inside(x: number, y: number, z: number): { x: number; y: number; z: number } {
    const w = this.r.physics.walls, mx = w.x - PLAYER.radius - 0.02, mz = w.z - PLAYER.radius - 0.02
    return { x: Math.max(-mx, Math.min(mx, x)), y, z: Math.max(-mz, Math.min(mz, z)) }
  }
  private free(x: number, y: number, z: number): boolean {
    return !this.r.physics.world.intersectionWithShape({ x, y: y + PLAYER.height / 2, z }, { x: 0, y: 0, z: 0, w: 1 }, this.body, undefined, GROUP.wallsOnly)
  }
  /** In front of the machine under the reticle, if there is one and room for you. */
  private closeIn(cmd: Command): { x: number; y: number; z: number } | null {
    const { player: p, physics } = this.r, eye = p.y + PLAYER.eye, c = Math.cos(cmd.pitch), fx = -Math.sin(cmd.yaw) * c, fy = Math.sin(cmd.pitch), fz = -Math.cos(cmd.yaw) * c
    let best: Machine | null = null, most = Math.cos((BLINK.closeAngle * Math.PI) / 180)
    for (const m of this.r.machines) {
      const x = m.x - p.x, y = m.centerY - eye, z = m.z - p.z, d = Math.hypot(x, y, z) || 1, a = (x * fx + y * fy + z * fz) / d
      if (m.alive && d < BLINK.closeReach && a > most && physics.sees(p.x, eye, p.z, m.x, m.centerY, m.z)) { most = a; best = m }
    }
    if (!best) return null
    const x = best.x - p.x, z = best.z - p.z, d = Math.hypot(x, z) || 1, body = best.shape.halfWidth ? Math.max(best.shape.halfWidth, best.shape.halfLength ?? 0) : best.shape.radius
    for (let stop = BLINK.closeStop + body; stop < d; stop += 0.75) {
      const ax = p.x + (x / d) * (d - stop), az = p.z + (z / d) * (d - stop)
      // On the machine's own floor, or your own when it flies
      for (const y of best.y > p.y + 4 ? [p.y] : [best.y, p.y]) if (!physics.inPit(ax, az, 0.3) && this.free(ax, y + 0.06, az)) return this.inside(ax, y + 0.03, az)
    }
    return { x: p.x, y: p.y, z: p.z }
  }

  // --- Rifts ---

  private open(x: number, y: number, z: number): void {
    const deep = this.path.has('riftDeep'), f = this.rifts.find((r) => !r.on) ?? this.rifts[0]!
    Object.assign(f, { on: true, x, y, z, left: deep ? BLINK.deepTime : BLINK.riftTime, reach: deep ? BLINK.deepReach : BLINK.riftReach, time: 0 })
    this.r.events.push('rift', x, y + 1, z)
  }
  private pull(f: Rift, dt: number): void {
    f.left -= dt; f.time += dt
    if (f.left <= 0) {
      f.on = false
      if (this.path.has('riftBurst')) { this.r.events.push('explode', f.x, f.y + 0.8, f.z, 0, 1, 0, BLINK.burstRadius); this.r.blast(f.x, f.y + 0.8, f.z, BLINK.burstRadius, BLINK.burst) }
      return
    }
    for (const m of this.r.machines) {
      const dx = f.x - m.x, dz = f.z - m.z, d = Math.hypot(dx, dz) || 1
      // What has begun to attack finishes it as warned
      if (!m.alive || d > f.reach || m.attacking || Math.abs(m.y - f.y) > 2.5 || !this.r.physics.sees(f.x, f.y + 1, f.z, m.x, m.centerY, m.z)) continue
      if (m.shape.radius > 0.7) { m.slowTo = m.slowFor > 0 ? Math.min(m.slowTo, BLINK.riftSlow) : BLINK.riftSlow; m.slowFor = Math.max(m.slowFor, 0.15) }
      else if (d > 0.7) m.shove((dx / d) * BLINK.riftPull, (dz / d) * BLINK.riftPull, 0.03)
    }
  }
}
