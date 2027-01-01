import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LASER, NOSE, POD, WING, type Kestrel } from '../sim/kestrel'
import { FxPool, hash } from './fx'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, damp, flat, HEAD, hitTint, HOT, lerp, WHITE } from './rig'

export const KESTREL_COLOR = 0x1b6f86
const BODY = new THREE.Color(KESTREL_COLOR), TRIM = new THREE.Color(0xe9a23b), LIVE = new THREE.Color(1.2, 4, 5), STEEL = new THREE.Color(0x4a5257)
const SPARK = new THREE.Color(0xffd37a), SMOKE = new THREE.Color(0x4a5257), FLARE = new THREE.Color(0xfff0e0)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g

/** A raptor of a gunship: hooked nose, swept wings with a lift fan in each, and a big pale gun pod under each: the weak points. */
export class KestrelView extends CrowdView {
  private readonly hull = new THREE.Object3D()
  private readonly fans: THREE.Object3D[] = []
  private readonly blurJ: THREE.Object3D[] = []
  private readonly wings: THREE.Object3D[] = []
  private readonly bays: THREE.Object3D[] = []
  private readonly bomb = new THREE.Object3D()
  private readonly body: THREE.InstancedMesh
  private readonly trim: THREE.InstancedMesh
  private readonly wingTrim: THREE.InstancedMesh[] = []
  private readonly guns: THREE.InstancedMesh
  private readonly lens: THREE.InstancedMesh
  private readonly pods: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  private readonly fx: FxPool
  private readonly flare: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  /** Per-instance flight state, keyed by machine index: bank, lagged bank for wingtip flex, fans, speed, bay, bomb. */
  private readonly banks = new Map<number, number>()
  private readonly lag = new Map<number, number>()
  private readonly pitch = new Map<number, number>()
  private readonly spread = new Map<number, number>()
  private readonly fanAngle = new Map<number, number>()
  private readonly fanSpeed = new Map<number, number>()
  private readonly bay = new Map<number, number>()
  private readonly bombGrow = new Map<number, number>()
  private clock = 0
  private readonly v = new THREE.Vector3()
  /** Thin line while it aims, thick beam when it fires. Not part of the figure. */
  readonly laser = new THREE.Group()
  private readonly line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly look = new THREE.Vector3()

