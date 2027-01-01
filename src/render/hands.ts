import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { KitId } from '../content/kits'

/** How far each joint is bent, in radians: knuckle, middle and tip of the four fingers from the index down, then the thumb's swing across the palm and its two joints. */
type Fingers = [index: Joints, middle: Joints, ring: Joints, little: Joints, thumb: Joints]
type Joints = readonly [number, number, number]
const four = (j: Joints, thumb: Joints, index: Joints = j): Fingers => [index, j, j, j, thumb]
const GRIP: Joints = [1.15, 1.5, 0.75], FIST: Joints = [1.5, 1.95, 1.3], OPEN: Joints = [0.12, 0.22, 0.12], BALL: Joints = [0.55, 0.75, 0.5]
const SHAPES = {
  /** Around a handle, and the same with a finger on the trigger. */
  grip: four(GRIP, [1.3, -1, -0.35]), trigger: four(GRIP, [1.3, -1, -0.35], [0.3, 0.75, 0.6]),
  /** The trigger finger pulled in. */ squeeze: four(GRIP, [1.3, -1, -0.35], [0.95, 1.3, 1.05]),
  /** A gun turns around the index finger. */
  spin: four([0.35, 0.5, 0.3], [0.7, -0.3, 0], [0.75, 1.1, 0.6]),
  /** Around something thicker: a barrel, or the other hand. */
  cup: four([0.8, 1.15, 0.65], [1, -0.75, -0.25]), ball: four(BALL, [1.1, -0.2, 0.2]),
  fist: four(FIST, [0.4, 0.35, 0.3]), open: four(OPEN, [0.45, -0.1, 0]), point: four(FIST, [0.4, 0.35, 0.3], [0.02, 0.05, 0.03]),
} satisfies Record<string, Fingers>
export type Shape = keyof typeof SHAPES

/** Seconds until something thrown leaves the hand. The simulation throws at once; this is only how it looks. */
export const RELEASE = 0.27
const JOIN = 0.16, start = new THREE.Vector3()
/** Moves something just thrown from its real place to one between your hand and there. Returns how big to draw it: 0 while the hand still has it, then from the size it has in the hand up to 1. `age` is in seconds. */
export function leaveHand(at: THREE.Vector3, age: number, cam: THREE.Camera): number {
  if (age >= RELEASE + JOIN) return 1
  const k = Math.max(0, (age - RELEASE) / JOIN)
  at.lerpVectors(start.set(-0.23, -0.1, -0.7).applyMatrix4(cam.matrixWorld), at, k)
  return age < RELEASE ? 0 : 0.25 + 0.75 * k
}

/** Where a hand is: the middle of what it holds, and which way it is turned. */
export interface Hold { p: THREE.Vector3; q: THREE.Quaternion; shape: Shape }
type Triple = readonly [number, number, number]
const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3(), basis = new THREE.Matrix4()
/** A hold from the direction of the stretched fingers and the way the palm faces. `m` is 1 for the right hand and -1 for the left. */
export function hold(m: number, at: Triple, fingers: Triple, palm: Triple, shape: Shape): Hold {
  az.set(...fingers).normalize().negate(); ax.set(...palm).multiplyScalar(-m)
  ax.addScaledVector(az, -ax.dot(az)).normalize(); ay.crossVectors(az, ax)
  return { p: new THREE.Vector3(...at), q: new THREE.Quaternion().setFromRotationMatrix(basis.makeBasis(ax, ay, az)), shape }
}

/** Glove, plates, trim and sleeve of each class. */
const CLOTHES: Record<KitId, readonly [glove: number, plate: number, trim: number, sleeve: number]> = {
  vector: [0x76828e, 0xe8e9e7, 0xff4a1c, 0x4d5b6c],
  deadeye: [0x8a5a38, 0xd8b088, 0xff4a1c, 0x6b4a3a],
  reaver: [0x6d6280, 0xe8e9e7, 0x9a1f4c, 0x5a3a6e],
  tinker: [0xb98a3e, 0x3a3f44, 0x35d07f, 0x4f6a5c],
}
const GLOVE = 0, PLATE = 1, TRIM = 2, SLEEVE = 3
const ARM = 1
/** Length of each finger's three pieces, where it starts, and how thick it is. In metres, for a right hand whose fingers point to -z and whose palm faces -x. */
const FINGERS = [
  { at: [0.034, 0.034, -0.036], long: [0.043, 0.03, 0.024], wide: 0.0205 }, { at: [0.035, 0.0115, -0.039], long: [0.046, 0.032, 0.025], wide: 0.021 },
  { at: [0.034, -0.0115, -0.036], long: [0.043, 0.03, 0.024], wide: 0.0205 }, { at: [0.032, -0.0335, -0.031], long: [0.035, 0.024, 0.021], wide: 0.0185 },
  { at: [0.026, 0.036, 0.043], long: [0.044, 0.034, 0.026], wide: 0.024 },
] as const

