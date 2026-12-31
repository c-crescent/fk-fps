import type { Tuning } from '../content/tuning'
import { RIFLE } from '../content/upgrades'
import type { Command } from './command'
import { PLAYER } from './player'
import type { Field, Foe } from './rifle'

/** A machine you are locked on to. `open` tells whether you can see it; `n` is how many missiles are meant for it. */
export interface Mark { foe: Foe; open: boolean; n: number }
export interface Missile { on: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; dx: number; dy: number; dz: number; speed: number; life: number; to: Mark | null }

/** How far each missile leaves to the side, so that they fan out before they turn in. */
const FAN = [-0.5, 0.35, -0.15, 0.5, -0.35, 0.15]
/** This close to its machine a missile counts as a hit, even between two of its parts. */
const TOUCH = 0.5

/** Missile Volley: hold the right mouse button and sweep to mark machines, release to send a homing missile for every mark. */
export class Volley {
  readonly missiles: Missile[] = Array.from({ length: RIFLE.volleyMarks }, () => ({ on: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, dx: 0, dy: 0, dz: 0, speed: 0, life: 0, to: null }))
  /** The button is held and machines are being marked. */
  aiming = false
  /** Released, and not all missiles have landed yet. */
  out = false
  private queue: Mark[] = []
  private gap = 0
  private again = 0
  private sent = 0
  private tick = 0
  private stunned = false

  constructor(private f: Field, private marks: Mark[]) {}

  /** Marks set, or missiles that have not landed yet. */
  get count(): number { return this.out ? this.queue.length + this.missiles.filter((m) => m.on).length : this.marks.reduce((n, m) => n + m.n, 0) }

  /** Nothing follows you into the next room. A volley that was out still has to recharge. */
  clear(): void { this.queue.length = this.marks.length = 0; for (const m of this.missiles) { m.on = false; m.to = null } }
  /** Its marks go at once: the same body may come back as a new machine. Missiles on their way to it fly straight on. */
  forget(foe: Foe): void {
    for (const m of this.missiles) if (m.to?.foe === foe) m.to = null
    this.queue = this.queue.filter((m) => m.foe !== foe)
    const i = this.marks.findIndex((m) => m.foe === foe)
    if (i >= 0) this.marks.splice(i, 1)
  }

  /** True in the step in which a volley is completely over. */
  step(dt: number, cmd: Command, t: Tuning, ready: boolean): boolean {
    for (const m of [...this.marks]) if (!m.foe.alive) this.forget(m.foe)
    this.tick++; this.gap -= dt; this.again -= dt
    if (this.out) {
      for (const m of this.missiles) if (m.on) this.fly(m, dt, t)
      if (this.queue.length && this.gap <= 0) { this.launch(this.queue.shift()!, cmd); this.gap = RIFLE.volleyStagger }
      if (this.queue.length || this.missiles.some((m) => m.on)) return false
      this.out = false; this.marks.length = 0
      return true
    }
    // A stun hides the button from us, which must not count as letting go
    const stunned = this.stunned || this.f.player.stunFor > 0
    this.stunned = this.f.player.stunFor > 0
    if (stunned || !ready) return false
    if (cmd.altHeld || cmd.alt) {
      if (!this.aiming) { this.aiming = true; this.gap = 0 }
      this.mark(cmd, t)
    } else if (this.aiming) {
      this.aiming = false
      // One for every machine first, then the second ones
      for (let k = 0; k < RIFLE.volleyMarks; k++) for (const m of this.marks) if (m.n > k) this.queue.push(m)
      this.out = this.queue.length > 0; this.sent = 0; this.gap = 0
    }
    return false
  }

  /** The part of a machine that is closest to a point. */
  private at(foe: Foe, x: number, z: number): { x: number; y: number; z: number } {
    if (!('kind' in foe)) return { x: foe.x, y: foe.y + 0.9, z: foe.z }
    const part = foe.nearest(x, z)
    return { x: part.x, y: foe.centerY, z: part.z }
  }

