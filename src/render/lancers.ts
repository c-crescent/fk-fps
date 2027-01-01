import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LANCE, type Lancer } from '../sim/lancer'
import { FxPool } from './fx'
import { SHOT_COLOR } from './gunners'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const LANCER_COLOR = 0xd1478f
const HULL = new THREE.Color(LANCER_COLOR), HIP = 1.5
const FLASH = new THREE.Color(0xffb0a0), SMOKE = new THREE.Color(0x7c8690)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Rose and gaunt, with a long rifle and one big pale lens for a head. Its line shows where the shot will go. */
export class LancerView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly gun = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly bolt = new THREE.Object3D()
  private readonly support = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly hull: THREE.InstancedMesh
  private readonly lens: THREE.InstancedMesh
  private readonly tip: THREE.InstancedMesh
  private readonly iris: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly look = new THREE.Vector3()
  private readonly fx: FxPool
  private readonly brace: Float32Array
  private readonly rec: Float32Array
  private readonly recVel: Float32Array
  private readonly lastState: string[] = []
  private clock = 0
  /** Aiming lines. Not part of the figure. */
  readonly lines = new THREE.Group()
  private readonly rays: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []

  constructor(count: number) {
    super(count, 0.5)
    this.rig.add(this.torso, ...this.legs)
    this.torso.position.y = HIP; this.torso.add(this.gun, this.head, this.support)
    this.head.position.set(0, 1.1, 0); this.gun.position.set(0, LANCE.up - HIP, 0)
    this.support.position.set(-0.17, 0.66, 0.08)
    this.hull = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.3, 0.13, 0.85, 4).rotateY(Math.PI / 4).translate(0, 0.4, 0), box(0.72, 0.1, 0.3, 0, 0.78, -0.02), box(0.12, 0.7, 0.16, 0, 0.55, -0.3, -0.15),
    ].map(plain))!, flat(), this.torso)
    // Left arm: hangs at rest, comes up to hold the rifle when aiming
    this.add(mergeGeometries([box(0.08, 0.08, 0.5, 0, 0, 0.25), box(0.11, 0.11, 0.14, 0, 0, 0.52)]), flat(0x23272a), this.support)
    this.add(mergeGeometries([box(0.12, 0.18, 0.7, 0.2, 0, 0.15), box(0.07, 0.07, 1, 0.1, 0.02, 0.62), box(0.1, 0.24, 0.12, 0.2, -0.16, 0.05)])!, flat(0x23272a), this.gun)
    // Sliding bolt, shown cycling after each shot
    this.bolt.position.set(0.24, 0.05, 0.3); this.gun.add(this.bolt)
    this.add(box(0.07, 0.07, 0.16, 0, 0, 0), flat(0x6b7378), this.bolt)
    this.tip = this.add(box(0.12, 0.12, 0.14, 0.05, 0.02, LANCE.forward), flat(), this.gun)
    this.lens = this.add(new THREE.CylinderGeometry(0.27, 0.27, 0.3, 10).rotateX(Math.PI / 2), flat(), this.head)
    // Shutter ring over the lens: closes as the shot locks
    this.iris = this.add(new THREE.TorusGeometry(0.24, 0.035, 5, 14).translate(0, 0, 0.17), flat(), this.head)
    this.add(mergeGeometries([new THREE.TorusGeometry(0.28, 0.05, 5, 12).translate(0, 0, 0.12), box(0.3, 0.1, 0.36, 0, 0.29, 0)].map(plain))!, flat(0x23272a), this.head)
    this.legs.forEach((leg, i) => {
      leg.position.set(i ? 0.17 : -0.17, HIP, 0)
      this.add(mergeGeometries([box(0.12, 0.8, 0.14, 0, -0.36, 0.08, -0.22), box(0.09, 0.8, 0.1, 0, -1.08, 0.06, 0.22), box(0.14, 0.06, 0.34, 0, -1.46, 0.08)])!, flat(0x34383c), leg)
    })
    const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5)
    for (let i = 0; i < count; i++) {
      this.hull.setColorAt(i, HULL); this.lens.setColorAt(i, HEAD); this.tip.setColorAt(i, HEAD); this.iris.setColorAt(i, new THREE.Color(0x23272a))
      const m = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, depthWrite: false, fog: false }))
      m.frustumCulled = m.visible = false; this.rays.push(m); this.lines.add(m)
    }
    this.brace = new Float32Array(count); this.rec = new Float32Array(count); this.recVel = new Float32Array(count)
    this.fx = new FxPool(Math.max(16, count * 8), new THREE.OctahedronGeometry(1, 0), 0.85)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Lancer[], aim: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    all.forEach((m, i) => {
      const ray = this.rays[i]!, r = m.ray, lock = m.state === 'lock'
      ray.visible = m.attacking
      if (!m.alive) { this.lastState[i] = m.state; return }
      if (m.attacking) {
        // Thick and blinking once it has stopped moving
        const w = lock ? 0.05 : 0.022
        ray.position.set(r.x, r.y, r.z); ray.lookAt(this.look.set(r.x + r.dx, r.y + r.dy, r.z + r.dz)); ray.scale.set(w, w, r.length)
        ray.material.opacity = lock ? (Math.sin(m.time * 70) > 0 ? 1 : 0.5) : 0.7
      }
      const rig = this.rig, id = m.index, idle = Math.sin(this.clock * 1.8 + id * 2.1)
      const prev = this.lastState[i]
      this.lastState[i] = m.state
      let grow = 1, fireNow = false
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.4); grow = back(k) }
      else if (m.state === 'recover') {
        fireNow = prev === 'lock'
        if (fireNow) { this.recVel[id] = 15; for (let j = 0; j < 3; j++) this.fx.add(lerp(m.px, m.x, alpha) + Math.sin(m.yaw) * 1.5, lerp(m.py, m.y, alpha) + LANCE.up + 0.02, lerp(m.pz, m.z, alpha) + Math.cos(m.yaw) * 1.5, 0.14 - j * 0.03, FLASH, 0, m.yaw + j * 0.5, 0, 2.2) }
      }
      const x0 = this.rec[id]!, v0 = this.recVel[id]!
      const v = v0 + (-80 * x0 - 12 * v0) * dt
      this.rec[id] = x0 + v * dt; this.recVel[id] = v
      const rec = this.rec[id]!
      this.brace[id] = damp(this.brace[id]!, m.attacking ? 1 : 0, 12, dt)
      const brace = this.brace[id]!
      const heat = lock ? 1 : m.state === 'aim' ? 0.3 + 0.5 * Math.min(1, m.time / aim) : 0
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 3.4, walk = m.state === 'move' ? 0.4 : 0.04
      rig.position.set(lerp(m.px, m.x, alpha), lerp(m.py, m.y, alpha), lerp(m.pz, m.z, alpha))
      rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + m.flash * 0.1))
      // Stance: feet plant wide and the body settles as the line is held
      this.legs[0].rotation.x = Math.sin(step) * walk; this.legs[1].rotation.x = -Math.sin(step) * walk
      this.legs[0].rotation.z = 0.1 * brace; this.legs[1].rotation.z = -0.1 * brace
      this.torso.position.y = HIP - brace * 0.14 + idle * 0.012 * (1 - brace)
      this.torso.rotation.x = 0.05 + brace * 0.1 - rec * 0.2
      this.torso.rotation.z = idle * 0.01 * (1 - brace) + m.flash * 0.12 * (id % 2 ? 1 : -1)
      // A breathing sway that stills at lock
      const sway = Math.sin(this.clock * 1.3 + id) * 0.012 * (lock ? 0 : 1)
      this.gun.rotation.x = (m.attacking ? -Math.asin(r.dy) - this.torso.rotation.x : 0.3) + sway
      this.gun.rotation.z = sway * 0.5
      this.gun.position.z = -rec * 0.32
      // Off hand: swings up under the barrel as the aim tightens, lags a touch on recoil
      this.support.rotation.x = 0.12 + brace * (this.gun.rotation.x * 0.8 - 0.1) - rec * 0.18
      this.support.rotation.y = brace * 0.46
      this.support.rotation.z = brace * 0.12
      this.support.scale.setScalar(1 + brace * 0.02)
      this.bolt.position.z = 0.3 - (m.state === 'recover' ? Math.sin(Math.min(1, m.time / 0.4) * Math.PI) * 0.16 : 0)
      this.head.scale.setScalar(1 + heat * 0.05)
      // Iris closes over the lens as the aim tightens
      this.iris.scale.setScalar(lerp(1.25, 0.72, Math.max(heat, brace)) + Math.sin(m.time * 50) * (lock ? 0.02 : 0))
      this.place(n)
      hitTint(this.color, HULL, m.flash, m.ripe, this.clock); this.hull.setColorAt(n, this.color)
      this.lens.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, m.flash * 0.8))
      this.tip.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      this.iris.setColorAt(n, this.color.setHex(0x23272a).lerp(HOT, heat))
      n++
      if (m.state === 'recover' && m.time < 0.3) {
        const age = m.time / 0.3
        this.fx.add(lerp(m.px, m.x, alpha) + Math.sin(m.yaw) * (LANCE.forward + 0.2 + age * 0.5), lerp(m.py, m.y, alpha) + LANCE.up + 0.03 + age * 0.2, lerp(m.pz, m.z, alpha) + Math.cos(m.yaw) * (LANCE.forward + 0.2 + age * 0.5), 0.05 + age * 0.1, SMOKE, age, m.yaw, 0)
      }
    })
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose(); this.rays[0]?.geometry.dispose(); for (const m of this.rays) m.material.dispose() }
}
