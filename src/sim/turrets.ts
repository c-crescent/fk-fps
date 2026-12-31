import { HAMMER, TURRET } from '../content/tinker'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import type { EventQueue } from './events'
import type { Fire } from './fire'
import { centre, spot, wide } from './flamethrower'
import type { Machine } from './machine'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Foe } from './rifle'
import type { Pool } from './special'
import { Summon, type Summons } from './summons'

/** What turrets and drones need from the world around them. */
export interface Yard {
  player: Player; physics: Physics; events: EventQueue; fire: Fire; summons: Summons
  readonly foes: readonly Foe[]
  isFoe(collider: number): boolean
  /** Damage by a turret or drone, which Brittle adds to. */
  sting(foe: Foe, amount: number): void
  blast(x: number, y: number, z: number, radius: number, damage: number, touch?: (m: Machine) => void): void
  /** Their damage over time: no hit sparks. */
  burn(m: Machine, amount: number): void
}
export type Element = 'fire' | 'frost' | 'shock'
export interface Shell { on: boolean; kind: 'shell' | 'mortar' | 'missile'; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; life: number; damage: number; target: Foe | null }

export class Turret extends Summon {
  /** Thrown, unfolding, or working. */
  state: 'off' | 'fly' | 'build' | 'on' = 'off'
  /** Where its foot stands and which way is up there. */
  foot = { x: 0, y: 0, z: 0 }; up = { x: 0, y: 1, z: 0 }
  age = 0
  /** Where the barrel points. */
  dx = 0; dy = 0; dz = 1
  /** Seconds left of Overclock. */
  boost = 0
  /** 1 right after a shot, fades to 0. */
  kick = 0
  vy = 0; wait = 0; shots = 0; think = 0
  target: Foe | null = null
  constructor() { super('turret') }
  /** Where shots leave: a little above its middle, away from the surface it stands on. */
  get muzzle(): { x: number; y: number; z: number } { const { foot: f, up: u } = this; return { x: f.x + u.x * 1.05, y: f.y + u.y * 1.05, z: f.z + u.z * 1.05 } }
}

/** Tinker's special: a turret that you throw. It stays until it is destroyed or you take it down, and only then does the wait for the next one begin. */
export class Turrets {
  readonly items = [new Turret(), new Turret()]
  readonly shells: Shell[] = Array.from({ length: 12 }, () => ({ on: false, kind: 'shell', x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, life: 0, damage: 0, target: null }))
  readonly pools: Pool[] = Array.from({ length: 4 }, () => ({ on: false, x: 0, y: 0, z: 0, slopeX: 0, slopeZ: 0, left: 0, tick: 0 }))
  stock = 1
  private cooldown = 0
  /** Second Turret: two at once. */
  private pair = false
  private nodes: ReadonlySet<string> = new Set()

  constructor(private f: Yard) { f.summons.list.push(...this.items) }

  /** Call whenever this part of the build changes. */
  learn(path: readonly string[]): void { this.nodes = new Set(path) }
  /** Call when the drone tree changes. */
  both(on: boolean): void { if (on && !this.pair) this.stock++; this.pair = on }
  has(id: string): boolean { return this.nodes.has(id) }
  get most(): number { return this.pair ? 2 : 1 }
  private get out(): Turret[] { return this.items.filter((i) => i.state !== 'off') }
  get busy(): boolean { return this.out.length > 0 }
  /** Nothing to throw, but one to take down. */
  get standing(): boolean { return this.out.length >= this.most }
  get label(): string {
    const name = this.has('elemental') ? 'Elemental turret' : this.has('rifleTurret') ? 'Rifle turret' : this.has('cannon') ? 'Cannon turret' : 'Turret'
    return this.pair && this.stock > 0 ? `${name} ${this.stock}` : name
  }
  /** What the box in the corner shows: the health of a turret while it stands, and then the wait. */
  ready(t: Tuning): number {
    if (this.stock > 0) return 1
    if (this.cooldown > 0) return 1 - Math.min(1, this.cooldown / (t.turretCooldown || 1))
    const up = this.out
    return up.length ? Math.min(...up.map((i) => i.state === 'fly' ? 1 : i.hp / i.most)) : 1
  }
  /** Nothing follows you into the next room: a turret that still stood is back in your hands. */
  clear(): void {
    for (const i of this.items) { if (i.state !== 'off') this.stock++; i.state = 'off'; i.alive = false; i.target = null }
    this.stock = Math.min(this.stock, this.most)
    for (const s of this.shells) s.on = false
    for (const p of this.pools) p.on = false
  }
  /** One was destroyed. */
  fell(i: Turret): void {
    this.f.events.push('turretDown', i.x, i.middle, i.z)
    this.remove(i)
  }
  private remove(i: Turret): void { i.state = 'off'; i.alive = false; i.target = null; if (this.cooldown <= 0) this.cooldown = this.wait }
  private wait = 0

