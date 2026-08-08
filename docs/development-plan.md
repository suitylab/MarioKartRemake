# Execution Roadmap SSOT

## Overview

This document is the single source of truth for the execution roadmap of the Mario Kart Remake project. The project is built with TypeScript + Vite + THREE.js using a multi-file modular architecture. The art style is bright, cheerful, casual cartoon style with saturated colors and rounded cute shapes.

The development is divided into **11 vertical slices (phases)**. Each phase is a complete, runnable build that adds a user-visible feature slice. Every phase builds upon the previous one and must be verified before proceeding.

**Reference Documents:**
- Product Vision & UX: `docs/design-doc.md`

---

## Phase 1: Walking Skeleton - Minimal Runnable Main Loop

### Functional Feature Scope (User Experience & Visuals)

A window launches displaying a 3D scene viewed from a top-down angle. A flat green ground plane fills the view. A simple red box (placeholder kart) sits on the ground. The player can move the red box using arrow keys: Up accelerates forward, Down brakes/reverses, Left/Right steers. The scene renders smoothly with no visual glitches.

### Technical Tasks

- Set up Vite + TypeScript project with strict typing.
- Create THREE.js scene, perspective camera at ~50 degrees above horizontal, WebGL renderer.
- Implement `requestAnimationFrame` main loop with `deltaTime` calculation.
- Create flat ground plane as placeholder track.
- Create simple red box kart placeholder.
- Implement arrow key input handling for kart movement (accelerate, brake, steer).
- Add detailed Chinese comments to all classes and methods.

### Prior Code Adjustments & Rewiring

- N/A (initial phase).

### Verification Goal

The game launches without errors. A 3D scene renders with a flat ground and a red box. The red box moves forward/backward with Up/Down arrows and rotates with Left/Right arrows. Movement is smooth and frame-rate independent (deltaTime-based).

---

## Phase 2: Track & Terrain Foundation

### Functional Feature Scope (User Experience & Visuals)

The flat ground is replaced with a closed-loop track defined by waypoints. The track is a visible road surface with distinct edges. The terrain has rolling hills and slopes — the kart rises and falls naturally as it drives. The camera dynamically adjusts its height to match the terrain elevation, keeping the kart in view. The scene retains the cartoon visual style with saturated colors.

### Technical Tasks

- Define track as a `waypoints` array (closed loop).
- Generate track mesh from waypoints (road surface with width).
- Add terrain height variation via vertex displacement (hills, slopes).
- Implement kart terrain-following: kart Y-position matches terrain height at its position.
- Implement camera height adjustment based on terrain elevation at kart position.
- Add visual distinction between road and off-road areas.

### Prior Code Adjustments & Rewiring

- Replace Phase 1's flat ground plane with the waypoint-based track mesh.
- Update kart movement to sample terrain height and adjust kart Y-position.
- Update camera follow logic to include dynamic height adjustment.

### Verification Goal

A closed-loop track is visible with hills and slopes. The kart rises and falls naturally as it drives over terrain. The camera adjusts its height smoothly, keeping the kart visible at all times. The track is clearly distinguishable from surrounding terrain.

---

## Phase 3: Surface Types & Boost Zones

### Functional Feature Scope (User Experience & Visuals)

The track now has three surface types: asphalt (normal speed), grass (30% speed reduction), and sand (50% speed reduction). Boost zones are placed at specific locations on the track. When the kart drives on grass, it visibly slows down. On sand, it slows down more. In boost zones, the kart accelerates noticeably. Each surface has a distinct cartoon visual appearance: dark gray asphalt, bright green grass, and sandy yellow sand.

### Technical Tasks

- Define surface types and assign them to track regions.
- Implement surface detection based on kart position.
- Apply speed modifiers: asphalt = 1.0x, grass = 0.7x, sand = 0.5x.
- Define boost zones as designated areas that apply acceleration.
- Apply cartoon visual styling to each surface (saturated colors, soft shading).

### Prior Code Adjustments & Rewiring

- Extend Phase 2's track mesh with surface type data per region.
- Modify Phase 2's kart movement system to apply surface speed modifiers.
- Add boost zone detection to the movement system.

### Verification Goal

Driving on grass slows the kart by 30%. Driving on sand slows it by 50%. Driving through a boost zone accelerates the kart. Each surface is visually distinct with cartoon styling.

---

## Phase 4: Kart Physics & Drift Mechanics

### Functional Feature Scope (User Experience & Visuals)

The kart now has circular collision and bounces off track boundaries with a cartoon collision effect (impact stars). When the player holds Left/Right while moving, the kart enters a drift: blue fire particles emit from the wheels first, then red fire particles after sustained drift. Drifting slightly reduces speed. Releasing the drift triggers a turbo boost proportional to the charge level, accompanied by cartoon smoke and star effects. The kart body tilts slightly during turns for visual dynamism.

