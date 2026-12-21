# Kerb — design and technical decisions

## Deterministic, analytic world
Every moving thing is a function of world time, not of accumulated per-frame motion:
- **Road lanes** loop a list of vehicles around a lane length `L` (wider than the screen, so wrapping happens off-screen):
  `x = (x0 + dir · speed · F(t)) mod L − margin`.
- **Traffic lights** change `F(t)`, a *flow clock* that runs at 1 on green, eases to 0 over the amber phase, stops on red
  and eases back. Vehicles therefore decelerate and accelerate smoothly; a junction runs opposing directions half a cycle
  apart. (Whole-lane halts are a simplification: a stopped lane is a crossing window, which is the gameplay point.)
- **Railways, trams and aircraft** run on a timetable: warning for `warn` seconds (1.5–2.6 s, flashing lamps, a hatched
  track, a bell), then one vehicle crosses, then quiet. Freight trains are slower and longer.
- **Rivers** use the same loop for logs and boats; lily pads are static.

Consequences: the simulation is identical on every device and frame rate (Daily Crossing fairness), it can be paused
exactly, and the generator and bots can look ahead in time cheaply.

## Fixed timestep, swept collisions
`Game.step()` runs at 120 Hz from a `requestAnimationFrame` accumulator (max 24 steps a frame, so a stall slows down rather
than teleporting). Collisions test the union of each vehicle's position at the start and end of the step, so even a
240 tiles/s object can't pass through the player (`tests/core.test.mjs`). The player counts as being in the departure
cell for the first half of a hop and the destination cell for the second. Hitboxes: player ±0.26 tiles (body ≈ ±0.3),
vehicles inset 0.06 tiles at each end to match their rounded corners. Input is buffered (2 moves max) and processed only
between hops, so rapid taps can't skip a row or a collision check.

## Generator and validation
The world is built one **segment** at a time: a hazard group (roads, rails, river, runway, or a mix after row 251) followed
by 1–3 safe rows. Each segment is proven crossable before it is used:
- a breadth-first search over (row, x, time) with a human tempo of one action every 0.24 s and a hitbox widened by
  0.1 tiles, allowing waits, sideways moves and riding logs;
- from three start columns and three random arrival times, each within `7 + 2.4 × rows` seconds;
- a failing segment is regenerated up to 5 times with softer settings, then a simple fallback is used.
An independent re-check of 3,360 generated segments at new arrival times failed 1 (0.03%), and needed no fallbacks.
Each segment is seeded from `(world seed, segment index, attempt)`, so it never depends on what the player did.

## Difficulty
Measured in effective rows (`row × rate + offset`; Rush Hour 1.6× from +40). Speeds, gaps, lane counts, safe-row counts,
obstacles, light frequency, train intervals and warning times, river length and log length all move together, and camera
pressure rises. Rails appear from row 26, rivers and multi-lane roads from 76, faster traffic and fewer pavements from 151,
mixed crossings from 251, advanced combinations from 400. Every 97 rows a 12-row breather eases off (×0.6).

## Camera pressure
The camera follows forward progress and never moves back (Zen excepted). It also creeps forward: 0.1 rows/s early, up to
0.4 rows/s at full difficulty, plus up to 0.9 rows/s more after 2.5 s standing still, eased in. A red band with chevrons
warns within 1.6 rows of the back edge. Standing still from the start takes 10+ s to be caught.

## Near miss
Awarded when a road vehicle or train overlaps the player's cell within 0.3 s **after** they leave it, or **before** they
arrive, without a collision — and only on a hop that reaches a new furthest row, at most once per row. Standing beside
traffic, or hopping back and forth over the same road, can't farm it (tested).

## Momentum
Points: +1 a new row, +3 a near miss, +2 a tough crossing. Tiers at 0/8/20/38/62 → ×1/×1.5/×2/×3/×4. After 1.6 s still,
momentum decays at 1.2 + 4% a second (a 2 s pause never drops more than one tier; tested). A backward hop costs 3, a
second within 3 s costs 5.

## Environments (70 rows each, then they repeat)
Suburbia (cars, bikes, zebra crossings, parks) → Countryside (tractors, narrow roads, more rivers, fences, sheep) →
London (black cabs, double-deckers, cycle lanes, underground trains, more lights) → Downtown (delivery vans, trams,
multi-lane roads with pedestrian islands, emergency vehicles) → Winter (snowploughs, snow, ice that slides you one more
cell, with a first-time notice) → Airport (baggage trains, airport buses, aircraft crossing two-row runways). Entering
each the first time in a run is +10. Time of day turns after row 150 (sunset, night, morning); weather depends on the
environment (rain, fog, snow). All effects can be reduced or turned off; Night Shift keeps lamps on hazards.

## Fairness and accessibility
Danger is never colour-only: traffic lights use shape (square stop lamp, round go lamp), train warnings flash, hatch the
track and show "!", the rear warning has chevrons, out-of-bounds columns are shaded. Settings: sound and music volumes,
haptics, motion off (no squash, shake or toast animation), high contrast (lighter nights, outlined vehicles), effects
Full/Reduced/Off, on-screen pad. Pausing hides the board (so it can't be used to plan); in Daily Crossing the first finished
run is official and later runs are labelled practice.

## Balancing evidence (`npm run sim`, 30 seeds, Classic, 150 s cap)
| Strategy | Mean rows | Median | Main ending |
|---|---|---|---|
| Random | 7.3 | 6 | vehicles |
| Aggressive (always forward) | 7.6 | 4 | vehicles |
| Conservative | 50.6 | 36 | vehicles (waits in lanes) |
| Risk-aware | 48.2 | 38 | caught (never detours) |
| Pathfinding | 311 | 278 | river timing / cap |

Better decisions produce much better results; the ladder roughly matches the brief's beginner → skilled targets.
Human playtesting is still needed to tune the absolute numbers (see CHANGELOG "Next").

## Not done (deliberately, for v1)
Online leaderboards (the run summary and seeded daily are ready for one), a native wrapper, per-vehicle acceleration
beyond lights, wildlife that moves, rain affecting movement.
