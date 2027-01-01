/**
 * Every fight rests on a push and a pull: melee machines drive you out of a spot, straight-shot ranged
 * machines stop you from simply running away. Other machines build on top of that pair and never replace it.
 */
export type Role = 'melee' | 'ranged' | 'heavy' | 'air'
/** Every kind, in the order the 'kill' event numbers them. */
export const KINDS = ['scrapper', 'gunner', 'stomper', 'ram', 'mortar', 'kestrel', 'squib', 'lancer', 'magnet', 'adder', 'scorcher', 'sniper', 'shrike', 'swordmaster'] as const
export type MachineKind = (typeof KINDS)[number]
export const ROLES: Record<MachineKind, Role> = { scrapper: 'melee', gunner: 'ranged', stomper: 'heavy', ram: 'heavy', mortar: 'heavy', kestrel: 'heavy', squib: 'melee', lancer: 'ranged', magnet: 'heavy', adder: 'heavy', scorcher: 'heavy', sniper: 'ranged', shrike: 'air', swordmaster: 'heavy' }

export type Group = Record<MachineKind, number>
const group = (some: Partial<Group>): Group => ({ ...(Object.fromEntries(KINDS.map((k) => [k, 0])) as Group), ...some })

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
export const THREAT: Record<MachineKind, number> = { scrapper: 1, gunner: 2, stomper: 6, ram: 6, mortar: 5, kestrel: 8, squib: 2, lancer: 3, magnet: 6, adder: 9, scorcher: 5, sniper: 3, shrike: 2, swordmaster: 10 }
export const threatOf = (g: Group): number => (Object.keys(g) as MachineKind[]).reduce((sum, k) => sum + g[k] * THREAT[k], 0)

/**
 * Points per wave. Every STEEP_EVERY waves there is a steep step, which is when new machines arrive. Both kinds of step
 * grow each time round, because the player's upgrades add up too: difficulty ramps instead of rising in a straight line.
 */
export const FIRST = 6, STEEP_EVERY = 3
const GENTLE = { start: 3, grow: 2 }, STEEP = { start: 8, grow: 4 }
export function waveStep(n: number): number {
  if (n >= CYCLE_2) return waveBudget(n) - waveBudget(n - 1)
  const round = Math.floor(n / STEEP_EVERY)
  return n % STEEP_EVERY === 0 ? STEEP.start + STEEP.grow * (round - 1) : GENTLE.start + GENTLE.grow * round
}
export function waveBudget(n: number): number {
  return n >= CYCLE_2 ? threatOf(waveGroup(n)) : formula(n)
}
function formula(n: number): number {
  let points = FIRST
  for (let i = 2; i <= n; i++) points += waveStep(i)
  return points
}

/** First wave of each big machine, and the most of it in one wave. New ones always arrive on a steep wave. */
const HEAVIES = [{ kind: 'stomper', from: 3, most: 3 }, { kind: 'ram', from: 6, most: 3 }, { kind: 'mortar', from: 9, most: 3 }] as const
/** At most this share of the points goes to big machines, so the push and pull never thins out. */
const HEAVY_SHARE = 0.6

/**
 * Cycles 2 and 3 are written out by hand. The formula below was made for nine waves: past them the big machines are at their most, and
 * everything it adds becomes Scrappers and Gunners. At most three big kinds share a wave, because only one of them attacks at a time.
 */
export const CYCLE_2 = 10
const PLAN: Group[] = [
  { scrapper: 16, gunner: 8, ram: 2, mortar: 2 },
  { scrapper: 19, gunner: 8, stomper: 3, mortar: 1 },
  { scrapper: 16, gunner: 10, squib: 3, ram: 3, mortar: 2 },
  { scrapper: 15, gunner: 10, squib: 6, stomper: 3, mortar: 2 },
  { scrapper: 14, gunner: 8, squib: 7, stomper: 3, ram: 3 },
  { scrapper: 21, gunner: 11, squib: 6, lancer: 2, ram: 3, mortar: 3 },
  { scrapper: 20, gunner: 10, squib: 7, lancer: 4, stomper: 3, mortar: 3 },
  { scrapper: 19, gunner: 9, squib: 8, lancer: 5, stomper: 3, ram: 3 },
  { scrapper: 32, gunner: 13, squib: 10, lancer: 6, ram: 3, magnet: 1 },
  // Cycle 3. Each new machine arrives in the first wave of a room, so all three get a room of their own to be learned in
  { scrapper: 22, gunner: 10, squib: 6, lancer: 3, scorcher: 1, ram: 3 },
  { scrapper: 22, gunner: 10, squib: 6, lancer: 4, scorcher: 2, mortar: 3 },
  { scrapper: 24, gunner: 10, squib: 8, lancer: 4, scorcher: 3, stomper: 3 },
  { scrapper: 24, gunner: 9, squib: 7, lancer: 4, sniper: 2, scorcher: 3, ram: 3 },
  { scrapper: 25, gunner: 10, squib: 7, lancer: 4, sniper: 3, scorcher: 3, mortar: 3 },
  { scrapper: 26, gunner: 10, squib: 8, lancer: 4, sniper: 4, scorcher: 3, stomper: 3 },
  { scrapper: 26, gunner: 10, squib: 7, lancer: 4, sniper: 3, shrike: 4, scorcher: 3, ram: 3 },
  { scrapper: 24, gunner: 10, squib: 8, lancer: 4, sniper: 4, shrike: 6, scorcher: 3, mortar: 3 },
  { scrapper: 28, gunner: 12, squib: 8, lancer: 5, sniper: 4, shrike: 10, scorcher: 3, magnet: 1 },
].map((g) => group({ kestrel: 1, ...g }))

/** Who appears in each wave, counted without the bosses. Spends the budget exactly and always satisfies hasFoundation(). */
export function waveGroup(n: number): Group {
  // Past the last designed wave, the last three take turns
  if (n >= CYCLE_2) return PLAN[n < CYCLE_2 + PLAN.length ? n - CYCLE_2 : PLAN.length - 3 + ((n - CYCLE_2) % 3)]!
  const g = group({}), budget = waveBudget(n)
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
