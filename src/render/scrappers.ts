import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Scrapper } from '../sim/scrapper'
import { FxPool } from './fx'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

const HULL = new THREE.Color(0xff4a1c), DUST = new THREE.Color(0x9aa3a8)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

export class ScrapperView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly jaw = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly hull: THREE.InstancedMesh
  private readonly skull: THREE.InstancedMesh
  private readonly ember: THREE.InstancedMesh
  private readonly fins: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly dust: FxPool
  private readonly ghosts: THREE.InstancedMesh
  private readonly ghostPose = new THREE.Object3D()
  /** Per-scrapper smoothed pose, indexed by machine index: lean, jaw, squat, stretch, lunge dust spent. */
  private readonly lean: Float32Array
  private readonly jawOpen: Float32Array
  private readonly squat: Float32Array
  private readonly stretch: Float32Array
  private readonly landed: Uint8Array
  private clock = 0

  constructor(count: number) {
    super(count, 0.45)
    // +z is forward. The torso pivots at the hips so it can rear back before a lunge.
    this.rig.add(this.torso, ...this.legs)
    this.torso.add(this.jaw, this.head)
    this.head.position.set(0, 0.5, 0.06); this.jaw.position.set(0, 0.16, 0.24)
    this.legs[0].position.set(-0.2, 0.46, 0); this.legs[1].position.set(0.2, 0.46, 0)
    this.hull = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.36, 0.2, 0.46, 6).translate(0, 0.17, 0), box(0.5, 0.12, 0.3, 0, 0.2, -0.24, 0.3)])!, flat(), this.torso)
    // Back fins: a dark silhouette accent that reads as "committed" when the body coils
    this.fins = this.add(mergeGeometries([box(0.06, 0.3, 0.16, -0.13, 0.36, -0.3, -0.45), box(0.06, 0.3, 0.16, 0.13, 0.36, -0.3, -0.45)])!, flat(0x23272a), this.torso)
    for (const leg of this.legs) {
      this.add(mergeGeometries([box(0.11, 0.3, 0.13, 0, -0.12, 0.05, -0.5), box(0.1, 0.27, 0.1, 0, -0.32, 0.02, 0.45), box(0.13, 0.06, 0.26, 0, -0.43, 0.05)])!, flat(0x34383c), leg)
    }
    this.add(mergeGeometries([box(0.09, 0.09, 0.44, -0.27, 0, 0.16), box(0.09, 0.09, 0.44, 0.27, 0, 0.16),
      box(0.07, 0.2, 0.07, -0.22, 0, 0.4), box(0.07, 0.2, 0.07, 0.22, 0, 0.4)])!, flat(0x23272a), this.jaw)
    this.skull = this.add(new THREE.IcosahedronGeometry(0.22, 1), flat(), this.head)
    // A hot mouth cavity: the open jaw's tell, without tinting the pale skull
    this.ember = this.add(mergeGeometries([box(0.2, 0.09, 0.14, 0, -0.09, 0.12), box(0.13, 0.07, 0.1, 0, -0.06, 0.2)])!, new THREE.MeshBasicMaterial(), this.head)
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.skull.setColorAt(i, HEAD); this.ember.setColorAt(i, HOT); this.fins.setColorAt(i, new THREE.Color(0x23272a)) }
    this.lean = new Float32Array(count).fill(0.16); this.jawOpen = new Float32Array(count); this.squat = new Float32Array(count); this.stretch = new Float32Array(count); this.landed = new Uint8Array(count)
    this.dust = new FxPool(Math.max(12, count * 4), new THREE.OctahedronGeometry(1, 0), 0.45)
    this.group.add(this.dust.mesh)
    // Lunge afterimages: a few leaned silhouettes left behind the dash
    const body = mergeGeometries([
      new THREE.CylinderGeometry(0.36, 0.2, 0.46, 6).translate(0, 0.17, 0), box(0.5, 0.12, 0.3, 0, 0.2, -0.24, 0.3),
      new THREE.IcosahedronGeometry(0.22, 0).translate(0, 0.5, 0.06),
    ].map(plain))!.rotateX(0.55).translate(0, 0.55, 0).scale(1.2, 1.2, 1.2)
    this.ghosts = new THREE.InstancedMesh(body, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), Math.max(4, count * 2))
    this.ghosts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ghosts.frustumCulled = false; this.ghosts.count = 0
    this.ghosts.setColorAt(0, new THREE.Color(1, 1, 1))
    this.group.add(this.ghosts)
  }

  update(all: readonly Scrapper[], windup: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.dust.begin()
    let g2 = 0
    for (const s of all) {
      if (!s.alive) { this.landed[s.index] = 0; continue }
      const i = s.index, t = s.time, rig = this.rig
      const idle = Math.sin(this.clock * 2.6 + i * 1.9)
      let lean = 0.16, jaw = 0, heat = 0, grow = 1, squat = 0, stretch = 0
      if (s.state === 'spawn') { const k = Math.min(1, t / 0.4); grow = back(k); squat = -0.12 * Math.sin(k * Math.PI) }
      else if (s.state === 'windup') {
        const k = Math.min(1, t / windup), e = 1 - (1 - k) ** 2
        lean = 0.16 - 0.75 * e; jaw = -0.85 * e; heat = 0.35 + 0.65 * k + 0.15 * Math.sin(t * (18 + 34 * k)); squat = 0.22 * e
      } else if (s.state === 'lunge') { lean = 0.75; jaw = 0.5; heat = 1; stretch = 1 }
      else if (s.state === 'recover') {
        const k = Math.min(1, t / 0.6)
        lean = t < 0.1 ? 0.0 : 0.16; jaw = 0.4 * Math.max(0, 1 - t / 0.12); heat = Math.max(0, 0.6 - k); stretch = Math.max(0, 1 - t / 0.12)
        if (!this.landed[i]) {
          this.landed[i] = 1
          const y = Math.max(0, lerp(s.py, s.y, alpha)), x = lerp(s.px, s.x, alpha), z = lerp(s.pz, s.z, alpha)
          for (let j = 0; j < 3; j++) this.dust.add(x + Math.sin(j * 2.1 + i) * 0.3, y + 0.08, z + Math.cos(j * 2.1 + i) * 0.3, 0.16, DUST, 0, j, 0)
        }
      } else {
        lean = 0.16 + idle * 0.025; jaw = idle * 0.05; squat = idle * 0.01
        this.landed[i] = 0
      }
      this.lean[i] = damp(this.lean[i]!, lean, s.state === 'lunge' ? 42 : s.state === 'recover' ? 12 : 20, dt)
      this.jawOpen[i] = damp(this.jawOpen[i]!, jaw, s.state === 'recover' ? 34 : 22, dt)
      this.squat[i] = damp(this.squat[i]!, squat, 22, dt)
      this.stretch[i] = damp(this.stretch[i]!, stretch, 30, dt)
      const l = this.lean[i]!, jw = this.jawOpen[i]!, sq = this.squat[i]!, st = this.stretch[i]!
      const turn = Math.atan2(Math.sin(s.yaw - s.pyaw), Math.cos(s.yaw - s.pyaw))
      rig.position.set(lerp(s.px, s.x, alpha), lerp(s.py, s.y, alpha), lerp(s.pz, s.z, alpha))
      rig.rotation.y = s.pyaw + turn * alpha
      const scale = 1.2 * grow * (1 + s.flash * 0.1)
      // Squash and stretch along the body's own axes: short and wide while coiled, long on the lunge
      rig.scale.set(scale * (1 + sq * 0.35 - st * 0.08), scale * (1 - sq * 0.25 - st * 0.1), scale * (1 + st * 0.18))
      const step = s.stride * 4.2, swing = s.state === 'chase' ? 0.75 : 0.06, moving = s.state === 'chase' ? 1 : 0
      this.legs[0].rotation.x = Math.sin(step) * swing; this.legs[1].rotation.x = -Math.sin(step) * swing
      this.torso.position.y = 0.46 - sq + Math.abs(Math.sin(step)) * 0.05 * moving + idle * 0.012
      this.torso.rotation.x = l - s.flash * 0.12
      this.torso.rotation.z = Math.sin(this.clock * 1.7 + i) * 0.015
      this.jaw.rotation.x = jw
      this.head.scale.setScalar(1 + heat * 0.06)
      this.head.rotation.y = s.state === 'chase' ? Math.sin(this.clock * 2.2 + i * 2.3) * 0.12 : 0
      this.place(n)
      // Two afterimages trailing the lunge, fading with distance
      if (s.state === 'lunge' || (s.state === 'recover' && t < 0.08)) {
        for (let k = 1; k <= 2; k++) {
          if (g2 >= this.ghosts.instanceMatrix.count) break
          const d = k * 0.62, gx = lerp(s.px, s.x, alpha) - Math.sin(s.yaw) * d, gz = lerp(s.pz, s.z, alpha) - Math.cos(s.yaw) * d, gy = lerp(s.py, s.y, alpha)
          this.ghostPose.position.set(gx, gy, gz); this.ghostPose.rotation.set(0, s.yaw, 0); this.ghostPose.scale.setScalar(1); this.ghostPose.updateMatrix()
          this.ghosts.setMatrixAt(g2, this.ghostPose.matrix)
          const fade = k === 1 ? 0.55 : 0.26
          this.ghosts.setColorAt(g2++, this.color.setRGB(1.0 * fade, 0.42 * fade, 0.22 * fade))
        }
      }
      hitTint(this.color, HULL, s.flash, s.ripe, this.clock); this.hull.setColorAt(n, this.color)
      this.fins.setColorAt(n, this.color.copy(new THREE.Color(0x23272a)).lerp(HOT, heat * 0.35))
      this.skull.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, s.flash * 0.8))
      this.ember.setColorAt(n, this.color.copy(HOT).multiplyScalar(Math.min(1, 0.3 + heat * 1.1)))
      n++
    }
    this.finish(n)
    this.dust.end()
    this.ghosts.count = g2
    if (g2) { this.ghosts.instanceMatrix.needsUpdate = true; this.ghosts.instanceColor!.needsUpdate = true }
  }

  override dispose(): void { super.dispose(); this.dust.dispose(); this.ghosts.geometry.dispose(); (this.ghosts.material as THREE.Material).dispose(); this.ghosts.dispose() }
}
