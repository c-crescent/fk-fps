import { SHOTGUN } from '../content/reaver'
import type { Tuning } from '../content/tuning'
import type { Build } from './build'
import type { Command } from './command'
import { DT } from './physics'
import type { Machine } from './machine'
import { PLAYER } from './player'
import { Rifle, type Foe, type Hit } from './rifle'

const RAD = Math.PI / 180, PRESS_BUFFER = 0.2
interface Way { dx: number; dy: number; dz: number }
/** Small enough to be thrown about. */
const small = (m: Foe): m is Machine => 'kind' in m && m.shape.radius <= 0.7

/** Reaver's shotgun and everything its upgrade tree can turn it into. Every pull sends a fixed pattern of pellets. */
export class Shotgun extends Rifle {
  private pressed = 0
  /** Spin-Up: extra fire rate, as a fraction. */
  private spin = 0
  /** Shred: hits in a row on each machine, and how long they still count. */
  private readonly torn = new Map<Foe, { n: number; left: number }>()
  /** Blast Wave: machines in flight, and how long they have been. */
  private readonly thrown = new Map<Machine, number>()
  /** Harpoon: what the player is being pulled to. */
  private hook: { m: Machine; left: number } | null = null

  override configure(build: Build, t: Tuning): void {
    const had = this.nodes.has('drum')
    this.nodes = new Set(build.path('weapon'))
    const w = this.f.weapon, drum = this.nodes.has('drum')
    w.rate = drum ? SHOTGUN.drumRate : 1
    w.bulk = drum ? SHOTGUN.drumShells : 1
    if (drum && !had) w.load(1e3, t)
  }
  override clear(): void { super.clear(); this.pressed = this.spin = 0; this.torn.clear(); this.thrown.clear(); this.hook = null }

  private get loaded(): boolean { const w = this.f.weapon; return w.reloading <= 0 && w.ammo > 0 }
  override get altName(): string | null { return this.nodes.has('both') ? 'Both Barrels' : this.nodes.has('slug') ? (this.nodes.has('slugHarpoon') ? 'Harpoon' : 'Slug') : null }
  override get altReady(): number { return this.loaded ? 1 : 0 }
  override get altUsable(): boolean { return this.loaded }

  override step(dt: number, cmd: Command, t: Tuning): void {
    const { weapon: w, reap } = this.f
    if (!cmd.fire || w.reloading > 0) this.spin = 0
    w.fury = (1 + this.spin) * (1 + (reap?.rush ?? 0))
    w.haste = (this.nodes.has('drum') ? SHOTGUN.drumReload : 1) / (1 + (reap?.rush ?? 0))
    for (const [m, s] of this.torn) if ((s.left -= dt) <= 0 || !m.alive) this.torn.delete(m)
    if (this.thrown.size) this.fly(dt, t)
    if (this.hook) this.reel(dt, cmd, t)
    if (!this.altName) return
    // Holding the button keeps firing, like the other one
    this.pressed = cmd.alt || cmd.altHeld ? PRESS_BUFFER : Math.max(0, this.pressed - dt)
    if (this.pressed <= 0) return
    const both = this.nodes.has('both'), n = w.take(both ? 2 : 1, both ? SHOTGUN.bothGap : 1 / (t.fireRate * w.rate), t)
    if (!n) return
    this.pressed = 0
    if (both) this.double(cmd, t, n); else this.slug(cmd, t)
  }

  override fire(cmd: Command, t: Tuning): void {
    this.volley(cmd, t, 1)
    this.f.weapon.kick(t)
    if (this.nodes.has('drumSpin')) this.spin = Math.min(SHOTGUN.spinMost, this.spin + SHOTGUN.spin)
  }
  /** Drum Feed. */
  override died(m: Machine, t: Tuning): void {
    this.torn.delete(m)
    if (this.nodes.has('drumFeed')) this.f.weapon.load(small(m) ? SHOTGUN.feed : SHOTGUN.feedBig, t)
  }

