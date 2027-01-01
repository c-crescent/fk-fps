# fk-fps

A roguelike first-person shooter in the browser. You fight through rooms of machines by reading their attacks and answering with movement. Every kill heals you, and after every wave you choose an upgrade.

**[Play it here](https://c-crescent.github.io/fk-fps/)** on a desktop computer with a mouse and keyboard. There is nothing to install.
For offline play, download `fk-fps-0.4.2.html` from the [0.4.2 release](https://github.com/c-crescent/fk-fps/releases/tag/v0.4.2) and open it in your browser.

**Windows app:** download the installer, `fk-fps-windows.exe`, from the [latest release](https://github.com/c-crescent/fk-fps/releases/latest). The app gets new versions of the game by itself and keeps your progress. It has no certificate, so Windows may warn you the first time: choose "More info", then "Run anyway". Progress from the browser does not carry over.

This is version 0.4.2. The game is still changing, and many of its numbers are first guesses. [CHANGELOG.md](CHANGELOG.md) lists what is new and what is known to be unfinished.

![Machines closing in, in room 1](docs/fight.png)

## A run
1. Pick a class. Vector is open from the start.
2. Clear 3 rooms of 3 waves. After each wave you choose 1 of 3 upgrade cards.
3. Beat the Kestrel, a flying gunship. That wins the run.
4. Start over, or press **E** to carry on into cycle 2 with the same build: nine harder waves with new machines, then the Adder, a mechanical snake. Another **E** leads to cycle 3 and the Swordmaster. Beating it ends the run.

If you die, you start again without your upgrades. Each Kestrel you destroy unlocks a random class. Unlocked classes stay open; your browser remembers them.

Your run is saved after every wave, so you can close the page and choose "Continue saved run" later. You start the wave you were in again, with the health you left with at most. There is one saved run; a new run replaces it once you clear its first wave.

![Three upgrade cards after a wave](docs/cards.png)

## Controls
| Key | What it does |
|---|---|
| W A S D | Move |
| Mouse | Aim; the left button fires |
| Space | Jump |
| Shift | Movement skill: dash, dodge roll or Blink. The Tinker sends the drone |
| Q or G | Special: grenade, dual wielding, Reap or turret |
| E, V or wheel click | Melee |
| R | Reload |
| Right mouse | Weapon upgrade, once you have one that uses it |
| 1 and 2 | Shotgun and sword, or flamethrower and hammer, once you have that upgrade |
| 1, 2, 3 | Choose an upgrade card |
| Esc | Pause and menu, with your current upgrades |

These are the defaults. Settings > Keys changes them, apart from Esc and the card numbers.

## Classes
| Class | Weapon | Movement (Shift) | Special (Q) | Unlocked by |
|---|---|---|---|---|
| **Vector** | Automatic rifle | Dash along the ground | Grenade | Open from the start |
| **Deadeye** | Revolver: one hard, exact shot per click | Dodge roll | A second revolver for 5 seconds | A Kestrel kill |
| **Reaver** | Shotgun: deadly up close | Blink: a short teleport that passes through machines | Reap: 5 seconds of half damage, healing from the damage you do | A Kestrel kill |
| **Tinker** | Flamethrower: short reach, hits everything in front of you, refuels by itself | No movement skill: sends your drone at a machine | A turret that stays until it is destroyed | A Kestrel kill |

Each class has its own upgrade trees for weapon, movement and special. Each tree has three variants, and each variant has three branches. Utility and Stats cards are shared by all classes. [UPGRADES.md](UPGRADES.md) describes every card.

## Machines
Every attack has a warning you can see and hear, and every attack can be dodged. Machines can always be hurt, and hits on the weak point do more damage.

| Machine | From wave | What it does | What to do | Weak point |
|---|---|---|---|---|
| Scrapper | 1 | Runs at you and lunges | Back away, or strike first | Head |
| Gunner | 1 | Winds up and fires a fast, straight shot | Keep strafing | Head |
| Stomper | 3 | Slams down and sends a ring along the floor | Jump over the ring | Core on the front |
| Ram | 6 | Marks a lane, then charges down it | Step sideways out of the lane | Engine on the back |
| Mortar | 9 | Shells marked circles over cover | Leave the circles; get close to it | Cannon on top |
| **Kestrel** | Boss after wave 9, a normal enemy from wave 10 | Gun bursts, cluster bombs and, as a boss, a laser | Keep moving, leave the circles, use the pillars | Gun pods under the wings |
| Squib | 12 | Runs up to you, stops and explodes | Get out of its circle. Shot early, its blast hurts only the machines around it | Canister on its back |
| Lancer | 15 | Aims a line where you are heading, locks it, then fires | Stop or turn back once the line locks | Head |
| Magnet | 18 | Drags you in, then bursts | Run straight away, or get something solid in between | Coils on its sides |
| **Adder** | Boss after wave 18 | Broadsides, strikes, coils around you and plants shock traps. Splits in two at 30% health | Sidestep strikes, jump over its body to leave the coil, stay away from the traps | Vents along its back |
| Scorcher | 19 | Walks up slowly and sweeps a wide flame after you | Back out of its reach, or run round behind it | Fuel tank on its back |
| Sniper | 22 | From far away, a line creeps after you, blinks, and the shot hits at once | Keep running one way, or get behind something | Head |
| Shrike | 25 | A drone bird that circles overhead, marks a spot and dives at it | Leave the circle; shoot it while it is stuck in the floor | Head |
| **Swordmaster** | Boss after wave 27 | A slim machine with a sword. Swipes up close, sends big waves straight at you, spins slowly after you, and dashes until it is in range, even up into the air. Threshold leaves only its outline and lets it teleport. Draws a second sword at 30% health | Sidestep the waves or take cover, walk away from the spin, back off from swipes, look for the outline | Head |

## Hazards
Everything in the room that hurts you is marked in yellow, and it hurts the machines too. The boss arenas have none.

| Hazard | Where | What it does | How to use it |
|---|---|---|---|
| Fuel drum | Every room | Burns for 0.8 s once you hit it or an explosion reaches it, then blows up. The circle shows how far | Shoot it when machines are close to it. New drums come with every wave |
| Steam vent | Room 2, and rooms 1 and 3 from cycle 2 | Hisses for 0.9 s, then throws you up for 10 damage | Ride it up to the high ground, or cross while it rests |
| Saw | Room 3, and every room from cycle 2 | A blade runs back and forth in its slot | Jump over it, or lead machines across |
| Shock tile | Rooms 2 and 3 | Goes off shortly after you step on it | Keep moving, and leave it to the machines behind you |
| Pit | Room 3 | Falling in costs 25 health | Knock small machines in |

## Settings
- **Dark** or **Light** changes the rooms and the menus. Dark is the default.
- **High (Windows)** and **Balanced (Mac)** set resolution, shadows and effects together. If the game stutters, lower the resolution first.
- **Reticle rows** sets how clearly the two curved rows at the crosshair show: right click above, Shift below, and the reload circle between them.
- **Music** has its own volume, next to the overall one. All the way down is off.
- **Field of view** goes from 70° to 125°, measured across a 16:9 screen. The default is 100°.
- Mouse sensitivity uses the same scale as Counter-Strike.
- **Keys:** click a key, then press the new key or mouse button. If something else uses it, the two swap. Ctrl and Cmd cannot be used, because the browser closes the page on Ctrl+W.
- **Debug** opens the testing tools: a target range, a live tuning panel (T), frame stats (F), a stress test, and ways to start with any class, upgrade or room. Runs that use "Try" or "Start in" do not count towards unlocks.

## Development
TypeScript, Three.js, Rapier and Vite. There is no server, and the game makes no network calls; only the Windows app looks for updates, on GitHub.

    npm install
    npm run dev            # play while developing
    npm run build          # makes dist/index.html, a single file that also opens straight from disk
    npm test               # game rules, collisions, replays, one minute of 30-bot chaos
    npm run test:browser   # drives the built page with real input (needs Playwright and Chromium)

The Windows app is in `desktop`; [HANDOFF.md](HANDOFF.md) says how it works.

Every push to `main` runs the tests and deploys to GitHub Pages. This needs **Settings > Pages > Source** set to **GitHub Actions** once.

| Folder | Contents |
|---|---|
| `src/content` | Room layout, upgrades and every feel value (data only) |
| `src/sim` | The game itself at 120 steps per second; no graphics or browser code |
| `src/render` | Three.js scene, effects, gun |
| `src/platform` | Input, sound, music, settings, frame timing |
| `desktop` | The Windows app around the game, and its updates |
| `tools/music` | The song as code, and the script that renders it |
| `src/ui` | HUD, tuning panel, reports |

To make tuned values permanent, use **Copy values** in the tuning panel and update `src/content/tuning.ts`.

| Document | Contents |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | What each version contains |
| [DESIGN.md](DESIGN.md) | The design: rules, runs, machines, bosses, rooms and stages |
| [UPGRADES.md](UPGRADES.md) | Every upgrade, its numbers and the open readings |
| [HANDOFF.md](HANDOFF.md) | For developers: current state, decisions, and how to add to and release the game |

## Credits
Models, the music and most sounds are generated in code. The recorded gunshots are CC0, see [SOURCES.md](src/assets/guns/SOURCES.md). The normal hit sound is CC0 too, and the weak-point hit sound was supplied by the owner, who cleared it for release; see [SOURCES.md](src/assets/SOURCES.md). The reload sounds are cut from Pixabay recordings, see [SOURCES.md](src/assets/reloads/SOURCES.md). The Big Shoulders font is under the SIL Open Font License.
