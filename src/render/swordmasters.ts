import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CUT, CUTS, type Cut } from '../sim/cuts'
import { SWIPE_HALF, type Swordmaster } from '../sim/swordmaster'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const SWORDMASTER_COLOR = 0xd3dae2
const FRAME = 0x2b323b, PLATE = new THREE.Color(SWORDMASTER_COLOR), EDGE = new THREE.Color(0.55, 0.95, 1.15), LIVE = new THREE.Color(5, 1.1, 0.7), GHOST = new THREE.Color(0.5, 0.85, 1)
const SHOULDER = 0.9, LONG = 2.3, THIGH = 0.58, SHIN = 0.6, HEEL = 0.38
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g
const merged = (...all: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(all.map(plain))!
/** A strut from the joint downwards, thinner towards its end. */
const strut = (top: number, end: number, long: number): THREE.BufferGeometry => new THREE.CylinderGeometry(top, end, long, 5).translate(0, -long / 2, 0)
/** An arm's pose: swung forward and up (x), around (y) and out (z), then how far the blade is bent up from the arm. */
type Arm = [x: number, y: number, z: number, blade: number]
/** lean forward, turn of the chest, how low it crouches, right arm, left arm. */
interface Pose { lean: number; twist: number; low: number; right: Arm; left: Arm }
const REST: Pose = { lean: 0.08, twist: -0.25, low: 0.1, right: [0.5, 0, 0.25, 0.5], left: [0.35, 0, -0.25, 0.45] }
const CROUCH: Pose = { lean: 0.6, twist: -0.75, low: 0.5, right: [-0.7, 0.3, 0.5, -0.2], left: [0.9, 0.3, -0.2, 0.2] }
const DASH: Pose = { lean: 0.95, twist: 0.3, low: 0.35, right: [1.35, 0.4, 0.15, 0], left: [-0.6, 0, -0.6, -0.2] }
const HIGH: Pose = { lean: -0.12, twist: -0.8, low: 0.1, right: [2.3, -0.3, 0.7, 0.6], left: [0.5, 0, -0.5, 0.3] }
const LOW: Pose = { lean: 0.35, twist: 0.85, low: 0.3, right: [0.95, 0.6, -0.25, -0.1], left: [0.2, 0, -0.7, 0.3] }
const SPIN: Pose = { lean: 0.15, twist: 0, low: 0.35, right: [0.1, 0, 1.5, 0], left: [0.1, 0, -1.5, 0] }
const TIRED: Pose = { lean: 0.5, twist: 0.1, low: 0.45, right: [0.45, 0, 0.3, -0.5], left: [0.2, 0, -0.3, -0.4] }
const DRAWN: Pose = { lean: -0.15, twist: 0, low: 0, right: [2.6, 0, 0.5, 0.3], left: [2.6, 0, -0.5, 0.3] }
const FADE: Pose = { lean: 0.1, twist: 0, low: 0.2, right: [1.5, 0.9, 0, 1.45], left: [1.2, -0.9, 0, 1.2] }
const mirrored = (p: Pose): Pose => ({ ...p, twist: -p.twist })

/** Every corner points away from the whole part, so that an outline grown along it has no gaps at the edges. */
function corners(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = g.getAttribute('position'), n = g.getAttribute('normal'), seen = new Map<string, { sum: THREE.Vector3; had: Set<string> }>(), out = new Float32Array(at.count * 3)
  const key = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): string => `${Math.round(a.getX(i) * 500)},${Math.round(a.getY(i) * 500)},${Math.round(a.getZ(i) * 500)}`
  for (let i = 0; i < at.count; i++) {
    const k = key(at, i), way = key(n, i), s = seen.get(k) ?? { sum: new THREE.Vector3(), had: new Set<string>() }
    if (!s.had.has(way)) { s.had.add(way); s.sum.add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i))) }
    seen.set(k, s)
  }
  for (const s of seen.values()) s.sum.normalize()
  for (let i = 0; i < at.count; i++) seen.get(key(at, i))!.sum.toArray(out, i * 3)
  return g.setAttribute('corner', new THREE.BufferAttribute(out, 3))
}

/**
 * A slim machine: bare spine, narrow chest, sprung legs, and a glowing sensor for a head. The sword is part of its arm, and later there are two. In Threshold
 * the body is gone and only its outline is drawn: first the body's depth alone, then a slightly larger copy, of which only the rim is not behind that depth.
 */
