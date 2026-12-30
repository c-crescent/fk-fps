import * as THREE from 'three'
import { GRENADE } from '../content/upgrades'
import type { World } from '../sim/world'
import { lerp } from './rig'

const MOST = 40, SLOW = 0x35c4f0, FROST = 0xe4fbff, MARK = 0xff2fa8

/** What your grenades did to the machines: a ring at the feet when slowed, an arrow overhead when marked, acid and your ghost. */
export class StatusView {
  readonly group = new THREE.Group()
  private readonly rings: THREE.InstancedMesh
  private readonly arrows: THREE.InstancedMesh
  private readonly pools: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]
  private readonly ghost = new THREE.Group()
  private readonly ghostLook = new THREE.MeshBasicMaterial({ color: MARK, transparent: true, opacity: 0.4, depthWrite: false })
  private readonly o = new THREE.Object3D()
  private readonly tint = new THREE.Color()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly normal = new THREE.Vector3()
  private clock = 0

  constructor() {
    const make = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(g, m, MOST)
      mesh.setColorAt(0, this.tint); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0
      this.group.add(mesh)
      return mesh
    }
    this.rings = make(new THREE.TorusGeometry(1, 0.09, 5, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial())
    this.arrows = make(new THREE.ConeGeometry(0.2, 0.36, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    this.pools = Array.from({ length: 4 }, () => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(GRENADE.acidRadius, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7fd62a, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))
      m.visible = false; this.group.add(m)
      return m
    })
    const part = (g: THREE.BufferGeometry) => this.ghost.add(new THREE.Mesh(g, this.ghostLook))
    part(new THREE.CylinderGeometry(0.3, 0.16, 0.75, 8).translate(0, 1.05, 0)); part(new THREE.IcosahedronGeometry(0.19, 1).translate(0, 1.65, 0))
    part(new THREE.CylinderGeometry(0.1, 0.07, 0.66, 6).translate(-0.13, 0.34, 0)); part(new THREE.CylinderGeometry(0.1, 0.07, 0.66, 6).translate(0.13, 0.34, 0))
    this.ghost.visible = false; this.group.add(this.ghost)
  }

  update(world: World, alpha: number, dt: number): void {
    const o = this.o, fight = world.fight
    this.clock += dt
    let r = 0, a = 0
    for (const m of fight?.machines ?? []) {
      if (!m.alive) continue
      const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), wide = Math.max(m.shape.halfWidth ?? 0, m.shape.halfLength ?? 0, m.shape.radius) + 0.25
      o.rotation.set(0, 0, 0)
      if (m.slowFor > 0) {
        // Shrinks away in the last moments
        o.position.set(x, y + 0.12, z); o.scale.setScalar(wide * Math.min(1, m.slowFor * 3)); o.updateMatrix()
        this.rings.setMatrixAt(r, o.matrix); this.rings.setColorAt(r++, this.tint.set(m.frostFor > 0 ? FROST : SLOW))
      }
      if (m.markFor > 0) {
        o.position.set(x, y + Math.max(m.shape.height, m.shape.headY + m.shape.headRadius) + 0.55 + Math.sin(this.clock * 5) * 0.06, z)
        o.rotation.y = this.clock * 2; o.scale.setScalar((m.blocks ? 1.7 : 1) * Math.min(1, m.markFor * 3)); o.updateMatrix()
        this.arrows.setMatrixAt(a, o.matrix); this.arrows.setColorAt(a++, this.tint.set(MARK))
      }
    }
    for (const [mesh, n] of [[this.rings, r], [this.arrows, a]] as const) {
      mesh.count = n
      if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true }
    }
    world.special.pools.forEach((p, i) => {
      const m = this.pools[i]!
      m.visible = p.on
      if (!p.on) return
      m.position.set(p.x, p.y + 0.03, p.z)
      m.quaternion.setFromUnitVectors(this.up, this.normal.set(-p.slopeX, 1, -p.slopeZ).normalize())
      m.scale.setScalar(Math.min(1, (GRENADE.acidTime - p.left) * 5 + 0.2) * Math.min(1, p.left * 2))
      m.material.opacity = 0.5 + 0.08 * Math.sin(this.clock * 7)
    })
    const g = fight?.ghost, p = world.player
    // Standing still, it is where you are: nothing to show
    this.ghost.visible = !!fight?.haunted && Math.hypot(g!.x - p.x, g!.y - p.y, g!.z - p.z) > 1.3
    if (this.ghost.visible) this.ghost.position.set(lerp(g!.px, g!.x, alpha), lerp(g!.py, g!.y, alpha), lerp(g!.pz, g!.z, alpha))
  }
}
