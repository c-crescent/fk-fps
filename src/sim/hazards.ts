import { HAZARD, type Tile } from '../content/rooms'
import type { EventQueue } from './events'
import type { Machine } from './machine'
import { PLAYER, type Player } from './player'

export type TileState = 'idle' | 'armed' | 'live' | 'spent'
export interface LiveTile extends Tile { state: TileState; time: number; struck: Set<unknown> }

/** Shock tiles: stepping on one arms it, and after a warning it hits everything standing on it, machines included. */
export class Hazards {
  tiles: LiveTile[] = []

  enter(tiles: readonly Tile[]): void { this.tiles = tiles.map((t) => ({ ...t, state: 'idle', time: 0, struck: new Set() })) }

  private on(t: Tile, a: { x: number; y: number; z: number }, reach: number): boolean {
    return Math.abs(a.x - t.at[0]) < t.size[0] / 2 + reach && Math.abs(a.z - t.at[2]) < t.size[1] / 2 + reach && a.y - t.at[1] < HAZARD.height && a.y - t.at[1] > -0.5
  }

  step(dt: number, p: Player, machines: readonly Machine[], events: EventQueue, hurt: (amount: number, x: number, z: number) => void, burn: (m: Machine, amount: number) => void): void {
    for (const t of this.tiles) {
      const [x, y, z] = t.at
      t.time += dt
      if (t.state === 'idle') {
        // Only you set it off, so it stays predictable in a crowd
        if (p.grounded && this.on(t, p, 0)) { t.state = 'armed'; t.time = 0; events.push('arm', x, y, z) }
      } else if (t.state === 'armed') {
        if (t.time >= HAZARD.delay) { t.state = 'live'; t.time = 0; t.struck.clear(); events.push('shock', x, y, z, 0, 1, 0, Math.max(...t.size)) }
      } else if (t.state === 'live') {
        if (!t.struck.has(p) && this.on(t, p, PLAYER.radius * 0.5)) { t.struck.add(p); hurt(HAZARD.damage, x, z) }
        for (const m of machines) if (m.alive && !t.struck.has(m) && this.on(t, m, m.shape.radius * 0.5)) { t.struck.add(m); burn(m, HAZARD.machineDamage) }
        if (t.time >= HAZARD.live) { t.state = 'spent'; t.time = 0 }
      } else if (t.time >= HAZARD.rest) { t.state = 'idle'; t.time = 0 }
    }
  }
}
