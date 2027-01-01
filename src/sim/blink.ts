import RAPIER from '@dimforge/rapier3d-compat'
import { BLINK } from '../content/reaver'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import { Moves } from './moves'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Foe } from './rifle'

/** What Blink needs from the world around it. */
export interface Rim {
  player: Player; physics: Physics; events: EventQueue
  readonly machines: readonly Machine[]
  /** `touch` is called for every machine in reach, just before it is damaged. */
  blast(x: number, y: number, z: number, radius: number, damage: number, skip: Foe | undefined, touch: (m: Machine) => void): void
  /** Sends shots in front of you back. False when there were none. */
  deflect(yaw: number, reach: number): boolean
}
/** Where a Delayed Blink will take you: feet position. */
export interface Tracer { x: number; y: number; z: number; px: number; py: number; pz: number; dx: number; dy: number; dz: number; left: number }
export type Edge = 'Parry' | 'Stun' | 'Pull'

const BUFFER = 0.2, STEP = 0.25, UPRIGHT = { x: 0, y: 0, z: 0, w: 1 }, RAD = Math.PI / 180
const heavy = (m: Machine): boolean => m.shape.radius > 0.7

/** Reaver's movement skill: gone from here and there at once, past machines but not walls. */
export class Blink extends Moves {
  tracer: Tracer | null = null
  /** Stampede: seconds left. */
  charging = 0
  /** What Blink added to the next attack. */
  edge: Edge | null = null
  private parryFor = 0
  private heading = 0
  private readonly knocked = new Map<Machine, number>()
  private path: ReadonlySet<string> = new Set()
  private wait_ = 0
  private to: { x: number; y: number; z: number } | null = null
  private readonly body = new RAPIER.Capsule(PLAYER.height / 2 - PLAYER.radius, PLAYER.radius - 0.03)

  constructor(private r: Rim) { super(r.player, r.physics) }

  override learn(path: readonly string[]): void { this.path = new Set(path); super.learn(path) }
  override reset(): void { super.reset(); this.stop(); this.wait_ = this.parryFor = 0; this.edge = null }
  override halt(): void { super.halt(); this.stop() }
  private stop(): void { this.to = this.tracer = null; this.charging = 0; if (this.r) this.r.player.lure.left = 0; this.knocked?.clear() }
  override get most(): number { return this.path?.has('spare') ? 2 : 1 }
  /** Under way, or its illusion or cover still there. */
  override get busy(): boolean { return this.charging > 0 || !!this.tracer || this.r.player.lure.left > 0 }
  override get label(): string { return this.charging > 0 || this.path.has('tracerCharge') ? 'Stampede' : this.tracer ? 'Go to tracer' : this.most > 1 ? `Blink ${this.stock}` : 'Blink' }
  override ready(t: Tuning): number {
    if (this.charging > 0) return this.charging / BLINK.chargeTime
    if (this.tracer) return this.tracer.left / BLINK.tracerTime
    const { lure } = this.r.player
    if (lure.left > 0) return lure.left / (lure.all ? BLINK.unseenTime : BLINK.decoyTime)
    return this.stock >= this.most ? 1 : (this.stock + 1 - Math.min(1, this.r.player.dashJumpCooldown / (t.dashJumpCooldown || 1))) / this.most
  }
  override now(t: Tuning): ReturnType<Moves['now']> { return this.busy ? { kind: this.tracer ? 'again' : 'run', left: this.ready(t) } : null }
  override blocked(): void {}

