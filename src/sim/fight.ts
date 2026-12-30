import { RANGE } from '../content/range'
import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import { Nav } from './nav'
import { DT, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Rng } from './rng'
import { SCRAPPER, Scrapper } from './scrapper'

const POOL = 16, FIRST_BREAK = 1.5, BREAK = 2.5

/** Runs the fight: waves, whose turn it is to attack, and the shared path map. */
export class Fight {
  readonly scrappers: Scrapper[]
  readonly nav = new Nav(RANGE.boxes, { x: 24, z: 28 })
  wave = 0
  seconds = 0
  /** Machines of this wave that have not appeared yet. */
  waiting = 0
  private pause = FIRST_BREAK
  private spawnGap = 0
  private attackGap = 0
  private navGap = 0
  private navNode = -2

  constructor(physics: Physics, private rng: Rng) {
    this.scrappers = Array.from({ length: POOL }, (_, i) => new Scrapper(physics, rng, i))
  }

  get aliveCount(): number { let n = 0; for (const s of this.scrappers) if (s.alive) n++; return n }
  get remaining(): number { return this.aliveCount + this.waiting }
  static waveSize(wave: number): number { return Math.min(30, 2 + wave * 2) }

  /** Returns the damage dealt to the player on this step through `hurt`. */
  step(tick: number, t: Tuning, p: Player, events: EventQueue, hurt: (amount: number, x: number, z: number) => void): void {
    this.seconds += DT
    this.direct(t, p, events)

    this.navGap -= DT
    if (this.navGap <= 0) {
      const node = this.nav.nodeAt(p.x, p.y, p.z)
      if (node !== this.navNode) { this.navNode = node; this.nav.aim(p.x, p.y, p.z); this.navGap = 0.12 }
    }

    // Attacks take turns: a limited number at once, never two starting on the same beat
    this.attackGap -= DT
    let attacking = 0
    for (const s of this.scrappers) if (s.attacking) attacking++
    p.crowded = false
    for (const s of this.scrappers) {
      if (!s.alive) continue
      const may = this.attackGap <= 0 && attacking < t.scrapperTurns
      const before = s.state
      const dealt = s.step(DT, tick, t, this.nav, p, this.scrappers, may, events)
      if (before === 'chase' && s.state === 'windup') { attacking++; this.attackGap = 0.22 }
      if (dealt > 0) hurt(dealt, s.x, s.z)
      if (Math.hypot(s.x - p.x, s.z - p.z) < PLAYER.radius + SCRAPPER.radius + 0.1 && Math.abs(s.y - p.y) < 1) p.crowded = true
    }
  }

  private direct(t: Tuning, p: Player, events: EventQueue): void {
    if (this.pause > 0) {
      this.pause -= DT
      if (this.pause <= 0) { this.wave++; this.waiting = Fight.waveSize(this.wave); events.push('wave', 0, 0, 0, 0, 0, 0, this.wave) }
      return
    }
    this.spawnGap -= DT
    if (this.waiting > 0 && this.spawnGap <= 0) {
      const free = this.scrappers.find((s) => !s.alive)
      if (free) {
        const at = this.spawnPoint(p)
        free.spawn(at[0], at[1], at[2], t)
        events.push('spawn', at[0], at[1] + 0.5, at[2])
        this.waiting--; this.spawnGap = 0.3
      }
    }
    if (this.waiting === 0 && this.aliveCount === 0) { this.pause = BREAK; events.push('waveClear', 0, 0, 0, 0, 0, 0, this.wave) }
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
