// Kerb — shared constants. Units: tiles (x), rows (y), seconds (t).
export const COLS = 9;            // playable columns 0..COLS-1, cell c spans [c, c+1], centre c+0.5
export const VIEW_COLS = 11;      // drawn columns (one shaded margin column each side)
export const MARGIN = 5;          // lanes loop this far off-screen each side
export const STEP = 1 / 120;      // fixed simulation timestep
export const HOP_TIME = 0.11;     // duration of one hop
export const PLAYER_HALF = 0.26;  // half-width of the player's hitbox (visual body ~0.3)
export const VEH_INSET = 0.06;    // vehicle hitbox inset each end (matches rounded corners)
export const NEAR_WINDOW = 0.3;   // seconds either side of the player's occupancy that count as a near miss
export const QUEUE_MAX = 2;       // buffered inputs during a hop

export const DIR = { STAY: 0, UP: 1, DOWN: 2, LEFT: 3, RIGHT: 4 };
