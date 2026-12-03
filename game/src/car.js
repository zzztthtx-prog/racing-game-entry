// One racing car: arcade physics (engine, brakes, steering, drift) and the
// top-down paint job. The same model drives the player's car and every
// rival; only the controls fed into stepCar differ.

export const CAR_LENGTH = 12.4;
export const CAR_WIDTH = 6.4;
export const CAR_RADIUS = 6.7;

export function createCar({ name, color, trim, isPlayer = false, topSpeed = 98, accel = 58 }) {
  return {
    name,
    color,
    trim,
    isPlayer,
    topSpeed,
    accel,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    slip: 0,          // 0..1, how sideways the car is travelling
    offTrack: false,
    trackIndex: 0,
    progress: 0,      // samples of centreline travelled, laps included
    lap: 1,
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    finished: false,
    finishTime: null,
    controls: { throttle: 0, steer: 0, drift: false },
  };
}

export function placeCar(car, x, y, angle) {
  car.x = x; car.y = y; car.angle = angle;
  car.vx = 0; car.vy = 0;
  car.forwardSpeed = 0; car.lateralSpeed = 0; car.slip = 0;
}

// Advance one car by dt seconds. `surface` is { grip, drag } for the ground
// under the car, chosen by the caller from the track lookup.
export function stepCar(car, dt, surface) {
  const c = car.controls;
  const hx = Math.cos(car.angle);
  const hy = Math.sin(car.angle);
  const nx = -hy;
  const ny = hx;
  let vf = car.vx * hx + car.vy * hy;
  let vl = car.vx * nx + car.vy * ny;

  // Steering bites in proportion to speed (the signed authority already
  // makes the nose swing the right way in reverse); drifting sharpens it.
  const steerAuthority = Math.max(-1, Math.min(1, vf / 26));
  const steerRate = c.drift ? 3.4 : 2.5;
  car.angle += c.steer * steerRate * steerAuthority * dt;

  // Engine and brakes along the heading.
  if (c.throttle > 0) {
    vf += car.accel * c.throttle * Math.max(0, 1 - vf / car.topSpeed) * dt;
  } else if (c.throttle < 0) {
    if (vf > 2) vf += 95 * c.throttle * dt;            // braking
    else vf += 30 * c.throttle * Math.max(0, 1 + vf / 26) * dt; // reverse
  }
  // Rolling drag and air drag.
  vf -= vf * 0.35 * dt;
  vf -= vf * Math.abs(vf) * 0.0009 * dt;
  if (surface.drag) vf -= vf * surface.drag * dt;

  // Grip kills sideways slide; a drift (handbrake) lets it live.
  const grip = c.drift ? surface.grip * 0.24 : surface.grip;
  vl -= vl * Math.min(1, grip * dt * 3.2);

  const nhx = Math.cos(car.angle);
  const nhy = Math.sin(car.angle);
  const nnx = -nhy;
  const nny = nhx;
  car.vx = nhx * vf + nnx * vl;
  car.vy = nhy * vf + nny * vl;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.forwardSpeed = vf;
  car.lateralSpeed = vl;
  const speed = Math.hypot(car.vx, car.vy);
  car.slip = speed > 4 ? Math.min(1, Math.abs(vl) / speed) : 0;
}

// Speed shown on the dash.
export function speedKmh(car) {
  return Math.round(Math.abs(car.forwardSpeed) * 2.4);
}

// Paint the car at its position: a rounded body in its colour, a darker
// cabin, a rear wing, white wall tyres and a number roundel. The player's
// car also gets a floating marker so it can be found in a crowd.
export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const L = CAR_LENGTH;
  const W = CAR_WIDTH;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  roundRect(ctx, -L / 2 + 0.8, -W / 2 + 1.1, L, W, 2.2);
  ctx.fill();
  // Tyres.
  ctx.fillStyle = '#15161a';
  for (const [tx, ty] of [[-L * 0.32, -W / 2 - 0.5], [L * 0.32, -W / 2 - 0.5], [-L * 0.32, W / 2 - 0.9], [L * 0.32, W / 2 - 0.9]]) {
    ctx.fillRect(tx - 1.3, ty, 2.6, 1.5);
  }
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -L / 2, -W / 2, L, W, 2.2);
  ctx.fill();
  // Nose taper highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, L * 0.18, -W / 2 + 0.7, L * 0.30, W - 1.4, 1.6);
  ctx.fill();
  // Cabin.
  ctx.fillStyle = '#20242e';
  roundRect(ctx, -L * 0.16, -W * 0.30, L * 0.34, W * 0.60, 1.4);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,210,255,0.55)';
  roundRect(ctx, L * 0.06, -W * 0.26, L * 0.10, W * 0.52, 1);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = car.trim;
  ctx.fillRect(-L / 2 - 0.4, -W * 0.46, 1.6, W * 0.92);
  // Racing stripe.
  ctx.fillStyle = car.trim;
  ctx.fillRect(-L * 0.05, -0.55, L * 0.52, 1.1);
  ctx.restore();

  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 13);
    ctx.fillStyle = '#ffd94a';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.lineTo(-5, -3);
    ctx.lineTo(5, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