/** One mesh for both hands' shape. Every piece is written in the space of the bone that carries it. */
function build(): { geometry: THREE.BufferGeometry; slots: number[] } {
  const parts: THREE.BufferGeometry[] = [], slots: number[] = []
  const add = (bone: number, slot: number, w: number, h: number, d: number, x: number, y: number, z: number, round = 0.3, taper = 1) => {
    const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * round), pos = g.getAttribute('position'), n = pos.count
    // Narrower towards the fingertips
    for (let i = 0; i < n; i++) { const k = 1 + (taper - 1) * (0.5 - pos.getZ(i) / d); pos.setXY(i, pos.getX(i) * k, pos.getY(i) * k) }
    g.translate(x, y, z); g.deleteAttribute('uv')
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n }, () => [bone, 0, 0, 0]).flat(), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), 4))
    for (let i = 0; i < n; i++) slots.push(slot)
    parts.push(g)
  }
  add(0, GLOVE, 0.029, 0.088, 0.092, 0.036, 0, 0.008); add(0, GLOVE, 0.03, 0.036, 0.05, 0.028, 0.026, 0.034)    // palm, and the ball of the thumb
  add(0, PLATE, 0.01, 0.066, 0.052, 0.053, 0.001, 0.008, 0.4); add(0, TRIM, 0.0115, 0.068, 0.009, 0.053, 0.001, 0.021, 0.2)
  FINGERS.forEach(({ long, wide }, f) => long.forEach((l, j) => {
    const bone = 2 + f * 3 + j, w = wide * (1 - 0.07 * j)
    add(bone, GLOVE, w, w, l + 0.008, 0, 0, -l / 2, 0.32, 0.9)
    if (j === 0 && f < 4) add(bone, PLATE, 0.008, w * 0.82, l * 0.62, w * 0.5, 0, -l * 0.46, 0.4)
  }))
  // Wrist, cuff and forearm, which run along +z from the wrist
  add(ARM, GLOVE, 0.042, 0.058, 0.05, 0, 0, 0.012); add(ARM, TRIM, 0.066, 0.078, 0.016, 0, 0, 0.044, 0.35); add(ARM, PLATE, 0.062, 0.074, 0.04, 0, 0, 0.066, 0.25)
  add(ARM, SLEEVE, 0.08, 0.09, 0.42, 0, 0, 0.28, 0.25, 0.72); add(ARM, PLATE, 0.016, 0.052, 0.13, 0.036, 0, 0.17, 0.3, 0.85)
  return { geometry: mergeGeometries(parts)!, slots }
}

const WRIST = new THREE.Vector3(0.036, 0, 0.056), Z = new THREE.Vector3(0, 0, 1)
/** How fast a hand lets go of one thing and reaches the next, per second. */
const REACH = 15

const IDENTITY = new THREE.Quaternion()
const GRIPPY: ReadonlySet<Shape> = new Set(['grip', 'trigger', 'squeeze', 'ball'])
class HandModel {
  readonly mesh: THREE.SkinnedMesh
  private readonly root = new THREE.Bone(); private readonly arm = new THREE.Bone()
  private readonly joints: THREE.Bone[] = []; private readonly bent: number[] = Array(15).fill(0.5)
  private readonly delay: number[] = Array(15).fill(0)
  private key = ''
  readonly at = new THREE.Vector3(); readonly turn = new THREE.Quaternion()
  /** Where the transition to the current hold started, and how far along it is. */
  private readonly fromP = new THREE.Vector3(); private readonly fromQ = new THREE.Quaternion()
  private blend = 1; private arc = 0
  private shapeKey = ''; private lastShape = ''
  private grab = 0
  private time = 0
  private readonly elbowHome = new THREE.Vector3(); private readonly elbowNow = new THREE.Vector3()
  private readonly v = new THREE.Vector3(); private readonly q = new THREE.Quaternion()

