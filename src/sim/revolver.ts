import type { Tuning } from '../content/tuning'
import { REVOLVER } from '../content/upgrades'
import type { Build } from './build'
import type { Command } from './command'
import { PLAYER } from './player'
import { Rifle, type Foe, type Hit } from './rifle'

const RAD = Math.PI / 180, PRESS_BUFFER = 0.2

/** Deadeye's revolver and everything its upgrade tree can turn it into. */
export class Revolver extends Rifle {
  /** How far the scope is raised, 0 to 1, now and one step ago. `charge` is the Charged Shot. */
  scope = 0; prevScope = 0
  /** Bullets still to be fanned, and the time to the next one. */
  private fanning = 0
  private gap = 0
  private pressed = 0

  override configure(build: Build, t: Tuning): void {
    this.nodes = new Set(build.path('weapon'))
    const w = this.f.weapon, n = this.nodes
    w.rate = this.sniper ? REVOLVER.sniperRate : 1
    w.gild(n.has('golden'), n.has('goldSilver'))
    // Taken while dual wielding: the second gun goes away, its damage stays
    if (this.sniper && !w.solo) { w.solo = true; if (w.guns === 2) w.hands(2, t) }
  }
  override clear(): void { super.clear(); this.fanning = this.pressed = this.charge = 0; this.f.weapon.busy = false }

  get sniper(): boolean { return this.nodes.has('sniper') }
  /** Aim Down Sights has the right mouse button while dual wielding. */
  private get aims(): boolean { return !!this.f.dual?.sights }
  /** Q fans instead of the right mouse button. */
  get fansOnQ(): boolean { return this.aims && this.nodes.has('fanning') }
  private get loaded(): boolean { const w = this.f.weapon; return w.reloading <= 0 && w.ammo > 0 }
  override get altName(): string | null { return this.aims ? 'Aim' : this.nodes.has('sniperCharge') ? 'Charge' : this.sniper ? 'Scope' : this.nodes.has('fanning') ? 'Fanning' : null }
  override get altReady(): number { return this.aims ? 1 : this.nodes.has('sniperCharge') ? this.charge : this.sniper ? 1 : this.altUsable ? 1 : 0 }
  override get altUsable(): boolean { return this.aims || this.sniper || this.loaded }

  override step(dt: number, cmd: Command, t: Tuning): void {
    if (this.sniper) this.look(dt, cmd)
    if (this.nodes.has('fanning')) this.fan(dt, cmd, t)
  }

  /** One pull of the normal trigger. */
  override fire(cmd: Command, t: Tuning): void {
    const { weapon } = this.f, n = this.nodes, way = this.aim(cmd, weapon.spreadDegrees(t))
    weapon.kick(t)
    if (this.sniper) {
      const k = REVOLVER.sniperDamage * (1 + (REVOLVER.chargeDamage - 1) * this.charge)
      weapon.haste = n.has('sniperQuick') && this.scope > 0.5 ? REVOLVER.quickReload : 1
      this.charge = 0
      this.shoot(way, t, k)
      return
    }
    const { bullet } = weapon, gold = bullet === 'gold'
    const { end: h, first } = this.shoot(way, t, gold ? REVOLVER.gold : bullet === 'silver' ? REVOLVER.silver : 1, gold && n.has('goldWeak') ? REVOLVER.goldWeak : 1)
    if (bullet !== 'plain') this.f.events.push('gold', h.x, h.y, h.z, way.dx, way.dy, way.dz, h.d, !gold)
    if (gold && first?.foe && n.has('goldChain')) {
      const to = this.around(first, first.foe, REVOLVER.chainReach)[0]
      if (to) this.leg(first, to, t, REVOLVER.gold * REVOLVER.chainDamage, true)
    }
  }

