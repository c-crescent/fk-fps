import type { KitId } from '../content/kits'
import type { StatId, UtilityId } from '../content/upgrades'

/**
 * The pictures on the upgrade cards: 64 by 64 drawings made of a few shared parts, so that a machine, a drone or a
 * blast looks the same on every card. Colours are classes, so both looks of the game share one drawing:
 * w glowing core, f light side, d shaded side, k background, h hot, c cold, a acid, v shock, r health, p Reap and Blink, b shield.
 */
type Ink = 'w' | 'f' | 'd' | 'k' | 'h' | 'c' | 'a' | 'v' | 'r' | 'p' | 'b'
const n = (v: number) => +v.toFixed(1)
const shape = (ink: Ink, d: string) => `<path class="${ink}" d="${d}"/>`
/** A drawn line; `gap` makes it dashed. */
const line = (ink: Ink, d: string, w = 4, gap = 0) => `<path class="s ${ink}" stroke-width="${w}"${gap ? ` stroke-dasharray="${gap}"` : ''} d="${d}"/>`
const put = (part: string, x: number, y: number, s = 1, turn = 0) => `<g transform="translate(${x} ${y})${turn ? ` rotate(${turn})` : ''}${s !== 1 ? ` scale(${s})` : ''}">${part}</g>`
const faint = (part: string) => `<g opacity=".4">${part}</g>`
const poly = (points: number, r: (i: number) => number, from: number) => 'M' + Array.from({ length: points }, (_, i) => {
  const a = from + (i * 2 * Math.PI) / points; return `${n(r(i) * Math.cos(a))} ${n(r(i) * Math.sin(a))}`
}).join('L') + 'Z'
const ring = (ink: Ink, x: number, y: number, r: number, w = 3, gap = 0) => `<circle class="s ${ink}" stroke-width="${w}"${gap ? ` stroke-dasharray="${gap}"` : ''} cx="${x}" cy="${y}" r="${r}"/>`
const dot = (ink: Ink, x: number, y: number, r: number) => put(shape(ink, poly(8, () => r, Math.PI / 8)), x, y)

const head = (ink: Ink, x: number, y: number, turn: number, w: number) => put(shape(ink, `M0 ${-w * 1.7}L${w * 2.2} 0L0 ${w * 1.7}Z`), x, y, 1, turn)
const arrow = (ink: Ink, x1: number, y1: number, x2: number, y2: number, w = 4, gap = 0) => {
  const a = Math.atan2(y2 - y1, x2 - x1), x = x2 - Math.cos(a) * w * 2, y = y2 - Math.sin(a) * w * 2
  return line(ink, `M${x1} ${y1}L${n(x)} ${n(y)}`, w, gap) + head(ink, n(x), n(y), n(a * 180 / Math.PI), w)
}
/** Part of a circle with a point at the end, clockwise, in degrees from the right. */
const round = (ink: Ink, x: number, y: number, r: number, from: number, to: number, w = 4) => {
  const at = (deg: number) => { const a = deg * Math.PI / 180; return `${n(x + r * Math.cos(a))} ${n(y + r * Math.sin(a))}` }, [hx, hy] = at(to).split(' ')
  return line(ink, `M${at(from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}`, w) + head(ink, +hx!, +hy!, to + 90, w)
}
/** A curve with a point at the end. The last two numbers are its end, the two before them its bend. */
const curve = (ink: Ink, x1: number, y1: number, bx: number, by: number, x2: number, y2: number, w = 4, gap = 0) =>
  line(ink, `M${x1} ${y1}Q${bx} ${by} ${x2} ${y2}`, w, gap) + head(ink, x2, y2, n(Math.atan2(y2 - by, x2 - bx) * 180 / Math.PI), w)
const up = (ink: Ink, x: number, y: number, s = 1) => put(shape(ink, 'M0 -6L11 5V11L0 0L-11 11V5Z'), x, y, s)
const fast = (ink: Ink, x: number, y: number, s = 1) => put(up(ink, 0, 0) + up(ink, 0, 10), x, y, s, 90)
/** How many charges a skill holds. */
const pips = (count: number, x = 32, y = 57) => Array.from({ length: count }, (_, i) => shape('h', `M${x - count * 8 + i * 16 + 1.5} ${y - 3}h13v6h-13Z`)).join('')

// Machines and people
const BOT = shape('d', 'M-8 4H-3V11H-8ZM3 4H8V11H3Z') + shape('f', 'M-8 -10H8L11 5H-11Z') + shape('d', 'M3 -10H8L11 5H5Z')
const bot = (x: number, y: number, s = 1, eye: Ink = 'h', turn = 0) => put(BOT + shape(eye, 'M-6 -5H5V-1H-6Z'), x, y, s, turn)
const YOU = shape('f', 'M-3 -18H3L5 -15V-10L3 -7H-3L-5 -10V-15ZM-8 -5H8L5 8H-5Z') + shape('d', 'M2 -5H8L5 8H1ZM-5 9H-1V19H-5ZM1 9H5V19H1Z')
const you = (x: number, y: number, s = 1, turn = 0) => put(YOU, x, y, s, turn)
const DRONE = shape('d', 'M-15 -5H15V-2H-15Z') + shape('f', 'M-21 -9H-8V-6H-21ZM8 -9H21V-6H8ZM-8 -5H8L5 6H-5Z') + shape('h', 'M-4 -1H4V2H-4Z')
const drone = (x: number, y: number, s = 1, turn = 0) => put(DRONE, x, y, s, turn)
const CART = shape('f', 'M-14 -8H14L18 3H-18Z') + shape('d', 'M6 -8H14L18 3H9ZM-17 5H-7V13H-17ZM7 5H17V13H7Z') + shape('h', 'M-8 -4H3V0H-8Z')
const STAND = shape('d', 'M-11 16L-4 3H3L10 16H5L-0.500 7L-6 16Z') + shape('f', 'M-11 -10H5V3H-11Z') + shape('h', 'M-7 -6H-1V-2H-7Z')
/** A turret; `barrel` is its length, `fat` its height. */
const turret = (x: number, y: number, s = 1, barrel = 12, fat = 5, turn = 0) => put(STAND + shape('d', `M6 ${-4 - fat / 2}h${barrel}v${fat}h${-barrel}Z`), x, y, s, turn)

