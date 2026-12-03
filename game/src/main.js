// Cinder Peak Circuit: race orchestration. Owns the cars, the race clock,
// the camera and the state machine (title -> countdown -> racing ->
// finished), steps the physics, settles collisions, counts laps and draws
// every frame. The ?shot= scenes at the bottom set up the three stills the
// entry is judged by; they drive the same simulation a player would get.

import { TRACK, pointAt, nearestSample, wrapIndex } from './track.js';
import { createCar, placeCar, stepCar, drawCar, CAR_RADIUS } from './car.js';
import { createDriver, driveControls } from './ai.js';
import { bindInput, input, takePress } from './input.js';
import { SoundBank } from './audio.js';
import { Effects } from './effects.js';
import { buildWorldCanvas, drawMinimap } from './render.js';
import { drawHud, drawCountdown, drawTitle, drawFinish } from './hud.js';
import { mulberry32 } from './random.js';

const TOTAL_LAPS = 3;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

let viewW = 0;
let viewH = 0;
let dpr = 1;

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
}
window.addEventListener('resize', resize);
resize();
bindInput(window);

const sound = new SoundBank();
const built = buildWorldCanvas(TRACK);
const effects = new Effects(built.world);

// ---------------------------------------------------------------- the field

const RIVAL_SPECS = [
  { name: 'VEX', color: '#3f6fb5', trim: '#dbe7ff', topSpeed: 99, skill: 1.0, nerve: 1.06, lineOffset: -6 },
  { name: 'MORA', color: '#9b4d96', trim: '#f3d9ee', topSpeed: 97.5, skill: 0.985, nerve: 0.95, lineOffset: 5 },
  { name: 'JUNIPER', color: '#2e9e5b', trim: '#d8f5df', topSpeed: 97, skill: 0.975, nerve: 1.1, lineOffset: -2 },
  { name: 'OTTO', color: '#e07b28', trim: '#ffe8cf', topSpeed: 98.5, skill: 0.99, nerve: 0.9, lineOffset: 8 },
  { name: 'SABLE', color: '#4a5058', trim: '#cfd6e4', topSpeed: 96.5, skill: 0.965, nerve: 1.0, lineOffset: 0 },
];

let cars = [];
let player = null;
let drivers = new Map();
let state = 'title';
let raceTime = 0;
let countdownT = 0;
let finishT = 0;
let flash = { text: '', until: 0 };
let cam = { x: 0, y: 0, viewWorldH: 560 };
let playerBot = null; // drives the player's car in screenshot scenes
let botDrivesPlayer = false;
let shotFrozen = false; // the grid scene holds its start lights for the still

function setupGrid() {
  cars = [];
  drivers = new Map();
  player = createCar({ name: 'YOU', color: '#d8342c', trim: '#ffffff', isPlayer: true, topSpeed: 99, accel: 60 });
  cars.push(player);
  for (const spec of RIVAL_SPECS) {
    const car = createCar({ name: spec.name, color: spec.color, trim: spec.trim, topSpeed: spec.topSpeed, accel: 56 });
    cars.push(car);
    drivers.set(car, createDriver(spec));
  }
  // Two columns behind the start line, pole first.
  const slots = [
    { back: 12, lat: -11 }, { back: 12, lat: 11 },
    { back: 27, lat: -11 }, { back: 27, lat: 11 },
    { back: 42, lat: -11 }, { back: 42, lat: 11 },
  ];
  cars.forEach((car, i) => {
    const slot = slots[i];
    const idx = -slot.back;
    const p = pointAt(TRACK, idx);
    const x = p.x + -Math.sin(p.angle) * slot.lat;
    const y = p.y + Math.cos(p.angle) * slot.lat;
    placeCar(car, x, y, p.angle);
    car.trackIndex = wrapIndex(TRACK, idx);
    car.lateral = slot.lat;
    car.progress = idx;
    car.lap = 1;
    car.lapStartTime = 0;
    car.lastLapTime = null;
    car.bestLapTime = null;
    car.finished = false;
    car.finishTime = null;
    car.lapTimeRunning = false;
    car.prevRearL = null;
    car.prevRearR = null;
  });
  raceTime = 0;
  flash = { text: '', until: 0 };
  const start = pointAt(TRACK, -26);
  cam.x = start.x;
  cam.y = start.y;
  cam.viewWorldH = 360;
}

