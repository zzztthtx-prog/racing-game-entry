// Painting the world. The static scene — grass, kerbs, asphalt, the start
// line, trees, tyre stacks and the start gantry — is rendered once to an
// offscreen canvas in world coordinates; each frame the game blits the
// slice the camera sees. The minimap is drawn live from the same geometry.

import { nearestSample } from './track.js';
import { mulberry32, randRange } from './random.js';

export const WORLD_PAD = 95;

export function worldBounds(track) {
  return {
    minX: Math.floor(track.bounds.minX - WORLD_PAD),
    minY: Math.floor(track.bounds.minY - WORLD_PAD),
    maxX: Math.ceil(track.bounds.maxX + WORLD_PAD),
    maxY: Math.ceil(track.bounds.maxY + WORLD_PAD),
  };
}

function edgePoint(p, side, dist) {
  return {
    x: p.x + -Math.sin(p.angle) * dist * side,
    y: p.y + Math.cos(p.angle) * dist * side,
  };
}

export function buildWorldCanvas(track) {
  const world = worldBounds(track);
  const canvas = document.createElement('canvas');
  canvas.width = world.maxX - world.minX;
  canvas.height = world.maxY - world.minY;
  const ctx = canvas.getContext('2d');
  ctx.translate(-world.minX, -world.minY);
  const rng = mulberry32(20261202);
  const pts = track.points;
  const n = track.count;
  const hw = track.halfWidth;

  // Grass: base, mowing stripes, then soft patches of varied green.
  ctx.fillStyle = '#4d7d38';
  ctx.fillRect(world.minX, world.minY, canvas.width, canvas.height);
  ctx.save();
  ctx.rotate(0.0);
  ctx.fillStyle = 'rgba(255,255,255,0.028)';
  for (let x = world.minX - 400; x < world.maxX + 400; x += 110) {
    ctx.fillRect(x, world.minY - 50, 55, canvas.height + 100);
  }
  ctx.restore();
  for (let i = 0; i < 300; i++) {
    const x = randRange(rng, world.minX, world.maxX);
    const y = randRange(rng, world.minY, world.maxY);
    const r = randRange(rng, 14, 52);
    ctx.fillStyle = rng() > 0.5 ? 'rgba(30,70,25,0.13)' : 'rgba(140,180,90,0.10)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * randRange(rng, 0.4, 0.8), rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Track ribbon: pale kerb backing, asphalt, then a worn centre.
  const ribbon = (width, style) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i <= n; i++) ctx.lineTo(pts[i % n].x, pts[i % n].y);
    ctx.stroke();
  };
  ribbon(hw * 2 + 9, '#e9e6df');
  ribbon(hw * 2, '#41464e');
  ribbon(hw * 2 - 12, '#474c55');

  // Red-and-white kerbs along both edges, four samples a block.
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const block = Math.floor(i / 4) % 2 === 0;
    ctx.fillStyle = block ? '#c8402f' : '#f2efe8';
    for (const side of [-1, 1]) {
      const aIn = edgePoint(a, side, hw - 0.5);
      const aOut = edgePoint(a, side, hw + 4.5);
      const bIn = edgePoint(b, side, hw - 0.5);
      const bOut = edgePoint(b, side, hw + 4.5);
      ctx.beginPath();
      ctx.moveTo(aIn.x, aIn.y);
      ctx.lineTo(bIn.x, bIn.y);
      ctx.lineTo(bOut.x, bOut.y);
      ctx.lineTo(aOut.x, aOut.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Centre dashes down the middle of the road.
  ctx.strokeStyle = 'rgba(240,240,230,0.5)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([14, 22]);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= n; i++) ctx.lineTo(pts[i % n].x, pts[i % n].y);
  ctx.stroke();
  ctx.setLineDash([]);

  drawStartLine(ctx, track);
  drawGantry(ctx, track);
  drawGrandstand(ctx, track, rng);
  drawTrees(ctx, track, rng, world);
  drawTyreStacks(ctx, track, rng);

  return { canvas, world };
}

// The chequered start/finish band across the road at sample 0.
function drawStartLine(ctx, track) {
  const p = track.points[0];
  const hw = track.halfWidth;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const cell = 4.4;
  const rows = 3;
  const cols = Math.floor((hw * 2) / cell);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#14151a' : '#f4f2ec';
      ctx.fillRect(-cell * rows / 2 + r * cell, -hw + c * cell, cell, cell);
    }
  }
  ctx.restore();
}

