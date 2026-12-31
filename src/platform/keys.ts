/** Everything a key or mouse button can do in a fight. */
export type Action = 'forward' | 'left' | 'back' | 'right' | 'jump' | 'movement' | 'fire' | 'alt' | 'special' | 'melee' | 'reload' | 'first' | 'second'
/** The codes of each action, the main one first. '' is an empty place. Mouse buttons are 'Mouse' and their number. */
export type Keys = Record<Action, string[]>

export const ACTIONS: { id: Action; label: string; keys: string[] }[] = [
  { id: 'forward', label: 'Forward', keys: ['KeyW', 'ArrowUp'] },
  { id: 'left', label: 'Left', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'back', label: 'Back', keys: ['KeyS', 'ArrowDown'] },
  { id: 'right', label: 'Right', keys: ['KeyD', 'ArrowRight'] },
  { id: 'jump', label: 'Jump', keys: ['Space', ''] },
  { id: 'movement', label: 'Movement skill', keys: ['ShiftLeft', 'ShiftRight'] },
  { id: 'fire', label: 'Fire', keys: ['Mouse0', ''] },
  { id: 'alt', label: 'Weapon upgrade', keys: ['Mouse2', ''] },
  { id: 'special', label: 'Special', keys: ['KeyQ', 'KeyG'] },
  { id: 'melee', label: 'Melee', keys: ['KeyE', 'KeyV', 'Mouse1'] },
  { id: 'reload', label: 'Reload', keys: ['KeyR', ''] },
  { id: 'first', label: 'First weapon', keys: ['Digit1', 'Numpad1'] },
  { id: 'second', label: 'Second weapon', keys: ['Digit2', 'Numpad2'] },
]
const labelOf = (id: Action) => ACTIONS.find((a) => a.id === id)!.label
export const defaultKeys = (): Keys => Object.fromEntries(ACTIONS.map((a) => [a.id, [...a.keys]])) as Keys

/** Why a key cannot be used, or null. With Ctrl or Cmd held, the browser takes over other keys: Ctrl+W closes the page. */
export function refusal(code: string): string | null {
  if (/^(Control|Meta|OS)/.test(code)) return 'Ctrl and Cmd cannot be used: with W they would close the page.'
  if (!code || ['Escape', 'F11', 'CapsLock', 'Unidentified'].includes(code)) return 'The browser keeps that key for itself.'
  return null
}

/** Reads saved keys. Every action keeps at least one key and no key does two things, whatever was saved. */
export function readKeys(raw: unknown): Keys {
  const keys = defaultKeys(), used = new Set<string>()
  if (!raw || typeof raw !== 'object') return keys
  for (const { id, keys: { length } } of ACTIONS) {
    const list = (raw as Record<string, unknown>)[id]
    if (Array.isArray(list)) keys[id] = Array.from({ length }, (_, i) => typeof list[i] === 'string' && !refusal(list[i]) ? list[i] : '')
    keys[id] = keys[id].map((c) => { if (!c || used.has(c)) return ''; used.add(c); return c })
    if (!keys[id].some(Boolean)) return defaultKeys()
  }
  return keys
}

/** Puts a key in one place of an action. An action that already had it gets the replaced key instead. Returns what to tell the player. */
export function bind(keys: Keys, id: Action, place: number, code: string): { ok: boolean; note: string } {
  const no = refusal(code)
  if (no) return { ok: false, note: no }
  const old = keys[id][place]!
  if (old === code) return { ok: true, note: '' }
  const other = ACTIONS.find((a) => keys[a.id].includes(code))
  if (other && !old && keys[other.id].filter(Boolean).length === 1 && other.id !== id)
    return { ok: false, note: `${keyName(code)} is the only key for ${other.label}. Give that another key first.` }
  if (other) keys[other.id][keys[other.id].indexOf(code)] = old
  keys[id][place] = code
  if (!other || other.id === id) return { ok: true, note: `${labelOf(id)} is now on ${keyName(code)}.` }
  return { ok: true, note: old ? `${labelOf(id)} is now on ${keyName(code)}, and ${other.label} on ${keyName(old)}.` : `${labelOf(id)} is now on ${keyName(code)}. ${other.label} no longer uses it.` }
}
/** Empties one place, unless it holds the action's only key. */
export function unbind(keys: Keys, id: Action, place: number): { ok: boolean; note: string } {
  if (!keys[id].some((c, i) => c && i !== place)) return { ok: false, note: `${labelOf(id)} needs at least one key.` }
  keys[id][place] = ''
  return { ok: true, note: '' }
}

const NAMES: Record<string, string> = {
  Mouse0: 'Left mouse', Mouse1: 'Wheel click', Mouse2: 'Right mouse', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', AltLeft: 'Alt', AltRight: 'Right Alt',
  ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', PageUp: 'Page Up', PageDown: 'Page Down',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '<', Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
}
const SHORT: Record<string, string> = { Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', ShiftRight: 'RShift', AltRight: 'RAlt', PageUp: 'PgUp', PageDown: 'PgDn', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }

/** What is printed on the keys of this keyboard, where the browser tells: the key right of Tab is Q on some and A on others. */
let printed: ReadonlyMap<string, string> = new Map()
export async function readLayout(): Promise<void> {
  const { keyboard } = navigator as { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } }
  try { printed = await keyboard?.getLayoutMap?.() ?? printed } catch { /* then the names of a US keyboard are used */ }
}

export function keyName(code: string): string {
  const own = printed.get(code)?.trim()
  if (own) return own === 'ß' ? own : own.toUpperCase()
  return NAMES[code] ?? code.replace(/^Mouse(\d+)$/, (_, n) => `Mouse ${Number(n) + 1}`).replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')
}
export const mainKey = (keys: Keys, id: Action): string => keys[id].find(Boolean) ?? ''
/** For the small key signs in a fight. */
export const shortName = (code: string): string => SHORT[code] ?? keyName(code)
/** "E, V or Wheel click". Both Shift keys together are just "Shift". */
export function allNames(keys: Keys, id: Action): string {
  const [main, ...more] = keys[id].filter(Boolean)
  // The number pad and arrow keys go without saying
  const names = [main!, ...more.filter((c) => !/^(Numpad|Arrow)/.test(c) && !(c === 'ShiftRight' && main === 'ShiftLeft'))].map(keyName)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0] ?? ''
}

const BUTTONS: Record<string, string> = { Mouse0: 'left mouse button', Mouse1: 'mouse wheel button', Mouse2: 'right mouse button' }
const inText = (code: string, start: boolean): string => {
  const button = BUTTONS[code]
  return !button ? keyName(code) : start ? button[0]!.toUpperCase() + button.slice(1) : `the ${button}`
}
/** Fills in the keys a text names: "Hold {movement} to fly." {both} is fire and the weapon upgrade pressed together. */
export function say(text: string, keys: Keys): string {
  return text.replace(/\{(\w+)\}/g, (whole, id: string, at: number) => {
    const start = at === 0 || /[.:!?] $/.test(text.slice(0, at))
    if (id === 'both') {
      const fire = mainKey(keys, 'fire'), alt = mainKey(keys, 'alt')
      return fire === 'Mouse0' && alt === 'Mouse2' ? `${start ? 'Left' : 'left'} and right click` : `${keyName(fire)} and ${keyName(alt)}`
    }
    return id in keys ? inText(mainKey(keys, id as Action), start) : whole
  })
}
