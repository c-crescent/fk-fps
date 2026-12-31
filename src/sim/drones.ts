import { DRONE } from '../content/tinker'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import { centre, heavy, spot, wide } from './flamethrower'
import { Moves } from './moves'
import type { Nav } from './nav'
import { PLAYER } from './player'
import type { Foe } from './rifle'
import { Summon } from './summons'
import type { Yard } from './turrets'

/** What the second drone does instead of shooting. */
export type Role = 'gun' | 'shield' | 'bomber' | 'booster'
export class Drone extends Summon {
  role: Role = 'gun'
  /** Seconds until it is rebuilt, while it is gone. */
  back = 0
  yaw = 0
  /** Until its next shot, and until the next use of what its upgrade adds. */
  wait = 0; trick = 0
  /** Bomber: on its way down. Grounded: seconds of a charge left. */
  diving = false; charging = 0
  /** 1 right after a shot, fades to 0. */
  kick = 0
  target: Foe | null = null; think = 0
  /** Fall speed on the ground; seconds without getting closer to you. */
  vy = 0; lost = 0
  dx = 0; dz = 1
  readonly struck = new Set<Foe>()
  constructor() { super('drone') }
}
export interface Bomb { on: boolean; size: 0 | 1 | 2; well: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; life: number }
export interface Well { on: boolean; x: number; y: number; z: number; left: number }

const GRAVITY = 20, FEET = 1.05

/** Tinker's Shift skill: a drone that is always there and fights by itself. Shift sends it at the machine under your crosshair. It never moves you. */
export class Drones extends Moves {
  readonly all = [new Drone(), new Drone()]
  readonly bombs: Bomb[] = Array.from({ length: 48 }, () => ({ on: false, size: 0, well: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, life: 0 }))
  readonly wells: Well[] = Array.from({ length: 3 }, () => ({ on: false, x: 0, y: 0, z: 0, left: 0 }))
  /** The machine it was sent at, and for how much longer. */
  order: Foe | null = null; orderFor = 0
  /** Booster: seconds of extra damage left. */
  boostFor = 0
  private path: ReadonlySet<string> = new Set()
  private readonly full = { hp: 1, back: 1 }
  private spin = 0
  /** Which way you look: the drones keep to that side of you. */
  private facing = 0

  constructor(private d: Yard & { nav(): Nav | null }) { super(d.player, d.physics); d.summons.list.push(...this.all) }

