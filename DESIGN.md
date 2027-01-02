# Design

This describes the game as of version 0.4.2, and where it goes next. Rules are settled; numbers are not, and will keep changing with play. The current ones are always in `src/content`.

**You fight through rooms of machines by reading their attacks and answering with movement.**
The feeling to aim for is flow. The part that must be excellent is the enemies.

Single player, desktop browser first, plus a Windows app that updates itself. No mobile.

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
4. Stop, or carry on into the next cycle with the same build and full health, until death. There are three cycles so far, and beating the Swordmaster ends the run.

Unlocks open new kits for later runs, never permanent power. Upgrades have no unlocks. You start with Vector; each Kestrel you destroy unlocks a random class that is still locked.
Cycles get harder through more machines, tighter timing and nastier combinations, not extra enemy health.

### Cycles
A cycle is 9 waves (3 rooms of 3) and then a boss in its own arena.
- Every cycle has a different boss.
- Every cycle brings 3 new enemy types, one every third wave.
- Bosses from earlier cycles come back as normal enemies.

| Cycle | New enemies | Boss | Returning |
|---|---|---|---|
| 1 | Stomper, Ram, Mortar | Kestrel | None |
| 2 | Squib, Lancer, Magnet | Adder | Kestrel, one in every wave |
| 3 | Scorcher, Sniper, Shrike | Swordmaster | Kestrel, one in every wave. The Adder is too big for the rooms with ramps and pits, so it does not come back yet |

## Kits
Balanced by time to kill, magazine and reload, cooldown and duration.

| Kit | Weapon | Movement | Special |
|---|---|---|---|
| Vector | Rifle | Dash along the ground. The Dash Jump and other forms are upgrades | Grenade |
| Deadeye | Revolver | Dodge Roll | Dual wielding for 5 s |
| Reaver | Shotgun | Short Blink | Reap: damage resistance and life steal |
| Tinker | Flamethrower | A flying drone that Shift sends at a machine; no movement of its own | A thrown turret that stays until destroyed |

Upgrades improve a slot or swap it for a variant in the same family. A slot holds one variant at a time; improvements stack. All of them are in [UPGRADES.md](UPGRADES.md).

### Tinker, the builder
The owner's own design: a class whose machines do much of the fighting. Its flamethrower is short and never reloads; its turret and drone keep shooting while you move, and the machines go for them too.
- Turrets and drones have health, can be hit by every attack, and only belong to this class. Machines that fight on their own stay out of the other classes' upgrades.
- They never take your place: some machines always come for you, so standing behind a turret is no safe spot.
- The old Shoulder Turret is not reused. Its code is in git up to commit b3b9cae.

## Machines
| Machine | Role | Job | Attack | Weak point |
|---|---|---|---|---|
| Scrapper | Melee | Buffer and pressure | Small wind-up, then a short melee lunge. Easy to kite | Head |
| Gunner | Ranged | Towers over the crowd; makes you strafe | Winds up, then fires a fast but dodgeable projectile | Head |
| Stomper | Heavy | Makes you jump | Rears up on its hind legs, then slams down and sends a ring along the floor that a normal jump clears | Core on the front |
| Ram | Heavy | Makes you sidestep | Marks a lane on the floor, locks its heading, then charges straight down it. Crashes into walls | Engine on the back |
| Mortar | Heavy | Makes you relocate | Lobs three shells over cover onto marked circles, aiming further ahead of you each time. Cannot fire up close, so it backs away | The cannon on top, always aimed at the sky |
| Squib | Melee | Makes you give ground | Runs up, stops, and explodes after 0.8 s. Destroyed earlier, its blast still hurts the machines around it, but not you | Canister on its back |
| Lancer | Ranged | Punishes running in a straight line | A line follows where you are heading for 0.6 s, locks for 0.35 s, then a very fast shot goes down it. Stop or turn back | Head |
| Magnet | Heavy | Makes you run away from it | Hums for 0.8 s, drags you in for 1.5 s, then bursts 6 m around it. Walls stop both, and it only starts when you have a way out | The two coils on its sides |
| Scorcher | Heavy | Takes ground away slowly | Lights up for 0.7 s, then burns a fan 8 m long for 2.5 s and turns it after you at 55° per second while it walks on. Walls stop the flame | The fuel tank on its back |
| Sniper | Ranged | Punishes standing still and hopping back and forth; the opposite of the Lancer | A line creeps after you for 1.8 s, slower than you run, and blinks for the last 0.5 s. Then the shot hits at once. Losing sight of you for 0.35 s breaks it off | Head |
| Shrike | Air | Makes you look up and keep moving | Flies in a flock, hangs in the air for 0.8 s over a marked circle, then dives into it. Stuck in the floor for 1.2 s afterwards | Head |

