# Design

**You fight through rooms of machines by reading their attacks and answering with movement.**
The feeling to aim for is flow. The part that must be excellent is the enemies.

Single player, desktop browser first, offline desktop package later. No mobile.

## Fixed rules
- Enemies can always be hurt. Weak points never open or close, and there is no bonus damage for timing.
- Every attack has a warning you can see and hear, and every kit can dodge it.
- Attacks take turns: a few small machines at once, one major attack from a big machine at a time.
- Every room and wave has at least one melee machine and one ranged machine that fires straight shots. They need not be the Scrapper and the Gunner, but this push and pull is the foundation that every other machine builds on.
- Every kill restores health, however you get it.
- Guns have magazines and reloads. Reserve ammo is infinite and there are no ammo pickups.
- Everyone has one normal jump and a quick melee attack. A double jump only comes from an upgrade.

## A run
1. Pick a kit.
2. Clear 3 rooms of 3 waves, choosing 1 of 3 upgrades after each wave. A room is one arena with its own layout; a wave is one fight, from the first spawn to the last kill.
3. Beat the boss, which wins the run and completes a cycle.
4. Stop, or carry on into the next cycle with the same build, until death.

Death unlocks new kits and upgrades for later runs, never permanent power.
Cycles get harder through more machines, tighter timing and nastier combinations, not extra enemy health.

### Cycles
A cycle is 9 waves (3 rooms of 3) and then a boss in its own arena.
- Every cycle has a different boss.
- Every cycle brings 3 new enemy types, one every third wave.
- Bosses from earlier cycles come back as normal enemies.

| Cycle | New enemies | Boss | Returning |
|---|---|---|---|
| 1 | Stomper, Ram, Mortar | Kestrel | None |
| 2 | 3 to design | To design | Kestrel |
| 3 | 3 to design | To design | Kestrel and boss 2 |

## Kits
Balanced by time to kill, magazine and reload, cooldown and duration.

| Kit | Weapon | Movement | Special |
|---|---|---|---|
| Vector | Rifle | Dash along the ground. The Dash Jump and other forms are upgrades | Grenade |
| Deadeye | Revolver | Dodge Roll | Brief dual wielding |
| Reaver | Shotgun | Short Blink | Damage resistance and life steal |

Upgrades improve a slot or swap it for a variant in the same family. A slot holds one variant at a time; improvements stack. Ideas are collected in [UPGRADES.md](UPGRADES.md).

## Machines
| Machine | Role | Job | Attack | Weak point |
|---|---|---|---|---|
| Scrapper | Melee | Buffer and pressure | Small wind-up, then a short melee lunge. Easy to kite | Head |
| Gunner | Ranged | Towers over the crowd; makes you strafe | Winds up, then fires a fast but dodgeable projectile | Head |
| Stomper | Heavy | Makes you jump | Rears up on its hind legs, then slams down and sends a ring along the floor that a normal jump clears | Core on the front |
| Ram | Heavy | Makes you sidestep | Marks a lane on the floor, locks its heading, then charges straight down it. Crashes into walls | Engine on the back |
| Mortar | Heavy | Makes you relocate | Lobs three shells over cover onto marked circles, aiming further ahead of you each time. Cannot fire up close, so it backs away | The cannon on top, always aimed at the sky |

### Threat points
Every fight is sized in points, never by counting machines: Scrapper 1, Gunner 2, Mortar 5, Ram 6, Stomper 6.
- Difficulty ramps: steps get bigger as a run goes on, because upgrades add up unevenly. Steep steps come only now and then (every third wave), and every new machine arrives on one.
- A new machine debuts alone, then comes as a pair in the next wave and stays the focus until another arrives.
- Big machines take at most 60% of the points, so melee and ranged pressure never thins out.
- A wave arrives in groups. The next group comes when half of the last one is destroyed, or after 12 seconds, so there is no dead air during a wave. The break belongs between waves only.
- Rooms in stage 3 use the same points.
- Each room lets one more machine of each kind attack at once: Scrappers 3, 4, 5 and Gunners 2, 3, 4. Attacks also start closer together by the same factor, or the extra turns would go unused.

