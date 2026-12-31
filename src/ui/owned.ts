import { CATEGORIES } from '../content/upgrades'
import type { World } from '../sim/world'
import { nodePicture } from './cards'
import { $ } from './dom'
import { picture, UTILITY_PICTURES } from './pictures'

/** The upgrades of the current run, on the pause screen: what you have and what it does. */
export function showOwned(world: World | null, say: (text: string) => string): void {
  const box = $('build'), line = $('owned')
  // In the target range there is only something to show after "Try a…"
  const hide = !world || (!world.fight && !world.build.summary().length)
  box.hidden = line.hidden = hide
  if (hide) return
  const { build } = world, { trees, utilities, stats } = build.overview(), over = world.deadFor >= 0 || world.wonFor >= 0
  const make = (tag: string, text: string, cls = '') => { const el = document.createElement(tag); el.textContent = text; el.className = cls; return el }
  const group = (title: string, ...items: HTMLElement[]) => { const el = document.createElement('section'); el.append(make('h3', title), ...items); return el }
  const entry = (drawing: string, title: string, text: string) => { const el = document.createElement('div'), words = document.createElement('div'); words.append(make('b', title), make('p', say(text))); el.className = 'entry'; el.append(picture(drawing, 'small'), words); return el }
  const none = 'No upgrades yet. You choose one after every wave.'
  const parts = [
    ...trees.map((t) => group(build.kit.names[t.tree], ...t.taken.map((n) => entry(nodePicture(build.kit, n.id), n.title, n.text)))),
    ...(utilities.length ? [group(CATEGORIES.utility, ...utilities.map((u) => entry(UTILITY_PICTURES[u.id], u.title, u.text)))] : []),
  ]
  if (stats.length) {
    const list = document.createElement('ul')
    // Gains first
    list.append(...[...stats].sort((a, b) => +b.good - +a.good).map((s) => make('li', s.text, s.good ? 'up' : 'down')))
    parts.push(group(CATEGORIES.stats, list))
  }
  box.replaceChildren(make('h2', over ? 'Your last build' : 'Your build'), make('p', build.kit.title, 'soft'), ...(parts.length ? parts : [make('p', none)]))
  box.scrollTop = 0
  const have = build.summary()
  line.textContent = have.length ? `Upgrades: ${have.join(', ')}` : none
}
