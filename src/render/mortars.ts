import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CANNON, type Mortar } from '../sim/mortar'
import type { Shell } from '../sim/shells'
import { DT } from '../sim/physics'
import { SHOT_COLOR } from './gunners'
import { FxPool } from './fx'
import { back, box, CrowdView, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const MORTAR_COLOR = 0xc98a0c
const BODY = new THREE.Color(MORTAR_COLOR)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g
const SMOKE = new THREE.Color(0x8a949c), DUST = new THREE.Color(0x9aa3a8), ACCENT = new THREE.Color(0x5b6670)

/** Squat and ochre: a round tub on four splayed legs, and a big pale cannon for a head, always aimed at the sky. */
export class MortarView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly cannon = new THREE.Object3D()
  private readonly rammer = new THREE.Object3D()
  private readonly legs: { joint: THREE.Object3D; phase: number }[] = []
  private readonly tub: THREE.InstancedMesh
  private readonly barrel: THREE.InstancedMesh
  private readonly bands: THREE.InstancedMesh
  private readonly ram: THREE.InstancedMesh
  private readonly accent: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  /** Per-mortar recoil spring and the kick seen last frame (a rise means a shell just left). */
  private readonly rec: Float32Array
  private readonly recVel: Float32Array
  private readonly prevKick: Float32Array
  private clock = 0

  constructor(count: number) {
    super(count, 1.35)
    this.rig.add(this.body)
    this.rig.add(this.cannon)
    this.cannon.rotation.x = CANNON.tilt
    this.tub = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.8, 1.08, 0.5, 10).translate(0, 0.2, 0), new THREE.CylinderGeometry(1.08, 0.7, 0.45, 10).translate(0, -0.27, 0),
    ])!, flat(), this.body)
    // Steel-blue collar, ammo racks and the rear vent: a second colour so the tub is not one flat ochre mass
    this.accent = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.84, 0.97, 0.15, 10).translate(0, 0.1, 0),
      box(0.24, 0.32, 0.2, -0.58, 0.5, 0.4), box(0.24, 0.32, 0.2, 0.58, 0.5, 0.4),
      box(0.42, 0.34, 0.2, 0, 0.42, -0.8),
    ])!, flat(), this.body)
    // Turntable and the two arms that hold the cannon
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.58, 0.66, 0.3, 10).translate(0, 0.46, 0), box(0.16, 0.72, 0.34, -0.5, 0.8, 0.05), box(0.16, 0.72, 0.34, 0.5, 0.8, 0.05)].map(plain))!, flat(0x34383c), this.body)
    const h = CANNON.half
    this.barrel = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.33, 0.4, 2 * h - 0.2, 10).translate(0, -0.05, 0), new THREE.CylinderGeometry(0.42, 0.42, 0.2, 10).translate(0, h - 0.08, 0),
    ])!, flat(), this.cannon)
    // Black bore, so it reads as a cannon from every side; the bands take the charge glow, never the pale barrel
    this.add(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 10).translate(0, h + 0.02, 0), flat(0x1c2022), this.cannon)
    this.bands = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.4, 0.41, 0.1, 10).translate(0, -0.12, 0),
      new THREE.CylinderGeometry(0.3, 0.42, 0.18, 10).rotateX(Math.PI).translate(0, -h, 0),
    ])!, flat(), this.cannon)
    // Breech rammer under the barrel: pumps while loading, jumps on every shot
    this.rammer.position.set(0, -h - 0.02, 0)
    this.cannon.add(this.rammer)
    this.ram = this.add(box(0.26, 0.22, 0.26, 0, 0, 0), flat(), this.rammer)
    for (let i = 0; i < 4; i++) {
      const joint = new THREE.Object3D(); joint.rotation.y = Math.PI / 4 + (i * Math.PI) / 2
      this.rig.add(joint); this.legs.push({ joint, phase: i % 2 ? Math.PI : 0 })
      this.add(mergeGeometries([box(0.24, 0.2, 0.75, 0, 0.95, 0.95), box(0.22, 0.85, 0.22, 0, 0.5, 1.25), box(0.42, 0.14, 0.46, 0, 0.07, 1.28)])!, flat(0x34383c), joint)
    }
    for (let i = 0; i < count; i++) { this.tub.setColorAt(i, BODY); this.barrel.setColorAt(i, HEAD); this.bands.setColorAt(i, new THREE.Color(0x2b3034)); this.ram.setColorAt(i, new THREE.Color(0x2b3034)); this.accent.setColorAt(i, ACCENT) }
    this.rec = new Float32Array(count); this.recVel = new Float32Array(count); this.prevKick = new Float32Array(count)
    this.fx = new FxPool(Math.max(24, count * 10), new THREE.OctahedronGeometry(1, 0), 0.6)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Mortar[], windup: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    for (const m of all) {
      if (!m.alive) continue
      const i = m.index, rig = this.rig, idle = Math.sin(this.clock * 1.6 + i * 2.2)
      let grow = 1, heat = 0, squat = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.5); grow = back(k) }
      else if (m.state === 'load') { const k = Math.min(1, m.time / windup); heat = 0.3 + 0.7 * k; squat = 0.14 * (1 - (1 - k) ** 2) }
      else if (m.state === 'fire') { heat = 1; squat = 0.12 }
      // A new kick rises sharply: impulse the spring instead of following the kick linearly
      const kicked = m.kick - this.prevKick[i]!
      this.prevKick[i] = m.kick
      if (kicked > 0.3) this.recVel[i]! += 16 * kicked
      const x0 = this.rec[i]!, v0 = this.recVel[i]!
      const v = v0 + (-90 * x0 - 13 * v0) * dt
      this.rec[i] = x0 + v * dt; this.recVel[i] = v
      const rec = this.rec[i]!
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 3, walking = m.state === 'walk' ? 1 : 0
      const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
      rig.position.set(x, y, z)
      rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + m.flash * 0.02))
      const roll = Math.sin(step) * 0.06 * walking
      this.body.position.set(0, 1.15 - squat - rec * 0.1 + Math.sin(step * 2) * 0.03 * walking + idle * 0.02, 0)
      this.body.rotation.z = roll
      this.body.rotation.x = rec * 0.04 + idle * 0.01
      this.body.rotation.y = m.flash * 0.1 * (i % 2 ? 1 : -1)
      // The cannon stays exactly where its hitbox is, apart from recoil and a lagging sway
      const recoilBack = m.kick * 0.28 + rec * 0.16
      this.cannon.position.set(0, CANNON.y - Math.cos(CANNON.tilt) * recoilBack, CANNON.z - Math.sin(CANNON.tilt) * recoilBack)
      this.cannon.rotation.z = -roll * 1.4
      this.cannon.rotation.x = CANNON.tilt - rec * 0.06
      this.cannon.scale.set(1 + heat * 0.03, 1, 1 + heat * 0.03)
      // Rammer pumps while loading, kicks on the shot
      const pump = m.state === 'load' ? Math.abs(Math.sin(m.time * 14)) * 0.16 : 0
      this.rammer.position.y = -CANNON.half - 0.02 - pump - rec * 0.14
      this.rammer.rotation.y = 0
      this.legs.forEach((leg) => {
        const lift = Math.max(0, Math.sin(step + leg.phase)) * 0.16 * walking
        leg.joint.position.y = lift
        leg.joint.rotation.x = 0
      })
      this.place(n)
      hitTint(this.color, BODY, m.flash, m.ripe, this.clock); this.tub.setColorAt(n, this.color)
      this.barrel.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, m.flash * 0.55))
      this.bands.setColorAt(n, this.color.setHex(0x2b3034).lerp(HOT, heat))
      this.ram.setColorAt(n, this.color.setHex(0x2b3034).lerp(HOT, heat * 0.8))
      this.accent.setColorAt(n, this.color.copy(ACCENT).lerp(WHITE, m.flash * 0.55))
      n++
      // Muzzle smoke and dust when a shell leaves
      if (kicked > 0.3) {
        const c = Math.cos(CANNON.tilt), sn = Math.sin(CANNON.tilt), h = CANNON.half
        const my = y + CANNON.y + c * h
        for (let j = 0; j < 4; j++) {
          const a = (j / 4) * Math.PI * 2
          this.fx.add(x + Math.sin(m.yaw) * (CANNON.z + sn * h) + Math.cos(a) * 0.2, my + 0.15 + j * 0.12, z + Math.cos(m.yaw) * (CANNON.z + sn * h) + Math.sin(a) * 0.2, 0.16 + j * 0.04, j < 2 ? SMOKE : DUST, a, m.yaw, 0)
        }
      }
    }
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose() }
}

