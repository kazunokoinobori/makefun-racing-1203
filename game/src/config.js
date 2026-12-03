// NEON SLIPSTREAM — tuning and identity.
// One job: every number the rest of the game agrees on lives here, so a
// balance tweak never means hunting through render or physics code.

export const CONFIG = {
  gameName: 'NEON SLIPSTREAM',
  tagline: 'RACE THE GAMBLE — near-miss to boost, boost to win',
  canvasW: 1280,
  canvasH: 720,
  laps: 3,
  rivalCount: 5,

  // Track: a closed loop of control points. Catmull-Rom smoothing in track.js
  // turns these into the drivable centreline. Shape: long main straight,
  // a fast S, a hairpin, then a sweeping bowl back to the start.
  trackPoints: [
    [500, 900], [900, 520], [1700, 430], [2500, 500], [3100, 750],
    [3400, 1200], [3250, 1650], [2700, 1850], [2400, 2200],
    [1800, 2350], [1200, 2250], [800, 1900], [650, 1500], [450, 1250],
  ],
  halfWidth: 92,

  // Player car physics (world units are pixels, speeds px/s).
  car: {
    accel: 430,
    brake: 760,
    reverseMax: 210,
    baseMax: 620,
    boostMax: 920,
    boostAccel: 620,
    boostDrain: 42,      // meter points per second while boosting
    boostGainDrift: 26,  // meter points per second while drifting
    boostGainNearMiss: 22,
    steer: 2.55,         // rad/s at full lock, scaled down with speed
    grip: 7.5,           // how fast velocity aligns with heading
    driftGrip: 2.6,      // grip while sliding (handbrake-free drift)
    offTrackGrip: 3.4,
    offTrackMax: 330,    // speed cap on the runoff
    wallScrape: 170,     // speed lost per second of wall contact
  },

  // The gamble: near-miss chains multiply score and feed the boost meter.
  gamble: {
    nearMissLateral: 62,   // px: how close a pass must be to count
    nearMissSpeed: 55,     // px/s: how much faster you must be going
    chainWindow: 6,        // seconds to keep a chain alive
    pickupBoost: 34,
    pickupScore: 50,
    finishBonus: [1000, 700, 500, 300, 150, 50],
  },

  // Rival drivers: name, colour, skill (target-speed factor), aggression.
  rivals: [
    { name: 'VEX',    color: '#ff2e63', skill: 0.985, aggression: 0.9 },
    { name: 'ORION',  color: '#08d9d6', skill: 0.965, aggression: 0.7 },
    { name: 'JUNO',   color: '#f9ed69', skill: 0.945, aggression: 0.8 },
    { name: 'KAIRO',  color: '#a06bff', skill: 0.925, aggression: 0.6 },
    { name: 'MIRA',   color: '#ff9f1c', skill: 0.905, aggression: 0.75 },
  ],
  playerColor: '#00ff9d',
  playerName: 'YOU',

  // Pickup cells: [distance along track (0..1), lateral offset px].
  // On-line cells are safe; off-line cells sit near the wall: risk for reward.
  pickups: [
    [0.08, 0], [0.16, -58], [0.27, 0], [0.36, 58], [0.47, 0],
    [0.58, -58], [0.68, 0], [0.79, 58], [0.88, 0], [0.95, -58],
  ],
};