  step(dt: number, cmd: Command, t: Tuning): void {
    this.wait = t.turretCooldown
    if (this.stock + this.out.length < this.most && (this.cooldown -= dt) <= 0) {
      this.stock++; this.cooldown = this.stock + this.out.length < this.most ? t.turretCooldown : 0
      this.f.events.push('specialReady')
    }
    if (cmd.special) {
      if (this.stock > 0) this.throw(cmd, t)
      // With two, only once both stand: a press too many must not cost you the only one you have
      else if (this.out.length >= this.most) { const old = this.items.filter((i) => i.state === 'on' && i.age > 0.5).sort((a, b) => b.age - a.age)[0]; if (old) { this.f.events.push('turretDown', old.x, old.middle, old.z, 0, 0, 0, 1); this.remove(old) } }
    }
    for (const i of this.items) {
      i.kick = Math.max(0, i.kick - dt * 7); i.boost = Math.max(0, i.boost - dt); i.age += dt
      if (i.state === 'fly') this.fly(i, dt, t)
      else if (i.state === 'build') { if (i.age >= TURRET.build) { i.state = 'on'; i.age = 0; this.f.events.push('turretUp', i.x, i.middle, i.z) } }
      else if (i.state === 'on') { i.most = t.turretHealth; this.work(i, dt, t) }
    }
    for (const s of this.shells) if (s.on) this.flight(s, dt)
    for (const p of this.pools) if (p.on) this.corrode(p, dt, t)
  }

  // --- Throwing ---

  private throw(cmd: Command, t: Tuning): void {
    const i = this.items.find((j) => j.state === 'off'), p = this.f.player, c = Math.cos(cmd.pitch)
    if (!i) return
    this.stock--
    Object.assign(i, { state: 'fly', age: 0, boost: 0, wait: 0, shots: 0, kick: 0, target: null, alive: false, hp: t.turretHealth, most: t.turretHealth, dx: -Math.sin(cmd.yaw), dy: 0, dz: -Math.cos(cmd.yaw) })
    i.jump(p.x, p.y + PLAYER.eye - 0.3, p.z)
    i.vx = -Math.sin(cmd.yaw) * c * TURRET.throwSpeed + p.vx * 0.5; i.vy = Math.sin(cmd.pitch) * TURRET.throwSpeed + TURRET.throwUp; i.vz = -Math.cos(cmd.yaw) * c * TURRET.throwSpeed + p.vz * 0.5
    this.f.events.push('turretThrow')
  }
  private fly(i: Turret, dt: number, t: Tuning): void {
    const { physics } = this.f, sticky = this.has('rifleSticky')
    i.px = i.x; i.py = i.y; i.pz = i.z
    // Sticky flies nearly straight, so it lands where you look
    i.vy -= TURRET.gravity * (sticky ? 0.35 : 1) * dt
    const v = Math.hypot(i.vx, i.vy, i.vz), k = sticky ? 1.6 : 1, step = v * dt * k, dx = i.vx / v, dy = i.vy / v, dz = i.vz / v
    const hit = physics.castThrough(i.x, i.y, i.z, dx, dy, dz, step + 0.1, (c) => !this.f.isFoe(c)), go = hit ? Math.max(0, hit.timeOfImpact - 0.05) : step
    i.x += dx * go; i.y += dy * go; i.z += dz * go
    // Into a pit, or never landing: back in your hands
    if (i.y < -2 || i.age > 5) { i.state = 'off'; this.stock++; return }
    if (!hit) return
    const n = hit.normal
    if (sticky || n.y > 0.6) { this.land(i, n, t); return }
    const into = i.vx * n.x + i.vy * n.y + i.vz * n.z
    i.vx = (i.vx - 1.4 * into * n.x) * 0.6; i.vy = (i.vy - 1.4 * into * n.y) * 0.6; i.vz = (i.vz - 1.4 * into * n.z) * 0.6
  }
  private land(i: Turret, n: { x: number; y: number; z: number }, t: Tuning): void {
    const floor = n.y > 0.6, at = { x: i.x, y: i.y - (floor ? 0.05 : 0), z: i.z }
    i.foot = at; i.up = floor ? { x: 0, y: 1, z: 0 } : { x: n.x, y: n.y, z: n.z }
    const { up } = i, my = at.y + up.y * 0.68
    // Its body is upright wherever it hangs, so every attack treats it alike
    i.jump(at.x + up.x * 0.68, my - 0.68, at.z + up.z * 0.68)
    i.flying = !floor && my > 1.8
    i.state = 'build'; i.age = 0; i.alive = true; i.hp = i.most = t.turretHealth; i.flash = 0
    this.f.events.push('turretBuild', at.x, at.y, at.z, up.x, up.y, up.z)
  }

