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
  /** The gun in the left hand, if there is one. */
  second: THREE.Object3D | null
  /** What else is out: one or two swords, the hammer, the shield. */
  swords: readonly THREE.Object3D[]; hammer: THREE.Object3D | null; shield: THREE.Object3D | null
  /** How far the pump is pulled back. */
  pump: number
  /** Reload from 0 to 1 that the left hand does; 0 when idle or when it has no hand free. */
  reload: number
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
const magazine = hold(-1, [0, -0.15, -0.04], [0.1, -0.1, -1], [1, 0, 0], 'grip')
/** When, in parts of a reload, the rifle throws its magazine out and the new one is pushed in. */
const MAG_OUT = 0.14, MAG_IN = 0.585
const below = (y: number): Hold => hold(-1, [-0.02, y, -0.01], [0.15, 0.05, -1], [1, -0.1, 0], 'grip')
const RIFLE: Key[] = [
  { at: 0, hold: SUPPORT.rifle }, { at: 0.09, hold: SUPPORT.rifle }, { at: 0.25, hold: away }, { at: 0.34, hold: away },
  // Up to the gun, a little back, and then in with a push
  { at: 0.49, hold: below(-0.265) }, { at: 0.535, hold: below(-0.285) }, { at: MAG_IN, hold: magazine }, { at: 0.67, hold: magazine }, { at: 0.86, hold: SUPPORT.rifle },
]
const loader = (z: number) => hold(-1, [-0.066, 0.006, z], [0.75, 0.3, -0.6], [0.3, 0, -1], 'ball')
/** The cylinder swings out, drops its cases, gets new rounds and is flicked shut. */
const OPENS = 0.1, CASES_OUT = 0.2, LOADER_IN = 0.63, SHUTS = 0.8
const REVOLVER: Key[] = [{ at: 0, hold: away }, { at: 0.38, hold: away }, { at: 0.51, hold: loader(0.12) }, { at: 0.57, hold: loader(0.135) }, { at: LOADER_IN, hold: loader(0.055) }, { at: 0.68, hold: loader(0.055) }, { at: 0.79, hold: away }, { at: 1, hold: away }]
const port = hold(-1, [-0.008, -0.075, -0.03], [0.6, 0.5, -0.6], [0.3, 1, -0.2], 'ball'), belt = hold(-1, [-0.17, -0.3, 0.06], [0.4, 0.4, -0.8], [0.5, 0.8, 0], 'ball')
/** Three shells go in, one after the other, and then the pump is worked. */
const SHELLS = [0.13, 0.34, 0.55], SHELL = 0.2, SHELL_IN = SHELL * 0.62
const SHOTGUN: Key[] = [{ at: 0, hold: SUPPORT.shotgun }, ...SHELLS.flatMap((s) => [{ at: s, hold: belt }, { at: s + SHELL_IN, hold: port }, { at: s + SHELL * 0.8, hold: port }]), { at: 0.84, hold: SUPPORT.shotgun }]