  private get count(): number { return this.path.has('groundNone') ? 0 : this.path.has('multi') ? 2 : 1 }
  /** Seconds until the Shield Drone gives you more, or null without one. A new one takes 2 seconds to start. */
  get shieldIn(): number | null { const d = this.path.has('multiShield') ? this.all.find((x) => x.role === 'shield') : undefined; return d ? (d.alive ? Math.max(0, d.trick) : d.back + 2) : null }
  get ground(): boolean { return this.path.has('grounded') }
  private get here(): boolean { return this.all.some((d) => d.alive && d.role !== 'shield' && d.role !== 'booster') }
  override learn(path: readonly string[]): void {
    this.path = new Set(path)
    this.all.forEach((d, i) => {
      const was = d.alive || d.back > 0, on = i < this.count
      d.role = i && path.includes('multiShield') ? 'shield' : i && path.includes('multiBomb') ? 'bomber' : i && path.includes('multiBuff') ? 'booster' : 'gun'
      d.flying = !this.ground; d.radius = 0.4; d.low = this.ground ? 0 : 0.75; d.high = this.ground ? 1.15 : 1.35
      if (on && !was) this.build(d); else if (!on) { d.alive = false; d.back = 0; d.target = null }
    })
    super.learn(path)
  }
  /** Also after every change of room: they come along, repaired or not. */
  override reset(): void {
    super.reset()
    if (!this.path) return
    this.endOrder(0)
    for (const b of this.bombs) b.on = false
    for (const w of this.wells) w.on = false
    for (const d of this.all) if (d.alive) this.home(d)
  }
  override halt(): void {}
  override blocked(): void {}
  override get most(): number { return this.path?.has('groundNone') ? 0 : 1 }
  override get safe(): boolean { return false }
  override get busy(): boolean { return this.orderFor > 0 }
  override get label(): string { return !this.count ? 'No drone' : !this.here ? 'Drone rebuilding' : this.orderFor > 0 ? 'Drone attacking' : 'Drone' }
  /** While the order lasts it drains; then the wait; without a drone, until one is back. */
  override ready(t: Tuning): number {
    if (!this.count) return 1
    if (this.orderFor > 0) return this.orderFor / DRONE.order
    const wait = 1 - Math.min(1, this.d.player.dashJumpCooldown / (t.dashJumpCooldown || 1))
    if (this.here) return this.stock > 0 ? 1 : wait
    return Math.min(wait, 1 - Math.min(1, Math.min(...this.all.filter((d) => d.back > 0).map((d) => d.back), this.full.back) / this.full.back))
  }
  override now(): ReturnType<Moves['now']> { return this.orderFor > 0 ? { kind: 'run', left: this.orderFor / DRONE.order } : null }
  override refund(seconds: number): void {
    const p = this.d.player
    if (this.here) p.dashJumpCooldown = Math.max(0, p.dashJumpCooldown - seconds); else this.hasten(seconds)
  }
  hasten(seconds: number): void { for (const d of this.all) if (d.back > 0) d.back = Math.max(1e-6, d.back - seconds) }
  /** Booster: times your own weapon's damage. */
  get power(): number { return this.boostFor > 0 ? DRONE.buff : 1 }

  private endOrder(wait: number): void { this.order = null; this.orderFor = 0; this.stock = wait > 0 ? 0 : this.most; this.d.player.dashJumpCooldown = wait }

  /** Only the key and its wait. The drones themselves act in `act`, after everything has moved. */
  override step(cmd: Command, _wx: number, _wz: number, t: Tuning, dt: number): boolean {
    const p = this.d.player
    this.facing = cmd.yaw
    if (!this.count) return false
    if (this.orderFor > 0) { this.orderFor -= dt; if (this.orderFor <= 0 || !this.order?.alive || !this.here) this.endOrder(t.dashJumpCooldown) }
    else {
      p.dashJumpCooldown = Math.max(0, p.dashJumpCooldown - dt)
      this.stock = this.here && p.dashJumpCooldown <= 0 ? 1 : 0
    }
    if (!cmd.movement || this.stock <= 0) return false
    const foe = this.pick(cmd)
    if (!foe) { this.d.events.push('noOrder'); return false }
    this.order = foe; this.orderFor = DRONE.order; this.stock = 0; this.used = true
    for (const d of this.all) if (d.alive && d.role === 'gun') { d.target = foe; d.think = 12 }
    this.d.events.push('order', foe.x, centre(foe), foe.z)
    return false
  }
  /** The machine closest to the crosshair that you can see. */
  private pick(cmd: Command): Foe | null {
    const p = this.d.player, c = Math.cos(cmd.pitch), fx = -Math.sin(cmd.yaw) * c, fy = Math.sin(cmd.pitch), fz = -Math.cos(cmd.yaw) * c, eye = p.y + PLAYER.eye
    let best: Foe | null = null, least = (DRONE.pick * Math.PI) / 180
    for (const foe of this.d.foes) {
      if (!foe.alive) continue
      const dx = foe.x - p.x, dy = centre(foe) - eye, dz = foe.z - p.z, l = Math.hypot(dx, dy, dz) || 1
      // Counts from the edge of its body, so a big one close by is easy to point at
      const off = Math.max(0, Math.acos(Math.max(-1, Math.min(1, (dx * fx + dy * fy + dz * fz) / l))) - Math.atan(wide(foe) / l)) + l * 1e-4
      if (l > DRONE.orderReach || off >= least || !this.d.physics.sees(p.x, eye, p.z, foe.x, centre(foe), foe.z)) continue
      best = foe; least = off
    }
    return best
  }

