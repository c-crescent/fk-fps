import { FLAME, HAMMER } from '../content/tinker'
import type { Tuning } from '../content/tuning'
import type { Build } from './build'
import type { Command } from './command'
import type { Fire } from './fire'
import type { Machine } from './machine'
import { PLAYER } from './player'
import { Rifle, type Field, type Foe } from './rifle'
import type { Summon } from './summons'

const RAD = Math.PI / 180, PRESS_BUFFER = 0.2
export const centre = (f: Foe): number => ('kind' in f ? f.centerY : f.y + 0.9)
export const spot = (f: Foe, x: number, z: number): { x: number; y: number; z: number } => ('kind' in f ? f.nearest(x, z) : f)
export const wide = (f: Foe): number => ('kind' in f ? f.shape.halfWidth ?? f.shape.radius : 0.4)
const tall = (f: Foe): number => ('kind' in f ? f.shape.height : 1.8)
export const heavy = (f: Foe): boolean => 'kind' in f && f.shape.radius > 0.7

/** What the Tinker's weapon knows about the rest of the class. */
export interface Workshop {
  fire: Fire
  readonly summons: readonly Summon[]
  /** Damage without a hit mark. */
  sear(foe: Foe, amount: number, weak: boolean): void
  /** The Booster drone's gift to your own weapon. */
  power(): number
  overclock(s: Summon, seconds: number): void
  /** Field Service: destroyed drones come back this much sooner. */
  hasten(seconds: number): void
}
export interface Icicle { on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; dx: number; dy: number; dz: number; life: number }

/** Tinker's weapon: a cone that hits everything in it many times a second. Its fuel logic is in Weapon. */
export class Flamethrower extends Rifle {
  hammer: Hammer | null = null
  /** Fire Stream: the right mouse button is held. */
  streaming = false
  readonly icicles: Icicle[] = Array.from({ length: 12 }, () => ({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, dx: 0, dy: 0, dz: 0, life: 0 }))
  /** Deep Freeze: seconds of frost each machine has taken lately. */
  private readonly cold = new Map<Machine, number>()
  private catchIn = 0

  constructor(f: Field, private shop: Workshop) { super(f); f.weapon.tank = true }

  has(id: string): boolean { return this.nodes.has(id) }
  /** Fire, frost or nothing special: for the look and the sound. */
  get frost(): boolean { return this.has('freeze') }
  override configure(build: Build, _t: Tuning): void {
    this.nodes = new Set(build.path('weapon'))
    if (this.has('repair')) this.hammer ??= new Hammer(this.f, this.shop, (id) => this.has(id))
    this.f.weapon.rate = this.has('freezeIcicle') ? FLAME.icicleRate : 1
    this.f.weapon.cost = FLAME.fuel * (this.has('freezeIcicle') ? FLAME.icicleFuel : 1)
  }
  override clear(): void { super.clear(); for (const i of this.icicles) i.on = false; this.cold.clear(); this.hammer?.clear() }
  override died(m: Machine): void { this.cold.delete(m); if (m.fireFor > 0 && m.fireSpreads) this.shop.fire.spread(m, FLAME.catchReach * 1.5, FLAME.burnTime) }
  override get altName(): string | null { return this.has('burnStream') ? 'Stream' : null }
  override get altReady(): number { return 1 }
  override get altUsable(): boolean { return this.f.weapon.ammo > 0 }

  override step(dt: number, cmd: Command, t: Tuning): void {
    const w = this.f.weapon
    this.shop.fire.step(dt)
    this.hammer?.step(dt, cmd, t)
    this.streaming = this.has('burnStream') && (cmd.altHeld || cmd.alt)
    // Either button works the valve; the right one narrows the nozzle
    w.override = this.streaming ? true : null
    if (this.has('burnStream')) w.cost = FLAME.fuel * (this.streaming ? FLAME.streamFuel : 1)
    for (const i of this.icicles) if (i.on) this.fly(i, dt, t)
    for (const [m, n] of this.cold) if (n > 0) this.cold.set(m, n - dt * 0.4); else this.cold.delete(m)
    if (this.has('burnSpread') && (this.catchIn -= dt) <= 0) {
      this.catchIn = FLAME.catchEvery
      for (const m of this.f.foes) if ('kind' in m && m.alive && m.fireFor > 0 && m.fireSpreads) this.shop.fire.spread(m, FLAME.catchReach, FLAME.burnTime, true)
    }
  }

