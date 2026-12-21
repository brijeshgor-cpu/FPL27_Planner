# Changelog

## 1.2.0 — 2026-12-21: music and sound
- Original soundtrack, "One Step Further" (112 bpm, C major, 16-bar loop), synthesised live with a look-ahead
  scheduler. It builds with your momentum: bass, plucks, kick and hats at ×1; snare at ×1.5; lead melody at ×2;
  octave-doubled lead and 16th hats at ×3; a sparkle arpeggio at ×4. Menus play a soft pad version; pause and the
  game-over screen muffle it with a filter.
- Mix: compressor on the master, a shared reverb, separate music and effects buses.
- New effects: hops that rise in pitch with the multiplier, landings, logs and lilies, near misses that climb with the
  streak, tier up and down stingers, crossings, milestones, records, unlocks, a railway bell, and distinct sounds for
  each way to lose (splash, bonk, crash, caught by the camera, out of moves), each ending with a comic trombone.
- Ambience: traffic hum, river and rail rumble that follow what's around you.
- Settings: music on by default with its own volume, an Ambient sounds switch. Audio pauses when the tab is hidden.

## 1.1.0 — 2026-12-21: cartoon look
- Ink outlines on characters, vehicles and obstacles: shapes are drawn once to an offscreen canvas and outlined by
  stamping a dark silhouette at 12 offsets (`src/render/sprites.js`), cached per sprite and size, so it costs nothing
  per frame. Logs, boats, lily pads, trains and aircraft are stroked directly.
- Characters: big cartoon eyes with pupils that look where you're going, shines and rosy cheeks; stronger squash and
  stretch (crouch, stretch in the air, land squash, rebound) and an idle breathing bob.
- Vehicles redrawn (`src/render/shapes.js`): chunky rounded bodies, wheels, glinting windows, round lamps, a gentle
  engine bob. Brighter vehicle colours.
- Scenery: lollipop trees, flowering bushes, fluffy sheep that bounce, rounder rocks; grass tufts and flowers, kerb
  stones, foam along river banks, bobbing logs and boats, flowering lily pads; slightly brighter grass and water.
- Effects: dust puffs on landing, a comic star burst on a hit, a sinking ripple in water, outlined bouncing score popups.

## 1.0.0 — 2026-12-21
First playable release, built in the brief's phase order with each phase tested before the next.

- **Phase 1, core:** geometric characters, grid movement with buffered input, roads and vehicles, safe rows with
  obstacles, swept collisions on a 120 Hz fixed timestep, camera follow and pressure, segment generator, Classic,
  scoring and personal bests, one-tap restart.
- **Phase 2, depth:** railways (trains, freight, underground, trams, runways) with warnings, rivers (logs, boats, lily
  pads), near misses, momentum tiers, traffic lights and junctions, difficulty engine, time-aware validation of every
  segment.
- **Phase 3, replayability:** Daily Crossing (seeded, official vs practice, streaks), Rush Hour, Night Shift,
  Precision, Zen, statistics per mode with trend, share text (Web Share or clipboard).
- **Phase 4, progression:** six environments with their own vehicles and rules, 12 characters unlocked by play,
  12 achievements, weather and time of day.
- **Phase 5, refinement:** 27 automated tests (movement, input, collisions, fast objects, railway warnings, rivers,
  generation of 3,360 segments, difficulty, near misses, momentum, farming, daily determinism, game over, statistics,
  saves, bots), accessibility settings, Web Audio sounds and music, haptics, PWA offline support, slow-device fallback.

Balancing decisions:
- Validation tempo 0.24 s an action with a 0.1-tile safety margin: strict enough that sections are crossable by a
  person, not just a frame-perfect bot.
- Near misses only on new furthest rows, once per row: removes every farming route found in testing.
- Momentum decay starts after 1.6 s still, so planning at a pavement costs little.

## Next
- Human playtests on iPhone and iPad to tune camera creep and gap sizes against the beginner/casual targets.
- Online leaderboard for Daily Crossing.