  // --- The drones ---

  private build(d: Drone): void { d.alive = true; d.back = 0; d.hp = d.most = this.full.hp; d.flash = d.wait = d.vy = d.lost = 0; d.trick = 2; d.diving = false; d.charging = 0; d.target = null; this.home(d) }
  private home(d: Drone): void { const p = this.d.player, i = this.all.indexOf(d); d.jump(p.x + (i ? -0.8 : 0.8), p.y + (this.ground ? 0.05 : DRONE.height - FEET), p.z); d.vy = d.lost = 0; d.diving = false; d.charging = 0 }
  /** One was destroyed, or blew itself up. */
  fell(d: Drone, wait = this.full.back): void {
    d.alive = d.diving = false; d.charging = 0; d.back = wait; d.target = null
    this.d.events.push('droneDown', d.x, d.middle, d.z)
  }

  act(dt: number, t: Tuning): void {
    const hp = t.droneHealth * (this.ground ? DRONE.groundHealth : 1)
    if (hp !== this.full.hp) for (const d of this.all) if (d.alive) { d.hp = Math.min(hp, (d.hp / d.most) * hp); d.most = hp }
    this.full.hp = hp; this.full.back = t.droneRebuild
    this.boostFor = Math.max(0, this.boostFor - dt); this.spin += dt
    for (let i = 0; i < this.count; i++) {
      const d = this.all[i]!
      d.px = d.x; d.py = d.y; d.pz = d.z; d.kick = Math.max(0, d.kick - dt * 8)
      if (!d.alive) { if ((d.back -= dt) <= 0) { this.build(d); this.d.events.push('droneUp', d.x, d.middle, d.z) } continue }
      if (d.target && !d.target.alive) { d.target = null; d.think = 0 }
      if (--d.think <= 0) { d.think = 12; d.target = this.order?.alive && d.role !== 'bomber' ? this.order : this.nearest(d, d.role === 'bomber' ? DRONE.range * 1.3 : DRONE.range) }
      if (this.ground) this.drive(d, dt, t); else this.hover(d, i, dt, t)
      if (!d.alive) continue
      d.wait = Math.max(0, d.wait - dt); d.trick -= dt
      this.special(d, t)
      if (d.role === 'gun' && d.target && d.wait <= 0 && d.charging <= 0) this.shoot(d, d.target, t)
    }
    for (const b of this.bombs) if (b.on) this.fall(b, dt, t)
    for (const w of this.wells) if (w.on) this.pull(w, dt, t)
  }

  private nearest(d: Drone, range: number): Foe | null {
    let best: Foe | null = null, least = range
    for (const foe of this.d.foes) {
      if (!foe.alive) continue
      const a = spot(foe, d.x, d.z), far = Math.hypot(a.x - d.x, centre(foe) - d.middle, a.z - d.z) - wide(foe)
      if (far >= least || !this.d.physics.sees(d.x, d.middle, d.z, a.x, centre(foe), a.z)) continue
      best = foe; least = far
    }
    return best
  }
  private shoot(d: Drone, foe: Foe, t: Tuning): void {
    const a = spot(foe, d.x, d.z), y = d.middle, dx = a.x - d.x, dy = centre(foe) - y, dz = a.z - d.z, l = Math.hypot(dx, dy, dz) || 1, far = Math.max(0, l - wide(foe) * 0.8)
    if (far > DRONE.range * 1.2 || !this.d.physics.sees(d.x, y, d.z, a.x, centre(foe), a.z)) return
    d.wait = 1 / (DRONE.rate * (foe === this.order ? DRONE.orderRate : 1)); d.kick = 1
    this.d.events.push('droneShot', d.x + (dx / l) * far, y + (dy / l) * far, d.z + (dz / l) * far, dx / l, dy / l, dz / l, far)
    this.d.sting(foe, t.droneDamage * (this.ground ? DRONE.ground : 1))
  }

