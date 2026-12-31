import { expect, test } from 'vitest'
import { isUnlocked, KITS, nextUnlock, type KitId } from '../src/content/kits'

test('Vector is open from the start, the first Kestrel unlocks Deadeye and the second Reaver', () => {
  const open = (n: number) => (Object.keys(KITS) as KitId[]).filter((id) => isUnlocked(id, n))
  expect([0, 1, 2, 9].map(open)).toEqual([['vector'], ['vector', 'deadeye'], ['vector', 'deadeye', 'reaver'], ['vector', 'deadeye', 'reaver']])
  expect([0, 1, 2].map(nextUnlock)).toEqual(['deadeye', 'reaver', undefined])
})
