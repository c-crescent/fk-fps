import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { KitId } from '../content/kits'
import type { Tuning } from '../content/tuning'
import { Grips, type Gesture, type Gun } from './grips'
import { SwordView } from './swords'
import { TinkerHands } from './tinkers'
import { FxPool } from './fx'
import { Spring } from './rig'
import { ARMS } from '../content/reaver'
import { HAMMER } from '../content/tinker'

/** One gun in one hand, with its own recoil and muzzle flash. */
interface Hand { group: THREE.Group; flash: THREE.Mesh; kick: number; kickV: number; flashTime: number; dip: number }
/** What the Tinker holds, or what the Reaver holds besides the first shotgun: a shield, one or two swords instead of it, or a second shotgun. */
export interface LeftHand {
  shield?: { up: boolean; here: boolean; health: number; gone?: number; flying?: boolean }
  /** `lands`: seconds until the cut lands, out of `full`, or 0. `since`: seconds since it landed. */
  sword?: { out: boolean; two: boolean; lands: number; full: number; since: number; dashing: boolean }
  /** The second shotgun's reload, like the first one's. */
  twin?: { reload: number }
  /** The flamethrower instead of the rifle, how full its tank is, and the hammer. */
  tank?: { fuel: number; frost: boolean }
  hammer?: { out: boolean; lands: number; full: number; since: number }
  /** Reloading throws the gun away: it is not in the hand until the new one comes up. */
  tossed: boolean
}

type Six = [number, number, number, number, number, number]
const STILL: Six = [0, 0, 0, 0, 0, 0]

/** What the world layer tells the viewmodel about how the player is moving, so the weapon can follow. */
export interface ViewMotion {
  /** Lateral lean from strafing, -1.6 to 1.6. */
  strafe: number
  /** 0 to 1 while walking. */
  walking: number
  /** Camera roll from a Dodge Roll, radians. */
  roll: number
  /** 0 to 1 tuck for roll or dash. */
  tuck: number
  /** 0 to 1 right after a Blink. */
  blink: number
  /** 0 to 1 on death. */
  dead: number
}
const NO_MOTION: ViewMotion = { strafe: 0, walking: 0, roll: 0, tuck: 0, blink: 0, dead: 0 }
/** How much each weapon sways, bobs, leans and breathes. Heavier guns move less; one-handed guns more. */
const FEEL: Record<'rifle' | 'revolver' | 'shotgun' | 'flame', { sway: number; bob: number; lean: number; breath: number }> = {
  rifle: { sway: 1, bob: 1, lean: 1, breath: 1 },
  revolver: { sway: 1.35, bob: 1.2, lean: 1.3, breath: 1.45 },
  shotgun: { sway: 0.82, bob: 1.25, lean: 1.2, breath: 0.85 },
  flame: { sway: 0.9, bob: 0.9, lean: 0.9, breath: 1.1 },
}

