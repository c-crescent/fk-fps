import * as THREE from 'three'
import type { Machine } from '../sim/machine'
import { SHOT_COLOR } from './gunners'

/** Circles that machines mark on the floor around a point: faint at first, filled from the middle by the time they go off. */
export class ZoneView {
  readonly group = new THREE.Group()
  private readonly items: { mark: THREE.Group; fill: THREE.Mesh }[] = []
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly v = new THREE.Vector3()
  private readonly disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  private readonly edge = new THREE.RingGeometry(0.965, 1, 64).rotateX(-Math.PI / 2)
  private readonly look = [0.2, 0.45, 0.95].map((opacity, i) => new THREE.MeshBasicMaterial({ color: SHOT_COLOR, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 * (i + 1), polygonOffsetUnits: -2 * (i + 1) }))

  private item(i: number): { mark: THREE.Group; fill: THREE.Mesh } {
    let o = this.items[i]
    if (!o) {
      const [faint, strong, line] = this.look as unknown as [THREE.Material, THREE.Material, THREE.Material]
      const base = new THREE.Mesh(this.disc, faint), fill = new THREE.Mesh(this.disc, strong), rim = new THREE.Mesh(this.edge, line), mark = new THREE.Group()
      base.renderOrder = 1; fill.renderOrder = 2; rim.renderOrder = 3
      mark.add(base, fill, rim); this.group.add(mark)
      this.items[i] = o = { mark, fill }
    }
    return o
  }

  update(machines: readonly Machine[] | undefined): void {
    let n = 0
    for (const m of machines ?? []) {
      const z = m.zone
      if (!z?.on) continue
      const o = this.item(n++)
      o.mark.visible = true
      o.mark.position.set(z.x, z.y + 0.04, z.z); o.mark.scale.setScalar(z.radius)
      o.mark.quaternion.setFromUnitVectors(this.up, this.v.set(-z.slopeX, 1, -z.slopeZ).normalize())
      o.fill.scale.setScalar(Math.max(0.01, Math.min(1, z.fill)))
    }
    for (; n < this.items.length; n++) this.items[n]!.mark.visible = false
  }
}
