import { REVOLVER, RIFLE, UTILITY } from '../content/upgrades'
import type { Tuning } from '../content/tuning'
import type { EventQueue } from './events'
import type { Rng } from './rng'

const RAD = Math.PI / 180, PRESS_BUFFER = 0.2, REFILL_AFTER = 0.25
export type Bullet = 'plain' | 'gold' | 'silver'

/** Automatic rifle: timing, ammo, spread and recoil. Hit detection lives in World. */
export class Weapon {
  ammo: number
  reloading = 0
  /** How long the current reload takes in all. */
  reloadFull = 1
  /** Multiplies the time the next reload takes. */
  haste = 1
  bloom = 0                        // extra spread, degrees
  punchPitch = 0; punchYaw = 0     // view recoil, radians
  prevPunchPitch = 0; prevPunchYaw = 0
  private cooldown = 0
  private wasFiring = false
  /** Timed Reload: a second press inside the zone finishes at once. */
  timed = false
  /** Multiplies what the magazine holds. */
  bulk = 1
  /** Shots per burst, or 0 for full automatic. */
  burst = 0
  /** Multiplies the fire rate; rounds used per shot. */
  rate = 1; cost = 1
  /** Extra fire rate for a while, on top. Each shot kicks less in return, so the aim is as steady as before. */
  fury = 1
  /** The shot that just left the gun was the last of its burst. */
  lastOfBurst = false
  private left = 0
  /** One shot per press, for the revolver. With two guns, holding the trigger fires them in turn. */
  semi = false
  guns = 1
  /** The shot that just left came from the second gun. */
  second = false
  /** Sniper: never a second gun. Dual wielding doubles the damage instead, through `power`. */
  solo = false
  power = 1
  /** Extra spread from firing without the scope, degrees. */
  loose = 0
  /** Fanning has the gun: no ordinary shots, no reload, and the recoil keeps climbing. */
  busy = false
  /** Golden Bullet: one in every cylinder; with Silver Bullet never the last, and the one after it is silver. */
  private golden = false; private silver = false
  /** Special bullets, by how many rounds are left when their turn comes. With two guns, each has one in the same place. */
  private readonly chambers = new Map<number, Bullet>()
  /** What the last shot fired was. */
  bullet: Bullet = 'plain'
  private pressed = 0
  private held = false
  /** True while the fire button is held (after trigger() has read it this step). */
  get pulling(): boolean { return this.held }

  /** Burns fuel instead of loading rounds: it comes back by itself while you are not firing, like jet fuel, and never needs a reload. */
  tank = false
  /** Ran dry: needs a fresh press, so holding on does not splutter. */
  drained = false
  private idle = 9

  constructor(t: Tuning, private rng: Rng) { this.ammo = this.size(t) }
  size(t: Tuning): number { return Math.round(t.magazine * this.bulk) * this.guns }

  /** Turns the held trigger into "wants to fire". A press slightly too early still counts. */
  trigger(held: boolean, dt: number): boolean {
    this.pressed = held && !this.held ? PRESS_BUFFER : Math.max(0, this.pressed - dt)
    this.held = held
    return this.semi && this.guns === 1 ? this.pressed > 0 : held
  }
  /** Takes up a second gun, both fully loaded, or puts it away. */
  hands(guns: 1 | 2, t: Tuning): void {
    this.guns = this.solo ? 1 : guns; this.second = false; this.power = this.solo ? guns : 1
    if (guns === 2) { this.reloading = 0; this.ammo = this.size(t) } else this.ammo = Math.min(this.ammo, this.size(t))
    this.deal(Math.ceil(this.ammo / this.guns))
  }

  /** Takes up to `n` rounds at once if the gun is ready, and makes the next shot wait. Returns how many it got. */
  take(n: number, gap: number, _t: Tuning): number {
    if (this.busy || this.reloading > 0 || this.cooldown > 1e-9 || this.ammo <= 0) return 0
    const got = Math.min(n, this.ammo)
    this.ammo -= got; this.cooldown = gap / this.fury; this.taken = true
    return got
  }
  /** Whether take() would get a round right now. */
  get ready(): boolean { return !this.busy && this.reloading <= 0 && this.cooldown <= 1e-9 && this.ammo > 0 }
  /** Decides instead of the fire button, when not null. */
  override: boolean | null = null
  /** Another weapon is in your hands: no shots, and a reload waits until this one is back. */
  stowed = false
  /** A melee hit takes the hands off the weapon for a moment. */
  melee = false
  /** The reload key is meant for the other gun. */
  spared = false
  /** The last shot came from take(): an empty magazine then waits out its gap before it reloads by itself. */
  private taken = false
  /** Reaver's second shotgun, with a magazine of its own. */
  twin: Weapon | null = null

