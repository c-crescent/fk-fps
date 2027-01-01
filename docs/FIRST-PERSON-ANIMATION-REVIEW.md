# First-person animation review

Written against version 0.4.1, focused on the player's viewmodel (`src/render/gun.ts`, `grips.ts`, `hands.ts`, `swords.ts`, `arms.ts`, `tinkers.ts`) and the movement/camera layer in `view.ts`. Companion to `MODEL-ANIMATION-REVIEW.md`.

## How the first-person layer is built

- **Two cameras.** The world renders with the player's FOV; the viewmodel renders after it in its own scene with `clearDepth()` and a fixed 58° camera (`GunView.camera`). Hidden entirely behind the revolver scope when `scope >= 0.6`.
- **Weapon roots.** `right.group` holds the current gun (rifle, revolver(s), shotgun, flamethrower) and carries the gun's kick spring; `left.group` only appears for a second gun (dual revolvers, twin shotguns). Extra items (shield, swords, Tinker hammer, missile launcher, thrown objects) are top-level children of the gun scene, animated directly in camera space.
- **Hands.** Two skinned hand+forearm meshes (`HandsView`), one mirrored. 15 finger joints per hand, finger poses are named shapes (`grip`, `trigger`, `cup`, `ball`, `spin`, `fist`, `open`, `point`), each applied with one shared exponential rate (22/s). The forearm is aimed at a fixed elbow point per hand; there is no upper arm/shoulder.
- **Holds and tracks.** `grips.ts` defines holds in the gun's own space (`hold(...)`) and keyframe tracks in fractions of reload progress (`RIFLE`, `REVOLVER`, `shotgun(pushes)`), plus one-shot left-hand gestures (`throw`, `fling`, `point`, `recall`, `clench`). When the hold key changes, the hand blends from its old pose to the new one over a straight line at rate 15/s.
- **Simulation is the clock.** Reloads pass `reloaded` 0..1; sword and hammer pass `lands / full / since`; shield passes `up / here / health` plus `bump()`; firing only calls `fire()` (kick spring + flash). There is no firing/trigger-held flag in the viewmodel data.
- **Camera layer.** Walk bob (`dt * 11.5` while moving), strafe tilt from lateral speed, landing dip, death fall, dash/roll crouch, screen shake, FOV zoom during dash/roll, and a fast glide after Blink. Bob is passed to the gun at 0.6 amplitude; look sway is a first-order filter on mouse angular velocity.

## Cross-cutting observations

1. **The trigger finger never pulls.** `Bench` has no `firing` / `sinceShot`; `Grips` therefore never changes the index finger from `trigger` to a squeezed pose, never animates a hammer drop or slide, and cannot add per-shot hand reaction. Every gun uses the same static grips between shots.
2. **Viewmodel inertia is thin and rigid.** Gun sway/ADS/bob are all first-order filters on top of the camera; there is no spring/overshoot, no strafe lean or weapon roll, no idle breathing, no walk-phase dependence on actual speed or direction, and both hands ride the gun rigidly. Landing only moves the gun by `-dip * 0.25`; there is no absorb-and-settle.
3. **Hand transitions are straight blends with synchronized fingers.** Any change of what is held slides position and rotation linearly from old hold to new; fingers all bend at the same rate. No arcs over/around the weapon, no finger stagger (index → little), no two-stage open-then-close, no wrist anticipation before a grab or release.
4. **Visibility pops instead of draw/holster motion.** Rifle/revolver/shotgun visibility is toggled; sword/hammer and the second gun use a vertical offset driven by one exponential (`drawn`, `both`, `down`) with hard visibility thresholds (`drawn < 0.95`, `drawn > 0.4`, `both > 0.02`) that do not match between `GunView`, `Grips` and `TinkerHands`. There is no holster/draw choreography, and the swap finishes in ~0.15 s while the sim locks the weapon for `ARMS.draw = 0.25 s`.
   - Shield break and re-form pop because the shield is drawn only when `here` is true; the catch after a throw has no catch gesture; throwing dismisses the shield and draws a separate flying disc at eye level while the hand does an empty `fling`.
