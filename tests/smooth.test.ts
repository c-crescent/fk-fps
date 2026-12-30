import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand } from '../src/sim/command'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())

/** Steps on open floor, clear of pillars, that moved much less than the speed says they should. */
function stalls(runSpeed: number, yaw: number, x: number): number {
  const w = new World({ ...DEFAULT_TUNING, runSpeed }, { seed: 1, fight: true }), c = newCommand()
  w.player.teleport(x, 0.05, 25)
  Object.assign(c, { forward: 1, yaw })
  let bad = 0
  for (let i = 0; i < STEP_HZ * 1.4; i++) {
    const px = w.player.x, pz = w.player.z
    w.step(c)
    const v = Math.hypot(w.player.x - px, w.player.z - pz) * STEP_HZ
    if (i > 70 && w.player.z > 13 && Math.abs(w.player.x) < 23 && v < runSpeed * 0.9) bad++
  }
  return bad
}

describe('smoothness', () => {
  it('never drops a step of movement on flat floor', () => {
    let bad = 0, runs = 0
    for (const speed of [4, 7.3, 9.5, 12, 20]) for (const yaw of [0, 0.3, -0.25, 1.1]) for (const x of [-3, 0, 2.37]) { bad += stalls(speed, yaw, x); runs++ }
    process.stdout.write(`stalled steps: ${bad} in ${runs} runs\n`)
    expect(bad).toBe(0)
  })
})
