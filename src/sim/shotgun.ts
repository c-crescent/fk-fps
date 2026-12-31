import { ARMS, SHOTGUN } from '../content/reaver'
import type { Tuning } from '../content/tuning'
import { ShieldArm, SwordArm, TwinArm, type Arm, type Volley } from './arms'
import type { Build } from './build'
import type { Command } from './command'
import { PLAYER } from './player'
import { Rifle, type Foe, type Hit } from './rifle'

const RAD = Math.PI / 180
interface Way { dx: number; dy: number; dz: number }

/** Reaver's shotgun. Every pull sends a fixed pattern of pellets. What the left hand holds, its upgrade tree, is in arms.ts. */
export class Shotgun extends Rifle {
  arm: Arm | null = null
  private left = false; private right = false
  /** Seconds since each button went down. */
  private leftFor = 9; private rightFor = 9
  /** After a press of both, the left button fires nothing for this long, so a click does not also cost a shell. */
  private mute = 0

  override configure(build: Build, t: Tuning): void {
    const was = this.nodes
    this.nodes = new Set(build.path('weapon'))
    if (was.size === this.nodes.size && [...was].every((n) => this.nodes.has(n))) return
    const n = this.nodes, kind = n.has('shield') ? ShieldArm : n.has('sword') ? SwordArm : n.has('double') ? TwinArm : null
    if (!kind) return
    if (!(this.arm instanceof kind)) this.arm = new kind(this.f, this.volley, t)
    this.arm.nodes = n
  }
  override clear(): void { super.clear(); this.arm?.clear() }
  override get altName(): string | null { return this.arm?.name ?? null }
  override get altReady(): number { return this.arm?.ready ?? 0 }
  override get altUsable(): boolean { return this.arm?.usable ?? false }
  override guard(amount: number, x: number, z: number): number { return this.arm?.guard(amount, x, z) ?? amount }

  override step(dt: number, cmd: Command, t: Tuning): void {
    const { weapon: w, reap } = this.f, left = cmd.fire, right = cmd.alt || cmd.altHeld
    this.leftFor = left && !this.left ? 0 : this.leftFor + dt; this.rightFor = right && !this.right ? 0 : this.rightFor + dt
    // Left while holding right, or both at once. Holding fire and then raising the shield is not a press of both
    const both = left && right && (this.leftFor === 0 || (this.rightFor === 0 && this.leftFor < ARMS.together))
    this.left = left; this.right = right
    w.fury = w.haste = 1; w.override = null
    if (reap) { w.fury += reap.rush; w.haste /= 1 + reap.rush }
    this.mute = left ? Math.max(0, this.mute - dt) : 0
    if (!this.arm) return
    if (this.arm.step(dt, { cmd, left, right, both, leftFor: this.leftFor, rightFor: this.rightFor }, t)) this.mute = ARMS.mute
    if (this.mute > 0 && w.override === null) w.override = false
  }

  override fire(cmd: Command, t: Tuning): void {
    this.volley(cmd, t, { cone: t.shotgunSpread, right: 1, left: 0 })
    this.f.weapon.kick(t)
    if (this.arm instanceof TwinArm) this.arm.spent()
  }

  /** The reticle with recoil, moved by two angles in radians. */
  private way(yaw: number, pitch: number, u: number, v: number): Way {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), a = Math.tan(u), b = Math.tan(v)
    const dx = -sy * cp + cy * a + sy * sp * b, dy = sp + cp * b, dz = -cy * cp - sy * a + cy * sp * b, l = Math.hypot(dx, dy, dz)
    return { dx: dx / l, dy: dy / l, dz: dz / l }
  }

  /** One pattern from each gun that fires. Each only turns by chance. All pellets are traced before any does damage, so none is lost on a machine the others destroy. */
  private readonly volley = (cmd: Command, t: Tuning, v: Volley): void => {
    const { player: p, events, stats, rng, weapon } = this.f, oy = p.y + PLAYER.eye, struck = new Map<Foe, { amount: number; weak: boolean; h: Hit; way: Way }>()
    const cone = v.cone * RAD, yaw = cmd.yaw + weapon.punchYaw + (v.back ? Math.PI : 0), pitch = v.back ? -0.12 : cmd.pitch + weapon.punchPitch
    stats.shots++
    const send = (u: number, w: number, second: boolean) => {
      const way = this.way(yaw, pitch, u, w), h = this.trace(p.x, oy, p.z, way.dx, way.dy, way.dz)
      events.push('shot', h.x, h.y, h.z, way.dx, way.dy, way.dz, h.d, second)
      if (!h.foe) { if (h.solid) events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz); return }
      const amount = t.damage * (1 - (1 - this.reach(h.d, t)) * (v.loss ?? 1)) * (h.weak ? t.weakPointMultiplier : 1), s = struck.get(h.foe)
      if (!s) { struck.set(h.foe, { amount, weak: h.weak, h, way }); return }
      s.amount += amount
      if (h.weak && !s.weak) { s.weak = true; s.h = h; s.way = way }
    }
    for (let k = 0; k < v.right + v.left; k++) {
      const turn = rng.next() * Math.PI * 2, second = k >= v.right
      send(0, 0, second)
      for (let i = 0; i < SHOTGUN.inner; i++) { const a = turn + (i / SHOTGUN.inner) * Math.PI * 2; send(Math.cos(a) * cone * SHOTGUN.innerAt, Math.sin(a) * cone * SHOTGUN.innerAt, second) }
      for (let i = 0; i < SHOTGUN.outer; i++) { const a = turn + ((i + 0.5) / SHOTGUN.outer) * Math.PI * 2; send(Math.cos(a) * cone, Math.sin(a) * cone, second) }
    }
    if (!struck.size) { this.f.attacked?.([]); return }
    stats.hits++; this.arm?.gunHit()
    if ([...struck.values()].some((s) => s.weak)) stats.weakHits++
    for (const [foe, s] of struck) if (foe.alive) this.f.wound(foe, s.amount, s.h.x, s.h.y, s.h.z, s.h.nx, s.h.ny, s.h.nz, s.way.dx, s.way.dy, s.way.dz, s.weak)
    this.f.attacked?.(struck.keys())
  }
}
