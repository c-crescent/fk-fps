import type { TreeNode } from './upgrades'

/** Reaver's trees. The design and the reasons behind the numbers are in UPGRADES.md. */
export const REAVER_TREES: Record<'weapon' | 'special' | 'movement', TreeNode[]> = {
  weapon: [
    { id: 'shield', title: 'Shield', text: 'Hold the right mouse button: a round shield stops everything from the front. You cannot shoot behind it. It can break, and comes back after a while.', next: [
      { id: 'shieldThrow', title: 'Throw', text: 'Left click behind the shield throws it. It bounces once, always into a machine nearby.' },
      { id: 'shieldVault', title: 'Vault', text: 'Left click behind the shield leaps forward. The landing hurts everything around you.' },
      { id: 'shieldFire', title: 'Enhanced', text: 'You can shoot with the shield raised.' },
    ] },
    { id: 'sword', title: 'Sword', text: 'Right mouse button: slices everything close in front of you with a sword in your left hand.', next: [
      { id: 'swordGuard', title: 'Guard', text: 'Hold the right mouse button after a slice to take half damage from the front.' },
      { id: 'swordTempo', title: 'Tempo', text: 'Shotgun hits speed up your sword, and sword hits speed up your shotgun. Up to 50%.' },
      { id: 'swordDash', title: 'Dash Cut', text: 'Left and right click together: dash forward and cut every machine you pass through.' },
    ] },
    { id: 'double', title: 'Double', text: 'A second shotgun in your left hand. Right mouse button fires it. Each has its own shells and takes longer to reload.', next: [
      { id: 'doubleLong', title: 'Long Shot', text: 'Left and right click together: both fire one tight blast that reaches much farther.' },
      { id: 'doubleToss', title: 'Throwaway', text: 'Instead of reloading, you throw the shotgun forward. It explodes, and you draw a new one.' },
      { id: 'doubleBack', title: 'Back Blast', text: 'Left and right click together: both fire behind you and launch you up and forward.' },
    ] },
  ],
  special: [
    { id: 'overfill', title: 'Overfill', text: 'While Reap lasts, healing beyond full health becomes up to 40 extra health. It fades 6 seconds after.', next: [
      { id: 'overPower', title: 'Power Surge', text: 'You do 25% more damage while you have extra health.' },
      { id: 'overBlast', title: 'Release', text: 'Press Q again to spend the extra health as a blast around you. More health, more damage.' },
      { id: 'overKeep', title: 'Lasting', text: 'The extra health stays until it is used up.' },
    ] },
    { id: 'ironHide', title: 'Iron Hide', text: 'Reap takes 75% off damage instead of half, and crowds no longer slow you down.', next: [
      { id: 'ironPay', title: 'Payback', text: 'When Reap ends, the damage it stopped bursts out around you, six times over.' },
      { id: 'ironRun', title: 'Unstoppable', text: 'During Reap you run 25% faster and shove small machines aside.' },
      { id: 'ironWind', title: 'Second Wind', text: 'Once per Reap, a hit that would destroy you leaves you at 1 health and ends it.' },
    ] },
    { id: 'harvest', title: 'Harvest', text: 'Every kill makes Reap last longer, up to 10 seconds. Bigger machines add more.', next: [
      { id: 'harvestRush', title: 'Bloodlust', text: 'Every kill during Reap makes you fire and reload 8% faster, up to 40%.' },
      { id: 'harvestDrain', title: 'Drain Field', text: 'During Reap, machines within 6 metres lose health, and part of it heals you.' },
      { id: 'harvestEarly', title: 'Early Harvest', text: 'Kills also shorten the wait for the next Reap.' },
    ] },
  ],
  movement: [
    { id: 'cut', title: 'Cut Through', text: 'Blinking through a machine does 60 damage to it.', next: [
      { id: 'cutChain', title: 'Chain Cut', text: 'A kill with Blink makes it ready again at once.' },
      { id: 'cutStagger', title: 'Stagger', text: 'Machines you blink through stop for 1 second and drop any attack they are preparing.' },
      { id: 'cutLoad', title: 'Quick Load', text: 'Every machine you blink through loads 2 shells.' },
    ] },
    { id: 'long', title: 'Long Blink', text: 'Blinks almost twice as far, to where you look, also up onto ledges.', next: [
      { id: 'longCharge', title: 'Second Charge', text: 'Holds two Blinks.' },
      { id: 'longClose', title: 'Close In', text: 'Aim at a machine within 16 metres to land right in front of it.' },
      { id: 'longGhost', title: 'Ghost Walk', text: 'Blinks through cover and walls up to 3 metres thick.' },
    ] },
    { id: 'rift', title: 'Rift', text: 'Leaves a rift where you were. It pulls small machines together and slows big ones.', next: [
      { id: 'riftBurst', title: 'Collapse', text: 'The rift explodes when it ends.' },
      { id: 'riftTwin', title: 'Twin Rift', text: 'A second rift opens where you land.' },
      { id: 'riftDeep', title: 'Deep Rift', text: 'The rift lasts 4 seconds and reaches farther.' },
    ] },
  ],
}

/** Damage values are multiples of one pellet's damage, unless they say otherwise. Metres, seconds, degrees. */
export const SHOTGUN = {
  // One pellet in the middle, three around it, six on the outside
  inner: 3, outer: 6, innerAt: 0.42,
}
/** What the left hand holds. Damage is in pellets, so weapon damage upgrades count. */
export const ARMS = {
  /** Two buttons pressed this close together count as one press of both. */
  together: 0.15, mute: 0.35,
  /** Degrees to each side that count as the front. */
  front: 70,
  // Shield: its health, how long it is gone once broken, and how it mends while lowered
  shield: 100, shieldGone: 8, mendAfter: 3, mend: 25,
  throwDamage: 6, throwSpeed: 32, throwReach: 26, bounceReach: 15, throwWait: 1.5,
  vaultSpeed: 14, vaultUp: 8.5, vaultDamage: 9, vaultRadius: 4.5, vaultWait: 4,
  slice: 4, sliceRate: 1.7, sliceReach: 3, sliceAngle: 55, guard: 0.5, guardAfter: 0.15,
  tempo: 0.1, tempoMost: 0.5, tempoTime: 3,
  dash: 7, dashTime: 0.16, dashDamage: 7, dashWait: 3.5,
  // Double: how much longer each reload takes, and how long a lone press waits for the other button
  reload: 1.5, chord: 0.05,
  longCone: 1.4, longLoss: 0.4,
  tossDamage: 12, tossRadius: 4.5, tossSpeed: 20, tossUp: 3, tossGravity: 14, tossTime: 1.4,
  backCone: 6, backUp: 9, backPush: 13, backMost: 17, backCeiling: 7,
}
export const REAP = {
  /** Most health per second that damage gives back. */
  healRate: 8,
  extra: 40, extraTime: 6, surge: 1.25, release: 5, releaseRadius: 6,
  hide: 0.75, payback: 6, paybackMost: 300, paybackRadius: 6, run: 1.25, windTime: 1,
  shoveReach: 1.7, shoveSpeed: 12, shoveTime: 0.25,
  perPoint: 0.4, most: 10, rush: 0.08, rushMost: 0.4, drain: 20, drainReach: 6, drainTick: 0.25, early: 0.5,
}
export const BLINK = {
  cut: 60, stagger: 1, shells: 2,
  long: 1.8, closeReach: 16, closeAngle: 5, closeStop: 2.5, wall: 3,
  riftTime: 1.5, riftReach: 5, riftPull: 9, riftSlow: 0.6, deepTime: 4, deepReach: 8, burst: 120, burstRadius: 4.5,
}
