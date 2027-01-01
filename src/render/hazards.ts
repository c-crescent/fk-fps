import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DRUM, HAZARD, SAW, VENT } from '../content/rooms'
import type { Hazards, LiveTile } from '../sim/hazards'
import { Batch } from './pool'
import { box, flat, lerp, painted } from './rig'

const PLATE = new THREE.Color(0x2b3034), EDGE = new THREE.Color(0xf2b61c), SPENT = new THREE.Color(0x7a7566), HOT = new THREE.Color(0xfff2a0)

interface Look { group: THREE.Group; plate: THREE.MeshBasicMaterial; edge: THREE.MeshBasicMaterial; fill: THREE.Mesh; field: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }

interface Barrel { all: THREE.Group; body: THREE.Mesh; paint: THREE.MeshLambertMaterial; ring: THREE.Group; fill: THREE.Mesh }
interface Grate { rim: THREE.MeshBasicMaterial }
interface Blade { all: THREE.Group; disc: THREE.Mesh }

const YELLOW = 0xf2b61c, RUST = 0xd2541b, BLACK = 0x23272a, STEEL = 0x8f9aa3
const STEAM = new THREE.Color(0xe8f7ff), PLAIN = new THREE.Color(1, 1, 1), BURNING = new THREE.Color(5, 3.2, 1.2)
const PUFFS = 220

/**
 * What belongs to the room and hurts. All of it wears the same yellow.
 * Shock tiles: a dark plate with a yellow frame. The bolt sign fills up while it is armed, and it flashes when it fires.
 * Drums blink once they burn and mark how far they reach; vents steam before they blow; a saw's slot shows where it will run.
 */
