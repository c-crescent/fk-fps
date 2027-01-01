# Enemy model and animation review

Written 1 January 2027 against version 0.4.1 and implemented in 0.4.2. This is the reference for the model animation pass; the work list at the end tracks what was done.

## How the models work

- Each machine kind is one `CrowdView` (`src/render/rig.ts`): a single reusable `rig` with joint `Object3D`s and one `InstancedMesh` per body part. All instances of that kind share the transform buffer, so animations must be joint transforms, per-instance colours, and static FX pools.
- Colour language: `HEAD` (pale = weak point) becomes `HOT` (glow = attack coming); `flash` whitens on hit. Every kind spawns with the same `grow = k * (2 - k)`. Walking is `sin(stride * freq)` gated by state. Warnings are mostly colour + scale on one part.

## Cross-cutting problems

1. **Weak point doubles as the charge lamp.** `HEAD` → `HOT` on the same part means a charging enemy's weak point looks like any other enemy's idle weak point in a crowd. Keep weak points pale; move charge glow to a separate part.
2. **No anticipation, overshoot or squash.** State changes snap or lerp linearly. The Swordmaster's damped pose blend (`1 - exp(-rate * dt)`) is the right pattern to share.
3. **Telegraphs are mostly colour, not shape.** Several warnings have no silhouette change, so they vanish in greyscale or in a crowded room.
4. **No idle life; crowds move in lockstep.** Standing enemies are frozen and walk cycles share `stride` phase. Need per-instance idle loops and phase offsets.
5. **Weak hit feedback.** Heavy units scale by `1 + flash * 0.02` (invisible). `Machine.ripe` (Finisher pulse) is in the sim but drawn nowhere.
6. **FX is ad hoc.** Scorcher's instanced `flames` pool is the template; the rest have no dust, sparks, steam or muzzle puffs.
7. **Grounding.** Blob shadows do not react to height, and Shrike hides its blob in flight.
8. **Latent instancing bug:** `KestrelView.bank` is one smoothed scalar for every Kestrel in the loop.

## Per enemy

### Scrapper (`scrappers.ts`)
Good: coral hull; torso pivot at the hips; jaw as mouth; recover window.
Fix: ember inside the jaw as the hot tell; back fins accent; windup coil with accelerating pulse; lunge stretch + trail; recover overshoot and jaw snap; keep skull pale; foot dust.

### Gunner (`gunners.ts`)
Good: tall blue tripod; growing orb timer; barrel tracks height.
Fix: tripod brace (legs flex, torso crouches); orb as core + halo, contraction just before the shot; recoil spring + muzzle flash; charging conduit; keep head pale and heat the barrel/orb; step-pivot on turns.

### Stomper (`stompers.ts`)
Good: rear-up telegraph; big footprint; core readable from the front.
Fix: two-segment IK legs so all four can bend, splay and carry the rear-up; steam vents on the back; slam squash + dust; core stays pale and only scales slightly.

### Ram (`rams.ts`)
Good: green wedge/plough silhouette; lane fill; rear-back windup.
Fix: light wheel hubs so spin reads; exhaust stacks and flames; weight shift onto the rear axle; final brake-rock; rush dust + wheelspin; crash squash, sparks, lamp flicker; moving lane chevrons; keep engine orb pale.

### Mortar (`mortars.ts`)
Good: cannon-as-head silhouette; recoil along the barrel.
Fix: breech/rammer motion per shell; heat bands and arms instead of the pale barrel; recoil spring overshoot; muzzle smoke; tub roll on walk with cannon sway; second accent colour on the tub.

### Kestrel (`kestrels.ts`)
Good: best model in the game; pods, fans, trim, bomb, laser layers.
Fix: per-instance bank; split outer wing joints to flex on bank; non-aliasing fan rates + blur discs that spool up; bomb bay doors; bomb spin; laser lens flare; phase-2 damage cues (sparks, smoke, fan stutter).

### Squib (`squibs.ts`)
Good: low yellow profile; accelerating blink; top canister.
Fix: swell synced to the blink instead of constant squat; jitter; legs splay and brace; gas puffs; ground blast ring pulse; feet stay planted; hazard stripe on the canister; heat the cap, keep canister pale.

