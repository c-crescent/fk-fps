import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CUT, CUTS, type Cut } from '../sim/cuts'
import { SLASH_HALF, type Swordmaster } from '../sim/swordmaster'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const SWORDMASTER_COLOR = 0xa3182f
const PLATE = new THREE.Color(SWORDMASTER_COLOR), EDGE = new THREE.Color(0.75, 0.9, 1), LIVE = new THREE.Color(5, 1.1, 0.7)
const HIP = 1.3, SHOULDER = 1.05, LONG = 2.5
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g
/** An arm's pose: swung forward and up (x), around (y) and out (z), then how far the blade is bent up from the arm. */
type Arm = [x: number, y: number, z: number, blade: number]
/** lean forward, turn of the chest, how low it crouches, right arm, left arm. */
interface Pose { lean: number; twist: number; low: number; right: Arm; left: Arm }
const REST: Pose = { lean: 0.08, twist: -0.25, low: 0.05, right: [0.5, 0, 0.25, 0.5], left: [0.35, 0, -0.25, 0.45] }
const CROUCH: Pose = { lean: 0.6, twist: -0.75, low: 0.42, right: [-0.7, 0.3, 0.5, -0.2], left: [0.9, 0.3, -0.2, 0.2] }
const DASH: Pose = { lean: 0.75, twist: 0.5, low: 0.35, right: [1.35, 0.4, 0.15, 0], left: [-0.6, 0, -0.6, -0.2] }
const HIGH: Pose = { lean: -0.12, twist: -0.8, low: 0.05, right: [2.3, -0.3, 0.7, 0.6], left: [0.5, 0, -0.5, 0.3] }
const LOW: Pose = { lean: 0.35, twist: 0.85, low: 0.25, right: [0.95, 0.6, -0.25, -0.1], left: [0.2, 0, -0.7, 0.3] }
const SPIN: Pose = { lean: 0.15, twist: 0, low: 0.3, right: [0.1, 0, 1.5, 0], left: [0.1, 0, -1.5, 0] }
const TIRED: Pose = { lean: 0.5, twist: 0.1, low: 0.35, right: [0.45, 0, 0.3, -0.5], left: [0.2, 0, -0.3, -0.4] }
const DRAWN: Pose = { lean: -0.15, twist: 0, low: 0, right: [2.6, 0, 0.5, 0.3], left: [2.6, 0, -0.5, 0.3] }
const mirrored = (p: Pose): Pose => ({ ...p, twist: -p.twist })

