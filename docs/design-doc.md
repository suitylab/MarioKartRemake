# Product Vision & User Experience SSOT

## 1. Product Vision & Executive Summary

### Elevator Pitch
A vibrant, party-style kart racing game viewed from a 3D top-down perspective. Players race a red kart around a cartoon track, drifting for turbo boosts, collecting classic question-mark item boxes, and using wacky power-ups to outsmart 3 AI opponents across 3 laps. The scene is filled with childlike wonder: rolling hills, fluffy cartoon clouds, colorful grass, cute trees, adorable karts, and exaggerated drift sparks and item effects.

### Core Design Goals & Value Proposition

| # | Goal | Description |
|---|------|-------------|
| 1 | **Party Racing Fun** | Casual, accessible racing with exaggerated cartoon effects that prioritize fun over simulation |
| 2 | **Juicy Visual Feedback** | Every action (drift, item use, collision) produces dramatic, satisfying visual responses |
| 3 | **Complete Self-Contained Loop** | A full race experience from start screen to results with no missing transitions |
| 4 | **Strictly Scoped Delivery** | All visuals procedural, no external assets, no audio, no multiplayer — a focused single-player experience |

---

## 2. Core User Journey & Primary Workflow

### Core Loop Diagram

```mermaid
flowchart TD
    A[Start Screen] -->|Press Enter| B[Countdown 3-2-1-GO]
    B --> C[Race: 3 Laps]
    C -->|Drive & Steer| D[Collect Items]
    C -->|Long-press Turn| E[Drift & Turbo]
    D -->|Spacebar| F[Use Item]
    E --> C
    F --> C
    C -->|3 Laps Complete| G[Results Screen]
    G -->|Press R| A
    C -->|Press Esc| H[Pause Overlay]
    H -->|Esc / Resume| C
    H -->|Restart| A
```

### Primary User Stories

| As a... | I want to... | So that... |
|---------|-------------|------------|
| Player | Press Enter to start the race | I can quickly jump into gameplay |
| Player | Drive with arrow keys | I have intuitive, familiar controls |
| Player | Drift around corners | I can charge up turbo boosts for speed |
| Player | Collect item boxes | I can get power-ups to gain advantage |
| Player | Use items with Spacebar | I can attack opponents or boost myself |
| Player | See my lap count, time, and rank | I know my race progress |
| Player | Press R after finishing | I can restart and try again |
| Player | Press Esc during race | I can pause the game |

### Step-by-Step Journey

1. **Launch** → Start screen displays cartoon font **"Mario Kart Remake"** with **"Press Enter to Start"**
2. **Start** → Press Enter → Countdown overlay: **"3"**, **"2"**, **"1"**, **"GO!"** with scale/fade animations
3. **Race** → Player controls red kart; 3 AI opponents (Luigi green, Peach pink, Bowser orange) race alongside
4. **Drive** → Arrow keys: Up = accelerate, Down = brake/reverse, Left/Right = steer
5. **Drift** → Long-press Left/Right while moving → wheels emit blue fire particles → then red fire particles (two-stage charge)
6. **Release Drift** → Turbo boost proportional to charge level, with cartoon smoke and star effects
7. **Collect** → Drive through yellow question-mark boxes → random item granted → item icon appears in HUD slot
8. **Use Item** → Press Spacebar → item effect activates (varies by item type)
9. **Lap** → Cross finish line 3 times → lap counter increments (0.5s cooldown prevents double-count)
10. **Finish** → Results screen shows rankings with character animations → **"Press R to Restart"**

---

## 3. Functional Feature Breakdown

### 3.1 Camera System

| Property | Specification |
|----------|---------------|
| Perspective | 3D top-down, approximately 50 degrees above horizontal |
| Follow Target | Player kart, smoothly interpolated |
| Centering | Slightly below player (player appears in upper portion of screen) |
| Height Adjustment | Dynamically adjusts based on terrain elevation — camera rises/falls with hills |
| Movement | Smooth follow with lerp/damping; no snap cuts |

### 3.2 Track & Terrain

