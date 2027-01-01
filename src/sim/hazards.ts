import type RAPIER from '@dimforge/rapier3d-compat'
import type { Tuning } from '../content/tuning'
import { DRUM, HAZARD, SAW, VENT, type Room, type Saw, type Spot, type Tile, type Vent } from '../content/rooms'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import type { Physics } from './physics'
import { PLAYER, type Player } from './player'
import type { Summons } from './summons'

export type TileState = 'idle' | 'armed' | 'live' | 'spent'
export interface LiveTile extends Tile { state: TileState; time: number; struck: Set<unknown> }
/** 'off': it has gone off, and the blast follows in the next step, when it no longer stands in its own way. */
export interface Drum { at: Spot; state: 'idle' | 'lit' | 'off' | 'gone'; time: number; back: boolean; solid: RAPIER.Collider }
export interface LiveVent extends Vent { state: 'rest' | 'warn' | 'blow'; time: number; struck: Set<unknown> }
export interface LiveSaw extends Saw { x: number; z: number; px: number; pz: number; /** Towards b or back. */ way: 1 | -1; /** Metres from a. */ gone: number; wait: number; cut: Map<unknown, number> }

/** Everyone a hazard can hit, and how. Set by the world. */
export interface Victims {
  player(): Player; machines(): readonly Machine[]; summons(): Summons | null; tuning(): Tuning
  /** Nothing can hurt the player right now. */
  spared(): boolean
  hurt(amount: number, x: number, z: number): void
  /** Like hurt(), for a blast: Block helps against it. */
  burst(amount: number, x: number, z: number): void
  burn(m: Machine, amount: number): void
  blast(x: number, y: number, z: number, radius: number, damage: number): void
}

const WHIRR = 0.3, EARSHOT = 18

/** What the room itself does to you and to the machines: shock tiles, fuel drums, steam vents and saws. Pits are in World.falls. */
export class Hazards {
  tiles: LiveTile[] = []
  drums: Drum[] = []
  vents: LiveVent[] = []
  saws: LiveSaw[] = []
  private whirr = 0

  constructor(private physics: Physics, private events: EventQueue) {}

  enter(room: Room, cycle: number): void {
    const due = (h: { from?: number }) => (h.from ?? 0) <= cycle
    for (const d of this.drums) this.physics.remove(d.solid)
    this.tiles = (room.tiles ?? []).map((t) => ({ ...t, state: 'idle', time: 0, struck: new Set() }))
    this.drums = (room.drums ?? []).map((at) => ({ at, state: 'idle', time: 0, back: false, solid: this.physics.addDrum(...at, DRUM.radius, DRUM.height) }))
    // Out of step with each other, so there is always one about to blow
    this.vents = (room.vents ?? []).filter(due).map((v, i) => ({ ...v, state: 'rest', time: i * VENT.rest * 0.5, struck: new Set() }))
    this.saws = (room.saws ?? []).filter(due).map((s) => ({ ...s, x: s.a[0], z: s.a[2], px: s.a[0], pz: s.a[2], way: 1, gone: 0, wait: SAW.pause, cut: new Map() }))
  }

  step(dt: number, to: Victims): void {
    this.shock(dt, to); this.burnDown(dt, to); this.steam(dt, to); this.cut(dt, to)
  }

  // --- Shock tiles: stepping on one arms it, and after a warning it hits everything standing on it, machines included ---

  private on(t: Tile, a: { x: number; y: number; z: number }, reach: number): boolean {
    return Math.abs(a.x - t.at[0]) < t.size[0] / 2 + reach && Math.abs(a.z - t.at[2]) < t.size[1] / 2 + reach && a.y - t.at[1] < HAZARD.height && a.y - t.at[1] > -0.5
  }
  private shock(dt: number, to: Victims): void {
    const p = to.player()
    for (const t of this.tiles) {
      const [x, y, z] = t.at
      t.time += dt
      if (t.state === 'idle') {
        // Only you set it off, so it stays predictable in a crowd
        if (p.grounded && this.on(t, p, 0)) { t.state = 'armed'; t.time = 0; this.events.push('arm', x, y, z) }
      } else if (t.state === 'armed') {
        if (t.time >= HAZARD.delay) { t.state = 'live'; t.time = 0; t.struck.clear(); this.events.push('shock', x, y, z, 0, 1, 0, Math.max(...t.size)) }
      } else if (t.state === 'live') {
        if (!t.struck.has(p) && this.on(t, p, PLAYER.radius * 0.5)) { t.struck.add(p); to.hurt(HAZARD.damage, x, z) }
        for (const m of to.machines()) if (m.alive && !t.struck.has(m) && this.on(t, m, m.shape.radius * 0.5)) { t.struck.add(m); to.burn(m, HAZARD.machineDamage) }
        if (t.time >= HAZARD.live) { t.state = 'spent'; t.time = 0 }
      } else if (t.time >= HAZARD.rest) { t.state = 'idle'; t.time = 0 }
    }
  }

