import { isKit, type KitId } from '../content/kits'
import { CYCLES, isBoss, LAST_WAVE } from '../content/rooms'
import { Build, type BuildState } from './build'

/** A run between two fights, as plain data: enough to carry on with it after the page was closed. */
export interface RunState {
  /** Tells runs apart, so that the end of one never deletes the save of another. */
  id: number
  kit: KitId
  /** The last wave that was cleared, bosses included. */
  wave: number
  /** The card for that wave has not been picked yet. */
  choosing: boolean
  hp: number; shield: number; /** Extra health that Overfill keeps. */ extra: number
  revived: boolean
  seconds: number
  stats: { shots: number; hits: number; weakHits: number; kills: number; melee: number }
  build: BuildState
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

/** Checks a run that comes from outside. Null if it is damaged or names something this version does not have. */
export function readRun(raw: unknown): RunState | null {
  try {
    const r = raw as RunState, s = r.stats
    if (!isKit(r.kit) || !Number.isInteger(r.wave) || r.wave < 1 || r.wave >= CYCLES * LAST_WAVE) return null
    if (typeof r.choosing !== 'boolean' || typeof r.revived !== 'boolean' || (r.choosing && isBoss(r.wave))) return null
    if (![r.id, r.hp, r.shield, r.extra, r.seconds, s.shots, s.hits, s.weakHits, s.kills, s.melee].every(isCount) || r.hp <= 0) return null
    return Build.fits(r.build, r.kit) ? r : null
  } catch { return null }
}
