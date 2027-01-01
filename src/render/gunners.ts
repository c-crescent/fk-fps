import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MUZZLE, type Gunner } from '../sim/gunner'
import { FxPool } from './fx'
import { back, box, CrowdView, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

const HULL = new THREE.Color(0x2b55d4), BAND = new THREE.Color(0x23272a)
export const SHOT_COLOR = 0xe3123a
const FLASH = new THREE.Color(0xffb0a0), SMOKE = new THREE.Color(0x7c8690)

const HIP = 1.45

/** Tall, narrow and blue, so it never reads as a Scrapper. The growing red orb is its warning. */
export class GunnerView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly gun = new THREE.Object3D()
  private readonly orb = new THREE.Object3D()
  private readonly head = new THREE.Object3D()
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly hull: THREE.InstancedMesh
  private readonly skull: THREE.InstancedMesh
  private readonly bands: THREE.InstancedMesh
  private readonly coils: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  /** Per-gunner charge smoothing, recoil spring (position and speed), and last state. */
  private readonly charge: Float32Array
  private readonly rec: Float32Array
  private readonly recVel: Float32Array
  private readonly lastState: string[] = []
  private clock = 0

  constructor(count: number) {
    super(count, 0.5)
    this.rig.add(this.torso)
    this.torso.position.y = HIP
    this.torso.add(this.gun, this.head)
    this.head.position.set(0, 0.97, 0)
    this.gun.position.set(0, MUZZLE.up - HIP, 0.1); this.orb.position.set(0, 0, MUZZLE.forward - 0.02); this.gun.add(this.orb)
    this.hull = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.34, 0.16, 0.7, 5).translate(0, 0.3, 0), box(0.86, 0.13, 0.26, 0, 0.56, -0.05)])!, flat(), this.torso)
    // Charging coils on the shoulders: where the glow goes, not the pale head
    this.coils = this.add(mergeGeometries([box(0.08, 0.3, 0.08, -0.3, 0.6, 0.02), box(0.08, 0.3, 0.08, 0.3, 0.6, 0.02)])!, flat(), this.torso)
    this.add(mergeGeometries([box(0.17, 0.17, 0.42, 0, 0, 0.2), box(0.09, 0.09, 0.3, 0, 0, 0.52)])!, flat(0x23272a), this.gun)
    this.bands = this.add(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 8).rotateX(Math.PI / 2).translate(0, 0, 0.34), flat(), this.gun)
    this.legs.forEach((leg, i) => {
      const hip = new THREE.Object3D(); hip.rotation.y = (i * Math.PI * 2) / 3; hip.position.y = HIP; hip.scale.y = HIP / 0.85
      this.rig.add(hip); hip.add(leg)
      this.add(mergeGeometries([box(0.1, 0.5, 0.1, 0, -0.18, 0.2, -0.75), box(0.08, 0.52, 0.08, 0, -0.58, 0.38, 0.05)])!, flat(0x34383c), leg)
    })
    this.skull = this.add(new THREE.IcosahedronGeometry(0.28, 1), flat(), this.head)
    this.add(new THREE.IcosahedronGeometry(0.24, 1), new THREE.MeshBasicMaterial({ color: SHOT_COLOR }), this.orb)
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.skull.setColorAt(i, HEAD); this.bands.setColorAt(i, BAND); this.coils.setColorAt(i, BAND) }
    this.charge = new Float32Array(count); this.rec = new Float32Array(count); this.recVel = new Float32Array(count)
    this.fx = new FxPool(Math.max(18, count * 8), new THREE.OctahedronGeometry(1, 0), 0.85)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Gunner[], windup: number, alpha: number, dt: number, eyeX: number, eyeY: number, eyeZ: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    for (const g of all) {
      if (!g.alive) { this.lastState[g.index] = g.state; continue }
      const i = g.index, rig = this.rig, idle = Math.sin(this.clock * 2.1 + i * 1.7)
      const prev = this.lastState[i]
      this.lastState[i] = g.state
      let grow = 1, charge = 0, fireNow = false
      if (g.state === 'spawn') { const k = Math.min(1, g.time / 0.4); grow = back(k) }
      else if (g.state === 'windup') charge = Math.min(1, g.time / windup)
      else if (g.state === 'recover') {
        if (prev === 'windup') { this.recVel[i] = 12; fireNow = true }
      }
      this.charge[i] = charge
      // Damped spring for recoil: the barrel jumps back, overshoots forward and settles
      const x0 = this.rec[i]!, v0 = this.recVel[i]!
      const v = v0 + (-70 * x0 - 11 * v0) * dt
      this.rec[i] = x0 + v * dt; this.recVel[i] = v
      const rec = this.rec[i]!
      const turn = Math.atan2(Math.sin(g.yaw - g.pyaw), Math.cos(g.yaw - g.pyaw))
      const x = lerp(g.px, g.x, alpha), y = lerp(g.py, g.y, alpha), z = lerp(g.pz, g.z, alpha)
      rig.position.set(x, y, z)
      rig.rotation.y = g.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + g.flash * 0.1))
      const step = g.stride * 4, moving = g.state === 'move'
      this.legs.forEach((leg, j) => { leg.rotation.x = Math.sin(step + j * 2.1) * (moving ? 0.22 : 0.03) + (moving ? 0 : idle * 0.015) })
      // Brace: tripod splays and torso drops as the orb builds
      this.torso.position.y = HIP - charge * 0.24 - Math.abs(rec) * 0.04 + Math.sin(step * 2) * 0.02 * (moving ? 1 : 0) + idle * 0.015
      this.torso.rotation.x = 0.06 + charge * 0.16 - rec * 0.22
      this.torso.rotation.z = Math.sin(this.clock * 1.4 + i * 2) * 0.012 + g.flash * 0.12 * (i % 2 ? 1 : -1)
      const aim = g.sees ? -Math.atan2(eyeY - 0.5 - (y + MUZZLE.up), Math.hypot(eyeX - x, eyeZ - z)) : 0.25
      this.gun.rotation.x = Math.max(-0.7, Math.min(0.7, aim)) - this.torso.rotation.x
      this.gun.position.z = 0.1 - charge * 0.05 - rec * 0.28
      // The orb swells, then pinches in just before the shot
      const swirl = charge >= 0.86 ? 1 - 0.3 * ((charge - 0.86) / 0.14) : charge
      this.orb.scale.setScalar(Math.max(0.001, swirl * (1 + 0.07 * Math.sin(g.time * 70))))
      this.head.scale.setScalar(1 + charge * 0.05)
      this.head.rotation.y = g.state === 'move' || g.state === 'recover' ? Math.sin(this.clock * 1.9 + i * 2.2) * 0.15 : 0
      this.place(n)
      hitTint(this.color, HULL, g.flash, g.ripe, this.clock); this.hull.setColorAt(n, this.color)
      this.bands.setColorAt(n, this.color.copy(BAND).lerp(HOT, charge))
      this.coils.setColorAt(n, this.color.copy(BAND).lerp(HOT, charge * 0.9))
      this.skull.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, g.flash * 0.8))
      n++
      if (fireNow) {
        // Muzzle flash and a thin smoke wisp on the frame the shot leaves
        const fx = x + Math.sin(g.yaw) * (MUZZLE.forward + 0.15), fz = z + Math.cos(g.yaw) * (MUZZLE.forward + 0.15), fy = y + MUZZLE.up
        for (let j = 0; j < 3; j++) this.fx.add(fx, fy, fz, 0.16 - j * 0.03, FLASH, 0, g.yaw + j * 0.4, 0, 1.8)
      }
      if (g.state === 'recover' && g.time < 0.25) {
        for (let j = 0; j < 2; j++) {
          const age = (g.time * 3 + j * 0.4) % 1
          this.fx.add(x + Math.sin(g.yaw) * (MUZZLE.forward + age * 0.5), y + MUZZLE.up + age * 0.3, z + Math.cos(g.yaw) * (MUZZLE.forward + age * 0.5), 0.06 + age * 0.12, SMOKE, age, g.yaw, 0)
        }
      }
    }
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose() }
}
