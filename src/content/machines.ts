/**
 * Every fight rests on a push and a pull: melee machines drive you out of a spot, straight-shot ranged
 * machines stop you from simply running away. Other machines build on top of that pair and never replace it.
 */
export type Role = 'melee' | 'ranged' | 'heavy'
export type MachineKind = 'scrapper' | 'gunner' | 'stomper' | 'ram' | 'mortar'
export const ROLES: Record<MachineKind, Role> = { scrapper: 'melee', gunner: 'ranged', stomper: 'heavy', ram: 'heavy', mortar: 'heavy' }

export type Group = Record<MachineKind, number>

export function hasFoundation(g: Group): boolean {
  const has = (role: Role) => (Object.keys(g) as MachineKind[]).some((k) => ROLES[k] === role && g[k] > 0)
  return has('melee') && has('ranged')
}

/** Spreads every kind evenly through a wave, so the push and the pull arrive together. */
export function arrivalOrder(g: Group): MachineKind[] {
  return (Object.keys(g) as MachineKind[])
    .flatMap((kind) => Array.from({ length: g[kind] }, (_, i) => ({ kind, at: (i + 0.5) / g[kind] })))
    .sort((a, b) => a.at - b.at).map((e) => e.kind)
}

/** Who appears in each wave. Must always satisfy hasFoundation(). */
export const waveGroup = (n: number): Group => ({
  scrapper: Math.min(24, 3 + Math.floor((n - 1) * 1.6)),
  gunner: Math.min(10, Math.max(1, Math.floor(n * 0.75))),
  stomper: n < 3 ? 0 : Math.min(3, 1 + Math.floor((n - 3) / 4)),
  ram: n < 5 ? 0 : Math.min(2, 1 + Math.floor((n - 5) / 4)),
  mortar: n < 7 ? 0 : Math.min(2, 1 + Math.floor((n - 7) / 5)),
})
