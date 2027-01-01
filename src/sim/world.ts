import { RANGE } from '../content/range'
import { CYCLES, cycleOf, HAZARD, isBoss, roomOf, ROOMS } from '../content/rooms'
import { KINDS, THREAT } from '../content/machines'
import { KITS, type KitId } from '../content/kits'
import type { Tuning } from '../content/tuning'
import { REAP } from '../content/reaver'
import { FLAME } from '../content/tinker'
import { UTILITY } from '../content/upgrades'
import { Build, type Card } from './build'
import { newCommand, type Command } from './command'
import { EventQueue } from './events'
import { Fight } from './fight'
import { Hazards, type Victims } from './hazards'
import { Drone, Drones } from './drones'
import { Dual } from './dual'
import { Fire } from './fire'
import { Flamethrower } from './flamethrower'
import { DT, Physics } from './physics'
import { Player, PLAYER } from './player'
import { Rng } from './rng'
import type { RunState } from './run'
import type { Machine } from './machine'
import { Blink } from './blink'
import { Reap } from './reap'
import { Roll } from './roll'
import { Revolver } from './revolver'
import { Shotgun } from './shotgun'
import { Rifle, type Foe } from './rifle'
import { Grenade } from './special'
import { Summons } from './summons'
import { Target } from './targets'
import { Turret, Turrets } from './turrets'
import { PULL_DOWN } from './traps'
import { Weapon } from './weapon'

export interface WorldOptions { seed: number; /** The class; Vector unless told otherwise. */ kit?: KitId; bots?: number; fight?: boolean; endlessAmmo?: boolean; /** A real run: a card after every wave, 3 rooms, a boss, an ending. */ upgrades?: boolean; /** First wave, instead of the tuned one. */ wave?: number; /** Random cards already taken, for a start further on. */ cards?: number; /** A saved run to carry on with. Its class and wave replace the ones above. */ run?: RunState; /** Room to fight in, when it does not follow from the wave. */ room?: number; /** Tree nodes to begin with, for trying them out. */ weapon?: readonly string[]; movement?: readonly string[]; special?: readonly string[] }
const CLEAR_TIME = 1.2, AFTER_PICK = 2, NEW_ROOM = 3.5, RETURN_DAMAGE = 80
/** Coming back to a run that has a card to pick: a moment to look around first. */
const CARDS_AGAIN = 0.5

/** The whole game state. Knows nothing about graphics, sound or the browser. */
/** Many small hits a second: only a hint of the white flash, so a machine keeps its colour. */
const faint = (t: Foe): void => { t.flash = Math.min(t.flash, 0.35) }

export class World {
  readonly events = new EventQueue()
  readonly physics: Physics
  readonly player: Player
  readonly weapon: Weapon
  readonly rifle: Rifle
  readonly targets: Target[] = []
  readonly stats = { shots: 0, hits: 0, weakHits: 0, kills: 0, melee: 0 }
  /** Present in fights, null on the practice range. */
  readonly fight: Fight | null = null
  /** The kit's third slot. */
  readonly special: Grenade
  /** Deadeye's third slot, in place of the grenade. */
  readonly dual: Dual | null = null
  /** Reaver's third slot. */
  readonly reap: Reap | null = null
  /** Tinker's third slot. */
  readonly turrets: Turrets | null = null
  /** Tinker's Shift skill. */
  readonly drones: Drones | null = null
  /** What Deadeye's roll does to everything else. */
  readonly roll: Roll
  readonly hazards: Hazards
  /** Last firm footing, for coming back out of a pit. */
  private readonly firm = { x: 0, y: 0, z: 0 }
  /** Which of the rooms you are in, from 0. */
  room: number
  /** Seconds since the last boss fell, or -1. */
  wonFor = -1
  /** Seconds since the player died, or -1 while alive. */
  deadFor = -1
  meleeCooldown = 0
  readonly build: Build
  readonly kit: KitId
  /** The numbers in force right now: the base values changed by the upgrades. */
  readonly tuning: Tuning
  /** Cards to choose from. The game stands still until choose() is called. */
  offer: Card[] | null = null
  private offerIn = 0
  /** Seconds of invulnerability left after a Revive. */
  safeFor = 0
  revived = false
  blockCooldown = 0
  private blocking = 0
  private overFor = 0
  /** Seconds since you were last hurt. */
  sinceHurt = 99
  tick = 0
  /** The run as it was after the last wave you cleared, or null while there is nothing worth keeping: before that, and once the run is over. A new object every time. */
  checkpoint: RunState | null = null
  /** Tells runs apart. */
  readonly runId: number
  private readonly rng: Rng
  private readonly byCollider = new Map<number, { target: Target | Machine; weak: boolean }>()

