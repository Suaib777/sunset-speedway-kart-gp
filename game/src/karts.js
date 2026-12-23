// The eight racers: distinct karts, drivers and AI personalities, plus the
// shared arcade physics every kart (player included) drives with.

import { at, nearest, TRACK_WIDTH, START_S, LENGTH } from './track.js';

export const RACERS = [
  { name: 'YOU',     driver: 'Abe',   body: '#ffcf3f', trim: '#e33e2b', helmet: '#fff3d6', skill: 1.0,  aggression: 0.5, line: 0 },
  { name: 'MARINA',  driver: 'Marina', body: '#2ec4b6', trim: '#0b5e57', helmet: '#e0fff9', skill: 0.985, aggression: 0.7, line: -34 },
  { name: 'BLAZE',   driver: 'Blaze', body: '#ef476f', trim: '#7a1030', helmet: '#ffe3ec', skill: 0.975, aggression: 0.95, line: 30 },
  { name: 'PICO',    driver: 'Pico',  body: '#7b61ff', trim: '#35207a', helmet: '#ece7ff', skill: 0.965, aggression: 0.4, line: -52 },
  { name: 'SOL',     driver: 'Sol',   body: '#ff8c42', trim: '#8a3c00', helmet: '#fff0dd', skill: 0.955, aggression: 0.6, line: 48 },
  { name: 'FERN',    driver: 'Fern',  body: '#5fbf77', trim: '#1e5c30', helmet: '#e6ffe9', skill: 0.945, aggression: 0.35, line: -16 },
  { name: 'NOVA',    driver: 'Nova',  body: '#4cc9f0', trim: '#14506e', helmet: '#e2f7ff', skill: 0.935, aggression: 0.8, line: 14 },
  { name: 'COCO',    driver: 'Coco',  body: '#f15bb5', trim: '#7d1455', helmet: '#ffe6f4', skill: 0.92,  aggression: 0.55, line: 60 },
];

const MAX_SPEED = 560;        // world units per second on asphalt
const BOOST_SPEED = 800;
const ACCEL = 430;
const BRAKE = 620;
const REVERSE_MAX = 150;

export function makeKart(index, gridSlot) {
  const def = RACERS[index];
  // Two-column staggered grid behind the start line; player starts 4th.
  const row = Math.floor(gridSlot / 2), col = gridSlot % 2;
  const s = START_S - 90 - row * 92;
  const lateral = col === 0 ? -46 : 46;
  const spot = at(s, lateral);
  return {
    index, def, isPlayer: index === 0,
    x: spot.x, y: spot.y, angle: spot.angle,
    vx: 0, vy: 0, speed: 0,
    s, lateral, hint: 0,
    total: s - START_S,       // unwrapped race progress; 0 at the line
    lap: 1, position: gridSlot + 1,
    item: null, itemTimer: 0,
    boost: 0, shield: 0, spin: 0, slickCooldown: 0,
    finished: false, finishTime: 0,
    steerVis: 0, drift: 0, wheelSpin: 0,
    aiWobble: Math.random() * Math.PI * 2,
    name: def.name,
  };
}

/**
 * Advance one kart. input: {throttle -1..1, steer -1..1, drift bool}.
 * Returns events the caller may turn into sound or particles.
 */
