// The Cinder Peak circuit: a closed loop through sixteen control points,
// smoothed with a Catmull-Rom spline and resampled to near-uniform spacing so
// a sample index is almost an arc-length measure. Everything the race needs
// from the track — racing line, curvature, start pose, nearest-point lookup —
// is derived here and nowhere else.

export const TRACK_HALF_WIDTH = 27;

// Hand-laid control points: a long climb, a fast sweeper, a tight hairpin at
// the south-east, then a winding run back down to the start.
const CONTROL_POINTS = [
  [0, -430], [250, -415], [425, -285], [478, -60],
  [385, 60], [305, 165], [398, 268], [255, 392],
  [35, 345], [-55, 185], [-38, 30], [-185, -28],
  [-330, 55], [-438, -95], [-392, -305], [-205, -398],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function sampleSpline(points, stepsPerSegment) {
  const raw = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < stepsPerSegment; s++) raw.push(catmullRom(p0, p1, p2, p3, s / stepsPerSegment));
  }
  return raw;
}

// Resample a closed polyline so consecutive samples sit about `spacing`
// world units apart; returns points with heading and curvature filled in.
function resampleClosed(raw, spacing) {
  const n = raw.length;
  const cum = [0];
  for (let i = 1; i <= n; i++) {
    const a = raw[i - 1];
    const b = raw[i % n];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = cum[n];
  const pts = [];
  let seg = 1;
  for (let d = 0; d < total; d += spacing) {
    while (seg < n && cum[seg] < d) seg++;
    const a = raw[(seg - 1) % n];
    const b = raw[seg % n];
    const segLen = cum[seg] - cum[seg - 1];
    const t = segLen > 0 ? (d - cum[seg - 1]) / segLen : 0;
    pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    const prev = pts[(i - 1 + m) % m];
    const next = pts[(i + 1) % m];
    pts[i].angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const aPrev = Math.atan2(pts[i].y - prev.y, pts[i].x - prev.x);
    const aNext = Math.atan2(next.y - pts[i].y, next.x - pts[i].x);
    let turn = aNext - aPrev;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    pts[i].curvature = turn; // signed heading change per sample
  }
  return pts;
}

function buildTrack() {
  const control = CONTROL_POINTS.map(([x, y]) => ({ x, y }));
  const raw = sampleSpline(control, 24);
  const points = resampleClosed(raw, 4);
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return {
    points,
    count: points.length,
    spacing: length / points.length,
    length,
    halfWidth: TRACK_HALF_WIDTH,
    bounds: { minX, minY, maxX, maxY },
  };
}

export const TRACK = buildTrack();

// Wrap an index into [0, count).
export function wrapIndex(track, index) {
  const n = track.count;
  return ((index % n) + n) % n;
}

// The track point at a fractional index, interpolated.
export function pointAt(track, index) {
  const n = track.count;
  const i0 = Math.floor(index);
  const frac = index - i0;
  const a = track.points[wrapIndex(track, i0)];
  const b = track.points[wrapIndex(track, i0 + 1)];
  let da = b.angle - a.angle;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    angle: a.angle + da * frac,
    curvature: a.curvature + (b.curvature - a.curvature) * frac,
  };
}

// Signed distance of (x, y) from the centreline point `index`: positive to
// the left of the direction of travel.
export function lateralOffset(track, index, x, y) {
  const p = track.points[wrapIndex(track, Math.round(index))];
  const dx = x - p.x;
  const dy = y - p.y;
  return -Math.sin(p.angle) * dx + Math.cos(p.angle) * dy;
}

// Find the centreline sample nearest to (x, y), searching a window around
// `hint` (a full search when hint is null). Returns { index, dist, lateral }.
export function nearestSample(track, x, y, hint) {
  const n = track.count;
  let best = -1;
  let bestD2 = Infinity;
  const scan = (i) => {
    const p = track.points[i];
    const d2 = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  };
  if (hint === null || hint === undefined) {
    for (let i = 0; i < n; i++) scan(i);
  } else {
    for (let d = -60; d <= 60; d++) scan(wrapIndex(track, Math.round(hint) + d));
  }
  const p = track.points[best];
  const dx = x - p.x;
  const dy = y - p.y;
  return {
    index: best,
    dist: Math.sqrt(bestD2),
    lateral: -Math.sin(p.angle) * dx + Math.cos(p.angle) * dy,
  };
}

// How sharp the corner is just ahead: the largest heading change over the
// next `lookahead` samples, as a positive number (radians per sample summed).
export function cornerSeverity(track, index, lookahead) {
  let total = 0;
  for (let d = 0; d < lookahead; d++) {
    total += Math.abs(track.points[wrapIndex(track, Math.round(index) + d)].curvature);
  }
  return total;
}
