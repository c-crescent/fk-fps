import type { TreeNode } from './upgrades'

/** Reaver's trees. The design and the reasons behind the numbers are in UPGRADES.md. */
export const REAVER_TREES: Record<'weapon' | 'special' | 'movement', TreeNode[]> = {
  weapon: [
    { id: 'both', title: 'Both Barrels', text: 'Right mouse button: fires two shells at once.', next: [
      { id: 'bothPoint', title: 'Point Blank', text: 'Pellets do 60% more damage within 5 metres. Fades out by 8.' },
      { id: 'bothKick', title: 'Kickback', text: 'The double shot throws you the opposite way. Aim at the floor to leap.' },
      { id: 'bothWave', title: 'Blast Wave', text: 'The double shot throws back small machines in front of you. They hurt what they crash into, and themselves.' },
    ] },
    { id: 'slug', title: 'Slug', text: 'Right mouse button: fires a single exact bullet that loses no damage over distance.', next: [
      { id: 'slugReturn', title: 'Return Shell', text: 'A slug that hits a weak point costs no shell.' },
      { id: 'slugHarpoon', title: 'Harpoon', text: 'The slug pulls small machines to you, and pulls you to big ones.' },
      { id: 'slugSplinter', title: 'Splinter', text: 'The slug bursts where it hits and strikes every other machine within 4 metres.' },
    ] },
    { id: 'drum', title: 'Drum', text: 'Three times the shells and more than twice the fire rate, for about half the damage per shot.', next: [
      { id: 'drumSpin', title: 'Spin-Up', text: 'Every shot makes you fire faster, up to 60%, until you let go or reload.' },
      { id: 'drumFeed', title: 'Drum Feed', text: 'A kill puts 3 shells back in the magazine, a big machine 8.' },
      { id: 'drumShred', title: 'Shred', text: 'Every shot that hits the same machine does 5% more to it, up to 50%. Ends after 2 seconds without a hit.' },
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
  bothGap: 0.9, pointBlank: 0.6, pointFrom: 5, pointTo: 8, kick: 12, kickCeiling: 7,
  waveReach: 8, waveAngle: 30, waveSpeed: 17, waveTime: 0.35, waveDamage: 4,
  slug: 130 / 15, slugReach: 60, harpoonReach: 25, harpoonStop: 3, harpoonSmall: 22, harpoonBig: 26, harpoonMost: 1.2, splinterReach: 4, splinter: 3,
  drumShells: 3, drumRate: 2.4, drumDamage: 0.55, drumReload: 1.25,
  spin: 0.08, spinMost: 0.6, feed: 3, feedBig: 8, shred: 0.05, shredMost: 10, shredTime: 2,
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