export class SwordmasterView extends CrowdView {
  private readonly torso = new THREE.Object3D()
  private readonly arms = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly blades = [new THREE.Object3D(), new THREE.Object3D()] as const
  private readonly legs = [0, 1].map(() => ({ hip: new THREE.Object3D(), knee: new THREE.Object3D(), heel: new THREE.Object3D() }))
  private readonly plates: THREE.InstancedMesh[] = []
  private readonly eye: THREE.InstancedMesh
  private readonly core: THREE.InstancedMesh
  private readonly edges: THREE.InstancedMesh[]
  private readonly solid: THREE.InstancedMesh[] = []
  private readonly outline: THREE.InstancedMesh[] = []
  private readonly depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true })
  private readonly rim = new THREE.MeshBasicMaterial({ color: GHOST, side: THREE.BackSide, transparent: true, fog: false })
  private readonly grow = { value: 0.02 }
  /** 1 is all there, 0 only the outline. */
  private there = 1
  private live = false
  private readonly color = new THREE.Color()
  private readonly now: Pose = { ...REST, right: [...REST.right], left: [...REST.left] }
  private spun = 0
  private tilt = 0
  /** Streaks of the blades, its waves and where they are aimed. Not part of the figure. */
  readonly trails = new THREE.Group()
  private readonly arc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly strip: THREE.Group
  private readonly filled: THREE.Mesh
  private readonly waves: THREE.Group[] = []
  private readonly glows: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = []
  private readonly ahead = new THREE.Vector3()
  private arcFor = 0

  constructor() {
    super(1, 0.6)
    this.rim.onBeforeCompile = (s) => {
      s.uniforms.grow = this.grow
      s.vertexShader = 'attribute vec3 corner; uniform float grow;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + corner * grow;')
    }
    this.rig.rotation.order = 'YXZ'
    this.rig.add(this.torso); this.torso.add(...this.arms)
    // Spine of discs, hips, neck and the two fins on its back
    this.part(merged(strut(0.07, 0.09, 0.62).translate(0, 0.6, 0), new THREE.CylinderGeometry(0.1, 0.13, 0.3, 6).translate(0, 0.32, 0), new THREE.OctahedronGeometry(0.17).scale(1.1, 0.8, 0.8),
      box(0.62, 0.07, 0.09, 0, SHOULDER, -0.02), strut(0.05, 0.07, 0.2).translate(0, 1.14, 0), box(0.035, 0.62, 0.16, -0.13, 0.86, -0.26, -0.3), box(0.035, 0.62, 0.16, 0.13, 0.86, -0.26, -0.3)), flat(FRAME), this.torso)
    // Narrow chest in two halves around the core, shoulder blades, and a collar behind the sensor
    this.plates.push(this.part(merged(new THREE.CylinderGeometry(0.27, 0.11, 0.5, 4).rotateY(Math.PI / 4).scale(1, 1, 0.72).translate(0, 0.74, 0), new THREE.CylinderGeometry(0.11, 0.19, 0.26, 4).rotateY(Math.PI / 4).scale(1, 1, 0.8).translate(0, 0.08, 0), box(0.08, 0.3, 0.24, -0.37, SHOULDER + 0.06, 0), box(0.08, 0.3, 0.24, 0.37, SHOULDER + 0.06, 0),
      box(0.05, 0.42, 0.14, -0.2, 1.3, -0.08, -0.25), box(0.05, 0.42, 0.14, 0.2, 1.3, -0.08, -0.25)), flat(), this.torso))
    this.eye = this.part(new THREE.IcosahedronGeometry(0.19, 1).scale(0.8, 1.25, 0.9).translate(0, 1.25, 0.02), flat(), this.torso)
    this.core = this.part(merged(box(0.045, 0.34, 0.05, 0, 0.78, 0.16, -0.12)), new THREE.MeshBasicMaterial(), this.torso)
    this.edges = this.arms.map((arm, i) => {
      const blade = this.blades[i]!
      arm.position.set(i ? -0.37 : 0.37, SHOULDER, 0); arm.add(blade); blade.position.y = -0.86
      this.part(merged(strut(0.06, 0.045, 0.42), new THREE.IcosahedronGeometry(0.075, 0).translate(0, -0.42, 0), strut(0.05, 0.065, 0.42).translate(0, -0.44, 0)), flat(FRAME), arm)
      this.plates.push(this.part(merged(box(0.1, 0.3, 0.13, 0, -0.62, -0.01)), flat(), arm))
      // The sword grows out of the wrist: a clamp, then a straight blade with two edges, pointing forward
      this.part(merged(box(0.1, 0.16, 0.34, 0, 0, 0.1), box(0.03, 0.05, LONG * 0.55, 0, 0, LONG * 0.3)), flat(FRAME), blade)
      return this.part(merged(new THREE.CylinderGeometry(0.085, 0.11, LONG - 0.55, 4).rotateX(Math.PI / 2).scale(0.22, 1, 1).translate(0, 0, 0.25 + (LONG - 0.55) / 2), new THREE.ConeGeometry(0.085, 0.32, 4).rotateX(Math.PI / 2).scale(0.22, 1, 1).translate(0, 0, LONG - 0.14)), new THREE.MeshBasicMaterial(), blade)
    })
    this.legs.forEach(({ hip, knee, heel }, i) => {
      hip.position.x = i ? 0.15 : -0.15; knee.position.y = -THIGH; heel.position.y = -SHIN; this.rig.add(hip); hip.add(knee); knee.add(heel)
      this.part(merged(strut(0.075, 0.05, THIGH), new THREE.IcosahedronGeometry(0.08, 0).translate(0, -THIGH, 0)), flat(FRAME), hip)
      this.plates.push(this.part(merged(box(0.14, 0.44, 0.18, 0, -0.27, 0.02)), flat(), hip), this.part(merged(box(0.1, 0.46, 0.13, 0, -0.27, 0.03)), flat(), knee))
      this.part(strut(0.05, 0.035, SHIN), flat(FRAME), knee)
      this.part(merged(strut(0.05, 0.03, HEEL), new THREE.ConeGeometry(0.055, 0.3, 4).rotateX(Math.PI / 2).translate(0, -HEEL + 0.03, 0.1)), flat(FRAME), heel)
    })
    for (const p of this.plates) p.setColorAt(0, PLATE); this.eye.setColorAt(0, HEAD); for (const e of [...this.edges, this.core]) e.setColorAt(0, EDGE)

    const glow = (opacity: number, color: THREE.ColorRepresentation = SHOT_COLOR) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false })
    const mesh = <M extends THREE.Material>(g: THREE.BufferGeometry, m: M): THREE.Mesh<THREE.BufferGeometry, M> => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.glows.push(o); return o }
    // Flat pieces of a ring around +z
    const ring = (half: number, inner: number): THREE.BufferGeometry => new THREE.RingGeometry(inner, 1, 40, 1, -Math.PI / 2 - half, half * 2).rotateX(-Math.PI / 2)
    this.arc = mesh(ring(SWIPE_HALF, 0.45), glow(0.8)); this.disc = mesh(ring(Math.PI, 0.55), glow(0.3))
    // Where a wave or a dash will go, in the air
    const plane = new THREE.PlaneGeometry(2, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5)
    this.filled = mesh(plane, glow(0.3)); this.strip = new THREE.Group().add(mesh(plane, glow(0.14)), this.filled)
    this.arc.visible = this.disc.visible = this.strip.visible = false; this.trails.add(this.arc, this.disc, this.strip)
    // A tall bow as wide and high as it hits, thin at its tips: a white-hot crescent on top, its body, and two that trail behind. `hollow` is how far up it starts.
    const bow = (tall: number, back: number, wide = 1, hollow = -1): THREE.BufferGeometry => {
      const at: number[] = [], index: number[] = [], steps = 24
      for (let i = 0; i <= steps; i++) { const u = (i / steps) * 2 - 1, x = u * CUT.wide * wide, z = -CUT.bow * u * u - back, h = CUT.tall * tall * Math.sqrt(1 - u * u), mid = (h * (1 + hollow)) / 2; at.push(x, h * hollow, z - Math.abs(h * hollow) * 0.25, x, mid, z - Math.abs(mid) * 0.25, x, h, z - h * 0.25); if (i) for (const k of [0, 1]) { const b = i * 3 + k; index.push(b - 3, b - 2, b, b - 2, b + 1, b) } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); return g
    }
    const layers = [[bow(0.98, -0.03, 1, 0.66), glow(1, 0xffe4dc)], [bow(0.99, -0.02, 1, 0.3), glow(0.6)], [bow(1, 0), glow(0.3)], [bow(0.9, 0.6, 0.94, 0.5), glow(0.35)], [bow(0.8, 1.2, 0.86, 0.5), glow(0.2)]] as const
    for (let i = 0; i < CUTS; i++) { const w = new THREE.Group(); for (const [g, m] of layers) w.add(mesh(g, m)); w.visible = false; this.waves.push(w); this.trails.add(w) }
  }

  /** One piece of the body, with its two copies for the outline. */
  private part(g: THREE.BufferGeometry, m: THREE.Material, joint: THREE.Object3D): THREE.InstancedMesh {
    const shape = corners(plain(g)), body = this.add(shape, m, joint), depth = this.add(shape, this.depth, joint), rim = this.add(shape, this.rim, joint)
    m.alphaHash = true; depth.renderOrder = 50; rim.renderOrder = 51
    this.solid.push(body); this.outline.push(depth, rim)
    return body
  }
  override setShadows(live: boolean): void { this.live = live; super.setShadows(live); for (const o of this.outline) o.castShadow = false }

  /** A swipe lands now. */
  cut(): void { this.arcFor = 0.2 }

  private pose(m: Swordmaster): [Pose, number] {
    switch (m.state) {
      case 'crouch': return [CROUCH, m.turn ? 30 : 16]
      case 'dash': return [DASH, 60]
      case 'raise': return [m.turn % 2 ? mirrored(HIGH) : HIGH, 14]
      case 'cut': return [m.turn % 2 ? mirrored(LOW) : LOW, 45]
      case 'lift': return [HIGH, 14]
      case 'send': return [LOW, 45]
      case 'wind': case 'spin': return [SPIN, 12]
      case 'dizzy': return [TIRED, 8]
      case 'skid': return [LOW, 10]
      case 'draw': return [DRAWN, 8]
      case 'veil': return [FADE, 12]
      default: return [REST, 8]
    }
  }

  update(all: readonly Swordmaster[], cuts: readonly Cut[], reach: number, radius: number, alpha: number, dt: number, camera: THREE.Vector3): void {
    const m = all[0]!, a = m.aim
    this.arcFor = Math.max(0, this.arcFor - dt)
    this.waves.forEach((w, i) => { const c = cuts[i]!; w.visible = c.on; if (c.on) { w.position.set(lerp(c.px, c.x, alpha), lerp(c.py, c.y, alpha), lerp(c.pz, c.z, alpha)); w.lookAt(this.ahead.set(c.dx, c.dy, c.dz).add(w.position)) } })
    this.arc.visible = this.disc.visible = this.strip.visible = false
    if (!m.alive) { this.there = 1; this.finish(0); return }
    const { rig, now } = this, x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), yaw = m.pyaw + turn * alpha
    const [to, rate] = this.pose(m), k = 1 - Math.exp(-rate * dt), ease = (a: Arm, b: Arm) => { for (let i = 0; i < 4; i++) a[i]! += (b[i]! - a[i]!) * k }
    now.lean += (to.lean - now.lean) * k; now.twist += (to.twist - now.twist) * k; now.low += (to.low - now.low) * k
    // One sword: the left arm only balances
    ease(now.right, to.right); ease(now.left, to.left)
    const spinning = m.state === 'spin'
    this.spun = spinning ? this.spun + dt * 19 : 0
    // Leans back or forward as steeply as it dashes
    this.tilt += ((m.state === 'dash' ? -Math.asin(a.dy) * 0.8 : 0) - this.tilt) * (1 - Math.exp(-18 * dt))
    rig.position.set(x, y, z); rig.rotation.set(this.tilt, yaw + this.spun, 0); rig.scale.setScalar(1 + m.flash * 0.015)
    this.ground.position.y = 0.03 - (m.aloft ? y : 0); this.ground.scale.setScalar(Math.max(0.001, this.there))
    // Sprung legs: thigh forward, shin back, heel forward again. The hips sit as high as the longer leg needs.
    const step = m.stride * 2.1, walk = m.state === 'stalk' ? 0.5 : m.state === 'raise' ? 0.35 : 0, { low } = now
    let hips = 0
    this.legs.forEach(({ hip, knee, heel }, i) => {
      const s = i ? 1 : -1, swing = s * (Math.sin(step) * walk + low * 0.9), bend = Math.max(0, s * Math.cos(step)) * walk, air = m.aloft ? 0.45 : 0
      const one = swing - 0.3 - low * 0.55 - bend * 0.6 + air, two = one + 0.75 + low * 1.1 + bend + air * 0.8, three = Math.min(0.9, two - 0.85 - low * 0.9)
      hip.rotation.x = one; knee.rotation.x = two - one; heel.rotation.x = three - two
      hips = Math.max(hips, THIGH * Math.cos(one) + SHIN * Math.cos(two) + HEEL * Math.cos(three))
    })
    for (const l of this.legs) l.hip.position.y = hips
    this.torso.position.y = hips; this.torso.rotation.set(now.lean, now.twist, 0, 'YXZ')
    for (const [i, arm] of [now.right, now.left].entries()) { this.arms[i]!.rotation.set(-arm[0], arm[1], arm[2], 'YXZ'); this.blades[i]!.rotation.x = -arm[3]; this.blades[i]!.scale.setScalar(i === 0 || m.charged ? 1 : 0.001) }
    // Spun out, the blades lie flat and point away from the body
    if (m.state === 'wind' || spinning) { this.blades[0].rotation.set(Math.PI / 2, 0, 0); this.blades[1].rotation.set(Math.PI / 2, 0, 0) } else { this.blades[0].rotation.y = this.blades[0].rotation.z = this.blades[1].rotation.y = this.blades[1].rotation.z = 0 }
    this.place(0)
    const heat = m.state === 'dash' || spinning || m.state === 'cut' || m.state === 'send' ? 1 : m.attacking ? 0.25 + 0.6 * Math.min(1, m.time / 0.6) : 0
    this.color.copy(PLATE).lerp(WHITE, m.flash * 0.5); for (const p of this.plates) p.setColorAt(0, this.color)
    this.eye.setColorAt(0, this.color.copy(HEAD).lerp(HOT, heat * 0.8))
    for (const e of [...this.edges, this.core]) e.setColorAt(0, this.color.copy(EDGE).lerp(LIVE, heat))
    this.finish(1)
    // It shows itself faster than it fades
    this.there += ((m.hidden ? 0 : 1) - this.there) * (1 - Math.exp(-(m.hidden ? 9 : 24) * dt))
    if (this.there > 0.99) this.there = 1
    const some = this.there > 0.02
    for (const b of this.solid) { b.visible = some; b.castShadow = this.live && this.there > 0.5; (b.material as THREE.Material).opacity = this.there }
    for (const o of this.outline) o.visible = this.there < 0.9
    // The same width on screen near and far
    this.grow.value = 0.006 + 0.0022 * Math.hypot(camera.x - x, camera.y - y - 1.3, camera.z - z)
    this.rim.color.copy(GHOST).lerp(WHITE, m.flash); this.rim.opacity = (1 - this.there) * (0.72 + 0.14 * Math.sin(performance.now() / 130) + 0.14 * m.flash)
    if (this.arcFor > 0) { const c = this.arc, f = this.arcFor / 0.2; c.visible = true; c.position.set(x, y + 1.15, z); c.rotation.set(0, yaw, (m.turn % 2 ? -1 : 1) * 0.16, 'YXZ'); c.scale.setScalar(reach); c.material.opacity = 0.85 * f }
    if (spinning) { const d = this.disc; d.visible = true; d.position.set(x, y + 1.1, z); d.rotation.y = this.spun; d.scale.setScalar(radius); d.material.opacity = 0.28 + 0.12 * Math.sin(m.time * 50) }
    if (a.on && (m.state === 'lift' || Math.abs(a.dy) > 0.12)) { const s = this.strip; s.visible = true; s.position.set(a.x, a.y, a.z); s.lookAt(this.ahead.set(a.dx, a.dy, a.dz).add(s.position)); s.scale.set(a.wide, 1, a.far); this.filled.scale.z = Math.max(0.01, Math.min(1, a.fill)) }
  }

  override dispose(): void { super.dispose(); for (const { geometry, material } of this.glows) { geometry.dispose(); material.dispose() } }
}