  /** Never sets the player's velocity, so you keep the speed you had. Only Stampede does. */
  override step(cmd: Command, wx: number, wz: number, t: Tuning, dt: number, _events: EventQueue): boolean {
    const p = this.r.player
    p.lure.left = Math.max(0, p.lure.left - dt)
    if (this.parryFor > 0) { this.parryFor -= dt; this.r.deflect(cmd.yaw, BLINK.parryReach) }
    if (!this.busy && this.stock < this.most && (p.dashJumpCooldown -= dt) <= 0) { this.stock++; p.dashJumpCooldown = this.stock < this.most ? t.dashJumpCooldown : 0 }
    if (this.tracer) this.drift(this.tracer, t, dt)
    this.wait_ = cmd.movement ? BUFFER : Math.max(0, this.wait_ - dt)
    if (this.charging > 0) {
      // Pressing again ends it early
      if (cmd.movement) { this.charging = this.wait_ = 0; return false }
      return this.charge(cmd, t, dt)
    }
    if (this.wait_ <= 0) return false
    if (this.tracer) { const { x, y, z } = this.tracer; this.tracer = null; this.jump({ x, y, z }, t); return false }
    if (this.stock <= 0) return false
    if (this.stock === this.most) p.dashJumpCooldown = t.dashJumpCooldown
    this.stock--; this.wait_ = 0
    if (this.path.has('tracerCharge')) { this.charging = BLINK.chargeTime; this.heading = cmd.yaw; this.used = true; this.knocked.clear(); this.r.events.push('stampede'); return this.charge(cmd, t, dt) }
    if (this.path.has('tracer')) { this.send(cmd); return false }
    const l = Math.hypot(wx, wz)
    this.jump(this.reachable(l > 0.01 ? wx / l : -Math.sin(cmd.yaw), 0, l > 0.01 ? wz / l : -Math.cos(cmd.yaw), t.blinkDistance), t)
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

  /** The Blink itself, and what it does here and there. */
  private jump(to: { x: number; y: number; z: number }, t: Tuning): void {
    const { player: p, events } = this.r, { x, y, z } = p, { path } = this
    this.wait_ = 0; this.used = true; this.to = to
    // Upwards it carries you over the edge instead of dropping you at once
    if (to.y > y + 0.5) p.vy = Math.max(p.vy, 2)
    events.push('blink', x, y, z, to.x, to.y, to.z)
    if (path.has('tracerDecoy')) { Object.assign(p.lure, { x, y, z, left: BLINK.decoyTime, all: false }); events.push('decoy', x, y + 1, z) }
    if (path.has('tracerVanish')) { Object.assign(p.lure, { x, y, z, left: BLINK.unseenTime, all: true }); events.push('vanish', x, y + 1, z) }
    if (path.has('nova')) {
      events.push('nova', to.x, to.y, to.z, 0, 1, 0, BLINK.novaRadius)
      this.r.blast(to.x, to.y + 0.8, to.z, BLINK.novaRadius, path.has('novaPower') ? t.damage * BLINK.novaPellets : BLINK.nova, undefined, (m) => {
        if (path.has('novaStun')) m.stun(BLINK.stun)
        if (path.has('novaLaunch') && !heavy(m)) m.toss(BLINK.launch)
      })
    }
    this.edge = path.has('spareParry') ? 'Parry' : path.has('spareStun') ? 'Stun' : path.has('sparePull') ? 'Pull' : null
  }

  /** As far as the room lets you go that way. */
  reachable(dx: number, dy: number, dz: number, far: number): { x: number; y: number; z: number } {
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
    return to
  }
  private inside(x: number, y: number, z: number): { x: number; y: number; z: number } {
    const w = this.r.physics.walls, mx = w.x - PLAYER.radius - 0.02, mz = w.z - PLAYER.radius - 0.02
    return { x: Math.max(-mx, Math.min(mx, x)), y, z: Math.max(-mz, Math.min(mz, z)) }
  }
  private free(x: number, y: number, z: number): boolean {
    return !this.r.physics.world.intersectionWithShape({ x, y: y + PLAYER.height / 2, z }, { x: 0, y: 0, z: 0, w: 1 }, this.body, undefined, GROUP.wallsOnly)
  }

  // --- Delayed ---

  private send(cmd: Command): void {
    const { player: p, events } = this.r, c = Math.cos(cmd.pitch), { x, y, z } = p
    this.tracer = { x, y: y + 0.02, z, px: x, py: y, pz: z, dx: -Math.sin(cmd.yaw) * c, dy: Math.sin(cmd.pitch), dz: -Math.cos(cmd.yaw) * c, left: BLINK.tracerTime }
    events.push('tracer', x, y + 1, z)
  }
  /** Moves like something of your size, so there is always room for you where it is. Slides along floors and walls. */
  private drift(s: Tracer, t: Tuning, dt: number): void {
    s.px = s.x; s.py = s.y; s.pz = s.z
    if ((s.left -= dt) <= 0) { this.tracer = null; return }
    let left = t.blinkDistance * BLINK.tracerSpeed * dt, { dx, dy, dz } = s
    for (let i = 0; i < 3 && left > 1e-4; i++) {
      const hit = this.r.physics.world.castShape({ x: s.x, y: s.y + PLAYER.height / 2, z: s.z }, UPRIGHT, { x: dx, y: dy, z: dz }, this.body, 0.01, left, true, undefined, GROUP.wallsOnly)
      const go = hit ? Math.max(0, Math.min(left, hit.time_of_impact)) : left
      s.x += dx * go; s.y += dy * go; s.z += dz * go; left -= go
      if (!hit) break
      let { x, y, z } = hit.normal1, into = x * dx + y * dy + z * dz
      if (into > 0) { x = -x; y = -y; z = -z; into = -into }
      const floor = y > 0.5
      if (!floor && Math.hypot(dx, dz) > 0.1 && this.free(s.x + dx * 0.15, s.y + 0.5, s.z + dz * 0.15)) { s.y += 0.5; continue }      // a step
      dx -= x * into; dy -= y * into; dz -= z * into
      const l = Math.hypot(dx, dy, dz)
      if (l < 0.05) break
      dx /= l; dy /= l; dz /= l
      // From the floor it goes on along it at full speed; along a wall it slides, and goes on as before past its end
      if (floor) { s.dx = dx; s.dy = dy; s.dz = dz; s.y += 0.005 } else left *= l
    }
    if (s.y > BLINK.tracerCeiling) { s.y = BLINK.tracerCeiling; const l = Math.hypot(s.dx, s.dz) || 1; s.dy = 0; if (l > 0.1) { s.dx /= l; s.dz /= l } }
    const { x, z } = this.inside(s.x, s.y, s.z)
    s.x = x; s.z = z
  }

  private charge(cmd: Command, t: Tuning, dt: number): boolean {
    const p = this.r.player, turn = Math.atan2(Math.sin(cmd.yaw - this.heading), Math.cos(cmd.yaw - this.heading)), most = BLINK.chargeTurn * RAD * dt
    this.charging = Math.max(0, this.charging - dt)
    this.heading += Math.max(-most, Math.min(most, turn))
    const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading), v = t.blinkDistance * BLINK.chargeSpeed
    p.vx = fx * v; p.vz = fz * v; p.vy -= t.gravity * dt
    for (const [m, left] of this.knocked) if (left <= dt) this.knocked.delete(m); else this.knocked.set(m, left - dt)
    for (const m of this.r.machines) {
      const dx = m.x - p.x, dz = m.z - p.z
      if (!m.alive || heavy(m) || this.knocked.has(m) || Math.hypot(dx, dz) > BLINK.knockReach || Math.abs(m.y - p.y) > 1.8 || dx * fx + dz * fz < -0.3) continue
      // Ahead and out of the way, to the side it is on
      const side = dz * fx - dx * fz >= 0 ? 1 : -1
      m.shove(fx * BLINK.knockSpeed - fz * side * BLINK.knockAside, fz * BLINK.knockSpeed + fx * side * BLINK.knockAside, BLINK.knockTime)
      this.knocked.set(m, BLINK.knockGap)
      this.r.events.push('knock', m.x, m.centerY, m.z, fx, 0.3, fz)
    }
    return true
  }