// Weapons and things
const REVOLVER = shape('f', 'M-12 -13H30V-5H-12Z') + shape('d', 'M9 -4H26V0H9ZM-24 -9H-13V7H-16L-20 20H-31L-24 3Z') + shape('f', 'M-12 -4H7V8H-12Z') + shape('h', 'M-9 -1H4V1H-9ZM-9 3.500H4V5.500H-9Z')
const SHOTGUN = shape('f', 'M-12 -6H31V-1H-12Z') + shape('d', 'M-30 -3L-13 -6V4L-28 11ZM-12 0H-4V4H-12Z') + shape('h', 'M2 0H20V5H2Z')
const THROWER = shape('f', 'M-26 -9H10V-1H-26Z') + shape('d', 'M10 -7H18V-3H10ZM-9 0H-3V11H-9Z') + shape('h', 'M-26 1H-12V13H-26Z')
const SWORD = shape('d', 'M-24 18L-12 6L-6 12L-18 24Z') + shape('h', 'M-15 0L0 15L-4 19L-19 4Z') + shape('f', 'M-10 4L14 -24L26 -28L-2 12Z') + shape('d', 'M26 -28L22 -15L-2 12L-6 8Z')
const SCYTHE = shape('d', 'M-18 28L10 -22L15 -19L-13 30Z') + shape('p', 'M16 -26Q-14 -32 -28 -4Q-10 -18 10 -14Z') + shape('f', 'M10 -14Q-10 -18 -28 -4Q-8 -23 13 -20Z')
const HAMMER = shape('d', 'M-20 22L4 -4L9 1L-15 27Z') + shape('f', 'M-8 -14L4 -26L24 -6L12 6Z') + shape('d', 'M2 -4L14 -16L24 -6L12 6Z') + shape('h', 'M-8 -14L-4 -18L16 2L12 6Z')
const FIST = `<g transform="rotate(90)">${shape('f', 'M-14 -14H-6V5H-14ZM-5 -16H2V5H-5ZM3 -16H10V5H3ZM11 -14H18V5H11Z') + shape('d', 'M-14 6H18V13L10 18V30H-6V18L-14 13Z') + shape('h', 'M-6 20H10V25H-6Z')}</g>`
const BULLET = shape('h', 'M-14 -6H-7V6H-14Z') + shape('f', 'M-5 -6H4Q12 -5 16 0H-5Z') + shape('d', 'M-5 0H16Q12 5 4 6H-5Z')
const bullet = (x: number, y: number, s = 1, turn = 0) => put(BULLET, x, y, s, turn)
/** A bullet all in one colour. */
const round1 = (ink: Ink, x: number, y: number, s = 1, turn = 0) => put(shape(ink, 'M-10 -5H2Q9 -4 13 0Q9 4 2 5H-10Z'), x, y, s, turn)
const MISSILE = shape('d', 'M-14 -8L-6 -4V4L-14 8Z') + shape('f', 'M-9 -4H6L14 0L6 4H-9Z') + shape('h', 'M-22 -3L-11 -2V2L-22 3Z')
const missile = (x: number, y: number, s = 1, turn = 0) => put(MISSILE, x, y, s, turn)
const BALL = shape('f', poly(8, () => 10, Math.PI / 8)) + shape('d', 'M3.800 -9.200L9.200 -3.800V3.800L3.800 9.200H-3.800L-9.200 3.800L2 2Z')
const ball = (x: number, y: number, r = 10) => put(BALL, x, y, r / 10)
const grenade = (x: number, y: number, s = 1) => put(shape('d', 'M-4 -15H4V-9H-4Z') + shape('h', 'M4 -16H8L13 -6L10 -4L4 -12Z') + BALL, x, y, s)
const boom = (x: number, y: number, r: number, ink: Ink = 'h') => put(shape(ink, poly(16, (i) => (i % 2 ? 0.55 : 1) * r, 0.2)) + shape('w', poly(16, (i) => (i % 2 ? 0.25 : 0.45) * r, 0.2)), x, y)
const flame = (x: number, y: number, s = 1) => put(shape('h', 'M1 -18C9 -8 13 -2 11 7C9 16 -9 16 -11 7C-12 0 -7 -2 -6 -9C-2 -7 1 -11 1 -18Z') + shape('w', 'M1 -3C5 1 6 4 5 8C3 12 -4 12 -5 8C-5 4 0 3 1 -3Z'), x, y, s)
const flake = (x: number, y: number, s = 1) => put([0, 60, 120].map((a) => put(shape('c', 'M-2 -15H2V15H-2Z') + shape('c', 'M0 -8L6 -14L8 -12L0 -4L-8 -12L-6 -14ZM0 8L6 14L8 12L0 4L-8 12L-6 14Z'), 0, 0, 1, a)).join(''), x, y, s)
const bolt = (x: number, y: number, s = 1) => put(shape('v', 'M5 -17L-10 3H-2L-6 17L10 -4H2Z'), x, y, s)
const heart = (x: number, y: number, s = 1) => put(shape('r', 'M0 17L-17 0V-9L-10 -15H-5L0 -10L5 -15H10L17 -9V0Z') + shape('f', 'M-12 -7L-8 -11H-6L-9 -5V-1H-12Z'), x, y, s)
const guard = (x: number, y: number, s = 1, ink: Ink = 'f') => put(shape(ink, 'M0 -20L17 -14V2Q14 15 0 21Q-14 15 -17 2V-14Z') + shape('d', 'M0 -20L17 -14V2Q14 15 0 21Z'), x, y, s)
/** The Reaver's round shield. */
const disc = (x: number, y: number, s = 1) => put(shape('d', poly(12, () => 20, 0)) + shape('f', poly(12, () => 15, 0)) + shape('h', poly(8, () => 6, Math.PI / 8)), x, y, s)
const clock = (x: number, y: number, s = 1) => put(shape('f', 'M-3 -17H3V-12H-3Z') + shape('f', poly(12, () => 13, 0)) + shape('d', poly(12, () => 9.5, 0)) + shape('h', 'M-1.500 -8H1.500V-1.500H7V1.500H-1.500Z'), x, y, s)
const wall = (x: number, y: number, w: number, h: number) => shape('k', `M${x} ${y}h${w}v${h}h${-w}Z`)
const floor = (y = 56, from = 2, to = 62) => shape('k', `M${from} ${y}H${to}V${y + 4}H${from}Z`)
const scope = (x: number, y: number, r: number) => ring('f', x, y, r, 4) + line('d', `M${x - r + 2} ${y}h${r * 0.45}M${x + r - 2} ${y}h${-r * 0.45}M${x} ${y - r + 2}v${r * 0.45}M${x} ${y + r - 2}v${-r * 0.45}`, 2.5)
/** Corner brackets of a lock. */
const lock = (x: number, y: number, r: number, w = 4) => put(line('h', [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => `M${a! * r} ${n(b! * r * 0.45)}V${b! * r}H${n(a! * r * 0.45)}`).join(''), w), x, y)
/** The sign over a marked machine. */
const sign = (x: number, y: number, s = 1) => put(shape('h', 'M-9 -8H9L0 6Z'), x, y, s)
const rush = (x: number, y: number, s = 1, ink: Ink = 'h') => put(shape(ink, 'M-12 -11H4V-8H-12ZM-20 -2H0V1H-20ZM-12 7H4V10H-12Z'), x, y, s)
/** Someone rolling. */
const roll = (x: number, y: number, s = 1) => put(ball(0, 0, 9) + round('h', 0, 0, 16, 150, 400, 4), x, y, s)
const pool = (x: number, y: number, s = 1) => put(shape('a', 'M-26 2L-16 -4H-4L4 -7L16 -4L26 1L20 7H6L-2 10L-18 7Z'), x, y, s)
const cylinder = (inks: Ink[]) => dot('f', 32, 32, 28) + dot('d', 32, 32, 24) + dot('f', 32, 32, 4) + inks.map((ink, i) => { const a = (i * 60 - 90) * Math.PI / 180; return dot(ink, n(32 + 15 * Math.cos(a)), n(32 + 15 * Math.sin(a)), 6) }).join('')
const bars = (x: number, y: number) => shape('h', `M${x} ${y - 7}h5v7h-5ZM${x + 7} ${y - 14}h5v14h-5ZM${x + 14} ${y - 22}h5v22h-5Z`)
const life = (x: number, y: number, w: number, full: number) => shape('k', `M${x} ${y}h${w}v5h${-w}Z`) + shape('r', `M${x} ${y}h${n(w * full)}v5h${n(-w * full)}Z`)
const ice = (x: number, y: number, r: number) => `<g opacity=".55">${put(shape('c', `M${-r} ${-r + 6}L${-r + 7} ${-r}H${r - 5}L${r} ${-r + 8}V${r}H${-r}Z`), x, y)}</g>`
const jet = (x: number, y: number, s = 1) => put(shape('f', 'M-14 -16L-9 -20L-3 -16V8H-14ZM3 -16L9 -20L14 -16V8H3Z') + shape('d', 'M-3 -10H3V2H-3ZM-7 -17L-3 -16V8H-7ZM10 -18L14 -16V8H10Z') + shape('h', 'M-13 10H-4L-8.500 25ZM4 10H13L8.500 25Z'), x, y, s)
const shock = (y: number, ink: Ink = 'h') => shape(ink, `M4 ${y}L14 ${y - 9}L18 ${y}ZM60 ${y}L50 ${y - 9}L46 ${y}Z`)

