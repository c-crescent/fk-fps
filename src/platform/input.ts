import type { Command } from '../sim/command'
import type { Action } from './keys'
import type { Settings } from './settings'

const COUNT_TO_RAD = (0.022 * Math.PI) / 180   // same scale as Counter-Strike and other Source games
const MAX_PITCH = (89 * Math.PI) / 180

/** One action on the upgrade screen. */
export interface CardInput { digit?: number; confirm?: boolean; step?: number; slide?: number }

export class Input {
  /** While set, clicks, number keys and the mouse go here instead of the game. */
  onCard: ((e: CardInput) => void) | null = null
  yaw = 0
  pitch = 0
  /** True when the browser gives raw mouse movement without system acceleration. */
  raw = false
  /** How much the view is enlarged. The mouse slows down with it, so aiming feels the same. */
  zoom = 1
  onLockChange: (locked: boolean) => void = () => {}
  /** Keys and mouse buttons that are down, by code. */
  private readonly held = new Set<string>()
  private tapped = false   // a click shorter than one frame still fires once
  private jump = false; private movement = false; private reload = false; private melee = false; private special = false; private alt = false; private slot: 0 | 1 | 2 = 0

  constructor(private element: HTMLElement, private settings: Settings) {
    document.addEventListener('pointerlockchange', () => { this.release(); this.onLockChange(this.locked) })
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return
      if (this.onCard) { this.onCard({ slide: e.movementX }); return }
      const k = settings.sensitivity * COUNT_TO_RAD / this.zoom
      this.yaw -= e.movementX * k
      this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - e.movementY * k))
    })
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return
      if (this.onCard) { if (e.button === 0) this.onCard({ confirm: true }); return }
      // The wheel would scroll, and the side buttons leave the page
      if (e.button !== 0) e.preventDefault()
      this.press(`Mouse${e.button}`)
    })
    document.addEventListener('mouseup', (e) => { if (this.locked && e.button > 2) e.preventDefault(); this.held.delete(`Mouse${e.button}`) })
    document.addEventListener('contextmenu', (e) => { if (this.locked) e.preventDefault() })
    window.addEventListener('blur', () => this.release())
    document.addEventListener('keydown', (e) => {
      if (!this.locked) return
      if (!e.metaKey && !e.ctrlKey) e.preventDefault()
      if (e.repeat) return
      if (this.onCard) {
        this.held.add(e.code)
        const digit = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code), pad = ['Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code)
        if (digit >= 0 || pad >= 0) this.onCard({ digit: Math.max(digit, pad) })
        else if (this.is('left', e.code) || e.code === 'ArrowLeft') this.onCard({ step: -1 })
        else if (this.is('right', e.code) || e.code === 'ArrowRight') this.onCard({ step: 1 })
        else if (this.is('jump', e.code) || e.code === 'Enter') this.onCard({ confirm: true })
        return
      }
      this.press(e.code)
    })
    document.addEventListener('keyup', (e) => { this.held.delete(e.code) })
  }

  get locked(): boolean { return document.pointerLockElement === this.element }

  /** Must be called from a click. Prefers raw mouse input and falls back where it is unsupported. */
  async lock(): Promise<boolean> {
    const ask = async (options?: { unadjustedMovement: boolean }) => {
      await (this.element.requestPointerLock as (o?: object) => Promise<void> | void).call(this.element, options)
    }
    try { await ask({ unadjustedMovement: true }); this.raw = true } catch {
      this.raw = false
      try { await ask() } catch { return false }
    }
    return true
  }
  unlock(): void { if (this.locked) document.exitPointerLock() }

  private release(): void { this.held.clear(); this.tapped = this.jump = this.movement = this.reload = this.melee = this.special = this.alt = false; this.slot = 0 }
  private is(action: Action, code: string): boolean { return this.settings.keys[action].includes(code) }
  /** Whether a key does something in a fight. */
  uses(code: string): boolean { return Object.values(this.settings.keys).some((codes) => codes.includes(code)) }
  private down(action: Action): boolean { for (const code of this.settings.keys[action]) if (this.held.has(code)) return true; return false }
  private press(code: string): void {
    this.held.add(code)
    if (this.is('fire', code)) this.tapped = true
    if (this.is('alt', code)) this.alt = true
    if (this.is('jump', code)) this.jump = true
    if (this.is('movement', code)) this.movement = true
    if (this.is('reload', code)) this.reload = true
    if (this.is('first', code)) this.slot = 1
    if (this.is('second', code)) this.slot = 2
    if (this.is('melee', code)) this.melee = true
    if (this.is('special', code)) this.special = true
  }

  /** Fills the command for the next simulation step and consumes one-off presses. */
  read(cmd: Command): void {
    cmd.forward = +this.down('forward') - +this.down('back')
    cmd.right = +this.down('right') - +this.down('left')
    cmd.yaw = this.yaw; cmd.pitch = this.pitch
    cmd.fire = this.down('fire') || this.tapped; this.tapped = false; cmd.jump = this.jump; cmd.movement = this.movement; cmd.reload = this.reload; cmd.melee = this.melee; cmd.special = this.special; cmd.alt = this.alt; cmd.altHeld = this.down('alt'); cmd.slot = this.slot; cmd.holdAim = this.settings.holdAim; cmd.movementHeld = this.down('movement')
    this.jump = this.movement = this.reload = this.melee = this.special = this.alt = false; this.slot = 0
  }
}
