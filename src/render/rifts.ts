import * as THREE from 'three'
import type { World } from '../sim/world'
import { Blink } from '../sim/blink'

/** Reaver's rifts: a dark core with a ring on the floor that closes in, over and over. */
export class RiftView {
  readonly group = new THREE.Group()
  private readonly items = Array.from({ length: 6 }, () => {
    const g = new THREE.Group()
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial({ color: 0x2a0a3a }))
    const glow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial({ color: 0xb04cff, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }))
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9a3cff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }))
    core.position.y = glow.position.y = 1; ring.position.y = 0.05
    g.add(core, glow, ring); g.visible = false; this.group.add(g)
    return { g, core, glow, ring }
  })

  update(world: World): void {
    const { moves } = world.player, rifts = moves instanceof Blink ? moves.rifts : null
    this.items.forEach((v, i) => {
      const r = rifts?.[i]
      v.g.visible = !!r?.on
      if (!r?.on) return
      const size = Math.min(1, r.time * 8, r.left * 6), k = (r.time * 1.6) % 1
      v.g.position.set(r.x, r.y, r.z)
      v.core.scale.setScalar(size); v.glow.scale.setScalar(size * (1 + 0.15 * Math.sin(r.time * 20))); v.core.rotation.y = r.time * 5
      v.ring.scale.set(r.reach * (1 - k), 1, r.reach * (1 - k)); (v.ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * k * size
    })
  }
}
