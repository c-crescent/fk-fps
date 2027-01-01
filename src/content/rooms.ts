import { beams, BEAM_GAP, COVER, RANGE, ramp, shell, WALL, type Box, type Pit } from './range'

export interface Room {
  boxes: Box[]
  /** Inner faces of the walls. */
  walls: { x: number; z: number }
  spawn: [number, number, number]
  enemySpawns: [number, number, number][]
  pits?: Pit[]
  tiles?: Tile[]
  drums?: Spot[]
  vents?: Vent[]
  saws?: Saw[]
  /** Shown on the wall and in the interface instead of a number. */
  name?: string
}
/** A shock tile: middle of its top, width and depth. Always on level floor. */
export interface Tile { at: [number, number, number]; size: [number, number] }
/** `height`: feet above this are safe, so a jump clears it. */
export const HAZARD = { delay: 0.8, live: 0.35, rest: 2.5, damage: 15, machineDamage: 60, height: 0.6, fall: 25, fallSafe: 1 }
/** Middle of its foot, on level floor. */
export type Spot = [number, number, number]
/** `from`: the first cycle it is there, counted from 0. Left out: always. */
export interface Vent { at: Spot; from?: number }
/** A saw blade that runs back and forth in a slot between two points, along x or along z. */
export interface Saw { a: Spot; b: Spot; from?: number }
/** Fuel drums: what you hit, or what another blast reaches, burns for `fuse` seconds and goes off. Back at the next wave. */
export const DRUM = { radius: 0.42, height: 1.1, fuse: 0.8, blast: 4.5, damage: 30, machineDamage: 160 }
/** Steam vents: `warn` seconds of hissing, then a blast that throws up whatever stands on it. `lift` is how high you fly. */
export const VENT = { radius: 1.2, rest: 3.2, warn: 0.9, blow: 0.5, reach: 2, damage: 10, lift: 4.6, machineDamage: 25, toss: 11 }
/** Saws: `height` above the floor is safe, so a jump clears them. `pause` is how long they stop at each end. */
export const SAW = { radius: 0.8, width: 0.16, speed: 8, pause: 0.6, height: 0.75, damage: 25, machineDamage: 60, again: 0.8 }
/** A run is 3 rooms of 3 waves. */
export const WAVES_PER_ROOM = 3
/** The machines get bolder: this many more may attack at once in each following room. */
export const BOLDER = 1

const SAND = 0xb8954f, MOSS = 0x6f8f57
const mirror = (f: (s: number) => Box[]): Box[] => [-1, 1].flatMap(f)

