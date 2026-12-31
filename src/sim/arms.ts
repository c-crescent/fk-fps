import { ARMS } from '../content/reaver'
import { UTILITY } from '../content/upgrades'
import type { Tuning } from '../content/tuning'
import { Blink } from './blink'
import type { Command } from './command'
import { COYOTE, PLAYER } from './player'
import type { Field, Foe } from './rifle'
import { Weapon } from './weapon'

const RAD = Math.PI / 180, PRESS_BUFFER = 0.2
/** One pull: patterns from the right and the left gun, how wide, how much of the loss over distance counts, and whether it goes backwards. */
export interface Volley { cone: number; right: number; left: number; loss?: number; back?: boolean }
type Fire = (cmd: Command, t: Tuning, v: Volley) => void
/** The two mouse buttons on this step. `both` is true on the step they become one press. */
export interface Hands { cmd: Command; left: boolean; right: boolean; both: boolean; leftFor: number; rightFor: number }

const centre = (f: Foe): number => ('kind' in f ? f.centerY : f.y + 0.9)
const at = (f: Foe, x: number, z: number): { x: number; z: number } => ('kind' in f ? f.nearest(x, z) : f)
const wide = (f: Foe): number => ('kind' in f ? f.shape.halfWidth ?? f.shape.radius : 0.4)
const tall = (f: Foe): number => ('kind' in f ? f.shape.height : 1.8)

/** What the Reaver holds besides the first shotgun. */
export abstract class Arm {
  nodes: ReadonlySet<string> = new Set()
  /** The way you look. */
  protected yaw = 0
  /** Seconds until the press of both buttons works again. */
  wait = 0
  constructor(protected f: Field, protected fire: Fire, _t: Tuning) {}

  /** Name and bar on the screen. */
  abstract readonly name: string | null
  get ready(): number { return 1 }
  get usable(): boolean { return true }
  /** What a press of both buttons does, if it has to recharge. */
  get trick(): string | null { return null }
  /** Returns true when a press of both buttons was used up. */
  abstract step(dt: number, h: Hands, t: Tuning): boolean
  guard(amount: number, _x: number, _z: number): number { return amount }
  clear(): void {}
  protected has(id: string): boolean { return this.nodes.has(id) }
  protected inFront(x: number, z: number): boolean {
    const p = this.f.player, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz)
    // Something right on top of you does not come from the front
    return d > 0.3 && (-Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz) / d > Math.cos(ARMS.front * RAD)
  }
  protected strike(foe: Foe, damage: number, dx: number, dz: number): void {
    const p = this.f.player, a = at(foe, p.x, p.z)
    this.f.wound(foe, damage, a.x, centre(foe), a.z, -dx, 0.2, -dz, dx, 0.2, dz, false)
  }
}

export interface Disc { x: number; y: number; z: number; px: number; py: number; pz: number }

/** A round shield. Raised, it takes every hit from the front until it breaks. */
export class ShieldArm extends Arm {
  hp: number = ARMS.shield
  up = false
  /** Seconds until a broken shield is back. */
  gone = 0
  /** In the air after a Throw. */
  disc: (Disc & { way: 'out' | 'seek' | 'back'; vx: number; vy: number; vz: number; left: number; target: Foe | null }) | null = null
  private sinceHit = 9
  /** Vault: seconds in the air, or -1. */
  private leap = -1

  get name(): string { return 'Shield' }
  override get ready(): number { return this.gone > 0 ? 1 - this.gone / ARMS.shieldGone : this.hp / ARMS.shield }
  override get usable(): boolean { return this.gone <= 0 && !this.disc }
  override get trick(): string | null { return this.has('shieldThrow') ? 'Throw' : this.has('shieldVault') ? 'Vault' : null }
  override clear(): void { this.disc = null; this.leap = -1; this.up = false }

