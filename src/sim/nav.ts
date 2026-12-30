import type { Box, Pit } from '../content/range'

const CELL = 1, STEP = 0.45, CLIMB = 0.47, EDGE = 0.3, DROP = 5.5
const STRAIGHT = 5, DIAGONAL = 7, RING = 8

/**
 * Walkable grid with several floors per cell (under and on top of the bridge), plus one shared
 * "which way to the player" map. One map serves any number of machines of similar size, so crowds are cheap.
 */
export class Nav {
  readonly count: number
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array
  /** For each node, the next node on the way to the player, or -1. */
  readonly next: Int32Array
  private readonly dist: Int32Array
  private readonly minX: number; private readonly minZ: number
  private readonly w: number; private readonly h: number
  private readonly first: Int32Array                       // nodes of cell c are first[c] .. first[c + 1]
  private readonly inFrom: Int32Array; private readonly inNode: Int32Array; private readonly inCost: Uint8Array
  private readonly ring: number[][] = Array.from({ length: RING }, () => [])

  constructor(boxes: readonly Box[], bounds: { x: number; z: number }, radius = 0.4, clearance = 2.4, pits: readonly Pit[] = [], berth = 0) {
    const solid = boxes.filter((b) => b.only !== 'visible')
    this.minX = -bounds.x; this.minZ = -bounds.z
    this.w = Math.round((bounds.x * 2) / CELL); this.h = Math.round((bounds.z * 2) / CELL)
    const xs: number[] = [], ys: number[] = [], zs: number[] = []
    this.first = new Int32Array(this.w * this.h + 1)
    for (let c = 0; c < this.w * this.h; c++) {
      this.first[c] = xs.length
      const x = this.minX + ((c % this.w) + 0.5) * CELL, z = this.minZ + (Math.floor(c / this.w) + 0.5) * CELL
      const tops = solid.filter((b) => covers(b, x, z, 0)).map((b) => topAt(b, z)).sort((a, b) => a - b)
      let last = -99
      // Big machines keep this far from a pit, so their way must too
      if (pits.some((p) => Math.abs(x - p.x) < p.w / 2 + berth && Math.abs(z - p.z) < p.d / 2 + berth)) continue
      for (const y of tops) {
        if (y - last < 0.05) continue
        const blocked = solid.some((b) => {
          if (!covers(b, x, z, radius)) return false
          const top = topAt(b, z), bottom = top - thickness(b)
          return top > y + STEP && bottom < y + clearance
        })
        // Stay off the very edge of platforms, where a machine's feet would slip
        const supported = [[EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]].every(([ox, oz]) =>
          solid.some((b) => covers(b, x + ox!, z + oz!, 0) && Math.abs(topAt(b, z + oz!) - y) < 0.3))
        if (!blocked && supported) { xs.push(x); ys.push(y); zs.push(z); last = y }
      }
    }
    this.first[this.w * this.h] = xs.length
    this.count = xs.length
    this.x = Float32Array.from(xs); this.y = Float32Array.from(ys); this.z = Float32Array.from(zs)
    this.next = new Int32Array(this.count).fill(-1); this.dist = new Int32Array(this.count)

    // Edges stored backwards (who can walk INTO this node), because the search starts at the player
    const from: number[] = [], node: number[] = [], cost: number[] = []
    for (let c = 0; c < this.w * this.h; c++) {
      const cx = c % this.w, cz = Math.floor(c / this.w)
      for (let n = this.first[c]!; n < this.first[c + 1]!; n++) {
        from.push(node.length)
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dz) || !this.inside(cx + dx, cz + dz)) continue
          const o = c + dx + dz * this.w, diagonal = dx !== 0 && dz !== 0
          for (let m = this.first[o]!; m < this.first[o + 1]!; m++) {
            const rise = this.y[n]! - this.y[m]!
            if (rise > CLIMB || rise < -DROP) continue
            // Down from a bridge or a ramp only over its edge, never through it to the floor below
            if (rise < -CLIMB && this.hasFloor(c, this.y[m]!)) continue
            // No cutting corners, and only walk off ledges straight on
            if (diagonal && (rise < -CLIMB || !this.hasFloor(c + dx, this.y[n]!) || !this.hasFloor(c + dz * this.w, this.y[n]!))) continue
            node.push(m); cost.push((diagonal ? DIAGONAL : STRAIGHT) + (rise < -CLIMB ? 2 : 0))
          }
        }
      }
    }
    from.push(node.length)
    this.inFrom = Int32Array.from(from); this.inNode = Int32Array.from(node); this.inCost = Uint8Array.from(cost)
  }

  private inside(cx: number, cz: number): boolean { return cx >= 0 && cz >= 0 && cx < this.w && cz < this.h }
  private hasFloor(c: number, y: number): boolean {
    for (let n = this.first[c]!; n < this.first[c + 1]!; n++) if (Math.abs(this.y[n]! - y) <= CLIMB) return true
    return false
  }

  /** The floor under a point, or the closest one in a neighbouring cell. -1 if there is none. */
  nodeAt(x: number, y: number, z: number): number {
    const cx = Math.floor((x - this.minX) / CELL), cz = Math.floor((z - this.minZ) / CELL)
    let best = -1, bestD = Infinity
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!this.inside(cx + dx, cz + dz)) continue
      const c = cx + dx + (cz + dz) * this.w
      for (let n = this.first[c]!; n < this.first[c + 1]!; n++) {
        const below = y + 0.6 - this.y[n]!
        if (below < 0) continue
        const d = Math.hypot(this.x[n]! - x, this.z[n]! - z) + below * 0.8 + (dx || dz ? 1 : 0)
        if (d < bestD) { bestD = d; best = n }
      }
    }
    return best
  }

  /** The closest floor on this level from which the player can be reached, however far. -1 if there is none. */
  closest(x: number, y: number, z: number): number {
    let best = -1, bestD = Infinity
    for (let n = 0; n < this.count; n++) {
      const d = Math.hypot(this.x[n]! - x, this.z[n]! - z)
      if (d < bestD && Math.abs(this.y[n]! - y) < 0.6 && this.next[n]! >= 0) { bestD = d; best = n }
    }
    return best
  }

  /** Recomputes the map towards a point. If it cannot be reached, leads to the floor around it instead. */
  aim(x: number, y: number, z: number): void {
    const start = this.nodeAt(x, y, z)
    if (start >= 0 && this.flood([start]) > this.count * 0.3) return
    const around: number[] = []
    for (let n = 0; n < this.count; n++) if (this.y[n]! < y && Math.hypot(this.x[n]! - x, this.z[n]! - z) < 4) around.push(n)
    if (around.length) this.flood(around)
  }

  private flood(starts: number[]): number {
    const { dist, next, ring } = this
    dist.fill(0x3fffffff); next.fill(-1)
    for (const r of ring) r.length = 0
    for (const s of starts) { dist[s] = 0; next[s] = s; ring[0]!.push(s) }
    let reached = 0
    for (let d = 0, empty = 0; empty < RING; d++) {
      const bucket = ring[d % RING]!
      if (!bucket.length) { empty++; continue }
      empty = 0
      for (let i = 0; i < bucket.length; i++) {
        const n = bucket[i]!
        if (dist[n] !== d) continue
        reached++
        for (let e = this.inFrom[n]!; e < this.inFrom[n + 1]!; e++) {
          const m = this.inNode[e]!, nd = d + this.inCost[e]!
          if (nd < dist[m]!) { dist[m] = nd; next[m] = n; ring[nd % RING]!.push(m) }
        }
      }
      bucket.length = 0
    }
    return reached
  }

  /** True if walking in a straight line stays on connected floor, and ends at height `by` when given: not on a bridge above the place. */
  clear(ax: number, ay: number, az: number, bx: number, bz: number, by?: number): boolean {
    const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 0.5)
    let y = ay
    for (let i = 1; i <= n; i++) {
      const cx = Math.floor((ax + ((bx - ax) * i) / n - this.minX) / CELL), cz = Math.floor((az + ((bz - az) * i) / n - this.minZ) / CELL)
      if (!this.inside(cx, cz)) return false
      const c = cx + cz * this.w
      let found = false
      for (let k = this.first[c]!; k < this.first[c + 1]!; k++) if (Math.abs(this.y[k]! - y) <= CLIMB) { y = this.y[k]!; found = true; break }
      if (!found) return false
    }
    return by === undefined || Math.abs(y - by) <= CLIMB
  }
}

function covers(b: Box, x: number, z: number, grow: number): boolean {
  const hz = (b.size[2] / 2) * Math.cos(b.tiltX ?? 0)
  return Math.abs(x - b.at[0]) <= b.size[0] / 2 + grow && Math.abs(z - b.at[2]) <= hz + grow
}
const thickness = (b: Box) => b.size[1] / Math.cos(b.tiltX ?? 0)
const topAt = (b: Box, z: number) => b.at[1] + thickness(b) / 2 - (z - b.at[2]) * Math.tan(b.tiltX ?? 0)
