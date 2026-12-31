import { REAVER_TREES } from './reaver'
import type { Tuning, TuningKey } from './tuning'
import { DEADEYE_TREES, TREES, type StatId, type TreeNode } from './upgrades'

export type KitId = 'vector' | 'deadeye' | 'reaver'
export type Tree = 'weapon' | 'special' | 'movement'

export interface Kit {
  title: string
  /** Weapon, movement and special, for the class list. */
  brief: string
  /** One line for the menu. */
  text: string
  names: Record<Tree, string>
  /** What the menu calls trying one of its upgrades. */
  tries: Record<'weapon' | 'special', string>
  /** What Q does, in the list of controls. */
  special: string
  trees: Record<Tree, TreeNode[]>
  /** Plain gains, with no downside: what a category offers once its tree is finished. */
  improvements: Record<Tree, StatId[]>
  /** Numbers that differ from Vector's: another tuning value to read, or a fixed one. */
  numbers: Partial<Record<TuningKey, TuningKey | number>>
}

const weapon: StatId[] = ['damage', 'weakPoint', 'fireRate', 'magazine', 'reload']
export const KITS: Record<KitId, Kit> = {
  vector: {
    title: 'Vector', brief: 'Rifle, Dash, Grenade', text: 'Automatic rifle that keeps firing while you hold the button. A quick dash, and a grenade for groups.', names: { weapon: 'Rifle', special: 'Grenade', movement: 'Movement' }, tries: { weapon: 'Try a rifle', special: 'Try a grenade' }, special: 'Grenade',
    trees: TREES, numbers: {},
    improvements: { weapon, special: ['specialCooldown', 'blastDamage', 'blastRadius'], movement: ['movementCooldown', 'dashTime'] },
  },
  deadeye: {
    title: 'Deadeye', brief: 'Revolver, Dodge Roll, Dual Wield', text: 'Revolver: one hard, exact shot per click. Dodge roll, and a second revolver for a few seconds.',
    names: { weapon: 'Revolver', special: 'Dual Wield', movement: 'Movement' }, tries: { weapon: 'Try a revolver', special: 'Try a dual wield' }, special: 'Second revolver: hold to fire both',
    trees: DEADEYE_TREES,
    improvements: { weapon, special: ['specialCooldown', 'dualTime'], movement: ['movementCooldown', 'dashTime'] },
    numbers: {
      damage: 'revolverDamage', fireRate: 'revolverRate', magazine: 'revolverMagazine', reloadTime: 'revolverReload', recoilUp: 'revolverRecoil',
      spread: 0.05, spreadPerShot: 0.7, spreadMax: 2, spreadRecovery: 9, recoilSide: 0.4, recoilRecovery: 10,
      dashJumpSpeed: 'rollSpeed', dashTime: 'rollTime', dashJumpCooldown: 'rollCooldown',
    },
  },
  reaver: {
    title: 'Reaver', brief: 'Shotgun, Blink, Reap', text: 'Shotgun: ten pellets, deadly up close. Blink through machines, and Reap to heal from the damage you do.',
    names: { weapon: 'Shotgun', special: 'Reap', movement: 'Blink' }, tries: { weapon: 'Try a shotgun', special: 'Try Reap' }, special: 'Reap: take less damage and heal from what you deal',
    trees: REAVER_TREES,
    improvements: { weapon, special: ['specialCooldown', 'reapTime'], movement: ['movementCooldown', 'blinkDistance'] },
    numbers: {
      damage: 'shotgunDamage', fireRate: 'shotgunRate', magazine: 'shotgunMagazine', reloadTime: 'shotgunReload', recoilUp: 'shotgunRecoil',
      spread: 0, spreadPerShot: 0, recoilSide: 0.5, recoilRecovery: 9, dashJumpCooldown: 'blinkCooldown',
    },
  },
}
/** The class everyone starts with. Every other class in KITS is an unlock. */
export const STARTER: KitId = 'vector'
export const lockedKits = (unlocked: readonly KitId[]): KitId[] =>
  (Object.keys(KITS) as KitId[]).filter((id) => id !== STARTER && !unlocked.includes(id))
/** What the next Kestrel unlocks: any class that is still locked, all equally likely. */
export const drawUnlock = (unlocked: readonly KitId[], random: () => number = Math.random): KitId | undefined => {
  const left = lockedKits(unlocked)
  return left[Math.floor(random() * left.length)]
}
export const isKit = (id: unknown): id is KitId => typeof id === 'string' && Object.hasOwn(KITS, id)

/** Fills `out` with the numbers this kit starts from. */
export function kitNumbers(kit: Kit, base: Tuning, out: Tuning): Tuning {
  Object.assign(out, base)
  for (const key in kit.numbers) {
    const from = kit.numbers[key as TuningKey]!
    out[key as TuningKey] = typeof from === 'number' ? from : base[from]
  }
  return out
}