### Threat points
Every fight is sized in points, never by counting machines: Scrapper 1, Gunner 2, Mortar 5, Ram 6, Stomper 6, Squib 2, Lancer 3, Magnet 6, Kestrel 8, Adder 9 (not used yet), Scorcher 5, Sniper 3, Shrike 2, Swordmaster 10.
- Difficulty ramps: steps get bigger as a run goes on, because upgrades add up unevenly. Steep steps come only now and then (every third wave), and every new machine arrives on one.
- A new machine debuts alone, then comes as a pair in the next wave and stays the focus until another arrives.
- Big machines take at most 60% of the points, so melee and ranged pressure never thins out.
- A wave arrives in groups. The next group comes when half of the last one is destroyed, or after 12 seconds, so there is no dead air during a wave. The break belongs between waves only.
- Cycle 2 is written out wave by wave (`PLAN` in `src/content/machines.ts`), because the formula was made for nine waves. The Squib arrives in wave 12, the Lancer in 15, the Magnet in 18. Its groups come a little sooner: at 60% left, or after 10 seconds.
- Cycle 3 is in the same table. Its machines arrive in the first wave of each room instead (Scorcher 19, Sniper 22, Shrike 25), so that each has a whole room to be learned in.
- Each room lets one more machine of each kind attack at once: Scrappers 3, 4, 5 and Gunners 2, 3, 4. Cycle 2 adds one more of each. Squibs share the Scrappers' turns, Lancers and Snipers the Gunners'; Shrikes have turns of their own, two at once. Cycle 3 adds no more than cycle 2. Attacks also start closer together by the same factor, or the extra turns would go unused.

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
- 9000 health as a boss.
- Helpers keep coming, as in every boss fight: a group of three or four Scrappers and Gunners about every 8 s, up to 7 machines at once. They are the push and pull of the foundation and the player's way to get health back, and they fall with the boss.
- Arena: 44 x 44 m, flat, six pillars from floor to roof, no hazards.
- As a normal enemy (one in every wave of cycle 2): 900 health, guns and cluster bomb only, 8 threat points, one at a time.

### Adder (cycle 2)
A mechanical snake, a head and eleven segments, about 31 m long. Its body is a moving wall, low enough to jump over; its head is too high. Numbers are in the Adder group of the tuning panel.

| Attack | Warning | Answer |
|---|---|---|
| **Broadside**: 12 shots in 1.8 s, 8 damage each, from the guns along its sides | Guns spin up for 0.7 s | Keep strafing, or a pillar |
| **Strike**: 30 damage, up to 16 m straight ahead | The head rears up for 0.9 s and marks its lane; the heading locks for the last 0.3 s | Step sideways out of the lane |
| **Coil**: 25 damage inside a circle of 5.3 m | It circles you for 2.3 s while the floor fills up | Jump over its body and out of the circle |
| **Shock traps**: 12 damage, a stun of 0.8 s, and you are pulled to the floor | Planted behind it about every 3 s while it crawls; they arm after 0.8 s | Keep away: they creep towards you for 9 s and catch you at any height |

- Order: broadside, strike, broadside, coil. Hiding from it for more than 1.5 s brings a strike.
- **Splits** at 30% health into two snakes, each with its own health and health bar. Between their broadsides they strike one after the other, each with its own full warning.
- Weak points: the vents on top of every second segment.
- 20000 health. Helpers as with the Kestrel, but Squibs and Lancers come too.
- Arena: 48 x 48 m, flat, four thick pillars, no hazards.
- It has no version as a normal enemy yet.

### Swordmaster (cycle 3)
A slim machine built around a sword, later two: bare spine, narrow chest, sprung legs, a glowing sensor for a head, and a straight blade that grows out of its wrist. It drops in from the roof and is never far from you. The moves are the owner's list. Numbers are in the Swordmaster group of the tuning panel.

| Attack | Warning | Answer |
|---|---|---|
| **Swipe**, its normal attack: 14 damage, 4 m in front of it | Raises the sword for 0.5 s over a fan on the floor | Back away, or get behind it |
| **Wave slash**: 20 damage, a blade of light 5.6 m wide and 2 m high, aimed straight at you, in the air too | Raises the sword for 0.7 s, with its path marked in the air and on the floor; the aim locks for the last 0.3 s | Step sideways, or get behind a pillar. It is too high to jump over |
| **Dash**: whenever you are more than 10 m away or high above it. 26 damage to whoever is in the way, but it stops 3.5 m short of where you were | Crouches for 0.4 s over the marked lane; only 0.16 s between the dashes of a chain | Stay out of the lane. It has no cooldown, so running away is no answer |
| **Cyclone**: 12 damage every 0.4 s within 3.6 m, for 2.6 s | Spreads its arms for 0.8 s in a circle on the floor | Walk away: it drifts after you at 4 m/s. It is dizzy for 0.9 s afterwards |
| **Threshold**: for 9 s, not counting its attacks, only its outline shows, and it teleports to another side of you about every 2.6 s | A burst of light where it comes out, a sound and an arrow from there, and at least 0.3 s before it does anything | Look for the outline. A wave or the cyclone shows it for a moment; dashes and swipes do not |

