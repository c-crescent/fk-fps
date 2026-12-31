import type { Tuning } from '../content/tuning'
import { KITS, kitNumbers, type Kit, type KitId, type Tree } from '../content/kits'
import { isStat, isUtility, LEAST, SHORTEST, statOf, TRADED, UTILITIES, type Category, type StatId, type TreeNode, type UtilityId } from '../content/upgrades'
import type { Rng } from './rng'

export type Card = { category: Category; title: string } & (
  | { type: 'utility'; id: UtilityId; text: string }
  | { type: 'tree'; category: Tree; id: string; text: string; /** The variant it builds on. */ from?: string }
  | { type: 'stat'; up: StatId; down?: StatId })

/** How a card fits what you already have. `text` alternates between plain words and names to stress. */
export interface Fit { level?: string; /** Tree nodes it builds on, in order. */ on: string[]; text: string[] }
/** What the shared utilities act on. The others work with every build. */
const MELEE: UtilityId[] = ['knockback', 'finisher', 'block'], MOVING: UtilityId[] = ['momentum', 'overhealth']
/** Names with a last word before the final one, alternating like `Fit.text`: "Fork", ", ", "Pierce", " or ", "Bounce". */
const names = (list: string[], last: string): string[] => list.flatMap((x, i) => i === 0 ? [x] : [i === list.length - 1 ? ` ${last} ` : ', ', x])

const ALL: Category[] = ['weapon', 'special', 'movement', 'utility', 'stats']
export const CARDS = 3
/** A category may be left out this many times in a row; then it has to come. */
export const MOST_MISSED = 2

const percent = (v: number) => `${Math.round(v * 100)}%`
/** "+5% weapon damage", "4% longer special cooldown". */
export function statText(id: StatId, change: number, kit?: Kit): string {
  const s = statOf(id), size = Math.abs(change), label = kit?.words?.[id] ?? s.label
  if (s.how === 'shorter') return `${percent(size)} ${change > 0 ? 'shorter' : 'longer'} ${label}`
  return `${change > 0 ? '+' : '−'}${id === 'health' ? Math.round(size * 100) : percent(size)} ${label}`
}

/** A build as plain data, with everything that decides which cards come next. */
export interface BuildState {
  picks: number; owned: UtilityId[]; sums: [StatId, number][]
  paths: Record<Tree, string[]>; seen: Record<Tree, string[]>
  missed: Record<Category, number>; lastUtility: UtilityId | null; rng: number
}
const TREE_IDS: Tree[] = ['weapon', 'special', 'movement']
const copy = (t: Record<Tree, string[]>): Record<Tree, string[]> => ({ weapon: [...t.weapon], special: [...t.special], movement: [...t.movement] })

/** Everything picked during one run, which cards come next, and what it all does to the numbers. */
export class Build {
  readonly owned = new Set<UtilityId>()
  /** Sum of all changes per stat, as a fraction of the base; positive is always good. */
  private readonly sums = new Map<StatId, number>()
  private readonly missed: Record<Category, number> = { weapon: 0, special: 0, movement: 0, utility: 0, stats: 0 }
  private lastUtility: UtilityId | null = null
  picks = 0
  /** Tree nodes taken, in order: the variant, then its branch. */
  private readonly paths: Record<Tree, string[]> = { weapon: [], special: [], movement: [] }
  /** Nodes already shown at the current level of each tree. */
  private readonly seen: Record<Tree, string[]> = { weapon: [], special: [], movement: [] }

  private readonly own = {} as Tuning

  constructor(private rng: Rng, readonly kit: Kit = KITS.vector) {}

  state(): BuildState {
    return { picks: this.picks, owned: [...this.owned], sums: [...this.sums], paths: copy(this.paths), seen: copy(this.seen), missed: { ...this.missed }, lastUtility: this.lastUtility, rng: this.rng.state }
  }
  /** Turns a fresh build into a saved one. */
  restore(s: BuildState): void {
    this.picks = s.picks; this.lastUtility = s.lastUtility; this.rng.state = s.rng
    for (const id of s.owned) this.owned.add(id)
    for (const [id, sum] of s.sums) this.sums.set(id, sum)
    Object.assign(this.paths, copy(s.paths)); Object.assign(this.seen, copy(s.seen)); Object.assign(this.missed, s.missed)
  }
  /** Whether a saved build is whole and everything in it still exists for this class. Throws or returns false if not. */
  static fits(s: BuildState, kit: KitId): boolean {
    return [s.picks, s.rng, ...ALL.map((c) => s.missed[c])].every(Number.isFinite)
      && s.owned.every(isUtility) && (s.lastUtility === null || isUtility(s.lastUtility))
      && s.sums.every(([id, sum]) => isStat(id) && Number.isFinite(sum))
      && TREE_IDS.every((tree) => {
        let next = KITS[kit].trees[tree]
        for (const id of s.paths[tree]) { const n = next.find((x) => x.id === id); if (!n) return false; next = n.next ?? [] }
        return s.seen[tree].every((id) => next.some((n) => n.id === id))
      })
  }

