// Drawing. One job: everything the player sees — the neon city, the track,
// the cars, the HUD and the title / finish screens. No game logic lives here.

import { CONFIG } from './config.js';
import { pointAt } from './track.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, accent) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 10, 26, 0.78)';
  ctx.strokeStyle = accent || 'rgba(0, 229, 255, 0.55)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color, weight, align) {
  ctx.font = `${weight || 700} ${size}px ${FONT}`;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function fmtTime(t) {
  if (!t || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

// ---- world ----

function drawBackground(ctx, cam, S) {
  const W = CONFIG.canvasW;
  const H = CONFIG.canvasH;
  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, W, H);
  // Distant city blocks, drawn in world space so they parallax with the camera.
  ctx.save();
  ctx.translate(W / 2 - cam.x * cam.zoom, H / 2 - cam.y * cam.zoom);
  ctx.scale(cam.zoom, cam.zoom);
  for (const b of S.city) {
    ctx.fillStyle = b.color;
    ctx.globalAlpha = b.alpha;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    // Lit windows.
    ctx.fillStyle = '#ffd166';
    ctx.globalAlpha = b.alpha * 0.8;
    for (const win of b.windows) ctx.fillRect(b.x + win[0], b.y + win[1], 4, 5);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // Soft vignette so the road pops.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,10,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

function drawTrack(ctx, cam, S) {
  const track = S.track;
  const W = CONFIG.canvasW;
  const H = CONFIG.canvasH;
  ctx.save();
  ctx.translate(W / 2 - cam.x * cam.zoom + cam.shakeX, H / 2 - cam.y * cam.zoom + cam.shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  const pts = track.points;
  const N = pts.length;

  // Road bed.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  ctx.closePath();
  ctx.strokeStyle = '#181b2e';
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();
  // Asphalt inner tint.
  ctx.strokeStyle = '#20243a';
  ctx.lineWidth = track.halfWidth * 2 - 26;
  ctx.stroke();

  // Neon edges: cyan inside, magenta outside.
  const edge = (offset, color, width) => {
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const p = pts[i % N];
      const t = track.tangents[i % N];
      const x = p[0] - t[1] * offset;
      const y = p[1] + t[0] * offset;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
  };
  edge(track.halfWidth - 4, '#00e5ff', 4);
  edge(-(track.halfWidth - 4), '#ff2e88', 4);

  // Centre dashes.
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white curbs on the tightest corners.
  for (let i = 0; i < N; i += 6) {
    if (Math.abs(track.curve[i]) < 0.045) continue;
    const p = pts[i];
    const t = track.tangents[i];
    const side = track.curve[i] > 0 ? 1 : -1;
    ctx.fillStyle = (Math.floor(i / 6) % 2 === 0) ? '#ff3b30' : '#ffffff';
    ctx.fillRect(p[0] - t[1] * side * (track.halfWidth - 2) - 5, p[1] + t[0] * side * (track.halfWidth - 2) - 5, 10, 10);
  }

  // Start / finish gantry + checkered line at s = 0.
  const s0 = pointAt(track, 0);
  const t0 = s0.tangent;
  const nx = -t0[1];
  const ny = t0[0];
  for (let k = -6; k < 6; k++) {
    for (let r = 0; r < 2; r++) {
      ctx.fillStyle = (k + r) % 2 === 0 ? '#ffffff' : '#111111';
      const cx = s0.x + nx * (k * 15) + t0[0] * (r * 12 - 6);
      const cy = s0.y + ny * (k * 15) + t0[1] * (r * 12 - 6);
      ctx.fillRect(cx - 7, cy - 7, 15, 15);
    }
  }
  text(ctx, 'START / FINISH', s0.x + nx * 150, s0.y + ny * 150 - 90, 26, '#ffffff', 900, 'center');

  // Corner chevrons: braking cues on hard corners.
  for (let i = 0; i < N; i += 40) {
    if (Math.abs(track.curve[i]) < 0.06) continue;
    const p = pts[i];
    const t = track.tangents[i];
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(Math.atan2(t[1], t[0]));
    ctx.fillStyle = 'rgba(255, 210, 63, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(18, 0);
    ctx.lineTo(0, 14);
    ctx.lineTo(8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Pickup cells: glowing orbs on the racing line and near the walls.
  for (const pk of S.pickups) {
    if (pk.taken) continue;
    const p = pointAt(track, pk.s);
    const x = p.x - p.tangent[1] * pk.lat;
    const y = p.y + p.tangent[0] * pk.lat;
    const pulse = 1 + Math.sin(S.time * 5 + pk.s) * 0.18;
    ctx.save();
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath();
    ctx.arc(x, y, 13 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#062a33';
    ctx.font = `900 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', x, y + 1);
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }

  // Cars, furthest first so overlaps read correctly.
  const cars = [...S.cars].sort((a, b) => (b.y - a.y));
  for (const car of cars) drawCar(ctx, car);

  S.particles.drawWorld(ctx);
  ctx.restore();
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Ground glow.
  ctx.shadowColor = car.color;
  ctx.shadowBlur = 22;
  ctx.fillStyle = car.color;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 16, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.rotate(car.angle);
  // Headlight cone.
  const hg = ctx.createLinearGradient(18, 0, 120, 0);
  hg.addColorStop(0, 'rgba(255, 244, 180, 0.30)');
  hg.addColorStop(1, 'rgba(255, 244, 180, 0)');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.moveTo(16, -7);
  ctx.lineTo(120, -34);
  ctx.lineTo(120, 34);
  ctx.lineTo(16, 7);
  ctx.closePath();
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -19, -10, 38, 20, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -19, -10, 38, 7, 6);
  ctx.fill();
  // Cockpit + nose stripe.
  ctx.fillStyle = '#0b1020';
  roundRect(ctx, -4, -7, 13, 14, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(12, -2, 6, 4);
  // Boost flame.
  if (car.boosting) {
    ctx.fillStyle = '#7df9ff';
    ctx.beginPath();
    ctx.moveTo(-19, -6);
    ctx.lineTo(-30 - Math.random() * 12, 0);
    ctx.lineTo(-19, 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.rotate(-car.angle);
  // Name tag.
  ctx.font = `800 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(car.name, 0, -24);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(car.name, 0, -24);
  ctx.restore();
}

// ---- HUD ----

function drawHUD(ctx, S) {
  const W = CONFIG.canvasW;
  const H = CONFIG.canvasH;
  const P = S.player;
  const race = S.race;

  // Top-left: lap / position / time.
  panel(ctx, 16, 14, 300, 92, 'rgba(0,229,255,0.6)');
  text(ctx, `LAP ${Math.min(P.lap, CONFIG.laps)}/${CONFIG.laps}`, 30, 46, 26, '#ffffff', 900);
  text(ctx, `POS ${S.position}/6`, 30, 80, 26, S.position <= 3 ? '#00ff9d' : '#ffffff', 900);
  text(ctx, `TIME ${fmtTime(race.raceTime)}`, 168, 46, 18, '#bfefff', 700);
  text(ctx, `BEST ${fmtTime(P.bestLap)}`, 168, 80, 18, '#bfefff', 700);

  // Score + chain multiplier.
  panel(ctx, 16, 116, 300, 58, S.chain > 1 ? 'rgba(255,210,63,0.9)' : 'rgba(255,255,255,0.25)');
  text(ctx, `SCORE ${S.score}`, 30, 140, 22, '#ffffff', 900);
  text(ctx, S.chain > 1 ? `CHAIN x${S.chain} — ${S.chainTimer.toFixed(1)}s` : 'CHAIN x1 — near-miss to build it', 30, 166, 15, S.chain > 1 ? '#ffd23f' : '#9fb3c8', 800);

  // Standings, bottom-left.
  panel(ctx, 16, H - 178, 218, 164, 'rgba(160,107,255,0.55)');
  text(ctx, 'STANDINGS', 30, H - 152, 14, '#c9b3ff', 800);
  S.standings.forEach((c, i) => {
    const y = H - 128 + i * 22;
    const col = c.isPlayer ? '#00ff9d' : '#ffffff';
    text(ctx, `${i + 1}`, 30, y, 15, col, 900);
    text(ctx, c.name, 56, y, 15, col, 800);
    text(ctx, c.finished ? 'FIN' : `LAP ${Math.min(c.lap, CONFIG.laps)}`, 150, y, 14, '#9fb3c8', 700);
  });

  // Minimap, top-right.
  const mw = 210;
  const mh = 150;
  const mx = W - mw - 16;
  const my = 14;
  panel(ctx, mx, my, mw, mh, 'rgba(255,46,136,0.55)');
  text(ctx, 'NEON LOOP', mx + 12, my + 20, 13, '#ffb3d1', 800);
  const xs = S.track.points.map((p) => p[0]);
  const ys = S.track.points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const sc = Math.min((mw - 30) / (maxX - minX), (mh - 40) / (maxY - minY));
  const ox = mx + 15 + ((mw - 30) - (maxX - minX) * sc) / 2;
  const oy = my + 28 + ((mh - 40) - (maxY - minY) * sc) / 2;
  const mapPt = (x, y) => [ox + (x - minX) * sc, oy + (y - minY) * sc];
  ctx.save();
  ctx.beginPath();
  S.track.points.forEach((p, i) => {
    const [a, b] = mapPt(p[0], p[1]);
    if (i === 0) ctx.moveTo(a, b);
    else ctx.lineTo(a, b);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.stroke();
  for (const c of S.cars) {
    const [a, b] = mapPt(c.x, c.y);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(a, b, c.isPlayer ? 6 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (c.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();

  // Speed + boost, bottom-right.
  const kmh = Math.round(Math.abs(P.speed) * 0.55);
  panel(ctx, W - 300, H - 118, 284, 104, P.boosting ? 'rgba(0,229,255,0.95)' : 'rgba(0,229,255,0.5)');
  text(ctx, `${kmh}`, W - 286, H - 46, 52, '#ffffff', 900);
  text(ctx, 'km/h', W - 186, H - 46, 16, '#9fb3c8', 700);
  text(ctx, P.boosting ? 'BOOST!' : 'BOOST — SPACE', W - 286, H - 88, 14, P.boosting ? '#00e5ff' : '#9fb3c8', 800);
  // Boost meter.
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, W - 286, H - 36, 256, 14, 7);
  ctx.fill();
  const bw = 256 * (P.boostMeter / 100);
  const bg = ctx.createLinearGradient(W - 286, 0, W - 30, 0);
  bg.addColorStop(0, '#00e5ff');
  bg.addColorStop(1, '#ff2e88');
  ctx.fillStyle = bg;
  if (bw > 2) {
    roundRect(ctx, W - 286, H - 36, bw, 14, 7);
    ctx.fill();
  }
  text(ctx, `${Math.round(P.boostMeter)}%`, W - 30, H - 22, 12, '#ffffff', 800, 'right');

  // Off-track / scrape warnings.
  if (P.offTrack) text(ctx, 'OFF TRACK — SLOW!', W / 2, 132, 24, '#ffb347', 900, 'center');
  if (P.scraping) text(ctx, 'WALL SCRAPE — CHAIN LOST', W / 2, 162, 20, '#ff5e5e', 900, 'center');

  // Centre announcements.
  for (const m of S.announcements) {
    const a = Math.min(1, m.life * 2);
    ctx.globalAlpha = a;
    text(ctx, m.text, W / 2, 220, m.big ? 44 : 28, m.color, 900, 'center');
    if (m.sub) text(ctx, m.sub, W / 2, 252, 18, '#ffffff', 700, 'center');
    ctx.globalAlpha = 1;
  }

  // Countdown lights.
  if (race.phase === 'countdown') {
    const n = Math.ceil(race.countdownT);
    const label = n > 0 ? String(n) : 'GO!';
    ctx.globalAlpha = 0.92;
    text(ctx, label, W / 2, H / 2 - 40, 110, n > 0 ? '#ffd23f' : '#00ff9d', 900, 'center');
    ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) {
      const lit = race.countdownT <= 3 - i;
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.arc(W / 2 - 56 + i * 56, H / 2 + 60, 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- screens ----

export function drawTitle(ctx, S) {
  const W = CONFIG.canvasW;
  const H = CONFIG.canvasH;
  drawBackground(ctx, S.camera, S);
  // Parked grid behind the title: draw the world dimmed.
  ctx.save();
  ctx.globalAlpha = 0.5;
  drawTrack(ctx, S.camera, S);
  ctx.restore();
  ctx.fillStyle = 'rgba(3, 5, 16, 0.55)';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createLinearGradient(0, 120, 0, 260);
  glow.addColorStop(0, '#00e5ff');
  glow.addColorStop(1, '#ff2e88');
  ctx.font = `900 84px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(CONFIG.gameName, W / 2, 210);
  ctx.fillStyle = glow;
  ctx.fillText(CONFIG.gameName, W / 2, 210);
  text(ctx, CONFIG.tagline, W / 2, 258, 22, '#ffffff', 800, 'center');
  panel(ctx, W / 2 - 330, 300, 660, 150, 'rgba(0,229,255,0.6)');
  text(ctx, 'THE GAMBLE', W / 2 - 310, 336, 20, '#00e5ff', 900);
  text(ctx, 'Draft a rival, thread the gap, and your near-miss chain', W / 2 - 310, 366, 17, '#ffffff', 700);
  text(ctx, 'multiplies your score and feeds your boost meter.', W / 2 - 310, 390, 17, '#ffffff', 700);
  text(ctx, 'Scrape the wall and the chain is gone. Boost into a', W / 2 - 310, 414, 17, '#ffffff', 700);
  text(ctx, 'corner and you will find out why. 3 laps. 6 cars. No mercy.', W / 2 - 310, 438, 17, '#ffffff', 700);
  text(ctx, 'ARROWS / WASD — drive      SPACE — boost      P — pause      M — mute', W / 2, 500, 17, '#bfefff', 700, 'center');
  text(ctx, 'CLICK OR PRESS ENTER TO RACE', W / 2, 566, 26, '#00ff9d', 900, 'center');
  text(ctx, 'NEON LOOP — 3 LAPS — 6 CARS — BOOST GAMBLING', W / 2, 640, 15, '#9fb3c8', 700, 'center');
}

export function drawFinish(ctx, S) {
  const W = CONFIG.canvasW;
  const H = CONFIG.canvasH;
  ctx.fillStyle = 'rgba(3, 5, 16, 0.72)';
  ctx.fillRect(0, 0, W, H);
  const P = S.player;
  const won = S.position === 1;
  text(ctx, won ? 'YOU WIN THE LOOP!' : 'RACE OVER', W / 2, 130, 56, won ? '#00ff9d' : '#ffffff', 900, 'center');
  text(ctx, `Finished P${S.position} of 6 — ${fmtTime(P.finishTime)}`, W / 2, 176, 24, '#bfefff', 700, 'center');
  panel(ctx, W / 2 - 300, 210, 600, 250, 'rgba(0,229,255,0.6)');
  text(ctx, 'RESULTS', W / 2 - 274, 248, 20, '#00e5ff', 900);
  const rows = [
    ['FINAL SCORE', String(S.score)],
    ['BEST LAP', fmtTime(P.bestLap)],
    ['NEAR-MISS CHAIN (BEST)', `x${S.bestChain}`],
    ['PICKUPS', String(S.pickupsTaken)],
    ['POSITION BONUS', `+${CONFIG.gamble.finishBonus[S.position - 1]}`],
  ];
  rows.forEach((r, i) => {
    const y = 286 + i * 34;
    text(ctx, r[0], W / 2 - 274, y, 18, '#9fb3c8', 700);
    text(ctx, r[1], W / 2 + 274, y, 18, '#ffffff', 900, 'right');
  });
  text(ctx, 'STANDINGS', W / 2 - 274, 470, 16, '#c9b3ff', 800);
  S.standings.forEach((c, i) => {
    const y = 500 + i * 24;
    text(ctx, `${i + 1}. ${c.name}`, W / 2 - 274, y, 17, c.isPlayer ? '#00ff9d' : '#ffffff', 800);
    text(ctx, c.finished ? fmtTime(c.finishTime) : '—', W / 2 + 274, y, 17, '#9fb3c8', 700, 'right');
  });
  text(ctx, 'PRESS R TO RACE AGAIN', W / 2, 664, 20, '#00ff9d', 900, 'center');
}

export function drawScene(ctx, S) {
  drawBackground(ctx, S.camera, S);
  drawTrack(ctx, S.camera, S);
  S.particles.drawSpeedLines(ctx, CONFIG.canvasW, CONFIG.canvasH, Math.abs(S.player.speed) / CONFIG.car.boostMax);
  drawHUD(ctx, S);
  if (S.race.phase === 'finished') drawFinish(ctx, S);
  if (S.race.paused) {
    ctx.fillStyle = 'rgba(3, 5, 16, 0.6)';
    ctx.fillRect(0, 0, CONFIG.canvasW, CONFIG.canvasH);
    text(ctx, 'PAUSED', CONFIG.canvasW / 2, 330, 64, '#ffffff', 900, 'center');
    text(ctx, 'P to resume — R to restart', CONFIG.canvasW / 2, 380, 20, '#bfefff', 700, 'center');
  }
}
