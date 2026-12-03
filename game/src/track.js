// The circuit. One job: turn control points into a smooth closed centreline
// and answer "where am I on the track?" for cars, laps and the minimap.

import { CONFIG } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(points, samplesPerSeg = 90) {
  const n = points.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let k = 0; k < samplesPerSeg; k++) {
      raw.push(catmullRom(p0, p1, p2, p3, k / samplesPerSeg));
    }
  }
  // Cumulative distance and per-sample tangent.
  const dist = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    dist.push(dist[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = dist[raw.length];
  const tangents = raw.map((_, i) => {
    const a = raw[(i - 1 + raw.length) % raw.length];
    const b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const m = Math.hypot(dx, dy) || 1;
    return [dx / m, dy / m];
  });
  // Curvature per sample (for corner chevrons and AI braking).
  const curve = raw.map((_, i) => {
    const t0 = tangents[(i - 4 + raw.length) % raw.length];
    const t1 = tangents[(i + 4) % raw.length];
    const cross = t0[0] * t1[1] - t0[1] * t1[0];
    return cross;
  });
  return { points: raw, dist, length, tangents, curve, halfWidth: CONFIG.halfWidth };
}

// Nearest centreline sample to (x, y), searching a window around lastIdx so
// cars never snap across the loop. Returns { idx, s, lateral, dist }.
export function project(track, x, y, lastIdx) {
  const N = track.points.length;
  const window = 90;
  let best = lastIdx;
  let bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (((lastIdx + k) % N) + N) % N;
    const p = track.points[i];
    const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // Lost the car (knocked far off the road): fall back to a full-track
  // search instead of reporting a lateral against a distant sample, which
  // used to fling the wall correction to infinity.
  if (bestD > 300 * 300) {
    for (let i = 0; i < N; i++) {
      const p = track.points[i];
      const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  const p = track.points[best];
  const t = track.tangents[best];
  // Lateral offset: +ve is to the left of travel.
  const lateral = -(x - p[0]) * t[1] + (y - p[1]) * t[0];
  return { idx: best, s: track.dist[best], lateral, dist: Math.sqrt(bestD) };
}

export function pointAt(track, s) {
  const N = track.points.length;
  const wrapped = ((s % track.length) + track.length) % track.length;
  // Binary search on cumulative distance.
  let lo = 0;
  let hi = N;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.dist[mid] < wrapped) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(0, lo - 1);
  const segLen = track.dist[i + 1] - track.dist[i] || 1;
  const f = (wrapped - track.dist[i]) / segLen;
  const a = track.points[i];
  const b = track.points[(i + 1) % N];
  return {
    x: a[0] + (b[0] - a[0]) * f,
    y: a[1] + (b[1] - a[1]) * f,
    tangent: track.tangents[i],
    curve: track.curve[i],
  };
}
