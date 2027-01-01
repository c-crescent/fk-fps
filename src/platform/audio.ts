import hit from '../assets/hit.wav?inline'
import weakHit from '../assets/weak-hit.wav?inline'
import { GUN_SOUNDS, pcm, RATE, render, REVOLVER, SHOTGUN } from './guns'
import { Music, type Moment } from './music'
import { RELOAD_CLIPS } from './reloads'

type SoundName = 'hit' | 'weak' | 'kill' | 'wall' | 'dry' | 'reload' | 'reloaded' | 'jump' | 'dash' | 'land' | 'step'
  | 'windup' | 'lunge' | 'melee' | 'smack' | 'hurt' | 'heal' | 'death' | 'wave' | 'clear'
  | 'coil' | 'hiss' | 'fuse' | 'sight' | 'sightLock' | 'hum' | 'charge' | 'bolt' | 'whiz' | 'throw' | 'bounce' | 'explode' | 'specialReady' | 'leap' | 'raise' | 'stomp' | 'bigKill' | 'rev' | 'rush' | 'crash' | 'load' | 'lob' | 'whistle' | 'block' | 'revive' | 'upgrade' | 'rail' | 'lock' | 'pop' | 'launch' | 'mark' | 'missile' | 'jet' | 'arm' | 'zap' | 'spin' | 'dive' | 'track' | 'beam' | 'flash' | 'slam'
  | 'torch' | 'snipe' | 'snipeHot' | 'crack' | 'screech' | 'shing' | 'swoosh' | 'steam' | 'vent' | 'saw' | 'flame' | 'gas' | 'pew' | 'zip' | 'ratchet' | 'clang'

const noise = () => Math.random() * 2 - 1
const TAU = Math.PI * 2

