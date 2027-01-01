import { isKit, type KitId } from '../content/kits'
import { isGunSound } from './guns'
import { defaultKeys, readKeys, type Keys } from './keys'
import { readRun, type RunState } from '../sim/run'
import { DEFAULT_TUNING, TUNING_GROUPS, type Tuning } from '../content/tuning'

export interface Settings {
  sensitivity: number
  /** Field of view in degrees, across a 16:9 screen. */
  fov: number
  /** Which keys do what. */
  keys: Keys
  volume: number
  /** The music's own volume, under `volume`. */
  music: number
  /** The class to play next. */
  kit: KitId
  /** Aim down sights while the button is held, instead of switching on and off. */
  holdAim: boolean
  /** Rifle sound, see guns.ts. */
  rifleSound: string
  theme: 'dark' | 'light'
  /** How clearly the rows at the crosshair show: 1 is the design, 0 hides them. */
  reticle: number
  resolution: number              // fraction of the screen's native resolution
  shadows: 'live' | 'baked'
  effects: 'full' | 'reduced'
  /** The debug menu is open. While it is closed, nothing in it affects the game except tuned values. */
  debug: boolean
  /** Debug: play every class, unlocked or not. */
  allKits: boolean
}
export const PRESETS = {
  high: { resolution: 1, shadows: 'live', effects: 'full' },
  balanced: { resolution: 0.7, shadows: 'baked', effects: 'full' },
} as const satisfies Record<string, Partial<Settings>>

const isMac = /Mac/i.test(navigator.userAgent)
export const defaultSettings = (): Settings => ({ sensitivity: 2.5, fov: 100, keys: defaultKeys(), volume: 0.6, music: 0.5, kit: 'vector', holdAim: false, rifleSound: 'heavy', debug: false, allKits: false, theme: 'dark', reticle: 1, ...PRESETS[isMac ? 'balanced' : 'high'] })

const KEY = 'gray-room:v1'
interface Saved { settings: Settings; tuning: Tuning }

export function load(): Saved {
  const settings = defaultSettings(), tuning: Tuning = { ...DEFAULT_TUNING }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) tuning.headBob = tuning.screenShake = tuning.strafeTilt = tuning.speedFov = 0
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { settings?: Partial<Settings>; tuning?: Partial<Tuning> }
    const s = raw.settings ?? {}
    const num = (v: unknown, lo: number, hi: number, d: number) => typeof v === 'number' && v >= lo && v <= hi ? v : d
    settings.sensitivity = num(s.sensitivity, 0.1, 12, settings.sensitivity)
    // Until 0.2 the field of view was one of the tuning values
    settings.fov = num(s.fov ?? (raw.tuning as { fov?: unknown } | undefined)?.fov, 70, 125, settings.fov)
    settings.keys = readKeys(s.keys)
    settings.volume = num(s.volume, 0, 1, settings.volume)
    settings.music = num(s.music, 0, 1, settings.music)
    settings.resolution = num(s.resolution, 0.4, 1, settings.resolution)
    settings.reticle = num(s.reticle, 0, 2, settings.reticle)
    if (isKit(s.kit)) settings.kit = s.kit
    if (typeof s.holdAim === 'boolean') settings.holdAim = s.holdAim
    if (typeof s.debug === 'boolean') settings.debug = s.debug
    if (typeof s.allKits === 'boolean') settings.allKits = s.allKits
    if (isGunSound(s.rifleSound)) settings.rifleSound = s.rifleSound
    if (s.theme === 'dark' || s.theme === 'light') settings.theme = s.theme
    if (s.shadows === 'live' || s.shadows === 'baked') settings.shadows = s.shadows
    if (s.effects === 'full' || s.effects === 'reduced') settings.effects = s.effects
    for (const g of TUNING_GROUPS) for (const f of g.fields) tuning[f.key] = num(raw.tuning?.[f.key], f.min, f.max, tuning[f.key])
  } catch { /* storage blocked or damaged: use defaults */ }
  return { settings, tuning }
}
export function save({ settings, tuning }: Saved): void {
  // Only values that differ, so improved defaults still reach players who never touched them
  const changed = Object.fromEntries(Object.entries(tuning).filter(([k, v]) => v !== DEFAULT_TUNING[k as keyof Tuning]))
  try { localStorage.setItem(KEY, JSON.stringify({ settings, tuning: changed })) } catch { /* playing without saving is fine */ }
}

// Apart from the settings, so that a second tab saving its settings cannot take unlocks away
const UNLOCKS_KEY = 'gray-room:unlocks'
/** The classes unlocked so far, in the order they came. */
export function loadUnlocks(): KitId[] {
  try {
    const raw = localStorage.getItem(UNLOCKS_KEY)
    // Until 31 December 2026 only the number of Kestrels was kept, and the order was fixed
    if (raw === null) return (['deadeye', 'reaver'] as const).slice(0, Math.max(0, Number(localStorage.getItem('gray-room:kestrels')) || 0))
    const list: unknown = JSON.parse(raw)
    return Array.isArray(list) ? [...new Set(list.filter(isKit))] : []
  } catch { return [] }
}
export function saveUnlocks(list: readonly KitId[]): void {
  try { localStorage.setItem(UNLOCKS_KEY, JSON.stringify(list)) } catch { /* unlocks then last until the page closes */ }
}

// The run in progress. One at a time; the number goes up when old saves can no longer be read
const RUN_KEY = 'gray-room:run:v1'
export function loadRun(): RunState | null {
  try { return readRun(JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null')) } catch { return null }
}
export function saveRun(run: RunState): void {
  try { localStorage.setItem(RUN_KEY, JSON.stringify(run)) } catch { /* the run then lasts until the page closes */ }
}
/** Deletes the saved run, if it is this one. */
export function dropRun(id: number): void {
  try { if (loadRun()?.id === id) localStorage.removeItem(RUN_KEY) } catch { /* nothing was saved either */ }
}
