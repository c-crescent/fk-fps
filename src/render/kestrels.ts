import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LASER, NOSE, POD, WING, type Kestrel } from '../sim/kestrel'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const KESTREL_COLOR = 0x1b6f86
const BODY = new THREE.Color(KESTREL_COLOR), TRIM = new THREE.Color(0xe9a23b), LIVE = new THREE.Color(1.2, 4, 5), STEEL = new THREE.Color(0x4a5257)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** A raptor of a gunship: hooked nose, swept wings with a lift fan in each, and a big pale gun pod under each: the weak points. */
export class KestrelView extends CrowdView {
  private readonly hull = new THREE.Object3D()
  private readonly fans: THREE.Object3D[] = []
  private readonly bomb = new THREE.Object3D()
  private readonly body: THREE.InstancedMesh
  private readonly trim: THREE.InstancedMesh
  private readonly guns: THREE.InstancedMesh
  private readonly lens: THREE.InstancedMesh
  private readonly pods: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  /** Thin line while it aims, thick beam when it fires. Not part of the figure. */
  readonly laser = new THREE.Group()
  private readonly line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly look = new THREE.Vector3()
  private bank = 0
  private clock = 0

  constructor(count: number) {
    super(count, 2)
    this.rig.add(this.hull)
    const mid = 0.75, up = WING.up
    const wing = (s: number): THREE.BufferGeometry[] => {
      // Swept panel, seen mostly from below
      const shape = new THREE.Shape([[0.5, 0.75], [1.35, 0.7], [2.75, -0.35], [2.6, -0.75], [0.5, -0.7]].map(([x, y]) => new THREE.Vector2(x! * s, -y!)))
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, up + 0.08, 0)
      return [plain(g), plain(box(0.1, 0.62, 0.75, s * 2.62, up + 0.2, -0.55, -0.25))]
    }
    this.body = this.add(mergeGeometries([
      ...[
        new THREE.CylinderGeometry(0.42, 0.74, 1.7, 6).rotateX(Math.PI / 2).translate(0, mid, 0.35), new THREE.CylinderGeometry(0.74, 0.55, 1.3, 6).rotateX(Math.PI / 2).translate(0, mid, -1.1),
        // Hooked beak
        new THREE.ConeGeometry(0.42, 0.95, 6).rotateX(Math.PI / 2 + 0.35).translate(0, mid - 0.13, 1.6),
        box(0.09, 0.85, 0.7, -0.45, 1.6, -1.25, -0.4), box(0.09, 0.85, 0.7, 0.45, 1.6, -1.25, -0.4),
      ].map(plain), ...wing(-1), ...wing(1),
    ])!, flat(), this.hull)
    // Edges and eyes that turn electric when it is supercharged
    this.trim = this.add(mergeGeometries([
      box(0.1, 0.07, 1.5, -0.55, mid + 0.38, 0.1), box(0.1, 0.07, 1.5, 0.55, mid + 0.38, 0.1), box(1.1, 0.06, 0.12, -1.95, up - 0.03, 0.33), box(1.1, 0.06, 0.12, 1.95, up - 0.03, 0.33),
      box(0.5, 0.1, 0.12, 0, mid + 0.22, 1.32), box(0.1, 0.2, 0.5, -2.68, up + 0.5, -0.65), box(0.1, 0.2, 0.5, 2.68, up + 0.5, -0.65),
    ])!, new THREE.MeshBasicMaterial(), this.hull)
    // Fan housings and gun mounts
    this.add(mergeGeometries([-1, 1].flatMap((s) => [
      new THREE.TorusGeometry(0.56, 0.1, 6, 16).rotateX(Math.PI / 2).translate(s * 1.5, up, -0.05), box(0.12, 0.4, 0.5, s * POD.side, up - 0.22, 0.45),
      // Black muzzle plate and two bands, so the pods read as guns
      new THREE.CylinderGeometry(0.25, 0.25, 0.08, 10).rotateX(Math.PI / 2).translate(s * POD.side, POD.up, POD.forward + POD.half), ...[-0.35, 0.3].map((z) => new THREE.CylinderGeometry(POD.radius + 0.02, POD.radius + 0.02, 0.09, 12).rotateX(Math.PI / 2).translate(s * POD.side, POD.up, POD.forward + z)),
    ].map(plain)))!, flat(0x2b3034), this.hull)
    for (const s of [-1, 1]) {
      const fan = new THREE.Object3D(); fan.position.set(s * 1.5, up - 0.1, -0.05); this.hull.add(fan); this.fans.push(fan)
      this.add(mergeGeometries([box(1.05, 0.03, 0.14), box(0.14, 0.03, 1.05)])!, flat(0x9aa3a8), fan)
    }
    this.guns = this.add(mergeGeometries([-1, 1].flatMap((s) => [[-0.1, -0.08], [0.1, -0.08], [0, 0.1]].map(([x, y]) => new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6).rotateX(Math.PI / 2).translate(s * POD.side + x!, POD.up + y!, POD.forward + POD.half + 0.2))))!, new THREE.MeshBasicMaterial(), this.hull)
    this.lens = this.add(new THREE.IcosahedronGeometry(0.17, 1).translate(0, NOSE.up, NOSE.forward - 0.2), new THREE.MeshBasicMaterial(), this.hull)
    // The weak points: exactly where their hitboxes are. They glow a little, since you see them from below, in shade
    this.pods = this.add(mergeGeometries([-1, 1].map((s) => new THREE.CapsuleGeometry(POD.radius, 2 * (POD.half - POD.radius), 4, 12).rotateX(Math.PI / 2).translate(s * POD.side, POD.up, POD.forward)))!, new THREE.MeshLambertMaterial({ flatShading: true, emissive: 0x9a8f74 }), this.hull)
    this.add(new THREE.ConeGeometry(0.42, 0.5, 10).rotateX(Math.PI / 2).translate(0, mid, -1.85), new THREE.MeshBasicMaterial({ color: 0x7d3b1e }), this.hull)
    this.add(new THREE.TorusGeometry(0.5, 0.09, 6, 14).translate(0, mid, -1.78), flat(0x2b3034), this.hull)
    this.hull.add(this.bomb)
    this.add(mergeGeometries([new THREE.CylinderGeometry(0.24, 0.24, 0.7, 8).rotateX(Math.PI / 2), new THREE.SphereGeometry(0.24, 8, 6).translate(0, 0, 0.35)])!, new THREE.MeshBasicMaterial({ color: SHOT_COLOR }), this.bomb)

    const tube = (r: number, color: number, opacity: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false }))
      m.frustumCulled = false; this.laser.add(m)
      return m
    }
    this.line = tube(0.025, SHOT_COLOR, 0.85); this.glow = tube(LASER.radius, SHOT_COLOR, 0.6); this.core = tube(LASER.radius * 0.45, 0xfff0e8, 1)
    this.spot = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: SHOT_COLOR, fog: false })); this.laser.add(this.spot)
    this.laser.visible = false
  }

  update(all: readonly Kestrel[], windup: number, alpha: number, dt: number): void {
    let n = 0
    this.laser.visible = false
    this.clock += dt
    for (const m of all) {
      if (!m.alive) continue
      const rig = this.rig, state = m.state, k = Math.min(1, m.time / windup), firing = state === 'guns'
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
      const side = (m.x - m.px) * Math.cos(m.yaw) - (m.z - m.pz) * Math.sin(m.yaw)
      this.bank += (Math.max(-0.14, Math.min(0.14, -side * 2)) - this.bank) * (1 - Math.exp(-6 * dt))
      rig.position.set(x, y, z); rig.rotation.y = m.pyaw + turn * alpha
      rig.scale.setScalar(1 + m.flash * 0.02)
      this.hull.rotation.z = this.bank
      this.hull.position.set(0, Math.sin(this.clock * 2.2) * 0.05, firing ? Math.sin(this.clock * 90) * 0.03 : 0)
      if (state === 'surge') this.hull.position.x = Math.sin(this.clock * 70) * 0.06
      this.ground.position.y = m.floorY - y + 0.03
      this.fans.forEach((f, i) => { f.rotation.y = this.clock * (m.charged ? 34 : 22) * (i ? -1 : 1) })
      // The bomb hangs in plain view from the moment it sets out until it falls
      const carries = state === 'setup' || (state === 'run' && m.carrying)
      this.bomb.position.set(0, 0.02, 0.1); this.bomb.scale.setScalar(carries ? 1 : 0.001)
      this.place(n)
      const live = m.charged ? 0.65 + 0.35 * Math.sin(this.clock * 23) : state === 'surge' ? 1 : 0
      this.body.setColorAt(n, this.color.copy(BODY).lerp(WHITE, m.flash * 0.5))
      this.trim.setColorAt(n, this.color.copy(TRIM).lerp(LIVE, live))
      this.guns.setColorAt(n, this.color.copy(STEEL).lerp(HOT, state === 'spin' ? 0.25 + 0.75 * k : firing ? 1 : 0))
      this.lens.setColorAt(n, this.color.copy(STEEL).lerp(HOT, state === 'track' || state === 'lock' || state === 'beam' ? 1 : 0))
      this.pods.setColorAt(n, this.color.copy(HEAD).lerp(HOT, state === 'spin' ? 0.8 * k : firing ? 0.8 : 0))
      n++
      if (state === 'track' || state === 'lock' || state === 'beam') this.showLaser(m)
    }
    this.finish(n)
  }

  private showLaser(m: Kestrel): void {
    const r = m.ray, beam = m.state === 'beam', lock = m.state === 'lock'
    this.laser.visible = r.length > 0
    this.laser.position.set(r.x, r.y, r.z)
    this.laser.lookAt(this.look.set(r.x + r.dx, r.y + r.dy, r.z + r.dz))
    this.line.visible = !beam; this.glow.visible = this.core.visible = beam
    // Thickens and blinks once it has stopped moving
    this.line.scale.set(lock ? 3 : 1, lock ? 3 : 1, r.length)
    this.line.material.opacity = lock ? (Math.sin(m.time * 60) > 0 ? 1 : 0.45) : 0.75
    const fade = beam ? Math.min(1, m.time * 14, (LASER.beam - m.time) * 8) : 1, w = fade * (1 + 0.12 * Math.sin(this.clock * 80))
    this.glow.scale.set(w, w, r.length); this.core.scale.set(w, w, r.length)
    this.spot.position.set(0, 0, r.length); this.spot.scale.setScalar(beam ? 0.6 * w : lock ? 0.16 : 0.09)
  }

  override dispose(): void { super.dispose(); for (const m of [this.line, this.glow, this.core, this.spot]) { m.geometry.dispose(); m.material.dispose() } }
}
