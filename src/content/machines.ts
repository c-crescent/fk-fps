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

/**
 * How much pressure one machine adds, with a Scrapper as 1. Weighs how long it takes to destroy, how hard it hits
 * and how much it dictates where you go. Everything that sizes a fight counts in these points, never in heads.
 */
export const THREAT: Record<MachineKind, number> = { scrapper: 1, gunner: 2, stomper: 6, ram: 6, mortar: 5 }
export const threatOf = (g: Group): number => (Object.keys(g) as MachineKind[]).reduce((sum, k) => sum + g[k] * THREAT[k], 0)

/** Points per wave: gentle steps, with a steep one every STEEP_EVERY waves, which is when new machines arrive. */
export const FIRST = 6, GENTLE = 3, STEEP = 8, STEEP_EVERY = 3
export const waveBudget = (n: number): number => FIRST + (n - 1) * GENTLE + Math.floor(n / STEEP_EVERY) * (STEEP - GENTLE)

/** First wave of each big machine, and the most of it in one wave. New ones always arrive on a steep wave. */
const HEAVIES = [{ kind: 'stomper', from: 3, most: 3 }, { kind: 'ram', from: 6, most: 2 }, { kind: 'mortar', from: 9, most: 2 }] as const
/** At most this share of the points goes to big machines, so the push and pull always stays the core. */
const HEAVY_SHARE = 0.5

/** Who appears in each wave. Spends the budget exactly and always satisfies hasFoundation(). */
export function waveGroup(n: number): Group {
  const g: Group = { scrapper: 0, gunner: 0, stomper: 0, ram: 0, mortar: 0 }, budget = waveBudget(n)
  // A new machine is bought first, and only one of it; then the others in turn
  const shop = HEAVIES.filter((h) => n >= h.from).sort((a, b) => Number(b.from === n) - Number(a.from === n))
  let left = budget * HEAVY_SHARE
  for (let bought = true; bought;) {
    bought = false
    for (const h of shop) if (g[h.kind] < (h.from === n ? 1 : h.most) && THREAT[h.kind] <= left) { g[h.kind]++; left -= THREAT[h.kind]; bought = true }
  }
  // The rest is about two Scrappers for every Gunner
  const rest = budget - threatOf(g)
  g.gunner = Math.max(1, Math.floor(rest / (2 * THREAT.scrapper + THREAT.gunner)))
  g.scrapper = (rest - g.gunner * THREAT.gunner) / THREAT.scrapper
  return g
}