// Two posts and a banner naming the circuit, just before the start line.
function drawGantry(ctx, track) {
  const p = track.points[(track.count - 10) % track.count];
  const hw = track.halfWidth;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(-2.2, -hw - 9, 4.4, 9);
  ctx.fillRect(-2.2, hw, 4.4, 9);
  ctx.fillStyle = '#7e1f16';
  ctx.fillRect(-3.4, -hw - 9, 6.8, hw * 2 + 18);
  ctx.fillStyle = '#ffd94a';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(0.4, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('C I N D E R   P E A K', 0, 0);
  ctx.restore();
  ctx.restore();
}

// A striped grandstand on the outside of the start straight.
function drawGrandstand(ctx, track, rng) {
  const p = track.points[6];
  const hw = track.halfWidth;
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  const cx = p.x + nx * (hw + 42);
  const cy = p.y + ny * (hw + 42);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.angle);
  ctx.fillStyle = '#5b6068';
  ctx.fillRect(-46, -13, 92, 26);
  for (let row = 0; row < 5; row++) {
    for (let seat = 0; seat < 22; seat++) {
      ctx.fillStyle = ['#c8402f', '#e8b13c', '#3f6fb5', '#e9e6df'][(row * 7 + seat * 3) % 4];
      if (rng() > 0.25) ctx.fillRect(-43 + seat * 4, -11 + row * 4.6, 2.8, 3.2);
    }
  }
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(-48, -17, 96, 4);
  ctx.restore();
}

// Trees scattered anywhere the road is not.
function drawTrees(ctx, track, rng, world) {
  let placed = 0;
  let tries = 0;
  while (placed < 90 && tries < 700) {
    tries++;
    const x = randRange(rng, world.minX + 16, world.maxX - 16);
    const y = randRange(rng, world.minY + 16, world.maxY - 16);
    if (nearestSample(track, x, y, null).dist < track.halfWidth + 26) continue;
    const r = randRange(rng, 6, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c5a24';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a7030';
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    placed++;
  }
}

// Little walls of tyres on the outside of the sharper corners.
function drawTyreStacks(ctx, track, rng) {
  const n = track.count;
  for (let i = 0; i < n; i += 1) {
    if (Math.abs(track.points[i].curvature) < 0.055) continue;
    if (rng() > 0.30) continue;
    const p = track.points[i];
    const side = p.curvature > 0 ? -1 : 1; // outside of the turn
    const c = edgePoint(p, side, track.halfWidth + 10);
    for (let s = 0; s < 3; s++) {
      ctx.fillStyle = s % 2 === 0 ? '#c8402f' : '#f2efe8';
      ctx.beginPath();
      ctx.arc(c.x + (rng() - 0.5) * 3, c.y + (rng() - 0.5) * 3, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22242a';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// The whole circuit in miniature, with a dot for every car.
export function drawMinimap(ctx, track, cars, x, y, w) {
  const b = track.bounds;
  const pad = 30;
  const scale = Math.min(w / (b.maxX - b.minX + pad * 2), (w * 0.78) / (b.maxY - b.minY + pad * 2));
  const h = (b.maxY - b.minY + pad * 2) * scale;
  ctx.save();
  ctx.fillStyle = 'rgba(10,14,10,0.55)';
  ctx.beginPath();
  ctx.roundRect(x - 8, y - 8, w + 16, h + 16, 10);
  ctx.fill();
  const toMap = (px, py) => [
    x + (px - b.minX + pad) * scale,
    y + (py - b.minY + pad) * scale,
  ];
  ctx.strokeStyle = '#c9ccd4';
  ctx.lineWidth = Math.max(2, track.halfWidth * 2 * scale);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.points.forEach((p, i) => {
    const [mx, my] = toMap(p.x, p.y);
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    const [mx, my] = toMap(car.x, car.y);
    ctx.fillStyle = car.isPlayer ? '#ffd94a' : car.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.arc(mx, my, car.isPlayer ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  return h;
}