type Handled = 'rifle' | 'revolver' | 'shotgun'
/** What the gun itself does during a reload: metres and radians added to its place. A small move the other way comes before every big one, and it swings past its rest at the end. */
type Move = readonly [at: number, x: number, y: number, z: number, tip: number, yaw: number, roll: number]
const MOVES: Record<Handled, readonly Move[]> = {
  rifle: [[0, 0, 0, 0, 0, 0, 0], [0.07, 0, -0.014, 0.015, -0.07, 0, 0.12], [0.16, 0, 0.022, 0, 0.32, 0.12, -0.55], [0.3, 0, 0.008, 0, 0.18, 0.14, -0.42], [0.53, 0, 0, 0, 0.14, 0.14, -0.38], [0.6, 0, 0.018, 0, 0.24, 0.14, -0.42], [0.7, 0, 0.01, 0, 0.2, 0.1, -0.3], [0.85, 0, -0.012, -0.015, -0.07, 0, 0.07], [1, 0, 0, 0, 0, 0, 0]],
  revolver: [[0, 0, 0, 0, 0, 0, 0], [0.06, 0, -0.012, 0.01, -0.1, 0, 0.18], [0.15, 0.02, 0.02, 0, 0.62, 0.1, -0.5], [0.34, 0.02, 0.03, 0.01, 0.74, 0.1, -0.42], [0.47, 0, 0, 0, 0.26, 0.16, -0.3], [0.66, 0, -0.004, 0, 0.24, 0.16, -0.3], [0.74, 0.01, -0.004, 0, 0.3, 0, 0.3], [0.81, 0.01, 0.012, 0, 0.3, 0.14, -0.55], [0.92, 0, -0.008, -0.01, -0.08, 0, 0.08], [1, 0, 0, 0, 0, 0, 0]],
  shotgun: [[0, 0, 0, 0, 0, 0, 0], [0.06, 0, -0.012, 0.01, -0.06, 0, 0.1], [0.15, 0, 0.015, 0, 0.22, 0.14, -0.46], [0.74, 0, 0.008, 0, 0.18, 0.14, -0.42], [0.84, 0, -0.008, -0.01, 0, 0.02, -0.05], [0.9, 0, 0.018, 0.035, 0.24, 0, -0.06], [0.95, 0, -0.01, -0.025, -0.1, 0, 0.03], [1, 0, 0, 0, 0, 0, 0]],
}
/** Knocks the gun gets when something goes in or snaps shut, and how hard they are next to a shot. */
const KNOCKS: Record<Handled, readonly (readonly [at: number, power: number])[]> = {
  rifle: [[MAG_IN, 0.5]], revolver: [[OPENS + 0.05, 0.15], [LOADER_IN, 0.12], [SHUTS, 0.3]], shotgun: [...SHELLS.map((s) => [s + SHELL_IN, 0.28] as const), [0.95, 0.35]],
}
const passes = (at: number, before: number, now: number) => before < at && now >= at

