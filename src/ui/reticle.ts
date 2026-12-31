import { ARMS } from '../content/reaver'
import type { Tuning } from '../content/tuning'
import { RIFLE, UTILITY } from '../content/upgrades'
import { SwordArm } from '../sim/arms'
import { Revolver } from '../sim/revolver'
import { Shotgun } from '../sim/shotgun'
import type { World } from '../sim/world'
import { $ } from './dom'

/** rest: only waiting. busy: filling or draining. ready: can be used, or nearly out. */
export type Level = 'rest' | 'busy' | 'ready'
/** One curved row at the crosshair: one bar per part, each 0 to 1, from left to right. */
export interface Row { id: string; parts: number[]; level: Level; notch?: number; zone?: [number, number] }

/**
 * One rule for every class and every build, so nothing at the crosshair ever moves or goes missing because of an upgrade:
 * above is the right mouse button, below is Shift, a reload is a circle of its own inside them, and Q stays in its corner.
 * A row shows one thing at a time.
 */

/** The circle: a reload while it lasts. With two shotguns each has its own half. */
export function reloadRing(world: World): Row | null {
  const w = world.weapon, guns = w.twin ? [w.twin, w] : [w]
  if (w.stowed || !guns.some((g) => g.reloading > 0)) return null
  return { id: 'reload', parts: guns.map((g) => g.reloading > 0 ? Math.max(0.01, g.reloaded) : 0), level: 'busy', ...(w.timed && { zone: [UTILITY.reloadFrom, UTILITY.reloadTo] as [number, number] }) }
}

/** Above: what the right mouse button does, unless that is simply ready. */
export function powerRow(world: World): Row | null {
  const r = world.rifle
  if (r.altName === 'Railgun') return r.charge > 0 ? { id: 'railgun', parts: [r.charge], level: r.charge >= 1 ? 'ready' : r.canRail ? 'busy' : 'rest', notch: RIFLE.railLeast } : null
  if (r.altName === 'Charge') return r instanceof Revolver && r.scope > 0 ? { id: 'charge', parts: [r.charge], level: r.charge >= 1 ? 'ready' : 'busy' } : null
  // One part per missile: they fill as you mark and empty as the missiles land. The wait only starts after that
  if (r.salvo.aiming || r.salvo.out) {
    const n = r.salvo.count, most = RIFLE.volleyMarks
    return { id: 'volley', parts: Array.from({ length: most }, (_, i) => i < n ? 1 : 0), level: r.salvo.aiming && n >= most ? 'ready' : 'busy' }
  }
  if (r.active > 0 || r.cooldown > 0) return { id: 'lock', parts: [r.altReady], level: r.active <= 0 ? 'rest' : r.altReady < 0.25 ? 'ready' : 'busy' }
  const arm = r instanceof Shotgun ? r.arm : null
  if (!arm || arm.wait <= 0) return null
  // Dash Cut, Throw or Vault. The shield's own health is above yours
  return { id: 'trick', parts: [Math.max(0, 1 - arm.wait / (arm instanceof SwordArm ? ARMS.dashWait : arm.trick === 'Vault' ? ARMS.vaultWait : ARMS.throwWait))], level: 'rest' }
}

/** Below: the movement skill. What it is doing, or else its charges and how far the next one is. `changed`: one was just used or just came back. */
export function movementRow(world: World, t: Tuning, changed: boolean): Row | null {
  const m = world.player.moves, now = m.now(t)
  // The wait only starts once all of this is over, so the two never want the row together
  if (now) return { id: now.kind, parts: [Math.min(1, now.left)], level: now.kind === 'fuel' && !m.thrusting ? 'rest' : now.kind === 'again' || now.left < 0.25 ? 'ready' : 'busy' }
  if (m.stock >= m.most && !changed) return null
  const part = m.stock >= m.most || m.busy ? 0 : m.ready(t) * m.most - m.stock
  return { id: 'moves', parts: Array.from({ length: m.most }, (_, i) => i < m.stock ? 1 : i === m.stock ? Math.max(0, Math.min(1, part)) : 0), level: changed ? 'ready' : 'rest' }
}

