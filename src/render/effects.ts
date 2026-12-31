import * as THREE from 'three'
import { Batch } from './pool'

const SPARKS = 900, TRACERS = 64, MARKS = 96

/** Sparks, tracers and bullet marks. Everything is allocated once and reused. */
export class Effects {
  scale = 1
  private readonly sparks = new Batch(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial(), SPARKS)
  private readonly marks: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly tracers: THREE.InstancedMesh
  private readonly p = new Float32Array(SPARKS * 9)     // position, velocity, life, full life, size
  private live = 0
  private nextMark = 0
  private readonly tracerLife = new Float32Array(TRACERS)
  private nextTracer = 0
  /** Color and fade speed of each tracer. */
  private readonly tracerLook = new Float32Array(TRACERS * 4)
  private readonly o = new THREE.Object3D()
  private readonly look = new THREE.Vector3()
  private readonly start = new THREE.Vector3()
  private readonly tint = new THREE.Color()

  constructor(scene: THREE.Scene) {
    this.marks = new THREE.InstancedMesh(new THREE.CircleGeometry(0.055, 7),
      new THREE.MeshBasicMaterial({ color: 0x24272a, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MARKS)
    const line = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5)
    this.tracers = new THREE.InstancedMesh(line,
      new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), TRACERS)
    this.tracers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(TRACERS * 3), 3)
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
    for (const mesh of [this.marks, this.tracers]) {
      mesh.frustumCulled = false
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, hidden)
    }
    scene.add(this.sparks.mesh, this.marks, this.tracers)
  }

  /** The colour of bullet marks: they have to show on the room's walls. */
  setMark(color: number): void { this.marks.material.color.set(color) }

  burst(x: number, y: number, z: number, nx: number, ny: number, nz: number, count: number, speed: number, size: number, color: number): void {
    this.tint.set(color)
    for (let n = Math.ceil(count * this.scale); n > 0; n--) {
      const i = this.live < SPARKS ? this.live++ : Math.floor(Math.random() * SPARKS), o = i * 9, p = this.p
      const k = speed * (0.3 + Math.random() * 0.9)
      p[o] = x; p[o + 1] = y; p[o + 2] = z
      p[o + 3] = (nx + (Math.random() - 0.5) * 1.8) * k
      p[o + 4] = (ny + (Math.random() - 0.3) * 1.8) * k
      p[o + 5] = (nz + (Math.random() - 0.5) * 1.8) * k
      p[o + 6] = p[o + 7] = 0.25 + Math.random() * 0.45
      p[o + 8] = size * (0.5 + Math.random())
      const shade = 0.75 + Math.random() * 0.4
      this.sparks.color(i, this.tint.r * shade, this.tint.g * shade, this.tint.b * shade)
    }
  }

  /** Bullet marks belong to the walls of the room they were made in. */
  clearMarks(): void {
    const none = new THREE.Matrix4().makeScale(0, 0, 0)
    for (let i = 0; i < MARKS; i++) this.marks.setMatrixAt(i, none)
    this.marks.instanceMatrix.needsUpdate = true
  }

  mark(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    const o = this.o
    o.position.set(x + nx * 0.004, y + ny * 0.004, z + nz * 0.004)
    o.lookAt(this.look.set(x + nx, y + ny, z + nz))
    o.scale.setScalar(0.8 + Math.random() * 0.5); o.updateMatrix()
    this.marks.setMatrixAt(this.nextMark, o.matrix)
    this.marks.instanceMatrix.needsUpdate = true
    this.nextMark = (this.nextMark + 1) % MARKS
  }

  tracer(from: THREE.Vector3, x: number, y: number, z: number, width = 0.022, color = 0xff8c40, fade = 14): void {
    const o = this.o, i = this.nextTracer
    o.position.copy(from); o.lookAt(this.look.set(x, y, z))
    o.scale.set(width, width, from.distanceTo(this.look)); o.updateMatrix()
    this.tracers.setMatrixAt(i, o.matrix)
    this.tracers.instanceMatrix.needsUpdate = true
    this.tracerLife[i] = 1
    this.tint.set(color).convertLinearToSRGB()
    this.tracerLook.set([this.tint.r, this.tint.g, this.tint.b, fade], i * 4)
    this.nextTracer = (i + 1) % TRACERS
  }

  /** Eight thin streaks in a circle around a line, from `near` to `far` metres along it. */
  sheath(from: THREE.Vector3, dx: number, dy: number, dz: number, near: number, far: number, radius: number, color: number): void {
    // Two directions square to the line
    const flat = Math.hypot(dx, dz), sx = flat > 0.01 ? -dz / flat : 1, sz = flat > 0.01 ? dx / flat : 0
    const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * Math.PI) / 4, c = Math.cos(a) * radius, s = Math.sin(a) * radius
      const x = from.x + sx * c + ux * s, y = from.y + uy * s, z = from.z + sz * c + uz * s
      this.tracer(this.start.set(x + dx * near, y + dy * near, z + dz * near), x + dx * far, y + dy * far, z + dz * far, 0.014, color, 5)
    }
  }

  update(dt: number): void {
    const p = this.p, c = this.sparks.c, drag = Math.exp(-1.6 * dt)
    for (let i = 0; i < this.live; i++) {
      const o = i * 9
      p[o + 6]! -= dt
      if (p[o + 6]! <= 0) {
        const last = --this.live
        if (last !== i) { p.copyWithin(o, last * 9, last * 9 + 9); c.copyWithin(i * 3, last * 3, last * 3 + 3); i-- }
        continue
      }
      p[o + 4] = p[o + 4]! * drag - 15 * dt; p[o + 3]! *= drag; p[o + 5]! *= drag
      p[o]! += p[o + 3]! * dt; p[o + 1]! += p[o + 4]! * dt; p[o + 2]! += p[o + 5]! * dt
      this.sparks.put(i, p[o]!, p[o + 1]!, p[o + 2]!, p[o + 8]! * (p[o + 6]! / p[o + 7]!))
    }
    this.sparks.flush(this.live)
    const col = this.tracers.instanceColor!
    for (let i = 0; i < TRACERS; i++) {
      const life = this.tracerLife[i]!
      if (life <= 0) continue
      const next = Math.max(0, life - dt * this.tracerLook[i * 4 + 3]!)
      this.tracerLife[i] = next
      col.setXYZ(i, next * this.tracerLook[i * 4]!, next * this.tracerLook[i * 4 + 1]!, next * this.tracerLook[i * 4 + 2]!)
      col.needsUpdate = true
    }
  }
}