  step(dt: number, h: Hands, t: Tuning): boolean {
    const { weapon, events, player: p } = this.f
    this.yaw = h.cmd.yaw; this.sinceHit += dt; if (!this.disc && this.leap < 0) this.wait = Math.max(0, this.wait - dt)
    if (this.gone > 0 && (this.gone -= dt) <= 0) { this.gone = 0; this.hp = ARMS.shield; events.push('guardUp') }
    if (this.disc) this.fly(dt, t)
    if (this.leap >= 0) this.land(dt, t)
    this.up = h.right && this.usable && p.stunFor <= 0
    if (!this.up) { if (this.gone <= 0 && this.sinceHit > ARMS.mendAfter) this.hp = Math.min(ARMS.shield, this.hp + ARMS.mend * dt); return false }
    if (!this.has('shieldFire')) weapon.override = false
    if (!h.both || this.wait > 0 || !this.trick) return false
    if (this.has('shieldThrow')) this.throw(h.cmd); else this.vault()
    return true
  }

  override guard(amount: number, x: number, z: number): number {
    if (!this.up || !this.inFront(x, z)) return amount
    const { player: p, events } = this.f
    this.sinceHit = 0; this.hp -= amount
    events.push('guard', p.x - Math.sin(this.yaw) * 0.7, p.y + 1.2, p.z - Math.cos(this.yaw) * 0.7)
    // The hit that breaks it still does not get through
    if (this.hp <= 0) { this.hp = 0; this.gone = ARMS.shieldGone; this.up = false; events.push('guardBreak', p.x - Math.sin(this.yaw) * 0.7, p.y + 1.2, p.z - Math.cos(this.yaw) * 0.7) }
    return 0
  }

  // --- Throw ---

  private throw(cmd: Command): void {
    const p = this.f.player, c = Math.cos(cmd.pitch), x = p.x, y = p.y + PLAYER.eye - 0.1, z = p.z, v = ARMS.throwSpeed
    this.disc = { x, y, z, px: x, py: y, pz: z, way: 'out', vx: -Math.sin(cmd.yaw) * c * v, vy: Math.sin(cmd.pitch) * v, vz: -Math.cos(cmd.yaw) * c * v, left: ARMS.throwReach, target: null }
    this.up = false
    this.f.events.push('shieldThrow', x, y, z)
  }
  private touches(foe: Foe, x: number, y: number, z: number): boolean {
    const a = at(foe, x, z)
    return y > foe.y - 0.3 && y < foe.y + tall(foe) + 0.4 && Math.hypot(a.x - x, a.z - z) < wide(foe) + 0.4
  }
  /** The closest machine in sight, or else the closest at all. */
  private next(x: number, y: number, z: number, except: Foe | null): Foe | null {
    let best: Foe | null = null, least = Infinity
    for (const m of this.f.foes) {
      if (!m.alive || m === except) continue
      const a = at(m, x, z), d = Math.hypot(a.x - x, centre(m) - y, a.z - z)
      if (d > ARMS.bounceReach) continue
      const score = d + (this.f.physics.sees(x, y, z, a.x, centre(m), a.z) ? 0 : 100)
      if (score < least) { least = score; best = m }
    }
    return best
  }
  private fly(dt: number, t: Tuning): void {
    const s = this.disc!, { player: p, events } = this.f, v = ARMS.throwSpeed
    s.px = s.x; s.py = s.y; s.pz = s.z
    const cut = (foe: Foe) => { const l = Math.hypot(s.vx, s.vz) || 1; this.f.wound(foe, t.damage * ARMS.throwDamage, s.x, s.y, s.z, -s.vx / l, 0.2, -s.vz / l, s.vx / l, 0.2, s.vz / l, false) }
    const bounce = (off: Foe | null) => { events.push('shieldBounce', s.x, s.y, s.z); s.target = this.next(s.x, s.y, s.z, off); s.way = s.target ? 'seek' : 'back' }
    const towards = (x: number, y: number, z: number, speed: number): number => {
      const dx = x - s.x, dy = y - s.y, dz = z - s.z, d = Math.hypot(dx, dy, dz) || 1, k = Math.min(d, speed * dt) / d
      s.vx = (dx / d) * speed; s.vy = (dy / d) * speed; s.vz = (dz / d) * speed
      s.x += dx * k; s.y += dy * k; s.z += dz * k
      return d
    }
    if (s.way === 'out') {
      const step = v * dt, free = this.f.physics.wallDistance(s.x, s.y, s.z, s.vx / v, s.vy / v, s.vz / v, step + 0.25) - 0.25, go = Math.max(0, Math.min(step, free))
      s.x += (s.vx / v) * go; s.y += (s.vy / v) * go; s.z += (s.vz / v) * go; s.left -= go
      const hit = this.f.foes.find((m) => m.alive && this.touches(m, s.x, s.y, s.z))
      if (hit) { cut(hit); bounce(hit) } else if (go < step - 1e-4 || s.left <= 0) bounce(null)
    } else if (s.way === 'seek') {
      const m = s.target!
      if (!m.alive) { s.target = this.next(s.x, s.y, s.z, null); if (!s.target) s.way = 'back'; return }
      const a = at(m, s.x, s.z)
      // Follows its target, so the bounce always lands
      if (towards(a.x, centre(m), a.z, v) < wide(m) + 0.5) { cut(m); s.way = 'back' }
    } else if (towards(p.x, p.y + 1.2, p.z, v * 1.2) < 1) { this.disc = null; this.wait = ARMS.throwWait; events.push('shieldCatch') }
  }