  constructor(private base: Tuning, private options: WorldOptions) {
    this.rng = new Rng(options.seed)
    const run = options.run, kit = run?.kit ?? options.kit ?? 'vector', tuning = this.tuning = { ...base }
    this.build = new Build(new Rng(options.seed ^ 0x5bd1e995), KITS[kit])
    if (run) this.build.restore(run.build)
    this.kit = kit; this.runId = run?.id ?? options.seed
    this.build.apply(base, tuning)
    const wave = run ? run.wave + 1 : options.wave ?? tuning.startWave
    // With a card still to pick, you are in the room you just cleared
    this.room = options.room ?? (options.fight && options.upgrades ? roomOf(run?.choosing ? run.wave : wave) : 0)
    this.physics = new Physics(ROOMS[this.room]!)
    this.hazards = new Hazards(this.physics, this.events)
    this.settle(this.room, run?.choosing ? run.wave : wave)
    this.player = new Player(this.physics, tuning, ROOMS[this.room]!.spawn)
    this.weapon = new Weapon(tuning, this.rng)
    if (kit === 'deadeye') { this.weapon.semi = this.player.moves.roll = true }
    if (options.fight) {
      this.fight = new Fight(this.physics, this.rng, tuning, this.player, this.events, this.hurt, wave, this.room)
      for (const s of this.fight.machines) this.register(s)
      this.fight.boom = this.boom; this.fight.zap = this.zap
      this.fight.bolts.strike = (m, x, y, z, vx, vz) => {
        const l = Math.hypot(vx, vz) || 1
        this.events.push('hitTarget', x, y, z, -vx / l, 0, -vz / l, RETURN_DAMAGE)
        if (this.harm(m, RETURN_DAMAGE)) this.killed(m, vx / l, 0.2, vz / l, false)
      }
    } else for (const spec of RANGE.targets) this.addTarget(new Target(this.physics, this.rng, spec, 0, 0))
    for (let i = 0; i < (options.bots ?? 0); i++) {
      this.addTarget(new Target(this.physics, this.rng, null, -11 + (i % 10) * 2.4, 5 + Math.floor(i / 10) * 3.1))
    }
    if (kit === 'deadeye') this.dual = new Dual({ weapon: this.weapon, events: this.events, rng: this.rng, physics: this.physics, machines: this.fight?.machines ?? [], blast: this.blast, burn: this.burn })
    if (kit === 'reaver') {
      const machines = this.fight?.machines ?? []
      this.reap = new Reap({ player: this.player, events: this.events, physics: this.physics, machines, blast: this.blast, burn: this.sap })
      this.player.moves = new Blink({ player: this.player, physics: this.physics, events: this.events, machines, blast: this.blast,
        deflect: (yaw, reach) => { const any = !!this.fight?.bolts.deflect(this.player, yaw, reach); if (any) this.events.push('block', this.player.x, this.player.y + 1.2, this.player.z); return any } })
    }
    const gear = { physics: this.physics, player: this.player, weapon: this.weapon, events: this.events, rng: this.rng, stats: this.stats, dual: this.dual, reap: this.reap,
      foes: this.fight?.machines ?? this.targets, struckBy: (c: number) => this.byCollider.get(c), wound: this.wound, blast: this.blast, attacked: this.attacked }
    if (kit === 'tinker') {
      const machines = this.fight?.machines ?? [], summons = this.fight?.summons ?? new Summons(this.events), fire = new Fire({ machines, physics: this.physics, events: this.events, burn: this.burn })
      const yard = { player: this.player, physics: this.physics, events: this.events, fire, summons, foes: gear.foes, isFoe: (c: number) => this.byCollider.has(c), sting: this.sting, burn: this.scald, nav: () => this.fight?.nav ?? null,
        blast: (x: number, y: number, z: number, radius: number, damage: number, touch?: (m: Machine) => void) => { this.aided = true; this.blast(x, y, z, radius, damage, undefined, touch); this.aided = false } }
      const turrets = this.turrets = new Turrets(yard), drones = this.drones = new Drones(yard)
      this.player.moves = drones
      summons.lost = (s) => { if (s instanceof Turret) turrets.fell(s); else if (s instanceof Drone) drones.fell(s) }
      this.rifle = new Flamethrower(gear, { fire, summons: summons.list, sear: (foe, amount, weak) => { const dead = this.harm(foe, amount, weak); faint(foe); if (dead) this.killed(foe, 0, 0.5, 0, weak) }, power: () => drones.power,
        overclock: (s, seconds) => { if (s instanceof Turret) s.boost = seconds }, hasten: (seconds) => drones.hasten(seconds) })
    } else this.rifle = new (kit === 'deadeye' ? Revolver : kit === 'reaver' ? Shotgun : Rifle)(gear)
    for (const category of ['weapon', 'movement', 'special'] as const) for (const id of options[category] ?? []) this.build.take({ type: 'tree', category, id, title: '', text: '' })
    if (options.cards) {
      for (let i = 0; i < options.cards; i++) { const offer = this.build.offer(); this.build.take(offer.find((c) => c.type === 'tree') ?? offer[0]!) }
      this.build.apply(base, tuning); this.player.hp = tuning.health; this.weapon.ammo = tuning.magazine
      this.weapon.timed = this.build.has('timedReload'); if (this.build.has('shield')) this.player.shield = UTILITY.shield
    }
    this.player.moves.learn(this.build.path('movement'))
    this.roll = new Roll({ player: this.player, weapon: this.weapon, events: this.events, physics: this.physics, machines: this.fight?.machines ?? [], blast: this.blast, reloaded: () => { if (this.dual) this.dual.kills = 0 } })
    this.roll.learn(this.build.path('movement'))
    this.rifle.configure(this.build, tuning)
    this.special = new Grenade({ physics: this.physics, player: this.player, events: this.events, machines: this.fight?.machines ?? [], blast: this.blast,
      machineAt: (c) => { const m = this.byCollider.get(c)?.target; return m && 'kind' in m ? m : null },
      burn: this.burn })
    this.third.learn(this.build.path('special')); this.turrets?.both(this.build.path('movement').includes('groundNone'))
    if (run) this.resume(run)
    this.physics.step()
  }