  // --- Shooting ---

  private get gun(): { rate: number; damage: number; range: number } {
    return this.has('rifleSniper') ? TURRET.sniper : this.has('rifleShotgun') ? TURRET.shotgun : this.has('rifleTurret') ? TURRET.rifle
      : this.has('cannonMortar') ? TURRET.mortar : this.has('cannonHeat') ? TURRET.heat : this.has('cannon') ? TURRET.cannon : TURRET.plain
  }
  private work(i: Turret, dt: number, t: Tuning): void {
    const { gun } = this, m = i.muzzle
    i.wait = Math.max(0, i.wait - dt)
    if (i.target && !i.target.alive) { i.target = null; i.think = Math.min(i.think, 3) }
    if (--i.think <= 0) { i.think = TURRET.think; i.target = this.choose(m, gun.range) }
    const foe = i.target
    if (!foe) return
    const a = spot(foe, m.x, m.z), y = centre(foe), dx = a.x - m.x, dy = y - m.y, dz = a.z - m.z, d = Math.hypot(dx, dy, dz) || 1, turn = Math.min(1, dt * 18)
    i.dx += (dx / d - i.dx) * turn; i.dy += (dy / d - i.dy) * turn; i.dz += (dz / d - i.dz) * turn
    if (i.wait > 0) return
    i.wait = 1 / gun.rate; i.kick = 1; i.shots++
    this.shoot(i, foe, m, { x: dx / d, y: dy / d, z: dz / d, d, tx: a.x, tz: a.z }, t.turretDamage * gun.damage * (i.boost > 0 ? HAMMER.boost : 1))
  }

  /** The closest machine it can see, unless its upgrades want another one. */
  private choose(m: { x: number; y: number; z: number }, range: number): Foe | null {
    const blind = this.has('cannonMortar'), big = this.has('rifleSniper'), fire = this.has('elementFire'), frost = this.has('elementFrost')
    let best: Foe | null = null, least = Infinity
    for (const foe of this.f.foes) {
      if (!foe.alive) continue
      const a = spot(foe, m.x, m.z), d = Math.hypot(a.x - m.x, centre(foe) - m.y, a.z - m.z)
      if (d - wide(foe) > range || (blind && (d < TURRET.mortarNear || a.y > 3))) continue
      const done = 'kind' in foe && ((fire && foe.fireFor > 1) || (frost && foe.slowFor > 0.7)), cost = big ? -foe.hp + d * 0.01 : d + (done ? 100 : 0)
      if (cost >= least || (!blind && !this.f.physics.sees(m.x, m.y, m.z, a.x, centre(foe), a.z))) continue
      best = foe; least = cost
    }
    return best
  }

