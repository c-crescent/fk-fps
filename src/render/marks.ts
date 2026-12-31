import * as THREE from 'three'
import type { World } from '../sim/world'
import { lerp } from './rig'

const MOST = 40

/** Brackets around machines you are locked on to. Drawn over everything, so they show through walls. */
export class MarkView {
  readonly group = new THREE.Group()
  private readonly mesh: THREE.InstancedMesh
  private readonly dots: THREE.InstancedMesh
  private readonly o = new THREE.Object3D()
  private readonly tint = new THREE.Color()
  private readonly middle = new THREE.Vector3()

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
    const paint = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, fog: false, side: THREE.DoubleSide })
    this.mesh = new THREE.InstancedMesh(g, paint, MOST)
    this.dots = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateZ(Math.PI / 4), paint, MOST)
    for (const m of [this.mesh, this.dots]) { m.setColorAt(0, this.tint); m.frustumCulled = false; m.renderOrder = 10; m.count = 0; this.group.add(m) }
  }

  update(world: World, alpha: number, camera: THREE.Camera): void {
    const { marks } = world.rifle, o = this.o
    let n = 0, k = 0
    for (const m of marks) {
      const f = m.foe
      if (!f.alive || n >= MOST) continue
      const tall = 'kind' in f ? f.shape.height : 1.8
      o.position.set(lerp(f.px, f.x, alpha), lerp(f.py, f.y, alpha) + tall * 0.52, lerp(f.pz, f.z, alpha))
      o.quaternion.copy(camera.quaternion)
      const far = o.position.distanceTo(camera.position)
      const size = Math.max(tall * 0.62, far * 0.022)
      this.tint.set(m.open ? 0xffd23d : 0x8fd0ff)
      o.scale.setScalar(size); o.updateMatrix()
      this.mesh.setMatrixAt(n, o.matrix); this.mesh.setColorAt(n++, this.tint)
      if (!world.rifle.volleys) continue
      // One dot per missile, in a row above the brackets
      const dot = Math.max(0.07, far * 0.0065), middle = this.middle.copy(o.position)
      o.scale.setScalar(dot)
      for (let i = 0; i < m.n && k < MOST; i++) {
        o.position.set((i - (m.n - 1) / 2) * dot * 3.2, size + dot * 2.6, 0).applyQuaternion(camera.quaternion).add(middle); o.updateMatrix()
        this.dots.setMatrixAt(k, o.matrix); this.dots.setColorAt(k++, this.tint)
      }
    }
    this.mesh.count = n; this.dots.count = k
    for (const m of [this.mesh, this.dots]) if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true }
  }
}
