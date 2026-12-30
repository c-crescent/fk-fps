import RAPIER from '@dimforge/rapier3d-compat'
import type { Box } from '../content/range'

export const STEP_HZ = 120
export const DT = 1 / STEP_HZ

/** Who bumps into whom (Rapier: membership in the high 16 bits, filter in the low 16). Bullets hit everything. */
export const GROUP = {
  player: (2 << 16) | 0xffff,
  enemy: (4 << 16) | 0xffff,
  playerMoves: (2 << 16) | (0xffff & ~4),        // small machines slow you down but never trap you
  enemyMoves: (4 << 16) | (0xffff & ~(4 | 2)),
}

let ready: Promise<void> | undefined
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init())

/** Thin wrapper around Rapier: static boxes, upright capsules, rays and character movement. */
export class Physics {
  readonly world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  readonly playerController = this.controller()
  readonly botController = this.controller()
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })

  constructor(boxes: readonly Box[]) {
    this.world.timestep = DT
    for (const b of boxes) {
      if (b.only === 'visible') continue
      const d = RAPIER.ColliderDesc.cuboid(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2).setTranslation(...b.at)
      if (b.tiltX) d.setRotation({ x: Math.sin(b.tiltX / 2), y: 0, z: 0, w: Math.cos(b.tiltX / 2) })
      this.world.createCollider(d)
    }
  }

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

  addBall(body: RAPIER.RigidBody, radius: number, y: number, group = 0xffffffff): RAPIER.Collider {
    return this.world.createCollider(RAPIER.ColliderDesc.ball(radius).setTranslation(0, y, 0).setCollisionGroups(group), body)
  }

  castRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number,
    ignore: RAPIER.Collider): RAPIER.RayColliderIntersection | null {
    const { origin: o, dir: d } = this.ray
    o.x = ox; o.y = oy; o.z = oz; d.x = dx; d.y = dy; d.z = dz
    return this.world.castRayAndGetNormal(this.ray, max, true, undefined, undefined, ignore)
  }

  step(): void { this.world.step() }
  dispose(): void { this.world.free() }
}