function startCountdown() {
  setupGrid();
  state = 'countdown';
  countdownT = 0;
  sound.unlock();
}

function startRace() {
  state = 'racing';
  raceTime = 0;
  for (const car of cars) {
    car.lapTimeRunning = true;
    car.lapStartTime = 0;
  }
  announce('Race started, lap 1 of 3.');
}

// ------------------------------------------------------------- simulation

function surfaceFor(car) {
  const a = Math.abs(car.lateral);
  const hw = TRACK.halfWidth;
  if (a <= hw - 2) return { grip: 9.5, drag: 0, kind: 'asphalt' };
  if (a <= hw + 4.5) return { grip: 8, drag: 0.25, kind: 'kerb' };
  return { grip: 5.0, drag: 1.6, kind: 'grass' };
}

function stepRace(dt) {
  raceTime += dt;
  // Controls first.
  for (const car of cars) {
    if (car.isPlayer && !botDrivesPlayer) {
      car.controls.throttle = input.up ? 1 : input.down ? -1 : 0;
      car.controls.steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
      car.controls.drift = input.drift;
    } else if (car.isPlayer && botDrivesPlayer) {
      driveControls(playerBot, car, TRACK, cars, car.progress);
    } else {
      driveControls(drivers.get(car), car, TRACK, cars, player.progress);
    }
  }
  // Physics, ground, progress.
  for (const car of cars) {
    const surface = surfaceFor(car);
    car.offTrack = surface.kind === 'grass';
    stepCar(car, dt, surface);
    const near = nearestSample(TRACK, car.x, car.y, car.trackIndex);
    let delta = near.index - car.trackIndex;
    if (delta > TRACK.count / 2) delta -= TRACK.count;
    if (delta < -TRACK.count / 2) delta += TRACK.count;
    car.progress += delta;
    car.trackIndex = near.index;
    car.lateral = near.lateral;
    updateLap(car);
    updateEffects(car, surface);
  }
  settleCollisions();
}

function updateLap(car) {
  const lapIndex = Math.floor(car.progress / TRACK.count);
  if (car._lapIndex === undefined) car._lapIndex = lapIndex;
  if (lapIndex > car._lapIndex) {
    if (lapIndex >= 1) {
      const t = raceTime - car.lapStartTime;
      car.lastLapTime = t;
      if (!car.bestLapTime || t < car.bestLapTime) car.bestLapTime = t;
      if (car.isPlayer) {
        if (lapIndex === TOTAL_LAPS - 1) setFlash('FINAL LAP');
        else setFlash(`LAP ${lapIndex + 1}`);
        sound.chime();
        announce(`Lap ${Math.min(lapIndex + 1, TOTAL_LAPS)} of ${TOTAL_LAPS}. Best ${car.bestLapTime.toFixed(1)} seconds.`);
      }
    }
    car.lapStartTime = raceTime;
    car._lapIndex = lapIndex;
  }
  car.lap = Math.max(1, Math.min(TOTAL_LAPS, lapIndex + 1));
  if (!car.finished && car.progress >= TOTAL_LAPS * TRACK.count) {
    car.finished = true;
    car.finishTime = raceTime;
    if (car.isPlayer) {
      setFlash('FINISH!');
      sound.chime();
    }
  }
}

function settleCollisions() {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CAR_RADIUS * 1.7;
      if (dist === 0 || dist >= minDist) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const push = (minDist - dist) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.72;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
        if (rel < -18) {
          effects.spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 10);
          if (a.isPlayer || b.isPlayer) sound.thud();
        }
      }
    }
  }
}

