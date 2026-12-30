import { RANGE } from '../content/range'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import { EventQueue } from './events'
import { Fight } from './fight'
import { DT, Physics } from './physics'
import { Player, PLAYER } from './player'
import { Rng } from './rng'
import type { Machine } from './machine'
import { Grenade } from './special'
import { Target } from './targets'
import { Weapon } from './weapon'

export interface WorldOptions { seed: number; bots?: number; fight?: boolean; endlessAmmo?: boolean }

/** The whole game state. Knows nothing about graphics, sound or the browser. */
export class World {
  readonly events = new EventQueue()
  readonly physics: Physics
  readonly player: Player
  readonly weapon: Weapon
  readonly targets: Target[] = []
  readonly stats = { shots: 0, hits: 0, weakHits: 0, kills: 0, melee: 0 }
  /** Present in fights, null on the practice range. */
  readonly fight: Fight | null = null
  /** The kit's third slot. */
  readonly special: Grenade
  /** Seconds since the player died, or -1 while alive. */
  deadFor = -1
  meleeCooldown = 0
  tick = 0
  private readonly rng: Rng
  private readonly byCollider = new Map<number, { target: Target | Machine; weak: boolean }>()

  constructor(public tuning: Tuning, private options: WorldOptions) {
    this.rng = new Rng(options.seed)
    this.physics = new Physics(RANGE.boxes)
    this.player = new Player(this.physics, tuning, RANGE.spawn)
    this.weapon = new Weapon(tuning, this.rng)
    if (options.fight) {
      this.fight = new Fight(this.physics, this.rng, tuning, this.player, this.events, this.hurt)
      for (const s of this.fight.machines) this.register(s)
    } else for (const spec of RANGE.targets) this.addTarget(new Target(this.physics, this.rng, spec, 0, 0))
    for (let i = 0; i < (options.bots ?? 0); i++) {
      this.addTarget(new Target(this.physics, this.rng, null, -11 + (i % 10) * 2.4, 5 + Math.floor(i / 10) * 3.1))
    }
    this.special = new Grenade(this.physics, (c) => { const m = this.byCollider.get(c)?.target; return m && 'kind' in m ? m : null })
    this.special.machines = this.fight?.machines ?? []
    this.physics.step()
  }

  private addTarget(t: Target): void {
    this.targets.push(t)
    this.register(t)
  }
  private register(t: Target | Machine): void {
    this.byCollider.set(t.torso.handle, { target: t, weak: false })
    this.byCollider.set(t.head.handle, { target: t, weak: true })
    if ('kind' in t && t.hull) this.byCollider.set(t.hull.handle, { target: t, weak: false })
  }

  step(cmd: Command): void {
    const { player, weapon, tuning } = this
    this.tick++
    if (this.deadFor >= 0) {
      this.deadFor += DT
      player.px = player.x; player.py = player.y; player.pz = player.z; player.prevStepOffset = player.stepOffset
      weapon.step(false, false, tuning, DT, this.events, true)
      return
    }
    player.step(cmd, tuning, DT, this.events)
    if (player.y < -20) player.teleport(...RANGE.spawn)
    for (const t of this.targets) {
      if (t.step(DT, player.x, player.z)) this.events.push('respawn', t.x, t.y + 1, t.z)
    }
    this.fight?.step(this.tick)
    this.physics.step()
    this.special.step(DT, cmd, player, tuning, this.events, this.blast)
    this.meleeCooldown = Math.max(0, this.meleeCooldown - DT)
    if (cmd.melee && this.meleeCooldown <= 0) this.melee(cmd)
    // The strike takes the gun off target for a moment; reloading carries on
    const striking = this.meleeCooldown > tuning.meleeCooldown - 0.2
    if (weapon.step(cmd.fire && !striking, cmd.reload, tuning, DT, this.events, !!this.options.endlessAmmo)) this.shoot(cmd)
  }

  private readonly hurt = (amount: number, x: number, z: number): void => {
    const p = this.player
    if (this.deadFor >= 0) return
    p.hp = Math.max(0, p.hp - amount)
    this.events.push('hurt', x, p.y + 1, z, 0, 0, 0, amount)
    if (p.hp <= 0) { this.deadFor = 0; this.events.push('death', p.x, p.y, p.z) }
  }

  /** Explosion: full damage at the centre, half at the edge, stopped by walls. */
  private readonly blast = (x: number, y: number, z: number, radius: number, damage: number): void => {
    for (const m of this.fight?.machines ?? this.targets) {
      if (!m.alive) continue
      const cy = 'kind' in m ? m.centerY : m.y + 0.9, dx = m.x - x, dz = m.z - z, wide = 'kind' in m ? m.shape.radius : 0.4
      const d = Math.max(0, Math.hypot(dx, cy - y, dz) + 0.4 - wide)
      if (d > radius + 0.4 || !this.physics.sees(x, y + 0.15, z, m.x, cy, m.z)) continue
      if (m.damage(damage * (1 - 0.5 * Math.min(1, d / radius)))) this.killed(m, dx / (d || 1), 0.4, dz / (d || 1), false)
    }
  }

