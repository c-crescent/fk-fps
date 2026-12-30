import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())

const make = (extra = {}, tuning = {}) => new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 7, ...extra })
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: () => void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) {
    w.step(c); c.jump = c.dash = c.reload = false; each?.()
  }
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length

describe('movement', () => {
  it('rests on the floor without drifting or bouncing', () => {
    const w = make(); run(w, 1)
    expect(w.player.grounded).toBe(true)
    const y = w.player.y; let worst = 0
    run(w, 1, {}, () => { worst = Math.max(worst, Math.abs(w.player.y - y)) })
    expect(worst).toBeLessThan(0.005)
    expect(Math.abs(w.player.y)).toBeLessThan(0.05)
  })
  it('reaches run speed quickly and stops quickly', () => {
    const w = make(); run(w, 0.4); run(w, 0.4, { forward: 1 })
    expect(-w.player.vz).toBeGreaterThan(9); expect(-w.player.vz).toBeLessThanOrEqual(9.51)
    run(w, 0.5); expect(Math.hypot(w.player.vx, w.player.vz)).toBeLessThan(0.1)
  })
  it('is no faster diagonally', () => {
    const w = make(); run(w, 0.3); run(w, 0.8, { forward: 1, right: 1 })
    expect(Math.hypot(w.player.vx, w.player.vz)).toBeLessThanOrEqual(9.51)
  })
  it('jumps to the tuned height, and higher with the second jump', () => {
    const w = make(); run(w, 0.5)
    const floor = w.player.y; let top = 0
    run(w, 1.2, { jump: true }, () => { top = Math.max(top, w.player.y - floor) })
    expect(top).toBeGreaterThan(1.4); expect(top).toBeLessThan(1.55)
    run(w, 0.3, { jump: true }); top = 0
    run(w, 1.5, { jump: true }, () => { top = Math.max(top, w.player.y - floor) })
    expect(top).toBeGreaterThan(2.4)
    expect(count(w, 'airjump')).toBe(1)
  })
  it('dashes, then waits for the cooldown', () => {
    const w = make(); run(w, 0.5); const z = w.player.z
    run(w, 0.15, { dash: true }); expect(z - w.player.z).toBeGreaterThan(3)
    run(w, 0.2, { dash: true }); expect(count(w, 'dash')).toBe(1)
  })
  it.each([['ramp', -19, 9], ['stairs', 21, 4]])('walks up the %s onto the platform', (_n, x, z) => {
    const w = make(); w.player.teleport(x, 0.05, z); run(w, 0.3)
    let slowest = 99, t = 0
    run(w, 1.7, { forward: 1 }, () => { if (++t > 60) slowest = Math.min(slowest, -w.player.vz) })
    expect(w.player.y).toBeGreaterThan(2.95)
    expect(slowest).toBeGreaterThan(8)
  })
  it('stays on the ramp and stairs going down', () => {
    for (const x of [-19, 19]) {
      const w = make(); w.player.teleport(x, 3.05, -7); run(w, 0.3)
      let air = 0
      run(w, 1.5, { forward: -1 }, () => { if (!w.player.grounded) air++ })
      expect(air).toBeLessThan(12); expect(w.player.y).toBeLessThan(0.1)
    }
  })
  it('cannot leave the room, even dashing into walls and corners', () => {
    for (const yaw of [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]) {
      const w = make({}, { dashCooldown: 0, dashSpeed: 45, runSpeed: 18 }); const c = newCommand()
      Object.assign(c, { yaw, forward: 1 })
      for (let i = 0; i < 6 * STEP_HZ; i++) { c.dash = true; c.jump = i % 100 === 0; w.step(c) }
      expect(Math.abs(w.player.x)).toBeLessThan(24); expect(Math.abs(w.player.z)).toBeLessThan(28)
      expect(w.player.y).toBeGreaterThan(-0.1)
    }
  })
})

describe('gun', () => {
  const aimed = () => { const w = make(); w.player.teleport(-3.5, 0.05, 9); run(w, 0.3); return w }
  it('hits exactly where the crosshair points', () => {
    const w = aimed(); run(w, 0.02, { fire: true, pitch: Math.atan2(1.0 - 1.62, 6) })
    expect(w.stats).toMatchObject({ shots: 1, hits: 1, weakHits: 0 })
  })
  it('deals bonus damage to the weak point', () => {
    const w = aimed(); run(w, 0.02, { fire: true })
    expect(w.stats.weakHits).toBe(1); expect(w.targets[0]!.hp).toBe(50)
  })
  it('destroys targets, which then come back', () => {
    const w = aimed(); run(w, 0.6, { fire: true, pitch: -0.05 })
    expect(w.stats.kills).toBe(1); expect(w.targets[0]!.alive).toBe(false)
    run(w, 1.7); expect(w.targets[0]!.alive).toBe(true); expect(w.targets[0]!.hp).toBe(100)
  })
  it.each([7, 10, 13.5])('fires at %s shots per second', (fireRate) => {
    const w = make({ endlessAmmo: true }, { fireRate }); run(w, 0.2); run(w, 10, { fire: true, yaw: Math.PI })
    expect(Math.abs(w.stats.shots - fireRate * 10)).toBeLessThanOrEqual(1)
  })
  it('empties the magazine, reloads and carries on', () => {
    const w = make(); run(w, 3.05, { fire: true, yaw: Math.PI })
    expect(w.stats.shots).toBe(30); expect(w.weapon.reloading).toBeGreaterThan(0)
    run(w, 1.2, { yaw: Math.PI }); expect(w.weapon.ammo).toBe(30)
  })
})
