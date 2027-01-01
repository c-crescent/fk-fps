import type { Tuning } from '../content/tuning'
import { BOSS_ROOM, cycleOf, ROOMS, waveNumber, WAVES_PER_ROOM } from '../content/rooms'
import { DUAL, ROLL } from '../content/upgrades'
import { Revolver } from '../sim/revolver'
import { Blink } from '../sim/blink'
import { Flamethrower } from '../sim/flamethrower'
import { SwordArm } from '../sim/arms'
import { Shotgun } from '../sim/shotgun'
import type { World } from '../sim/world'
import type { Settings } from '../platform/settings'
import { $ } from './dom'
import { Reticle } from './reticle'
import { shieldOf } from './shield'

/** Only touches the page when a value really changed; page updates are a common cause of dropped frames. */
export class Hud {
  private readonly last = new Map<HTMLElement, string>()
  private readonly cross = [...$('cross').children] as HTMLElement[]
  private readonly mark = $('hitmark')
  private readonly reticle = new Reticle()
  private readonly dashFill = $('dash').querySelector('b')!
  private readonly specialName = $('special').querySelector('span')!
  private readonly dashName = $('dash').querySelector('span')!
  private readonly specialBox = $('special'); private readonly specialFill = this.specialBox.querySelector('b')!; private special = -1; private releasable = false
  private readonly altBox = $('alt'); private readonly altFill = this.altBox.querySelector('b')!; private alt = -1; private altShown: string | null = null
  private readonly el = { kills: $('kills'), accuracy: $('accuracy'), weak: $('weak'), rounds: $('rounds'), mag: $('magsize'), ammo: $('ammo') }
  private readonly box = { hud: $('hud'), health: $('health'), hp: $('hp'), bar: $('hpbar'), vignette: $('vignette'), banner: $('banner'), room: $('room'), wave: $('wave'), fade: $('fade'), deadTitle: $('dead-title'), left: $('left'), dead: $('dead'), deadText: $('dead-text'), deadStats: $('dead-stats'), deadBuild: $('dead-build'), goOn: $('go-on') }
  private readonly scopeBox = $('scope'); private scope = 0
  private readonly bossBox = $('boss'); private readonly bossName = this.bossBox.querySelector('span')!; private readonly bossFills = [...this.bossBox.querySelectorAll('b')]; private boss = -2; private boss2 = -2
  private readonly arrows = Array.from({ length: 10 }, () => ({ el: $('threats').appendChild(document.createElement('i')), x: 0, z: 0, life: 0 }))
  private nextArrow = 0
  private hp = -1; private red = 0; private redShown = -1; private bannerTime = 0; private bannerShown = -1; private healTime = 0
  private gap = -1; private markTime = 0; private markShown = 0; private dash = -1

  constructor(private settings: Settings) {}

