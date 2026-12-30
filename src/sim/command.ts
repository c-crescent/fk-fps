/** The player's input for one simulation step. */
export interface Command {
  forward: number; right: number   // -1..1
  yaw: number; pitch: number       // radians
  jump: boolean; dash: boolean; reload: boolean; melee: boolean; special: boolean  // pressed since the last step
  fire: boolean                    // held
}
export const newCommand = (): Command =>
  ({ forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, dash: false, reload: false, melee: false, special: false, fire: false })