### Lancer (`lancers.ts`)
Good: rose gaunt silhouette; aim line; lens growth and lock blink.
Fix: braced aiming stance with hip drop and breathing sway that stops at lock; iris shutters; tip extension; support arm; bolt cycle in recover; heat the tip/iris, keep the lens pale.

### Magnet (`magnets.ts`)
Good: slate blue + horseshoe; coils as weak points; inward floor rings.
Fix: spin the coil assembly up during hum, arcs between the horseshoe poles; pull leans away and braces; burst has a squash-pop release moment; heat the arcs/rings, keep coils pale.

### Adder (`adders.ts`)
Good: instanced segment chain; sequential gun glow; blue split half; lane telegraph.
Fix: visual serpentine S-wave and turn banking; tapered tail; explicit strike lunge; broadside per-segment recoil and opening side plates; coil arch and tracked head; split tear + second head grows in; keep vents pale, heat guns/eyes.

### Scorcher (`scorchers.ts`)
Good: rust diver with nozzle and back tank; fire fan FX; pilot light.
Fix: pilot sputter and igniter spark before light; nozzle flare + arm recoil during burn; tank pressure puffs; torso twist toward the sweep while legs lag; fuel hose from tank to arm; ground scorch quads; keep tank pale, heat nozzle/igniter.

### Sniper (`snipers.ts`)
Good: sand cloak cone on a tripod with a long rifle; creeping line vs. Lancer lock.
Fix: scope tube with glint; cloak sway/skirt flap; deliberate brace with iris/aperture closing over the blink; bolt cycle and smoke after the shot; tripod bob; heat the muzzle tip, keep the eye pale.

### Shrike (`shrikes.ts`)
Good: pale steel bird, dark wingtips, forked tail; fold-on-dive; stuck struggle.
Fix: always-on height-scaled blob; body bob against wing beats; inner/outer wing joints + tail fan; mark hover-and-rear; dive talons, tail spread and streak; impact bounce + dust on stuck; keep head pale, heat the beak.

### Swordmaster (`swordmasters.ts`)
Good: best-animated machine; pose system; outline Threshold; waves and arcs.
Fix: blade ribbon trails; poses timed to telegraphs with hold vibration; cyclone lean, pivot leg and dust; animated second-sword draw; Threshold dissolve/reform particles, a visible glint in the outline and a teleport burst; spine ribbon model accent; keep the eye pale, heat edges/core.

## Priority checklist

- [x] 1. Shared foundations: damp/easing helpers, per-instance state, weak-point/charge separation, Kestrel bank fix
- [x] 2. Cycle 1 models: Scrapper, Stomper, Ram
- [x] 3. Shared FX pools (dust, sparks, steam, muzzle puffs) across kinds
- [x] 4. Cycle 2 models: Adder, Magnet, Squib
- [x] 5. Bosses: Swordmaster, Kestrel
- [x] 6. Feel pass: idle loops, spawn variety, flinch, Finisher pulse
- [x] 7. Polish pass: Scrapper afterimages, Mortar accent colour, Lancer off-hand, Sniper cloak flaps, Scorcher edge burn, Shrike opening beak, Kestrel wing spread on the laser, Swordmaster teleport/Threshold ghosts

## What the pass changed