5. **Movement abilities barely reach the viewmodel.** Dodge Roll and Dash only lower the camera and zoom FOV (`crouch` 0.75 / 0.3); there is no roll rotation, no weapon tuck or trail; Blink only glides the camera. Taking a hit is camera shake only.
6. **Impact feedback stops at the camera.** `slice` and `hammerHit` events carry no "did it connect" flag, and sword/hammer timelines ignore events; there is no hit-stop, wrist arrest, or blade contact flash. `guard` only sets a scalar `jolt` (no direction, no brace).
7. **Gun muzzle feedback is the same for every firearm.** One additive 3-plane star, one spring kick, no per-weapon character (rifle chatter, revolver flip/hammer/cylinder, shotgun shove/pump) beyond constants; no first-person smoke wisps, shell casings for rifle/shotgun, or auto-fire receiver vibration. The flamethrower's pilot flame re-randomises every frame instead of flickering smoothly.
8. **Floating props.** The missile launcher slides in at the left shoulder with no hand on it; the Tinker hammer is held by the right hand while the flamethrower is still visible on the same side; on sword/hammer switch the shotgun/flamethrower only slides down in place.
9. **Timing constants are duplicated.** `swords.ts` hard-codes `DASH = 0.26` (matches `ARMS.dashTime`), the drawn blend ignores `ARMS.draw`, and reload keyframe fractions in `grips.ts` must agree with `platform/reloads.ts` and `hands.ts` tests.
10. **Fixed viewmodel FOV.** 58° is close to the default 100° horizontal vertical-FOV (~60°) but the world FOV is adjustable 70–125° and widens during dash. A partial blend (viewmodel FOV following ~40% of the world FOV delta) would keep the weapon feeling part of the scene at extreme settings.

## Per weapon / item

### Rifle (Vector)
**Current:** solid reload choreography (mag out/in with tilt and roll, left hand support, knock at slam, dropped magazine, twirl-less return); good recoil spring; sway and bob.
**Suggest:**
- Idle breathing and a small trigger-finger squeeze while firing; subtle auto-fire chatter (high-frequency 2–3 mm shake driven by fire rate) and receiver heat glow after long bursts.
- Eject casings from the right side on each shot (reuse a small camera-space pool) and a thin muzzle smoke wisp that drifts after the flash.
- Slight support-hand slip on sustained fire, then re-grip; step-phase-shifted left hand during walk.
- Blend out of an interrupted reload with the same eased path instead of only damping `move` back.

### Revolver (Deadeye)
**Current:** one-handed hold is distinct; twirl around the trigger finger with palm shape; cylinder swings out, six cases fall, speed loader, cylinder snaps shut in one return move. Dual-wield second gun mirrors and kicks independently.
**Suggest:**
- Split the hammer from the frame mesh and animate it: kicks back on each shot, thumb-cocked at rest; add a trigger-finger squeeze. Add a brief muzzle smoke wisp and a barrel flip with overshoot (spring already exists, tune per weapon).
- One-handed idle: gentle muzzle drift, wrist roll, heavier sway than two-handed guns; twirl could leave a faint arc/ghost of the cylinder.
- Dual wield: alternate the starting gun when both fire together, give the left gun its own sway phase, and show the left reload dip with a visible flip/reload motion rather than only dipping out of frame.
- Scope transition: since the gun scene hides at `scope >= 0.6`, add a short raise-in/out blend for the revolver so it does not cut.

### Shotgun (Reaver)
**Current:** strong pump cycle (pump slides after every shot and the support hand follows), per-shell reload keyed to missing rounds, belt-to-port hand path, shield reload drops the gun and brings a new one up.
**Suggest:**
- Stronger body shove (camera and gun) and a smoke/ejection beat on each shot; muzzle flash bigger than the rifle's.
- During reload, let the firing hand's fingers open slightly on the port beat and the support hand regrip after each shell; small thumb push per shell already exists as a knock.
- New gun after a shield drop should arrive with a catch/settle (overshoot up, small inspection tilt) rather than rising rigidly; show the old gun's fall a touch longer.
- Twin shotguns: the second gun has no reload/pump animation by hand; at least pump both after firing, and for Throwaway let the left gun visibly leave the hand (currently a fling gesture while the mesh stays until it dips).

### Flamethrower (Tinker)
**Current:** tank under the barrel shrinks with fuel, pilot light changes colour for frost and flickers; fixed two-hand hold.
**Suggest:**
- Continuous firing feedback: low-amplitude vibration, nozzle pressure pulse, brightening pilot flame and a smooth noise-based flicker (not per-frame random scale).
- Make the fuel tank read better: a wider gauge strip or ring around it, with a warning glow when low.
- Left hand braces harder on the barrel shroud while firing; heat shimmer/vapour puffs at the nozzle mouth.

