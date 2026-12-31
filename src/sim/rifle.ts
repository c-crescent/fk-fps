import type { Tuning } from '../content/tuning'
import { RIFLE } from '../content/upgrades'
import type { Build } from './build'
import type { Command } from './command'
import type { Dual } from './dual'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Reap } from './reap'
import type { Rng } from './rng'
import type { Target } from './targets'
import { Volley, type Mark } from './volley'
import type { Weapon } from './weapon'

export type Foe = Target | Machine
/** What the rifle needs from the world around it. */
export interface Field {
  physics: Physics; player: Player; weapon: Weapon; events: EventQueue; rng: Rng
  readonly foes: readonly Foe[]
  /** Deadeye's second gun, which changes what its bullets do. */
  readonly dual: Dual | null
  /** Reaver's special, which can speed up its gun. */
  readonly reap: Reap | null
  stats: { shots: number; hits: number; weakHits: number }
  struckBy(collider: number): { target: Foe; weak: boolean } | undefined
  /** Damages one machine and reports the hit. The normal points out of it, the direction is the shot's. */
  wound(t: Foe, amount: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, dx: number, dy: number, dz: number, weak: boolean): void
  blast(x: number, y: number, z: number, radius: number, damage: number, skip?: Foe): void
  /** An attack went off and hit these. */
  attacked?(foes: Iterable<Foe>): void
}
export interface Hit { x: number; y: number; z: number; nx: number; ny: number; nz: number; d: number; foe: Foe | null; weak: boolean; solid: boolean }
export interface Round { on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; life: number }

const centre = (f: Foe): number => ('kind' in f ? f.centerY : f.y + 0.9)
const RANGE = 120
/** The railgun's width is searched from the middle outwards in this many steps. */
const RAIL_RINGS = 5

/** Vector's rifle and everything its upgrade tree can turn it into. Deadeye's revolver builds on it. */
export class Rifle {
  /** Railgun charge, 0 to 1. */
  charge = 0
  /** Charge the last railgun shot was fired with. */
  power = 1
  /** Seconds the lock has left. */
  active = 0
  cooldown = 0
  /** Machines locked on to right now, or marked for a missile. */
  readonly marks: Mark[] = []
  /** Missile Volley, which replaces the lock. */
  readonly salvo: Volley
  readonly rounds: Round[] = Array.from({ length: 16 }, () => ({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, life: 0 }))
  protected nodes = new Set<string>()
  private tick = 0

  constructor(protected f: Field) { this.salvo = new Volley(f, this.marks) }

  /** Call whenever the build changes. */
  configure(build: Build, _t: Tuning): void {
    this.nodes = new Set(build.path('weapon'))
    const w = this.f.weapon, n = this.nodes
    w.burst = n.has('burst') && !n.has('burstLauncher') ? 3 : 0
    w.rate = n.has('burstLauncher') ? RIFLE.launcherRate : n.has('burstArea') ? RIFLE.burstRate * RIFLE.areaRate : n.has('burst') ? RIFLE.burstRate : 1
    w.cost = n.has('burstLauncher') ? RIFLE.launcherCost : 1
    // Taken while a lock was running: that lock is over
    if (this.volleys && this.active > 0) { this.active = 0; this.marks.length = 0; this.cooldown = RIFLE.lockCooldown }
  }
  /** What is left of a hit on the player that came from (x, z). */
  guard(amount: number, _x: number, _z: number): number { return amount }
  /** A machine was destroyed, by anything. */
  died(m: Machine, _t: Tuning): void { if (this.volleys) this.salvo.forget(m) }
  clear(): void { for (const r of this.rounds) r.on = false; this.marks.length = 0; this.salvo.clear() }
  get volleys(): boolean { return this.nodes.has('lockVolley') }
  /** Name of what the right mouse button does, or null while it does nothing. */
  get altName(): string | null { return this.nodes.has('railgun') ? 'Railgun' : this.volleys ? 'Volley' : this.nodes.has('lockOn') ? 'Lock-on' : null }
  /** 1 when the right mouse button is ready; drains while its effect runs. */
  get altReady(): number {
    if (this.nodes.has('railgun')) return this.charge
    if (this.volleys) return this.salvo.out ? 0 : 1 - this.cooldown / RIFLE.volleyCooldown
    return this.active > 0 ? this.active / RIFLE.lockTime : 1 - this.cooldown / RIFLE.lockCooldown
  }
  /** The railgun fires from a part charge, for the same part of its damage and width. */
  get canRail(): boolean { return this.charge >= RIFLE.railLeast }
  /** False while the right mouse button would do nothing. */
  get altUsable(): boolean { return this.nodes.has('railgun') ? this.canRail : this.active > 0 || (this.cooldown <= 0 && !this.salvo.out) }