  // --- Vault ---

  private vault(): void {
    const { player: p, events } = this.f
    p.vx = -Math.sin(this.yaw) * ARMS.vaultSpeed; p.vz = -Math.cos(this.yaw) * ARMS.vaultSpeed; p.vy = ARMS.vaultUp
    p.grounded = false; p.sinceGround = COYOTE; p.jumpBuffer = 0
    this.leap = 0; this.wait = ARMS.vaultWait
    events.push('leap')
  }
  private land(dt: number, t: Tuning): void {
    const { player: p, events } = this.f
    this.leap += dt
    if (p.y < -1) { this.leap = -1; return }
    if (!p.grounded || this.leap < 0.1) return
    this.leap = -1
    events.push('slam', p.x, p.y, p.z, 0.6, 1, 0, ARMS.vaultRadius)
    this.f.blast(p.x, p.y + 0.3, p.z, ARMS.vaultRadius, t.damage * ARMS.vaultDamage)
  }
}

/** A sword, a weapon of its own: 2 takes it out, 1 puts it away. Every cut hits all machines close in front. */
export class SwordArm extends Arm {
  /** In your hands instead of the shotgun. */
  out = false
  /** Seconds until the weapon you changed to is ready. */
  private draw = 0
  private pressed = 0; private asked = 0
  private cooldown = 0
  /** Seconds since the last cut landed. */
  since = 9
  /** Winding up: seconds until the cut lands, and out of how many. */
  private lands = 0; private full = 1
  private want: 0 | 1 | 2 = 0
  /** Dash Cut under way. */
  private dash: { x: number; y: number; z: number; dx: number; dy: number; dz: number; time: number; far: number; done: Set<Foe> } | null = null

  get name(): string | null { return this.out && this.has('swordDash') ? 'Dash Cut' : null }
  override get ready(): number { return 1 - this.wait / ARMS.dashWait }
  override get usable(): boolean { return this.wait <= 0 && !this.dash }
  get dashing(): boolean { return !!this.dash }
  get two(): boolean { return this.has('swordTwo') }
  /** How far a cut is wound up, 0 to 1. */
  get wound(): number { return this.lands > 0 ? 1 - this.lands / this.full : 0 }
  private get blade(): typeof ARMS.one | typeof ARMS.two { return this.two ? ARMS.two : ARMS.one }
  override clear(): void { this.dash = null; this.pressed = this.asked = this.lands = 0 }

