import * as THREE from 'three'
import { HAZARD } from '../content/rooms'
import type { LiveTile } from '../sim/hazards'

const PLATE = new THREE.Color(0x2b3034), EDGE = new THREE.Color(0xf2b61c), SPENT = new THREE.Color(0x7a7566), HOT = new THREE.Color(0xfff2a0)

interface Look { group: THREE.Group; plate: THREE.MeshBasicMaterial; edge: THREE.MeshBasicMaterial; fill: THREE.Mesh; field: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }

/** Shock tiles: a dark plate with a yellow frame. The bolt sign fills up while it is armed, and it flashes when it fires. */
export class HazardView {
  readonly group = new THREE.Group()
  private looks: Look[] = []
  private from: readonly LiveTile[] | null = null

  private build(tiles: readonly LiveTile[]): void {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } })
    this.group.clear()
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
      this.group.add(group)
      return { group, plate, edge, fill, field }
    })
  }

  update(tiles: readonly LiveTile[]): void {
    if (tiles !== this.from) { this.from = tiles; this.build(tiles) }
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
