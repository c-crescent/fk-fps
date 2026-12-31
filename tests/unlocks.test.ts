import { expect, test } from 'vitest'
import { drawUnlock, KITS, lockedKits, STARTER, type KitId } from '../src/content/kits'

test('each Kestrel unlocks a random class that is still locked, until none is left', () => {
  const others = (Object.keys(KITS) as KitId[]).filter((id) => id !== STARTER)
  expect(lockedKits([])).toEqual(others)
  // Every locked class can come first, evenly
  expect(others.map((_, i) => drawUnlock([], () => (i + 0.5) / others.length))).toEqual(others)
  for (const roll of [0, 0.5, 0.999]) {
    const got: KitId[] = []
    for (const _ of others) got.push(drawUnlock(got, () => roll)!)
    expect([...got].sort()).toEqual([...others].sort())
    expect(drawUnlock(got, () => roll)).toBeUndefined()
  }
})