  /** The part of a saved run that is not its build. */
  private resume(run: RunState): void {
    const { player: p, tuning } = this
    p.hp = Math.min(tuning.health, run.hp); p.shield = run.shield
    if (this.reap) p.over = this.reap.extra = run.extra
    this.revived = run.revived; Object.assign(this.stats, run.stats); this.fight!.seconds = run.seconds
    this.weapon.timed = this.build.has('timedReload'); this.weapon.ammo = this.weapon.size(tuning)
    if (run.choosing) this.offerIn = CARDS_AGAIN
    this.checkpoint = run
  }
  /** Keeps the run as it is now. The next cards are not drawn yet, so coming back to them shows the same ones. */
  private keep(choosing: boolean): void {
    const { player: p, fight, reap } = this
    this.checkpoint = { id: this.runId, kit: this.kit, wave: fight!.wave, choosing, hp: p.hp, shield: p.shield, extra: reap && this.build.path('special').includes('overKeep') ? reap.extra : 0,
      revived: this.revived, seconds: fight!.seconds, stats: { ...this.stats }, build: this.build.state() }
  }
  /** What to save right now: the last checkpoint, without the health lost since. Otherwise closing the page would undo a bad wave. */
  saved(): RunState | null {
    const c = this.checkpoint, p = this.player
    // A beaten boss heals you on the way to the next cycle
    if (!c || (isBoss(c.wave) && this.fight!.wave === c.wave)) return c
    return { ...c, hp: Math.min(c.hp, p.hp), shield: Math.min(c.shield, p.shield), extra: Math.min(c.extra, this.reap?.extra ?? 0), revived: this.revived }
  }

