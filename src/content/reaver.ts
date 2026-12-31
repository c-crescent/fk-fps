import type { TreeNode } from './upgrades'

/** Reaver's trees. The design and the reasons behind the numbers are in UPGRADES.md. */
export const REAVER_TREES: Record<'weapon' | 'special' | 'movement', TreeNode[]> = {
  weapon: [
    { id: 'shield', title: 'Shield', text: 'Hold the right mouse button: a round shield stops everything from the front. You cannot shoot behind it. It can break, and comes back after a while.', next: [
      { id: 'shieldThrow', title: 'Throw', text: 'Left click behind the shield throws it. It bounces once, always into a machine nearby.' },
      { id: 'shieldVault', title: 'Vault', text: 'Left click behind the shield leaps forward. The landing hurts everything around you.' },
      { id: 'shieldFire', title: 'Enhanced', text: 'You can shoot with the shield raised.' },
    ] },
    { id: 'sword', title: 'Sword', text: 'A sword to switch to with 2; 1 is the shotgun. Slow, heavy cuts in a wide arc around you.', next: [
      { id: 'swordTwo', title: 'Two Swords', text: 'A sword in each hand. Both cut at once and much faster, but with a shorter reach.' },
      { id: 'swordDash', title: 'Dash Cut', text: 'Right mouse button with the sword out: dash far forward and cut every machine you pass through.' },
      { id: 'swordFeed', title: 'Reloading Cuts', text: 'Every machine you cut loads 3 shells into your shotgun.' },
    ] },
    { id: 'double', title: 'Double', text: 'A second shotgun in your left hand. Right mouse button fires it. Each reloads on its own, and takes longer.', next: [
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
    { id: 'nova', title: 'Burst', text: 'Blink ends in a burst that hurts every machine around you.', next: [
      { id: 'novaStun', title: 'Stun', text: 'The burst also stops machines for 1 second and breaks off attacks they are preparing.' },
      { id: 'novaLaunch', title: 'Launch', text: 'The burst also throws small machines into the air.' },
      { id: 'novaPower', title: 'Full Force', text: 'The burst does as much damage as a full shotgun blast, and grows with your weapon damage.' },
    ] },
    { id: 'tracer', title: 'Delayed', text: 'Blink sends a tracer to where you look, also upwards. Press again within 3 seconds to blink to it.', next: [
      { id: 'tracerDecoy', title: 'Illusion', text: 'Blinking to the tracer leaves an illusion behind. Many machines attack it instead of you.' },
      { id: 'tracerCharge', title: 'Stampede', text: 'No tracer and no Blink: you charge for 3 seconds where you look and knock small machines away.' },
      { id: 'tracerVanish', title: 'Vanish', text: 'After blinking to the tracer, no machine sees you for 2 seconds.' },
    ] },
    { id: 'spare', title: 'Extra Charge', text: 'Holds two Blinks.', next: [
      { id: 'spareParry', title: 'Parry', text: 'Blink charges your next attack: it sends shots in front of you back at the machines.' },
      { id: 'spareStun', title: 'Stunning Hit', text: 'Blink charges your next attack: every machine it hits stops for 1 second.' },
      { id: 'sparePull', title: 'Pull', text: 'Blink charges your next attack: every machine it hits is pulled towards you.' },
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
  // Sword: seconds to change weapons, degrees to each side that a cut covers, shells per machine cut
  draw: 0.25, sliceAngle: 100, feed: 3,
  // `rate` is cuts per shot of the shotgun, so fire rate upgrades count; `windup` the share of a cut's time before it lands
  one: { damage: 16, rate: 2 / 3, windup: 0.32, reach: 3.6 },
  two: { damage: 12, rate: 1.5, windup: 0.25, reach: 2.5 },
  dash: 12, dashTime: 0.26, dashDamage: 16, dashWait: 3.5,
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
  // Burst: damage of its own, or with Full Force in pellets
  nova: 60, novaPellets: 10, novaRadius: 4.5, stun: 1, launch: 8,
  // Delayed. Speeds are in Blink distances a second, so that number improves them too
  tracerTime: 3, tracerSpeed: 2.8, tracerCeiling: 7,
  decoyTime: 4, unseenTime: 2,
  chargeTime: 3, chargeSpeed: 3, chargeTurn: 200, knockReach: 1.9, knockSpeed: 18, knockAside: 7, knockTime: 0.35, knockGap: 0.5,
  // Extra Charge: how long after the attack shots still go back, and from how far
  parryTime: 0.25, parryReach: 5,
  pullStop: 2.5, pullSpeed: 22, pullMost: 0.6, pullBigStop: 5, pullBigSpeed: 9, pullBigMost: 0.35,
}
