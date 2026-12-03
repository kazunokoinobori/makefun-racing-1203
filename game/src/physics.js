// Car physics. One job: how a car moves — throttle, brake, steering,
// drift, boost, runoff and wall scrapes. No race logic lives here.

import { CONFIG } from './config.js';
import { project } from './track.js';

export function createCar(spec) {
  return {
    name: spec.name,
    color: spec.color,
    isPlayer: !!spec.isPlayer,
    x: spec.x || 0,
    y: spec.y || 0,
    angle: spec.angle || 0,
    vx: 0,
    vy: 0,
    speed: 0,          // signed forward speed
    lap: 1,
    progress: 0,       // total distance raced (lap-1)*L + s
    trackIdx: 0,
    trackS: 0,
    lateral: 0,
    offTrack: false,
    scraping: false,
    drifting: false,
    boosting: false,
    boostMeter: spec.boostMeter ?? 50,
    finished: false,
    finishTime: 0,
    bestLap: 0,
    lapStart: 0,
    checkpoint: false, // passed the halfway point of the current lap
    lastS: 0,
    skill: spec.skill || 1,
    targetLateral: spec.targetLateral || 0,
    aggression: spec.aggression || 0.5,
  };
}

// Steering + throttle for one car. `ctl` = { up, down, left, right, boost }.
export function updateCar(car, ctl, dt, track, fx, raceTime) {
  const C = CONFIG.car;
  const prevX = car.x;
  const prevY = car.y;

  // Where on the track are we?
  const proj = project(track, car.x, car.y, car.trackIdx);
  car.trackIdx = proj.idx;
  car.trackS = proj.s;
  car.lateral = proj.lateral;
  car.offTrack = proj.dist > track.halfWidth;
  const wallDist = track.halfWidth + 14;

  // Steering: no lock at a standstill (a car cannot pirouette in place —
  // holding full lock while launching used to spin it into the wall and pin
  // it there), full lock once rolling, less lock at high speed so fast
  // corners stay controllable.
  const speedAbs = Math.abs(car.speed);
  const lowSpeed = Math.min(1, speedAbs / 110);
  const steerAuthority = lowSpeed / (1 + speedAbs / 520);
  const steerInput = (ctl.left ? -1 : 0) + (ctl.right ? 1 : 0);
  // AI drivers steer harder than the player (steerMul 1.4): at race speed
  // the base lock is not enough to hold the tight S-curves, and they
  // understeered into the outside wall within a second of the start.
  const steerMul = car.steerMul || 1;
  car.angle += steerInput * C.steer * steerMul * steerAuthority * dt * (car.speed < 0 ? -1 : 1);

  // Drift: hard steering at speed breaks the rear loose. Drifting charges
  // the boost meter — the game's core gamble, paid for in grip.
  const wantDrift = Math.abs(steerInput) > 0.5 && speedAbs > 360;
  car.drifting = wantDrift;
  if (wantDrift) car.boostMeter = Math.min(100, car.boostMeter + C.boostGainDrift * dt);

  // Boost: faster top speed and harder acceleration, at meter cost.
  const wantBoost = ctl.boost && car.boostMeter > 1 && car.speed > 60;
  if (wantBoost && !car.boosting && fx) fx.boostFlame?.();
  car.boosting = wantBoost;
  if (wantBoost) {
    car.boostMeter = Math.max(0, car.boostMeter - C.boostDrain * dt);
    if (fx) fx.onBoostTick?.(car);
  }

  // Longitudinal.
  const maxSpeed = car.offTrack
    ? C.offTrackMax
    : wantBoost ? C.boostMax : C.baseMax;
  if (ctl.up) {
    car.speed += (wantBoost ? C.boostAccel : C.accel) * dt;
  } else if (ctl.down) {
    if (car.speed > 30) car.speed -= C.brake * dt;
    else car.speed -= C.accel * 0.55 * dt; // reverse
  } else {
    car.speed -= car.speed * 0.55 * dt; // coast drag
  }
  if (car.speed > maxSpeed) car.speed = Math.max(maxSpeed, car.speed - 900 * dt);
  if (car.speed < -C.reverseMax) car.speed = -C.reverseMax;

  // Velocity follows heading with grip; drifting keeps old momentum.
  const grip = car.offTrack ? C.offTrackGrip : wantDrift ? C.driftGrip : C.grip;
  const fx0 = Math.cos(car.angle);
  const fy0 = Math.sin(car.angle);
  const targetVx = fx0 * car.speed;
  const targetVy = fy0 * car.speed;
  const k = Math.min(1, grip * dt);
  car.vx += (targetVx - car.vx) * k;
  car.vy += (targetVy - car.vy) * k;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = car.vx * fx0 + car.vy * fy0;

  // Skid marks while sliding.
  if (wantDrift && fx) {
    const bx = car.x - fx0 * 12;
    const by = car.y - fy0 * 12;
    fx.onSkid?.(prevX - fx0 * 12, prevY - fy0 * 12, bx, by);
  }

  // Wall scrape: outside the wall line, clamp the car onto the wall line
  // itself and bleed speed. A relative push-back used to compound with a
  // stale projection and fling cars off the circuit; an absolute clamp
  // cannot do that, however far out the car got.
  const proj2 = project(track, car.x, car.y, car.trackIdx);
  car.trackIdx = proj2.idx;
  car.trackS = proj2.s;
  car.lateral = proj2.lateral;
  const over = Math.abs(proj2.lateral) - wallDist;
  car.scraping = over > 0;
  if (car.scraping) {
    const t = track.tangents[proj2.idx];
    const p = track.points[proj2.idx];
    const clamped = wallDist * Math.sign(proj2.lateral);
    car.x = p[0] - t[1] * clamped;
    car.y = p[1] + t[0] * clamped;
    car.lateral = clamped;
    // Slide along the wall instead of sticking to it: keep only the
    // velocity component along the track, and scrub the nose toward the
    // wall's direction so the car drives along the barrier and escapes
    // instead of grinding to a halt nose-first into it.
    const along = car.vx * t[0] + car.vy * t[1];
    car.vx = t[0] * along;
    car.vy = t[1] * along;
    const want = Math.atan2(t[1], t[0]) + (along < 0 ? Math.PI : 0);
    let da = want - car.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    car.angle += Math.max(-2.5 * dt, Math.min(2.5 * dt, da));
    car.speed = Math.max(0, car.speed - C.wallScrape * dt * 0.4);
    if (fx) fx.onScrape?.(car);
  }

  // Lap bookkeeping: crossing s=0 counts only after the halfway checkpoint.
  // The checkpoint is set by CROSSING the halfway line, not by being past
  // it: cars start just behind the line at s ~ length, which is past half
  // the lap, and the old "s > half" test counted a lap the moment they
  // crossed the line for the first time.
  const s = car.trackS;
  if (car.lastS < track.length * 0.5 && s >= track.length * 0.5) car.checkpoint = true;
  if (car.lastS > track.length * 0.85 && s < track.length * 0.15 && car.checkpoint) {
    car.checkpoint = false;
    const lapTime = raceTime - car.lapStart;
    if (car.lap > 1 || lapTime > 5) {
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
    }
    car.lap += 1;
    car.lapStart = raceTime;
    if (fx) fx.onLap?.(car);
  }
  car.lastS = s;
  car.progress = (car.lap - 1) * track.length + s;
}
