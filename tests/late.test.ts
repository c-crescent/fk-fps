import { beforeAll, describe, expect, it } from 'vitest'
import { waveGroup } from '../src/content/machines'
import { waveNumber } from '../src/content/rooms'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand } from '../src/sim/command'
import { initPhysics } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())

describe('late waves', () => {
  it.each([4, 6, 9, 12, 16])('wave %i: every kind takes part and nobody leaves the room', (wave) => {
    const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: wave, fight: true }), f = w.fight!, c = newCommand()
    let salvos = 0
    f.wave = wave - 1
    let idle = 0, longest = 0, rush = 0, stomp = 0, bad = 0
    for (let i = 0; i < 45 * 120; i++) {
      c.yaw = i / 300; c.forward = i % 400 < 260 ? 1 : 0; c.right = Math.sin(i / 90) > 0 ? 1 : -1; c.jump = i % 170 === 0; c.movement = i % 330 === 0
      const before = f.rams.map((r) => r.state), up = f.stompers.map((s) => s.state)
      w.step(c)
      f.rams.forEach((r, k) => { if (before[k] === 'aim' && r.state === 'rush') rush++ })
      f.stompers.forEach((s, k) => { if (up[k] === 'raise' && s.state === 'recover') stomp++ })
      if (f.mortars.some((m) => m.state === 'load' && m.time === 0)) salvos++
      const p = w.player
      if (!(p.y > -0.1) || !(Math.abs(p.x) < 24) || !(Math.abs(p.z) < 28)) bad++
      for (const m of f.machines) if (m.alive && (!(m.y > -0.1) || !(Math.abs(m.x) < 24) || !(Math.abs(m.z) < 28))) bad++
      idle = f.rams.some((r) => r.alive) && !f.rams.some((r) => r.attacking) ? idle + 1 : 0; longest = Math.max(longest, idle)
    }
    process.stdout.write(`wave ${wave}: ${rush} charges, ${stomp} stomps, ${salvos} salvos, longest without a charge ${(longest / 120).toFixed(1)} s\n`)
    expect(bad).toBe(0); 
    // Everyone in the wave gets to act
    const g = waveGroup(waveNumber(wave))
    for (const [kind, acts] of [['ram', rush], ['stomper', stomp], ['mortar', salvos]] as const) if (g[kind]) expect(acts, kind).toBeGreaterThan(1)
  }, 60000)
})
