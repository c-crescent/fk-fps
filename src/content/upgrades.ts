import type { TuningKey } from './tuning'

export type Category = 'weapon' | 'special' | 'movement' | 'utility' | 'stats'
export const CATEGORIES: Record<Category, string> = { weapon: 'Weapon', special: 'Special', movement: 'Movement skill', utility: 'Utility', stats: 'Stats' }

/**
 * `up` and `down` are fractions of the base value. How they apply:
 * more: the number grows. faster: the time shrinks as speed grows. shorter: the cooldown shrinks directly.
 */
export interface Stat { label: string; keys: TuningKey[]; how: 'more' | 'faster' | 'shorter'; up: number; down: number; whole?: boolean; least?: number }
export const STATS = {
  damage: { label: 'weapon damage', keys: ['damage'], how: 'more', up: 0.05, down: 0.03 },
  weakPoint: { label: 'weak point damage', keys: ['weakPointMultiplier'], how: 'more', up: 0.09, down: 0.06 },
  fireRate: { label: 'fire rate', keys: ['fireRate'], how: 'more', up: 0.05, down: 0.03 },
  magazine: { label: 'magazine size', keys: ['magazine'], how: 'more', up: 0.09, down: 0.06, whole: true },
  reload: { label: 'reload speed', keys: ['reloadTime'], how: 'faster', up: 0.09, down: 0.06 },
  health: { label: 'max health', keys: ['health'], how: 'more', up: 0.06, down: 0.04, whole: true, least: -0.5 },
  heal: { label: 'health per kill', keys: ['healPerKill'], how: 'more', up: 0.12, down: 0.08 },
  runSpeed: { label: 'run speed', keys: ['runSpeed'], how: 'more', up: 0.03, down: 0.02 },
  movementCooldown: { label: 'movement cooldown', keys: ['dashJumpCooldown'], how: 'shorter', up: 0.06, down: 0.04 },
  specialCooldown: { label: 'special cooldown', keys: ['grenadeCooldown'], how: 'shorter', up: 0.06, down: 0.04 },
  melee: { label: 'melee damage and reach', keys: ['meleeDamage', 'meleeReach'], how: 'more', up: 0.12, down: 0.08 },
  // Only from finished trees, never traded
  blastDamage: { label: 'grenade damage', keys: ['grenadeDamage'], how: 'more', up: 0.08, down: 0 },
  blastRadius: { label: 'grenade blast radius', keys: ['grenadeRadius'], how: 'more', up: 0.06, down: 0 },
  dashTime: { label: 'dash duration', keys: ['dashJumpTime'], how: 'more', up: 0.08, down: 0 },
} satisfies Record<string, Stat>
export type StatId = keyof typeof STATS
export const statOf = (id: StatId): Stat => STATS[id]
/** No stat falls below this much of its base, and no cooldown shrinks further than this. */
export const LEAST = -0.4, SHORTEST = 0.6

/** What the Stats category trades: every stat that can go both ways. */
export const TRADED = (Object.keys(STATS) as StatId[]).filter((id) => STATS[id].down > 0)
/** Plain gains, with no downside: what a category offers once its tree is finished. */
export const IMPROVEMENTS: Record<'weapon' | 'special' | 'movement', StatId[]> = {
  weapon: ['damage', 'weakPoint', 'fireRate', 'magazine', 'reload'],
  special: ['specialCooldown', 'blastDamage', 'blastRadius'],
  movement: ['movementCooldown', 'dashTime'],
}

/** Shared by all classes. No levels: each is owned once. */
export const UTILITIES = {
  doubleJump: { title: 'Double Jump', text: 'Jump a second time in the air.' },
  knockback: { title: 'Knockback', text: 'Melee throws back every small machine in front of you.' },
  finisher: { title: 'Finisher', text: 'Melee destroys machines at low health and heals three times as much. They pulse white when ready.' },
  revive: { title: 'Revive', text: 'Once per run, survive death with 1 health and 3 seconds of invulnerability.' },
  momentum: { title: 'Momentum', text: 'Kills shorten your movement cooldown. Bigger machines shorten it more.' },
  overhealth: { title: 'Overhealth', text: 'Your movement skill grants 15 extra health for 4 seconds.' },
  shield: { title: 'Shield', text: 'A 25-point shield that recharges after 5 seconds without being hit.' },
  timedReload: { title: 'Timed Reload', text: 'Press R again inside the marked zone to finish a reload at once. A miss costs nothing.' },
  block: { title: 'Block', text: 'Melee sends gunner shots back and stops mortar blasts. Recharges in 4 seconds after a block.' },
} as const
export type UtilityId = keyof typeof UTILITIES
export const UTILITY = {
  finisherAt: 0.3, finisherHeal: 3, reviveTime: 3, momentumPerPoint: 0.3, overhealth: 15, overhealthTime: 4,
  shield: 25, shieldDelay: 5, shieldRate: 12, reloadFrom: 0.45, reloadTo: 0.68, blockTime: 0.3, blockCooldown: 4, blockReach: 2.8,
  shoveSpeed: 17, shoveTime: 0.3, shoveReach: 1.4,
}