  constructor(count: number) {
    super(count, 2)
    this.rig.add(this.hull)
    const mid = 0.75, up = WING.up
    // Inner wing on the hull, outer wingtip on its own hinge so it can flex and trail the roll
    const panel = (s: number, pts: [number, number][], pivot: number, y: number): THREE.BufferGeometry => {
      const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2((x - pivot) * s, -z)))
      return plain(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y, 0))
    }
    const wing = (s: number): THREE.BufferGeometry[] => {
      const j = new THREE.Object3D(); j.position.set(s * 1.75, up + 0.08, 0); this.hull.add(j); this.wings.push(j)
      const outer = panel(s, [[1.75, 0.4], [2.75, -0.35], [2.6, -0.75], [1.75, -0.73]], 1.75, 0)
      this.add(mergeGeometries([outer, plain(box(0.1, 0.62, 0.75, s * 0.87, 0.12, -0.55, -0.25))])!, flat(), j)
      // Wing strips and tip fins move with the wingtip
      const wt = this.add(mergeGeometries([box(1.1, 0.06, 0.12, s * 0.2, -0.11, 0.33), box(0.1, 0.2, 0.5, s * 0.93, 0.42, -0.65)])!, new THREE.MeshBasicMaterial(), j)
      this.wingTrim.push(wt)
      return [panel(s, [[0.5, 0.75], [1.35, 0.7], [1.75, 0.4], [1.75, -0.73], [0.5, -0.7]], 0, up + 0.08)]
    }
    this.body = this.add(mergeGeometries([
      ...[
        new THREE.CylinderGeometry(0.42, 0.74, 1.7, 6).rotateX(Math.PI / 2).translate(0, mid, 0.35), new THREE.CylinderGeometry(0.74, 0.55, 1.3, 6).rotateX(Math.PI / 2).translate(0, mid, -1.1),
        // Hooked beak
        new THREE.ConeGeometry(0.42, 0.95, 6).rotateX(Math.PI / 2 + 0.35).translate(0, mid - 0.13, 1.6),
        box(0.09, 0.85, 0.7, -0.45, 1.6, -1.25, -0.4), box(0.09, 0.85, 0.7, 0.45, 1.6, -1.25, -0.4),
      ].map(plain), ...wing(-1), ...wing(1),
    ])!, flat(), this.hull)
    // Fuselage edges and eyes that turn electric when it is supercharged
    this.trim = this.add(mergeGeometries([
      box(0.1, 0.07, 1.5, -0.55, mid + 0.38, 0.1), box(0.1, 0.07, 1.5, 0.55, mid + 0.38, 0.1),
      box(0.5, 0.1, 0.12, 0, mid + 0.22, 1.32),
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
      // Translucent blur disc under the blades: reads as a spinning fan without strobing
      const bj = new THREE.Object3D(); bj.position.set(s * 1.5, up - 0.07, -0.05); this.hull.add(bj); this.blurJ.push(bj)
      this.add(new THREE.CircleGeometry(0.52, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9aa3a8, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }), bj)
    }
    this.guns = this.add(mergeGeometries([-1, 1].flatMap((s) => [[-0.1, -0.08], [0.1, -0.08], [0, 0.1]].map(([x, y]) => new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6).rotateX(Math.PI / 2).translate(s * POD.side + x!, POD.up + y!, POD.forward + POD.half + 0.2))))!, new THREE.MeshBasicMaterial(), this.hull)
    this.lens = this.add(new THREE.IcosahedronGeometry(0.17, 1).translate(0, NOSE.up, NOSE.forward - 0.2), new THREE.MeshBasicMaterial(), this.hull)
    // The weak points: exactly where their hitboxes are. They glow a little, since you see them from below, in shade
    this.pods = this.add(mergeGeometries([-1, 1].map((s) => new THREE.CapsuleGeometry(POD.radius, 2 * (POD.half - POD.radius), 4, 12).rotateX(Math.PI / 2).translate(s * POD.side, POD.up, POD.forward)))!, new THREE.MeshLambertMaterial({ flatShading: true, emissive: 0x9a8f74 }), this.hull)
    this.add(new THREE.ConeGeometry(0.42, 0.5, 10).rotateX(Math.PI / 2).translate(0, mid, -1.85), new THREE.MeshBasicMaterial({ color: 0x7d3b1e }), this.hull)
    this.add(new THREE.TorusGeometry(0.5, 0.09, 6, 14).translate(0, mid, -1.78), flat(0x2b3034), this.hull)
    // Bomb bay: two doors on hinged joints, opening for the cluster bomb
    for (const s of [-1, 1]) {
      const j = new THREE.Object3D(); j.position.set(s * 0.52, 0.0, 0.1); this.hull.add(j); this.bays.push(j)
      this.add(box(0.5, 0.05, 0.78, -s * 0.25, 0, 0), flat(0x2b3034), j)
    }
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
    for (let i = 0; i < count; i++) { this.body.setColorAt(i, BODY); this.trim.setColorAt(i, TRIM); this.guns.setColorAt(i, STEEL); this.lens.setColorAt(i, STEEL); this.pods.setColorAt(i, HEAD); for (const w of this.wingTrim) w.setColorAt(i, TRIM) }
    this.fx = new FxPool(96, new THREE.OctahedronGeometry(1, 0), 0.85)
    this.group.add(this.fx.mesh)
    this.flare = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial({ color: 0xfff0e0, transparent: true, opacity: 0.85, depthWrite: false, fog: false }))
    this.flare.visible = false; this.group.add(this.flare)
  }

  update(all: readonly Kestrel[], windup: number, alpha: number, dt: number): void {
    let n = 0
    this.laser.visible = false
    this.flare.visible = false
    this.clock += dt
    this.fx.begin()
    for (const m of all) {
      if (!m.alive) continue
      const rig = this.rig, id = m.index, state = m.state, k = Math.min(1, m.time / windup), firing = state === 'guns'
      const turn = Math.atan2(Math.sin(m.yaw - m.pyaw), Math.cos(m.yaw - m.pyaw)), x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha)
      const side = (m.x - m.px) * Math.cos(m.yaw) - (m.z - m.pz) * Math.sin(m.yaw)
      const bank = damp(this.banks.get(id) ?? 0, Math.max(-0.14, Math.min(0.14, -side * 2)), 6, dt)
      this.banks.set(id, bank)
      const lag = damp(this.lag.get(id) ?? 0, bank, 3.2, dt)
      this.lag.set(id, lag)
      rig.position.set(x, y, z); rig.rotation.y = m.pyaw + turn * alpha
      const spawnK = state === 'spawn' ? Math.min(1, m.time / 1.5) : 1
      rig.scale.setScalar((0.86 + 0.14 * spawnK) * (1 + m.flash * 0.02))
      this.hull.rotation.z = bank
      const climb = dt > 0 ? (m.y - m.py) / dt : 0
      const pitch = damp(this.pitch.get(id) ?? 0, Math.max(-0.16, Math.min(0.16, -climb * 0.025)), 6, dt)
      this.pitch.set(id, pitch)
      this.hull.rotation.x = pitch + (state === 'spawn' ? -0.12 * (1 - Math.min(1, m.time / 1.5)) : 0) + Math.sin(this.clock * 2.2 + id) * 0.012
      this.hull.position.set(0, Math.sin(this.clock * 2.2 + id * 1.3) * 0.05, firing ? Math.sin(this.clock * 90) * 0.03 : 0)
      if (state === 'surge') this.hull.position.x = Math.sin(this.clock * 70) * 0.06
      this.ground.position.y = m.floorY - y + 0.03
      // Fan speed spools with the action; a damaged engine in phase 2 stutters
      const spool = state === 'spin' || state === 'setup' || state === 'surge' || state === 'run' ? 10 : state === 'spawn' ? 6 : 0
      let target = 13 + spool + (m.charged ? 4 : 0)
      if (m.charged && hash(Math.floor(this.clock * 8 + id * 3), 5) > 0.86) target *= 0.35
      const speed = damp(this.fanSpeed.get(id) ?? 13, target, 3, dt)
      this.fanSpeed.set(id, speed)
      const ang = (this.fanAngle.get(id) ?? id * 1.3) + speed * dt
      this.fanAngle.set(id, ang)
      this.fans.forEach((f, j) => { f.rotation.y = ang * (j ? -1 : 1) })
      this.blurJ.forEach((b) => { b.scale.setScalar(0.45 + speed / 38) })
      // Wingtips trail the roll, and the wings lift and spread for the laser
      const spreadT = state === 'beam' ? 0.3 : state === 'lock' ? 0.16 : state === 'track' ? 0.08 : state === 'run' ? 0.05 : state === 'spawn' ? -0.04 : 0
      const spread = damp(this.spread.get(id) ?? 0, spreadT, 8, dt)
      this.spread.set(id, spread)
      this.wings.forEach((w, j) => { const s = j ? -1 : 1; w.rotation.set(0, 0, s * (0.02 + spread + (bank - lag) * 1.5 + Math.sin(this.clock * 2.2 + id + j) * 0.015)) })
      // Bomb bay doors swing open while a bomb is aboard
      const carries = state === 'setup' || (state === 'run' && m.carrying)
      const open = damp(this.bay.get(id) ?? 0, carries ? 1 : 0, 12, dt)
      this.bay.set(id, open)
      this.bays.forEach((b, j) => { b.rotation.z = (j ? 1 : -1) * open * 1.05 })
      const grow = damp(this.bombGrow.get(id) ?? 0, carries ? 1 : 0, 18, dt)
      this.bombGrow.set(id, grow)
      this.bomb.position.set(0, 0.02 - open * 0.06, 0.1)
      this.bomb.rotation.z = this.clock * 6
      this.bomb.scale.setScalar(Math.max(0.001, grow))
      this.place(n)
      const live = m.charged ? 0.65 + 0.35 * Math.sin(this.clock * 23 + id) : state === 'surge' ? 1 : 0
      hitTint(this.color, BODY, m.flash, m.ripe, this.clock); this.body.setColorAt(n, this.color)
      this.trim.setColorAt(n, this.color.copy(TRIM).lerp(LIVE, live)); for (const w of this.wingTrim) w.setColorAt(n, this.color)
      this.guns.setColorAt(n, this.color.copy(STEEL).lerp(HOT, state === 'spin' ? 0.25 + 0.75 * k : firing ? 1 : 0))
      this.lens.setColorAt(n, this.color.copy(STEEL).lerp(HOT, state === 'track' || state === 'lock' || state === 'beam' ? 1 : 0))
      this.pods.setColorAt(n, this.color.copy(HEAD).lerp(WHITE, m.flash * 0.8))
      n++
      // Flare on the sensor lens while the laser charges and fires
      if (state === 'track' || state === 'lock' || state === 'beam') {
        this.hull.localToWorld(this.v.set(0, NOSE.up, NOSE.forward - 0.16))
        this.flare.visible = true; this.flare.position.copy(this.v)
        const fs = state === 'beam' ? 1.2 + 0.2 * Math.sin(this.clock * 70) : state === 'lock' ? 0.8 + 0.25 * Math.sin(k * 30) : 0.4 + 0.3 * k
        this.flare.scale.setScalar(fs); this.flare.material.opacity = state === 'lock' ? (Math.sin(m.time * 50) > 0 ? 0.95 : 0.5) : 0.8
      }
      // Phase 2 damage cues: one pod spitting sparks, smoke trailing from the tail, fan stutter already in the speed
      if (m.charged) {
        for (let j = 0; j < 2; j++) {
          const age = (this.clock * 2.4 + j * 0.5 + id * 0.37) % 1
          if (age > 0.3) continue
          this.hull.localToWorld(this.v.set(-POD.side, POD.up + 0.05, POD.forward + 0.3 - age * 0.4))
          this.fx.add(this.v.x, this.v.y, this.v.z, 0.07 - age * 0.12, SPARK, 0, m.yaw + j, 0, 1.8)
        }
        const age = (this.clock * 1.1 + id * 0.23) % 1
        this.hull.localToWorld(this.v.set(0.2, 1.25, -1.7))
        this.fx.add(this.v.x + age * 0.3, this.v.y + age * 0.8, this.v.z - age * 0.6, 0.1 + age * 0.28, SMOKE, 0, m.yaw, 0)
        // A sparking pod that flickers
        if (Math.sin(this.clock * 34 + id) > 0.93) { this.hull.localToWorld(this.v.set(-POD.side, POD.up + 0.2, POD.forward + 0.4)); this.fx.add(this.v.x, this.v.y, this.v.z, 0.12, FLARE, 0, m.yaw, 0) }
      }
      if (state === 'track' || state === 'lock' || state === 'beam') this.showLaser(m)
    }
    this.finish(n)
    this.fx.end()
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

  override dispose(): void {
    super.dispose(); for (const m of [this.line, this.glow, this.core, this.spot]) { m.geometry.dispose(); m.material.dispose() }
    this.fx.dispose(); this.flare.geometry.dispose(); this.flare.material.dispose()
  }
}