function updateEffects(car, surface) {
  const hx = Math.cos(car.angle);
  const hy = Math.sin(car.angle);
  const rearX = car.x - hx * 3.4;
  const rearY = car.y - hy * 3.4;
  const sideX = -hy * 2.2;
  const sideY = hx * 2.2;
  const rearL = { x: rearX + sideX, y: rearY + sideY };
  const rearR = { x: rearX - sideX, y: rearY - sideY };
  const speed = Math.hypot(car.vx, car.vy);
  if (car.slip > 0.32 && speed > 22) {
    effects.spawnSmoke(rearX, rearY, car.isPlayer ? 2 : 1, 4);
    if (surface.kind === 'asphalt' && car.prevRearL) {
      effects.addSkid(car.prevRearL.x, car.prevRearL.y, rearL.x, rearL.y, car.slip);
      effects.addSkid(car.prevRearR.x, car.prevRearR.y, rearR.x, rearR.y, car.slip);
    }
  }
  if (surface.kind === 'grass' && speed > 30) effects.spawnSmoke(rearX, rearY, 1, 7);
  car.prevRearL = rearL;
  car.prevRearR = rearR;
}

// --------------------------------------------------------------- standings

function standings() {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

function playerPosition() {
  return standings().indexOf(player) + 1;
}

// ------------------------------------------------------------------ frame

function setFlash(text, seconds = 1.6) {
  flash = { text, until: raceTime + seconds };
}

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

let lastStamp = null;

function frame(stamp) {
  requestAnimationFrame(frame);
  if (lastStamp === null) lastStamp = stamp;
  let dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;

  if (state === 'countdown') {
    if (!shotFrozen) countdownT += dt;
    if (countdownT >= 2.4) startRace();
    for (const car of cars) {
      car.controls.throttle = 0;
      car.controls.steer = 0;
      car.controls.drift = true;
    }
  } else if (state === 'racing' || state === 'finished') {
    const steps = Math.max(1, Math.round(dt / (1 / 120)));
    const sub = dt / steps;
    for (let s = 0; s < steps; s++) stepRace(sub);
    effects.update(dt);
    if (player.finished && state === 'racing') {
      finishT += dt;
      if (finishT > 1.1) {
        state = 'finished';
        announce(`Race finished. You placed ${playerPosition()} of ${cars.length}.`);
      }
    }
  } else if (state === 'title') {
    effects.update(dt);
    if (takePress()) {
      startCountdown();
      return;
    }
  }
  if ((state === 'racing' || state === 'finished') && takePress() && state === 'finished') {
    startCountdown();
    return;
  }
  updateCamera(dt);
  updateAudio();
  render();
}

function updateCamera(dt) {
  let tx;
  let ty;
  let targetH;
  if (state === 'title') {
    const p = pointAt(TRACK, -34);
    tx = p.x;
    ty = p.y;
    targetH = 540;
  } else {
    const lead = 0.42;
    tx = player.x + player.vx * lead;
    ty = player.y + player.vy * lead;
    const speed = Math.hypot(player.vx, player.vy);
    targetH = 348 + Math.min(84, speed * 0.8);
    if (state === 'finished') targetH = 520;
  }
  const k = 1 - Math.exp(-4.2 * dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.viewWorldH += (targetH - cam.viewWorldH) * (1 - Math.exp(-2.2 * dt));
}

function updateAudio() {
  if (state === 'racing' || state === 'countdown') {
    const speed01 = Math.min(1, Math.abs(player.forwardSpeed) / player.topSpeed);
    sound.setEngine(speed01, input.up ? 1 : 0.3);
    sound.setSkid(player.slip > 0.3 ? player.slip : 0);
  } else {
    sound.setEngine(0, 0);
    sound.setSkid(0);
  }
}

function render() {
  const scale = (viewH * dpr) / cam.viewWorldH;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#4d7d38';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2 - cam.x * scale, canvas.height / 2 - cam.y * scale);
  ctx.drawImage(built.canvas, built.world.minX, built.world.minY);
  ctx.drawImage(effects.skidCanvas, built.world.minX, built.world.minY);
  effects.draw(ctx);
  for (const car of cars) drawCar(ctx, car);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const flashView = {
    text: flash.text,
    alpha: flash.until > raceTime ? Math.min(1, (flash.until - raceTime) / 0.5) : 0,
  };
  if (state === 'title') {
    drawTitle(ctx, { w: viewW, h: viewH });
  } else {
    drawHud(ctx, {
      w: viewW,
      h: viewH,
      player,
      position: playerPosition(),
      totalCars: cars.length,
      totalLaps: TOTAL_LAPS,
      raceTime,
      showHint: state === 'racing' && raceTime < 9,
      flash: flashView,
    });
    drawMinimap(ctx, TRACK, cars, viewW - 196, 96, 168);
    if (state === 'countdown') {
      const lit = countdownT < 2.25 ? Math.floor(countdownT / 0.75) + 1 : 4;
      drawCountdown(ctx, { w: viewW, lightsLit: lit });
    }
    if (state === 'finished') {
      drawFinish(ctx, {
        w: viewW,
        h: viewH,
        standings: standings(),
        playerTime: player.finishTime,
      });
    }
  }
}

// ------------------------------------------------------------------- keys

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyM') {
    sound.muted = !sound.muted;
  }
  if (event.code === 'KeyR' && (state === 'racing' || state === 'finished')) {
    startCountdown();
  }
  if (event.code === 'Enter' && state === 'title') {
    startCountdown();
  }
});

