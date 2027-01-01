# Changelog

## 0.4.2 (1 January 2027)
An animation pass for the machines and for your own hands and weapons. [Play it here](https://c-crescent.github.io/fk-fps/) in a desktop browser; the Windows app updates itself.

### What is new
- **Machines animate their attacks more clearly.** Weak points stay pale while the charge glow moves to separate parts (lamps, bands, coils, barrels). Windups have real poses: the Scrapper coils and stretches its lunge, the Stomper's legs bend and splay and slam with squash, the Ram's wheels show their spin and rear onto its axle, the Mortar pumps a breech, the Gunner braces its tripod, and the bosses telegraph with wingtip flex, blade trails and Threshold ghosts.
- **Every machine has idle life, spawns and flinches,** and a Finisher-ready machine pulses white. Dust, steam, sparks, muzzle puffs and smoke use pooled effects.
- **First-person feedback:** the trigger finger pulls in, guns kick and chatter, the rifle bolt slides, revolver hammers move, muzzle smoke drifts and brass falls; the flamethrower pilot flickers smoothly.
- **Your viewmodel has weight:** damped sway and landing springs, idle breathing, strafe lean, a weapon-specific feel, and a camera roll with a weapon tuck for Dodge Roll, Dash and Blink. Death drops the weapon instead of cutting it out.
- **Hands move with arcs and bent fingers:** hold changes arc out and in, fingers curl in sequence, grabs open first, elbows breathe, and the left hand lags a step behind the gun.
- **Sword, shield, hammer and launcher:** sword trails fade and flash on hits, ghost blades smear the arc, hits briefly freeze and shake, two swords lag and scissor; the shield cracks, shatters, re-forms, is thrown from the hand and is caught coming back; the hammer freezes on impact; the launcher is braced by the left hand; throws wind up and follow through.
- **Fixes:** machines can no longer lose their upper body to a bad per-instance index (Gunner, Stomper and several later kinds).

### Known limits
- The new machine and first-person animations have not been checked in a full run by a person yet.
- Many numbers are first guesses, and full runs have not been balanced by playing yet. The newest are those of cycle 3 and the three hazards.
- In simulated fights, Reaver's Double is by far its strongest shotgun upgrade against the Kestrel, and Deadeye's Free Reload clears waves about 20% faster than the other roll upgrades.
- Reaver's sword cannot reach the Kestrel, so that fight is mostly for the shotgun.
- The frame rate goals, 144 fps on an RTX 4070 laptop and 60 fps on an M2 MacBook Air, have not been confirmed for this version.
- The run ends after the Swordmaster.
- The Adder does not come back as a normal enemy in cycle 3.
- Only classes unlock; every upgrade is available from the start.
- There is one saved run, kept in your browser or in the Windows app. The two do not share it.
- The Windows app has no certificate, so Windows may warn you when you install it: choose "More info", then "Run anyway".
- Desktop only, with mouse and keyboard.

## 0.4.1 (1 January 2027)
The Swordmaster, rebuilt. [Play it here](https://c-crescent.github.io/fk-fps/) in a desktop browser; the Windows app updates itself.

### What is new
- **A new look:** a slim machine whose sword grows out of its arm.
- **Wave slash:** a big wave aimed straight at you, in the air too, instead of slashes along the floor. Step aside or take cover.
- **Dash:** out of range, it dashes again and again until it has reached you, even up into the air.
- **Cyclone:** it drifts after you slowly while it spins.
- **Threshold:** it turns invisible except for its outline and teleports around you. Waves and the cyclone show it for a moment. With its second sword, at 30% health, Threshold never ends.
- **Swipes** are its normal attack whenever you are close.

## 0.4 (1 January 2027)
A third cycle with a new boss, hazards you can turn on the machines, and a Windows app. [Play it here](https://c-crescent.github.io/fk-fps/) in a desktop browser, or install `fk-fps-windows.exe` from this release.

### What is new
- **Three new hazards.** Fuel drums blow up when you shoot them, steam vents throw you up to the high ground, and saws run back and forth in slots in the floor. All of them hurt machines too. Cycle 2 adds more of them to each room.
- **A Windows app.** It gets new versions by itself and keeps your progress. Runs and unlocks from the browser do not carry over.
- **Cycle 3.** Beat the Adder and press E to carry on: nine harder waves and a new boss.
- **Scorcher,** from wave 19: a slow, sturdy flamethrower. Back out of its reach, or run round to the fuel tank on its back.
- **Sniper,** from wave 22: its line creeps after you from far away, and the shot hits the instant it fires. Keep running one way, or take cover.
- **Shrike,** from wave 25: drone birds that circle overhead and dive at you, then get stuck in the floor for a moment.
- **The Swordmaster** dashes, slashes, spins and sends slashes along the floor, and draws a second sword at 30% health.
- "Start in" in the debug menu also jumps to every room of cycle 3 and to its boss.

### Known limits
- Many numbers are first guesses, and full runs have not been balanced by playing yet. The newest are those of cycle 3 and the three hazards.
- In simulated fights, Reaver's Double is by far its strongest shotgun upgrade against the Kestrel, and Deadeye's Free Reload clears waves about 20% faster than the other roll upgrades.
- Reaver's sword cannot reach the Kestrel, so that fight is mostly for the shotgun.
- The frame rate goals, 144 fps on an RTX 4070 laptop and 60 fps on an M2 MacBook Air, have not been confirmed for this version.
- The run ends after the Swordmaster.
- The Adder does not come back as a normal enemy in cycle 3.
- Only classes unlock; every upgrade is available from the start.
- There is one saved run, kept in your browser or in the Windows app. The two do not share it.
- The Windows app has no certificate, so Windows may warn you when you install it: choose "More info", then "Run anyway".
- Desktop only, with mouse and keyboard.

## 0.3 (1 January 2027)
Music, hands you can see, saved runs, pictures on every upgrade card, and keys you can change. [Play it here](https://c-crescent.github.io/fk-fps/) in a desktop browser.

### What is new
- **Music.** An industrial track that is calm while you pick a card, builds up as a wave's machines fall, and has its own part for bosses, which grows when the Kestrel supercharges or the Adder splits. Settings > Music sets its volume.
- **You can see your hands.** Two gloved hands and forearms hold your weapons (one is enough for the revolver), with gloves in each class's own colours. The rifle throws its empty magazine out sideways and gets a new one slammed in, the revolver twirls around the finger, drops its cases and shuts on the way back down, and the shotgun takes one shell for each round that is missing and a pump. With a shield, you drop the empty shotgun and pull up a new one. A hand with nothing to hold stays out of view. The hands throw the grenade, the turret, the shield and an empty shotgun, and point the drone at its target. Grenades and turrets now visibly leave your hand; how they fly has not changed. The long guns lost their stocks, so that the right hand can be seen.
- **Every weapon has its own reload sounds,** cut from recordings and played in step with what the hands do: one shell sound for each shell.
- **A new sound for weak-point hits:** a short, hard knock in place of the two high beeps.
- **A new sound for normal hits:** a short swell of fizz, from a can being opened, played backwards.
- **The pause screen shows your build:** every upgrade you have and what it does, by weapon, special, movement, utility and stats. On a narrow window it is one line on the left.
- **Field of view** has a slider in Settings, from 70° to 125°.
- **You can change every key and mouse button** in Settings > Keys. A key that is already in use swaps places. Upgrade texts, the key signs in a fight and the Controls list name the keys you chose.
- **Runs are saved.** Close or reload the page and "Continue saved run" in the menu brings your run back: at the start of the wave you were in, or at the cards you had not picked yet. Health you lost in that wave stays lost, the cards stay the same, and death still ends the run.
- **Every upgrade card has a picture,** in one style for all four classes, Utility and Stats. A trade-off shows what it raises, with what it lowers smaller beside it.
- **Upgrade cards show how they fit your build:** the level in its tree, which of your upgrades it builds on or what it leads to, what a Utility works with, and what your changes to a stat add up to.
- What you already have is listed with pictures below the cards.
- **Fanning has random recoil instead of a cone:** the bullets leave in a quick burst, each exactly where the crosshair is, and each kicks your aim in a random direction. Tight Cone makes the kicks much smaller.
- **The Railgun's shot gets wider the more charge it has:** at full charge it also hits machines up to half a metre beside the crosshair's line. Streaks around the beam show how wide it hits.
- **A bigger cylinder no longer delays the Golden Bullet:** it is always one of the first 6 shots, or the first 5 with Silver Bullet.

### Known limits
- Many numbers are first guesses, and full runs have not been balanced by playing yet. The newest are the Railgun's width and the size of Fanning's kicks.
- In simulated fights, Reaver's Double is by far its strongest shotgun upgrade against the Kestrel, and Deadeye's Free Reload clears waves about 20% faster than the other roll upgrades.
- Reaver's sword cannot reach the Kestrel, so that fight is mostly for the shotgun.
- The frame rate goals, 144 fps on an RTX 4070 laptop and 60 fps on an M2 MacBook Air, have not been confirmed for this version.
- The run ends after the Adder. There is no cycle 3 yet.
- Only classes unlock; every upgrade is available from the start.
- There is one saved run, kept in your browser.
- The page is about 10 MB, twice the size of 0.2, mostly because of the music.
- Desktop only, with mouse and keyboard. There is no desktop app yet.

## 0.2 (31 December 2026)
A new look, a fourth class, and a clearer view of your skills and shields in a fight. [Play it here](https://c-crescent.github.io/fk-fps/) in a desktop browser.

### What is new
- **Dark by default.** The rooms, menus and in-game display are dark; Settings > Look switches between Dark and Light, and the browser remembers it. Machines get a soft outline in the dark so that their limbs stay visible.
- **A new look, Night yard:** dark blue rooms with warm ceiling lamps, a new typeface, and figures straight on the scene instead of in boxes. Light has the same layout and lettering.
- The class list says what each class carries and how to unlock it.
- **A fourth class, the Tinker.** A flamethrower that runs on fuel and refills when you stop firing, a turret you throw (Q), and a drone that fights beside you and goes where Shift sends it. Machines attack both. Its 36 upgrades include a repair hammer, a freezethrower, mortar and sniper turrets, and a second drone or turret.
- **Each Kestrel kill unlocks a random class** instead of Deadeye first and Reaver second. Classes you already have stay unlocked.
- The menu's right side has two tabs, Controls and Settings, so neither runs off a small screen.
- **Two faint curved rows at the crosshair.** Above: what the right mouse button does (railgun or Charged Shot charge, lock-on or turret, the wait for Dash Cut, Throw or Vault). Below: the Shift skill's charges, cooldown, fuel and time to press again. They show only what is not simply ready, in the same place in every build. A reload is a thin circle of its own between the rows and the crosshair, and the crosshair is red until it is done. Settings > Reticle rows makes them clearer, fainter or turns them off.
- **Your health is a red bar, with every shield as one thin blue line right above it:** the Reaver's Shield, the Shield upgrade and the Shield Drone. A used-up shield shows when it is back. Extra health is a pale piece at the end of the red bar.
- **Lock-on recharges faster:** 4 seconds after it ends instead of 7.
- **Missile Volley replaces the Shoulder Turret** as Lock-on's third upgrade. Hold the right mouse button and sweep over machines to set up to six marks, then let go to send a homing missile to each. Big machines take several. The marks fill the row above the crosshair.
- Skills show the key they are on. Kills and accuracy moved from the fight to the end screen, which now lists time, kills, melee kills and accuracy.

### Known limits
- Many numbers are first guesses, and full runs have not been balanced by playing yet. The newest are the Tinker's and Missile Volley's.
- In simulated fights, Reaver's Double is by far its strongest shotgun upgrade against the Kestrel, and Deadeye's Free Reload clears waves about 20% faster than the other roll upgrades.
- Reaver's sword cannot reach the Kestrel, so that fight is mostly for the shotgun.
- The frame rate goals, 144 fps on an RTX 4070 laptop and 60 fps on an M2 MacBook Air, have not been confirmed for this version.
- The run ends after the Adder. There is no cycle 3 yet.
- Only classes unlock; every upgrade is available from the start.
- A run is lost when you close or reload the page.
- Desktop only, with mouse and keyboard. There is no music and no desktop app yet.

## 0.1 (31 December 2026)
The first release: a full run from the first wave to a boss, and a second cycle after it. [Play it here](https://c-crescent.github.io/fk-fps/) in a desktop browser.

### What is in it
- **Runs:** 3 rooms of 3 waves with an upgrade card after each wave, then the Kestrel. After winning you can carry on into cycle 2: nine harder waves, then the Adder.
- **Three classes:** Vector (rifle, dash, grenade), Deadeye (revolver, dodge roll, dual wielding) and Reaver (shotgun, Blink, Reap).
- **Upgrades:** weapon, movement and special trees for each class, 27 variants and 81 branches in all, plus 9 Utility cards and random Stats trade-offs shared by all classes.
- **Ten machines:** Scrapper, Gunner, Stomper, Ram, Mortar, Squib, Lancer, Magnet and the bosses Kestrel and Adder. The Kestrel comes back as a normal enemy in cycle 2.
- **Unlocks:** beating the Kestrel once opens Deadeye, twice opens Reaver. Your browser saves this.
- **Debug menu:** target range, live tuning panel, stress test, and shortcuts to any class, upgrade or room.

### Known limits
- Many numbers are first guesses, and full runs have not been balanced by playing yet.
- In simulated fights, Reaver's Double is by far its strongest shotgun upgrade against the Kestrel, and Deadeye's Free Reload clears waves about 20% faster than the other roll upgrades.
- Reaver's sword cannot reach the Kestrel, so that fight is mostly for the shotgun.
- The frame rate goals, 144 fps on an RTX 4070 laptop and 60 fps on an M2 MacBook Air, have not been confirmed for this version.
- The run ends after the Adder. There is no cycle 3 yet.
- Only classes unlock; every upgrade is available from the start.
- A run is lost when you close or reload the page.
- Desktop only, with mouse and keyboard. There is no music and no desktop app yet.
