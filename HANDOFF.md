# Hand-off

Written 30 December 2026, for whoever picks the project up next. Updated the same day, after Deadeye's Dual Wield tree.

fk-fps is a single-player roguelike FPS for desktop browsers. Play it at https://c-crescent.github.io/fk-fps/.
[DESIGN.md](DESIGN.md) holds the design, [UPGRADES.md](UPGRADES.md) the upgrade ideas and their settled numbers, [README.md](README.md) the commands and folders. This page only covers where things stand and what those files do not say.

## Where it stands
**A full run works**: 9 waves over 3 rooms, a card after each wave, then the Kestrel boss. Beating it wins the run, and E on the win screen carries on into cycle 2.

| Part | State |
|---|---|
| Machines | Scrapper, Gunner, Stomper, Ram, Mortar, Kestrel (boss) |
| Rooms | 3 rooms and the boss arena, with a pit and shock tiles |
| Vector | Complete: rifle, dash, grenade, and all three upgrade trees |
| Deadeye | Starting kit (revolver, dodge roll, dual wielding) and the Revolver and Dual Wield trees. Its Movement cards give plain improvements for now |
| Utility and Stats cards | Complete, shared by all classes |
| Reaver | Not started |
| Cycle 2 | First playable version, on a branch: Squib, Lancer, Magnet, 9 waves and the Adder boss. The owner has not reviewed its design or numbers |

With cycle 2, all 430 tests and the three browser checks passed.

**Not yet confirmed by a person:** how Deadeye and its upgrades feel and sound, how damage fall-off plays for both classes, how long the Kestrel fight lasts with upgrades, and the real frame rate of the latest build on the two target computers.

## Next
1. **Deadeye's Dodge Roll tree** (Double Roll, Protected, Slam). Fully designed in UPGRADES.md.
2. Reaver, which needs design first.
3. Cycle 2: the owner's changes after playing it. Still missing: the Adder as a normal enemy, which cycle 3 needs.

Open question: should shock tiles react to machines as well? They react only to the player now.

## Latest decisions
- Every gun loses damage over distance now, Vector's rifle too. The Dual Wield tree's rules, numbers and readings are in UPGRADES.md; `tests/dual.test.ts` prints how strong each path is.
- The Revolver tree's numbers are first guesses. A test prints the sustained damage of every path next to the plain revolver.
- Readings in the Revolver tree that the owner has not confirmed: the scope is held, not toggled; Charged Shot starts over after each shot; the next silver bullet is shown, the golden one never.
- The Kestrel's weak points are its two gun pods, so one can always be hit. Its health as a boss went from 6000 to 9000 at the same time. The owner called this fine for now.
- Its laser follows the player at 18° per second for 1.8 s. Moving on or using a pillar avoids it.
- "Heavy" is the default rifle sound. The other eight are still in the menu under Settings.
- Deadeye's numbers are first guesses, set so that damage over time matches the rifle (147 and 149 per second). All of them are in the tuning panel (T).

- Cycle 2 was built from a design the owner has not approved, so every rule and number in it is a first guess. `f.wave` counts bosses (10 is the Kestrel, 20 the Adder); players see `waveNumber(f.wave)`. The waves are the `PLAN` table in `src/content/machines.ts`; "Start in" in the menu jumps to any room of it, with as many random cards as a run would have by then (`startAt` in `src/content/rooms.ts`).
- The Adder's body follows the exact path of its head. Its head can only turn so far from its neck and backs out when wedged, or segments would overlap. `tests/adder.test.ts` measures this and prints how long the fight takes.

## Rules that are easy to break
- Every machine is always vulnerable. No bonus damage during openings; weak points are the only bonus.
- Every attack has a visible and audible warning and can be dodged. Big attacks take turns.
- Every wave has at least one melee machine and one that shoots straight. No dead air during a wave.
- The page makes no network requests and must work opened straight from disk. New sounds or images have to be bundled.
- `src/sim` must not touch graphics or the browser, and must use its own seeded random numbers. Replays are tested to be identical.

## How to add an upgrade tree
1. Put the cards in the class's trees in `src/content/upgrades.ts` (`TREES` for Vector, `DEADEYE_TREES` for Deadeye). The offers in `src/sim/build.ts` then pick them up.
2. Add the effects. Weapons: `src/sim/rifle.ts`, `src/sim/revolver.ts`, which builds on it, and `src/sim/weapon.ts` for timing and ammunition. Movement: `src/sim/moves.ts`. Special: `src/sim/special.ts` for the grenade and `src/sim/dual.ts` for dual wielding.
3. The menu's "Try a…" lists fill themselves from the class's trees; an empty tree has no list.
4. `tests/deadeye.test.ts` expects that Deadeye is offered tree cards only for its weapon and special, and the browser check expects no movement list. Change both with the next tree.

A class's own numbers replace Vector's in `kitNumbers` (`src/content/kits.ts`), so `damage` means revolver damage while Deadeye is played. Stat upgrades then work for every class without extra code.

## Working on it
- `npm test`, then `npm run build` and `npm run test:browser`. The browser check tests the built page, so build first. Run the two suites one after the other: together they overload a 4-core machine and time out.
- `node tests/browser-check.mjs range` runs one part of the browser check. The others are `fight` and `run`. Screenshots go to `test-output`.
- Pushing to `main` tests and deploys, in one to two minutes. The owner tests on the live page and has asked for work to go straight to `main`, without pull requests.
- Frame rates measured in a container use software drawing and say nothing about real speed. Use the stress test in the menu on a real computer.
- Sources and licences of the recorded gunshots are in `src/assets/guns/SOURCES.md`. All are CC0.
