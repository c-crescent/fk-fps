import * as THREE from 'three'
import type { World } from '../sim/world'
import { lerp } from './rig'

const MOST = 40

/** Brackets around machines you are locked on to. Drawn over everything, so they show through walls. */
export class MarkView {
  readonly mesh: THREE.InstancedMesh
  private readonly o = new THREE.Object3D()
  private readonly tint = new THREE.Color()

  constructor() {
    // Two brackets, left and right, of a unit square
    const at: number[] = [], w = 0.09
    const bar = (x0: number, y0: number, x1: number, y1: number) => at.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0)
    for (const s of [-1, 1]) {
      const outer = s, inner = s * (1 - w), tip = s * 0.6, a = Math.min(outer, inner), b = Math.max(outer, inner), c = Math.min(outer, tip), d = Math.max(outer, tip)
      bar(a, -1, b, 1); bar(c, 1 - w, d, 1); bar(c, -1, d, -1 + w)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, fog: false, side: THREE.DoubleSide }), MOST)
    this.mesh.setColorAt(0, this.tint)
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; this.mesh.count = 0
  }

  update(world: World, alpha: number, camera: THREE.Camera): void {
    const { marks } = world.rifle, o = this.o
    let n = 0
    for (const m of marks) {
      const f = m.foe
      if (!f.alive || n >= MOST) continue
      const tall = 'kind' in f ? f.shape.height : 1.8
      o.position.set(lerp(f.px, f.x, alpha), lerp(f.py, f.y, alpha) + tall * 0.52, lerp(f.pz, f.z, alpha))
      o.quaternion.copy(camera.quaternion)
      const far = o.position.distanceTo(camera.position)
      o.scale.setScalar(Math.max(tall * 0.62, far * 0.022)); o.updateMatrix()
      this.mesh.setMatrixAt(n, o.matrix); this.mesh.setColorAt(n, this.tint.set(m.open ? 0xffd23d : 0x8fd0ff)); n++
    }
    this.mesh.count = n
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true }
  }
}
