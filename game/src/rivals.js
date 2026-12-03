// Rival drivers. One job: make five AI cars race the same track like
// drivers — braking for corners, picking a line, and rubber-banding so the
// field stays close for a whole race.

import { CONFIG } from './config.js';
import { createCar, updateCar } from './physics.js';
import { pointAt } from './track.js';
import { mulberry32 } from './random.js';

export function createRivals(track, seed) {
  const rng = mulberry32(seed || 7);
  const start = pointAt(track, 0);
  const rivals = CONFIG.rivals.map((r, i) => {
    // Grid slots behind the player: two columns, staggered.
    const row = Math.floor(i / 2) + 1;
    const side = i % 2 === 0 ? -1 : 1;
    const back = row * 52;
    const lat = side * 42;
    const p = pointAt(track, track.length - back);
    const t = p.tangent;
    const car = createCar({
      name: r.name,
      color: r.color,
      skill: r.skill,
      aggression: r.aggression,
      steerMul: 1.4,
      x: p.x - t[1] * lat,
      y: p.y + t[0] * lat,
      angle: Math.atan2(t[1], t[0]),
      targetLateral: (rng() - 0.5) * 90,
      boostMeter: 40 + rng() * 40,
    });
    car.trackIdx = 0;
    car.lapStart = 0;
    car.rng = rng;
    car.nextBoostAt = 4 + rng() * 8;
    car.lineTimer = 0;
    return car;
  });
  return rivals;
}

// One AI decision tick: aim at a point ahead on the centreline, brake for
// corners, boost on straights, and chase the player when behind.
export function updateRival(car, dt, track, raceTime, playerProgress, fx) {
  // Rubber-band: a rival far behind the player gains speed, one far ahead
  // eases off. The field stays close; nobody runs away with the race.
  const gap = playerProgress - car.progress;
  const band = Math.max(-0.06, Math.min(0.09, gap / track.length * 2.2));

  // Look ahead, further when fast. Brake where the road bends ahead.
  const lookAhead = 130 + Math.abs(car.speed) * 0.55;
  const ahead = pointAt(track, car.trackS + lookAhead);
  const aheadFar = pointAt(track, car.trackS + lookAhead * 2.4);
  const cornerAhead = Math.abs(aheadFar.curve) > 0.055;

  // Wandering racing line: change lateral target every few seconds.
  car.lineTimer -= dt;
  if (car.lineTimer <= 0) {
    car.lineTimer = 2.5 + car.rng() * 3.5;
    // Stay well inside the road (halfWidth 92): a line outside it steers
    // the car into the wall and the field falls apart.
    car.targetLateral = (car.rng() - 0.5) * 110;
    car.targetLateral = Math.max(-55, Math.min(55, car.targetLateral));
  }
  // Stay-on-road reflex: near the edge, abandon the wandering line and
  // aim back toward the centre. Without this the AI cuts corners into the
  // wall and spends the race scraping (which also resets the player's
  // near-miss chain in screenshot modes, where the player is autopiloted).
  if (Math.abs(car.lateral) > 65) {
    car.targetLateral = -Math.sign(car.lateral) * 25;
  }
  const tx = ahead.x - ahead.tangent[1] * car.targetLateral;
  const ty = ahead.y + ahead.tangent[0] * car.targetLateral;

  // Steer toward the target point.
  const dx = tx - car.x;
  const dy = ty - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Target speed: skill * base, slower into corners, rubber-banded.
  let targetSpeed = CONFIG.car.baseMax * car.skill * (1 + band);
  if (cornerAhead) targetSpeed *= 0.5;
  if (Math.abs(diff) > 0.9) targetSpeed *= 0.7;

  const ctl = {
    up: car.speed < targetSpeed,
    down: car.speed > targetSpeed + 40,
    left: steer < -0.12,
    right: steer > 0.12,
    boost: false,
  };
  // Boost on a straight when the meter allows and the race is on.
  if (raceTime > car.nextBoostAt && !cornerAhead && car.boostMeter > 55 && Math.abs(diff) < 0.25) {
    ctl.boost = true;
    if (car.boostMeter < 20) car.nextBoostAt = raceTime + 5 + car.rng() * 7;
  }
  updateCar(car, ctl, dt, track, fx, raceTime);
}
