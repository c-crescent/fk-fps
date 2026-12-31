import type { Tuning } from '../content/tuning'
import { GRENADE } from '../content/upgrades'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Machine, Part } from './machine'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'

/** What the grenade needs from the world around it. */
export interface Yard {
  physics: Physics; player: Player; events: EventQueue
  readonly machines: readonly Machine[]
  machineAt(collider: number): Machine | null
  /** `touch` is called for every machine in reach, just before it is damaged. */
  blast(x: number, y: number, z: number, radius: number, damage: number, skip: undefined, touch: (m: Machine) => void): void
  /** Damage over time: no hit sparks. */
  burn(m: Machine, amount: number): void
}
export interface Thrown {
  on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; fuse: number
  /** A splinter of a Cluster grenade. Ignores machines until `arm` runs out, so they spread before they burst. */
  mini: boolean; arm: number
  stuck: boolean; to: Machine | null; /** The piece of it that it sticks to. */ at: Part | null; ox: number; oy: number; oz: number
}
export interface Pool { on: boolean; x: number; y: number; z: number; slopeX: number; slopeZ: number; left: number; tick: number }

/** Seconds until it goes off by itself. */
export const FUSE = 1.1
const GRAVITY = 20, SIZE = 0.12

/** Vector's grenade: bounces off the room and goes off on contact with a machine or when the fuse ends. Its tree changes the rest. */
export class Grenade {
  readonly items: Thrown[] = Array.from({ length: 28 }, () => ({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, fuse: 0, mini: false, arm: 0, stuck: false, to: null, at: null, ox: 0, oy: 0, oz: 0 }))
  readonly pools: Pool[] = Array.from({ length: 4 }, () => ({ on: false, x: 0, y: 0, z: 0, slopeX: 0, slopeZ: 0, left: 0, tick: 0 }))
  stock = 1
  private cooldown = 0
  private spin = 0
  private nodes: ReadonlySet<string> = new Set()

  constructor(private f: Yard) {}

  /** Call whenever this part of the build changes. */
  learn(path: readonly string[]): void { this.nodes = new Set(path); this.stock = this.most; this.cooldown = 0 }
  /** Nothing in the air or on the floor follows you into the next room. */
  clear(): void { for (const g of this.items) { g.on = false; g.to = null } for (const a of this.pools) a.on = false }
  private has(id: string): boolean { return this.nodes.has(id) }
  private get most(): number { return this.has('clusterCharge') ? 2 : 1 }
  /** The grenade in the air, if any; otherwise a spare one. */
  get live(): Thrown { return this.items.find((g) => g.on && !g.mini) ?? this.items[0]! }
  get label(): string {
    const name = this.has('sticky') ? 'Sticky' : this.has('cluster') ? 'Cluster' : this.has('mark') ? 'Mark' : 'Grenade'
    return this.most > 1 ? `${name} ${this.stock}` : name
  }
  /** Color of the grenade and its blast. */
  get color(): number { return this.has('acid') ? 0x7fd62a : this.has('sticky') ? 0x35c4f0 : this.has('mark') ? 0xff2fa8 : 0xff7a2c }
  /** 0 just used, 1 ready. */
  ready(t: Tuning): number {
    return this.stock >= this.most ? 1 : (this.stock + 1 - Math.min(1, this.cooldown / (t.grenadeCooldown || 1))) / this.most
  }

  /** A grenade or splinter is still out, or acid still on the floor: the wait has not begun. */
  get busy(): boolean { return this.items.some((g) => g.on) || this.pools.some((a) => a.on) }

  step(dt: number, cmd: Command, t: Tuning): void {
    if (!this.busy && this.stock < this.most && (this.cooldown -= dt) <= 0) {
      this.stock++; this.cooldown = this.stock < this.most ? t.grenadeCooldown : 0
      this.f.events.push('specialReady')
    }
    if (cmd.special && this.stock > 0) this.throw(cmd, t)
    for (const g of this.items) if (g.on) this.fly(g, dt, t)
    for (const a of this.pools) if (a.on) this.corrode(a, dt)
  }

