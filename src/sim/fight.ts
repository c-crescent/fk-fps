import { arrivalOrder, ROLES, THREAT, waveGroup, type MachineKind } from '../content/machines'
import { BOLDER, BOSS_ROOM, cycleOf, DRUM, isBoss, ROOMS, waveNumber } from '../content/rooms'
import type { Box } from '../content/range'
import type { Tuning } from '../content/tuning'
import { GRENADE } from '../content/upgrades'
import { Adder } from './adder'
import { Bolts } from './bolts'
import type { EventQueue } from './events'
import { Cuts } from './cuts'
import { Gunner } from './gunner'
import { Kestrel } from './kestrel'
import { Lancer } from './lancer'
import { THINK_EVERY, type FightContext, type Machine } from './machine'
import { Magnet } from './magnet'
import { Mortar } from './mortar'
import { Nav } from './nav'
import { DT, type Physics } from './physics'
import { PLAYER, type Player } from './player'
import { Ram } from './ram'
import type { Rng } from './rng'
import { Scrapper } from './scrapper'
import { Scorcher } from './scorcher'
import { Shells } from './shells'
import { Shocks } from './shocks'
import { Shrike } from './shrike'
import { Sniper } from './sniper'
import { Squib } from './squib'
import { Stomper } from './stomper'
import { Summons } from './summons'
import { Swordmaster } from './swordmaster'
import { Traps } from './traps'

/** Machines that keep coming during a boss fight, group after group: something to heal from, and some that shoot, so that running away is no answer. */
const HELP = { first: 4 }
const HELPERS: MachineKind[][][] = [
  [['scrapper', 'scrapper', 'gunner'], ['gunner', 'scrapper', 'gunner'], ['scrapper', 'scrapper', 'scrapper', 'gunner']],
  [['scrapper', 'squib', 'gunner'], ['lancer', 'scrapper', 'scrapper'], ['gunner', 'squib', 'gunner'], ['scrapper', 'lancer', 'gunner']],
  [['scrapper', 'scrapper', 'gunner'], ['shrike', 'scrapper', 'shrike'], ['sniper', 'scrapper', 'scrapper'], ['gunner', 'squib', 'shrike']],
]
type Boss = Kestrel | Adder | Swordmaster
/** Extra machines attacking at once never grow past this, however far you get. */
const BOLDEST = 3
const FIRST_BREAK = 1.5, BREAK = 2.5

/** Path maps take a moment to build, so each room's are kept. */
interface Maps { nav: Nav; tallNav: Nav; bigNav: Nav }
const maps: Maps[] = []
export const pathsOf = (room: number): Maps => {
  if (maps[room]) return maps[room]
  const { walls, pits, drums = [], boxes } = ROOMS[room]!, wide = DRUM.radius * 2
  const solid: Box[] = [...boxes, ...drums.map(([x, y, z]): Box => ({ at: [x, y + DRUM.height / 2, z], size: [wide, DRUM.height, wide], color: 0 }))]
  return (maps[room] = { nav: new Nav(solid, walls), tallNav: new Nav(solid, walls, 0.4, 2.65), bigNav: new Nav(solid, walls, 1.35, 2.5, pits, 0.95) })
}

