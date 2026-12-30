import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tuning } from '../content/tuning'

/** The rifle in your hands. Drawn in its own pass so it never pokes into walls. */
export class GunView {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.01, 5)
  private readonly gun = new THREE.Group()
  private readonly flash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private kick = 0; private kickV = 0
  private swayX = 0; private swayY = 0
  private flashTime = 0
  private dip = 0
  private strikeTime = 1
  /** The shoulder turret, folded away unless active. */
  private readonly turret = new THREE.Group()
  private out = 0; private turretKick = 0

  constructor() {
    const part = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, tilt = 0) => {
      const g = new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), c = new THREE.Color(color)
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [c.r, c.g, c.b]).flat(), 3))
      return g
    }
    const body = mergeGeometries([
      part(0.066, 0.085, 0.36, 0, 0, 0, 0xe8e9e7),           // shell
      part(0.05, 0.05, 0.26, 0, 0.005, -0.29, 0x3a3f44),     // barrel shroud
      part(0.026, 0.026, 0.12, 0, 0.008, -0.47, 0x202326),   // muzzle
      part(0.07, 0.022, 0.2, 0, 0.052, -0.02, 0x2b2f33),     // top rail
      part(0.012, 0.05, 0.014, 0, 0.05, -0.36, 0x2b2f33),    // front sight
      part(0.072, 0.03, 0.09, 0, -0.012, -0.09, 0xff4a1c),   // accent
      part(0.046, 0.17, 0.075, 0, -0.115, -0.05, 0x3a3f44, 0.18),  // magazine
      part(0.046, 0.13, 0.058, 0, -0.095, 0.12, 0x2b2f33, -0.35),  // grip
      part(0.05, 0.075, 0.2, 0, -0.012, 0.25, 0x3a3f44),     // stock
    ])!
    const mesh = new THREE.Mesh(body, new THREE.MeshLambertMaterial({ vertexColors: true }))
    const star = mergeGeometries([0, 1, 2].map((i) => new THREE.PlaneGeometry(0.3, 0.05).rotateZ((i * Math.PI) / 3)))!
    this.flash = new THREE.Mesh(star, new THREE.MeshBasicMaterial({
      color: 0xffc58a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    this.flash.position.set(0, 0.008, -0.55); this.flash.visible = false
    this.gun.add(mesh, this.flash)
    const pod = new THREE.Mesh(mergeGeometries([
      part(0.1, 0.09, 0.16, 0, 0, 0, 0xe8e9e7), part(0.03, 0.03, 0.16, -0.022, 0.005, -0.15, 0x202326), part(0.03, 0.03, 0.16, 0.022, 0.005, -0.15, 0x202326),
      part(0.104, 0.02, 0.1, 0, 0.02, 0.01, 0xff4a1c), part(0.03, 0.9, 0.03, 0, -0.49, 0.03, 0x3a3f44)])!, mesh.material)
    this.turret.add(pod); this.turret.visible = false; this.scene.add(this.turret)
    const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-1, 2, 1.5)
    this.scene.add(this.gun, new THREE.HemisphereLight(0xffffff, 0x8a8f94, 1.6), sun)
  }

  fire(t: Tuning, power = 1): void { this.kickV += 9 * t.gunKick * power; this.flashTime = 0.035; this.flash.rotation.z = Math.random() * 3 }

  turretFire(): void { this.turretKick = 1 }
  /** yaw and pitch: where the turret points, relative to your view. */
  updateTurret(dt: number, on: boolean, yaw: number, pitch: number): void {
    this.out += ((on ? 1 : 0) - this.out) * (1 - Math.exp(-14 * dt)); this.turretKick *= Math.exp(-22 * dt)
    const t = this.turret
    t.visible = this.out > 0.02
    if (!t.visible) return
    const side = Math.max(-1.3, Math.min(1.3, yaw)), e = 1 - Math.exp(-18 * dt)
    t.position.set(-0.46, 0.08 - (1 - this.out) * 0.6, -0.86 + this.turretKick * 0.03)
    t.rotation.order = 'YXZ'; t.rotation.y += (side - t.rotation.y) * e; t.rotation.x += (pitch - t.rotation.x) * e
  }

  strike(): void { this.strikeTime = 0 }

  /** reload: 0 when idle, otherwise progress 0..1. bob is the walk cycle; swing is how fast the view turns. */
  update(dt: number, bobX: number, bobY: number, swingX: number, swingY: number, reload: number, fall: number): void {
    // Damped spring, in small fixed slices so the kick feels identical at 60 and 144 fps
    for (let left = Math.min(dt, 0.05); left > 0; left -= 0.004) {
      const h = Math.min(left, 0.004)
      this.kickV += (-520 * this.kick - 30 * this.kickV) * h
      this.kick += this.kickV * h
    }
    const ease = 1 - Math.exp(-13 * dt), clamp = (v: number) => Math.max(-0.05, Math.min(0.05, v))
    this.swayX += (clamp(swingX * 0.006) - this.swayX) * ease
    this.swayY += (clamp(swingY * 0.006) - this.swayY) * ease
    this.dip += ((reload > 0 ? Math.sin(Math.min(1, reload) * Math.PI) ** 0.5 : 0) - this.dip) * (1 - Math.exp(-20 * dt))
    // Gun-butt strike: snaps across the screen within 60 ms, then eases home
    this.strikeTime += dt
    const st = this.strikeTime, hit = st < 0.06 ? st / 0.06 : Math.max(0, 1 - (st - 0.06) / 0.26) ** 2
    const g = this.gun
    g.position.set(0.2 + this.swayX + bobX * 0.6, -0.185 - this.swayY + bobY * 0.6 - this.dip * 0.16 + fall, -0.47 + this.kick * 0.16)
    g.rotation.set(this.kick * 0.17 - this.dip * 0.55, 0.035 + this.swayX * 1.5, this.dip * 0.5 - this.swayX * 2)
    g.position.x -= hit * 0.2; g.position.y += hit * 0.07; g.position.z -= hit * 0.2
    g.rotation.y += hit * 1.15; g.rotation.z += hit * 0.5
    this.flashTime -= dt
    this.flash.visible = this.flashTime > 0
  }
}
