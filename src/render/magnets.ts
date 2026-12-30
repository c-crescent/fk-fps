import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { COIL, type Magnet } from '../sim/magnet'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const MAGNET_COLOR = 0x4a5b8c
const BODY = new THREE.Color(MAGNET_COLOR)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Slate blue on four stout legs: a horseshoe magnet on its back and a big pale coil on each side. Rings close in on it while it pulls. */
export class MagnetView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly coils = new THREE.Object3D()
  private readonly legs: THREE.Object3D[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly weak: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  /** Rings along the floor that run inwards during the pull. */
  readonly field = new THREE.Group()
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []

  constructor(count: number) {
    super(count, 1.5)
    this.rig.add(this.body, this.coils)
    this.hull = this.add(mergeGeometries([box(1.7, 0.7, 1.6, 0, 1.2, 0), box(1.3, 0.35, 1.2, 0, 1.7, 0)])!, flat(), this.body)
    // The horseshoe: red with steel ends, so its job shows before it does anything
    this.add(mergeGeometries([new THREE.TorusGeometry(0.42, 0.15, 6, 12, Math.PI).translate(0, 2.2, 0)].map(plain))!, flat(0xb3202c), this.body)
    this.add(mergeGeometries([box(0.3, 0.3, 0.3, -0.42, 2.06, 0), box(0.3, 0.3, 0.3, 0.42, 2.06, 0)])!, flat(0xc3cace), this.body)
    this.weak = this.add(mergeGeometries([-1, 1].map((s) => plain(new THREE.IcosahedronGeometry(COIL.radius - 0.02, 1).translate(s * COIL.side, COIL.up, 0))))!, flat(), this.coils)
    this.add(mergeGeometries([-1, 1].flatMap((s) => [-0.17, 0.02].map((o) => new THREE.TorusGeometry(0.4, 0.04, 5, 14).rotateY(Math.PI / 2).translate(s * (COIL.side + o), COIL.up, 0))))!, flat(0xb06a2a), this.coils)
    for (let i = 0; i < 4; i++) {
      const joint = new THREE.Object3D(); joint.rotation.y = Math.PI / 4 + (i * Math.PI) / 2
      this.rig.add(joint); this.legs.push(joint)
      this.add(mergeGeometries([box(0.3, 0.28, 0.6, 0, 1, 1), box(0.28, 0.95, 0.28, 0, 0.52, 1.25), box(0.5, 0.14, 0.5, 0, 0.07, 1.27)])!, flat(0x34383c), joint)
    }
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, BODY); this.weak.setColorAt(i, HEAD) }
    const ring = new THREE.RingGeometry(0.955, 1, 56).rotateX(-Math.PI / 2)
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
      m.visible = false; this.rings.push(m); this.field.add(m)
    }
  }

  update(all: readonly Magnet[], windup: number, reach: number, alpha: number): void {
    let n = 0
    for (const r of this.rings) r.visible = false
    for (const m of all) {
      if (!m.alive) continue
      const rig = this.rig, pulling = m.state === 'pull'
      let grow = 1, heat = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.5); grow = k * (2 - k) }
      else if (m.state === 'hum') heat = 0.25 + 0.6 * Math.min(1, m.time / windup)
      else if (pulling) heat = 1
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 2.8, walk = m.state === 'walk' ? 1 : 0
      const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
      rig.position.set(x, y, z); rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + m.flash * 0.02))
      this.body.position.set(Math.sin(m.time * 90) * 0.025 * heat, Math.sin(step * 2) * 0.03 * walk, 0)
      this.coils.rotation.x = 0
      this.legs.forEach((leg, i) => { leg.position.y = Math.max(0, Math.sin(step + (i % 2) * Math.PI)) * 0.16 * walk })
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(BODY).lerp(WHITE, m.flash * 0.55))
      this.weak.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      n++
      if (pulling) this.rings.forEach((r, i) => {
        const k = (m.time * 0.9 + i / this.rings.length) % 1
        r.visible = true; r.position.set(x, y + 0.35, z); r.scale.setScalar(1.5 + (reach - 1.5) * (1 - k)); r.material.opacity = 0.75 * Math.min(1, k * 4)
      })
    }
    this.finish(n)
  }

  override dispose(): void { super.dispose(); this.rings[0]!.geometry.dispose(); for (const r of this.rings) r.material.dispose() }
}