  // --- Flying ---

  private hover(d: Drone, i: number, dt: number, t: Tuning): void {
    const { player: p, physics } = this.d, side = i ? -DRONE.side : DRONE.side
    if (d.diving) { this.dive(d, dt, t); return }
    // Beside your shoulder, or over the machine it was sent at
    const sent = d.role === 'gun' && this.order?.alive ? this.order : null, c = Math.cos(this.facing), s0 = Math.sin(this.facing)
    let gx = p.x + c * side - s0 * DRONE.ahead, gz = p.z - s0 * side - c * DRONE.ahead, gy = p.y + DRONE.height + Math.sin(this.spin * 1.7 + i * 2) * 0.15
    if (sent) {
      const l = Math.hypot(d.x - sent.x, d.z - sent.z) || 1, stop = DRONE.orderStop + wide(sent)
      gx = sent.x + ((d.x - sent.x) / l) * stop; gz = sent.z + ((d.z - sent.z) / l) * stop; gy = Math.max(p.y, sent.y) + DRONE.height + 0.8
    }
    const dx = gx - d.x, dz = gz - d.z, l = Math.hypot(dx, dz), y = d.middle, v = Math.min(DRONE.speed, l * 5), e = 1 - Math.exp(-7 * dt)
    d.vx += ((l > 0.01 ? (dx / l) * v : 0) - d.vx) * e; d.vz += ((l > 0.01 ? (dz / l) * v : 0) - d.vz) * e
    // Over whatever stands in the way
    const s = Math.hypot(d.vx, d.vz), free = s > 0.3 ? physics.wallDistance(d.x, y, d.z, d.vx / s, 0, d.vz / s, 1.2) : 1.2, blocked = free < 1.1
    const floor = y - physics.wallDistance(d.x, y, d.z, 0, -1, 0, 6), up = Math.max(0, physics.wallDistance(d.x, y, d.z, 0, 1, 0, 2) - 0.4)
    const lift = blocked ? 6 : Math.max(-6, Math.min(6, (Math.max(gy, floor + 1) - y) * 4))
    d.y += Math.min(lift * dt, up)
    const go = Math.min(1, Math.max(0, free - 0.4) / Math.max(1e-6, s * dt))
    d.x += d.vx * dt * go; d.z += d.vz * dt * go
    d.lost = blocked && l > 2 ? d.lost + dt : Math.max(0, d.lost - dt * 2)
    if (d.lost > 1.5 || (!sent && Math.hypot(p.x - d.x, p.z - d.z) > DRONE.far)) { this.home(d); this.d.events.push('droneUp', d.x, d.middle, d.z) }
    this.face(d, d.target ?? (sent as Foe | null), dt)
  }
  private face(d: Drone, foe: Foe | null, dt: number): void {
    const p = this.d.player, to = foe ? Math.atan2(foe.x - d.x, foe.z - d.z) : Math.hypot(d.vx, d.vz) > 1 ? Math.atan2(d.vx, d.vz) : Math.atan2(p.x - d.x, p.z - d.z) + Math.PI
    d.yaw += Math.atan2(Math.sin(to - d.yaw), Math.cos(to - d.yaw)) * Math.min(1, dt * 10)
  }

  // --- What the upgrades add ---