/** Runs the fight: waves, whose turn it is to attack, shots in the air and the shared path map. */
export class Fight {
  readonly scrappers: Scrapper[]
  readonly gunners: Gunner[]
  readonly stompers: Stomper[]
  readonly rams: Ram[]
  readonly mortars: Mortar[]
  readonly kestrels: Kestrel[]
  readonly squibs: Squib[]
  readonly lancers: Lancer[]
  readonly magnets: Magnet[]
  readonly adders: Adder[]
  readonly scorchers: Scorcher[]
  readonly snipers: Sniper[]
  readonly shrikes: Shrike[]
  readonly swordmasters: Swordmaster[]
  /** The same machines by kind. */
  private readonly pools: Record<MachineKind, readonly Machine[]>
  /** Set by the world: what a Squib's blast does to the machines around it. */
  boom: FightContext['boom'] = () => {}
  /** Set by the world: a shock trap catches the player. False if nothing can hurt them right now. */
  zap: (x: number, z: number) => boolean = () => false
  /** The boss, from its arrival until it is destroyed. The Adder's halves are two of them. */
  readonly bosses: Boss[] = []
  private readonly fallen = new Set<Machine>()
  private helpIn = 0
  private helpNo = 0
  readonly traps: Traps
  readonly shells: Shells
  readonly cuts: Cuts
  readonly machines: Machine[]
  readonly shocks = new Shocks()
  readonly bolts: Bolts
  /** The player's turrets and drones. Empty for every class but the Tinker. */
  readonly summons: Summons
  nav!: Nav
  /** For slim machines too tall to pass under a ramp. */
  tallNav!: Nav
  bigNav!: Nav
  /** Which of the rooms this is, from 0. */
  room = 0
  wave = 0
  seconds = 0
  /** Machines of this wave that have not appeared yet. */
  private readonly queue: MachineKind[] = []
  private pause = FIRST_BREAK
  private spawnGap = 0
  /** Machines of the current group still to appear. */
  private due = 0
  private groupPoints = 0
  private sinceGroup = 0
  private waveTotal = 0
  private meleeGap = 0
  private shotGap = 0
  private diveGap = 0
  private navGap = 0
  private navNode = -2
  private tallGap = 0
  private bigGap = 0
  private heavyGap = 0
  /** Where the player was a second ago. */
  readonly ghost = { x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vz: 0 }
  /** Some machine is after the ghost. */
  haunted = false
  private readonly past: number[] = []
  /** When each big kind last started an attack. */
  private readonly lastTurn: Partial<Record<MachineKind, number>> = {}
  private readonly ctx: FightContext
  private readonly hurtShell: FightContext['hurt']

  constructor(physics: Physics, private rng: Rng, t: Tuning, player: Player, events: EventQueue, hurt: FightContext['hurt'], wave = t.startWave, room = 0) {
    this.scrappers = Array.from({ length: 14 }, (_, i) => new Scrapper(physics, rng, i))
    this.gunners = Array.from({ length: 8 }, (_, i) => new Gunner(physics, rng, 14 + i))
    this.stompers = Array.from({ length: 3 }, (_, i) => new Stomper(physics, rng, 22 + i))
    this.rams = Array.from({ length: 3 }, (_, i) => new Ram(physics, rng, 25 + i))
    this.mortars = Array.from({ length: 3 }, (_, i) => new Mortar(physics, rng, 28 + i))
    this.kestrels = [new Kestrel(physics, rng, 31)]
    this.squibs = Array.from({ length: 8 }, (_, i) => new Squib(physics, rng, 32 + i))
    this.lancers = Array.from({ length: 5 }, (_, i) => new Lancer(physics, rng, 40 + i))
    this.magnets = [new Magnet(physics, rng, 45)]
    this.adders = [new Adder(physics, rng, 46), new Adder(physics, rng, 47)]
    this.scorchers = Array.from({ length: 3 }, (_, i) => new Scorcher(physics, rng, 48 + i))
    this.snipers = Array.from({ length: 4 }, (_, i) => new Sniper(physics, rng, 51 + i))
    this.shrikes = Array.from({ length: 10 }, (_, i) => new Shrike(physics, rng, 55 + i))
    this.swordmasters = [new Swordmaster(physics, rng, 65)]
    this.adders[0]!.mate = this.adders[1]!
    this.pools = { scrapper: this.scrappers, gunner: this.gunners, stomper: this.stompers, ram: this.rams, mortar: this.mortars, kestrel: this.kestrels, squib: this.squibs, lancer: this.lancers, magnet: this.magnets, adder: this.adders, scorcher: this.scorchers, sniper: this.snipers, shrike: this.shrikes, swordmaster: this.swordmasters }
    this.machines = Object.values(this.pools).flat()
    player.obstacles = [...this.stompers, ...this.rams, ...this.mortars, ...this.magnets, ...this.scorchers, ...this.swordmasters, ...this.adders.flatMap((a) => a.segments)]
    this.shells = new Shells(physics); this.traps = new Traps(physics); this.cuts = new Cuts(physics)
    this.wave = wave - 1
    this.bolts = new Bolts(physics)
    this.bolts.machines = this.machines
    this.summons = this.bolts.summons = this.shells.summons = this.shocks.summons = this.cuts.summons = new Summons(events)
    this.hurtShell = (amount, x, z) => hurt(amount, x, z, true)
    const maps = pathsOf(room)
    this.ctx = { tick: 0, t, nav: maps.nav, tallNav: maps.tallNav, bigNav: maps.bigNav, physics, player, ghost: this.ghost, machines: this.machines, summons: this.summons, events, hurt,
      fire: (x, y, z, at, damage, speed) => this.bolts.fire(x, y, z, at, t, events, damage, speed),
      boom: (x, y, z) => this.boom(x, y, z),
      slash: (x, y, z, dx, dy, dz) => this.cuts.fire(x, y, z, dx, dy, dz),
      plant: (x, z) => this.traps.plant(x, z, t, events),
      bomb: (x, y, z, at) => this.shells.drop(x, y, z, at, t),
      stomp: (x, y, z, range) => this.shocks.fire(x, y, z, range),
      lob: (x, y, z, lead, at) => { this.shells.fire(x, y, z, at, lead, t) } }
    this.enter(room)
  }