  /** Whatever is on Q for this class. */
  get third(): Dual | Reap | Turrets | Grenade { return this.dual ?? this.reap ?? this.turrets ?? this.special }

  private addTarget(t: Target): void {
    this.targets.push(t)
    this.register(t)
  }
  private register(t: Target | Machine): void {
    this.byCollider.set(t.torso.handle, { target: t, weak: false })
    this.byCollider.set(t.head.handle, { target: t, weak: true })
    if ('kind' in t && t.twin) this.byCollider.set(t.twin.handle, { target: t, weak: true })
    if ('kind' in t) for (const p of t.parts) this.byCollider.set(p.collider.handle, { target: t, weak: p.weak })
    if ('kind' in t && t.hull) this.byCollider.set(t.hull.handle, { target: t, weak: false })
  }

  step(cmd: Command): void {
    if (this.offer) return
    const { player, weapon, tuning } = this, before = this.events.count
    this.build.apply(this.base, tuning)
    this.tick++
    if (this.deadFor >= 0 || this.wonFor >= 0) {
      if (this.wonFor >= 0) this.wonFor += DT; else this.deadFor += DT
      player.px = player.x; player.py = player.y; player.pz = player.z; player.prevStepOffset = player.stepOffset
      weapon.step(false, false, tuning, DT, this.events, true)
      return
    }
    if (player.stunFor > 0) {
      // Only looking around still works, and nobody hangs in the air
      cmd = { ...newCommand(), yaw: cmd.yaw, pitch: cmd.pitch }
      player.stunFor = Math.max(0, player.stunFor - DT); player.vx = player.vz = 0
      if (!player.grounded) player.vy = Math.min(player.vy, -PULL_DOWN)
    }
    player.step(cmd, tuning, DT, this.events)
    this.roll.step(DT, tuning)
    this.perks(cmd, player.moves.used)
    player.moves.used = false
    if (player.y < -20) player.teleport(...ROOMS[this.room]!.spawn)
    for (const t of this.targets) {
      if (t.step(DT, player.x, player.z)) this.events.push('respawn', t.x, t.y + 1, t.z)
    }
    if (this.fight) {
      const from = this.events.count
      this.fight.step(this.tick)
      if (this.options.upgrades) for (let i = from; i < this.events.count; i++) if (this.events.items[i]!.type === 'waveClear') {
        this.offerIn = CLEAR_TIME
        // The run is won: a last shell in the air cannot take that away
        if (isBoss(this.fight.wave)) {
          this.safeFor = CLEAR_TIME + 1
          if (cycleOf(this.fight.wave) + 1 < CYCLES) { this.keep(false); this.checkpoint!.hp = tuning.health } else this.checkpoint = null
        } else this.keep(true)
      }
    }
    this.falls()
    this.hazards.step(DT, this.victims)
    this.physics.step()
    this.third.step(DT, cmd, tuning); this.drones?.act(DT, tuning)
    this.meleeCooldown = Math.max(0, this.meleeCooldown - DT)
    if (cmd.melee && this.meleeCooldown <= 0) this.melee(cmd)
    // The strike takes the gun off target for a moment; reloading carries on
    const striking = weapon.melee = this.meleeCooldown > tuning.meleeCooldown - 0.2
    this.rifle.step(DT, cmd, tuning)
    const trigger = weapon.trigger(cmd.fire, DT)
    if (weapon.step((weapon.override ?? trigger) && !striking, cmd.reload && !weapon.spared, tuning, DT, this.events, !!this.options.endlessAmmo)) this.rifle.fire(cmd, tuning)
    this.hazards.notice(before, player, cmd.yaw, tuning.meleeReach)
    if (this.offerIn > 0 && this.deadFor < 0) {
      this.offerIn -= DT
      if (this.offerIn <= 0) {
        if (isBoss(this.fight!.wave)) { this.wonFor = 0; this.events.push('won') } else this.offer = this.build.offer()
      }
    }
  }

