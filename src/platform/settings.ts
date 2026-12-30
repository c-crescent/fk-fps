import { isKit, type KitId } from '../content/kits'
import { isGunSound } from './guns'
import { DEFAULT_TUNING, TUNING_GROUPS, type Tuning } from '../content/tuning'

export interface Settings {
  sensitivity: number
  volume: number
  /** The class to play next. */
  kit: KitId
  /** Aim down sights while the button is held, instead of switching on and off. */
  holdAim: boolean
  /** Rifle sound, see guns.ts. */
  rifleSound: string
  resolution: number              // fraction of the screen's native resolution
  shadows: 'live' | 'baked'
  effects: 'full' | 'reduced'
}
export const PRESETS = {
  high: { resolution: 1, shadows: 'live', effects: 'full' },
  balanced: { resolution: 0.7, shadows: 'baked', effects: 'full' },
} as const satisfies Record<string, Partial<Settings>>

const isMac = /Mac/i.test(navigator.userAgent)
export const defaultSettings = (): Settings => ({ sensitivity: 2.5, volume: 0.6, kit: 'vector', holdAim: false, rifleSound: 'heavy', ...PRESETS[isMac ? 'balanced' : 'high'] })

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
    settings.volume = num(s.volume, 0, 1, settings.volume)
    settings.resolution = num(s.resolution, 0.4, 1, settings.resolution)
    if (isKit(s.kit)) settings.kit = s.kit
    if (typeof s.holdAim === 'boolean') settings.holdAim = s.holdAim
    if (isGunSound(s.rifleSound)) settings.rifleSound = s.rifleSound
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
