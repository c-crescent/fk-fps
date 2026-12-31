import type { TreeNode } from './upgrades'

/** Tinker's trees. The design and the reasons behind the numbers are in UPGRADES.md. */
export const TINKER_TREES: Record<'weapon' | 'special' | 'movement', TreeNode[]> = {
  weapon: [
    { id: 'repair', title: 'Repair', text: 'A hammer to switch to with 2; 1 is the flamethrower. It hits machines hard and repairs your turret.', next: [
      { id: 'repairDrone', title: 'Field Service', text: 'The hammer also repairs drones near you, and brings destroyed ones back sooner.' },
      { id: 'repairBoost', title: 'Overclock', text: 'A turret you strike with the hammer does 60% more damage for 8 seconds.' },
      { id: 'repairSteal', title: 'Salvage', text: 'Hitting machines with the hammer repairs your turret, however far away it is.' },
    ] },
    { id: 'freeze', title: 'Freezethrower', text: 'Frost instead of fire: a little less damage, but it halves the speed of everything it touches.', next: [
      { id: 'freezeSolid', title: 'Deep Freeze', text: 'Machines you keep freezing stop completely for a moment.' },
      { id: 'freezeBrittle', title: 'Brittle', text: 'Machines you freeze take 50% more damage from your turret and drones for 3 seconds.' },
      { id: 'freezeIcicle', title: 'Icicles', text: 'Fires big icicles instead of frost. They fly far, slow what they hit, and can hit weak points.' },
    ] },
    { id: 'burn', title: 'Burn', text: 'Everything your flames touch keeps burning for 3 seconds.', next: [
      { id: 'burnSpread', title: 'Spreading Fire', text: 'Burning machines set the ones close to them on fire.' },
      { id: 'burnStream', title: 'Fire Stream', text: 'Hold the right mouse button for a narrow stream that reaches three times as far. Uses more fuel.' },
      { id: 'burnWeak', title: 'Focused Flame', text: 'Flames hurt a weak point when your crosshair is on it.' },
    ] },
  ],
  special: [
    { id: 'elemental', title: 'Elemental', text: 'The turret’s shots take turns: fire burns, frost slows, lightning jumps to a second machine.', next: [
      { id: 'elementFire', title: 'Fire', text: 'Only fire: every shot leaves a strong burn, and the turret looks for machines that are not burning yet.' },
      { id: 'elementFrost', title: 'Frost', text: 'Only frost: every shot halves movement, and the turret looks for machines that are not slowed yet.' },
      { id: 'elementShock', title: 'Lightning', text: 'Only lightning: every shot also hits up to 4 machines around its target.' },
    ] },
    { id: 'rifleTurret', title: 'Rifle', text: 'The turret fires slowly, but each shot does far more damage and reaches farther.', next: [
      { id: 'rifleSniper', title: 'Sniper', text: 'Very slow, very hard shots at any distance. Aims at the machine with the most health.' },
      { id: 'rifleShotgun', title: 'Shotgun', text: 'Heavy blasts that hit everything in a cone, but only up close.' },
      { id: 'rifleSticky', title: 'Sticky', text: 'The turret sticks to any surface, walls and roof beams too, and hits a little harder.' },
    ] },
    { id: 'cannon', title: 'Cannon', text: 'The turret fires slow shells that explode.', next: [
      { id: 'cannonMortar', title: 'Mortar', text: 'Lobs bigger shells over cover, at machines it cannot see.' },
      { id: 'cannonAcid', title: 'Acid', text: 'Shells leave acid on the floor that damages and slows for 4 seconds.' },
      { id: 'cannonHeat', title: 'Heat Missile', text: 'Fires missiles that follow their target and explode in a large blast.' },
    ] },
  ],
  movement: [
    { id: 'multi', title: 'Second Drone', text: 'One more drone.', next: [
      { id: 'multiShield', title: 'Shield Drone', text: 'The second drone gives you a shield and repairs it, 15 points every 6 seconds.' },
      { id: 'multiBomb', title: 'Dive Bomber', text: 'The second drone dives at a machine and explodes, then rebuilds itself in 4 seconds.' },
      { id: 'multiBuff', title: 'Booster', text: 'The second drone gives your own weapon 35% more damage for 5 seconds, every 10 seconds.' },
    ] },
    { id: 'cluster', title: 'Cluster Bombs', text: 'The drone also drops cluster bombs.', next: [
      { id: 'clusterKnock', title: 'Knockback', text: 'The bombs throw small machines away.' },
      { id: 'clusterSwarm', title: 'Chain Clusters', text: 'Every small bomb splits into three even smaller ones.' },
      { id: 'clusterGravity', title: 'Gravity Bomb', text: 'Drops a gravity bomb instead. It pulls machines together, then explodes.' },
    ] },
    { id: 'grounded', title: 'Grounded', text: 'The drone drives on the floor instead of flying. It is tougher and does much more damage.', next: [
      { id: 'groundCharge', title: 'Charge', text: 'Now and then it charges through machines and hurts everything in its way.' },
      { id: 'groundShock', title: 'Shock Wave', text: 'Now and then it releases a shock wave that hurts every machine around it.' },
      { id: 'groundNone', title: 'Second Turret', text: 'No drone at all. Instead, two turrets can stand at once.' },
    ] },
  ],
}

