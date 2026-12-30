const RATES = [30, 48, 50, 60, 75, 90, 100, 120, 144, 165, 180, 200, 240, 280, 300, 360, 480]

/** Measures the display's refresh rate with an empty page, before the game adds any load. */
export function detectRefresh(): Promise<number> {
  return new Promise((resolve) => {
    const gaps: number[] = []; let last = 0
    const finish = () => {
      clearTimeout(timer)
      if (gaps.length < 8) return resolve(60)
      gaps.sort((a, b) => a - b)
      const hz = 1000 / gaps[gaps.length >> 1]!
      const near = RATES.reduce((a, b) => Math.abs(b - hz) < Math.abs(a - hz) ? b : a)
      resolve(Math.abs(near - hz) / hz < 0.05 ? near : Math.round(hz))
    }
    const timer = setTimeout(finish, 1500)
    const tick = (t: number) => {
      if (last) gaps.push(t - last)
      last = t
      if (gaps.length >= 45) finish(); else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

export interface Summary { frames: number; avg: number; low: number; worst: number; work: number; hitches: number }

/** Frame times in a preallocated ring, so measuring causes no stutter of its own. */
export class FrameLog {
  readonly gap: Float32Array; readonly work: Float32Array
  total = 0
  constructor(private size: number) { this.gap = new Float32Array(size); this.work = new Float32Array(size) }
  add(gap: number, work: number): void { const i = this.total++ % this.size; this.gap[i] = gap; this.work[i] = work }
  reset(): void { this.total = 0 }

  /** `low` is the "1% low": 99 of every 100 frames were at least this fast. */
  summary(hz: number, from = 0, to = Math.min(this.total, this.size)): Summary {
    const g = this.gap.slice(from, to).sort(), n = g.length
    if (!n) return { frames: 0, avg: 0, low: 0, worst: 0, work: 0, hitches: 0 }
    let sum = 0, hitches = 0, work = 0
    const limit = 2500 / hz
    for (let i = 0; i < n; i++) { sum += g[i]!; if (g[i]! > limit) hitches++; work += this.work[from + i]! }
    return { frames: n, avg: (1000 * n) / sum, low: 1000 / g[Math.min(n - 1, Math.floor(n * 0.99))]!, worst: g[n - 1]!, work: work / n, hitches }
  }
}

/** Stage 1 pass marks: 144 Hz needs 120 fps in the slowest 1%, 60 Hz needs 55. */
export const passMarks = (hz: number) => ({ avg: hz * 0.985, low: hz >= 100 ? hz * (120 / 144) : hz * (55 / 60) })
