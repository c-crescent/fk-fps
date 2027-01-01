import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ShieldArm, SwordArm, TwinArm } from '../sim/arms'
import { Shotgun } from '../sim/shotgun'
import type { World } from '../sim/world'
import type { LeftHand } from './gun'
import { Flamethrower } from '../sim/flamethrower'

/** What the Reaver holds besides the first shotgun, or null for nothing. */
export function leftHand(world: World): LeftHand | null {
  const arm = world.rifle instanceof Shotgun ? world.rifle.arm : null
  if (arm instanceof ShieldArm) return { shield: { up: arm.up, here: arm.usable, health: arm.ready, gone: arm.gone, flying: !!arm.disc }, tossed: false }
  if (arm instanceof SwordArm) return { sword: { out: arm.out, two: arm.two, lands: arm.lands, full: arm.full, since: arm.since, dashing: arm.dashing }, tossed: false }
  if (arm instanceof TwinArm) return { twin: { reload: arm.twin.reloading > 0 ? arm.twin.reloaded + 0.001 : 0 }, tossed: arm.nodes.has('doubleToss') }
  if (world.rifle instanceof Flamethrower) { const h = world.rifle.hammer; return { tossed: false, tank: { fuel: world.weapon.ammo / world.tuning.magazine, frost: world.rifle.frost }, ...(h && { hammer: { out: h.out, lands: h.lands, full: h.full, since: h.since } }) } }
  return null
}

/** The Reaver's things in the air: the thrown shield and thrown shotguns. */
export class ArmView {
  readonly group = new THREE.Group()
  private readonly disc = new THREE.Group()
  private readonly guns: THREE.Mesh[]
  private spin = 0

  constructor() {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 32).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xe8e9e7 }))
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.03, 32), new THREE.MeshBasicMaterial({ color: 0x9a5cff }))
    this.disc.add(rim, face); this.disc.visible = false
    const box = (w: number, h: number, d: number, y: number, z: number, color: number) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(0, y, z), c = new THREE.Color(color)
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [c.r, c.g, c.b]).flat(), 3))
      return g
    }
    const gun = mergeGeometries([box(0.09, 0.11, 0.32, 0, 0.05, 0xe8e9e7), box(0.1, 0.06, 0.6, 0.02, -0.36, 0x3a3f44), box(0.09, 0.07, 0.18, -0.03, -0.34, 0x9a1f4c), box(0.06, 0.1, 0.24, -0.04, 0.3, 0x3a3f44)])!
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true })
    this.guns = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(gun, paint); m.visible = false; m.castShadow = true; return m })
    this.group.add(this.disc, ...this.guns)
  }

  update(world: World, alpha: number, dt: number): void {
    const arm = world.rifle instanceof Shotgun ? world.rifle.arm : null, disc = arm instanceof ShieldArm ? arm.disc : null, thrown = arm instanceof TwinArm ? arm.thrown : []
    this.spin += dt
    this.disc.visible = !!disc
    if (disc) { this.disc.position.set(disc.px + (disc.x - disc.px) * alpha, disc.py + (disc.y - disc.py) * alpha, disc.pz + (disc.z - disc.pz) * alpha); this.disc.rotation.set(0.25 * Math.sin(this.spin * 9), this.spin * 20, 0.2) }
    this.guns.forEach((m, i) => {
      const g = thrown[i]
      m.visible = !!g
      if (g) { m.position.set(g.px + (g.x - g.px) * alpha, g.py + (g.y - g.py) * alpha, g.pz + (g.z - g.pz) * alpha); m.rotation.set(-this.spin * 11, Math.atan2(-g.vx, -g.vz), 0, 'YXZ') }
    })
  }
}