/** One picture for each upgrade of each class, by the id of its tree node. */
export const NODES: Record<KitId, Record<string, string>> = {
  vector: {
    railgun: shape('f', 'M3 23H30L36 18H60V25H36V38H60V45H36L30 40H3Z') + shape('d', 'M3 33H36V38H60V45H36L30 40H24L20 54H9L13 40H3Z') + shape('h', 'M28 29H64V34H28Z'),
    railFork: shape('h', 'M0 29.500H20V34.500H0ZM37 25L45 13L49 16L41 28ZM39 29.500H49V34.500H39ZM41 36L49 48L45 51L37 39Z') + bot(29, 32) + bot(55, 9, 0.62) + bot(57, 32, 0.62) + bot(55, 55, 0.62),
    railPierce: bot(17, 32, 1.1, 'd') + bot(42, 32, 1.1, 'd') + arrow('h', 0, 30, 64, 30, 5),
    railBounce: wall(55, 4, 7, 56) + line('h', 'M4 58L54 33', 5) + arrow('h', 54, 33, 28, 20, 5) + bot(16, 14, 1.05),
    burst: bullet(20, 14, 0.95) + bullet(34, 32, 0.95) + bullet(48, 50, 0.95),
    burstArea: ring('h', 32, 32, 28, 4) + bot(32, 31, 1) + bot(15, 38, 0.55) + bot(49, 38, 0.55) + bot(32, 14, 0.45) + bullet(32, 51, 0.6, -90),
    burstLauncher: put(shape('f', 'M-28 -7H8V-10H26V0H-28Z') + shape('d', 'M-28 0H26V6H8V3H-12L-16 14H-25L-22 3H-28Z'), 30, 42) + ball(50, 13, 8) + line('h', 'M26 27Q32 16 40 14', 4, 5),
    burstThird: bullet(12, 32, 0.6) + bullet(30, 32, 0.6) + boom(50, 32, 15),
    lockOn: lock(32, 32, 27, 5) + bot(32, 31, 1.45),
    lockHead: bot(32, 44, 1.6, 'd') + dot('h', 32, 17, 7) + lock(32, 17, 14, 4),
    lockWalls: faint(bot(47, 32, 1.2)) + lock(47, 32, 16, 4) + wall(20, 4, 8, 56) + arrow('h', 0, 32, 38, 32, 4),
    lockVolley: missile(26, 13, 0.85, -12) + missile(34, 34, 0.85) + missile(26, 55, 0.85, 12) + sign(56, 14, 0.7) + sign(58, 36, 0.7) + sign(56, 58, 0.7),
    sticky: bot(27, 34, 1.7, 'd') + grenade(47, 24, 0.8) + line('h', 'M52 40L58 46M57 31L63 33', 4),
    frost: bot(20, 44, 1.2, 'c') + flake(42, 20, 1.15),
    acid: pool(32, 48, 1.1) + ball(32, 14, 7) + shape('a', 'M20 24L24 32L20 37L16 32ZM44 26L48 34L44 39L40 34ZM32 27L35 33L32 37L29 33Z'),
    spread: flake(32, 18, 0.95) + bot(12, 48, 0.9, 'c') + bot(52, 48, 0.9, 'c') + arrow('c', 24, 28, 15, 36, 3) + arrow('c', 40, 28, 49, 36, 3),
    cluster: shape('h', 'M30 8H34V16H30ZM51 21L53 25L45 29L43 25ZM43 40L49 48L46 51L40 43ZM21 40L15 48L18 51L24 43ZM13 21L11 25L19 29L21 25Z') + ball(32, 33, 11.5) + ball(32, 5, 5) + ball(58, 21, 5) + ball(50, 56, 5) + ball(14, 56, 5) + ball(6, 21, 5),
    clusterBoost: boom(32, 50, 15) + you(24, 21, 0.95) + arrow('h', 47, 30, 47, 4, 4),
    clusterCharge: grenade(19, 34, 1.3) + grenade(47, 34, 1.3),
    clusterMore: ball(32, 32, 9) + Array.from({ length: 9 }, (_, i) => { const a = (i * 40 - 90) * Math.PI / 180; return ball(n(32 + 26 * Math.cos(a)), n(32 + 26 * Math.sin(a)), 4.6) }).join('') + ring('h', 32, 32, 16, 3, 5),
    mark: sign(32, 12, 1.2) + bot(32, 42, 1.6),
    markWeak: sign(15, 13, 0.95) + bot(28, 44, 1.4, 'd') + dot('h', 41, 23, 8) + ring('h', 41, 23, 13, 3),
    markLong: sign(18, 14, 1) + bot(18, 40, 1.2) + clock(46, 42, 1.1),
    markGhost: faint(you(38, 30, 1)) + you(55, 30, 0.9) + bot(11, 40, 0.95) + arrow('h', 20, 28, 31, 28, 3),
    dashJump: you(14, 42, 0.85) + curve('h', 24, 44, 42, 44, 50, 16, 5) + rush(20, 16, 0.8, 'd'),
    leapCharge: you(18, 27, 0.95) + curve('h', 28, 38, 46, 36, 50, 16, 5) + pips(2),
    leapAir: you(20, 24, 0.95) + arrow('h', 32, 22, 63, 22, 5) + floor(56) + line('d', 'M14 48H26M34 48H40', 3),
    leapJump: line('d', 'M4 54Q12 22 24 40', 4) + curve('h', 24, 40, 32, 0, 43, 20, 5) + you(55, 43, 0.75) + floor(59),
    farDash: wall(50, 4, 8, 56) + line('h', 'M4 54H34Q42 54 42 44', 5) + arrow('h', 42, 46, 42, 4, 5) + you(20, 30, 0.85),
    farSteer: you(13, 43, 0.85) + line('h', 'M22 46Q38 46 36 32', 5) + curve('h', 36, 33, 35, 16, 50, 16, 5) + faint(arrow('d', 26, 46, 60, 46, 4)),
    farReturn: line('d', 'M12 18H40', 5) + line('h', 'M40 18Q54 18 54 31Q54 44 40 44H34', 5) + arrow('h', 36, 44, 8, 44, 5) + ring('f', 8, 18, 5, 3),
    farCharge: rush(24, 26, 1) + arrow('h', 28, 26, 62, 26, 6) + pips(2),
    jetPack: jet(32, 28, 1.35),
    jetBurst: put(jet(0, 0, 0.75), 24, 36, 1, 35) + arrow('h', 38, 26, 58, 6, 5) + boom(9, 55, 9),
    jetTimed: jet(20, 28, 1) + clock(47, 38, 1.1),
    jetHover: you(32, 20, 0.85) + shape('h', 'M25 39H31L28 48ZM33 39H39L36 48Z') + floor(57) + line('d', 'M6 22H18M46 22H58M10 30H18M46 30H54', 3),
  },
  deadeye: {
    sniper: scope(32, 32, 28) + bot(32, 32, 1.1),
    sniperCharge: ring('d', 32, 32, 28, 4) + line('h', 'M32 4A28 28 0 1 1 5.400 23.300', 6) + bullet(33, 32, 1.05),
    sniperQuick: scope(38, 32, 24) + rush(17, 32, 0.8) + dot('h', 38, 32, 5),
    sniperHip: put(REVOLVER, 24, 40, 0.75) + arrow('h', 46, 33, 64, 33, 4) + bot(50, 14, 0.8),
    fanning: put(REVOLVER, 18, 38, 0.6) + round1('h', 50, 12, 0.65, -30) + round1('h', 54, 23, 0.65, -12) + round1('h', 54, 36, 0.65, 8) + round1('h', 50, 48, 0.65, 28),
    fanSteady: put(REVOLVER, 24, 42, 0.75, -14) + arrow('d', 12, 24, 12, 4, 4) + round1('h', 54, 14, 0.6) + round1('h', 54, 24, 0.6) + round1('h', 54, 34, 0.6),
    fanRicochet: wall(4, 4, 56, 6) + line('h', 'M4 50L28 11', 4, 6) + line('h', 'M28 11L42 34', 4) + round1('h', 44, 37, 0.8, 58) + bot(52, 52, 0.85),
    fanTight: bot(53, 32, 0.95) + round1('h', 28, 24, 0.7, 5) + round1('h', 34, 32, 0.7) + round1('h', 28, 40, 0.7, -5) + line('d', 'M2 14L38 24M2 50L38 40', 3),
    golden: cylinder(['h', 'k', 'k', 'k', 'k', 'k']),
    goldSilver: cylinder(['h', 'f', 'k', 'k', 'k', 'k']),
    goldWeak: round1('h', 15, 32, 1.25) + dot('f', 47, 32, 13) + dot('d', 47, 32, 9) + dot('h', 47, 32, 5) + line('h', 'M47 8V14M47 50V56M64 32H62', 4),
    goldChain: round1('h', 9, 32, 0.75) + bot(30, 32, 1) + line('h', 'M40 26L49 18', 4, 4) + bot(54, 12, 0.75) + arrow('h', 40, 36, 52, 48, 4),
    ads: ring('d', 32, 24, 20, 3) + shape('f', 'M8 58V34H14V44H20V34H26V58ZM38 58V34H44V44H50V34H56V58Z') + shape('h', 'M15.500 36H18.500V43H15.500ZM45.500 36H48.500V43H45.500Z') + dot('h', 32, 22, 4),
    adsPierce: bot(24, 32, 1.35, 'd') + bot(46, 32, 1, 'd') + arrow('h', 0, 25, 64, 25, 4) + arrow('h', 0, 38, 64, 38, 4),
    adsCrit: boom(44, 32, 20) + bullet(15, 32, 0.9) + line('h', 'M4 14H18M4 50H18', 4),
    adsBlast: boom(32, 32, 31) + bot(32, 32, 1.05, 'r'),
    executioner: life(12, 6, 40, 0.5) + bot(32, 37, 1.6),
    execFinish: life(12, 6, 40, 0.2) + bot(32, 37, 1.5, 'd') + line('h', 'M12 18L52 58M52 18L12 58', 6),
    execRage: bullet(17, 40, 0.95) + bars(38, 50) + up('h', 47.5, 14, 0.8),
    execHaste: put(REVOLVER, 27, 36, 0.8) + fast('h', 56, 18, 0.8),
    adaptive: round1('h', 32, 13, 1.35) + round1('c', 32, 32, 1.35) + round1('v', 32, 51, 1.35),
    adaptFire: flame(32, 20, 1.05) + bot(12, 48, 0.9) + bot(52, 48, 0.9) + arrow('h', 23, 32, 16, 38, 3) + arrow('h', 41, 32, 48, 38, 3),
    adaptFrost: flake(20, 44, 1) + flake(44, 40, 0.75) + flake(28, 14, 0.8) + up('c', 54, 14, 0.75),
    adaptShock: boom(38, 34, 25, 'v') + round1('v', 12, 34, 0.9) + bolt(38, 34, 0.9).replace('"v"', '"d"'),
    rollTwo: roll(32, 24, 1.15) + pips(2),
    rollThree: roll(32, 24, 1.15) + pips(3),
    rollClimb: wall(46, 14, 14, 46) + roll(28, 40, 0.95) + curve('h', 34, 18, 38, 4, 52, 7, 4),
    rollFlash: put(shape('v', poly(16, (i) => i % 2 ? 16 : 31, 0)), 32, 32) + dot('f', 32, 32, 13) + ball(32, 32, 9),
    rollSafe: guard(32, 32, 1.45, 'b') + ball(32, 31, 11),
    rollShove: roll(32, 34, 0.9) + bot(9, 18, 0.7, 'h', -30) + bot(55, 18, 0.7, 'h', 30) + line('h', 'M20 26L15 23M44 26L49 23', 3),
    rollGuard: guard(42, 32, 1.1, 'b') + ball(13, 46, 8) + line('h', 'M4 30H20M4 22H16', 4),
    rollReload: round('h', 32, 32, 25, -60, 230, 5) + bullet(32, 32, 1),
    slam: arrow('h', 32, 2, 32, 44, 6) + shock(52) + floor(54) + you(14, 22, 0.7) + line('d', 'M48 10V28M54 6V22', 3),
    slamLaunch: shock(52) + floor(54) + bot(13, 17, 0.85, 'h', -20) + bot(51, 17, 0.85, 'h', 20) + arrow('h', 32, 46, 32, 12, 5) + line('h', 'M13 32V40M51 32V40', 3),
    slamSlow: arrow('h', 18, 4, 18, 42, 5) + shock(52, 'c') + floor(54) + flake(44, 22, 1.05),
    slamRebound: line('d', 'M18 6V38Q18 46 26 46H34Q42 46 42 38', 5) + arrow('h', 42, 42, 42, 4, 5) + floor(54) + shock(53),
  },
  reaver: {
    shield: disc(32, 32, 1.45),
    shieldThrow: disc(18, 44, 0.8) + line('h', 'M28 32L38 14', 4, 5) + arrow('h', 38, 14, 46, 32, 4) + bot(50, 46, 0.95) + wall(26, 4, 26, 6),
    shieldVault: curve('h', 8, 42, 24, 0, 46, 36, 5) + disc(14, 48, 0.55) + shock(56) + floor(57) + you(28, 32, 0.6),
    shieldFire: disc(20, 32, 0.95) + bullet(48, 32, 0.95) + rush(56, 14, 0.6, 'd') + rush(56, 50, 0.6, 'd'),
    sword: put(SWORD, 30, 34, 1.05),
    swordTwo: put(SWORD, 27, 34, 0.95) + `<g transform="translate(37 34) scale(-.95 .95)">${SWORD}</g>`,
    swordDash: put(SWORD, 36, 30, 0.85, 45) + bot(48, 44, 0.9) + rush(17, 44, 0.9) + line('h', 'M4 16H18', 4),
    swordFeed: put(SWORD, 24, 32, 0.85) + round1('h', 50, 28, 0.75, -90) + round1('h', 50, 48, 0.75, -90) + arrow('d', 34, 50, 43, 50, 3) + round1('h', 60, 38, 0.6, -90),
    double: put(SHOTGUN, 32, 20) + put(SHOTGUN, 32, 45),
    doubleLong: put(SHOTGUN, 18, 24, 0.55) + put(SHOTGUN, 18, 42, 0.55) + shape('h', 'M36 20L50 29V34L36 42Z') + bot(55, 32, 0.8),
    doubleToss: put(SHOTGUN, 22, 40, 0.75, -35) + curve('d', 12, 20, 26, 4, 38, 14, 3) + boom(50, 32, 14),
    doubleBack: you(38, 28, 0.9, 25) + boom(12, 50, 12) + line('h', 'M19 44L28 37', 5) + arrow('h', 48, 20, 62, 6, 5),
    overfill: heart(32, 38, 1.35) + shape('p', 'M22 10H29V3H35V10H42V16H35V23H29V16H22Z'),
    overPower: heart(20, 34, 1) + bullet(47, 44, 0.8) + arrow('p', 47, 34, 47, 8, 5),
    overBlast: boom(32, 32, 31, 'p') + heart(32, 33, 0.9),
    overKeep: heart(32, 32, 0.95) + ring('p', 32, 32, 27, 5) + shape('f', 'M29 2H35V9H29ZM29 55H35V62H29ZM2 29H9V35H2ZM55 29H62V35H55Z'),
    ironHide: guard(32, 32, 1.4, 'p') + shape('f', 'M16 24H48V28H16ZM18 36H46V40H18Z'),
    ironPay: guard(32, 32, 0.85, 'p') + arrow('h', 32, 13, 32, 1, 4) + arrow('h', 48, 32, 63, 32, 4) + arrow('h', 16, 32, 1, 32, 4) + arrow('h', 32, 51, 32, 63, 4),
    ironRun: you(32, 34, 1.05, 12) + rush(14, 38, 0.75, 'p') + bot(52, 13, 0.7, 'h', 25) + bot(54, 50, 0.7, 'h', 50) + line('h', 'M41 22L45 18M43 42L47 45', 3),
    ironWind: heart(24, 38, 1.2) + line('d', 'M24 26L19 36L28 40L23 52', 3) + arrow('p', 52, 54, 52, 10, 5),
    harvest: put(SCYTHE, 35, 33, 1),
    harvestRush: put(SCYTHE, 28, 34, 0.9) + fast('h', 56, 38, 0.85),
    harvestDrain: ring('p', 32, 32, 29, 3, 6) + you(32, 32, 0.8) + bot(8, 14, 0.6, 'p') + bot(56, 14, 0.6, 'p') + arrow('r', 14, 22, 24, 28, 3) + arrow('r', 50, 22, 40, 28, 3) + arrow('r', 52, 48, 41, 40, 3) + arrow('r', 12, 48, 23, 40, 3),
    harvestEarly: put(SCYTHE, 24, 27, 0.8) + clock(46, 44, 1),
    nova: ring('p', 32, 32, 28, 4) + boom(32, 32, 22, 'p') + you(32, 32, 0.6).replace(/"f"/g, '"d"'),
    novaStun: boom(24, 38, 21, 'p') + bolt(50, 20, 1),
    novaLaunch: boom(32, 50, 16, 'p') + bot(14, 16, 0.85, 'h', -20) + bot(50, 16, 0.85, 'h', 20) + arrow('p', 32, 32, 32, 6, 4),
    novaPower: boom(32, 32, 32, 'p') + bullet(32, 32, 0.9).replace(/"f"/g, '"d"'),
    tracer: you(12, 40, 0.8) + line('p', 'M21 34L42 20', 4, 5) + dot('p', 50, 15, 9) + dot('f', 50, 15, 4) + ring('p', 50, 15, 13, 2),
    tracerDecoy: put(YOU.replace(/"[fd]"/g, '"p"'), 32, 24, 0.95) + bot(10, 50, 0.75) + bot(54, 50, 0.75) + arrow('h', 14, 38, 22, 30, 3) + arrow('h', 50, 38, 42, 30, 3),
    tracerCharge: shape('p', 'M24 8L50 32L24 56L32 32Z') + rush(17, 32, 1) + bot(54, 11, 0.65, 'h', 25) + bot(54, 53, 0.65, 'h', -25),
    tracerVanish: shape('f', 'M3 32Q32 4 61 32Q32 60 3 32Z') + dot('p', 32, 32, 11) + dot('d', 32, 32, 5) + line('h', 'M10 56L54 8', 6),
    spare: faint(you(12, 26, 0.95)) + arrow('p', 20, 25, 42, 25, 5, 5) + you(53, 26, 0.95) + pips(2),
    spareParry: line('p', 'M32 4V60', 6) + round1('d', 48, 18, 0.85, 180) + arrow('h', 38, 44, 62, 44, 6) + you(14, 32, 0.95),
    spareStun: bullet(16, 44, 0.8) + bot(45, 42, 1.25, 'd') + bolt(35, 13, 0.65) + bolt(56, 13, 0.65) + line('p', 'M4 30H20M4 58H18', 3),
    sparePull: you(11, 32, 0.95) + bot(52, 33, 1.05) + arrow('p', 41, 32, 21, 32, 5) + line('p', 'M36 18H48M36 48H48', 3),
  },
  tinker: {
    repair: put(HAMMER, 30, 32, 1.1),
    repairDrone: put(HAMMER, 24, 40, 0.8) + drone(42, 13, 0.85) + shape('a', 'M50 36H54V41H59V45H54V50H50V45H45V41H50Z'),
    repairBoost: turret(38, 42, 1.2, 13) + put(HAMMER, 15, 20, 0.6) + up('h', 48, 12, 0.9) + up('h', 48, 20, 0.9),
    repairSteal: put(HAMMER, 15, 18, 0.55) + bot(14, 46, 0.95) + arrow('a', 27, 40, 38, 40, 4) + turret(51, 42, 0.8, 8),
    freeze: put(THROWER, 22, 38, 0.8) + shape('c', 'M38 32L62 18L58 32L63 46L38 38Z') + flake(50, 10, 0.55),
    freezeSolid: bot(32, 34, 1.6, 'c') + ice(32, 32, 27),
    freezeBrittle: bot(32, 34, 1.4, 'c') + ice(32, 32, 25) + line('d', 'M44 6L32 22L42 34L28 58', 3) + round1('h', 57, 12, 0.6, 140),
    freezeIcicle: put(shape('c', 'M-26 -6L-18 -7L28 0L-18 7L-26 6Z') + shape('f', 'M-24 -4L-16 -4L20 0H-24Z'), 34, 17) + put(shape('c', 'M-26 -6L-18 -7L28 0L-18 7L-26 6Z') + shape('f', 'M-24 -4L-16 -4L20 0H-24Z'), 28, 44),
    burn: flame(32, 24, 1.35) + bot(32, 46, 1.3),
    burnSpread: bot(13, 46, 0.95) + bot(51, 46, 0.95) + flame(13, 20, 0.85) + flame(51, 20, 0.85) + arrow('h', 24, 32, 41, 32, 4),
    burnStream: put(THROWER, 14, 36, 0.5) + shape('h', 'M24 31L63 24V42L24 35Z') + shape('w', 'M34 32L63 30V36L34 34Z'),
    burnWeak: scope(32, 32, 28) + flame(32, 31, 0.95),
    elemental: turret(24, 38, 1.25, 11) + dot('h', 54, 14, 6) + dot('c', 54, 32, 6) + dot('v', 54, 50, 6),
    elementFire: turret(20, 40, 1.05, 10) + flame(50, 30, 1.05),
    elementFrost: turret(20, 40, 1.05, 10) + flake(49, 26, 0.9),
    elementShock: turret(20, 40, 1.05, 10) + bolt(50, 28, 1.05),
    rifleTurret: turret(20, 36, 1.3, 26, 4),
    rifleSniper: turret(14, 42, 0.95, 22, 3) + scope(48, 18, 14) + dot('h', 48, 18, 3),
    rifleShotgun: turret(18, 38, 1.15, 9, 7) + round1('h', 50, 14, 0.6, -28) + round1('h', 54, 27, 0.6, -8) + round1('h', 54, 40, 0.6, 12) + round1('h', 48, 53, 0.6, 30),
    rifleSticky: wall(4, 3, 56, 6) + `<g transform="translate(30 30) scale(1.3 -1.3)">${STAND + shape('d', 'M6 -6.500h12v5h-12Z')}</g>`,
    cannon: turret(20, 38, 1.25, 12, 10) + ball(54, 33, 7),
    cannonMortar: wall(30, 28, 8, 32) + put(STAND + shape('d', 'M3 -8L13 -20L19 -15L8 -3Z'), 13, 46, 0.85) + curve('h', 26, 22, 38, 0, 50, 28, 4) + bot(52, 48, 0.85),
    cannonAcid: ball(32, 16, 10) + line('h', 'M10 6L20 11', 4) + pool(32, 48, 1.1) + shape('a', 'M18 26L22 33L18 38L14 33ZM46 26L50 33L46 38L42 33Z'),
    cannonHeat: line('h', 'M4 56Q14 20 28 22', 4, 6) + missile(42, 24, 1.3, 12) + sign(54, 48, 0.9),
    multi: drone(24, 20, 1.05) + drone(40, 46, 1.05),
    multiShield: drone(32, 13, 1.1) + guard(32, 42, 0.95, 'b'),
    multiBomb: drone(20, 16, 0.85, 40) + arrow('h', 28, 24, 38, 35, 4) + boom(47, 47, 15),
    multiBuff: drone(32, 13, 1.1) + bullet(24, 46, 0.95) + up('h', 51, 38, 0.95) + up('h', 51, 47, 0.95),
    cluster: drone(32, 13, 1.2) + ball(14, 38, 6) + ball(32, 48, 6) + ball(50, 38, 6) + line('h', 'M14 24V29M32 28V38M50 24V29', 3),
    clusterKnock: boom(32, 40, 15) + bot(9, 22, 0.75, 'h', -35) + bot(55, 22, 0.75, 'h', 35) + ball(32, 10, 6),
    clusterSwarm: line('h', 'M32 12L14 32M32 12V32M32 12L50 32M14 32L6 52M14 32V52M14 32L22 52M50 32L42 52M50 32V52M50 32L58 52', 2.5) + ball(32, 11, 9) + ball(14, 32, 6) + ball(32, 32, 6) + ball(50, 32, 6) + [6, 14, 22, 42, 50, 58].map((x) => ball(x, 53, 3.6)).join(''),
    clusterGravity: ring('p', 32, 32, 14, 4) + dot('p', 32, 32, 8) + bot(10, 12, 0.6) + bot(54, 12, 0.6) + arrow('h', 15, 48, 24, 40, 3) + arrow('h', 49, 48, 40, 40, 3) + arrow('h', 16, 19, 24, 25, 3) + arrow('h', 48, 19, 40, 25, 3),
    grounded: put(CART, 32, 32, 1.4) + floor(52),
    groundCharge: put(CART, 34, 40, 0.95) + rush(12, 40, 0.8) + bot(54, 14, 0.75, 'h', 30) + floor(54),
    groundShock: put(CART, 32, 38, 0.9) + line('h', 'M10 48A24 24 0 0 1 10 20M54 48A24 24 0 0 0 54 20', 4) + line('h', 'M4 54A32 32 0 0 1 4 14M60 54A32 32 0 0 0 60 14', 3) + floor(54, 12, 52),
    groundNone: turret(15, 36, 1, 10) + turret(46, 36, 1, 10),
  },
}

