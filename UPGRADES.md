# Upgrades

Every upgrade, with its numbers and the reasoning behind it. Everything here is built: the offers, all Utility and Stats cards, and the three trees of every class. Reaver's Shotgun and Blink trees are the owner's design; the rest of Reaver is built from a proposal that the owner has not confirmed.

The numbers are first guesses and will keep changing. The game's own are in `src/content`; if the two differ, the code is right. Items marked "Reading" are interpretations, not decisions.

## Cooldowns
The owner's rule for everything here: a cooldown starts counting only when the skill is fully over (DESIGN.md).
- Counts as part of the skill: a grenade, its splinters and Acid; the way back of Backwards Dash; Rebound's second; Afterguard; Delayed's tracer, Illusion, Vanish and Stampede; the thrown shield; a Vault until it lands; a Dash Cut; Block's 0.3 s; a standing turret; a drone's order.
- Does not count, a reading the owner has not confirmed: what it did to machines (slowed, marked, burning, stunned), health it gave you (Overhealth, Overfill), and Extra Charge's next attack, which has no time limit.

## Offers
- A cycle is 3 rooms of 3 waves, then a boss, so there are 9 upgrade choices before each boss.
- After each wave, 3 of the 5 categories are offered: Weapon, Special, Movement Skill, Utility, Stats.
- No category goes 3 waves without being offered.

- Each card shows a picture and, at the bottom, how it fits the run so far. Level 1 names the skill it changes and the three upgrades of level 2; level 2 names the variant it builds on; Utility cards name what they work with; Stats cards show the new total of a stat that was changed before.

## Classes
Each kit is a class with its own upgrade trees.
- **Vector**: starts with the Rifle, Dash and Grenade.
- **Deadeye**: starts with the Revolver, Dodge Roll and Dual Wield. Unlocked by a Kestrel kill.
- **Reaver**: the Shotgun class. Starts with the Shotgun, Blink and Reap. Unlocked by a Kestrel kill.
- **Tinker**: the builder. Starts with the Flamethrower, a Turret and a Drone. Unlocked by a Kestrel kill.

## Weapon upgrades
Every weapon has 3 variants, all straight upgrades. Each variant branches into 3 more.
After those 2 levels, the Weapon category offers statistics improvements instead.

A Weapon card shows one variant. If you do not take it, the next Weapon card is guaranteed to show a different one.
- Reading: the same goes for level 2, and all three are shown before any repeats.

### Rifle
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Railgun** | Rifle hits charge a railgun, fired with right click from 20% charge. Damage and width follow the charge | **Fork**: the shot forks to enemies behind the target |
| | | **Pierce**: the shot goes through enemies |
| | | **Bounce**: the shot bounces once, even off surfaces |
| **Burst** | Higher damage per second, uses less ammo | **Area damage**: slower, and cannot hit weak points |
| | | **Grenade launcher**: fires projectile grenades instead |
| | | **Explosive third**: the last bullet of each three-shot burst does explosive damage |
| **Lock-on** | Right click (with a cooldown) locks on to enemies in front; shots do not miss while it lasts | **Headshots**: can hit the weak point if the reticle is close enough to it |
| | | **Through walls**: locks on behind walls and pierces them for reduced damage |
| | | **Missile Volley**: instead of locking on, hold right click and sweep to mark up to six targets, then release to fire a homing missile at each |

Notes
- Through walls is possible: the game already knows where walls are along a shot. Locked enemies need an outline visible through walls.
- Right click belongs to the weapon; the dash is on Shift only.
- Numbers are in `RIFLE` in `src/content/upgrades.ts`. Damage is a multiple of the rifle's damage, so weapon damage upgrades keep counting.
- The Railgun's shot gets wider with its charge: at full charge it hits machines up to 0.5 m from its centre line (`railWidth`), at 20% up to 0.1 m. A first guess. Readings: what the crosshair is exactly on counts first; otherwise it takes the machine closest to the line, at the part it touches, so a near miss beside a weak point hits it. Walls still protect what is behind them. Fork and Bounce shots are as wide.
- Reading: Fork splits towards several enemies behind the first; Pierce carries on in a straight line.
- Missile Volley replaced the Shoulder Turret, because automated helpers belong to the Tinker (DESIGN.md). Its numbers and these readings are first guesses:
  - A missile does 4 times the rifle's damage (80), which destroys a Scrapper, Gunner or Squib. It has no blast, does not hit weak points and loses nothing over distance.
  - It marks what is within 5° of the crosshair, in plain sight and up to 50 m away: a new machine every 0.06 s, the same one again every 0.2 s. No machine gets more marks than it takes to destroy it, so small ones take one (a Lancer two) and big ones up to all six.
  - Marks stay while the button is held, even behind a wall, where they turn blue: missiles steer, but walls stop them. The rifle keeps firing meanwhile.
  - The wait is 6 s and starts when the last missile has landed or gone. Letting go with nothing marked costs nothing. A stun does not let go.

