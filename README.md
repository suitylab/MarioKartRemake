# Mario Kart Remake

A vibrant, party-style 3D kart racing game built with **TypeScript + Vite + THREE.js**. Race a red kart around a cartoon track, drift for turbo boosts, collect classic question-mark item boxes, and use wacky power-ups to outsmart 3 AI opponents across 3 laps.

![Language](https://img.shields.io/badge/language-TypeScript-blue)
![Framework](https://img.shields.io/badge/framework-Vite%20%2B%20THREE.js-brightgreen)

---

## Overview

From a 3D top-down perspective (camera ~50° above horizontal), players drive a red kart around a closed-loop track. The scene is filled with childlike wonder: rolling hills, fluffy cartoon clouds, colorful grass, cute trees, adorable karts, and exaggerated drift sparks and item effects. All visuals are procedural — no external assets or audio.

### Core Design Goals

| # | Goal | Description |
|---|------|-------------|
| 1 | **Party Racing Fun** | Casual, accessible racing with exaggerated cartoon effects that prioritize fun over simulation |
| 2 | **Juicy Visual Feedback** | Every action (drift, item use, collision) produces dramatic, satisfying visual responses |
| 3 | **Complete Self-Contained Loop** | A full race experience from start screen to results with no missing transitions |
| 4 | **Strictly Scoped Delivery** | All visuals procedural, no external assets, no audio, no multiplayer — a focused single-player experience |

---

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or later)
- npm

### Install & Run

```bash
# Install dependencies
npm install

# Start the dev server
npm run dev

# Production build
npm run build

# Preview the production build
npm run preview

# Deploy to Cloudflare Pages (via Wrangler)
npm run deploy
```

The dev server runs at `http://localhost:3000` (opens automatically).

### Deployment

This project is configured for **Cloudflare Pages** via [Wrangler](https://developers.cloudflare.com/workers/wrangler/).

1. Run `npm run deploy` (or `npx wrangler login` first if you haven't authenticated).
2. Wrangler builds the site from the `dist` directory and publishes it.

Configuration lives in [`wrangler.json`](./wrangler.json) (`pages_build_output_dir: "dist"`), with the [`@cloudflare/vite-plugin`](https://developers.cloudflare.com/vite/) wired into [`vite.config.ts`](./vite.config.ts).

---

## How to Play

### Controls

| Input | Action |
|-------|--------|
| **Up Arrow** | Accelerate |
| **Down Arrow** | Brake / Reverse |
| **Left / Right Arrow** | Steer (hold while moving to drift) |
| **Spacebar** | Use / throw held item |
| **Enter** | Start the race (from start screen) |
| **R** | Restart |
| **Esc** | Pause / Resume |

### Drift Mechanics

- Hold Left/Right while moving at speed to enter a drift.
- **Stage 1:** blue fire particles emit from the wheels.
- **Stage 2:** red fire particles (after sustained drift).
- Drifting slightly reduces speed while charging boost.
- Releasing the drift triggers a turbo boost proportional to the charge level, with exaggerated cartoon smoke and star effects.

### Screen Flow

```
START SCREEN → COUNTDOWN (3-2-1-GO) → RACING → RESULTS → START SCREEN
                       ↑                                      ↓
                       └────────── PAUSED (Esc) ──────────────┘
```

---

## Features

### Track & Terrain

- **Closed-loop track** defined by a `waypoints` array.
- **Elevation** via vertex displacement — hills and slopes; the kart rises and falls naturally, and the camera dynamically adjusts height.
- **Surface types:**
  | Surface | Effect |
  |---------|--------|
  | Asphalt | Normal speed (1.0x) |
  | Grass | -30% speed |
  | Sand | -50% speed |
- **Boost zones** that accelerate the kart.
- **Finish line** with a checkered pattern; crossing in the correct direction increments the lap counter.
- **Track boundaries** with visible borders — collision causes slowdown + bounce.

### Item System

Drive through classic yellow question-mark boxes to collect items (boxes bob and respawn after a short delay). Only one item is held at a time; the held item shows as a cute icon in the HUD. Press **Spacebar** to use it.

| Item | Effect | Visual Signature |
|------|--------|------------------|
| **Mushroom** | 3-second speed boost | Rainbow glow on kart |
| **Red Shell** | Homing projectile targeting the nearest opponent ahead | Cartoon angry face on shell |
| **Green Shell** | Straight-line projectile, bounces off walls | Classic green shell |
| **Banana Peel** | Placed behind kart; hit causes a spin with stars | Yellow banana with peel |
| **Star** | 5 seconds of invincibility + rainbow trail + speed boost | Rainbow trail behind kart |
| **Lightning** | Shrinks all opponents for 5 seconds; screen briefly darkens | Lightning bolt visual + screen darkening |
| **Blue Shell** | Flies with wings directly to first place and explodes | Winged shell targeting rank #1 |

### AI Racers

| Character | Kart Color | Behavior |
|-----------|-----------|----------|
| Luigi | Green | Follows the path with random lateral offset |
| Peach | Pink | Follows the path with random lateral offset |
| Bowser | Orange | Follows the path with random lateral offset |

AI opponents pick up items and use them appropriately (e.g., mushroom when behind, shells near the player), dodge red shells by swerving, and have slight humorous behaviors (erratic swerving, exaggerated reactions).

### Race Logic

- **3 laps** total, with a 0.5s cooldown preventing double lap counting.
- HUD shows **lap count** (e.g., "LAP 2/3"), **race time**, and **current rank** (1st–4th) in a rounded cartoon font.
- Lap transition banners and a "FINAL LAP!" indicator.
- Race always completes regardless of position — no fail state.

### UI Screens

- **Start Screen** — cartoon "Mario Kart Remake" title, "Press Enter to Start".
- **Countdown Overlay** — "3" → "2" → "1" → "GO!" with scale/fade animations.
- **Pause Overlay** — dimmed background with frozen race; Resume (Esc) or Restart (R).
- **Results Screen** — rankings with character animations (winner celebrates, others show defeat reactions); "Press R to Restart".
- **HUD** — lap counter, race timer, rank, and item slot icon.

### Visual Style

- Cartoon rendering: simplified shading, soft colors, chibi outlines.
- Bright, saturated color palette with rounded, chunky shapes.
- Environment: rolling hills, fluffy cartoon clouds, colorful grass, cute trees.
- Exaggerated particles for drift (smoke, sparks), items (stars, rainbows), and collisions.
- Screen effects: brief darkening on lightning, screen shake on explosions.

### Technical

- **TypeScript** with multi-file modular architecture (strict typing per design doc).
- **deltaTime**-based movement and a **`requestAnimationFrame`** main loop for frame-rate independence.
- **Vite + THREE.js** toolchain.
- Circular kart collision; properly simulated item physics.

---

## Project Structure

```
├── index.html                 # Entry HTML (game container + module script)
├── vite.config.ts             # Vite config (Cloudflare plugin, build output)
├── wrangler.json              # Cloudflare Pages deploy config
├── tsconfig.json              # TypeScript config
└── src/
    ├── main.ts                # Entry point
    ├── style.css              # Global styles
    └── components/
        ├── Game.ts            # Main game orchestrator / game loop
        ├── InputManager.ts    # Keyboard input handling
        ├── Track.ts           # Closed-loop track mesh from waypoints
        ├── Terrain.ts         # Terrain height variation / surface types
        ├── SurfaceType.ts     # Surface type definitions (asphalt/grass/sand)
        ├── Kart.ts            # Player kart (movement, drift, collision)
        ├── AIKart.ts          # AI opponents (path following, item use, dodging)
        ├── ItemBox.ts         # Item box spawning / collection
        ├── ItemTypes.ts       # Item definitions
        ├── Projectile.ts      # Shell / banana projectile physics
        ├── ParticleSystem.ts  # Particle effects (drift sparks, smoke, stars)
        ├── RaceManager.ts     # Laps, finish line, timing, rankings
        ├── HUD.ts             # HUD overlays (lap, time, rank, item icon)
        ├── ScreenEffects.ts   # Screen shake / darkening effects
        └── Decorations.ts     # Cartoon scenery (hills, clouds, trees)
```

---

## Documentation

- **Design document** (product vision, gameplay spec, scope): [`docs/design-doc.md`](./docs/design-doc.md)
- **Development plan** (11-phase execution roadmap): [`docs/development-plan.md`](./docs/development-plan.md)

---

## Scope

### In-Scope (v1)

- Single-player race vs 3 AI opponents, 1 track, 3 laps.
- 4 characters (player red, Luigi green, Peach pink, Bowser orange).
- 7 items (Mushroom, Red Shell, Green Shell, Banana Peel, Star, Lightning, Blue Shell).
- Drift mechanic with two-stage charge and turbo boost.
- 3 surface types + boost zones.
- Full screen flow: Start, Countdown, Pause, Results.
- Cartoon visual style with procedural geometry only.

### Out-of-Scope

No multiplayer, audio/music, external assets, mobile/touch controls, extra tracks/characters, customization, weather, split-screen, save/load, achievements, leaderboards, replays, photo mode, difficulty settings, damage systems, or time limits.
