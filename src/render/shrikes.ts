import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BEAK, type Shrike } from '../sim/shrike'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const SHRIKE_COLOR = 0x8fb7d6
const BODY = new THREE.Color(SHRIKE_COLOR)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** A steel bird: pale blue with black wing tips, a forked tail and a long dark beak. Its head glows when it is about to dive. */
export class ShrikeView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly wings = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly hull: THREE.InstancedMesh
  private readonly head: THREE.InstancedMesh
  private readonly feathers: THREE.InstancedMesh[]
  private readonly color = new THREE.Color()

  constructor(count: number) {
    super(count, 0.45)
    this.rig.add(this.body); this.body.position.y = BEAK.up; this.body.add(...this.wings)
    this.hull = this.add(mergeGeometries([new THREE.CylinderGeometry(0.19, 0.06, 0.8, 6).rotateX(Math.PI / 2).translate(0, 0, -0.05), box(0.07, 0.03, 0.42, -0.09, 0.02, -0.6), box(0.07, 0.03, 0.42, 0.09, 0.02, -0.6)].map(plain))!, flat(), this.body)
    this.head = this.add(new THREE.IcosahedronGeometry(BEAK.radius - 0.01, 1).translate(0, 0, BEAK.forward), flat(), this.body)
    this.add(mergeGeometries([new THREE.ConeGeometry(0.09, 0.45, 5).rotateX(Math.PI / 2).translate(0, -0.02, BEAK.forward + 0.38), box(0.44, 0.07, 0.08, 0, 0.05, BEAK.forward + 0.13)].map(plain))!, flat(0x23272a), this.body)
    const wing = (s: number, pts: [number, number][]): THREE.BufferGeometry => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x * s, -z))), { depth: 0.03, bevelEnabled: false }).rotateX(-Math.PI / 2)
    this.feathers = this.wings.map((w, i) => {
      const s = i ? 1 : -1; w.position.set(s * 0.12, 0.06, 0.1)
      this.add(wing(s, [[0.6, 0.1], [1.2, -0.42], [0.55, -0.2]]), flat(0x23272a), w)
      return this.add(wing(s, [[0, 0.22], [0.62, 0.12], [0.58, -0.2], [0, -0.28]]), flat(), w)
    })
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, BODY); this.head.setColorAt(i, HEAD); for (const f of this.feathers) f.setColorAt(i, BODY) }
  }

  update(all: readonly Shrike[], windup: number, alpha: number): void {
    let n = 0
    for (const m of all) {
      if (!m.alive) continue
      const rig = this.rig, x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw))
      let heat = 0, flap = Math.sin(m.stride * 13 + m.index) * 0.5 + 0.1, fold = 0, shake = 0
      if (m.state === 'mark') { heat = 0.35 + 0.65 * Math.min(1, m.time / windup); flap = Math.sin(m.stride * 34) * 0.55 + 0.3 }
      else if (m.state === 'dive') { heat = 1; flap = 0.1; fold = 1.05 }
      // Struggles to get its beak out
      else if (m.state === 'stuck') { flap = Math.sin(m.stride * 40) * 0.4 + 0.5; shake = Math.sin(m.stride * 50) * 0.08 }
      rig.position.set(x, y, z); rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar((m.state === 'spawn' ? Math.min(1, m.time / 0.4) : 1) * 1.15 * (1 + m.flash * 0.1))
      this.body.rotation.set(m.pitch, 0, shake)
      this.wings.forEach((w, i) => { const s = i ? 1 : -1; w.rotation.set(0, s * fold, s * flap) })
      // Its shadow shows which floor it is over; the circle does the rest
      this.ground.position.y = m.state === 'stuck' ? 0.03 : -50
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(BODY).lerp(WHITE, m.flash * 0.8)); for (const f of this.feathers) f.setColorAt(n, this.color)
      this.head.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      n++
    }
    this.finish(n)
  }
}
