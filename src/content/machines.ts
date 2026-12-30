/**
 * Every fight rests on a push and a pull: melee machines drive you out of a spot, straight-shot ranged
 * machines stop you from simply running away. Other machines build on top of that pair and never replace it.
 */
export type Role = 'melee' | 'ranged' | 'heavy'
export type MachineKind = 'scrapper' | 'gunner'
export const ROLES: Record<MachineKind, Role> = { scrapper: 'melee', gunner: 'ranged' }

export type Group = Record<MachineKind, number>

export function hasFoundation(g: Group): boolean {
  const has = (role: Role) => (Object.keys(g) as MachineKind[]).some((k) => ROLES[k] === role && g[k] > 0)
  return has('melee') && has('ranged')
}

/** Who appears in each wave. Must always satisfy hasFoundation(). */
export const waveGroup = (n: number): Group => ({
  scrapper: Math.min(24, 3 + Math.floor((n - 1) * 1.6)),
  gunner: Math.min(10, Math.max(1, Math.floor(n * 0.75))),
})