  /** Moves on to another room: new paths, nothing left in the air. */
  enter(room: number): void {
    const { nav, tallNav, bigNav } = pathsOf(room)
    this.room = room; this.nav = this.ctx.nav = nav; this.tallNav = this.ctx.tallNav = tallNav; this.bigNav = this.ctx.bigNav = bigNav
    this.navNode = -2; this.navGap = this.tallGap = this.bigGap = 0; this.past.length = 0
    this.bolts.clear(); this.shells.clear(); this.shocks.clear(); this.traps.clear(); this.cuts.clear()
    this.bosses.length = 0; this.fallen.clear()
  }

  /** Starts the next wave this many seconds from now. */
  nextIn(seconds: number): void { this.pause = seconds }

  get boss(): Boss | null { return this.bosses.find((b) => b.alive) ?? null }
  /** Which cycle this is, from 0. */
  get cycle(): number { return cycleOf(Math.max(1, this.wave)) }
  get aliveCount(): number { let n = 0; for (const m of this.machines) if (m.alive) n++; return n }
  get remaining(): number { return this.aliveCount + this.queue.length }

  step(tick: number): void {
    const { ctx } = this, { t, player: p, events } = ctx
    ctx.tick = tick
    this.seconds += DT
    this.remember(p)
    this.direct(t, p, events)

    // Out of their sight: they know neither where you are nor the way there
    const lost = p.lure.left > 0 && p.lure.all
    this.navGap -= DT
    if (this.navGap <= 0 && !lost) {
      const node = this.nav.nodeAt(p.x, p.y, p.z)
      if (node !== this.navNode) { this.navNode = node; this.nav.aim(p.x, p.y, p.z); this.navGap = 0.12 }
    }

    this.tallGap -= DT
    if (this.tallGap <= 0 && !lost && this.machines.some((m) => m.alive && ROLES[m.kind] === 'ranged')) { this.tallNav.aim(p.x, p.y, p.z); this.tallGap = 0.2 }
    this.bigGap -= DT
    if (this.bigGap <= 0 && !lost && this.machines.some((m) => m.alive && ROLES[m.kind] === 'heavy')) { this.bigNav.aim(p.x, p.y, p.z); this.bigGap = 0.25 }

    // Attacks take turns: a limited number at once, never two of a kind starting on the same beat
    this.meleeGap -= DT; this.shotGap -= DT; this.heavyGap -= DT; this.diveGap -= DT
    // Later rooms: more at once, and starting closer together, or the extra turns would never be used
    const bolder = this.room >= BOSS_ROOM ? 0 : Math.min(BOLDEST, this.room + this.cycle) * BOLDER
    let melee = 0, shots = 0, dives = 0
    let heavies = 0
    for (const m of this.machines) if (m.attacking) { const role = ROLES[m.kind]; if (role === 'melee') melee++; else if (role === 'ranged') shots++; else if (role === 'air') dives++; else heavies++ }
    p.crowded = false
    for (const m of this.machines) {
      if (!m.alive) continue
      const role = ROLES[m.kind], was = m.attacking
      m.tempt(p)
      if (this.summons.list.length) this.divert(m, p, tick)
      if (m.helpless) m.hold(DT, ctx)
      else m.step(DT, ctx, lost ? false : role === 'heavy' ? heavies < 1 && p.stunFor <= 0 && this.heavyGap <= this.patience(m.kind)
        : role === 'ranged' ? this.shotGap <= 0 && shots < t.gunnerTurns + bolder : role === 'air' ? this.diveGap <= 0 && dives < t.shrikeTurns : this.meleeGap <= 0 && melee < t.scrapperTurns + bolder)
      if (!was && m.attacking) {
        if (role === 'heavy') { heavies++; this.lastTurn[m.kind] = this.seconds; this.heavyGap = { ram: t.ramWindup, stomper: t.stomperWindup, mortar: t.mortarWindup + (t.mortarShells - 1) * t.mortarGap, kestrel: t.kestrelWindup + t.kestrelBurst, magnet: t.magnetWindup + t.magnetPull, scorcher: t.scorcherWindup + t.scorcherBurn, adder: 0, swordmaster: 0 }[m.kind as 'ram'] / m.tempo + 0.9 }
        else if (role === 'ranged') { shots++; this.shotGap = (t.gunnerGap * t.gunnerTurns) / (t.gunnerTurns + bolder) } else if (role === 'air') { dives++; this.diveGap = t.shrikeGap } else { melee++; this.meleeGap = (0.22 * t.scrapperTurns) / (t.scrapperTurns + bolder) }
      }
      if (role !== 'heavy' && Math.hypot(m.x - p.x, m.z - p.z) < PLAYER.radius + m.shape.radius + 0.1 && Math.abs(m.y - p.y) < 1) p.crowded = true
    }
    this.summons.step(DT)
    this.bolts.step(DT, p, events, ctx.hurt)
    this.shocks.step(DT, p, t, ctx.hurt)
    this.shells.step(p, t, events, this.hurtShell)
    this.cuts.step(DT, p, t, ctx.hurt)
    this.traps.step(DT, p, t, events, this.zap)
  }

