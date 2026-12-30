import type { Tuning } from '../content/tuning'
import { REVOLVER } from '../content/upgrades'
import type { Build } from './build'
import type { Command } from './command'
import { PLAYER } from './player'
import { Rifle, type Hit } from './rifle'

const RAD = Math.PI / 180, PRESS_BUFFER = 0.2

/** Deadeye's revolver and everything its upgrade tree can turn it into. */
export class Revolver extends Rifle {
  /** How far the scope is raised, 0 to 1, now and one step ago. `charge` is the Charged Shot. */
  scope = 0; prevScope = 0
  /** Steady Hand: bullets still to be fanned, and the time to the next one. */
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
  override get altName(): string | null { return this.nodes.has('sniperCharge') ? 'Charge' : this.sniper ? 'Scope' : this.nodes.has('fanning') ? 'Fanning' : null }
  override get altReady(): number { return this.nodes.has('sniperCharge') ? this.charge : this.sniper ? 1 : this.altUsable ? 1 : 0 }
  override get altUsable(): boolean { const w = this.f.weapon; return this.sniper || (w.reloading <= 0 && w.ammo > 0) }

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
    const h = this.shoot(way, t, gold ? REVOLVER.gold : bullet === 'silver' ? REVOLVER.silver : 1, gold && n.has('goldWeak') ? REVOLVER.goldWeak : 1)
    if (bullet !== 'plain') this.f.events.push('gold', h.x, h.y, h.z, way.dx, way.dy, way.dz, h.d, !gold)
    if (gold && h.foe && n.has('goldChain')) {
      const to = this.around(h, h.foe, REVOLVER.chainReach)[0]
      if (to) this.leg(h, to, t, REVOLVER.gold * REVOLVER.chainDamage, true)
    }
  }

  /** One bullet out of the gun. `k` multiplies its damage, `weakK` only at a weak point; 0 cannot hit weak points at all. */
  private shoot(way: { dx: number; dy: number; dz: number }, t: Tuning, k: number, weakK = 1): Hit {
    const { player: p, weapon, events, stats } = this.f, { dx, dy, dz } = way
    stats.shots++
    const h = this.trace(p.x, p.y + PLAYER.eye, p.z, dx, dy, dz), weak = h.weak && weakK > 0
    events.push('shot', h.x, h.y, h.z, dx, dy, dz, h.d, weapon.second)
    if (h.foe) {
      stats.hits++
      if (weak) stats.weakHits++
      this.f.wound(h.foe, t.damage * weapon.power * k * (weak ? t.weakPointMultiplier * weakK : 1), h.x, h.y, h.z, h.nx, h.ny, h.nz, dx, dy, dz, weak)
    } else if (h.solid) events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz)
    return h
  }
  /** A bullet's way on from what it hit, past the machine it came from. */
  private leg(from: Hit, way: { dx: number; dy: number; dz: number }, t: Tuning, k: number, gold: boolean): void {
    const { events, weapon } = this.f, { dx, dy, dz } = way, o = 0.05
    const h = this.trace(from.x + from.nx * o, from.y + from.ny * o, from.z + from.nz * o, dx, dy, dz, new Set(from.foe ? [from.foe] : []))
    events.push('leg', h.x, h.y, h.z, dx, dy, dz, h.d, gold)
    if (h.foe) this.f.wound(h.foe, t.damage * weapon.power * k * (h.weak ? t.weakPointMultiplier : 1), h.x, h.y, h.z, h.nx, h.ny, h.nz, dx, dy, dz, h.weak)
    else if (h.solid) events.push('hitWall', h.x, h.y, h.z, h.nx, h.ny, h.nz)
  }

  // --- Sniper ---

  private look(dt: number, cmd: Command): void {
    const { weapon, events } = this.f, n = this.nodes, by = dt / (n.has('sniperQuick') ? REVOLVER.quickZoomTime : REVOLVER.zoomTime)
    this.prevScope = this.scope
    if (cmd.altHeld && this.scope === 0) events.push('scope')
    this.scope = Math.max(0, Math.min(1, this.scope + (cmd.altHeld ? by : -by)))
    weapon.loose = (n.has('sniperHip') ? REVOLVER.combatSpread : REVOLVER.hipSpread) * (1 - this.scope)
    if (!n.has('sniperCharge')) return
    if (!cmd.altHeld) this.charge = 0
    else if (this.scope >= 1 && this.charge < 1 && (this.charge = Math.min(1, this.charge + dt / REVOLVER.chargeTime)) >= 1) events.push('altReady')
  }

  // --- Fanning ---

  private fan(dt: number, cmd: Command, t: Tuning): void {
    const { weapon: w } = this.f, steady = this.nodes.has('fanSteady')
    // A press just before the reload is done still counts
    this.pressed = cmd.alt ? PRESS_BUFFER : Math.max(0, this.pressed - dt)
    if (this.pressed > 0 && !w.busy && this.altUsable) {
      this.pressed = 0
      this.fanning = w.ammo; this.gap = 0
      if (steady) w.busy = true
      else { this.volley(cmd, t); return }
    }
    if (!w.busy) return
    this.gap -= dt
    while (this.gap <= 0 && this.fanning > 0 && w.ammo > 0) {
      // Two guns climb no higher and take no longer than one
      this.gap += REVOLVER.fanGap / w.guns
      this.fanning--
      w.spend()
      this.shoot(this.aim(cmd, 0), t, 1)
      w.punchPitch += (REVOLVER.fanClimb * RAD) / w.guns
    }
    if (this.fanning <= 0 || w.ammo <= 0) { this.fanning = 0; w.busy = false }
  }
  /** Everything in the cylinder at once. */
  private volley(cmd: Command, t: Tuning): void {
    const { weapon: w } = this.f, n = this.nodes, tight = n.has('fanTight')
    for (; this.fanning > 0; this.fanning--) {
      w.spend()
      const way = this.aim(cmd, tight ? REVOLVER.tightCone : REVOLVER.fanCone), h = this.shoot(way, t, 1, tight ? 0 : 1)
      if (n.has('fanRicochet') && h.solid) this.leg(h, this.bounceWay(h, way.dx, way.dy, way.dz, REVOLVER.ricochetReach), t, REVOLVER.ricochetDamage, false)
    }
    // One big kick, after all of them have left
    w.kick(t); w.kick(t)
  }
}
