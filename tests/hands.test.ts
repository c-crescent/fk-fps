import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { KitId } from '../src/content/kits'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { GunView, type LeftHand } from '../src/render/gun'
import { pushes } from '../src/render/grips'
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

  it.each([['vector', 0.48], ['deadeye', 0.49], ['reaver', 0.87]] as const)('%s reloads clear of the crosshair, feels a part go in, and ends at rest', (kit, last) => {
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

  it('the trigger finger pulls in while the trigger is held', () => {
    const { view, grips } = setUp('vector')
    const index = () => (grips.hands.right as unknown as { joints: THREE.Bone[] }).joints[0]!.rotation.y
    for (let i = 0; i < 30; i++) view.update(STEP, 0, 0, 0, 0, 0, 0, null, false)
    const rest = index()
    for (let i = 0; i < 30; i++) view.update(STEP, 0, 0, 0, 0, 0, 0, null, true)
    expect(index()).toBeGreaterThan(rest + 0.3)
    for (let i = 0; i < 30; i++) view.update(STEP, 0, 0, 0, 0, 0, 0, null, false)
    expect(index()).toBeCloseTo(rest, 2)
  })

  it('the revolver goes back to rest in one move once it is loaded', () => {
    const { right, go } = setUp('deadeye'), tip = () => new THREE.Vector3(0, 0, -1).applyQuaternion(right.quaternion).y
    for (let k = 0.01; k < 0.64; k += 0.014) go(STEP, k)
    let last = tip()
    for (let k = 0.64; k < 1.3; k += 0.014) { go(STEP, k < 1 ? k : 0); expect(tip()).toBeLessThan(last + 1e-3); last = tip() }
  })

  it('the shotgun takes one shell for each round that is missing, in the same time', () => {
    for (const n of [1, 2, 3, 6, 7, 12, 30]) {
      const all = pushes(n)
      expect(all.reduce((sum, p) => sum + p.shells, 0)).toBe(n); expect(all.length).toBeLessThanOrEqual(6); if (n <= 6) expect(all.length).toBe(n)
      expect(all[0]!.from).toBeGreaterThan(0.15); expect(all.at(-1)!.in).toBeLessThan(0.7)
    }
    for (const n of [1, 4]) {
      const { view, grips, go } = setUp('reaver'), { shells } = grips as unknown as { shells: THREE.Mesh[] }
      let seen = 0, was = false
      // The last shot and the start of the reload can fall into one frame
      view.missing = n
      for (let k = 0.01; k < 1; k += 0.007) { go(STEP, k); const now = shells[0]!.visible; if (now && !was) seen++; was = now }
      expect(seen).toBe(n)
    }
  })

  it('with a shield, a reload drops the shotgun and the hand comes back up with a new one', () => {
    const { view, grips, right, go, take } = setUp('reaver'), { shotgun } = view as unknown as { shotgun: THREE.Group }, { dropped } = grips as unknown as { dropped: THREE.Group }
    take({ tossed: false, shield: { up: true, here: true, health: 1 } }); go(1)
    const rest = right.position.clone(), low = () => grips.hands.right.at.y / -grips.hands.right.at.z
    go(STEP, 0.01); expect(dropped.visible).toBe(true); expect(shotgun.visible).toBe(false)
    for (let k = 0.02; k < 0.46; k += 0.014) { go(STEP, k); expect(shotgun.visible).toBe(false) }
    expect(low()).toBeLessThan(-0.75)
    for (let k = 0.46; k < 1; k += 0.014) go(STEP, k)
    expect(shotgun.visible).toBe(true); go(0.5); expect(dropped.visible).toBe(false); expect(right.position.distanceTo(rest)).toBeLessThan(0.002)
    // Loaded at once while the hand is empty: the gun is back too
    go(STEP, 0.01); go(STEP, 0.2); go(0.5); expect(shotgun.visible).toBe(true); expect(right.position.distanceTo(rest)).toBeLessThan(0.002)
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

  it('swords are held the right way round: the thumb is next to the guard, not the pommel', () => {
    const { view, grips, take, go } = setUp('reaver'), { swords } = view as unknown as { swords: { blade(i: number): THREE.Object3D } }
    take({ tossed: false, sword: { out: true, two: true, lands: 0, full: 0.3, since: 9, dashing: false } }); go(1)
    ;(['right', 'left'] as const).forEach((side, i) => {
      const { turn } = grips.hands[side] as unknown as { turn: THREE.Quaternion }, thumb = new THREE.Vector3(0, 1, 0).applyQuaternion(turn)
      expect(thumb.dot(new THREE.Vector3(0, 0, -1).applyQuaternion(swords.blade(i).quaternion))).toBeGreaterThan(0.7)
    })
  })

  it('one sword cuts from top right to bottom left, and back up as a backhand with the thumb down', () => {
    const { view, grips, take, go } = setUp('reaver'), { swords } = view as unknown as { swords: { blade(i: number): THREE.Object3D } }
    const sword = (lands: number, since: number) => take({ tossed: false, sword: { out: true, two: false, lands, full: 0.3, since, dashing: false } })
    const { turn } = grips.hands.right as unknown as { turn: THREE.Quaternion }
    /** Where the blade and the thumb point on the screen: to the right, and up. */
    const blade = () => new THREE.Vector3(0, 0, -1).applyQuaternion(swords.blade(0).quaternion), thumb = () => new THREE.Vector3(0, 1, 0).applyQuaternion(turn)
    /** Whether you look at the back of the hand (1) or into the palm (-1). */
    const back = () => new THREE.Vector3(1, 0, 0).applyQuaternion(turn).dot(grips.hands.right.at.clone().normalize().negate())
    const wind = () => { for (let t = 0.3; t > 0.14; t -= STEP) { sword(t, 9); go(STEP) } }
    const cut = () => { for (let t = 0.14; t > 0; t -= STEP) { sword(t, 9); go(STEP) } for (let t = 0.01; t < 0.1; t += STEP) { sword(0, t); go(STEP) } }
    const high = () => { expect(blade().x).toBeGreaterThan(0.3); expect(blade().y).toBeGreaterThan(0.4); expect(thumb().y).toBeGreaterThan(0) }
    const low = () => { expect(blade().x).toBeLessThan(-0.4); expect(blade().y).toBeLessThan(0); expect(thumb().y).toBeLessThan(0) }
    // Each cut starts further out than where the hand rests, for momentum
    const out = () => grips.hands.right.at.x, rest = (sword(0, 9), go(1), high(), out())
    wind(); expect(blade().y).toBeGreaterThan(0.5); expect(blade().z).toBeGreaterThan(0); expect(out()).toBeGreaterThan(rest + 0.1); cut(); low()
    sword(0, 0.5); go(0.5); low(); expect(back()).toBeGreaterThan(0.5)          // waits there, in sight
    expect(Math.abs(grips.hands.right.at.y / grips.hands.right.at.z)).toBeLessThan(0.45)
    const waits = out()
    wind(); low(); expect(out()).toBeLessThan(waits - 0.08); expect(back()).toBeGreaterThan(0.5); cut(); high()
    sword(0, 0.5); go(0.5); high(); expect(out()).toBeCloseTo(rest, 2)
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
