import type { FrameLog } from '../platform/perf'
import { $ } from './dom'

/** Frame statistics, refreshed four times a second so the display itself stays cheap. */
export class PerfOverlay {
  private readonly g = $<HTMLCanvasElement>('graph').getContext('2d')!
  private readonly el = { fps: $('fps'), low: $('p-low'), work: $('p-work'), calls: $('p-calls'), size: $('p-size') }
  private wait = 0
  constructor(private log: FrameLog, private hz: number) {}
  get visible(): boolean { return !$('perf').hidden }
  toggle(): void { $('perf').hidden = this.visible }

  update(dt: number, calls: number, size: string): void {
    this.wait -= dt
    if (this.wait > 0 || !this.visible) return
    this.wait = 0.25
    const s = this.log.summary(this.hz)
    if (!s.frames) return
    this.el.fps.textContent = s.avg.toFixed(0); this.el.low.textContent = s.low.toFixed(0)
    this.el.work.textContent = `${s.work.toFixed(1)} ms`; this.el.calls.textContent = String(calls); this.el.size.textContent = size
    const { g } = this, w = 240, h = 48, ideal = 1000 / this.hz, n = Math.min(w, this.log.total)
    g.clearRect(0, 0, w, h)
    for (let x = 0; x < n; x++) {
      const gap = this.log.gap[(this.log.total - n + x) % this.log.gap.length]!
      g.fillStyle = gap > ideal * 1.5 ? '#ff4a1c' : '#565d62'
      const bar = Math.min(h, (gap / ideal) * 14)
      g.fillRect(x, h - bar, 1, bar)
    }
  }
}
