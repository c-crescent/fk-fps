import * as THREE from 'three'

/** Fixed-size batch of small objects drawn in one call. Position and scale only. */
export class Batch {
  readonly mesh: THREE.InstancedMesh
  readonly m: Float32Array
  readonly c: Float32Array
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, readonly size: number) {
    this.mesh = new THREE.InstancedMesh(geometry, material, size)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.m = this.mesh.instanceMatrix.array as Float32Array
    this.c = this.mesh.instanceColor.array as Float32Array
  }
  put(i: number, x: number, y: number, z: number, s: number): void {
    const m = this.m, o = i * 16
    m[o] = m[o + 5] = m[o + 10] = s
    m[o + 1] = m[o + 2] = m[o + 3] = m[o + 4] = m[o + 6] = m[o + 7] = m[o + 8] = m[o + 9] = m[o + 11] = 0
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1
  }
  color(i: number, r: number, g: number, b: number): void { const o = i * 3; this.c[o] = r; this.c[o + 1] = g; this.c[o + 2] = b }
  /** Uploads only the part in use. */
  flush(count: number): void {
    this.mesh.count = count
    if (!count) return
    const { instanceMatrix: im, instanceColor: ic } = this.mesh
    im.clearUpdateRanges(); im.addUpdateRange(0, count * 16); im.needsUpdate = true
    ic!.clearUpdateRanges(); ic!.addUpdateRange(0, count * 3); ic!.needsUpdate = true
  }
}