  /** Turns the Golden Bullet and its silver on. The rounds already loaded get theirs at once. */
  gild(golden: boolean, silver: boolean): void {
    if (golden === this.golden && silver === this.silver) return
    this.golden = golden; this.silver = silver
    this.deal(Math.ceil(this.ammo / this.guns))
  }
  /** Hides a golden bullet among the next shots of `each` rounds, never later than a basic cylinder would; a second gun gets it in the same place. */
  private deal(each: number): void {
    this.chambers.clear()
    if (!this.golden || each < 1) return
    const last = Math.min(this.silver ? 2 : 1, each), places = Math.min(each - last + 1, REVOLVER.goldWithin - (this.silver ? 1 : 0))
    const left = each - Math.floor(this.rng.next() * places)
    for (let gun = 0; gun < this.guns; gun++) this.chambers.set(this.guns * (left - 1) + 1 + gun, 'gold')
  }
  /** The next bullet, as far as the player may know: silver is announced, gold is a secret. */
  get known(): Bullet { return this.chambers.get(this.ammo) === 'silver' ? 'silver' : 'plain' }
  /** Takes the next round, from whichever gun's turn it is. */
  spend(endless = false): void {
    this.bullet = this.chambers.get(this.ammo) ?? 'plain'
    if (this.bullet === 'gold' && this.silver && this.ammo > this.guns) this.chambers.set(this.ammo - this.guns, 'silver')
    if (!endless) this.ammo = Math.max(0, this.ammo - this.cost)
    this.second = this.guns === 2 && !this.second
  }
  /** Progress of the reload, 0 to 1; 0 when not reloading. */
  get reloaded(): number { return this.reloading > 0 ? 1 - this.reloading / this.reloadFull : 0 }

  /** Returns true if a shot leaves the gun on this step. */
  step(fire: boolean, reload: boolean, t: Tuning, dt: number, events: EventQueue, endless: boolean): boolean {
    this.prevPunchPitch = this.punchPitch; this.prevPunchYaw = this.punchYaw
    const recover = Math.exp(-t.recoilRecovery * dt)
    if (this.busy) fire = reload = false
    else { this.punchPitch *= recover; this.punchYaw *= recover }
    this.bloom *= Math.exp(-t.spreadRecovery * dt)
    // A burst always finishes, even if you let go
    const firing = fire || this.left > 0
    // Carry the remainder while firing, so the average fire rate is exact at any step rate
    this.cooldown = Math.max(firing ? -dt : 0, this.cooldown - dt)

    if (this.tank) return this.burn(fire && !this.stowed, t, dt, events, endless)
    if (this.stowed) { this.wasFiring = false; return false }

    if (this.reloading > 0) {
      this.reloading -= dt
      const done = this.reloaded
      if (this.timed && reload && done >= UTILITY.reloadFrom && done <= UTILITY.reloadTo) this.reloading = 0
      if (this.reloading <= 0) { this.reloading = 0; this.ammo = this.size(t); this.deal(t.magazine); events.push('reloaded') }
    } else if ((reload && this.ammo < this.size(t)) || (this.ammo <= 0 && !fire && !this.busy && !(this.taken && this.cooldown > 0))) {
      this.left = 0
      this.startReload(t, events)
    }

    let shot = false
    if (firing && this.reloading <= 0 && this.cooldown <= 1e-9) {
      if (this.ammo > 0) {
        shot = true
        this.pressed = 0
        this.taken = false
        this.spend(endless)
        const every = 1 / (t.fireRate * this.rate * this.fury * this.guns)
        if (this.burst) {
          if (this.left <= 0) this.left = this.burst
          this.left = Math.min(this.left - 1, this.ammo)
          this.lastOfBurst = this.left <= 0
          this.cooldown += this.left > 0 ? RIFLE.burstGap : every * this.burst - RIFLE.burstGap * (this.burst - 1)
        } else this.cooldown += every
      } else {
        if (!this.wasFiring) events.push('dry')
        this.startReload(t, events)
      }
    }
    this.wasFiring = fire
    return shot
  }

  private burn(fire: boolean, t: Tuning, dt: number, events: EventQueue, endless: boolean): boolean {
    const size = this.size(t)
    if (!fire) this.drained = false
    this.idle = fire && !this.drained ? 0 : this.idle + dt
    this.ammo = Math.min(size, this.idle > REFILL_AFTER ? this.ammo + (size * dt) / (t.reloadTime * this.haste || 0.01) : this.ammo)
    if (!fire || this.drained || this.cooldown > 1e-9) return false
    if (this.ammo <= 0) { this.drained = true; events.push('dry'); return false }
    if (!endless) this.ammo = Math.max(0, this.ammo - this.cost)
    this.cooldown += 1 / (t.fireRate * this.rate * this.fury)
    return true
  }

  /** Loads everything at once, whatever it was doing. Each fresh cylinder hides a new Golden Bullet. */
  refill(t: Tuning, events: EventQueue): void {
    if (this.reloading > 0 || this.ammo < this.size(t)) events.push('reloaded')
    this.reloading = 0; this.ammo = this.size(t); this.deal(t.magazine)
  }

  /** Loads a few rounds, also in the middle of a reload. */
  feed(n: number, t: Tuning): void { this.ammo = Math.min(this.size(t), this.ammo + n); if (this.ammo >= this.size(t)) this.reloading = 0 }

  private startReload(t: Tuning, events: EventQueue): void {
    this.reloading = this.reloadFull = t.reloadTime * this.haste
    events.push('reload', 0, 0, 0, 0, 0, 0, this.reloading)
  }

  spreadDegrees(t: Tuning): number { return t.spread + this.bloom + this.loose }

  /** Called after the shot has been traced, so the first bullet goes exactly where you aimed. */
  kick(t: Tuning): void {
    this.bloom = Math.min(t.spreadMax, this.bloom + t.spreadPerShot / this.fury)
    this.punchPitch += t.recoilUp / this.fury * RAD * this.rng.range(0.8, 1.2)
    this.punchYaw += t.recoilSide / this.fury * RAD * this.rng.range(-1, 1)
  }
}
