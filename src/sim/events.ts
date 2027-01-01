export type EventType =
  | 'shot' | 'dry' | 'reload' | 'reloaded' | 'jump' | 'airjump' | 'land' | 'dash' | 'roll' | 'dual' | 'dualEnd'
  | 'melee' | 'meleeHit' | 'hurt' | 'heal' | 'death' | 'wave' | 'waveClear' | 'spawn' | 'windup' | 'lunge'
  | 'charge' | 'bolt' | 'boltWall' | 'whiz' | 'throw' | 'bounce' | 'explode' | 'specialReady' | 'leap' | 'raise' | 'stomp' | 'rev' | 'rush' | 'crash'
  | 'arm' | 'shock' | 'drumLit' | 'drumBlast' | 'steam' | 'vent' | 'saw' | 'sawCut' | 'fell' | 'room' | 'won' | 'stick' | 'spread' | 'return' | 'jetStart' | 'jet'
  | 'rail' | 'altReady' | 'lock' | 'lockEnd' | 'mark' | 'missile' | 'missileHit' | 'launch' | 'pop'
  | 'scope' | 'gold' | 'leg' | 'crit' | 'execute' | 'element'
  | 'blink' | 'nova' | 'tracer' | 'decoy' | 'vanish' | 'stampede' | 'knock' | 'edge' | 'reap' | 'reapEnd'
  | 'flash' | 'slam'
  | 'guard' | 'guardBreak' | 'guardUp' | 'shieldThrow' | 'shieldBounce' | 'shieldCatch' | 'swing' | 'slice' | 'dashCut' | 'draw' | 'feed' | 'toss'
  | 'block' | 'revive' | 'shieldUp' | 'shieldDown'
  | 'spin' | 'dive' | 'bomb' | 'track' | 'beam' | 'surge'
  | 'load' | 'lob' | 'whistle' | 'shellLand'
  | 'hiss' | 'plant' | 'trapOn' | 'zapped' | 'coil' | 'rear' | 'split'
  | 'fuse' | 'boom' | 'sight' | 'sightLock' | 'hum' | 'discharge'
  | 'torch' | 'scorch' | 'snipe' | 'snipeHot' | 'crack' | 'screech' | 'peck'
  | 'crouch' | 'bladeDash' | 'bladeRaise' | 'bladeCut' | 'bladeSpin' | 'bladeWave' | 'secondSword' | 'veil' | 'phase'
  | 'flame' | 'icicle' | 'frozen' | 'mend' | 'boost' | 'hammer' | 'hammerHit'
  | 'turretThrow' | 'turretBuild' | 'turretUp' | 'turretShot' | 'arc' | 'turretDown' | 'summonHurt'
  | 'droneShot' | 'droneDown' | 'droneUp' | 'order' | 'noOrder' | 'droneDive' | 'droneDrop' | 'droneCharge' | 'droneWave' | 'well' | 'giveShield' | 'giveDamage'
  | 'hitWall' | 'hitTarget' | 'kill' | 'respawn'

/** One reusable record. Meaning of the fields depends on the type. */
export interface SimEvent {
  type: EventType
  x: number; y: number; z: number
  nx: number; ny: number; nz: number
  value: number
  weak: boolean
}

/** Things that happened this frame, read by graphics, sound and HUD. Records are reused to avoid garbage. */
export class EventQueue {
  readonly items: SimEvent[] = []
  count = 0
  push(type: EventType, x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, value = 0, weak = false): void {
    let e = this.items[this.count]
    if (!e) this.items[this.count] = e = { type, x, y, z, nx, ny, nz, value, weak }
    else { e.type = type; e.x = x; e.y = y; e.z = z; e.nx = nx; e.ny = ny; e.nz = nz; e.value = value; e.weak = weak }
    this.count++
  }
  clear(): void { this.count = 0 }
}
