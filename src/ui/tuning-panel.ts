import { DEFAULT_TUNING, TUNING_GROUPS, type Tuning } from '../content/tuning'
import { $, copyText } from './dom'

export function buildTuningPanel(tuning: Tuning, onChange: () => void, onClose: () => void): void {
  const root = $('fields'), refresh: (() => void)[] = []
  for (const group of TUNING_GROUPS) {
    const h = document.createElement('h3'); h.textContent = group.title; root.append(h)
    for (const f of group.fields) {
      const row = document.createElement('div'), label = document.createElement('label')
      const out = document.createElement('output'), input = document.createElement('input')
      input.type = 'range'; input.id = `t-${f.key}`; label.htmlFor = input.id
      input.min = String(f.min); input.max = String(f.max); input.step = String(f.step)
      label.append(f.label, out); row.append(label, input); root.append(row)
      const show = () => {
        input.value = String(tuning[f.key])
        out.textContent = `${+tuning[f.key].toFixed(2)}${f.unit ? ` ${f.unit}` : ''}`
        row.classList.toggle('changed', tuning[f.key] !== DEFAULT_TUNING[f.key])
      }
      input.addEventListener('input', () => { tuning[f.key] = Number(input.value); show(); onChange() })
      refresh.push(show); show()
    }
  }
  $('t-reset').addEventListener('click', () => { Object.assign(tuning, DEFAULT_TUNING); refresh.forEach((r) => r()); onChange() })
  $('t-copy').addEventListener('click', () => void copyText($<HTMLButtonElement>('t-copy'), JSON.stringify(tuning, null, 2)))
  $('t-close').addEventListener('click', onClose)
}
