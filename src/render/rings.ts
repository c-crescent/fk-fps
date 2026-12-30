import * as THREE from 'three'
import type { Shock } from '../sim/shocks'
import { SHOCK_HEIGHT } from '../sim/shocks'
import { SHOT_COLOR } from './gunners'
import { lerp } from './rig'

const SEGMENTS = 72, COUNT = 4

/** The Stomper's rings: a red ridge of constant width and height, however large the circle grows. */
export class RingView {
  readonly group = new THREE.Group()
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []
  private readonly sin = Float32Array.from({ length: SEGMENTS + 1 }, (_, i) => Math.sin((i / SEGMENTS) * Math.PI * 2))
  private readonly cos = Float32Array.from({ length: SEGMENTS + 1 }, (_, i) => Math.cos((i / SEGMENTS) * Math.PI * 2))

  constructor() {
    const index: number[] = [], colors: number[] = []
    const low = new THREE.Color(SHOT_COLOR), high = new THREE.Color(0xff8a78)
    for (let i = 0; i <= SEGMENTS; i++) {
      colors.push(low.r, low.g, low.b, high.r, high.g, high.b, low.r, low.g, low.b)
      if (i < SEGMENTS) for (let k = 0; k < 2; k++) { const a = i * 3 + k, b = a + 3; index.push(a, a + 1, b, b, a + 1, b + 1) }
    }
    for (let i = 0; i < COUNT; i++) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 9), 3).setUsage(THREE.DynamicDrawUsage))
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); g.setIndex(index)
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))
      m.frustumCulled = false; m.visible = false
      this.rings.push(m); this.group.add(m)
    }
  }

  update(shocks: readonly Shock[] | undefined, range: number, alpha: number): void {
    for (let i = 0; i < COUNT; i++) {
      const s = shocks?.[i], m = this.rings[i]!
      m.visible = !!s?.on
      if (!s?.on) continue
      const r = lerp(s.pr, s.r, alpha), fade = Math.min(1, (range - r) / 1.5 + 0.15)
      m.position.set(s.x, s.y + 0.02, s.z)
      const at = m.geometry.getAttribute('position') as THREE.BufferAttribute, a = at.array as Float32Array
      for (let k = 0, o = 0; k <= SEGMENTS; k++) {
        const sn = this.sin[k]!, cs = this.cos[k]!
        for (let j = 0; j < 3; j++) {
          const q = r + (j === 0 ? 0.3 : j === 1 ? 0.12 : -0.55)
          a[o++] = sn * q; a[o++] = j === 1 ? SHOCK_HEIGHT * fade * (0.85 + 0.15 * Math.sin(k * 1.9)) : 0; a[o++] = cs * q
        }
      }
      at.needsUpdate = true
    }
  }
}
