import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Scrapper } from '../sim/scrapper'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

const HULL = new THREE.Color(0xff4a1c)

export class ScrapperView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly jaw = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly hull: THREE.InstancedMesh
  private readonly skull: THREE.InstancedMesh
  private readonly color = new THREE.Color()

  constructor(count: number) {
    super(count, 0.45)
    // +z is forward. The torso pivots at the hips so it can rear back before a lunge.
    this.rig.add(this.torso, ...this.legs)
    this.torso.add(this.jaw, this.head)
    this.head.position.set(0, 0.5, 0.06); this.jaw.position.set(0, 0.16, 0.24)
    this.legs[0].position.set(-0.2, 0.46, 0); this.legs[1].position.set(0.2, 0.46, 0)
    this.hull = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.36, 0.2, 0.46, 6).translate(0, 0.17, 0), box(0.5, 0.12, 0.3, 0, 0.2, -0.24, 0.3)])!, flat(), this.torso)
    for (const leg of this.legs) {
      this.add(mergeGeometries([box(0.11, 0.3, 0.13, 0, -0.12, 0.05, -0.5), box(0.1, 0.27, 0.1, 0, -0.32, 0.02, 0.45), box(0.13, 0.06, 0.26, 0, -0.43, 0.05)])!, flat(0x34383c), leg)
    }
    this.add(mergeGeometries([box(0.09, 0.09, 0.44, -0.27, 0, 0.16), box(0.09, 0.09, 0.44, 0.27, 0, 0.16),
      box(0.07, 0.2, 0.07, -0.22, 0, 0.4), box(0.07, 0.2, 0.07, 0.22, 0, 0.4)])!, flat(0x23272a), this.jaw)
    this.skull = this.add(new THREE.IcosahedronGeometry(0.22, 1), flat(), this.head)
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.skull.setColorAt(i, HEAD) }
  }

  update(all: readonly Scrapper[], windup: number, alpha: number): void {
    let n = 0
    for (const s of all) {
      if (!s.alive) continue
      const t = s.time, rig = this.rig
      let lean = 0.16, jaw = 0, heat = 0, grow = 1, squat = 0
      if (s.state === 'spawn') { const k = Math.min(1, t / 0.4); grow = k * (2 - k) }
      else if (s.state === 'windup') { const k = Math.min(1, t / windup), e = 1 - (1 - k) ** 2; lean = 0.16 - 0.75 * e; jaw = -0.7 * e; heat = 0.35 + 0.65 * k; squat = 0.1 * e }
      else if (s.state === 'lunge') { lean = 0.75; jaw = 0.35; heat = 1 }
      else if (s.state === 'recover') { const k = Math.min(1, t / 0.6); lean = lerp(0.6, 0.16, k); jaw = 0.5 * (1 - k) }
      const turn = Math.atan2(Math.sin(s.yaw - s.pyaw), Math.cos(s.yaw - s.pyaw))
      rig.position.set(lerp(s.px, s.x, alpha), lerp(s.py, s.y, alpha), lerp(s.pz, s.z, alpha))
      rig.rotation.y = s.pyaw + turn * alpha
      rig.scale.setScalar(1.2 * grow * (1 + s.flash * 0.1))
      const step = s.stride * 4.2, swing = s.state === 'chase' ? 0.75 : 0.1
      this.legs[0].rotation.x = Math.sin(step) * swing; this.legs[1].rotation.x = -Math.sin(step) * swing
      this.torso.position.y = 0.46 - squat + Math.abs(Math.sin(step)) * 0.05 * swing
      this.torso.rotation.x = lean
      this.jaw.rotation.x = jaw
      this.head.scale.setScalar(1 + heat * 0.25)
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(HULL).lerp(WHITE, s.flash * 0.8))
      this.skull.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      n++
    }
    this.finish(n)
  }
}