  // --- Fuel drums ---

  private light(d: Drum): void {
    if (d.state !== 'idle') return
    d.state = 'lit'; d.time = 0
    this.events.push('drumLit', d.at[0], d.at[1] + DRUM.height, d.at[2], 0, 0, 0, DRUM.fuse)
  }
  /** An explosion sets off every drum it touches. */
  reach(x: number, y: number, z: number, radius: number): void {
    for (const d of this.drums) {
      const dx = d.at[0] - x, dy = d.at[1] + DRUM.height / 2 - y, dz = d.at[2] - z, l = Math.hypot(dx, dy, dz)
      if (d.state !== 'idle' || l > radius + DRUM.radius) continue
      // Its own side is the first thing in the way
      const free = l - DRUM.radius - 0.3
      if (free <= 0 || this.physics.wallDistance(x, y + 0.15, z, dx / l, dy / l, dz / l, free) >= free - 0.01) this.light(d)
    }
  }
  /** Looks through what happened since event `from` for anything that hits a drum. The machines' aimed shots do not count, only their explosions. */
  notice(from: number, p: Player, yaw: number, reach: number): void {
    const { events } = this
    for (let i = from; i < events.count; i++) {
      const e = events.items[i]!
      switch (e.type) {
        case 'hitWall': case 'shieldBounce': case 'missileHit':
          for (const d of this.drums) if (Math.hypot(e.x - d.at[0], e.z - d.at[2]) < DRUM.radius + 0.1 && e.y > d.at[1] - 0.05 && e.y < d.at[1] + DRUM.height + 0.1) this.light(d)
          break
        case 'flame':
          for (const d of this.drums) {
            const dx = d.at[0] - e.x, dy = d.at[1] + DRUM.height / 2 - e.y, dz = d.at[2] - e.z, along = dx * e.nx + dy * e.ny + dz * e.nz
            if (along > 0 && along < e.value + 0.8 && Math.hypot(dx - e.nx * along, dy - e.ny * along, dz - e.nz * along) < DRUM.height / 2 + along * 0.15) this.light(d)
          }
          break
        case 'melee': case 'slice': case 'hammer':
          for (const d of this.drums) {
            const dx = d.at[0] - p.x, dz = d.at[2] - p.z, l = Math.hypot(dx, dz)
            if (l < reach + DRUM.radius && Math.abs(d.at[1] - p.y) < 1.5 && -Math.sin(yaw) * dx - Math.cos(yaw) * dz > 0.5 * l) this.light(d)
          }
          break
        case 'boom': case 'shellLand': this.reach(e.x, e.y, e.z, e.value); break
        case 'wave': for (const d of this.drums) d.back = d.state === 'gone'; break
      }
    }
  }
  private burnDown(dt: number, to: Victims): void {
    const p = to.player()
    for (const d of this.drums) {
      const [x, y, z] = d.at
      d.time += dt
      if (d.state === 'lit' && d.time >= DRUM.fuse) { d.state = 'off'; d.solid.setEnabled(false) }
      else if (d.state === 'off') {
        d.state = 'gone'; d.time = 0
        const cy = y + DRUM.height / 2
        this.events.push('drumBlast', x, cy, z, 0, 1, 0, DRUM.blast)
        to.blast(x, cy, z, DRUM.blast, DRUM.machineDamage)
        if (Math.hypot(p.x - x, p.y + 0.9 - cy, p.z - z) < DRUM.blast && this.physics.sees(x, cy, z, p.x, p.y + 0.9, p.z)) to.burst(DRUM.damage, x, z)
        to.summons()?.circle(x, y, z, DRUM.blast, DRUM.damage, 2.5, (s) => this.physics.sees(x, cy, z, s.x, s.middle, s.z))
      } else if (d.state === 'gone' && d.back) {
        // Never around somebody
        const near = (a: { x: number; y: number; z: number }, wide: number) => Math.hypot(a.x - x, a.z - z) < DRUM.radius + wide + 0.3 && Math.abs(a.y - y) < 2.5
        if (near(p, PLAYER.radius) || to.machines().some((m) => m.alive && near(m, m.shape.halfLength ?? m.shape.radius)) || to.summons()?.list.some((s) => s.alive && near(s, s.radius))) continue
        d.state = 'idle'; d.time = 0; d.back = false; d.solid.setEnabled(true)
      }
    }
  }

