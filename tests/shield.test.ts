import { beforeAll, expect, it } from 'vitest'
import type { KitId } from '../src/content/kits'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { ShieldArm } from '../src/sim/arms'
import { newCommand } from '../src/sim/command'
import { DT, initPhysics } from '../src/sim/physics'
import type { Shotgun } from '../src/sim/shotgun'
import { World, type WorldOptions } from '../src/sim/world'
import { shieldOf } from '../src/ui/shield'

beforeAll(initPhysics)
const make = (kit: KitId, o: Partial<WorldOptions> = {}) => { const w = new World({ ...DEFAULT_TUNING }, { seed: 4, kit, fight: true, ...o }); w.fight!.nextIn(1e9); return w }
const run = (w: World, s: number) => { for (let i = 0; i < Math.round(s / DT); i++) { w.step(newCommand()); w.events.clear() } }

it('there is no blue bar without a shield', () => { for (const kit of ['vector', 'deadeye', 'reaver', 'tinker'] as const) { const w = make(kit); expect(shieldOf(w)).toBeNull(); w.dispose() } })
it("the Reaver's Shield fills it, and says when it is back once broken", () => {
  const w = make('reaver', { weapon: ['shield'] }), arm = (w.rifle as Shotgun).arm as ShieldArm
  expect(shieldOf(w)).toMatchObject({ value: 100, most: 100, back: 0 }); arm.hp = 45; expect(shieldOf(w)!.value).toBe(45)
  arm.hp = 0; arm.gone = 4; expect(shieldOf(w)).toMatchObject({ value: 0, back: 4, coming: 0.5 })
})
it('the Shield upgrade fills it, alone or together with the Reaver\'s', () => {
  const w = make('vector'); w.build.take({ type: 'utility', category: 'utility', id: 'shield', title: '', text: '' }); w.player.shield = 25; expect(shieldOf(w)).toMatchObject({ value: 25, most: 25, back: 0 })
  w.player.shield = 0; w.sinceHurt = 2; expect(shieldOf(w)).toMatchObject({ value: 0, back: 3, coming: 0.4 })
  const r = make('reaver', { weapon: ['shield'] }); r.build.take({ type: 'utility', category: 'utility', id: 'shield', title: '', text: '' }); r.player.shield = 25; expect(shieldOf(r)).toMatchObject({ value: 125, most: 125 })
})
it('the Shield Drone fills it, and it is there before the first shield', () => {
  const w = make('tinker', { movement: ['multi', 'multiShield'] }); run(w, 0.5); expect(shieldOf(w)).toMatchObject({ value: 0, most: 30 }); expect(shieldOf(w)!.back).toBeGreaterThan(0)
  run(w, 3); expect(shieldOf(w)).toMatchObject({ value: 15, most: 30, back: 0 }); run(w, 6); expect(shieldOf(w)!.value).toBe(30)
})
