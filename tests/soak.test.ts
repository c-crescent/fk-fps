import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { autopilot } from '../src/sim/autopilot'
import { newCommand } from '../src/sim/command'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
const make = (extra = {}) => new World({ ...DEFAULT_TUNING }, { seed: 7, ...extra })

describe('whole runs', () => {
  const soak = (seconds: number) => {
    const w = make({ bots: 30, endlessAmmo: true }); const c = newCommand()
    for (let i = 0; i < seconds * STEP_HZ; i++) { autopilot(i, c, w.player.x, w.player.z); w.step(c); w.events.clear() }
    return w
  }
  it('replays identically from the same seed', () => { expect(soak(10).hash()).toBe(soak(10).hash()) }, 60000)
  it('keeps everyone inside the room for a minute of chaos', () => {
    const t0 = performance.now(), w = soak(60)
    process.stdout.write(`sim cost: ${((performance.now() - t0) / (60 * STEP_HZ)).toFixed(3)} ms per step, kills ${w.stats.kills}\n`)
    for (const a of [w.player, ...w.targets]) {
      expect(Number.isFinite(a.x + a.y + a.z)).toBe(true)
      expect(Math.abs(a.x)).toBeLessThan(24.1); expect(Math.abs(a.z)).toBeLessThan(28.1); expect(a.y).toBeGreaterThan(-0.1)
    }
    expect(w.stats.kills).toBeGreaterThan(3)
  }, 60000)
})
