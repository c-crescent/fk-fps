import * as THREE from 'three'
import type { LeftHand } from './gun'

type Swords = NonNullable<LeftHand['sword']>
/** A plane tilted by `roll`, through a point near the shoulder. The blade swings in it like on a real arm, edge first, from angle `from` to `to` (radians, to the left of straight ahead). */
interface Cut {
  x: number; y: number; roll: number; from: number; to: number
  /** The wrist: how far the blade trails behind the hand at the start and runs ahead of it at the end, so the tip draws a much wider arc than the hand. */
  wrist: number; lean: number; trail: number
  /** Metres further out, and how much higher the tip starts than it cuts. */
  out: number; rise: number
  /** A backhand: the hand is turned half way around the handle, so you see its back and no thumb. It turns back on the way out, by this much. */
  back?: number
  /** Drawn back this much further along the arc before the cut, past where the blade rests: a swing needs momentum (the owner's words). */
  cock?: number
}
interface Pose { p: THREE.Vector3; q: THREE.Quaternion }

/** Two swords. For the right hand; the left one mirrors them. */
const DOWN: Cut = { x: 0.1, y: -0.2, roll: 0.72, from: -0.66, to: 0.8, wrist: 0, lean: 0.42, trail: 0.1, out: 0, rise: 0 }        // high right to low left
const OPEN: Cut = { ...DOWN, from: DOWN.to, to: DOWN.from }                      // two swords: from crossed, back up and out
/** One sword: from top right to bottom left, and back up the same way as a backhand, with the hand turned 180 degrees: thumb down, and you only see its back (the owner's words). */
const RIGHT: Cut = { x: 0.06, y: -0.2, roll: 0.72, from: -0.54, to: 0.6, wrist: 1.05, lean: 0.27, trail: 0.2, out: 0.14, rise: 0.1, cock: 0.35 }
const LEFT: Cut = { ...RIGHT, y: -0.13, lean: 0.22, from: 0.4, to: RIGHT.from, rise: 0, back: 1.5 }
const WIDE: Cut = { x: 0.05, y: -0.24, roll: 0.3, from: -1.1, to: 1.2, wrist: 0, lean: 0.42, trail: 0.16, out: 0, rise: 0 }         // Dash Cut
/** How far the hand is from the shoulder, and where on the blade the trail runs. */
const ARM = 0.5, LONG = 1.25, TIP = 0.77 * LONG, MID = 0.5 * LONG
const STRIKE = 0.1, SWEEP = 0.13, AFTER = 0.09, HOLD = 0.12, SEGMENTS = 28, DASH = 0.26
const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), step = new THREE.Quaternion()

/** One sword at rest, blade up and out to the right, where the first cut comes from (the owner's picture). */
const back = new THREE.Vector3(-0.6, -0.75, 0.42).normalize(), across = new THREE.Vector3(-back.y, back.x, 0).normalize()
const REST: Pose = { p: new THREE.Vector3(0.12, -0.19, -0.44), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(back, across), back)) }
/** Between the two cuts it waits low on the left, thumb down: where the backhand starts, but in sight. */
const LOW = new THREE.Vector3(-0.15, -0.165, -0.54), FORWARD = -0.3

/** One or two swords in your hands. The simulation decides when a cut lands; at that moment the blade crosses the middle of the screen. */
export class SwordView {
  private readonly hands: { blade: THREE.Object3D; trail: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; at: Pose }[]
  private turn = 0; private winding = false; private last = 9
  private readonly goal: Pose = { p: new THREE.Vector3(), q: new THREE.Quaternion() }