  private special(d: Drone, t: Tuning): void {
    const { player: p, events } = this.d
    if (d.trick > 0) return
    if (d.role === 'shield') {
      d.trick = DRONE.shieldEvery
      if (p.shield >= DRONE.shieldMost) return
      if (p.shield <= 0) events.push('shieldUp')
      p.shield = Math.min(DRONE.shieldMost, p.shield + DRONE.shieldGives); events.push('giveShield', d.x, d.middle, d.z)
    } else if (d.role === 'booster') { d.trick = DRONE.buffEvery; this.boostFor = DRONE.buffTime; events.push('giveDamage', d.x, d.middle, d.z) }
    else if (d.role === 'bomber') { if (d.target && !d.diving) { d.diving = true; d.lost = 0; events.push('droneDive', d.x, d.middle, d.z) } }
    else if (this.path.has('cluster') && d.target) this.release(d, d.target)
    else if (this.path.has('groundCharge') && d.target) this.ram(d, d.target)
    else if (this.path.has('groundShock') && this.d.foes.some((m) => { const a = spot(m, d.x, d.z); return m.alive && Math.abs(a.y - d.y) < 3 && Math.hypot(a.x - d.x, a.z - d.z) - wide(m) < DRONE.waveRadius * 0.75 })) {
      d.trick = DRONE.waveEvery; events.push('droneWave', d.x, d.y, d.z, 0, 1, 0, DRONE.waveRadius)
      this.d.blast(d.x, d.y + 0.6, d.z, DRONE.waveRadius, t.droneDamage * DRONE.wave)
    }
  }
  private dive(d: Drone, dt: number, t: Tuning): void {
    const foe = d.target
    d.lost += dt
    if (!foe?.alive || d.lost > 2.5) { d.diving = false; d.lost = 0; d.trick = 0.5; return }
    const a = spot(foe, d.x, d.z), dx = a.x - d.x, dy = centre(foe) - d.middle, dz = a.z - d.z, l = Math.hypot(dx, dy, dz) || 1, v = DRONE.bombSpeed
    d.vx = (dx / l) * v; d.vz = (dz / l) * v; d.x += d.vx * dt; d.y += (dy / l) * v * dt; d.z += d.vz * dt
    this.face(d, foe, dt)
    if (l > wide(foe) + 0.5) return
    this.d.events.push('missileHit', d.x, d.middle, d.z, 0, 1, 0, DRONE.bombRadius)
    const { x, z } = d, y = d.middle
    this.fell(d, DRONE.bombBack); d.trick = DRONE.bombEvery - DRONE.bombBack
    this.d.blast(x, y, z, DRONE.bombRadius, t.droneDamage * DRONE.bombDamage)
  }

  // --- Cluster bombs ---