  /** Short states of the upgrades you own, above the health bar. */
  private updatePerks(world: World): void {
    const { build, player: p } = world, chips: string[] = []
    if (world.safeFor > 0) chips.push(`Invulnerable ${Math.ceil(world.safeFor)}`)
    if (world.roll.guardFor > 0) chips.push(`Damage taken −${Math.round((1 - ROLL.guard) * 100)}%`)
    if (build.has('block')) chips.push(world.blockCooldown > 0 ? `Block in ${Math.ceil(world.blockCooldown)}` : 'Block ready')
    if (build.has('revive') && !world.revived) chips.push('Revive ready')
    if (world.drones?.boostFor) chips.push(`Damage +${Math.round((world.drones.power - 1) * 100)}%`)
    const { dual } = world
    if (dual?.kills) chips.push(`Damage +${Math.round(Math.min(dual.kills, DUAL.rageMost) * DUAL.rage * 100)}%`)
    if (dual && dual.fury > 0.005) chips.push(`Fire rate +${Math.round(dual.fury * 100)}%`)
    const { reap } = world
    if (reap?.active) chips.push(`Reap ${Math.ceil(reap.active)}`)
    if (reap && reap.power > 1) chips.push(`Damage +${Math.round((reap.power - 1) * 100)}%`)
    if (p.moves instanceof Blink && p.moves.edge) chips.push(`Next attack: ${p.moves.edge}`)
    if (p.lure.left > 0) chips.push(`${p.lure.all ? 'Unseen' : 'Illusion'} ${Math.ceil(p.lure.left)}`)
    // Bloodlust and Tempo together
    if (reap && world.weapon.fury > 1.005) chips.push(`Fire rate +${Math.round((world.weapon.fury - 1) * 100)}%`)
    const arm = world.rifle instanceof Shotgun ? world.rifle.arm : null
    if (arm?.trick) chips.push(arm.wait > 0 ? `${arm.trick} in ${Math.ceil(arm.wait)}` : `${arm.trick} ready`)
    const all = chips.join('|')
    if (all === this.perks) return
    this.perks = all
    $('perks').replaceChildren(...chips.map((c) => { const el = document.createElement('span'); el.textContent = c; return el }))
  }
  private perks = ''
  private readonly shieldBar = $('shield'); private readonly shieldText = $('shieldtext'); private readonly overText = $('over'); private readonly lifeBar = $('life'); private shieldShown = ''
  /** The blue bar right above your health, and extra health as a pale piece at the end of it. */
  private updateShield(world: World, t: Tuning): void {
    const s = shieldOf(world), over = Math.ceil(world.player.over), pct = (v: number) => `${Math.round(v * 200) / 2}%`
    const now = s ? `${pct(s.value / s.most)} ${pct(s.coming)}` : '', words = !s ? '' : s.back > 0 ? `${s.value > 0 ? `${Math.ceil(s.value)}, back` : 'Back'} in ${Math.ceil(s.back)}` : String(Math.ceil(s.value))
    this.text(this.shieldText, words); this.text(this.overText, over > 0 ? `+${over}` : '')
    const key = `${now}|${over}`
    if (key === this.shieldShown) return
    this.shieldShown = key
    this.shieldBar.hidden = !s; this.box.hud.classList.toggle('shielded', !!s)
    if (s) { this.shieldBar.style.setProperty('--full', pct(s.value / s.most)); this.shieldBar.style.setProperty('--coming', pct(Math.min(s.coming, 1 - s.value / s.most))); this.shieldBar.classList.toggle('off', s.back > 0) }
    this.lifeBar.style.setProperty('--over', pct(Math.min(0.5, over / t.health)))
  }
  private readonly slots = $('slots'); private held = 0

  private text(el: HTMLElement, v: string): void { if (this.last.get(el) !== v) { this.last.set(el, v); el.textContent = v } }

  hit(kind: 'hit' | 'weak' | 'kill'): void {
    if (kind !== 'kill' && this.markTime > 0.1 && this.mark.className === 'kill') return
    // One shotgun blast can hit several machines at once: the weak point shows
    if (kind === 'hit' && this.markTime >= 0.14 && this.mark.className === 'weak') return
    this.mark.className = kind; this.markTime = kind === 'kill' ? 0.28 : 0.14
  }

  /** Points at something you may not see: yellow for an attack being prepared, red for where you were hit from. */
  point(x: number, z: number, hit: boolean): void {
    const a = this.arrows[this.nextArrow++ % this.arrows.length]!
    a.x = x; a.z = z; a.life = hit ? 0.7 : 0.45; a.el.className = hit ? 'hit' : ''
  }
  hurt(): void { this.red = 0.55 }
  heal(): void { this.healTime = 0.25 }
  announce(text: string, seconds = 1.6): void { this.box.banner.textContent = text; this.bannerTime = seconds }
  /** Covers the cut to a new room. */
  arrive(room: number): void { this.fade = 1; this.announce(ROOMS[room - 1]!.name ? 'Boss' : `Room ${room}`, 2) }
  private fade = 0; private fadeShown = -1

  reset(): void {
    for (const a of this.arrows) { a.life = 0; a.el.style.opacity = '0' }
    this.fade = this.red = this.bannerTime = this.markTime = this.healTime = 0
  }

