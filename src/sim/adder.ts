import RAPIER from '@dimforge/rapier3d-compat'
import type { Tuning } from '../content/tuning'
import { Machine, type Aim, type FightContext, type Shape } from './machine'
import { GROUP, type Physics } from './physics'
import { PLAYER, type Obstacle, type Player } from './player'
import type { Rng } from './rng'

/** A head and eleven segments. Every second one carries a vent on top, its weak point, and a gun on each side. */
export const SEGMENTS = 12, SPACING = 2.8, GUNS = SEGMENTS / 2
/** Long and broad, but never higher: an ordinary jump at running speed has to clear it. */
export const SEG = { halfWidth: 0.95, height: 1.15, halfLength: 1.28 }
/** The head is a good deal bigger, and too high to jump over. */
export const SKULL = { halfWidth: 1.15, height: 1.75, halfLength: 1.5 }
export const VENT = { y: 1.4, radius: 0.44 }
export const armed = (index: number): boolean => index % 2 === 1
const SHAPE: Shape = { radius: 1, height: 1.6, headY: VENT.y, headRadius: VENT.radius, headForward: 0.001, halfWidth: SEG.halfWidth, halfLength: SEG.halfLength }
const MUZZLE = { side: 1.25, up: 0.75 }
/** How far the head's middle stays from walls and pillars. */
const MARGIN = 1.7
const TURN = 2.4, TURN_AIMING = 2.6
/** The heading of a strike is fixed for this long before it starts. */
export const LOCK = 0.3
/** How far the head can turn away from its neck, so the body never folds back over itself. */
const NECK = 1.55
/** Half the width of a strike's lane, with the player's own size on top. */
export const LANE = 1.2
const BACK = 9.5, RISE = 1.6, DEEP = 2.8, SPLIT_TIME = 1.3, CURLED = 1, SETTLE = 0.45, PINCER_GAP = 0.7, PATIENCE = 1.5, HIDING = 1.5
/** Below this share of its health it splits in two. */
export const SPLIT_AT = 0.3
type Attack = 'guns' | 'strike' | 'coil' | 'pincer'
const WHOLE: Attack[] = ['guns', 'strike', 'guns', 'coil'], HALVES: Attack[] = ['pincer', 'guns', 'pincer', 'guns']

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export interface Segment extends Obstacle {
  x: number; y: number; z: number; yaw: number
  px: number; py: number; pz: number; pyaw: number
  readonly index: number
  body: RAPIER.RigidBody
}
export type ChainState = 'crawl' | 'guns' | 'rear' | 'strike' | 'settle' | 'coil' | 'curled'
/** The snake's path and what it is doing. The first segment leads, the others follow its exact path. */
export interface Chain {
  segs: Segment[]
  state: ChainState
  /** Seconds in this state. Below 0 it is waiting for its turn. */
  time: number
  /** Where the head has been, oldest first: x, z, heading. */
  trail: number[]
  side: number
  shots: number
  /** Length of the marked lane of a strike. */
  lane: number
  gone: number
  /** Seconds it has been pushing against something. */
  stuck: number
  hit: boolean
}

/** Mechanical snake: its body is a wall that keeps moving, low enough to jump over. Shoots from its sides, strikes, and coils around you. */
export class Adder extends Machine {
  readonly kind = 'adder'
  boss = true
  /** This is one of the two halves. */
  charged = false
  readonly segments: Segment[] = []
  chains: Chain[] = []
  /** The machine that becomes the other half when it splits. */
  mate: Adder | null = null
  /** What it starts from when it is that other half. */
  private from: { segs: readonly Segment[]; trail: number[]; hp: number; side: number } | null = null
  private readonly owners: number[] = []
  /** Seconds and metres of crawling since the last shock trap. */
  private trapIn = 0; private crawled = 0
  /** Seconds left of coming up out of the floor, and of splitting. */
  rising = 0; splitting = 0
  private rest = 0
  private turnNo = 0
  private blind = 0
  private readonly centre = { x: 0, z: 0 }
  private readonly aimed = { x: 0, y: 0, z: 0, vx: 0, vz: 0 }
  private readonly at3 = { x: 0, y: 0, z: 0 }
  private readonly spin3 = { x: 0, y: 0, z: 0, w: 1 }