/** Shells in the air and the circles that show where they land. */
export class ShellView {
  readonly group = new THREE.Group()
  private readonly items: { shell: THREE.Mesh; mark: THREE.Group; fill: THREE.Mesh }[] = []
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly v = new THREE.Vector3()

  constructor(count: number) {
    const body = new THREE.CylinderGeometry(0.2, 0.2, 0.5, 8), tip = new THREE.ConeGeometry(0.2, 0.4, 8).translate(0, 0.45, 0), fins = box(0.6, 0.22, 0.05, 0, -0.3, 0)
    const shape = mergeGeometries([body, tip, fins])!, solid = new THREE.MeshBasicMaterial({ color: SHOT_COLOR })
    const flatMark = (opacity: number, order: number) => new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: opacity < 1, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 * order, polygonOffsetUnits: -2 * order })
    const disc = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), edge = new THREE.RingGeometry(0.94, 1, 48).rotateX(-Math.PI / 2)
    const faint = flatMark(0.25, 1), strong = flatMark(0.5, 2), line = flatMark(0.95, 3)
    for (let i = 0; i < count; i++) {
      const shell = new THREE.Mesh(shape, solid), mark = new THREE.Group(), fill = new THREE.Mesh(disc, strong)
      const base = new THREE.Mesh(disc, faint), rim = new THREE.Mesh(edge, line)
      base.renderOrder = 1; fill.renderOrder = 2; rim.renderOrder = 3
      mark.add(base, fill, rim); shell.visible = mark.visible = false
      this.items.push({ shell, mark, fill }); this.group.add(shell, mark)
    }
  }

  update(shells: readonly Shell[] | undefined, alpha: number): void {
    this.items.forEach((o, i) => {
      const s = shells?.[i]
      o.shell.visible = o.mark.visible = !!s?.on
      if (!s?.on) return
      const time = Math.min(s.time, s.t + (alpha - 1) * DT), k = Math.max(0, time / s.time), high = s.high && s.high + Math.max(0, s.y - s.sy)
      o.shell.position.set(lerp(s.sx, s.x, k), lerp(s.sy, s.y, k) + 4 * high * k * (1 - k), lerp(s.sz, s.z, k))
      o.shell.scale.setScalar(s.split ? 1.8 : s.radius < 2 ? 0.6 : 1)
      o.shell.quaternion.setFromUnitVectors(this.up, this.v.set(s.x - s.sx, s.y - s.sy + 4 * high * (1 - 2 * k), s.z - s.sz).normalize())
      o.mark.position.set(s.x, s.y + 0.04, s.z); o.mark.scale.setScalar(s.radius)
      o.mark.quaternion.setFromUnitVectors(this.up, this.v.set(-s.slopeX, 1, -s.slopeZ).normalize())
      o.fill.scale.setScalar(Math.max(0.01, k))
    })
  }
}
