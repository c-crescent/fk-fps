import { beams, BEAM_GAP, COVER, RANGE, ramp, shell, WALL, type Box } from './range'

export interface Room {
  boxes: Box[]
  /** Inner faces of the walls. */
  walls: { x: number; z: number }
  spawn: [number, number, number]
  enemySpawns: [number, number, number][]
}
/** A run is 3 rooms of 3 waves. */
export const WAVES_PER_ROOM = 3
/** The machines get bolder: this many more may attack at once in each following room. */
export const BOLDER = 1

const SAND = 0xb8954f, MOSS = 0x6f8f57
const mirror = (f: (s: number) => Box[]): Box[] => [-1, 1].flatMap(f)

/** An island in the middle, ramps at both ends, and an open ring to run around it. */
const island: Room = {
  walls: { x: 26, z: 25 }, spawn: [0, 0.05, 20],
  boxes: [
    ...shell(26, 25),
    { at: [0, 1.5, 0], size: [16, 3, 10], color: SAND },
    ramp(0, 6, 13, 5, 3, SAND), ramp(0, 6, -13, -5, 3, SAND),
    { at: [-4.5, 3.6, 0], size: [3, 1.2, 1.2], color: COVER }, { at: [4.5, 3.6, 0], size: [3, 1.2, 1.2], color: COVER },
    ...mirror((s) => [
      // Tall blocks beside the island: they break the ring's long views
      { at: [s * 16, 1.25, 0], size: [2, 2.5, 6], color: COVER },
      ...mirror((q): Box[] => [
        { at: [s * 13, 0.6, q * 11], size: [4, 1.2, 1.2], color: COVER },
        { at: [s * 20, 1, q * 9], size: [2, 2, 2], color: COVER },
        { at: [s * 20, 0.5, q * 10.5], size: [2, 1, 1], color: COVER },
        { at: [s * 9, 4, q * 18], size: [1.6, 8, 1.6], color: WALL },
      ]),
    ]),
    ...beams(26, 24, BEAM_GAP),
  ],
  enemySpawns: [
    [-22, 0, -21], [-8, 0, -22], [8, 0, -22], [22, 0, -21], [-23, 0, 0], [23, 0, 0], [-22, 0, 20], [22, 0, 20], [-12, 0, 22], [12, 0, 22], [0, 3, -3], [0, 0, -18],
  ],
}

/** Two long terraces above a middle lane, joined by two bridges: high and low ground cross everywhere. */
const terraces: Room = {
  walls: { x: 23, z: 30 }, spawn: [0, 0.05, 25],
  boxes: [
    ...shell(23, 30),
    ...mirror((s) => [
      { at: [s * 18, 1.5, 0], size: [10, 3, 26], color: MOSS },
      ramp(s * 18, 6, 21, 13, 3, MOSS), ramp(s * 18, 6, -21, -13, 3, MOSS),
      // One bridge across the lane on each side of the middle
      { at: [0, 2.9, s * 7], size: [26, 0.2, 4], color: MOSS },
      { at: [s * 19.5, 3.6, 0], size: [1.2, 1.2, 4], color: COVER },
      { at: [s * 6, 0.6, 15], size: [4, 1.2, 1.2], color: COVER }, { at: [s * 6, 0.6, -15], size: [4, 1.2, 1.2], color: COVER },
      { at: [s * 6.5, 1.25, 0], size: [2, 2.5, 2], color: COVER },
      { at: [s * 5, 1, s * 20], size: [3, 2, 1.5], color: COVER },
      { at: [s * 9, 4, 22], size: [1.6, 8, 1.6], color: WALL }, { at: [s * 9, 4, -22], size: [1.6, 8, 1.6], color: WALL },
    ]),
    ...beams(23, 24, BEAM_GAP),
  ],
  enemySpawns: [
    [-19, 0, -26], [-6, 0, -26], [6, 0, -26], [19, 0, -26], [-19, 0, 26], [19, 0, 26], [-18, 3, -8], [18, 3, -8], [-18, 3, 8], [18, 3, 8], [0, 0, -12], [0, 0, 2], [-10, 0, 10], [10, 0, -10],
  ],
}

export const ROOMS: readonly Room[] = [RANGE, island, terraces]
export const LAST_WAVE = ROOMS.length * WAVES_PER_ROOM
/** The room a wave belongs to. Waves past the end stay in the last one. */
export const roomOf = (wave: number): number => Math.min(ROOMS.length - 1, Math.floor((wave - 1) / WAVES_PER_ROOM))
