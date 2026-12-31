/** The player's input for one simulation step. */
export interface Command {
  forward: number; right: number   // -1..1
  yaw: number; pitch: number       // radians
  jump: boolean; movement: boolean; reload: boolean; melee: boolean; special: boolean; alt: boolean  // pressed since the last step
  fire: boolean; movementHeld: boolean; altHeld: boolean  // held
  slot: 0 | 1 | 2                  // weapon asked for since the last step, or 0
  holdAim: boolean                 // setting: aim down sights only while the button is held
}
export const newCommand = (): Command =>
  ({ forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, movement: false, reload: false, melee: false, special: false, alt: false, fire: false, movementHeld: false, altHeld: false, slot: 0, holdAim: false })