  step(dt: number, h: Hands, t: Tuning): boolean {
    const { weapon: w, events, player: p } = this.f
    this.yaw = h.cmd.yaw; this.since += dt
    if (!this.dash) this.wait = Math.max(0, this.wait - dt)
    this.cooldown = Math.max(0, this.cooldown - dt); this.draw = Math.max(0, this.draw - dt)
    if (this.dash) this.glide(dt, h.cmd, t)
    if (h.cmd.slot) this.want = h.cmd.slot
    // A Dash Cut ends first
    if (this.want && !this.dash) {
      const out = this.want === 2
      this.want = 0
      if (out !== this.out) { this.out = out; this.draw = ARMS.draw; this.pressed = this.asked = this.lands = 0; events.push('draw', p.x, p.y + 1.2, p.z, 0, 0, 0, out ? 2 : 1) }
    }
    w.stowed = this.out || this.draw > 0
    if (!this.out) return false
    // A press slightly too early still counts, and holding the button keeps cutting
    this.pressed = h.left ? PRESS_BUFFER : Math.max(0, this.pressed - dt)
    this.asked = h.rightFor === 0 ? PRESS_BUFFER : Math.max(0, this.asked - dt)
    if (p.stunFor > 0) this.lands = 0
    if (this.lands > 0 && (this.lands -= dt) <= 1e-9) { this.lands = 0; this.slice(t) }
    if (this.draw > 0 || this.dash || w.melee) return false
    if (this.asked > 0 && this.wait <= 0 && this.has('swordDash')) this.go()
    else if (this.pressed > 0 && this.cooldown <= 1e-9 && this.lands <= 0) this.swing(t)
    return false
  }

  private swing(t: Tuning): void {
    const { player: p, events, weapon } = this.f
    this.pressed = 0; this.cooldown = 1 / (t.fireRate * this.blade.rate * weapon.fury); this.lands = this.full = this.cooldown * this.blade.windup
    events.push('swing', p.x, p.y + 1.2, p.z, 0, 0, 0, this.full)
  }
  /** The cut lands where you look at that moment. */
  private slice(t: Tuning): void {
    const { player: p, events, physics, weapon } = this.f, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), eye = p.y + PLAYER.eye
    this.since = 0
    events.push('slice', p.x + fx, p.y + 1.2, p.z + fz)
    const struck: Foe[] = []
    for (const m of [...this.f.foes]) {
      if (!m.alive) continue
      const a = at(m, p.x, p.z), dx = a.x - p.x, dz = a.z - p.z, flat = Math.hypot(dx, dz) || 1, apart = Math.max(m.y - p.y - PLAYER.height, p.y - m.y - tall(m))
      if (flat - wide(m) > this.blade.reach || apart > 0.8) continue
      if (flat > wide(m) + 0.7 && (dx * fx + dz * fz) / flat < Math.cos(ARMS.sliceAngle * RAD)) continue
      if (!physics.sees(p.x, eye, p.z, a.x, centre(m), a.z)) continue
      struck.push(m); this.strike(m, t.damage * this.blade.damage, dx / flat, dz / flat)
    }
    if (struck.length && this.has('swordFeed') && weapon.ammo < weapon.size(t)) { weapon.feed(ARMS.feed * struck.length, t); events.push('feed') }
    this.f.attacked?.(struck)
  }

  // --- Dash Cut ---

  private go(): void {
    const { player: p, events } = this.f, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw)
    if (!(p.moves instanceof Blink)) return
    // Through machines, but never through walls
    const to = p.moves.reachable(fx, 0, fz, ARMS.dash)
    this.dash = { x: p.x, y: p.y, z: p.z, dx: to.x - p.x, dy: to.y - p.y, dz: to.z - p.z, time: 0, far: Math.hypot(to.x - p.x, to.z - p.z), done: new Set() }
    this.wait = ARMS.dashWait; this.since = this.asked = this.lands = 0
    events.push('dashCut', p.x, p.y + 1, p.z, fx, 0, fz)
  }
  private glide(dt: number, cmd: Command, t: Tuning): void {
    const d = this.dash!, { player: p } = this.f
    // A Blink takes over
    if (cmd.movement) { this.dash = null; return }
    d.time += dt
    const k = Math.min(1, d.time / ARMS.dashTime), l = d.far || 1
    p.place(d.x + d.dx * k, d.y + d.dy * k + 0.02, d.z + d.dz * k)
    p.vx = p.vy = p.vz = 0
    for (const m of [...this.f.foes]) {
      if (!m.alive || d.done.has(m)) continue
      const a = at(m, p.x, p.z)
      if (Math.hypot(a.x - p.x, a.z - p.z) > wide(m) + 0.9 || p.y > m.y + tall(m) + 0.3 || p.y + PLAYER.height < m.y - 0.3) continue
      d.done.add(m); this.strike(m, t.damage * ARMS.dashDamage, d.dx / l, d.dz / l)
    }
    if (k < 1) return
    p.vx = (d.dx / l) * t.runSpeed; p.vz = (d.dz / l) * t.runSpeed
    this.dash = null
  }
}

