import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { NOZZLE, SPREAD, TANK, type Scorcher } from '../sim/scorcher'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const SCORCHER_COLOR = 0x9c3d22
const BODY = new THREE.Color(SCORCHER_COLOR), HIP = 0.95, PUFFS = 90
const CORE = new THREE.Color(1, 0.82, 0.3), FIRE = new THREE.Color(1, 0.3, 0.05), SMOKE = new THREE.Color(0.28, 0.07, 0.04)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Rust red and heavy on two thick legs, like a diver: a wide nozzle in front, a big pale fuel tank on its back. */
export class ScorcherView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly arm = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly hull: THREE.InstancedMesh
  private readonly tank: THREE.InstancedMesh
  private readonly pilot: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  /** The fire itself. Not part of the figure. */
  readonly flames: THREE.InstancedMesh
  private readonly o = new THREE.Object3D()

  constructor(most: number) {
    super(most, 1)
    this.rig.add(this.body, ...this.legs)
    this.body.position.y = HIP; this.body.add(this.arm); this.arm.position.set(0, NOZZLE.up - HIP, 0.3)
    this.hull = this.add(mergeGeometries([new THREE.CylinderGeometry(0.62, 0.5, 0.95, 8).translate(0, 0.45, 0), new THREE.SphereGeometry(0.42, 8, 5).translate(0, 0.98, 0.08), ...[-1, 1].map((s) => new THREE.SphereGeometry(0.3, 7, 5).translate(s * 0.62, 0.74, 0.05))].map(plain))!, flat(), this.body)
    this.add(mergeGeometries([box(0.56, 0.12, 0.2, 0, 1.02, 0.42), box(0.16, 0.6, 0.16, -0.4, 0.5, -0.5), box(0.16, 0.6, 0.16, 0.4, 0.5, -0.5), new THREE.TorusGeometry(0.58, 0.07, 5, 12).rotateX(Math.PI / 2)].map(plain))!, flat(0x2b3034), this.body)
    this.tank = this.add(new THREE.CapsuleGeometry(TANK.radius - 0.04, 0.42, 4, 10).translate(0, TANK.up - HIP, -TANK.back), flat(), this.body)
    this.add(mergeGeometries([new THREE.TorusGeometry(TANK.radius, 0.045, 5, 14).rotateX(Math.PI / 2).translate(0, TANK.up - HIP + 0.2, -TANK.back), new THREE.TorusGeometry(TANK.radius, 0.045, 5, 14).rotateX(Math.PI / 2).translate(0, TANK.up - HIP - 0.2, -TANK.back)])!, flat(0xb3202c), this.body)
    const tube = (r: number, wide: number, l: number, z: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, wide, l, 10).rotateX(Math.PI / 2).translate(0, 0, z)
    this.add(mergeGeometries([tube(0.13, 0.17, 0.6, 0.2), tube(0.25, 0.14, 0.25, 0.6), box(0.17, 0.17, 0.75, -0.55, 0.12, 0.1, 0.35), box(0.17, 0.17, 0.75, 0.55, 0.12, 0.1, 0.35), box(1.15, 0.1, 0.1, 0, 0, 0.42)].map(plain))!, flat(0x2b3034), this.arm)
    this.pilot = this.add(new THREE.ConeGeometry(0.16, 0.34, 7).rotateX(Math.PI / 2).translate(0, 0, 0.82), new THREE.MeshBasicMaterial(), this.arm)
    this.legs.forEach((leg, i) => {
      leg.position.set(i ? 0.32 : -0.32, HIP, 0)
      this.add(mergeGeometries([box(0.34, 0.62, 0.38, 0, -0.35, 0), box(0.42, 0.28, 0.62, 0, -0.8, 0.07)])!, flat(0x34383c), leg)
    })
    for (let i = 0; i < most; i++) { this.hull.setColorAt(i, BODY); this.tank.setColorAt(i, HEAD); this.pilot.setColorAt(i, HOT) }
    this.flames = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, fog: false }), most * PUFFS)
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.flames.frustumCulled = false; this.flames.count = 0; this.flames.setColorAt(0, CORE)
  }

  update(all: readonly Scorcher[], windup: number, burn: number, reach: number, alpha: number, eye: THREE.Vector3): void {
    let n = 0, puffs = 0
    for (const m of all) {
      if (!m.alive) continue
      const rig = this.rig, burning = m.state === 'burn'
      let grow = 1, heat = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.5); grow = k * (2 - k) }
      else if (m.state === 'light') heat = 0.3 + 0.7 * Math.min(1, m.time / windup)
      else if (burning) heat = 1
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 2.6, walk = m.state === 'light' || m.state === 'recover' ? 0.03 : 0.42
      const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), yaw = m.pyaw + turn * alpha
      rig.position.set(x, y, z); rig.rotation.y = yaw; rig.scale.setScalar(grow * (1 + m.flash * 0.02))
      this.body.position.y = HIP + Math.abs(Math.sin(step)) * 0.06; this.body.rotation.z = Math.sin(step) * 0.05
      this.body.rotation.x = burning ? -0.06 + Math.sin(m.time * 60) * 0.008 : 0.06
      this.arm.rotation.x = m.attacking ? -m.tilt : 0.25
      this.legs[0].rotation.x = Math.sin(step) * walk; this.legs[1].rotation.x = -Math.sin(step) * walk
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(BODY).lerp(WHITE, m.flash * 0.55))
      this.tank.setColorAt(n, this.color.copy(HEAD).lerp(HOT, heat))
      this.pilot.setColorAt(n, this.color.setRGB(0.35, 0.16, 0.05).lerp(HOT, heat))
      n++
      if (burning) puffs = this.fire(eye, m, puffs, x, y, z, yaw, reach, Math.min(1, m.time / 0.3), m.time > burn - 0.25 ? Math.min(1, (m.time - burn + 0.25) / 0.25) : 0)
    }
    this.finish(n)
    this.flames.count = puffs; this.flames.visible = puffs > 0
    if (puffs) { this.flames.instanceMatrix.needsUpdate = true; this.flames.instanceColor!.needsUpdate = true }
  }

  /** You can still see out while you burn: nothing this close to your eyes is drawn. Puffs on their way out, from `back` to `front` of the way: exactly the fan that burns. */
  private fire(eye: THREE.Vector3, m: Scorcher, n: number, x: number, y: number, z: number, yaw: number, reach: number, front: number, back: number): number {
    const { o } = this, far = reach - NOZZLE.forward
    for (let i = 0; i < PUFFS; i++) {
      const k = (m.time * 1.9 + i * 0.61803) % 1
      if (k > front || k < back) continue
      const a = Math.sin(i * 12.9898) * SPREAD * 0.92, rise = Math.sin(i * 78.233), d = NOZZLE.forward + far * k
      o.position.set(x + Math.sin(yaw + a * Math.min(1, k * 3)) * d, y + NOZZLE.up + Math.tan(m.tilt) * d + (rise * 0.45 + 0.1) * k + 0.25 * k * k, z + Math.cos(yaw + a * Math.min(1, k * 3)) * d)
      const near = o.position.distanceTo(eye); if (near < 1.3) continue
      o.scale.setScalar(Math.min(1, (near - 1.3) / 1.5) * (0.12 + 0.62 * k) * (1 - k ** 5)); o.rotation.set(i + m.time * 5, i * 2, 0); o.updateMatrix()
      this.flames.setMatrixAt(n, o.matrix)
      this.flames.setColorAt(n++, k < 0.45 ? this.color.copy(CORE).lerp(FIRE, k / 0.45) : this.color.copy(FIRE).lerp(SMOKE, (k - 0.45) / 0.55))
    }
    return n
  }
  override dispose(): void { super.dispose(); this.flames.geometry.dispose(); (this.flames.material as THREE.Material).dispose(); this.flames.dispose() }
}
