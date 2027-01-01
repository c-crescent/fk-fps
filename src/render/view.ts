import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ROOMS, type Room } from '../content/rooms'
import type { Tuning } from '../content/tuning'
import type { Settings } from '../platform/settings'
import { DUAL, REVOLVER } from '../content/upgrades'
import { Blink } from '../sim/blink'
import { Flamethrower } from '../sim/flamethrower'
import { Revolver } from '../sim/revolver'
import type { World } from '../sim/world'
import { PLAYER } from '../sim/player'
import { Effects } from './effects'
import { GunView } from './gun'
import { GunnerView } from './gunners'
import { ScrapperView } from './scrappers'
import { MORTAR_COLOR, MortarView, ShellView } from './mortars'
import { RAM_COLOR, RamView } from './rams'
import { RingView } from './rings'
import { SHELLS } from '../sim/shells'
import { KESTREL_COLOR, KestrelView } from './kestrels'
import { MarkView } from './marks'
import { HazardView } from './hazards'
import { ArmView, leftHand } from './arms'
import { BlinkView } from './blinks'
import { LANCER_COLOR, LancerView } from './lancers'
import { MAGNET_COLOR, MagnetView } from './magnets'
import { SQUIB_COLOR, SquibView } from './squibs'
import { StatusView } from './status'
import { ShotView } from './shots'
import { ADDER_COLOR, AdderView } from './adders'
import { FanView } from './fans'
import { SCORCHER_COLOR, ScorcherView } from './scorchers'
import { SHRIKE_COLOR, ShrikeView } from './shrikes'
import { SNIPER_COLOR, SniperView } from './snipers'
import { SWORDMASTER_COLOR, SwordmasterView } from './swordmasters'
import { STOMPER_COLOR, StomperView } from './stompers'
import { TINKER_COLOR, TinkerView } from './tinkers'
import { TrapView } from './traps'
import { ZoneView } from './zones'
import { KINDS, ROLES } from '../content/machines'
import { DARK, LIGHT, type Look } from '../content/looks'
import { flat, setGlow } from './rig'

const ACCENT = 0xff4a1c
const RAD = Math.PI / 180
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** Debris color by machine, in the order of the 'kill' event's value. */
const KIND_COLORS = [ACCENT, 0x2b55d4, STOMPER_COLOR, RAM_COLOR, MORTAR_COLOR, KESTREL_COLOR, SQUIB_COLOR, LANCER_COLOR, MAGNET_COLOR, ADDER_COLOR, SCORCHER_COLOR, SNIPER_COLOR, SHRIKE_COLOR, SWORDMASTER_COLOR]

