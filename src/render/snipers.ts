import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BLINK, RIFLE, type Sniper } from '../sim/sniper'
import { FxPool } from './fx'
import { SHOT_COLOR } from './gunners'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const SNIPER_COLOR = 0xb7a071
const HULL = new THREE.Color(SNIPER_COLOR), HIP = 1.1
const FLASH = new THREE.Color(0xffb0a0), SMOKE = new THREE.Color(0x7c8690)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Sand coloured under a hooded cloak, on three legs like a tripod, with a rifle longer than itself and one pale eye. */
export class SniperView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly flaps: THREE.Object3D[] = []
  private readonly gun = new THREE.Object3D()
  private readonly bolt = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly legs: THREE.Object3D[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly cloaks: THREE.InstancedMesh[] = []
  private readonly eye: THREE.InstancedMesh
  private readonly tip: THREE.InstancedMesh
  private readonly glint: THREE.InstancedMesh
  private readonly shutter: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly look = new THREE.Vector3()
  private readonly fx: FxPool
  private readonly brace: Float32Array
  private readonly rec: Float32Array
  private readonly recVel: Float32Array
  private readonly lastState: string[] = []
  private clock = 0
  /** Lines of fire. Not part of the figure. */
  readonly lines = new THREE.Group()
  private readonly rays: { line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = []

  constructor(count: number) {
    super(count, 0.6)
    this.rig.add(this.torso); this.torso.position.y = HIP; this.torso.add(this.gun, this.head)
    this.head.position.set(0, 2.4 - HIP, 0); this.gun.position.set(0, RIFLE.up - HIP, 0)
    this.hull = this.add(mergeGeometries([new THREE.ConeGeometry(0.34, 0.62, 6).rotateX(-0.25).translate(0, 1.38, -0.1), box(0.62, 0.12, 0.3, 0, 0.82, 0)].map(plain))!, flat(), this.torso)
    // The lower cloak is three hanging panels on their own joints, so it can billow, sway and settle
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Object3D(); f.position.set(0, 0.95, -0.05); this.torso.add(f); this.flaps.push(f)
      const start = (i * Math.PI * 2) / 3, span = (Math.PI * 2) / 3 - 0.07
      this.cloaks.push(this.add(new THREE.ConeGeometry(0.52, 1.15, 2, 1, true, start, span).translate(0, 0.42 - 0.95, 0), flat(), f))
    }
    this.add(mergeGeometries([
      box(0.1, 0.17, 0.75, 0.16, 0, 0.1), box(0.055, 0.055, 1.35, 0.1, 0.02, 0.95), box(0.08, 0.1, 0.4, 0.14, 0.17, 0.25), box(0.1, 0.1, 0.16, 0.1, 0.02, 1.55),
      box(0.04, 0.4, 0.04, 0.02, -0.2, 0.95, 0.25), box(0.04, 0.4, 0.04, 0.18, -0.2, 0.95, 0.25),
      // Scope tube along the top of the rifle
      box(0.07, 0.07, 0.52, 0.1, 0.21, 0.42), box(0.03, 0.1, 0.05, 0.1, 0.15, 0.24), box(0.03, 0.1, 0.05, 0.1, 0.15, 0.6),
    ].map(plain))!, flat(0x23272a), this.gun)
    this.bolt.position.set(0.22, 0.05, 0.3); this.gun.add(this.bolt)
    this.add(box(0.07, 0.07, 0.16, 0, 0, 0), flat(0x6b7378), this.bolt)
    // Scope glint: the "someone is watching you" point
    this.glint = this.add(new THREE.IcosahedronGeometry(0.05, 0), new THREE.MeshBasicMaterial(), this.gun)
    this.glint.position.set(0.1, 0.21, 0.7)
    this.tip = this.add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8).rotateX(Math.PI / 2).translate(0.14, 0.17, 0.47), new THREE.MeshBasicMaterial(), this.gun)
    this.eye = this.add(new THREE.IcosahedronGeometry(0.25, 1), flat(), this.head)
    // A shutter over the eye during the last blink, so the shot reads without tinting the eye
    this.shutter = this.add(new THREE.TorusGeometry(0.27, 0.04, 5, 14).translate(0, 0, 0.18), flat(), this.head)
    for (let i = 0; i < 3; i++) {
      const hip = new THREE.Object3D(), leg = new THREE.Object3D(); hip.rotation.y = (i * Math.PI * 2) / 3; hip.position.y = HIP
      this.rig.add(hip); hip.add(leg); this.legs.push(leg)
      this.add(mergeGeometries([box(0.11, 0.62, 0.12, 0, -0.2, 0.28, -0.75), box(0.08, 0.72, 0.08, 0, -0.72, 0.5, 0.05), box(0.16, 0.05, 0.2, 0, -1.07, 0.5)])!, flat(0x34383c), leg)
    }
    const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), ball = new THREE.IcosahedronGeometry(1, 1)
    for (let i = 0; i < count; i++) {
      this.hull.setColorAt(i, HULL); for (const c of this.cloaks) c.setColorAt(i, HULL); this.eye.setColorAt(i, HEAD); this.tip.setColorAt(i, HEAD); this.glint.setColorAt(i, HEAD); this.shutter.setColorAt(i, new THREE.Color(0x23272a))
      const line = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, depthWrite: false, fog: false })), spot = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, fog: false }))
      line.frustumCulled = spot.frustumCulled = line.visible = spot.visible = false; this.rays.push({ line, spot }); this.lines.add(line, spot)
    }
    this.brace = new Float32Array(count); this.rec = new Float32Array(count); this.recVel = new Float32Array(count)
    this.fx = new FxPool(Math.max(16, count * 8), new THREE.OctahedronGeometry(1, 0), 0.85)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Sniper[], aim: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    all.forEach((m, i) => {
      const { line, spot } = this.rays[i]!, r = m.ray, hot = m.attacking && m.time > aim - BLINK
      line.visible = spot.visible = m.attacking
      if (!m.alive) { this.lastState[i] = m.state; return }
      if (m.attacking) {
        // Thin while it follows you, then thick and blinking: the shot is next
        const w = hot ? 0.045 : 0.014
        line.position.set(r.x, r.y, r.z); line.lookAt(this.look.set(r.x + r.dx, r.y + r.dy, r.z + r.dz)); line.scale.set(w, w, r.length)
        line.material.opacity = hot ? (Math.sin(m.time * 75) > 0 ? 1 : 0.35) : 0.6
        spot.position.set(r.x + r.dx * r.length, r.y + r.dy * r.length, r.z + r.dz * r.length); spot.scale.setScalar(hot ? 0.13 : 0.07)
      }
      const rig = this.rig, id = m.index, idle = Math.sin(this.clock * 1.5 + id * 1.9), prev = this.lastState[i]
      this.lastState[i] = m.state
      let grow = 1, fireNow = false
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.4); grow = back(k) }
      else if (m.state === 'recover' && prev === 'aim') {
        fireNow = true
        this.recVel[id] = 17
        const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
        for (let j = 0; j < 3; j++) this.fx.add(x + Math.sin(m.yaw) * 1.65, y + RIFLE.up, z + Math.cos(m.yaw) * 1.65, 0.14 - j * 0.03, FLASH, 0, m.yaw + j * 0.5, 0, 2.2)
      }
      const x0 = this.rec[id]!, v0 = this.recVel[id]!
      const v = v0 + (-75 * x0 - 12 * v0) * dt
      this.rec[id] = x0 + v * dt; this.recVel[id] = v
      const rec = this.rec[id]!
      this.brace[id] = damp(this.brace[id]!, m.attacking ? 1 : 0, 10, dt)
      const brace = this.brace[id]!
      const heat = hot ? 1 : m.attacking ? 0.2 + 0.5 * Math.min(1, m.time / aim) : 0
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 3, walk = m.state === 'move' ? 1 : 0
      const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
      rig.position.set(x, y, z); rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + m.flash * 0.1))
      // Settles onto its legs to shoot; tripod bobs with the walk
      const sway = Math.sin(this.clock * 1.2 + id) * 0.012 * (1 - brace)
      this.torso.position.y = HIP - brace * 0.16 + Math.abs(Math.sin(step)) * 0.03 * walk + idle * 0.01 * (1 - brace)
      this.torso.rotation.x = brace * 0.06 - rec * 0.18
      this.torso.rotation.z = sway + Math.sin(step) * 0.03 * walk + m.flash * 0.12 * (id % 2 ? 1 : -1)
      // Cloak panels trail behind movement, flutter a little and settle when bracing
      const swingX = -walk * 0.14 - rec * 0.16 + Math.sin(step * 2) * 0.04 * walk - brace * 0.05
      const swingZ = -sway * 1.5 + Math.sin(this.clock * 1.1 + id * 2) * 0.03 * (1 - brace)
      this.flaps.forEach((f, j) => {
        const c = (j * Math.PI * 2) / 3 + Math.PI / 3
        f.rotation.x = swingX * (0.55 + 0.45 * Math.cos(c)) + brace * 0.035 + Math.sin(this.clock * 2.2 + j * 2.1 + id) * 0.022 * (1 - brace)
        f.rotation.z = -swingX * 0.45 * Math.sin(c) + swingZ * 0.45 * Math.cos(c)
        f.scale.setScalar(1 + brace * 0.05 + rec * 0.03)
      })
      this.legs.forEach((leg, j) => {
        leg.rotation.x = Math.sin(step + (j * Math.PI * 2) / 3) * 0.22 * walk + brace * 0.1 * (j === 0 ? -1 : 1)
        leg.position.y = Math.max(0, Math.cos(step + (j * Math.PI * 2) / 3)) * 0.08 * walk
      })
      this.gun.rotation.x = (m.attacking ? -Math.asin(r.dy) : 0.35) + sway * 0.6
      this.gun.position.z = -rec * 0.45
      this.bolt.position.z = 0.3 - (m.state === 'recover' ? Math.sin(Math.min(1, m.time / 0.45) * Math.PI) * 0.16 : 0)
      this.head.scale.setScalar(1 + heat * 0.04)
      this.shutter.scale.setScalar(lerp(1.35, 0.78, Math.max(brace * 0.5, heat)))
      this.glint.scale.setScalar(Math.max(0.01, (m.attacking ? 0.6 + heat * 0.8 : 0.25) * (1 + 0.2 * Math.sin(this.clock * 6 + id))))
      this.place(n)
      hitTint(this.color, HULL, m.flash, m.ripe, this.clock)
      this.hull.setColorAt(n, this.color); for (const c of this.cloaks) c.setColorAt(n, this.color)
      this.eye.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, m.flash * 0.8))
      this.tip.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      this.glint.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      this.shutter.setColorAt(n, this.color.setHex(0x23272a).lerp(HOT, heat))
      n++
      if (m.state === 'recover' && m.time < 0.4) {
        const age = m.time / 0.4
        this.fx.add(x + Math.sin(m.yaw) * (1.55 + age * 0.5), y + RIFLE.up + age * 0.25, z + Math.cos(m.yaw) * (1.55 + age * 0.5), 0.05 + age * 0.12, SMOKE, age, m.yaw, 0)
      }
      void fireNow
    })
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose(); const first = this.rays[0]; first?.line.geometry.dispose(); first?.spot.geometry.dispose(); for (const r of this.rays) { r.line.material.dispose(); r.spot.material.dispose() } }
}