/** Every sound but the guns and the two hit sounds is generated in code. t is seconds, p is 0..1 through the sound. */
const RECIPES: Record<Exclude<SoundName, 'hit' | 'weak'>, [seconds: number, make: () => (t: number, p: number) => number]> = {
  kill: [0.42, () => { let lp = 0; return (t, p) => {
    lp += (noise() - lp) * (0.4 * (1 - p) ** 2 + 0.02)
    return Math.tanh(lp * 2.4 * Math.exp(-t * 9) + Math.sin(TAU * (90 * t + 7 * (1 - Math.exp(-t * 22)))) * Math.exp(-t * 11)) * 0.7
  } }],
  wall: [0.07, () => (t) => noise() * 0.4 * Math.exp(-t * 75)],
  dry: [0.05, () => (t) => (noise() * 0.3 + Math.sin(t * TAU * 2100) * 0.3) * Math.exp(-t * 130)],
  reload: [0.12, () => (t) => noise() * 0.35 * (Math.exp(-t * 90) + (t > 0.06 ? Math.exp(-(t - 0.06) * 90) : 0))],
  reloaded: [0.1, () => (t) => (noise() * 0.45 + Math.sin(t * TAU * 420) * 0.5) * Math.exp(-t * 55)],
  jump: [0.12, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * 0.12; return lp * 1.1 * Math.sin(p * Math.PI) } }],
  windup: [0.4, () => { let ph = 0; return (t, p) => { ph += (420 + 900 * p * p) / 44100; return (Math.sin(ph * TAU) > 0 ? 0.32 : -0.32) * (0.35 + 0.65 * p) * (Math.sin(t * TAU * 38) > -0.3 ? 1 : 0.25) } }],
  lunge: [0.2, () => { let lp = 0; return (t, p) => { lp += (noise() - lp) * 0.35; return (lp * 1.1 + Math.sin(TAU * (260 * t - 380 * t * t)) * 0.4) * (1 - p) } }],
  melee: [0.16, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * (0.08 + 0.3 * Math.sin(p * Math.PI)); return lp * Math.sin(p * Math.PI) } }],
  smack: [0.2, () => { let lp = 0; return (t) => { lp += (noise() - lp) * 0.5; return Math.tanh((lp * Math.exp(-t * 45) + Math.sin(TAU * (70 * t + 5 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 20)) * 1.8) * 0.8 } }],
  hurt: [0.26, () => { let lp = 0; return (t) => { lp += (noise() - lp) * 0.2; return Math.tanh((lp + Math.sin(TAU * 98 * t) * 0.7 + Math.sin(TAU * 139 * t) * 0.4) * 2 * Math.exp(-t * 14)) * 0.7 } }],
  heal: [0.22, () => (t) => (Math.sin(TAU * 587 * t) + (t > 0.06 ? Math.sin(TAU * 880 * t) : 0)) * 0.25 * Math.exp(-t * 14)],
  death: [1.1, () => { let ph = 0; return (_t, p) => { ph += (220 * (1 - p) ** 2 + 30) / 44100; return Math.tanh(Math.sin(ph * TAU) * 2) * 0.5 * (1 - p) } }],
  wave: [0.7, () => (t, p) => (Math.sin(TAU * 196 * t) + Math.sin(TAU * 294 * t) * 0.7 + (t > 0.14 ? Math.sin(TAU * 392 * t) * 0.6 : 0)) * 0.26 * (1 - p)],
  clear: [0.6, () => (t, p) => (Math.sin(TAU * 523 * t) + (t > 0.1 ? Math.sin(TAU * 659 * t) : 0) + (t > 0.2 ? Math.sin(TAU * 784 * t) : 0)) * 0.2 * (1 - p)],
  // A smooth rising hum, unlike the Scrapper's rattling chirp
  charge: [0.62, () => { let a = 0, b = 0; return (_t, p) => { const f = 130 + 520 * p * p; a += f / 44100; b += (f * 1.505) / 44100; return (Math.sin(a * TAU) + Math.sin(b * TAU) * 0.6) * 0.38 * (0.2 + 0.8 * p) } }],
  bolt: [0.24, () => { let ph = 0, lp = 0; return (t, p) => { ph += (900 * Math.exp(-t * 16) + 120) / 44100; lp += (noise() - lp) * 0.3; return Math.tanh((Math.sin(ph * TAU) + lp) * 1.6) * 0.5 * (1 - p) ** 1.6 } }],
  whiz: [0.2, () => { let lp = 0; return (t, p) => { lp += (noise() - lp) * (0.45 - 0.3 * p); return (lp * 0.8 + Math.sin(TAU * (900 * t - 1500 * t * t)) * 0.2) * Math.sin(p * Math.PI) } }],
  throw: [0.16, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * 0.15; return lp * Math.sin(p * Math.PI) } }],
  bounce: [0.09, () => (t) => (Math.sin(TAU * 640 * t) * 0.5 + noise() * 0.2) * Math.exp(-t * 60)],
  explode: [0.9, () => { let lp = 0, ph = 0; return (t, p) => { lp += (noise() - lp) * (0.5 * (1 - p) ** 4 + 0.02); ph += (34 + 90 * Math.exp(-t * 14)) / 44100; return Math.tanh((lp * 2.6 * Math.exp(-t * 5) + Math.sin(ph * TAU) * 1.4 * Math.exp(-t * 5)) * 1.6) * 0.85 * (1 - p) } }],
  specialReady: [0.2, () => (t) => (Math.sin(TAU * 740 * t) + (t > 0.07 ? Math.sin(TAU * 1110 * t) : 0)) * 0.22 * Math.exp(-t * 16)],
  dash: [0.2, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * (0.1 + 0.4 * (1 - p)); return lp * Math.sin(Math.PI * p ** 0.5) * 0.7 } }],
  leap: [0.45, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * (0.06 + 0.3 * Math.sin(p * Math.PI)); return lp * Math.sin(Math.PI * p ** 0.6) * 0.95 } }],
  // Low grinding rise, far below the other two warnings
  raise: [0.85, () => { let ph = 0, lp = 0; return (t, p) => { ph += (48 + 62 * p) / 44100; lp += (noise() - lp) * 0.05; return Math.tanh((((ph % 1) * 2 - 1) * 0.7 + lp * 1.5) * (0.6 + 0.4 * Math.sin(TAU * 17 * t))) * 0.75 * Math.min(1, p * 5) } }],
  stomp: [0.8, () => { let lp = 0, ph = 0; return (t, p) => { lp += (noise() - lp) * (0.3 * (1 - p) ** 3 + 0.015); ph += (30 + 80 * Math.exp(-t * 20)) / 44100; return Math.tanh((lp * 2 * Math.exp(-t * 8) + Math.sin(ph * TAU) * 1.7 * Math.exp(-t * 6)) * 1.5) * 0.9 * (1 - p) } }],
  // Engine revving in two pulses, then a roar: rhythm sets it apart from the Stomper's steady grind
  rev: [0.95, () => { let ph = 0; return (t, p) => { const r = p < 0.4 ? p / 0.4 : (p - 0.4) / 0.6; ph += (55 + (p < 0.4 ? 60 : 150) * r) / 44100; return Math.tanh((((ph % 1) * 2 - 1) + ((ph * 2.01 % 1) * 2 - 1) * 0.6) * (0.5 + 0.8 * r)) * 0.55 * Math.min(1, t * 30, (1 - p) * 12) } }],
  rush: [0.9, () => { let ph = 0, lp = 0; return (_t, p) => { ph += (190 - 80 * p) / 44100; lp += (noise() - lp) * 0.2; return Math.tanh(((ph % 1) * 2 - 1) * 0.9 + lp * 1.6) * 0.7 * Math.min(1, p * 20) * (1 - p) } }],
  crash: [0.6, () => { let lp = 0; return (t, p) => { lp += (noise() - lp) * (0.5 * (1 - p) ** 2 + 0.02); return Math.tanh(lp * 3 * Math.exp(-t * 9) + (Math.sin(TAU * 173 * t) + Math.sin(TAU * 291 * t) * 0.7) * 0.4 * Math.exp(-t * 11)) * 0.9 * (1 - p) } }],
  // Four metallic ratchet clicks climbing in pitch, then a hollow thump per shell and a falling whistle
  load: [0.85, () => { let lp = 0; return (t, p) => { const k = Math.min(3, Math.floor(p * 4)), q = (p * 4 - k) * 0.2125; lp += (noise() - lp) * 0.6; return ((lp * 1.4 + Math.sin(TAU * (420 + 130 * k) * t)) * Math.exp(-q * 38) + Math.sin(TAU * (210 + 65 * k) * t) * 0.6 * Math.exp(-q * 16)) * 0.6 } }],
  lob: [0.35, () => { let ph = 0, lp = 0; return (t, p) => { ph += (70 + 190 * Math.exp(-t * 26)) / 44100; lp += (noise() - lp) * 0.12; return Math.tanh(Math.sin(ph * TAU) * 1.5 * Math.exp(-t * 11) + lp * 1.5 * Math.exp(-t * 14)) * 0.85 * (1 - p) } }],
  whistle: [0.75, () => { let ph = 0; return (_t, p) => { ph += (1750 - 1050 * p) / 44100; return Math.sin(ph * TAU + Math.sin(ph * 0.6) * 0.4) * 0.3 * Math.min(1, p * 5) * (0.35 + 0.65 * p) * Math.min(1, (1 - p) * 20) } }],
  bigKill: [1.4, () => { let lp = 0, ph = 0; return (t, p) => { lp += (noise() - lp) * (0.4 * (1 - p) ** 3 + 0.02); ph += (120 * (1 - p) ** 2 + 26) / 44100; return Math.tanh((lp * 2.4 * Math.exp(-t * 3) + Math.sin(ph * TAU) * Math.exp(-t * 2.5)) * 1.7) * 0.85 * (1 - p) } }],
  block: [0.35, () => (t) => (Math.sin(TAU * 1320 * t) + Math.sin(TAU * 1987 * t) * 0.7 + Math.sin(TAU * 3011 * t) * 0.4 + noise() * Math.exp(-t * 90)) * 0.32 * Math.exp(-t * 13)],
  revive: [1, () => { let ph = 0; return (_t, p) => { ph += (110 + 660 * p * p) / 44100; return Math.tanh((Math.sin(ph * TAU) + Math.sin(ph * 1.5 * TAU) * 0.6) * 1.4) * 0.45 * Math.min(1, p * 8) * (1 - p) ** 0.6 } }],
  upgrade: [0.4, () => (t, p) => (Math.sin(TAU * 392 * t) + (t > 0.07 ? Math.sin(TAU * 784 * t) * 0.8 : 0)) * 0.28 * (1 - p)],
  rail: [0.7, () => { let lp = 0, ph = 0; return (t, p) => { lp += (noise() - lp) * (0.6 * (1 - p) ** 3 + 0.03); ph += (60 + 1500 * Math.exp(-t * 18)) / 44100; return Math.tanh((lp * 1.8 * Math.exp(-t * 10) + ((ph % 1) * 2 - 1) * 0.9 * Math.exp(-t * 6)) * 1.7) * 0.75 * (1 - p) } }],
  lock: [0.22, () => (t) => (Math.sin(TAU * 988 * t) + (t > 0.05 ? Math.sin(TAU * 1480 * t) : 0) + (t > 0.1 ? Math.sin(TAU * 1976 * t) * 0.8 : 0)) * 0.2 * Math.exp(-t * 11)],
  pop: [0.4, () => { let lp = 0, ph = 0; return (t, p) => { lp += (noise() - lp) * (0.5 * (1 - p) ** 3 + 0.03); ph += (60 + 130 * Math.exp(-t * 24)) / 44100; return Math.tanh((lp * 2 * Math.exp(-t * 12) + Math.sin(ph * TAU) * Math.exp(-t * 11)) * 1.5) * 0.75 * (1 - p) } }],
  launch: [0.25, () => { let ph = 0, lp = 0; return (t, p) => { ph += (90 + 260 * Math.exp(-t * 30)) / 44100; lp += (noise() - lp) * 0.2; return Math.tanh((Math.sin(ph * TAU) * 1.4 + lp) * Math.exp(-t * 15) * 1.5) * 0.75 * (1 - p) } }],
  mark: [0.09, () => (t) => (Math.sin(TAU * 1480 * t) + Math.sin(TAU * 2960 * t) * 0.3) * 0.35 * Math.exp(-t * 45)],
  // A pop out of the tube, then a rush of air that thins out
  missile: [0.5, () => { let lp = 0; return (t, p) => { lp += (noise() - lp) * (0.12 + 0.35 * p); return Math.tanh(lp * 2.2 * Math.min(1, t * 40) * (1 - p) ** 1.5 + Math.sin(TAU * (150 * t - 200 * t * t)) * Math.exp(-t * 26)) * 0.8 } }],
  // Ticks that speed up over the same 0.8 s the tile takes to fire
  arm: [0.8, () => { let ph = 0; return (t, p) => { ph += (5 + 26 * p * p) / 44100; return (Math.sin(TAU * (900 + 700 * p) * t) * Math.exp(-(ph % 1) * 9) * 0.5 + ((t * 100) % 1 - 0.5) * 0.25 * p) * 0.8 } }],
  // Pressure building under the grate for 0.9 s, then it lets go
  steam: [0.9, () => { let lp = 0; return (_t, p) => { const n = noise(); lp += (n - lp) * (0.5 - 0.3 * p); return (n - lp) * 0.5 * p * p * Math.min(1, (1 - p) * 20) } }],
  vent: [0.7, () => { let a = 0, b = 0; return (t, p) => { const n = noise(); a += (n - a) * 0.5; b += (n - b) * 0.05; return Math.tanh((a * 0.7 + b * 3) * 1.6) * 0.75 * Math.min(1, t * 60) * (1 - p) ** 1.3 } }],
  // Overlap: one starts every 0.3 s while a blade is near
  saw: [0.6, () => { let a = 0, lp = 0; return (_t, p) => { a += 172 / 44100; lp += (noise() - lp) * 0.6; return Math.tanh((((a % 1) * 2 - 1) * 0.5 + Math.sin(a * 9.03 * TAU) * 0.35 + lp * 0.5) * 1.3) * 0.5 * Math.sin(p * Math.PI) } }],
  // A rattle that tightens over the 2 s of the coil
  coil: [2, () => { let ph = 0, lp = 0; return (_t, p) => { ph += (16 + 34 * p) / 44100; lp += (noise() - lp) * 0.6; return lp * 1.5 * Math.exp(-(ph % 1) * 5) * (0.4 + 0.6 * p) } }],
  hiss: [0.5, () => { let lp = 0; return (_t, p) => { const n = noise(); lp += (n - lp) * 0.25; return (n - lp) * 0.4 * Math.sin(p * Math.PI) } }],
  // Dry clicks that run together over the 0.8 s of the fuse
  fuse: [0.8, () => { let ph = 0; return (t, p) => { ph += (7 + 34 * p * p) / 44100; const q = ph % 1; return ((Math.sin(TAU * 2300 * t) > 0 ? 0.35 : -0.35) + noise() * 0.25) * Math.exp(-q * 12) * (0.6 + 0.4 * p) } }],
  // A thin climbing whine, then two hard beeps when the line stops
  sight: [0.6, () => { let ph = 0; return (_t, p) => { ph += (640 + 520 * p) / 44100; return (Math.sin(ph * TAU) + Math.sin(ph * 2.01 * TAU) * 0.3) * 0.26 * Math.min(1, p * 6) } }],
  sightLock: [0.32, () => (t) => (Math.sin(TAU * 1760 * t) > 0 ? 0.3 : -0.3) * ((t % 0.16) < 0.09 ? 1 : 0)],
  // Mains hum that rises and beats faster through the wind-up and the pull
  hum: [2.3, () => { let a = 0, b = 0; return (_t, p) => { a += (58 + 70 * p * p) / 44100; b += (3 + 13 * p) / 44100; return Math.tanh((Math.sin(a * TAU) + Math.sin(a * 2 * TAU) * 0.7 + Math.sin(a * 3 * TAU) * 0.4) * (0.65 + 0.35 * Math.sin(b * TAU)) * 1.3) * 0.75 * Math.min(1, p * 10) } }],
  zap: [0.45, () => { let lp = 0, n = 0; return (t, p) => { if (Math.random() < 0.02) n = Math.random() * 2 - 1; lp += (noise() - lp) * 0.7; return Math.tanh(((t * 100) % 1 - 0.5) * 2.2 + n * 1.2 + lp) * 0.7 * (1 - p) ** 1.5 } }],
  // Barrels spinning up: a purr that turns into a whine
  spin: [0.62, () => { let ph = 0, a = 0; return (_t, p) => { ph += (14 + 60 * p) / 44100; a += (300 + 1100 * p * p) / 44100; return ((ph % 1 < 0.4 ? 0.5 : -0.2) * (noise() * 0.4 + 0.6) + Math.sin(a * TAU) * 0.35) * 0.6 * (0.3 + 0.7 * p) } }],
  dive: [1.3, () => { let ph = 0, lp = 0; return (_t, p) => { ph += (380 - 230 * p) / 44100; lp += (noise() - lp) * (0.1 + 0.25 * Math.sin(p * Math.PI)); return Math.tanh(((ph % 1) * 2 - 1) * 0.45 + lp * 2) * 0.7 * Math.sin(Math.PI * p ** 0.7) } }],
  // Rises while the line follows you, then holds one steady high note once it has stopped
  track: [1.4, () => { let ph = 0; return (t) => { const k = Math.min(1, t / 1), held = t > 1; ph += (held ? 1560 : 330 + 750 * k * k) / 44100; return (Math.sin(ph * TAU) + 0.4 * Math.sin(ph * 2 * TAU)) * 0.35 * (held ? ((t * 18) % 1 < 0.6 ? 1 : 0.15) : 0.3 + 0.5 * k) } }],
  beam: [1.8, () => { let a = 0, lp = 0; return (t, p) => { a += (92 + 5 * Math.sin(t * 60)) / 44100; lp += (noise() - lp) * 0.5; return Math.tanh((((a % 1) * 2 - 1) + ((a * 3.02) % 1 - 0.5) + lp * 0.9) * 1.8) * 0.6 * Math.min(1, t * 40, (1 - p) * 8) } }],
  // A crack and a short ring, well above every warning
  flash: [0.45, () => (t, p) => (noise() * Math.exp(-t * 60) + (Math.sin(TAU * 2350 * t) + Math.sin(TAU * 3530 * t) * 0.5) * 0.28 * Math.exp(-t * 9)) * 0.7 * (1 - p)],
  // Shorter and drier than the Stomper's, so the two are never confused
  slam: [0.4, () => { let lp = 0, ph = 0; return (t, p) => { lp += (noise() - lp) * (0.45 * (1 - p) ** 3 + 0.02); ph += (46 + 150 * Math.exp(-t * 32)) / 44100; return Math.tanh((lp * 1.8 * Math.exp(-t * 14) + Math.sin(ph * TAU) * 1.5 * Math.exp(-t * 12)) * 1.6) * 0.85 * (1 - p) } }],
  // A hiss of gas, three sparks, and it catches
  torch: [0.7, () => { let lp = 0; return (t, p) => { const n = noise(), q = (t * 6) % 1; lp += (n - lp) * (p < 0.7 ? 0.7 : 0.15); return (p < 0.7 ? (n - lp) * 0.3 + n * 0.5 * Math.exp(-q * 30) : lp * 2.2 * Math.sin(((p - 0.7) / 0.3) * Math.PI)) * Math.min(1, t * 20) } }],
  // A low pulse that comes faster and faster, unlike the Lancer's climbing whine
  snipe: [1.3, () => { let ph = 0; return (t, p) => { ph += (3 + 7 * p) / 44100; return Math.sin(TAU * 220 * t) * Math.exp(-(ph % 1) * 6) * 0.5 * (0.5 + 0.5 * p) } }],
  snipeHot: [0.5, () => (t) => (Math.sin(TAU * 1320 * t) + Math.sin(TAU * 1980 * t) * 0.5) * 0.3 * ((t * 12) % 1 < 0.5 ? 1 : 0)],
  crack: [0.7, () => { let lp = 0, ph = 0; return (t, p) => { const n = noise(); lp += (n - lp) * 0.12; ph += (50 + 260 * Math.exp(-t * 30)) / 44100; return Math.tanh((n * 1.6 * Math.exp(-t * 45) + lp * 2.6 * Math.exp(-t * 7) + Math.sin(ph * TAU) * Math.exp(-t * 14)) * 1.5) * 0.8 * (1 - p) } }],
  // A bird's cry that falls into the dive
  screech: [0.55, () => { let ph = 0; return (t, p) => { ph += (2500 - 900 * p + 260 * Math.sin(TAU * 31 * t)) / 44100; return ((ph % 1) * 2 - 1 + noise() * 0.5) * 0.24 * Math.sin(Math.PI * p ** 0.5) } }],
  shing: [0.7, () => (t, p) => (Math.sin(TAU * (2600 + 500 * p) * t) + Math.sin(TAU * (3910 + 700 * p) * t) * 0.6 + noise() * 0.5 * Math.exp(-t * 25)) * 0.22 * Math.min(1, t * 25) * Math.exp(-t * 4) * (1 - p)],
  swoosh: [0.3, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * (0.08 + 0.5 * Math.sin(p * Math.PI) ** 2); return lp * 1.5 * Math.sin(Math.PI * p ** 0.6) } }],
  // Overlap: one starts every tenth of a second while the flame burns
  flame: [0.3, () => { let a = 0, b = 0; return (_t, p) => { const n = noise(); a += (n - a) * 0.22; b += (n - b) * 0.025; return Math.tanh((a * 0.9 + b * 3.4) * 1.3) * 0.7 * Math.sin(p * Math.PI) } }],
  gas: [0.3, () => { let a = 0, b = 0; return (_t, p) => { const n = noise(); a += (n - a) * 0.75; b += (n - b) * 0.18; return (a - b) * 0.42 * Math.sin(p * Math.PI) } }],
  pew: [0.13, () => { let ph = 0; return (t, p) => { ph += (240 + 620 * Math.exp(-t * 45)) / 44100; return Math.tanh((Math.sin(ph * TAU) + noise() * 0.5 * Math.exp(-t * 60)) * 1.5) * 0.6 * (1 - p) ** 2 } }],
  zip: [0.07, () => { let ph = 0; return (t, p) => { ph += (700 + 900 * Math.exp(-t * 60)) / 44100; return Math.sin(ph * TAU) * 0.4 * (1 - p) ** 1.5 } }],
  // Quick even clicks and a latch at the end, over the 1.2 s in which a turret unfolds
  ratchet: [1.2, () => (t, p) => { const q = (t * 11) % 1, end = Math.max(0, t - 1.08); return p < 0.86 ? (noise() * 0.5 + Math.sin(TAU * 1500 * t) * 0.3) * Math.exp(-q * 14) * 0.5 : t > 1.08 ? (Math.sin(TAU * 520 * t) + noise() * 0.6) * Math.exp(-end * 45) * 0.6 : 0 }],
  clang: [0.32, () => (t) => (Math.sin(TAU * 610 * t) + Math.sin(TAU * 1540 * t) * 0.7 + Math.sin(TAU * 2470 * t) * 0.4 + noise() * 1.4 * Math.exp(-t * 80)) * 0.3 * Math.exp(-t * 17)],
  jet: [0.2, () => { let lp = 0; return (_t, p) => { lp += (noise() - lp) * 0.16; return lp * 1.3 * Math.sin(p * Math.PI) } }],
  land: [0.14, () => { let lp = 0; return (t) => { lp += (noise() - lp) * 0.1; return (lp + Math.sin(t * TAU * 75) * 0.6) * Math.exp(-t * 30) } }],
  step: [0.07, () => { let lp = 0; return (t) => { lp += (noise() - lp) * 0.16; return lp * 0.9 * Math.exp(-t * 48) } }],
}