/** Damage values are multiples of one tick of flame, unless they say otherwise. Metres, seconds, degrees. */
export const FLAME = {
  cone: 11, width: 0.35, fuel: 2.5,                     // half the cone's angle, its radius at the nozzle, fuel per tick
  farLoss: 0.4,                                         // damage lost at the very end of its reach
  streamReach: 3, streamCone: 0.8, streamWidth: 0.5, streamFuel: 1.8, streamDamage: 1.2,      // reach, fuel and damage: times the flame's
  freezeDamage: 0.85, slow: 0.5, slowTime: 2,
  // Seconds of frost until a small or a big machine freezes solid, and for how long
  solidSmall: 0.8, solidBig: 2.2, frozenSmall: 1.8, frozenBig: 1,
  brittle: 1.5, brittleTime: 3,
  icicleRate: 0.25, icicleDamage: 4.5, icicleFuel: 3.2, icicleSpeed: 55, icicleSize: 0.18,
  burnTime: 3, burnDamage: 8,                           // of the whole fire, renewed by every touch
  catchReach: 3.5, catchEvery: 0.5,
}
export const HAMMER = {
  draw: 0.25, rate: 0.16, windup: 0.3, reach: 3.2, angle: 75, damage: 5,          // `rate` is swings per tick of flame, so fire rate counts
  repair: 45, dronesReach: 7, droneRepair: 30, droneSooner: 2.5, boost: 1.6, boostTime: 8, steal: 0.4,
}
/** Damage values are multiples of the turret's own damage. `rate` is shots per second. */
export const TURRET = {
  throwSpeed: 15, throwUp: 3, gravity: 20, build: 1.2, think: 12,
  plain: { rate: 4.5, damage: 1, range: 26 },
  // Elemental: the weak shots, then each element on its own
  weakFire: 1.5, weakSlow: 0.7, weakSlowTime: 1.5, arcReach: 5.5, arcDamage: 0.6, arcs: 4,
  fire: 5, fireTime: 3, frostSlow: 0.5, frostTime: 2.5, frostDamage: 1.25,
  rifle: { rate: 1.1, damage: 5.2, range: 36 },
  sniper: { rate: 0.55, damage: 12.5, range: 90 },
  shotgun: { rate: 1.1, damage: 9, range: 11 }, shotgunAngle: 20, shotgunFar: 0.5,
  sticky: 6,
  cannon: { rate: 0.6, damage: 7, range: 30 }, cannonRadius: 3, shellSpeed: 28,
  mortar: { rate: 0.45, damage: 10, range: 45 }, mortarNear: 4, mortarRadius: 4.2, mortarTime: 1.1,
  acidRadius: 3, acidTime: 4, acidDamage: 1.5, acidSlow: 0.7, acidTick: 0.25,     // damage per second
  heat: { rate: 0.5, damage: 10, range: 40 }, heatRadius: 4.5, heatSpeed: 20, heatTurn: 6,
}
/** Damage values are multiples of the drone's own damage. */
export const DRONE = {
  rate: 3, range: 18, height: 2.7, side: 2.3, ahead: 3, back: 0.8, speed: 15, far: 28,
  // Shift: how close to the crosshair a machine has to be, how long the order lasts, and how much faster it then fires
  pick: 12, order: 6, orderRate: 2, orderStop: 4, orderReach: 45,
  shieldEvery: 6, shieldGives: 15, shieldMost: 30,
  bombEvery: 5, bombSpeed: 24, bombDamage: 13, bombRadius: 4, bombBack: 4,
  buffEvery: 10, buffTime: 5, buff: 1.35,
  // Cluster bombs: the first blast, the small ones and Chain Clusters' smallest ones
  dropEvery: 4.5, dropTime: 0.7, drop: 5, dropRadius: 3, minis: 4, mini: 2.5, miniRadius: 1.9, micros: 3, micro: 1.4, microRadius: 1.4, miniTime: 0.45, spread: 2.6,
  knock: 13, knockTime: 0.28,
  wellRadius: 7, wellTime: 2.2, wellPull: 7, wellDamage: 8, wellBlast: 4,
  // Grounded
  ground: 1.9, groundHealth: 1.6, groundSpeed: 11, groundAhead: 5.5, chargeEvery: 6, chargeSpeed: 22, chargeReach: 12, chargeWide: 1.5, charge: 9, chargePush: 10,
  waveEvery: 5, wave: 7, waveRadius: 4.5,
}
