/** The first room, also the target range and stress test. Data only: axis-aligned boxes plus optional tilt for ramps. */
export interface Box {
  at: [x: number, y: number, z: number]   // centre
  size: [x: number, y: number, z: number]
  color: number
  tiltX?: number                          // radians, for ramps running along z
  only?: 'visible' | 'solid'              // default: both
}
export type TargetSpec =
  | { kind: 'static'; at: [number, number, number] }
  | { kind: 'rail'; at: [number, number, number]; to: [number, number, number]; speed: number; floating?: boolean }

const FLOOR = 0xb9bcbd, CLIMB = 0x3f8f95, TRIM = 0x34383c
export const WALL = 0xd9dad8, COVER = 0x60666b

/** A hole in the floor: its middle and full size. */
export interface Pit { x: number; z: number; w: number; d: number }
const DEEP = 0x1c2023, WARN = 0xf2b61c

/** Floor, four walls and a dark skirting, for a room whose inner faces are x and z from the middle. */
export function shell(x: number, z: number, pit?: Pit): Box[] {
  return [
    ...(pit ? around(x, z, pit) : [{ at: [0, -0.5, 0], size: [x * 2, 1, z * 2], color: FLOOR } satisfies Box]),
    ...[-1, 1].flatMap((s): Box[] => [
      { at: [0, 4, s * (z + 0.5)], size: [x * 2 + 2, 9, 1], color: WALL },
      { at: [s * (x + 0.5), 4, 0], size: [1, 9, z * 2], color: WALL },
      { at: [0, 0.2, s * (z - 0.1)], size: [x * 2, 0.4, 0.2], color: TRIM },
      { at: [s * (x - 0.1), 0.2, 0], size: [0.2, 0.4, z * 2], color: TRIM },
    ]),
  ]
}
/** The floor around a pit, the shaft below it and a yellow rim. */
function around(x: number, z: number, p: Pit): Box[] {
  const l = p.x - p.w / 2, r = p.x + p.w / 2, n = p.z - p.d / 2, f = p.z + p.d / 2
  const slab = (x0: number, x1: number, z0: number, z1: number): Box => ({ at: [(x0 + x1) / 2, -0.5, (z0 + z1) / 2], size: [x1 - x0, 1, z1 - z0], color: FLOOR })
  return [
    slab(-x, x, -z, n), slab(-x, x, f, z), slab(-x, l, n, f), slab(r, x, n, f),
    { at: [p.x, -9, p.z], size: [p.w, 0.2, p.d], color: 0x0d0f11, only: 'visible' },
    ...[-1, 1].flatMap((s): Box[] => [
      { at: [p.x + s * (p.w / 2 + 0.5), -5, p.z], size: [1, 8, p.d + 2], color: DEEP },
      { at: [p.x, -5, p.z + s * (p.d / 2 + 0.5)], size: [p.w, 8, 1], color: DEEP },
      { at: [p.x + s * (p.w / 2 + 0.15), 0, p.z], size: [0.3, 0.03, p.d + 0.6], color: WARN, only: 'visible' },
      { at: [p.x, 0, p.z + s * (p.d / 2 + 0.15)], size: [p.w, 0.03, 0.3], color: WARN, only: 'visible' },
    ]),
  ]
}
/** Roof beams: scenery only, they stripe the floor with shadow. */
export const BEAM_GAP = 8
export const beams = (x: number, z: number, gap: number): Box[] =>
  Array.from({ length: Math.floor((z * 2) / gap) + 1 }, (_, i) => ({ at: [0, 8.9, -z + i * gap], size: [x * 2 + 2, 0.5, 0.7], color: WALL, only: 'visible' }))

