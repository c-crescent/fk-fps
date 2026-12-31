import { describe, expect, it } from 'vitest'
import { KITS, type KitId, type Tree } from '../src/content/kits'
import { STATS, UTILITIES, type StatId, type UtilityId } from '../src/content/upgrades'
import { Build, type Card } from '../src/sim/build'
import { Rng } from '../src/sim/rng'
import { NODES, STAT_PICTURES, UTILITY_PICTURES } from '../src/ui/pictures'

const kits = Object.keys(KITS) as KitId[], trees: Tree[] = ['weapon', 'special', 'movement']
const node = (category: Tree, id: string): Card => ({ type: 'tree', category, id, title: '', text: '' })
const utility = (id: UtilityId): Card => ({ type: 'utility', category: 'utility', id, title: '', text: '' })
const stat = (up: StatId, down?: StatId): Card => ({ type: 'stat', category: 'stats', title: '', up, down })
const make = (kit: KitId, ...cards: Card[]) => { const b = new Build(new Rng(1), KITS[kit]); cards.forEach((c) => b.take(c)); return b }
const says = (b: Build, c: Card) => b.fit(c).text.join('')

describe('pictures', () => {
  it('exist for every upgrade, with none left over', () => {
    for (const k of kits) expect(Object.keys(NODES[k]).sort()).toEqual(trees.flatMap((t) => KITS[k].trees[t].flatMap((v) => [v.id, ...v.next!.map((x) => x.id)])).sort())
    expect(Object.keys(UTILITY_PICTURES).sort()).toEqual(Object.keys(UTILITIES).sort()); expect(Object.keys(STAT_PICTURES).sort()).toEqual(Object.keys(STATS).sort())
  })
  it('are all different within a class, and drawn from sound numbers', () => {
    for (const k of kits) {
      const all = [...Object.values(NODES[k]), ...Object.values(UTILITY_PICTURES), ...Object.values(STAT_PICTURES)]
      expect(new Set(all).size).toBe(all.length); for (const p of all) expect(p).not.toMatch(/NaN|undefined|Infinity/)
    }
  })
})

describe('how a card fits', () => {
  it('names the level, what comes next and what it builds on', () => {
    const b = make('vector'), first = b.fit(node('weapon', 'railgun'))
    expect(first).toEqual({ level: 'Level 1 of 2', on: [], text: ['Changes your ', 'Rifle', '. Next level: ', 'Fork', ', ', 'Pierce', ' or ', 'Bounce'] })
    b.take(node('weapon', 'railgun'))
    expect(b.fit(node('weapon', 'railFork'))).toEqual({ level: 'Level 2 of 2', on: ['railgun'], text: ['Builds on your ', 'Railgun'] })
    b.take(node('weapon', 'railFork'))
    expect(b.fit({ type: 'stat', category: 'weapon', title: '', up: 'damage' })).toEqual({ level: 'Tree complete', on: ['railgun', 'railFork'], text: ['Your first change to this stat'] })
  })
  it('uses the names of each class', () => {
    expect(says(make('deadeye'), node('movement', 'rollTwo'))).toMatch(/^Changes your Dodge Roll\./); expect(says(make('reaver'), node('special', 'harvest'))).toMatch(/^Changes your Reap\./)
    expect(says(make('tinker'), node('special', 'cannon'))).toMatch(/^Changes your Turret\./)
  })
  it('says what a utility works with', () => {
    expect(says(make('vector'), utility('momentum'))).toBe('Works with your movement skill: Dash')
    expect(make('vector', node('movement', 'jetPack')).fit(utility('overhealth'))).toEqual({ on: ['jetPack'], text: ['Works with your movement skill: ', 'Jet Pack'] })
    expect(says(make('vector'), utility('block'))).toBe('Improves your Melee')
    expect(says(make('vector', utility('finisher'), stat('melee', 'damage')), utility('block'))).toBe('Improves your Melee, with Finisher and +12% melee damage and reach')
    expect(says(make('vector'), utility('revive'))).toBe('Works with every build')
  })
  it('adds up stats that were changed before', () => {
    expect(says(make('vector'), stat('melee', 'damage'))).toBe('Your first change to these stats')
    expect(says(make('vector', stat('damage', 'health')), stat('melee', 'damage'))).toBe('In total +2% weapon damage')
    expect(says(make('tinker', stat('magazine', 'reload')), stat('reload', 'magazine'))).toBe('In total +3% refuelling speed and +3% fuel')
  })
  it('has something to say about every card of long random runs', () => {
    for (const k of kits) for (let seed = 0; seed < 20; seed++) {
      const b = new Build(new Rng(seed), KITS[k]), rng = new Rng(seed + 99)
      for (let i = 0; i < 25; i++) {
        const cards = b.offer()
        for (const c of cards) { const f = b.fit(c); expect(f.text.join('')).not.toMatch(/undefined|NaN|[+−]0%/); for (const id of f.on) expect(NODES[k][id]).toBeTruthy() }
        b.take(cards[Math.floor(rng.next() * 3)]!)
      }
    }
  })
})