### Technical Tasks

- Implement circular collision for the kart.
- Implement boundary collision: slowdown + bounce with cartoon collision effects.
- Implement drift state machine: trigger on long-press steering, two-stage charge (blue → red fire particles).
- Apply speed reduction while drifting.
- Implement turbo boost on drift release, proportional to charge level.
- Add cartoon smoke and star effects for turbo boost.
- Add body tilt during turns.

### Prior Code Adjustments & Rewiring

- Extend Phase 3's movement system with drift state machine.
- Add collision detection using Phase 2's track boundary data.
- Add particle effects to the kart object.
- Add body tilt to the kart mesh.

### Verification Goal

The kart drifts when steering is held while moving. Blue fire particles appear first, then red fire particles. Releasing drift gives a turbo boost with smoke and star effects. The kart bounces off track boundaries with a cartoon effect. The kart body tilts during turns.

---

## Phase 5: Item Boxes & Core Items (Mushroom, Green Shell, Banana Peel)

### Functional Feature Scope (User Experience & Visuals)

Classic yellow question-mark item boxes spawn randomly on the track with a bobbing animation. Driving through a box grants a random item. The held item is displayed as a cute icon in the HUD. Pressing Spacebar uses/throws the item:
- **Mushroom:** 3-second speed boost with a rainbow glow on the kart.
- **Green Shell:** Straight-line projectile that bounces off walls.
- **Banana Peel:** Placed behind the kart; when hit, the kart spins with stars.

### Technical Tasks

- Implement item box spawning (random positions on track, bobbing animation).
- Implement item box collection on collision.
- Implement item slot system (hold one item at a time).
- Implement item HUD icon display.
- Implement Mushroom: 3s speed boost + rainbow glow.
- Implement Green Shell: straight projectile with wall bouncing.
- Implement Banana Peel: placed behind kart, spin effect on hit.
- Implement Spacebar input for item use/throw.

### Prior Code Adjustments & Rewiring

- Add item box entities to Phase 4's game loop.
- Add item HUD element to the canvas.
- Extend Phase 4's collision system to handle item box and projectile collisions.
- Add item state to the kart object.

### Verification Goal

Item boxes spawn on the track and can be collected. The item HUD icon displays the held item. Mushroom gives a 3-second speed boost with rainbow glow. Green shell bounces off walls. Banana peel causes a spin with stars when hit. Spacebar uses/throws the held item.

---

## Phase 6: Advanced Items (Red Shell, Star, Lightning, Blue Shell)

### Functional Feature Scope (User Experience & Visuals)

Four additional items are added, completing the full set of 7:
- **Red Shell:** Homing projectile that targets the nearest opponent ahead, with a cartoon angry face.
- **Star:** 5 seconds of invincibility with a rainbow trail and speed boost.
- **Lightning:** Shrinks all opponents for 5 seconds; the screen briefly darkens.
- **Blue Shell:** Flies with wings directly to first place and explodes.

All item physics are properly simulated.

### Technical Tasks

- Implement Red Shell: homing targeting logic, cartoon angry face visual.
- Implement Star: invincibility timer, rainbow trail, speed boost.
- Implement Lightning: shrink effect on all opponents, screen darkening effect.
- Implement Blue Shell: flies to first place, explosion on arrival.
- Ensure all item physics are correctly simulated.

### Prior Code Adjustments & Rewiring

- Extend Phase 5's item system with 4 new item types.
- Add homing logic to the projectile system.
- Add invincibility state to the kart.
- Add shrink effect to opponent karts.
- Add screen darkening effect to the renderer.

### Verification Goal

All 7 items work correctly. Red shell homes to the nearest opponent ahead. Star gives 5 seconds of invincibility with a rainbow trail. Lightning shrinks all opponents with a brief screen darkening. Blue shell flies to first place and explodes.

---

## Phase 7: AI Racers

### Functional Feature Scope (User Experience & Visuals)

Three AI opponents join the race: Luigi (green kart), Peach (pink kart), and Bowser (orange kart). They follow the track path with a random lateral offset, giving a natural weaving motion. They pick up items from boxes and use them appropriately (e.g., mushroom when behind, shell when near the player). When targeted by a red shell, they swerve left/right to dodge. Their behavior has slight humorous touches (occasional erratic swerving, exaggerated reactions).

### Technical Tasks

- Implement 3 AI karts with distinct colors (green, pink, orange).
- Implement AI path following using the waypoint track with random lateral offset.
- Implement AI item pickup and usage logic.
- Implement AI red shell dodging (swerve left/right when targeted).
- Add slight humorous behaviors.

### Prior Code Adjustments & Rewiring

- Add AI kart entities to Phase 6's game loop.
- Extend Phase 2's waypoint system for AI path following.
- Connect AI karts to Phase 5's item system.
- Connect AI karts to Phase 6's red shell targeting system.