  step(dt: number, cmd: Command, t: Tuning): void {
    const { events } = this.f
    this.tick++
    this.flyRounds(dt, t)
    if (this.nodes.has('railgun')) { if (cmd.alt && this.canRail) { this.power = this.charge; this.charge = 0; this.rail(cmd, t) } return }
    if (!this.nodes.has('lockOn')) return
    if (this.volleys) {
      if (this.salvo.step(dt, cmd, t, this.cooldown <= 0)) { this.cooldown = RIFLE.volleyCooldown; events.push('lockEnd') }
      else this.recharge(dt)
      return
    }
    if (this.active > 0) {
      this.active -= dt
      if (this.active <= 0) { this.active = 0; this.marks.length = 0; this.cooldown = RIFLE.lockCooldown; events.push('lockEnd') }
    } else this.recharge(dt)
    if (cmd.alt && this.active <= 0 && this.cooldown <= 0) {
      this.active = RIFLE.lockTime
      this.tick = 0
      events.push('lock')
    }
    if (this.active > 0 && this.tick % 4 === 0) this.findMarks(cmd)
  }
  private recharge(dt: number): void { if (this.cooldown > 0 && (this.cooldown = Math.max(0, this.cooldown - dt)) === 0) this.f.events.push('altReady') }

  /** Where a shot goes: the reticle, moved by recoil and by chance within a cone. */
  protected aim(cmd: Command, degrees: number): { dx: number; dy: number; dz: number } {
    const { weapon, rng } = this.f, pitch = cmd.pitch + weapon.punchPitch, yaw = cmd.yaw + weapon.punchYaw
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw)
    // Random point in the spread cone, using the camera's right and up vectors
    const r = Math.tan((degrees * Math.PI) / 180) * Math.sqrt(rng.next())
    const a = rng.next() * Math.PI * 2
    const u = Math.cos(a) * r, v = Math.sin(a) * r
    const dx = -sy * cp + cy * u + sy * sp * v, dy = sp + cp * v, dz = -cy * cp - sy * u + cy * sp * v, l = Math.hypot(dx, dy, dz)
    return { dx: dx / l, dy: dy / l, dz: dz / l }
  }

  /** Share of a bullet's damage left after so many metres. */
  protected reach(d: number, t: Tuning): number {
    const k = Math.max(0, Math.min(1, (d - t.falloffFrom) / Math.max(0.01, t.falloffTo - t.falloffFrom)))
    return 1 - (1 - t.falloffLeast) * k * (this.f.dual?.loss ?? 1)
  }

  /** One pull of the normal trigger. */
  fire(cmd: Command, t: Tuning): void {
    const { player: p, weapon, events, stats } = this.f, n = this.nodes
    const { dx, dy, dz } = this.aim(cmd, weapon.spreadDegrees(t))
    const ox = p.x, oy = p.y + PLAYER.eye, oz = p.z
    stats.shots++
    weapon.kick(t)
    if (n.has('burstLauncher')) { this.launch(ox, oy, oz, dx, dy, dz); return }
    if (n.has('lockOn') && this.active > 0 && this.lockedShot(cmd, t)) return

    const h = this.trace(ox, oy, oz, dx, dy, dz)
    events.push('shot', h.x, h.y, h.z, dx, dy, dz, h.d, weapon.second)
    if (!h.solid) return
    if (!h.foe) events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz)
    const area = n.has('burstArea'), base = t.damage * (n.has('burst') ? RIFLE.burstDamage : 1) * this.reach(h.d, t), weak = h.weak && !area
    if (h.foe) {
      stats.hits++
      if (weak) stats.weakHits++
      if (n.has('railgun') && this.charge < 1) {
        const could = this.canRail
        this.charge = Math.min(1, this.charge + (weak ? 2 : 1) / RIFLE.railHits + 1e-9)
        if (this.charge >= 1 || (!could && this.canRail)) events.push('altReady')
      }
      this.f.wound(h.foe, base * (weak ? t.weakPointMultiplier : 1), h.x, h.y, h.z, h.nx, h.ny, h.nz, dx, dy, dz, weak)
    }
    if (area) this.pop(h, RIFLE.areaRadius, base, h.foe ?? undefined)
    else if (n.has('burstThird') && weapon.lastOfBurst) this.pop(h, RIFLE.thirdRadius, t.damage * RIFLE.thirdDamage)
  }

  private pop(h: { x: number; y: number; z: number; nx: number; ny: number; nz: number }, radius: number, damage: number, skip?: Foe): void {
    const x = h.x + h.nx * 0.1, y = h.y + h.ny * 0.1, z = h.z + h.nz * 0.1
    this.f.events.push('pop', x, y, z, h.nx, h.ny, h.nz, radius)
    this.f.blast(x, y, z, radius, damage, skip)
  }

  protected trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, skip?: ReadonlySet<Foe>): Hit {
    const hit = this.f.physics.castThrough(ox, oy, oz, dx, dy, dz, RANGE, skip && ((c) => { const s = this.f.struckBy(c); return !s || !skip.has(s.target) }))
    const d = hit ? hit.timeOfImpact : RANGE, s = hit ? this.f.struckBy(hit.collider.handle) : undefined
    return { x: ox + dx * d, y: oy + dy * d, z: oz + dz * d, nx: hit?.normal.x ?? 0, ny: hit?.normal.y ?? 0, nz: hit?.normal.z ?? 0, d, foe: s?.target ?? null, weak: s?.weak ?? false, solid: !!hit }
  }

  // --- Railgun ---

  /** How far from its centre line the last railgun shot hits, in metres. */
  get railRadius(): number { return RIFLE.railWidth * this.power }
  /**
   * One leg of the railgun's shot. What the centre line hits counts first, so the width never spoils a good aim. Otherwise it
   * takes the machine closest to that line within the shot's width. Walls stop the centre line and shelter what is behind them.
   */
  private wide(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, skip?: ReadonlySet<Foe>): Hit {
    const { physics } = this.f, line = this.trace(ox, oy, oz, dx, dy, dz, skip)
    if (line.foe) return line
    const keep = (c: number) => { const s = this.f.struckBy(c); return !!s && !skip?.has(s.target) }
    for (let i = 1; i <= RAIL_RINGS; i++) {
      // Starts a radius ahead, so that it never reaches behind the shooter
      const r = (this.railRadius * i) / RAIL_RINGS, far = line.d - r
      if (far <= 0) break
      const hit = physics.castBall(ox + dx * r, oy + dy * r, oz + dz * r, dx, dy, dz, r, far, keep)
      if (!hit) continue
      const { witness1: at, normal1: n } = hit, s = this.f.struckBy(hit.collider.handle)!, along = r + hit.time_of_impact
      if (!physics.sees(ox + dx * along, oy + dy * along, oz + dz * along, at.x, at.y, at.z)) continue
      return { x: at.x, y: at.y, z: at.z, nx: n.x, ny: n.y, nz: n.z, d: Math.hypot(at.x - ox, at.y - oy, at.z - oz), foe: s.target, weak: s.weak, solid: true }
    }
    return line
  }

  private rail(cmd: Command, t: Tuning): void {
    const { player: p } = this.f, cp = Math.cos(cmd.pitch), n = this.nodes
    const dx = -Math.sin(cmd.yaw) * cp, dy = Math.sin(cmd.pitch), dz = -Math.cos(cmd.yaw) * cp
    const ox = p.x, oy = p.y + PLAYER.eye, oz = p.z, damage = t.damage * RIFLE.railDamage * this.power
    const hurt = (h: Hit, ax: number, ay: number, az: number, k = 1) =>
      this.f.wound(h.foe!, damage * k * (h.weak ? t.weakPointMultiplier : 1), h.x, h.y, h.z, h.nx, h.ny, h.nz, ax, ay, az, h.weak)
    if (n.has('railPierce')) {
      const done = new Set<Foe>()
      for (;;) {
        const h = this.wide(ox, oy, oz, dx, dy, dz, done)
        if (h.foe) { done.add(h.foe); hurt(h, dx, dy, dz); continue }
        this.beam(h, dx, dy, dz, true)
        return
      }
    }
    const h = this.wide(ox, oy, oz, dx, dy, dz)
    this.beam(h, dx, dy, dz, true)
    if (h.foe) hurt(h, dx, dy, dz)
    if (n.has('railFork') && h.foe) {
      // Splits towards the closest machines beyond the one it hit
      const near = this.around(h, h.foe, RIFLE.forkReach).filter((c) => c.dx * dx + c.dy * dy + c.dz * dz > 0.2).slice(0, RIFLE.forks)
      for (const c of near) this.leap(h, c, h.foe, (g) => hurt(g, c.dx, c.dy, c.dz, RIFLE.forkDamage))
    } else if (n.has('railBounce') && h.solid) {
      const c = this.bounceWay(h, dx, dy, dz, RIFLE.bounceReach)
      this.leap(h, c, h.foe, (g) => hurt(g, c.dx, c.dy, c.dz))
    }
  }
  /** Where a shot goes after bouncing off what it hit. */
  protected bounceWay(h: Hit, dx: number, dy: number, dz: number, reach: number): { dx: number; dy: number; dz: number } {
    const into = 2 * (dx * h.nx + dy * h.ny + dz * h.nz), rx = dx - into * h.nx, ry = dy - into * h.ny, rz = dz - into * h.nz
    // Bends towards a machine near its new path; off a machine it finds the closest one in sight
    return this.around(h, h.foe, reach).find((q) => h.foe || q.dx * rx + q.dy * ry + q.dz * rz > 0.8) ?? { dx: rx, dy: ry, dz: rz }
  }
  private beam(h: Hit, dx: number, dy: number, dz: number, first: boolean): void {
    this.f.events.push('rail', h.x, h.y, h.z, dx, dy, dz, h.d, first)
    if (h.solid && !h.foe) this.f.events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz)
  }
  /** A second leg of the beam, starting where the first one hit. */
  private leap(from: Hit, c: { dx: number; dy: number; dz: number }, skip: Foe | null, land: (h: Hit) => void): void {
    const o = 0.05, x = from.x + from.nx * o, y = from.y + from.ny * o, z = from.z + from.nz * o, g = this.wide(x, y, z, c.dx, c.dy, c.dz, new Set(skip ? [skip] : []))
    // Drawn to where it hit, which can be beside its centre line
    const l = g.d || 1; this.beam(g, (g.x - x) / l, (g.y - y) / l, (g.z - z) / l, false)
    if (g.foe) land(g)
  }
  /** Machines in sight of a point, closest first, with the direction to each. */
  protected around(h: Hit, except: Foe | null, reach: number): { foe: Foe; d: number; dx: number; dy: number; dz: number }[] {
    const x = h.x + h.nx * 0.05, y = h.y + h.ny * 0.05, z = h.z + h.nz * 0.05
    return this.f.foes.filter((m) => m.alive && m !== except).map((foe) => {
      const dx = foe.x - x, dy = centre(foe) - y, dz = foe.z - z, d = Math.hypot(dx, dy, dz) || 1
      return { foe, d, dx: dx / d, dy: dy / d, dz: dz / d }
    }).filter((c) => c.d < reach && this.f.physics.sees(x, y, z, c.foe.x, centre(c.foe), c.foe.z)).sort((a, b) => a.d - b.d)
  }

  // --- Lock-on ---

  /** Cosine of the angle between the reticle and a point. */
  private aimAt(cmd: Command, x: number, y: number, z: number): number {
    const p = this.f.player, cp = Math.cos(cmd.pitch), dx = x - p.x, dy = y - p.y - PLAYER.eye, dz = z - p.z
    return (-Math.sin(cmd.yaw) * cp * dx + Math.sin(cmd.pitch) * dy - Math.cos(cmd.yaw) * cp * dz) / (Math.hypot(dx, dy, dz) || 1)
  }
  private findMarks(cmd: Command): void {
    const { player: p, physics } = this.f, limit = Math.cos((RIFLE.lockAngle * Math.PI) / 180), eye = p.y + PLAYER.eye
    this.marks.length = 0
    for (const foe of this.f.foes) {
      if (!foe.alive || Math.hypot(foe.x - p.x, foe.z - p.z) > RIFLE.lockReach || this.aimAt(cmd, foe.x, centre(foe), foe.z) < limit) continue
      const open = physics.sees(p.x, eye, p.z, foe.x, centre(foe), foe.z)
      if (open || this.nodes.has('lockWalls')) this.marks.push({ foe, open, n: 1 })
    }
  }
  /** Sends the shot to the locked machine closest to the reticle. False when nothing is locked. */
  private lockedShot(cmd: Command, t: Tuning): boolean {
    let best: Mark | null = null, most = -2
    for (const m of this.marks) {
      if (!m.foe.alive) continue
      // Machines in plain sight come first
      const a = this.aimAt(cmd, m.foe.x, centre(m.foe), m.foe.z) + (m.open ? 1 : 0)
      if (a > most) { most = a; best = m }
    }
    if (!best) return false
    const { player: p, stats, events } = this.f, foe = best.foe, eye = p.y + PLAYER.eye
    const go = (x: number, y: number, z: number) => { const l = Math.hypot(x - p.x, y - eye, z - p.z) || 1; return { l, dx: (x - p.x) / l, dy: (y - eye) / l, dz: (z - p.z) / l } }
    let weak = false, x = foe.x, y = centre(foe), z = foe.z, g = go(x, y, z)
    if (best.open && this.nodes.has('lockHead')) {
      // Close enough to a weak point you can really hit from here
      const h = foe.head.translation(), hg = go(h.x, h.y, h.z)
      if (this.aimAt(cmd, h.x, h.y, h.z) > Math.cos((RIFLE.headAngle * Math.PI) / 180)) {
        const hit = this.trace(p.x, eye, p.z, hg.dx, hg.dy, hg.dz)
        if (hit.foe === foe && hit.weak) { weak = true; x = h.x; y = h.y; z = h.z; g = hg }
      }
    }
    // Ends on the near side of the body
    const back = Math.min(g.l * 0.5, weak ? 0.25 : 'kind' in foe ? foe.shape.radius : 0.4)
    x -= g.dx * back; y -= g.dy * back; z -= g.dz * back
    events.push('shot', x, y, z, g.dx, g.dy, g.dz, g.l - back)
    stats.hits++
    if (weak) stats.weakHits++
    this.f.wound(foe, t.damage * (weak ? t.weakPointMultiplier : 1) * (best.open ? 1 : RIFLE.wallDamage) * this.reach(g.l - back, t), x, y, z, -g.dx, -g.dy, -g.dz, g.dx, g.dy, g.dz, weak)
    return true
  }

  // --- Grenade launcher ---

  private launch(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): void {
    const g = this.rounds.find((r) => !r.on)
    if (!g) return
    const s = RIFLE.launcherSpeed
    g.on = true; g.life = 4
    g.x = g.px = ox; g.y = g.py = oy - 0.05; g.z = g.pz = oz
    g.vx = dx * s; g.vy = dy * s + 1.2; g.vz = dz * s
    this.f.events.push('launch', ox, oy, oz)
  }
  private flyRounds(dt: number, t: Tuning): void {
    const { physics, stats } = this.f
    for (const g of this.rounds) {
      if (!g.on) continue
      g.px = g.x; g.py = g.y; g.pz = g.z
      g.vy -= RIFLE.launcherDrop * dt; g.life -= dt
      const v = Math.hypot(g.vx, g.vy, g.vz), dx = g.vx / v, dy = g.vy / v, dz = g.vz / v
      const hit = physics.castPast(g.x, g.y, g.z, dx, dy, dz, v * dt)
      const go = hit ? hit.timeOfImpact : v * dt
      g.x += dx * go; g.y += dy * go; g.z += dz * go
      if (!hit) { if (g.life <= 0) g.on = false; continue }
      g.on = false
      const n = hit.normal, foe = this.f.struckBy(hit.collider.handle)?.target, damage = t.damage * RIFLE.launcherDamage
      if (foe) { stats.hits++; this.f.wound(foe, damage, g.x, g.y, g.z, n.x, n.y, n.z, dx, dy, dz, false) }
      this.pop({ x: g.x, y: g.y, z: g.z, nx: n.x, ny: n.y, nz: n.z }, RIFLE.launcherRadius, damage, foe)
    }
  }
}