### Revolver (Deadeye)
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Sniper** | Slower, long range, more damage. Inaccurate unless zoomed in; gets a scope | **Charged shot**: damage grows the longer you stay zoomed in, up to a limit |
| | | **Quick scope**: zooms in faster, and reloads faster after zoomed shots |
| | | **Combat rifle**: firing from the hip becomes more accurate |
| **Fanning** | Right click fires all remaining bullets in a quick burst. Each goes where the crosshair is, and kicks the aim in a random direction the player cannot control | **Steady hand**: no random kicks. The recoil is a straight vertical line instead, so the player can control it and stay accurate |
| | | **Ricochet**: fanned bullets bounce once |
| | | **Tight cone**: the random kicks are much smaller, but fanned bullets can no longer hit weak points |
| **Golden Bullet** | One bullet in each magazine does significantly more damage. You do not know which one | **Silver Bullet**: firing the Golden Bullet turns the next one silver: less damage than gold, more than normal. The Golden Bullet is never the 6th |
| | | **Golden weak point**: significantly more damage when the Golden Bullet hits a weak point |
| | | **Chain**: the Golden Bullet chains to another target |

Notes
- Reading: the cylinder holds 6, since the Golden Bullet can never be the 6th with Silver Bullet.
- Names of the level 2 upgrades are placeholders.
- Built. Numbers are first guesses in `REVOLVER` in `src/content/upgrades.ts`, as multiples of the revolver's damage.
- Sniper: 2.4 times the damage at half the fire rate, 2.5 times zoom while right click is held (0.28 s to zoom in). 4.5° off from the hip.
- Charged Shot: up to 2.5 times more after 1.6 s. Reading: every shot starts the charge over, and so does leaving the scope.
- Quick Scope: 0.1 s to zoom in, reloads in 55% of the time after a zoomed shot. Combat Rifle: 0.8° off from the hip.
- Fanning: a bullet every 0.065 s, each kicking about 2.7° (30% more or less) in a random direction. The kicks add up, and the aim only sinks back once the fan is over. Tight Cone: about 0.7°. Ricochet: 60% damage after the bounce, and it bends towards a machine near its new path.
- Steady Hand: the same burst, each bullet climbing exactly 1.5°.
- Golden Bullet: 3.5 times the damage. Silver: 2.5 times, and the ammo counter turns white when it is next. The gold one is never announced.
- Golden Weak Point: twice as much again. Chain: 75% of the golden damage, up to 16 m.
- With two guns, each has a Golden Bullet in the same place, so they come one right after the other. A reload loads both guns and picks a new place, again the same for both. The silver ones follow the same way. Fanning fires both cylinders.
- Right click: Sniper zooms, Fanning fans. Golden Bullet leaves it free.
- Steady hand kicks the aim straight up, and the player pulls the mouse straight down to hold it on target.
- A bigger cylinder does not hide it deeper: the Golden Bullet is always one of the first 6 shots, or the first 5 with Silver Bullet. Chosen in the middle of a cylinder, that counts from the next shot, and so it does when dual wielding ends.
- Every reload places a new Golden Bullet, also an early one. The Revolver's reload has to be slow enough that reloading right after gold is not worth it.
- Built, the basic Revolver: 70 damage, 6 shots, at most 3.5 per second, one per click, 1.2 s reload. About the same damage over time as the Rifle.
- Built, basic dual wielding: 5 s, 10 s cooldown. Both guns start loaded, even in the middle of a reload. Holding the trigger fires them in turn, twice as fast as one.
- Dual wielding: the second gun is a copy with the same upgrades. With Sniper there is no second gun to aim; it doubles the damage while it lasts.

