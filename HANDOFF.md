# Hand-off

For whoever picks the project up next. Last updated for version 0.4.1, 1 January 2027.

fk-fps is a single-player roguelike FPS for desktop browsers. Play it at https://c-crescent.github.io/fk-fps/.
[DESIGN.md](DESIGN.md) holds the design, [UPGRADES.md](UPGRADES.md) every upgrade and its numbers, [CHANGELOG.md](CHANGELOG.md) what each version contains, [README.md](README.md) the player guide, commands and folders. This page only covers where things stand and what those files do not say.

## Where it stands
**Version 0.4.1 is the current release.** The owner wants any tweaks to it as patches (0.4.1 and so on). The owner stays open to changing anything. A full run works: 9 waves over 3 rooms, a card after each wave, then the Kestrel boss. Beating it wins the run, and E on the win screen carries on into cycle 2, then 3.

| Part | State |
|---|---|
| Machines | Cycle 1: Scrapper, Gunner, Stomper, Ram, Mortar, Kestrel (boss) |
| Rooms | 3 rooms and an arena for each boss, with a pit and shock tiles |
| Vector | Complete: rifle, dash, grenade, and all three upgrade trees |
| Deadeye | Complete: revolver, dodge roll, dual wielding, and all three upgrade trees |
| Utility and Stats cards | Complete, shared by all classes |
| Reaver | Built: shotgun, Blink, Reap, and all three upgrade trees. The Shotgun tree (Shield, Sword, Double) and the Blink tree (Burst, Delayed, Extra Charge) are the owner's own design; the owner has not reviewed the rest |
| Tinker | Built: flamethrower, turret, drone and all three trees, from the owner's list. Its numbers and the readings in UPGRADES.md are not reviewed |
| Cycle 2 | Squib, Lancer, Magnet, 9 waves and the Adder boss. The owner has playtested the Adder and had it changed; the rest and the numbers are not reviewed |
| Cycle 3 | Scorcher, Sniper, Shrike, 9 waves and the Swordmaster boss. The owner asked for the three kinds and the boss by what they do; names, looks, waves and numbers are first guesses, not reviewed. New in 0.4 |

Version 0.4.1 passes all 725 tests and the five browser checks.

**Not yet confirmed by a person:** whether full runs with each class are fair and make you want another, how Deadeye and its upgrades feel and sound, how damage fall-off plays for both classes, how long the Kestrel fight lasts with upgrades, and the real frame rate of the latest build on the two target computers.

## Next
Changes from the owner's playtests of 0.3. Balance is on hold until the owner brings it up. Built from proposals the owner has not confirmed: cycle 2 apart from the Adder changes below, Reaver's Reap tree, and the numbers, some names and the listed readings of its Shotgun and Blink trees (UPGRADES.md). Double is by far its strongest variant against the Kestrel. Not started: the Adder as a normal enemy, which cycle 3 should have by the rules in DESIGN.md but the rooms with ramps and pits are too small for it; unlocks for upgrades; and stage 5 of DESIGN.md (saved runs, music and the Windows app are built).

Open question: should shock tiles react to machines as well? They react only to the player now.

