# Willow changelog

Physics decisions, parameter changes, test results and known limits. Bump `VERSION` in `src/config.js` and `CACHE` in `sw.js` with every release.

## 0.1.0 (2026-12-21): phases 1 to 4

### Physics decisions
- **Custom engine.** One circle, one rotating bat, a flat pitch and a wicket do not need a general library, and the brief's hard part (swept contact against a rotating capsule) is what those libraries approximate.
- **Event-driven ticks.** 240 Hz fixed steps. Inside a step the earliest impact is found, resolved, and the rest of the step continues from there.
- **Swept bat contact** uses conservative advancement: each jump is the gap divided by the fastest it could close, so tunnelling is ruled out by construction.
- **The bat is a free rigid body** moved by a damped spring whose force and torque are capped. The caps apply before the coupling terms. Capping the final torque instead made the bat spin out of control.
- **Torque fades with speed** (`maxAngSpeed`), so faster thumbs swing faster but with a ceiling.
- **Sweet spot** comes from two things: effective mass at the contact point (rigid-body maths) and a smooth restitution curve along the blade. No random or timing bonus.
- **Stick mapping.** The blade points from a pivot above the stick's centre to the thumb. Measuring from the centre itself sent the bat over the top whenever a drag passed slightly high.
- **Dead balls.** When a struck ball lands, the same engine runs it forward. If it would stop short of every zone and the stumps, it is called a dot at once. Blocks used to hold up play for nearly four seconds.
- **One pitch surface** for delivered and struck balls. Seam movement is a tilt of the surface normal at the first bounce, and swing is a sideways aerodynamic force. Both are fixed at release.

### Parameter changes made during tuning
| Change | Why |
|---|---|
| Pitch restitution 0.62 to 0.75 | 95% of balls hit the stumps, so there was nothing to leave |
| Rolling drag 1.3 to 2.0 | Dead balls took too long to stop |
| Backward reach 0.34 to 0.26 m | The bat could brush the stumps at full stretch |
| Right-hand four zone starts at 0.5 m, was 0.6 | Too many firm ground shots were worth only one |
| Short balls bounce higher | They were reaching the batter on the way down |
| Slow balls that cannot clear the stumps are re-picked | The share threatening the stumps fell with difficulty instead of rising |

### Bugs found by testing
- A ball skimming the bails could freeze on top of them. A bail that is not dislodged now acts as solid.
- Every dismissal threw an error in the sound code, which also hid the replay button.
- Choosing a delivery could stall for 50 to 200 ms. It now takes under 1 ms typically and about 25 ms at worst on a desktop.

### Automated batters (Endless, 120 innings; 80 for skilled, 16 for expert)
| Batter | Mean | Median | 90th percentile | Centuries |
|---|---|---|---|---|
| Random flailing | 1.0 | 0 | 4 | 0% |
| Bat held still | 0.4 | 0 | 1 | 0% |
| Moves behind the ball, no swing | 0.1 | 0 | 0 | 0% |
| Same swing, 40 ms timing error | 9.8 | 7 | 26 | 0% |
| Picks a shot, 22 ms error | 50.9 | 22 | 147 | 16% |
| Looks ahead, 13 ms error | 61.1 | 68 | 117 | 19% |

The expert sample is small and swings by about 15 runs between runs of the tool. These are balance checks, not predictions of human scores.

### Known limits
- **Not yet playtested by people.** Feel, sensitivity defaults and the score targets in the brief need real thumbs.
- The bat swings in a plane beside the body, so it can cross in front of the legs and torso. The ball also passes the body: there is no pad contact or lbw.
- Safe ground shots score 1 every time, so a patient player can build slowly. Watch for this being dull in playtests.
- The ball and bat are drawn (and collide) slightly larger than real ones so they can be read on a phone.
- iPhone browsers do not support web vibration, and iPhone web apps cannot lock to landscape. Portrait works but is small.
- Daily over deliveries are identical for everyone. A shot could differ in the last decimal between browser engines.

### Held back, as the brief asks
Adaptive bowling, Test cricket, career and unlockable grounds wait until playtesting says batting is enjoyable. Pitch conditions exist in the nets only.