## Special upgrades
Same shape as weapons: 3 variants, each branching into 3 more.

### Vector: Grenade
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Sticky** | Sticks, and slows enemy movement | **Frost**: also slows enemy attacks |
| | | **Acid**: does damage over time in an area |
| | | **Spread**: enemies that die pass the status on |
| **Cluster** | Splinters into mini-grenades | **Boost**: propels the player |
| | | **Extra charge** |
| | | **More clusters** |
| **Mark** | Affected enemies take more damage | **Weak points**: further increases weak point damage |
| | | **Longer duration**: the mark lasts longer, and weak point hits refresh it |
| | | **Afterimage**: marked enemies attack a visible ghost of where you were a second ago |

Notes
- Mark is a bonus the player causes, so it does not break the rule against bonus damage during enemy openings.
- Frost: slower attacks mean longer warnings, never warnings that change length partway.
- Afterimage: Scrappers lunge at the ghost, Gunners shoot it, Rams line up on it, Mortars shell it. The Stomper does not aim, so its ring reaches half as far. It replaces random spread, which could hit a player who dodged correctly.

- Built. Sticky: goes off half a second after it sticks; half movement speed for 4 s.
- Frost: attacks at 60% speed, warnings and lunges alike. An attack already under way does not change.
- Acid: a 4 m pool for 5 s, 40 damage a second, slows too. Spread: reaches 6 m.
- Cluster: 5 splinters (9 with More Clusters), 40% damage and a bit over half the radius each. Boost goes off on contact, so you can throw it at your feet.
- Mark: 40% more damage for 5 s, for machines that survive the blast. Weak Points: 40% on top of that. Longer Duration: 9 s.
- Afterimage: aim is fixed on you or the ghost when an attack starts, never partway. Mortars drop all three shells on the ghost instead of leading you.

## Movement Skill upgrades
Same shape as weapons: 3 variants, each branching into 3 more.

### Vector: Dash
The basic Dash only dashes. The Dash Jump becomes an upgrade.

| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Dash Jump** | A jump cancels the dash into a high leap | **Second charge** |
| | | **Air dash**: triggers another horizontal dash while already in the air |
| | | **Jump after dash**: allows another jump after the leap that cancels the dash. 3 jumps in total with the double jump upgrade: leap, extra jump, double jump |
| **Farther Dash** | The dash covers more ground and can go up walls | **Steered Dash**: can change direction while dashing |
| | | **Backwards Dash**: a second press returns you to where the dash started |
| | | **Second charge** |
| **Jet Pack** | Replaces the dash with flight that burns fuel | **Burst start**: activating it gives a higher initial velocity |
| | | **No fuel**: runs on duration and cooldown only |
| | | **Hover**: slower, but stays up longer |

Notes
- Built. The basic Dash goes straight for 0.5 s, about 7.5 m. A jump gets you out of it, at running speed.
- Dash Jump: 1 s at 15 m/s, leap 3 m high.
- Air Dash: adds 7 m/s to the speed you already have (22 m/s out of a leap), keeps you rising, and you keep the speed afterwards.
- Farther Dash: 1 s at 22 m/s, up walls to about 5.6 m. Space pushes off the wall.
- Backwards Dash: 2 s after the dash ends to press again; you slide back along the way you came.
- Jet Pack: hold Shift, 2 s of fuel, 3 s to refill. No Fuel: 3 s of flight, 5 s cooldown. Hover: 60% speed, 4.8 s, about 3 m up.
- Reading: Weapon's card rules (one variant shown, a different one next time, statistics after level 2) apply here too.
- Reading: jet pack fuel refills on the ground.
- Reading: dashing into a wall carries on up it for the distance left in the dash, and over the top if it reaches it.

