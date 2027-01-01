import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LENGTH, LOCK, RAM_WIDTH, type Ram } from '../sim/ram'
import { FxPool, hash } from './fx'
import { SHOT_COLOR } from './gunners'
import { back, box, CrowdView, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const RAM_COLOR = 0x4c8f1d
const BODY = new THREE.Color(RAM_COLOR), LAMP = new THREE.Color(0x1c2022), WHEEL = 0.42
const HUB = 0xc3cace, DUST = new THREE.Color(0x9aa3a8), SPARK = new THREE.Color(0xffd37a), SMOKE = new THREE.Color(0x4a5257)

/** Long, low and green on six wheels, with a plough in front and the engine glowing at the back. */
export class RamView extends CrowdView {
  private readonly body = new THREE.Object3D()
  private readonly engine = new THREE.Object3D()
  private readonly axles: THREE.Object3D[] = []
  private readonly shell: THREE.InstancedMesh
  private readonly lamps: THREE.InstancedMesh
  private readonly exhaust: THREE.InstancedMesh
  private readonly orb: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  private readonly prevState: string[] = []
  private clock = 0
  /** Lane markings: a faint strip, a strong fill that grows as the charge gets closer, and moving chevrons. */
  readonly lanes = new THREE.Group()
  private readonly strips: { base: THREE.Mesh; fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = []
  private readonly chevrons: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[][] = []

  constructor(count: number) {
    super(count, 1.3)
    this.rig.add(this.body)
    this.body.add(this.engine)
    this.engine.position.set(0, 0.95, -1.35)
    // A wedge: low nose, tall tail
    const wedge = new THREE.CylinderGeometry(0.62, 0.95, 0.75, 4).rotateY(Math.PI / 4).scale(0.98, 1, 1.75).translate(0, 1.0, -0.05)
    this.shell = this.add(mergeGeometries([wedge, box(1.1, 0.3, 1.1, 0, 1.45, -0.55)])!, flat(), this.body)
    const plough = new THREE.CylinderGeometry(0.62, 0.62, 1.75, 3).rotateZ(Math.PI / 2).scale(1, 0.85, 0.6).translate(0, 0.62, 1.12)
    const pipe = (x: number): THREE.BufferGeometry => new THREE.CylinderGeometry(0.09, 0.09, 0.6, 6).rotateX(-0.5).translate(x, 1.65, -1.05)
    this.add(mergeGeometries([plough, box(1.0, 0.3, 2.3, 0, 0.5, 0), new THREE.CylinderGeometry(0.5, 0.58, 0.3, 8).rotateX(Math.PI / 2).translate(0, 0.95, -1.18), pipe(-0.42), pipe(0.42)].map((g) => g.index ? g.toNonIndexed() : g))!, flat(0x34383c), this.body)
    // Exhaust tips: what glows when the engine revs
    this.exhaust = this.add(mergeGeometries([box(0.13, 0.13, 0.13, -0.42, 1.92, -1.2), box(0.13, 0.13, 0.13, 0.42, 1.92, -1.2)])!, flat(), this.body)
    this.lamps = this.add(mergeGeometries([box(0.34, 0.2, 0.16, -0.42, 1.12, 0.98), box(0.34, 0.2, 0.16, 0.42, 1.12, 0.98)])!, flat(), this.body)
    this.orb = this.add(new THREE.IcosahedronGeometry(0.36, 1), flat(), this.engine)
    for (const z of [0.72, -0.05, -0.82]) {
      const joint = new THREE.Object3D(); joint.position.set(0, WHEEL, z)
      this.rig.add(joint); this.axles.push(joint)
      const wheel = (x: number): THREE.BufferGeometry => new THREE.CylinderGeometry(WHEEL, WHEEL, 0.3, 8).rotateZ(Math.PI / 2).translate(x, 0, 0)
      this.add(mergeGeometries([wheel(-0.72), wheel(0.72)])!, flat(0x23272a), joint)
      // Pale spokes on each wheel, so the spin reads at a distance
      const spoke = (x: number, a: number): THREE.BufferGeometry => box(0.02, 0.1, 0.62, x, 0, 0).rotateX(a)
      this.add(mergeGeometries([spoke(-0.72, 0), spoke(-0.72, Math.PI / 2), spoke(0.72, 0), spoke(0.72, Math.PI / 2), box(0.04, 0.26, 0.26, -0.72, 0, 0), box(0.04, 0.26, 0.26, 0.72, 0, 0)].map((g) => g.index ? g.toNonIndexed() : g))!, flat(HUB), joint)
    }
    for (let i = 0; i < count; i++) {
      this.shell.setColorAt(i, BODY); this.lamps.setColorAt(i, LAMP); this.exhaust.setColorAt(i, new THREE.Color(0x23272a)); this.orb.setColorAt(i, HEAD)
      const strip = (opacity: number, order: number) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
          new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 * order, polygonOffsetUnits: -2 * order }))
        m.visible = false; m.renderOrder = order; this.lanes.add(m); return m
      }
      this.strips.push({ base: strip(0.28, 1), fill: strip(0.55, 2) })
      // Three chevrons that run down the lane during the windup
      const tri = new THREE.BufferGeometry()
      tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.3, 0, 0, 0.3, 0, 0, 0, 0, 0.55], 3))
      const marks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = Array.from({ length: 3 }, () => {
        const m = new THREE.Mesh(tri, new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }))
        m.visible = false; this.lanes.add(m); return m
      })
      this.chevrons.push(marks)
    }
    this.fx = new FxPool(Math.max(32, count * 16), new THREE.OctahedronGeometry(1, 0), 0.75)
    this.group.add(this.fx.mesh)
  }

  update(all: readonly Ram[], windup: number, alpha: number, dt: number): void {
    let n = 0
    this.clock += dt
    this.fx.begin()
    all.forEach((r, index) => {
      const strip = this.strips[index]!, marks = this.chevrons[index], aiming = r.alive && r.state === 'aim'
      const prev = this.prevState[index]
      this.prevState[index] = r.state
      strip.base.visible = strip.fill.visible = aiming
      for (const m of marks) m.visible = aiming
      if (!r.alive) return
      const rig = this.rig, x = lerp(r.px, r.x, alpha), y = lerp(r.py, r.y, alpha), z = lerp(r.pz, r.z, alpha)
      const turn = Math.atan2(Math.sin(r.yaw - r.pyaw), Math.cos(r.yaw - r.pyaw)), yaw = r.pyaw + turn * alpha
      const idle = Math.sin(this.clock * 8 + index * 2.3)
      let grow = 1, heat = 0, backOff = 0, shake = 0, dip = 0, lift = 0, squash = 0, spinBoost = 0, dark = 0
      if (r.state === 'spawn') { const k = Math.min(1, r.time / 0.5); grow = back(k) }
      else if (aiming) {
        const k = Math.min(1, r.time / windup), e = 1 - (1 - k) ** 2
        heat = 0.3 + 0.7 * k
        backOff = 0.32 * e
        // Weight shifts onto the rear axle, then the nose snaps down right before launch
        lift = 0.07 * e * (k > 0.82 ? 1 - (k - 0.82) / 0.18 : 1)
        dip = -0.09 * e + (k > 0.82 ? 0.09 * (k - 0.82) / 0.18 : 0)
        shake = 0.03 * k
        const length = Math.max(0.1, r.lane - LENGTH), locked = r.time > windup - LOCK
        for (const m of [strip.base, strip.fill]) {
          m.position.set(x + Math.sin(yaw) * LENGTH, y + 0.03, z + Math.cos(yaw) * LENGTH); m.rotation.y = yaw
          m.scale.set(RAM_WIDTH, 1, m === strip.base ? length : length * k)
        }
        strip.fill.material.opacity = locked ? 0.8 : 0.5
        marks.forEach((m, j) => {
          const along = ((k * 2.2 + j / 3) % 1) * length
          m.position.set(x + Math.sin(yaw) * (LENGTH + along), y + 0.05, z + Math.cos(yaw) * (LENGTH + along)); m.rotation.y = yaw
          m.material.opacity = locked ? 0.95 : 0.55
        })
        // Exhaust puffs grow with the revs
        const puffs = Math.floor(1 + 4 * k)
        for (let j = 0; j < puffs; j++) {
          const age = (r.time * (2 + 4 * k) + j * 0.37 + hash(index, j)) % 1
          if (age > 0.55) continue
          const side = j % 2 ? 1 : -1
          this.fx.add(x + Math.sin(yaw) * (-1.2) + Math.cos(yaw) * side * 0.42, y + 1.95 + age * 0.5, z + Math.cos(yaw) * (-1.2) - Math.sin(yaw) * side * 0.42, (0.09 + 0.14 * age) * (0.5 + k * 0.7), SMOKE, 0, yaw, 0)
        }
      } else if (r.state === 'rush') {
        heat = 1; dip = 0.05
        spinBoost = Math.max(0, 0.22 - r.time) * 45
        // Gravel and smoke behind the rear wheels
        for (let j = 0; j < 4; j++) {
          const age = (r.time * 3.2 + j * 0.27 + hash(index, j + 5)) % 1
          const side = j % 2 ? 1 : -1
          const bx = x - Math.sin(yaw) * (1.1 + age * 0.8) + Math.cos(yaw) * side * 0.72
          const bz = z - Math.cos(yaw) * (1.1 + age * 0.8) - Math.sin(yaw) * side * 0.72
          this.fx.add(bx, y + 0.15 + age * 0.35, bz, 0.14 + age * 0.26, j < 2 ? SMOKE : DUST, age, j, 0)
        }
      } else if (r.state === 'crash') {
        const e = Math.max(0, 1 - r.time * 2)
        dip = 0.12 * e; squash = e
        // Lamps flicker out and back on
        dark = e > 0.15 ? (Math.sin(r.time * 90) > 0.2 ? 1 : 0) : 0
        if (prev !== 'crash') {
          for (let j = 0; j < 6; j++) {
            const a = (j / 6) * Math.PI * 2
            this.fx.add(x + Math.sin(yaw) * 1.15 + Math.cos(yaw) * Math.sin(a) * 0.5, y + 0.7 + Math.cos(a) * 0.3, z + Math.cos(yaw) * 1.15 - Math.sin(yaw) * Math.sin(a) * 0.5, 0.11, SPARK, j, a, 0)
          }
        }
      } else {
        shake = Math.abs(idle) * 0.004
      }
      rig.position.set(x, y, z)
      rig.rotation.set(-r.pitch, yaw, 0, 'YXZ')
      rig.scale.setScalar(grow * (1 + r.flash * 0.02))
      this.body.position.set(Math.sin(r.time * 95) * shake, lift + Math.abs(idle) * 0.006 - (r.state === 'spawn' ? 0.06 * (1 - grow) : 0), -backOff)
      this.body.rotation.x = dip
      this.body.rotation.z = r.flash * 0.07 * (index % 2 ? 1 : -1)
      this.body.scale.set(1 + squash * 0.08, 1 - squash * 0.12, 1 + squash * 0.05)
      for (const a of this.axles) a.rotation.x = r.stride / WHEEL + backOff * 3 + spinBoost * (a === this.axles[0] ? 1 : 0) + spinBoost
      this.engine.scale.setScalar(1 + heat * 0.06 + idle * 0.01)
      this.place(n)
      hitTint(this.color, BODY, r.flash, r.ripe, this.clock); this.shell.setColorAt(n, this.color)
      this.exhaust.setColorAt(n, this.color.setHex(0x23272a).lerp(HOT, heat))
      this.lamps.setColorAt(n, this.color.copy(LAMP).lerp(HOT, heat * (dark ? 0.1 : 1)))
      this.orb.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, r.flash * 0.55))
      n++
    })
    this.finish(n)
    this.fx.end()
  }

  override dispose(): void { super.dispose(); this.fx.dispose() }
}
