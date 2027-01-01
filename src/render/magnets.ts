import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { COIL, type Magnet } from '../sim/magnet'
import { FxPool, hash } from './fx'
import { SHOT_COLOR } from './gunners'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const MAGNET_COLOR = 0x4a5b8c
const BODY = new THREE.Color(MAGNET_COLOR), ARC = new THREE.Color(0xb06a2a), SPARK = new THREE.Color(0xffe08a)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** Slate blue on four stout legs: a horseshoe magnet on its back and a big pale coil on each side. Rings close in on it while it pulls. */
export class MagnetView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly coils = new THREE.Object3D()
  private readonly legs: THREE.Object3D[] = []
  private readonly hull: THREE.InstancedMesh
  private readonly weak: THREE.InstancedMesh
  private readonly rings2: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  private readonly spin: Float32Array
  private readonly brace: Float32Array
  private readonly pop: Float32Array
  private readonly lastState: string[] = []
  private clock = 0
  /** Rings along the floor that run inwards during the pull. */
  readonly field = new THREE.Group()
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []

  constructor(count: number) {
    super(count, 1.5)
    this.rig.add(this.body, this.coils)
    this.hull = this.add(mergeGeometries([box(1.7, 0.7, 1.6, 0, 1.2, 0), box(1.3, 0.35, 1.2, 0, 1.7, 0)])!, flat(), this.body)
    // The horseshoe: red with steel ends, so its job shows before it does anything
    this.add(mergeGeometries([new THREE.TorusGeometry(0.42, 0.15, 6, 12, Math.PI).translate(0, 2.2, 0)].map(plain))!, flat(0xb3202c), this.body)
    this.add(mergeGeometries([box(0.3, 0.3, 0.3, -0.42, 2.06, 0), box(0.3, 0.3, 0.3, 0.42, 2.06, 0)])!, flat(0xc3cace), this.body)
    this.weak = this.add(mergeGeometries([-1, 1].map((s) => plain(new THREE.IcosahedronGeometry(COIL.radius - 0.02, 1).translate(s * COIL.side, COIL.up, 0))))!, flat(), this.coils)
    // Decorative coil rings: these take the charge glow
    this.rings2 = this.add(mergeGeometries([-1, 1].flatMap((s) => [-0.17, 0.02].map((o) => new THREE.TorusGeometry(0.4, 0.04, 5, 14).rotateY(Math.PI / 2).translate(s * (COIL.side + o), COIL.up, 0))))!, flat(), this.coils)
    for (let i = 0; i < 4; i++) {
      const joint = new THREE.Object3D(); joint.rotation.y = Math.PI / 4 + (i * Math.PI) / 2
      this.rig.add(joint); this.legs.push(joint)
      this.add(mergeGeometries([box(0.3, 0.28, 0.6, 0, 1, 1), box(0.28, 0.95, 0.28, 0, 0.52, 1.25), box(0.5, 0.14, 0.5, 0, 0.07, 1.27)])!, flat(0x34383c), joint)
    }
    for (let i = 0; i < count; i++) { this.hull.setColorAt(i, BODY); this.weak.setColorAt(i, HEAD); this.rings2.setColorAt(i, ARC) }
    const ring = new THREE.RingGeometry(0.955, 1, 56).rotateX(-Math.PI / 2)
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
      m.visible = false; this.rings.push(m); this.field.add(m)
    }
    this.spin = new Float32Array(count); this.brace = new Float32Array(count); this.pop = new Float32Array(count)
    this.fx = new FxPool(Math.max(24, count * 12), new THREE.OctahedronGeometry(1, 0), 0.8)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Magnet[], windup: number, reach: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    for (const r of this.rings) r.visible = false
    for (const m of all) {
      if (!m.alive) { this.lastState[m.index] = m.state; continue }
      const rig = this.rig, pulling = m.state === 'pull', id = m.index, prev = this.lastState[id]
      this.lastState[id] = m.state
      const idle = Math.sin(this.clock * 1.7 + id * 2)
      let grow = 1, heat = 0, burst = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.5); grow = back(k) }
      else if (m.state === 'hum') heat = 0.25 + 0.6 * Math.min(1, m.time / windup)
      else if (pulling) heat = 1
      else if (m.state === 'recover') {
        burst = Math.sin(Math.min(1, m.time / 0.35) * Math.PI)
        if (prev === 'pull' && this.pop[id]! <= 0) {
          this.pop[id] = 1
          const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
          for (let j = 0; j < 8; j++) {
            const a = (j / 8) * Math.PI * 2
            this.fx.add(x + Math.sin(a) * 1.2, y + 1.2 + Math.cos(a * 2) * 0.5, z + Math.cos(a) * 1.2, 0.14, SPARK, a, a, 0)
          }
        }
      }
      if (m.state !== 'recover') this.pop[id] = 0
      this.brace[id] = damp(this.brace[id]!, m.state === 'hum' ? 0.6 : pulling ? 1 : 0, 12, dt)
      const brace = this.brace[id]!
      const spinTarget = pulling ? 24 : m.state === 'hum' ? 12 : 0
      this.spin[id] = damp(this.spin[id]!, spinTarget, pulling ? 7 : 10, dt)
      const spin = this.spin[id]!
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), step = m.stride * 2.8, walk = m.state === 'walk' ? 1 : 0
      const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
      rig.position.set(x, y, z); rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * (1 + m.flash * 0.02))
      const shake = Math.sin(m.time * 90 + id) * 0.03 * Math.max(heat, brace * 0.5)
      const bob = Math.sin(step * 2) * 0.03 * walk
      this.body.position.set(shake, bob + idle * 0.012, 0)
      // Braced against the pull: leans back, legs dig in, and the coils spin up
      this.body.rotation.x = -pulling * 0.12 - brace * 0.04 + (m.state === 'recover' ? burst * 0.08 : 0)
      this.body.rotation.z = m.flash * 0.1 * (id % 2 ? 1 : -1)
      this.body.scale.set(1 + burst * 0.12, 1 - burst * 0.08, 1 + burst * 0.08)
      this.coils.position.copy(this.body.position)
      this.coils.rotation.y = spin
      this.coils.rotation.z = Math.sin(m.time * 30) * 0.03 * brace
      this.legs.forEach((leg, i) => {
        leg.position.y = Math.max(0, Math.sin(step + (i % 2) * Math.PI)) * 0.16 * walk
        leg.rotation.x = -brace * 0.16 * (pulling || m.state === 'recover' ? 1 : 0.4) + Math.sin(step + i) * 0.12 * walk - burst * 0.12
      })
      this.place(n)
      hitTint(this.color, BODY, m.flash, m.ripe, this.clock); this.hull.setColorAt(n, this.color)
      this.weak.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, m.flash * 0.55))
      this.rings2.setColorAt(n, this.color.copy(ARC).lerp(HOT, heat))
      n++
      // Crackling arcs between the horseshoe poles while it hums or pulls
      if (heat > 0.1) {
        const count = pulling ? 4 : 2
        for (let j = 0; j < count; j++) {
          const age = (m.time * (8 + heat * 8) + hash(j, id) * 0.7) % 1
          if (age > 0.35) continue
          const side = j % 2 ? 1 : -1
          this.fx.add(x + Math.cos(m.yaw) * side * 0.32, y + 2.08 + Math.sin(age * 10) * 0.06, z - Math.sin(m.yaw) * side * 0.32, 0.05, SPARK, 0, m.yaw, age * 2, 2.4)
        }
      }
      if (pulling) this.rings.forEach((r, i) => {
        const k = (m.time * 0.9 + i / this.rings.length) % 1
        r.visible = true; r.position.set(x, y + 0.35, z); r.scale.setScalar(1.5 + (reach - 1.5) * (1 - k)); r.material.opacity = 0.75 * Math.min(1, k * 4)
      })
    }
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.rings[0]!.geometry.dispose(); for (const r of this.rings) r.material.dispose(); this.fx.dispose() }
}