/** A second shotgun, with its own magazine. */
export class TwinArm extends Arm {
  readonly twin: Weapon
  /** Shotguns in the air after Throwaway. */
  readonly thrown: (Disc & { vx: number; vy: number; vz: number; left: number })[] = []
  private muteLeft = false; private muteRight = false
  /** A press too short to outlast the wait for the other button. */
  private tapLeft = 0; private tapRight = 0
  private wasLeft = false; private wasRight = false
  private leftFor = 9; private rightFor = 9
  private back = 0
  private loading = [false, false]

  constructor(f: Field, fire: Fire, t: Tuning) { super(f, fire, t); f.weapon.twin = this.twin = new Weapon(t, f.rng) }
  get name(): null { return null }
  override clear(): void { this.thrown.length = 0 }

  step(dt: number, h: Hands, t: Tuning): boolean {
    const { weapon: w, events } = this.f, { twin } = this, tricks = this.has('doubleLong') || this.has('doubleBack')
    this.yaw = h.cmd.yaw
    w.haste *= ARMS.reload; twin.haste = w.haste; twin.fury = w.fury; twin.timed = w.timed
    if (!h.left) this.muteLeft = false
    if (!h.right) this.muteRight = false
    let right = h.right
    if (tricks) {
      const together = h.left && h.right
      // A lone press waits a moment for the other button
      this.tapLeft = together ? 0 : this.wasLeft && !h.left && this.leftFor < ARMS.chord && !this.muteLeft ? PRESS_BUFFER : Math.max(0, this.tapLeft - dt)
      this.tapRight = together ? 0 : this.wasRight && !h.right && this.rightFor < ARMS.chord && !this.muteRight ? PRESS_BUFFER : Math.max(0, this.tapRight - dt)
      if (together) { this.muteLeft = this.muteRight = true }
      w.override = (h.left && h.leftFor >= ARMS.chord && !this.muteLeft) || this.tapLeft > 0
      right = (h.right && h.rightFor >= ARMS.chord && !this.muteRight) || this.tapRight > 0
      // Long enough to outlast a shot that one of them fired just before
      this.back = h.both ? 0.8 : Math.max(0, this.back - dt)
      if (this.has('doubleLong') ? together : this.back > 0) this.blast(h.cmd, t)
    }
    this.wasLeft = h.left; this.wasRight = h.right; this.leftFor = h.leftFor; this.rightFor = h.rightFor
    // One gun at a time, so the other stays ready
    const next = h.cmd.reload ? this.reloads(t) : null
    w.spared = next !== w
    if (twin.step(right, next === twin, t, dt, events, false)) {
      this.tapRight = 0
      this.fire(h.cmd, t, { cone: t.shotgunSpread, right: 0, left: 1 }); w.kick(t)
    }
    if (this.has('doubleToss')) this.toss(h.cmd, dt, t)
    return false
  }
  /** Which gun the reload key is for: one whose Timed Reload can be hit right now, or else the emptier one that is not loading. */
  private reloads(t: Tuning): Weapon | null {
    const { weapon: w } = this.f, { twin } = this
    const due = [w, twin].find((g) => g.timed && g.reloaded >= UTILITY.reloadFrom && g.reloaded <= UTILITY.reloadTo)
    if (due) return due
    const can = [w, twin].filter((g) => g.reloading <= 0 && g.ammo < g.size(t))
    return can.length > 1 && twin.ammo < w.ammo ? twin : can[0] ?? null
  }
  /** The main gun fired: a short press has done its work. */
  spent(): void { this.tapLeft = 0 }

