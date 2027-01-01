import RAPIER from '@dimforge/rapier3d-compat'
import type { Pit } from '../content/range'
import type { Room } from '../content/rooms'

export const STEP_HZ = 120
export const DT = 1 / STEP_HZ

/** Who bumps into whom (Rapier: membership in the high 16 bits, filter in the low 16). Bullets hit everything. */
export const GROUP = {
  player: (2 << 16) | 0xffff,
  enemy: (4 << 16) | 0xffff,
  heavy: (8 << 16) | 0xffff,                    // big machines: they push the player out, see Player.makeWay
  playerMoves: (2 << 16) | (0xffff & ~(8 | 4)),  // machines slow you down or push you aside but never trap you
  enemyMoves: (4 << 16) | (0xffff & ~(8 | 4 | 2)),
  wallsOnly: (0xffff << 16) | (0xffff & ~(8 | 4 | 2)),
  notPlayer: (0xffff << 16) | (0xffff & ~2),
}

let ready: Promise<void> | undefined
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init())

/** Thin wrapper around Rapier: static boxes, upright capsules, rays and character movement. */
export class Physics {
  readonly world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  readonly playerController = this.controller()
  readonly botController = this.controller()
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })

  /** Inner faces of the current room's walls. */
  walls: Room['walls'] = { x: 0, z: 0 }
  pits: readonly Pit[] = []
  /** Whether a point is over a hole in the floor, or within `grow` metres of one. */
  inPit(x: number, z: number, grow = 0): boolean { return this.pits.some((p) => Math.abs(x - p.x) < p.w / 2 + grow && Math.abs(z - p.z) < p.d / 2 + grow) }
  /** Solid things tall enough to be in a flyer's way. */
  towers: { x: number; z: number; hx: number; hz: number }[] = []
  private fixed: RAPIER.Collider[] = []

  constructor(room: Room) {
    this.world.timestep = DT
    this.enter(room)
  }

  /** Replaces the room. Rays see the new one after the next step(). */
  enter(room: Room): void {
    for (const c of this.fixed) this.world.removeCollider(c, false)
    this.fixed = []; this.walls = room.walls; this.pits = room.pits ?? []
    this.towers = room.boxes.filter((b) => b.only !== 'visible' && b.at[1] + b.size[1] / 2 > 4.4 && Math.abs(b.at[0]) < room.walls.x && Math.abs(b.at[2]) < room.walls.z)
      .map((b) => ({ x: b.at[0], z: b.at[2], hx: b.size[0] / 2, hz: b.size[2] / 2 }))
    for (const b of room.boxes) {
      if (b.only === 'visible') continue
      const d = RAPIER.ColliderDesc.cuboid(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2).setTranslation(...b.at)
      if (b.tiltX) d.setRotation({ x: Math.sin(b.tiltX / 2), y: 0, z: 0, w: Math.cos(b.tiltX / 2) })
      this.fixed.push(this.world.createCollider(d))
    }
  }

  /** A solid upright barrel that stands still. Rays see it after the next step(). */
  addDrum(x: number, y: number, z: number, radius: number, height: number): RAPIER.Collider {
    return this.world.createCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(x, y + height / 2, z))
  }
  remove(c: RAPIER.Collider): void { this.world.removeCollider(c, false) }

  private controller(): RAPIER.KinematicCharacterController {
    const c = this.world.createCharacterController(0.02)
    c.enableAutostep(0.45, 0.2, false)
    c.enableSnapToGround(0.35)
    c.setMaxSlopeClimbAngle(Math.PI * 0.28)
    c.setMinSlopeSlideAngle(Math.PI * 0.28)
    return c
  }

  addCapsule(radius: number, height: number, group = 0xffffffff): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased())
    const collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(height / 2 - radius, radius).setCollisionGroups(group), body)
    return { body, collider }
  }

  addBall(body: RAPIER.RigidBody, radius: number, y: number, group = 0xffffffff, z = 0): RAPIER.Collider {
    return this.world.createCollider(RAPIER.ColliderDesc.ball(radius).setTranslation(0, y, z).setCollisionGroups(group), body)
  }

  addBox(body: RAPIER.RigidBody, x: number, y: number, z: number, group: number): RAPIER.Collider {
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(x, y, z).setCollisionGroups(group), body)
  }

  capsuleShape(halfHeight: number, radius: number): RAPIER.Shape { return new RAPIER.Capsule(halfHeight, radius) }

  castRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number,
    ignore: RAPIER.Collider): RAPIER.RayColliderIntersection | null {
    const { origin: o, dir: d } = this.ray
    o.x = ox; o.y = oy; o.z = oz; d.x = dx; d.y = dy; d.z = dz
    return this.world.castRayAndGetNormal(this.ray, max, true, undefined, undefined, ignore)
  }

  /** Ray that ignores the player and every collider the test turns down. */
  castThrough(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, keep?: (collider: number) => boolean): RAPIER.RayColliderIntersection | null {
    const { origin: o, dir: d } = this.ray
    o.x = ox; o.y = oy; o.z = oz; d.x = dx; d.y = dy; d.z = dz
    return this.world.castRayAndGetNormal(this.ray, max, true, undefined, GROUP.notPlayer, undefined, undefined, keep && ((c) => keep(c.handle)))
  }

  /** Moves a ball along a line and returns the first collider it touches that passes the test. The contact is in world space. */
  castBall(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, radius: number, max: number, keep: (collider: number) => boolean): RAPIER.ColliderShapeCastHit | null {
    return this.world.castShape({ x: ox, y: oy, z: oz }, { x: 0, y: 0, z: 0, w: 1 }, { x: dx, y: dy, z: dz }, new RAPIER.Ball(radius), 0, max, true, undefined, GROUP.notPlayer, undefined, undefined, (c) => keep(c.handle))
  }

  /** Ray that ignores the player. */
  castPast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): RAPIER.RayColliderIntersection | null {
    const { origin: o, dir: d } = this.ray
    o.x = ox; o.y = oy; o.z = oz; d.x = dx; d.y = dy; d.z = dz
    return this.world.castRayAndGetNormal(this.ray, max, true, undefined, GROUP.notPlayer)
  }
  /** How far a ray gets before the room stops it; ignores the player and machines. */
  wallDistance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
    const { origin: o, dir: d } = this.ray
    o.x = ox; o.y = oy; o.z = oz; d.x = dx; d.y = dy; d.z = dz
    return this.world.castRay(this.ray, max, true, undefined, GROUP.wallsOnly)?.timeOfImpact ?? max
  }
  /** Undoes the character controller's rare habit of snapping feet slightly into the floor. Returns the corrected fall. */
  keepAbove(x: number, y: number, z: number, fall: number): number {
    if (fall > -0.01) return fall
    const floor = y + 0.9 - this.wallDistance(x, y + 0.9, z, 0, -1, 0, 1.5)
    return floor > y - 0.6 && y + fall < floor + 0.01 ? Math.min(0, floor + 0.02 - y) : fall
  }
  /** Rise of the floor per metre along x and z; a step or an edge counts as flat. */
  slopeAt(x: number, y: number, z: number): { x: number; z: number } {
    const floor = (ax: number, az: number) => y + 0.8 - this.wallDistance(ax, y + 0.8, az, 0, -1, 0, 14)
    const slope = (d: number) => (Math.abs(d) < 0.5 ? d / 0.8 : 0)
    return { x: slope(floor(x + 0.4, z) - floor(x - 0.4, z)), z: slope(floor(x, z + 0.4) - floor(x, z - 0.4)) }
  }
  sees(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1
    return this.wallDistance(ax, ay, az, dx / l, dy / l, dz / l, l) >= l - 0.01
  }

  step(): void { this.world.step() }
  dispose(): void { this.world.free() }
}
