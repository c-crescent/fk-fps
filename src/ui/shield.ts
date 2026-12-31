import { ARMS } from '../content/reaver'
import { DRONE } from '../content/tinker'
import { UTILITY } from '../content/upgrades'
import { ShieldArm } from '../sim/arms'
import { Shotgun } from '../sim/shotgun'
import type { World } from '../sim/world'

/** The blue bar above your health. `back`: seconds until a used-up shield starts to protect you again; `coming`: how much of the bar that fills so far. */
export interface Shield { value: number; most: number; back: number; coming: number }

/** Every shield in one bar: the Reaver's own, the Shield upgrade and the Shield Drone. Null when you have none. */
export function shieldOf(world: World): Shield | null {
  const { player: p, build } = world, arm = world.rifle instanceof Shotgun && world.rifle.arm instanceof ShieldArm ? world.rifle.arm : null
  const own = build.has('shield'), drone = world.drones?.shieldIn ?? null
  const worn = Math.max(own ? UTILITY.shield : 0, drone !== null ? DRONE.shieldMost : 0, p.shield)
  const most = worn + (arm ? ARMS.shield : 0)
  if (most <= 0) return null
  const value = p.shield + (arm && arm.gone <= 0 ? arm.hp : 0)
  if (arm && arm.gone > 0) return { value, most, back: arm.gone, coming: (ARMS.shield * (1 - arm.gone / ARMS.shieldGone)) / most }
  if (value > 0) return { value, most, back: 0, coming: 0 }
  // Used up: whichever comes back first
  const wait = own ? Math.max(0, UTILITY.shieldDelay - world.sinceHurt) : Infinity
  return drone !== null && drone < wait ? { value, most, back: drone, coming: Math.max(0, 1 - drone / DRONE.shieldEvery) } : { value, most, back: wait, coming: 1 - wait / UTILITY.shieldDelay }
}