/** A tall crimson duellist with a wide hat over a pale mask. One long blade, later two; whatever they sweep glows for a moment. */
export class SwordmasterView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly arms = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly blades = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly legs = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly plate: THREE.InstancedMesh
  private readonly mask: THREE.InstancedMesh
  private readonly edges: THREE.InstancedMesh[]
  private readonly color = new THREE.Color()
  private readonly now: Pose = { ...REST, right: [...REST.right], left: [...REST.left] }
  private spun = 0
  /** Streaks of the blades and the slashes on the floor. Not part of the figure. */
  readonly trails = new THREE.Group()
  private readonly arc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly waves: THREE.Mesh[] = []
  private arcFor = 0

  constructor() {
    super(1, 0.9)
    this.rig.add(this.torso, ...this.legs); this.torso.add(...this.arms)
    this.plate = this.add(mergeGeometries([
      new THREE.CylinderGeometry(0.46, 0.3, 0.95, 6).translate(0, 0.62, 0), box(0.5, 0.2, 0.62, -0.62, 1.12, 0, 0), box(0.5, 0.2, 0.62, 0.62, 1.12, 0, 0),
      // Skirt plates and the hat
      box(0.36, 0.62, 0.08, -0.2, -0.2, 0.34, -0.25), box(0.36, 0.62, 0.08, 0.2, -0.2, 0.34, -0.25), box(0.7, 0.66, 0.08, 0, -0.2, -0.32, 0.25),
      new THREE.ConeGeometry(0.72, 0.34, 10).translate(0, 2.0, 0),
    ].map(plain))!, flat(), this.torso)
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.33, 0.38, 0.3, 6).translate(0, 0.08, 0), box(0.16, 0.24, 0.16, 0, 1.2, 0), new THREE.TorusGeometry(0.7, 0.035, 4, 18).rotateX(Math.PI / 2).translate(0, 1.84, 0), box(0.1, 0.06, 0.05, -0.12, 1.62, 0.31), box(0.1, 0.06, 0.05, 0.12, 1.62, 0.31)].map(plain))!, flat(0x23272a), this.torso)
    this.mask = this.add(new THREE.IcosahedronGeometry(0.33, 1).translate(0, 1.56, 0), flat(), this.torso)
    this.edges = this.arms.map((arm, i) => {
      const s = i ? -1 : 1, blade = this.blades[i]!
      arm.position.set(s * 0.58, SHOULDER, 0); arm.add(blade); blade.position.y = -0.95
      this.add(mergeGeometries([box(0.2, 0.55, 0.22, 0, -0.25, 0), box(0.16, 0.5, 0.18, 0, -0.72, 0.02)])!, flat(0x34383c), arm)
      // The blade points forward from the hand
      this.add(mergeGeometries([box(0.07, 0.09, 0.5, 0, 0, 0.02), box(0.26, 0.26, 0.05, 0, 0, 0.28)])!, flat(0x23272a), blade)
      return this.add(mergeGeometries([box(0.035, 0.15, LONG - 0.3, 0, 0, 0.3 + (LONG - 0.3) / 2), new THREE.ConeGeometry(0.08, 0.34, 4).rotateX(Math.PI / 2).scale(0.3, 1, 1).translate(0, 0, LONG + 0.15)].map(plain))!, new THREE.MeshBasicMaterial(), blade)
    })
    this.legs.forEach((leg, i) => {
      leg.position.set(i ? 0.24 : -0.24, HIP, 0)
      this.add(mergeGeometries([box(0.26, 0.68, 0.3, 0, -0.32, 0), box(0.18, 0.62, 0.2, 0, -0.92, -0.02), box(0.22, 0.1, 0.46, 0, -1.25, 0.08)])!, flat(0x34383c), leg)
    })
    this.plate.setColorAt(0, PLATE); this.mask.setColorAt(0, HEAD); for (const e of this.edges) e.setColorAt(0, EDGE)

    const glow = (opacity: number) => new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false })
    // Flat pieces of a ring around +z
    const ring = (half: number, inner: number): THREE.BufferGeometry => new THREE.RingGeometry(inner, 1, 40, 1, -Math.PI / 2 - half, half * 2).rotateX(-Math.PI / 2)
    this.arc = new THREE.Mesh(ring(SLASH_HALF, 0.45), glow(0.8)); this.disc = new THREE.Mesh(ring(Math.PI, 0.55), glow(0.3))
    this.arc.visible = this.disc.visible = false; this.trails.add(this.arc, this.disc)
    // A bow-shaped blade of light, as wide and high as it hits
    const bow: number[] = [], index: number[] = [], steps = 16
    for (let i = 0; i <= steps; i++) { const u = (i / steps) * 2 - 1, x = u * CUT.wide, z = -0.55 * u * u; bow.push(x, 0.05, z, x, 0.05 + CUT.height * (1 - 0.6 * u * u), z - 0.15); if (i) { const b = i * 2; index.push(b - 2, b - 1, b, b - 1, b + 1, b) } }
    const wave = new THREE.BufferGeometry(); wave.setAttribute('position', new THREE.Float32BufferAttribute(bow, 3)); wave.setIndex(index)
    const light = glow(0.85)
    for (let i = 0; i < CUTS; i++) { const m = new THREE.Mesh(wave, light); m.visible = m.frustumCulled = false; this.waves.push(m); this.trails.add(m) }
  }

  /** A cut lands now. */
  cut(): void { this.arcFor = 0.2 }

  private pose(m: Swordmaster): [Pose, number] {
    switch (m.state) {
      case 'crouch': return [CROUCH, 14]
      case 'dash': return [DASH, 60]
      case 'raise': return [m.turn % 2 ? mirrored(HIGH) : HIGH, 14]
      case 'cut': return [m.turn % 2 ? mirrored(LOW) : LOW, 45]
      case 'lift': return [HIGH, 14]
      case 'send': return [LOW, 45]
      case 'wind': case 'spin': return [SPIN, 12]
      case 'dizzy': return [TIRED, 8]
      case 'skid': return [LOW, 10]
      case 'draw': return [DRAWN, 8]
      default: return [REST, 8]
    }
  }

  update(all: readonly Swordmaster[], cuts: readonly Cut[], reach: number, radius: number, alpha: number, dt: number): void {
    const m = all[0]!
    this.arcFor = Math.max(0, this.arcFor - dt)
    this.waves.forEach((w, i) => { const c = cuts[i]!; w.visible = c.on; if (c.on) { w.position.set(lerp(c.px, c.x, alpha), c.y, lerp(c.pz, c.z, alpha)); w.rotation.y = c.yaw } })
    this.arc.visible = this.disc.visible = false
    if (!m.alive) { this.finish(0); return }
    const { rig, now } = this, x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), yaw = m.pyaw + turn * alpha
    const [to, rate] = this.pose(m), k = 1 - Math.exp(-rate * dt), ease = (a: Arm, b: Arm) => { for (let i = 0; i < 4; i++) a[i]! += (b[i]! - a[i]!) * k }
    now.lean += (to.lean - now.lean) * k; now.twist += (to.twist - now.twist) * k; now.low += (to.low - now.low) * k
    // One sword: the left arm only balances
    ease(now.right, to.right); ease(now.left, to.left)
    const spinning = m.state === 'spin'
    this.spun = spinning ? this.spun + dt * 19 : 0
    rig.position.set(x, y, z); rig.rotation.y = yaw + this.spun; rig.scale.setScalar(1 + m.flash * 0.015)
    this.ground.position.y = 0.03 - (m.state === 'spawn' ? y : 0)
    const step = m.stride * 2.1, walk = m.state === 'stalk' ? 0.5 : m.state === 'raise' ? 0.35 : 0, stance = now.low * 1.5
    this.torso.position.y = HIP - now.low * 0.5; this.torso.rotation.set(now.lean, now.twist, 0, 'YXZ')
    this.legs.forEach((leg, i) => { const s = i ? 1 : -1; leg.position.y = HIP - now.low * 0.5; leg.rotation.x = s * (Math.sin(step) * walk + stance * 0.9); leg.scale.y = 1 - now.low * 0.28 })
    for (const [i, a] of [now.right, now.left].entries()) { this.arms[i]!.rotation.set(-a[0], a[1], a[2], 'YXZ'); this.blades[i]!.rotation.x = -a[3]; this.blades[i]!.scale.setScalar(i === 0 || m.charged ? 1 : 0.001) }
    // Spun out, the blades lie flat and point away from the body
    if (m.state === 'wind' || spinning) { this.blades[0].rotation.set(Math.PI / 2, 0, 0); this.blades[1].rotation.set(Math.PI / 2, 0, 0) } else { this.blades[0].rotation.y = this.blades[0].rotation.z = this.blades[1].rotation.y = this.blades[1].rotation.z = 0 }
    this.place(0)
    const heat = m.state === 'dash' || spinning || m.state === 'cut' || m.state === 'send' ? 1 : m.attacking ? 0.25 + 0.6 * Math.min(1, m.time / 0.6) : 0
    this.plate.setColorAt(0, this.color.copy(PLATE).lerp(WHITE, m.flash * 0.5)); this.mask.setColorAt(0, this.color.copy(HEAD).lerp(HOT, heat * 0.8))
    for (const e of this.edges) e.setColorAt(0, this.color.copy(EDGE).lerp(LIVE, heat))
    this.finish(1)
    if (this.arcFor > 0) { const a = this.arc, f = this.arcFor / 0.2; a.visible = true; a.position.set(x, y + 1.15, z); a.rotation.set(0, yaw, (m.turn % 2 ? -1 : 1) * 0.16, 'YXZ'); a.scale.setScalar(reach); a.material.opacity = 0.85 * f }
    if (spinning) { const d = this.disc; d.visible = true; d.position.set(x, y + 1.1, z); d.rotation.y = this.spun; d.scale.setScalar(radius); d.material.opacity = 0.28 + 0.12 * Math.sin(m.time * 50) }
  }

  override dispose(): void { super.dispose(); for (const m of [this.arc, this.disc, this.waves[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>]) { m.geometry.dispose(); m.material.dispose() } }
}
