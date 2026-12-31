import type { TuningKey } from './tuning'

export type Category = 'weapon' | 'special' | 'movement' | 'utility' | 'stats'
export const CATEGORIES: Record<Category, string> = { weapon: 'Weapon', special: 'Special', movement: 'Movement skill', utility: 'Utility', stats: 'Stats' }

/**
 * `up` and `down` are fractions of the base value. How they apply:
 * more: the number grows. faster: the time shrinks as speed grows. shorter: the cooldown shrinks directly.
 */
export interface Stat { label: string; keys: TuningKey[]; how: 'more' | 'faster' | 'shorter'; up: number; down: number; whole?: boolean; least?: number }
export const STATS = {
  damage: { label: 'weapon damage', keys: ['damage'], how: 'more', up: 0.05, down: 0.03 },
  weakPoint: { label: 'weak point damage', keys: ['weakPointMultiplier'], how: 'more', up: 0.09, down: 0.06 },
  fireRate: { label: 'fire rate', keys: ['fireRate'], how: 'more', up: 0.05, down: 0.03 },
  magazine: { label: 'magazine size', keys: ['magazine'], how: 'more', up: 0.09, down: 0.06, whole: true },
  reload: { label: 'reload speed', keys: ['reloadTime'], how: 'faster', up: 0.09, down: 0.06 },
  health: { label: 'max health', keys: ['health'], how: 'more', up: 0.06, down: 0.04, whole: true, least: -0.5 },
  heal: { label: 'health per kill', keys: ['healPerKill'], how: 'more', up: 0.12, down: 0.08 },
  runSpeed: { label: 'run speed', keys: ['runSpeed'], how: 'more', up: 0.03, down: 0.02 },
  movementCooldown: { label: 'movement cooldown', keys: ['dashJumpCooldown', 'jetCooldown', 'jetRefill', 'droneRebuild'], how: 'shorter', up: 0.06, down: 0.04 },
  specialCooldown: { label: 'special cooldown', keys: ['grenadeCooldown', 'dualCooldown', 'reapCooldown', 'turretCooldown'], how: 'shorter', up: 0.06, down: 0.04 },
  melee: { label: 'melee damage and reach', keys: ['meleeDamage', 'meleeReach'], how: 'more', up: 0.12, down: 0.08 },
  // Only from finished trees, never traded
  blastDamage: { label: 'grenade damage', keys: ['grenadeDamage'], how: 'more', up: 0.08, down: 0 },
  blastRadius: { label: 'grenade blast radius', keys: ['grenadeRadius'], how: 'more', up: 0.06, down: 0 },
  dashTime: { label: 'movement duration', keys: ['dashTime', 'dashJumpTime', 'farTime', 'jetFuel'], how: 'more', up: 0.08, down: 0 },
  dualTime: { label: 'dual wielding time', keys: ['dualTime'], how: 'more', up: 0.08, down: 0 },
  reapTime: { label: 'Reap time', keys: ['reapTime'], how: 'more', up: 0.08, down: 0 },
  blinkDistance: { label: 'Blink distance', keys: ['blinkDistance'], how: 'more', up: 0.08, down: 0 },
  flameReach: { label: 'flame reach', keys: ['flameReach'], how: 'more', up: 0.06, down: 0 },
  turretDamage: { label: 'turret damage', keys: ['turretDamage'], how: 'more', up: 0.08, down: 0 },
  turretHealth: { label: 'turret health', keys: ['turretHealth'], how: 'more', up: 0.12, down: 0, whole: true },
  droneDamage: { label: 'drone damage', keys: ['droneDamage'], how: 'more', up: 0.08, down: 0 },
  droneHealth: { label: 'drone health', keys: ['droneHealth'], how: 'more', up: 0.12, down: 0, whole: true },
} satisfies Record<string, Stat>
export type StatId = keyof typeof STATS
export const statOf = (id: StatId): Stat => STATS[id]
export const isStat = (id: string): id is StatId => Object.hasOwn(STATS, id)
/** No stat falls below this much of its base, and no cooldown shrinks further than this. */
export const LEAST = -0.4, SHORTEST = 0.6

