# Upgrade ideas

Notes for stage 3. Nothing here is built yet. Items marked "Reading" are interpretations, not decisions.

## Offers
- A run is 3 rooms of 3 waves, then a boss, so there are 9 upgrade choices before the boss.
- After each wave, 3 of the 5 categories are offered: Weapon, Special, Movement Skill, Utility, Stats.
- No category goes 3 waves without being offered.

## Classes
Each kit is a class with its own upgrade tree. Focus: finish Vector first; the others come later.
- **Vector**: starts with the Rifle, Dash and Grenade.
- **Deadeye**: the Revolver class.
- **Reaver**: the Shotgun class.

## Weapon upgrades
Every weapon has 3 variants, all straight upgrades. Each variant branches into 3 more.
After those 2 levels, the Weapon category offers statistics improvements instead.

A Weapon card shows one variant. If you do not take it, the next Weapon card is guaranteed to show a different one.
- Reading: the same goes for level 2, and all three are shown before any repeats.

### Rifle
| Level 1 | What it does | Level 2: one of |
|---|---|---|
| **Railgun** | Rifle hits charge a railgun, fired with right click | **Fork**: the shot forks to enemies behind the target |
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
- Right click currently triggers the Dash Jump as well as Shift. It has to become the weapon's button.
- Reading: Fork splits towards several enemies behind the first; Pierce carries on in a straight line.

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
- The game today steers the dash with the movement keys. That becomes Steered Dash, so the basic Dash goes straight.
- Today's dash lasts 1 second and covers 15 m. The basic Dash has to be shorter for Farther Dash to matter.
- The playable build keeps the Dash Jump until upgrades exist.
- Reading: Weapon's card rules (one variant shown, a different one next time, statistics after level 2) apply here too.
- Reading: jet pack fuel refills on the ground.
- Reading: dashing into a wall carries on up it for the distance left in the dash, and over the top if it reaches it.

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
Shared across all classes. Every card is a trade-off: it raises one thing and lowers another. Cards stack.
The list and its numbers are proposals, not confirmed.

| Card | Raises | Lowers |
|---|---|---|
| **Glass Cannon** | Weapon damage +20% | Max health -15 |
| **Heavy Plating** | Max health +30 | Run speed -6% |
| **Light Frame** | Run speed +10% | Max health -10 |
| **Scavenger** | Health per kill +40% | Max health -10 |
| **Deep Magazine** | Magazine size +35% | Reload speed -15% |
| **Quick Hands** | Reload speed +25% | Magazine size -15% |
| **Hair Trigger** | Fire rate +25% | Weapon damage -10% |
| **Heavy Rounds** | Weapon damage +25% | Fire rate -10% |
| **Sharpshooter** | Weak point damage +30% | Damage elsewhere -10% |
| **Restless** | Movement skill cooldown -20% | Special cooldown +15% |
| **Demolitionist** | Special cooldown -20% | Movement skill cooldown +15% |
| **Brawler** | Melee damage and reach +35% | Reload speed -10% |

Notes
- Reading: the gain is always bigger than the loss, so taking a card is never a step back.
- Reading: every stat has a floor, so stacking one card cannot break a run. Max health stops at 50, above the hardest single hit (30).
- Statistics improvements from finished Weapon, Special and Movement Skill trees have no downside. Only this category trades.