### Deadeye: Dual Wield
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Aim Down Sights** | Right click aims down both sights, with much less damage lost over distance. A click switches it on or off; a setting makes it hold instead | **Pierce**: aimed shots go through every machine in line |
| | | **Critical Hits**: while dual wielding, a chance for double damage |
| | | **Volatile**: machines destroyed while you aim explode, with damage based on their full health |
| **Executioner** | More damage to machines below half health | **Execute**: destroys machines below a certain health, bosses at a lower one |
| | | **Killing Spree**: more damage for each recent kill, until you reload |
| | | **Frenzy**: hitting the same machine again fires faster, kills even more so |
| **Adaptive Bullets** | Every bullet is fire (damage over time), frost (slows) or lightning (shocked machines take more damage) | **Wildfire**: more fire; it spreads once when the target dies |
| | | **Deep Freeze**: more frost; the slow stacks |
| | | **Overload**: more lightning; hits on shocked machines may explode |

Notes
- Decided: all three work only while dual wielding. What a bullet left on a machine stays until it runs out.
- Decided: with Aim Down Sights and Fanning, right click aims and Q fans while dual wielding. With Sniper, looking through the scope counts as aiming.
- Decided: every gun now loses damage over distance: all of it up to 15 m, then evenly down to 60% at 40 m. The three numbers are in the tuning panel under the gun. Reading: the Sniper, the Railgun and explosions lose nothing.
- Names of the level 2 upgrades are placeholders. Numbers are first guesses in `DUAL` in `src/content/upgrades.ts`.
- Aim Down Sights: 1.35 times zoom, and only a quarter of the loss remains (90% damage at 40 m). Critical Hits: 30% chance. Volatile: half the machine's full health, 5 m, less towards the edge. Explosions can set each other off.
- Reading: Critical Hits works for the whole dual wield, aimed or not ("gains critical chance in duration").
- Executioner: 1.5 times. Execute: below 20% health, bosses below 6%. Killing Spree: 20% per kill, up to double. Frenzy: 8% per hit, 25% per kill, up to twice as fast.
- Reading: Frenzy starts over when you hit another machine while the last one still stands. After a kill you may move on. Kick and spread per shot shrink as the fire rate grows.
- Reading: any kill counts for Killing Spree and Frenzy, also by fire or melee. Both end with the dual wield.
- Fire: 60% of the bullet's damage over 3 s, and more hits add up. Wildfire: jumps to machines within 6 m in plain sight, and that second fire does not spread.
- Frost: 65% speed for 3 s. Deep Freeze: 12 points slower with each hit, down to 17%. Lightning: 25% more damage from everything for 3 s. Overload: 30% chance, 80% of a bullet's damage, 4 m.
- The level 2 upgrades of Adaptive Bullets make 60% of the bullets their element instead of a third.

### Deadeye: Dodge Roll
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Double Roll** | 2 charges | **Triple Roll**: 3 charges |
| | | **Climbing Roll**: the roll can go up walls and small ledges |
| | | **Flash Roll**: rolling releases a small flash bang that briefly stuns enemies, making them easier to headshot |
| **Protected** | Rolling gives invulnerability | **Combat Roll**: knocks back nearby enemies |
| | | **Afterguard**: damage reduction for a bit after the roll ends |
| | | **Free Reload**: rolling reloads the weapon |
| **Slam** | Rolling in the air does a ground slam with area damage | **Launch**: the slam knocks small enemies up |
| | | **Slow**: the slam slows enemies |
| | | **Rebound**: press roll again after the slam to jump back up to the same height |