  private bomb(size: 0 | 1 | 2, x: number, y: number, z: number, vx: number, vy: number, vz: number, well = false): void {
    const b = this.bombs.find((i) => !i.on)
    if (b) Object.assign(b, { on: true, size, well, x, y, z, px: x, py: y, pz: z, vx, vy, vz, life: 2.5 })
  }
  private release(d: Drone, foe: Foe): void {
    const a = spot(foe, d.x, d.z), y = d.middle - 0.3, time = DRONE.dropTime
    d.trick = DRONE.dropEvery
    this.bomb(0, d.x, y, d.z, (a.x - d.x) / time, (a.y + 0.1 - y) / time + (GRAVITY * time) / 2, (a.z - d.z) / time, this.path.has('clusterGravity'))
    this.d.events.push('droneDrop', d.x, y, d.z)
  }
  private fall(b: Bomb, dt: number, t: Tuning): void {
    b.px = b.x; b.py = b.y; b.pz = b.z; b.vy -= GRAVITY * dt; b.life -= dt
    const v = Math.hypot(b.vx, b.vy, b.vz) || 1, step = v * dt, room = this.d.physics.wallDistance(b.x, b.y, b.z, b.vx / v, b.vy / v, b.vz / v, step + 0.1), go = Math.max(0, Math.min(step, room - 0.08))
    b.x += (b.vx / v) * go; b.y += (b.vy / v) * go; b.z += (b.vz / v) * go
    if (room > step + 0.09 && b.life > 0) return
    b.on = false
    const { x, y, z } = b
    if (b.well) { const w = this.wells.find((i) => !i.on) ?? this.wells[0]!; Object.assign(w, { on: true, x, y: y + 0.6, z, left: DRONE.wellTime }); this.d.events.push('well', x, y + 0.6, z, 0, 1, 0, DRONE.wellRadius); return }
    const radius = [DRONE.dropRadius, DRONE.miniRadius, DRONE.microRadius][b.size]!, damage = [DRONE.drop, DRONE.mini, DRONE.micro][b.size]! * t.droneDamage
    this.d.events.push('pop', x, y + 0.1, z, 0, 1, 0, radius)
    this.d.blast(x, y + 0.2, z, radius, damage, this.path.has('clusterKnock') ? (m) => {
      const dx = m.x - x, dz = m.z - z, l = Math.hypot(dx, dz) || 1
      if (!heavy(m)) m.shove((dx / l) * DRONE.knock, (dz / l) * DRONE.knock, DRONE.knockTime)
    } : undefined)
    const n = b.size === 0 ? DRONE.minis : b.size === 1 && this.path.has('clusterSwarm') ? DRONE.micros : 0, time = DRONE.miniTime, out = DRONE.spread / (b.size + 1) / time, next = (b.size + 1) as 1 | 2
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + this.spin; this.bomb(next, x, y + 0.1, z, Math.sin(a) * out, (GRAVITY * time) / 2, Math.cos(a) * out) }
  }
  private pull(w: Well, dt: number, t: Tuning): void {
    w.left -= dt
    if (w.left <= 0) {
      w.on = false
      this.d.events.push('missileHit', w.x, w.y, w.z, 0, 1, 0, DRONE.wellBlast)
      this.d.blast(w.x, w.y, w.z, DRONE.wellBlast, t.droneDamage * DRONE.wellDamage)
      return
    }
    for (const m of this.d.foes) {
      if (!('kind' in m) || !m.alive) continue
      const dx = w.x - m.x, dz = w.z - m.z, l = Math.hypot(dx, dz)
      if (l > DRONE.wellRadius || l < 0.7 || Math.abs(m.y - w.y) > 2.5) continue
      const v = DRONE.wellPull * (heavy(m) ? 0.35 : 1)
      if (this.d.physics.sees(w.x, w.y, w.z, m.x, m.centerY, m.z)) m.shove((dx / l) * v, (dz / l) * v, dt * 1.5)
    }
  }

  // --- On the ground ---

  private ram(d: Drone, foe: Foe): void {
    const dx = foe.x - d.x, dz = foe.z - d.z, l = Math.hypot(dx, dz) || 1, nav = this.d.nav()
    if (l > DRONE.chargeReach || l < 1.5 || Math.abs(foe.y - d.y) > 0.8 || (nav && !nav.clear(d.x, d.y, d.z, foe.x, foe.z, foe.y))) { d.trick = 0.3; return }
    d.trick = DRONE.chargeEvery; d.dx = dx / l; d.dz = dz / l; d.charging = (l + 2.5) / DRONE.chargeSpeed; d.struck.clear()
    this.d.events.push('droneCharge', d.x, d.middle, d.z, d.dx, 0, d.dz)
  }
  /** Ahead of you and to the left, where your weapon does not hide it, if there is room. */
  private beside(d: Drone, i: number, nav: Nav | null): { x: number; z: number } {
    const { player: p, physics } = this.d, side = i ? DRONE.side : -DRONE.side, c = Math.cos(this.facing), s = Math.sin(this.facing), dx = c * side - s * DRONE.groundAhead, dz = -s * side - c * DRONE.groundAhead, l = Math.hypot(dx, dz), x = p.x + dx, z = p.z + dz
    const open = physics.wallDistance(p.x, p.y + 0.6, p.z, dx / l, 0, dz / l, l + 0.5) >= l + 0.5 && !physics.inPit(x, z, 0.5) && nav?.clear(d.x, d.y, d.z, x, z) !== false
    return open ? { x, z } : p
  }
  private drive(d: Drone, dt: number, t: Tuning): void {
    const { player: p, physics } = this.d, nav = this.d.nav(), i = this.all.indexOf(d), sent = this.order?.alive ? this.order : null
    let wx = 0, wz = 0
    const home = Math.hypot(p.x - d.x, p.z - d.z)
    if (d.charging > 0) {
      d.charging -= dt; wx = d.dx * DRONE.chargeSpeed; wz = d.dz * DRONE.chargeSpeed
      for (const m of [...this.d.foes]) {
        const a = spot(m, d.x, d.z)
        if (!m.alive || d.struck.has(m) || Math.abs(a.y - d.y) > 1.5 || Math.hypot(a.x - d.x, a.z - d.z) > wide(m) + DRONE.chargeWide) continue
        d.struck.add(m)
        if ('kind' in m && !heavy(m)) { const s = (m.x - d.x) * d.dz - (m.z - d.z) * d.dx >= 0 ? 1 : -1; m.shove(d.dz * s * DRONE.chargePush, -d.dx * s * DRONE.chargePush, 0.25) }
        this.d.events.push('hammerHit', a.x, centre(m), a.z)
        this.d.sting(m, t.droneDamage * DRONE.charge)
      }
    } else {
      // Straight there if it can, otherwise along the machines' own map, which always leads to you
      const goal = sent && nav?.clear(d.x, d.y, d.z, sent.x, sent.z) !== false ? sent : home < 9 ? this.beside(d, i, nav) : p, stop = goal === sent ? DRONE.orderStop + wide(sent!) : goal === p ? 2 : 0.5
      let gx = goal.x - d.x, gz = goal.z - d.z
      const far = Math.hypot(gx, gz)
      if (goal === p && far > 2 && nav && !nav.clear(d.x, d.y, d.z, p.x, p.z)) { const n = nav.nodeAt(d.x, d.y, d.z), to = n < 0 ? -1 : nav.next[n]!; if (to >= 0) { gx = nav.x[to]! - d.x; gz = nav.z[to]! - d.z } }
      const l = Math.hypot(gx, gz) || 1, v = far > stop ? DRONE.groundSpeed * Math.min(1, (far - stop) / 1.5 + 0.2) : 0
      wx = (gx / l) * v; wz = (gz / l) * v
      const o = this.all[1 - i]!
      if (o.alive && Math.hypot(o.x - d.x, o.z - d.z) < 1) wx += i ? -2 : 2
    }
    const e = d.charging > 0 ? 1 : 1 - Math.exp(-9 * dt)
    d.vx += (wx - d.vx) * e; d.vz += (wz - d.vz) * e
    const s = Math.hypot(d.vx, d.vz)
    if (s > 0.05) {
      const ux = d.vx / s, uz = d.vz / s, step = s * dt, free = physics.wallDistance(d.x, d.y + 0.55, d.z, ux, 0, uz, step + 0.45) >= step + 0.45, slip = (x: number, z: number) => physics.inPit(x, z, 0.3)
      if (free && !slip(d.x + d.vx * dt, d.z + d.vz * dt)) { d.x += d.vx * dt; d.z += d.vz * dt } else { d.charging = 0; d.vx = d.vz = 0; d.lost += dt * 3 }
    }
    const floor = d.y + 0.6 - physics.wallDistance(d.x, d.y + 0.6, d.z, 0, -1, 0, 9)
    if (floor >= d.y - 0.02) { d.y += Math.min(floor - d.y, 5 * dt); d.vy = 0 } else { d.vy += 27 * dt; d.y = Math.max(floor, d.y - d.vy * dt) }
    // Left behind for a while: it is at your side again
    d.lost = !sent && home > 7 && d.charging <= 0 ? d.lost + dt : Math.max(0, d.lost - dt)
    if (d.lost > 2.5 || home > DRONE.far || d.y < -2) { this.home(d); this.d.events.push('droneUp', d.x, d.middle, d.z) }
    this.face(d, d.target, dt)
  }
}