  has(id: UtilityId): boolean { return this.owned.has(id) }
  path(tree: Tree): readonly string[] { return this.paths[tree] }
  sum(id: StatId): number { return this.sums.get(id) ?? 0 }

  /** Fills `out` with the base numbers changed by everything owned. The base can be edited live. */
  apply(live: Tuning, out: Tuning): void {
    const base = kitNumbers(this.kit, live, this.own)
    Object.assign(out, base)
    for (const [id, sum] of this.sums) {
      const s = statOf(id)
      for (const key of s.keys) {
        const v = s.how === 'more' ? base[key] * (1 + sum) : s.how === 'faster' ? base[key] / (1 + sum) : base[key] * (1 - sum)
        out[key] = s.whole ? Math.round(v) : v
      }
    }
    if (this.has('doubleJump')) out.airJumps = base.airJumps + 1
  }

  /** Three cards from three different categories. Categories left out twice in a row come first. */
  offer(): Card[] {
    const open = this.shuffle(ALL.filter((c) => c !== 'utility' || this.free().length > 0))
    const chosen = [...open.filter((c) => this.missed[c] >= MOST_MISSED), ...open.filter((c) => this.missed[c] < MOST_MISSED)].slice(0, CARDS)
    for (const c of ALL) this.missed[c] = chosen.includes(c) ? 0 : this.missed[c] + 1
    return this.shuffle(chosen).map((c) => this.card(c))
  }

  take(card: Card): void {
    this.picks++
    if (card.type === 'tree') { this.paths[card.category].push(card.id); this.seen[card.category] = []; return }
    if (card.type === 'utility') { this.owned.add(card.id); return }
    this.change(card.up, statOf(card.up).up)
    if (card.down) this.change(card.down, -statOf(card.down).down)
  }

  /** Tree nodes taken so far: the variant, then its branch. */
  taken(tree: Tree): TreeNode[] { return this.walk(tree).taken }

  /** What a card builds on, changes or leads to, given everything picked so far. */
  fit(card: Card): Fit {
    if (card.type === 'tree') {
      const { taken, next } = this.walk(card.category), after = next.find((x) => x.id === card.id)?.next ?? []
      const level = `Level ${taken.length + 1} of ${taken.length + (after.length ? 2 : 1)}`
      if (taken.length) return { level, on: taken.map((x) => x.id), text: ['Builds on your ', ...names(taken.map((x) => x.title), 'and')] }
      return { level, on: [], text: ['Changes your ', this.skill(card.category), '. Next level: ', ...names(after.map((x) => x.title), 'or')] }
    }
    if (card.type === 'utility') {
      if (MELEE.includes(card.id)) {
        const also = [...MELEE.filter((id) => this.has(id)).map((id) => UTILITIES[id].title as string), ...(this.sum('melee') > 0.001 ? [statText('melee', this.sum('melee'), this.kit)] : [])]
        return { on: [], text: ['Improves your ', 'Melee', ...(also.length ? [', with ', ...names(also, 'and')] : [])] }
      }
      if (MOVING.includes(card.id)) {
        const taken = this.taken('movement')
        return { on: taken.map((x) => x.id), text: ['Works with your movement skill: ', ...(taken.length ? names(taken.map((x) => x.title), 'and') : [this.skill('movement')])] }
      }
      return card.id === 'timedReload' ? { on: [], text: ['Works with your ', this.skill('weapon')] } : { on: [], text: ['Works with every build'] }
    }
    // Stats: what they add up to, where an earlier card already changed them
    const changes: [StatId, number][] = [[card.up, statOf(card.up).up]]
    if (card.down) changes.push([card.down, -statOf(card.down).down])
    const totals = changes.filter(([id]) => Math.abs(this.sum(id)) > 0.001).map(([id, by]) => {
      const sum = this.sum(id) + by
      return Math.abs(sum) > 0.001 ? statText(id, sum, this.kit) : `normal ${this.kit.words?.[id] ?? statOf(id).label}`
    })
    const total = totals.length ? ['In total ', ...names(totals, 'and')] : [`Your first change to ${changes.length > 1 ? 'these stats' : 'this stat'}`]
    const on = card.category === 'stats' ? [] : this.taken(card.category as Tree).map((x) => x.id)
    return { level: card.category === 'stats' ? undefined : 'Tree complete', on, text: total }
  }
  /** The skill a tree changes, by its name without upgrades. */
  private skill(tree: Tree): string { return tree === 'movement' ? this.kit.move : this.kit.names[tree] }