Notes
- Names of the level 2 upgrades are placeholders.
- Built, the basic roll: about 6 m in 0.35 s, 1.1 s cooldown, from the ground only, in the direction you are moving. You can shoot and reload during it.
- Reading: the basic roll gives no invulnerability, since Protected adds it. It avoids attacks by moving.
- Reading: a stun is an effect the player causes, so it does not break the rule against extra damage during enemy openings. Stunned enemies take normal damage and only hold still.
- Reading: Combat Roll and Launch move Scrappers and Gunners, not big machines, like melee knockback.
- Reading: Free Reload happens when the roll ends.
- Free Reload with Golden Bullet places a new Golden Bullet on every roll. This strong combo is intended.
- Slam damage grows with the height of the fall. Reading: up to a limit.
- Rebound does not refresh the roll, so the cooldown normally prevents a second slam from the top. If something else resets the cooldown (such as Momentum), slamming again is allowed and does full height damage.
- Built. Numbers are first guesses in `ROLL` in `src/content/upgrades.ts`.
- Climbing Roll: up walls to 3.6 m, enough for every platform and terrace. The climb has its own time, since a roll is too short to share. Space pushes off the wall, like Farther Dash.
- Flash Roll: goes off where the roll starts, 6 m, in plain sight. 1.5 s for small machines, 0.8 s for big ones. Reading: a machine cannot be stunned again for 3 s, so nothing is held still for good. The Kestrel is immune.
- Reading: a stun or a Launch breaks off an attack that is still a warning; the next one starts with its full warning. An attack already under way ends first, except that a Mortar stops firing the rest of its salvo.
- Protected: covers the whole roll and everything that hurts, and you pass through a charging Ram.
- Combat Roll: 2.4 m around you all along the roll, once per machine. Afterguard: half damage for 1.5 s.
- Reading: Free Reload counts as a reload, so it ends a Killing Spree if the gun was not full.
- Slam: straight down at 32 m/s, 4 m around you, half the damage at the edge. 60 damage plus 20 for every metre fallen, up to 5 m. A slam out of an ordinary jump destroys every Scrapper it reaches. Reading: weapon damage upgrades do not change it. It uses the roll, and the cooldown starts on landing, with Rebound when its second is up or used.
- Launch: about 3 m up. Machines can do nothing until they land. Slow: half speed for 3 s, big machines too.
- Rebound: 1 s after the slam to press again. A press just before landing counts.

## Reaver
Decided by the owner: the shotgun, a short Blink, a special with damage resistance and life steal, and what every Shotgun and Blink upgrade does. The Reap tree is a proposal. The names Shield, Sword, Double, Throw, Vault, Enhanced, Burst and Delayed are the owner's, the others placeholders. Numbers are first guesses in `src/content/reaver.ts` and the Reaver group of the tuning panel.

- Shotgun: 10 pellets of 15 in a fixed pattern (one, three, six) up to 4.5° from the middle, 1.5 shots a second, 6 shells, 1.2 s reload. The pattern only turns between shots.
- Blink: 5 m at once, 1.8 s cooldown, also in the air. Goes through machines, not walls. No invulnerability.
- Reap: 5 s of half damage and 5% of the damage you do as health, at most 8 a second; 12 s cooldown. Overkill does not count, and falls cost the same.

### Shotgun
Shield and Double put something in the left hand, on right click. Left and right click together is a third move in four of their branches. The Sword is a weapon of its own: 2 takes it out, 1 brings the shotgun back.

| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Shield** | Hold right click: a round shield stops everything from the front, but you cannot shoot. 100 health; broken, it returns after 8 s | **Throw** (left + right): 90 damage, then one bounce that always hits a nearby machine |
| | | **Vault** (left + right): a leap forward, 135 damage within 4.5 m where you land. Every 4 s |
| | | **Enhanced**: shoot with the shield up |
| **Sword** | A weapon to switch to. Hold left click: slow cuts, one a second, that land after a 0.3 s wind-up. 240 damage to everything within 3.6 m, up to 100° to each side | **Two Swords**: both cut at once, 2.25 times a second, 180 damage together, reach 2.5 m |
| | | **Dash Cut** (right click, sword out): 12 m forward, 240 damage to what you pass through. Every 3.5 s |
| | | **Reloading Cuts**: every machine cut loads 3 shells into the shotgun |
| **Double** | A second shotgun on right click with its own 6 shells. Each reloads on its own, in 1.8 s | **Long Shot** (left + right): both at once in a cone of 1.4°, with less lost over distance |
| | | **Throwaway**: a reload throws the gun instead, 180 damage within 4.5 m |
| | | **Back Blast** (left + right): both fire behind you and launch you up and forward |

