/** How the game looks: the room's colours and light. The interface's half is in src/ui/style.css, under the same names. */
export type StyleId = 'graphite' | 'night' | 'wire'
export const STYLES: Record<StyleId, string> = { graphite: 'Graphite', night: 'Night yard', wire: 'Wireframe' }
export const isStyle = (id: unknown): id is StyleId => typeof id === 'string' && Object.hasOwn(STYLES, id)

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
  /** Lines along the edges of everything you can stand on or hide behind. */
  edges?: { color: number; opacity: number }
  /** Glowing strips under the roof beams. */
  lamps?: number
  sign: { back: string; text: string; border?: string }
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
export const DARK: Record<StyleId, Look> = {
  // Matte charcoal and the game's own orange
  graphite: {
    sky: 0x121415, fog: [30, 105], top: 0xe6ecf2, bottom: 0x5b5a58, ambient: 1.5, sun: 0xfff0dc, sunlight: 2.2,
    swap: { [FLOOR]: 0x34383a, [WALL]: 0x2a2d2f, [COVER]: 0x54595d, [CLIMB]: 0x2f5559, [TRIM]: 0x17191a, [SAND]: 0x5e4f33, [MOSS]: 0x425338, [DEEP]: 0x0e1011 },
    grid: [150, 168, 200], edges: { color: 0x9aa1a5, opacity: 0.35 },
    sign: { back: '#a83312', text: '#ece8e4' }, bulletMark: 0x9aa1a5, glow: 0.45, rim: 0.5, rimColor: 0xdfe8ee, gun: 0.5,
  },
  // Outdoors after dark: blue haze, hard moonlight, warm lamps overhead
  night: {
    sky: 0x0e1a2b, fog: [16, 82], top: 0x9dbbe6, bottom: 0x2b3346, ambient: 1.5, sun: 0xbfd6ff, sunlight: 2.6,
    swap: { [FLOOR]: 0x2c3a4d, [WALL]: 0x26344a, [COVER]: 0x4b5b70, [CLIMB]: 0x285a6c, [TRIM]: 0x0f1826, [SAND]: 0x6a5a45, [MOSS]: 0x39584f, [DEEP]: 0x0a111c },
    grid: [205, 200, 150], lamps: 0xffcf94,
    sign: { back: '#16243a', text: '#ffcf94' }, bulletMark: 0x0a0f18, glow: 0.5, rim: 0.7, rimColor: 0xa9c8ff, gun: 0.5,
  },
  // Near-black, with the room drawn in pale lines
  wire: {
    sky: 0x060708, fog: [26, 95], top: 0xffffff, bottom: 0x777777, ambient: 1.5, sun: 0xffffff, sunlight: 1.5,
    swap: { [FLOOR]: 0x0f1112, [WALL]: 0x0c0d0e, [COVER]: 0x16191b, [CLIMB]: 0x0d1c1f, [TRIM]: 0x060708, [SAND]: 0x1f1a10, [MOSS]: 0x121c10, [DEEP]: 0x040505 },
    grid: [90, 122, 200], edges: { color: 0xd6dfdc, opacity: 0.8 },
    sign: { back: '#060708', text: '#d6dfdc', border: '#d6dfdc' }, bulletMark: 0xd6dfdc, glow: 0.7, rim: 0.9, rimColor: 0xffffff, gun: 0.42,
  },
}
export const lookOf = (theme: 'dark' | 'light', style: StyleId): Look => theme === 'light' ? LIGHT : DARK[style]