  private killed(m: Target | Machine, nx: number, ny: number, nz: number, weak: boolean): void {
    this.events.push('kill', m.x, 'kind' in m ? m.centerY : m.y + 0.9, m.z, nx, ny, nz, 'kind' in m ? { scrapper: 0, gunner: 1, stomper: 2, ram: 3, mortar: 4 }[m.kind] : 0, weak)
    this.reward()
  }

  private reward(): void {
    this.stats.kills++
    const p = this.player, before = p.hp
    if (!this.fight) return
    p.hp = Math.min(this.tuning.health, p.hp + this.tuning.healPerKill)
    if (p.hp > before) this.events.push('heal', 0, 0, 0, 0, 0, 0, p.hp - before)
  }

  /** Hits the closest enemy in front of you. Generous sideways, blocked by walls. */
  private melee(cmd: Command): void {
    const { player: p, tuning: t, events } = this
    this.meleeCooldown = t.meleeCooldown
    events.push('melee')
    const fx = -Math.sin(cmd.yaw), fz = -Math.cos(cmd.yaw), eye = p.y + PLAYER.eye
    let best: Target | Machine | null = null, bestD = t.meleeReach
    for (const e of this.fight?.machines ?? this.targets) {
      if (!e.alive || Math.abs(e.y - p.y) > 1.8) continue
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz)
      if (d >= bestD || (d > 0.8 && (dx * fx + dz * fz) / d < 0.5)) continue
      const ty = e.y + 0.7 - eye, l = Math.hypot(dx, ty, dz)
      const hit = this.physics.castRay(p.x, eye, p.z, dx / l, ty / l, dz / l, l, p.colliderRef)
      if (hit && !this.byCollider.has(hit.collider.handle)) continue
      best = e; bestD = d
    }
    if (!best) return
    this.stats.melee++
    events.push('meleeHit', best.x, best.y + 0.7, best.z, fx, 0.3, fz)
    if (best.damage(t.meleeDamage)) this.killed(best, fx, 0, fz, false)
  }

  private shoot(cmd: Command): void {
    const { player: p, weapon, tuning, events, rng } = this
    const pitch = cmd.pitch + weapon.punchPitch, yaw = cmd.yaw + weapon.punchYaw
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw)
    // Random point in the spread cone, using the camera's right and up vectors
    const r = Math.tan((weapon.spreadDegrees(tuning) * Math.PI) / 180) * Math.sqrt(rng.next())
    const a = rng.next() * Math.PI * 2
    const u = Math.cos(a) * r, v = Math.sin(a) * r
    let dx = -sy * cp + cy * u + sy * sp * v
    let dy = sp + cp * v
    let dz = -cy * cp - sy * u + cy * sp * v
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l

    const ox = p.x, oy = p.y + PLAYER.eye, oz = p.z, max = 120
    const hit = this.physics.castRay(ox, oy, oz, dx, dy, dz, max, p.colliderRef)
    const d = hit ? hit.timeOfImpact : max
    const x = ox + dx * d, y = oy + dy * d, z = oz + dz * d
    this.stats.shots++
    events.push('shot', x, y, z, dx, dy, dz, d)
    weapon.kick(tuning)
    if (!hit) return

    const n = hit.normal, struck = this.byCollider.get(hit.collider.handle)
    if (!struck) { events.push('hitWall', x, y, z, n.x, n.y, n.z); return }
    this.stats.hits++
    if (struck.weak) this.stats.weakHits++
    const amount = tuning.damage * (struck.weak ? tuning.weakPointMultiplier : 1)
    const t = struck.target
    events.push('hitTarget', x, y, z, n.x, n.y, n.z, amount, struck.weak)
    if (t.damage(amount)) this.killed(t, dx, dy, dz, struck.weak)
  }

  /** Fingerprint of the state; two replays of the same run must match. */
  hash(): string {
    let h = 2166136261
    const add = (n: number) => { h = Math.imul(h ^ Math.round(n * 1e4), 16777619) >>> 0 }
    const p = this.player
    for (const n of [p.x, p.y, p.z, p.vx, p.vy, p.vz, this.weapon.ammo, this.stats.hits, this.stats.kills, p.hp]) add(n)
    for (const s of this.fight?.machines ?? []) { add(s.x); add(s.y); add(s.z); add(s.hp) }
    for (const t of this.targets) { add(t.x); add(t.y); add(t.z); add(t.hp) }
    return h.toString(16)
  }

  dispose(): void { this.physics.dispose() }
}
