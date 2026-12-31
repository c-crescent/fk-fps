import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { KitId } from '../src/content/kits'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { GunView, type LeftHand } from '../src/render/gun'
import { RELEASE, leaveHand } from '../src/render/hands'

const STEP = 1 / 60
/** Looks inside the view: where both hands are, and what is loaded into the gun. */
interface Inside { grips: { hands: Record<'left' | 'right', { at: THREE.Vector3 }>; magazine: THREE.Mesh; grenade: THREE.Mesh }; right: { group: THREE.Group }; left: { group: THREE.Group } }
function setUp(kit: KitId, both = false) {
  const view = new GunView(); view.kit = kit; view.shells(kit === 'reaver'); view.hold(kit === 'deadeye', both)
  const { grips, right, left } = view as unknown as Inside
  let held: LeftHand | null = kit === 'tinker' ? { tossed: false, tank: { fuel: 1, frost: false } } : null
  const go = (seconds: number, reload = 0, each?: () => void) => { for (let i = 0; i < Math.round(seconds / STEP); i++) { view.update(STEP, 0, 0, 0, 0, reload, 0, held); each?.() } }
  go(1)
  return { view, grips, right: right.group, left: left.group, go, take: (h: LeftHand) => { held = h } }
}

describe('hands', () => {
  it.each(['vector', 'reaver', 'tinker'] as const)('%s holds its gun with both hands, also while it kicks', (kit) => {
    const { view, grips, right, go } = setUp(kit), { hands } = grips
    const apart = () => [hands.right, hands.left].map((h) => h.at.distanceTo(right.position))
    const before = apart()
    for (const d of before) expect(d).toBeLessThan(0.42)
    view.fire(DEFAULT_TUNING)
    // The shotgun's pump takes the left hand along after a shot
    go(0.2, 0, () => apart().forEach((d, i) => { if (kit !== 'reaver' || i === 0) expect(d).toBeCloseTo(before[i]!, 4) }))
  })

  it('holds the revolver with one hand; the other only comes up to load it', () => {
    const { view, grips, go } = setUp('deadeye'), { left, right } = grips.hands, low = () => left.at.y / -left.at.z
    expect(right.at.y / -right.at.z).toBeGreaterThan(-0.6)
    expect(low()).toBeLessThan(-0.75); view.fire(DEFAULT_TUNING); go(0.3, 0, () => expect(low()).toBeLessThan(-0.75))
    for (let k = 0.01; k < 0.28; k += 0.014) { go(STEP, k); expect(low()).toBeLessThan(-0.75) }
    go(0.4, 0.49); expect(low()).toBeGreaterThan(-0.5)
    go(0.6); expect(low()).toBeLessThan(-0.75)
  })

  it('twirls the revolver around the finger while the hand stays, and a reload cut short leaves it the right way round', () => {
    const { grips, right, go } = setUp('deadeye'), muzzle = () => new THREE.Vector3(0, 0, -1).applyQuaternion(right.quaternion).z
    let back = -1
    for (let k = 0.01; k < 0.13; k += 0.014) { go(STEP, k); back = Math.max(back, muzzle()); expect(grips.hands.right.at.z).toBeLessThan(-0.4) }
    expect(back).toBeGreaterThan(0.5)
    go(1); expect(muzzle()).toBeLessThan(-0.99)
  })

  it('a second gun gets the left hand, on its own side', () => {
    const { grips, left } = setUp('deadeye', true)
    expect(grips.hands.left.at.distanceTo(left.position)).toBeLessThan(0.15)
    expect(grips.hands.left.at.x).toBeCloseTo(-grips.hands.right.at.x, 2)
  })

  it('a reload takes the magazine out and puts one back, even when a throw interrupts it', () => {
    for (const throws of [false, true]) {
      const { view, grips, go } = setUp('vector')
      let lowest = 0
      for (let k = 0.01; k < 1; k += 0.01) { if (throws && Math.abs(k - 0.3) < 0.005) view.sign('throw', 0xffffff); go(STEP, k); lowest = Math.min(lowest, grips.magazine.position.y) }
      // While the hand throws, no magazine hangs in the air
      if (!throws) expect(lowest).toBeLessThan(-0.15)
      go(0.5)
      expect(grips.magazine.visible).toBe(true); expect(grips.magazine.position.length()).toBe(0)
    }
  })

  it.each([['vector', 0.48], ['deadeye', 0.75], ['reaver', 0.87]] as const)('%s reloads clear of the crosshair, feels the last part go in, and ends at rest', (kit, last) => {
    const { view, right, go } = setUp(kit), rest = right.position.clone(), kick = () => (view as unknown as { right: { kickV: number } }).right.kickV, top = new THREE.Vector3()
    let felt = 0
    // Points along the top of the gun, up to its muzzle
    for (let k = 0.01; k < 1; k += 0.014) {
      const before = kick(); go(STEP, k); if (Math.abs(k - last) < 0.03) felt = Math.max(felt, kick() - before)
      for (const z of kit === 'deadeye' ? [-0.2, -0.37] : [-0.2, -0.4, -0.55]) { top.set(0, 0.05, z).applyQuaternion(right.quaternion).add(right.position); expect(Math.hypot(top.x, top.y) / -top.z).toBeGreaterThan(0.1) }
    }
    expect(felt).toBeGreaterThan(1)
    go(1); expect(right.position.distanceTo(rest)).toBeLessThan(0.001)
  })

  it('a throw leaves the crosshair free and ends with the hand back on the gun', () => {
    const { view, grips, go } = setUp('vector'), rest = grips.hands.left.at.clone(), { at } = grips.hands.left
    view.sign('throw', 0xff7a2c)
    // It comes into view in the hand, from below the screen
    const edge = Math.tan((29 * Math.PI) / 180), shown: number[] = []
    go(0.6, 0, () => { if (grips.grenade.visible) shown.push((at.y + 0.04) / -at.z); expect(Math.hypot(at.x, at.y) / -at.z).toBeGreaterThan(0.15) })
    expect(shown[0]).toBeLessThan(-edge); expect(Math.max(...shown)).toBeGreaterThan(-0.3)
    expect(grips.grenade.visible).toBe(false)
    go(0.6); expect(at.distanceTo(rest)).toBeLessThan(0.002)
  })

  it('a grenade that hits something right in front of you is not still in the hand', () => {
    const { view, grips, go } = setUp('vector')
    view.sign('throw', 0xff7a2c); go(0.15); expect(grips.grenade.visible).toBe(true)
    view.spent(); go(STEP); expect(grips.grenade.visible).toBe(false)
  })

  it('a sword or a shield is held too', () => {
    const { grips, take, go } = setUp('reaver')
    take({ tossed: false, shield: { up: true, here: true, health: 1 } }); go(1)
    expect(grips.hands.left.at.x).toBeLessThan(0)
    take({ tossed: false, sword: { out: true, two: true, lands: 0, full: 0.3, since: 9, dashing: false } }); go(1)
    expect(grips.hands.left.at.x).toBeCloseTo(-grips.hands.right.at.x, 2)
  })

  it('an empty left hand is never in view: with one sword, or with the hammer', () => {
    const blow = { out: true, lands: 0, full: 0.3, since: 9 }
    for (const [kit, held] of [['reaver', { tossed: false, sword: { ...blow, two: false, dashing: false } }], ['tinker', { tossed: false, tank: { fuel: 1, frost: false }, hammer: blow }]] as [KitId, LeftHand][]) {
      const { view, grips, take, go } = setUp(kit), low = () => grips.hands.left.at.y / -grips.hands.left.at.z
      take(held); go(0.6); expect(low()).toBeLessThan(-0.8)
      // A sign brings it up, and then it goes away again
      view.sign('clench'); go(0.3); expect(low()).toBeGreaterThan(-0.5); go(1); expect(low()).toBeLessThan(-0.8)
    }
  })

  it('something thrown starts at the hand and joins its real path', () => {
    const cam = new THREE.PerspectiveCamera(), real = () => new THREE.Vector3(0, 0, -5)
    cam.updateMatrixWorld()
    const early = real(); expect(leaveHand(early, 0, cam)).toBe(0); expect(early.length()).toBeLessThan(1)
    const free = real(); expect(leaveHand(free, RELEASE + 0.3, cam)).toBe(1); expect(free.z).toBe(-5)
  })
})
