/** How the game looks: the room's colours and light. The interface's half is in src/ui/style.css. */
export interface Look {
  sky: number
  fog: [near: number, far: number]
  /** Light from above and from below, and the sun: colour and strength. */
  top: number; bottom: number; ambient: number
  sun: number; sunlight: number
  /** The room data is written in the light theme's colours; this swaps them. Colours not listed stay. */
  swap: Record<number, number>
  /** Grey levels of the surface, its fine lines and its 4 m lines. */
  grid: [base: number, fine: number, main: number]
  /** Glowing strips under the roof beams. */
  lamps?: number
  sign: { back: string; text: string }
  bulletMark: number
  /** Keeps machines clear of a dark room: how much of their own colour glows, and the light around their outline. */
  glow: number; rim: number; rimColor: number
  /** Light on the gun in your hands. */
  gun: number
}

const FLOOR = 0xb9bcbd, WALL = 0xd9dad8, COVER = 0x60666b, CLIMB = 0x3f8f95, TRIM = 0x34383c, SAND = 0xb8954f, MOSS = 0x6f8f57, DEEP = 0x1c2023

export const LIGHT: Look = {
  sky: 0xdfe5e6, fog: [35, 110], top: 0xf2f8ff, bottom: 0x8d8a84, ambient: 1.55, sun: 0xfff6ea, sunlight: 2.7, swap: {}, grid: [255, 218, 160],
  sign: { back: '#ff4a1c', text: '#fff' }, bulletMark: 0x24272a, glow: 0, rim: 0, rimColor: 0xffffff, gun: 1,
}
/** Outdoors after dark: blue haze, hard moonlight, warm lamps overhead. */
export const DARK: Look = {
  sky: 0x0e1a2b, fog: [16, 82], top: 0x9dbbe6, bottom: 0x2b3346, ambient: 1.5, sun: 0xbfd6ff, sunlight: 2.6,
  swap: { [FLOOR]: 0x2c3a4d, [WALL]: 0x26344a, [COVER]: 0x4b5b70, [CLIMB]: 0x285a6c, [TRIM]: 0x0f1826, [SAND]: 0x6a5a45, [MOSS]: 0x39584f, [DEEP]: 0x0a111c },
  grid: [205, 200, 150], lamps: 0xffcf94,
  sign: { back: '#16243a', text: '#ffcf94' }, bulletMark: 0x0a0f18, glow: 0.5, rim: 0.7, rimColor: 0xa9c8ff, gun: 0.5,
}