## Latest decisions
- **New hazards** (the owner asked for more without naming any: the three kinds, where they stand and their numbers are not confirmed). `src/sim/hazards.ts` runs shock tiles, drums, vents and saws; `World.victims` says whom they can hit and how. A drum does not know weapons: `notice` reads the step's events (`hitWall`, `flame`, `melee`, ...) and `World.blast` reports every explosion through `reach`. A new weapon that lands without one of these events has to be added to `notice`. Machines walk around drums, which are in their path maps, but not around vents and saws, so you can lead them in.
- **Music** (0.3). The owner picked "Machine yard" out of six samples; when it changes and how loud it is are not confirmed. The song is code in `tools/music`; `node tools/music/build.cjs` renders it to six layers in `src/assets/music`, all of one length, so they loop together. In `src/platform/music.ts`, `Director` decides the moment (cards, three steps of a wave, two of a boss) and `Music` mixes the layers, always on the next bar. It adds about 4 MB to the built page.
- **Hands** (the owner's ask; how they look, the gestures and the missing stocks are not confirmed). `src/render/hands.ts` is the hand itself: one skinned mesh, mirrored for the left, with finger shapes in `SHAPES` and each class's colours in `CLOTHES`. `src/render/grips.ts` decides what the hands do: where they hold each weapon, the reloads (`MOVES` for the gun, `RIFLE`, `REVOLVER` and `SHOTGUN` for the hand and `KNOCKS` for what you feel, all along the reload's progress, so any reload speed fits; the owner gave Overwatch's reloads as the model: the revolver follows Cassidy's, the rifle Soldier: 76's and Baptiste's, the shotgun Ashe's. The gun snaps into a strong pose, holds it while the hand works, and is back at rest well before the end; it stays right of the crosshair. After loading, the revolver has one single move back: the owner called more a jerk. The shotgun gets one shell per missing round, `pushes`; with a shield it is dropped for a new one, both the owner's ask. The reload time does not depend on any of this) and the left hand's gestures. A new weapon needs an entry in `TRIGGER` and `SUPPORT`; the revolver has none in `SUPPORT`, because the owner wants it held with one hand (the left one only comes up to load it, which is not confirmed); what is thrown is always fetched from below the screen first (the owner's ask); a new thing to throw calls `gun.sign('throw', ...)` in `react` (`view.ts`). It is all for show: the simulation throws at once, and `leaveHand` draws the thing on its way from the hand for the first 0.4 s. One sword is held up and out to the right, cuts to the bottom left, waits there, and comes back up as a backhand, the hand turned 180 degrees so that only its back shows; each cut first draws back past the resting pose, `cock`, for momentum: the owner's picture and words (`swords.ts`). A left hand with nothing to hold stays below the screen (the owner's ask). `tests/hands.test.ts` checks that nothing crosses the crosshair.
- **Reload sounds** (the owner's own recordings, cut up). `cues()` in `src/platform/reloads.ts` says which cut plays at which part of a reload. Its moments follow `src/render/grips.ts`, so change them together; the shells already come from `pushes()`.
- The Railgun's hitbox grows with its charge (the owner's ask; the 0.5 m at full charge and the readings in UPGRADES.md are not confirmed). `wide` in `src/sim/rifle.ts` tries the centre line first, then wider and wider balls. The streaks (`sheath` in `src/render/effects.ts`) are drawn exactly as far out as it hits.
- **Saved runs** (0.3; the choices are not confirmed by the owner). `World.checkpoint` (`src/sim/run.ts`) is the run after the last cleared wave, as plain data. `main.ts` stores it whenever it changes, on pause and when the page closes. Never the middle of a fight: you come back to the start of the wave, with the lower of your health then and now, so that closing the page never undoes a bad wave. Build and card dice are saved, so the same cards come. Death or beating the Adder deletes it. A new run replaces it only once its first wave is cleared. Runs with "Try" or "Start in" are not saved. Anything new that lasts from wave to wave has to go into `RunState` and `readRun`, or it is lost on coming back; `tests/saves.test.ts` compares a run that is reopened all the time with one that is not. Renaming or removing an upgrade makes saves that own it unreadable, and they are dropped.
- The owner picked "Solid" out of three picture styles for the upgrade cards. All pictures are in `src/ui/pictures.ts`, built from shared parts (`bot`, `you`, `turret`, `boom`, ...) with colour classes that follow Dark and Light. `Build.fit` in `src/sim/build.ts` decides what a card says about your build. `tests/cards.test.ts` fails when an upgrade has no picture.
- **The Tinker** (`src/content/tinker.ts`) has its own files in `src/sim`: `flamethrower.ts` (with the hammer), `turrets.ts`, `drones.ts` and `summons.ts`, what machines can hit besides you. `fire.ts` holds burning, shared with Deadeye. `src/render/tinkers.ts` draws all of it. The fuel is the weapon's magazine with `tank` on.
- `m.quarry` is the turret or drone a machine goes for, chosen in `divert` in `src/sim/fight.ts`. A new machine attack has to hurt summons too: use `ctx.summons` as the others do. `tests/tinker.test.ts` checks this for each kind.
- Missile Volley (`src/sim/volley.ts`) replaced the Shoulder Turret. Automated helpers belong to the Tinker. The volley's numbers are first guesses (UPGRADES.md).
- The owner's unlocks: Vector from the start, and each Kestrel kill unlocks a random class that is still locked. Every class in `KITS` (`src/content/kits.ts`) apart from `STARTER` is in the draw, so a new class joins it by being added there. The unlocked classes are kept in the browser. Runs started with "Try a…" or "Start in" do not count (not confirmed by the owner). Upgrades have no unlocks.
- The owner picked the Night yard style for 0.2. It has two halves: `src/content/looks.ts` for the rooms and light, and the blocks at the top and end of `src/ui/style.css` for the interface. Room data keeps the light theme's colours; the dark look swaps them. New machine parts should use `flat()` from `rig.ts`, or they vanish in the dark.
- The rows at the crosshair are in `src/ui/reticle.ts`. The owner's rules: one thing per row, and no upgrade may hide or move an ability's cooldown there. So above is the right mouse button, below is Shift, a reload is a circle of its own (as in Deadlock), Q stays in its corner, and every shield is one thin blue line right above your red health bar (`src/ui/shield.ts`, the owner's pick). `tests/reticle.test.ts` checks this for every build. How see-through they are is `--rest`, `--busy` and `--ready` at the end of `style.css`.
- Every testing tool is in the menu's Debug panel (button under Settings), and so are the keys T and F. While it is closed its options have no effect, except values already changed in the tuning panel. "Play every class" there ignores the unlocks.
- Small machines have a path map of their own again (`clearance` 1.6 in `nav.ts`), so Scrappers and Squibs follow the player under a ramp. With one map for all of them, that was a safe place to stand.
- 36 simulated Deadeye runs and three in the browser, with mixed builds, found no fault in the new tree. Free Reload is the strongest branch by far (waves about 20% faster, about half the damage taken); the owner has not decided whether that is too much.
- Machines used to stop right above a player who stood beside a ramp or under a bridge. The paths no longer lead down through a floor; `tests/rooms.test.ts` checks the places where it happened.
- The Dodge Roll tree's readings and numbers are in UPGRADES.md and not confirmed by the owner. The main ones: a stun or a launch breaks off attacks that are still warnings, a stunned machine is immune for 3 s afterwards, and the Kestrel cannot be stunned.
- Every gun loses damage over distance now, Vector's rifle too. The Dual Wield tree's rules, numbers and readings are in UPGRADES.md; `tests/dual.test.ts` prints how strong each path is.
- The Revolver tree's numbers are first guesses. A test prints the sustained damage of every path next to the plain revolver.
- Fanning (the owner's ask): no cone, every bullet goes where the crosshair is and kicks the aim in a random direction; Tight Cone only makes the kicks smaller. That the bullets follow each other like Steady Hand's, and the size of the kicks (set to be about as accurate as the old cones), are not confirmed.
- Readings in the Revolver tree that the owner has not confirmed: the scope is held, not toggled; Charged Shot starts over after each shot; the next silver bullet is shown, the golden one never.
- The Kestrel's weak points are its two gun pods, so one can always be hit. Its health as a boss went from 6000 to 9000 at the same time. The owner called this fine for now.
- Its laser follows the player at 18° per second for 1.8 s. Moving on or using a pillar avoids it.
- "Heavy" is the default rifle sound. The other eight are still in the menu under Settings.
- Deadeye's numbers are first guesses, set so that damage over time matches the rifle (147 and 149 per second). All of them are in the tuning panel (T).

- Cycle 2's rules and numbers are first guesses, apart from the owner's Adder changes below. `f.wave` counts bosses (10 is the Kestrel, 20 the Adder); players see `waveNumber(f.wave)`. The waves are the `PLAN` table in `src/content/machines.ts`; "Start in" in the debug menu jumps to any room of it, with as many random cards as a run would have by then (`startAt` in `src/content/rooms.ts`).
- After the owner's first playtest of the Adder: its halves are two machines with their own health and health bar (`mate` in `src/sim/adder.ts`, `bosses` in `src/sim/fight.ts`), and it splits the moment it falls to 30%, breaking off its attack. It plants shock traps (`src/sim/traps.ts`) that creep towards the player, stun, hurt at any height and pull you out of the air.
- **The Swordmaster** (0.4.1, the owner's ask: a slim machine with nothing ethnic about it, and the moves swipe, wave slash, dash, cyclone and Threshold). Not confirmed: all numbers; that Threshold comes as a skill first and stays on for good below 30%; that a swipe does not give it away (the owner said "a skill that isn't dash", and called the swipe a normal attack); that a dash still cuts whoever is in its way. Its waves (`src/sim/cuts.ts`) and dashes are aimed in all three directions, `aim` in `src/sim/swordmaster.ts`. The cyclone went from 7.5 to 4 m/s, because the owner asked for a slow one. It is slim, so it says `heavy` in its shape; ask `isHeavy`, not the radius. The outline is drawn from `corner`, `depth` and `rim` in `src/render/swordmasters.ts`.
- Cycle 3: waves 21 to 30 as `f.wave` counts them. Floor fans and lanes are `Machine.fan` (drawn by `src/render/fans.ts`), the Swordmaster's waves are `src/sim/cuts.ts`. `BOLDEST` in `src/sim/fight.ts` keeps the number of attackers at once from growing past cycle 2. Birds take turns of their own (role `air`). `tests/cycle3.test.ts` checks that every attack hurts and can be dodged on foot.
- Helpers keep coming in all boss fights, up to 7 at once, and some of them shoot. The owner asked for this after outrunning the old, melee-only ones. Trap and helper numbers are first guesses; all are in the tuning panel (T).
- The owner asked for a bigger, longer Adder: 12 segments, about 31 m. Its body stays 1.15 m high on purpose, because an ordinary jump has to clear it to get out of the coil; only the head is higher. The coil's radius fits the body's length, so the ring just closes.
- The Adder's body follows the exact path of its head. Its head can only turn so far from its neck and backs out when wedged, or segments would overlap. `tests/adder.test.ts` measures this and prints how long the fight takes.

- `player.lure` in `src/sim/player.ts` makes machines go for a place instead of the player: the Reaver's Illusion and Vanish. A new machine should aim at `prey(ctx)` in `src/sim/machine.ts`, never at the player directly, so that this and Afterimage work on it.

## Rules that are easy to break
- Every machine is always vulnerable. No bonus damage during openings; weak points are the only bonus.
- Every attack has a visible and audible warning and can be dodged. Big attacks take turns.
- Every wave has at least one melee machine and one that shoots straight. No dead air during a wave.
- Keys can be changed (`src/platform/keys.ts`), so never write a key's name in a text. Upgrade texts use placeholders such as `{movement}` or `{alt}`, and whatever shows them passes them through `say`. In the page, `data-key` and `data-keys` fill in the name. `tests/keys.test.ts` checks the upgrade texts.
- The page makes no network requests and must work opened straight from disk. New sounds or images have to be bundled.
- `src/sim` must not touch graphics or the browser, and must use its own seeded random numbers. Replays are tested to be identical.

## How to add an upgrade tree
1. Put the cards in the class's trees in `src/content/upgrades.ts` (`TREES` for Vector, `DEADEYE_TREES` for Deadeye). The offers in `src/sim/build.ts` then pick them up.
2. Add the effects. Weapons: `src/sim/rifle.ts`, `src/sim/revolver.ts`, which builds on it, and `src/sim/weapon.ts` for timing and ammunition. Movement: `src/sim/moves.ts` for how the player moves, `src/sim/roll.ts` for what Deadeye's roll does to everything else. The Reaver has its own files: `src/content/reaver.ts`, `src/sim/shotgun.ts`, `src/sim/arms.ts` for what its left hand holds, `src/sim/blink.ts` and `src/sim/reap.ts`. So does the Tinker (see above). Special: `src/sim/special.ts` for the grenade and `src/sim/dual.ts` for dual wielding.
3. Draw a picture for every card in `NODES` (`src/ui/pictures.ts`), under the id of its tree node.
4. The debug menu's "Try a…" lists fill themselves from the class's trees; an empty tree has no list.

A class's own numbers replace Vector's in `kitNumbers` (`src/content/kits.ts`), so `damage` means revolver damage while Deadeye is played. Stat upgrades then work for every class without extra code.

## How to release a version
1. Add the version to the top of `CHANGELOG.md`, set it in `package.json` (`npm version --no-git-tag-version`), and update the download link in `README.md`.
2. Run both test suites, push to `main`, and wait for the deployment.
3. Nothing else: do not make the release by hand. `.github/workflows/desktop.yml` sees a version in `package.json` that has no release, builds and checks everything, and publishes it with the changelog entry as its notes. It attaches the offline page, the Windows installer and `update.json`. If a release with that tag already exists, it does nothing, and installed apps do not get that version.

## The Windows app
`desktop` is a small Electron app that plays the same single HTML file. The owner wants it for Windows only; on a Mac the game stays in the browser.
- **Updates.** At the start and every hour it reads `update.json` from the latest release, fetches that version's HTML file (about 10 MB), checks it against the SHA-256 in there, and offers "Restart to play" in the menu. Otherwise the new version plays from the next start. Only releases reach the app, not every push to `main`.
- **A bad version.** If a fetched game starts twice without reaching its menu, the app goes back to the game it was installed with and waits for a newer one.
- **The app itself** (Electron, `main.cjs`, `preload.cjs`) does not update. When a game needs something new from it, raise `SHELL` in `updates.cjs`: older apps then show "Download the new app" instead of fetching that game. Do the same to hand out an Electron security update.
- **Saves** live under the address `game://fk-fps/`, which must never change. They are apart from the browser's.
- **No certificate,** so Windows SmartScreen may warn about the installer. The updates do not trigger that.
- **Trying it:** `npm run build`, then in `desktop`: `npm ci`, `npm run pack`, `npm run check`. The check runs the packaged app through a whole set of updates. In a container: `npm run pack -- --linux` and `xvfb-run npm run check`.
- The game's side is `src/ui/desktop.ts`; in a browser it does nothing.

## Working on it
- `npm test`, then `npm run build` and `npm run test:browser`. The browser check tests the built page, so build first. Run the two suites one after the other: together they overload a 4-core machine and time out.
- `node tests/browser-check.mjs range` runs one part of the browser check. The others are `fight`, `run`, `saves` and `settings`. Screenshots go to `test-output`.
- Pushing to `main` tests and deploys, in one to two minutes. The owner tests on the live page and has asked for work to go straight to `main`, without pull requests.
- Frame rates measured in a container use software drawing and say nothing about real speed. Use the stress test in the debug menu on a real computer.
- Sources and licences of the recorded gunshots are in `src/assets/guns/SOURCES.md`. All are CC0.
