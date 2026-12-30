import { passMarks, type FrameLog, type Summary } from '../platform/perf'
import { $, copyText } from './dom'

export interface BenchInfo { hz: number; minutes: number; gpu: string; pixels: string; settings: string; interrupted: string }

export function showReport(log: FrameLog, info: BenchInfo): void {
  const s: Summary = log.summary(info.hz), marks = passMarks(info.hz)
  const avgOk = s.avg >= marks.avg, lowOk = s.low >= marks.low, pass = avgOk && lowOk && !info.interrupted

  // Average fps in up to 40 equal slices of time shows slowdown from heat
  const total = Math.min(log.total, log.gap.length), slices: number[] = []
  let sum = 0
  for (let i = 0; i < total; i++) sum += log.gap[i]!
  const span = sum / Math.min(40, Math.max(1, Math.floor(sum / 1500)))
  for (let i = 0, t = 0, n = 0; i < total; i++) { t += log.gap[i]!; n++; if (t >= span || i === total - 1) { if (t > span * 0.4) slices.push((1000 * n) / t); t = n = 0 } }

  $('r-title').textContent = info.interrupted ? 'Test incomplete' : pass ? 'Passed' : 'Missed the target'
  $('r-sub').textContent = info.interrupted || `${info.minutes} min on a ${info.hz} Hz display, drawing at ${info.pixels}`
  const rows: [string, string, string, boolean][] = [
    ['Average', `${s.avg.toFixed(1)} fps`, `needs ${marks.avg.toFixed(0)}`, avgOk],
    ['1% low', `${s.low.toFixed(1)} fps`, `needs ${marks.low.toFixed(0)}`, lowOk],
    ['Longest frame', `${s.worst.toFixed(1)} ms`, '', true],
    ['Visible hitches', String(s.hitches), 'fewer is better', true],
    ['CPU work per frame', `${s.work.toFixed(2)} ms`, `of ${(1000 / info.hz).toFixed(1)} ms`, true],
  ]
  $('r-list').replaceChildren(...rows.flatMap(([a, b, c, ok]) => {
    const dt = document.createElement('dt'), v = document.createElement('dd'), n = document.createElement('dd')
    dt.textContent = a; v.textContent = b; n.textContent = c
    if (!ok) v.className = 'miss'
    return [dt, v, n]
  }))
  $('r-bars').replaceChildren(...slices.map((fps) => {
    const i = document.createElement('i')
    i.style.height = `${Math.min(100, (100 * fps) / info.hz)}%`; i.title = `${fps.toFixed(0)} fps`
    if (fps < marks.avg) i.className = 'slow'
    return i
  }))
  const text = [
    `Gray Room stress test: ${$('r-title').textContent}${info.interrupted ? ` (${info.interrupted})` : ''}`,
    `Display ${info.hz} Hz, ${info.minutes} min, ${info.pixels}, ${info.settings}`, `GPU: ${info.gpu}`,
    ...rows.map(([a, b, c]) => `${a}: ${b}${c ? ` (${c})` : ''}`),
    `Fps over time: ${slices.map((x) => x.toFixed(0)).join(' ')}`, navigator.userAgent,
  ].join('\n')
  const copy = $<HTMLButtonElement>('r-copy')
  copy.onclick = () => void copyText(copy, text)
  $('r-close').onclick = () => { $('report').hidden = true }
  $('report').hidden = false
  copy.focus()
}