  // --- Extra Charge ---

  /** A shot, a slice or a melee hit went off and hit these. Uses up what Blink added. */
  attacked(foes: Iterable<Foe>): void {
    const { edge } = this, p = this.r.player
    if (!edge) return
    this.edge = null
    this.r.events.push('edge', p.x, p.y + 1.2, p.z)
    if (edge === 'Parry') { this.parryFor = BLINK.parryTime; return }
    for (const m of foes) {
      if (!('kind' in m) || !m.alive) continue
      if (edge === 'Stun') m.stun(BLINK.stun); else this.pull(m)
    }
  }
  private pull(m: Machine): void {
    const p = this.r.player, dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz) || 1, big = heavy(m)
    // Bosses and big machines in the middle of an attack do not budge
    if (m.kind === 'kestrel' || m.kind === 'adder' || m.kind === 'swordmaster' || (big && m.attacking)) return
    const far = d - (big ? BLINK.pullBigStop : BLINK.pullStop), v = Math.min(big ? BLINK.pullBigSpeed : BLINK.pullSpeed, far / 0.2)
    // What is left of the speed carries it the last bit
    if (far > 0) m.shove((dx / d) * v, (dz / d) * v, Math.max(0.05, Math.min(big ? BLINK.pullBigMost : BLINK.pullMost, far / v - 0.1)))
  }
}