  /** `m`: 1 for the right hand, -1 for the left, which is the right one mirrored. */
  constructor(geometry: THREE.BufferGeometry, private m: number, elbow: Triple) {
    this.elbowHome.set(...elbow)
    const bones = [this.root, this.arm]
    this.arm.position.copy(WRIST); this.root.add(this.arm)
    for (const f of FINGERS) {
      let from: THREE.Bone = this.root, z = 0
      f.long.forEach((l, j) => {
        const b = new THREE.Bone()
        if (j) b.position.z = -z; else b.position.set(f.at[0], f.at[1], f.at[2])
        from.add(b); bones.push(b); this.joints.push(b); from = b; z = l
      })
    }
    this.root.scale.x = m
    // Mirroring turns every face inside out
    this.mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: m > 0 ? THREE.FrontSide : THREE.BackSide }))
    this.mesh.frustumCulled = false; this.mesh.add(this.root)
    this.mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4())
  }

  /** `key` names what is held. While it stays the same the hand is fixed to it; when it changes the hand moves over. */
  update(dt: number, key: string, to: Hold, speed: number): void {
    this.time += dt
    if (key !== this.key) {
      if (this.key) {
        // An arc from the old hold to the new: outward on the hand's own side and a little up, never a straight slide
        this.fromP.copy(this.at).sub(to.p); this.fromQ.copy(to.q).invert().premultiply(this.turn)
        this.blend = 0; this.arc = Math.min(0.085, this.fromP.length() * 0.35 + 0.012)
      } else { this.fromP.set(0, 0, 0); this.fromQ.identity(); this.blend = 1; this.arc = 0 }
      this.key = key
    }
    this.blend = Math.min(1, this.blend + dt * speed * 0.45)
    const ease = 1 - (1 - this.blend) ** 2, remain = 1 - ease
    this.at.copy(to.p).addScaledVector(this.fromP, remain)
    const arc = Math.sin(Math.PI * this.blend) * this.arc
    this.at.x += arc * 0.7 * this.m; this.at.y += arc * 0.35
    this.q.copy(this.fromQ).slerp(IDENTITY, ease)
    this.turn.copy(this.q).multiply(to.q)
    this.root.position.copy(this.at); this.root.quaternion.copy(this.turn)

    // A grab opens the hand first, then closes it finger by finger
    if (to.shape !== this.lastShape) {
      if (this.key && !GRIPPY.has(this.lastShape as Shape) && GRIPPY.has(to.shape)) this.grab = 0.055
      this.lastShape = to.shape
    }
    this.grab = Math.max(0, this.grab - dt)
    const shapeName: Shape = this.grab > 0 ? 'open' : to.shape
    if (shapeName !== this.shapeKey) {
      if (this.shapeKey) for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) this.delay[f * 3 + j] = (f === 4 ? 0.014 : f * 0.015) + j * 0.007
      this.shapeKey = shapeName
    }
    const bend = 1 - Math.exp(-24 * dt), shape = SHAPES[shapeName]
    this.joints.forEach((b, i) => {
      if (this.delay[i]! > 0) this.delay[i]! -= dt
      else { const tgt = shape[Math.floor(i / 3)]?.[i % 3] ?? 0; this.bent[i]! += (tgt - this.bent[i]!) * bend }
      b.rotation.y = this.bent[i]!
    })
    // The forearm always comes from the elbow, which breathes and shifts a little out of sight
    this.elbowNow.copy(this.elbowHome)
    this.elbowNow.x += Math.sin(this.time * 0.8 + (this.m > 0 ? 0 : 1.7)) * 0.012
    this.elbowNow.y += Math.sin(this.time * 1.1 + (this.m > 0 ? 0.5 : 2.2)) * 0.01
    const e = this.v.copy(this.elbowNow).sub(this.at).applyQuaternion(this.q.copy(this.turn).invert()); e.x *= this.m
    this.arm.quaternion.setFromUnitVectors(Z, e.sub(WRIST).normalize())
  }
}

/** Your two hands and forearms. What they hold and where is decided in gun.ts. */
export class HandsView {
  readonly right: HandModel; readonly left: HandModel
  private readonly geometry: THREE.BufferGeometry; private readonly slots: number[]
  private kit?: KitId

  constructor(scene: THREE.Object3D) {
    const { geometry, slots } = build()
    this.geometry = geometry; this.slots = slots
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(slots.length * 3), 3))
    this.right = new HandModel(geometry, 1, [0.36, -0.6, -0.12]); this.left = new HandModel(geometry, -1, [-0.34, -0.58, -0.2])
    scene.add(this.right.mesh, this.left.mesh); this.wear('vector')
  }
  /** Each class has gloves and sleeves of its own. */
  wear(kit: KitId): void {
    if (kit === this.kit) return
    this.kit = kit
    const colors = CLOTHES[kit].map((c) => new THREE.Color(c)), a = this.geometry.getAttribute('color')
    this.slots.forEach((s, i) => { const c = colors[s]!; a.setXYZ(i, c.r, c.g, c.b) }); a.needsUpdate = true
  }
  update(dt: number, right: { key: string; hold: Hold }, left: { key: string; hold: Hold; speed?: number }): void {
    this.right.update(dt, right.key, right.hold, REACH); this.left.update(dt, left.key, left.hold, left.speed ?? REACH)
  }
}