export class View {
  readonly renderer: THREE.WebGLRenderer
  readonly gpu: string
  readonly gun = new GunView()
  readonly effects: Effects
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 160)
  private readonly sun = new THREE.DirectionalLight(); private readonly sky = new THREE.HemisphereLight()
  private readonly blast = new THREE.PointLight(0xffa765, 0, 14, 1.6)
  private torsos!: THREE.InstancedMesh; private heads!: THREE.InstancedMesh; private blobs!: THREE.InstancedMesh
  private crowd: { scrappers: ScrapperView; gunners: GunnerView; stompers: StomperView; rams: RamView; mortars: MortarView; kestrels: KestrelView; squibs: SquibView; lancers: LancerView; magnets: MagnetView; adders: AdderView; scorchers: ScorcherView; snipers: SniperView; shrikes: ShrikeView; swordmasters: SwordmasterView } | null = null
  private readonly shots = new ShotView()
  private readonly rings = new RingView()
  private readonly zones = new ZoneView()
  private readonly fans = new FanView()
  private readonly traps = new TrapView()
  private readonly marks = new MarkView()
  private readonly hazards = new HazardView()
  private readonly status = new StatusView()
  private readonly blinks = new BlinkView()
  private readonly arms = new ArmView()
  private readonly tinker = new TinkerView()
  /** How far the camera still is from where a Blink put you. */
  private readonly glide = new THREE.Vector3()
  private readonly beamFrom = new THREE.Vector3()
  private readonly shells = new ShellView(SHELLS)
  private zoom = 0
  /** How much the scope enlarges the view right now; 1 without it. */
  magnified = 1
  private crouch = 0
  private roll = 0
  private fall = 0
  private readonly o = new THREE.Object3D()
  private readonly color = new THREE.Color()
  private readonly muzzle = new THREE.Vector3()
  private bobPhase = 0; private bobAmount = 0; private tilt = 0; private dip = 0; private shake = 0
  private lastYaw = 0; private lastPitch = 0
  private width = 0; private height = 0
  /** Set when the player's foot lands, for footstep sounds. */
  footstep = false

  constructor(canvas: HTMLCanvasElement, private settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false })
    const r = this.renderer, gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info')
    this.gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    r.autoClear = false
    r.info.autoReset = false
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap

    this.scene.background = new THREE.Color()
    this.scene.fog = new THREE.Fog(0)
    this.scene.add(this.sky, this.sun, this.sun.target, this.blast)
    this.sun.position.set(-20, 38, 16)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04
    Object.assign(this.sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 90 })
    this.scene.add(this.shots.group, this.rings.group, this.zones.group, this.fans.group, this.traps.group, this.shells.group, this.status.group, this.blinks.group, this.arms.group, this.hazards.group, this.marks.group, this.tinker.group)
    this.effects = new Effects(this.scene)
    this.applySettings()
  }

  private look?: Look
  private showLook(): void {
    const l = this.settings.theme === 'light' ? LIGHT : DARK
    if (l === this.look) return
    this.look = l; this.room = -1
    ;(this.scene.background as THREE.Color).set(l.sky)
    const fog = this.scene.fog as THREE.Fog; fog.color.set(l.sky); [fog.near, fog.far] = l.fog
    this.sky.color.set(l.top); this.sky.groundColor.set(l.bottom); this.sky.intensity = l.ambient
    this.sun.color.set(l.sun); this.sun.intensity = l.sunlight
    this.grid?.dispose(); this.grid = this.gridTexture(l.grid)
    this.gun.light(l.gun); this.effects.setMark(l.bulletMark); setGlow(l.glow, l.rim, l.rimColor)
  }

  private room = -1
  private built: THREE.Mesh[] = []
  private grid?: THREE.Texture
  private showRoom(room: number): void {
    if (room === this.room) return
    this.room = room
    for (const m of this.built) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose() }
    this.built[1]?.userData.text.dispose()
    const look = this.look!, plan = ROOMS[room]!
    this.built = [this.buildRoom(plan, look), this.buildSign(plan, plan.name ?? String(room + 1), look)]
    if (look.lamps) this.built.push(this.buildLamps(plan, look.lamps))
    this.scene.add(...this.built)
    this.effects.clearMarks()
    this.renderer.shadowMap.needsUpdate = true
  }

  /** The whole room becomes one mesh, so it costs one draw call. */
  private buildRoom(room: Room, look: Look): THREE.Mesh {
    const parts: THREE.BufferGeometry[] = [], c = new THREE.Color()
    // The grid darkens the surface between its lines; the colours in the look are meant without that
    const lift = 1 / c.setRGB(look.grid[0] / 255, 0, 0, THREE.SRGBColorSpace).r
    for (const b of room.boxes) {
      if (b.only === 'solid') continue
      const [w, h, d] = b.size, g = new THREE.BoxGeometry(w, h, d)
      const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv')
      const colors = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        // Grid follows world metres, which makes speed and distance readable
        const x = pos.getX(i) + b.at[0], y = pos.getY(i) + b.at[1], z = pos.getZ(i) + b.at[2]
        if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, x / 4, z / 4)
        else if (Math.abs(nor.getX(i)) > 0.5) uv.setXY(i, z / 4, y / 4)
        else uv.setXY(i, x / 4, y / 4)
        c.set(look.swap[b.color] ?? b.color).multiplyScalar(lift)
        if (h > 0.6 && h < 20 && pos.getY(i) < 0) c.multiplyScalar(0.74)   // painted-on contact shade
        c.toArray(colors, i * 3)
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      if (b.tiltX) g.rotateX(b.tiltX)
      parts.push(g.translate(...b.at))
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true, map: this.grid! }))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    return mesh
  }

  private buildLamps(room: Room, color: number): THREE.Mesh {
    const beams = room.boxes.filter((b) => b.at[1] > 8.5 && b.size[1] < 0.6)
    const lamps = beams.flatMap((b) => [-1, 0, 1].map((s) => new THREE.BoxGeometry(5, 0.06, 0.22).translate(s * b.size[0] * 0.3, b.at[1] - 0.28, b.at[2])))
    const m = new THREE.Mesh(mergeGeometries(lamps)!, new THREE.MeshBasicMaterial({ color }))
    m.matrixAutoUpdate = false
    return m
  }

  private gridTexture([base, fine, main]: Look['grid']): THREE.Texture {
    const s = 512, cv = document.createElement('canvas'); cv.width = cv.height = s
    const g = cv.getContext('2d')!
    const grey = (v: number) => `rgb(${v},${v},${v})`
    g.fillStyle = grey(base); g.fillRect(0, 0, s, s)
    g.strokeStyle = grey(fine); g.lineWidth = 2
    for (let i = 1; i < 4; i++) { const p = (i * s) / 4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, s); g.moveTo(0, p); g.lineTo(s, p); g.stroke() }
    g.strokeStyle = grey(main); g.lineWidth = 5; g.strokeRect(0, 0, s, s)
    const t = new THREE.CanvasTexture(cv)
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    return t
  }

  private buildSign(room: Room, label: string, { sign }: Look): THREE.Mesh {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256
    const g = cv.getContext('2d')!
    g.fillStyle = sign.back; g.fillRect(0, 0, 1024, 256)
    g.fillStyle = sign.text; g.font = '800 200px "Big Shoulders", sans-serif'; g.textBaseline = 'middle'
    if (room.name) { g.textAlign = 'center'; g.fillText(label, 512, 138, 960) } else { g.fillText('fk-fps', 40, 138); g.textAlign = 'right'; g.fillText(label, 984, 138) }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: t }))
    m.position.set(0, 6.4, 0.02 - room.walls.z); m.userData.text = t
    return m
  }

  /** Lines and markings that belong to a kind but not to its figure. */
  private extras(c: NonNullable<View['crowd']>): THREE.Object3D[] { return [c.rams.lanes, c.kestrels.laser, c.lancers.lines, c.magnets.field, c.adders.lanes, c.scorchers.flames, c.snipers.lines, c.swordmasters.trails] }

  /** (Re)creates the target batches for a new world. */
  attach(world: World): void {
    for (const old of [this.torsos, this.heads, this.blobs]) {
      if (old) { this.scene.remove(old); old.geometry.dispose(); (old.material as THREE.Material).dispose(); old.dispose() }
    }
    for (const c of this.crowd ? Object.values(this.crowd) : []) { this.scene.remove(c.group); c.dispose() }
    if (this.crowd) this.scene.remove(...this.extras(this.crowd))
    this.crowd = world.fight && { scrappers: new ScrapperView(world.fight.scrappers.length), gunners: new GunnerView(world.fight.gunners.length), stompers: new StomperView(world.fight.stompers.length), rams: new RamView(world.fight.rams.length), mortars: new MortarView(world.fight.mortars.length), kestrels: new KestrelView(world.fight.kestrels.length),
      squibs: new SquibView(world.fight.squibs.length), lancers: new LancerView(world.fight.lancers.length), magnets: new MagnetView(world.fight.magnets.length), adders: new AdderView(),
      scorchers: new ScorcherView(world.fight.scorchers.length), snipers: new SniperView(world.fight.snipers.length), shrikes: new ShrikeView(world.fight.shrikes.length), swordmasters: new SwordmasterView() }
    if (this.crowd) for (const c of Object.values(this.crowd)) this.scene.add(c.group)
    if (this.crowd) this.scene.add(...this.extras(this.crowd))
    this.fall = 0
    const n = Math.max(1, world.targets.length)
    const shell = new THREE.CylinderGeometry(0.42, 0.24, 1.05, 7).translate(0, 0.85, 0)
    const foot = new THREE.CylinderGeometry(0.34, 0.4, 0.12, 7).translate(0, 0.08, 0)
    const make = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(g, m, n)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      this.scene.add(mesh)
      return mesh
    }
    this.torsos = make(mergeGeometries([shell, foot])!, flat())
    this.heads = make(new THREE.IcosahedronGeometry(0.25, 1).translate(0, 1.62, 0), flat())
    this.blobs = make(new THREE.CircleGeometry(0.55, 14).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1b2226, transparent: true, opacity: 0.3, depthWrite: false }))
    this.applySettings()
  }

  applySettings(): void {
    this.showLook()
    const live = this.settings.shadows === 'live'
    this.renderer.shadowMap.autoUpdate = live
    this.renderer.shadowMap.needsUpdate = true
    if (this.torsos) { this.torsos.castShadow = this.heads.castShadow = live; this.blobs.visible = !live }
    for (const c of this.crowd ? Object.values(this.crowd) : []) c.setShadows(live)
    this.effects.scale = this.settings.effects === 'full' ? 1 : 0.35; this.tinker.scale = this.settings.effects === 'full' ? 1 : 0.5
    this.width = 0
  }

  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight
    if (w === this.width && h === this.height) return
    this.width = w; this.height = h
    this.renderer.setPixelRatio(window.devicePixelRatio * this.settings.resolution)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = this.gun.camera.aspect = w / h
    this.gun.camera.updateProjectionMatrix()
  }

  get pixels(): string { const c = this.renderer.domElement; return `${c.width} × ${c.height}` }

  /** Turns this frame's game events into sparks, tracers and kick. */
  react(world: World, tuning: Tuning): void {
    const { events } = world, fx = this.effects
    let shots = 0
    for (let i = 0; i < events.count; i++) if (events.items[i]!.type === 'shot') shots++
    // Shots that leave together share the kick of about two shots
    const share = Math.min(1, 2 / (shots || 1)), scoped = this.magnified > 1.5
    for (let i = 0; i < events.count; i++) {
      const e = events.items[i]!
      switch (e.type) {
        case 'shot':
          this.gun.fire(tuning, (world.dual ? 2.4 : world.reap ? 1.9 : 1) * share, e.weak)
          this.muzzle.set(scoped ? 0 : e.weak ? -0.17 : 0.17, -0.13, -0.75).applyMatrix4(this.camera.matrixWorld)
          fx.tracer(this.muzzle, e.x, e.y, e.z)
          this.blast.position.copy(this.muzzle); this.blast.intensity = world.dual ? 45 : world.reap ? 70 : 26
          this.shake = Math.min(1, this.shake + (world.dual ? 0.28 : world.reap ? 0.2 : 0.16) * share)
          break
        case 'gold': {
          const color = e.weak ? 0xdfeaf2 : 0xffc21a
          fx.tracer(this.muzzle, e.x, e.y, e.z, 0.07, color, 5); fx.burst(e.x, e.y, e.z, -e.nx, -e.ny, -e.nz, 24, 7, 0.07, color)
          break
        }
        // Fire, frost or lightning, over the plain tracer
        case 'element': {
          const color = [0xff5a14, 0x7fe0ff, 0xffe94a][e.value]!
          fx.tracer(this.muzzle, e.x, e.y, e.z, 0.04, color, 9); fx.burst(e.x, e.y, e.z, -e.nx, -e.ny + 0.3, -e.nz, 9, 4, 0.06, color)
          break
        }
        case 'crit': fx.burst(e.x, e.y, e.z, e.nx, e.ny + 0.3, e.nz, 18, 8, 0.07, 0xffc21a); break
        case 'execute': fx.burst(e.x, e.y, e.z, 0, 0.5, 0, 40, 11, 0.08, 0xc2102e); this.shake = Math.min(1, this.shake + 0.25); break
        // A bounce or a chain starts where the leg before it landed
        case 'leg': this.beamFrom.set(e.x - e.nx * e.value, e.y - e.ny * e.value, e.z - e.nz * e.value); fx.tracer(this.beamFrom, e.x, e.y, e.z, e.weak ? 0.06 : 0.025, e.weak ? 0xffc21a : 0xff8c40, e.weak ? 5 : 9); break
        case 'return': this.zoom = 1; this.shake = Math.min(1, this.shake + 0.2); break
        case 'blink':
          // The camera glides over instead of cutting
          this.glide.set(e.x - e.nx, e.y - e.ny, e.z - e.nz); this.zoom = 1
          fx.burst(e.x, e.y + 1, e.z, 0, 0.3, 0, 26, 5, 0.07, 0xb04cff); fx.burst(e.nx, e.ny + 0.3, e.nz, 0, 0.4, 0, 12, 4, 0.06, 0xb04cff)
          break
        case 'nova': this.blinks.burst(e.x, e.y, e.z, e.value); fx.burst(e.x, e.y + 0.4, e.z, 0, 0.3, 0, 40, 9, 0.08, 0xb04cff); this.shake = Math.min(1, this.shake + 0.3); break
        case 'tracer': fx.burst(e.x, e.y, e.z, 0, 0.2, 0, 10, 4, 0.05, 0xb04cff); break
        case 'decoy': case 'vanish': fx.burst(e.x, e.y, e.z, 0, 0.6, 0, 24, 4, 0.07, 0xa45cff); break
        case 'stampede': this.shake = Math.min(1, this.shake + 0.3); break
        case 'knock': fx.burst(e.x, e.y, e.z, e.nx, e.ny, e.nz, 14, 8, 0.06, 0xc9a6ff); this.shake = Math.min(1, this.shake + 0.25); break
        case 'edge': this.muzzle.set(0, -0.1, -0.9).applyMatrix4(this.camera.matrixWorld); fx.burst(this.muzzle.x, this.muzzle.y, this.muzzle.z, 0, 0.2, 0, 18, 6, 0.03, 0xb04cff); break
        case 'reap': this.gun.sign('clench'); fx.burst(e.x, e.y, e.z, 0, 0.6, 0, 30, 6, 0.07, 0xd0245c); this.shake = Math.min(1, this.shake + 0.2); break
        case 'jet': fx.burst(e.x, e.y, e.z, 0, -1, 0, 7, 5, 0.07, 0xff8a2a); break
        case 'rail': {
          const k = 0.35 + 0.65 * world.rifle.power
          // The first leg leaves your gun; later legs start where the one before landed
          if (e.weak) { this.beamFrom.set(0.17, -0.13, -0.75).applyMatrix4(this.camera.matrixWorld); this.gun.fire(tuning, 3.5 * k); this.blast.position.copy(this.beamFrom); this.blast.intensity = 90 * k; this.shake = Math.min(1, this.shake + 0.55 * k) }
          else this.beamFrom.set(e.x - e.nx * e.value, e.y - e.ny * e.value, e.z - e.nz * e.value)
          fx.tracer(this.beamFrom, e.x, e.y, e.z, (e.weak ? 0.05 : 0.09) * k, 0x3aa8ff, 3.2); fx.tracer(this.beamFrom, e.x, e.y, e.z, (e.weak ? 0.018 : 0.035) * k, 0xffffff, 4.5)
          // Thin streaks around the shot, as far out as it really hits
          if (e.weak) this.beamFrom.copy(this.camera.position)
          fx.sheath(this.beamFrom, e.nx, e.ny, e.nz, e.weak ? Math.min(2.5, e.value / 2) : 0, e.value, world.rifle.railRadius, 0x3aa8ff)
          fx.burst(e.x, e.y, e.z, -e.nx, -e.ny, -e.nz, 22, 8, 0.06, 0x3aa8ff)
          break
        }
        case 'launch': this.gun.fire(tuning, 1.8); this.shake = Math.min(1, this.shake + 0.2); break
        case 'pop': {
          this.shots.explode(e.x, e.y, e.z, e.value * 0.8); fx.burst(e.x, e.y, e.z, e.nx, e.ny + 0.3, e.nz, 14, 6, 0.07, 0xff8a2a)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.22 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 60))
          break
        }
        case 'missile': this.gun.launcherFire(); this.shake = Math.min(1, this.shake + 0.08); break
        case 'missileHit':
          this.shots.explode(e.x, e.y, e.z, e.value); fx.burst(e.x, e.y, e.z, e.nx, e.ny + 0.3, e.nz, 16, 7, 0.07, 0xff8a2a)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.2 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 60))
          break
        case 'hitWall': fx.burst(e.x, e.y, e.z, e.nx, e.ny, e.nz, 7, 3.2, 0.035, 0x4c5358); fx.mark(e.x, e.y, e.z, e.nx, e.ny, e.nz); break
        case 'hitTarget': fx.burst(e.x, e.y, e.z, e.nx, e.ny, e.nz, e.weak ? 12 : 6, 4.2, 0.045, e.weak ? 0xffffff : ACCENT); break
        case 'kill':
          fx.burst(e.x, e.y, e.z, e.nx * 0.8, 0.5, e.nz * 0.8, 46, 6.5, 0.12, KIND_COLORS[e.value] ?? ACCENT)
          if (ROLES[KINDS[e.value]!] === 'heavy') {
            fx.burst(e.x, e.y, e.z, 0, 0.8, 0, 90, 10, 0.22, KIND_COLORS[e.value]!); fx.burst(e.x, e.y, e.z, 0, 0.6, 0, 40, 8, 0.2, 0x34383c)
            this.shots.explode(e.x, e.y, e.z, 3); this.shake = 1
            if (e.value === 5) for (const [ox, oy, oz] of [[1.8, 0.4, 0.5], [-1.6, 0, -0.8], [0.3, 0.6, -2]] as const) { this.shots.explode(e.x + ox, e.y + oy, e.z + oz, 4); fx.burst(e.x + ox, e.y + oy, e.z + oz, ox / 2, 0.4, oz / 2, 60, 12, 0.24, ox > 1 ? 0xff8a2a : 0x34383c) }
          }
          fx.burst(e.x, e.y + 0.5, e.z, 0, 0.6, 0, 14, 5, 0.09, 0xffffff)
          this.shake = Math.min(1, this.shake + 0.3)
          break
        case 'melee': this.gun.strike(); break
        case 'throw': this.gun.sign('throw', world.special.color); this.shake = Math.min(1, this.shake + 0.06); break
        case 'turretThrow': this.gun.sign('throw', 'turret'); this.shake = Math.min(1, this.shake + 0.06); break
        case 'shieldThrow': this.gun.sign('fling'); this.shake = Math.min(1, this.shake + 0.1); break
        case 'order': this.gun.sign('point'); break
        // It leaves the hand at its own side
        case 'toss': this.gun.toss(this.muzzle.set(e.x, e.y, e.z).applyMatrix4(this.camera.matrixWorldInverse).x < 0); break
        case 'meleeHit': fx.burst(e.x, e.y, e.z, e.nx, e.ny, e.nz, 16, 6, 0.06, 0xffffff); this.shake = Math.min(1, this.shake + 0.45); break
        case 'block': this.shake = Math.min(1, this.shake + 0.35); break
        case 'revive': fx.burst(e.x, e.y, e.z, 0, 0.8, 0, 50, 9, 0.09, 0xffffff); this.shake = 1; break
        case 'spawn': fx.burst(e.x, e.y, e.z, 0, 0.8, 0, 10, 3, 0.07, 0x34383c); break
        case 'hurt': this.shake = 1; break
        case 'land': this.dip = Math.min(0.16, e.value * 0.011); break
        case 'lob': fx.burst(e.x, e.y, e.z, 0, 1, 0, 14, 5, 0.1, 0x8a8f94); break
        case 'shellLand':
          this.shots.explode(e.x, e.y, e.z, e.value)
          fx.burst(e.x, e.y + 0.1, e.z, 0, 0.8, 0, 34, 8, 0.12, 0x8a8f94); fx.burst(e.x, e.y + 0.1, e.z, 0, 0.6, 0, 18, 7, 0.08, 0xff8a2a)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.7 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 14))
          break
        case 'boom':
          this.shots.explode(e.x, e.y, e.z, e.value)
          fx.burst(e.x, e.y, e.z, 0, 0.6, 0, 34, 9, 0.1, SQUIB_COLOR); fx.burst(e.x, e.y, e.z, 0, 0.8, 0, 18, 6, 0.12, 0x34383c)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.6 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 16))
          break
        case 'discharge':
          this.shots.explode(e.x, e.y, e.z, e.value)
          fx.burst(e.x, e.y, e.z, 0, 0.2, 0, 60, 13, 0.08, 0xffffff); fx.burst(e.x, e.y - 0.6, e.z, 0, 0.4, 0, 40, 11, 0.1, 0x8a8f94)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.95 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 20))
          break
        case 'surge': fx.burst(e.x, e.y + 0.7, e.z, 0, 0, 0, 60, 9, 0.08, 0x5fe6ff); this.shake = Math.min(1, this.shake + 0.4); break
        case 'zapped': fx.burst(e.x, e.y, e.z, 0, 0.6, 0, 40, 8, 0.09, 0xffe95c); this.shake = Math.max(this.shake, 0.7); break
        case 'split': fx.burst(e.x, e.y, e.z, 0, 0.5, 0, 90, 10, 0.16, ADDER_COLOR); fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 40, 12, 0.08, 0xff8a2a); this.shots.explode(e.x, e.y, e.z, 2.5); this.shake = 1; break
        // The shot ends at e; the way back leads to the muzzle
        case 'crack': {
          this.beamFrom.set(e.x - e.nx * e.value, e.y - e.ny * e.value, e.z - e.nz * e.value)
          fx.tracer(this.beamFrom, e.x, e.y, e.z, 0.09, 0xff2a4a, 4); fx.tracer(this.beamFrom, e.x, e.y, e.z, 0.035, 0xffffff, 6)
          fx.burst(this.beamFrom.x, this.beamFrom.y, this.beamFrom.z, e.nx, e.ny, e.nz, 14, 7, 0.06, 0xffc24a); fx.burst(e.x, e.y, e.z, -e.nx, -e.ny + 0.3, -e.nz, 18, 6, 0.06, 0x8a8f94)
          break
        }
        case 'peck':
          fx.burst(e.x, e.y + 0.1, e.z, 0, 0.8, 0, 22, 6, 0.09, 0x8a8f94); fx.burst(e.x, e.y + 0.1, e.z, 0, 0.5, 0, 10, 8, 0.05, 0xffc24a)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.3 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 20))
          break
        case 'bladeDash': fx.burst(e.x, e.y - 1, e.z, -e.nx, 0.3, -e.nz, 34, 8, 0.1, 0x8a8f94); this.shake = Math.min(1, this.shake + 0.25); break
        case 'bladeCut': this.crowd?.swordmasters.cut(); fx.burst(e.x + e.nx * 2.5, e.y, e.z + e.nz * 2.5, e.nx, 0.2, e.nz, 14, 7, 0.05, 0xffd0c0); break
        case 'bladeWave': fx.burst(e.x, e.y, e.z, e.nx, e.ny + 0.3, e.nz, 26, 9, 0.06, 0xff5a6a); this.shake = Math.min(1, this.shake + 0.2); break
        case 'veil': fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 50, 5, 0.06, 0x9fe4ff); break
        // From one place to the other
        case 'phase': fx.burst(e.x, e.y, e.z, 0, 0.2, 0, 24, 5, 0.05, 0x9fe4ff); fx.burst(e.nx, e.ny, e.nz, 0, 0.2, 0, 44, 6, 0.06, 0x9fe4ff); break
        case 'secondSword': fx.burst(e.x, e.y, e.z, 0, 0.5, 0, 60, 9, 0.08, 0xffd0c0); this.shake = Math.min(1, this.shake + 0.4); break
        case 'beam': this.shake = Math.min(1, this.shake + 0.35); break
        case 'rush': fx.burst(e.x, e.y - 0.6, e.z, 0, 0.6, 0, 22, 5, 0.1, 0x8a8f94); break
        case 'crash': {
          fx.burst(e.x, e.y, e.z, e.nx, 0.4, e.nz, 30, 7, 0.12, 0x8a8f94); fx.burst(e.x, e.y, e.z, e.nx, 0.5, e.nz, 14, 9, 0.06, 0xffc24a)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.7 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 30))
          break
        }
        case 'stomp': {
          fx.burst(e.x, e.y + 0.1, e.z, 0, 0.7, 0, 34, 6, 0.1, 0x8a8f94)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.95 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 26))
          break
        }
        case 'shock':
          fx.burst(e.x, e.y + 0.2, e.z, 0, 1, 0, 40, 9, 0.07, 0xffe95c); fx.burst(e.x, e.y + 0.1, e.z, 0, 0.5, 0, 20, 11, 0.05, 0xffffff)
          this.shake = Math.min(1, this.shake + Math.max(0, 0.6 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 14))
          break
        case 'drumLit': fx.burst(e.x, e.y, e.z, 0, 0.8, 0, 16, 5, 0.06, 0xffc24a); break
        case 'drumBlast':
          this.shots.explode(e.x, e.y, e.z, e.value, 0xff7a1f)
          fx.burst(e.x, e.y, e.z, 0, 0.7, 0, 60, 11, 0.12, 0xff8a2a); fx.burst(e.x, e.y, e.z, 0, 0.8, 0, 30, 7, 0.15, 0x34383c)
          this.blast.position.set(e.x, e.y + 0.8, e.z); this.blast.intensity = 180
          this.shake = Math.min(1, this.shake + Math.max(0, 1 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 20))
          break
        case 'vent': fx.burst(e.x, e.y + 0.1, e.z, 0, 1.6, 0, 26, 7, 0.07, 0xdff2ff); this.shake = Math.min(1, this.shake + Math.max(0, 0.4 - Math.hypot(e.x - world.player.x, e.z - world.player.z) / 12)); break
        case 'sawCut': fx.burst(e.x, e.y, e.z, e.nx, 0.7, e.nz, 30, 9, 0.05, 0xffe08a); break
        case 'fell': this.shake = 1; break
        case 'spread': this.shots.explode(e.x, e.y, e.z, e.value * 0.5, world.special.color); fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 30, 9, 0.07, world.special.color); break
        case 'flash': this.shots.explode(e.x, e.y, e.z, e.value * 0.5, 0xffffff); fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 40, 12, 0.06, 0xffffff); this.blast.position.set(e.x, e.y + 0.6, e.z); this.blast.intensity = 200; break
        case 'slam':
          this.shots.explode(e.x, e.y + 0.2, e.z, e.value * 0.6, 0xd9b98a)
          fx.burst(e.x, e.y + 0.1, e.z, 0, 0.5, 0, 50, 9, 0.11, 0x8a8f94); fx.burst(e.x, e.y + 0.1, e.z, 0, 0.7, 0, 20, 7, 0.07, 0xffc24a)
          this.shake = Math.min(1, this.shake + 0.35 + 0.4 * e.nx)
          break
        case 'guard': this.gun.bump(); fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 10, 4, 0.04, 0xc9a6ff); this.shake = Math.min(1, this.shake + 0.2); break
        case 'guardBreak': fx.burst(e.x, e.y, e.z, 0, 0.4, 0, 40, 6, 0.07, 0x9a5cff); this.shake = 1; break
        case 'shieldBounce': fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 16, 6, 0.05, 0xc9a6ff); break
        case 'slice':
          if (e.value > 0) { this.gun.swordHit(e.value); this.shake = Math.min(1, this.shake + 0.1 + 0.07 * Math.min(3, e.value)); fx.burst(e.x, e.y, e.z, 0, 0.25, 0, 12 + 4 * Math.min(3, e.value), 5.5, 0.05, 0xd8a0ff) }
          else this.shake = Math.min(1, this.shake + 0.1)
          break
        case 'dashCut': this.zoom = 1; fx.burst(e.x, e.y, e.z, -e.nx, 0.2, -e.nz, 20, 6, 0.06, 0x9a5cff); break
        case 'leap': this.zoom = 1; this.shake = Math.min(1, this.shake + 0.15); break
        case 'flame': this.tinker.flame(e.value, e.weak, world.rifle instanceof Flamethrower && world.rifle.frost); this.shake = Math.max(this.shake, 0.12); break
        case 'icicle': this.gun.fire(tuning, 1.1); this.shake = Math.min(1, this.shake + 0.14); break
        case 'frozen': fx.burst(e.x, e.y, e.z, 0, 0.4, 0, 26, 5, 0.09, 0xbdf3ff); break
        case 'mend': fx.burst(e.x, e.y, e.z, 0, 0.8, 0, 12, 3.5, 0.06, TINKER_COLOR); break
        case 'boost': fx.burst(e.x, e.y, e.z, 0, 0.6, 0, 24, 6, 0.07, 0xffc21a); this.shake = Math.min(1, this.shake + 0.2); break
        case 'hammerHit': this.gun.hammerHit(); fx.burst(e.x, e.y, e.z, 0, 0.5, 0, 14, 6, 0.05, 0xffe0a0); this.shake = Math.min(1, this.shake + 0.35); break
        case 'turretBuild': this.gun.spent(); fx.burst(e.x, e.y, e.z, e.nx, e.ny, e.nz, 20, 4, 0.08, 0x8a8f94); break
        case 'turretUp': case 'droneUp': fx.burst(e.x, e.y, e.z, 0, 0.5, 0, 16, 4, 0.06, TINKER_COLOR); break
        // Shots of turrets and drones end at e; the way back from there leads to the muzzle
        case 'turretShot': {
          if (world.turrets!.has('cannon')) { fx.burst(e.x, e.y, e.z, e.nx, e.ny, e.nz, 8, 5, 0.06, 0xff8a2a); break }
          this.beamFrom.set(e.x - e.nx * e.value, e.y - e.ny * e.value, e.z - e.nz * e.value)
          const own = world.turrets!, from = this.beamFrom, by = own.items.reduce((a, b) => Math.hypot(a.x - from.x, a.y - from.y, a.z - from.z) <= Math.hypot(b.x - from.x, b.y - from.y, b.z - from.z) ? a : b), kind = own.element(by)
          const color = kind === 'fire' ? 0xff5a14 : kind === 'frost' ? 0x7fe0ff : kind === 'shock' ? 0xffe94a : 0x8dffc0, wide = own.has('rifleSniper') ? 0.09 : e.weak ? 0.05 : 0.03
          if (own.has('rifleShotgun')) for (let n = 0; n < 4; n++) { const s = () => (Math.random() - 0.5) * e.value * 0.5; fx.tracer(from, e.x + s(), e.y + s() * 0.5, e.z + s(), 0.03, color, 10) }
          fx.tracer(from, e.x, e.y, e.z, wide, color, own.has('rifleSniper') ? 4 : 9); fx.burst(e.x, e.y, e.z, -e.nx, -e.ny + 0.3, -e.nz, e.weak ? 9 : 4, 4, 0.05, color)
          break
        }
        case 'arc': this.beamFrom.set(e.x - e.nx * e.value, e.y - e.ny * e.value, e.z - e.nz * e.value); fx.tracer(this.beamFrom, e.x, e.y, e.z, 0.045, 0xffe94a, 6); fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 6, 4, 0.05, 0xffe94a); break
        case 'droneShot': this.beamFrom.set(e.x - e.nx * e.value, e.y - e.ny * e.value, e.z - e.nz * e.value); fx.tracer(this.beamFrom, e.x, e.y, e.z, world.drones!.ground ? 0.045 : 0.022, 0x8dffc0, 11); fx.burst(e.x, e.y, e.z, -e.nx, -e.ny + 0.3, -e.nz, 3, 3, 0.04, 0x8dffc0); break
        case 'summonHurt': fx.burst(e.x, e.y, e.z, 0, 0.4, 0, 8, 4, 0.05, 0xffb35a); break
        // Taken down by you: it folds up without a bang
        case 'turretDown': if (e.value) this.gun.sign('recall'); fx.burst(e.x, e.y, e.z, 0, 0.6, 0, e.value ? 14 : 50, e.value ? 3 : 8, 0.1, e.value ? TINKER_COLOR : 0x34383c); if (!e.value) { this.shots.explode(e.x, e.y, e.z, 1.8); fx.burst(e.x, e.y, e.z, 0, 0.5, 0, 30, 7, 0.09, TINKER_COLOR) } break
        case 'droneDown': this.shots.explode(e.x, e.y, e.z, 0.9); fx.burst(e.x, e.y, e.z, 0, 0.4, 0, 26, 6, 0.07, TINKER_COLOR); break
        case 'droneWave': this.shots.explode(e.x, e.y + 0.2, e.z, e.value, TINKER_COLOR); fx.burst(e.x, e.y + 0.1, e.z, 0, 0.4, 0, 30, 8, 0.08, TINKER_COLOR); break
        case 'droneCharge': fx.burst(e.x, e.y - 0.6, e.z, -e.nx, 0.4, -e.nz, 14, 5, 0.08, 0x8a8f94); break
        case 'well': fx.burst(e.x, e.y, e.z, 0, 0.3, 0, 24, 6, 0.07, 0xb04cff); break
        case 'giveShield': case 'giveDamage': {
          const color = e.type === 'giveShield' ? 0x4aa3ff : 0xffc21a
          this.muzzle.set(0.1, -0.35, -0.7).applyMatrix4(this.camera.matrixWorld); this.beamFrom.set(e.x, e.y, e.z); fx.tracer(this.beamFrom, this.muzzle.x, this.muzzle.y, this.muzzle.z, 0.03, color, 4); fx.burst(e.x, e.y, e.z, 0, 0.4, 0, 14, 3, 0.06, color)
          break
        }
        case 'bolt': fx.burst(e.x, e.y, e.z, 0, 0, 0, 5, 3, 0.05, 0xe3123a); break
        case 'boltWall': fx.burst(e.x, e.y, e.z, e.nx, e.ny, e.nz, 9, 4, 0.05, 0xe3123a); break
        case 'explode': {
          if (!world.special.items.some((g) => g.on && !g.mini)) this.gun.spent()
          this.shots.explode(e.x, e.y, e.z, e.value, world.special.color)
          fx.burst(e.x, e.y + 0.1, e.z, 0, 0.6, 0, 50, 9, 0.1, world.special.color); fx.burst(e.x, e.y + 0.1, e.z, 0, 0.8, 0, 26, 6, 0.13, 0x4c5358)
          this.blast.position.set(e.x, e.y + 0.6, e.z); this.blast.intensity = 160
          const d = Math.hypot(e.x - world.player.x, e.z - world.player.z)
          this.shake = Math.min(1, this.shake + Math.max(0, 1 - d / 22))
          break
        }
      }
    }
  }

  /** alpha: how far we are between the last two simulation steps (0..1). Yaw and pitch are always the newest mouse input. */
  render(world: World, t: Tuning, alpha: number, dt: number, yaw: number, pitch: number, showGun: boolean, orbit?: number): void {
    this.resize()
    this.showRoom(world.room)
    const { player: p, weapon: w } = world, cam = this.camera
    const x = lerp(p.px, p.x, alpha), z = lerp(p.pz, p.z, alpha)
    let y = lerp(p.py, p.y, alpha) + lerp(p.prevStepOffset, p.stepOffset, alpha) + PLAYER.eye

    const speed = Math.hypot(p.vx, p.vz), walking = p.grounded && p.dashTimer <= 0 ? Math.min(1, speed / t.runSpeed) : 0
    this.bobAmount += (walking - this.bobAmount) * (1 - Math.exp(-10 * dt))
    const before = Math.floor(this.bobPhase / Math.PI)
    this.bobPhase += dt * 11.5 * walking
    this.footstep = Math.floor(this.bobPhase / Math.PI) !== before
    const bx = Math.cos(this.bobPhase) * 0.022 * this.bobAmount * t.headBob
    const by = -Math.abs(Math.sin(this.bobPhase)) * 0.045 * this.bobAmount * t.headBob
    this.dip *= Math.exp(-11 * dt); this.shake *= Math.exp(-9 * dt)
    this.fall += ((world.deadFor >= 0 ? 1 : 0) - this.fall) * (1 - Math.exp(-7 * dt))
    this.crouch += ((p.dashTimer > 0 && p.grounded ? (p.moves.roll ? 0.75 : 0.3) : 0) - this.crouch) * (1 - Math.exp(-14 * dt))
    y += by - this.crouch - this.dip - this.fall * 1.2
    const side = p.vx * Math.cos(yaw) - p.vz * Math.sin(yaw)
    this.tilt += (Math.max(-1.6, Math.min(1.6, side / t.runSpeed)) - this.tilt) * (1 - Math.exp(-9 * dt))
    // A Dodge Roll rolls the camera with the roll, then settles
    const rolling = p.dashTimer > 0 && p.grounded && p.moves.roll
    this.roll += (((rolling ? (Math.abs(side) > 0.5 ? Math.sign(side) : 1) * 0.6 : 0)) - this.roll) * (1 - Math.exp(-16 * dt))
    const s = this.shake * this.shake * t.screenShake * 0.03

    if (orbit === undefined) {
      const g = this.glide.multiplyScalar(dt > 0 ? Math.exp(-dt / 0.027) : 1)
      cam.position.set(x + Math.cos(yaw) * bx + g.x, y + g.y, z - Math.sin(yaw) * bx + g.z)
      cam.rotation.set(
        pitch + lerp(w.prevPunchPitch, w.punchPitch, alpha),
        yaw + lerp(w.prevPunchYaw, w.punchYaw, alpha),
        -this.tilt * t.strafeTilt * RAD + this.fall * 0.5 + this.roll + (Math.random() - 0.5) * s, 'YXZ')
    } else {
      cam.position.set(Math.sin(orbit) * 15, 6.8 + Math.sin(orbit * 0.7), 15 + Math.cos(orbit) * 6)
      cam.lookAt(-3, 1.6, -8)
    }
    // The slider is horizontal FOV on a 16:9 screen, the usual convention in shooters
    // Wider view and a lower stance for as long as the dash lasts
    const dashing = p.dashTimer > 0 || (p.moves instanceof Blink && p.moves.charging > 0)
    if (dashing) this.zoom += (0.8 - this.zoom) * (1 - Math.exp(-14 * dt)); else this.zoom *= Math.exp(-5 * dt)
    if (this.zoom < 0.01) this.zoom = 0
    const alive = world.deadFor < 0, gun = world.rifle instanceof Revolver && alive ? world.rifle : null, scope = gun ? lerp(gun.prevScope, gun.scope, alpha) : 0
    const dual = alive ? world.dual : null, aim = dual ? lerp(dual.prevAim, dual.aim, alpha) : 0, smooth = (k: number) => k * k * (3 - 2 * k)
    this.gun.aim = smooth(aim)
    this.magnified = 1 + (REVOLVER.zoom - 1) * smooth(scope) + (DUAL.adsZoom - 1) * smooth(aim)
    const fov = 2 * Math.atan((Math.tan(((this.settings.fov + this.zoom * t.speedFov) * RAD) / 2) * (9 / 16)) / this.magnified) / RAD
    if (cam.fov !== fov || cam.userData.aspect !== cam.aspect) { cam.fov = fov; cam.userData.aspect = cam.aspect; cam.updateProjectionMatrix() }

    this.blast.intensity *= Math.exp(-32 * dt)
    this.updateTargets(world, alpha)
    if (world.fight && this.crowd) {
      this.crowd.scrappers.update(world.fight.scrappers, t.scrapperWindup, alpha, dt)
      this.crowd.gunners.update(world.fight.gunners, t.gunnerWindup, alpha, dt, x, y, z)
      this.crowd.stompers.update(world.fight.stompers, t.stomperWindup, alpha, dt)
      this.crowd.rams.update(world.fight.rams, t.ramWindup, alpha, dt)
      this.crowd.mortars.update(world.fight.mortars, t.mortarWindup, alpha, dt)
      this.crowd.kestrels.update(world.fight.kestrels, t.kestrelWindup, alpha, dt)
      this.crowd.squibs.update(world.fight.squibs, t.squibFuse, alpha, dt)
      this.crowd.lancers.update(world.fight.lancers, t.lancerAim, alpha, dt)
      this.crowd.magnets.update(world.fight.magnets, t.magnetWindup, t.magnetRange, alpha, dt)
      this.crowd.adders.update(world.fight.adders, t.adderGunWindup, t.adderBurst, t.strikeWindup, alpha, dt)
      this.crowd.scorchers.update(world.fight.scorchers, t.scorcherWindup, t.scorcherBurn, t.scorcherReach, alpha, this.camera.position, dt)
      this.crowd.snipers.update(world.fight.snipers, t.sniperAim, alpha, dt)
      this.crowd.shrikes.update(world.fight.shrikes, t.shrikeWindup, alpha, dt)
      this.crowd.swordmasters.update(world.fight.swordmasters, world.fight.cuts.items, t.swipeReach, t.spinRadius, alpha, dt, this.camera.position, t.swipeWindup, t.waveWindup, t.spinWindup)
    }
    cam.updateMatrixWorld(); this.shots.update(world, alpha, dt, cam)
    this.marks.update(world, alpha, cam)
    this.zones.update(world.fight?.machines); this.fans.update(world.fight?.machines)
    this.traps.update(world.fight?.traps.items, t, alpha, dt)
    this.rings.update(world.fight?.shocks.items, alpha)
    this.hazards.update(world.hazards, alpha, dt)
    this.status.update(world, alpha, dt)
    this.blinks.update(world, alpha, dt)
    this.arms.update(world, alpha, dt)
    this.tinker.update(world, alpha, dt, cam)
    this.shells.update(world.fight?.shells.items, alpha)
    this.effects.update(dt)

    const r = this.renderer
    r.info.reset(); r.clear(); r.render(this.scene, cam)
    if (showGun) {
      const inv = dt > 0 ? 1 / dt : 0
      const reload = alive && w.reloading > 0 && !w.stowed ? w.reloaded + 0.001 : 0
      this.gun.missing = w.size(world.tuning) - w.ammo; this.gun.kit = world.kit; this.gun.shells(!!world.reap)
      this.gun.hold(!!world.dual, w.guns === 2, !!gun?.sniper)
      const hand = leftHand(world), pulling = alive && w.pulling && !w.stowed && w.reloading <= 0 && !w.melee
      const motion = { strafe: this.tilt, walking: this.bobAmount, roll: this.roll, tuck: Math.min(1, this.crouch / 0.75), blink: Math.min(1, this.glide.length() / 2), dead: this.fall }
      // Move the launcher before the hands, so the left hand braces its current place
      this.gun.updateLauncher(dt, world.rifle.salvo.aiming || world.rifle.salvo.out)
      this.gun.update(dt, bx, by, (yaw - this.lastYaw) * inv, (pitch - this.lastPitch) * inv, reload, -this.dip * 0.25, hand, pulling, pulling && (!!world.dual || w.guns === 2 || !!w.twin), motion)
      // Behind the scope the gun itself is out of sight
      if (scope < 0.6) { r.clearDepth(); r.render(this.gun.scene, this.gun.camera) }
    }
    this.lastYaw = yaw; this.lastPitch = pitch
  }

  private updateTargets(world: World, alpha: number): void {
    const o = this.o, c = this.color
    const n = world.targets.length
    this.torsos.count = this.heads.count = this.blobs.count = n
    if (!n) return
    for (let i = 0; i < n; i++) {
      const t = world.targets[i]!, g = t.alive ? t.grow * (2 - t.grow) : 0
      o.position.set(lerp(t.px, t.x, alpha), lerp(t.py, t.y, alpha), lerp(t.pz, t.z, alpha))
      const turn = Math.atan2(Math.sin(t.yaw - t.pyaw), Math.cos(t.yaw - t.pyaw))
      o.rotation.set(0, t.pyaw + turn * alpha, 0)
      o.scale.set(g * (1 + t.flash * 0.1), g * (1 - t.flash * 0.06), g * (1 + t.flash * 0.1))
      o.updateMatrix()
      this.torsos.setMatrixAt(i, o.matrix); this.heads.setMatrixAt(i, o.matrix)
      this.torsos.setColorAt(i, c.set(ACCENT).lerp(WHITE, t.flash * 0.8))
      this.heads.setColorAt(i, c.set(0xfff3d6))
      o.position.y = (t.floating ? 0 : o.position.y) + 0.03; o.scale.setScalar(g); o.updateMatrix()
      this.blobs.setMatrixAt(i, o.matrix)
    }
    this.torsos.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = this.blobs.instanceMatrix.needsUpdate = true
    this.torsos.instanceColor!.needsUpdate = this.heads.instanceColor!.needsUpdate = true
  }
}
const WHITE = new THREE.Color(1, 1, 1)