export function driveKart(kart, input, dt, race) {
  const events = [];
  const near = nearest(kart.x, kart.y, kart.hint);
  kart.hint = near.index;
  kart.lateral = near.lateral;
  const offTrack = Math.abs(near.lateral) > TRACK_WIDTH / 2 - 14;

  // Unwrapped progress: fold the wrapped s difference into total.
  let ds = near.s - kart.s;
  if (ds > LENGTH / 2) ds -= LENGTH;
  if (ds < -LENGTH / 2) ds += LENGTH;
  kart.s = near.s;
  if (race.state === 'racing' || race.state === 'finished') kart.total += ds;
  kart.lap = Math.max(1, Math.floor(kart.total / LENGTH) + 1);

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += dt * 11;
    kart.vx *= Math.pow(0.12, dt);
    kart.vy *= Math.pow(0.12, dt);
  } else {
    const boosting = kart.boost > 0;
    if (boosting) kart.boost -= dt;
    if (kart.shield > 0) kart.shield -= dt;
    const topSpeed = (boosting ? BOOST_SPEED : MAX_SPEED) * (kart.isPlayer ? 1 : kart.def.skill);
    const surfaceTop = offTrack && !boosting ? topSpeed * 0.52 : topSpeed;

    const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
    const forward = kart.vx * fx + kart.vy * fy;
    kart.speed = forward;

    if (input.throttle > 0) {
      const push = ACCEL * input.throttle * (forward < surfaceTop ? 1 : 0.15);
      kart.vx += fx * push * dt;
      kart.vy += fy * push * dt;
    } else if (input.throttle < 0) {
      if (forward > 30) {
        kart.vx -= fx * BRAKE * dt;
        kart.vy -= fy * BRAKE * dt;
      } else if (forward > -REVERSE_MAX) {
        kart.vx -= fx * ACCEL * 0.55 * dt;
        kart.vy -= fy * ACCEL * 0.55 * dt;
      }
    }
    if (boosting) {
      kart.vx += fx * 900 * dt;
      kart.vy += fy * 900 * dt;
      events.push('flame');
    }

    // Steering bites harder at speed; drifting trades grip for rotation.
    const speedFactor = Math.min(1, Math.abs(forward) / 260);
    const turnRate = (input.drift ? 3.1 : 2.25) * speedFactor * (forward < 0 ? -1 : 1);
    kart.angle += input.steer * turnRate * dt;
    kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, dt * 10);
    kart.drift += ((input.drift && Math.abs(forward) > 240 ? 1 : 0) - kart.drift) * Math.min(1, dt * 6);
    if (kart.drift > 0.55 && Math.abs(input.steer) > 0.4) events.push('smoke');

    // Grip: kill lateral velocity, less of it while drifting or off-road.
    const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
    const fwd = kart.vx * nfx + kart.vy * nfy;
    const lat = -kart.vx * nfy + kart.vy * nfx;
    const grip = input.drift ? 2.2 : offTrack ? 4.5 : 8.5;
    const keptLat = lat * Math.exp(-grip * dt);
    kart.vx = nfx * fwd - nfy * keptLat;
    kart.vy = nfy * fwd + nfx * keptLat;
  }

  // Rolling drag and the soft cap that keeps boosts exciting but bounded.
  const drag = offTrack ? 0.55 : 0.16;
  kart.vx *= Math.exp(-drag * dt);
  kart.vy *= Math.exp(-drag * dt);
  const speedNow = Math.hypot(kart.vx, kart.vy);
  const hardCap = kart.boost > 0 ? BOOST_SPEED + 60 : MAX_SPEED + 90;
  if (speedNow > hardCap) {
    kart.vx *= hardCap / speedNow;
    kart.vy *= hardCap / speedNow;
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.wheelSpin += speedNow * dt * 0.09;
  if (kart.slickCooldown > 0) kart.slickCooldown -= dt;
  if (kart.itemTimer > 0) kart.itemTimer -= dt;
  kart.offTrack = offTrack;
  return events;
}

/** Simple kart-to-kart bumps so the pack feels physical. */
export function collideKarts(karts) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 52 * 52 || d2 === 0) continue;
      const d = Math.sqrt(d2), push = (52 - d) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        const impulse = -rel * 0.55;
        a.vx -= ux * impulse; a.vy -= uy * impulse;
        b.vx += ux * impulse; b.vy += uy * impulse;
      }
    }
  }
}

/**
 * AI driver: chase a point on its personal racing line, brake for curvature,
 * dodge syrup slicks crudely, and use items with personality-driven timing.
 */
export function aiInput(kart, race, dt) {
  kart.aiWobble += dt * 0.7;
  const lookAhead = 240 + Math.abs(kart.speed) * 0.55;
  const wobble = Math.sin(kart.aiWobble) * 16;
  let targetLateral = kart.def.line + wobble;

  // Steer around a slick sitting on the racing line just ahead.
  for (const slick of race.slicks) {
    const dx = slick.x - kart.x, dy = slick.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    if (ahead > 0 && ahead < 260 && Math.hypot(dx, dy) < 300) {
      targetLateral += (slick.lateral > targetLateral ? -70 : 70);
    }
  }
  targetLateral = Math.max(-74, Math.min(74, targetLateral));

  const target = at(kart.s + lookAhead, targetLateral);
  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  let diff = desired - kart.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Target speed from the sharpest curve in the next stretch of road.
  let worst = 0;
  for (const ahead of [160, 320, 520, 760]) {
    worst = Math.max(worst, Math.abs(at(kart.s + ahead).curve));
  }
  let targetSpeed = MAX_SPEED * kart.def.skill * (1 - Math.min(0.52, worst * 0.85));
  // Gentle rubber-banding keeps the pack in the player's story.
  const gap = race.playerTotal - kart.total;
  targetSpeed *= 1 + Math.max(-0.045, Math.min(0.06, gap / 26000));
  if (kart.boost > 0) targetSpeed = BOOST_SPEED;

  const throttle = kart.speed < targetSpeed ? 1 : kart.speed > targetSpeed + 70 ? -0.7 : 0.25;
  return { throttle, steer, drift: Math.abs(diff) > 0.85 && kart.speed > 380 };
}
