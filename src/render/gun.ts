import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tuning } from '../content/tuning'

/** One gun in one hand, with its own recoil and muzzle flash. */
interface Hand { group: THREE.Group; flash: THREE.Mesh; kick: number; kickV: number; flashTime: number; dip: number }
/** What the Reaver holds besides the first shotgun: a shield, one or two swords instead of it, or a second shotgun. */
export interface LeftHand {
  shield?: { up: boolean; here: boolean; health: number }
  /** `wound`: how far the cut is wound up, 0 to 1. `since`: seconds since it landed. */
  sword?: { out: boolean; two: boolean; wound: number; since: number; dashing: boolean }
  /** The second shotgun's reload, like the first one's. */
  twin?: { reload: number }
  /** Reloading throws the gun away: it is not in the hand until the new one comes up. */
  tossed: boolean
}

/** The gun in your hands: Vector's rifle, or one or two revolvers. Drawn in its own pass so it never pokes into walls. */
export class GunView {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.01, 5)
  private readonly right: Hand; private readonly left: Hand
  private readonly rifle: THREE.Mesh
  /** Each revolver's frame and its cylinder, which turns with every shot. */
  private readonly revolvers: { frame: THREE.Group; drum: THREE.Mesh; turn: number }[]
  /** Reaver's shotgun, and its pump, which slides after every shot. */
  private readonly shotgun = new THREE.Group(); private readonly pump: THREE.Mesh
  private pumped = 9; private wantShotgun = false
  private readonly twin: THREE.Group
  private readonly shield = new THREE.Group(); private readonly shieldFace: THREE.MeshBasicMaterial; private raised = 0; private jolt = 0
  /** Right and left sword, each with the streak its cut leaves; and how far they have replaced the shotgun, 0 to 1. */
  private readonly swords: { blade: THREE.Group; streak: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[]
  private drawn = 0; private back = 0; private blow = 0
  /** The Sniper's longer barrel and scope. */
  private readonly long: THREE.Mesh
  /** How far the guns are raised to the eyes, 0 to 1. */
  aim = 0
  /** How far the second gun is raised, 0 to 1. */
  private both = 0; private wantBoth = false; private wantTwin = false; private revolver = false
  private swayX = 0; private swayY = 0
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
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true })
    this.rifle = new THREE.Mesh(body, paint)
    const star = mergeGeometries([0, 1, 2].map((i) => new THREE.PlaneGeometry(0.3, 0.05).rotateZ((i * Math.PI) / 3)))!
    const glow = new THREE.MeshBasicMaterial({ color: 0xffc58a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    const hand = (): Hand => {
      const group = new THREE.Group(), flash = new THREE.Mesh(star, glow)
      flash.visible = false; group.add(flash); this.scene.add(group)
      return { group, flash, kick: 0, kickV: 0, flashTime: 0, dip: 0 }
    }
    this.right = hand(); this.left = hand()
    this.right.group.add(this.rifle)
    const frame = mergeGeometries([
      part(0.036, 0.042, 0.3, 0, 0.022, -0.25, 0x3a3f44),      // barrel
      part(0.022, 0.026, 0.24, 0, -0.012, -0.22, 0x202326),    // rod under it
      part(0.04, 0.05, 0.03, 0, 0.022, -0.4, 0x202326),        // muzzle
      part(0.044, 0.018, 0.2, 0, 0.056, -0.05, 0x2b2f33),      // top strap
      part(0.01, 0.03, 0.03, 0, 0.055, -0.375, 0xff4a1c),      // front sight
      part(0.044, 0.1, 0.05, 0, 0.012, 0.04, 0xe8e9e7),        // back plate
      part(0.04, 0.03, 0.15, 0, -0.045, -0.03, 0xe8e9e7),      // lower frame
      part(0.014, 0.03, 0.02, 0, 0.068, 0.07, 0x202326, -0.5),  // hammer
      part(0.012, 0.012, 0.07, 0, -0.085, -0.02, 0x2b2f33),    // trigger guard
      part(0.044, 0.16, 0.062, 0, -0.105, 0.085, 0xff4a1c, -0.42),  // grip
    ])!
    const drum = new THREE.CylinderGeometry(0.047, 0.047, 0.1, 6).rotateX(Math.PI / 2), steel = new THREE.Color(0x8a9096)
    drum.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: drum.getAttribute('position').count }, () => [steel.r, steel.g, steel.b]).flat(), 3))
    const faceted = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    this.revolvers = [this.right, this.left].map((h) => {
      const g = new THREE.Group(), d = new THREE.Mesh(drum, faceted)
      d.position.set(0, 0.012, -0.04); g.add(new THREE.Mesh(frame, paint), d); g.visible = false; g.scale.setScalar(0.88); h.group.add(g)
      return { frame: g, drum: d, turn: 0 }
    })
    const tube = (r: number, d: number, z: number, color: number) => {
      const g = new THREE.CylinderGeometry(r, r, d, 12).rotateX(Math.PI / 2).translate(0, 0.108, z), c = new THREE.Color(color)
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3))
      return g
    }
    this.long = new THREE.Mesh(mergeGeometries([
      part(0.03, 0.036, 0.26, 0, 0.022, -0.52, 0x3a3f44), part(0.044, 0.054, 0.05, 0, 0.022, -0.66, 0x202326),
      part(0.016, 0.03, 0.022, 0, 0.076, -0.12, 0x2b2f33), part(0.016, 0.03, 0.022, 0, 0.076, 0, 0x2b2f33),
      tube(0.02, 0.2, -0.06, 0x202326), tube(0.029, 0.05, -0.18, 0x202326), tube(0.026, 0.04, 0.05, 0x202326), tube(0.0295, 0.012, -0.17, 0xff4a1c),
    ])!, paint)
    this.long.visible = false; this.revolvers[0]!.frame.add(this.long)
    this.shotgun.add(new THREE.Mesh(mergeGeometries([
      part(0.074, 0.09, 0.26, 0, 0, 0.02, 0xe8e9e7), part(0.036, 0.04, 0.5, -0.021, 0.024, -0.34, 0x3a3f44), part(0.036, 0.04, 0.5, 0.021, 0.024, -0.34, 0x3a3f44),
      part(0.086, 0.052, 0.04, 0, 0.024, -0.58, 0x202326), part(0.03, 0.03, 0.4, 0, -0.02, -0.29, 0x202326), part(0.078, 0.026, 0.12, 0, -0.01, 0.02, 0x9a1f4c),
      part(0.012, 0.022, 0.016, 0, 0.055, -0.56, 0xff4a1c), part(0.046, 0.13, 0.058, 0, -0.095, 0.12, 0x2b2f33, -0.35), part(0.052, 0.085, 0.22, 0, -0.03, 0.25, 0x3a3f44, 0.12),
    ])!, paint), this.pump = new THREE.Mesh(part(0.07, 0.058, 0.15, 0, -0.022, -0.32, 0x9a1f4c), paint))
    this.shotgun.visible = false; this.right.group.add(this.shotgun)
    this.twin = this.shotgun.clone(); this.twin.visible = false; this.left.group.add(this.twin)
    this.left.group.visible = false
    // Purple like everything of the Reaver's, and clear enough to see an attack coming behind it
    this.shieldFace = new THREE.MeshBasicMaterial({ color: 0x9a5cff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.017, 8, 40), new THREE.MeshLambertMaterial({ color: 0xe8e9e7 })), boss = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 24), new THREE.MeshLambertMaterial({ color: 0x7a3cff }))
    this.shield.add(new THREE.Mesh(new THREE.CircleGeometry(0.295, 40), this.shieldFace), rim, boss); this.shield.visible = false; this.scene.add(this.shield)
    const steelBlade = new THREE.Mesh(mergeGeometries([
      part(0.036, 0.036, 0.17, 0, 0, 0.02, 0x2b2f33), part(0.15, 0.03, 0.03, 0, 0, -0.08, 0x9a1f4c), part(0.044, 0.044, 0.03, 0, 0, 0.12, 0x9a1f4c),
      part(0.05, 0.012, 0.62, 0, 0, -0.4, 0xe8e9e7), part(0.012, 0.018, 0.6, 0, 0, -0.39, 0x9a5cff), part(0.028, 0.011, 0.07, 0, 0, -0.74, 0xe8e9e7),
    ])!, paint)
    // Fades out towards where the cut began
    const arc = new THREE.RingGeometry(0.62, 1.05, 32, 1, 0, 2.2).rotateX(-Math.PI / 2), n = arc.getAttribute('position').count
    arc.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => { const k = (i % 33) / 32; return [0.32, 0.1, 1, k] }).flat(), 4))
    this.swords = [0, 1].map(() => {
      const blade = new THREE.Group(), streak = new THREE.Mesh(arc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
      blade.add(steelBlade.clone()); blade.visible = streak.visible = false; this.scene.add(blade, streak)
      return { blade, streak }
    })
    const pod = new THREE.Mesh(mergeGeometries([
      part(0.1, 0.09, 0.16, 0, 0, 0, 0xe8e9e7), part(0.03, 0.03, 0.16, -0.022, 0.005, -0.15, 0x202326), part(0.03, 0.03, 0.16, 0.022, 0.005, -0.15, 0x202326),
      part(0.104, 0.02, 0.1, 0, 0.02, 0.01, 0xff4a1c), part(0.03, 0.9, 0.03, 0, -0.49, 0.03, 0x3a3f44)])!, paint)
    this.turret.add(pod); this.turret.visible = false; this.scene.add(this.turret)
    const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-1, 2, 1.5)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f94, 1.6), sun)
  }

  fire(t: Tuning, power = 1, left = false): void {
    const h = left ? this.left : this.right
    h.kickV += 9 * t.gunKick * power; h.flashTime = 0.035; h.flash.rotation.z = Math.random() * 3
    this.pumped = 0
    this.revolvers[left ? 1 : 0]!.turn += Math.PI / 3
  }
  /** Shows the shotgun instead of the rifle. */
  shells(on: boolean): void { if (on !== this.wantShotgun) { this.wantShotgun = this.shotgun.visible = on; this.rifle.visible = !on && !this.revolver } }
  /** Which gun to show, and whether there is one in each hand. */
  hold(revolver: boolean, both: boolean, long = false): void {
    this.wantBoth = both; this.long.visible = long
    if (revolver === this.revolver) return
    this.revolver = revolver; this.rifle.visible = !revolver && !this.wantShotgun; this.both = 0
    for (const r of this.revolvers) r.frame.visible = revolver
  }

  /** A hit on the shield. */
  bump(): void { this.jolt = 1 }
  /** Moves everything but the guns. Call once per frame for the Reaver, with null when there is nothing. */
  private leftHand(dt: number, a: LeftHand | null, x: number, y: number): void {
    const ease = (k: number) => 1 - Math.exp(-k * dt)
    this.jolt *= Math.exp(-14 * dt)
    const s = a?.shield
    this.shield.visible = !!s?.here; this.twin.visible = !!a?.twin
    if (s) {
      this.raised += ((s.up ? 1 : 0) - this.raised) * ease(26)
      const r = this.raised
      this.shield.position.set(-0.36 + 0.2 * r + x, -0.36 + 0.24 * r + y, -0.62 + this.jolt * 0.08)
      this.shield.rotation.set(-0.3 * (1 - r), 0.9 - 0.75 * r, 0)
      this.shieldFace.opacity = 0.08 + 0.16 * s.health + 0.25 * this.jolt
    }
    this.blades(dt, a?.sword, x, y)
  }
  /** Raised to the outside while winding up, then across the screen within 90 ms. Two swords cross. */
  private blades(dt: number, w: LeftHand['sword'], x: number, y: number): void {
    this.back += ((w && w.wound > 0 ? w.wound ** 0.6 : 0) - this.back) * (1 - Math.exp(-(w && w.since < 0.1 ? 60 : 30) * dt))
    this.swords.forEach(({ blade, streak }, i) => {
      blade.visible = !!w && this.drawn > 0.02 && (i === 0 || w.two); streak.visible = false
      if (!w || !blade.visible) return
      const m = i ? -1 : 1, t = w.dashing ? 0.07 : w.since, back = this.back, blow = i ? 0 : this.blow
      const k = t < 0.09 ? t / 0.09 : Math.max(0, 1 - (t - 0.09) / 0.3) ** 2, cut = (1 - Math.min(1, w.wound * 6)) * k * k * (3 - 2 * k)
      blade.position.set(m * (0.27 - 0.42 * cut + 0.02 * back) + x, -0.24 + 0.1 * cut + 0.2 * back + y - (1 - this.drawn) * 0.6, -0.45 - 0.12 * cut + 0.1 * back - blow * 0.2)
      blade.rotation.set(0.55 - 0.45 * cut + 0.6 * back, m * (-0.2 + 1.6 * cut - 0.3 * back), m * (-0.3 - 1.1 * cut - 0.35 * back))
      if (w.dashing || w.since > 0.2) return
      streak.visible = true
      const far = Math.min(1, w.since / 0.09)
      streak.position.set(0, -0.16 + (i ? 0.03 : 0), -0.12); streak.scale.set(m, 1, 1)
      streak.rotation.set(0.1, m * (-0.7 + 1.2 * far), m * (w.two ? 0.22 : 0.1)); streak.material.opacity = 0.75 * (1 - w.since / 0.2)
    })
  }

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
  update(dt: number, bobX: number, bobY: number, swingX: number, swingY: number, reload: number, fall: number, left: LeftHand | null = null): void {
    // Damped spring, in small fixed slices so the kick feels identical at 60 and 144 fps
    for (let left = Math.min(dt, 0.05); left > 0; left -= 0.004) {
      const h = Math.min(left, 0.004)
      for (const g of [this.right, this.left]) { g.kickV += (-520 * g.kick - 30 * g.kickV) * h; g.kick += g.kickV * h }
    }
    const ease = 1 - Math.exp(-13 * dt), clamp = (v: number) => Math.max(-0.05, Math.min(0.05, v))
    this.swayX += (clamp(swingX * 0.006) - this.swayX) * ease
    this.swayY += (clamp(swingY * 0.006) - this.swayY) * ease
    this.wantTwin = !!left?.twin
    for (const h of [this.right, this.left]) {
      const r = h === this.left && left?.twin ? left.twin.reload : reload, gone = !!left?.tossed && r > 0
      h.dip += ((gone ? (r < 0.75 ? 3 : 0) : r > 0 ? Math.sin(Math.min(1, r) * Math.PI) ** 0.5 : 0) - h.dip) * (1 - Math.exp(-(gone && r < 0.2 ? 60 : 20) * dt))
    }
    // Gun-butt strike: snaps across the screen within 60 ms, then eases home
    this.strikeTime += dt; this.pumped += dt
    this.pump.position.z = 0.1 * Math.max(0, Math.sin(Math.min(1, Math.max(0, (this.pumped - 0.12) / 0.26)) * Math.PI))
    const st = this.strikeTime, hit = st < 0.06 ? st / 0.06 : Math.max(0, 1 - (st - 0.06) / 0.26) ** 2
    this.blow = hit; this.drawn += ((left?.sword?.out ? 1 : 0) - this.drawn) * (1 - Math.exp(-18 * dt))
    this.both += ((this.wantBoth || this.wantTwin ? 1 : 0) - this.both) * (1 - Math.exp(-16 * dt))
    for (const h of [this.right, this.left]) {
      const m = h === this.right ? 1 : -1, g = h.group, blow = m > 0 ? hit : 0
      if (m < 0 && !(g.visible = (this.revolver || this.wantTwin) && this.both > 0.02)) continue
      if (m > 0) g.visible = this.drawn < 0.95
      const a = this.aim, still = 1 - 0.7 * a
      g.position.set(m * (0.2 - 0.095 * a) + this.swayX * still + bobX * 0.6 * m * still, -0.185 + 0.055 * a - this.swayY + bobY * 0.6 * still - h.dip * 0.16 + fall - (m < 0 ? (1 - this.both) * 0.4 : this.drawn * 0.5), -0.47 + h.kick * 0.16)
      // A revolver flips up more than it pushes back
      g.rotation.set(h.kick * (this.revolver ? 0.6 : 0.17) - Math.min(1, h.dip) * 0.55, m * 0.035 + this.swayX * 1.5, m * Math.min(1, h.dip) * 0.5 - this.swayX * 2)
      g.position.x -= blow * 0.2; g.position.y += blow * 0.07; g.position.z -= blow * 0.2
      g.rotation.y += blow * 1.15; g.rotation.z += blow * 0.5
      h.flash.position.set(0, this.revolver ? 0.02 : 0.008, this.long.visible ? -0.62 : this.revolver ? -0.41 : this.wantShotgun ? -0.64 : -0.55)
      h.flashTime -= dt; h.flash.visible = h.flashTime > 0
    }
    this.leftHand(dt, left, this.swayX + bobX * -0.6, -this.swayY + bobY * 0.6 + fall)
    for (const r of this.revolvers) r.drum.rotation.z += (r.turn - r.drum.rotation.z) * (1 - Math.exp(-30 * dt))
  }
}
