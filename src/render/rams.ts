import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LENGTH, LOCK, RAM_WIDTH, type Ram } from '../sim/ram'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const RAM_COLOR = 0x4c8f1d
const BODY = new THREE.Color(RAM_COLOR), LAMP = new THREE.Color(0x1c2022), WHEEL = 0.42

/** Long, low and green on six wheels, with a plough in front and the engine glowing at the back. */
export class RamView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly engine = new THREE.Object3D()
  private readonly axles: THREE.Object3D[] = []
  private readonly shell: THREE.InstancedMesh
  private readonly lamps: THREE.InstancedMesh
  private readonly orb: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  /** Lane markings: a faint strip, and a strong one that fills it as the charge gets closer. */
  readonly lanes = new THREE.Group()
  private readonly strips: { base: THREE.Mesh; fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = []

  constructor(count: number) {
    super(count, 1.3)
    this.rig.add(this.body)
    this.body.add(this.engine)
    this.engine.position.set(0, 0.95, -1.35)
    // A wedge: low nose, tall tail
    const wedge = new THREE.CylinderGeometry(0.62, 0.95, 0.75, 4).rotateY(Math.PI / 4).scale(0.98, 1, 1.75).translate(0, 1.0, -0.05)
    this.shell = this.add(mergeGeometries([wedge, box(1.1, 0.3, 1.1, 0, 1.45, -0.55)])!, flat(), this.body)
    const plough = new THREE.CylinderGeometry(0.62, 0.62, 1.75, 3).rotateZ(Math.PI / 2).scale(1, 0.85, 0.6).translate(0, 0.62, 1.12)
    const pipe = (x: number): THREE.BufferGeometry => new THREE.CylinderGeometry(0.09, 0.09, 0.6, 6).rotateX(-0.5).translate(x, 1.65, -1.05)
    this.add(mergeGeometries([plough, box(1.0, 0.3, 2.3, 0, 0.5, 0), new THREE.CylinderGeometry(0.5, 0.58, 0.3, 8).rotateX(Math.PI / 2).translate(0, 0.95, -1.18), pipe(-0.42), pipe(0.42)].map((g) => g.index ? g.toNonIndexed() : g))!, flat(0x34383c), this.body)
    this.lamps = this.add(mergeGeometries([box(0.34, 0.2, 0.16, -0.42, 1.12, 0.98), box(0.34, 0.2, 0.16, 0.42, 1.12, 0.98)])!, flat(), this.body)
    this.orb = this.add(new THREE.IcosahedronGeometry(0.36, 1), flat(), this.engine)
    for (const z of [0.72, -0.05, -0.82]) {
      const joint = new THREE.Object3D(); joint.position.set(0, WHEEL, z)
      this.rig.add(joint); this.axles.push(joint)
      const wheel = (x: number): THREE.BufferGeometry => new THREE.CylinderGeometry(WHEEL, WHEEL, 0.3, 8).rotateZ(Math.PI / 2).translate(x, 0, 0)
      this.add(mergeGeometries([wheel(-0.72), wheel(0.72)])!, flat(0x23272a), joint)
    }
    for (let i = 0; i < count; i++) {
      this.shell.setColorAt(i, BODY); this.lamps.setColorAt(i, LAMP); this.orb.setColorAt(i, HEAD)
      const strip = (opacity: number, order: number) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
          new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 * order, polygonOffsetUnits: -2 * order }))
        m.visible = false; m.renderOrder = order; this.lanes.add(m); return m
      }
      this.strips.push({ base: strip(0.28, 1), fill: strip(0.55, 2) })
    }
  }

  update(all: readonly Ram[], windup: number, alpha: number): void {
    let n = 0
    all.forEach((r, index) => {
      const strip = this.strips[index]!, aiming = r.alive && r.state === 'aim'
      strip.base.visible = strip.fill.visible = aiming
      if (!r.alive) return
      const rig = this.rig, x = lerp(r.px, r.x, alpha), y = lerp(r.py, r.y, alpha), z = lerp(r.pz, r.z, alpha)
      const turn = Math.atan2(Math.sin(r.yaw - r.pyaw), Math.cos(r.yaw - r.pyaw)), yaw = r.pyaw + turn * alpha
      let grow = 1, heat = 0, back = 0, shake = 0, dip = 0
      if (r.state === 'spawn') { const k = Math.min(1, r.time / 0.5); grow = k * (2 - k) }
      else if (aiming) {
        const k = Math.min(1, r.time / windup)
        heat = 0.3 + 0.7 * k; back = 0.3 * (1 - (1 - k) ** 2); shake = 0.03 * k; dip = -0.07 * k      // rears back, engine shaking
        const length = Math.max(0.1, r.lane - LENGTH), locked = r.time > windup - LOCK
        for (const m of [strip.base, strip.fill]) {
          m.position.set(x + Math.sin(yaw) * LENGTH, y + 0.03, z + Math.cos(yaw) * LENGTH); m.rotation.y = yaw
          m.scale.set(RAM_WIDTH, 1, m === strip.base ? length : length * k)
        }
        strip.fill.material.opacity = locked ? 0.8 : 0.5
      } else if (r.state === 'rush') { heat = 1; dip = 0.05 }
      else if (r.state === 'crash') { dip = 0.12 * Math.max(0, 1 - r.time * 2) }
      rig.position.set(x, y, z)
      rig.rotation.set(-r.pitch, yaw, 0, 'YXZ')
      rig.scale.setScalar(grow * (1 + r.flash * 0.02))
      this.body.position.set(Math.sin(r.time * 95) * shake, Math.sin(r.time * 120) * shake * 0.6, -back)
      this.body.rotation.x = dip
      for (const a of this.axles) a.rotation.x = r.stride / WHEEL + back * 3
      this.engine.scale.setScalar(1 + heat * 0.25)
      this.place(n)
      this.shell.setColorAt(n, this.color.copy(BODY).lerp(WHITE, r.flash * 0.55))
      this.lamps.setColorAt(n, this.color.copy(LAMP).lerp(HOT, heat))
      this.orb.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      n++
    })
    this.finish(n)
  }
}