/** An island in the middle, ramps at both ends, and an open ring to run around it. */
const island: Room = {
  // The narrow parts of the ring, the top of the island and the foot of both ramps
  tiles: [{ at: [-11.5, 0, 0], size: [4, 4] }, { at: [11.5, 0, 0], size: [4, 4] }, { at: [0, 3, 0], size: [4, 4] }, { at: [0, 0, 15.2], size: [4, 3] }, { at: [0, 0, -15.2], size: [4, 3] }],
  drums: [[16, 0, 3.5], [-16, 0, -3.5], [9, 0, 16.7], [-9, 0, -16.7], [-6.5, 3, 3.8]],
  // Beside the island: the quick way up, if you take the steam
  vents: [{ at: [6, 0, 6.8] }, { at: [-6, 0, -6.8] }],
  saws: [{ a: [18.3, 0, -7], b: [18.3, 0, 7], from: 1 }, { a: [-18.3, 0, 7], b: [-18.3, 0, -7], from: 1 }],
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

/** Two long terraces above a middle lane with a pit in it, joined by two bridges: high and low ground cross everywhere. */
const PIT: Pit = { x: 0, z: 0, w: 9, d: 9 }
const terraces: Room = {
  pits: [PIT],
  // On both bridges and both terraces: the high ground is not a place to camp
  tiles: [{ at: [0, 3, 7], size: [4, 3.6] }, { at: [0, 3, -7], size: [4, 3.6] }, { at: [-15.5, 3, 0], size: [4, 4] }, { at: [15.5, 3, 0], size: [4, 4] }],
  drums: [[10.5, 0, -1.5], [-10.5, 0, 1.5], [3, 0, -20], [-3, 0, 20], [19.5, 3, 2.5], [-19.5, 3, -2.5]],
  // Across the middle lane, where it is widest
  saws: [{ a: [-12, 0, -11.5], b: [12, 0, -11.5] }, { a: [12, 0, 11.5], b: [-12, 0, 11.5], from: 1 }],
  vents: [{ at: [11.6, 0, 3.5], from: 1 }, { at: [-11.6, 0, -3.5], from: 1 }],
  walls: { x: 23, z: 30 }, spawn: [0, 0.05, 25],
  boxes: [
    ...shell(23, 30, PIT),
    ...mirror((s) => [
      { at: [s * 18, 1.5, 0], size: [10, 3, 26], color: MOSS },
      ramp(s * 18, 6, 21, 13, 3, MOSS), ramp(s * 18, 6, -21, -13, 3, MOSS),
      // One bridge across the lane on each side of the middle
      { at: [0, 2.9, s * 7], size: [26, 0.2, 4], color: MOSS },
      { at: [s * 19.5, 3.6, 0], size: [1.2, 1.2, 4], color: COVER },
      { at: [s * 6, 0.6, 15], size: [4, 1.2, 1.2], color: COVER }, { at: [s * 6, 0.6, -15], size: [4, 1.2, 1.2], color: COVER },
      { at: [s * 10.5, 1.25, 0], size: [2, 2.5, 2], color: COVER },
      { at: [s * 5, 1, s * 20], size: [3, 2, 1.5], color: COVER },
      { at: [s * 9, 4, 22], size: [1.6, 8, 1.6], color: WALL }, { at: [s * 9, 4, -22], size: [1.6, 8, 1.6], color: WALL },
    ]),
    ...beams(23, 24, BEAM_GAP),
  ],
  enemySpawns: [
    [-19, 0, -26], [-6, 0, -26], [6, 0, -26], [19, 0, -26], [-19, 0, 26], [19, 0, 26], [-18, 3, -8], [18, 3, -8], [-18, 3, 8], [18, 3, 8], [0, 0, -12], [0, 0, 11], [-10, 0, 10], [10, 0, -10],
  ],
}

/** The boss arena: flat and open, with six pillars from floor to roof to hide behind. */
const arena: Room = {
  name: 'Kestrel', walls: { x: 22, z: 22 }, spawn: [0, 0.05, 19],
  boxes: [
    ...shell(22, 22),
    ...[[11, 0], [-11, 0], [5.5, 9.5], [-5.5, 9.5], [5.5, -9.5], [-5.5, -9.5]].flatMap(([x, z]): Box[] => [
      { at: [x!, 4.3, z!], size: [2.4, 8.6, 2.4], color: COVER },
      { at: [x!, 0.2, z!], size: [2.8, 0.4, 2.8], color: 0x34383c },
    ]),
    ...beams(22, 20, BEAM_GAP),
  ],
  enemySpawns: [[-19, 0, -19], [0, 0, -20], [19, 0, -19], [-20, 0, 0], [20, 0, 0], [-19, 0, 19], [19, 0, 19], [0, 0, 0], [-8, 0, 20], [8, 0, 20]],
}

/** The Adder's arena: wide and flat, with four thick pillars it winds around. */
const den: Room = {
  name: 'Adder', walls: { x: 24, z: 24 }, spawn: [0, 0.05, 20],
  boxes: [
    ...shell(24, 24),
    ...[[8, 8], [-8, 8], [8, -8], [-8, -8]].flatMap(([x, z]): Box[] => [
      { at: [x!, 4.3, z!], size: [3, 8.6, 3], color: MOSS },
      { at: [x!, 0.2, z!], size: [3.4, 0.4, 3.4], color: 0x34383c },
    ]),
    ...beams(24, 22, BEAM_GAP),
  ],
  enemySpawns: [[-21, 0, -21], [0, 0, -22], [21, 0, -21], [-22, 0, 0], [22, 0, 0], [-21, 0, 21], [21, 0, 21], [0, 0, 0], [-9, 0, 22], [9, 0, 22]],
}

/** The Swordmaster's hall: two rows of slim pillars with open floor between them. */
const hall: Room = {
  name: 'Swordmaster', walls: { x: 21, z: 24 }, spawn: [0, 0.05, 20],
  boxes: [
    ...shell(21, 24),
    ...mirror((s) => [-15, -5, 5, 15].flatMap((z): Box[] => [
      { at: [s * 11, 4.3, z], size: [1.8, 8.6, 1.8], color: SAND },
      { at: [s * 11, 0.2, z], size: [2.2, 0.4, 2.2], color: 0x34383c },
    ])),
    ...beams(21, 22, BEAM_GAP),
  ],
  enemySpawns: [[-18, 0, -21], [0, 0, -22], [18, 0, -21], [-19, 0, 0], [19, 0, 0], [-18, 0, 21], [18, 0, 21], [0, 0, 0], [-7, 0, 22], [7, 0, 22]],
}

/** Three rooms, then each cycle's arena. */
export const ROOMS: readonly Room[] = [RANGE, island, terraces, arena, den, hall]
/** The first boss's arena. Every room from here on belongs to a boss. */
export const BOSS_ROOM = 3
/** The boss is the wave after the last room's. Its number also counts as a wave, so a cycle is this long. */
export const LAST_WAVE = BOSS_ROOM * WAVES_PER_ROOM + 1
/** Which cycle a wave belongs to, from 0. */
export const cycleOf = (wave: number): number => Math.floor((wave - 1) / LAST_WAVE)
export const isBoss = (wave: number): boolean => wave > 0 && wave % LAST_WAVE === 0
/** Waves as the player counts them: without the bosses. */
export const waveNumber = (wave: number): number => wave - cycleOf(wave)
/** How many cycles there are. Beating the last one's boss ends the run for good. */
export const CYCLES = 3
/** The room a wave belongs to: every cycle goes through the same three, then to its boss. */
export const roomOf = (wave: number): number => { const n = (wave - 1) % LAST_WAVE; return n === LAST_WAVE - 1 ? BOSS_ROOM + Math.min(CYCLES - 1, cycleOf(wave)) : Math.floor(n / WAVES_PER_ROOM) }
/** For a start further on. From cycle 2 it comes with as many cards as a run would have by then: one for every wave, none for a boss. */
export const startAt = (wave: number): { wave: number; cards: number } => ({ wave, cards: cycleOf(wave) ? wave - 1 - cycleOf(wave) : 0 })