  /** Takes one of the offered cards; the next wave starts shortly after. */
  choose(index: number): void {
    const card = this.offer?.[index]
    if (!card) return
    const before = this.tuning.health, p = this.player
    this.build.take(card)
    this.build.apply(this.base, this.tuning)
    p.hp = Math.min(this.tuning.health, p.hp + Math.max(0, this.tuning.health - before))
    if (card.type === 'utility' && card.id === 'shield') p.shield = UTILITY.shield
    this.rifle.configure(this.build, this.tuning)
    if (card.type === 'tree' && card.category === 'movement') { p.moves.learn(this.build.path('movement')); this.roll.learn(this.build.path('movement')) }
    if (card.type === 'tree' && card.category === 'special') this.third.learn(this.build.path('special'))
    this.turrets?.both(this.build.path('movement').includes('groundNone'))
    this.weapon.timed = this.build.has('timedReload')
    this.offer = null
    this.fight?.nextIn(AFTER_PICK)
    if (this.fight && roomOf(this.fight.wave + 1) !== this.room) this.enter(roomOf(this.fight.wave + 1))
    if (this.fight) this.keep(false)
  }

  /** A boss is down and there is another cycle to play. */
  get canGoOn(): boolean { return this.wonFor >= 0 && !!this.fight && cycleOf(this.fight.wave) + 1 < CYCLES }
  /** Carries on into the next cycle with the same build, at full health. */
  goOn(): void {
    if (!this.canGoOn) return
    this.wonFor = -1; this.offerIn = this.safeFor = 0
    this.player.hp = this.tuning.health
    this.enter(roomOf(this.fight!.wave + 1))
  }

  private settle(room: number, wave: number): void { const [x, y, z] = ROOMS[room]!.spawn; Object.assign(this.firm, { x, y, z }); this.hazards.enter(ROOMS[room]!, cycleOf(Math.max(1, wave))) }
  /** Pits: they cost you health and put you back; machines do not come back. */
  private falls(): void {
    const p = this.player
    if (!this.physics.pits.length) return
    if (p.grounded && !this.physics.inPit(p.x, p.z, 1)) { this.firm.x = p.x; this.firm.y = p.y; this.firm.z = p.z }
    if (p.y < -3.5) {
      this.events.push('fell')
      this.hurt(HAZARD.fall, p.x, p.z, false, true)
      if (this.deadFor < 0) { p.putBack(this.firm.x, this.firm.y, this.firm.z); this.safeFor = Math.max(this.safeFor, HAZARD.fallSafe) }
    }
    for (const m of this.fight?.machines ?? []) if (m.alive && m.y < -3) { m.damage(1e9); this.killed(m, 0, 1, 0, false) }
  }

  /** On to the next room. Health, build and ammunition come along; anything still flying does not. */
  enter(room: number): void {
    this.room = room
    this.physics.enter(ROOMS[room]!)
    this.settle(room, this.fight ? this.fight.wave + 1 : 1)
    this.fight?.enter(room)
    this.special.clear(); this.turrets?.clear(); this.rifle.clear(); this.roll.clear()
    this.player.teleport(...ROOMS[room]!.spawn)
    this.physics.step()
    this.fight?.nextIn(NEW_ROOM)
    this.events.push('room', 0, 0, 0, 0, 0, 0, room + 1)
  }

  /** Upgrades that work over time. */
  private perks(cmd: Command, dashed: boolean): void {
    const { build, player: p, events } = this
    this.safeFor = Math.max(0, this.safeFor - DT)
    this.sinceHurt += DT
    if (dashed && build.has('overhealth')) { p.over = Math.max(p.over, UTILITY.overhealth); this.overFor = UTILITY.overhealthTime }
    if (this.overFor > 0 && (this.overFor -= DT) <= 0) p.over = Math.min(p.over, this.reap?.extra ?? 0)
    if (build.has('shield') && this.sinceHurt > UTILITY.shieldDelay && p.shield < UTILITY.shield) {
      if (p.shield === 0) events.push('shieldUp')
      p.shield = Math.min(UTILITY.shield, p.shield + UTILITY.shieldRate * DT)
    }
    if (build.has('block')) {
      if (this.blocking <= 0) this.blockCooldown = Math.max(0, this.blockCooldown - DT)
      this.blocking = Math.max(0, this.blocking - DT)
      if (this.blocking > 0 && this.fight?.bolts.deflect(p, cmd.yaw, UTILITY.blockReach)) this.blocked()
    }
    if (build.has('finisher')) for (const m of this.fight?.machines ?? []) m.ripe = m.alive && m.hp <= m.maxHp * UTILITY.finisherAt
  }
  private blocked(): void {
    this.blockCooldown = UTILITY.blockCooldown
    this.events.push('block', this.player.x, this.player.y + 1.2, this.player.z)
  }

