// Race orchestration. One job: the state machine (title → countdown →
// racing → finish) plus the gamble — near-miss chains, pickups, standings
// and the camera. Physics lives in physics.js, drawing in render.js.

import { CONFIG } from './config.js';
import { buildTrack, pointAt, project } from './track.js';
import { createCar, updateCar } from './physics.js';
import { createRivals, updateRival } from './rivals.js';
import { createParticles } from './particles.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { mulberry32, range } from './random.js';
import { drawScene, drawTitle } from './render.js';

export function createGame(canvas) {
  const track = buildTrack(CONFIG.trackPoints);
  const particles = createParticles();
  const audio = createAudio();
  const input = createInput(canvas);

  // The night city around the circuit, fixed per seed.
  const rng = mulberry32(20261202);
  const city = [];
  for (let i = 0; i < 110; i++) {
    const b = {
      x: range(rng, -300, 3900),
      y: range(rng, -100, 2900),
      w: range(rng, 60, 230),
      h: range(rng, 50, 190),
      color: ['#0d1330', '#120e2a', '#0a1f2e', '#1a0f2e'][Math.floor(rng() * 4)],
      alpha: 0.55 + rng() * 0.4,
      windows: [],
    };
    const nw = 3 + Math.floor(rng() * 6);
    for (let k = 0; k < nw; k++) {
      b.windows.push([6 + rng() * (b.w - 14), 6 + rng() * (b.h - 14)]);
    }
    city.push(b);
  }

  const S = {
    track,
    city,
    particles,
    time: 0,
    cars: [],
    player: null,
    rivals: [],
    pickups: [],
    score: 0,
    chain: 1,
    chainTimer: 0,
    bestChain: 1,
    pickupsTaken: 0,
    position: 6,
    standings: [],
    announcements: [],
    race: { phase: 'title', countdownT: 3.2, raceTime: 0, paused: false, lastBeep: 4 },
    camera: { x: 500, y: 900, zoom: 0.5, shakeX: 0, shakeY: 0 },
    autopilot: false,
    shot: null,
  };

  function gridSpot(back, lateral) {
    const p = pointAt(track, track.length - back);
    return {
      x: p.x - p.tangent[1] * lateral,
      y: p.y + p.tangent[0] * lateral,
      angle: Math.atan2(p.tangent[1], p.tangent[0]),
    };
  }

  function reset() {
    const p0 = gridSpot(30, 0);
    const player = createCar({
      name: CONFIG.playerName,
      color: CONFIG.playerColor,
      isPlayer: true,
      x: p0.x,
      y: p0.y,
      angle: p0.angle,
      boostMeter: 55,
    });
    player.rng = mulberry32(1234);
    player.nextBoostAt = 3;
    player.lineTimer = 0;
    S.player = player;
    S.rivals = createRivals(track, 99);
    S.cars = [player, ...S.rivals];
    // Seed every car's track position from its grid spot. Without this,
    // trackS/trackIdx start at 0 while the car sits at s ~ length, and the
    // first physics tick thinks it just crossed the halfway line.
    for (const c of S.cars) {
      const pr = project(track, c.x, c.y, 0);
      c.trackIdx = pr.idx;
      c.trackS = pr.s;
      c.lastS = pr.s;
      c.lateral = pr.lateral;
    }
    S.pickups = CONFIG.pickups.map((pk) => ({
      s: pk[0] * track.length,
      lat: pk[1],
      taken: false,
      respawnAt: 0,
    }));
    S.score = 0;
    S.chain = 1;
    S.chainTimer = 0;
    S.bestChain = 1;
    S.pickupsTaken = 0;
    S.position = 6;
    S.announcements = [];
    S.race = { phase: 'title', countdownT: 3.2, raceTime: 0, paused: false, lastBeep: 4 };
    S.autopilot = false;
    updateStandings();
    S.camera.x = 500;
    S.camera.y = 900;
    S.camera.zoom = 0.5;
  }

  // Floating score text above the car — flipped below it when the car is
  // near the top of the screen, so the text never clips off the frame, and
  // stacked below the previous one when two fire in the same moment (a
  // near-miss and a pickup cell landing together used to print on top of
  // each other).
  let lastFloat = { t: -10, y: 0 };
  function floatText(car, dy, str, color, big) {
    const screenY = (car.y - S.camera.y) * S.camera.zoom + CONFIG.canvasH / 2;
    let y = screenY < 110 ? car.y + 56 : car.y + dy;
    if (S.time - lastFloat.t < 0.8) {
      // A float placed a moment ago is still on screen: stack below it.
      y = lastFloat.y + 36;
    }
    lastFloat = { t: S.time, y };
    particles.text(car.x, y, str, color, big);
  }

  function announce(text, sub, color, big) {
    S.announcements.push({ text, sub: sub || '', color: color || '#ffffff', life: 2.3, big: !!big });
    if (S.announcements.length > 3) S.announcements.shift();
  }

  function updateStandings() {
    const key = (c) => (c.finished ? 1e12 - c.finishTime * 1000 : c.progress);
    S.standings = [...S.cars].sort((a, b) => key(b) - key(a));
    S.position = S.standings.indexOf(S.player) + 1;
  }

  // The gamble's payoff: a pass close enough and fast enough to count.
  const prevAhead = new Map();
  function checkNearMiss() {
    const P = S.player;
    for (const r of S.rivals) {
      const wasAhead = prevAhead.get(r.name) ?? true;
      const nowAhead = P.progress > r.progress;
      if (wasAhead && !nowAhead) {
        // We just lost a place — nothing.
      } else if (!wasAhead && nowAhead) {
        // We just passed them. Was it a gamble?
        const lateralGap = Math.abs(P.lateral - r.lateral);
        const d = Math.hypot(P.x - r.x, P.y - r.y);
        if (lateralGap < CONFIG.gamble.nearMissLateral && d < 110 && P.speed > r.speed + CONFIG.gamble.nearMissSpeed) {
          S.chain += 1;
          S.chainTimer = CONFIG.gamble.chainWindow;
          if (S.chain > S.bestChain) S.bestChain = S.chain;
          const pts = 100 * S.chain;
          S.score += pts;
          P.boostMeter = Math.min(100, P.boostMeter + CONFIG.car.boostGainNearMiss);
          floatText(P, -46, `NEAR MISS x${S.chain} +${pts}`, '#ffd23f', true);
          particles.addShake(5);
          audio.nearMiss(S.chain);
          announce(`NEAR MISS x${S.chain}`, `+${pts} pts — boost fed`, '#ffd23f', false);
        }
      }
      prevAhead.set(r.name, nowAhead);
    }
  }

  // Callbacks the physics layer fires back into the race.
  const fx = {
    onSkid(x1, y1, x2, y2) {
      particles.skid(x1, y1, x2, y2);
    },
    onBoostTick(car) {
      const bx = car.x - Math.cos(car.angle) * 20;
      const by = car.y - Math.sin(car.angle) * 20;
      particles.flame(bx, by, car.angle);
    },
    onScrape(car) {
      if (!car.isPlayer) return;
      particles.spark(car.x, car.y, '#ffb347', 3, 260);
      particles.addShake(2.5);
      audio.scrape();
      if (S.chain > 1) {
        S.chain = 1;
        S.chainTimer = 0;
        announce('CHAIN LOST', 'the wall always collects', '#ff5e5e', false);
      }
    },
    onLap(car) {
      if (!car.isPlayer) return;
      if (car.lap <= CONFIG.laps) {
        announce(`LAP ${car.lap}`, car.lap > CONFIG.laps ? '' : 'keep the chain alive', '#00e5ff', true);
      }
    },
  };

  function collectPickups() {
    const P = S.player;
    for (const pk of S.pickups) {
      if (pk.taken) {
        if (S.race.raceTime > pk.respawnAt) pk.taken = false;
        continue;
      }
      let ds = Math.abs(P.trackS - pk.s);
      ds = Math.min(ds, track.length - ds);
      if (ds < 55 && Math.abs(P.lateral - pk.lat) < 48) {
        pk.taken = true;
        pk.respawnAt = S.race.raceTime + 20;
        P.boostMeter = Math.min(100, P.boostMeter + CONFIG.gamble.pickupBoost);
        S.score += CONFIG.gamble.pickupScore;
        S.pickupsTaken += 1;
        floatText(P, -40, `CELL +${CONFIG.gamble.pickupScore}`, '#00e5ff', false);
        audio.pickup();
      }
    }
  }

  function startCountdown() {
    audio.ensure();
    S.race.phase = 'countdown';
    S.race.countdownT = 3.2;
    S.race.lastBeep = 4;
    S.camera.x = S.player.x;
    S.camera.y = S.player.y;
    S.camera.zoom = 0.85;
  }

  function finishRace() {
    const P = S.player;
    P.finished = true;
    P.finishTime = S.race.raceTime;
    S.score += CONFIG.gamble.finishBonus[S.position - 1];
    S.race.phase = 'finished';
    audio.finish();
    particles.confetti(P.x, P.y);
    particles.addShake(6);
  }

  function update(dt) {
    S.time += dt;
    particles.update(dt);
    for (let i = S.announcements.length - 1; i >= 0; i--) {
      S.announcements[i].life -= dt;
      if (S.announcements[i].life <= 0) S.announcements.splice(i, 1);
    }

    const race = S.race;
    if (input.wasPressed('KeyM')) audio.toggleMute();

    if (race.phase === 'title') {
      // Slow orbit around the start line while the title sits on top.
      S.camera.x = 500 + Math.sin(S.time * 0.1) * 120;
      S.camera.y = 900 + Math.cos(S.time * 0.13) * 80;
      S.camera.zoom = 0.5;
      if (input.wasPressed('Enter') || input.clicked) startCountdown();
      return;
    }

    if (input.wasPressed('KeyP') && (race.phase === 'racing' || race.phase === 'countdown')) {
      race.paused = !race.paused;
    }
    if (input.wasPressed('KeyR') && (race.phase === 'finished' || race.paused)) {
      reset();
      return;
    }
    if (race.paused) return;

    if (race.phase === 'countdown') {
      race.countdownT -= dt;
      const n = Math.ceil(race.countdownT);
      if (n < race.lastBeep && n > 0) {
        race.lastBeep = n;
        audio.countdown(false);
      }
      if (race.countdownT <= 0) {
        race.phase = 'racing';
        race.raceTime = 0;
        for (const c of S.cars) {
          c.lapStart = 0;
          c.lastS = c.trackS;
          c.checkpoint = false;
        }
        audio.countdown(true);
        announce('GO!', '', '#00ff9d', true);
      }
      return;
    }

    if (race.phase === 'racing') {
      race.raceTime += dt;
      const P = S.player;

      // Player control — or the autopilot in screenshot modes.
      let ctl;
      if (S.autopilot) {
        updateRival(P, dt, track, race.raceTime, P.progress, fx);
      } else {
        ctl = {
          up: input.up,
          down: input.down,
          left: input.left,
          right: input.right,
          boost: input.boost,
        };
        updateCar(P, ctl, dt, track, fx, race.raceTime);
      }
      for (const r of S.rivals) {
        updateRival(r, dt, track, race.raceTime, P.progress, fx);
        if (!r.finished && r.lap > CONFIG.laps) {
          r.finished = true;
          r.finishTime = race.raceTime;
        }
      }
      checkNearMiss();
      collectPickups();

      // Chain decay.
      if (S.chain > 1) {
        S.chainTimer -= dt;
        if (S.chainTimer <= 0) {
          S.chain = 1;
          S.chainTimer = 0;
        }
      }
      updateStandings();

      // Engine sound follows speed.
      audio.setEngine(Math.abs(P.speed) / CONFIG.car.boostMax, P.boosting);

      // Camera chases the player; boost widens the view for speed feel.
      const targetZoom = P.boosting ? 0.8 : 0.9;
      S.camera.zoom += (targetZoom - S.camera.zoom) * Math.min(1, dt * 2);
      S.camera.x += (P.x - S.camera.x) * Math.min(1, dt * 5);
      S.camera.y += (P.y - S.camera.y) * Math.min(1, dt * 5);

      if (P.lap > CONFIG.laps && !P.finished) finishRace();
    }

    if (race.phase === 'finished') {
      // Let the world idle behind the results: rivals cruise on. The clock
      // stays frozen at the player's finish time.
      for (const r of S.rivals) {
        if (!r.finished) updateRival(r, dt, track, race.raceTime, S.player.progress, fx);
      }
      updateStandings();
    }
  }

  function draw(ctx) {
    const sh = particles.shake;
    S.camera.shakeX = sh.x;
    S.camera.shakeY = sh.y;
    if (S.race.phase === 'title') drawTitle(ctx, S);
    else drawScene(ctx, S);
  }

  // Screenshot modes: deterministic staged states, still rendered by the
  // game's own code. ?shot=start|play|near|finish&seed=N
  function applyShot(name, seed) {
    S.shot = name;
    const rngShot = mulberry32(seed || 1);
    if (name === 'start') {
      reset();
      return;
    }
    if (name === 'play' || name === 'near') {
      reset();
      S.race.phase = 'racing';
      S.race.raceTime = 24;
      S.autopilot = true;
      // The autopilot drives the player here, so it gets the AI's steering
      // multiplier too; human driving keeps the default.
      S.player.steerMul = 1.4;
      // Mid-race, lap 2, spread along the track near the S-curves.
      const base = track.length * 0.42;
      S.cars.forEach((c, i) => {
        const s = base + (5 - i) * 95 + rngShot() * 30;
        const p = pointAt(track, s);
        const lat = (rngShot() - 0.5) * 110;
        c.x = p.x - p.tangent[1] * lat;
        c.y = p.y + p.tangent[0] * lat;
        c.angle = Math.atan2(p.tangent[1], p.tangent[0]);
        c.speed = 380 + rngShot() * 90;
        c.vx = Math.cos(c.angle) * c.speed;
        c.vy = Math.sin(c.angle) * c.speed;
        c.lap = 2;
        c.lapStart = 12;
        c.lastS = s;
        c.trackS = s;
        // Keep the projection window honest: trackIdx must match trackS,
        // or the first physics tick snaps the car back to the start line.
        c.trackIdx = Math.floor((s / track.length) * track.points.length) % track.points.length;
        c.progress = track.length + s;
        c.boostMeter = 60 + rngShot() * 40;
        c.checkpoint = false;
      });
      S.player.boostMeter = 78;
      S.player.boosting = true;
      S.score = 1840;
      S.chain = 2;
      S.chainTimer = 5.5;
      S.bestChain = 3;
      S.player.bestLap = 61.42;
      S.camera.x = S.player.x;
      S.camera.y = S.player.y;
      S.camera.zoom = 0.88;
      if (name === 'near') {
        // Stage the gamble mid-pass: the player threads VEX on the inside.
        // Stage the gamble mid-pass: the player threads VEX on the inside.
        // No staged text: the pass itself fires a real near-miss (chain
        // 3 -> 4) within the first half-second, which is what the shot
        // shows. VEX is pinned to the centreline so the pass always counts
        // as a near-miss (lateral gap 34 < 62, distance < 110).
        const vex = S.rivals[0];
        const vp = pointAt(track, vex.trackS);
        vex.x = vp.x;
        vex.y = vp.y;
        vex.lateral = 0;
        vex.trackIdx = Math.floor((vex.trackS / track.length) * track.points.length) % track.points.length;
        const p = pointAt(track, vex.trackS + 26);
        S.player.x = p.x - p.tangent[1] * 34;
        S.player.y = p.y + p.tangent[0] * 34;
        S.player.angle = Math.atan2(p.tangent[1], p.tangent[0]);
        S.player.speed = 640;
        S.player.vx = Math.cos(S.player.angle) * 640;
        S.player.vy = Math.sin(S.player.angle) * 640;
        S.player.lateral = 34;
        S.player.trackS = vex.trackS + 26;
        S.player.trackIdx = Math.floor(((vex.trackS + 26) / track.length) * track.points.length) % track.points.length;
        S.player.progress = track.length + vex.trackS + 26;
        S.chain = 3;
        S.chainTimer = 5.8;
        S.bestChain = 3;
        S.score = 2410;
        prevAhead.set(vex.name, false);
        particles.flame(S.player.x - 20, S.player.y, S.player.angle);
        S.camera.x = S.player.x;
        S.camera.y = S.player.y;
      }
      updateStandings();
      return;
    }
    if (name === 'finish') {
      reset();
      S.race.phase = 'finished';
      S.race.raceTime = 187.34;
      S.player.lap = 4;
      S.player.finished = true;
      S.player.finishTime = 187.34;
      S.player.bestLap = 58.91;
      S.player.boostMeter = 12;
      S.score = 3120 + CONFIG.gamble.finishBonus[0];
      S.bestChain = 4;
      S.pickupsTaken = 7;
      S.rivals.forEach((r, i) => {
        r.finished = true;
        r.finishTime = 188.5 + i * 1.7;
        r.lap = 4;
      });
      S.player.progress = 3 * track.length + 10;
      S.rivals.forEach((r, i) => { r.progress = 3 * track.length - (i + 1) * 40; });
      updateStandings();
      particles.confetti(S.player.x, S.player.y);
      return;
    }
    reset();
  }

  reset();
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (shot) applyShot(shot, Number(params.get('seed') || 1));

  return {
    state: S,
    update,
    draw,
    reset,
    startCountdown,
    get input() { return input; },
  };
}
