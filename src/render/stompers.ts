import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { REAR, tilted, type Stomper } from '../sim/stomper'
import { FxPool, hash } from './fx'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const STOMPER_COLOR = 0x6b2fb8
const HULL = new THREE.Color(STOMPER_COLOR), DUST = new THREE.Color(0x9aa3a8), STEAM = new THREE.Color(0xd8e2e8)
const SEG = 0.8

/** Wide, purple, four pillar legs. Rearing up on the hind legs is the warning. */
export class StomperView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly core = new THREE.Object3D()
  private readonly legs: { thigh: THREE.Object3D; shin: THREE.Object3D; x: number; z: number; phase: number; front: boolean }[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly orb: THREE.InstancedMesh
  private readonly vents: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  private readonly squash: Float32Array
  private clock = 0
  private readonly v = new THREE.Vector3()

  constructor(count: number) {
    super(count, 1.75)
    this.rig.add(this.body)
    this.body.add(this.core)
    this.core.position.set(0, -0.15, 0.92)
    this.hull = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.62, 1.0, 0.75, 8).rotateY(Math.PI / 8).scale(1.5, 1, 1).translate(0, 0.32, 0),
      new THREE.CylinderGeometry(1.0, 0.7, 0.5, 8).rotateY(Math.PI / 8).scale(1.5, 1, 1).translate(0, -0.3, 0),
    ])!, flat(), this.body)
    // Dark socket around the core, so the weak point stands out from the front
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.5, 0.58, 0.3, 8).rotateX(Math.PI / 2).translate(0, -0.15, 0.76), box(1.4, 0.16, 0.5, 0, 0.74, 0)])!, flat(0x23272a), this.body)
    // Two back vents: the charge tell, kept off the pale core
    this.vents = this.add(mergeGeometries([box(0.34, 0.2, 0.5, -0.62, 0.62, -0.12), box(0.34, 0.2, 0.5, 0.62, 0.62, -0.12)])!, flat(), this.body)
    this.orb = this.add(new THREE.IcosahedronGeometry(0.36, 1), flat(), this.core)
    for (const [x, z, phase] of [[-1.25, 0.75, 0], [1.25, 0.75, Math.PI], [-1.25, -0.75, Math.PI], [1.25, -0.75, 0]] as const) {
      const thigh = new THREE.Object3D(), shin = new THREE.Object3D()
      shin.position.y = -SEG
      this.rig.add(thigh); thigh.add(shin)
      this.legs.push({ thigh, shin, x, z, phase, front: z > 0 })
      this.add(mergeGeometries([box(0.32, SEG + 0.1, 0.32, 0, -SEG * 0.5, 0), box(0.44, 0.34, 0.44, 0, 0, 0)])!, flat(0x34383c), thigh)
      this.add(mergeGeometries([box(0.27, SEG, 0.27, 0, -SEG * 0.5, 0), box(0.72, 0.32, 0.78, 0, -SEG + 0.02, 0.06)])!, flat(0x34383c), shin)
    }
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.orb.setColorAt(i, HEAD); this.vents.setColorAt(i, new THREE.Color(0x23272a)) }
    this.squash = new Float32Array(count)
    this.fx = new FxPool(Math.max(24, count * 10), new THREE.OctahedronGeometry(1, 0), 0.5)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Stomper[], windup: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    for (const s of all) {
      if (!s.alive) continue
      const rig = this.rig, i = s.index
      const idle = Math.sin(this.clock * 1.5 + i * 2.1)
      let grow = 1, heat = 0, steam = 0
      if (s.state === 'spawn') { const k = Math.min(1, s.time / 0.5); grow = back(k) }
      else if (s.state === 'raise') { heat = 0.3 + 0.7 * Math.min(1, s.time / windup); steam = Math.min(1, s.time / windup) }
      const tilt = lerp(s.ptilt, s.tilt, alpha), up = Math.max(0, tilt / REAR), middle = tilted(1.65, 0, tilt)
      // The slam dips below flat: use that for a squash-and-settle
      const dip = Math.max(0, -tilt / 0.25)
      this.squash[i] = damp(this.squash[i]!, dip, 26, dt)
      const sq = this.squash[i]!
      const turn = Math.atan2(Math.sin(s.yaw - s.pyaw), Math.cos(s.yaw - s.pyaw))
      rig.position.set(lerp(s.px, s.x, alpha), lerp(s.py, s.y, alpha), lerp(s.pz, s.z, alpha))
      rig.rotation.y = s.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + s.flash * 0.02))
      const step = s.stride * 2.1, moving = s.state === 'walk' ? 1 : 0
      this.body.position.set(0, middle.y + Math.sin(step * 2) * 0.03 * moving + idle * 0.02 * (1 - up), middle.z)
      this.body.rotation.x = -tilt
      this.body.scale.set(1 + sq * 0.07, 1 - sq * 0.12, 1 + sq * 0.06)
      this.body.rotation.z = s.flash * 0.08 * (i % 2 ? 1 : -1)
      // Every leg solves to its own foot: planted when standing, kicking out when reared, stepping when walking
      this.legs.forEach((leg) => {
        const hip = tilted(1.3, leg.z, tilt)
        let fy = 0, fz = leg.z
        const swing = Math.sin(step + leg.phase)
        if (moving) { fy = Math.max(0, swing) * 0.26; fz = leg.z + Math.cos(step + leg.phase) * 0.22 }
        if (leg.front && up > 0) { fy = up * 1.15; fz = leg.z + up * 0.95 }
        const dy = fy - hip.y, dz = fz - hip.z, d = Math.min(2 * SEG - 0.02, Math.max(0.12, Math.hypot(dy, dz)))
        const phi = Math.atan2(dz, -dy), a = Math.acos(Math.min(1, d / (2 * SEG)))
        const th = phi + a, sh = phi - a
        leg.thigh.position.set(leg.x, hip.y, hip.z)
        leg.thigh.rotation.x = -th
        leg.shin.rotation.x = -(sh - th)
      })
      this.core.scale.setScalar(1 + heat * 0.07 + idle * 0.01)
      this.place(n)
      hitTint(this.color, HULL, s.flash, s.ripe, this.clock); this.hull.setColorAt(n, this.color)
      this.orb.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, s.flash * 0.55))
      this.vents.setColorAt(n, this.color.setHex(0x23272a).lerp(HOT, heat))
      n++
      // Steam from the back vents while loading up
      if (steam > 0.05) {
        for (let j = 0; j < 3; j++) {
          const age = (s.time * 1.6 + hash(j, i) + j * 0.33) % 1
          if (age > steam) continue
          const side = j % 2 ? 1 : -1
          this.body.localToWorld(this.v.set(side * 0.62, 0.78 + age * 0.5, -0.12 - age * 0.35))
          this.fx.add(this.v.x, this.v.y, this.v.z, (0.1 + 0.22 * age) * (1 - age * 0.5), STEAM, age * 2, side, 0)
        }
      }
      // Dust kicked up at the front feet when the slam lands
      if (s.state === 'recover' && s.time < 0.12) {
        for (let j = 0; j < 5; j++) {
          const a = (j / 5) * Math.PI * 2 + 0.4
          const r = 0.9 + s.time * 4
          this.fx.add(this.v.copy(rig.position).x + Math.sin(a) * r, rig.position.y + 0.1, rig.position.z + Math.cos(a) * r + 0.4, 0.22, DUST, 0, a, 0)
        }
      }
    }
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose() }
}