  private readonly hurt = (amount: number, x: number, z: number, shell = false, fall = false, below = false): void => {
    const p = this.player
    if (this.deadFor >= 0 || this.safeFor > 0 || p.moves.safe) return
    if (shell && this.blocking > 0) { if (this.blockCooldown <= 0) this.blocked(); return }
    amount *= this.roll.taken
    // Nothing of Reap softens a fall
    let left = amount = fall || !this.reap ? amount : this.reap.soften(amount, this.tuning)
    if (!fall && !below) {
      left = amount = this.rifle.guard(amount, x, z)
      if (amount <= 0) return
    }
    this.sinceHurt = 0
    const over = Math.min(p.over, left); p.over -= over; left -= over
    this.reap?.hit()
    const shield = Math.min(p.shield, left)
    if (shield > 0 && (p.shield -= shield) <= 0) { p.shield = 0; this.events.push('shieldDown') }
    p.hp = Math.max(0, p.hp - (left - shield))
    this.events.push('hurt', x, p.y + 1, z, 0, 0, 0, amount)
    if (p.hp <= 0 && this.reap?.save(this.tuning)) {
      p.hp = 1; this.safeFor = Math.max(this.safeFor, REAP.windTime)
      this.events.push('revive', p.x, p.y + 1, p.z, 0, 0, 0, 1)
    }
    if (p.hp <= 0 && this.build.has('revive') && !this.revived) {
      this.revived = true; p.hp = 1; this.safeFor = UTILITY.reviveTime
      this.events.push('revive', p.x, p.y + 1, p.z)
    }
    if (p.hp <= 0) { this.deadFor = 0; this.checkpoint = null; this.events.push('death', p.x, p.y, p.z) }
  }

  /** Blink can add something to the attack after it. */
  private readonly attacked = (foes: Iterable<Foe>): void => { const { moves } = this.player; if (moves instanceof Blink) moves.attacked(foes) }

  /** From the floor: nothing you hold in front of you helps. */
  private readonly hurtBelow = (amount: number, x: number, z: number): void => this.hurt(amount, x, z, false, false, true)

  /** Everyone a hazard can hit, and how. */
  private readonly victims: Victims = {
    player: () => this.player, machines: () => this.fight?.machines ?? [], summons: () => this.fight?.summons ?? null, tuning: () => this.tuning,
    spared: () => this.deadFor >= 0 || this.safeFor > 0 || this.player.moves.safe,
    hurt: (amount, x, z) => this.hurtBelow(amount, x, z), burst: (amount, x, z) => this.hurt(amount, x, z, true),
    burn: (m, amount) => this.burn(m, amount), blast: (x, y, z, radius, damage) => this.blast(x, y, z, radius, damage),
  }

  /** Caught by a shock trap: hurt, held for a moment, and pulled out of the air. */
  private readonly zap = (x: number, z: number): boolean => {
    const p = this.player
    if (this.deadFor >= 0 || this.safeFor > 0 || p.moves.safe) return false
    this.hurtBelow(this.tuning.trapDamage, x, z)
    p.moves.halt(); p.jumpBuffer = 0; p.stunFor = this.tuning.trapStun
    this.events.push('zapped', p.x, p.y + 1, p.z)
    return true
  }