  /** What the run has collected so far, for display. */
  summary(): string[] {
    const { trees, utilities, stats } = this.overview()
    return [...trees.flatMap((t) => t.taken.map((n) => n.title)), ...utilities.map((u) => u.title), ...stats.map((s) => s.text)]
  }
  /** The same in its parts, with what each upgrade does. Trees without an upgrade are left out. */
  overview(): { trees: { tree: Tree; taken: TreeNode[] }[]; utilities: { id: UtilityId; title: string; text: string }[]; stats: { id: StatId; text: string; good: boolean }[] } {
    return {
      trees: (Object.keys(this.kit.trees) as Tree[]).map((tree) => ({ tree, taken: this.taken(tree) })).filter((t) => t.taken.length),
      utilities: [...this.owned].map((id) => ({ id, ...UTILITIES[id] })),
      stats: [...this.sums].filter(([, v]) => Math.abs(v) > 0.001).map(([id, v]) => ({ id, text: statText(id, v, this.kit), good: v > 0 })),
    }
  }
  /** Every changed stat with its total. */
  changes(): string[] { return this.overview().stats.map((s) => s.text) }

  private change(id: StatId, by: number): void { this.sums.set(id, this.sum(id) + by) }
  private canRaise(id: StatId): boolean { const s = statOf(id); return s.how !== 'shorter' || this.sum(id) + s.up <= SHORTEST + 1e-9 }
  private canLower(id: StatId): boolean { const s = statOf(id); return this.sum(id) - s.down >= (s.least ?? LEAST) - 1e-9 }

  /** What has been taken in a tree and what can come next. */
  private walk(tree: Tree): { taken: TreeNode[]; next: TreeNode[] } {
    const taken: TreeNode[] = []
    let next = this.kit.trees[tree]
    for (const id of this.paths[tree]) { const n = next.find((x) => x.id === id)!; taken.push(n); next = n.next ?? [] }
    return { taken, next }
  }
  /** One option at a time: all of them are shown before any comes back, and never the same one twice in a row. */
  private treeCard(tree: Tree): Card | null {
    const { taken, next } = this.walk(tree)
    if (!next.length) return null
    if (next.every((n) => this.seen[tree].includes(n.id))) this.seen[tree] = this.seen[tree].slice(-1)
    const n = this.pick(next.filter((x) => !this.seen[tree].includes(x.id)))
    this.seen[tree].push(n.id)
    return { type: 'tree', category: tree, id: n.id, title: n.title, text: n.text, from: taken.at(-1)?.title }
  }

  /** Would this shared card do nothing for the class as it is now? */
  private useless(id: StatId | UtilityId): boolean {
    return !!this.kit.useless?.some((u) => (!u.node || this.owns(u.node)) && ([...u.stats, ...u.utilities] as string[]).includes(id))
  }
  private owns(node: string): boolean { return Object.values(this.paths).some((p) => p.includes(node)) }
  private free(): UtilityId[] { return (Object.keys(UTILITIES) as UtilityId[]).filter((id) => !this.owned.has(id) && !this.useless(id)) }

  private card(category: Category): Card {
    if (category === 'utility') {
      const free = this.free()
      // One you just turned down does not come straight back
      const id = this.pick(free.length > 1 ? free.filter((i) => i !== this.lastUtility) : free)
      this.lastUtility = id
      return { type: 'utility', category, id, title: UTILITIES[id].title, text: UTILITIES[id].text }
    }
    if (category === 'stats') {
      const traded = TRADED.filter((id) => !this.useless(id)), up = this.pick(traded.filter((id) => this.canRaise(id)))
      return { type: 'stat', category, title: 'Trade-off', up, down: this.pick(traded.filter((id) => id !== up && this.canLower(id))) }
    }
    const node = this.treeCard(category)
    if (node) return node
    const { instead } = this.kit, list = instead?.tree === category && this.owns(instead.node) ? instead.stats : this.kit.improvements[category], free = list.filter((id) => this.canRaise(id))
    return { type: 'stat', category, title: this.kit.names[category], up: this.pick(free.length ? free : list) }
  }

  private pick<T>(list: readonly T[]): T { return list[Math.floor(this.rng.next() * list.length)]! }
  private shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(this.rng.next() * (i + 1)); [list[i], list[j]] = [list[j]!, list[i]!] }
    return list
  }
}
