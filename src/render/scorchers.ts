import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { NOZZLE, SPREAD, TANK, type Scorcher } from '../sim/scorcher'
import { FxPool, hash } from './fx'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const SCORCHER_COLOR = 0x9c3d22
const BODY = new THREE.Color(SCORCHER_COLOR), HIP = 0.95, PUFFS = 90
const CORE = new THREE.Color(1, 0.82, 0.3), FIRE = new THREE.Color(1, 0.3, 0.05), SMOKE = new THREE.Color(0.28, 0.07, 0.04)
const SPARK = new THREE.Color(0xffd37a), MAX_CHAR = 320, MAX_EMBER = 160
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Rust red and heavy on two thick legs, like a diver: a wide nozzle in front, a big pale fuel tank on its back. */
export class ScorcherView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly arm = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly hull: THREE.InstancedMesh
  private readonly tank: THREE.InstancedMesh
  private readonly pilot: THREE.InstancedMesh
  private readonly bell: THREE.InstancedMesh
  private readonly igniter: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  private readonly brace: Float32Array
  private readonly lastState: string[] = []
  private readonly scorches: { x: number; y: number; z: number; s: number; age: number; life: number; rot: number; ea: number; ed: number }[] = []
  private readonly scorchMesh: THREE.InstancedMesh
  private readonly emberMesh: THREE.InstancedMesh
  private readonly o = new THREE.Object3D()
  private clock = 0
  /** The fire itself. Not part of the figure. */
  readonly flames: THREE.InstancedMesh

  constructor(most: number) {
    super(most, 1)
    this.rig.add(this.body, ...this.legs)
    this.body.position.y = HIP; this.body.add(this.arm); this.arm.position.set(0, NOZZLE.up - HIP, 0.3)
    this.hull = this.add(mergeGeometries([new THREE.CylinderGeometry(0.62, 0.5, 0.95, 8).translate(0, 0.45, 0), new THREE.SphereGeometry(0.42, 8, 5).translate(0, 0.98, 0.08), ...[-1, 1].map((s) => new THREE.SphereGeometry(0.3, 7, 5).translate(s * 0.62, 0.74, 0.05))].map(plain))!, flat(), this.body)
    this.add(mergeGeometries([box(0.56, 0.12, 0.2, 0, 1.02, 0.42), box(0.16, 0.6, 0.16, -0.4, 0.5, -0.5), box(0.16, 0.6, 0.16, 0.4, 0.5, -0.5), new THREE.TorusGeometry(0.58, 0.07, 5, 12).rotateX(Math.PI / 2)].map(plain))!, flat(0x2b3034), this.body)
    this.tank = this.add(new THREE.CapsuleGeometry(TANK.radius - 0.04, 0.42, 4, 10).translate(0, TANK.up - HIP, -TANK.back), flat(), this.body)
    this.add(mergeGeometries([new THREE.TorusGeometry(TANK.radius, 0.045, 5, 14).rotateX(Math.PI / 2).translate(0, TANK.up - HIP + 0.2, -TANK.back), new THREE.TorusGeometry(TANK.radius, 0.045, 5, 14).rotateX(Math.PI / 2).translate(0, TANK.up - HIP - 0.2, -TANK.back)])!, flat(0xb3202c), this.body)
    // Fuel hose from the tank to the nozzle mount: shows why the back tank matters
    this.add(mergeGeometries([box(0.08, 0.08, 0.5, 0.32, 0.78, -0.45, 0.5), box(0.08, 0.08, 0.45, 0.3, 0.68, -0.05, 0.9), new THREE.TorusGeometry(0.1, 0.045, 5, 8).rotateY(Math.PI / 2).translate(0.3, 0.66, 0.18)].map(plain))!, flat(0x23272a), this.body)
    const tube = (r: number, wide: number, l: number, z: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, wide, l, 10).rotateX(Math.PI / 2).translate(0, 0, z)
    this.add(mergeGeometries([tube(0.13, 0.17, 0.6, 0.2), tube(0.25, 0.14, 0.25, 0.6), box(0.17, 0.17, 0.75, -0.55, 0.12, 0.1, 0.35), box(0.17, 0.17, 0.75, 0.55, 0.12, 0.1, 0.35), box(1.15, 0.1, 0.1, 0, 0, 0.42)].map(plain))!, flat(0x2b3034), this.arm)
    // Nozzle bell and igniter prong: both glow with the warning, never the pale tank
    this.bell = this.add(new THREE.TorusGeometry(0.27, 0.05, 6, 12).translate(0, 0, 0.73), flat(), this.arm)
    this.igniter = this.add(mergeGeometries([box(0.045, 0.045, 0.3, -0.34, 0.06, 0.64), box(0.045, 0.045, 0.3, 0.34, 0.06, 0.64)].map(plain))!, flat(), this.arm)
    this.pilot = this.add(new THREE.ConeGeometry(0.16, 0.34, 7).rotateX(Math.PI / 2).translate(0, 0, 0.82), new THREE.MeshBasicMaterial(), this.arm)
    this.legs.forEach((leg, i) => {
      leg.position.set(i ? 0.32 : -0.32, HIP, 0)
      this.add(mergeGeometries([box(0.34, 0.62, 0.38, 0, -0.35, 0), box(0.42, 0.28, 0.62, 0, -0.8, 0.07)])!, flat(0x34383c), leg)
    })
    for (let i = 0; i < most; i++) { this.hull.setColorAt(i, BODY); this.tank.setColorAt(i, HEAD); this.pilot.setColorAt(i, HOT); this.bell.setColorAt(i, new THREE.Color(0x2b3034)); this.igniter.setColorAt(i, new THREE.Color(0x2b3034)) }
    this.flames = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, fog: false }), most * PUFFS)
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.flames.frustumCulled = false; this.flames.count = 0; this.flames.setColorAt(0, CORE)
    this.fx = new FxPool(Math.max(32, most * 10), new THREE.OctahedronGeometry(1, 0), 0.85)
    this.group.add(this.fx.mesh)
    const burn = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2)
    // Two charred layers per mark (soot core and brown scorched rim), plus an ember that cools at the edge
    this.scorchMesh = new THREE.InstancedMesh(burn,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), MAX_CHAR)
    this.scorchMesh.frustumCulled = false; this.scorchMesh.count = 0; this.scorchMesh.setColorAt(0, new THREE.Color(0x120d0b))
    this.emberMesh = new THREE.InstancedMesh(burn,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAX_EMBER)
    this.emberMesh.frustumCulled = false; this.emberMesh.count = 0; this.emberMesh.setColorAt(0, new THREE.Color(0xff8a30)); this.emberMesh.visible = false
    this.group.add(this.scorchMesh, this.emberMesh)
    this.brace = new Float32Array(most)
  }

  update(all: readonly Scorcher[], windup: number, burn: number, reach: number, alpha: number, eye: THREE.Vector3, dt: number): void {
    let n = 0, puffs = 0
    this.clock += dt
    this.fx.begin()
    for (const m of all) {
      if (!m.alive) { this.lastState[m.index] = m.state; continue }
      const rig = this.rig, burning = m.state === 'burn', id = m.index, prev = this.lastState[id]
      this.lastState[id] = m.state
      const idle = Math.sin(this.clock * 1.4 + id * 2.1)
      let grow = 1, heat = 0, sputter = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.5); grow = back(k) }
      else if (m.state === 'light') {
        const k = Math.min(1, m.time / windup); heat = 0.3 + 0.7 * k
        // Igniter sputters before catching: sparks, then the nozzle flares
        sputter = k < 0.6 ? (Math.sin(m.time * 55 + id) > 0.35 ? 1 : 0.1) : 1
      } else if (burning) heat = 1
      if (prev === 'light' && burning) {
        const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
        for (let j = 0; j < 5; j++) {
          const a = (j / 5) * Math.PI * 2
          this.fx.add(x + Math.sin(m.yaw) * (NOZZLE.forward + 0.2) + Math.cos(a) * 0.2, y + NOZZLE.up + Math.sin(a) * 0.15, z + Math.cos(m.yaw) * (NOZZLE.forward + 0.2) + Math.sin(a) * 0.2, 0.1, SPARK, a, m.yaw, 0)
        }
      }
      this.brace[id] = damp(this.brace[id]!, m.attacking ? 1 : 0, 10, dt)
      const brace = this.brace[id]!
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 2.6, walk = m.state === 'light' || m.state === 'recover' ? 0.03 : 0.42
      const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), yaw = m.pyaw + turn * alpha
      rig.position.set(x, y, z); rig.rotation.y = yaw; rig.scale.setScalar(grow * (1 + m.flash * 0.02))
      const judder = burning ? Math.sin(m.time * 34 + id) * 0.012 : 0
      this.body.position.y = HIP + Math.abs(Math.sin(step)) * 0.06 * (walk > 0.1 ? 1 : 0) + idle * 0.015 * (1 - brace)
      this.body.rotation.z = Math.sin(step) * 0.05 + judder
      this.body.rotation.x = burning ? -0.07 + Math.sin(m.time * 60) * 0.008 : 0.06 * (1 - brace * 0.5)
      this.body.rotation.z += m.flash * 0.1 * (id % 2 ? 1 : -1)
      // Upper body leads the sweep a little, legs follow
      this.body.rotation.y = -m.tilt * 0.18 - brace * 0.06
      this.arm.rotation.x = (m.attacking ? -m.tilt : 0.25) + (burning ? Math.sin(m.time * 42) * 0.02 - 0.03 : 0)
      this.arm.position.z = 0.3 - (burning ? 0.04 : 0) - brace * 0.03
      this.legs[0].rotation.x = Math.sin(step) * walk; this.legs[1].rotation.x = -Math.sin(step) * walk
      this.legs[0].rotation.z = 0.12 * brace; this.legs[1].rotation.z = -0.12 * brace
      this.place(n)
      hitTint(this.color, BODY, m.flash, m.ripe, this.clock); this.hull.setColorAt(n, this.color)
      this.tank.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, m.flash * 0.8))
      this.bell.setColorAt(n, this.color.setHex(0x2b3034).lerp(HOT, heat * (0.4 + 0.6 * sputter)))
      this.igniter.setColorAt(n, this.color.setHex(0x2b3034).lerp(HOT, Math.max(heat, m.state === 'light' ? sputter : 0)))
      this.pilot.setColorAt(n, this.color.copy(HOT).multiplyScalar(0.25 + 0.85 * Math.max(heat, m.state === 'light' ? sputter : 0)))
      n++
      if (burning) puffs = this.fire(eye, m, puffs, x, y, z, yaw, reach, Math.min(1, m.time / 0.3), m.time > burn - 0.25 ? Math.min(1, (m.time - burn + 0.25) / 0.25) : 0)
    }
    this.finish(n)
    this.flames.count = puffs; this.flames.visible = puffs > 0
    if (puffs) { this.flames.instanceMatrix.needsUpdate = true; this.flames.instanceColor!.needsUpdate = true }
    this.fx.end()
    // Age and redraw the scorch marks left on the floor: scorched rim, soot core, and a cooling ember at the edge
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const s = this.scorches[i]!; s.age += dt
      if (s.age >= s.life) this.scorches.splice(i, 1)
    }
    let ci = 0, ei = 0
    const o = this.o
    for (const s of this.scorches) {
      const grow = 0.6 + 0.4 * Math.min(1, s.age * 4), fade = Math.min(1, (s.life - s.age) * 1.5)
      if (ci + 2 <= MAX_CHAR) {
        o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.rot, 0); o.scale.set(s.s * 1.2 * grow, 1, s.s * 1.2 * grow); o.updateMatrix()
        this.scorchMesh.setMatrixAt(ci, o.matrix); this.scorchMesh.setColorAt(ci++, this.color.setHex(0x3f2114).multiplyScalar(fade))
        o.rotation.set(0, s.rot + 0.45, 0); o.scale.set(s.s * grow, 1, s.s * grow); o.updateMatrix()
        this.scorchMesh.setMatrixAt(ci, o.matrix); this.scorchMesh.setColorAt(ci++, this.color.setHex(0x120d0b).multiplyScalar(fade))
      }
      if (s.age < 0.95 && ei < MAX_EMBER) {
        const ember = 1 - s.age / 0.95, es = s.s * 0.26 * ember * grow + 0.012
        o.position.set(s.x + Math.sin(s.ea) * s.s * s.ed, s.y + 0.006, s.z + Math.cos(s.ea) * s.s * s.ed)
        o.rotation.set(0, s.rot, 0); o.scale.set(es, 1, es); o.updateMatrix()
        this.emberMesh.setMatrixAt(ei, o.matrix); this.emberMesh.setColorAt(ei++, this.color.setHex(0xff8a30).multiplyScalar(0.3 + 0.7 * ember))
      }
    }
    this.scorchMesh.count = ci; this.scorchMesh.instanceMatrix.needsUpdate = true; this.scorchMesh.instanceColor!.needsUpdate = true
    this.emberMesh.count = ei; this.emberMesh.visible = ei > 0
    if (ei) { this.emberMesh.instanceMatrix.needsUpdate = true; this.emberMesh.instanceColor!.needsUpdate = true }
  }

  /** You can still see out while you burn: nothing this close to your eyes is drawn. Puffs on their way out, from `back` to `front` of the way: exactly the fan that burns. */
  private fire(eye: THREE.Vector3, m: Scorcher, n: number, x: number, y: number, z: number, yaw: number, reach: number, front: number, back: number): number {
    const { o } = this, far = reach - NOZZLE.forward
    for (let i = 0; i < PUFFS; i++) {
      const k = (m.time * 1.9 + i * 0.61803) % 1
      if (k > front || k < back) continue
      const a = Math.sin(i * 12.9898) * SPREAD * 0.92, rise = Math.sin(i * 78.233), d = NOZZLE.forward + far * k
      const px = x + Math.sin(yaw + a * Math.min(1, k * 3)) * d, pz = z + Math.cos(yaw + a * Math.min(1, k * 3)) * d, py = y + NOZZLE.up + Math.tan(m.tilt) * d + (rise * 0.45 + 0.1) * k + 0.25 * k * k
      if (i % 23 === 0 && this.scorches.length < MAX_EMBER) this.scorches.push({ x: px, y: y + 0.045, z: pz, s: 0.35 + 0.45 * k, age: 0, life: 3.5 + hash(i, m.index) * 2, rot: hash(i, 3 + m.index) * Math.PI * 2, ea: hash(i, 7 + m.index) * Math.PI * 2, ed: 0.2 + hash(i, 9 + m.index) * 0.45 })
      o.position.set(px, py, pz)
      const near = o.position.distanceTo(eye); if (near < 1.3) continue
      o.scale.setScalar(Math.min(1, (near - 1.3) / 1.5) * (0.12 + 0.62 * k) * (1 - k ** 5)); o.rotation.set(i + m.time * 5, i * 2, 0); o.updateMatrix()
      this.flames.setMatrixAt(n, o.matrix)
      this.flames.setColorAt(n++, k < 0.45 ? this.color.copy(CORE).lerp(FIRE, k / 0.45) : this.color.copy(FIRE).lerp(SMOKE, (k - 0.45) / 0.55))
    }
    return n
  }
  override dispose(): void { super.dispose(); this.flames.geometry.dispose(); (this.flames.material as THREE.Material).dispose(); this.flames.dispose(); this.fx.dispose(); this.scorchMesh.geometry.dispose(); (this.scorchMesh.material as THREE.Material).dispose(); this.scorchMesh.dispose(); (this.emberMesh.material as THREE.Material).dispose(); this.emberMesh.dispose() }
}
