import * as THREE from 'three'
import type { Tuning } from '../content/tuning'
import { TRAPS, type Trap } from '../sim/traps'

const TALL = 7, GLOW = 0xffe95c
interface Look { group: THREE.Group; ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; fill: THREE.Mesh; field: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; arcs: THREE.Mesh[] }

/** The Adder's shock traps: a dark mine in a yellow ring. Once armed, a column of sparks shows that the air above it is not safe either. */
export class TrapView {
  readonly group = new THREE.Group()
  private readonly looks: Look[] = []
  private clock = 0

  constructor() {
    const disc = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), ring = new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2)
    const mine = new THREE.CylinderGeometry(0.28, 0.42, 0.2, 8).translate(0, 0.1, 0), tube = new THREE.CylinderGeometry(1, 1, TALL, 24, 1, true).translate(0, TALL / 2, 0)
    // A jagged ribbon from the floor to the top of the field
    const pos: number[] = [], index: number[] = [], steps = 12
    for (let i = 0; i <= steps; i++) { const x = i % 2 ? 0.2 : -0.2, y = (i / steps) * TALL, w = 0.05 * (1 - 0.6 * (i / steps)); pos.push(x - w, y, 0, x + w, y, 0); if (i) { const a = i * 2; index.push(a - 2, a - 1, a, a - 1, a + 1, a) } }
    const bolt = new THREE.BufferGeometry(); bolt.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bolt.setIndex(index)
    const dark = new THREE.MeshBasicMaterial({ color: 0x2b3034 }), warm = new THREE.MeshBasicMaterial({ color: 0xf2b61c, transparent: true, opacity: 0.4, depthWrite: false }), spark = new THREE.MeshBasicMaterial({ color: 0xffd21a, side: THREE.DoubleSide })
    for (let i = 0; i < TRAPS; i++) {
      const group = new THREE.Group(), add = <M extends THREE.Material>(g: THREE.BufferGeometry, m: M, y = 0): THREE.Mesh<THREE.BufferGeometry, M> => { const o = new THREE.Mesh(g, m); o.position.y = y; group.add(o); return o }
      add(mine, dark)
      const look: Look = { group, ring: add(ring, new THREE.MeshBasicMaterial({ color: 0xf2b61c, depthWrite: false }), 0.05), fill: add(disc, warm, 0.04),
        field: add(tube, new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, depthWrite: false, side: THREE.DoubleSide })), arcs: [0, 1, 2].map(() => add(bolt, spark)) }
      group.visible = false; this.group.add(group); this.looks.push(look)
    }
  }

  update(items: readonly Trap[] | undefined, t: Tuning, alpha: number, dt: number): void {
    this.clock += dt
    this.looks.forEach((l, n) => {
      const i = items?.[n]
      l.group.visible = !!i?.on
      if (!i?.on) return
      const armed = i.time >= t.trapArm, left = t.trapArm + t.trapLife - i.time, r = t.trapRadius
      l.group.position.set(i.px + (i.x - i.px) * alpha, 0, i.pz + (i.z - i.pz) * alpha)
      l.ring.scale.set(r, 1, r)
      // Fills up while it arms; flickers when it is about to run out
      const k = armed ? 1 : i.time / t.trapArm, on = left > 1.2 || Math.sin(left * 40) > 0
      l.fill.scale.set(r * k, 1, r * k)
      l.ring.material.color.setHex(armed || Math.sin(i.time * 30) > 0 ? 0xffc400 : 0x7a7566)
      l.field.visible = armed && on
      l.field.scale.set(r, 1, r); l.field.material.opacity = 0.08 + 0.03 * Math.sin(this.clock * 17 + n)
      l.arcs.forEach((a, j) => {
        a.visible = armed && on
        // Jumps to another spot several times a second
        const s = Math.floor(this.clock * 14) + j * 5 + n * 11, turn = Math.sin(s * 12.9898) * 43758.5453, u = turn - Math.floor(turn)
        a.rotation.y = u * 6.283; a.position.set(Math.cos(u * 40) * r * 0.6, 0, Math.sin(u * 40) * r * 0.6)
      })
    })
  }
}
