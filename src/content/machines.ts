/**
 * Every fight rests on a push and a pull: melee machines drive you out of a spot, straight-shot ranged
 * machines stop you from simply running away. Other machines build on top of that pair and never replace it.
 */
export type Role = 'melee' | 'ranged' | 'heavy'
export type MachineKind = 'scrapper' | 'gunner' | 'stomper' | 'ram' | 'mortar' | 'kestrel'
export const ROLES: Record<MachineKind, Role> = { scrapper: 'melee', gunner: 'ranged', stomper: 'heavy', ram: 'heavy', mortar: 'heavy', kestrel: 'heavy' }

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
export const THREAT: Record<MachineKind, number> = { scrapper: 1, gunner: 2, stomper: 6, ram: 6, mortar: 5, kestrel: 8 }
export const threatOf = (g: Group): number => (Object.keys(g) as MachineKind[]).reduce((sum, k) => sum + g[k] * THREAT[k], 0)

/**
 * Points per wave. Every STEEP_EVERY waves there is a steep step, which is when new machines arrive. Both kinds of step
 * grow each time round, because the player's upgrades add up too: difficulty ramps instead of rising in a straight line.
 */
export const FIRST = 6, STEEP_EVERY = 3
const GENTLE = { start: 3, grow: 2 }, STEEP = { start: 8, grow: 4 }
export function waveStep(n: number): number {
  const round = Math.floor(n / STEEP_EVERY)
  return n % STEEP_EVERY === 0 ? STEEP.start + STEEP.grow * (round - 1) : GENTLE.start + GENTLE.grow * round
}
export function waveBudget(n: number): number {
  let points = FIRST
  for (let i = 2; i <= n; i++) points += waveStep(i)
  return points
}

/** First wave of each big machine, and the most of it in one wave. New ones always arrive on a steep wave. */
const HEAVIES = [{ kind: 'stomper', from: 3, most: 3 }, { kind: 'ram', from: 6, most: 3 }, { kind: 'mortar', from: 9, most: 3 }] as const
/** At most this share of the points goes to big machines, so the push and pull never thins out. */
const HEAVY_SHARE = 0.6

/** Who appears in each wave. Spends the budget exactly and always satisfies hasFoundation(). */
export function waveGroup(n: number): Group {
  const g: Group = { scrapper: 0, gunner: 0, stomper: 0, ram: 0, mortar: 0, kestrel: 0 }, budget = waveBudget(n)
  // Newest first, so each one is the focus until the next arrives. It debuts alone and gains at most one per wave.
  const shop = HEAVIES.filter((h) => n >= h.from).sort((a, b) => b.from - a.from)
  let left = budget * HEAVY_SHARE
  for (let bought = true; bought;) {
    bought = false
    for (const h of shop) if (g[h.kind] < Math.min(h.most, 1 + n - h.from) && THREAT[h.kind] <= left) { g[h.kind]++; left -= THREAT[h.kind]; bought = true }
  }
  // The rest is about two Scrappers for every Gunner
  const rest = budget - threatOf(g)
  g.gunner = Math.max(1, Math.floor(rest / (2 * THREAT.scrapper + THREAT.gunner)))
  g.scrapper = (rest - g.gunner * THREAT.gunner) / THREAT.scrapper
  return g
}