export const UTILITY_PICTURES: Record<UtilityId, string> = {
  doubleJump: you(24, 24, 0.95) + up('d', 24, 54, 1) + up('h', 50, 14, 1) + up('h', 50, 28, 1),
  knockback: put(FIST, 22, 32, 0.7) + bot(52, 26, 0.95, 'h', 25) + line('h', 'M40 48H50M38 56H54', 3),
  finisher: put(FIST, 22, 32, 0.7) + boom(48, 32, 16) + life(34, 6, 28, 0.2),
  revive: heart(32, 33, 0.95) + round('a', 32, 32, 26, -50, 240, 5),
  momentum: bot(14, 16, 0.95, 'r') + line('r', 'M4 6L24 28M24 6L4 28', 4) + curve('h', 28, 14, 46, 12, 46, 24, 4) + clock(42, 46, 1.05),
  overhealth: heart(22, 34, 1.05) + arrow('h', 4, 56, 40, 56, 4) + shape('h', 'M46 22H52V16H58V22H64V28H58V34H52V28H46Z'),
  shield: guard(32, 32, 1.45, 'b'),
  timedReload: ring('d', 32, 32, 26, 5) + line('v', 'M56.400 23A26 26 0 0 1 45 54.500', 9) + bullet(31, 32, 0.95),
  block: put(FIST, 20, 34, 0.65) + line('b', 'M34 8V56', 5) + round1('d', 52, 20, 0.75, 180) + arrow('h', 40, 42, 62, 42, 5),
}

