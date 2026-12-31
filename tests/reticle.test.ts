import { beforeAll, describe, expect, it } from 'vitest'
import { ARMS } from '../src/content/reaver'
import { KITS, type KitId } from '../src/content/kits'
import { DEFAULT_TUNING } from '../src/content/tuning'
import type { TreeNode } from '../src/content/upgrades'
import { ShieldArm } from '../src/sim/arms'
import { newCommand, type Command } from '../src/sim/command'
import { DT, initPhysics } from '../src/sim/physics'
import type { Shotgun } from '../src/sim/shotgun'
import { World, type WorldOptions } from '../src/sim/world'
import { movementRow, powerRow, reloadRing } from '../src/ui/reticle'

beforeAll(initPhysics)
const paths = (tree: TreeNode[]) => [[], ...tree.flatMap((v) => [[v.id], ...v.next!.map((n) => [v.id, n.id])])]
const make = (kit: KitId, o: Partial<WorldOptions> = {}) => {
  const w = new World({ ...DEFAULT_TUNING, health: 1e6 }, { seed: 4, kit, fight: true, room: 3, ...o })
  w.fight!.nextIn(1e9)
  // The Tinker's drone needs a machine to be sent at
  if (kit === 'tinker') { const g = w.fight!.gunners[0]!; g.spawn(w.player.x, w.player.y, w.player.z - 12, w.tuning); g.hp = g.maxHp = 1e6; g.step = () => {} }
  run(w, 0.3); return w
}
/** Ends what the drone was sent to do, so its wait begins. */
const finish = (w: World) => { if (w.drones?.order) { w.drones.orderFor = DT / 2; run(w, DT * 2) } }
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: () => void): void {
  for (let i = 0; i < Math.max(1, Math.round(seconds / DT)); i++) { w.step({ ...newCommand(), ...cmd }); w.events.clear(); each?.() }
}
const top = (w: World) => powerRow(w), bottom = (w: World) => movementRow(w, w.tuning, false)

describe('the rows at the crosshair', () => {
  for (const kit of Object.keys(KITS) as KitId[]) {
    const { trees } = KITS[kit]
    it(`${kit}: the Shift skill shows below in every movement build until it is ready again`, () => {
      for (const movement of paths(trees.movement)) {
        // Second Turret gives the skill up
        if (movement.includes('groundNone')) { const w = make(kit, { movement }); run(w, 0.5, { movement: true }); expect(bottom(w)).toBeNull(); w.dispose(); continue }
        const w = make(kit, { movement }), m = w.player.moves
        expect(bottom(w), movement.join()).toBeNull()
        run(w, DT, { movement: true, movementHeld: true }); run(w, 0.3, { movementHeld: true })
        let seen = 0
        for (let i = 0; i < 40 / DT && (m.stock < m.most || m.now(w.tuning)); i++) { expect(bottom(w), `${movement} ${i}`).not.toBeNull(); seen++; run(w, DT) }
        expect(seen, movement.join()).toBeGreaterThan(20); expect(bottom(w)).toBeNull()
        w.dispose()
      }
    })
    it(`${kit}: other upgrades change nothing below, and Q never takes the row above`, () => {
      for (const weapon of paths(trees.weapon)) for (const special of [[], ...trees.special.map((v) => [v.id])]) {
        const w = make(kit, { weapon, special }), name = `${weapon} ${special}`
        run(w, DT, { special: true }); run(w, 0.1); expect(top(w), name).toBeNull()
        run(w, DT, { movement: true }); run(w, 0.4); finish(w); expect(bottom(w)?.id, name).toBe('moves')
        w.dispose()
      }
    })
    if (kit === 'tinker') it('tinker: never reloads, so there is never a circle', () => {
      for (const weapon of paths(trees.weapon)) { const w = make(kit, { weapon }); w.weapon.ammo = 1; run(w, 0.3, { reload: true, fire: true }, () => expect(reloadRing(w)).toBeNull()); w.dispose() }
    })
    else it(`${kit}: a reload is a circle of its own in every weapon build and takes neither row`, () => {
      for (const weapon of paths(trees.weapon)) {
        const w = make(kit, { weapon })
        expect(reloadRing(w)).toBeNull(); w.weapon.ammo = 1; run(w, DT, { reload: true, movement: true }); run(w, 0.4)
        expect(reloadRing(w)?.id, weapon.join()).toBe('reload'); expect(reloadRing(w)!.parts).toHaveLength(w.weapon.twin ? 2 : 1)
        expect(top(w), weapon.join()).toBeNull(); expect(bottom(w)?.id, weapon.join()).toBe('moves')
        w.dispose()
      }
    })
  }
  it('the right mouse button shows above: railgun charge with its least, lock-on time and its wait, Throw, Vault and Dash Cut waits', () => {
    const rail = make('vector', { weapon: ['railgun'] }); expect(top(rail)).toBeNull()
    rail.rifle.charge = 0.1; expect(top(rail)).toMatchObject({ id: 'railgun', level: 'rest', notch: 0.2 }); rail.rifle.charge = 0.5; expect(top(rail)!.level).toBe('busy'); rail.rifle.charge = 1; expect(top(rail)!.level).toBe('ready')
    rail.weapon.ammo = 1; run(rail, DT, { reload: true }); rail.rifle.charge = 0.5; expect(reloadRing(rail)).not.toBeNull(); expect(top(rail)!.id).toBe('railgun')
    const lock = make('vector', { weapon: ['lockOn'] }); run(lock, DT, { alt: true }); run(lock, 0.2); expect(top(lock)).toMatchObject({ id: 'lock', level: 'busy' }); run(lock, 3.2); expect(top(lock)).toMatchObject({ id: 'lock', level: 'rest' })
    const v = make('vector', { weapon: ['lockOn', 'lockVolley'] }), g = v.fight!.gunners[0]!; g.spawn(v.player.x, v.player.y, v.player.z - 10, v.tuning); g.hp = g.maxHp = 1e5; g.step = () => {}
    expect(top(v)).toBeNull(); run(v, 0.3, { altHeld: true }); expect(top(v)).toMatchObject({ id: 'volley', parts: [1, 1, 0, 0, 0, 0], level: 'busy' }); run(v, 1.5, { altHeld: true }); expect(top(v)).toMatchObject({ level: 'ready' })
    // From the first missile until it can be used again there is always something to see
    run(v, DT); let seen = ''; for (let i = 0; i < 20 / DT && (v.rifle.salvo.out || v.rifle.cooldown > 0); i++) { const id = top(v)!.id; if (!seen.endsWith(id)) seen += id; run(v, DT) }
    expect(seen).toBe('volleylock'); expect(top(v)).toBeNull()
    for (const [weapon, most] of [[['shield', 'shieldThrow'], ARMS.throwWait], [['shield', 'shieldVault'], ARMS.vaultWait], [['sword', 'swordDash'], ARMS.dashWait]] as const) {
      const w = make('reaver', { weapon: [...weapon] }), arm = (w.rifle as Shotgun).arm!
      // The shield's health is above yours, never here
      if (arm instanceof ShieldArm) { arm.hp = 50; expect(top(w)).toBeNull() }
      arm.wait = most / 2; expect(top(w)).toMatchObject({ id: 'trick', parts: [0.5], level: 'rest' })
    }
  })
})
