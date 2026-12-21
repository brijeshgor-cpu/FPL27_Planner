// Game modes. Records are kept per mode; Zen never touches competitive records.
export const MODES = {
  classic:   { id: 'classic', name: 'Classic', blurb: 'Endless. One hit ends the run.', competitive: true },
  daily:     { id: 'daily', name: 'Daily Crossing', blurb: 'Same crossing for everyone today.', competitive: true },
  rush:      { id: 'rush', name: 'Rush Hour', blurb: 'Heavy traffic, fewer pavements, faster climb.', competitive: true,
               rate: 1.6, offset: 40, pressure: 1.25, roadBias: 0.45, safeCut: 0.6, density: 1.2 },
  night:     { id: 'night', name: 'Night Shift', blurb: 'Headlights and street lamps only.', competitive: true, night: true, pressure: 0.95 },
  precision: { id: 'precision', name: 'Precision', blurb: '120 moves. Make every one count.', competitive: true, moves: 120, pressure: 0 },
  zen:       { id: 'zen', name: 'Zen', blurb: 'No pressure. Practice freely.', competitive: false, zen: true, pressure: 0 },
};
export const MODE_ORDER = ['classic', 'daily', 'rush', 'night', 'precision', 'zen'];
export function modeConfig(id, opts = {}) {
  return { rate: 1, offset: 0, pressure: 1, ...MODES[id], ...opts };
}
