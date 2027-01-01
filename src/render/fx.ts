import * as THREE from 'three'

/**
 * A pooled set of small glowing/debris puffs, one instanced draw call. Each view that needs dust, steam, sparks or muzzle puffs owns one,
 * calls begin(), add()s what this frame needs and closes with end(). Kept apart from CrowdView's rig so it never joins a body.
 */
export class FxPool {
  readonly mesh: THREE.InstancedMesh
  private readonly o = new THREE.Object3D()
  private readonly color = new THREE.Color()
  private n = 0

  constructor(private readonly max: number, geometry: THREE.BufferGeometry, opacity = 0.8) {
    this.mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, fog: false }), max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.setColorAt(0, this.color.setRGB(1, 1, 1))
  }
  begin(): void { this.n = 0 }
  /** `stretch` stretches the puff along its local z (for streaks and spindles). */
  add(x: number, y: number, z: number, size: number, color: THREE.Color | number, rx = 0, ry = 0, rz = 0, stretch = 1): void {
    if (this.n >= this.max) return
    const o = this.o
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(size, size, size * stretch); o.updateMatrix()
    this.mesh.setMatrixAt(this.n, o.matrix)
    if (typeof color === 'number') this.color.set(color); else this.color.copy(color)
    this.mesh.setColorAt(this.n++, this.color)
  }
  end(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true }
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose() }
}

/** Cheap deterministic hash for staggered particle loops (no Math.random in the render loop). */
export const hash = (i: number, seed = 0): number => {
  const s = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
  return s - Math.floor(s)
}
