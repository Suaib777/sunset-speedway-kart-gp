// Sunset Speedway circuit: a closed Catmull-Rom spline through hand-placed
// control points, sampled into an arc-length table every other system uses
// (physics, AI racing line, lap timing, minimap, scenery placement).

export const TRACK_WIDTH = 196;          // asphalt width in world units
export const WORLD = { w: 3200, h: 2300 };

// Control points trace a coastal loop: a long start straight along the south
// shore, a lighthouse hairpin in the west, esses through the palm grove, a
// fast northern sweeper and a tightening final corner back to the line.
const CONTROL = [
  [700, 1850], [1250, 1920], [1850, 1900], [2400, 1780], [2720, 1500],
  [2680, 1150], [2380, 920], [2050, 980], [1780, 760], [1500, 880],
  [1220, 700], [950, 780], [700, 560], [460, 700], [380, 1050],
  [520, 1380], [430, 1680], [520, 1880],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

const SAMPLES_PER_SEGMENT = 48;
export const points = [];   // {x, y, tx, ty, nx, ny, s, curve}
let totalLength = 0;

(function build() {
  const n = CONTROL.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) raw.push(catmull(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
  }
  for (let i = 0; i < raw.length; i++) {
    const [x, y] = raw[i];
    const [px, py] = raw[(i - 1 + raw.length) % raw.length];
    const [qx, qy] = raw[(i + 1) % raw.length];
    let tx = qx - px, ty = qy - py;
    const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
    if (i > 0) totalLength += Math.hypot(x - raw[i - 1][0], y - raw[i - 1][1]);
    points.push({ x, y, tx, ty, nx: -ty, ny: tx, s: totalLength, curve: 0 });
  }
  totalLength += Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
  // Curvature estimate: heading change over a look-ahead window, for AI braking.
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 26) % points.length];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    a.curve = Math.atan2(cross, dot);
  }
})();

export const LENGTH = totalLength;
export const START_S = 260; // start/finish line sits on the south straight

/** Point at arc length s (wraps), with lateral offset across the track. */
export function at(s, lateral = 0) {
  let wrapped = ((s % LENGTH) + LENGTH) % LENGTH;
  // Binary search the sample table, then interpolate between neighbours.
  let lo = 0, hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = points[lo], b = points[(lo + 1) % points.length];
  const segLen = ((b.s - a.s) + LENGTH) % LENGTH || 1;
  const t = Math.min(1, Math.max(0, (wrapped - a.s) / segLen));
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
  let tx = a.tx + (b.tx - a.tx) * t, ty = a.ty + (b.ty - a.ty) * t;
  const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m;
  return {
    x: x + (-ty) * lateral, y: y + tx * lateral,
    tx, ty, nx: -ty, ny: tx,
    angle: Math.atan2(ty, tx),
    curve: a.curve + (b.curve - a.curve) * t,
  };
}

/** Nearest centreline sample to (x, y), searching outward from a hint index. */
export function nearest(x, y, hint = 0) {
  let best = hint, bestD = Infinity;
  const n = points.length;
  for (let step = 0; step < n; step += 6) {
    for (const idx of [(hint + step) % n, (hint - step + n * 2) % n]) {
      const p = points[idx];
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) { bestD = d; best = idx; }
    }
    if (step > 90 && bestD < 400 * 400) break;
  }
  for (let k = -6; k <= 6; k++) {
    const idx = (best + k + n) % n, p = points[idx];
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) { bestD = d; best = idx; }
  }
  const p = points[best];
  const lateral = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { index: best, s: p.s, lateral, dist: Math.sqrt(bestD), point: p };
}

/** Deterministic pseudo-random generator so scenery is identical every load. */
export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
