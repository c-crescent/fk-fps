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
/**
 * Per-machine numbers kept across frames. Keyed by `Machine.index`, which is a global id shared across all kinds
 * (Scrapper 0..13, Gunner 14..21, ...), never a per-kind array position: do not index a typed array of `count` with it.
 */
export class Slots {
  private readonly map = new Map<number, number>()
  constructor(private readonly initial = 0) {}
  get(i: number): number { return this.map.get(i) ?? this.initial }
  set(i: number, v: number): void { this.map.set(i, v) }
}
/** Frame-rate independent approach from a to b. */
export const damp = (a: number, b: number, rate: number, dt: number): number => a + (b - a) * (1 - Math.exp(-rate * dt))
/** A damped spring for viewmodel motion: follows a target with weight and overshoot. */
export class Spring {
  x = 0; v = 0
  constructor(x = 0) { this.x = x }
  step(target: number, dt: number, stiffness = 150, damping = 16): number {
    const n = Math.max(1, Math.min(12, Math.ceil(dt / 0.005))), h = dt / n
    for (let i = 0; i < n; i++) { const a = -stiffness * (this.x - target) - damping * this.v; this.v += a * h; this.x += this.v * h }
    return this.x
  }
  kick(v: number): void { this.v += v }
}
export const easeOut = (k: number): number => 1 - (1 - k) ** 2
/** Overshooting ease for spawns and impacts: 0 at 0, 1 at 1. */
export const back = (k: number): number => { const c = 1.70158, x = Math.min(1, Math.max(0, k)) - 1; return 1 + (c + 1) * x * x * x + c * x * x }
/** Shared hit flash plus the Finisher pulse, so a ripe machine reads in every crowd. */
export function hitTint(into: THREE.Color, base: THREE.Color, flash: number, ripe = false, clock = 0): THREE.Color {
  into.copy(base).lerp(WHITE, Math.min(1, flash * 0.7))
  if (ripe) into.lerp(WHITE, 0.22 + 0.18 * Math.sin(clock * 9))
  return into
}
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
/** Shared colour language: pale parts are weak points and stay pale; charge glow goes on separate parts (lamps, bands, coils, barrels). */
export const HEAD = new THREE.Color(0xfff3d6), HOT = new THREE.Color(5, 3.6, 0.7), WHITE = new THREE.Color(1, 1, 1)
