import * as THREE from 'three'
import type { World } from '../sim/world'
import { Blink } from '../sim/blink'
import { PLAYER } from '../sim/player'

const VIOLET = 0x9a3cff, lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** The Reaver's own things in the room: Delayed's tracer, the illusion, Burst's flash and Drain Field. All purple, because red means danger. */
export class BlinkView {
  readonly group = new THREE.Group()
  /** Drain Field's reach on the floor around you. */
  private readonly field = this.ring(0.975)
  private readonly tracer = new THREE.Group()
  private readonly core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshBasicMaterial({ color: 0xf0e2ff }))
  private readonly glow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), new THREE.MeshBasicMaterial({ color: 0xb04cff, transparent: true, opacity: 0.45, depthWrite: false }))
  /** Runs out with the tracer's time. */
  private readonly clock = this.ring(0.86)
  private readonly illusion = new THREE.Group()
  private readonly look = new THREE.MeshBasicMaterial({ color: 0xa45cff, transparent: true, opacity: 0.55, depthWrite: false })
  private readonly nova = this.ring(0.8)
  private novaLife = 0; private novaSize = 1
  private spin = 0

  constructor() {
    this.tracer.add(this.core, this.glow, this.clock)
    const part = (g: THREE.BufferGeometry) => this.illusion.add(new THREE.Mesh(g, this.look))
    part(new THREE.CylinderGeometry(0.3, 0.16, 0.75, 8).translate(0, 1.05, 0)); part(new THREE.IcosahedronGeometry(0.19, 1).translate(0, 1.65, 0))
    part(new THREE.CylinderGeometry(0.1, 0.07, 0.66, 6).translate(-0.13, 0.34, 0)); part(new THREE.CylinderGeometry(0.1, 0.07, 0.66, 6).translate(0.13, 0.34, 0))
    for (const o of [this.field, this.tracer, this.illusion, this.nova]) { o.visible = false; this.group.add(o) }
  }
  private ring(inner: number): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
    return new THREE.Mesh(new THREE.RingGeometry(inner, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: VIOLET, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }))
  }

  burst(x: number, y: number, z: number, radius: number): void { this.nova.position.set(x, y + 0.08, z); this.novaSize = radius; this.novaLife = 1 }

  update(world: World, alpha: number, dt: number): void {
    const p = world.player, drain = world.reap?.draining ?? 0, { moves, lure } = p, s = moves instanceof Blink ? moves.tracer : null
    this.spin += dt
    this.field.visible = drain > 0 && world.deadFor < 0
    if (drain) { this.field.position.set(lerp(p.px, p.x, alpha), lerp(p.py, p.y, alpha) + 0.06, lerp(p.pz, p.z, alpha)); this.field.scale.setScalar(drain) }

    this.novaLife = Math.max(0, this.novaLife - dt * 1.6)
    this.nova.visible = this.novaLife > 0
    if (this.nova.visible) { this.nova.scale.setScalar(this.novaSize * (1 - this.novaLife ** 3)); this.nova.material.opacity = Math.min(1, 1.6 * this.novaLife) }

    this.tracer.visible = !!s
    if (s) {
      this.tracer.position.set(lerp(s.px, s.x, alpha), lerp(s.py, s.y, alpha) + PLAYER.height / 2, lerp(s.pz, s.z, alpha))
      this.glow.scale.setScalar(1 + 0.15 * Math.sin(this.spin * 20)); this.core.rotation.y = this.spin * 5
      this.clock.scale.setScalar(0.3 + 0.35 * s.left); this.clock.position.y = -PLAYER.height / 2 + 0.05
    }
    this.illusion.visible = lure.left > 0 && !lure.all
    if (this.illusion.visible) {
      this.illusion.position.set(lure.x, lure.y, lure.z)
      // Flickers when it is about to go
      this.look.opacity = lure.left < 0.8 && Math.sin(this.spin * 40) > 0 ? 0.2 : 0.55
    }
  }
}
