import { waveGroup, type MachineKind } from '../content/machines'
import { RANGE } from '../content/range'
import type { Tuning } from '../content/tuning'
import { Bolts } from './bolts'
import type { EventQueue } from './events'
import { Gunner } from './gunner'
import type { FightContext, Machine } from './machine'
import { Nav } from './nav'
import { DT, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'
import { Scrapper } from './scrapper'

const FIRST_BREAK = 1.5, BREAK = 2.5

/** Runs the fight: waves, whose turn it is to attack, shots in the air and the shared path map. */
export class Fight {
  readonly scrappers: Scrapper[]
  readonly gunners: Gunner[]
  readonly machines: Machine[]
  readonly bolts: Bolts
  readonly nav = new Nav(RANGE.boxes, { x: 24, z: 28 })
  wave = 0
  seconds = 0
  /** Machines of this wave that have not appeared yet. */
  private readonly queue: MachineKind[] = []
  private pause = FIRST_BREAK
  private spawnGap = 0
  private meleeGap = 0
  private shotGap = 0
  private navGap = 0
  private navNode = -2
  private readonly ctx: FightContext

  constructor(physics: Physics, private rng: Rng, t: Tuning, player: Player, events: EventQueue, hurt: FightContext['hurt']) {
    this.scrappers = Array.from({ length: 14 }, (_, i) => new Scrapper(physics, rng, i))
    this.gunners = Array.from({ length: 8 }, (_, i) => new Gunner(physics, rng, 14 + i))
    this.machines = [...this.scrappers, ...this.gunners]
    this.bolts = new Bolts(physics)
    this.ctx = { tick: 0, t, nav: this.nav, physics, player, machines: this.machines, events, hurt,
      fire: (x, y, z) => this.bolts.fire(x, y, z, player, t, events) }
  }

  get aliveCount(): number { let n = 0; for (const m of this.machines) if (m.alive) n++; return n }
  get remaining(): number { return this.aliveCount + this.queue.length }

  step(tick: number): void {
    const { ctx } = this, { t, player: p, events } = ctx
    ctx.tick = tick
    this.seconds += DT
    this.direct(t, p, events)

    this.navGap -= DT
    if (this.navGap <= 0) {
      const node = this.nav.nodeAt(p.x, p.y, p.z)
      if (node !== this.navNode) { this.navNode = node; this.nav.aim(p.x, p.y, p.z); this.navGap = 0.12 }
    }

    // Attacks take turns: a limited number at once, never two of a kind starting on the same beat
    this.meleeGap -= DT; this.shotGap -= DT
    let melee = 0, shots = 0
    for (const s of this.scrappers) if (s.attacking) melee++
    for (const g of this.gunners) if (g.attacking) shots++
    p.crowded = false
    for (const m of this.machines) {
      if (!m.alive) continue
      const ranged = m.kind === 'gunner', was = m.attacking
      m.step(DT, ctx, ranged ? this.shotGap <= 0 && shots < t.gunnerTurns : this.meleeGap <= 0 && melee < t.scrapperTurns)
      if (!was && m.attacking) { if (ranged) { shots++; this.shotGap = t.gunnerGap } else { melee++; this.meleeGap = 0.22 } }
      if (Math.hypot(m.x - p.x, m.z - p.z) < PLAYER.radius + m.shape.radius + 0.1 && Math.abs(m.y - p.y) < 1) p.crowded = true
    }
    this.bolts.step(DT, p, t, events, ctx.hurt)
  }

  private direct(t: Tuning, p: Player, events: EventQueue): void {
    if (this.pause > 0) {
      this.pause -= DT
      if (this.pause <= 0) {
        const size = waveGroup(++this.wave)
        // Spread the Gunners evenly through the wave, so the push and the pull arrive together
        const total = size.scrapper + size.gunner
        for (let i = 0, g = 0; i < total; i++) {
          const gunner = Math.floor(((i + 1) * size.gunner) / total) > g
          if (gunner) g++
          this.queue.push(gunner ? 'gunner' : 'scrapper')
        }
        events.push('wave', 0, 0, 0, 0, 0, 0, this.wave)
      }
      return
    }
    this.spawnGap -= DT
    if (this.queue.length && this.spawnGap <= 0) {
      const pool: Machine[] = this.queue[0] === 'gunner' ? this.gunners : this.scrappers
      const free = pool.find((m) => !m.alive)
      if (free) {
        const at = this.spawnPoint(p)
        free.spawn(at[0], at[1], at[2], t)
        events.push('spawn', at[0], at[1] + 0.5, at[2])
        this.queue.shift(); this.spawnGap = 0.3
      } else if (new Set(this.queue).size > 1) this.queue.push(this.queue.shift()!)   // that kind is full: let the other through
    }
    if (!this.queue.length && this.aliveCount === 0) { this.pause = BREAK; events.push('waveClear', 0, 0, 0, 0, 0, 0, this.wave) }
  }

  /** A random spawn point at a fair distance; falls back to the farthest one. */
  private spawnPoint(p: Player): readonly [number, number, number] {
    const all = RANGE.enemySpawns, start = Math.floor(this.rng.next() * all.length)
    let far = all[0]!, farD = 0
    for (let i = 0; i < all.length; i++) {
      const s = all[(start + i) % all.length]!, d = Math.hypot(s[0] - p.x, s[2] - p.z)
      if (d > 13) return s
      if (d > farD) { farD = d; far = s }
    }
    return far
  }
}