- Order: wave, cyclone, Threshold, wave, wave, cyclone, wave, with swipes in between whenever you are close. Dashes come on top whenever you are out of range.
- In the air it hangs for a moment after a dash, and can attack from there.
- **Second sword** at 30% health: Threshold stays on for good, three waves in a row, two swipes, shorter rests, a faster cyclone.
- Weak point: its head, from every side, also during Threshold. Stuns and launches do nothing to it.
- 18000 health. Helpers as before, and Snipers and Shrikes come too.
- Arena: 42 x 48 m, flat, two rows of four slim pillars that stop blades.

## Rooms
1. **Platforms** (48 x 56 m): a platform on each side, one by ramp and one by stairs, and a bridge to a high perch. Also the target range.
2. **Island** (52 x 50 m): high ground in the middle with a ramp at each end, and an open ring to run around it.
3. **Terraces** (46 x 60 m): two long terraces over a middle lane, joined by two bridges.

### Hazards
Each hazard asks for something else: aim, timing, a jump, or not standing still. All of them wear the same yellow, have a warning or a visible path, and hurt machines too; a machine they destroy counts as yours. Cycle 2 adds more to the same rooms (`from` in the room data). Boss arenas have none. Numbers are in `HAZARD`, `DRUM`, `VENT` and `SAW` in `src/content/rooms.ts`.
- **Fuel drums** (every room, five or six of them): anything you hit one with lights it, and so does any explosion, a Squib's or a Mortar's included. The machines' aimed shots do not. It burns for 0.8 s, blinking, with its circle on the floor, then goes off: 30 damage to you within 4.5 m, up to 160 to machines, stopped by walls. One sets off the next. They are solid until then and come back with the next wave.
- **Steam vents** (two in room 2; two each in rooms 1 and 3 from cycle 2): 3.2 s of rest, 0.9 s of hissing, then a blast. It costs 10 health and throws you 4.6 m up, enough for the high ground beside it. Small machines fly too and lose 25 health; big ones only lose the health.
- **Saws** (one in room 3; from cycle 2 one in room 1 and two each in rooms 2 and 3): a blade runs along its slot at 8 m/s and stops for 0.6 s at each end. 25 damage to you and 60 to machines, once per pass. A normal jump clears it.
- **Shock tiles** (rooms 2 and 3, five and four of them): only the player sets one off. It fills up, blinks and ticks for 0.8 s, then shocks everything standing on it: 15 damage to the player, 60 to machines. Running across or jumping avoids it. It rests for 2.5 s afterwards.
- **Pit** (room 3, in the middle lane under the bridges): falling in costs 25 health and puts the player back on the last firm ground. Machines walk around it. Scrappers can lunge into it, and small machines can be knocked into it; those count as kills. Big machines never fall in.

Picking a card after waves 3 and 6 takes you to the next room. Build, health and ammunition come along; anything in the air does not. The first wave there starts after 3.5 seconds, so you can look around. The card after wave 9 leads to the boss arena. Beating the Kestrel wins the run, and E carries on into cycle 2, which goes through the same three rooms again and then to the Adder's arena.

## Stages
| Stage | Contents | Move on when |
|---|---|---|
| 1. Feel | Room, movement, rifle, tuning panel, stress test | Moving and shooting is fun by itself |
| 2. Combat | Health and melee, Scrappers; then Gunners; Stomper; Ram and Mortar | One room is worth replaying |
| 3. Run loop | Room order, kits, upgrades, death and restart | You want one more run |
| 4. Content | All 3 rooms finished, all kits, more upgrades, boss | A full run works start to finish |
| 5. Polish and ship | Art, sound, music, menus, saves, desktop package | Stable on Windows, Mac and Linux |

Version 0.4.2 (1 January 2027) has everything in stages 1 to 4, and cycles 2 and 3, a fourth kit, the Night yard look and the machine and first-person animation pass on top. Whether each stage's "move on when" holds is for playing to tell: full runs with every class and the frame rate on both target computers are not confirmed yet. Of stage 5, the look, the menu, music, saved runs, saved unlocks and the Windows app are built.

Frame rate targets: 144 fps on a laptop RTX 4070-class GPU, 60 fps on an M2 MacBook Air.