/** Where the left hand gets what it throws, below the screen, and when it has it. */
const POCKET = hold(-1, [-0.27, -0.5, -0.42], [-0.1, 1, 0], [0.4, 0.3, -1], 'ball'), DRAWN = 0.1
// Gestures of the left hand, in the camera's space and in seconds. All of them stay clear of the crosshair
const GESTURES: Record<Gesture, { keys: Key[]; time: number; speed: number }> = {
  // Down out of sight, and back up with what it throws
  throw: { time: 0.56, speed: 24, keys: [
    { at: 0, hold: POCKET }, { at: DRAWN, hold: POCKET }, { at: 0.2, hold: hold(-1, [-0.23, -0.08, -0.45], [-0.1, 1, 0.4], [0.2, 0.4, -1], 'ball') },
    { at: RELEASE, hold: hold(-1, [-0.19, -0.08, -0.66], [0, 0.8, -0.6], [0.2, -0.6, -1], 'ball') }, { at: 0.36, hold: hold(-1, [-0.12, -0.18, -0.8], [0.2, -0.1, -1], [0.3, -1, -0.1], 'open') },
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
/** The left hand while the right one swings a sword or the hammer, in the camera's space. */
const GUARD = hold(-1, [-0.23, -0.21, -0.62], [0.25, 0.45, -1], [1, -0.25, 0], 'fist')
const HILT = [hold(1, [0, 0, 0.025], [-0.75, 0.66, 0], [-0.66, -0.75, 0], 'grip'), hold(-1, [0, 0, 0.025], [0.75, 0.66, 0], [0.66, -0.75, 0], 'grip')] as const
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
  readonly magazine: THREE.Mesh; private readonly loader: THREE.Mesh; private readonly shell: THREE.Mesh
  /** What the left hand is about to throw. */
  private readonly grenade: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private readonly turret: THREE.Mesh
  private thrown: THREE.Object3D | null = null
  private gesture: Gesture | null = null; private since = 0; private turn = 0
  /** Seconds since the right hand threw its gun away. */
  private tossed = 9
  private readonly a = blank(); private readonly b = blank()

  constructor(scene: THREE.Scene, gun: THREE.Object3D, magazine: THREE.BufferGeometry, paint: THREE.Material) {
    this.hands = new HandsView(scene)
    this.magazine = new THREE.Mesh(magazine, paint)
    const round = (r: number, l: number, x: number, y: number, z: number, color: number) => painted(new THREE.CylinderGeometry(r, r, l, 8).rotateX(Math.PI / 2).translate(x, y, z), color)
    this.loader = new THREE.Mesh(mergeGeometries([round(0.03, 0.022, 0, 0, 0.012, 0x202326), round(0.013, 0.03, 0, 0, 0.03, 0xff4a1c),
      ...[0, 1, 2, 3, 4, 5].map((i) => round(0.0085, 0.04, Math.cos((i * Math.PI) / 3) * 0.025, Math.sin((i * Math.PI) / 3) * 0.025, -0.02, 0xd8a23a))])!, paint)
    this.shell = new THREE.Mesh(mergeGeometries([round(0.0125, 0.05, 0, 0, -0.008, 0xd0245c), round(0.0135, 0.016, 0, 0, 0.025, 0xd8a23a)])!, paint)
    gun.add(this.magazine, this.loader, this.shell)
    const cases = Array.from({ length: 6 }, () => new THREE.Mesh(this.brass ??= round(0.0085, 0.045, 0, 0, 0, 0xd8a23a), paint))
    ;[new THREE.Mesh(magazine, paint), ...cases].forEach((mesh, i) => { mesh.visible = false; scene.add(mesh); this.falling.push({ mesh, v: new THREE.Vector3(), spin: new THREE.Vector3(i ? 9 + 4 * (i % 3) : -5, 0, i ? 3 * (i % 2) : 3), on: false }) })
    this.grenade = new THREE.Mesh(new THREE.IcosahedronGeometry(0.038, 0), new THREE.MeshBasicMaterial())
    this.turret = new THREE.Mesh(mergeGeometries([painted(box(0.085, 0.085, 0.085), 0xe8e9e7), painted(box(0.09, 0.026, 0.09), 0x35d07f)])!, paint)
    scene.add(this.grenade, this.turret)
    this.loader.visible = this.shell.visible = this.grenade.visible = this.turret.visible = false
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

  /** What the parts of a gun do while the left hand reloads it, `k` of the way through; `before` is where that was a frame ago. */
  static work(gun: Gun, k: number, before: number): { move: Move; knock: number; open: number; pump: number } {
    if (gun === 'flame' || k <= 0) return { move: REST, knock: 0, open: 0, pump: 0 }
    const keys = MOVES[gun], i = Math.max(0, keys.findLastIndex((m) => m[0] <= k)), a = keys[i]!, b = keys[i + 1] ?? a, u = smooth(part(k, a[0], b[0] + 1e-6))
    return {
      move: a.map((v, n) => v + (b[n]! - v) * u) as unknown as Move, knock: KNOCKS[gun].reduce((sum, [at, power]) => sum + (passes(at, before, k) ? power : 0), 0),
      open: gun === 'revolver' ? smooth(part(k, OPENS, OPENS + 0.05)) - smooth(part(k, SHUTS - 0.03, SHUTS)) : 0, pump: gun === 'shotgun' ? 0.1 * (smooth(part(k, 0.85, 0.9)) - smooth(part(k, 0.91, 0.95))) : 0,
    }
  }

  /** What falls out of the gun: in the camera's space, until it is below the screen. */
  private readonly falling: { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; on: boolean }[] = []
  private drop(mesh: THREE.Mesh, at: THREE.Vector3, turn: THREE.Quaternion, v: THREE.Vector3): void {
    const f = this.falling.find((i) => i.mesh === mesh)!
    f.on = mesh.visible = true; f.v.copy(v); mesh.position.copy(at); mesh.quaternion.copy(turn)
  }
  private fall(dt: number): void {
    for (const f of this.falling) {
      if (!f.on) continue
      f.v.y -= 5 * dt; f.mesh.position.addScaledVector(f.v, dt); f.mesh.rotateX(f.spin.x * dt); f.mesh.rotateZ(f.spin.z * dt)
      f.on = f.mesh.visible = f.mesh.position.y > 0.8 * f.mesh.position.z
    }
  }
  /** The old magazine and the empty cases leave the gun. */
  private empty(b: Bench, before: number): void {
    const g = b.right, k = b.reload, v = this.v
    if (b.gun === 'rifle' && passes(MAG_OUT, before, k)) this.drop(this.falling[0]!.mesh, g.position, g.quaternion, v.set(-0.25, -1.1, 0.1).applyQuaternion(g.quaternion))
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
    const sword = b.swords[0], held = sword ?? b.hammer ?? b.right
    let right = this.on(held, sword ? HILT[0] : b.hammer ? HAFT : TRIGGER[b.gun], this.a), rightKey = sword ? 'sword' : b.hammer ? 'hammer' : b.gun
    if (this.tossed < GESTURES.fling.time) { right = this.mirror(along(GESTURES.fling.keys, this.tossed, this.a)); rightKey = 'toss' }

    // Left hand: a gesture first, then what it holds, then the reload, then a steadying hand on the gun
    let left = this.b, key: string
    if (this.gesture) { along(GESTURES[this.gesture].keys, this.since, left); left.p.x += x; left.p.y += y; key = `${this.gesture} ${this.turn}` }
    else if (b.shield) { left = this.on(b.shield, STRAP, left); key = 'shield' }
    else if (b.second) { left = this.on(b.second, TRIGGER2[b.gun]!, left); key = 'second' }
    else if (b.swords[1]) { left = this.on(b.swords[1], HILT[1], left); key = 'sword' }
    else if (sword || b.hammer) { left.p.copy(GUARD.p); left.p.x += x; left.p.y += y; left.q.copy(GUARD.q); left.shape = GUARD.shape; key = 'guard' }
    else if (k > 0) {
      along(b.gun === 'rifle' ? RIFLE : b.gun === 'revolver' ? REVOLVER : SHOTGUN, k, left)
      if (b.gun === 'shotgun' && k > 0.8) left.p.z += b.pump
      this.load(b.gun, k, left, busy); left = this.on(b.right, left, left); key = 'reload'
    } else {
      left = this.on(b.right, b.gun === 'revolver' ? away : SUPPORT[b.gun], left); key = b.gun
      if (b.gun === 'shotgun' && b.pump) left.p.addScaledVector(this.v.set(0, 0, 1).applyQuaternion(b.right.quaternion), b.pump)
    }
    if (k <= 0 || busy) this.load(b.gun, busy ? k : 0, null, busy)
    this.hands.update(dt, { key: rightKey, hold: right }, { key, hold: left, ...(this.gesture && { speed: GESTURES[this.gesture].speed }) })

    for (const t of [this.grenade, this.turret]) t.visible = busy && this.thrown === t && this.since >= DRAWN && this.since < RELEASE
    if (busy && this.thrown) { this.thrown.position.copy(this.hands.left.at); this.thrown.quaternion.copy(this.hands.left.turn) }
  }

  /** Puts the magazine, the speed loader or a shell where the hand has it. While the hand is away for a throw they stay out of sight. */
  private load(gun: Gun, k: number, hand: Hold | null, busy: boolean): void {
    this.magazine.visible = gun === 'rifle' && !(k > MAG_OUT && k < (busy ? MAG_IN : 0.3))
    this.magazine.position.set(0, 0, 0)
    this.loader.visible = this.shell.visible = false
    if (!hand) return
    if (gun === 'rifle' && k > 0.3 && k < MAG_IN) this.magazine.position.copy(hand.p).sub(magazine.p)
    if (gun === 'revolver' && k > 0.36 && k < 0.79) { this.loader.visible = true; this.loader.position.copy(hand.p); this.loader.position.z -= 0.015 }
    if (gun === 'shotgun' && SHELLS.some((s) => k > s && k < s + SHELL * 0.7)) { this.shell.visible = true; this.shell.position.copy(hand.p); this.shell.position.y += 0.015; this.shell.position.z -= 0.02 }
  }

  private readonly v = new THREE.Vector3()
  /** A hold on a moving thing, in the camera's space. */
  private on(thing: THREE.Object3D, h: Hold, out: Hold): Hold {
    out.p.copy(h.p).multiply(thing.scale).applyQuaternion(thing.quaternion).add(thing.position); out.q.copy(h.q).premultiply(thing.quaternion); out.shape = h.shape
    return out
  }
  private mirror(h: Hold): Hold { h.p.x *= -1; h.q.y *= -1; h.q.z *= -1; return h }
}