  /**
   * Whether a machine goes for a turret or drone instead: when that is closer than you and it has a straight way or a clear view. Every third
   * machine never does, so you always have some of your own. An attack that has begun never changes its target.
   */
  private divert(m: Machine, p: Player, tick: number): void {
    if (m.attacking) return
    if (m.quarry && !m.quarry.alive) m.quarry = null
    if ((tick + m.index) % THINK_EVERY) return
    const was = m.quarry, role = ROLES[m.kind], shoots = role === 'ranged' || role === 'air' || m.kind === 'mortar' || m.kind === 'kestrel'
    m.quarry = null
    if (m.kind === 'adder' || m.kind === 'magnet' || m.index % 3 === 2) return
    let best = Math.hypot(p.x - m.x, p.z - m.z)
    for (const s of this.summons.list) {
      if (!s.alive || (s.flying && role !== 'ranged')) continue
      const far = Math.hypot(s.x - m.x, s.z - m.z), d = far * (s === was ? 0.75 : 1)
      if (d >= best || !(m.kind === 'mortar' || m.kind === 'kestrel' || (shoots ? this.ctx.physics.sees(m.x, m.y + 1.7, m.z, s.x, s.middle, s.z) : far < 14 && (role === 'heavy' ? this.bigNav : this.nav).clear(m.x, m.y, m.z, s.x, s.z, s.y)))) continue
      best = d; m.quarry = s
    }
  }

  private remember(p: Player): void {
    const g = this.ghost, past = this.past
    past.push(p.x, p.y, p.z)
    g.px = g.x; g.py = g.y; g.pz = g.z
    g.x = past[0]!; g.y = past[1]!; g.z = past[2]!
    if (past.length >= (GRENADE.ghostDelay / DT) * 3) past.splice(0, 3)
    this.haunted = this.machines.some((m) => m.alive && (m.fooled || (m.markFor > 0 && m.markGhost)))
  }

  /** Big kinds take turns: each kind waits a little for every other one that has not attacked for longer. */
  private patience(kind: MachineKind): number {
    const mine = this.lastTurn[kind] ?? -1
    let ahead = 0
    for (const list of [this.stompers, this.rams, this.mortars, this.kestrels, this.magnets, this.adders, this.scorchers, this.swordmasters]) {
      const k = list[0]!.kind
      if (k !== kind && (this.lastTurn[k] ?? -1) < mine && list.some((m) => m.alive)) ahead++
    }
    return ahead ? -1 - 1.5 * ahead : 0
  }

  /** Threat points of everything standing right now. */
  get fieldPoints(): number { let n = 0; for (const m of this.machines) if (m.alive) n += THREAT[m.kind]; return n }

  /** Lets the next part of the wave in: about a third of it, never a tiny leftover. */
  private release(): void {
    const size = Math.max(6, Math.min(40, this.waveTotal * 0.35))
    let left = 0, points = 0, count = 0
    for (const k of this.queue) left += THREAT[k]
    while (count < this.queue.length && (points < size || left - points < size * 0.5)) points += THREAT[this.queue[count++]!]
    this.due = count; this.groupPoints = points; this.sinceGroup = 0
  }