  constructor(physics: Physics, rng: Rng, index: number) {
    super(physics, rng, index, SHAPE)
    const box = new RAPIER.Cuboid(SEG.halfWidth, SEG.height / 2 - 0.05, SEG.halfLength)
    this.torso.setShape(box); this.torso.setTranslationWrtParent({ x: 0, y: SEG.height / 2 - SHAPE.height / 2, z: 0 })
    const adder = this
    for (let i = 0; i < SEGMENTS; i++) {
      const size = i ? SEG : SKULL, shape = { ...size, radius: size.halfWidth }
      // The machine's own body is the first segment with a vent; the others get one each
      let body = this.body
      if (i !== 1) {
        body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased())
        const part = (c: RAPIER.Collider, y: number, weak: boolean) => { c.setTranslationWrtParent({ x: 0, y: y - SHAPE.height / 2, z: 0 }); c.setEnabled(false); this.parts.push({ collider: c, weak }); this.owners.push(i) }
        part(physics.addBox(body, size.halfWidth, size.height / 2 - 0.05, size.halfLength, GROUP.heavy), size.height / 2, false)
        if (armed(i)) part(physics.addBall(body, VENT.radius, 0, GROUP.heavy), VENT.y, true)
      }
      const seg: Segment = { index: i, body, shape, x: 0, y: -50, z: 0, yaw: 0, px: 0, py: -50, pz: 0, pyaw: 0,
        // While its snake strikes, it passes through the player instead of pinning them
        get blocks() { return adder.alive && adder.rising <= 0 && adder.chains.some((c) => c.state !== 'strike' && c.segs.includes(seg)) } }
      this.segments.push(seg)
    }
  }

  get attacking(): boolean { return this.alive && this.chains.some((c) => c.state !== 'crawl' && c.state !== 'curled' && c.state !== 'settle') }
  override get blocks(): boolean { return false }   // its segments do that one by one
  override shove(): void {}
  override stun(): void {}
  override toss(): void {}
  override nearest(x: number, z: number): Segment { return (this.chains[0]?.segs ?? this.segments).reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)) }

  override spawn(x: number, y: number, z: number, t: Tuning): void {
    super.spawn(x, y, z, t)
    // Only what belongs to it is solid
    const own = this.chains[0]!.segs.length
    this.parts.forEach((p, i) => p.collider.setEnabled(this.owners[i]! < own))
    for (const s of this.segments.slice(own)) this.bury(s)
  }
  private bury(s: Segment): void { s.y = s.py = -50; this.settleBody(s, true) }

  protected begin(t: Tuning): void {
    this.trapIn = t.trapEvery; this.crawled = 0
    if (this.from) {
      const { segs, trail, hp, side } = this.from, own = this.segments.slice(0, segs.length)
      this.from = null
      this.hp = hp; this.charged = true; this.rising = 0; this.splitting = SPLIT_TIME; this.y = 0
      this.rest = 1.6; this.turnNo = this.done = 1; this.blind = 0
      own.forEach((s, i) => { const o = segs[i]!; s.x = o.x; s.y = o.y; s.z = o.z; s.yaw = o.yaw })
      this.chains = [this.chain(own, trail)]; this.chains[0]!.side = side
      this.lay(); for (const s of own) { s.px = s.x; s.py = s.y; s.pz = s.z; s.pyaw = s.yaw; this.settleBody(s, true) }
      return
    }
    this.hp = t.adderHealth; this.charged = false; this.rising = RISE; this.splitting = 0
    this.rest = 1; this.turnNo = this.done = this.blind = 0
    // Comes up lying along the wall, its middle where it was put
    const half = ((SEGMENTS - 1) * SPACING) / 2, trail: number[] = []
    for (let d = -half - 1; d <= half; d += 0.25) trail.push(this.x + d, this.z, Math.PI / 2)
    this.chains = [this.chain(this.segments.slice(), trail)]
    this.y = -DEEP
    this.lay(); for (const s of this.segments) { s.px = s.x; s.py = s.y; s.pz = s.z; s.pyaw = s.yaw; this.settleBody(s, true) }
    this.px = this.x; this.py = this.y; this.pz = this.z
  }
  private chain(segs: Segment[], trail: number[]): Chain { return { segs, trail, state: 'crawl', time: 0, side: this.rng.next() < 0.5 ? -1 : 1, shots: 0, lane: 0, gone: 0, stuck: 0, hit: false } }
  private enter(c: Chain, s: ChainState, time = 0): void { c.state = s; c.time = time }

  step(dt: number, ctx: FightContext, mayAttack: boolean): void {
    const { t, player: p, events } = ctx, at = this.prey(ctx)
    this.tickTimers(dt)
    for (const s of this.segments) { s.px = s.x; s.py = s.y; s.pz = s.z; s.pyaw = s.yaw }
    if (this.rising > 0) { this.rising = Math.max(0, this.rising - dt); this.y = -DEEP * (this.rising / RISE) ** 2; this.lay(); return }
    if (this.splitting > 0) { this.splitting -= dt; this.lay(); return }
    if (this.shouldThink(ctx.tick)) this.blind = this.chains.some((c) => this.sees(c.segs[0]!, p)) ? 0 : this.blind + 10 / 120

    // Whatever it was doing
    if (!this.charged && this.hp <= this.maxHp * SPLIT_AT) { this.split(ctx); return }
    if (this.chains.every((c) => c.state === 'crawl')) {
      this.rest -= dt * this.tempo
      if (this.rest <= 0 && mayAttack) this.choose(ctx, at)
    }
    for (const c of this.chains) {
      const before = c.time
      c.time += dt * this.tempo
      this.act(c, before, dt, ctx, at)
    }
    if (this.zone?.on) this.zone.fill = Math.min(1, this.zone.fill + (dt * this.tempo) / t.coilTime)
    this.lay()
    this.plant(dt, ctx)
    for (const c of this.chains) if (c.state === 'strike') this.bite(c, ctx)
    if (this.chains.every((c) => c.state === 'crawl') && this.rest <= 0 && this.turnNo !== this.done) { this.done = this.turnNo; this.rest = t.adderRest * (this.charged ? 0.5 : 1) * this.rng.range(0.9, 1.15); events.push('hiss', this.x, 1, this.z) }
  }
  private done = 0

  private sees(s: Segment, p: Player): boolean { return this.physics.sees(s.x, 1.2, s.z, p.x, p.y + PLAYER.eye * 0.75, p.z) }

  /** Starts the next attack in its order, if it can be done from here. */
  private choose(ctx: FightContext, at: Aim): void {
    const { events, t, player: p } = ctx
    let next = this.coming(this.turnNo)
    if (this.blind > HIDING && next !== 'pincer') next = 'strike'   // it comes round the pillar for you
    if (next === 'coil' && !this.place(at, t.coilRadius)) next = 'strike'
    // No head gets a clear run at you: shoot instead
    if ((next === 'strike' || next === 'pincer') && this.rest < -2 * PATIENCE && !this.ready(at, t, p)) next = 'guns'
    if (next === 'guns') {
      const c = this.chains[0]!
      if (!c.segs.some((s) => armed(s.index) && this.sees(s, p))) return
      c.shots = 0; this.enter(c, 'guns'); events.push('spin', this.x, 1, this.z)
    } else if (next === 'coil') {
      const c = this.chains[0]!, h = c.segs[0]!
      if (Math.hypot(h.x - this.centre.x, h.z - this.centre.z) > 15) return
      // Round the way it is already heading
      c.side = Math.sin(h.yaw - Math.atan2(h.x - this.centre.x, h.z - this.centre.z)) >= 0 ? 1 : -1
      this.mark(this.centre.x, 0, this.centre.z, t.coilRadius); this.enter(c, 'coil'); events.push('coil', this.centre.x, 0.5, this.centre.z, 0, 0, 0, t.coilTime / this.tempo)
    } else {
      const c = this.chains[0]!, mate = next === 'pincer' && this.mate?.alive ? this.mate : null, both = !!mate && mate.splitting <= 0 && mate.chains[0]!.state === 'crawl' && mate.ready(at, t, p)
      if (!this.ready(at, t, p) || (mate && !both && this.rest > -1.7 * PATIENCE)) return
      this.enter(c, 'rear')
      // One after the other, each with its own full warning
      if (both) mate.join()
    }
    this.turnNo++
  }
  private ready(at: Aim, t: Tuning, p: Player): boolean {
    const c = this.chains[0]!, h = c.segs[0]!
    // With room to strike in, not right in front of a pillar
    return this.inReach(c, at, t) && this.sees(h, p) && this.free(h, Math.atan2(at.x - h.x, at.z - h.z), 3) > 1
  }
  /** Strikes right after the other half. */
  private join(): void { this.enter(this.chains[0]!, 'rear', -PINCER_GAP); this.turnNo++; this.rest = 0 }
  /** Leaves shock traps behind at its tail, as long as it keeps moving. */
  private plant(dt: number, ctx: FightContext): void {
    const { t } = ctx, c = this.chains[0]!, tail = c.segs.at(-1)!
    this.trapIn -= dt * this.tempo
    if (c.state !== 'crawl') return
    this.crawled += Math.hypot(tail.x - tail.px, tail.z - tail.pz)
    if (this.trapIn > 0 || this.crawled < 4) return
    // Two halves plant about as many as one whole
    this.trapIn = t.trapEvery * (this.charged && this.mate?.alive ? 2 : 1) * this.rng.range(0.85, 1.15); this.crawled = 0
    ctx.plant(tail.x, tail.z)
  }
  private coming(turn: number): Attack { const order = this.charged ? HALVES : WHOLE; return order[turn % order.length]! }
  private dist(c: Chain, at: Aim): number { return Math.hypot(at.x - c.segs[0]!.x, at.z - c.segs[0]!.z) }
  /** The heading from the second segment to the head. */
  private neck(c: Chain): number { return Math.atan2(c.segs[0]!.x - c.segs[1]!.x, c.segs[0]!.z - c.segs[1]!.z) }
  private inReach(c: Chain, at: Aim, t: Tuning): boolean {
    const h = c.segs[0]!, d = this.dist(c, at), to = Math.atan2(at.x - h.x, at.z - h.z)
    return d > 4 && d < t.strikeRange && Math.abs(wrap(to - this.neck(c))) < NECK - 0.1 && Math.abs(wrap(to - h.yaw)) < 1.3
  }
  /** Where a coil around the player fits between walls and pillars; false when they would stand outside or near the edge. */
  private place(at: Aim, radius: number): boolean {
    const { walls, towers } = this.physics, room = radius + MARGIN, c = this.centre
    c.x = Math.max(-walls.x + room, Math.min(walls.x - room, at.x)); c.z = Math.max(-walls.z + room, Math.min(walls.z - room, at.z))
    for (const b of towers) {
      const ex = c.x - Math.max(b.x - b.hx, Math.min(b.x + b.hx, c.x)), ez = c.z - Math.max(b.z - b.hz, Math.min(b.z + b.hz, c.z)), d = Math.hypot(ex, ez)
      if (d < 0.01) return false
      if (d < room) { c.x += (ex / d) * (room - d); c.z += (ez / d) * (room - d) }
    }
    return Math.hypot(c.x - at.x, c.z - at.z) < radius * 0.6 && Math.abs(c.x) <= walls.x - room + 0.01 && Math.abs(c.z) <= walls.z - room + 0.01
  }

  private act(c: Chain, before: number, dt: number, ctx: FightContext, at: Aim): void {
    const { t, events, player: p } = ctx, h = c.segs[0]!, toPlayer = Math.atan2(at.x - h.x, at.z - h.z), dist = Math.hypot(at.x - h.x, at.z - h.z)
    switch (c.state) {
      case 'crawl': {
        // Circles you at a distance; comes straight for you when it cannot see you
        const lunging = this.rest <= 0.5 && dist > 7 && this.coming(this.turnNo) !== 'guns'
        const want = this.blind > 0.3 || dist > 14 || lunging ? toPlayer : toPlayer + c.side * (dist < 9 ? 1.9 : 1.2)
        const slow = this.slowFor > 0 ? this.slowTo : 1
        this.steer(c, this.roomy(h, this.clear(h, want + Math.sin(this.time * 2.6 + h.index) * 0.35, c)), TURN * dt)
        const { x, z } = h, step = t.adderSpeed * slow * dt
        this.forward(c, step)
        // Wedged in a corner: draws back and tries the other way round
        c.stuck = Math.hypot(h.x - x, h.z - z) < step * 0.4 ? c.stuck + dt : 0
        if (c.stuck > 0.08) { c.stuck = c.lane = 0; c.side = -c.side; this.enter(c, 'settle') }
        break
      }
      case 'guns': {
        const guns = c.segs.filter((s) => armed(s.index)).reverse(), all = Math.round((t.adderShots * guns.length) / GUNS), length = (t.adderBurst * guns.length) / GUNS
        while (c.shots < all && c.time >= t.adderGunWindup + (c.shots / all) * length) this.shoot(guns[Math.floor((c.shots++ / all) * guns.length)]!, ctx, at)
        if (c.time >= t.adderGunWindup + length) this.enter(c, 'crawl')
        break
      }
      case 'rear':
        if (c.time < 0) break
        if (before <= 0) events.push('rear', h.x, 1.4, h.z)
        // Follows you at first, then commits
        if (c.time < t.strikeWindup - LOCK) this.steer(c, toPlayer, TURN_AIMING * dt * this.tempo)
        c.lane = this.free(h, h.yaw, t.strikeRange)
        if (c.time >= t.strikeWindup) { c.gone = 0; c.hit = false; this.enter(c, 'strike'); events.push('rush', h.x, 0.8, h.z) }
        break
      case 'strike': {
        const step = Math.min(t.strikeSpeed * this.tempo * dt, c.lane - c.gone)
        this.forward(c, Math.max(0, step)); c.gone += step
        if (c.gone >= c.lane - 0.01) this.enter(c, 'settle')
        break
      }
      case 'settle':
        // Stopped by a wall or pillar: draws back along its own path, to have room to turn
        if (c.lane < t.strikeRange) { this.back(c, BACK * dt); this.steer(c, this.neck(c), TURN * dt) }
        if (c.time >= SETTLE) this.enter(c, 'crawl')
        break
      case 'coil': {
        const { x, z } = this.centre, a = Math.atan2(h.x - x, h.z - z) + c.side * 0.55
        this.steer(c, Math.atan2(x + Math.sin(a) * t.coilRadius - h.x, z + Math.cos(a) * t.coilRadius - h.z), 8 * dt * this.tempo)
        this.forward(c, t.coilSpeed * this.tempo * dt)
        if (c.time >= t.coilTime) {
          this.zone!.on = false
          if (Math.hypot(p.x - x, p.z - z) < t.coilRadius && p.y < 1.6) ctx.hurt(t.coilDamage, x, z)
          ctx.summons.circle(x, 0, z, t.coilRadius, t.coilDamage)
          events.push('discharge', x, 1, z, 0, 0, 0, t.coilRadius)
          this.enter(c, 'curled')
        }
        break
      }
      case 'curled':
        if (c.time >= CURLED) this.enter(c, 'crawl')
        break
    }
  }

  private split(ctx: FightContext): void {
    const c = this.chains[0]!, half = SEGMENTS / 2, back = c.segs.splice(half), points = c.trail.length / 3
    // The second half leads from where it is now: its path ends there
    const cut = Math.max(1, points - Math.round((half * SPACING) / STEP))
    const trail = c.trail.slice(0, cut * 3)
    if (this.zone) this.zone.on = false
    this.enter(c, 'crawl')
    this.charged = true; this.splitting = SPLIT_TIME; this.turnNo = this.done = 0; this.rest = 0.6
    // Each half has its own health from here on
    this.hp = this.maxHp = Math.max(1, this.hp / 2)
    this.parts.forEach((p, i) => { if (this.owners[i]! >= half) p.collider.setEnabled(false) })
    const mate = this.mate
    if (mate) { mate.mate = this; mate.from = { segs: back.map((s) => ({ ...s, blocks: false })), trail, hp: this.hp, side: -c.side }; mate.spawn(back[1]!.x, 0, back[1]!.z, ctx.t) }
    ctx.events.push('split', back[0]!.x, 1, back[0]!.z)
    for (const o of back) this.bury(o)
  }

  private steer(c: Chain, angle: number, most: number): void {
    // Measured from the neck, so that it never takes the short way round through its own body
    const h = c.segs[0]!, neck = this.neck(c), from = wrap(h.yaw - neck), to = Math.max(-NECK, Math.min(NECK, wrap(angle - neck)))
    h.yaw += Math.max(-most, Math.min(most, to - from))
  }

  /** For a big turn next to a wall or pillar: the way round that has room, or it would grind along it and fold up. */
  private roomy(h: Segment, want: number): number {
    const turn = wrap(want - h.yaw), way = Math.sign(turn)
    if (Math.abs(turn) < 1) return want
    const here = this.free(h, h.yaw + way, 3)
    return here < 2.5 && this.free(h, h.yaw - way, 3) > here ? h.yaw - way : want
  }
  /** The heading closest to the wished one with room ahead. */
  private clear(h: Segment, want: number, c: Chain): number {
    for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, 3]) if (this.free(h, want + off * c.side, 6) >= 5.9) return want + off * c.side
    return Math.atan2(-h.x, -h.z)
  }
  /** How far the head can go in a direction before a wall or pillar. */
  private free(h: Segment, yaw: number, most: number): number {
    const s = Math.sin(yaw), c = Math.cos(yaw)
    let d = most + MARGIN
    for (const o of [0, -1.05, 1.05]) d = Math.min(d, this.physics.wallDistance(h.x + c * o, 0.6, h.z - s * o, s, 0, c, d))
    return Math.max(0, Math.min(most, d - MARGIN))
  }

  private forward(c: Chain, step: number): void {
    const h = c.segs[0]!, { walls, towers } = this.physics
    let x = h.x + Math.sin(h.yaw) * step, z = h.z + Math.cos(h.yaw) * step
    for (const b of towers) {
      const ex = x - Math.max(b.x - b.hx, Math.min(b.x + b.hx, x)), ez = z - Math.max(b.z - b.hz, Math.min(b.z + b.hz, z)), d = Math.hypot(ex, ez)
      if (d < MARGIN && d > 0.01) { x += (ex / d) * (MARGIN - d); z += (ez / d) * (MARGIN - d) }
    }
    x = Math.max(-walls.x + MARGIN, Math.min(walls.x - MARGIN, x)); z = Math.max(-walls.z + MARGIN, Math.min(walls.z - MARGIN, z))
    const { trail } = c, n = trail.length
    // Evenly spaced points, whatever the speed
    const lx = trail[n - 3]!, lz = trail[n - 2]!, d = Math.hypot(x - lx, z - lz), many = Math.floor(d / STEP)
    for (let i = 1; i <= many; i++) trail.push(lx + ((x - lx) / d) * STEP * i, lz + ((z - lz) / d) * STEP * i, h.yaw)
    h.x = x; h.z = z
    this.stride += step
    const most = Math.ceil(((c.segs.length + 1) * SPACING) / STEP + 8) * 3
    if (trail.length > most * 2) trail.splice(0, trail.length - most)
  }

  private back(c: Chain, step: number): void {
    const h = c.segs[0]!, { trail } = c
    while (step > 0 && trail.length > (c.segs.length * SPACING) / STEP * 3) {
      const n = trail.length, dx = trail[n - 3]! - h.x, dz = trail[n - 2]! - h.z, d = Math.hypot(dx, dz)
      if (d > step) { h.x += (dx / d) * step; h.z += (dz / d) * step; return }
      h.x = trail[n - 3]!; h.z = trail[n - 2]!; step -= d; trail.length = n - 3
    }
  }

  /** Puts every segment on its place along the path of its head, and moves the solid bodies there. */
  private lay(): void {
    for (const c of this.chains) {
      const { trail, segs } = c, last = trail.length / 3 - 1
      if (this.rising > 0) { segs[0]!.x = trail[last * 3]!; segs[0]!.z = trail[last * 3 + 1]!; segs[0]!.yaw = trail[last * 3 + 2]! }
      const h = segs[0]!, tip = Math.hypot(h.x - trail[last * 3]!, h.z - trail[last * 3 + 1]!)
      segs.forEach((s, i) => {
        s.y = this.y
        if (i) {
          const back = Math.max(0, (i * SPACING - tip) / STEP), k = Math.min(last, Math.floor(back)), f = back - k
          const a = (last - k) * 3, b = Math.max(0, a - 3)
          s.x = trail[a]! + (trail[b]! - trail[a]!) * f; s.z = trail[a + 1]! + (trail[b + 1]! - trail[a + 1]!) * f
          const front = segs[i - 1]!
          s.yaw = Math.atan2(front.x - s.x, front.z - s.z)
        }
        this.settleBody(s)
      })
    }
    // Everything that asks where it is gets its first vent
    const own = this.segments[1]!
    this.x = own.x; this.z = own.z; this.yaw = own.yaw
  }
  private settleBody(s: Segment, jump = false): void {
    const { at3, spin3 } = this
    at3.x = s.x; at3.y = s.y + SHAPE.height / 2; at3.z = s.z; spin3.y = Math.sin(s.yaw / 2); spin3.w = Math.cos(s.yaw / 2)
    if (jump) { s.body.setTranslation(at3, true); s.body.setRotation(spin3, true) }
    s.body.setNextKinematicTranslation(at3); s.body.setNextKinematicRotation(spin3)
  }

  /** From the side of the segment that faces the player. */
  private shoot(s: Segment, ctx: FightContext, at: Aim): void {
    const m = this.aimed, c = Math.cos(s.yaw), n = -Math.sin(s.yaw), side = (at.x - s.x) * c + (at.z - s.z) * n >= 0 ? MUZZLE.side : -MUZZLE.side, wild = () => this.rng.range(-0.3, 0.3)
    m.x = at.x + wild(); m.y = at.y + wild(); m.z = at.z + wild()
    ctx.fire(s.x + c * side, s.y + MUZZLE.up, s.z + n * side, m, ctx.t.adderDamage)
  }

  /** The striking head hits once and knocks you aside, never along the lane. */
  private bite(c: Chain, ctx: FightContext): void {
    const { player: p, t } = ctx, h = c.segs[0]!, s = Math.sin(h.yaw), k = Math.cos(h.yaw), dx = p.x - h.x, dz = p.z - h.z, side = dx * k - dz * s, along = dx * s + dz * k
    ctx.summons.box(h.x + s * 0.25, 0, h.z + k * 0.25, h.yaw, LANE, 1.75, 1.3, t.strikeDamage)
    if (c.hit || p.y > 1.3 || Math.abs(side) > LANE + PLAYER.radius - 0.1 || along > 2 || along < -1.5) return
    c.hit = true
    // Rolled right through it
    if (p.moves.safe) return
    const out = side >= 0 ? 1 : -1
    p.dashTimer = 0; p.vx = k * out * 9 + s * 4; p.vz = -s * out * 9 + k * 4; p.vy = 5; p.grounded = false
    ctx.hurt(t.strikeDamage, h.x, h.z)
  }
}
/** Distance between two points of a trail. */
const STEP = 0.25
