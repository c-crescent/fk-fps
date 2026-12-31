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
- A cooldown starts counting only when the skill is fully over, for every kit and every upgrade. That includes whatever it still has going: something in the air or on the floor, an effect on yourself, or a second press you may still make. Holding two charges changes nothing: the wait stands still while either is in use.
- Guns have magazines and reloads. Reserve ammo is infinite and there are no ammo pickups.
- Everyone has one normal jump and a quick melee attack. A double jump only comes from an upgrade.

## A run
1. Pick a kit.
2. Clear 3 rooms of 3 waves, choosing 1 of 3 upgrades after each wave. A room is one arena with its own layout; a wave is one fight, from the first spawn to the last kill.
3. Beat the boss, which wins the run and completes a cycle.
4. Stop, or carry on into the next cycle with the same build, until death.

Unlocks open new kits for later runs, never permanent power. You start with Vector; the first Kestrel you destroy unlocks Deadeye, the second Reaver.
Cycles get harder through more machines, tighter timing and nastier combinations, not extra enemy health.

### Cycles
A cycle is 9 waves (3 rooms of 3) and then a boss in its own arena.
- Every cycle has a different boss.
- Every cycle brings 3 new enemy types, one every third wave.
- Bosses from earlier cycles come back as normal enemies.

| Cycle | New enemies | Boss | Returning |
|---|---|---|---|
| 1 | Stomper, Ram, Mortar | Kestrel | None |
| 2 | Squib, Lancer, Magnet (first version, not reviewed) | Adder (first version, not reviewed) | Kestrel |
| 3 | 3 to design | To design | Kestrel and Adder |

## Kits
Balanced by time to kill, magazine and reload, cooldown and duration.

| Kit | Weapon | Movement | Special |
|---|---|---|---|
| Vector | Rifle | Dash along the ground. The Dash Jump and other forms are upgrades | Grenade |
| Deadeye | Revolver | Dodge Roll | Brief dual wielding |
| Reaver | Shotgun | Short Blink | Reap: damage resistance and life steal |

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
### Kestrel (cycle 1)
A gunship, and the first enemy that flies. Numbers are in the Kestrel group of the tuning panel.

| Attack | Warning | Answer | Movement |
|---|---|---|---|
| **Guns**: 10 shots in 1.2 s, 8 damage each | Barrels glow for 0.6 s | Keep strafing, or a pillar | Turns slowly while firing, so passing underneath gets you behind it |
| **Cluster bomb**: 25 damage, then five pieces of 12 | A bomb under its belly, then marked circles: one big one, then five small ones around it | Leave the big circle | Locks its heading, flies past, and shows its back for 1.5 s before turning round |
| **Laser**: 25 damage, supercharged only | A line follows you for 1 s, then stops for 0.4 s | Get off the line and keep moving: the beam lasts 1.8 s and follows you slowly (18° per second), slower than you run. Or a pillar | Heading locked for 2.2 s; only the laser swivels |

- Order: guns, guns, bomb. Hiding from its guns for more than 1.2 s brings the bomb.
- **Supercharged** at 30% health: laser, guns, laser, bomb, with half the rest in between. Only in the boss fight, never as a normal enemy. Guns and lasers take turns.
- Weak points: the two gun pods under its wings, where the shots come from. At least one is in view from everywhere, in every phase.
- 9000 health as a boss. Three Scrappers join about every 8 s once the last ones are gone: they are the melee half of the foundation and the player's way to get health back. They fall with the boss.
- Arena: 44 x 44 m, flat, six pillars from floor to roof, no hazards.
- As a normal enemy (from cycle 2, not scheduled yet): 900 health, guns and cluster bomb only, 8 threat points, one at a time.

## Rooms
1. **Platforms** (48 x 56 m): a platform on each side, one by ramp and one by stairs, and a bridge to a high perch. Also the target range.
2. **Island** (52 x 50 m): high ground in the middle with a ramp at each end, and an open ring to run around it.
3. **Terraces** (46 x 60 m): two long terraces over a middle lane, joined by two bridges.

### Hazards
Room 1 has none. Numbers are in `HAZARD` in `src/content/rooms.ts`.
- **Shock tiles** (rooms 2 and 3, five and four of them): only the player sets one off. It fills up, blinks and ticks for 0.8 s, then shocks everything standing on it: 15 damage to the player, 60 to machines. Running across or jumping avoids it. It rests for 2.5 s afterwards.
- **Pit** (room 3, in the middle lane under the bridges): falling in costs 25 health and puts the player back on the last firm ground. Machines walk around it. Scrappers can lunge into it, and small machines can be knocked into it; those count as kills. Big machines never fall in.

Picking a card after waves 3 and 6 takes you to the next room. Build, health and ammunition come along; anything in the air does not. The first wave there starts after 3.5 seconds, so you can look around. The card after wave 9 leads to the boss arena. Beating the boss wins the run; cycle 2 is not built yet.

## Stages
| Stage | Contents | Move on when |
|---|---|---|
| 1. Feel | Room, movement, rifle, tuning panel, stress test | Moving and shooting is fun by itself |
| 2. Combat | Health and melee, Scrappers; then Gunners; Stomper; Ram and Mortar | One room is worth replaying |
| 3. Run loop | Room order, kits, upgrades, death and restart | You want one more run |
| 4. Content | All 3 rooms finished, all kits, more upgrades, boss | A full run works start to finish |
| 5. Polish and ship | Art, sound, music, menus, saves, desktop package | Stable on Windows, Mac and Linux |

Frame rate targets: 144 fps on a laptop RTX 4070-class GPU, 60 fps on an M2 MacBook Air.
