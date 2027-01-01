import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { KitId } from '../content/kits'
import { HandsView, RELEASE, hold, type Hold } from './hands'
import { box, painted } from './rig'

export type Gun = 'rifle' | 'revolver' | 'shotgun' | 'flame'
export type Gesture = 'throw' | 'fling' | 'point' | 'recall' | 'clench'
/** What is on screen this frame, for the hands to hold. */
export interface Bench {
  gun: Gun
  right: THREE.Object3D
  /** Where the right hand has it: the same, but without a twirl around the finger. */
  wrist: THREE.Object3D; twirling: boolean
  /** The gun in the left hand, if there is one. */
  second: THREE.Object3D | null
  /** What else is out: one or two swords, the hammer, the shield. */
  swords: readonly THREE.Object3D[]; hammer: THREE.Object3D | null; shield: THREE.Object3D | null
  /** How far the pump is pulled back. */
  pump: number
  /** Reload from 0 to 1 that the left hand does; 0 when idle or when it has no hand free. */
  reload: number
  /** How many shells that reload loads. */
  rounds: number
  /** The right hand has dropped its gun and has no new one yet. */
  away: boolean
  /** The trigger is held on the gun(s). */
  trigger: boolean; triggerSecond: boolean
  /** Extra lag of the left hand behind the gun, from steps and recoil. */
  lagX: number; lagY: number
  /** The shoulder launcher while it is out, for the left hand to brace. */
  launcher: THREE.Object3D | null
}
interface Key { at: number; hold: Hold }

// All of these are in the gun's own space
const TRIGGER: Record<Gun, Hold> = {
  rifle: hold(1, [0, -0.088, 0.117], [0, -0.34, -0.94], [-1, 0, 0], 'trigger'), revolver: hold(1, [0, -0.082, 0.066], [0, -0.41, -0.91], [-1, 0, 0], 'trigger'),
  shotgun: hold(1, [0, -0.088, 0.117], [0, -0.34, -0.94], [-1, 0, 0], 'trigger'), flame: hold(1, [0, -0.088, 0.117], [0, -0.34, -0.94], [-1, 0, 0], 'trigger'),
}
const TRIGGER2: Partial<Record<Gun, Hold>> = { revolver: hold(-1, [0, -0.082, 0.066], [0, -0.41, -0.91], [1, 0, 0], 'trigger'), shotgun: hold(-1, [0, -0.088, 0.117], [0, -0.34, -0.94], [1, 0, 0], 'trigger') }
const under = (y: number, z: number): Hold => hold(-1, [0, y, z], [0.8, 0.35, -0.5], [0.1, 1, 0], 'cup')
/** The revolver is a one-handed gun: the left hand only comes up to load it, or with a second one. */
const SUPPORT: Record<Exclude<Gun, 'revolver'>, Hold> = { rifle: under(-0.002, -0.28), shotgun: under(-0.024, -0.32), flame: under(0.004, -0.33) }

