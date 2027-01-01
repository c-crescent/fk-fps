import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BLINK, RIFLE, type Sniper } from '../sim/sniper'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const SNIPER_COLOR = 0xb7a071
const HULL = new THREE.Color(SNIPER_COLOR), HIP = 1.1
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Sand coloured under a hooded cloak, on three legs like a tripod, with a rifle longer than itself and one pale eye. */
export class SniperView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly gun = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly legs: THREE.Object3D[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly eye: THREE.InstancedMesh
  private readonly tip: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly look = new THREE.Vector3()
  /** Lines of fire. Not part of the figure. */
  readonly lines = new THREE.Group()
  private readonly rays: { line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = []

  constructor(count: number) {
    super(count, 0.6)
    this.rig.add(this.torso); this.torso.position.y = HIP; this.torso.add(this.gun, this.head)
    this.head.position.set(0, 2.4 - HIP, 0); this.gun.position.set(0, RIFLE.up - HIP, 0)
    this.hull = this.add(mergeGeometries([new THREE.ConeGeometry(0.52, 1.15, 6, 1, true).translate(0, 0.42, -0.05), new THREE.ConeGeometry(0.34, 0.62, 6).rotateX(-0.25).translate(0, 1.38, -0.1), box(0.62, 0.12, 0.3, 0, 0.82, 0)].map(plain))!, flat(), this.torso)
    this.add(mergeGeometries([box(0.1, 0.17, 0.75, 0.16, 0, 0.1), box(0.055, 0.055, 1.35, 0.1, 0.02, 0.95), box(0.08, 0.1, 0.4, 0.14, 0.17, 0.25), box(0.1, 0.1, 0.16, 0.1, 0.02, 1.55), box(0.04, 0.4, 0.04, 0.02, -0.2, 0.95, 0.25), box(0.04, 0.4, 0.04, 0.18, -0.2, 0.95, 0.25)])!, flat(0x23272a), this.gun)
    this.tip = this.add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8).rotateX(Math.PI / 2).translate(0.14, 0.17, 0.47), new THREE.MeshBasicMaterial(), this.gun)
    this.eye = this.add(new THREE.IcosahedronGeometry(0.25, 1), flat(), this.head)
    for (let i = 0; i < 3; i++) {
      const hip = new THREE.Object3D(), leg = new THREE.Object3D(); hip.rotation.y = (i * Math.PI * 2) / 3; hip.position.y = HIP
      this.rig.add(hip); hip.add(leg); this.legs.push(leg)
      this.add(mergeGeometries([box(0.11, 0.62, 0.12, 0, -0.2, 0.28, -0.75), box(0.08, 0.72, 0.08, 0, -0.72, 0.5, 0.05), box(0.16, 0.05, 0.2, 0, -1.07, 0.5)])!, flat(0x34383c), leg)
    }
    const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), ball = new THREE.IcosahedronGeometry(1, 1)
    for (let i = 0; i < count; i++) {
      this.hull.setColorAt(i, HULL); this.eye.setColorAt(i, HEAD); this.tip.setColorAt(i, HEAD)
      const line = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, depthWrite: false, fog: false })), spot = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, fog: false }))
      line.frustumCulled = spot.frustumCulled = line.visible = spot.visible = false; this.rays.push({ line, spot }); this.lines.add(line, spot)
    }
  }

  update(all: readonly Sniper[], aim: number, alpha: number): void {
    let n = 0
    all.forEach((m, i) => {
      const { line, spot } = this.rays[i]!, r = m.ray, hot = m.attacking && m.time > aim - BLINK
      line.visible = spot.visible = m.attacking
      if (!m.alive) return
      if (m.attacking) {
        // Thin while it follows you, then thick and blinking: the shot is next
        const w = hot ? 0.045 : 0.014
        line.position.set(r.x, r.y, r.z); line.lookAt(this.look.set(r.x + r.dx, r.y + r.dy, r.z + r.dz)); line.scale.set(w, w, r.length)
        line.material.opacity = hot ? (Math.sin(m.time * 75) > 0 ? 1 : 0.35) : 0.6
        spot.position.set(r.x + r.dx * r.length, r.y + r.dy * r.length, r.z + r.dz * r.length); spot.scale.setScalar(hot ? 0.13 : 0.07)
      }
      const rig = this.rig
      let grow = 1, kick = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.4); grow = k * (2 - k) }
      else if (m.state === 'recover') kick = Math.max(0, 1 - m.time / 0.45)
      const heat = hot ? 1 : m.attacking ? 0.2 + 0.5 * Math.min(1, m.time / aim) : 0
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 3, walk = m.state === 'move' ? 1 : 0
      rig.position.set(lerp(m.px, m.x, alpha), lerp(m.py, m.y, alpha), lerp(m.pz, m.z, alpha)); rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + m.flash * 0.1))
      // Settles onto its legs to shoot
      this.torso.position.y = HIP - (m.attacking ? 0.06 : 0)
      this.legs.forEach((leg, j) => { leg.rotation.x = Math.sin(step + (j * Math.PI * 2) / 3) * 0.22 * walk; leg.position.y = Math.max(0, Math.cos(step + (j * Math.PI * 2) / 3)) * 0.08 * walk })
      this.torso.rotation.x = -kick * 0.25
      this.gun.rotation.x = m.attacking ? -Math.asin(r.dy) : 0.35; this.gun.position.z = -kick * 0.45
      this.head.scale.setScalar(1 + heat * 0.15)
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(HULL).lerp(WHITE, m.flash * 0.8))
      this.eye.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat)); this.tip.setColorAt(n, this.color)
      n++
    })
    this.finish(n)
  }

  override dispose(): void { super.dispose(); const first = this.rays[0]; first?.line.geometry.dispose(); first?.spot.geometry.dispose(); for (const r of this.rays) { r.line.material.dispose(); r.spot.material.dispose() } }
}