const HALF = 40, GAP = 5, STEPS = 60, NS = 'http://www.w3.org/2000/svg'
type Place = 'above' | 'below' | 'around'
/** A curve around the middle, in degrees from straight up, clockwise. */
const arc = (r: number, from: number, to: number): string => {
  const at = (deg: number) => `${(Math.sin((deg * Math.PI) / 180) * r).toFixed(1)} ${(Math.cos((deg * Math.PI) / 180) * -r).toFixed(1)}`
  const middle = (from + to) / 2, way = to > from ? 1 : 0
  // In two pieces, because one cannot close a circle
  return `M${at(from)}A${r} ${r} 0 0 ${way} ${at(middle)}A${r} ${r} 0 0 ${way} ${at(to)}`
}
/** Where part `i` of `n` starts and ends. Rows go from left to right; the circle starts at the top, and two halves both run down. */
const span = (place: Place, i: number, n: number): [number, number] => {
  if (place === 'around') return n === 1 ? [0, 360] : i === 0 ? [-GAP, GAP - 180] : [GAP, 180 - GAP]
  const wide = (HALF * 2 - GAP * (n - 1)) / n, from = -HALF + i * (wide + GAP)
  return place === 'above' ? [from, from + wide] : [180 - from, 180 - from - wide]
}

class ArcView {
  private readonly group: SVGGElement
  private readonly paths: SVGPathElement[]
  private shown = ''; private look = ''
  constructor(svg: Element, private place: Place) {
    this.group = svg.appendChild(document.createElementNS(NS, 'g'))
    this.paths = ['track', 'zone', 'fill', 'notch'].map((c) => { const p = this.group.appendChild(document.createElementNS(NS, 'path')); p.setAttribute('class', c); return p })
  }
  /** Without a row it fades out as it was. */
  show(row: Row | null, r: number): void {
    const look = row ? `${row.id} ${row.level}` : 'off'
    if (look !== this.look) {
      this.look = look
      if (row) { this.group.dataset.row = row.id; this.group.dataset.level = row.level } else this.group.dataset.level = 'off'
    }
    if (!row) return
    const values = row.parts.map((v) => Math.round(v * STEPS) / STEPS), key = `${r} ${values} ${row.notch} ${row.zone}`
    if (key === this.shown) return
    this.shown = key
    const { zone, notch } = row, spans = values.map((_, i) => span(this.place, i, values.length))
    const draw = (part: (i: number) => [number, number] | null) => spans.map(([a, b], i) => { const p = part(i); return p ? arc(r, a + (b - a) * p[0], a + (b - a) * p[1]) : '' }).join('')
    const d = [draw(() => [0, 1]), zone ? draw(() => zone) : '', draw((i) => values[i]! > 0 ? [0, values[i]!] : null), notch === undefined ? '' : draw(() => [notch - 0.011, notch + 0.011])]
    this.paths.forEach((p, i) => p.setAttribute('d', d[i]!))
  }
}

/** The two rows that curve around the crosshair, and the circle between them and it. */
export class Reticle {
  private readonly top: ArcView; private readonly bottom: ArcView; private readonly ring: ArcView
  private stock = -1; private moves: unknown = null; private since = 9; private r = 0

  constructor() { const svg = $('reticle'); this.top = new ArcView(svg, 'above'); this.bottom = new ArcView(svg, 'below'); this.ring = new ArcView(svg, 'around') }

  /** `gap`: how far the crosshair is open, in pixels. Returns true while you reload. */
  update(world: World, t: Tuning, dt: number, gap: number): boolean {
    const { moves } = world.player, over = world.deadFor >= 0 || world.wonFor >= 0
    if (this.moves !== moves || this.stock < 0) { this.moves = moves; this.stock = moves.stock; this.since = 9 }
    this.since += dt
    if (moves.stock !== this.stock) { this.stock = moves.stock; this.since = 0 }
    // Opens with the crosshair at once and closes slowly, so it does not tremble while you fire
    const want = Math.max(44, gap + 21)
    this.r = want > this.r ? want : Math.max(want, this.r - 40 * dt)
    const r = Math.round(this.r)
    const reload = over ? null : reloadRing(world)
    this.ring.show(reload, r - 11)
    this.top.show(over ? null : powerRow(world), r); this.bottom.show(over ? null : movementRow(world, t, this.since < 0.8), r)
    return !!reload
  }
}