  private updateFight(world: World, t: Tuning, dt: number, yaw: number): void {
    const b = this.box, f = world.fight, p = world.player, won = world.wonFor >= 0, over = won || world.deadFor >= 0
    b.hud.classList.toggle('range', !f); if (!f && this.boss !== -1) { this.boss = -1; this.bossBox.hidden = true; b.hud.classList.remove('boss') } b.hud.classList.toggle('over', over)
    if (b.dead.hidden === over) {
      b.dead.hidden = !over
      b.goOn.hidden = !world.canGoOn; if (world.canGoOn) $('next-cycle').textContent = String(cycleOf(f!.wave) + 2)
      b.deadTitle.textContent = won ? 'Run complete' : 'Destroyed'
      if (over && f) {
        const { stats: n, build } = world, boss = ROOMS[world.room]!.name
        b.deadText.textContent = won ? `Cycle ${cycleOf(f.wave) + 1} complete, ${boss} destroyed` : boss ? `Beaten by the ${boss}` : `Room ${world.room + 1}, wave ${waveNumber(f.wave)}`
        const stats: [string, string][] = [['Time', `${Math.floor(f.seconds / 60)}:${String(Math.floor(f.seconds % 60)).padStart(2, '0')}`], ['Destroyed', String(n.kills)], ['By hand', String(n.melee)], ['Accuracy', n.shots ? `${Math.round((100 * n.hits) / n.shots)}%` : '–']]
        b.deadStats.replaceChildren(...stats.map(([k, v]) => {
          const box = document.createElement('div'); box.append(document.createElement('dt'), document.createElement('dd'))
          box.firstElementChild!.textContent = k; box.lastElementChild!.textContent = v
          return box
        }))
        b.deadBuild.textContent = build.picks ? `Your build: ${build.summary().join(', ')}` : ''
      }
    }
    if (!f) return
    this.updatePerks(world)
    b.hud.classList.toggle('boss', world.room >= BOSS_ROOM)
    const share = (b: { hp: number; maxHp: number } | undefined) => b && f.boss ? Math.max(0, Math.ceil((b.hp / b.maxHp) * 200) / 200) : -1, boss = share(f.bosses[0]), boss2 = share(f.bosses[1])
    if (boss !== this.boss) { this.boss = boss; this.bossBox.hidden = boss < 0; if (boss >= 0) this.text(this.bossName, ROOMS[world.room]!.name ?? ''); this.bossFills[0]!.style.transform = `scaleX(${Math.max(0, boss)})` }
    if (boss2 !== this.boss2) { this.boss2 = boss2; this.bossFills[1]!.parentElement!.hidden = boss2 < 0; this.bossBox.classList.toggle('two', boss2 >= 0); this.bossFills[1]!.style.transform = `scaleX(${Math.max(0, boss2)})` }
    if (f.boss) this.bossBox.classList.toggle('charged', f.boss.charged)
    this.fade = Math.max(0, this.fade - dt * 1.8)
    const fade = Math.round(this.fade * 30) / 30
    if (fade !== this.fadeShown) { this.fadeShown = fade; b.fade.style.opacity = String(fade) }
    this.text(b.room, String(world.room + 1)); this.text(b.wave, String(world.room >= BOSS_ROOM ? waveNumber(f.wave) : Math.max(waveNumber(f.wave), cycleOf(f.wave + 1) * BOSS_ROOM * WAVES_PER_ROOM + world.room * WAVES_PER_ROOM + 1))); this.text(b.left, String(f.remaining))
    const hp = Math.ceil(p.hp)
    if (hp !== this.hp) {
      this.hp = hp
      this.text(b.hp, String(hp)); b.bar.style.setProperty('--full', String(Math.min(1, p.hp / t.health)))
      b.health.classList.toggle('low', p.hp <= t.health * 0.3)
    }
    this.updateShield(world, t)
    this.healTime -= dt; b.health.classList.toggle('up', this.healTime > 0)
    this.red = Math.max(0, this.red - dt * 1.6)
    const red = Math.round(Math.max(this.red, p.hp <= t.health * 0.3 ? 0.35 : 0) * 25) / 25
    if (red !== this.redShown) { this.redShown = red; b.vignette.style.opacity = String(red) }
    this.bannerTime = Math.max(0, this.bannerTime - dt)
    const shown = Math.round(Math.min(1, this.bannerTime * 3) * 12) / 12
    if (shown !== this.bannerShown) { this.bannerShown = shown; b.banner.style.opacity = String(shown) }
    for (const a of this.arrows) {
      if (a.life <= 0) continue
      a.life -= dt
      const dx = a.x - p.x, dz = a.z - p.z
      const angle = Math.atan2(dx * Math.cos(yaw) - dz * Math.sin(yaw), -dx * Math.sin(yaw) - dz * Math.cos(yaw))
      // A warning in plain view needs no arrow
      const show = a.life > 0 && (a.el.className === 'hit' || Math.abs(angle) > 0.75)
      a.el.style.opacity = show ? String(Math.min(1, a.life * 5)) : '0'
      a.el.style.transform = `rotate(${angle}rad) translateY(-130px)`
    }
  }

