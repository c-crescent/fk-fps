import type { Tuning } from '../content/tuning'
import type { World } from '../sim/world'
import { $ } from './dom'

/** Only touches the page when a value really changed; page updates are a common cause of dropped frames. */
export class Hud {
  private readonly last = new Map<HTMLElement, string>()
  private readonly cross = [...$('cross').children] as HTMLElement[]
  private readonly mark = $('hitmark')
  private readonly reloadBar = $('reloadbar'); private readonly reloadFill = this.reloadBar.firstElementChild as HTMLElement
  private readonly dashFill = $('dash').querySelector('b')!
  private readonly el = { kills: $('kills'), accuracy: $('accuracy'), weak: $('weak'), rounds: $('rounds'), mag: $('magsize'), ammo: $('ammo') }
  private gap = -1; private markTime = 0; private markShown = 0; private dash = -1; private reload = -1

  private text(el: HTMLElement, v: string): void { if (this.last.get(el) !== v) { this.last.set(el, v); el.textContent = v } }

  hit(kind: 'hit' | 'weak' | 'kill'): void {
    if (kind !== 'kill' && this.markTime > 0.1 && this.mark.className === 'kill') return
    this.mark.className = kind; this.markTime = kind === 'kill' ? 0.28 : 0.14
  }

  update(world: World, t: Tuning, dt: number): void {
    const { stats: s, weapon: w, player: p } = world, e = this.el
    this.text(e.kills, String(s.kills)); this.text(e.weak, String(s.weakHits))
    this.text(e.accuracy, s.shots ? `${Math.round((100 * s.hits) / s.shots)}%` : '–')
    this.text(e.rounds, String(w.ammo)); this.text(e.mag, `/ ${t.magazine}`)
    e.ammo.classList.toggle('low', w.ammo <= t.magazine * 0.2)

    const pxPerDegree = window.innerHeight / (2 * Math.atan(Math.tan((t.fov * Math.PI) / 360) * (9 / 16)) * (180 / Math.PI))
    const gap = 8 + Math.round(w.spreadDegrees(t) * pxPerDegree * 2) / 2
    if (gap !== this.gap) {
      this.gap = gap
      this.cross[0]!.style.transform = `translateX(${-gap}px)`; this.cross[1]!.style.transform = `translateX(${gap}px)`
      this.cross[2]!.style.transform = `translateY(${-gap}px)`; this.cross[3]!.style.transform = `translateY(${gap}px)`
    }
    this.markTime = Math.max(0, this.markTime - dt)
    const shown = Math.min(1, Math.round(this.markTime * 100) / 8)
    if (shown !== this.markShown) { this.markShown = shown; this.mark.style.opacity = String(shown) }

    const dash = Math.round((1 - Math.min(1, p.dashCooldown / (t.dashCooldown + t.dashTime || 1))) * 40) / 40
    if (dash !== this.dash) { this.dash = dash; this.dashFill.style.transform = `scaleX(${dash})` }
    const reload = w.reloading > 0 ? Math.max(0.01, Math.round((1 - w.reloading / t.reloadTime) * 60) / 60) : 0
    if (reload !== this.reload) {
      this.reload = reload
      this.reloadBar.style.visibility = reload ? 'visible' : 'hidden'
      this.reloadFill.style.transform = `scaleX(${reload})`
    }
  }
}
