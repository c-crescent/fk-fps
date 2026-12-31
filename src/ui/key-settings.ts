import { ACTIONS, allNames, bind, defaultKeys, keyName, mainKey, shortName, unbind, type Action, type Keys } from '../platform/keys'
import { $ } from './dom'

const HINT = 'Click a key, then press the new one. Esc cancels, Backspace empties a second key.'

/** Writes the keys everywhere the page names them. */
export function showKeyNames(keys: Keys): void {
  // One sign per action in a fight; in the list of controls, all keys of one action or the main ones of several
  for (const el of document.querySelectorAll<HTMLElement>('[data-key]')) el.textContent = shortName(mainKey(keys, el.dataset.key as Action))
  for (const el of document.querySelectorAll<HTMLElement>('[data-keys]')) {
    const ids = el.dataset.keys!.split(' ') as Action[]
    el.textContent = ids.length === 1 ? allNames(keys, ids[0]!) : ids.map((id) => keyName(mainKey(keys, id))).join(el.dataset.join ?? ' ')
  }
  const fire = mainKey(keys, 'fire')
  $('again-fire').textContent = fire === 'Mouse0' ? 'click' : keyName(fire)
}

/** The list in Settings where keys are changed. */
export function buildKeySettings(keys: Keys, onChange: () => void): void {
  const list = $('key-list'), note = $('key-note')
  let stop: (() => void) | null = null
  const tell = (text: string, bad = false) => { note.textContent = text || HINT; note.classList.toggle('bad', bad) }

  const buttons = ACTIONS.flatMap(({ id, label, keys: places }) => {
    const row = list.appendChild(document.createElement('div')); row.setAttribute('role', 'group'); row.setAttribute('aria-label', label)
    row.appendChild(document.createElement('span')).textContent = label
    return places.map((_, place) => {
      const el = row.appendChild(document.createElement('button')); el.dataset.bind = `${id} ${place}`
      el.addEventListener('click', () => listen(el, id, place))
      return { el, show: () => { const code = keys[id][place]!; el.textContent = code ? keyName(code) : '–'; el.setAttribute('aria-label', `${label}: ${code ? keyName(code) : 'no key'}`) } }
    })
  })
  const show = () => { for (const b of buttons) b.show(); showKeyNames(keys) }

  const listen = (el: HTMLElement, id: Action, place: number) => {
    stop?.()
    el.textContent = 'Press…'; el.classList.add('waiting'); tell('Press a key or mouse button. Esc cancels, Backspace empties a second key.')
    const events = new AbortController(), options = { capture: true, signal: events.signal }
    const end = () => { events.abort(); stop = null; el.classList.remove('waiting'); show() }
    stop = () => { end(); tell('') }
    const take = (code: string) => {
      const { ok, note: text } = code === 'Backspace' ? unbind(keys, id, place) : bind(keys, id, place, code)
      end(); tell(text, !ok)
      if (ok) onChange()
    }
    window.addEventListener('keydown', (e) => {
      e.preventDefault(); e.stopPropagation()
      if (e.repeat) return
      // Space would press the focused button again when it is let go
      window.addEventListener('keyup', (up) => up.preventDefault(), { capture: true, once: true })
      if (e.code === 'Escape') stop?.()
      else take(e.code)
    }, options)
    window.addEventListener('mousedown', (e) => {
      // A left click anywhere else means something else on the page
      if (e.button === 0 && e.target !== el) { stop?.(); return }
      e.preventDefault(); e.stopPropagation()
      // Letting go must not click the button again, open a menu or leave the page
      const rest = new AbortController(), swallow = (x: Event) => { x.preventDefault(); x.stopPropagation() }
      for (const type of ['click', 'auxclick', 'contextmenu', 'mouseup']) window.addEventListener(type, swallow, { capture: true, signal: rest.signal })
      window.addEventListener('mouseup', () => setTimeout(() => rest.abort(), 50), { capture: true, once: true })
      take(`Mouse${e.button}`)
    }, options)
    window.addEventListener('blur', () => stop?.(), { signal: events.signal })
  }
  $('keys-reset').addEventListener('click', () => { Object.assign(keys, defaultKeys()); show(); tell('All keys are back to the defaults.'); onChange() })
  show(); tell('')
}
