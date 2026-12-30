import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LANCE, type Lancer } from '../sim/lancer'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const LANCER_COLOR = 0xd1478f
const HULL = new THREE.Color(LANCER_COLOR), HIP = 1.5
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Rose and gaunt, with a long rifle and one big pale lens for a head. Its line shows where the shot will go. */
export class LancerView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly gun = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly hull: THREE.InstancedMesh
  private readonly lens: THREE.InstancedMesh
  private readonly tip: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly look = new THREE.Vector3()
  /** Aiming lines. Not part of the figure. */
  readonly lines = new THREE.Group()
  private readonly rays: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []

  constructor(count: number) {
    super(count, 0.5)
    this.rig.add(this.torso, ...this.legs)
    this.torso.position.y = HIP; this.torso.add(this.gun, this.head)
    this.head.position.set(0, 1.1, 0); this.gun.position.set(0, LANCE.up - HIP, 0)
    this.hull = this.add(mergeGeometries([new THREE.CylinderGeometry(0.3, 0.13, 0.85, 4).rotateY(Math.PI / 4).translate(0, 0.4, 0), box(0.72, 0.1, 0.3, 0, 0.78, -0.02), box(0.12, 0.7, 0.16, 0, 0.55, -0.3, -0.15)].map(plain))!, flat(), this.torso)
    this.add(mergeGeometries([box(0.12, 0.18, 0.7, 0.2, 0, 0.15), box(0.07, 0.07, 1, 0.1, 0.02, 0.62), box(0.1, 0.24, 0.12, 0.2, -0.16, 0.05)])!, flat(0x23272a), this.gun)
    this.tip = this.add(box(0.12, 0.12, 0.14, 0.05, 0.02, LANCE.forward), flat(), this.gun)
    this.lens = this.add(new THREE.CylinderGeometry(0.27, 0.27, 0.3, 10).rotateX(Math.PI / 2), flat(), this.head)
    this.add(mergeGeometries([new THREE.TorusGeometry(0.28, 0.05, 5, 12).translate(0, 0, 0.12), box(0.3, 0.1, 0.36, 0, 0.29, 0)].map(plain))!, flat(0x23272a), this.head)
    this.legs.forEach((leg, i) => {
      leg.position.set(i ? 0.17 : -0.17, HIP, 0)
      this.add(mergeGeometries([box(0.12, 0.8, 0.14, 0, -0.36, 0.08, -0.22), box(0.09, 0.8, 0.1, 0, -1.08, 0.06, 0.22), box(0.14, 0.06, 0.34, 0, -1.46, 0.08)])!, flat(0x34383c), leg)
    })
    const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5)
    for (let i = 0; i < count; i++) {
      this.hull.setColorAt(i, HULL); this.lens.setColorAt(i, HEAD); this.tip.setColorAt(i, HEAD)
      const m = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, depthWrite: false, fog: false }))
      m.frustumCulled = m.visible = false; this.rays.push(m); this.lines.add(m)
    }
  }

  update(all: readonly Lancer[], aim: number, alpha: number): void {
    let n = 0
    all.forEach((m, i) => {
      const ray = this.rays[i]!, r = m.ray, lock = m.state === 'lock'
      ray.visible = m.attacking
      if (!m.alive) return
      if (m.attacking) {
        // Thick and blinking once it has stopped moving
        const w = lock ? 0.05 : 0.022
        ray.position.set(r.x, r.y, r.z); ray.lookAt(this.look.set(r.x + r.dx, r.y + r.dy, r.z + r.dz)); ray.scale.set(w, w, r.length)
        ray.material.opacity = lock ? (Math.sin(m.time * 70) > 0 ? 1 : 0.5) : 0.7
      }
      const rig = this.rig
      let grow = 1, kick = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.4); grow = k * (2 - k) }
      else if (m.state === 'recover') kick = Math.max(0, 1 - m.time / 0.4)
      const heat = lock ? 1 : m.state === 'aim' ? 0.3 + 0.5 * Math.min(1, m.time / aim) : 0
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 3.4, walk = m.state === 'move' ? 0.4 : 0.04
      rig.position.set(lerp(m.px, m.x, alpha), lerp(m.py, m.y, alpha), lerp(m.pz, m.z, alpha))
      rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + m.flash * 0.1))
      this.legs[0].rotation.x = Math.sin(step) * walk; this.legs[1].rotation.x = -Math.sin(step) * walk
      this.torso.rotation.x = 0.05 - kick * 0.3
      this.gun.rotation.x = m.attacking ? -Math.asin(r.dy) - this.torso.rotation.x : 0.3; this.gun.position.z = -kick * 0.3
      this.head.scale.setScalar(1 + heat * 0.2)
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(HULL).lerp(WHITE, m.flash * 0.8))
      this.lens.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat)); this.tip.setColorAt(n, this.color)
      n++
    })
    this.finish(n)
  }

  override dispose(): void { super.dispose(); this.rays[0]?.geometry.dispose(); for (const m of this.rays) m.material.dispose() }
}
