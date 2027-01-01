import * as THREE from 'three'
import type { Fan, Machine } from '../sim/machine'
import { SHOT_COLOR } from './gunners'

/** From angle -half to half around +z, between two radii. */
const sector = (half: number, inner: number): THREE.BufferGeometry => {
  const pos: number[] = [], index: number[] = [], steps = 28
  for (let i = 0; i <= steps; i++) { const a = -half + (2 * half * i) / steps; pos.push(Math.sin(a) * inner, 0, Math.cos(a) * inner, Math.sin(a), 0, Math.cos(a)); if (i) { const b = i * 2; index.push(b - 2, b - 1, b, b - 1, b + 1, b) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index)
  return g
}
interface Look { mark: THREE.Group; base: THREE.Mesh; fill: THREE.Mesh; edge: THREE.Mesh; shape: number }

/** Fans and lanes that machines mark on the floor in front of them: faint at first, filled from the machine outwards by the time they are hit. */
export class FanView {
  readonly group = new THREE.Group()
  private readonly items: Look[] = []
  private readonly shapes = new Map<number, { full: THREE.BufferGeometry; rim: THREE.BufferGeometry }>()
  private readonly up = new THREE.Vector3(0, 1, 0); private readonly v = new THREE.Vector3(); private readonly q = new THREE.Quaternion()
  private readonly look = [0.2, 0.45, 0.95].map((opacity, i) => new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 * (i + 1), polygonOffsetUnits: -2 * (i + 1) }))

  /** A lane has no angle: half 0. */
  private shape(half: number): { full: THREE.BufferGeometry; rim: THREE.BufferGeometry } {
    let s = this.shapes.get(half)
    if (!s) {
      const plane = (): THREE.BufferGeometry => new THREE.PlaneGeometry(2, 1).rotateX(-Math.PI / 2)
      this.shapes.set(half, s = half ? { full: sector(half, 0), rim: sector(half, 0.975) } : { full: plane().translate(0, 0, 0.5), rim: plane().scale(1, 1, 0.012).translate(0, 0, 0.994) })
    }
    return s
  }
  private item(i: number): Look {
    let o = this.items[i]
    if (!o) {
      const { full, rim } = this.shape(0), [faint, strong, line] = this.look, mark = new THREE.Group()
      o = { mark, base: new THREE.Mesh(full, faint!), fill: new THREE.Mesh(full, strong!), edge: new THREE.Mesh(rim, line!), shape: 0 }
      o.base.renderOrder = 1; o.fill.renderOrder = 2; o.edge.renderOrder = 3
      mark.add(o.base, o.fill, o.edge); this.group.add(mark); this.items[i] = o
    }
    return o
  }
  private show(o: Look, f: Fan): void {
    if (o.shape !== f.half) { const s = this.shape(f.half); o.base.geometry = o.fill.geometry = s.full; o.edge.geometry = s.rim; o.shape = f.half }
    o.mark.visible = true; o.mark.position.set(f.x, f.y + 0.05, f.z)
    o.mark.quaternion.setFromUnitVectors(this.up, this.v.set(-f.slopeX, 1, -f.slopeZ).normalize()).multiply(this.q.setFromAxisAngle(this.up, f.yaw))
    o.mark.scale.set(f.half ? f.reach : f.wide, 1, f.reach)
    const k = Math.max(0.01, Math.min(1, f.fill)); o.fill.scale.set(f.half ? k : 1, 1, k)
  }

  update(machines: readonly Machine[] | undefined): void {
    let n = 0
    for (const m of machines ?? []) if (m.fan?.on) this.show(this.item(n++), m.fan)
    for (; n < this.items.length; n++) this.items[n]!.mark.visible = false
  }
}
