# 🌅 SUNSET HARBOR GP

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/wahyunp26-source/best-kart-racer-game-20261222-1600-entry/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/wahyunp26-source/best-kart-racer-game-20261222-1600-entry/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

**8 karts. 3 laps. One harbour pier at golden hour.** 🏁

A pseudo-3D chase-camera kart racer set on a tropical port circuit: you start
dead last on the grid, drift the hairpin for blue/orange boost tiers, grab
glowing item boxes, and fight seven named rivals past the lighthouse, the
cranes and the moored boats. There is a wooden dock that slices across the
inside of the hairpin — 22% faster ground if you can hold the planks, a
waterlogged crawl if you miss. And somewhere behind you, a seagull is being
launched. It holds a grudge.

## 🏎️ How to play

Open `game/index.html` in a desktop browser — fully offline, no build step,
no network requests. Pick a circuit and a kart colour, then **START RACE**.

| Input | Action |
|---|---|
| ↑ / W (or hold mouse) | Accelerate |
| ← → / A D (or move mouse) | Steer |
| ↓ / S | Brake |
| Shift / Space + steer | Drift — hold 0.65s for blue boost, 1.35s for orange |
| E / Ctrl | Use item |
| P / Esc | Pause |
| M | Mute |
| Enter | Race again after the finish |

## 🎮 What's in the race

- **2 circuits** — 🌅 *Sunset Harbor* (golden hour, 600 segments) and
  🌃 *Neon Pier Night* (tighter bends, neon kerbs, 600 segments), each with
  its own dock shortcut on the hairpin.
- **8 karts** — you plus 7 AI rivals (MARINA, CAPTAIN, PEARL, DIESEL, CORAL,
  ANCHOR, BREEZE), each a different colour with a name tag, a racing line,
  bend braking, drift behaviour, oil dodging and a capped rubber band so the
  pack stays a race instead of a parade.
- **3 laps** with quarter-track checkpoints — a lap only counts when every
  checkpoint is passed in order, so the dock can never fake a lap.
- **5 items** from glowing `?` boxes, weighted by position so the back of the
  field gets the comeback toys: **Turbo**, **Bubble Shield** (blocks one
  hit), **Oil Slick**, **Seeker Gull** (homes onto the kart ahead) and
  **Triple Turbo**. Leaders mostly pull defence; 8th place pulls the gull
  and triple turbo. One hit = one spin, never a chain.
- **Drift boost** with readable tiers: grey sparks → blue at 0.65s → orange
  at 1.35s, a charge bar, and a DRIFT BOOST banner on release.
- **HUD built for thumbnails**: giant position (3/8), lap counter, standings
  tower, live minimap with all 8 karts, item slot, speedometer arc, race
  clock and best lap.
- **Countdown 3-2-1-GO**, start/finish gantry, final-lap banner, confetti
  finish with podium + full standings, pause and restart.
- **Synthesised sound** (WebAudio oscillators, zero audio files): engine,
  drift squeal, item chimes, countdown beeps, spin-outs — mutable with M.
- **All art is canvas vector** — sunset gradient with a slit sun, harbour
  skyline, lighthouse, cranes, palms, sailboats, red/white kerbs. No
  external assets, no libraries.

A clean race takes about a minute; a lap is roughly 19 seconds.

## 🗂️ Structure

```
main.ts                  entrypoint: copies game/ + screenshots/ to /output,
                         writes dossier.json via the vendor kit helper
game/
  index.html             menu + canvas shell (offline, no build step)
  src/
    track.js             circuit blueprints, segment building, dock shortcut
    kart.js              kart state + driving physics (drift, boost, spin)
    items.js             comeback item table, shield/oil/seeker-gull effects
    race.js              grid, checkpoint lap gate, positions, finish order
    ai.js                rival racing lines, rubber-banding, item timing
    render.js            pseudo-3D renderer: sky, pier road, scenery, karts
    hud.js               position/lap/minimap/item slot/speedo, results
    audio.js             WebAudio oscillator engine + effects
    input.js             keyboard + mouse controls
    main.js              menu → countdown → race → podium orchestration
screenshots/             4 staged scenes (?shot=cover|grid|drift|finish)
tests/                   node --test suite for the pure-logic modules
```

The logic modules (`track`, `kart`, `items`, `race`, `ai`) have no DOM
dependencies and are unit-tested directly, including a full simulated
3-lap race proving all 8 karts finish.

## 🧪 Test

```sh
node --test
```

22 tests: acceleration/braking, drift tiers, off-road vs dock speed,
centrifugal force, spin-out, comeback item weighting, one-hit-one-spin,
seeker-gull homing, checkpoint lap gate, positions, and the full-race
simulation.

## 📄 License

MIT — see `LICENSE`.
