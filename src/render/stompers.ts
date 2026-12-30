import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RECOVER, type Stomper } from '../sim/stomper'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const STOMPER_COLOR = 0x6b2fb8
const HULL = new THREE.Color(STOMPER_COLOR)

/** Wide, purple, four pillar legs. The raised front leg is the warning. */
export class StomperView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly core = new THREE.Object3D()
  private readonly legs: { joint: THREE.Object3D; x: number; z: number; phase: number }[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly orb: THREE.InstancedMesh
  private readonly color = new THREE.Color()

  constructor(count: number) {
    super(count, 1.35)
    this.rig.add(this.body)
    this.body.add(this.core)
    this.core.position.set(0, -0.15, 0.92)
    this.hull = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.62, 1.0, 0.75, 8).rotateY(Math.PI / 8).translate(0, 0.32, 0),
      new THREE.CylinderGeometry(1.0, 0.7, 0.5, 8).rotateY(Math.PI / 8).translate(0, -0.3, 0),
    ])!, flat(), this.body)
    // Dark socket around the core, so the weak point stands out from the front
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.5, 0.58, 0.3, 8).rotateX(Math.PI / 2).translate(0, -0.15, 0.76), box(0.9, 0.16, 0.5, 0, 0.74, 0)])!, flat(0x23272a), this.body)
    this.orb = this.add(new THREE.IcosahedronGeometry(0.36, 1), flat(), this.core)
    for (const [x, z, phase] of [[-0.8, 0.75, 0], [0.8, 0.75, Math.PI], [-0.8, -0.75, Math.PI], [0.8, -0.75, 0]] as const) {
      const joint = new THREE.Object3D()
      this.rig.add(joint); this.legs.push({ joint, x, z, phase })
      this.add(mergeGeometries([box(0.34, 0.95, 0.34, 0, 0.95, 0), box(0.44, 0.35, 0.44, 0, 0.5, 0), box(0.72, 0.34, 0.78, 0, 0.17, 0.04)])!, flat(0x34383c), joint)
    }
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.orb.setColorAt(i, HEAD) }
  }

  update(all: readonly Stomper[], windup: number, alpha: number): void {
    let n = 0
    for (const s of all) {
      if (!s.alive) continue
      const rig = this.rig
      let grow = 1, lift = 0, heat = 0, slam = 0
      if (s.state === 'spawn') { const k = Math.min(1, s.time / 0.5); grow = k * (2 - k) }
      else if (s.state === 'raise') {
        // Up fast, hang in the air, then down in the last instant
        const left = windup - s.time, k = Math.min(1, s.time / (windup * 0.55))
        lift = (1 - (1 - k) ** 2) * Math.min(1, left / 0.07); heat = 0.3 + 0.7 * Math.min(1, s.time / windup)
      } else if (s.state === 'recover') slam = Math.max(0, 1 - s.time / RECOVER)
      const turn = Math.atan2(Math.sin(s.yaw - s.pyaw), Math.cos(s.yaw - s.pyaw))
      rig.position.set(lerp(s.px, s.x, alpha), lerp(s.py, s.y, alpha), lerp(s.pz, s.z, alpha))
      rig.rotation.y = s.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + s.flash * 0.02))
      const step = s.stride * 2.1, moving = s.state === 'walk' ? 1 : 0
      this.body.position.y = 1.65 + lift * 0.18 - slam * 0.25 + Math.sin(step * 2) * 0.03 * moving
      this.body.rotation.x = -lift * 0.22 + slam * 0.16; this.body.rotation.z = lift * 0.1
      this.legs.forEach((leg, i) => {
        const swing = Math.sin(step + leg.phase)
        leg.joint.position.set(leg.x, Math.max(0, swing) * 0.22 * moving, leg.z + Math.cos(step + leg.phase) * -0.22 * moving)
        leg.joint.rotation.x = 0
        if (i === 0) { leg.joint.position.y += lift * 1.15; leg.joint.position.z += lift * 0.4; leg.joint.rotation.x = -lift * 0.35 }
      })
      this.core.scale.setScalar(1 + heat * 0.25)
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(HULL).lerp(WHITE, s.flash * 0.55))
      this.orb.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      n++
    }
    this.finish(n)
  }
}