/** The gun in your hands: Vector's rifle, or one or two revolvers. Drawn in its own pass so it never pokes into walls. */
export class GunView {
  private readonly grips: Grips
  /** Whose hands these are. */
  kit: KitId = 'vector'
  readonly scene = new THREE.Scene()
  /** Everything in the first-person scene hangs off this, so the whole viewmodel can breathe, lean and tuck as one. */
  private readonly root = new THREE.Group()
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.01, 5)
  private readonly right: Hand; private readonly left: Hand
  private readonly rifle: THREE.Mesh
  /** Each revolver's frame, cylinder that turns with every shot, and hammer that kicks and cocks. */
  private readonly revolvers: { frame: THREE.Group; drum: THREE.Mesh; hammer: THREE.Mesh; turn: number }[]
  /** Charges, smoke wisps and slide motion, in the gun scene's own space. */
  private readonly smoke: FxPool
  private readonly puffs: { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number }[] = []
  private readonly casings: { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; age: number; on: boolean }[] = []
  private readonly bolt: THREE.Mesh
  private readonly v = new THREE.Vector3()
  private kind: Gun = 'rifle'
  private triggerR = false; private triggerL = false
  private sinceR = 9; private sinceL = 9
  private clock = 0
  /** Reaver's shotgun, and its pump, which slides after every shot. */
  private readonly shotgun = new THREE.Group(); private readonly pump: THREE.Mesh
  private pumped = 9; private wantShotgun = false
  private readonly twin: THREE.Group
  private readonly shield = new THREE.Group(); private readonly shieldFace: THREE.MeshBasicMaterial; private raised = 0; private jolt = 0
  private readonly swords: SwordView
  private readonly tinker = new TinkerHands()
  /** How far the swords/hammer have replaced the gun, 0 to 1 (eased from drawT over 0.25 s, the sim's draw time), and a melee strike with the hilt. */
  private drawn = 0; private drawT = 0; private blow = 0
  /** Shield lifecycle timers (seconds or 0..1 remaining): thrown departure, reform, catch; break shards and cracks. */
  private shieldThrowT = 0; private shieldReform = 0; private shieldCatch = 0
  private shieldPrevHere = false; private shieldPrevFlying = false; private shieldBroken = false
  private readonly shards: { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; age: number; on: boolean }[] = []
  private readonly cracks: THREE.MeshBasicMaterial
  /** The left twin shotgun thrown away by Throwaway, tumbling out of view. */
  private readonly twinGhost: THREE.Group; private readonly twinGhostV = new THREE.Vector3(); private readonly twinGhostSpin = new THREE.Vector3(); private twinGhostAge = 9
  private readonly shieldAt = new THREE.Vector3()
  /** The Sniper's longer barrel and scope. */
  private readonly long: THREE.Mesh
  /** How far the guns are raised to the eyes, 0 to 1. */
  aim = 0
  /** How many rounds a reload would load now. */
  missing = 1
  /** How many the reload that is going on loads. */
  private rounds = 1; private reloaded = 0
  /** With a shield in the left hand, a reload drops the shotgun and takes a new one: since when in the reload, or -1, and how far the hand is down for it. */
  private dropAt = -1; private down = 0
  /** How far the second gun is raised, 0 to 1. */
  private both = 0; private wantBoth = false; private wantTwin = false; private revolver = false
  /** How far a reload by hand has moved and turned the gun, how far that reload is, and how far the cylinder is out. */
  private readonly move: Six = [0, 0, 0, 0, 0, 0]; private loaded = 0; private twirl = 0; private readonly wrist = new THREE.Object3D(); private readonly pivot = new THREE.Vector3(); private open = 0
  private swayX = 0; private swayY = 0
  private readonly swayXS = new Spring(); private readonly swayYS = new Spring()
  private readonly landS = new Spring()
  private readonly lagXS = new Spring(); private readonly lagYS = new Spring()
  private strikeTime = 1
  private hammerHold = 0; private hammerHoldFor = 0
  /** Missile Volley's launcher at your left shoulder, folded away unless it is in use. */
  private readonly launcher = new THREE.Group()
  private out = 0; private launcherKick = 0

  constructor() {
    this.scene.add(this.root)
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
      part(0.046, 0.13, 0.058, 0, -0.095, 0.12, 0x2b2f33, -0.35),  // grip
      part(0.05, 0.06, 0.03, 0, -0.004, 0.19, 0x3a3f44),     // end cap
    ])!
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true })
    this.rifle = new THREE.Mesh(body, paint)
    // Reciprocating bolt on the rifle, visible at the ejection port
    this.bolt = new THREE.Mesh(part(0.03, 0.03, 0.08, 0, 0, 0, 0x202326), paint)
    this.bolt.position.set(0.045, 0.03, 0.02); this.rifle.add(this.bolt)
    const star = mergeGeometries([0, 1, 2].map((i) => new THREE.PlaneGeometry(0.3, 0.05).rotateZ((i * Math.PI) / 3)))!
    const glow = new THREE.MeshBasicMaterial({ color: 0xffc58a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    const hand = (): Hand => {
      const group = new THREE.Group(), flash = new THREE.Mesh(star, glow)
      flash.visible = false; group.add(flash); this.root.add(group)
      return { group, flash, kick: 0, kickV: 0, flashTime: 0, dip: 0 }
    }
    this.right = hand(); this.left = hand()
    this.right.group.add(this.rifle, this.tinker.gun); this.root.add(this.tinker.hammer)
    this.grips = new Grips(this.root, this.right.group, part(0.046, 0.17, 0.075, 0, -0.115, -0.05, 0x3a3f44, 0.18), paint)
    const frame = mergeGeometries([
      part(0.036, 0.042, 0.3, 0, 0.022, -0.25, 0x3a3f44),      // barrel
      part(0.022, 0.026, 0.24, 0, -0.012, -0.22, 0x202326),    // rod under it
      part(0.04, 0.05, 0.03, 0, 0.022, -0.4, 0x202326),        // muzzle
      part(0.044, 0.018, 0.2, 0, 0.056, -0.05, 0x2b2f33),      // top strap
      part(0.01, 0.03, 0.03, 0, 0.055, -0.375, 0xff4a1c),      // front sight
      part(0.044, 0.1, 0.05, 0, 0.012, 0.04, 0xe8e9e7),        // back plate
      part(0.04, 0.03, 0.15, 0, -0.045, -0.03, 0xe8e9e7),      // lower frame
      part(0.012, 0.012, 0.07, 0, -0.085, -0.02, 0x2b2f33),    // trigger guard
      part(0.044, 0.16, 0.062, 0, -0.105, 0.085, 0xff4a1c, -0.42),  // grip
    ])!
    const drum = new THREE.CylinderGeometry(0.047, 0.047, 0.1, 6).rotateX(Math.PI / 2), steel = new THREE.Color(0x8a9096)
    drum.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: drum.getAttribute('position').count }, () => [steel.r, steel.g, steel.b]).flat(), 3))
    const faceted = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    const hammerGeo = part(0.014, 0.03, 0.02, 0, 0.012, 0.012, 0x202326)
    this.revolvers = [this.right, this.left].map((h) => {
      const g = new THREE.Group(), d = new THREE.Mesh(drum, faceted), hm = new THREE.Mesh(hammerGeo, paint)
      d.position.set(0, 0.012, -0.04); hm.position.set(0, 0.06, 0.07); hm.rotation.x = -0.5
      g.add(new THREE.Mesh(frame, paint), d, hm); g.visible = false; g.scale.setScalar(0.88); h.group.add(g)
      return { frame: g, drum: d, hammer: hm, turn: 0 }
    })
    // Smoke wisps and spent brass, in camera space
    this.smoke = new FxPool(48, new THREE.OctahedronGeometry(1, 0), 0.32); this.root.add(this.smoke.mesh)
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(part(0.014, 0.014, 0.05, 0, 0, 0, 0xd8a23a), paint)
      mesh.visible = false; this.root.add(mesh)
      this.casings.push({ mesh, v: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0, on: false })
    }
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
      part(0.012, 0.022, 0.016, 0, 0.055, -0.56, 0xff4a1c), part(0.046, 0.13, 0.058, 0, -0.095, 0.12, 0x2b2f33, -0.35), part(0.056, 0.064, 0.03, 0, -0.004, 0.16, 0x3a3f44),
    ])!, paint), this.pump = new THREE.Mesh(part(0.07, 0.058, 0.15, 0, -0.022, -0.32, 0x9a1f4c), paint))
    this.grips.carry(this.shotgun); this.shotgun.visible = false; this.right.group.add(this.shotgun)
    this.twin = this.shotgun.clone(); this.twin.visible = false; this.left.group.add(this.twin)
    this.twinGhost = this.twin.clone(); this.twinGhost.visible = false; this.root.add(this.twinGhost)
    this.left.group.visible = false
    // Purple like everything of the Reaver's, and clear enough to see an attack coming behind it
    this.shieldFace = new THREE.MeshBasicMaterial({ color: 0x9a5cff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.017, 8, 40), new THREE.MeshLambertMaterial({ color: 0xe8e9e7 })), boss = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 24), new THREE.MeshLambertMaterial({ color: 0x7a3cff }))
    this.shield.add(new THREE.Mesh(new THREE.CircleGeometry(0.295, 40), this.shieldFace), rim, boss); this.shield.visible = false; this.root.add(this.shield)
    // Cracks and shards for the shield's damage states and break
    this.cracks = new THREE.MeshBasicMaterial({ color: 0x2c1350, transparent: true, opacity: 0, depthWrite: false })
    for (const [x, y, z, w, h, a] of [[-0.07, 0.02, 0.012, 0.012, 0.24, 0.5], [0.08, -0.04, 0.012, 0.012, 0.2, -0.7], [0.01, 0.1, 0.012, 0.012, 0.17, 1.3]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.cracks); m.position.set(x, y, z); m.rotation.z = a; this.shield.add(m)
    }
    const shardGeo = new THREE.BufferGeometry()
    shardGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.045, 0.035, 0, 0.055, 0.02, 0, 0, -0.055, 0], 3))
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? 0x9a5cff : 0xe8e9e7, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }))
      m.visible = false; this.root.add(m); this.shards.push({ mesh: m, v: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0, on: false })
    }
    const steelBlade = new THREE.Mesh(mergeGeometries([
      part(0.036, 0.036, 0.17, 0, 0, 0.02, 0x2b2f33), part(0.15, 0.03, 0.03, 0, 0, -0.08, 0x9a1f4c), part(0.044, 0.044, 0.03, 0, 0, 0.12, 0x9a1f4c),
      part(0.05, 0.012, 0.62, 0, 0, -0.4, 0xe8e9e7), part(0.012, 0.018, 0.6, 0, 0, -0.39, 0x9a5cff), part(0.028, 0.011, 0.07, 0, 0, -0.74, 0xe8e9e7),
    ])!, paint)
    this.swords = new SwordView(this.root, steelBlade)
    // Six tubes in two rows
    this.launcher.add(new THREE.Mesh(mergeGeometries([
      part(0.17, 0.12, 0.2, 0, 0, 0, 0xe8e9e7), part(0.174, 0.02, 0.1, 0, 0, 0.02, 0xff4a1c),
      ...[-0.052, 0, 0.052].flatMap((x) => [-0.028, 0.028].map((y) => part(0.04, 0.04, 0.02, x, y, -0.1, 0x202326))),
      part(0.05, 0.9, 0.05, 0, -0.49, 0.04, 0x3a3f44)])!, paint)); this.launcher.scale.setScalar(0.6); this.launcher.visible = false; this.root.add(this.launcher)
    this.sun.position.set(-1, 2, 1.5)
    this.scene.add(this.sky, this.sun); this.light(1)
  }
  private readonly sun = new THREE.DirectionalLight(0xffffff); private readonly sky = new THREE.HemisphereLight(0xffffff, 0x8a8f94)
  /** How brightly the gun is lit; 1 in the light theme. */
  light(k: number): void { this.sun.intensity = 2.4 * k; this.sky.intensity = 1.6 * k }

  fire(t: Tuning, power = 1, left = false): void {
    const h = left ? this.left : this.right
    h.kickV += 9 * t.gunKick * power; h.flashTime = 0.035; h.flash.rotation.z = Math.random() * 3
    if (left) this.sinceL = 0; else this.sinceR = 0
    this.pumped = 0
    this.revolvers[left ? 1 : 0]!.turn += Math.PI / 3
    // Muzzle smoke and brass, by weapon. The revolver keeps its cases until the cylinder opens.
    const kind = this.kind, q = h.group.quaternion, p = h.group.position
    const my = kind === 'revolver' ? 0.022 : kind === 'shotgun' ? 0.024 : 0.008
    const mz = kind === 'revolver' ? -0.42 : kind === 'shotgun' ? -0.66 : -0.56
    const at = this.v.set(0, my, mz).applyQuaternion(q).add(p)
    if (kind !== 'flame') {
      const n = kind === 'shotgun' ? 3 : 2
      for (let i = 0; i < n; i++) this.puffs.push({
        x: at.x + (Math.random() - 0.5) * 0.02, y: at.y + 0.005, z: at.z + 0.02 + i * 0.02,
        vx: (Math.random() - 0.5) * 0.25 + (left ? -0.05 : 0.05), vy: 0.25 + Math.random() * 0.2, vz: 0.5 + Math.random() * 0.3,
        age: 0, life: 0.35 + Math.random() * 0.25, size: (kind === 'shotgun' ? 0.07 : 0.045) * (0.8 + Math.random() * 0.4),
      })
    }
    if (kind === 'rifle' || kind === 'shotgun') {
      const c = this.casings.find((c) => !c.on)
      if (c) {
        const side = left ? -1 : 1
        c.mesh.position.copy(this.v.set(0.04 * side, 0.035, kind === 'shotgun' ? -0.02 : 0.0).applyQuaternion(q).add(p))
        c.v.set(side * (1.1 + Math.random() * 0.6), 1.2 + Math.random() * 0.6, 0.45 + Math.random() * 0.4)
        c.spin.set(14 + Math.random() * 8, 6 + Math.random() * 6, 10 + Math.random() * 8)
        c.age = 0; c.on = c.mesh.visible = true
        c.mesh.quaternion.copy(q)
      }
    }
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
  /** A sword cut landed on something; `power` is how many were struck. */
  swordHit(power: number): void { this.swords.hit(power) }
  /** The hammer landed on something: freeze the blow for a beat. */
  hammerHit(): void { this.hammerHoldFor = 0.06 }
  /** Moves everything but the guns. Call once per frame for the Reaver, with null when there is nothing. */
  private leftHand(dt: number, a: LeftHand | null, x: number, y: number): void {
    const ease = (k: number) => 1 - Math.exp(-k * dt)
    this.jolt *= Math.exp(-14 * dt)
    const s = a?.shield, here = !!s?.here, flying = !!s?.flying
    this.twin.visible = !!a?.twin
    // Shield transitions: thrown from the hand, broken into shards, re-formed, or caught on its way back
    this.shieldThrowT = Math.max(0, this.shieldThrowT - dt)
    this.shieldReform = Math.max(0, this.shieldReform - dt / 0.36)
    this.shieldCatch = Math.max(0, this.shieldCatch - dt / 0.3)
    if (s) {
      if (here && !this.shieldPrevHere) {
        if (this.shieldBroken) { this.shieldReform = 1; this.shieldBroken = false }
        else if (this.shieldPrevFlying) this.shieldCatch = 1
      }
      if (flying && !this.shieldPrevFlying) { this.shieldThrowT = 0.16; this.shieldAt.copy(this.shield.position) }
      if (!here && !flying && this.shieldPrevHere && (s.gone ?? 0) > 0) {
        this.shieldBroken = true
        // Break the shield where it was held: purple and steel shards out toward the camera and down
        const at = this.shieldAt.copy(this.shield.position)
        for (const sh of this.shards) {
          if (sh.on) continue
          sh.mesh.position.copy(at); sh.mesh.quaternion.copy(this.shield.quaternion)
          sh.v.set((Math.random() - 0.5) * 1.6, (Math.random() - 0.2) * 1.3, 0.4 + Math.random() * 1.4)
          sh.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
          sh.age = 0; sh.on = sh.mesh.visible = true
          break
        }
      }
      this.shieldPrevHere = here; this.shieldPrevFlying = flying
    } else { this.shieldPrevHere = false; this.shieldPrevFlying = false; this.shieldBroken = false }
    const showThrown = flying && this.shieldThrowT > 0
    this.shield.visible = !!s && (here || showThrown)
    if (s && here) {
      this.raised += ((s.up ? 1 : 0) - this.raised) * ease(26)
      // While catching, the shield comes in from ahead at chest height and drops to rest as the hand catches it
      const r = Math.max(this.raised, this.shieldCatch * 0.85)
      const reform = this.shieldReform, catchK = this.shieldCatch
      this.shield.position.set(-0.36 + 0.2 * r + x - catchK * 0.12 + reform * 0.04, -0.36 + 0.24 * r + y + this.jolt * 0.035, -0.62 + this.jolt * 0.08 - catchK * 0.5)
      this.shield.rotation.set(-0.3 * (1 - r) + this.jolt * 0.16, 0.9 - 0.75 * r + catchK * 1.1, this.jolt * 0.1 + (1 - this.shieldReform) * 0.2 * reform)
      const sc = 1 + 0.16 * reform + 0.04 * Math.sin(Math.PI * (1 - reform)) - 0.12 * catchK
      this.shield.scale.setScalar(sc)
      this.shieldFace.opacity = 0.08 + 0.16 * s.health + 0.25 * this.jolt + 0.5 * reform + 0.25 * catchK
      this.cracks.opacity = s.health < 0.7 ? Math.min(0.85, (0.7 - s.health) * 1.7) : 0
    } else if (s && showThrown) {
      // A quick departing disc from the hand while the world disc takes over
      const k = 1 - this.shieldThrowT / 0.16
      this.shield.scale.setScalar(1 - 0.12 * k)
      this.shield.position.set(-0.16 + k * 0.05 + x, -0.12 - k * 0.12 + y, -0.62 - k * 0.75)
      this.shield.rotation.set(-0.12 * k, 0.15 + k * 4.2, 0)
      this.shieldFace.opacity = 0.3 * (1 - k)
      this.cracks.opacity = 0
    }
    const tank = a?.tank
    if (this.tinker.gun.visible !== !!tank) { this.tinker.gun.visible = !!tank; this.rifle.visible = !tank && !this.revolver && !this.wantShotgun }
    if (tank) this.tinker.show(tank.fuel, tank.frost, this.clock, this.triggerR && this.tinker.gun.visible)
    // Extras rise out of the gun's lowered half of the swap
    const itemShow = Math.max(0, Math.min(1, (this.drawn - 0.35) / 0.65))
    this.tinker.swing(a?.hammer, itemShow, this.blow, x, y, this.clock, this.hammerHold)
    this.swords.update(dt, a?.sword, itemShow, this.blow, x, y)
  }

  launcherFire(): void {
    this.launcherKick = 1
    // Exhaust puffs from the tube mouths at the left shoulder
    for (let i = 0; i < 3; i++) this.puffs.push({
      x: -0.52 + (Math.random() - 0.5) * 0.12, y: -0.1 + Math.random() * 0.06, z: -0.95 + Math.random() * 0.1,
      vx: (Math.random() - 0.5) * 0.3, vy: 0.35 + Math.random() * 0.2, vz: 0.9 + Math.random() * 0.5 + i * 0.15,
      age: 0, life: 0.4 + Math.random() * 0.2, size: 0.07 + Math.random() * 0.03,
    })
  }
  updateLauncher(dt: number, on: boolean): void {
    this.out += ((on ? 1 : 0) - this.out) * (1 - Math.exp(-14 * dt)); this.launcherKick *= Math.exp(-16 * dt)
    const l = this.launcher
    l.visible = this.out > 0.02
    l.position.set(-0.52, -0.16 - (1 - this.out) * 0.4, -0.86 + this.launcherKick * 0.05); l.rotation.set(0.08 + this.launcherKick * 0.08, -0.12, 0)
  }

  strike(): void { this.strikeTime = 0 }
  /** A throw or a sign with the left hand. `item` is what it throws: the turret, or a grenade of this colour. */
  sign(gesture: Gesture, item?: 'turret' | number): void { this.grips.sign(gesture, item) }
  /** What the hand is throwing has already arrived. */
  spent(): void { this.grips.spent() }
  /** One of two shotguns is thrown away. */
  toss(left: boolean): void {
    if (left) {
      this.grips.sign('fling')
      // The left twin shotgun leaves the hand, tumbling away
      this.twinGhost.position.copy(this.left.group.position); this.twinGhost.quaternion.copy(this.left.group.quaternion)
      this.twinGhostV.set(-0.5, 1.5, -2.4); this.twinGhostSpin.set(5, 1.5, 7); this.twinGhostAge = 0
      this.twinGhost.visible = true
    } else this.grips.toss()
  }

  /** reload: 0 when idle, otherwise progress 0..1. bob is the walk cycle; swing is how fast the view turns. */
  update(dt: number, bobX: number, bobY: number, swingX: number, swingY: number, reload: number, fall: number, left: LeftHand | null = null, trigger = false, triggerSecond = false, motion: ViewMotion = NO_MOTION): void {
    this.clock += dt; this.sinceR += dt; this.sinceL += dt; this.triggerR = trigger; this.triggerL = triggerSecond
    // Damped spring, in small fixed slices so the kick feels identical at 60 and 144 fps
    for (let left = Math.min(dt, 0.05); left > 0; left -= 0.004) {
      const h = Math.min(left, 0.004)
      for (const g of [this.right, this.left]) { g.kickV += (-520 * g.kick - 30 * g.kickV) * h; g.kick += g.kickV * h }
    }
    const clamp = (v: number) => Math.max(-0.05, Math.min(0.05, v))
    // A damped spring gives the look sway weight and a touch of overshoot
    this.swayX = this.swayXS.step(clamp(swingX * 0.006), dt, 170, 17)
    this.swayY = this.swayYS.step(clamp(swingY * 0.006), dt, 170, 17)
    // Landing dips the weapon, springs back and overshoots a little
    const land = this.landS.step(fall, dt, 165, 15)
    // The left hand follows steps and shots a little behind the gun
    const lagX = this.lagXS.step(bobX * 0.5, dt, 70, 9), lagY = this.lagYS.step(bobY * 0.5, dt, 70, 9)
    this.wantTwin = !!left?.twin
    if (reload <= 0 || reload < this.reloaded) { this.dropAt = -1; this.reloaded = 0 }
    if (this.reloaded <= 0) this.rounds = this.missing
    this.reloaded = reload
    if (reload > 0 && this.dropAt < 0 && this.wantShotgun && left?.shield?.here && reload < 0.3) { this.dropAt = reload; this.grips.letGo(this.right.group) }
    const dropping = this.dropAt >= 0, away = dropping && reload < 0.49, ramp = (from: number, to: number) => { const u = Math.max(0, Math.min(1, (reload - from) / (to - from))); return u * u * (3 - 2 * u) }
    // The hand lets go, a beat, down out of view, and back up with the new gun
    this.down += ((dropping ? ramp(this.dropAt + 0.06, this.dropAt + 0.26) - ramp(0.5, 0.82) : 0) - this.down) * (1 - Math.exp(-50 * dt))
    this.shotgun.visible = this.wantShotgun && !away
    for (const h of [this.right, this.left]) {
      const r = h === this.left && left?.twin ? left.twin.reload : reload, gone = !!left?.tossed && r > 0, still = r <= 0 || (h === this.right && dropping)
      h.dip += ((gone ? (r < 0.75 ? 3 : 0) : !still ? Math.sin(Math.min(1, r) * Math.PI) ** 0.5 : 0) - h.dip) * (1 - Math.exp(-(gone && r < 0.2 ? 60 : 20) * dt))
    }
    // Gun-butt strike: snaps across the screen within 60 ms, then eases home
    this.strikeTime += dt; this.pumped += dt
    this.pump.position.z = 0.1 * Math.max(0, Math.sin(Math.min(1, Math.max(0, (this.pumped - 0.12) / 0.26)) * Math.PI))
    const st = this.strikeTime, hit = st < 0.06 ? st / 0.06 : Math.max(0, 1 - (st - 0.06) / 0.26) ** 2
    this.blow = hit
    // Draw or stow over the sim's 0.25 s, eased; the gun leaves first, the item comes up after it
    const wantDrawn = left?.sword?.out || left?.hammer?.out ? 1 : 0, drawStep = dt / (left?.tank ? HAMMER.draw : ARMS.draw), d0 = wantDrawn - this.drawT
    this.drawT += Math.sign(d0) * Math.min(Math.abs(d0), drawStep); this.drawT = Math.max(0, Math.min(1, this.drawT))
    this.drawn = this.drawT * this.drawT * (3 - 2 * this.drawT)
    this.both += ((this.wantBoth || this.wantTwin ? 1 : 0) - this.both) * (1 - Math.exp(-16 * dt))
    // With a hand free to reload, the gun stays up and turns its side to you; otherwise it dips out of sight
    const kind: Gun = this.revolver ? 'revolver' : this.wantShotgun ? 'shotgun' : left?.tank ? 'flame' : 'rifle'
    this.kind = kind
    // The whole viewmodel layer: idle breathing, strafe lean, roll/dash tuck, Blink and death
    {
      const feel = FEEL[kind], m = motion, br = this.clock
      this.root.position.set(
        Math.sin(br * 0.9 + 0.6) * 0.0018 * feel.breath + m.strafe * 0.012 * feel.lean,
        Math.sin(br * 1.3) * 0.0022 * feel.breath - m.tuck * 0.14 - m.dead * 0.35,
        m.tuck * 0.06 + m.blink * 0.02,
      )
      this.root.rotation.set(
        Math.sin(br * 1.2 + 1.1) * 0.004 * feel.breath + m.blink * 0.12 + m.tuck * 0.24 + m.dead * 0.45,
        Math.sin(br * 0.8 + 0.3) * 0.003 * feel.breath - m.strafe * 0.018 * feel.lean,
        -m.strafe * 0.032 * feel.lean + m.dead * 0.3,
      )
      this.camera.rotation.z = m.roll * 0.85
    }
    // Slide, hammers and firing chatter
    this.bolt.position.z = 0.02 + Math.min(0.065, Math.exp(-this.sinceR * 28) * 0.06)
    const cock = (since: number, on: boolean) => on ? (since < 0.045 ? 0 : Math.min(1, (since - 0.045) * 40)) : 0
    this.revolvers[0]!.hammer.rotation.x = -0.5 + cock(this.sinceR, this.triggerR) * 0.85
    this.revolvers[1]!.hammer.rotation.x = -0.5 + cock(this.sinceL, this.triggerL) * 0.85
    const chatter = kind === 'rifle' && this.triggerR && !this.revolver && !this.wantShotgun ? Math.sin(this.clock * 96) * 0.0026 : kind === 'flame' && this.triggerR ? Math.sin(this.clock * 71) * 0.0018 : 0
    const free = !this.wantBoth && !this.wantTwin && !left?.shield?.here && !dropping && this.drawn < 0.05, load = free ? reload : 0, { move, knock, open, pump, twirl } = Grips.work(kind, load, this.loaded, this.rounds)
    // Follows closely, so a reload that ends early does not cut
    this.move.forEach((v, i) => { this.move[i] = v + (move[i + 1]! - v) * (1 - Math.exp(-55 * dt)) }); this.open += (open - this.open) * (1 - Math.exp(-45 * dt))
    this.right.kickV += 9 * knock; if (load > 0.1 && this.loaded <= 0.1) this.revolvers[0]!.turn += 4 * Math.PI
    // A reload that ends in the middle of a twirl finishes it the shorter way
    if (load > 0) this.twirl = twirl; else { const whole = Math.round(this.twirl / (2 * Math.PI)) * 2 * Math.PI; this.twirl = whole + (this.twirl - whole) * Math.exp(-25 * dt) }
    this.loaded = load; this.pump.position.z += pump
    for (const h of [this.right, this.left]) {
      const m = h === this.right ? 1 : -1, g = h.group, blow = m > 0 ? hit : 0
      if (m < 0 && !(g.visible = (this.revolver || this.wantTwin) && this.both > 0.02 && !(left?.tossed && h.dip > 0.5))) continue
      if (m > 0) g.visible = this.drawn < 0.58
      const a = this.aim, still = 1 - 0.7 * a, tip = m > 0 && free ? h.dip : 0, [dx, dy, dz, rx, ry, rz] = m > 0 ? this.move : STILL
      const stow = m > 0 ? Math.min(1, this.drawn / 0.55) : 0, stowE = stow * stow * (3 - 2 * stow)
      g.position.set(m * (0.2 - 0.095 * a) + this.swayX * still * FEEL[kind].sway + bobX * 0.6 * m * still * FEEL[kind].bob - stowE * 0.1, (this.revolver ? -0.165 : -0.143) + 0.055 * a - this.swayY + bobY * 0.6 * still * FEEL[kind].bob - (h.dip - tip) * 0.16 + land - (m < 0 ? (1 - this.both) * 0.4 : stowE * 0.36), (this.revolver ? -0.58 : -0.66) + h.kick * 0.16 + stowE * 0.04)
      // A revolver flips up more than it pushes back
      g.rotation.set(h.kick * (this.revolver ? 0.6 : 0.17) - Math.min(1, h.dip - tip) * 0.55 + rx + land * 1.3 - stowE * 0.5, m * 0.035 + this.swayX * 1.5 * FEEL[kind].sway + ry - stowE * 0.35, m * Math.min(1, h.dip - tip) * 0.5 - this.swayX * 2 * FEEL[kind].sway + rz + stowE * 0.55)
      g.position.x += dx - blow * 0.2; g.position.y += dy; g.position.z += dz; g.position.y += blow * 0.07; g.position.z -= blow * 0.2
      if (m > 0) { g.position.y -= this.down * 0.58; g.rotation.x -= this.down * 0.5; g.rotation.z -= this.down * 0.35 }
      g.rotation.y += blow * 1.15; g.rotation.z += blow * 0.5
      if (m > 0 && chatter) { g.rotation.z += chatter * 1.4; g.position.y += chatter * 0.7 }
      if (m < 0 && kind === 'rifle' && this.triggerL) { g.rotation.z -= Math.sin(this.clock * 96 + 0.7) * 0.0026 * 1.4 }
      h.flash.position.set(0, this.revolver ? 0.02 : 0.008, this.long.visible ? -0.62 : this.revolver ? -0.41 : this.wantShotgun ? -0.64 : -0.55)
      h.flashTime -= dt; h.flash.visible = h.flashTime > 0
    }
    // Muzzle smoke rises and thins; spent brass tumbles out of view
    this.smoke.begin()
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!, k = p.age / p.life
      if (k >= 1) { this.puffs.splice(i, 1); continue }
      p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= Math.exp(-2.5 * dt); p.vy *= Math.exp(-2.5 * dt); p.vz *= Math.exp(-2.5 * dt)
      const s = p.size * (0.5 + 1.1 * k) * (k > 0.65 ? (1 - k) / 0.35 : 1)
      this.smoke.add(p.x, p.y, p.z, s, 0x9aa3a8, k * 2, k, 0)
    }
    this.smoke.end()
    for (const c of this.casings) {
      if (!c.on) continue
      c.age += dt; c.v.y -= 5.5 * dt
      c.mesh.position.addScaledVector(c.v, dt)
      c.mesh.rotateX(c.spin.x * dt); c.mesh.rotateY(c.spin.y * dt); c.mesh.rotateZ(c.spin.z * dt)
      if (c.age > 0.7 || c.mesh.position.y < -0.55) c.on = c.mesh.visible = false
    }
    // Shield shards fly apart and shrink; the tossed twin tumbles away
    for (const sh of this.shards) {
      if (!sh.on) continue
      sh.age += dt; sh.v.y -= 4.5 * dt
      sh.mesh.position.addScaledVector(sh.v, dt); sh.mesh.rotateX(sh.spin.x * dt); sh.mesh.rotateY(sh.spin.y * dt); sh.mesh.rotateZ(sh.spin.z * dt)
      const k = 1 - sh.age / 0.6
      if (k <= 0) { sh.on = sh.mesh.visible = false } else sh.mesh.scale.setScalar(0.6 + 0.5 * k)
    }
    this.twinGhostAge += dt
    if (this.twinGhost.visible) {
      this.twinGhostV.y -= 6 * dt; this.twinGhost.position.addScaledVector(this.twinGhostV, dt)
      this.twinGhost.rotateX(this.twinGhostSpin.x * dt); this.twinGhost.rotateY(this.twinGhostSpin.y * dt); this.twinGhost.rotateZ(this.twinGhostSpin.z * dt)
      if (this.twinGhostAge > 0.65) this.twinGhost.visible = false
    }
    const gun = this.right.group, { wrist } = this, twirling = Math.abs(Math.sin(this.twirl / 2)) > 0.02
    wrist.position.copy(gun.position); wrist.quaternion.copy(gun.quaternion)
    if (twirling) { gun.rotateX(this.twirl); gun.position.add(this.pivot.set(0, -0.06, -0.012).applyQuaternion(wrist.quaternion)).sub(this.pivot.set(0, -0.06, -0.012).applyQuaternion(gun.quaternion)) }
    if (left?.hammer && left.hammer.lands > 0) { this.hammerHold = 0; this.hammerHoldFor = 0 }
    else if (this.hammerHoldFor > 0) { const d = Math.min(dt, this.hammerHoldFor); this.hammerHoldFor -= d; this.hammerHold += d }
    this.leftHand(dt, left, this.swayX + bobX * -0.6, -this.swayY + bobY * 0.6 + land)
    this.revolvers[0]!.drum.position.set(-0.066 * this.open, 0.012 - 0.012 * this.open, -0.04)
    const itemShow = Math.max(0, Math.min(1, (this.drawn - 0.35) / 0.65))
    const blades = itemShow > 0.02 ? [0, 1].flatMap((i) => this.swords.blade(i) ?? []) : [], { shield } = this
    this.grips.update(dt, { gun: kind, right: gun, wrist, twirling, second: this.left.group.visible ? this.left.group : null, swords: blades, hammer: this.tinker.hammer.visible && itemShow > 0.05 ? this.tinker.hammer : null,
      shield: shield.visible ? shield : null, pump: this.pump.position.z, reload: load, rounds: this.rounds, away, trigger: this.triggerR, triggerSecond: this.triggerL, lagX, lagY, launcher: this.out > 0.05 ? this.launcher : null }, this.kit, this.swayX - bobX * 0.6, -this.swayY + bobY * 0.6 + land)
    for (const r of this.revolvers) r.drum.rotation.z += (r.turn - r.drum.rotation.z) * (1 - Math.exp(-(this.loaded > 0 ? 6 : 30) * dt))
  }
}