### Sword(s) (Reaver)
**Current:** the most developed first-person animation in the game. Analytic arc planes, right→left forehand and backhand with the hand turned 180° (thumb down), draw-back past rest (`cock`), wrist trail making the tip draw a wider arc, crescent trail built from the arc, low-left waiting pose, two-sword crossed/out cuts, Dash Cut wide arc. Hand shape uses the hilt grip with thumb by the guard.
**Suggest:**
- **Draw/holster choreography:** replace the vertical slide with a real swap: shotgun dips left/down with a tilt while the right hand comes across the body to the hilt/hip and the blade sweeps up into rest (and the reverse on stow). Tie timing to `ARMS.draw` rather than a 0.15 s exponential.
- **Idle/ready life:** the rest and low-left poses are static in rotation; add breathing, tip lag from look movement (spring on blade quaternion), walk sway in rotation, and a subtle blade-angle change between consecutive cuts. Keep the `hands.test.ts` rules (crosshair clear, backhand back-of-hand, thumb by guard).
- **Trail/afterimage:** fade the crescent's alpha over its lifetime and add 2–3 ghost blade poses for a smear; current trail vanishes abruptly when `u - tail <= 0.01`. Add a faint edge glint along the blade.
- **Wind-up → cut continuity:** `k = 1` while cutting snaps exactly to the analytic pose; verify the hand-off from the damped wind-up pose into the cut frame has no pop (blend the first cut frame or drive the wind-up from the same analytic function with no smoothing lag), and use `ARMS.dashTime` instead of hard-coded `DASH`.
- **Hit feedback:** when the cut lands on something (add a hit flag to the `slice` event), add a 1–2 frame hit-stop, wrist arrest at the end of the follow-through, and a bright impact streak/sparks at the blade contact point; currently only camera shake 0.1 distinguishes a hit.
- **Two swords:** make the second blade follow a few degrees behind on the same cut and give the pair a small scissor idle; verify both cutting simultaneously is the intended feel.
- **Dash Cut:** body/camera should lean into the dash cut (roll + FOV punch already exists from dash), blade extended, dust/streak at the screen edges, and a clean recovery pose back to rest.