  constructor(scene: THREE.Object3D, sword: THREE.Object3D) {
    this.hands = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), index: number[] = []
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage))
      // Pale at the tip, purple inside, and nothing at the far end
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: SEGMENTS + 1 }, (_, i) => { const k = (i / SEGMENTS) ** 1.5; return [0.75, 0.55, 1, 0.95 * k, 0.32, 0.1, 1, 0.35 * k] }).flat(), 4))
      for (let i = 0; i < SEGMENTS; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
      g.setIndex(index)
      const trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })), blade = sword.clone()
      blade.scale.set(0.85, 0.85, LONG)
      trail.frustumCulled = blade.visible = trail.visible = false; scene.add(blade, trail)
      return { blade, trail, at: { p: new THREE.Vector3(0.27, -0.8, -0.45), q: new THREE.Quaternion() } }
    })
  }

  /** `drawn`: how far the swords have replaced the shotgun, 0 to 1. `blow`: a melee strike with the hilt, 0 to 1. x and y sway with your steps. */
  update(dt: number, w: Swords | undefined, drawn: number, blow: number, x: number, y: number): void {
    if (!w || drawn < 0.02) { for (const h of this.hands) h.blade.visible = h.trail.visible = false; this.turn = 0; this.winding = false; return }
    // Every new cut comes from the other side; after a pause it starts over
    if (w.lands > 0 && !this.winding) this.turn = this.last > 1.3 ? 0 : this.turn + 1
    if (w.dashing) this.turn = 0
    this.winding = w.lands > 0; this.last = w.since
    this.dashed = w.dashing || (this.dashed && w.lands <= 0)
    const cut = this.dashed ? WIDE : w.two ? (this.turn % 2 ? OPEN : DOWN) : this.turn % 2 ? LEFT : RIGHT
    const from = -(cut.cock ?? 0), strike = Math.min(cut.cock ? SWEEP : STRIKE, w.full * 0.55), now = w.lands > 0 ? -w.lands : w.since
    /** How far along the arc the blade is, `t` seconds after the cut landed. */
    const along = (t: number) => cut === WIDE ? Math.min(1, Math.max(0, t / DASH)) : t < -strike ? from : t < 0 ? from + (0.5 - from) * (1 + t / strike) ** 2 : t < AFTER ? 1 - 0.5 * (1 - t / AFTER) ** 2 : 1
    const u = along(now), cutting = w.lands > 0 ? now > -strike : now < (cut === WIDE ? DASH : AFTER)
    // After a cut it follows through, then waits in sight on the side it ended on, ready for the way back
    const follow = w.lands <= 0 && w.since < (cut === WIDE ? DASH : 0) + HOLD, ready = !follow && w.since < (w.two ? 0.95 : 1.3) && this.last < 9 && (cut === DOWN || cut === RIGHT)
    this.hands.forEach((h, i) => {
      const m = i ? -1 : 1, { goal } = this
      h.blade.visible = i === 0 || w.two; h.trail.visible = false
      if (!h.blade.visible) return
      if (cutting || w.lands > 0 || follow) this.pose(goal, cut, u, m, w.lands > 0 && !cutting && w.two ? 0.3 : 0)
      else if (!w.two) {
        if (ready) { this.pose(goal, LEFT, 0, m, 0); goal.p.copy(LOW); goal.q.multiply(step.setFromAxisAngle(Y, FORWARD)) } else { goal.p.copy(REST.p); goal.q.copy(REST.q) }
      }
      else { const side = ready ? -m * 0.35 : m; goal.p.set(side * 0.27, -0.2, -0.47); goal.q.setFromEuler(new THREE.Euler(0.55, side * -0.2, (ready ? m * 0.6 : side * -0.3))) }
      const k = cutting ? 1 : 1 - Math.exp(-(w.lands > 0 ? 4 / Math.max(0.03, w.full - strike) : 16) * dt)
      h.at.p.lerp(goal.p, k); h.at.q.slerp(goal.q, k)
      h.blade.position.copy(h.at.p); h.blade.quaternion.copy(h.at.q)
      h.blade.position.x += x; h.blade.position.y += y - (1 - drawn) * 0.6; h.blade.position.z -= i ? 0 : blow * 0.2
      // Coming up from the hip, the blade swings out to its side before it settles
      if (drawn < 1) {
        const e = 1 - drawn
        h.blade.position.x += e * 0.16 * m; h.blade.position.z -= e * 0.08
        h.blade.quaternion.multiply(step.setFromAxisAngle(Z, -m * e * 0.55)).multiply(step.setFromAxisAngle(X, e * 0.3))
      }
      const tail = along(now - cut.trail)
      if ((cutting || w.lands <= 0) && u - tail > 0.01) { h.trail.visible = true; h.trail.position.set(x, y, 0); this.streak(h.trail, cut, tail, u, m) }
    })
  }
  /** The blade in this hand, or null when there is none out. */
  blade(i: number): THREE.Object3D | null { const b = this.hands[i]!.blade; return b.visible ? b : null }
  private dashed = false
  private readonly spot: Pose = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; private readonly point = new THREE.Vector3()

  /** The blade at `u` of the way. `lift` draws it back out of the plane a little, before the strike. */
  private pose(out: Pose, c: Cut, u: number, m: number, lift: number): void {
    out.q.setFromAxisAngle(Z, m * c.roll).multiply(step.setFromAxisAngle(Y, m * (c.from + (c.to - c.from) * u)))
    out.p.set(0, 0, -ARM).applyQuaternion(out.q); out.p.x += m * c.x; out.p.y += c.y; out.p.z -= c.out
    out.q.multiply(step.setFromAxisAngle(Y, m * Math.sign(c.to - c.from) * c.wrist * Math.max(-1.15, 2 * u - 1))).multiply(step.setFromAxisAngle(X, c.lean + c.rise * Math.max(0, 1 - 2 * u) ** 1.5 + lift))
    // Drawn back for the backhand, the hand goes out to the side rather than down out of sight
    if (c.back && u < 0) { out.p.x += m * 0.3 * u; out.p.y -= 0.42 * u }
    if (c.back) out.q.multiply(step.setFromAxisAngle(Z, m * (Math.PI + c.back * Math.max(0, 2 * u - 1))))
  }
  /** A crescent along the way of the tip: at its head as wide as the outer part of the blade, at its tail a point. */
  private streak(mesh: THREE.Mesh, c: Cut, tail: number, head: number, m: number): void {
    const a = mesh.geometry.getAttribute('position') as THREE.BufferAttribute, at = this.spot
    for (let i = 0; i <= SEGMENTS; i++) {
      const k = i / SEGMENTS
      this.pose(at, c, tail + (head - tail) * k, m, 0)
      for (let j = 0; j < 2; j++) { const v = this.point.set(0, 0, -(j ? TIP - (TIP - MID) * k ** 1.4 : TIP)).applyQuaternion(at.q).add(at.p); a.setXYZ(2 * i + j, v.x, v.y, v.z) }
    }
    a.needsUpdate = true
  }
}
