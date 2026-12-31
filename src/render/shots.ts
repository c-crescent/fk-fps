import * as THREE from 'three'
import { RIFLE } from '../content/upgrades'
import type { World } from '../sim/world'
import { FUSE } from '../sim/special'
import { SHOT_COLOR } from './gunners'
import { leaveHand } from './hands'
import { lerp } from './rig'

const BLASTS = 20, SHOT_CORE = 0xff5a4a, RETURNED = 0x1f6fe0

/** Gunner shots, the grenade in flight and explosion flashes. */
export class ShotView {
  readonly group = new THREE.Group()
  private readonly shell: THREE.InstancedMesh
  private readonly core: THREE.InstancedMesh
  private readonly grenades: THREE.InstancedMesh
  private readonly shade = new THREE.Color()
  private readonly rounds: THREE.InstancedMesh
  private readonly missiles: THREE.InstancedMesh; private readonly flames: THREE.InstancedMesh
  private readonly blasts: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; life: number; size: number }[] = []
  private nextBlast = 0
  private readonly o = new THREE.Object3D()
  private readonly look = new THREE.Vector3()
  private readonly tint = new THREE.Color()

  constructor() {
    const make = (g: THREE.BufferGeometry, color: number) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ fog: false }), 32)
      m.setColorAt(0, this.tint.set(color))
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0
      return m
    }
    // A thin streak with a tapering tail. No round or pale parts: those belong to machine heads.
    this.shell = make(new THREE.CylinderGeometry(0.075, 0.012, 2.2, 6).rotateX(Math.PI / 2).translate(0, 0, -0.95), SHOT_COLOR)
    this.core = make(new THREE.ConeGeometry(0.075, 0.3, 6).rotateX(Math.PI / 2).translate(0, 0, 0.3), SHOT_CORE)
    this.grenades = make(new THREE.IcosahedronGeometry(0.15, 0), 0xffffff)
    this.rounds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshBasicMaterial({ color: 0xff7a2c, fog: false }), 16)
    this.rounds.frustumCulled = false; this.rounds.count = 0
    this.missiles = make(new THREE.ConeGeometry(0.075, 0.5, 6).rotateX(Math.PI / 2), 0xffffff)
    this.flames = make(new THREE.CylinderGeometry(0.06, 0.005, 1.7, 6).rotateX(Math.PI / 2).translate(0, 0, -1.05), 0xffffff)
    ;(this.flames.material as THREE.MeshBasicMaterial).color.set(0xff8a2a)
    this.group.add(this.shell, this.core, this.grenades, this.rounds, this.missiles, this.flames)
    for (let i = 0; i < BLASTS; i++) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0xffa24a, transparent: true, depthWrite: false }))
      mesh.visible = false
      this.blasts.push({ mesh, life: 0, size: 1 }); this.group.add(mesh)
    }
  }

  explode(x: number, y: number, z: number, radius: number, color = 0xffa24a): void {
    const b = this.blasts[this.nextBlast++ % BLASTS]!
    b.mesh.position.set(x, y, z); b.life = 1; b.size = radius; b.mesh.visible = true; b.mesh.material.color.set(color)
  }

  update(world: World, alpha: number, dt: number, cam: THREE.Camera): void {
    const o = this.o
    let n = 0
    for (const b of world.fight?.bolts.items ?? []) {
      if (!b.on) continue
      o.position.set(lerp(b.px, b.x, alpha), lerp(b.py, b.y, alpha), lerp(b.pz, b.z, alpha))
      o.lookAt(this.look.set(o.position.x + b.vx, o.position.y + b.vy, o.position.z + b.vz)); o.updateMatrix()
      this.shell.setMatrixAt(n, o.matrix); this.core.setMatrixAt(n, o.matrix)
      // Shots you sent back are blue, so nobody dodges their own
      this.shell.setColorAt(n, this.tint.set(b.mine ? RETURNED : SHOT_COLOR)); this.core.setColorAt(n, this.tint.set(b.mine ? 0x9fd0ff : SHOT_CORE)); n++
    }
    for (const m of [this.shell, this.core]) { m.count = n; m.instanceMatrix.needsUpdate = true; if (n) m.instanceColor!.needsUpdate = true }
    let k = 0
    for (const r of world.rifle.rounds) {
      if (!r.on) continue
      o.position.set(lerp(r.px, r.x, alpha), lerp(r.py, r.y, alpha), lerp(r.pz, r.z, alpha)); o.rotation.set(r.life * 20, r.life * 13, 0)
      // Starts small, so it never blocks your aim on its way out
      o.scale.setScalar(Math.min(1, (4 - r.life) * 6)); o.updateMatrix()
      this.rounds.setMatrixAt(k++, o.matrix)
    }
    let v = 0
    for (const m of world.rifle.salvo.missiles) {
      if (!m.on) continue
      o.position.set(lerp(m.px, m.x, alpha), lerp(m.py, m.y, alpha), lerp(m.pz, m.z, alpha))
      o.lookAt(this.look.set(o.position.x + m.dx, o.position.y + m.dy, o.position.z + m.dz))
      o.scale.setScalar(Math.min(1, (RIFLE.volleyLife - m.life) * 6)); o.updateMatrix()
      this.missiles.setMatrixAt(v, o.matrix); this.flames.setMatrixAt(v++, o.matrix)
    }
    for (const m of [this.missiles, this.flames]) { m.count = v; if (v) m.instanceMatrix.needsUpdate = true }
    o.scale.setScalar(1)
    this.rounds.count = k; if (k) this.rounds.instanceMatrix.needsUpdate = true
    let q = 0
    this.tint.set(world.special.color)
    for (const g of world.special.items) {
      if (!g.on) continue
      o.position.set(lerp(g.px, g.x, alpha), lerp(g.py, g.y, alpha), lerp(g.pz, g.z, alpha))
      const size = g.mini || g.stuck ? 1 : leaveHand(o.position, FUSE - g.fuse, cam)
      if (!size) continue
      o.rotation.set(g.stuck ? 0 : g.fuse * 13, g.stuck ? 0 : g.fuse * 7, 0)
      o.scale.setScalar(g.mini ? 0.6 : size); o.updateMatrix()
      this.grenades.setMatrixAt(q, o.matrix)
      // Blinks, faster once it is stuck
      const lit = Math.sin(g.fuse * (g.stuck ? 70 : 40)) > 0 ? 1 : 0.25
      this.grenades.setColorAt(q++, this.shade.copy(this.tint).multiplyScalar(lit))
    }
    o.scale.setScalar(1)
    this.grenades.count = q; if (q) { this.grenades.instanceMatrix.needsUpdate = true; this.grenades.instanceColor!.needsUpdate = true }
    for (const b of this.blasts) {
      if (b.life <= 0) continue
      b.life -= dt * 4.5
      b.mesh.visible = b.life > 0
      const k = 1 - Math.max(0, b.life)
      b.mesh.scale.setScalar(b.size * (0.25 + 0.75 * (1 - (1 - k) ** 3)))
      b.mesh.material.opacity = 0.75 * (1 - k) ** 1.5
    }
  }
}