export class HazardView {
  readonly group = new THREE.Group()
  private looks: Look[] = []
  private from: readonly LiveTile[] | null = null
  private barrels: Barrel[] = []; private grates: Grate[] = []; private blades: Blade[] = []
  /** Steam: position, velocity, age, full life, size. */
  private readonly puffs = new Batch(new THREE.OctahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xe8f4fb, transparent: true, opacity: 0.22, depthWrite: false }), PUFFS)
  private readonly p = new Float32Array(PUFFS * 9); private live = 0; private owed = 0
  private spin = 0
  private readonly static = new THREE.Group()

  constructor() { this.group.add(this.static, this.puffs.mesh) }

  private build({ tiles, drums, vents, saws }: Hazards): void {
    this.static.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
    this.static.clear(); this.live = 0
    this.looks = tiles.map((t) => {
      const [w, d] = t.size, group = new THREE.Group(), rim = 0.18
      const plate = new THREE.MeshBasicMaterial({ color: PLATE }), edge = new THREE.MeshBasicMaterial({ color: EDGE })
      const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const mesh = new THREE.Mesh(g, m); group.add(mesh); return mesh }
      add(new THREE.BoxGeometry(w, 0.03, d), plate)
      for (const s of [-1, 1]) {
        add(new THREE.BoxGeometry(w, 0.05, rim).translate(0, 0, s * (d - rim) / 2), edge)
        add(new THREE.BoxGeometry(rim, 0.05, d).translate(s * (w - rim) / 2, 0, 0), edge)
      }
      // Lightning bolt
      const sign = new THREE.Shape([[0.15, 1], [-0.55, -0.1], [-0.05, -0.1], [-0.15, -1], [0.55, 0.15], [0.05, 0.15]].map(([x, y]) => new THREE.Vector2(x, y)))
      add(new THREE.ShapeGeometry(sign).rotateX(-Math.PI / 2).translate(0, 0.03, 0), edge)
      const fill = add(new THREE.PlaneGeometry(w - rim * 2, d - rim * 2).rotateX(-Math.PI / 2).translate(0, 0.022, 0), new THREE.MeshBasicMaterial({ color: 0xc27a10 }))
      const field = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, HAZARD.height, d - 0.1).translate(0, HAZARD.height / 2, 0), new THREE.MeshBasicMaterial({ color: 0xffe95c, transparent: true, depthWrite: false }))
      group.add(field)
      group.position.set(t.at[0], t.at[1] + 0.02, t.at[2])
      this.static.add(group)
      return { group, plate, edge, fill, field }
    })
    const paint = () => { const m = flat() as THREE.MeshLambertMaterial; m.vertexColors = true; return m }
    const can = (r: number, h: number, y: number, color: number) => painted(new THREE.CylinderGeometry(r, r, h, 12).translate(0, y, 0), color)
    this.barrels = drums.map(({ at }) => {
      const all = new THREE.Group(), r = DRUM.radius, h = DRUM.height, m = paint()
      const body = new THREE.Mesh(mergeGeometries([can(r * 0.95, h - 0.04, h / 2, RUST), can(r, 0.06, 0.05, BLACK), can(r, 0.06, h - 0.05, BLACK), can(r, 0.05, h * 0.33, BLACK), can(r * 0.97, 0.2, h * 0.55, YELLOW), painted(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 6).translate(0.18, h, 0), YELLOW)])!, m)
      // How far it reaches, from the moment it burns
      const ring = new THREE.Group(), marked = (opacity: number) => new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity, depthWrite: false })
      const fill = new THREE.Mesh(new THREE.CircleGeometry(DRUM.blast, 40).rotateX(-Math.PI / 2), marked(0.22))
      ring.add(fill, new THREE.Mesh(new THREE.RingGeometry(DRUM.blast - 0.1, DRUM.blast, 56).rotateX(-Math.PI / 2), marked(0.9))); ring.position.y = 0.05
      all.add(body, ring); all.position.set(...at); this.static.add(all)
      return { all, body, paint: m, ring, fill }
    })
    this.grates = vents.map(({ at }) => {
      const r = VENT.radius, rim = new THREE.MeshBasicMaterial({ color: YELLOW }), all = new THREE.Group()
      all.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.03, 24), new THREE.MeshBasicMaterial({ color: 0x0b0e11 })), new THREE.Mesh(new THREE.RingGeometry(r - 0.16, r, 28).rotateX(-Math.PI / 2).translate(0, 0.03, 0), rim))
      all.add(new THREE.Mesh(mergeGeometries([-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((x) => box(0.1, 0.05, Math.sqrt((r - 0.14) ** 2 - x * x) * 2, x, 0.01, 0)))!, new THREE.MeshBasicMaterial({ color: 0x4a565f })))
      all.position.set(at[0], at[1] + 0.02, at[2]); this.static.add(all)
      return { rim }
    })
    this.blades = saws.map(({ a, b }) => {
      const length = Math.hypot(b[0] - a[0], b[2] - a[2]) + SAW.radius * 2, yaw = Math.atan2(b[0] - a[0], b[2] - a[2])
      const slot = new THREE.Group(), all = new THREE.Group()
      slot.add(new THREE.Mesh(box(0.2, 0.03, length), new THREE.MeshBasicMaterial({ color: 0x07090b })), new THREE.Mesh(mergeGeometries([box(0.1, 0.04, length, -0.17), box(0.1, 0.04, length, 0.17), box(0.44, 0.04, 0.12, 0, 0, length / 2), box(0.44, 0.04, 0.12, 0, 0, -length / 2)])!, new THREE.MeshBasicMaterial({ color: YELLOW })))
      slot.position.set((a[0] + b[0]) / 2, a[1] + 0.015, (a[2] + b[2]) / 2); slot.rotation.y = yaw; this.static.add(slot)
      // Half of the disc is below the floor; the yellow marks make the spin readable
      const teeth = new THREE.Shape(), n = 14
      for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2, u = ((i + 0.75) / n) * Math.PI * 2; teeth[i ? 'lineTo' : 'moveTo'](Math.cos(t) * SAW.radius * 0.84, Math.sin(t) * SAW.radius * 0.84); teeth.lineTo(Math.cos(u) * SAW.radius, Math.sin(u) * SAW.radius) }
      const plate = new THREE.ExtrudeGeometry(teeth, { depth: 0.06, bevelEnabled: false }).translate(0, 0, -0.03).rotateY(Math.PI / 2)
      plate.deleteAttribute('uv')
      const marks = [0, 1, 2, 3].map((i) => box(0.1, 0.3, 0.1, 0, 0.42, 0).rotateX((i * Math.PI) / 2)); for (const g of marks) g.deleteAttribute('uv')
      const disc = new THREE.Mesh(mergeGeometries([painted(plate, STEEL), ...marks.map((g) => painted(g, YELLOW))])!, paint())
      all.add(disc); all.rotation.y = yaw; this.static.add(all)
      return { all, disc }
    })
  }

  private puff(x: number, y: number, z: number, up: number, life: number, size: number): void {
    const o = (this.live < PUFFS ? this.live++ : Math.floor(Math.random() * PUFFS)) * 9, r = () => Math.random() - 0.5, a = Math.random() * Math.PI * 2, out = Math.sqrt(Math.random()) * VENT.radius * 0.8
    this.p.set([x + Math.cos(a) * out, y, z + Math.sin(a) * out, r() * 1.2, up * (0.7 + Math.random() * 0.5), r() * 1.2, 0, life * (0.7 + Math.random() * 0.6), size], o)
  }

  update(world: Hazards, alpha: number, dt: number): void {
    const { tiles, drums, vents, saws } = world
    if (tiles !== this.from) { this.from = tiles; this.build(world) }
    this.spin += dt
    drums.forEach((d, i) => {
      const b = this.barrels[i]!, lit = d.state === 'lit' || d.state === 'off', k = lit ? Math.min(1, d.time / DRUM.fuse) : 0
      b.all.visible = d.state !== 'gone'; b.ring.visible = lit
      b.paint.color.copy(lit && Math.sin(20 * k + 34 * k * k) > 0 ? BURNING : PLAIN)
      b.body.scale.setScalar(lit ? 1 + 0.1 * k : Math.min(1, 0.2 + d.time * 4)); b.fill.scale.setScalar(Math.max(0.01, k))
    })
    this.owed += dt * 90
    const due = Math.floor(this.owed); this.owed -= due
    vents.forEach((v, i) => {
      const [x, y, z] = v.at, warn = v.state === 'warn' ? v.time / VENT.warn : 0
      this.grates[i]!.rim.color.copy(v.state === 'blow' ? STEAM : warn && Math.sin(14 * warn + 30 * warn * warn) > 0 ? STEAM : EDGE)
      for (let n = 0; n < due; n++) {
        if (v.state === 'blow') { this.puff(x, y + 0.1, z, 11, 0.45, 0.42); this.puff(x, y + 0.1, z, 8, 0.5, 0.5) }
        else if (Math.random() < 0.04 + warn * 0.5) this.puff(x, y + 0.05, z, 0.8 + warn * 1.6, 0.6, 0.12 + warn * 0.14)
      }
    })
    const p = this.p
    for (let i = 0; i < this.live; i++) {
      const o = i * 9
      if ((p[o + 6]! += dt) >= p[o + 7]!) { this.live--; p.copyWithin(o, this.live * 9, this.live * 9 + 9); i--; continue }
      for (let j = 0; j < 3; j++) p[o + j]! += p[o + 3 + j]! * dt
      p[o + 4]! *= Math.exp(-2.2 * dt)
      const k = p[o + 6]! / p[o + 7]!
      this.puffs.put(i, p[o]!, p[o + 1]!, p[o + 2]!, p[o + 8]! * (0.5 + 0.9 * k) * Math.min(1, (1 - k) * 2.5))
    }
    this.puffs.flush(this.live)
    saws.forEach((s, i) => {
      const b = this.blades[i]!
      b.all.position.set(lerp(s.px, s.x, alpha), s.a[1], lerp(s.pz, s.z, alpha)); b.disc.rotation.x = this.spin * 19 * (s.wait > 0 ? -s.way : s.way)
    })
    tiles.forEach((t, i) => {
      const l = this.looks[i]!, k = t.state === 'armed' ? Math.min(1, t.time / HAZARD.delay) : 0
      l.fill.visible = k > 0; if (k) l.fill.scale.set(k, 1, k)
      // Blinks faster and faster until it fires
      l.edge.color.copy(t.state === 'spent' ? SPENT : EDGE)
      if (t.state === 'live' || (k && Math.sin(18 * k + 40 * k * k) > 0)) l.edge.color.copy(HOT)
      l.field.visible = t.state === 'live'
      l.field.material.opacity = 0.75 * (1 - t.time / HAZARD.live) + 0.15
    })
  }
}