| Element | Specification |
|---------|---------------|
| Track Definition | Closed-loop path defined by a `waypoints` array |
| Elevation | Hills and slopes via heightmap or vertex displacement |
| Surface Types | Asphalt (normal speed), Grass (-30% speed), Sand (-50% speed) |
| Boost Zones | Designated areas that accelerate the kart |
| Visual Style | All surfaces maintain cartoon quality — saturated colors, soft shading |
| Finish Line | Visually distinct line across track (checkered pattern) |
| Boundaries | Track edges have visible borders; collision causes slowdown + bounce |

### 3.3 Player Controls

| Input | Action |
|-------|--------|
| Up Arrow | Accelerate |
| Down Arrow | Brake / Reverse |
| Left Arrow | Steer left (hold to drift) |
| Right Arrow | Steer right (hold to drift) |
| Spacebar | Use / throw held item |
| Esc | Pause / Resume |

**Drift Mechanics:**
- Triggered by holding Left/Right while moving at speed
- **Stage 1**: Blue fire particles emit from wheels
- **Stage 2**: Red fire particles (after sustained drift)
- Drift slightly reduces speed while charging
- Releasing drift triggers turbo boost proportional to charge level
- Boost accompanied by exaggerated cartoon smoke and star effects

**Kart Behavior:**
- Follows terrain elevation naturally (body rises/falls with ground)
- Body tilts slightly during turns for visual dynamism
- Circular collision shape

### 3.4 Item System

Item boxes randomly spawn on track as classic yellow question-mark blocks. Collision grants a random item. Item slot displayed as cute icon HUD.

| Item | Effect | Visual Signature |
|------|--------|------------------|
| **Mushroom** | 3-second speed boost | Rainbow glow on kart |
| **Red Shell** | Homing projectile targeting nearest opponent ahead | Cartoon angry face on shell |
| **Green Shell** | Straight-line projectile, bounces off walls | Classic green shell |
| **Banana Peel** | Placed behind kart; hit causes spin with stars | Yellow banana with peel |
| **Star** | 5 seconds invincibility + rainbow trail + speed boost | Rainbow trail behind kart |
| **Lightning** | Shrinks all opponents for 5 seconds; screen briefly darkens | Lightning bolt visual + screen darken |
| **Blue Shell** | Flies with wings directly to first place and explodes | Winged shell, targets rank #1 |

**Item Rules:**
- Spacebar uses/throws the held item
- Only one item held at a time (new pickup replaces old)
- Item boxes respawn after a short delay once collected

### 3.5 AI Racers

| Character | Kart Color | Behavior Notes |
|-----------|-----------|----------------|
| Luigi | Green | Follows path with random lateral offset |
| Peach | Pink | Follows path with random lateral offset |
| Bowser | Orange | Follows path with random lateral offset |

**AI Behaviors:**
- Follow the track path with random lateral offset (natural weaving)
- Pick up items from boxes and use them appropriately (e.g., mushroom when behind, shell when near player)
- Dodge red shells by swerving left/right when targeted
- Slight humorous behaviors (e.g., occasional erratic swerving, exaggerated reactions)

### 3.6 Race Logic

| Element | Specification |
|---------|---------------|
| Laps | 3 total |
| Finish Line | Crossing detected with direction check (must cross in correct direction) |
| Lap Cooldown | 0.5 seconds prevents double lap counting |
| HUD Display | Lap count (e.g., "LAP 2/3"), race time, current rank (1st-4th) |
| Font | Rounded, cartoon-style font |
| Lap Transition | Banner appears on lap completion (e.g., "LAP 2/3") |
| Final Lap | "FINAL LAP!" indicator |

### 3.7 UI Screens

#### Start Screen
- Cartoon font: **"Mario Kart Remake"**
- Prompt: **"Press Enter to Start"**
- Background: Scene preview or decorative cartoon elements

#### Countdown Overlay
- **"3"** → **"2"** → **"1"** → **"GO!"**
- Numbers scale up and fade out
- "GO!" appears with burst effect

#### Pause Overlay
- Triggered by Esc during race
- Options: **Resume** (Esc), **Restart** (R)
- Dimmed background with race frozen