## Bosses
### Kestrel (cycle 1, not built)
A gunship, and the first enemy that flies.
- **Guns**: every so often it fires a rapid burst, like an upgraded Gunner.
- **Cluster bomb**: now and then it drops one onto marked circles, like the Mortar's.
- **Supercharged**: at 30% health it adds lasers to its guns. Only in the boss fight, never as a normal enemy.
- **Arena**: has pillars the player can hide behind.
- **Weak point**: at the back, so the Kestrel has to stop turning towards the player at some point.

Proposals, not decided yet
- Guns: 0.6 s wind-up with glowing barrels, then about 10 bolts in 1.2 s that trail behind a moving player. Strafing beats it, standing still does not.
- Cluster bomb: one big circle that splits into about five small ones. It aims at where the player hides, so no pillar is safe for long.
- Laser: a thin line tracks the player for about 1 s, stops moving, then turns into a beam. Pillars block it. Guns and lasers take turns, so there is always a way out.
- Flight: circles 5 to 6 m up and moves to get a clear shot around pillars. It never leaves the reach of any weapon.
- Weak point: the engine at the back, always vulnerable. Its attacks decide when the player can see it:
  - Cluster bomb: a bombing run. It locks its heading, flies straight over the player, drops the bomb and keeps going for about 1.5 s with its back to them, then takes about 1 s to turn round. The main chance.
  - Laser: its heading locks when the line stops moving and stays locked until the beam ends, about 1.5 s. A quick player can get round behind it.
  - Guns: it keeps turning, but slowly, so a dash underneath gets a short look at the engine.
- Scrappers arrive in small groups through the fight: they are the melee half of the foundation and the player's way to get health back.
- Arena: about 44 x 44 m and flat, with six pillars from floor to roof, no hazards and no high ground.
- As a normal enemy: less health, guns and cluster bomb only, one at a time, about 8 threat points.

## Rooms
1. **Platforms** (48 x 56 m): a platform on each side, one by ramp and one by stairs, and a bridge to a high perch. Also the target range.
2. **Island** (52 x 50 m): high ground in the middle with a ramp at each end, and an open ring to run around it.
3. **Terraces** (46 x 60 m): two long terraces over a middle lane, joined by two bridges.

### Hazards
Room 1 has none. Numbers are in `HAZARD` in `src/content/rooms.ts`.
- **Shock tiles** (rooms 2 and 3, five and four of them): only the player sets one off. It fills up, blinks and ticks for 0.8 s, then shocks everything standing on it: 15 damage to the player, 60 to machines. Running across or jumping avoids it. It rests for 2.5 s afterwards.
- **Pit** (room 3, in the middle lane under the bridges): falling in costs 25 health and puts the player back on the last firm ground. Machines walk around it. Scrappers can lunge into it, and small machines can be knocked into it; those count as kills. Big machines never fall in.

Picking a card after waves 3 and 6 takes you to the next room. Build, health and ammunition come along; anything in the air does not. The first wave there starts after 3.5 seconds, so you can look around. Clearing wave 9 wins the run until the boss exists.

## Stages
| Stage | Contents | Move on when |
|---|---|---|
| 1. Feel | Room, movement, rifle, tuning panel, stress test | Moving and shooting is fun by itself |
| 2. Combat | Health and melee, Scrappers; then Gunners; Stomper; Ram and Mortar | One room is worth replaying |
| 3. Run loop | Room order, kits, upgrades, death and restart | You want one more run |
| 4. Content | All 3 rooms finished, all kits, more upgrades, boss | A full run works start to finish |
| 5. Polish and ship | Art, sound, music, menus, saves, desktop package | Stable on Windows, Mac and Linux |

Frame rate targets: 144 fps on a laptop RTX 4070-class GPU, 60 fps on an M2 MacBook Air.
