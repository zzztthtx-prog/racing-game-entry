// Rival drivers. Each one steers for a point ahead on the centreline,
// brakes for the corners it can see coming, picks its own line through them
// and gives the cars around it a little room. Personalities differ in top
// speed, bravery and how far off the middle of the road they like to run, so
// the field spreads out and comes back together over a race.

import { pointAt, cornerSeverity, wrapIndex } from './track.js';

export function createDriver({ name, skill = 1, nerve = 1, lineOffset = 0 }) {
  return {
    name,
    skill,       // scales top speed and acceleration a touch
    nerve,       // higher brakes later for corners
    lineOffset,  // preferred lateral offset from the centreline
    stuckTime: 0,
    reversing: 0,
    wobblePhase: Math.random() * Math.PI * 2,
  };
}

// Fill car.controls for one rival for this frame.
export function driveControls(driver, car, track, rivals, playerProgress) {
  const c = car.controls;
  const idx = car.trackIndex;
  const speed = Math.abs(car.forwardSpeed);

  // Stuck against a wall or another car: back out, then carry on.
  if (driver.reversing > 0) {
    driver.reversing -= 1 / 60;
    c.throttle = -1;
    c.steer = car.angle > 0 ? 0.6 : -0.6;
    c.drift = false;
    return;
  }
  if (speed < 2 && car.lapTimeRunning) {
    driver.stuckTime += 1 / 60;
    if (driver.stuckTime > 1.4) {
      driver.reversing = 0.55;
      driver.stuckTime = 0;
    }
  } else {
    driver.stuckTime = 0;
  }

  // Aim at a point ahead; further ahead the faster we go.
  const lookahead = 7 + speed / track.spacing * 0.55;
  const targetIndex = idx + lookahead;
  const target = pointAt(track, targetIndex);

  // Desired line: the driver's own offset, breathing a little, shifted to
  // pass a car that is close in front.
  let lateral = driver.lineOffset + Math.sin(car.progress * 0.004 + driver.wobblePhase) * 3;
  for (const other of rivals) {
    if (other === car) continue;
    const gap = wrapIndex(track, other.trackIndex - idx);
    const ahead = gap < track.count / 2 ? gap : gap - track.count;
    if (ahead > 0 && ahead < 9) {
      const latGap = other.lateral - car.lateral;
      if (Math.abs(latGap) < 7) lateral += latGap > 0 ? -6 : 6;
    }
  }
  lateral = Math.max(-track.halfWidth + 6, Math.min(track.halfWidth - 6, lateral));
  const tx = target.x + -Math.sin(target.angle) * lateral;
  const ty = target.y + Math.cos(target.angle) * lateral;

  const dx = tx - car.x;
  const dy = ty - car.y;
  const desired = Math.atan2(dy, dx);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  c.steer = Math.max(-1, Math.min(1, diff * 2.4));
  c.drift = Math.abs(diff) > 1.15 && speed > 45;

  // Corner speed from the bend in the next stretch of road, softened by how
  // brave this driver is; a gentle rubber band keeps the pack honest.
  const severity = cornerSeverity(track, idx, 46);
  let targetSpeed = car.topSpeed * Math.max(0.40, Math.min(1, 1.18 - severity * 1.35 * (2 - driver.nerve)));
  const gapToPlayer = car.progress - playerProgress;
  if (gapToPlayer < -260) targetSpeed *= 1.05;
  else if (gapToPlayer > 260) targetSpeed *= 0.95;
  targetSpeed *= driver.skill;

  if (car.forwardSpeed > targetSpeed + 5) {
    c.throttle = -0.85; // brake for the corner
  } else if (car.forwardSpeed < targetSpeed - 3) {
    c.throttle = 1;
  } else {
    c.throttle = 0.25;
  }
}
