import type { Command } from './command'
import { DT, STEP_HZ } from './physics'

/** Scripted player for the stress test. Keeps turning back to the crowd, so the busy part of the room stays on screen. */
export function autopilot(tick: number, cmd: Command, x: number, z: number): void {
  const t = tick / STEP_HZ
  const wanted = Math.atan2(x, z) + Math.sin(t * 0.8) * 0.7      // towards the room's centre, sweeping
  const turn = Math.atan2(Math.sin(wanted - cmd.yaw), Math.cos(wanted - cmd.yaw))
  cmd.yaw += Math.max(-3, Math.min(3, turn * 4)) * DT
  cmd.pitch = Math.sin(t * 0.6) * 0.05 - 0.05
  // Hang back near the edges, where the whole room is in view
  cmd.forward = Math.hypot(x, z) > 19 ? 0.6 : -0.6
  cmd.right = Math.sin(t * 0.37) > 0 ? 1 : -1
  cmd.fire = true
  cmd.reload = cmd.melee = cmd.special = cmd.alt = false
  cmd.jump = tick % (STEP_HZ * 2) === 0
  cmd.movement = tick % (STEP_HZ * 3) === 40
}
