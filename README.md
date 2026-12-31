# fk-fps

A roguelike FPS in the browser. The design and roadmap are in [DESIGN.md](DESIGN.md), the current state and next steps in [HANDOFF.md](HANDOFF.md).

So far: waves of melee and ranged machines (Scrappers and Gunners), three big ones (Stomper, Ram and Mortar), three rooms, a flying boss (the Kestrel), a second cycle with three more machines (Squib, Lancer, Magnet) and a snake boss (the Adder), three classes (Vector, then Deadeye and Reaver as unlocks), and a debug menu with a target range, a live tuning panel and a frame-rate stress test.
TypeScript, Three.js, Rapier and Vite. No server and no network calls.

    npm install
    npm run dev            # play while developing
    npm run build          # makes dist/index.html, a single file that also opens straight from disk
    npm test               # game rules, collisions, replays, one minute of 30-bot chaos
    npm run test:browser   # drives the built page with real input (needs Playwright and Chromium)

Every push to `main` runs the tests and deploys to GitHub Pages. This needs **Settings > Pages > Source** set to **GitHub Actions** once.

| Folder | Contents |
|---|---|
| `src/content` | Room layout, upgrades and every feel value (data only) |
| `src/sim` | The game itself at 120 steps per second; no graphics or browser code |
| `src/render` | Three.js scene, effects, gun |
| `src/platform` | Input, sound, settings, frame timing |
| `src/ui` | HUD, tuning panel, reports |

To make tuned values permanent, use **Copy values** in the tuning panel and update `src/content/tuning.ts`.
Models and most sounds are generated in code; the recorded gunshots are CC0, see `src/assets/guns/SOURCES.md`. The Saira Condensed font is under the SIL Open Font License.