export const STAT_PICTURES: Record<StatId, string> = {
  damage: bullet(31, 32, 1.8),
  weakPoint: bot(28, 42, 1.5, 'd') + dot('h', 42, 20, 7) + ring('h', 42, 20, 13, 3),
  fireRate: bullet(18, 16, 0.85) + bullet(18, 32, 0.85) + bullet(18, 48, 0.85) + fast('h', 52, 32, 1.1),
  magazine: shape('f', 'M16 6H40L48 58H24Z') + shape('d', 'M32 6H40L48 58H40Z') + shape('h', 'M20 14H34V19H21ZM22 25H36V30H23ZM24 36H38V41H25Z'),
  reload: round('h', 32, 32, 25, -60, 230, 5) + round1('f', 32, 32, 1.1, -90),
  health: heart(32, 32, 1.6),
  heal: heart(24, 38, 1.15) + shape('a', 'M44 14H50V8H56V14H62V20H56V26H50V20H44Z'),
  runSpeed: you(40, 32, 1.3, 12) + rush(17, 34, 1),
  movementCooldown: clock(24, 34, 1.4) + fast('h', 54, 32, 0.9),
  specialCooldown: clock(24, 36, 1.4) + boom(52, 14, 11),
  melee: put(FIST, 38, 30, 1.3),
  blastDamage: boom(32, 32, 30),
  blastRadius: boom(32, 32, 14) + ring('h', 32, 32, 28, 3, 6),
  dashTime: rush(22, 24, 1) + arrow('h', 26, 24, 62, 24, 6) + shape('d', 'M4 44H7V50H57V44H60V58H57V53H7V58H4Z'),
  dualTime: put(REVOLVER, 24, 18, 0.65) + put(REVOLVER, 24, 46, 0.65) + clock(52, 34, 0.75),
  reapTime: put(SCYTHE, 36, 22, 0.75) + shape('d', 'M4 48H7V53H57V48H60V61H57V56H7V61H4Z'),
  blinkDistance: faint(you(10, 24, 0.85)) + arrow('p', 18, 22, 44, 22, 5, 5) + you(54, 24, 0.85) + shape('d', 'M4 46H7V51H57V46H60V59H57V54H7V59H4Z'),
  flameReach: put(THROWER, 18, 26, 0.65) + shape('h', 'M30 21L62 12L57 23L62 34L30 26Z') + arrow('d', 6, 52, 62, 52, 4),
  turretDamage: turret(19, 40, 1.1, 11) + round1('h', 50, 35, 0.9) + up('h', 50, 12, 0.9),
  turretHealth: turret(18, 38, 1.1, 9) + heart(48, 24, 0.75),
  droneDamage: drone(32, 16, 1.2) + round1('h', 32, 46, 1.2),
  droneHealth: drone(32, 15, 1.2) + heart(32, 45, 0.85),
}

/** A drawing as an element. It repeats what the text beside it says, so screen readers skip it. */
export function picture(drawing: string, size = ''): SVGSVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  el.setAttribute('viewBox', '0 0 64 64'); el.setAttribute('class', `pic ${size}`.trim()); el.setAttribute('aria-hidden', 'true')
  el.innerHTML = drawing
  return el
}
