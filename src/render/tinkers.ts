import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DRONE, FLAME, TURRET } from '../content/tinker'
import { Flamethrower } from '../sim/flamethrower'
import type { World } from '../sim/world'
import { Batch } from './pool'
import { leaveHand } from './hands'
import { box, flat, lerp, painted } from './rig'

export const TINKER_COLOR = 0x35d07f
const PALE = 0xe8e9e7, STEEL = 0x3a3f44, BLACK = 0x202326, GOLD = 0xffc21a
const FIRE = 0xff5a14, FROST = 0x7fe0ff, SHOCK = 0xffe94a, SHIELD = 0x4aa3ff
const PUFFS = 300, SMALL = 64
const block = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, tilt = 0) => painted(box(w, h, d, x, y, z, tilt), color)
const pipe = (r: number, l: number, x: number, y: number, z: number, color: number, wide = r) => painted(new THREE.CylinderGeometry(r, wide, l, 8).rotateX(Math.PI / 2).translate(x, y, z), color)

type Barrel = 'plain' | 'element' | 'rifle' | 'sniper' | 'shotgun' | 'sticky' | 'cannon' | 'mortar' | 'heat'
/** Every barrel points along +z, with its hinge in the middle. */
const BARRELS: Record<Barrel, () => THREE.BufferGeometry[]> = {
  plain: () => [pipe(0.06, 0.5, 0, 0, 0.45, STEEL), pipe(0.08, 0.1, 0, 0, 0.7, BLACK)],
  element: () => [pipe(0.07, 0.4, 0, 0, 0.4, STEEL, 0.12), pipe(0.12, 0.06, 0, 0, 0.62, BLACK)],
  rifle: () => [pipe(0.055, 0.85, 0, 0, 0.6, STEEL), pipe(0.08, 0.14, 0, 0, 1.05, BLACK)],
  sniper: () => [pipe(0.05, 1.35, 0, 0, 0.85, STEEL), pipe(0.085, 0.2, 0, 0, 1.55, BLACK), pipe(0.07, 0.4, 0, 0.27, 0.05, BLACK), pipe(0.072, 0.03, 0, 0.27, 0.26, TINKER_COLOR)],
  shotgun: () => [pipe(0.09, 0.4, -0.11, 0, 0.4, STEEL), pipe(0.09, 0.4, 0.11, 0, 0.4, STEEL), block(0.46, 0.22, 0.08, 0, 0, 0.6, BLACK)],
  sticky: () => [pipe(0.05, 0.7, 0, 0, 0.5, STEEL), pipe(0.09, 0.2, 0, 0, 0.55, TINKER_COLOR), pipe(0.07, 0.1, 0, 0, 0.88, BLACK)],
  cannon: () => [pipe(0.13, 0.55, 0, 0, 0.45, STEEL), pipe(0.17, 0.14, 0, 0, 0.75, BLACK)],
  mortar: () => [pipe(0.17, 0.6, 0, 0.05, 0.3, STEEL, 0.13), pipe(0.2, 0.1, 0, 0.05, 0.6, BLACK)],
  heat: () => [block(0.56, 0.4, 0.5, 0, 0.12, 0.12, STEEL), ...[-0.13, 0.13].flatMap((x) => [0.02, 0.22].map((y) => pipe(0.075, 0.05, x, y, 0.38, 0xff8a2a)))],
}
interface Built { foot: THREE.Group; post: THREE.Mesh; head: THREE.Group; barrels: Map<Barrel, THREE.Mesh>; orb: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; paint: THREE.MeshLambertMaterial; packed: THREE.Mesh; ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; bar: Bar }
interface Flyer { all: THREE.Group; air: THREE.Group; ground: THREE.Group; rotors: THREE.Mesh[]; paint: THREE.MeshLambertMaterial; mark: THREE.MeshBasicMaterial; gun: THREE.Mesh; bar: Bar }
interface Bar { all: THREE.Group; fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }

/** Everything of the Tinker's that is out in the room: flames, icicles, turrets, drones and what they throw. */
export class TinkerView {
  readonly group = new THREE.Group()
  /** Off in the reduced effects setting: fewer flames. */
  scale = 1
  private readonly turrets: Built[]
  private readonly drones: Flyer[]
  private readonly shells: THREE.InstancedMesh; private readonly icicles: THREE.InstancedMesh; private readonly bombs: THREE.InstancedMesh
  private readonly wells: { core: THREE.Mesh; rim: THREE.Mesh }[]
  private readonly target: THREE.Mesh
  private readonly puffs = new Batch(new THREE.OctahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false, fog: false }), PUFFS)
  /** Position, velocity, age, full life, size, kind. */
  private readonly p = new Float32Array(PUFFS * 10); private live = 0
  private spray = { left: 0, reach: 10, stream: false, frost: false, owed: 0 }
  private readonly o = new THREE.Object3D(); private readonly v = new THREE.Vector3(); private readonly w = new THREE.Vector3(); private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly tint = new THREE.Color()
  private clock = 0

  constructor() {
    const paint = () => { const m = flat() as THREE.MeshLambertMaterial; m.vertexColors = true; return m }
    this.turrets = [0, 1].map(() => this.makeTurret(paint())); this.drones = [0, 1].map(() => this.makeDrone(paint()))
    const many = (g: THREE.BufferGeometry, color: number, n: number) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color, fog: false }), n)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; this.group.add(m)
      return m
    }
    this.shells = many(mergeGeometries([new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8), new THREE.ConeGeometry(0.12, 0.22, 8).translate(0, 0.26, 0)])!.rotateX(Math.PI / 2), TINKER_COLOR, 12)
    this.icicles = many(new THREE.ConeGeometry(0.13, 1.1, 5).rotateX(Math.PI / 2), 0xbdf3ff, 12)
    this.bombs = many(new THREE.IcosahedronGeometry(0.2, 0), TINKER_COLOR, SMALL)
    this.wells = [0, 1, 2].map(() => {
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), new THREE.MeshBasicMaterial({ color: 0x3a1466 })), rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 5, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb04cff, transparent: true, opacity: 0.8 }))
      core.visible = rim.visible = false; this.group.add(core, rim)
      return { core, rim }
    })
    this.target = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 4, 3).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: TINKER_COLOR, fog: false })); this.target.visible = false
    this.group.add(this.target, this.puffs.mesh)
  }

  private makeBar(wide: number): Bar {
    const all = new THREE.Group(), plane = new THREE.PlaneGeometry(wide, 0.09)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(wide + 0.05, 0.14), new THREE.MeshBasicMaterial({ color: 0x14181b, fog: false })), fill = new THREE.Mesh(plane.translate(wide / 2, 0, 0.01), new THREE.MeshBasicMaterial({ color: TINKER_COLOR, fog: false }))
    fill.position.x = -wide / 2; all.add(back, fill); this.group.add(all)
    return { all, fill }
  }
  private makeTurret(paint: THREE.MeshLambertMaterial): Built {
    const foot = new THREE.Group(), legs = [0, 1, 2].map((i) => block(0.11, 0.09, 0.55, 0, 0.13, 0.33, STEEL, 0.28).rotateY((i * Math.PI * 2) / 3))
    foot.add(new THREE.Mesh(mergeGeometries([painted(new THREE.CylinderGeometry(0.24, 0.3, 0.16, 9).translate(0, 0.12, 0), BLACK), ...legs])!, paint))
    const post = new THREE.Mesh(mergeGeometries([painted(new THREE.CylinderGeometry(0.09, 0.12, 0.85, 7).translate(0, 0.55, 0), STEEL), painted(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 9).translate(0, 0.84, 0), TINKER_COLOR)])!, paint); foot.add(post)
    const head = new THREE.Group()
    head.add(new THREE.Mesh(mergeGeometries([block(0.42, 0.32, 0.5, 0, 0, -0.02, PALE), block(0.44, 0.09, 0.3, 0, -0.02, 0, TINKER_COLOR), block(0.52, 0.2, 0.2, 0, 0, -0.14, STEEL), block(0.2, 0.06, 0.05, 0, 0.09, 0.24, BLACK)])!, paint))
    const barrels = new Map((Object.keys(BARRELS) as Barrel[]).map((k) => { const m = new THREE.Mesh(mergeGeometries(BARRELS[k]())!, paint); m.visible = false; head.add(m); return [k, m] as const }))
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshBasicMaterial({ fog: false })); orb.position.y = 0.27; head.add(orb)
    const packed = new THREE.Mesh(mergeGeometries([block(0.34, 0.34, 0.34, 0, 0, 0, PALE), block(0.36, 0.1, 0.36, 0, 0, 0, TINKER_COLOR)])!, paint)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.02, 5, 28), new THREE.MeshBasicMaterial({ color: GOLD, fog: false }))
    for (const m of [foot, head, packed]) m.traverse((c) => { c.castShadow = true })
    this.group.add(foot, head, packed, ring)
    return { foot, post, head, barrels, orb, paint, packed, ring, bar: this.makeBar(0.9) }
  }
  private makeDrone(paint: THREE.MeshLambertMaterial): Flyer {
    const all = new THREE.Group(), air = new THREE.Group(), ground = new THREE.Group(), mark = new THREE.MeshBasicMaterial({ color: TINKER_COLOR, fog: false })
    all.add(new THREE.Mesh(mergeGeometries([painted(new THREE.OctahedronGeometry(0.24, 1).scale(1, 0.72, 1.2), PALE), block(0.3, 0.07, 0.3, 0, -0.07, 0, STEEL)])!, paint), new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6).translate(0, 0.02, 0.25), mark), new THREE.Mesh(box(0.2, 0.03, 0.12, 0, 0.17, -0.05), mark))
    const gun = new THREE.Mesh(mergeGeometries([pipe(0.035, 0.3, 0, -0.15, 0.2, BLACK)])!, paint); all.add(gun)
    const spots = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const
    air.add(new THREE.Mesh(mergeGeometries(spots.flatMap(([x, z]) => [block(0.26, 0.035, 0.045, x * 0.22, 0.05, z * 0.2, STEEL), painted(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 6).translate(x * 0.36, 0.08, z * 0.2), BLACK)]))!, paint))
    const blade = mergeGeometries([box(0.34, 0.012, 0.035), new THREE.CylinderGeometry(0.17, 0.17, 0.005, 14)])!, blur = new THREE.MeshBasicMaterial({ color: 0xaab4ba, transparent: true, opacity: 0.35, depthWrite: false })
    const rotors = spots.map(([x, z]) => { const r = new THREE.Mesh(blade, blur); r.position.set(x * 0.36, 0.13, z * 0.2); air.add(r); return r })
    // Two tracks, wide and low
    ground.add(new THREE.Mesh(mergeGeometries([-1, 1].flatMap((x) => [block(0.16, 0.3, 0.78, x * 0.32, -0.42, 0, BLACK), block(0.18, 0.12, 0.5, x * 0.32, -0.42, 0, STEEL)]).concat(block(0.5, 0.2, 0.42, 0, -0.32, 0, STEEL), pipe(0.06, 0.5, 0, -0.1, 0.36, STEEL)))!, paint))
    all.add(air, ground); all.traverse((c) => { c.castShadow = true }); all.scale.setScalar(0.8); this.group.add(all)
    return { all, air, ground, rotors, paint, mark, gun, bar: this.makeBar(0.55) }
  }

  /** One pulse of the flamethrower. In between, the flame carries on. */
  flame(reach: number, stream: boolean, frost: boolean): void { Object.assign(this.spray, { left: 0.13, reach, stream, frost }) }

  update(world: World, alpha: number, dt: number, cam: THREE.Camera): void {
    this.clock += dt
    this.puff(dt, world, cam)
    const { turrets: t, drones: d } = world
    this.group.visible = !!t
    if (!t || !d) { this.live = 0; return }
    this.showTurrets(world, alpha, cam); this.showDrones(world, alpha, dt, cam)
    const o = this.o
    let n = 0
    const line = (mesh: THREE.InstancedMesh, i: { x: number; y: number; z: number; px: number; py: number; pz: number }, vx: number, vy: number, vz: number, size: number) => {
      o.position.set(lerp(i.px, i.x, alpha), lerp(i.py, i.y, alpha), lerp(i.pz, i.z, alpha)); o.lookAt(this.v.set(o.position.x + vx, o.position.y + vy, o.position.z + vz)); o.scale.setScalar(size); o.updateMatrix(); mesh.setMatrixAt(n++, o.matrix)
    }
    const done = (mesh: THREE.InstancedMesh) => { mesh.count = n; if (n) mesh.instanceMatrix.needsUpdate = true; n = 0 }
    for (const s of t.shells) if (s.on) line(this.shells, s, s.vx, s.vy, s.vz, s.kind === 'mortar' ? 1.3 : 1)
    done(this.shells)
    if (world.rifle instanceof Flamethrower) for (const i of world.rifle.icicles) if (i.on) line(this.icicles, i, i.dx, i.dy, i.dz, Math.min(1, (2 - i.life) * 12))
    done(this.icicles)
    for (const b of d.bombs) if (b.on && n < SMALL) line(this.bombs, b, b.vx, b.vy, b.vz, b.well ? 1.5 : [1, 0.65, 0.45][b.size]!)
    done(this.bombs)
    d.wells.forEach((w, i) => {
      const m = this.wells[i]!; m.core.visible = m.rim.visible = w.on
      if (!w.on) return
      m.core.position.set(w.x, w.y, w.z); m.rim.position.set(w.x, w.y - 0.45, w.z)
      m.core.scale.setScalar(1 + 0.15 * Math.sin(this.clock * 20)); m.core.rotation.set(this.clock * 3, this.clock * 4, 0)
      // Closes in again and again: this is what pulls
      m.rim.scale.setScalar(DRONE.wellRadius * (1 - ((this.clock * 1.6) % 1) * 0.9))
    })
    const foe = d.orderFor > 0 ? d.order : null; this.target.visible = !!foe
    if (foe) {
      const m = 'kind' in foe ? foe : null, high = m ? Math.max(m.shape.height, m.shape.headY + m.shape.headRadius) : 1.9
      this.target.position.set(lerp(foe.px, foe.x, alpha), lerp(foe.py, foe.y, alpha) + high + 0.35, lerp(foe.pz, foe.z, alpha)); this.target.rotation.y = this.clock * 3; this.target.scale.setScalar(m?.blocks ? 0.7 : 0.4)
    }
  }

  private health(b: Bar, show: boolean, k: number, x: number, y: number, z: number, cam: THREE.Camera): void {
    b.all.visible = show
    if (!show) return
    b.all.position.set(x, y, z); b.all.quaternion.copy(cam.quaternion)
    b.fill.scale.x = Math.max(0.001, k); b.fill.material.color.set(k < 0.34 ? 0xff4a3a : TINKER_COLOR)
  }

  private showTurrets(world: World, alpha: number, cam: THREE.Camera): void {
    const t = world.turrets!
    const kind: Barrel = t.has('elemental') ? 'element' : t.has('rifleSniper') ? 'sniper' : t.has('rifleShotgun') ? 'shotgun' : t.has('rifleSticky') ? 'sticky' : t.has('rifleTurret') ? 'rifle' : t.has('cannonMortar') ? 'mortar' : t.has('cannonHeat') ? 'heat' : t.has('cannon') ? 'cannon' : 'plain'
    t.items.forEach((i, n) => {
      const b = this.turrets[n]!, built = i.state === 'build' ? Math.min(1, i.age / TURRET.build) : 1, up = i.state === 'build' || i.state === 'on'
      b.packed.visible = i.state === 'fly' || (i.state === 'build' && built < 0.35); b.foot.visible = up; b.head.visible = up && built > 0.35
      if (b.packed.visible) { b.packed.position.set(lerp(i.px, i.x, alpha), lerp(i.py, i.y, alpha), lerp(i.pz, i.z, alpha)); if (i.state === 'fly') { const size = leaveHand(b.packed.position, i.age, cam); b.packed.visible = size > 0; b.packed.scale.setScalar(size || 1); b.packed.rotation.set(i.age * 7, i.age * 5, 0) } else { b.packed.position.set(i.foot.x + i.up.x * 0.3, i.foot.y + i.up.y * 0.3, i.foot.z + i.up.z * 0.3); b.packed.rotation.set(0, 0, 0); b.packed.scale.setScalar(1) } }
      b.ring.visible = i.state === 'on' && i.boost > 0
      this.health(b.bar, up, i.hp / i.most, i.foot.x + i.up.x, i.foot.y + Math.max(0.6, i.up.y) + 0.72, i.foot.z + i.up.z, cam)
      if (!up) return
      b.paint.emissive.setScalar(i.flash * 0.6)
      b.foot.position.set(i.foot.x, i.foot.y, i.foot.z); b.foot.quaternion.setFromUnitVectors(this.up, this.v.set(i.up.x, i.up.y, i.up.z))
      b.foot.scale.setScalar(Math.min(1, 0.4 + built)); b.post.scale.y = Math.max(0.1, Math.min(1, built * 1.6 - 0.3))
      const m = i.muzzle, high = 1 - Math.max(0, 1 - built * 1.3) * 0.6
      b.head.position.set(lerp(i.foot.x, m.x, high), lerp(i.foot.y, m.y, high), lerp(i.foot.z, m.z, high)); b.head.scale.setScalar(Math.max(0.01, Math.min(1, (built - 0.3) * 2)))
      this.v.set(i.dx, kind === 'mortar' ? Math.max(1, Math.hypot(i.dx, i.dz) * 1.6) : i.dy, i.dz); b.head.lookAt(this.w.copy(b.head.position).add(this.v))
      if (i.state === 'build') b.head.rotateY((1 - built) * 6)
      for (const [k, mesh] of b.barrels) { mesh.visible = k === kind; mesh.position.z = -i.kick * 0.14 }
      b.orb.visible = kind === 'element'
      // Shows the element of the next shot
      if (kind === 'element') { const e = t.has('elementFire') ? 0 : t.has('elementFrost') ? 1 : t.has('elementShock') ? 2 : (i.shots + 1) % 3; b.orb.material.color.set([FIRE, FROST, SHOCK][e]!) }
      if (b.ring.visible) { b.ring.position.copy(b.head.position); b.ring.rotation.set(this.clock * 4, this.clock * 5, 0) }
    })
  }

  private showDrones(world: World, alpha: number, dt: number, cam: THREE.Camera): void {
    const d = world.drones!
    d.all.forEach((i, n) => {
      const b = this.drones[n]!; b.all.visible = i.alive
      const x = lerp(i.px, i.x, alpha), y = lerp(i.py, i.y, alpha) + (i.middle - i.y), z = lerp(i.pz, i.z, alpha)
      this.health(b.bar, i.alive && i.hp < i.most - 0.5, i.hp / i.most, x, y + 0.45, z, cam)
      if (!i.alive) return
      b.air.visible = !d.ground; b.ground.visible = d.ground; b.gun.visible = i.role === 'gun' && !d.ground
      b.paint.emissive.setScalar(i.flash * 0.6); b.mark.color.set(i.role === 'shield' ? SHIELD : i.role === 'booster' ? GOLD : i.role === 'bomber' ? 0xff8a2a : TINKER_COLOR)
      b.all.position.set(x, y + (d.ground ? -0.57 : 0), z)
      // Leans into its flight
      const f = i.vx * Math.sin(i.yaw) + i.vz * Math.cos(i.yaw), s = i.vx * Math.cos(i.yaw) - i.vz * Math.sin(i.yaw), k = d.ground ? 0 : i.diving ? 0.05 : 0.025
      b.all.rotation.set(Math.max(-0.7, Math.min(1.1, f * k)) - i.kick * 0.12, i.yaw, Math.max(-0.5, Math.min(0.5, -s * k)), 'YXZ')
      for (const r of b.rotors) r.rotation.y += dt * 47
    })
  }

  // --- Flames ---

  private puff(dt: number, world: World, cam: THREE.Camera): void {
    const s = this.spray, p = this.p, player = world.player
    s.left -= dt
    if (s.left > 0) {
      // From the nozzle to a point well inside the reach, so both agree where the flame ends
      s.owed += dt * (s.stream ? 300 : 340) * this.scale
      const from = this.v.set(0.17, -0.13, -0.8).applyMatrix4(cam.matrixWorld), to = this.w.set(0, 0, -s.reach).applyMatrix4(cam.matrixWorld).sub(from), l = to.length(), life = s.stream ? 0.34 : 0.42
      to.divideScalar(l)
      for (; s.owed >= 1; s.owed--) {
        if (this.live >= PUFFS) continue
        const o = this.live++ * 10, wide = s.stream ? 0.025 : Math.tan((FLAME.cone * Math.PI) / 180) * 0.8, v = (l / life) * (0.8 + Math.random() * 0.25), a = Math.random() * 6.283, r = (s.stream ? Math.random() : 0.45 + 0.55 * Math.random()) * wide, start = Math.random() * dt
        // Any two directions across the flame will do
        const ax = Math.cos(a) * r, ay = Math.sin(a) * r, e = cam.matrixWorld.elements
        p[o + 3] = (to.x + e[0]! * ax + e[4]! * ay) * v + player.vx; p[o + 4] = (to.y + e[1]! * ax + e[5]! * ay) * v; p[o + 5] = (to.z + e[2]! * ax + e[6]! * ay) * v + player.vz
        p[o] = from.x + p[o + 3]! * start; p[o + 1] = from.y + p[o + 4]! * start; p[o + 2] = from.z + p[o + 5]! * start
        p[o + 6] = start; p[o + 7] = life * (0.75 + Math.random() * 0.3); p[o + 8] = (s.stream ? 0.17 : 0.34) * (0.6 + Math.random() * 0.7); p[o + 9] = s.frost ? 1 : 0
      }
    } else s.owed = 0
    for (let i = 0; i < this.live; i++) {
      const o = i * 10; p[o + 6]! += dt
      if (p[o + 6]! >= p[o + 7]!) { const last = --this.live; if (last !== i) { p.copyWithin(o, last * 10, last * 10 + 10); i-- } continue }
      const k = p[o + 6]! / p[o + 7]!, frost = p[o + 9]!
      p[o]! += p[o + 3]! * dt; p[o + 1]! += (p[o + 4]! + (frost ? -0.5 : 1.8) * k) * dt; p[o + 2]! += p[o + 5]! * dt
      const size = p[o + 8]! * (0.12 + 0.88 * k ** 0.6) * (k > 0.75 ? (1 - k) * 4 : 1), c = this.tint
      if (frost) c.setRGB(lerp(0.85, 0.12, k), lerp(1, 0.55, k), 1); else c.setRGB(1, lerp(0.85, 0.08, k ** 0.7), lerp(0.35, 0, Math.min(1, k * 3)))
      this.puffs.put(i, p[o]!, p[o + 1]!, p[o + 2]!, size); this.puffs.color(i, c.r, c.g, c.b)
    }
    this.puffs.flush(this.live)
  }
}

