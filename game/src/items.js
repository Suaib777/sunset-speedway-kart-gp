// Item boxes, boost pads and the four pickups. Boxes sit in rows across the
// track; what you get depends on your position, so trailing racers draw the
// stronger toys and the leader mostly draws defence.

import { at, START_S, LENGTH } from './track.js';

export const ITEMS = {
  pepper: { label: 'Turbo Pepper', icon: '🌶', color: '#ff5347', blurb: 'A fiery boost!' },
  bubble: { label: 'Bubble Shield', icon: '🫧', color: '#7fe7ff', blurb: 'Blocks one hit.' },
  syrup:  { label: 'Sticky Syrup', icon: '🍯', color: '#ffb02e', blurb: 'Drop a slick behind you.' },
  melon:  { label: 'Rocket Melon', icon: '🍉', color: '#57d977', blurb: 'Homes in on the kart ahead.' },
};

// Rows of item boxes, as fractions of a lap from the start line.
const BOX_ROWS = [0.10, 0.30, 0.47, 0.64, 0.82, 0.95];
const BOX_LATERALS = [-58, 0, 58];

export function makeItemBoxes() {
  const boxes = [];
  for (const frac of BOX_ROWS) {
    for (const lateral of BOX_LATERALS) {
      const s = START_S + frac * LENGTH;
      const spot = at(s, lateral);
      boxes.push({ x: spot.x, y: spot.y, s, lateral, active: true, respawn: 0, phase: Math.random() * 6 });
    }
  }
  return boxes;
}

// Boost pads on the exits of the fast corners.
const PAD_SPOTS = [
  { frac: 0.205, lateral: -30 }, { frac: 0.545, lateral: 34 },
  { frac: 0.735, lateral: -38 }, { frac: 0.885, lateral: 26 },
];

export function makeBoostPads() {
  return PAD_SPOTS.map(({ frac, lateral }) => {
    const s = START_S + frac * LENGTH;
    const spot = at(s, lateral);
    return { x: spot.x, y: spot.y, angle: spot.angle, s, lateral };
  });
}

function drawItem(position, fieldSize) {
  const back = (position - 1) / Math.max(1, fieldSize - 1); // 0 leader, 1 last
  const weights = [
    ['bubble', 0.42 - back * 0.22],
    ['syrup', 0.30 - back * 0.05],
    ['pepper', 0.20 + back * 0.30],
    ['melon', 0.08 + back * 0.24],
  ];
  let roll = Math.random();
  for (const [name, weight] of weights) {
    roll -= weight;
    if (roll <= 0) return name;
  }
  return 'pepper';
}

/**
 * Step pickups, pads, slicks and melons. Mutates race state and returns
 * event strings ('pickup', 'boost', 'spin', 'shield-pop', ...) for audio/FX.
 */
export function stepItems(race, dt) {
  const events = [];
  for (const box of race.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of race.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 52) {
        box.active = false;
        box.respawn = 6;
        kart.item = drawItem(kart.position, race.karts.length);
        kart.itemTimer = 0.9; // roulette moment before it can be fired
        events.push({ type: 'pickup', kart });
        break;
      }
    }
  }

  for (const pad of race.pads) {
    for (const kart of race.karts) {
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 62 && kart.boost < 0.4) {
        kart.boost = Math.max(kart.boost, 1.15);
        events.push({ type: 'pad', kart });
      }
    }
  }

  for (const slick of race.slicks) {
    slick.life -= dt;
    for (const kart of race.karts) {
      if (kart.slickCooldown > 0 || kart.spin > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - slick.x, kart.y - slick.y) < 44) {
        kart.slickCooldown = 2.5;
        if (kart.shield > 0) {
          kart.shield = 0;
          events.push({ type: 'shield-pop', kart });
        } else {
          kart.spin = 1.15;
          events.push({ type: 'spin', kart });
        }
      }
    }
  }
  race.slicks = race.slicks.filter((s) => s.life > 0);

  for (const melon of race.melons) {
    melon.life -= dt;
    const target = melon.target;
    if (target && !target.finished) {
      const desired = Math.atan2(target.y - melon.y, target.x - melon.x);
      let diff = desired - melon.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      melon.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
      if (Math.hypot(target.x - melon.x, target.y - melon.y) < 50) {
        melon.life = 0;
        if (target.shield > 0) {
          target.shield = 0;
          events.push({ type: 'shield-pop', kart: target });
        } else if (target.spin <= 0) {
          target.spin = 1.3;
          events.push({ type: 'spin', kart: target });
        }
        events.push({ type: 'melon-hit', x: melon.x, y: melon.y });
      }
    }
    melon.x += Math.cos(melon.angle) * 760 * dt;
    melon.y += Math.sin(melon.angle) * 760 * dt;
    melon.trail -= dt;
    if (melon.trail <= 0) {
      melon.trail = 0.03;
      events.push({ type: 'melon-trail', x: melon.x, y: melon.y });
    }
  }
  race.melons = race.melons.filter((m) => m.life > 0);
  return events;
}

/** Fire the kart's held item. Returns an event or null. */
export function useItem(race, kart) {
  if (!kart.item || kart.itemTimer > 0 || kart.spin > 0) return null;
  const item = kart.item;
  kart.item = null;
  if (item === 'pepper') {
    kart.boost = Math.max(kart.boost, 2.3);
    return { type: 'pepper', kart };
  }
  if (item === 'bubble') {
    kart.shield = 9;
    return { type: 'bubble', kart };
  }
  if (item === 'syrup') {
    const behind = 58;
    race.slicks.push({
      x: kart.x - Math.cos(kart.angle) * behind,
      y: kart.y - Math.sin(kart.angle) * behind,
      lateral: kart.lateral, life: 26, owner: kart.index,
    });
    kart.slickCooldown = Math.max(kart.slickCooldown, 1.2);
    return { type: 'syrup', kart };
  }
  if (item === 'melon') {
    const ahead = race.karts
      .filter((k) => k !== kart && !k.finished && k.total > kart.total)
      .sort((a, b) => a.total - b.total)[0] ?? null;
    race.melons.push({
      x: kart.x + Math.cos(kart.angle) * 56,
      y: kart.y + Math.sin(kart.angle) * 56,
      angle: kart.angle, target: ahead, life: 7, trail: 0,
    });
    return { type: 'melon', kart };
  }
  return null;
}