### Verification Goal

3 AI karts race around the track with distinct colors. They follow the path with lateral offset, pick up items and use them appropriately, and dodge red shells by swerving.

---

## Phase 8: Race Logic - Laps, Finish Line, Rankings

### Functional Feature Scope (User Experience & Visuals)

The race now has a defined structure: 3 laps total. A finish line is visible on the track. Crossing the finish line in the correct direction increments the lap counter. A 0.5-second cooldown prevents double lap counting. The race timer runs continuously. The current rank (1st-4th) is tracked. When all 3 laps are complete, the race ends.

### Technical Tasks

- Implement finish line detection with direction check.
- Implement 0.5-second lap cooldown.
- Implement lap counter (3 laps total).
- Implement race timer.
- Implement rank tracking (1st-4th based on lap progress).
- Implement race completion detection.

### Prior Code Adjustments & Rewiring

- Add finish line entity to Phase 7's track.
- Add lap/rank state to the game state machine.
- Extend Phase 7's game loop with race logic updates.

### Verification Goal

The lap counter increments correctly when crossing the finish line in the correct direction. The 0.5s cooldown prevents double-counting. The race completes after 3 laps. The rank is tracked correctly.

---

## Phase 9: HUD & UI Overlays

### Functional Feature Scope (User Experience & Visuals)

A HUD is displayed during the race with a rounded cartoon font showing:
- Lap count (e.g., "LAP 2/3")
- Race time
- Current rank (1st-4th)
- Item slot icon

Lap transition banners appear on lap completion (e.g., "LAP 2/3"). A "FINAL LAP!" indicator appears on the last lap. A countdown overlay shows "3", "2", "1", "GO!" with scale/fade animations before the race starts. A pause overlay appears when Esc is pressed, with options to resume (Esc) or restart (R).

### Technical Tasks

- Implement HUD with rounded font: lap count, time, rank, item slot icon.
- Implement lap transition banners.
- Implement final lap indicator.
- Implement countdown overlay with animations.
- Implement pause overlay (Esc to pause/resume, R to restart).

### Prior Code Adjustments & Rewiring

- Add HUD overlay to Phase 8's game loop.
- Connect HUD to Phase 8's lap/time/rank state.
- Connect HUD to Phase 5's item slot.
- Add countdown state to Phase 8's race state machine.
- Add pause state to Phase 8's race state machine.

### Verification Goal

The HUD displays lap count, time, and rank with a rounded font. The countdown works with animations. Lap banners appear on lap completion. The pause overlay functions correctly.

---

## Phase 10: Start & End Screens

### Functional Feature Scope (User Experience & Visuals)

A start screen displays the cartoon font "Mario Kart Remake" with "Press Enter to Start". Pressing Enter begins the countdown. After the race completes, an end screen shows the rankings (1st-4th) with character animations — the winner celebrates, others show defeat reactions. "Press R to Restart" returns to the start screen.

The full screen state flow is: START → COUNTDOWN → RACING → RESULTS → START.

### Technical Tasks

- Implement start screen with "Mario Kart Remake" and "Press Enter to Start".
- Implement end screen with rankings and character animations.
- Implement full screen state flow: START → COUNTDOWN → RACING → RESULTS → START.
- Implement R key to restart from results screen.

### Prior Code Adjustments & Rewiring

- Add start screen state to Phase 9's state machine.
- Add results screen state to Phase 9's state machine.
- Replace Phase 9's direct-to-race startup with the full state flow.
- Connect character animations to Phase 7's AI karts.

### Verification Goal

The start screen displays correctly. Pressing Enter starts the race. The end screen shows rankings with character animations. Pressing R restarts the game.

---

## Phase 11: Visual Polish & Effects

### Functional Feature Scope (User Experience & Visuals)

The scene receives a full visual polish pass:
- Cartoon rendering style: simplified shading, soft colors, chibi outlines.
- Decorative elements: rolling hills, fluffy cartoon clouds, colorful grass, cute trees.
- Exaggerated particle effects for drift, items, and collisions.
- Screen effects: brief darkening on lightning, screen shake on explosions.
- Overall visual quality meets the design document standards.

### Technical Tasks

- Polish cartoon rendering style (shading, colors, outlines).
- Add decorative elements: hills, clouds, grass, trees.
- Enhance particle effects for drift, items, collisions.
- Add screen effects: darkening on lightning, shake on explosions.
- Final visual quality pass across all scenes.

### Prior Code Adjustments & Rewiring

- Update all visual materials from Phases 1-10 with cartoon styling.
- Add decorative elements to the scene.
- Enhance existing particle systems.
- Add screen effect hooks to Phase 6's lightning and blue shell.

### Verification Goal

The scene looks polished with a consistent cartoon style. Decorative elements are present. Particle effects are exaggerated and satisfying. The overall visual quality meets the design document standards.