export class Sound {
  private ctx?: AudioContext
  private master?: GainNode
  private readonly buffers = new Map<SoundName, AudioBuffer>()
  private volume = 0.6
  private musicVolume = 0.5
  private song?: Music
  private gunId = 'heavy'
  private readonly guns = new Map<string, AudioBuffer[]>()
  private take = 0
  private readonly clips = new Map<string, AudioBuffer>()

  /** Browsers only allow sound after a click. */
  start(): void {
    try {
      if (!this.ctx) {
        const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' })
        const limiter = ctx.createDynamicsCompressor()
        this.master = ctx.createGain(); this.master.gain.value = this.volume
        this.master.connect(limiter).connect(ctx.destination)
        for (const [name, [seconds, make]] of Object.entries(RECIPES) as [SoundName, (typeof RECIPES)['kill']][]) {
          const buffer = ctx.createBuffer(1, Math.ceil(seconds * 44100), 44100)
          const data = buffer.getChannelData(0), fn = make()
          for (let i = 0; i < data.length; i++) data[i] = fn(i / 44100, i / data.length) * Math.min(1, (data.length - i) / 200)
          this.buffers.set(name, buffer)
        }
        for (const [name, url] of [['hit', hit], ['weak', weakHit]] as const) {
          const data = pcm(url), buffer = ctx.createBuffer(1, data.length, RATE)
          buffer.copyToChannel(data, 0); this.buffers.set(name, buffer)
        }
        this.song = new Music(ctx, this.master, this.musicVolume)
      }
      if (!this.clips.size) for (const [name, url] of RELOAD_CLIPS) {
        const data = pcm(url), buffer = this.ctx.createBuffer(1, data.length, RATE)
        buffer.copyToChannel(data, 0); this.clips.set(name, buffer)
      }
      this.load(); this.load(REVOLVER.id)
      void this.ctx.resume()
    } catch { this.ctx = undefined }   // no sound device: play silently
  }
  /** Which rifle sound shot() plays. */
  setGun(id: string): void { this.gunId = id; this.load() }
  private load(gunId = this.gunId): AudioBuffer[] {
    const { ctx } = this, sound = [...GUN_SOUNDS, REVOLVER, SHOTGUN].find((g) => g.id === gunId)
    if (!ctx || !sound) return []
    let all = this.guns.get(gunId)
    if (!all) this.guns.set(gunId, all = render(sound).map((data) => { const b = ctx.createBuffer(1, data.length, RATE); b.copyToChannel(data, 0); return b }))
    return all
  }
  shot(gain = 0.55, own?: 'revolver' | 'shotgun'): void { const all = this.load(own ?? this.gunId); if (all.length) this.emit(all[this.take++ % all.length]!, gain, 0, 0.04) }
  /** A short burst at the rifle's pace, to hear a sound in the menu. */
  async sample(): Promise<void> {
    this.start(); await this.ctx?.resume()
    const all = this.load(), now = this.ctx?.currentTime ?? 0
    for (let i = 0; i < 6 && all.length; i++) this.emit(all[i % all.length]!, 0.55, 0, 0.04, now + 0.05 + i * 0.1)
  }
  setVolume(v: number): void { this.volume = v; if (this.master) this.master.gain.value = v }

  setMusicVolume(v: number): void { this.musicVolume = v; this.song?.setVolume(v) }
  /** Call every frame, see Music.update. */
  music(moment: Moment | null, level: number): void { this.song?.update(moment, level) }

  /** pan: -1 left to 1 right. */
  play(name: SoundName, gain = 1, pan = 0, wobble = 0.06): void {
    const buffer = this.buffers.get(name)
    if (buffer) this.emit(buffer, gain, pan, wobble)
  }
  /** A cut of a reload recording. */
  clip(name: string, gain = 1, pan = 0): void { const buffer = this.clips.get(name); if (buffer) this.emit(buffer, gain, pan, 0.02) }
  private emit(buffer: AudioBuffer, gain: number, pan: number, wobble: number, at = 0): void {
    const { ctx, master } = this
    if (!ctx || !master || ctx.state !== 'running') return
    const src = ctx.createBufferSource(), g = ctx.createGain()
    src.buffer = buffer
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * wobble
    g.gain.value = gain
    src.connect(g)
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(master) } else g.connect(master)
    src.start(at)
  }
}