const away: Hold = hold(-1, [-0.16, -0.5, 0.12], [0.3, 0.6, -0.7], [1, 0, 0], 'grip')
/** Under and to the left of the launcher tube. */
const LAUNCHER = hold(-1, [-0.02, -0.13, 0.06], [0.15, 0.35, -0.9], [0.2, 0.9, 0], 'cup')
const magazine = hold(-1, [0, -0.15, -0.04], [0.1, -0.1, -1], [1, 0, 0], 'grip')
/** When, in parts of a reload, the rifle throws its magazine out and the new one is slammed in. */
const MAG_OUT = 0.13, MAG_IN = 0.48, MAG_SHOWN = 0.24
const slam = (x: number, y: number, z: number): Hold => hold(-1, [x, y, z], [0.15, 0.05, -1], [1, -0.1, 0], 'grip')
const RIFLE: Key[] = [
  { at: 0, hold: SUPPORT.rifle }, { at: 0.06, hold: SUPPORT.rifle }, { at: 0.17, hold: away }, { at: MAG_SHOWN, hold: away },
  // Wide out to the side, a beat there, and then in with a slam
  { at: 0.35, hold: slam(-0.13, -0.27, -0.02) }, { at: 0.42, hold: slam(-0.145, -0.295, -0.01) }, { at: MAG_IN, hold: magazine }, { at: 0.57, hold: magazine }, { at: 0.74, hold: SUPPORT.rifle },
]
const loader = (z: number) => hold(-1, [-0.066, 0.006, z], [0.75, 0.3, -0.6], [0.3, 0, -1], 'ball')
/** The revolver twirls once around the trigger finger and lands with its cylinder out. That drops its cases, gets new rounds from below and shuts on the one move back down (the owner found any more than that a jerk). */
const TWIRL = [0.05, 0.2] as const, OPENS = 0.12, CASES_OUT = 0.22, LOADER_IN = 0.49, SHUTS = 0.74
const REVOLVER: Key[] = [{ at: 0.39, hold: loader(0.13) }, { at: 0.43, hold: loader(0.145) }, { at: LOADER_IN, hold: loader(0.055) }, { at: 1, hold: loader(0.055) }]
/** How much of the way from below the screen up to the revolver the left hand has come. */
const loads = (k: number) => smooth(part(k, 0.29, 0.39)) * (1 - smooth(part(k, 0.57, 0.66)))
const port = hold(-1, [-0.012, -0.072, -0.03], [0.6, 0.5, -0.6], [0.3, 1, -0.2], 'ball'), wait = hold(-1, [-0.05, -0.135, 0], [0.6, 0.5, -0.6], [0.3, 1, -0.2], 'ball'), belt = hold(-1, [-0.17, -0.34, 0.06], [0.4, 0.4, -0.8], [0.5, 0.8, 0], 'ball')
/** The hand stays at the gun and thumbs in as many shells as are missing, one after the other, and then the pump is worked. All of it fits in the same time, so past six it takes two or more at once. */
const FIRST = 0.16, LAST = 0.7, PUSHES = 6, SLOWEST = 0.2
interface Push { from: number; in: number; shells: number }
export function pushes(rounds: number): Push[] {
  const n = Math.max(1, Math.round(rounds)), each = Math.ceil(n / PUSHES), count = Math.ceil(n / each), step = Math.min(SLOWEST, (LAST - FIRST) / count), start = (FIRST + LAST - step * count) / 2
  return Array.from({ length: count }, (_, i) => ({ from: start + i * step, in: start + (i + 0.6) * step, shells: Math.min(each, n - i * each) }))
}
const shotgun = (all: readonly Push[]): Key[] => [{ at: 0, hold: SUPPORT.shotgun }, { at: 0.1, hold: belt }, { at: Math.max(0.101, all[0]!.from - 0.09), hold: belt },
  ...all.flatMap((p) => [{ at: p.from, hold: wait }, { at: p.in, hold: port }]), { at: all.at(-1)!.in + 0.02, hold: port }, { at: 0.765, hold: SUPPORT.shotgun }]