  private shoot(i: Turret, foe: Foe, m: { x: number; y: number; z: number }, w: { x: number; y: number; z: number; d: number; tx: number; tz: number }, damage: number): void {
    const { events } = this.f
    if (this.has('cannon')) { this.lob(foe, m, w, damage); events.push('turretShot', m.x + w.x, m.y + w.y, m.z + w.z, w.x, w.y, w.z, 1, true); return }
    const far = Math.max(0, w.d - wide(foe) * 0.8), x = m.x + w.x * far, y = m.y + w.y * far, z = m.z + w.z * far
    const kind = this.element(i)
    events.push('turretShot', x, y, z, w.x, w.y, w.z, far, this.has('rifleTurret'))
    if (this.has('rifleShotgun')) { this.scatter(m, w, damage); return }
    if (this.has('rifleSticky')) damage *= TURRET.sticky / TURRET.rifle.damage
    if (kind) { this.imbue(kind, foe, damage, x, y, z); if (this.has('elementFrost')) damage *= TURRET.frostDamage }
    this.f.sting(foe, damage)
  }
  /** What the next shot is made of: in turns, or always the one it settled on. */
  element(i: Turret): Element | null {
    if (!this.has('elemental')) return null
    return this.has('elementFire') ? 'fire' : this.has('elementFrost') ? 'frost' : this.has('elementShock') ? 'shock' : (['fire', 'frost', 'shock'] as const)[i.shots % 3]!
  }
  private imbue(kind: Element, foe: Foe, damage: number, x: number, y: number, z: number): void {
    if (kind === 'fire' && 'kind' in foe) this.f.fire.ignite(foe, (damage * (this.has('elementFire') ? TURRET.fire : TURRET.weakFire)), TURRET.fireTime, false, true)
    if (kind === 'frost' && 'kind' in foe) { const own = this.has('elementFrost'); foe.slow(own ? TURRET.frostSlow : TURRET.weakSlow, own ? TURRET.frostTime : TURRET.weakSlowTime) }
    if (kind !== 'shock') return
    const near = this.f.foes.filter((o) => o !== foe && o.alive).map((o) => { const a = spot(o, x, z); return { o, a, d: Math.hypot(a.x - x, centre(o) - y, a.z - z) - wide(o) } })
      .filter((c) => c.d < TURRET.arcReach && this.f.physics.sees(x, y, z, c.a.x, centre(c.o), c.a.z)).sort((a, b) => a.d - b.d).slice(0, this.has('elementShock') ? TURRET.arcs : 1)
    for (const c of near) {
      const dx = c.a.x - x, dy = centre(c.o) - y, dz = c.a.z - z, l = Math.hypot(dx, dy, dz) || 1
      this.f.events.push('arc', c.a.x, centre(c.o), c.a.z, dx / l, dy / l, dz / l, l)
      this.f.sting(c.o, damage * TURRET.arcDamage)
    }
  }
  private scatter(m: { x: number; y: number; z: number }, w: { x: number; y: number; z: number }, damage: number): void {
    const least = Math.cos((TURRET.shotgunAngle * Math.PI) / 180), { range } = TURRET.shotgun
    for (const foe of [...this.f.foes]) {
      if (!foe.alive) continue
      const a = spot(foe, m.x, m.z), dx = a.x - m.x, dy = centre(foe) - m.y, dz = a.z - m.z, l = Math.hypot(dx, dy, dz) || 1, far = Math.max(0, l - wide(foe))
      if (far > range || (l > wide(foe) + 0.6 && (dx * w.x + dy * w.y + dz * w.z) / l < least) || !this.f.physics.sees(m.x, m.y, m.z, a.x, centre(foe), a.z)) continue
      this.f.sting(foe, damage * (1 - (1 - TURRET.shotgunFar) * (far / range)))
    }
  }

  // --- Cannon ---