  private mark(cmd: Command, t: Tuning): void {
    const { player: p, physics, events } = this.f, ox = p.x, oy = p.y + PLAYER.eye, oz = p.z, cp = Math.cos(cmd.pitch)
    const dx = -Math.sin(cmd.yaw) * cp, dy = Math.sin(cmd.pitch), dz = -Math.cos(cmd.yaw) * cp
    if (this.tick % 6 === 0) for (const m of this.marks) { const a = this.at(m.foe, ox, oz); m.open = physics.sees(ox, oy, oz, a.x, a.y, a.z) }
    if (this.gap > 0 || this.count >= RIFLE.volleyMarks) return
    // Never more missiles than it takes to destroy a machine
    const room = (foe: Foe) => (this.marks.find((m) => m.foe === foe)?.n ?? 0) < Math.ceil(foe.hp / (t.damage * RIFLE.volleyDamage) - 1e-6)
    const hit = physics.castPast(ox, oy, oz, dx, dy, dz, RIFLE.lockReach), on = hit && this.f.struckBy(hit.collider.handle)?.target
    let best: Foe | null = on && on.alive && room(on) ? on : null
    if (!best) {
      let most = Math.cos((RIFLE.volleyAngle * Math.PI) / 180)
      for (const foe of this.f.foes) {
        if (!foe.alive || !room(foe)) continue
        const a = this.at(foe, ox, oz), x = a.x - ox, y = a.y - oy, z = a.z - oz, l = Math.hypot(x, y, z) || 1, c = (x * dx + y * dy + z * dz) / l
        if (l <= RIFLE.lockReach && c > most && physics.sees(ox, oy, oz, a.x, a.y, a.z)) { most = c; best = foe }
      }
    }
    if (!best) return
    const old = this.marks.find((m) => m.foe === best)
    // Sweeping over a crowd is quick; piling marks on one machine takes longer
    if (old && this.again > 0) return
    if (old) old.n++; else this.marks.push({ foe: best, open: true, n: 1 })
    this.gap = RIFLE.volleyNext; this.again = RIFLE.volleyAgain
    const a = this.at(best, ox, oz)
    events.push('mark', a.x, a.y, a.z, 0, 0, 0, this.count)
  }

  private launch(to: Mark, cmd: Command): void {
    const m = this.missiles.find((i) => !i.on)
    if (!m) return
    const { player: p, events } = this.f, rx = Math.cos(cmd.yaw), rz = -Math.sin(cmd.yaw)
    // From the left shoulder, which is still inside your own body and so never in a wall
    m.x = m.px = p.x - rx * 0.3; m.y = m.py = p.y + PLAYER.eye + 0.1; m.z = m.pz = p.z - rz * 0.3
    const a = this.at(to.foe, m.x, m.z), x = a.x - m.x, y = a.y - m.y, z = a.z - m.z, d = Math.hypot(x, y, z) || 1
    const wide = Math.min(1, d / 12), side = FAN[this.sent++ % FAN.length]! * wide, sx = -z / (Math.hypot(x, z) || 1), sz = x / (Math.hypot(x, z) || 1)
    this.turn(m, x / d + sx * side, y / d + 0.35 * wide, z / d + sz * side)
    m.on = true; m.to = to; m.speed = RIFLE.volleySpeed; m.life = RIFLE.volleyLife
    events.push('missile', m.x, m.y, m.z)
  }
  private turn(m: Missile, x: number, y: number, z: number): void { const l = Math.hypot(x, y, z) || 1; m.dx = x / l; m.dy = y / l; m.dz = z / l }

  private fly(m: Missile, dt: number, t: Tuning): void {
    const { physics } = this.f
    m.px = m.x; m.py = m.y; m.pz = m.z
    m.life -= dt; m.speed = Math.min(RIFLE.volleyMost, m.speed + RIFLE.volleyPush * dt)
    let near: Foe | null = null
    if (m.to) {
      const a = this.at(m.to.foe, m.x, m.z), x = a.x - m.x, y = a.y - m.y, z = a.z - m.z, d = Math.hypot(x, y, z) || 1
      if (d < TOUCH) near = m.to.foe
      // Turns harder the closer it gets, or it would circle its machine
      const angle = Math.acos(Math.max(-1, Math.min(1, (x * m.dx + y * m.dy + z * m.dz) / d))), most = Math.max(RIFLE.volleyTurn, (4 * m.speed) / d) * dt, k = angle > most ? most / angle : 1
      this.turn(m, m.dx + (x / d - m.dx) * k, m.dy + (y / d - m.dy) * k, m.dz + (z / d - m.dz) * k)
    }
    const go = m.speed * dt, hit = near ? null : physics.castPast(m.x, m.y, m.z, m.dx, m.dy, m.dz, go), far = near ? 0 : hit ? hit.timeOfImpact : go
    m.x += m.dx * far; m.y += m.dy * far; m.z += m.dz * far
    if (!near && !hit) { if (m.life <= 0) this.end(m); return }
    const foe = near ?? this.f.struckBy(hit!.collider.handle)?.target
    this.end(m)
    this.f.events.push('missileHit', m.x, m.y, m.z, -m.dx, -m.dy, -m.dz, 0.9)
    if (foe) this.f.wound(foe, t.damage * RIFLE.volleyDamage, m.x, m.y, m.z, -m.dx, -m.dy, -m.dz, m.dx, m.dy, m.dz, false)
  }
  private end(m: Missile): void {
    m.on = false
    if (m.to && --m.to.n <= 0) { const i = this.marks.indexOf(m.to); if (i >= 0) this.marks.splice(i, 1) }
    m.to = null
  }
}