  // --- Steam vents ---

  private steam(dt: number, to: Victims): void {
    const p = to.player()
    for (const v of this.vents) {
      const [x, y, z] = v.at, over = (a: { x: number; y: number; z: number }, wide: number) => Math.hypot(a.x - x, a.z - z) < VENT.radius + wide * 0.5 && a.y - y < VENT.reach && a.y - y > -0.5
      v.time += dt
      if (v.state === 'rest') { if (v.time >= VENT.rest) { v.state = 'warn'; v.time = 0; this.events.push('steam', x, y, z, 0, 0, 0, VENT.warn) } }
      else if (v.state === 'warn') { if (v.time >= VENT.warn) { v.state = 'blow'; v.time = 0; v.struck.clear(); this.events.push('vent', x, y, z, 0, 1, 0, VENT.radius) } }
      else {
        if (!v.struck.has(p) && !to.spared() && over(p, 0)) {
          v.struck.add(p); to.hurt(VENT.damage, x, z)
          if (p.moves.slamming || p.dashTimer > 0) p.moves.halt()
          p.vy = Math.sqrt(2 * to.tuning().gravity * (VENT.lift - Math.max(0, p.y - y))); p.grounded = false
        }
        for (const m of to.machines()) if (m.alive && !v.struck.has(m) && over(m, m.shape.radius)) {
          v.struck.add(m); to.burn(m, VENT.machineDamage)
          if (!m.shape.halfWidth) m.toss(VENT.toss)
        }
        if (v.time >= VENT.blow) { v.state = 'rest'; v.time = 0 }
      }
    }
  }

  // --- Saws ---

  private cut(dt: number, to: Victims): void {
    const p = to.player()
    let near = EARSHOT, loud: LiveSaw | null = null
    for (const s of this.saws) {
      const dx = s.b[0] - s.a[0], dz = s.b[2] - s.a[2], length = Math.hypot(dx, dz), ux = dx / length, uz = dz / length, y = s.a[1]
      s.px = s.x; s.pz = s.z
      if (s.wait > 0) s.wait -= dt
      else {
        s.gone = Math.max(0, Math.min(length, s.gone + s.way * SAW.speed * dt))
        if (s.gone === (s.way > 0 ? length : 0)) { s.way = s.way > 0 ? -1 : 1; s.wait = SAW.pause }
      }
      s.x = s.a[0] + ux * s.gone; s.z = s.a[2] + uz * s.gone
      // Once per pass: it has to leave you before it can hit you again
      const touch = (a: { x: number; y: number; z: number }, wide: number): boolean => {
        const ox = a.x - s.x, oz = a.z - s.z, hit = Math.abs(ox * ux + oz * uz) < SAW.radius + wide * 0.5 && Math.abs(ox * uz - oz * ux) < SAW.width + wide * 0.7 && a.y - y < SAW.height && a.y - y > -0.5
        const left = s.cut.get(a) ?? 0
        if (hit) { s.cut.set(a, SAW.again); return left <= 0 }
        if (left > 0) s.cut.set(a, left - dt)
        return false
      }
      if (touch(p, PLAYER.radius) && !to.spared()) { to.hurt(SAW.damage, s.x, s.z); this.events.push('sawCut', s.x, y + 0.5, s.z, ux * s.way, 0, uz * s.way) }
      for (const m of to.machines()) if (m.alive && touch(m, m.shape.radius)) { to.burn(m, SAW.machineDamage); this.events.push('sawCut', s.x, y + 0.5, s.z, ux * s.way, 0, uz * s.way) }
      to.summons()?.box(s.x, y, s.z, Math.atan2(ux, uz), SAW.width, SAW.radius, SAW.height, SAW.damage)
      const d = Math.hypot(p.x - s.x, p.z - s.z)
      if (d < near) { near = d; loud = s }
    }
    // The closest one is the one you hear
    if ((this.whirr -= dt) <= 0 && loud) { this.whirr = WHIRR; this.events.push('saw', loud.x, loud.a[1] + 0.3, loud.z, 0, 0, 0, loud.wait > 0 ? 0 : 1) }
  }
}
