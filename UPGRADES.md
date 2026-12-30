# Upgrade ideas

Notes for stage 3. Built so far: the offers, all three Vector trees, all Utility upgrades and the Stats cards. Deadeye is playable. Deadeye's Revolver tree is built too. Not built yet: Deadeye's Dodge Roll and Dual Wield trees, and everything for Reaver. Items marked "Reading" are interpretations, not decisions.

## Offers
- A cycle is 3 rooms of 3 waves, then a boss, so there are 9 upgrade choices before each boss.
- After each wave, 3 of the 5 categories are offered: Weapon, Special, Movement Skill, Utility, Stats.
- No category goes 3 waves without being offered.

## Classes
Each kit is a class with its own upgrade tree. Focus: finish Vector first; the others come later.
- **Vector**: starts with the Rifle, Dash and Grenade.
- **Deadeye**: starts with the Revolver, Dodge Roll and Dual Wield. Until those trees are built, its Special and Movement cards offer plain improvements.
- **Reaver**: the Shotgun class.

## Weapon upgrades
Every weapon has 3 variants, all straight upgrades. Each variant branches into 3 more.
After those 2 levels, the Weapon category offers statistics improvements instead.

A Weapon card shows one variant. If you do not take it, the next Weapon card is guaranteed to show a different one.
- Reading: the same goes for level 2, and all three are shown before any repeats.

### Rifle
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Railgun** | Rifle hits charge a railgun, fired with right click from 20% charge. Damage follows the charge | **Fork**: the shot forks to enemies behind the target |
| | | **Pierce**: the shot goes through enemies |
| | | **Bounce**: the shot bounces once, even off surfaces |
| **Burst** | Higher damage per second, uses less ammo | **Area damage**: slower, and cannot hit weak points |
| | | **Grenade launcher**: fires projectile grenades instead |
| | | **Explosive third**: the last bullet of each three-shot burst does explosive damage |
| **Lock-on** | Right click (with a cooldown) locks on to enemies in front; shots do not miss while it lasts | **Headshots**: can hit the weak point if the reticle is close enough to it |
| | | **Through walls**: locks on behind walls and pierces them for reduced damage |
| | | **Shoulder turret**: summons a turret that aims by itself, instead of locking on |

Notes
- Through walls is possible: the game already knows where walls are along a shot. Locked enemies need an outline visible through walls.
- Right click belongs to the weapon; the dash is on Shift only.
- Numbers are in `RIFLE` in `src/content/upgrades.ts`. Damage is a multiple of the rifle's damage, so weapon damage upgrades keep counting.
- Reading: Fork splits towards several enemies behind the first; Pierce carries on in a straight line.

### Revolver (Deadeye)
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Sniper** | Slower, long range, more damage. Inaccurate unless zoomed in; gets a scope | **Charged shot**: damage grows the longer you stay zoomed in, up to a limit |
| | | **Quick scope**: zooms in faster, and reloads faster after zoomed shots |
| | | **Combat rifle**: firing from the hip becomes more accurate |
| **Fanning** | Right click fires all remaining bullets at once in a cone | **Steady hand**: no random cone. The recoil is a straight vertical line instead, so the player can control it and stay accurate |
| | | **Ricochet**: fanned bullets bounce once |
| | | **Tightest cone**: much tighter still, but fanned bullets can no longer hit weak points |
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
- Fanning: 6° cone, all bullets in the same instant. Tight Cone: 1.5°. Ricochet: 60% damage after the bounce, and it bends towards a machine near its new path.
- Steady Hand: a bullet every 0.065 s, each climbing exactly 1.5°. The aim only sinks back once the fan is over.
- Golden Bullet: 3.5 times the damage. Silver: 2.5 times, and the ammo counter turns white when it is next. The gold one is never announced.
- Golden Weak Point: twice as much again. Chain: 75% of the golden damage, up to 16 m.
- With two guns, each has a Golden Bullet in the same place, so they come one right after the other. A reload loads both guns and picks a new place, again the same for both. The silver ones follow the same way. Fanning fires both cylinders.
- Right click: Sniper zooms, Fanning fans. Golden Bullet leaves it free.
- Steady hand kicks the aim straight up, and the player pulls the mouse straight down to hold it on target.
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

### Deadeye: Dodge Roll (not built)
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

## Utility upgrades
Shared across all classes. These have no levels or branches.

| Upgrade | What it does |
|---|---|
| **Double jump** | A second jump in the air |
| **Melee knockback** | Melee pushes enemies back |
| **Finisher** | Melee finishes off low-health enemies and heals you more |
| **Revive** | On death, return to 1 health and be invulnerable for 3 seconds. Works once per run |
| **Momentum** | Kills reduce the movement skill's cooldown |
| **Overhealth** | Using the movement skill grants temporary extra health |
| **Shield** | A shield that recharges independently of health |
| **Timed reload** | A well-timed press during a reload makes it faster |
| **Block** | Melee nullifies or deflects projectiles, on a cooldown |

Notes
- Reading: each can be owned once, and all of them can be owned together.
- Reading: Finisher's "low health" means the enemy's health, not yours.
- Reading: melee knockback moves Scrappers and Gunners, not big machines.

## Stats upgrades
Shared across all classes. Every card is a random trade-off: it raises one stat and lowers a different one. Cards stack.
The two stats are rolled separately, never as set pairs, and never the same stat twice on one card.

Raises are about 50% bigger than lowers, and both stay small so Stats never outshines the other categories.
The list of stats and the exact amounts are proposals, except weapon damage.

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