Readings, not confirmed by the owner
- Left and right count as together when left is pressed while right is held, or both within 0.15 s. Holding fire and then raising the shield is not a press of both.
- The front is 70° to each side. The shield does not stop electric floors, traps or falls. The hit that breaks it does not get through. Lowered for 3 s, it mends.
- Throw leaves you without a shield until it is back. The bounce picks the nearest other machine within 15 m and follows it. With none there, the shield just returns.
- The Sword is the owner's second design, after a playtest of the first (right click, Guard and Tempo). Slow with a long wind-up, a wide arc and high damage, and two swords faster with a shorter reach, are the owner's words; the numbers and the names Two Swords, Dash Cut and Reloading Cuts are not.
- The owner wants the swords to slice, not swipe: `src/render/swords.ts` swings them in a tilted plane, edge first, and the blade crosses the middle of the screen when the cut lands. The single sword cuts nearly level in a wide arc, from behind the right shoulder and then from behind the left; two swords cut down and across each other, then back up and out.
- Changing weapons takes 0.25 s and drops a cut that has not landed. The shotgun's reload waits while the sword is out. A cut lands where you look at that moment and has no weak point bonus. Weapon damage and fire rate cards and Bloodlust count for the sword.
- With Long Shot and Back Blast, a lone click waits 0.05 s for the other button.
- Double: the reload key loads one gun, the emptier one; pressing it again loads the other meanwhile. A gun that runs empty reloads by itself.
- Throwaway: running empty throws a gun as well as R, each gun by itself.
- Back Blast never lifts you above the roof beams.

### Blink
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Burst** | 60 damage within 4.5 m of where you land | **Stun**: also stops them for 1 s |
| | | **Launch**: also throws small machines about 1.2 m up |
| | | **Full Force**: the damage of a whole shotgun blast instead (150), growing with weapon damage |
| **Delayed** | Sends a tracer to where you look, 14 m/s for 3 s. Press again to blink to it, or let it go | **Illusion**: stays where you left for 4 s and draws fire |
| | | **Stampede**: instead of Blink, a 3 s charge at 15 m/s that knocks small machines away |
| | | **Vanish**: no machine sees you for 2 s after you blink |
| **Extra Charge** | Holds two Blinks | **Parry**: the next attack sends shots back |
| | | **Stunning Hit**: the next attack stops what it hits for 1 s |
| | | **Pull**: the next attack pulls what it hits towards you |

Readings, not confirmed by the owner
- Like every blast, Burst does half its damage at the edge. Big machines are stunned but not launched. Bosses are never stunned, launched or pulled.
- The wait for the next Blink starts when you go to the tracer or it runs out, and after Illusion or Vanish. A tracer you never go to uses up the Blink. The tracer slides along floors and walls, passes machines, climbs to 7 m at most, and only goes where you fit.
- Illusion: every second machine goes for it, and all that stand closer to it than to you. It cannot be destroyed and stops shots that hit it.
- Vanish: machines go to where you were and begin no new attack. Attacks already under way go on, but those that aim turn to where you were. Shooting does not end it. Shock traps are not fooled.
- Stampede: steers with the mouse, up to 200° a second. You can shoot and jump. Pressing again ends it, and the wait starts at its end. It does no damage; big machines stand their ground.
- The next attack is a shot, a sword slice or a melee hit, also when it misses. The effect waits until then, and a second Blink does not add to it.
- Parry works for 0.25 s on shots within 5 m in front of you; a returned shot does 80 damage, as with Block. Mortar shells are not shots.
- Pull brings small machines to about 2.5 m, big ones about 3 m closer unless they are attacking.

### Reap
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Overfill** | Healing beyond full becomes up to 40 extra health, until 6 s after | **Power Surge**: 25% more damage while you have it |
| | | **Release**: Q spends it as a blast, 5 damage per point |
| | | **Lasting**: it stays |
| **Iron Hide** | 75% off damage, and crowds do not slow you | **Payback**: what it stopped comes back out as a blast, 6 times over, up to 300 |
| | | **Unstoppable**: 25% faster, shoves small machines aside |
| | | **Second Wind**: survives one hit at 1 health, with 1 s of invulnerability, and ends |
| **Harvest** | 0.4 s longer per threat point destroyed, up to 10 s | **Bloodlust**: 8% faster fire and reload per kill, up to 40% |
| | | **Drain Field**: 20 health a second from machines within 6 m |
| | | **Early Harvest**: kills shorten the wait by 0.5 s per point |

