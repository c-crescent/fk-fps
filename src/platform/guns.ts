import akClose1 from '../assets/guns/ak-close-1.wav?inline'
import akClose2 from '../assets/guns/ak-close-2.wav?inline'
import akClose3 from '../assets/guns/ak-close-3.wav?inline'
import akFar1 from '../assets/guns/ak-far-1.wav?inline'
import akFar2 from '../assets/guns/ak-far-2.wav?inline'
import akFar3 from '../assets/guns/ak-far-3.wav?inline'
import magnum1 from '../assets/guns/magnum-1.wav?inline'
import magnum2 from '../assets/guns/magnum-2.wav?inline'
import magnum3 from '../assets/guns/magnum-3.wav?inline'
import snap1 from '../assets/guns/snap-1.wav?inline'

export const RATE = 44100
const TAU = Math.PI * 2, noise = () => Math.random() * 2 - 1
type Wave = (t: number, p: number) => number

export interface GunSound {
  id: string
  label: string
  /** Recorded takes, played in turn so a burst does not sound like one shot on repeat. */
  takes?: string[]
  /** Generated part; plays by itself or under the recording. */
  seconds?: number
  make?: () => Wave
}

const thump = (): Wave => { let ph = 0; return (t) => { ph += (48 + 150 * Math.exp(-t * 38)) / RATE; return Math.sin(ph * TAU) * Math.exp(-t * 20) } }

/** Rifle sounds to choose from in the menu. */
export const GUN_SOUNDS: readonly GunSound[] = [
  { id: 'original', label: '1. Original', seconds: 0.22, make: () => { let lp = 0, ph = 0; return (t, p) => {
    lp += (noise() - lp) * (0.75 * (1 - p) ** 3 + 0.05)
    ph += (55 + 190 * Math.exp(-t * 45)) / RATE
    return Math.tanh((lp * 1.5 * Math.exp(-t * 24) + Math.sin(ph * TAU) * 1.2 * Math.exp(-t * 19)) * 1.5) * 0.7
  } } },
  { id: 'assault', label: '2. Assault rifle, close', takes: [akClose1, akClose2, akClose3] },
  { id: 'assaultRoom', label: '3. Assault rifle, further back', takes: [akFar1, akFar2, akFar3] },
  { id: 'heavy', label: '4. Heavy: assault rifle with deep punch', takes: [akClose1, akClose2, akClose3], seconds: 0.24, make: () => { const low = thump(); return (t, p) => low(t, p) * 1.1 } },
  { id: 'magnum', label: '5. Light, sharp crack', takes: [magnum1, magnum2, magnum3] },
  { id: 'snap', label: '6. Dry snap', takes: [snap1], seconds: 0.15, make: () => { const low = thump(); return (t, p) => low(t, p) * 0.35 } },
  // Bolt hits metal, then air escapes
  { id: 'rivet', label: '7. Rivet gun: metal and air', seconds: 0.2, make: () => { const low = thump(); let hp = 0; return (t, p) => {
    const n = noise(); hp += (n - hp) * 0.25
    const ring = (Math.sin(TAU * 1270 * t) + Math.sin(TAU * 2230 * t) * 0.6 + Math.sin(TAU * 3710 * t) * 0.35) * Math.exp(-t * 55)
    const air = (n - hp) * 0.5 * Math.exp(-Math.abs(t - 0.045) * 42)
    return Math.tanh((low(t, p) * 1.1 + ring * 0.55 + n * Math.exp(-t * 260) + air) * 1.3) * 0.75
  } } },
  { id: 'pulse', label: '8. Pulse rifle: energy bolt', seconds: 0.2, make: () => { const low = thump(); let ph = 0; return (t, p) => {
    ph += (170 + 1900 * Math.exp(-t * 42)) / RATE
    return Math.tanh((((ph % 1) * 2 - 1) * 0.7 * Math.exp(-t * 22) + low(t, p) * 0.9 + noise() * 0.8 * Math.exp(-t * 180)) * 1.5) * 0.7
  } } },
  { id: 'suppressed', label: '9. Suppressed: soft thud', seconds: 0.18, make: () => { const low = thump(); let lp = 0; return (t, p) => {
    lp += (noise() - lp) * (0.28 * (1 - p) ** 2 + 0.03)
    return Math.tanh((lp * 2.4 * Math.exp(-t * 34) + low(t, p) * 0.5 + (t > 0.05 ? noise() * 0.22 * Math.exp(-(t - 0.05) * 160) : 0)) * 1.2) * 0.75
  } } },
]
/** Deadeye's revolver: a sharp crack, a deep boom and a longer tail than the rifle. */
export const REVOLVER: GunSound = { id: 'revolver', label: 'Revolver', takes: [magnum1, magnum2, magnum3], seconds: 0.42, make: () => { const low = thump(); let lp = 0; return (t, p) => {
  lp += (noise() - lp) * (0.35 * (1 - p) ** 2 + 0.02)
  return low(t * 0.7, p) * 1.3 + lp * 2.2 * Math.exp(-t * 11) * (1 - p)
} } }
/** Reaver's shotgun: the revolver's crack over a deeper, longer blast, and the pump after it. */
export const SHOTGUN: GunSound = { id: 'shotgun', label: 'Shotgun', takes: [magnum1, magnum2, magnum3], seconds: 0.6, make: () => { const low = thump(); let lp = 0; return (t, p) => {
  lp += (noise() - lp) * (0.22 * (1 - p) ** 2 + 0.02)
  const click = (at: number) => (t > at ? Math.exp(-(t - at) * 130) * noise() * 0.22 : 0)
  return low(t * 0.55, p) * 1.6 + lp * 3 * Math.exp(-t * 8) * (1 - p) + click(0.34) + click(0.45)
} } }
export type GunSoundId = string
export const isGunSound = (id: unknown): id is GunSoundId => GUN_SOUNDS.some((g) => g.id === id)

/** Samples of a 16-bit mono WAV with a plain 44-byte header, as cut for this game. */
export function pcm(url: string): Float32Array<ArrayBuffer> {
  const raw = atob(url.slice(url.indexOf(',') + 1)), out = new Float32Array((raw.length - 44) >> 1)
  for (let i = 0; i < out.length; i++) {
    const v = raw.charCodeAt(44 + i * 2) | (raw.charCodeAt(45 + i * 2) << 8)
    out[i] = (v > 32767 ? v - 65536 : v) / 32768
  }
  return out
}

/** All takes of a sound, ready to play, at the same loudness as the others. */
export function render(sound: GunSound): Float32Array<ArrayBuffer>[] {
  const recorded = sound.takes?.map(pcm) ?? [null]
  return recorded.map((take) => {
    const n = Math.max(take?.length ?? 0, Math.ceil((sound.seconds ?? 0) * RATE)), out = new Float32Array(n), fn = sound.make?.(), made = Math.ceil((sound.seconds ?? 0) * RATE)
    for (let i = 0; i < n; i++) out[i] = (take?.[i] ?? 0) + (fn && i < made ? fn(i / RATE, i / made) * Math.min(1, (made - i) / 200) : 0)
    let sum = 0
    const head = Math.min(n, Math.round(RATE * 0.09))
    for (let i = 0; i < head; i++) sum += out[i]! ** 2
    const k = 0.32 / (Math.sqrt(sum / head) || 1)
    for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i]! * k)
    return out
  })
}