  private spare(): Thrown | undefined { return this.items.find((i) => !i.on) }
  private throw(cmd: Command, t: Tuning): void {
    const g = this.spare(), p = this.f.player
    if (!g) return
    const cp = Math.cos(cmd.pitch), fx = -Math.sin(cmd.yaw) * cp, fy = Math.sin(cmd.pitch), fz = -Math.cos(cmd.yaw) * cp
    g.on = true; g.fuse = FUSE; g.mini = g.stuck = false; g.arm = 0; g.to = null
    g.x = g.px = p.x; g.y = g.py = p.y + PLAYER.eye - 0.1; g.z = g.pz = p.z
    // Keeps your own speed, so it always flies ahead of you even in mid-leap
    g.vx = fx * t.grenadeSpeed + p.vx * 0.6; g.vy = fy * t.grenadeSpeed + 3.2; g.vz = fz * t.grenadeSpeed + p.vz * 0.6
    if (this.stock === this.most) this.cooldown = t.grenadeCooldown
    this.stock--
    this.f.events.push('throw')
  }

  private fly(g: Thrown, dt: number, t: Tuning): void {
    const { events, physics } = this.f
    g.px = g.x; g.py = g.y; g.pz = g.z
    g.fuse -= dt; g.arm -= dt
    if (g.stuck) { this.hold(g, t); return }
    g.vy -= GRAVITY * dt
    let left = dt, boom = g.fuse <= 0
    for (let i = 0; i < 3 && left > 1e-5 && !boom; i++) {
      const v = Math.hypot(g.vx, g.vy, g.vz)
      if (v < 0.01) break
      const hit = physics.castPast(g.x, g.y, g.z, g.vx / v, g.vy / v, g.vz / v, v * left + SIZE)
      const go = hit ? Math.max(0, hit.timeOfImpact - SIZE) : v * left
      g.x += (g.vx / v) * go; g.y += (g.vy / v) * go; g.z += (g.vz / v) * go
      left -= go / v
      if (!hit) break
      const m = this.f.machineAt(hit.collider.handle)
      if (!g.mini && this.has('sticky')) { this.stick(g, m); return }
      // Boost needs a blast where you aim it, not one that rolls away
      if ((m && g.arm <= 0) || (!g.mini && this.has('clusterBoost'))) { boom = true; break }
      const n = hit.normal, into = g.vx * n.x + g.vy * n.y + g.vz * n.z
      if (into < -3) events.push('bounce', g.x, g.y, g.z)
      // Reflect, losing speed into the surface and a little along it
      g.vx = (g.vx - 1.45 * into * n.x) * 0.82; g.vy = (g.vy - 1.45 * into * n.y) * 0.82; g.vz = (g.vz - 1.45 * into * n.z) * 0.82
    }
    // Also goes off when a machine runs into it
    if (!boom && g.arm <= 0) {
      const m = this.near(g.x, g.y, g.z)
      if (m && !g.mini && this.has('sticky')) { this.stick(g, m); return }
      boom = !!m
    }
    if (boom) this.explode(g, t)
  }

  // --- Sticky ---

  private stick(g: Thrown, m: Machine | null): void {
    g.stuck = true; g.to = m; g.fuse = GRENADE.stickFuse; g.vx = g.vy = g.vz = 0
    if (m) {
      // Kept in the machine's own frame, so it turns with it
      const at = g.at = m.nearest(g.x, g.z), s = Math.sin(at.yaw), c = Math.cos(at.yaw), dx = g.x - at.x, dz = g.z - at.z
      g.ox = dx * c - dz * s; g.oy = g.y - at.y; g.oz = dx * s + dz * c
    }
    this.f.events.push('stick', g.x, g.y, g.z)
  }
  private hold(g: Thrown, t: Tuning): void {
    const m = g.to
    if (m?.alive) {
      const at = g.at ?? m, s = Math.sin(at.yaw), c = Math.cos(at.yaw)
      g.x = at.x + g.ox * c + g.oz * s; g.y = at.y + g.oy; g.z = at.z - g.ox * s + g.oz * c
    }
    if (g.fuse <= 0 || (m ? !m.alive : this.near(g.x, g.y, g.z))) this.explode(g, t)
  }
  private slow(m: Machine): void { m.slowFor = GRENADE.slowTime; m.slowTo = GRENADE.slow; if (this.has('frost')) m.frostFor = GRENADE.slowTime }
  /** Spread: a slowed machine that dies slows the ones around it. */
  died(m: Machine): void {
    if (!this.has('spread') || m.slowFor <= 0) return
    let any = false
    for (const o of this.f.machines) {
      if (o === m || !o.alive) continue
      const at = o.nearest(m.x, m.z), from = m.nearest(at.x, at.z)
      if (Math.hypot(at.x - from.x, at.z - from.z) > GRENADE.spreadReach || !this.f.physics.sees(from.x, m.centerY, from.z, at.x, o.centerY, at.z)) continue
      this.slow(o); any = true
    }
    if (any) this.f.events.push('spread', m.x, m.centerY, m.z, 0, 1, 0, GRENADE.spreadReach)
  }
  private pour(g: Thrown): void {
    const down = this.f.physics.wallDistance(g.x, g.y + 0.1, g.z, 0, -1, 0, 7), a = this.pools.reduce((x, y) => (!y.on ? y : !x.on || x.left < y.left ? x : y))
    if (down >= 7) return
    const y = g.y + 0.1 - down, slope = this.f.physics.slopeAt(g.x, y, g.z)
    Object.assign(a, { on: true, x: g.x, y, z: g.z, slopeX: slope.x, slopeZ: slope.z, left: GRENADE.acidTime, tick: 0 })
  }
  private corrode(a: Pool, dt: number): void {
    a.left -= dt; a.tick -= dt
    if (a.left <= 0) { a.on = false; return }
    if (a.tick > 0) return
    a.tick += GRENADE.acidTick
    for (const m of this.f.machines) {
      const at = m.nearest(a.x, a.z), dx = at.x - a.x, dz = at.z - a.z
      if (!m.alive || Math.hypot(dx, dz) > GRENADE.acidRadius + m.shape.radius * 0.6 || Math.abs(at.y - a.y - dx * a.slopeX - dz * a.slopeZ) > 1.2) continue
      this.slow(m)
      this.f.burn(m, GRENADE.acidDamage * GRENADE.acidTick)
    }
  }