  /** Explosion: full damage at the centre, half at the edge, stopped by walls. */
  private readonly blast = (x: number, y: number, z: number, radius: number, damage: number, skip?: Foe, touch?: (m: Machine) => void): void => {
    this.hazards.reach(x, y, z, radius)
    for (const m of this.fight?.machines ?? this.targets) {
      if (!m.alive || m === skip) continue
      const at = 'kind' in m ? m.nearest(x, z) : m, cy = 'kind' in m ? m.centerY : m.y + 0.9, dx = at.x - x, dz = at.z - z, wide = 'kind' in m ? m.shape.radius : 0.4
      const d = Math.max(0, Math.hypot(dx, cy - y, dz) + 0.4 - wide)
      if (d > radius + 0.4 || !this.physics.sees(x, y + 0.15, z, at.x, cy, at.z)) continue
      if ('kind' in m) touch?.(m)
      if (this.harm(m, damage * (1 - 0.5 * Math.min(1, d / radius)))) this.killed(m, dx / (d || 1), 0.4, dz / (d || 1), false)
    }
  }

  /** A Squib going off: hurts every machine in its circle, other Squibs included. */
  private readonly boom = (x: number, y: number, z: number): void => {
    const { squibRadius, squibMachineDamage } = this.tuning
    this.events.push('boom', x, y + 0.4, z, 0, 1, 0, squibRadius)
    for (const m of this.fight!.machines) {
      if (!m.alive) continue
      const at = m.nearest(x, z)
      if (Math.abs(at.y - y) < 2 && Math.hypot(at.x - x, at.z - z) < squibRadius + Math.max(0, m.shape.radius - 0.42)) this.burn(m, squibMachineDamage)
    }
  }

  private killed(m: Target | Machine, nx: number, ny: number, nz: number, weak: boolean, finished = false): void {
    this.events.push('kill', m.x, 'kind' in m ? m.centerY : m.y + 0.9, m.z, nx, ny, nz, 'kind' in m ? KINDS.indexOf(m.kind) : 0, weak)
    this.reward('kind' in m ? m : null, finished)
    if ('kind' in m) this.special.died(m)
    this.dual?.died(m)
    if ('kind' in m) { this.reap?.died(m); this.rifle.died(m, this.tuning) }
    // Destroying one sets it off, but that blast never hurts you
    if ('kind' in m && m.kind === 'squib') this.boom(m.x, m.y, m.z)
  }

  private reward(m: Machine | null, finished: boolean): void {
    this.stats.kills++
    const p = this.player, before = p.hp
    if (!this.fight) return
    const heal = this.tuning.healPerKill * (finished ? UTILITY.finisherHeal : 1)
    if (this.reap) this.reap.heal(heal, this.tuning); else p.hp = Math.min(this.tuning.health, p.hp + heal)
    if (m && this.build.has('momentum')) p.moves.refund(UTILITY.momentumPerPoint * THREAT[m.kind], this.tuning)
    if (p.hp > before) this.events.push('heal', 0, 0, 0, 0, 0, 0, p.hp - before)
  }

