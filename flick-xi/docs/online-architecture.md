# Online multiplayer (Phase 6)

## Principle
The server decides; clients only send inputs. A move is `(seq, piece id, angle, power, spin)`. The server checks it, runs the same deterministic engine (`src/match.js` + `src/physics.js`) to rest, and publishes the result. Clients animate what the server says. A modified client can't move the ball, change a score or act out of turn.

## What's built
`server/referee.mjs` (tested in `tests/run.mjs`):
- `createRoom(options)`: a match with both sides human.
- `submit(room, team, move)`: rejects the wrong team, a foreign piece, non-numbers, power outside 0.035–1, spin above 0.8, or a stale `seq`; simulates; returns positions, score, turn, message and a state hash.
- `timeout(room, team)`: the turn clock ran out on the server.
- `replay(options, log)`: rebuilds a match from its move log to the same hash (replays, disputes, reconnection).
- `save(room)`: a compact record (options, log, state) for storage.

## Hosting plan (not deployed)
- **Cloudflare Worker + one Durable Object per match.** The Durable Object holds the room, runs `submit` on each WebSocket message, keeps the 20 s turn clock with an alarm, and stores the log on every move, so a restart resumes exactly.
- **Matchmaking:** a second Durable Object keeps queues per team size (3v3 and 5v5 are separate) and rating band.
- **Reconnection:** a client reconnects with its match id and token; the room sends the latest `publish()` and the log since the client's `seq`.
- **Desync check:** a client runs the same simulation for the animation; if its hash differs from the server's it snaps to the server's positions.
- **Ratings:** separate Elo per team size; abandoning counts as a loss.
- **Anti-abuse:** a match token per player, rate limits per connection, the server's turn clock only.

## Why this split
The engine has no DOM and no randomness, so the server and the client run identical code. The same property makes Daily Finish shareable and the AI testable.
