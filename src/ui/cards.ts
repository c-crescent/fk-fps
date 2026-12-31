import { CATEGORIES, statOf, UTILITIES } from '../content/upgrades'
import { KITS, type Kit, type KitId, type Tree } from '../content/kits'
import { statText, type Build, type Card } from '../sim/build'
import type { CardInput } from '../platform/input'
import type { World } from '../sim/world'
import { $ } from './dom'
import { NODES, picture, STAT_PICTURES, UTILITY_PICTURES } from './pictures'

export const nodePicture = (kit: Kit, id: string) => NODES[(Object.keys(KITS) as KitId[]).find((k) => KITS[k] === kit)!][id]!
/** A held trigger from the fight must not pick a card by accident. */
const GUARD = 350, SLIDE = 110

/** The upgrade choice. Works without a cursor: number keys, or move the mouse to a card and click. */
export class Cards {
  private readonly box = $('cards')
  private readonly row = $('card-row')
  private readonly owned = $('card-owned')
  private shown: Card[] | null = null
  private at = -1
  private slide = 0
  private since = 0

  /** `say` fills in the keys that a text names. */
  constructor(private pick: (index: number) => void, private say: (text: string) => string) {}

  /** Shows the world's current offer, or hides when there is none. */
  update(world: World, visible: boolean): void {
    const offer = visible ? world.offer : null
    if (offer === this.shown) return
    this.shown = offer; this.box.hidden = !offer
    document.body.classList.toggle('choosing', !!offer)
    if (!offer) return
    this.at = -1; this.slide = 0; this.since = performance.now()
    this.row.replaceChildren(...offer.map((c, i) => this.card(c, i, world.build)))
    this.have(world.build)
  }

  input(e: CardInput): void {
    if (!this.shown || performance.now() - this.since < GUARD) return
    if (e.digit !== undefined) { if (e.digit < this.shown.length) this.pick(e.digit); return }
    if (e.confirm) { if (this.at >= 0) this.pick(this.at); return }
    const last = this.shown.length - 1
    if (e.step) this.select(this.at < 0 ? (e.step > 0 ? 0 : last) : Math.max(0, Math.min(last, this.at + e.step)))
    if (e.slide) {
      this.slide = Math.max(-SLIDE * 2, Math.min(SLIDE * 2, this.slide + e.slide))
      if (this.at >= 0 || Math.abs(this.slide) > 20) this.select(this.slide < -SLIDE ? 0 : this.slide > SLIDE ? last : 1, false)
    }
  }

  private select(i: number, moveSlide = true): void {
    if (moveSlide) this.slide = (i - 1) * SLIDE * 1.5
    if (i === this.at) return
    this.at = i
    ;[...this.row.children].forEach((el, k) => el.classList.toggle('on', k === i))
  }

  /** Everything picked so far, below the cards. */
  private have(build: Build): void {
    const { kit } = build, item = (drawing: string, title: string) => { const el = document.createElement('span'); el.append(picture(drawing, 'tiny'), title); return el }
    const trees = (Object.keys(kit.trees) as Tree[]).flatMap((t) => build.taken(t).map((x) => item(nodePicture(kit, x.id), x.title)))
    const utilities = [...build.owned].map((id) => item(UTILITY_PICTURES[id], UTILITIES[id].title)), stats = document.createElement('p')
    const has = trees.length + utilities.length > 0, changes = build.changes().join(', ')
    stats.textContent = has || !changes ? changes : `You have ${changes}`
    this.owned.replaceChildren(...(has ? ['You have'] : []), ...trees, ...utilities, ...(stats.textContent ? [stats] : []))
  }

  private card(c: Card, i: number, build: Build): HTMLElement {
    const { kit } = build, fit = build.fit(c), el = document.createElement('div'), add = (tag: string, cls: string, text = '', to: HTMLElement = el) => {
      const n = to.appendChild(document.createElement(tag)); n.className = cls; n.textContent = text; return n
    }
    el.className = `card ${c.category}`
    const cat = add('span', 'cat', CATEGORIES[c.category]); if (fit.level) add('span', 'level', fit.level, cat)
    const pics = add('div', 'pics')
    if (c.type === 'stat') { pics.append(picture(STAT_PICTURES[c.up])); if (c.down) pics.append(picture(STAT_PICTURES[c.down], 'less')) }
    else pics.append(picture(c.type === 'tree' ? nodePicture(kit, c.id) : UTILITY_PICTURES[c.id]))
    add('h3', '', c.title)
    if (c.type !== 'stat') add('p', '', this.say(c.text))
    else {
      add('p', 'up', statText(c.up, statOf(c.up).up, kit))
      if (c.down) add('p', 'down', statText(c.down, -statOf(c.down).down, kit))
    }
    const row = add('div', 'fit'); row.append(...fit.on.map((id) => picture(nodePicture(kit, id), 'tiny')))
    const words = add('p', '', '', row); fit.text.forEach((t, k) => add(k % 2 ? 'b' : 'span', '', t, words))
    add('kbd', '', String(i + 1))
    return el
  }
}