/** What the Stats category trades: every stat that can go both ways. */
export const TRADED = (Object.keys(STATS) as StatId[]).filter((id) => STATS[id].down > 0)
/** Shared by all classes. No levels: each is owned once. */
export const UTILITIES = {
  doubleJump: { title: 'Double Jump', text: 'Jump a second time in the air.' },
  knockback: { title: 'Knockback', text: 'Melee throws back every small machine in front of you.' },
  finisher: { title: 'Finisher', text: 'Melee destroys machines at low health and heals three times as much. They pulse white when ready.' },
  revive: { title: 'Revive', text: 'Once per run, survive death with 1 health and 3 seconds of invulnerability.' },
  momentum: { title: 'Momentum', text: 'Kills shorten your movement cooldown. Bigger machines shorten it more.' },
  overhealth: { title: 'Overhealth', text: 'Your movement skill grants 15 extra health for 4 seconds.' },
  shield: { title: 'Shield', text: 'A 25-point shield that recharges after 5 seconds without being hit.' },
  timedReload: { title: 'Timed Reload', text: 'Press {reload} again inside the marked zone to finish a reload at once. A miss costs nothing.' },
  block: { title: 'Block', text: 'Melee sends shots back and stops mortar blasts. Recharges in 4 seconds after a block.' },
} as const
export type UtilityId = keyof typeof UTILITIES
export const isUtility = (id: string): id is UtilityId => Object.hasOwn(UTILITIES, id)
export const UTILITY = {
  finisherAt: 0.3, finisherHeal: 3, reviveTime: 3, momentumPerPoint: 0.3, overhealth: 15, overhealthTime: 4,
  shield: 25, shieldDelay: 5, shieldRate: 12, reloadFrom: 0.45, reloadTo: 0.68, blockTime: 0.3, blockCooldown: 4, blockReach: 2.8,
  shoveSpeed: 17, shoveTime: 0.3, shoveReach: 1.4,
}

