import { CATEGORIES, statOf } from '../content/upgrades'
import type { Kit } from '../content/kits'
import { statText, type Card } from '../sim/build'
import type { CardInput } from '../platform/input'
import type { World } from '../sim/world'
import { $ } from './dom'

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
    this.row.replaceChildren(...offer.map((c, i) => this.card(c, i, world.build.kit)))
    const have = world.build.summary()
    this.owned.textContent = have.length ? `You have: ${have.join(', ')}` : ''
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

  private card(c: Card, i: number, kit: Kit): HTMLElement {
    const el = document.createElement('div'), add = (tag: string, cls: string, text: string) => {
      const n = el.appendChild(document.createElement(tag)); n.className = cls; n.textContent = text
    }
    el.className = `card ${c.category}`
    add('span', 'cat', CATEGORIES[c.category] + (c.type === 'tree' && c.from ? `: ${c.from}` : '')); add('h3', '', c.title)
    if (c.type !== 'stat') add('p', '', this.say(c.text))
    else {
      add('p', 'up', statText(c.up, statOf(c.up).up, kit))
      if (c.down) add('p', 'down', statText(c.down, -statOf(c.down).down, kit))
    }
    add('kbd', '', String(i + 1))
    return el
  }
}
