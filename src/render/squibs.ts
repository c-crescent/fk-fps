import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Squib } from '../sim/squib'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const SQUIB_COLOR = 0xe8c500
const HULL = new THREE.Color(SQUIB_COLOR)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Low, yellow and quick on four thin legs, with a pale canister strapped on top that swells as the fuse burns. */
export class SquibView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly can = new THREE.Object3D()
  private readonly legs: THREE.Object3D[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly tank: THREE.InstancedMesh
  private readonly color = new THREE.Color()

  constructor(count: number) {
    super(count, 0.5)
    this.rig.add(this.body); this.body.add(this.can)
    this.can.position.y = 0.52
    this.hull = this.add(mergeGeometries([new THREE.CylinderGeometry(0.26, 0.4, 0.28, 6).translate(0, 0.02, 0), box(0.3, 0.16, 0.3, 0, 0.02, 0.32)].map(plain))!, flat(), this.body)
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.41, 0.41, 0.07, 6).translate(0, -0.12, 0), box(0.05, 0.42, 0.07, -0.27, 0.32, 0), box(0.05, 0.42, 0.07, 0.27, 0.32, 0), box(0.2, 0.07, 0.05, 0, 0.05, 0.49)].map(plain))!, flat(0x23272a), this.body)
    this.tank = this.add(new THREE.CapsuleGeometry(0.22, 0.12, 3, 8), flat(), this.can)
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.235, 0.235, 0.06, 8), new THREE.CylinderGeometry(0.05, 0.07, 0.1, 6).translate(0, 0.31, 0)])!, flat(0xb3202c), this.can)
    for (let i = 0; i < 4; i++) {
      const hip = new THREE.Object3D(), leg = new THREE.Object3D(); hip.rotation.y = Math.PI / 4 + (i * Math.PI) / 2; hip.position.y = 0.55
      this.rig.add(hip); hip.add(leg); this.legs.push(leg)
      this.add(mergeGeometries([box(0.07, 0.07, 0.36, 0, 0.02, 0.4), box(0.06, 0.58, 0.06, 0, -0.26, 0.58)])!, flat(0x34383c), leg)
    }
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.tank.setColorAt(i, HEAD) }
  }

  update(all: readonly Squib[], fuse: number, alpha: number): void {
    let n = 0
    for (const s of all) {
      if (!s.alive) continue
      const rig = this.rig
      let grow = 1, heat = 0, squat = 0
      if (s.state === 'spawn') { const k = Math.min(1, s.time / 0.4); grow = k * (2 - k) }
      // Blinks faster and faster
      else if (s.state === 'fuse') { const k = Math.min(1, s.time / fuse); heat = Math.sin((5 + 26 * k * k) * k * 4) > 0 ? 1 : 0.15; squat = 0.12 * Math.min(1, k * 4) }
      const turn = Math.atan2(Math.sin(s.yaw - s.pyaw), Math.cos(s.yaw - s.pyaw)), step = s.stride * 5.5, run = s.state === 'chase' ? 1 : 0
      rig.position.set(lerp(s.px, s.x, alpha), lerp(s.py, s.y, alpha), lerp(s.pz, s.z, alpha))
      rig.rotation.y = s.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + s.flash * 0.1))
      this.body.position.y = 0.6 - squat + Math.abs(Math.sin(step)) * 0.07 * run
      this.body.rotation.x = 0.14 * run
      this.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(step + (i % 2) * Math.PI) * 0.4 * run - squat })
      this.can.scale.setScalar(1 + heat * 0.22)
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(HULL).lerp(WHITE, s.flash * 0.8))
      this.tank.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      n++
    }
    this.finish(n)
  }
}
