import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BEAK, type Shrike } from '../sim/shrike'
import { FxPool, hash } from './fx'
import { back, box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const SHRIKE_COLOR = 0x8fb7d6
const BODY = new THREE.Color(SHRIKE_COLOR), DUST = new THREE.Color(0x9aa3a8), STREAK = new THREE.Color(0xcfe8f5)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** A steel bird: pale blue with black wing tips, a forked tail and a long dark beak. Its beak glows when it is about to dive. */
export class ShrikeView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly wings = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly tips = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly tail = new THREE.Object3D()
  private readonly talons = new THREE.Object3D()
  private readonly jaw = new THREE.Object3D()
  private readonly hull: THREE.InstancedMesh
  private readonly head: THREE.InstancedMesh
  private readonly beak: THREE.InstancedMesh
  private readonly mandible: THREE.InstancedMesh
  private readonly jawOpen = new Map<number, number>()
  private readonly feathers: THREE.InstancedMesh[]
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  private readonly lastState: string[] = []
  private clock = 0

  constructor(count: number) {
    super(count, 0.45)
    this.rig.add(this.body)
    this.body.position.y = BEAK.up; this.body.add(...this.wings, this.tail, this.talons, this.jaw)
    this.hull = this.add(mergeGeometries([new THREE.CylinderGeometry(0.19, 0.06, 0.8, 6).rotateX(Math.PI / 2).translate(0, 0, -0.05)].map(plain))!, flat(), this.body)
    this.head = this.add(new THREE.IcosahedronGeometry(BEAK.radius - 0.01, 1).translate(0, 0, BEAK.forward), flat(), this.body)
    // Dark beak and brow: takes the warning glow, never the pale head. Lower mandible hangs on its own joint so the beak opens
    this.beak = this.add(mergeGeometries([new THREE.ConeGeometry(0.09, 0.45, 5).rotateX(Math.PI / 2).translate(0, -0.02, BEAK.forward + 0.38), box(0.44, 0.07, 0.08, 0, 0.05, BEAK.forward + 0.13)].map(plain))!, flat(), this.body)
    this.jaw.position.set(0, -0.075, BEAK.forward + 0.28)
    this.mandible = this.add(new THREE.ConeGeometry(0.06, 0.36, 4).rotateX(Math.PI / 2).translate(0, 0, 0.18), flat(), this.jaw)
    // Forked tail on its own joint, so it can spread in a dive
    this.tail.position.set(0, 0.02, -0.45)
    this.add(mergeGeometries([box(0.07, 0.03, 0.42, -0.09, 0, -0.15), box(0.07, 0.03, 0.42, 0.09, 0, -0.15)])!, flat(0x23272a), this.tail)
    // Talons that drop out for the dive
    this.talons.position.set(0, -0.1, 0.12); this.talons.scale.setScalar(0.001)
    this.add(mergeGeometries([box(0.04, 0.16, 0.04, -0.09, -0.06, 0), box(0.04, 0.16, 0.04, 0.09, -0.06, 0), box(0.11, 0.04, 0.14, -0.09, -0.13, 0.03), box(0.11, 0.04, 0.14, 0.09, -0.13, 0.03)])!, flat(0x23272a), this.talons)
    const wing = (s: number, pts: [number, number][], dx = 0): THREE.BufferGeometry => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2((x - dx) * s, -z))), { depth: 0.03, bevelEnabled: false }).rotateX(-Math.PI / 2)
    this.feathers = this.wings.map((w, i) => {
      const s = i ? 1 : -1; w.position.set(s * 0.12, 0.06, 0.1)
      // Outer wingtip hangs off its own joint, so a beat lags at the tip and the tip folds in a dive
      const tip = this.tips[i]!; tip.position.set(s * 0.58, 0, 0); w.add(tip)
      this.add(wing(s, [[0.6, 0.1], [1.2, -0.42], [0.55, -0.2]], 0.58), flat(0x23272a), tip)
      return this.add(wing(s, [[0, 0.22], [0.62, 0.12], [0.58, -0.2], [0, -0.28]]), flat(), w)
    })
    for (let i = 0; i < count; i++) {
      this.hull.setColorAt(i, BODY); this.head.setColorAt(i, HEAD); this.beak.setColorAt(i, new THREE.Color(0x23272a)); this.mandible.setColorAt(i, new THREE.Color(0x23272a))
      for (const f of this.feathers) f.setColorAt(i, BODY)
    }
    this.fx = new FxPool(Math.max(16, count * 10), new THREE.OctahedronGeometry(1, 0), 0.65)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Shrike[], windup: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    for (const m of all) {
      if (!m.alive) { this.lastState[m.index] = m.state; continue }
      const i = m.index, prev = this.lastState[i]
      this.lastState[i] = m.state
      const rig = this.rig, x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw))
      const idle = Math.sin(this.clock * 2 + i * 1.8)
      let heat = 0, flap = Math.sin(m.stride * 13 + i * 1.7) * 0.5 + 0.1, fold = 0, shake = 0, rear = 0, talon = 0, spread = 1, grow = 1, lag = 0, open = 0
      if (m.state === 'spawn') { const k = Math.min(1, m.time / 0.4); grow = back(k) }
      else if (m.state === 'mark') {
        const k = Math.min(1, m.time / windup)
        heat = 0.35 + 0.65 * k; flap = Math.sin(m.stride * 34 + i * 1.3) * 0.55 + 0.35
        rear = 0.38 * k; talon = k > 0.8 ? (k - 0.8) / 0.2 : 0; spread = 1 + 0.5 * k; open = 0.55 * k
      } else if (m.state === 'dive') {
        heat = 1; flap = 0.1; fold = 1.05; talon = 1; spread = 1.35; open = 0.3
        // Thin speed streaks behind the dive
        const age = (m.time * 6 + i * 0.3) % 1
        this.fx.add(x - Math.sin(m.yaw) * (0.4 + age), y + 0.1 + age * 0.2, z - Math.cos(m.yaw) * (0.4 + age), 0.05, STREAK, 0, m.yaw, 0, 3)
      } else if (m.state === 'stuck') {
        // Impact beat, then the struggle to pull free
        flap = Math.sin(m.stride * 40 + i) * 0.4 + 0.5; shake = Math.sin(m.stride * 50) * 0.08; spread = 1.4; talon = 1; open = 0.32 + 0.1 * Math.sin(m.stride * 30 + i)
        if (prev === 'dive') for (let j = 0; j < 5; j++) {
          const a = (j / 5) * Math.PI * 2 + hash(j, i)
          this.fx.add(x + Math.sin(a) * 0.3, y + 0.06, z + Math.cos(a) * 0.3, 0.14, DUST, 0, a, 0)
        }
      } else if (m.state === 'climb') { flap = Math.sin(m.stride * 22 + i) * 0.6 + 0.3; spread = 1.15; rear = -0.12 }
      else { rear = idle * 0.04; lag = Math.cos(m.stride * 13 + i * 1.7) * 0.12 }
      rig.position.set(x, y, z); rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(grow * 1.15 * (1 + m.flash * 0.1))
      // Body rises and dips against the beat
      this.body.position.y = BEAK.up + Math.sin(m.stride * 13 + i * 1.7 + Math.PI / 2) * 0.035 * (1 - fold)
      this.body.rotation.set(m.pitch + rear, 0, shake + idle * 0.02 * (m.state === 'circle' ? 1 : 0) + m.flash * 0.15 * (i % 2 ? 1 : -1))
      this.tail.rotation.x = -rear * 0.8 - fold * 0.25
      this.tail.scale.x = spread
      this.talons.scale.setScalar(0.001 + talon)
      // The beak opens as it sights the dive
      const oj = damp(this.jawOpen.get(i) ?? 0, open, 14, dt)
      this.jawOpen.set(i, oj); this.jaw.rotation.x = oj
      this.wings.forEach((w, j) => {
        const s = j ? 1 : -1
        w.rotation.set(0, s * fold, s * flap)
        this.tips[j]!.rotation.set(0, s * (lag + fold * 0.35), s * flap * 0.35)
      })
      // Always keep the height shadow on the floor, shrinking with altitude
      const height = Math.max(0, y)
      this.ground.position.y = 0.03 - y
      this.ground.scale.setScalar(1 / (1 + height * 0.12))
      this.place(n)
      hitTint(this.color, BODY, m.flash, m.ripe, this.clock)
      this.hull.setColorAt(n, this.color); for (const f of this.feathers) f.setColorAt(n, this.color)
      this.head.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, m.flash * 0.8))
      this.beak.setColorAt(n, this.color.setHex(0x23272a).lerp(HOT, heat)); this.mandible.setColorAt(n, this.color.setHex(0x23272a).lerp(HOT, heat))
      n++
    }
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose() }
}
