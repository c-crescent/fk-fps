import type { Command } from '../sim/command'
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
  private readonly held = new Set<string>()
  private fire = false
  private tapped = false   // a click shorter than one frame still fires once
  private jump = false; private movement = false; private reload = false; private melee = false; private special = false; private alt = false; private altHeld = false; private slot: 0 | 1 | 2 = 0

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
      if (e.button === 0) this.fire = this.tapped = true
      if (e.button === 1) { this.melee = true; e.preventDefault() }
      if (e.button === 2) this.alt = this.altHeld = true
    })
    document.addEventListener('mouseup', (e) => { if (e.button === 0) this.fire = false; if (e.button === 2) this.altHeld = false })
    document.addEventListener('contextmenu', (e) => { if (this.locked) e.preventDefault() })
    window.addEventListener('blur', () => this.release())
    document.addEventListener('keydown', (e) => {
      if (!this.locked) return
      if (!e.metaKey && !e.ctrlKey) e.preventDefault()
      if (e.repeat) return
      this.held.add(e.code)
      if (this.onCard) {
        const digit = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code), pad = ['Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code)
        if (digit >= 0 || pad >= 0) this.onCard({ digit: Math.max(digit, pad) })
        else if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.onCard({ step: -1 })
        else if (e.code === 'KeyD' || e.code === 'ArrowRight') this.onCard({ step: 1 })
        else if (e.code === 'Space' || e.code === 'Enter') this.onCard({ confirm: true })
        return
      }
      if (e.code === 'Space') this.jump = true
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.movement = true
      if (e.code === 'KeyR') this.reload = true
      if (e.code === 'Digit1' || e.code === 'Numpad1') this.slot = 1
      if (e.code === 'Digit2' || e.code === 'Numpad2') this.slot = 2
      if (e.code === 'KeyE' || e.code === 'KeyV') this.melee = true
      if (e.code === 'KeyQ' || e.code === 'KeyG') this.special = true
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

  private release(): void { this.held.clear(); this.tapped = this.fire = this.altHeld = this.jump = this.movement = this.reload = this.melee = this.special = this.alt = false; this.slot = 0 }
  private axis(plus: string, plus2: string, minus: string, minus2: string): number {
    const h = this.held
    return +(h.has(plus) || h.has(plus2)) - +(h.has(minus) || h.has(minus2))
  }

  /** Fills the command for the next simulation step and consumes one-off presses. */
  read(cmd: Command): void {
    cmd.forward = this.axis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown')
    cmd.right = this.axis('KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft')
    cmd.yaw = this.yaw; cmd.pitch = this.pitch
    cmd.fire = this.fire || this.tapped; this.tapped = false; cmd.jump = this.jump; cmd.movement = this.movement; cmd.reload = this.reload; cmd.melee = this.melee; cmd.special = this.special; cmd.alt = this.alt; cmd.altHeld = this.altHeld; cmd.slot = this.slot; cmd.holdAim = this.settings.holdAim; cmd.movementHeld = this.held.has('ShiftLeft') || this.held.has('ShiftRight')
    this.jump = this.movement = this.reload = this.melee = this.special = this.alt = false; this.slot = 0
  }
}
