import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Fight } from '../sim/fight'

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const HULL = new THREE.Color(0xff4a1c), HEAD = new THREE.Color(0xfff3d6), HOT = new THREE.Color(5, 3.6, 0.7), WHITE = new THREE.Color(1, 1, 1)

/** Draws every scrapper in six calls: one per body part. */
export class ScrapperView {
  readonly group = new THREE.Group()
  private readonly parts: { mesh: THREE.InstancedMesh; joint: THREE.Object3D }[] = []
  private readonly rig = new THREE.Object3D()
  private readonly torso = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()]
  private readonly jaw = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly blobJoint = new THREE.Object3D()
  private readonly blob: THREE.InstancedMesh
  private readonly hull: THREE.InstancedMesh
  private readonly skull: THREE.InstancedMesh
  private readonly color = new THREE.Color()

  constructor(count: number) {
    const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0, tilt = 0) => new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z)
    const flat = (color = 0xffffff) => new THREE.MeshLambertMaterial({ color, flatShading: true })
    const add = (g: THREE.BufferGeometry, m: THREE.Material, joint: THREE.Object3D) => {
      const mesh = new THREE.InstancedMesh(g, m, count)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false
      this.group.add(mesh); this.parts.push({ mesh, joint })
      return mesh
    }
    // +z is forward. The torso pivots at the hips so it can rear back before a lunge.
    this.rig.add(this.torso, ...this.legs, this.blobJoint)
    this.torso.position.y = 0.46
    this.torso.add(this.jaw, this.head)
    this.head.position.set(0, 0.5, 0.06); this.jaw.position.set(0, 0.16, 0.24)
    this.legs[0]!.position.set(-0.2, 0.46, 0); this.legs[1]!.position.set(0.2, 0.46, 0)

    this.hull = add(mergeGeometries([
      new THREE.CylinderGeometry(0.36, 0.2, 0.46, 6).translate(0, 0.17, 0), box(0.5, 0.12, 0.3, 0, 0.2, -0.24, 0.3)])!, flat(), this.torso)
    const leg = () => mergeGeometries([box(0.11, 0.3, 0.13, 0, -0.12, 0.05, -0.5), box(0.1, 0.27, 0.1, 0, -0.32, 0.02, 0.45), box(0.13, 0.06, 0.26, 0, -0.43, 0.05)])!
    add(leg(), flat(0x34383c), this.legs[0]!); add(leg(), flat(0x34383c), this.legs[1]!)
    add(mergeGeometries([box(0.09, 0.09, 0.44, -0.27, 0, 0.16), box(0.09, 0.09, 0.44, 0.27, 0, 0.16),
      box(0.07, 0.2, 0.07, -0.22, 0, 0.4), box(0.07, 0.2, 0.07, 0.22, 0, 0.4)])!, flat(0x23272a), this.jaw)
    this.skull = add(new THREE.IcosahedronGeometry(0.22, 1), flat(), this.head)
    this.blob = add(new THREE.CircleGeometry(0.45, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1b2226, transparent: true, opacity: 0.3, depthWrite: false }), this.blobJoint)
    this.blobJoint.position.y = 0.03
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.skull.setColorAt(i, HEAD) }
  }

  setShadows(live: boolean): void {
    for (const p of this.parts) p.mesh.castShadow = live && p.mesh !== this.blob
    this.blob.visible = !live
  }

  update(fight: Fight, windup: number, alpha: number): void {
    let n = 0
    for (const s of fight.scrappers) {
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
      this.legs[0]!.rotation.x = Math.sin(step) * swing; this.legs[1]!.rotation.x = -Math.sin(step) * swing
      this.torso.position.y = 0.46 - squat + Math.abs(Math.sin(step)) * 0.05 * swing
      this.torso.rotation.x = lean
      this.jaw.rotation.x = jaw
      this.head.scale.setScalar(1 + heat * 0.25)
      rig.updateMatrixWorld(true)
      for (const p of this.parts) p.mesh.setMatrixAt(n, p.joint.matrixWorld)
      this.hull.setColorAt(n, this.color.copy(HULL).lerp(WHITE, s.flash * 0.8))
      this.skull.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      n++
    }
    for (const p of this.parts) { p.mesh.count = n; p.mesh.instanceMatrix.needsUpdate = true }
    this.hull.instanceColor!.needsUpdate = this.skull.instanceColor!.needsUpdate = true
  }

  dispose(): void { for (const { mesh } of this.parts) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose() } }
}
