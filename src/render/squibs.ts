import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Squib } from '../sim/squib'
import { FxPool, hash } from './fx'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const SQUIB_COLOR = 0xe8c500
const HULL = new THREE.Color(SQUIB_COLOR), GAS = new THREE.Color(0xffd27a), CAP = new THREE.Color(0xb3202c)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Low, yellow and quick on four thin legs, with a pale canister strapped on top that swells as the fuse burns. */
export class SquibView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly can = new THREE.Object3D()
  private readonly hips: THREE.Object3D[] = []
  private readonly legs: THREE.Object3D[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly tank: THREE.InstancedMesh
  private readonly cap: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  private readonly jitter: Float32Array
  private readonly brace: Float32Array
  private clock = 0

  constructor(count: number) {
    super(count, 0.5)
    this.rig.add(this.body); this.body.add(this.can)
    this.can.position.y = 0.52
    this.hull = this.add(mergeGeometries([new THREE.CylinderGeometry(0.26, 0.4, 0.28, 6).translate(0, 0.02, 0), box(0.3, 0.16, 0.3, 0, 0.02, 0.32)].map(plain))!, flat(), this.body)
    // Straps and hazard band
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.41, 0.41, 0.07, 6).translate(0, -0.12, 0), box(0.05, 0.42, 0.07, -0.27, 0.32, 0), box(0.05, 0.42, 0.07, 0.27, 0.32, 0), box(0.2, 0.07, 0.05, 0, 0.05, 0.49)].map(plain))!, flat(0x23272a), this.body)
    this.tank = this.add(new THREE.CapsuleGeometry(0.22, 0.12, 3, 8), flat(), this.can)
    // The cap and its fuse nozzle: the glowing tell, kept off the pale canister
    this.cap = this.add(mergeGeometries([new THREE.CylinderGeometry(0.235, 0.235, 0.06, 8), new THREE.CylinderGeometry(0.05, 0.07, 0.1, 6).translate(0, 0.31, 0), new THREE.TorusGeometry(0.235, 0.035, 4, 10).rotateX(Math.PI / 2).translate(0, -0.13, 0)].map(plain))!, flat(), this.can)
    for (let i = 0; i < 4; i++) {
      const hip = new THREE.Object3D(), leg = new THREE.Object3D(); hip.rotation.y = Math.PI / 4 + (i * Math.PI) / 2; hip.position.y = 0.55
      this.rig.add(hip); hip.add(leg); this.hips.push(hip); this.legs.push(leg)
      this.add(mergeGeometries([box(0.07, 0.07, 0.36, 0, 0.02, 0.4), box(0.06, 0.58, 0.06, 0, -0.26, 0.58)])!, flat(0x34383c), leg)
    }
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, HULL); this.tank.setColorAt(i, HEAD); this.cap.setColorAt(i, CAP) }
    this.jitter = new Float32Array(count); this.brace = new Float32Array(count)
    this.fx = new FxPool(Math.max(24, count * 10), new THREE.OctahedronGeometry(1, 0), 0.55)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Squib[], fuse: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    for (const s of all) {
      if (!s.alive) continue
      const rig = this.rig, id = s.index, idle = Math.sin(this.clock * 5 + id * 2.1)
      let grow = 1, heat = 0, squat = 0, swell = 0, shake = 0
      if (s.state === 'spawn') { const k = Math.min(1, s.time / 0.4); grow = back(k); squat = -0.15 * Math.sin(k * Math.PI) }
      // Blinks faster and faster, and the canister swells on every flash
      else if (s.state === 'fuse') {
        const k = Math.min(1, s.time / fuse)
        heat = Math.sin((5 + 26 * k * k) * k * 4) > 0 ? 1 : 0.15
        squat = 0.14 * Math.min(1, k * 4)
        swell = (0.05 + 0.16 * heat) * (0.35 + 0.65 * k)
        shake = 0.035 * k
      }
      this.brace[id] = damp(this.brace[id]!, s.state === 'fuse' ? Math.min(1, s.time / (fuse * 0.35)) : 0, 14, dt)
      const brace = this.brace[id]!
      this.jitter[id] = damp(this.jitter[id]!, s.state === 'fuse' ? 1 : 0, 16, dt)
      const jit = this.jitter[id]!
      const turn = Math.atan2(Math.sin(s.yaw - s.pyaw), Math.cos(s.yaw - s.pyaw)), step = s.stride * 5.5, run = s.state === 'chase' ? 1 : 0
      const x = lerp(s.px, s.x, alpha), z = lerp(s.pz, s.z, alpha), y = lerp(s.py, s.y, alpha)
      rig.position.set(x + Math.sin(s.time * 96) * shake, y, z + Math.cos(s.time * 84) * shake)
      rig.rotation.y = s.pyaw + turn * alpha
      rig.rotation.z = Math.sin(s.time * 70 + id) * shake * 0.6 + s.flash * 0.12 * (id % 2 ? 1 : -1)
      rig.scale.setScalar(grow * (1 + s.flash * 0.1))
      const bob = Math.abs(Math.sin(step)) * 0.06 * run
      this.body.position.y = 0.6 - squat + bob + idle * 0.008 * (1 - run)
      this.body.rotation.x = 0.14 * run + idle * 0.02 * (1 - run)
      this.body.rotation.z = Math.sin(s.time * 55 + id) * 0.05 * jit
      this.legs.forEach((leg, i) => {
        const sw = Math.sin(step + (i % 2) * Math.PI) * 0.4 * run
        leg.rotation.x = sw - squat - brace * 0.3
        leg.rotation.z = (i < 2 ? 1 : -1) * brace * 0.15
        // Legs follow the crouch so the feet stay planted
        this.hips[i]!.position.y = 0.55 - squat * 0.75 + bob * 0.5
      })
      this.can.scale.set(1 + swell + Math.sin(s.time * 70) * 0.02 * jit, 1 + swell * 1.3, 1 + swell)
      this.can.rotation.z = Math.sin(s.time * 60 + id) * 0.04 * jit
      this.place(n)
      hitTint(this.color, HULL, s.flash, s.ripe, this.clock); this.hull.setColorAt(n, this.color)
      this.tank.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, s.flash * 0.8))
      this.cap.setColorAt(n, this.color.copy(CAP).lerp(HOT, heat * (0.5 + 0.5 * brace)))
      n++
      // Gas venting from the cap on every flash
      if (s.state === 'fuse' && heat > 0.5) {
        for (let j = 0; j < 2; j++) {
          const k = (s.time * 3 + j * 0.5 + hash(j, id)) % 1
          this.fx.add(x + Math.sin(j * 2.1 + id) * 0.15, y + 0.95 + k * 0.35, z + Math.cos(j * 2.1 + id) * 0.15, 0.05 + k * 0.1, GAS, 0, j, 0)
        }
      }
    }
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose() }
}