/** Three variants per tree, each with three branches. A run follows one path. */
export interface TreeNode { id: string; title: string; text: string; next?: TreeNode[] }
export const TREES: Record<'weapon' | 'special' | 'movement', TreeNode[]> = {
  weapon: [
    { id: 'railgun', title: 'Railgun', text: 'Rifle hits charge a railgun. {alt} fires it from 20% charge; more charge, more damage and a wider shot.', next: [
      { id: 'railFork', title: 'Fork', text: 'The railgun shot splits towards up to 3 machines behind the one it hits.' },
      { id: 'railPierce', title: 'Pierce', text: 'The railgun shot goes through every machine in its path.' },
      { id: 'railBounce', title: 'Bounce', text: 'The railgun shot bounces once, off machines and walls, towards another machine.' },
    ] },
    { id: 'burst', title: 'Burst', text: 'Fires three harder-hitting shots at a time. More damage from every magazine.', next: [
      { id: 'burstArea', title: 'Area Damage', text: 'Every shot hits all machines near it. Fires slower and cannot hit weak points.' },
      { id: 'burstLauncher', title: 'Grenade Launcher', text: 'Fires small grenades that explode on contact. Each uses 3 rounds.' },
      { id: 'burstThird', title: 'Explosive Third', text: 'The last shot of every burst explodes.' },
    ] },
    { id: 'lockOn', title: 'Lock-on', text: '{alt}: for 3 seconds, shots cannot miss machines in front of you.', next: [
      { id: 'lockHead', title: 'Headshots', text: 'Locked shots hit the weak point when you aim close to it.' },
      { id: 'lockWalls', title: 'Through Walls', text: 'Locks on behind walls too. Shots go through them for half damage.' },
      { id: 'lockVolley', title: 'Missile Volley', text: 'Instead of locking on, hold and sweep over machines to set up to 6 marks. Release to fire a homing missile at each. Big machines take several.' },
    ] },
  ],
  special: [
    { id: 'sticky', title: 'Sticky', text: 'Sticks to what it hits. The blast halves movement for 4 seconds.', next: [
      { id: 'frost', title: 'Frost', text: 'Also slows attacks, so their warnings last longer.' },
      { id: 'acid', title: 'Acid', text: 'Leaves acid on the floor that damages and slows for 5 seconds.' },
      { id: 'spread', title: 'Spread', text: 'Slowed machines that are destroyed slow the ones around them.' },
    ] },
    { id: 'cluster', title: 'Cluster', text: 'Splinters into 5 smaller grenades.', next: [
      { id: 'clusterBoost', title: 'Boost', text: 'Explodes on contact, and its blasts throw you without hurting you.' },
      { id: 'clusterCharge', title: 'Extra Charge', text: 'Holds two grenades.' },
      { id: 'clusterMore', title: 'More Clusters', text: 'Splinters into 9 smaller grenades.' },
    ] },
    { id: 'mark', title: 'Mark', text: 'Machines that survive the blast take 40% more damage for 5 seconds.', next: [
      { id: 'markWeak', title: 'Weak Points', text: 'Weak points of marked machines take another 40% more.' },
      { id: 'markLong', title: 'Longer Duration', text: 'Marks last 9 seconds, and weak point hits start them over.' },
      { id: 'markGhost', title: 'Afterimage', text: 'Marked machines attack a ghost of where you were 1 second ago.' },
    ] },
  ],
  movement: [
    { id: 'dashJump', title: 'Dash Jump', text: 'A longer dash that {jump} cancels into a high leap at full speed.', next: [
      { id: 'leapCharge', title: 'Second Charge', text: 'Holds two dashes.' },
      { id: 'leapAir', title: 'Air Dash', text: 'Dash once more in the air, on top of the speed you already have.' },
      { id: 'leapJump', title: 'Jump After Dash', text: 'Jump once more after the leap.' },
    ] },
    { id: 'farDash', title: 'Farther Dash', text: 'A much faster, longer dash that runs up walls and over the top.', next: [
      { id: 'farSteer', title: 'Steered Dash', text: 'Change direction while dashing.' },
      { id: 'farReturn', title: 'Backwards Dash', text: 'Press again within 2 seconds to go back to where the dash started.' },
      { id: 'farCharge', title: 'Second Charge', text: 'Holds two dashes.' },
    ] },
    { id: 'jetPack', title: 'Jet Pack', text: 'Hold {movement} to fly. Fuel refills on the ground.', next: [
      { id: 'jetBurst', title: 'Burst Start', text: 'Starting the jet pack launches you up and forward.' },
      { id: 'jetTimed', title: 'No Fuel', text: 'One press gives 3 seconds of free flight, then a cooldown.' },
      { id: 'jetHover', title: 'Hover', text: 'Slower, but stays up more than twice as long.' },
    ] },
  ],
}
/** Deadeye's trees. */
export const DEADEYE_TREES: typeof TREES = {
  weapon: [
    { id: 'sniper', title: 'Sniper', text: 'Hold {alt} to look through a scope. Much more damage per shot at any distance, but slower, and inaccurate without the scope.', next: [
      { id: 'sniperCharge', title: 'Charged Shot', text: 'Damage grows while you stay zoomed in, up to 2.5 times. Every shot starts it over.' },
      { id: 'sniperQuick', title: 'Quick Scope', text: 'Zooms in much faster, and reloads much faster after a zoomed shot.' },
      { id: 'sniperHip', title: 'Combat Rifle', text: 'Shots without the scope become far more accurate.' },
    ] },
    { id: 'fanning', title: 'Fanning', text: '{alt}: fires every bullet left in a quick burst. Each one kicks your aim in a random direction.', next: [
      { id: 'fanSteady', title: 'Steady Hand', text: 'No random kicks: the gun climbs straight up instead. Pull down to hold it on target.' },
      { id: 'fanRicochet', title: 'Ricochet', text: 'Fanned bullets bounce once, off machines and walls, towards another machine.' },
      { id: 'fanTight', title: 'Tight Cone', text: 'The random kicks are far smaller, but fanned bullets cannot hit weak points.' },
    ] },
    { id: 'golden', title: 'Golden Bullet', text: 'One bullet in every cylinder does 3.5 times the damage. You do not know which.', next: [
      { id: 'goldSilver', title: 'Silver Bullet', text: 'The bullet after the golden one turns silver, for 2.5 times the damage. The golden one is never the last.' },
      { id: 'goldWeak', title: 'Golden Weak Point', text: 'The golden bullet does twice as much again to weak points.' },
      { id: 'goldChain', title: 'Chain', text: 'The golden bullet jumps on to another machine near the one it hits.' },
    ] },
  ],
  special: [
    { id: 'ads', title: 'Aim Down Sights', text: 'While dual wielding, {alt} aims down both sights: a closer view, and far less damage lost over distance. Fanning moves to {special}.', next: [
      { id: 'adsPierce', title: 'Pierce', text: 'Aimed shots go through every machine in their path.' },
      { id: 'adsCrit', title: 'Critical Hits', text: 'While dual wielding, 30% of your bullets do double damage, aimed or not.' },
      { id: 'adsBlast', title: 'Volatile', text: 'Machines destroyed while you aim explode. The more health they had, the bigger the damage.' },
    ] },
    { id: 'executioner', title: 'Executioner', text: 'While dual wielding, bullets do 50% more damage to machines below half health.', next: [
      { id: 'execFinish', title: 'Execute', text: 'Bullets destroy anything they leave below 20% health. Bosses below 6%.' },
      { id: 'execRage', title: 'Killing Spree', text: 'Every kill adds 20% damage, up to double, until you reload.' },
      { id: 'execHaste', title: 'Frenzy', text: 'Hitting the same machine again makes you fire faster, and kills even more so. Up to twice as fast.' },
    ] },
    { id: 'adaptive', title: 'Adaptive Bullets', text: 'While dual wielding, every bullet burns, slows, or shocks. Shocked machines take 25% more damage.', next: [
      { id: 'adaptFire', title: 'Wildfire', text: 'More bullets burn, and a burning machine that is destroyed sets the ones around it on fire.' },
      { id: 'adaptFrost', title: 'Deep Freeze', text: 'More bullets slow, and every one that hits slows the machine further.' },
      { id: 'adaptShock', title: 'Overload', text: 'More bullets shock, and hits on shocked machines may explode.' },
    ] },
  ],
  movement: [
    { id: 'rollTwo', title: 'Double Roll', text: 'Holds two rolls.', next: [
      { id: 'rollThree', title: 'Triple Roll', text: 'Holds three rolls.' },
      { id: 'rollClimb', title: 'Climbing Roll', text: 'Rolling into a wall carries you up it, and over the top of anything up to 3 metres high.' },
      { id: 'rollFlash', title: 'Flash Roll', text: 'Rolling sets off a flash that stuns machines near you and breaks off attacks they are preparing.' },
    ] },
    { id: 'rollSafe', title: 'Protected', text: 'Nothing can hurt you while you roll.', next: [
      { id: 'rollShove', title: 'Combat Roll', text: 'Rolling throws back every small machine near you.' },
      { id: 'rollGuard', title: 'Afterguard', text: 'Take half damage for 1.5 seconds after a roll.' },
      { id: 'rollReload', title: 'Free Reload', text: 'Every roll reloads your weapon.' },
    ] },
    { id: 'slam', title: 'Slam', text: 'Roll in the air to slam into the ground and damage everything around you. Higher falls hit harder.', next: [
      { id: 'slamLaunch', title: 'Launch', text: 'The slam throws small machines up. They are helpless until they land.' },
      { id: 'slamSlow', title: 'Slow', text: 'The slam halves movement for 3 seconds.' },
      { id: 'slamRebound', title: 'Rebound', text: 'Press again within a second of a slam to jump back up to where it started.' },
    ] },
  ],
}
/** Deadeye's roll. Damage values are plain numbers, like the grenade's: weapon damage does not change them. */
export const ROLL = {
  // Climbing: higher than the platforms and terraces, lower than the walls of the room
  climbMost: 3.6, climbTime: 0.32,
  // A machine that was stunned cannot be stunned again for `flashRest`, so nothing can be held still for good
  flashReach: 6, flashSmall: 1.5, flashBig: 0.8, flashRest: 3,
  shoveReach: 2.4, guard: 0.5, guardTime: 1.5,
  slamSpeed: 32, slamRadius: 4, slamDamage: 60, slamPerMetre: 20, slamMost: 5,
  launchUp: 13, slow: 0.5, slowTime: 3, reboundTime: 1,
}
/** Damage values are multiples of the revolver's damage; spreads and angles are in degrees. */
export const REVOLVER = {
  sniperDamage: 2.4, sniperRate: 0.5, hipSpread: 4.5, combatSpread: 0.8, zoom: 2.5, zoomTime: 0.28, quickZoomTime: 0.1, quickReload: 0.55,
  chargeTime: 1.6, chargeDamage: 2.5,
  fanKick: 2.7, tightKick: 0.7, fanGap: 0.065, fanClimb: 1.5, ricochetReach: 25, ricochetDamage: 0.6,
  // The golden bullet is one of the first `goldWithin` shots, however big the cylinder; with Silver Bullet one fewer, so silver still fits in
  goldWithin: 6, gold: 3.5, silver: 2.5, goldWeak: 2, chainReach: 16, chainDamage: 0.75,
}
/** Damage values are multiples of the revolver's damage, unless they say otherwise. Everything only while dual wielding. */
export const DUAL = {
  // Aim Down Sights: `adsLoss` is the share of the fall-off that remains; the corpse's damage is a share of its full health
  adsTime: 0.13, adsZoom: 1.35, adsLoss: 0.25, critChance: 0.3, critDamage: 2, corpseDamage: 0.5, corpseRadius: 5,
  hurtDamage: 1.5, finish: 0.2, finishBoss: 0.06, rage: 0.2, rageMost: 5, hasteHit: 0.08, hasteKill: 0.25, hasteMost: 1,
  // Beyond the even third: this share of bullets is always the chosen element
  extraChance: 0.4,
  fireDamage: 0.6, fireTime: 3, spreadReach: 6,
  frost: 0.65, frostMore: 0.12, frostMost: 5, frostTime: 3,
  shockTime: 3, shockDamage: 1.25, arcChance: 0.3, arcDamage: 0.8, arcRadius: 4,
}
/** Damage values are multiples of the rifle's damage, so weapon damage upgrades keep counting. */
export const RIFLE = {
  // `railWidth` is how far from its centre line a fully charged railgun shot still hits, in metres; less charge, less width
  railHits: 20, railDamage: 10, railLeast: 0.2, railWidth: 0.5, forks: 3, forkReach: 16, forkDamage: 0.6, bounceReach: 30,
  burstDamage: 1.3, burstRate: 0.95, burstGap: 0.045, areaRate: 0.7, areaRadius: 2.2, thirdRadius: 2.4, thirdDamage: 2.5,
  launcherRate: 0.25, launcherCost: 3, launcherDamage: 4.2, launcherRadius: 2.6, launcherSpeed: 40, launcherDrop: 14,
  lockTime: 3, lockCooldown: 4, lockAngle: 22, lockReach: 50, headAngle: 4.5, wallDamage: 0.5,
  // Missile Volley: seconds between marks on different machines (`Next`) and on the same one (`Again`), speeds in m/s, turning in radians per second
  volleyMarks: 6, volleyDamage: 4, volleyCooldown: 6, volleyAngle: 5, volleyNext: 0.06, volleyAgain: 0.2, volleyStagger: 0.06,
  volleySpeed: 22, volleyPush: 45, volleyMost: 45, volleyTurn: 5, volleyLife: 4,
}
export const MOVES = {
  airDashTime: 0.35, airDashAdds: 7, airDashMost: 30, climbSpeed: 14, climbMost: 5.6, wallJump: 7, returnTime: 2, returnSpeed: 45,
  thrust: 60, jetGrip: 6, ceiling: 7, burstUp: 14, burstSide: 16, burstFuel: 0.12, burstGap: 0.7, timedFlight: 1.5,
  hoverFuel: 2.4, hoverSpeed: 0.6, hoverHeight: 3,
}
export const GRENADE = {
  stickFuse: 0.5, slowTime: 4, slow: 0.5, frostPace: 0.6, spreadReach: 6,
  acidRadius: 4, acidTime: 5, acidDamage: 40, acidTick: 0.25,
  minis: 5, moreMinis: 9, miniDamage: 0.4, miniRadius: 0.58, boost: 17, miniBoost: 3.5, boostCeiling: 7,
  markTime: 5, markLong: 9, markDamage: 1.4, markWeak: 1.4, ghostDelay: 1, ghostRing: 0.5,
}