Notes
- The stuns work like Deadeye's Flash Roll: one breaks off an attack that is still being announced, one already under way finishes, bosses are immune, and a machine cannot be stopped again for 3 s.
- Overfill and the Overhealth card share one bar: the larger amount counts.
- Against the Kestrel, simulated Reavers under it need 34 s with the plain gun, 31 to 34 s with Shield, and 15 to 19 s with Double (Vector's plain rifle: 36 s). From 12 m the plain shotgun takes almost twice as long.
- Everything of the Reaver's own that glows (tracer, illusion, Burst, Drain Field's ring, the edge of the screen during Reap) is purple. Red stays for danger.
- The special's box says "Release" while there is extra health to spend. Bonuses, and the wait for the move on left and right click, show above the health bar.
- `tests/reaver.test.ts` prints how strong each shotgun path is.

## Tinker
Decided by the owner: the flamethrower, its fuel, the hammer on 2, the turret, the drone, and what every upgrade does. The titles of some cards, the numbers (`src/content/tinker.ts` and the Tinker group of the tuning panel) and the readings below are first guesses. "Summons" are turrets and drones.

- Flamethrower: a cone of 11° to each side, 10 m long. 12 damage, 10 times a second, to everything in it; never a weak point. A full tank of 100 burns for 4 s. It never reloads: after 0.25 s without firing it refills, from empty in 3 s.
- Turret (Q): thrown, unfolds in 1.2 s, 160 health. 4.5 shots a second of 12, up to 26 m. It stays until it is destroyed or you take it down; only then the 10 s wait begins.
- Drone (Shift): always there, 60 health, 3 shots a second of 9, up to 18 m. Shift sends it at the machine under the crosshair for up to 6 s, where it shoots twice as fast; then a 5 s wait. Destroyed, it rebuilds itself in 8 s.

### Flamethrower
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Repair** | A hammer on 2: 60 damage to everything within 3.2 m in front, 1.6 times a second, and 45 health for a turret it hits | **Field Service**: also 30 health for drones within 7 m, and each blow brings a destroyed one back 2.5 s sooner |
| | | **Overclock**: a struck turret does 60% more damage for 8 s |
| | | **Salvage**: 40% of the hammer's damage to machines repairs the turret, at any distance |
| **Freezethrower** | 15% less damage, halves movement for 2 s | **Deep Freeze**: stops small machines for 1.8 s after 0.8 s of frost, big ones for 1 s after 2.2 s |
| | | **Brittle**: 50% more damage from summons for 3 s |
| | | **Icicles**: 2.5 a second, 46 damage each, fly far, slow, and can hit weak points |
| **Burn** | 96 damage over 3 s, renewed by every touch | **Spreading Fire**: burning machines light others within 3.5 m |
| | | **Fire Stream** (right click): 30 m, narrow, 20% more damage, 1.8 times the fuel |
| | | **Focused Flame**: weak point damage while the crosshair is on one |

### Turret
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Elemental** | Shots take turns: a weak burn, a 30% slow, a jump to a second machine | **Fire**: strong burn, looks for machines that do not burn yet |
| | | **Frost**: halves movement, 25% more damage, looks for machines not slowed yet |
| | | **Lightning**: also hits up to 4 machines within 5.5 m of the target |
| **Rifle** | 1.1 shots a second of 62, up to 36 m | **Sniper**: 150 damage every 1.8 s at any distance, at the machine with the most health |
| | | **Shotgun**: 108 damage in a 20° cone, 11 m |
| | | **Sticky**: sticks to walls and roof beams; 72 damage |
| **Cannon** | 84 damage within 3 m, every 1.7 s | **Mortar**: 120 within 4.2 m, over cover |
| | | **Acid**: 3 m of acid for 4 s, 18 damage a second and a 30% slow |
| | | **Heat Missile**: 120 within 4.5 m, follows its target |

### Drone
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Second Drone** | Two drones | **Shield Drone**: 15 shield every 6 s, at most 30 |
| | | **Dive Bomber**: 117 damage within 4 m, then rebuilt in 4 s |
| | | **Booster**: 35% more damage for your own weapon, 5 of every 10 s |
| **Cluster Bombs** | Every 4.5 s: 45 damage and four small bombs of 23 | **Knockback**: throws small machines away |
| | | **Chain Clusters**: each small bomb makes three smaller ones of 13 |
| | | **Gravity Bomb**: pulls machines within 7 m together for 2.2 s, then 72 damage |
| **Grounded** | Drives: 1.9 times the damage, 1.6 times the health | **Charge**: every 6 s, 81 damage to all it runs through |
| | | **Shock Wave**: every 5 s, 63 damage within 4.5 m |
| | | **Second Turret**: no drone and nothing on Shift, but two turrets at once |