  override fire(cmd: Command, t: Tuning): void {
    const { player: p, events, stats, physics } = this.f, { dx, dy, dz } = this.aim(cmd, 0), ox = p.x, oy = p.y + PLAYER.eye, oz = p.z
    stats.shots++
    if (this.has('freezeIcicle')) { this.launchIcicle(ox, oy, oz, dx, dy, dz); return }
    const stream = this.streaming, reach = t.flameReach * (stream ? FLAME.streamReach : 1), damage = t.damage * this.shop.power() * (this.frost ? FLAME.freezeDamage : 1) * (stream ? FLAME.streamDamage : 1)
    events.push('flame', ox, oy, oz, dx, dy, dz, Math.min(reach, physics.wallDistance(ox, oy, oz, dx, dy, dz, reach)), stream)
    let aimed: Foe | null = null
    if (this.has('burnWeak')) { const h = this.trace(ox, oy, oz, dx, dy, dz); if (h.weak && h.d < reach) aimed = h.foe }
    let first: { foe: Foe; near: number; x: number; y: number; z: number } | null = null
    const struck: { foe: Foe; amount: number }[] = []
    for (const foe of this.f.foes) {
      if (!foe.alive) continue
      const a = spot(foe, ox, oz), r = wide(foe), vx = a.x - ox, vz = a.z - oz, flat = Math.hypot(vx, vz)
      // The height of its body that the middle of the flame passes closest to
      const y = Math.max(a.y + 0.15, Math.min(a.y + tall(foe) - 0.1, oy + (dy / Math.max(0.15, Math.hypot(dx, dz))) * flat)), vy = y - oy
      const along = vx * dx + vy * dy + vz * dz, near = Math.max(0, Math.hypot(vx, vy, vz) - r)
      if (near > reach || along < -r * 0.5) continue
      const off = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - along * along)), room = stream ? FLAME.streamWidth + Math.max(0, along) * Math.tan(FLAME.streamCone * RAD) : FLAME.width + Math.max(0, along) * Math.tan(FLAME.cone * RAD)
      if (off > r + room || !physics.sees(ox, oy, oz, a.x, y, a.z)) continue
      struck.push({ foe, amount: damage * (1 - FLAME.farLoss * Math.max(0, near / reach - 0.6) / 0.4) })
      if (!first || foe === aimed || (near < first.near && first.foe !== aimed)) first = { foe, near: foe === aimed ? -1 : near, x: a.x - (vx / (flat || 1)) * r, y, z: a.z - (vz / (flat || 1)) * r }
    }
    if (!first) return
    stats.hits++
    if (aimed) stats.weakHits++
    events.push('hitTarget', first.x, first.y, first.z, -dx, 0.4, -dz, damage, !!aimed)
    for (const { foe, amount } of struck) if (foe.alive) { this.touch(foe, 1 / (t.fireRate * this.f.weapon.rate), t); this.shop.sear(foe, amount * (foe === aimed ? t.weakPointMultiplier : 1), foe === aimed) }
  }

  /** What frost and fire leave behind, before the damage: a machine that burns when it falls passes the fire on. */
  private touch(foe: Foe, seconds: number, t: Tuning): void {
    if (!('kind' in foe)) return
    if (this.has('burn')) this.shop.fire.ignite(foe, t.damage * FLAME.burnDamage * this.shop.power(), FLAME.burnTime, this.has('burnSpread'), true)
    if (!this.frost) return
    foe.slow(FLAME.slow, FLAME.slowTime)
    if (this.has('freezeBrittle')) foe.brittleFor = FLAME.brittleTime
    if (!this.has('freezeSolid') || foe.stunFor > 0) return
    const big = heavy(foe), n = (this.cold.get(foe) ?? 0) + seconds
    this.cold.set(foe, n)
    if (n < (big ? FLAME.solidBig : FLAME.solidSmall)) return
    foe.stun(big ? FLAME.frozenBig : FLAME.frozenSmall)
    if (foe.stunFor > 0) { this.cold.delete(foe); this.f.events.push('frozen', foe.x, foe.centerY, foe.z) }
  }

  // --- Icicles ---

  private launchIcicle(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const i = this.icicles.find((j) => !j.on)
    if (!i) return
    Object.assign(i, { on: true, x, y: y - 0.05, z, px: x, py: y - 0.05, pz: z, dx, dy, dz, life: 2 })
    this.f.events.push('icicle', x, y, z)
  }
  private fly(i: Icicle, dt: number, t: Tuning): void {
    i.px = i.x; i.py = i.y; i.pz = i.z; i.life -= dt
    const step = FLAME.icicleSpeed * dt, { dx, dy, dz } = i
    let hit = this.f.physics.castPast(i.x, i.y, i.z, dx, dy, dz, step + 0.1), s = hit && this.f.struckBy(hit.collider.handle)
    // Thick enough to catch what a thin line would just miss; those are never weak point hits
    let foe = s?.target ?? null, weak = s?.weak ?? false
    if (!foe && !hit) foe = this.f.foes.find((m) => { if (!m.alive) return false; const a = spot(m, i.x, i.z); return Math.hypot(a.x - i.x, a.z - i.z) < wide(m) + FLAME.icicleSize && i.y > a.y - 0.1 && i.y < a.y + tall(m) + 0.1 }) ?? null
    const go = hit ? Math.min(step, hit.timeOfImpact) : step
    i.x += dx * go; i.y += dy * go; i.z += dz * go
    if (!hit && !foe) { if (i.life <= 0) i.on = false; return }
    i.on = false
    if (!foe) { const n = hit!.normal; this.f.events.push('hitWall', i.x, i.y, i.z, n.x, n.y, n.z); return }
    this.touch(foe, 0, t); this.f.stats.hits++; if (weak) this.f.stats.weakHits++
    this.f.wound(foe, t.damage * FLAME.icicleDamage * this.shop.power() * (weak ? t.weakPointMultiplier : 1), i.x, i.y, i.z, -dx, -dy, -dz, dx, dy, dz, weak)
  }
}