type Handled = 'rifle' | 'revolver' | 'shotgun'
/** What the gun itself does during a reload: metres and radians added to its place. A small move the other way, a quick one into a strong pose, which it holds while the hand works, and quickly back. */
type Move = readonly [at: number, x: number, y: number, z: number, tip: number, yaw: number, roll: number]
const MOVES: Record<Handled, readonly Move[]> = {
  // Thrown on its side, so the magazine flies out to the right; then up, with its underside to the left hand
  rifle: [[0, 0, 0, 0, 0, 0, 0], [0.04, 0, -0.015, 0.015, -0.1, 0, -0.2], [0.13, 0.02, 0.045, 0.02, 0.12, 0.06, 1.25], [0.17, 0.02, 0.045, 0.02, 0.12, 0.06, 1.15], [0.28, 0.03, 0.06, 0.06, 0.72, 0.12, -0.62], [0.43, 0.03, 0.055, 0.06, 0.68, 0.12, -0.6], [0.5, 0.035, 0.09, 0.06, 0.82, 0.12, -0.66], [0.6, 0.03, 0.062, 0.05, 0.66, 0.1, -0.5], [0.78, 0, -0.016, -0.015, -0.09, 0, 0.1], [0.9, 0, 0.003, 0, 0.01, 0, -0.01], [1, 0, 0, 0, 0, 0, 0]],
  revolver: [[0, 0, 0, 0, 0, 0, 0], [0.04, 0, -0.018, 0.01, -0.15, 0, 0.12], [0.13, 0.03, 0.09, 0.03, 0.7, 0, -0.1], [0.21, 0.03, 0.066, 0.05, 1.22, 0.05, -0.16], [0.44, 0.03, 0.06, 0.05, 1.18, 0.05, -0.14], [0.51, 0.03, 0.09, 0.05, 1.28, 0.04, -0.1], [0.62, 0.03, 0.066, 0.05, 1.2, 0.04, -0.1], [0.88, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
  shotgun: [[0, 0, 0, 0, 0, 0, 0], [0.04, 0, -0.015, 0.01, -0.1, 0, 0.14], [0.14, 0.03, 0.06, 0.06, 0.55, 0.16, -0.7], [0.68, 0.03, 0.055, 0.06, 0.5, 0.16, -0.66], [0.765, 0.01, 0.01, 0.02, 0.1, 0.04, -0.1], [0.81, 0.02, 0.05, 0.05, 0.5, 0, -0.12], [0.87, 0, -0.016, -0.025, -0.12, 0, 0.05], [0.95, 0, 0.003, 0, 0.01, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
}
/** Knocks the gun gets when something goes in or snaps shut, and how hard they are next to a shot. */
const KNOCKS: Record<Exclude<Handled, 'shotgun'>, readonly (readonly [at: number, power: number])[]> = {
  rifle: [[MAG_IN, 0.7]], revolver: [[LOADER_IN, 0.2]],
}
const thumbs = (all: readonly Push[]) => [...all.map((p) => [p.in, all.length > 3 ? 0.2 : 0.3] as const), [0.87, 0.5] as const]
const passes = (at: number, before: number, now: number) => before < at && now >= at

/** Where the left hand gets what it throws, below the screen, and when it has it. */
const POCKET = hold(-1, [-0.27, -0.5, -0.42], [-0.1, 1, 0], [0.4, 0.3, -1], 'ball'), DRAWN = 0.1
// Gestures of the left hand, in the camera's space and in seconds. All of them stay clear of the crosshair
const GESTURES: Record<Gesture, { keys: Key[]; time: number; speed: number }> = {
  // Down out of sight, and back up with what it throws
  throw: { time: 0.56, speed: 24, keys: [
    { at: 0, hold: POCKET }, { at: DRAWN, hold: POCKET },
    // Up with it, drawn back past the shoulder, then forward on the release and a low follow-through
    { at: 0.15, hold: hold(-1, [-0.22, -0.1, -0.48], [-0.1, 1, 0.4], [0.2, 0.4, -1], 'ball') },
    { at: 0.205, hold: hold(-1, [-0.28, -0.02, -0.36], [0.1, 1, 0.2], [0.4, 0.5, -1], 'ball') },
    { at: RELEASE, hold: hold(-1, [-0.19, -0.08, -0.66], [0, 0.8, -0.6], [0.2, -0.6, -1], 'ball') },
    { at: 0.37, hold: hold(-1, [-0.11, -0.17, -0.82], [0.2, -0.1, -1], [0.3, -1, -0.1], 'open') },
    { at: 0.56, hold: hold(-1, [-0.08, -0.32, -0.7], [0.4, -0.5, -1], [0.3, -1, 0], 'open') }] },
  fling: { time: 0.34, speed: 36, keys: [
    { at: 0, hold: hold(-1, [-0.24, -0.15, -0.55], [0, 0.4, -1], [0.7, -0.7, 0], 'ball') }, { at: 0.12, hold: hold(-1, [-0.17, -0.14, -0.84], [0.1, 0.2, -1], [0.4, -1, 0], 'open') },
    { at: 0.34, hold: hold(-1, [-0.18, -0.32, -0.7], [0.2, -0.3, -1], [0.4, -1, 0], 'open') }] },
  point: { time: 0.5, speed: 36, keys: [
    { at: 0, hold: hold(-1, [-0.2, -0.17, -0.58], [0.1, 0.1, -1], [0.8, -0.6, 0], 'point') }, { at: 0.12, hold: hold(-1, [-0.17, -0.13, -0.72], [0.14, 0.12, -1], [0.8, -0.6, 0], 'point') },
    { at: 0.5, hold: hold(-1, [-0.18, -0.15, -0.68], [0.14, 0.1, -1], [0.8, -0.6, 0], 'point') }] },
  recall: { time: 0.42, speed: 36, keys: [
    { at: 0, hold: hold(-1, [-0.18, -0.12, -0.72], [0, 0.7, -0.7], [0.3, -0.5, -1], 'open') }, { at: 0.14, hold: hold(-1, [-0.18, -0.12, -0.74], [0, 0.7, -0.7], [0.3, -0.5, -1], 'open') },
    { at: 0.3, hold: hold(-1, [-0.22, -0.2, -0.54], [0, 0.6, -0.8], [0.6, -0.5, -0.6], 'fist') }, { at: 0.42, hold: hold(-1, [-0.23, -0.24, -0.52], [0, 0.6, -0.8], [0.6, -0.5, -0.6], 'fist') }] },
  clench: { time: 0.6, speed: 36, keys: [
    { at: 0, hold: hold(-1, [-0.2, -0.2, -0.6], [0, 1, -0.2], [0.35, 0.1, 1], 'open') }, { at: 0.12, hold: hold(-1, [-0.2, -0.14, -0.6], [0, 1, -0.1], [0.35, 0.1, 1], 'open') },
    { at: 0.24, hold: hold(-1, [-0.2, -0.15, -0.58], [0, 1, 0], [0.35, 0.1, 1], 'fist') }, { at: 0.6, hold: hold(-1, [-0.2, -0.17, -0.58], [0, 1, 0], [0.35, 0.1, 1], 'fist') }] },
}
// Thumb and index finger next to the guard; the other way round it looks held backwards
const HILT = [hold(1, [0, 0, 0.025], [-0.508, -0.743, -0.435], [-0.825, 0.565, 0], 'grip'), hold(-1, [0, 0, 0.025], [0.508, -0.743, -0.435], [0.825, 0.565, 0], 'grip')] as const
const HAFT = hold(1, [0, -0.045, 0], [0, 0, -1], [-1, 0, 0], 'grip'), STRAP = hold(-1, [0, 0, 0.07], [0, 0.1, -1], [1, 0, 0], 'grip')

const smooth = (k: number) => k * k * (3 - 2 * k), part = (k: number, from: number, to: number) => Math.max(0, Math.min(1, (k - from) / (to - from)))
const REST: Move = [0, 0, 0, 0, 0, 0, 0]
const blank = (): Hold => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), shape: 'grip' })
function along(keys: readonly Key[], k: number, out: Hold): Hold {
  let i = 0
  while (i < keys.length - 2 && k >= keys[i + 1]!.at) i++
  const a = keys[i]!, b = keys[i + 1]!, u = smooth(part(k, a.at, b.at))
  out.p.lerpVectors(a.hold.p, b.hold.p, u); out.q.slerpQuaternions(a.hold.q, b.hold.q, u); out.shape = u < 0.5 ? a.hold.shape : b.hold.shape
  return out
}

/** Decides what your two hands do: hold what is out, reload it, throw things and give signs. */
export class Grips {
  readonly hands: HandsView
  /** The rifle's magazine and what else goes into a gun, in the gun's own space. */
  readonly magazine: THREE.Mesh; private readonly loader: THREE.Mesh; private readonly shells: THREE.Mesh[]
  /** The gun that the right hand drops. */
  private readonly dropped = new THREE.Group()
  /** What the left hand is about to throw. */
  private readonly grenade: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private readonly turret: THREE.Mesh
  private thrown: THREE.Object3D | null = null
  private gesture: Gesture | null = null; private since = 0; private turn = 0
  /** Seconds since the right hand threw its gun away. */
  private tossed = 9
  private readonly a = blank(); private readonly b = blank()

  constructor(scene: THREE.Object3D, gun: THREE.Object3D, magazine: THREE.BufferGeometry, paint: THREE.Material) {
    this.hands = new HandsView(scene)
    this.magazine = new THREE.Mesh(magazine, paint)
    const round = (r: number, l: number, x: number, y: number, z: number, color: number) => painted(new THREE.CylinderGeometry(r, r, l, 8).rotateX(Math.PI / 2).translate(x, y, z), color)
    this.loader = new THREE.Mesh(mergeGeometries([round(0.03, 0.022, 0, 0, 0.012, 0x202326), round(0.013, 0.03, 0, 0, 0.03, 0xff4a1c),
      ...[0, 1, 2, 3, 4, 5].map((i) => round(0.0085, 0.04, Math.cos((i * Math.PI) / 3) * 0.025, Math.sin((i * Math.PI) / 3) * 0.025, -0.02, 0xd8a23a))])!, paint)
    const shell = new THREE.Mesh(mergeGeometries([round(0.0125, 0.05, 0, 0, -0.008, 0xd0245c), round(0.0135, 0.016, 0, 0, 0.025, 0xd8a23a)])!, paint)
    this.shells = [shell, shell.clone(), shell.clone()]
    gun.add(this.magazine, this.loader, ...this.shells)
    const cases = Array.from({ length: 6 }, () => new THREE.Mesh(this.brass ??= round(0.0085, 0.045, 0, 0, 0, 0xd8a23a), paint))
    ;[new THREE.Mesh(magazine, paint), ...cases].forEach((mesh, i) => { mesh.visible = false; scene.add(mesh); this.falling.push({ mesh, v: new THREE.Vector3(), spin: new THREE.Vector3(i ? 9 + 4 * (i % 3) : -5, 0, i ? 3 * (i % 2) : 3), on: false, reach: 0 }) })
    this.dropped.visible = false; scene.add(this.dropped); this.falling.push({ mesh: this.dropped, v: new THREE.Vector3(), spin: new THREE.Vector3(-3.5, 0, -1.5), on: false, reach: 0.45 })
    this.grenade = new THREE.Mesh(new THREE.IcosahedronGeometry(0.038, 0), new THREE.MeshBasicMaterial())
    this.turret = new THREE.Mesh(mergeGeometries([painted(box(0.085, 0.085, 0.085), 0xe8e9e7), painted(box(0.09, 0.026, 0.09), 0x35d07f)])!, paint)
    scene.add(this.grenade, this.turret)
    for (const s of this.shells) s.visible = false
    this.loader.visible = this.grenade.visible = this.turret.visible = false
  }

  /** The left hand lets go of what it holds and does this. A throw shows what is thrown until it leaves the hand. */
  sign(gesture: Gesture, item?: 'turret' | number): void {
    this.gesture = gesture; this.since = 0; this.turn++
    this.thrown = item === undefined ? null : item === 'turret' ? this.turret : this.grenade
    if (typeof item === 'number') this.grenade.material.color.set(item)
  }
  /** What was thrown has already hit something close by: the hand no longer has it, and goes back to the gun. */
  spent(): void { if (this.thrown && this.since < RELEASE) this.gesture = this.thrown = null }
  /** The right hand throws its gun away. */
  toss(): void { this.tossed = 0 }
  /** What the gun looks like that the right hand drops. */
  carry(gun: THREE.Object3D): void { this.dropped.clear(); const copy = gun.clone(); copy.visible = true; this.dropped.add(copy) }
  /** The right hand lets go of its gun, which falls out of view. */
  letGo(from: THREE.Object3D): void { this.drop(this.dropped, from.position, from.quaternion, this.v.set(0.12, 0.25, 0.1)) }

  /** What the parts of a gun do while the left hand reloads it, `k` of the way through; `before` is where that was a frame ago. */
  static work(gun: Gun, k: number, before: number, rounds = 1): { move: Move; knock: number; open: number; pump: number; twirl: number } {
    if (gun === 'flame' || k <= 0) return { move: REST, knock: 0, open: 0, pump: 0, twirl: 0 }
    const keys = MOVES[gun], i = Math.max(0, keys.findLastIndex((m) => m[0] <= k)), a = keys[i]!, b = keys[i + 1] ?? a, u = smooth(part(k, a[0], b[0] + 1e-6))
    return {
      move: a.map((v, n) => v + (b[n]! - v) * u) as unknown as Move, knock: (gun === 'shotgun' ? thumbs(pushes(rounds)) : KNOCKS[gun]).reduce((sum, [at, power]) => sum + (passes(at, before, k) ? power : 0), 0),
      open: gun === 'revolver' ? smooth(part(k, OPENS, OPENS + 0.05)) - smooth(part(k, SHUTS - 0.05, SHUTS)) : 0, pump: gun === 'shotgun' ? 0.1 * (smooth(part(k, 0.765, 0.81)) - smooth(part(k, 0.83, 0.87))) : 0,
      twirl: gun === 'revolver' ? 2 * Math.PI * smooth(part(k, ...TWIRL)) : 0,
    }
  }

  /** What falls out of the gun: in the camera's space, until it is below the screen. */
  private readonly falling: { mesh: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3; on: boolean; reach: number }[] = []
  private drop(mesh: THREE.Object3D, at: THREE.Vector3, turn: THREE.Quaternion, v: THREE.Vector3): void {
    const f = this.falling.find((i) => i.mesh === mesh)!
    f.on = mesh.visible = true; f.v.copy(v); mesh.position.copy(at); mesh.quaternion.copy(turn)
  }
  private fall(dt: number): void {
    for (const f of this.falling) {
      if (!f.on) continue
      f.v.y -= 5 * dt; f.mesh.position.addScaledVector(f.v, dt); f.mesh.rotateX(f.spin.x * dt); f.mesh.rotateZ(f.spin.z * dt)
      f.on = f.mesh.visible = f.mesh.position.y > 0.8 * f.mesh.position.z - f.reach && f.mesh.position.x < -1.5 * f.mesh.position.z + f.reach
    }
  }
  /** The old magazine and the empty cases leave the gun. */
  private empty(b: Bench, before: number): void {
    const g = b.right, k = b.reload, v = this.v
    if (b.gun === 'rifle' && passes(MAG_OUT, before, k)) this.drop(this.falling[0]!.mesh, g.position, g.quaternion, v.set(1.1, 0.85, 0.1))
    if (b.gun === 'revolver' && passes(CASES_OUT, before, k)) for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3, at = this.a.p.set(-0.058 + Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0.02).applyQuaternion(g.quaternion).add(g.position)
      this.drop(this.falling[1 + i]!.mesh, at, g.quaternion, v.set(Math.cos(a) * 0.12 - 0.1, Math.sin(a) * 0.1, 0.35 + 0.1 * (i % 3)).applyQuaternion(g.quaternion))
    }
  }
  private last = 0
  private brass?: THREE.BufferGeometry

  update(dt: number, b: Bench, kit: KitId, x: number, y: number): void {
    this.hands.wear(kit)
    this.tossed += dt
    this.fall(dt); this.empty(b, this.last); this.last = b.reload
    if (this.gesture && (this.since += dt) >= GESTURES[this.gesture].time) this.gesture = null
    const busy = !!this.gesture, k = b.reload

    // Right hand
    const sword = b.swords[0], held = sword ?? b.hammer ?? b.wrist
    let right = this.on(held, sword ? HILT[0] : b.hammer ? HAFT : TRIGGER[b.gun], this.a), rightKey = sword ? 'sword' : b.hammer ? 'hammer' : b.gun
    if (b.twirling && held === b.wrist) right.shape = 'spin'
    if (b.away && held === b.wrist) right.shape = 'open'
    if (b.trigger && held === b.wrist) right.shape = 'squeeze'
    if (this.tossed < GESTURES.fling.time) { right = this.mirror(along(GESTURES.fling.keys, this.tossed, this.a)); rightKey = 'toss' }

    // Left hand: a gesture first, then what it holds, then the reload, then a steadying hand on the gun
    let left = this.b, key: string
    if (this.gesture) { along(GESTURES[this.gesture].keys, this.since, left); left.p.x += x; left.p.y += y; key = `${this.gesture} ${this.turn}` }
    else if (b.launcher) { left = this.on(b.launcher, LAUNCHER, left); key = 'launcher' }
    else if (b.shield) { left = this.on(b.shield, STRAP, left); key = 'shield' }
    else if (b.second) { left = this.on(b.second, TRIGGER2[b.gun]!, left); left.p.x += b.lagX * 0.6; left.p.y += b.lagY * 0.6; key = 'second'; if (b.triggerSecond) left.shape = 'squeeze' }
    else if (b.swords[1]) { left = this.on(b.swords[1], HILT[1], left); key = 'sword' }
    // Nothing to do: never idle in view, always below the screen
    else if (sword || b.hammer || b.away || (b.gun === 'revolver' && k <= 0)) { left.p.copy(POCKET.p); left.q.copy(POCKET.q); left.shape = POCKET.shape; key = 'pocket' }
    else if (k > 0) {
      along(b.gun === 'rifle' ? RIFLE : b.gun === 'revolver' ? REVOLVER : shotgun(pushes(b.rounds)), k, left)
      if (b.gun === 'shotgun' && k > 0.75) left.p.z += b.pump
      this.load(b.gun, k, left, busy, b.rounds); left = this.on(b.right, left, left); key = 'reload'
      if (b.gun === 'revolver') { const u = 1 - loads(k); left.p.lerp(POCKET.p, u); left.q.slerp(POCKET.q, u); this.loader.position.add(this.v.copy(left.p).sub(b.right.position).applyQuaternion(this.back.copy(b.right.quaternion).invert())) }
    } else {
      left = this.on(b.right, SUPPORT[b.gun as Exclude<Gun, 'revolver'>], left); left.p.x += b.lagX; left.p.y += b.lagY; key = b.gun
      if (b.gun === 'shotgun' && b.pump) left.p.addScaledVector(this.v.set(0, 0, 1).applyQuaternion(b.right.quaternion), b.pump)
    }
    if (k <= 0 || busy) this.load(b.gun, busy ? k : 0, null, busy)
    this.hands.update(dt, { key: rightKey, hold: right }, { key, hold: left, ...(this.gesture && { speed: GESTURES[this.gesture].speed }) })

    for (const t of [this.grenade, this.turret]) t.visible = busy && this.thrown === t && this.since >= DRAWN && this.since < RELEASE
    if (busy && this.thrown) { this.thrown.position.copy(this.hands.left.at); this.thrown.quaternion.copy(this.hands.left.turn) }
  }

  /** Puts the magazine, the speed loader or a shell where the hand has it. While the hand is away for a throw they stay out of sight. */
  private load(gun: Gun, k: number, hand: Hold | null, busy: boolean, rounds = 1): void {
    this.magazine.visible = gun === 'rifle' && !(k > MAG_OUT && k < (busy ? MAG_IN : MAG_SHOWN))
    this.magazine.position.set(0, 0, 0)
    this.loader.visible = false
    for (const s of this.shells) s.visible = false
    if (!hand) return
    if (gun === 'rifle' && k > MAG_SHOWN && k < MAG_IN) this.magazine.position.copy(hand.p).sub(magazine.p)
    if (gun === 'revolver' && k > 0.27 && k < 0.66) { this.loader.visible = true; this.loader.position.set(0, 0, -0.015) }
    if (gun !== 'shotgun') return
    const all = pushes(rounds), i = all.findIndex((p) => k < p.in), p = all[i]
    // From the belt the first time; after that the hand has the next one once it is on its way back up
    if (p && k > (i ? (all[i - 1]!.in + p.from) / 2 : p.from - 0.045)) this.shells.forEach((s, n) => { s.visible = n < p.shells; s.position.copy(hand.p); s.position.x -= 0.027 * n; s.position.y += 0.015; s.position.z -= 0.02 })
  }

  private readonly v = new THREE.Vector3(); private readonly back = new THREE.Quaternion()
  /** A hold on a moving thing, in the camera's space. */
  private on(thing: THREE.Object3D, h: Hold, out: Hold): Hold {
    out.p.copy(h.p).multiply(thing.scale).applyQuaternion(thing.quaternion).add(thing.position); out.q.copy(h.q).premultiply(thing.quaternion); out.shape = h.shape
    return out
  }
  private mirror(h: Hold): Hold { h.p.x *= -1; h.q.y *= -1; h.q.z *= -1; return h }
}