#### Results Screen
- Rankings displayed (1st-4th) with character names and karts
- Character animations: winner celebrates, others show defeat reactions
- Prompt: **"Press R to Restart"**

#### HUD (In-Race)
- Lap counter (top area)
- Race timer (top area)
- Current rank (top area)
- Item slot icon (bottom area, cute icon style)

### 3.8 Physics

| Element | Specification |
|---------|---------------|
| Movement | All controlled by `deltaTime` for frame-rate independence |
| Main Loop | `requestAnimationFrame` |
| Drift | Slightly reduces speed while charging boost levels |
| Boundary Collision | Slowdown + bounce with cartoon collision effects (e.g., stars, impact lines) |
| Kart Collision | Circular collision shape |
| Item Physics | Properly simulated (projectiles travel, bounce, home, etc.) |

### 3.9 Visual Polish

| Element | Specification |
|---------|---------------|
| Rendering Style | Cartoon rendering: simplified shading, soft colors, chibi outlines |
| Color Palette | Bright, saturated colors |
| Shapes | Rounded, cute, chunky |
| Environment | Rolling hills, fluffy cartoon clouds, colorful grass, cute trees |
| Kart Design | Adorable, chunky proportions |
| Particles | Exaggerated effects for drift (smoke, sparks), items (stars, rainbows), collisions |
| Item Boxes | Classic yellow with question mark, floating/bobbing animation |
| Screen Effects | Brief darkening on lightning, screen shake on explosions |

### 3.10 Technical Requirements

| Requirement | Specification |
|-------------|---------------|
| Language | TypeScript with strict typing |
| Comments | Detailed Chinese comments for all classes and methods |
| Architecture | Multi-file modular structure |
| Framework | Vite + THREE.js |
| Movement | `deltaTime`-based |
| Main Loop | `requestAnimationFrame` |

---

## 4. UX / UI Navigation & Screen State Flow

```mermaid
stateDiagram-v2
    [*] --> START_SCREEN
    START_SCREEN --> COUNTDOWN: Press Enter
    COUNTDOWN --> RACING: Countdown completes
    RACING --> PAUSED: Press Esc
    PAUSED --> RACING: Press Esc (Resume)
    PAUSED --> START_SCREEN: Press R (Restart)
    RACING --> RESULTS: 3 laps complete
    RESULTS --> START_SCREEN: Press R
```

**State Rules:**
- No dead ends — every state has an exit path
- Race always completes regardless of player position (no fail state)
- Pause is always available during RACING
- Restart is always available from PAUSED and RESULTS

---

## 5. Scope Boundaries & Constraints

### In-Scope (v1 Release)

- Single-player race vs 3 AI opponents
- 1 track, 3 laps
- 4 characters (player red, Luigi green, Peach pink, Bowser orange)
- 7 items (Mushroom, Red Shell, Green Shell, Banana Peel, Star, Lightning, Blue Shell)
- Drift mechanic with two-stage charge and turbo boost
- 3 surface types (asphalt, grass, sand) + boost zones
- Start, Countdown, Pause, Results screens
- HUD with lap, time, rank, item slot
- Cartoon visual style with procedural geometry only

### Out-of-Scope (Strict Non-Goals)

| Excluded Feature | Rationale |
|------------------|-----------|
| Multiplayer / Online | Single-player only |
| Audio / Music | Visual-only experience |
| External binary assets | All geometry procedural |
| Mobile / Touch controls | Keyboard only |
| Additional tracks / characters | Fixed roster and track |
| Power-up upgrades / customization | Fixed item behaviors |
| Weather / time-of-day effects | Static environment |
| Split-screen | Single camera view |
| Character selection screen | Fixed player character |
| Track selection | Single track |
| Settings / options menu | No configurable options |
| Save / load system | Session-only |
| Achievements / trophies | No meta-progression |
| Leaderboards | No persistent data |
| Replay system | No recording |
| Photo mode | No camera controls |
| AI difficulty settings | Fixed AI behavior |
| Damage / health system | No kart damage states |
| Time limit / countdown | Race continues until 3 laps complete |