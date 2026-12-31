import * as THREE from 'three'

/** A jointed figure drawn many times: one draw call per body part, however many machines there are. */
export abstract class CrowdView {
  readonly group = new THREE.Group()
  protected readonly rig = new THREE.Object3D()
  private readonly parts: { mesh: THREE.InstancedMesh; joint: THREE.Object3D }[] = []
  /** Carries the soft shadow; flyers lower it to the floor. */
  protected readonly ground = new THREE.Object3D()
  private readonly blob: THREE.InstancedMesh

  constructor(private count: number, shadowSize: number) {
    this.ground.position.y = 0.03
    this.rig.add(this.ground)
    this.blob = this.add(new THREE.CircleGeometry(shadowSize, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1b2226, transparent: true, opacity: 0.3, depthWrite: false }), this.ground)
  }

  protected add(g: THREE.BufferGeometry, m: THREE.Material, joint: THREE.Object3D): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(g, m, this.count)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false
    this.group.add(mesh); this.parts.push({ mesh, joint })
    return mesh
  }
  protected place(n: number): void {
    this.rig.updateMatrixWorld(true)
    for (const p of this.parts) p.mesh.setMatrixAt(n, p.joint.matrixWorld)
  }
  protected finish(n: number): void {
    for (const p of this.parts) {
      p.mesh.count = n; p.mesh.instanceMatrix.needsUpdate = true
      if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true
    }
  }
  setShadows(live: boolean): void {
    for (const p of this.parts) p.mesh.castShadow = live && p.mesh !== this.blob
    this.blob.visible = !live
  }
  dispose(): void { for (const { mesh } of this.parts) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose() } }
}

export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k
export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0, tilt = 0): THREE.BufferGeometry =>
  new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z)
/** Gives a whole geometry one colour, for materials with vertex colours. */
export const painted = (g: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
  const c = new THREE.Color(color), plain = g.index ? g.toNonIndexed() : g
  plain.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: plain.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
  return plain
}
/** Shared by every machine: how much they glow on their own, so dark limbs do not vanish in a dark room. */
const glow = { glowBy: { value: 0 }, rimLight: { value: new THREE.Color(0) } }
export function setGlow(by: number, rim: number, color: number): void { glow.glowBy.value = by; glow.rimLight.value.set(color).multiplyScalar(rim) }
export const flat = (color = 0xffffff): THREE.Material => {
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, glow)
    s.fragmentShader = 'uniform float glowBy; uniform vec3 rimLight;\n' + s.fragmentShader.replace('#include <opaque_fragment>',
      `float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      outgoingLight += diffuseColor.rgb * glowBy + rimLight * (0.06 + edge * edge * 0.5);
      #include <opaque_fragment>`)
  }
  return m
}
/** Shared colour language: pale head is the weak point, glowing head means an attack is coming. */
export const HEAD = new THREE.Color(0xfff3d6), HOT = new THREE.Color(5, 3.6, 0.7), WHITE = new THREE.Color(1, 1, 1)
