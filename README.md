[![make.fun — Make the best racing game](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Entry rank](https://make.fun/badge/best-racing-game-20261202-2000/zzztthtx-prog/racing-game-entry/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Entry reward](https://make.fun/badge/best-racing-game-20261202-2000/zzztthtx-prog/racing-game-entry/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Cinder Peak Circuit

An original top-down circuit racer built for make.fun's
[Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000)
bounty. Three laps of a hand-laid mountain circuit — a long climb, a fast
sweeper and one very tight hairpin — against five rival drivers who brake
for corners, pick their own lines and keep the pack close.

## Play it

Serve the `game/` folder with any static file server (or run
`node serve.ts` here and open http://localhost:8080) and open
`game/index.html` in a desktop browser. No network, no build step.

- **Arrows / WASD** — steer, accelerate, brake and reverse
- **Space** — handbrake drift
- **R** — restart the race · **M** — mute

The dash shows your lap, position, race time and speed; the chequered line
at the gantry is the lap counter's finish. First to finish three laps wins.

## Layout

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `game/` — the game itself, plain static files:
  - `src/track.js` — the circuit: spline, resampling, curvature, lookups
  - `src/car.js` — car physics (engine, grip, drift) and paint
  - `src/ai.js` — the five rival drivers
  - `src/audio.js` — synthesised engine, skid and chime sounds
  - `src/effects.js` — tyre smoke, sparks and lasting skid marks
  - `src/render.js` — the painted world and the minimap
  - `src/hud.js` — lap board, speed readout, start lights, results
  - `src/main.js` — the race itself: states, camera, laps, collisions
- `screenshots/` — the three stills the entry is judged by, real renders of
  the game running (start grid, mid-race drift, results).

MIT licensed — see `LICENSE`.