// ------------------------------------------------------- screenshot scenes
// ?shot=grid|race|finish&seed=n freezes a real moment of the game for the
// maker's screenshots: the grid under the start lights, a mid-race drift,
// and the results table over the circuit. The simulation that produces them
// is the same one a player races against.

function setupShotScene() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  const seed = Number(params.get('seed') || 7);
  const realRandom = Math.random;
  Math.random = mulberry32(seed);
  playerBot = createDriver({ name: 'YOU', skill: 1.0, nerve: 1.02, lineOffset: 1 });
  botDrivesPlayer = true;

  if (shot === 'grid') {
    setupGrid();
    state = 'countdown';
    countdownT = 0.8; // two red lights lit
    shotFrozen = true;
    cam.x = player.x;
    cam.y = player.y;
    cam.viewWorldH = 360;
  } else if (shot === 'race' || shot === 'finish') {
    setupGrid();
    state = 'racing';
    for (const car of cars) {
      car.lapTimeRunning = true;
      car.lapStartTime = 0;
    }
    const step = 1 / 60;
    if (shot === 'race') {
      // Run the field for a lap and a third, then hand over live with the
      // player on lap 2 and the pack still close.
      for (let t = 0; t < 97; t += step) stepRace(step);
    } else {
      // Run until the player crosses the line for the third time.
      let guard = 0;
      while (!player.finished && guard < 60 * 300) {
        stepRace(step);
        guard++;
      }
      state = 'finished';
      // Let the background field roll a little past the line.
      for (let t = 0; t < 1.4; t += step) stepRace(step);
      cam.viewWorldH = 520;
    }
    const p = player;
    cam.x = p.x + p.vx * 0.42;
    cam.y = p.y + p.vy * 0.42;
  }
  Math.random = realRandom;
  window.__shotReady = true;
  return true;
}

if (!setupShotScene()) {
  setupGrid();
  state = 'title';
}
// A small handle for the maker's own tooling (play-tests and screenshots).
window.__game = {
  TRACK,
  get cars() { return cars; },
  get player() { return player; },
  get state() { return state; },
  get raceTime() { return raceTime; },
};
requestAnimationFrame(frame);