  private lob(foe: Foe, m: { x: number; y: number; z: number }, w: { x: number; y: number; z: number; tx: number; tz: number }, damage: number): void {
    const s = this.shells.find((i) => !i.on)
    if (!s) return
    Object.assign(s, { on: true, x: m.x, y: m.y, z: m.z, px: m.x, py: m.y, pz: m.z, damage, target: foe, life: 4, kind: this.has('cannonMortar') ? 'mortar' : this.has('cannonHeat') ? 'missile' : 'shell' })
    if (s.kind === 'mortar') {
      const time = TURRET.mortarTime, a = spot(foe, w.tx, w.tz), v = 'kind' in foe ? { x: (foe.x - foe.px) * 120, z: (foe.z - foe.pz) * 120 } : { x: 0, z: 0 }
      s.vx = (a.x + v.x * time * 0.8 - m.x) / time; s.vz = (a.z + v.z * time * 0.8 - m.z) / time; s.vy = (a.y + 0.2 - m.y) / time + (TURRET.gravity * time) / 2; s.life = time
    } else { const v = s.kind === 'missile' ? TURRET.heatSpeed : TURRET.shellSpeed; s.vx = w.x * v; s.vy = w.y * v + (s.kind === 'missile' ? 5 : 0); s.vz = w.z * v }
  }
  private flight(s: Shell, dt: number): void {
    s.px = s.x; s.py = s.y; s.pz = s.z; s.life -= dt
    if (s.kind === 'mortar') s.vy -= TURRET.gravity * dt
    if (s.kind === 'missile' && s.target?.alive) {
      const a = spot(s.target, s.x, s.z), dx = a.x - s.x, dy = centre(s.target) - s.y, dz = a.z - s.z, l = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, TURRET.heatTurn * dt), v = TURRET.heatSpeed
      s.vx += ((dx / l) * v - s.vx) * k; s.vy += ((dy / l) * v - s.vy) * k; s.vz += ((dz / l) * v - s.vz) * k
    }
    const v = Math.hypot(s.vx, s.vy, s.vz) || 1, step = v * dt
    // A mortar shell passes over everything on its way up and lands where it was sent, whatever is in between
    const hit = s.kind === 'mortar' && s.vy > 0 ? null : this.f.physics.castPast(s.x, s.y, s.z, s.vx / v, s.vy / v, s.vz / v, step + 0.12), go = hit ? Math.max(0, Math.min(step, hit.timeOfImpact - 0.08)) : step
    s.x += (s.vx / v) * go; s.y += (s.vy / v) * go; s.z += (s.vz / v) * go
    const close = s.target?.alive && Math.hypot(spot(s.target, s.x, s.z).x - s.x, centre(s.target) - s.y, spot(s.target, s.x, s.z).z - s.z) < wide(s.target) + 0.3
    if (!hit && !close && s.life > (s.kind === 'mortar' ? -1.5 : 0)) return
    s.on = false; s.target = null
    const r = s.kind === 'mortar' ? TURRET.mortarRadius : s.kind === 'missile' ? TURRET.heatRadius : TURRET.cannonRadius
    this.f.events.push(s.kind === 'shell' ? 'pop' : 'missileHit', s.x, s.y, s.z, 0, 1, 0, r)
    this.f.blast(s.x, s.y, s.z, r, s.damage)
    if (this.has('cannonAcid')) this.pour(s.x, s.y, s.z)
  }
  private pour(x: number, from: number, z: number): void {
    const { physics } = this.f, down = physics.wallDistance(x, from + 0.1, z, 0, -1, 0, 7)
    if (down >= 7) return
    const y = from + 0.1 - down, slope = physics.slopeAt(x, y, z), p = this.pools.reduce((a, b) => (!b.on ? b : !a.on || a.left < b.left ? a : b))
    Object.assign(p, { on: true, x, y, z, slopeX: slope.x, slopeZ: slope.z, left: TURRET.acidTime, tick: 0 })
  }
  private corrode(p: Pool, dt: number, t: Tuning): void {
    p.left -= dt
    if (p.left <= 0) { p.on = false; return }
    if ((p.tick -= dt) > 0) return
    p.tick += TURRET.acidTick
    for (const m of this.f.foes) {
      if (!('kind' in m) || !m.alive) continue
      const a = m.nearest(p.x, p.z), dx = a.x - p.x, dz = a.z - p.z
      if (Math.hypot(dx, dz) > TURRET.acidRadius + m.shape.radius * 0.6 || Math.abs(a.y - p.y - dx * p.slopeX - dz * p.slopeZ) > 1.2) continue
      m.slow(TURRET.acidSlow, 0.6); this.f.burn(m, t.turretDamage * TURRET.acidDamage * TURRET.acidTick)
    }
  }
}