### Shield (Reaver)
**Current:** disc with rim and boss at the left; `raised` blend (26/s) slides it from low-left to chest-left and turns it to face forward; face opacity follows health and hit `jolt`; blocks give 0.08 m z-jolt and a flash; throw/vault are handled in the sim with only a hand `fling` and a world disc; break/re-form and catch pop.
**Suggest:**
- **Raise/lower:** use a critically-damped spring with a small overshoot and a body brace (camera dip + shoulder turn + left forearm pushing into the strap); angle the shield slightly toward where you look and tilt into strafing.
- **Block impact:** derive hit direction from the `guard` event (world hit point exists) and apply a directional kick/tilt + a quick face ripple ring and rim flash; scale shake with damage. Currently `bump()` is a scalar z push.
- **Damage states:** low health should show visible cracks/chips and a dimmer, flickering face; health-coloured opacity alone is easy to miss. Show repair ticks as a soft pulse when it mends.
- **Break:** do not vanish the shield. Shatter it in camera space (rim segments/sparks flying, hand thrown back), let the left hand drop; on return/re-form grow it back with a purple ring and the hand catching the strap.
- **Throw:** use the actual shield leaving the left hand (or animate hand + a camera-space disc that matches the world disc's launch point), with an arm whip and body turn; on `shieldCatch` (currently unhandled in `view.ts`) play a reach-and-catch gesture and pull the shield back to rest.
- **Vault:** shield held forward across the body, both hands braced, camera roll/tuck for the leap, slam recovery with shield planted.

### Hammer (Tinker)
**Current:** raised-over-shoulder to down-in-front curve with `blow` hilt strike; the flamethrower slides down while it is out.
**Suggest:**
- Add anticipation hold with slight tremble at the top, a shoulder/body dip at impact, and a heavier return; tie the impact frame to `hammerHit` events for hit-stop and dust.
- Fix the handoff: when the hammer is out the right hand holds it, while the flamethrower still hangs on the same side with no hand; lower/sling the flamethrower to the left or have the left hand carry it, and align the visibility thresholds (`TinkerHands` shows the hammer at `drawn > 0.02`, `Grips` only puts the hand on it at `drawn > 0.4`).
- Give the hammer a visual head separation on impact (small bounce/rotation) and motion smear on the downswing.

### Missile launcher (Missile Volley)
**Current:** slides in at the left shoulder, kicks on fire; no hand, no reload/rearm pose.
**Suggest:** bring the left hand off the rifle to brace the tube while it is out, add a launch back-shove + exhaust smoke puff on the left, and a fold-out/open beat when it first rises.

### Throws and signs (grenade, turret, point, recall, clench)
**Current:** left-hand keyframe gestures in camera space; thrown item leaves the hand via `leaveHand` over 0.16 s at `RELEASE`.
**Suggest:** add a clear back-swing before the throw (wind-up), a body/head punch and slight camera roll on release, and follow-through of the wrist; add a pin/safety detail to the grenade and a brief toss spin to the turret cube; have the `shieldThrow` fling carry the shield disc instead of an empty hand; small anticipation and settle for `point` / `recall` / `clench`.

### Movement, posture and camera (all kits)
**Current:** bob (speed-scaled only in amplitude), strafe tilt, landing dip, death fall, dash/roll crouch, zoom, shake, Blink glide, hurt shake.
**Suggest:**
- Drive bob phase by distance travelled (or speed) and direction; backpedal/strafing should look different, and the left hand should lag the right by a few centimetres.
- Add idle breathing (camera and weapon, ~0.3–0.5 cm at 0.2 Hz) and a small weapon roll from strafing.
- **Dodge Roll:** roll the camera ±~30° with the direction of the roll, tuck the weapon in and down for the roll's duration, then spring back; currently only the camera height changes.
- **Dash / Blink:** dash tucks the weapon back and trails it; Blink adds a short streak/smear and lowers the weapon once during the glide.
- **Landing:** spring the weapon down and let it settle (overshoot), with a knee-bend camera dip already present.
- **Death:** drop the weapon out of the hand rather than sliding the whole viewmodel down with the camera, with a slower fall and slight tumble.

## Suggested order of work

1. **Trigger/fire state + shot feedback:** pass `firing`, `sinceShot`, `leftFiring` into `GunView`/`Grips`; animate trigger squeeze, hammer/slide, auto chatter, per-weapon muzzle smoke and casings. Low risk, big feel gain across all guns.
2. **Viewmodel spring layer + movement coupling:** per-weapon sway/bob/lean/land springs, idle breathing, strafe roll, roll/dash/blink/death posture. Replaces the fixed bob/sway math in `GunView.update`.
3. **Hand transitions and finger life:** arced transitions, finger stagger, two-stage grabs, elbow motion, per-hand follow lag.
4. **Draw/holster and shield lifecycle:** shared draw/holster timeline tied to sim timings; shield break/re-form/catch/throw-in-hand; twin-gun left toss.
5. **Sword polish:** trail fade + afterimages, idle tip lag, analytic wind-up handoff, hit-stop (needs hit flag in `slice` event), two-sword lag.
6. **Hammer, launcher and gestures:** hammer handoff/hit-stop, launcher hand brace, throw wind-up; tidy timing constants (`DASH`, `ARMS.draw`, reload fractions) in one place.

## Things to keep intact

- Crosshair stays clear during reloads and cuts (`tests/hands.test.ts`), rows at the reticle stay as the owner asked.
- Reload animation timings must keep matching `src/platform/reloads.ts` cues and `pushes()` shell counts.
- Swords keep thumb-by-guard orientation, backhand thumb-down, and the first cut drawing back past rest.
- `leaveHand` release timing (`RELEASE = 0.27`) matches the grenade/turret throw moment.

## Implementation status (first-person pass, branch `first-person-animation-pass`)

Done in the suggested order:

1. Trigger/fire state + per-weapon shot feedback: `Weapon.pulling`, trigger-finger squeeze shape, recoil/muzzle smoke, brass casings (rifle/shotgun), sliding rifle bolt, separate revolver hammers, per-shot feedback, smooth flamethrower pilot flicker, auto-fire chatter.
2. Viewmodel spring layer + movement coupling: damped look sway, landing spring, weapon-specific feel table, idle breathing, strafe lean, roll/dash tuck, Blink tuck, death drop (gun scene now renders through death), camera roll on Dodge Roll, slowed/phase-driven bob.
3. Hand transitions: arced hold-to-hold transitions, finger-staggered curls, two-stage grab (open before closing), dynamic elbow breathing, left-hand lag behind the gun on steps.
4. Draw/holster + shield lifecycle: 0.25 s eased swap from `ARMS.draw`/`HAMMER.draw` with gun stow arc and item rise arc, shield shatter shards, cracks at low health, reform scale/flash, catch pull-in, throw departure disc, twin-shotgun ghost toss.
5. Sword polish: trail fades after the arc and flashes on hit, two ghost blade poses per hand, idle tip lag + breathing + edge glint, analytic wind-up handoff (no snap into the strike), hit-stop driven by a real hit count in the `slice` event, second-sword lag and scissor idle, `ARMS.dashTime` used for Dash Cut.
6. Hammer, launcher and gestures: hammer wind-up tremble, impact dip, hit-stop from `hammerHit`, launcher braced by the left hand via a `LAUNCHER` hold + launch exhaust puffs, throw gesture wind-up and follow-through with a small camera punch.

Reload cue timing in `platform/reloads.ts` intentionally keeps its own offsets because it subtracts each sound cut's hit time (`HIT`) to line the transient up with the animation keyframes.
