// Everything drawn over the road: the lap and position boards, the speed
// readout, the start lights, and the title and results screens. Panels sit
// in the corners so the interface stays off the track.

import { speedKmh } from './car.js';

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,13,18,0.62)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
}

function label(ctx, text, x, y, size, color = '#e8ecf2', align = 'left', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

// The in-race boards. `view` carries everything the HUD may show.
export function drawHud(ctx, view) {
  const { w, player, position, totalCars, totalLaps, raceTime } = view;

  // Lap board, top left.
  panel(ctx, 16, 16, 218, 86);
  label(ctx, `LAP ${Math.min(player.lap, totalLaps)} / ${totalLaps}`, 30, 48, 26, '#ffd94a');
  label(ctx, `TIME ${formatTime(raceTime)}`, 30, 74, 15, '#c9d2e0', 'left', 600);
  label(ctx, `BEST ${formatTime(player.bestLapTime)}`, 30, 94, 15, '#c9d2e0', 'left', 600);

  // Position board, top right (the minimap is drawn under it by main).
  panel(ctx, w - 150, 16, 134, 62);
  label(ctx, `P${position}`, w - 128, 58, 32, '#ffffff');
  label(ctx, `/ ${totalCars}`, w - 62, 58, 18, '#9fb0c8', 'left', 600);

  // Speed readout, bottom right.
  panel(ctx, w - 196, view.h - 96, 180, 80);
  label(ctx, `${speedKmh(player)}`, w - 126, view.h - 38, 44, '#ffffff', 'center');
  label(ctx, 'km/h', w - 28, view.h - 38, 15, '#9fb0c8', 'right', 600);
  const frac = Math.min(1, Math.abs(player.forwardSpeed) / player.topSpeed);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(w - 182, view.h - 30, 152, 6);
  ctx.fillStyle = frac > 0.85 ? '#e0483c' : '#ffd94a';
  ctx.fillRect(w - 182, view.h - 30, 152 * frac, 6);

  // A fading hint at the bottom left while the race is young.
  if (view.showHint) {
    label(ctx, 'Arrows / WASD drive · Space drifts · M mutes', 22, view.h - 24, 14, 'rgba(232,236,242,0.75)', 'left', 600);
  }

  // Centre flashes: FINAL LAP, lap times, and the like.
  if (view.flash && view.flash.alpha > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, view.flash.alpha);
    label(ctx, view.flash.text, w / 2, 120, 40, '#ffd94a', 'center', 800);
    ctx.restore();
  }
}

// The three start lights and the count, drawn over the grid.
export function drawCountdown(ctx, view) {
  const { w } = view;
  const lit = view.lightsLit; // 0..3 reds, then 4 means green
  panel(ctx, w / 2 - 92, 84, 184, 74);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(w / 2 - 52 + i * 52, 121, 21, 0, Math.PI * 2);
    ctx.fillStyle = lit > 3 ? '#39d353' : (i < lit ? '#e0483c' : '#3a2020');
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.stroke();
  }
  if (lit > 3) label(ctx, 'GO!', w / 2, 215, 54, '#39d353', 'center', 800);
}

// Title screen: the circuit behind, the name in front, how to play.
export function drawTitle(ctx, view) {
  const { w, h } = view;
  ctx.fillStyle = 'rgba(8,12,8,0.45)';
  ctx.fillRect(0, 0, w, h);
  label(ctx, 'CINDER PEAK', w / 2, h * 0.34, 74, '#ffd94a', 'center', 800);
  label(ctx, 'C I R C U I T', w / 2, h * 0.34 + 44, 26, '#e8ecf2', 'center', 600);
  label(ctx, 'Three laps. Five rivals. One very tight hairpin.', w / 2, h * 0.34 + 84, 19, '#c9d2e0', 'center', 500);
  panel(ctx, w / 2 - 218, h * 0.62, 436, 108);
  label(ctx, 'Arrows or WASD — drive', w / 2, h * 0.62 + 36, 17, '#e8ecf2', 'center', 600);
  label(ctx, 'Space — handbrake drift      R — restart race', w / 2, h * 0.62 + 62, 17, '#e8ecf2', 'center', 600);
  label(ctx, 'Click or press Enter to start', w / 2, h * 0.62 + 92, 18, '#ffd94a', 'center', 700);
}

// Results screen: the final order with the player's row lit up.
export function drawFinish(ctx, view) {
  const { w, h, standings, playerTime } = view;
  ctx.fillStyle = 'rgba(8,12,8,0.5)';
  ctx.fillRect(0, 0, w, h);
  label(ctx, 'FINISH', w / 2, h * 0.24, 56, '#ffd94a', 'center', 800);
  label(ctx, `Your time ${formatTime(playerTime)}`, w / 2, h * 0.24 + 36, 19, '#e8ecf2', 'center', 600);
  const rowH = 34;
  const top = h * 0.36;
  panel(ctx, w / 2 - 190, top - 28, 380, rowH * standings.length + 22);
  standings.forEach((car, i) => {
    const y = top + i * rowH + 6;
    if (car.isPlayer) {
      ctx.fillStyle = 'rgba(255,217,74,0.20)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 182, y - 21, 364, 28, 6);
      ctx.fill();
    }
    label(ctx, `${i + 1}`, w / 2 - 168, y, 19, '#9fb0c8', 'left', 700);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 138, y - 15, 26, 13, 3);
    ctx.fill();
    label(ctx, car.name, w / 2 - 100, y, 19, '#e8ecf2', 'left', 700);
    label(ctx, car.finished ? formatTime(car.finishTime) : 'on track', w / 2 + 168, y, 17, '#c9d2e0', 'right', 600);
  });
  label(ctx, 'Click or press Enter to race again', w / 2, top + rowH * standings.length + 52, 17, '#ffd94a', 'center', 700);
}