/** Repair: a weapon of its own, like the Reaver's sword. 2 takes it out, 1 puts it away. */
export class Hammer {
  /** In your hands instead of the flamethrower. */
  out = false
  /** Winding up: seconds until the blow lands, and out of how many. */
  lands = 0; full = 1
  /** Seconds since the last blow landed. */
  since = 9
  private draw = 0; private cooldown = 0; private pressed = 0

  constructor(private f: Field, private shop: Workshop, private has: (id: string) => boolean) {}
  clear(): void { this.pressed = this.lands = 0 }

  step(dt: number, cmd: Command, t: Tuning): void {
    const { weapon: w, events, player: p } = this.f
    this.since += dt; this.cooldown = Math.max(0, this.cooldown - dt); this.draw = Math.max(0, this.draw - dt)
    if (cmd.slot && (cmd.slot === 2) !== this.out) {
      this.out = cmd.slot === 2; this.draw = HAMMER.draw; this.pressed = this.lands = 0
      events.push('draw', p.x, p.y + 1.2, p.z, 0, 0, 0, this.out ? 2 : 1)
    }
    w.stowed = this.out || this.draw > 0
    if (!this.out) return
    this.pressed = cmd.fire ? PRESS_BUFFER : Math.max(0, this.pressed - dt)
    if (p.stunFor > 0) this.lands = 0
    if (this.lands > 0 && (this.lands -= dt) <= 1e-9) { this.lands = 0; this.strike(cmd.yaw, t) }
    if (this.draw > 0 || w.melee || this.pressed <= 0 || this.cooldown > 1e-9 || this.lands > 0) return
    this.pressed = 0; this.cooldown = 1 / (t.fireRate * HAMMER.rate); this.lands = this.full = this.cooldown * HAMMER.windup
    events.push('hammer', p.x, p.y + 1.2, p.z, 0, 0, 0, this.full)
  }

  private strike(yaw: number, t: Tuning): void {
    const { player: p, events, physics } = this.f, fx = -Math.sin(yaw), fz = -Math.cos(yaw), eye = p.y + PLAYER.eye
    this.since = 0
    const facing = (x: number, z: number, r: number): boolean => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1; return d - r <= HAMMER.reach && (d < r + 0.7 || (dx * fx + dz * fz) / d > Math.cos(HAMMER.angle * RAD)) }
    let done = 0
    for (const m of [...this.f.foes]) {
      if (!m.alive || Math.max(m.y - p.y - PLAYER.height, p.y - m.y - tall(m)) > 0.8) continue
      const a = spot(m, p.x, p.z)
      if (!facing(a.x, a.z, wide(m)) || !physics.sees(p.x, eye, p.z, a.x, centre(m), a.z)) continue
      const before = m.hp, dx = a.x - p.x, dz = a.z - p.z, l = Math.hypot(dx, dz) || 1
      this.f.wound(m, t.damage * HAMMER.damage * this.shop.power(), a.x - (dx / l) * wide(m), centre(m), a.z - (dz / l) * wide(m), -dx / l, 0.3, -dz / l, dx / l, 0, dz / l, false)
      done += before - Math.max(0, m.hp)
    }
    if (done > 0) { this.f.stats.hits++; events.push('hammerHit', p.x + fx * 1.5, p.y + 1, p.z + fz * 1.5) }
    this.f.stats.shots++
    const mend = (s: Summon, amount: number) => { const got = s.mend(amount); if (got > 0) events.push('mend', s.x, s.middle, s.z, 0, 1, 0, got) }
    for (const s of this.shop.summons) {
      if (s.kind === 'drone') { if (this.has('repairDrone') && Math.hypot(s.x - p.x, s.z - p.z) < HAMMER.dronesReach) mend(s, HAMMER.droneRepair); continue }
      if (!s.alive) continue
      if (this.has('repairSteal')) mend(s, done * HAMMER.steal)
      if (!facing(s.x, s.z, s.radius) || Math.abs(s.middle - p.y - 1) > 2.2) continue
      mend(s, HAMMER.repair)
      if (this.has('repairBoost')) { this.shop.overclock(s, HAMMER.boostTime); events.push('boost', s.x, s.middle, s.z) }
      else events.push('hammerHit', s.x, s.middle, s.z)
    }
    if (this.has('repairDrone')) this.shop.hasten(HAMMER.droneSooner)
  }
}
