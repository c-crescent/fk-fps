import { RANGE } from '../content/range'
import type { Tuning } from '../content/tuning'
import type { Command } from './command'
import { EventQueue } from './events'
import { DT, Physics } from './physics'
import { Player, PLAYER } from './player'
import { Rng } from './rng'
import { Target } from './targets'
import { Weapon } from './weapon'

export interface WorldOptions { seed: number; bots?: number; endlessAmmo?: boolean }

/** The whole game state. Knows nothing about graphics, sound or the browser. */
export class World {
  readonly events = new EventQueue()
  readonly physics: Physics
  readonly player: Player
  readonly weapon: Weapon
  readonly targets: Target[] = []
  readonly stats = { shots: 0, hits: 0, weakHits: 0, kills: 0 }
  tick = 0
  private readonly rng: Rng
  private readonly byCollider = new Map<number, { target: Target; weak: boolean }>()

  constructor(public tuning: Tuning, private options: WorldOptions) {
    this.rng = new Rng(options.seed)
    this.physics = new Physics(RANGE.boxes)
    this.player = new Player(this.physics, RANGE.spawn)
    this.weapon = new Weapon(tuning, this.rng)
    for (const spec of RANGE.targets) this.addTarget(new Target(this.physics, this.rng, spec, 0, 0))
    for (let i = 0; i < (options.bots ?? 0); i++) {
      this.addTarget(new Target(this.physics, this.rng, null, -11 + (i % 10) * 2.4, 5 + Math.floor(i / 10) * 3.1))
    }
    this.physics.step()
  }

  private addTarget(t: Target): void {
    this.targets.push(t)
    this.byCollider.set(t.torso.handle, { target: t, weak: false })
    this.byCollider.set(t.head.handle, { target: t, weak: true })
  }

  step(cmd: Command): void {
    const { player, weapon, tuning } = this
    this.tick++
    player.step(cmd, tuning, DT, this.events)
    if (player.y < -20) player.teleport(...RANGE.spawn)
    for (const t of this.targets) {
      if (t.step(DT, player.x, player.z)) this.events.push('respawn', t.x, t.y + 1, t.z)
    }
    this.physics.step()
    if (weapon.step(cmd.fire, cmd.reload, tuning, DT, this.events, !!this.options.endlessAmmo)) this.shoot(cmd)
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
    if (t.damage(amount)) {
      this.stats.kills++
      events.push('kill', t.x, t.y + 0.9, t.z, dx, dy, dz, 0, struck.weak)
    }
  }

  /** Fingerprint of the state; two replays of the same run must match. */
  hash(): string {
    let h = 2166136261
    const add = (n: number) => { h = Math.imul(h ^ Math.round(n * 1e4), 16777619) >>> 0 }
    const p = this.player
    for (const n of [p.x, p.y, p.z, p.vx, p.vy, p.vz, this.weapon.ammo, this.stats.hits, this.stats.kills]) add(n)
    for (const t of this.targets) { add(t.x); add(t.y); add(t.z); add(t.hp) }
    return h.toString(16)
  }

  dispose(): void { this.physics.dispose() }
}
