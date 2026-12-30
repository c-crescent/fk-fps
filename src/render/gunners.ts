import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MUZZLE, type Gunner } from '../sim/gunner'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

const HULL = new THREE.Color(0x2b55d4)
export const SHOT_COLOR = 0xe3123a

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
  private readonly color = new THREE.Color()

  constructor(count: number) {
    super(count, 0.5)
    this.rig.add(this.torso)
    this.torso.position.y = HIP
    this.torso.add(this.gun, this.head)
    this.head.position.set(0, 0.97, 0)
    this.gun.position.set(0, MUZZLE.up - HIP, 0.1); this.orb.position.set(0, 0, MUZZLE.forward - 0.02); this.gun.add(this.orb)
    this.hull = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.34, 0.16, 0.7, 5).translate(0, 0.3, 0), box(0.86, 0.13, 0.26, 0, 0.56, -0.05)])!, flat(), this.torso)
    this.add(mergeGeometries([box(0.17, 0.17, 0.42, 0, 0, 0.2), box(0.09, 0.09, 0.3, 0, 0, 0.52)])!, flat(0x23272a), this.gun)
    this.legs.forEach((leg, i) => {
      const hip = new THREE.Object3D(); hip.rotation.y = (i * Math.PI * 2) / 3; hip.position.y = HIP; hip.scale.y = HIP / 0.85
      this.rig.add(hip); hip.add(leg)
      this.add(mergeGeometries([box(0.1, 0.5, 0.1, 0, -0.18, 0.2, -0.75), box(0.08, 0.52, 0.08, 0, -0.58, 0.38, 0.05)])!, flat(0x34383c), leg)
    })
    this.skull = this.add(new THREE.IcosahedronGeometry(0.28, 1), flat(), this.head)
    this.add(new THREE.IcosahedronGeometry(0.24, 1), new THREE.MeshBasicMaterial({ color: SHOT_COLOR }), this.orb)
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.skull.setColorAt(i, HEAD) }
  }

  update(all: readonly Gunner[], windup: number, alpha: number, eyeX: number, eyeY: number, eyeZ: number): void {
    let n = 0
    for (const g of all) {
      if (!g.alive) continue
      const rig = this.rig
      let grow = 1, charge = 0, kick = 0
      if (g.state === 'spawn') { const k = Math.min(1, g.time / 0.4); grow = k * (2 - k) }
      else if (g.state === 'windup') charge = Math.min(1, g.time / windup)
      else if (g.state === 'recover') kick = Math.max(0, 1 - g.time / 0.3)
      const turn = Math.atan2(Math.sin(g.yaw - g.pyaw), Math.cos(g.yaw - g.pyaw))
      const x = lerp(g.px, g.x, alpha), y = lerp(g.py, g.y, alpha), z = lerp(g.pz, g.z, alpha)
      rig.position.set(x, y, z)
      rig.rotation.y = g.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + g.flash * 0.1))
      const step = g.stride * 4
      this.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(step + i * 2.1) * (g.state === 'move' ? 0.22 : 0.03) })
      this.torso.position.y = HIP - charge * 0.12 + Math.sin(step * 2) * 0.02
      this.torso.rotation.x = 0.06 + charge * 0.16 - kick * 0.4
      // The barrel follows you up and down once it can see you
      const aim = g.sees ? -Math.atan2(eyeY - 0.5 - (y + MUZZLE.up), Math.hypot(eyeX - x, eyeZ - z)) : 0.25
      this.gun.rotation.x = Math.max(-0.7, Math.min(0.7, aim)) - this.torso.rotation.x
      this.gun.position.z = 0.1 - kick * 0.2
      this.orb.scale.setScalar(charge ? 0.25 + 0.75 * charge + Math.sin(g.time * 70) * 0.08 : 0.001)
      this.head.scale.setScalar(1 + charge * 0.25)
      this.place(n)
      this.hull.setColorAt(n, this.color.copy(HULL).lerp(WHITE, g.flash * 0.8))
      this.skull.setColorAt(n, this.color.copy(HEAD).lerp(HOT, charge ? 0.35 + 0.65 * charge : 0))
      n++
    }
    this.finish(n)
  }
}