const boxes: Box[] = [
  ...shell(24, 28),

  // Left: ramp up to a long platform
  { at: [-19, 1.5, -12], size: [10, 3, 20], color: CLIMB },
  // Right: stairs up to a platform, with a bridge towards the middle
  { at: [19, 1.5, -14], size: [10, 3, 16], color: CLIMB },
  { at: [9, 2.9, -18], size: [10, 0.2, 3], color: CLIMB },
  // Middle: high perch, only reachable by leaping from the bridge
  { at: [0, 2.4, -18], size: [8, 4.8, 5], color: COVER },

  // Cover
  { at: [-7, 0.6, 2], size: [4, 1.2, 1.2], color: COVER },
  { at: [7, 0.6, 2], size: [4, 1.2, 1.2], color: COVER },
  { at: [0, 1.25, -5], size: [2, 2.5, 2], color: COVER },
  { at: [-12, 1, 10], size: [2, 2, 2], color: COVER },
  { at: [-10, 0.5, 10.5], size: [2, 1, 2], color: COVER },
  { at: [12, 1, 10], size: [2, 2, 2], color: COVER },
  { at: [12, 2.75, 10.2], size: [1.5, 1.5, 1.5], color: COVER },
  // Pillars
  ...[-10, 10].flatMap((x) => [-9, 17].map((z): Box => ({ at: [x, 4, z], size: [1.6, 8, 1.6], color: WALL }))),
]

boxes.push(...beams(24, 24, BEAM_GAP))

/** Slab whose top surface rises from floor level at zLow to `rise` at zHigh, in either direction. */
export function ramp(x: number, width: number, zLow: number, zHigh: number, rise: number, color = CLIMB): Box {
  const run = Math.abs(zLow - zHigh), angle = Math.atan2(rise, run) * Math.sign(zLow - zHigh), t = 0.4
  return {
    at: [x, rise / 2 - (t / 2) * Math.cos(angle), (zLow + zHigh) / 2 - (t / 2) * Math.sin(angle)],
    size: [width, t, Math.hypot(run, rise)], color, tiltX: angle,
  }
}
boxes.push(ramp(-19, 6, 6, -2, 3))

// Stairs: ten 0.3 m steps meeting the right platform at z = -6. You walk on a hidden ramp, so steps never snag.
for (let i = 0; i < 10; i++) {
  const h = 0.3 * (i + 1)
  boxes.push({ at: [19, h / 2, 1.125 - i * 0.75], size: [6, h, 0.75], color: CLIMB, only: 'visible' })
}
boxes.push({ ...ramp(19, 6, 1.875, -5.625, 3), only: 'solid' })
boxes.push({ at: [19, 2.8, -5.8], size: [6, 0.4, 0.5], color: CLIMB, only: 'solid' })

export const RANGE = {
  boxes,
  drums: [[-8.7, 0, -9], [8.7, 0, -9], [1.5, 0, -4.5], [-12, 0, 8.5], [18, 3, -17], [-16, 3, -8]] as [number, number, number][],
  // From cycle 2 on
  saws: [{ a: [-13, 0, 6] as [number, number, number], b: [13, 0, 6] as [number, number, number], from: 1 }],
  vents: [{ at: [-12.3, 0, -12] as [number, number, number], from: 1 }, { at: [12.3, 0, -10] as [number, number, number], from: 1 }],
  spawn: [0, 0.05, 20] as [number, number, number],
  bounds: { x: 22, z: 26 },
  walls: { x: 24, z: 28 },              // inner faces
  enemySpawns: [
    [-20, 0, -25], [-6, 0, -25], [6, 0, -25], [20, 0, -25], [-21, 0, 12], [21, 0, 12], [-14, 0, 24], [14, 0, 24],
    [-20, 3, -16], [20, 3, -18], [0, 0, -12], [-12, 0, -4], [12, 0, -4],
  ] as [number, number, number][],
  targets: [
    { kind: 'static', at: [-3.5, 0, 3] },
    { kind: 'static', at: [4, 0, -8] },
    { kind: 'static', at: [0, 4.8, -18] },
    { kind: 'static', at: [-19, 3, -18] },
    { kind: 'static', at: [19, 3, -10] },
    { kind: 'static', at: [9, 3, -18] },
    { kind: 'rail', at: [-14, 0, -24], to: [14, 0, -24], speed: 5 },
    { kind: 'rail', at: [-9, 0, -1.5], to: [9, 0, -1.5], speed: 3.5 },
    { kind: 'rail', at: [-16, 3, -4], to: [-16, 3, -20], speed: 4 },
    { kind: 'rail', at: [-13, 5, -13], to: [13, 5, -13], speed: 7, floating: true },
  ] satisfies TargetSpec[] as TargetSpec[],
}