  update(world: World, t: Tuning, dt: number, yaw: number): void {
    this.updateFight(world, t, dt, yaw)
    const { moves, lure } = world.player
    this.box.hud.classList.toggle('reaping', !!world.reap?.active && world.deadFor < 0)
    this.box.hud.classList.toggle('unseen', lure.left > 0 && lure.all && world.deadFor < 0)
    this.box.hud.classList.toggle('edged', moves instanceof Blink && !!moves.edge)
    const { stats: s, weapon: w, player: p } = world, e = this.el
    this.text(e.kills, String(s.kills)); this.text(e.weak, String(s.weakHits))
    this.text(e.accuracy, s.shots ? `${Math.round((100 * s.hits) / s.shots)}%` : '–')
    // The left gun's shells stand on the left
    const { twin } = w
    this.text(e.rounds, twin ? `${twin.ammo} | ${w.ammo}` : String(Math.ceil(w.ammo))); this.text(e.mag, `/ ${w.size(t)}`)
    e.ammo.classList.toggle('low', Math.min(w.ammo, twin?.ammo ?? 99) <= w.size(t) * 0.2)

    const pxPerDegree = window.innerHeight / (2 * Math.atan(Math.tan((this.settings.fov * Math.PI) / 360) * (9 / 16)) * (180 / Math.PI))
    const gap = 8 + Math.round((w.spreadDegrees(t) + (world.reap ? t.shotgunSpread : 0)) * pxPerDegree * (1 + (DUAL.adsZoom - 1) * (world.dual?.aim ?? 0)) * 2) / 2
    if (gap !== this.gap) {
      this.gap = gap
      this.cross[0]!.style.transform = `translateX(${-gap}px)`; this.cross[1]!.style.transform = `translateX(${gap}px)`
      this.cross[2]!.style.transform = `translateY(${-gap}px)`; this.cross[3]!.style.transform = `translateY(${gap}px)`
    }
    e.ammo.classList.toggle('silver', w.known === 'silver')

    const r = world.rifle instanceof Revolver ? world.rifle : null, scope = r && world.deadFor < 0 ? Math.round(r.scope * 20) / 20 : 0
    if (scope !== this.scope) {
      this.scope = scope; this.scopeBox.style.opacity = String(scope ** 2); $('cross').style.opacity = String(1 - scope)
    }
    $('cross').classList.toggle('reloading', this.reticle.update(world, t, dt, gap))
    this.markTime = Math.max(0, this.markTime - dt)
    const shown = Math.min(1, Math.round(this.markTime * 100) / 8)
    if (shown !== this.markShown) { this.markShown = shown; this.mark.style.opacity = String(shown) }

    // Drains while in use, then refills
    this.text(this.dashName, p.moves.label)
    const left = p.moves.ready(t)
    const dash = Math.round(left * 60) / 60
    if (dash !== this.dash) { this.dash = dash; this.dashFill.style.transform = `scaleX(${dash})` }
    const slot = world.third
    this.text(this.specialName, r?.fansOnQ ? 'Fanning' : slot.label)
    const special = Math.round(slot.ready(t) * 60) / 60
    const releasable = !!world.reap?.releasable
    if (special !== this.special || releasable !== this.releasable) { this.releasable = releasable; this.special = special; this.specialFill.style.transform = `scaleX(${special})`; this.specialBox.classList.toggle('waiting', special < 1 && !world.dual?.active && !world.reap?.active && !releasable && !world.turrets?.standing) }
    const alt = world.rifle.altName
    if (alt !== this.altShown) { this.altShown = alt; this.altBox.hidden = !alt; this.altBox.querySelector('span')!.textContent = alt ?? '' }
    if (alt) {
      // A shield's health is above yours, so here it is only ready or on its way back
      const full = alt === 'Shield' && world.rifle.altUsable ? 1 : Math.round(world.rifle.altReady * 60) / 60
      if (full !== this.alt) { this.alt = full; this.altFill.style.transform = `scaleX(${full})` }
      this.altBox.classList.toggle('waiting', !world.rifle.altUsable)
      this.altBox.classList.toggle('rail', alt === 'Railgun')
    }
    // The shotgun and the sword, and which one you hold
    const arm = world.rifle instanceof Shotgun ? world.rifle.arm : null, hammer = world.rifle instanceof Flamethrower ? world.rifle.hammer : null, held = arm instanceof SwordArm ? (arm.out ? 2 : 1) : hammer ? (hammer.out ? 2 : 1) : 0
    if (held !== this.held) { this.held = held; if (held) [...this.slots.children].forEach((el, i) => { el.lastChild!.textContent = ` ${(hammer ? ['Flamethrower', 'Hammer'] : ['Shotgun', 'Sword'])[i]}` }); this.slots.hidden = !held; [...this.slots.children].forEach((el, i) => el.classList.toggle('on', i + 1 === held)); e.ammo.classList.toggle('stowed', held === 2) }
  }
}
