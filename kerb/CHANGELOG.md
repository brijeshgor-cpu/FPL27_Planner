# Changelog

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