Readings, not confirmed by the owner
- Q again takes a standing turret down and starts the wait. With Second Turret only once both stand. In a new room, or after falling into a pit, it is back in your hands.
- About two of three machines go for a turret or drone when it is closer than you. Every third one, the Adder and the Magnet always go for you.
- Shift without a machine near the crosshair does nothing and costs nothing. The wait starts when the order ends or its target falls.
- "Lifesteal but only for the turret" is Salvage: the turret gets the health, wherever it stands.
- The Shield Drone, Dive Bomber and Booster take the second drone's place: it does that instead of shooting. The Dive Bomber's own explosion does not count as a loss.
- Cluster bombs come on top of the drone's shots. Gravity Bomb replaces the bombs, not the shots.
- "Icicles can crit" means they can hit weak points. Focused Flame does the same for fire.
- Brittle counts for everything summons do, burns and acid included. Kills by summons count as yours, for healing too.
- Every summon's cards stay useful: the class is never offered Timed Reload or weak point damage, and with Second Turret no cards about the drone or the Shift skill.

Notes
- `tests/tinker.test.ts` prints how strong each turret and drone is, and how long waves take. On one machine: plain turret 54 damage a second, other turrets 45 to 88; plain drone 27, others up to 62. Simulated waves take 0.8 to 1.6 times Vector's time and about as long as the Reaver's.
- Everything of the Tinker's own is green.

## Utility upgrades
Shared across all classes. These have no levels or branches.

| Upgrade | What it does |
|---|---|
| **Double jump** | A second jump in the air |
| **Melee knockback** | Melee pushes enemies back |
| **Finisher** | Melee destroys machines below 30% health and heals three times as much. They pulse white when ready |
| **Revive** | On death, return to 1 health and be invulnerable for 3 seconds. Works once per run |
| **Momentum** | Kills shorten the movement skill's cooldown, by 0.3 s per threat point |
| **Overhealth** | The movement skill grants 15 extra health for 4 s |
| **Shield** | A 25-point shield that recharges after 5 s without being hit |
| **Timed reload** | Pressing R again inside the marked zone finishes the reload at once. A miss costs nothing |
| **Block** | Melee sends shots back and stops mortar blasts. Recharges in 4 s after a block |

Notes
- Reading: each can be owned once, and all of them can be owned together.
- Reading: Finisher's "low health" means the enemy's health, not yours.
- Reading: melee knockback moves Scrappers and Gunners, not big machines.

## Stats upgrades
Shared across all classes. Every card is a random trade-off: it raises one stat and lowers a different one. Cards stack.
The two stats are rolled separately, never as set pairs, and never the same stat twice on one card.

Raises are about 50% bigger than lowers, and both stay small so Stats never outshines the other categories.
The list of stats and the exact amounts were proposals, except weapon damage.

| Stat | When raised | When lowered |
|---|---|---|
| Weapon damage | +5% | -3% |
| Weak point damage | +9% | -6% |
| Fire rate | +5% | -3% |
| Magazine size | +9% | -6% |
| Reload speed | +9% | -6% |
| Max health | +6 | -4 |
| Health per kill | +12% | -8% |
| Run speed | +3% | -2% |
| Movement skill cooldown | 6% shorter | 4% longer |
| Special cooldown | 6% shorter | 4% longer |
| Melee damage and reach | +12% | -8% |

Notes
- 11 stats give 110 different cards.
- Reading: every stat has a floor, and a stat at its floor is no longer picked to be lowered. Max health stops at 50, above the hardest single hit (30).
- Balancing: the rifle kills a Scrapper with exactly 2 body shots (20 damage, 40 health), so even -3% makes it 3. So Scrapper health is now 36, which leaves room for three lowers.
- Statistics improvements from finished Weapon, Special and Movement Skill trees have no downside. Only this category trades.