  private direct(t: Tuning, p: Player, events: EventQueue): void {
    if (this.pause > 0) {
      this.pause -= DT
      if (this.pause <= 0 && this.room >= BOSS_ROOM && isBoss(this.wave + 1)) {
        const k = [this.kestrels[0]!, this.adders[0]!, this.swordmasters[0]!][this.room - BOSS_ROOM]!
        this.wave++; this.helpIn = HELP.first; this.helpNo = 0; this.bosses.push(k)
        k.boss = true; k.spawn(0, 0, (p.z > 0 ? -1 : 1) * (k.kind === 'kestrel' ? 12 : 18), t)
        events.push('wave', 0, 0, 0, 0, 0, 0, this.wave)
      } else if (this.pause <= 0) {
        this.queue.push(...arrivalOrder(waveGroup(waveNumber(++this.wave))))
        this.waveTotal = this.queue.reduce((sum, k) => sum + THREAT[k], 0)
        this.release()
        events.push('wave', 0, 0, 0, 0, 0, 0, this.wave)
      }
      return
    }
    this.spawnGap -= DT; this.sinceGroup += DT
    if (this.bosses.length) this.help(t, events)
    const field = this.fieldPoints, later = this.cycle > 0
    // Never quiet during a wave: the next group comes while part of the last one is still fighting
    if (this.queue.length && this.due === 0 && (field <= this.groupPoints * (later ? t.nextGroupAt2 : t.nextGroupAt) || this.sinceGroup > (later ? t.groupTimeout2 : t.groupTimeout))) this.release()
    if (this.due > 0 && (this.spawnGap <= 0 || field === 0)) {
      const free = this.pools[this.queue[0]!].find((m) => !m.alive)
      if (free) {
        if (free.kind === 'kestrel') (free as Kestrel).boss = false   // here it is one of the crowd
        const at = this.spawnPoint(p)
        free.spawn(at[0], at[1], at[2], t)
        events.push('spawn', at[0], at[1] + 0.5, at[2])
        this.queue.shift(); this.due--; this.spawnGap = 0.3
      } else if (new Set(this.queue).size > 1) this.queue.push(this.queue.shift()!)   // that kind is full: let the other through
    }
    if (!this.queue.length && this.aliveCount === 0) { this.pause = BREAK; events.push('waveClear', 0, 0, 0, 0, 0, 0, this.wave) }
  }

  /** Sends group after group while the boss stands, up to a limit. They fall with it. */
  private help(t: Tuning, events: EventQueue): void {
    for (const a of this.adders) if (a.alive && !this.bosses.includes(a)) this.bosses.push(a)
    for (const b of this.bosses) if (!b.alive && !this.fallen.has(b)) {
      this.fallen.add(b)
      if (b instanceof Adder) for (const s of b.chains[0]!.segs) events.push('boom', s.x, 0.6, s.z, 0, 1, 0, 2)
    }
    if (!this.boss) {
      this.bosses.length = 0; this.fallen.clear(); this.queue.length = this.due = 0
      this.bolts.clear(); this.shells.clear(); this.traps.clear(); this.cuts.clear()
      for (const m of this.machines) if (m.alive) { m.damage(1e9); events.push('kill', m.x, m.centerY, m.z, 0, 0.5, 0, 0) }
      return
    }
    // The clock never waits for you to clear the last ones, only for room
    this.helpIn -= DT
    if (this.helpIn > 0 || this.queue.length) return
    const groups = HELPERS[this.room - BOSS_ROOM]!, next = groups[this.helpNo % groups.length]!
    let there = 0
    for (const m of this.machines) if (m.alive && !this.bosses.includes(m as Boss)) there++
    if (there + next.length > t.helpMost) return
    this.helpNo++; this.helpIn = t.helpEvery
    this.queue.push(...next); this.due = this.queue.length
  }

  /** A random spawn point at a fair distance: far enough to see it coming, near enough to matter soon. */
  private spawnPoint(p: Player): readonly [number, number, number] {
    const all = ROOMS[this.room]!.enemySpawns, start = Math.floor(this.rng.next() * all.length)
    let far = all[0]!, farD = 0
    for (let i = 0; i < all.length; i++) {
      const s = all[(start + i) % all.length]!, d = Math.hypot(s[0] - p.x, s[2] - p.z)
      if (d > 13 && d < 30) return s
      if (d > farD) { farD = d; far = s }
    }
    return far
  }
}