- Shared helpers in `src/render/rig.ts`: `damp`, `easeOut`, `back`, `hitTint` (hit flash plus `Machine.ripe` pulse). New `src/render/fx.ts` with a pooled instanced `FxPool` and a deterministic `hash`.
- Weak points now stay pale everywhere (`HEAD` + flash); charge glow moved to separate parts: Gunner orb/barrel bands/shoulder coils, Stomper back vents, Ram exhaust and lamps, Mortar bands and rammer, Kestrel gun barrels, Squib cap, Lancer muzzle tip and shutter ring, Magnet coil rings and arcs, Adder guns and eyes, Scorcher nozzle bell and igniter, Sniper muzzle tip, scope glint and shutter, Shrike beak, Swordmaster edges and core.
- Per-instance pose springs and damped state: Scrapper (lean, jaw, squat, stretch, lunge dust), Stomper (two-segment IK legs, slam squash, steam and dust), Ram (wheel hubs for visible spin, weight shift and brake-rock, exhaust/flame cues, crash squash/sparks/lamp flicker, moving lane chevrons), Gunner (braced windup, orb swell and pinch, recoil spring, muzzle flash and smoke), Mortar (breech rammer, recoil spring, barrel-band heat, roll and cannon sway, muzzle smoke), Lancer (brace, breathing sway that stops at lock, closing iris, bolt cycle, recoil spring, muzzle flash), Sniper (scope tube and glint, shutter, separate swaying cloak, bolt, recoil spring, smoke), Scorcher (sputtering igniter, nozzle bell, fuel hose, torso twist, ground scorch marks, sparks), Shrike (inner/outer wing joints, tail fan, talons, height blob, dive streaks, impact dust), Squib (swell synced to the blink, jitter, bracing legs, gas puffs), Magnet (spinning coil assembly, bracing lean, burst pop, arcs), Adder (serpentine wave and banking, tail cap, strike lunge, per-gun recoil and flashes, coil pose, split head growth and seam sparks), Kestrel (per-instance bank, lagged wingtip flex, per-instance fan spool with blur discs, bomb bay doors and spinning bomb, lens flare, phase-2 sparks/smoke/fan stutter, pitch with climb), Swordmaster (blade ribbon trails, timed poses with hold tremble, cyclone lean/pivot/dust/sparks, animated second-sword draw, Threshold dissolve puffs and outline eye glint, teleport burst, spine streamer).
- Idle loops, eased spawns and hit flinches across every kind; `hitTint` adds the Finisher pulse for ripe machines.

## Polish pass (complete)

- Scrapper: two leaned lunge afterimage silhouettes (additive, fading with distance) on top of the stretch and landing dust.
- Mortar: steel-blue collar, side ammo racks and rear vent as a second colour on the tub.
- Lancer: the left arm is now a joint on the torso: hangs at rest, swings under the rifle to brace as the aim tightens, and lags on recoil.
- Sniper: the lower cloak is three hanging panels on separate joints, swaying, fluttering and settling with movement and the brace.
- Scorcher: every scorch mark is a brown charred rim plus a dark soot core, with an ember that glows at the edge and cools over about a second.
- Shrike: the beak has a hinged lower mandible that opens while it marks a dive, in the dive and while stuck.
- Kestrel: the wings lift and spread progressively through track, lock and beam, on top of the roll flex.
- Swordmaster: a simplified cyan silhouette leaves fading afterimages on teleport, on entering Threshold and as a trail while Threshold holds.

## Per-instance state

`CrowdView` draws every machine of one kind from a single shared `rig`, placing each machine's parts into the `InstancedMesh` one after another (`place(n)` snapshots `joint.matrixWorld`). Anything that must persist between frames per machine (bank, recoil springs, fan angle, timers, smoothed pose) cannot live on the shared joints, so it lives in the view, keyed by `Machine.index`.

`Machine.index` is a **global id across all kinds**, assigned once when a `Fight` builds its pools: Scrapper 0..13, Gunner 14..21, Stomper 22..24, Ram 25..27, Mortar 28..30, Kestrel 31, Squib 32..39, Lancer 40..44, Magnet 45, Adder 46..47, Scorcher 48..50, Sniper 51..54, Shrike 55..64, Swordmaster 65. It is stable for the lifetime of the World and shared between the sim and render.

The pitfall: a view constructed with `count = pool.length` must **not** index a `count`-long typed array with `Machine.index`. Only the Scrappers (0..13) happened to fit; Gunners (14..21) and Stompers (22..24) went out of bounds, read `undefined`, and turned their spring/squash into `NaN`, which put a `NaN` matrix on the torso/body joint and made the whole upper body vanish while the hitbox and leg meshes stayed.

All per-machine numbers now go through `Slots` (`src/render/rig.ts`), a small `Map<number, number>` with an initial value, so any index key is valid and views stay bounded by the machine pool. String state caches (`lastState`) are sparse arrays or Maps keyed the same way and contain no arithmetic. `View.attach(world)` disposes old views and builds new ones whenever a World is replaced, so these maps live only as long as that World.