  /** The reticle with recoil, moved by two angles in radians. */
  private way(cmd: Command, u: number, v: number): Way {
    const { weapon } = this.f, pitch = cmd.pitch + weapon.punchPitch, yaw = cmd.yaw + weapon.punchYaw
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), a = Math.tan(u), b = Math.tan(v)
    const dx = -sy * cp + cy * a + sy * sp * b, dy = sp + cp * b, dz = -cy * cp - sy * a + cy * sp * b, l = Math.hypot(dx, dy, dz)
    return { dx: dx / l, dy: dy / l, dz: dz / l }
  }

  /** `shells` patterns at once. Each only turns by chance. All pellets are traced before any does damage, so none is lost on a machine the others destroy. */
  private volley(cmd: Command, t: Tuning, shells: number): void {
    const { player: p, events, stats, rng } = this.f, n = this.nodes, oy = p.y + PLAYER.eye, struck = new Map<Foe, { amount: number; weak: boolean; h: Hit; way: Way }>()
    const pellet = t.damage * (n.has('drum') ? SHOTGUN.drumDamage : 1), cone = t.shotgunSpread * RAD
    stats.shots++
    const send = (u: number, v: number) => {
      const way = this.way(cmd, u, v), h = this.trace(p.x, oy, p.z, way.dx, way.dy, way.dz)
      events.push('shot', h.x, h.y, h.z, way.dx, way.dy, way.dz, h.d)
      if (!h.foe) { if (h.solid) events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz); return }
      const near = n.has('bothPoint') ? 1 + SHOTGUN.pointBlank * Math.max(0, Math.min(1, (SHOTGUN.pointTo - h.d) / (SHOTGUN.pointTo - SHOTGUN.pointFrom))) : 1
      const amount = pellet * near * this.reach(h.d, t) * (h.weak ? t.weakPointMultiplier : 1), s = struck.get(h.foe)
      if (!s) { struck.set(h.foe, { amount, weak: h.weak, h, way }); return }
      s.amount += amount
      if (h.weak && !s.weak) { s.weak = true; s.h = h; s.way = way }
    }
    for (let k = 0; k < shells; k++) {
      const turn = rng.next() * Math.PI * 2
      send(0, 0)
      for (let i = 0; i < SHOTGUN.inner; i++) { const a = turn + (i / SHOTGUN.inner) * Math.PI * 2; send(Math.cos(a) * cone * SHOTGUN.innerAt, Math.sin(a) * cone * SHOTGUN.innerAt) }
      for (let i = 0; i < SHOTGUN.outer; i++) { const a = turn + ((i + 0.5) / SHOTGUN.outer) * Math.PI * 2; send(Math.cos(a) * cone, Math.sin(a) * cone) }
    }
    if (struck.size) stats.hits++
    if ([...struck.values()].some((s) => s.weak)) stats.weakHits++
    for (const [foe, s] of struck) this.hurt(foe, s.amount * this.shred(foe), s.h, s.way, s.weak)
  }
  private hurt(foe: Foe, amount: number, h: Hit, w: Way, weak: boolean): void {
    if (foe.alive) this.f.wound(foe, amount, h.x, h.y, h.z, h.nx, h.ny, h.nz, w.dx, w.dy, w.dz, weak)
  }
  /** What earlier hits add to this one, which then counts for the next. */
  private shred(foe: Foe): number {
    if (!this.nodes.has('drumShred')) return 1
    const s = this.torn.get(foe) ?? { n: 0, left: 0 }, k = 1 + SHOTGUN.shred * s.n
    s.n = Math.min(SHOTGUN.shredMost, s.n + 1); s.left = SHOTGUN.shredTime
    this.torn.set(foe, s)
    return k
  }

  /** Shred: the most that any machine takes on top right now, as a fraction. */
  get shredded(): number { let n = 0; for (const s of this.torn.values()) n = Math.max(n, s.n); return n * SHOTGUN.shred }

  // --- Both Barrels ---

  private double(cmd: Command, t: Tuning, shells: number): void {
    const { player: p, weapon, events } = this.f, { dx, dy, dz } = this.way(cmd, 0, 0)
    this.volley(cmd, t, shells)
    if (this.nodes.has('bothWave')) this.wave(dx, dy, dz)
    weapon.kick(t); if (shells > 1) weapon.kick(t)
    if (!this.nodes.has('bothKick')) return
    const push = SHOTGUN.kick * (shells / 2), up = -dy * push
    p.vx -= dx * push; p.vz -= dz * push
    if (up > 2) {
      // Never over the roof beams
      p.vy = Math.min(Math.max(p.vy, 0) + up, Math.max(p.vy, Math.sqrt(2 * t.gravity * Math.max(0, SHOTGUN.kickCeiling - p.y))))
      p.grounded = false; p.sinceGround = 1; p.dashTimer = 0
    }
    events.push('leap')
  }
  private wave(dx: number, dy: number, dz: number): void {
    const { player: p, physics } = this.f, eye = p.y + PLAYER.eye, least = Math.cos(SHOTGUN.waveAngle * RAD)
    for (const m of this.f.foes) {
      if (!m.alive || !small(m)) continue
      const x = m.x - p.x, y = m.centerY - eye, z = m.z - p.z, d = Math.hypot(x, y, z) || 1, flat = Math.hypot(x, z) || 1
      if (d > SHOTGUN.waveReach || (d > 1.5 && (x * dx + y * dy + z * dz) / d < least) || !physics.sees(p.x, eye, p.z, m.x, m.centerY, m.z)) continue
      m.shove((x / flat) * SHOTGUN.waveSpeed, (z / flat) * SHOTGUN.waveSpeed, SHOTGUN.waveTime)
      this.thrown.set(m, 0)
    }
  }
  /** Thrown machines that run into something hurt it and themselves, once. */
  private fly(dt: number, t: Tuning): void {
    const crash = (m: Machine, dx: number, dz: number) => { if (m.alive) this.f.wound(m, t.damage * SHOTGUN.waveDamage, m.x, m.centerY, m.z, -dx, 0, -dz, dx, 0.2, dz, false) }
    for (const [m, was] of [...this.thrown]) {
      const time = was + dt
      if (!m.alive || time > SHOTGUN.waveTime + 0.05) { this.thrown.delete(m); continue }
      this.thrown.set(m, time)
      const vx = m.x - m.px, vz = m.z - m.pz, moved = Math.hypot(vx, vz)
      let into: Machine | null = null
      for (const o of this.f.foes) if (o !== m && o.alive && 'kind' in o && !this.thrown.has(o) && Math.abs(o.y - m.y) < 1.5 && Math.hypot(o.x - m.x, o.z - m.z) < m.shape.radius + (o.shape.halfWidth ?? o.shape.radius) + 0.3) { into = o; break }
      const wall = time > 0.07 && time < SHOTGUN.waveTime && moved < SHOTGUN.waveSpeed * DT * 0.35
      if (!into && !wall) continue
      this.thrown.delete(m)
      const l = moved || 1
      crash(m, -vx / l, -vz / l)
      if (into) crash(into, vx / l, vz / l)
    }
  }

  // --- Slug ---

  private slug(cmd: Command, t: Tuning): void {
    const { player: p, weapon, events, stats } = this.f, n = this.nodes, way = this.way(cmd, 0, 0), h = this.trace(p.x, p.y + PLAYER.eye, p.z, way.dx, way.dy, way.dz)
    stats.shots++
    events.push('shot', h.x, h.y, h.z, way.dx, way.dy, way.dz, h.d)
    weapon.kick(t)
    if (!h.foe) { if (h.solid) events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz) }
    else {
      stats.hits++; if (h.weak) stats.weakHits++
      this.hurt(h.foe, t.damage * SHOTGUN.slug * (h.weak ? t.weakPointMultiplier : 1), h, way, h.weak)
      if (h.weak && n.has('slugReturn')) weapon.load(1, t)
      if (n.has('slugHarpoon') && h.foe.alive && h.d < SHOTGUN.harpoonReach) this.haul(h.foe)
    }
    if (n.has('slugSplinter') && h.solid) for (const c of this.around(h, h.foe, SHOTGUN.splinterReach + 0.4)) {
      const x = h.x + c.dx * c.d, y = h.y + c.dy * c.d, z = h.z + c.dz * c.d
      events.push('leg', x, y, z, c.dx, c.dy, c.dz, c.d)
      this.f.wound(c.foe, t.damage * SHOTGUN.splinter, x, y, z, -c.dx, -c.dy, -c.dz, c.dx, c.dy, c.dz, false)
    }
  }
  private haul(foe: Foe): void {
    if (!('kind' in foe)) return
    const p = this.f.player, dx = p.x - foe.x, dz = p.z - foe.z, d = Math.hypot(dx, dz) || 1, far = d - SHOTGUN.harpoonStop
    if (!small(foe)) { this.hook = { m: foe, left: SHOTGUN.harpoonMost }; this.f.events.push('dash') }
    else if (far > 0) foe.shove((dx / d) * SHOTGUN.harpoonSmall, (dz / d) * SHOTGUN.harpoonSmall, far / SHOTGUN.harpoonSmall)
  }
  /** Pulls the player along until close enough, stuck, or doing something else. */
  private reel(dt: number, cmd: Command, _t: Tuning): void {
    const { player: p } = this.f, { m } = this.hook!, dx = m.x - p.x, dy = m.y > p.y + 2 ? m.y - 1 - p.y : 0, dz = m.z - p.z, d = Math.hypot(dx, dy, dz) || 1
    const began = this.hook!.left === SHOTGUN.harpoonMost, stuck = !began && Math.hypot(p.x - p.px, p.y - p.py, p.z - p.pz) < SHOTGUN.harpoonBig * dt * 0.25
    this.hook!.left -= dt
    if (!m.alive || d < SHOTGUN.harpoonStop + (m.shape.halfWidth ?? m.shape.radius) || this.hook!.left <= 0 || cmd.jump || cmd.movement || stuck) {
      this.hook = null
      const v = Math.hypot(p.vx, p.vz), k = Math.min(1, 9 / (v || 1))
      p.vx *= k; p.vz *= k; p.vy = Math.min(p.vy, 4)
      return
    }
    p.vx = (dx / d) * SHOTGUN.harpoonBig; p.vz = (dz / d) * SHOTGUN.harpoonBig
    if (dy > 0) { p.vy = (dy / d) * SHOTGUN.harpoonBig; p.grounded = false; p.sinceGround = 1 }
  }
}