  /** Hits the closest enemy in front of you. Generous sideways, blocked by walls. */
  private melee(cmd: Command): void {
    const { player: p, tuning: t, events } = this
    this.meleeCooldown = t.meleeCooldown
    events.push('melee')
    const fx = -Math.sin(cmd.yaw), fz = -Math.cos(cmd.yaw), eye = p.y + PLAYER.eye
    if (this.build.has('block') && this.blockCooldown <= 0) this.blocking = UTILITY.blockTime
    if (this.build.has('knockback')) for (const m of this.fight?.machines ?? []) {
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz) || 1
      if (!m.alive || m.blocks || d > t.meleeReach + UTILITY.shoveReach || Math.abs(m.y - p.y) > 1.8 || (d > 0.8 && dx * fx + dz * fz < 0.3 * d)) continue
      if (this.physics.sees(p.x, eye, p.z, m.x, m.centerY, m.z)) m.shove((dx / d) * UTILITY.shoveSpeed, (dz / d) * UTILITY.shoveSpeed, UTILITY.shoveTime)
    }
    let best: Target | Machine | null = null, bestD = t.meleeReach
    for (const e of this.fight?.machines ?? this.targets) {
      if (!e.alive || Math.abs(e.y - p.y) > 1.8) continue
      const at = 'kind' in e ? e.nearest(p.x, p.z) : e, dx = at.x - p.x, dz = at.z - p.z, far = Math.hypot(dx, dz)
      // Reach counts to the body of a big machine, not to its middle
      const d = Math.max(0, far - ('kind' in e ? Math.max(0, e.shape.radius - 0.42) : 0))
      if (d >= bestD || (far > 0.8 && (dx * fx + dz * fz) / far < 0.5)) continue
      const ty = e.y + 0.7 - eye, l = Math.hypot(dx, ty, dz)
      const hit = this.physics.castRay(p.x, eye, p.z, dx / l, ty / l, dz / l, l, p.colliderRef)
      if (hit && !this.byCollider.has(hit.collider.handle)) continue
      best = e; bestD = d
    }
    if (!best) { this.attacked([]); return }
    this.stats.melee++
    const struck = 'kind' in best ? best.nearest(p.x, p.z) : best
    events.push('meleeHit', struck.x, struck.y + 0.7, struck.z, fx, 0.3, fz)
    const finish = 'kind' in best && best.ripe
    if (this.harm(best, finish ? 1e9 : t.meleeDamage)) this.killed(best, fx, 0, fz, false, finish)
    this.attacked([best])
  }

  /** All damage the player deals passes here, so Reap can add to it and drink from it. */
  private harm(t: Foe, amount: number, weak = false): boolean {
    if (this.aided && 'kind' in t && t.brittleFor > 0) amount *= FLAME.brittle
    const before = t.hp, dead = 'kind' in t ? t.damage(amount * (this.reap?.power ?? 1), weak) : t.damage(amount * (this.reap?.power ?? 1))
    this.reap?.drink(before - Math.max(0, t.hp), this.tuning)
    return dead
  }
  /** Drain Field: like burn(), but it heals. */
  private readonly sap = (m: Machine, amount: number): void => {
    const before = m.hp
    this.burn(m, amount * (this.reap?.power ?? 1)); this.reap?.drink(before - Math.max(0, m.hp), this.tuning)
  }

  /** Set while the damage comes from a turret or a drone. */
  private aided = false
  /** A turret or drone hits. It gives you no hit mark, but a machine it destroys counts as yours. */
  private readonly sting = (t: Foe, amount: number): void => {
    this.aided = true
    const dead = this.harm(t, amount)
    this.aided = false; faint(t)
    if (dead) this.killed(t, 0, 0.5, 0, false)
  }
  private readonly scald = (m: Machine, amount: number): void => this.burn(m, amount * (m.brittleFor > 0 ? FLAME.brittle : 1))

  /** Damage without hit sparks: acid and shock tiles. */
  private readonly burn = (m: Machine, amount: number): void => {
    const f = m.flash
    if (m.damage(amount)) this.killed(m, 0, 0.4, 0, false); else m.flash = Math.max(f, 0.3)
  }

  private readonly wound = (t: Foe, amount: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, dx: number, dy: number, dz: number, weak: boolean): void => {
    this.events.push('hitTarget', x, y, z, nx, ny, nz, amount, weak)
    if (this.harm(t, amount, weak)) this.killed(t, dx, dy, dz, weak)
  }

  /** Fingerprint of the state; two replays of the same run must match. */
  hash(): string {
    let h = 2166136261
    const add = (n: number) => { h = Math.imul(h ^ Math.round(n * 1e4), 16777619) >>> 0 }
    const p = this.player
    for (const n of [p.x, p.y, p.z, p.vx, p.vy, p.vz, this.weapon.ammo, this.stats.hits, this.stats.kills, p.hp]) add(n)
    for (const s of this.fight?.machines ?? []) { add(s.x); add(s.y); add(s.z); add(s.hp) }
    for (const s of this.fight?.summons.list ?? []) { add(s.x); add(s.y); add(s.z); add(s.hp) }
    for (const t of this.targets) { add(t.x); add(t.y); add(t.z); add(t.hp) }
    return h.toString(16)
  }

  dispose(): void { this.physics.dispose() }
}
