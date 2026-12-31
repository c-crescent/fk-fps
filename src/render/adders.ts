import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { armed, GUNS, LANE, LOCK, SEG, SEGMENTS, SPACING, VENT, type Adder } from '../sim/adder'
import { PLAYER } from '../sim/player'
import { SHOT_COLOR } from './gunners'
import { box, CrowdView, flat, HEAD, HOT, lerp, WHITE } from './rig'

export const ADDER_COLOR = 0x2f7d4f
const BODY = new THREE.Color(ADDER_COLOR), BAND = new THREE.Color(0xe9a23b), LIVE = new THREE.Color(5, 1.2, 0.4), TAIL = new THREE.Color(0x19b5dd), TAIL_LIVE = new THREE.Color(0.4, 2.6, 5), STEEL = new THREE.Color(0x4a5257)
const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.index ? g.toNonIndexed() : g
const HIDDEN = 0.0001

/** Each segment is one figure of the crowd; heads, vents and guns are switched on where they belong. */
export class AdderView extends CrowdView {
  private readonly shell = new THREE.Object3D()
  private readonly skull = new THREE.Object3D()
  private readonly jaw = new THREE.Object3D()
  private readonly arms = new THREE.Object3D()
  private readonly hull: THREE.InstancedMesh
  private readonly band: THREE.InstancedMesh
  private readonly vent: THREE.InstancedMesh
  private readonly guns: THREE.InstancedMesh
  private readonly face: THREE.InstancedMesh
  private readonly eyes: THREE.InstancedMesh
  private readonly color = new THREE.Color()
  /** Lanes of the strikes. Not part of the figure. */
  readonly lanes = new THREE.Group()
  private readonly strips: { base: THREE.Mesh; fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = []
  private clock = 0

  constructor() {
    super(SEGMENTS, 1.7)
    this.rig.add(this.shell, this.skull); this.shell.add(this.arms); this.skull.add(this.jaw)
    // Drawn at one size, then stretched to the segment's real one
    const w = 0.7, h = 1.1, wide = SEG.halfWidth / w, long = SPACING / 2, big = 1.6, fit = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(wide, SEG.height / h, long), grow = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(big, big * 0.92, big)
    // An arched back over a flat belly
    const arch = (r: number, len: number, z: number): THREE.BufferGeometry => plain(new THREE.CylinderGeometry(r, r, len, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.9, 1).translate(0, 0.42, z))
    this.hull = this.add(fit(mergeGeometries([arch(w, 0.8, 0.42), arch(w * 0.9, 0.8, -0.48), plain(box(w * 2, 0.36, 1.6, 0, 0.26, 0))])!), flat(), this.shell)
    this.add(fit(mergeGeometries([box(w * 1.1, 0.5, 2.1, 0, 0.42, 0), box(w * 2.1, 0.16, 1.2, 0, 0.1, 0)])!), flat(0x23272a), this.shell)
    this.band = this.add(fit(mergeGeometries([box(0.08, 0.1, 1.2, -w, 0.5, 0), box(0.08, 0.1, 1.2, w, 0.5, 0)])!), new THREE.MeshBasicMaterial(), this.shell)
    this.vent = this.add(new THREE.IcosahedronGeometry(VENT.radius - 0.01, 1).translate(0, VENT.y, 0), flat(), this.arms)
    this.add(new THREE.CylinderGeometry(0.52, 0.62, 0.24, 10).translate(0, SEG.height - 0.05, 0), flat(0x34383c), this.arms)
    this.guns = this.add(mergeGeometries([-1, 1].map((s) => new THREE.CylinderGeometry(0.13, 0.17, 0.66, 8).rotateZ(Math.PI / 2).translate(s * (SEG.halfWidth + 0.14), 0.75, 0)))!, new THREE.MeshBasicMaterial(), this.arms)
    // Broad wedge of a head
    this.face = this.add(grow(mergeGeometries([new THREE.CylinderGeometry(0.55, 1.05, 1.9, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2).scale(1.05, 0.62, 1).translate(0, 0.72, 0.35), box(0.12, 0.3, 1, -0.5, 1.12, -0.1, 0.12), box(0.12, 0.3, 1, 0.5, 1.12, -0.1, 0.12)].map(plain))!), flat(), this.skull)
    this.eyes = this.add(grow(mergeGeometries([box(0.3, 0.12, 0.3, -0.5, 0.98, 0.72), box(0.3, 0.12, 0.3, 0.5, 0.98, 0.72)])!), new THREE.MeshBasicMaterial(), this.skull)
    this.jaw.position.set(0, 0.42, -0.48)
    this.add(grow(mergeGeometries([box(1, 0.16, 1.6, 0, 0, 0.7), box(0.09, 0.4, 0.09, -0.34, 0.22, 1.42), box(0.09, 0.4, 0.09, 0.34, 0.22, 1.42)])!), flat(0x23272a), this.jaw)
    for (let i = 0; i < SEGMENTS; i++) for (const [m, c] of [[this.hull, BODY], [this.band, BAND], [this.vent, HEAD], [this.guns, STEEL], [this.face, BODY], [this.eyes, BAND]] as const) m.setColorAt(i, c)
    for (let i = 0; i < 2; i++) {
      const strip = (opacity: number, order: number) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
          new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 * order, polygonOffsetUnits: -2 * order }))
        m.visible = false; m.renderOrder = order; this.lanes.add(m); return m
      }
      this.strips.push({ base: strip(0.28, 1), fill: strip(0.55, 2) })
    }
  }

  update(all: readonly Adder[], gunWindup: number, burst: number, windup: number, alpha: number, dt: number): void {
    this.clock += dt
    for (const s of this.strips) s.base.visible = s.fill.visible = false
    let n = 0
    // The second one is the tail half after the split: blue, like its health bar
    all.forEach((a, which) => { if (a.alive) n = this.draw(a, which, n, gunWindup, burst, windup, alpha) })
    this.finish(n)
  }
  private draw(a: Adder, which: number, n: number, gunWindup: number, burst: number, windup: number, alpha: number): number {
    const band = which ? TAIL : BAND, live = which ? TAIL_LIVE : LIVE
    const hot = a.charged ? 0.6 + 0.4 * Math.sin(this.clock * 19) : a.splitting > 0 ? 1 : 0
    a.chains.forEach((c) => {
      const guns = c.segs.filter((s) => armed(s.index)).reverse(), rear = c.state === 'rear' && c.time > 0 ? Math.min(1, c.time / windup) : 0
      const shaking = a.splitting > 0 ? 0.07 : 0
      if (rear) {
        const strip = this.strips[which]!, h = c.segs[0]!, locked = c.time > windup - LOCK
        strip.base.visible = strip.fill.visible = true
        for (const m of [strip.base, strip.fill]) {
          m.position.set(h.x, 0.03, h.z); m.rotation.y = h.yaw
          m.scale.set((LANE + PLAYER.radius) * 2, 1, Math.max(0.1, (c.lane + 1.7) * (m === strip.base ? 1 : rear)))
        }
        strip.fill.material.opacity = locked ? 0.8 : 0.5
      }
      c.segs.forEach((s, i) => {
        const rig = this.rig, turn = Math.atan2(Math.sin(s.yaw - s.pyaw), Math.cos(s.yaw - s.pyaw)), head = i === 0
        rig.position.set(lerp(s.px, s.x, alpha) + Math.sin(this.clock * 80 + i) * shaking, lerp(s.py, s.y, alpha), lerp(s.pz, s.z, alpha))
        rig.rotation.y = s.pyaw + turn * alpha
        rig.scale.setScalar(1 + a.flash * 0.02)
        // The head lifts and draws back before it strikes; the segment behind follows a little
        const lift = rear * (2 - rear), e = head ? lift : 0, strike = c.state === 'strike'
        this.skull.scale.setScalar(head ? 1 : HIDDEN)
        this.skull.position.set(0, 1.4 * e, -0.7 * e); this.skull.rotation.x = -0.35 * e
        this.jaw.rotation.x = head ? (strike ? 0.5 : 0.65 * e + 0.05) : 0
        this.shell.position.y = head ? 0.3 * e : 0; this.shell.rotation.x = -0.3 * e
        this.arms.scale.setScalar(armed(s.index) ? 1 : HIDDEN)
        this.ground.position.y = 0.03 - s.y
        this.place(n)
        // Guns light up one after the other, in the order they will fire
        const g = guns.indexOf(s), at = c.state === 'guns' && g >= 0 ? c.time : -1, first = (g / guns.length) * gunWindup, done = gunWindup + ((g + 1) / GUNS) * burst
        const glow = at < first || at > done ? 0 : Math.min(1, 0.35 + (at - first) / gunWindup)
        this.hull.setColorAt(n, this.color.copy(BODY).lerp(WHITE, a.flash * 0.5)); this.face.setColorAt(n, this.color)
        this.band.setColorAt(n, this.color.copy(band).lerp(live, hot))
        this.vent.setColorAt(n, this.color.copy(HEAD).lerp(HOT, glow * 0.8))
        this.guns.setColorAt(n, this.color.copy(STEEL).lerp(HOT, glow))
        this.eyes.setColorAt(n, this.color.copy(band).lerp(HOT, strike ? 1 : e))
        n++
      })
    })
    return n
  }

  override dispose(): void { super.dispose(); for (const s of this.strips) for (const m of [s.base, s.fill]) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } }
}