/** The flamethrower and the hammer in your hands. */
export class TinkerHands {
  readonly gun = new THREE.Group(); readonly hammer = new THREE.Group()
  private readonly fuel: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private readonly pilot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly turn = new THREE.Euler()

  constructor() {
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true })
    this.gun.add(new THREE.Mesh(mergeGeometries([
      block(0.07, 0.09, 0.3, 0, 0, 0.02, PALE), pipe(0.022, 0.4, 0, 0.016, -0.3, STEEL), pipe(0.03, 0.14, 0, 0.016, -0.24, BLACK), pipe(0.04, 0.08, 0, 0.016, -0.51, BLACK, 0.026),
      block(0.076, 0.026, 0.14, 0, 0.012, 0.03, TINKER_COLOR), pipe(0.009, 0.34, 0, -0.022, -0.3, 0x8a9096), block(0.046, 0.13, 0.058, 0, -0.095, 0.12, 0x2b2f33, -0.35), block(0.05, 0.06, 0.03, 0, -0.004, 0.18, STEEL),
      pipe(0.05, 0.03, 0, -0.085, -0.17, BLACK), pipe(0.05, 0.03, 0, -0.085, 0.03, BLACK), block(0.03, 0.04, 0.06, 0, -0.045, -0.07, STEEL),
    ])!, paint))
    // The tank under the barrel shows how much is left
    this.fuel = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 1, 10).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0xff8a2a })); this.fuel.position.set(0, -0.085, 0.02)
    this.pilot = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.03), new THREE.MeshBasicMaterial()); this.pilot.position.set(0, -0.022, -0.5)
    this.gun.add(this.fuel, this.pilot); this.gun.visible = false
    this.hammer.add(new THREE.Mesh(mergeGeometries([block(0.034, 0.5, 0.034, 0, 0.1, 0, 0x2b2f33), block(0.04, 0.16, 0.04, 0, -0.1, 0, TINKER_COLOR), block(0.1, 0.11, 0.22, 0, 0.37, -0.02, PALE), block(0.115, 0.125, 0.05, 0, 0.37, -0.13, STEEL), block(0.05, 0.07, 0.12, 0, 0.38, 0.13, STEEL)])!, paint)); this.hammer.visible = false; this.hammer.scale.setScalar(0.62)
  }
  show(fuel: number, frost: boolean, time = 0, firing = false): void {
    this.fuel.scale.z = Math.max(0.002, fuel * 0.18); const color = frost ? 0x7fe0ff : 0xff8a2a
    this.fuel.material.color.set(color); this.pilot.material.color.set(color)
    // A smooth flicker instead of per-frame noise, taller while firing
    const flicker = 0.85 + 0.18 * Math.sin(time * 37) + 0.1 * Math.sin(time * 61 + 1.3) + (firing ? 0.45 + 0.12 * Math.sin(time * 83) : 0)
    this.pilot.scale.setScalar(flicker)
  }
  /** Raised over the shoulder, and down in front of you at the moment it lands. `hold` freezes the beat a hit lands on. */
  swing(h: { lands: number; full: number; since: number } | undefined, drawn: number, blow: number, x: number, y: number, time = 0, hold = 0): void {
    this.hammer.visible = !!h && drawn > 0.02
    if (!h || !this.hammer.visible) return
    const k = h.lands > 0 ? 1 - h.lands / h.full : 0, since = h.lands > 0 ? h.since : Math.max(0, h.since - hold)
    // 0 at rest, below 0 raised, 1 struck
    const at = h.lands > 0 ? (k < 0.6 ? -Math.sin((k / 0.6) * Math.PI / 2) : lerp(-1, 1, ((k - 0.6) / 0.4) ** 2)) : since < 0.08 ? 1 : Math.max(0, 1 - (since - 0.08) / 0.22) ** 2
    const up = Math.max(0, -at), down = Math.max(0, at)
    // Tremble at the top of the wind-up, and a heavy dip when the head lands
    const tremble = h.lands > 0 ? Math.sin(time * 62) * 0.018 * Math.max(0, (k - 0.3) / 0.7) : 0
    const impact = h.lands <= 0 && since < 0.09 && since >= 0 ? Math.sin((since / 0.09) * Math.PI) : 0
    const e = 1 - drawn
    this.hammer.position.set(0.27 - down * 0.17 + x + e * 0.18 + tremble, -0.27 + up * 0.13 - down * 0.02 + y - e * 0.6 - impact * 0.045, -0.48 - down * 0.14 - blow * 0.15 - e * 0.06 + impact * 0.05)
    this.hammer.setRotationFromEuler(this.turn.set(-0.45 + up * 0.95 - down * 1.15 - e * 0.45 - impact * 0.12, 0.1 + tremble * 1.4, -0.12 + down * 0.35 - e * 0.5 + impact * 0.1))
  }
}