  /**
   * One bullet out of the gun. `k` multiplies its damage, `weakK` only at a weak point; 0 cannot hit weak points at all.
   * Returns where it ended and the first thing it hit, which differ when it pierces.
   */
  private shoot(way: { dx: number; dy: number; dz: number }, t: Tuning, k: number, weakK = 1): { end: Hit; first: Hit | null } {
    const { player: p, weapon, events, stats, dual } = this.f, { dx, dy, dz } = way, oy = p.y + PLAYER.eye
    stats.shots++
    dual?.load()
    const hits: Hit[] = [], through = new Set<Foe>()
    let end = this.trace(p.x, oy, p.z, dx, dy, dz)
    if (end.foe) hits.push(end)
    while (end.foe && dual?.pierces) {
      through.add(end.foe)
      end = this.trace(p.x, oy, p.z, dx, dy, dz, through)
      if (end.foe) hits.push(end)
    }
    events.push('shot', end.x, end.y, end.z, dx, dy, dz, end.d, weapon.second)
    if (dual && dual.element >= 0) events.push('element', end.x, end.y, end.z, dx, dy, dz, dual.element, weapon.second)
    if (hits.length) stats.hits++
    if (weakK > 0 && hits.some((h) => h.weak)) stats.weakHits++
    for (const h of hits) this.land(h, way, t, k * (h.weak && weakK > 0 ? t.weakPointMultiplier * weakK : 1), h.weak && weakK > 0, h.d)
    if (!end.foe && end.solid) events.push('hitWall', end.x, end.y, end.z, end.nx, end.ny, end.nz)
    return { end, first: hits[0] ?? null }
  }
  /** Damage to the machine a bullet hit, `far` metres from the gun. */
  private land(h: Hit, way: { dx: number; dy: number; dz: number }, t: Tuning, k: number, weak: boolean, far: number): void {
    const { weapon, dual } = this.f, foe = h.foe!
    // An earlier hit of this very bullet may have set off something that got it first
    if (!foe.alive) return
    const plain = t.damage * weapon.power, amount = plain * k * (this.sniper ? 1 : this.reach(far, t)), shocked = 'kind' in foe && foe.shockFor > 0
    this.f.wound(foe, dual ? dual.sharpen(foe, amount, h) : amount, h.x, h.y, h.z, h.nx, h.ny, h.nz, way.dx, way.dy, way.dz, weak)
    dual?.landed(foe, plain, h, shocked)
  }
  /** A bullet's way on from what it hit, past the machine it came from. */
  private leg(from: Hit, way: { dx: number; dy: number; dz: number }, t: Tuning, k: number, gold: boolean): void {
    const { events } = this.f, { dx, dy, dz } = way, o = 0.05
    const h = this.trace(from.x + from.nx * o, from.y + from.ny * o, from.z + from.nz * o, dx, dy, dz, new Set(from.foe ? [from.foe] : []))
    events.push('leg', h.x, h.y, h.z, dx, dy, dz, h.d, gold)
    if (h.foe) this.land(h, way, t, k * (h.weak ? t.weakPointMultiplier : 1), h.weak, from.d + h.d)
    else if (h.solid) events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz)
  }

  // --- Sniper ---

  private look(dt: number, cmd: Command): void {
    const { weapon, events } = this.f, n = this.nodes, by = dt / (n.has('sniperQuick') ? REVOLVER.quickZoomTime : REVOLVER.zoomTime)
    this.prevScope = this.scope
    if (cmd.altHeld && this.scope === 0) events.push('scope')
    this.scope = Math.max(0, Math.min(1, this.scope + (cmd.altHeld ? by : -by)))
    if (this.f.dual) this.f.dual.scoped = this.scope > 0.5
    weapon.loose = (n.has('sniperHip') ? REVOLVER.combatSpread : REVOLVER.hipSpread) * (1 - this.scope)
    if (!n.has('sniperCharge')) return
    if (!cmd.altHeld) this.charge = 0
    else if (this.scope >= 1 && this.charge < 1 && (this.charge = Math.min(1, this.charge + dt / REVOLVER.chargeTime)) >= 1) events.push('altReady')
  }

  // --- Fanning ---

  /** One bullet after another, each exactly where the crosshair is; what differs is how it kicks. */
  private fan(dt: number, cmd: Command, t: Tuning): void {
    const { weapon: w, dual } = this.f, n = this.nodes, tight = n.has('fanTight')
    // A press just before the reload is done still counts
    this.pressed = (this.aims ? dual!.again : cmd.alt) ? PRESS_BUFFER : Math.max(0, this.pressed - dt)
    if (this.pressed > 0 && !w.busy && this.loaded) { this.pressed = 0; this.fanning = w.ammo; this.gap = 0; w.busy = true }
    if (!w.busy) return
    this.gap -= dt
    while (this.gap <= 0 && this.fanning > 0 && w.ammo > 0) {
      this.gap += REVOLVER.fanGap / w.guns
      this.fanning--
      w.spend()
      const way = this.aim(cmd, 0), { end: h } = this.shoot(way, t, 1, tight ? 0 : 1)
      if (n.has('fanRicochet') && h.solid) this.leg(h, this.bounceWay(h, way.dx, way.dy, way.dz, REVOLVER.ricochetReach), t, REVOLVER.ricochetDamage, false)
      this.jolt(tight ? REVOLVER.tightKick : REVOLVER.fanKick)
    }
    if (this.fanning <= 0 || w.ammo <= 0) { this.fanning = 0; w.busy = false }
  }
  /** Recoil of a fanned bullet: straight up with Steady Hand, otherwise `degrees` in a random direction. Two guns end up no further off than one. */
  private jolt(degrees: number): void {
    const { weapon: w, rng } = this.f
    if (this.nodes.has('fanSteady')) { w.punchPitch += (REVOLVER.fanClimb * RAD) / w.guns; return }
    // Random kicks partly cancel out, so twice as many go only √2 times as far
    const a = rng.next() * Math.PI * 2, r = (degrees * RAD * rng.range(0.7, 1.3)) / Math.sqrt(w.guns)
    w.punchPitch += Math.sin(a) * r; w.punchYaw += Math.cos(a) * r
  }
}