  // --- Going off ---

  private explode(g: Thrown, t: Tuning): void {
    const { events } = this.f, k = g.mini ? GRENADE.miniRadius : 1, radius = t.grenadeRadius * k
    g.on = false; g.to = null
    events.push(g.mini ? 'pop' : 'explode', g.x, g.y, g.z, 0, 1, 0, radius)
    const hit: Machine[] = []
    this.f.blast(g.x, g.y, g.z, radius, t.grenadeDamage * (g.mini ? GRENADE.miniDamage : 1), undefined, (m) => { hit.push(m); if (this.has('sticky')) this.slow(m) })
    if (this.has('mark')) {
      const time = this.has('markLong') ? GRENADE.markLong : GRENADE.markTime
      for (const m of hit) if (m.alive) { m.markFor = m.markTime = time; m.markWeak = this.has('markWeak'); m.markKeep = this.has('markLong'); m.markGhost = this.has('markGhost') }
    }
    if (this.has('acid')) this.pour(g)
    if (this.has('clusterBoost')) this.propel(g, radius, t)
    if (g.mini || !this.has('cluster')) return
    const n = this.has('clusterMore') ? GRENADE.moreMinis : GRENADE.minis
    this.spin += 1
    for (let i = 0; i < n; i++) {
      const s = this.spare()
      if (!s) return
      const a = (i / n) * Math.PI * 2 + this.spin, v = i % 2 ? 8 : 5
      s.on = s.mini = true; s.stuck = false; s.to = null; s.arm = 0.25; s.fuse = 0.6 + i * 0.05
      s.x = s.px = g.x; s.y = s.py = g.y + 0.05; s.z = s.pz = g.z
      s.vx = Math.sin(a) * v; s.vy = 6 + (i % 3); s.vz = Math.cos(a) * v
    }
  }
  /** Boost: throws the player away from the blast. It never hurts them. */
  private propel(g: Thrown, radius: number, t: Tuning): void {
    const p = this.f.player, dx = p.x - g.x, dy = p.y + 1 - g.y, dz = p.z - g.z, d = Math.hypot(dx, dy, dz) || 1, reach = radius + 0.5
    if (d > reach || p.moves.returning || !this.f.physics.sees(g.x, g.y + 0.15, g.z, p.x, p.y + 1, p.z)) return
    const push = (g.mini ? GRENADE.miniBoost : GRENADE.boost) * (1 - 0.4 * (d / reach))
    p.dashTimer = 0; p.grounded = false; p.sinceGround = 1
    p.vx += (dx / d) * push; p.vz += (dz / d) * push
    // Never over the roof beams
    p.vy = Math.min(Math.max(p.vy, 0) + push * Math.max(0.55, dy / d), Math.max(p.vy, Math.sqrt(2 * t.gravity * Math.max(0, GRENADE.boostCeiling - p.y))))
    this.f.events.push('leap')
  }

  private near(x: number, y: number, z: number): Machine | null {
    for (const m of this.f.machines) {
      if (!m.alive) continue
      const at = m.nearest(x, z)
      if (Math.hypot(at.x - x, at.z - z) < m.shape.radius + 0.2 && y > at.y - 0.1 && y < at.y + m.shape.height + 0.3) return m
    }
    return null
  }
}