  /** Both guns as one. A gun that is loading sits it out; one that is only between shots is waited for. */
  private blast(cmd: Command, t: Tuning): void {
    const guns = [this.f.weapon, this.twin], able = guns.filter((g) => g.reloading <= 0 && g.ammo > 0), { player: p, weapon: w, events } = this.f
    if (!able.length || !able.every((g) => g.ready)) return
    const gap = 1 / t.fireRate, right = w.take(1, gap, t), left = this.twin.take(1, gap, t), back = this.has('doubleBack')
    this.back = 0
    this.fire(cmd, t, back ? { cone: ARMS.backCone, right, left, back } : { cone: ARMS.longCone, right, left, loss: ARMS.longLoss })
    w.kick(t); if (right + left > 1 && !back) w.kick(t)
    if (!back) return
    const k = (right + left) / 2, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw)
    p.vx += fx * ARMS.backPush * k; p.vz += fz * ARMS.backPush * k
    const speed = Math.hypot(p.vx, p.vz)
    if (speed > ARMS.backMost) { p.vx *= ARMS.backMost / speed; p.vz *= ARMS.backMost / speed }
    // Never over the roof beams
    p.vy = Math.max(p.vy, Math.min(Math.max(p.vy, 0) * 0.4 + ARMS.backUp * k, Math.sqrt(2 * t.gravity * Math.max(0, ARMS.backCeiling - p.y))))
    p.grounded = false; p.sinceGround = COYOTE
    events.push('leap')
  }

  // --- Throwaway ---

  private toss(cmd: Command, dt: number, t: Tuning): void {
    const { player: p, events, physics } = this.f
    ;[this.f.weapon, this.twin].forEach((g, i) => {
      const now = g.reloading > 0
      if (now && !this.loading[i]) {
        const c = Math.cos(cmd.pitch), side = i ? -0.25 : 0.25, x = p.x + Math.cos(cmd.yaw) * side, y = p.y + PLAYER.eye - 0.1, z = p.z - Math.sin(cmd.yaw) * side
        this.thrown.push({ x, y, z, px: x, py: y, pz: z, vx: -Math.sin(cmd.yaw) * c * ARMS.tossSpeed, vy: Math.sin(cmd.pitch) * ARMS.tossSpeed + ARMS.tossUp, vz: -Math.cos(cmd.yaw) * c * ARMS.tossSpeed, left: ARMS.tossTime })
        events.push('toss', x, y, z)
      }
      this.loading[i] = now
    })
    for (const g of [...this.thrown]) {
      g.px = g.x; g.py = g.y; g.pz = g.z; g.left -= dt; g.vy -= ARMS.tossGravity * dt
      const v = Math.hypot(g.vx, g.vy, g.vz) || 1, step = v * dt, free = physics.wallDistance(g.x, g.y, g.z, g.vx / v, g.vy / v, g.vz / v, step + 0.15) - 0.15, go = Math.max(0, Math.min(step, free))
      g.x += (g.vx / v) * go; g.y += (g.vy / v) * go; g.z += (g.vz / v) * go
      const hit = this.f.foes.some((m) => { const a = at(m, g.x, g.z); return m.alive && g.y > m.y - 0.2 && g.y < m.y + tall(m) + 0.3 && Math.hypot(a.x - g.x, a.z - g.z) < wide(m) + 0.3 })
      if (!hit && go >= step - 1e-4 && g.left > 0) continue
      this.thrown.splice(this.thrown.indexOf(g), 1)
      events.push('explode', g.x, g.y, g.z, 0, 1, 0, ARMS.tossRadius)
      this.f.blast(g.x, g.y, g.z, ARMS.tossRadius, t.damage * ARMS.tossDamage)
    }
  }
}
