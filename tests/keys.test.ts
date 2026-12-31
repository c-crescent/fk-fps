import { expect, test } from 'vitest'
import { DEADEYE_TREES, TREES, UTILITIES, type TreeNode } from '../src/content/upgrades'
import { REAVER_TREES } from '../src/content/reaver'
import { TINKER_TREES } from '../src/content/tinker'
import { ACTIONS, allNames, bind, defaultKeys, readKeys, say, unbind } from '../src/platform/keys'

test('a taken key swaps, and no action ever loses its only key', () => {
  const k = defaultKeys()
  expect(bind(k, 'reload', 0, 'KeyQ')).toEqual({ ok: true, note: 'Reload is now on Q, and Special on R.' })
  expect([k.reload, k.special]).toEqual([['KeyQ', ''], ['KeyR', 'KeyG']])
  // Into an empty place there is nothing to give back
  expect(bind(k, 'reload', 1, 'Space').ok).toBe(false); expect(k.jump).toEqual(['Space', ''])
  expect(bind(k, 'reload', 1, 'KeyV').ok).toBe(true); expect(k.melee).toEqual(['KeyE', '', 'Mouse1'])
  expect(unbind(k, 'jump', 0).ok).toBe(false); expect(unbind(k, 'reload', 0).ok).toBe(true); expect(k.reload).toEqual(['', 'KeyV'])
  for (const code of ['Escape', 'ControlLeft', 'MetaLeft', '']) expect(bind(k, 'jump', 0, code).ok).toBe(false)
  // Both places of one action
  expect(bind(k, 'special', 0, 'KeyG').ok).toBe(true); expect(k.special).toEqual(['KeyG', 'KeyR'])
})

test('saved keys come back, and damaged ones fall back to the defaults', () => {
  const k = defaultKeys(); bind(k, 'jump', 0, 'Mouse3'); bind(k, 'melee', 0, 'KeyF')
  expect(readKeys(JSON.parse(JSON.stringify(k)))).toEqual(k)
  for (const bad of [undefined, null, 7, 'x', [], { jump: 4 }, { jump: [] }, { jump: ['Escape'] }, { jump: ['KeyW'] }]) expect(readKeys(bad)).toEqual(defaultKeys())
  // A key saved twice counts once
  expect(readKeys({ reload: ['KeyR', 'KeyQ'] }).reload).toEqual(['KeyR', ''])
})

test('texts name the keys that are set', () => {
  const k = defaultKeys(), text = 'Hold {movement} to fly. {alt} fires it. Hold {alt}. {both} together'
  expect(say(text, k)).toBe('Hold Shift to fly. Right mouse button fires it. Hold the right mouse button. Left and right click together')
  bind(k, 'movement', 0, 'KeyC'); bind(k, 'alt', 0, 'Mouse4')
  expect(say(text, k)).toBe('Hold C to fly. Mouse 5 fires it. Hold Mouse 5. Left mouse and Mouse 5 together')
  expect(ACTIONS.map((a) => allNames(defaultKeys(), a.id))).toEqual(['W', 'A', 'S', 'D', 'Space', 'Shift', 'Left mouse', 'Right mouse', 'Q or G', 'E, V or Wheel click', 'R', '1', '2'])
})

test('no upgrade names a key directly', () => {
  const walk = (nodes: TreeNode[]): string[] => nodes.flatMap((n) => [n.text, ...walk(n.next ?? [])])
  const all = [...Object.values(UTILITIES).map((u) => u.text), ...[TREES, DEADEYE_TREES, REAVER_TREES, TINKER_TREES].flatMap((t) => Object.values(t).flatMap(walk))]
  expect(all.length).toBeGreaterThan(150)
  for (const text of all) {
    expect(text).not.toMatch(/\b(Shift|Space|[EFGQRV])\b|[Mm]ouse|[Cc]lick|with \d;/)
    expect(say(text, defaultKeys())).not.toMatch(/[{}]/)
  }
})
