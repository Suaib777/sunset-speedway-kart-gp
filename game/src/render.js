// Rendering. The whole circuit — grass zones, lake, beach, asphalt, curbs,
// grandstands, palms, lighthouse — is painted once into an offscreen canvas;
// each frame blits the camera window and draws the living layer on top:
// item boxes, boost pads, slicks, melons, karts, particles and confetti.

import { points, at, nearest, rng, TRACK_WIDTH, WORLD, START_S } from './track.js';
import { ITEMS } from './items.js';

let scenery = null;

function ribbon(ctx, width, style, dash = null) {
  ctx.beginPath();
  points.forEach((p, i) => {
    const x = p.x + p.nx * width / 2, y = p.y + p.ny * width / 2;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  // Stroke the centreline with a fat round-joined pen: simplest closed ribbon.
  ctx.beginPath();
  points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(dash ?? []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function blob(ctx, cx, cy, rx, ry, wobble, seed, style) {
  const rand = rng(seed);
  ctx.beginPath();
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = 1 + (rand() - 0.5) * wobble;
    const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = style;
  ctx.fill();
}

function palm(ctx, x, y, scale, rand) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(60,40,20,0.25)';
  ctx.beginPath(); ctx.ellipse(10, 12, 34, 12, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a5a33';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(6, -16, 14, -30); ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rand() * 0.5;
    ctx.strokeStyle = i % 2 ? '#2e9e57' : '#37b866';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(14, -30);
    ctx.quadraticCurveTo(14 + Math.cos(a) * 30, -30 + Math.sin(a) * 22 - 12,
                         14 + Math.cos(a) * 52, -30 + Math.sin(a) * 34 + 8);
    ctx.stroke();
  }
  ctx.fillStyle = '#6b4423';
  ctx.beginPath(); ctx.arc(10, -26, 5, 0, Math.PI * 2); ctx.arc(19, -24, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function pine(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(30,50,30,0.28)';
  ctx.beginPath(); ctx.ellipse(12, 14, 30, 11, 0.4, 0, Math.PI * 2); ctx.fill();
  for (const [w, top, color] of [[46, 6, '#1f6f43'], [36, -22, '#27854f'], [25, -48, '#2f9e5f']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w / 2, top + 34); ctx.lineTo(w / 2, top + 34); ctx.lineTo(0, top - 22);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#7a4a26';
  ctx.fillRect(-4, 34, 8, 12);
  ctx.restore();
}

function grandstand(ctx, x, y, angle, label) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(40,25,60,0.3)';
  ctx.fillRect(-168, -52, 356, 128);
  const rows = ['#ffcf3f', '#ef476f', '#4cc9f0', '#5fbf77', '#ff8c42', '#7b61ff'];
  rows.forEach((color, r) => {
    ctx.fillStyle = color;
    ctx.fillRect(-170, -66 + r * 19, 340, 16);
    const rand = rng(900 + r);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 46; i++) {
      ctx.beginPath();
      ctx.arc(-162 + rand() * 324, -60 + r * 19 + rand() * 8, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.fillStyle = '#2b1a4d';
  ctx.fillRect(-182, -96, 364, 30);
  ctx.fillStyle = '#ffd9a8';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 0, -74);
  ctx.restore();
}

function lighthouse(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(40,25,60,0.3)';
  ctx.beginPath(); ctx.ellipse(26, 58, 66, 20, 0.3, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? '#e33e2b' : '#fff6ea';
    const w = 46 - i * 5;
    ctx.fillRect(-w / 2, 52 - (i + 1) * 34, w, 34);
  }
  ctx.fillStyle = '#2b1a4d';
  ctx.fillRect(-20, -138, 40, 24);
  ctx.fillStyle = '#ffe27a';
  ctx.beginPath(); ctx.arc(0, -126, 11, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-16, -138); ctx.lineTo(16, -138); ctx.lineTo(0, -166);
  ctx.closePath();
  ctx.fillStyle = '#e33e2b';
  ctx.fill();
  ctx.restore();
}

function paintScenery() {
  const c = document.createElement('canvas');
  c.width = WORLD.w;
  c.height = WORLD.h;
  const ctx = c.getContext('2d');
  const rand = rng(20261223);

  // Sunset meadow base with mowed stripes and warm patches.
  const base = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  base.addColorStop(0, '#57a64b');
  base.addColorStop(0.55, '#4c9a52');
  base.addColorStop(1, '#3f8f57');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = '#ffffff';
  for (let x = -WORLD.h; x < WORLD.w; x += 220) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + 110, 0); ctx.lineTo(x + 110 + WORLD.h * 0.4, WORLD.h); ctx.lineTo(x + WORLD.h * 0.4, WORLD.h);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  for (let i = 0; i < 26; i++) {
    blob(ctx, rand() * WORLD.w, rand() * WORLD.h, 130 + rand() * 260, 90 + rand() * 180, 0.5, 100 + i,
         i % 2 ? 'rgba(255,190,90,0.10)' : 'rgba(20,90,50,0.12)');
  }

  // The lake inside the northern loop and the beach along the south shore.
  blob(ctx, 1620, 430, 560, 250, 0.35, 77, '#f2d492');
  blob(ctx, 1620, 430, 520, 218, 0.35, 78, '#2ea8c9');
  blob(ctx, 1560, 400, 380, 150, 0.4, 79, '#3fc1dd');
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const x = 1180 + rand() * 880, y = 300 + rand() * 260;
    ctx.beginPath(); ctx.arc(x, y, 16 + rand() * 26, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }
  blob(ctx, 1600, 2240, 1750, 190, 0.25, 88, '#f6dc9f');
  blob(ctx, 1600, 2330, 1800, 150, 0.25, 89, '#2ea8c9');

  // Run-off aprons, then curbs, then asphalt, then painted lines.
  ribbon(ctx, TRACK_WIDTH + 92, '#d9c08a');
  ribbon(ctx, TRACK_WIDTH + 34, '#e33e2b');
  ribbon(ctx, TRACK_WIDTH + 34, '#fff6ea', [54, 54]);
  ribbon(ctx, TRACK_WIDTH, '#4a4a58');
  ribbon(ctx, TRACK_WIDTH - 26, '#555564');
  ribbon(ctx, 7, 'rgba(255,246,234,0.9)', [46, 40]);
  // Edge lines hugging both sides of the asphalt.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    points.forEach((p, i) => {
      const x = p.x + p.nx * side * (TRACK_WIDTH / 2 - 9);
      const y = p.y + p.ny * side * (TRACK_WIDTH / 2 - 9);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255,246,234,0.85)';
    ctx.stroke();
  }
  // Tyre scuffs through the corners.
  ctx.strokeStyle = 'rgba(20,20,28,0.20)';
  ctx.lineWidth = 13;
  for (const frac of [0.16, 0.38, 0.58, 0.78, 0.93]) {
    ctx.beginPath();
    for (let k = 0; k <= 30; k++) {
      const p = at(START_S + (frac + k * 0.0016) * 5200, Math.sin(k / 30 * Math.PI) * -34);
      if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  // Start/finish checker band and grid slots.
  const line = at(START_S);
  ctx.save();
  ctx.translate(line.x, line.y);
  ctx.rotate(line.angle);
  const cell = TRACK_WIDTH / 8;
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (r + col) % 2 ? '#191924' : '#fff6ea';
      ctx.fillRect(-cell * 1.5 + r * cell, -TRACK_WIDTH / 2 + col * cell, cell, cell);
    }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,246,234,0.75)';
  ctx.lineWidth = 5;
  for (let slot = 0; slot < 8; slot++) {
    const row = Math.floor(slot / 2), col = slot % 2;
    const spot = at(START_S - 90 - row * 92, col === 0 ? -46 : 46);
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.angle);
    ctx.strokeRect(-34, -26, 68, 52);
    ctx.restore();
  }

  // Trees and rocks everywhere the track is not.
  let planted = 0, guard = 0;
  while (planted < 240 && guard++ < 4000) {
    const x = 60 + rand() * (WORLD.w - 120), y = 60 + rand() * (WORLD.h - 120);
    if (nearest(x, y).dist < TRACK_WIDTH / 2 + 66) continue;
    if (Math.hypot(x - 1620, (y - 430) * 2.2) < 560) continue; // keep the lake clear
    if (rand() < 0.55) palm(ctx, x, y, 0.8 + rand() * 0.7, rand);
    else pine(ctx, x, y, 0.8 + rand() * 0.8);
    planted++;
  }
  for (let i = 0; i < 60; i++) {
    const x = 60 + rand() * (WORLD.w - 120), y = 60 + rand() * (WORLD.h - 120);
    if (nearest(x, y).dist < TRACK_WIDTH / 2 + 44) continue;
    ctx.fillStyle = i % 2 ? '#9a93a8' : '#7e7791';
    ctx.beginPath();
    ctx.ellipse(x, y, 12 + rand() * 22, 9 + rand() * 14, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(x - 5, y - 5, 7 + rand() * 9, 4 + rand() * 6, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Flower drifts for colour pops.
  const petals = ['#ff8fab', '#ffd166', '#c77dff', '#ff9770', '#ffffff'];
  for (let i = 0; i < 420; i++) {
    const x = rand() * WORLD.w, y = rand() * WORLD.h;
    if (nearest(x, y).dist < TRACK_WIDTH / 2 + 26) continue;
    ctx.fillStyle = petals[i % petals.length];
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
  }

  grandstand(ctx, 1500, 2110, 0, 'SUNSET SPEEDWAY');
  grandstand(ctx, 2920, 1250, Math.PI / 2, 'GO GO GO');
  lighthouse(ctx, 250, 1180);

  // Pit tents and tyre stacks near the start straight.
  const tentColors = ['#ef476f', '#4cc9f0', '#ffcf3f', '#5fbf77'];
  tentColors.forEach((color, i) => {
    const x = 760 + i * 150, y = 1680;
    ctx.fillStyle = 'rgba(40,25,60,0.28)';
    ctx.fillRect(x - 52, y - 30, 116, 76);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - 58, y + 34); ctx.lineTo(x, y - 44); ctx.lineTo(x + 58, y + 34);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(x - 20, y + 34); ctx.lineTo(x, y - 44); ctx.lineTo(x + 20, y + 34);
    ctx.closePath(); ctx.fill();
  });
  for (const [x, y] of [[640, 1760], [2520, 1600], [560, 900], [2300, 760], [1100, 560]]) {
    for (let s = 0; s < 3; s++) {
      ctx.fillStyle = s % 2 ? '#fff6ea' : '#e33e2b';
      ctx.beginPath(); ctx.arc(x, y - s * 13, 24 - s * 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2b1a4d';
      ctx.beginPath(); ctx.arc(x, y - s * 13, 10, 0, Math.PI * 2); ctx.fill();
    }
  }
  return c;
}

export function drawWorld(ctx, race, camera, view) {
  if (!scenery) scenery = paintScenery();
  const { x: cx, y: cy, scale } = camera;
  ctx.fillStyle = '#3f8f57';
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.save();
  ctx.translate(view.w / 2, view.h / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  ctx.drawImage(scenery, 0, 0);

  const t = race.time;
  // Boost pads pulse so they read at speed.
  for (const pad of race.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const glow = 0.65 + Math.sin(t * 7) * 0.3;
    ctx.fillStyle = `rgba(255,140,40,${0.75 * glow})`;
    ctx.beginPath();
    ctx.moveTo(-44, -34); ctx.lineTo(6, -34); ctx.lineTo(44, 0); ctx.lineTo(6, 34); ctx.lineTo(-44, 34); ctx.lineTo(-8, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,230,150,${glow})`;
    ctx.beginPath();
    ctx.moveTo(-26, -20); ctx.lineTo(2, -20); ctx.lineTo(28, 0); ctx.lineTo(2, 20); ctx.lineTo(-26, 20); ctx.lineTo(-4, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Syrup slicks glisten.
  for (const slick of race.slicks) {
    ctx.save();
    ctx.translate(slick.x, slick.y);
    ctx.fillStyle = 'rgba(146,84,10,0.88)';
    ctx.beginPath(); ctx.ellipse(0, 0, 40, 30, slick.x % 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,80,0.75)';
    ctx.beginPath(); ctx.ellipse(-11, -8, 17, 9, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Item boxes: spinning rainbow cubes with a question mark.
  for (const box of race.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(t * 3.2 + box.phase) * 6;
    const spin = Math.sin(t * 2.4 + box.phase);
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = 'rgba(30,20,50,0.30)';
    ctx.beginPath(); ctx.ellipse(0, 34 - bob, 30, 10, 0, 0, Math.PI * 2); ctx.fill();
    const w = 46 * (0.55 + Math.abs(spin) * 0.45);
    const grad = ctx.createLinearGradient(-w / 2, -30, w / 2, 30);
    grad.addColorStop(0, '#ff5d8f');
    grad.addColorStop(0.35, '#ffb02e');
    grad.addColorStop(0.65, '#57d977');
    grad.addColorStop(1, '#4cc9f0');
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -30, w, 60, 10);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 3);
    ctx.restore();
  }

  // Rocket melons in flight.
  for (const melon of race.melons) {
    ctx.save();
    ctx.translate(melon.x, melon.y);
    ctx.rotate(melon.angle);
    ctx.fillStyle = '#2e9e57';
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1e6f3c';
    ctx.lineWidth = 5;
    for (const off of [-14, 0, 14]) {
      ctx.beginPath(); ctx.ellipse(off, 0, 7, 20, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#ff8c42';
    ctx.beginPath();
    ctx.moveTo(-28, -9); ctx.lineTo(-52 - Math.random() * 16, 0); ctx.lineTo(-28, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Particles under the karts (smoke, sparks, melon trail).
  for (const p of race.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * (p.alpha ?? 0.7);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (p.grow ? 2 - p.life / p.maxLife : 1), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const sorted = [...race.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, t);

  // Confetti rains over the finish.
  for (const piece of race.confetti) {
    ctx.save();
    ctx.translate(piece.x, piece.y);
    ctx.rotate(piece.rot);
    ctx.fillStyle = piece.color;
    ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
    ctx.restore();
  }
  ctx.restore();
}

function drawKart(ctx, kart, t) {
  const { def } = kart;
  ctx.save();
  ctx.translate(kart.x, kart.y);

  // Ground shadow first, unrotated.
  ctx.fillStyle = 'rgba(25,18,45,0.35)';
  ctx.beginPath(); ctx.ellipse(7, 13, 40, 22, 0, 0, Math.PI * 2); ctx.fill();

  ctx.rotate(kart.angle);
  if (kart.boost > 0) {
    for (const side of [-13, 13]) {
      const flicker = 34 + Math.random() * 30;
      const grad = ctx.createLinearGradient(-34, side, -34 - flicker, side);
      grad.addColorStop(0, 'rgba(255,240,170,0.95)');
      grad.addColorStop(0.45, 'rgba(255,140,40,0.85)');
      grad.addColorStop(1, 'rgba(255,60,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-32, side - 8);
      ctx.lineTo(-34 - flicker, side);
      ctx.lineTo(-32, side + 8);
      ctx.closePath(); ctx.fill();
    }
  }

  // Wheels with spinning hub marks; fronts turn with the steering.
  const wheel = (x, y, steer) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(steer);
    ctx.fillStyle = '#191924';
    ctx.beginPath(); ctx.roundRect(-13, -8, 26, 16, 6); ctx.fill();
    ctx.fillStyle = '#cfd4e6';
    ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a6076';
    ctx.lineWidth = 3;
    const a = kart.wheelSpin;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -5, Math.sin(a) * -5);
    ctx.lineTo(Math.cos(a) * 5, Math.sin(a) * 5);
    ctx.stroke();
    ctx.restore();
  };
  wheel(24, -27, kart.steerVis * 0.45);
  wheel(24, 27, kart.steerVis * 0.45);
  wheel(-24, -28, 0);
  wheel(-24, 28, 0);

  // Body: nose cone, side pods, seat, rear wing.
  ctx.fillStyle = def.trim;
  ctx.beginPath(); ctx.roundRect(-40, -30, 26, 60, 8); ctx.fill();
  ctx.fillStyle = def.body;
  ctx.beginPath();
  ctx.moveTo(46, 0);
  ctx.quadraticCurveTo(40, -20, 14, -24);
  ctx.lineTo(-30, -26);
  ctx.quadraticCurveTo(-42, -24, -42, 0);
  ctx.quadraticCurveTo(-42, 24, -30, 26);
  ctx.lineTo(14, 24);
  ctx.quadraticCurveTo(40, 20, 46, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(42, -4);
  ctx.quadraticCurveTo(30, -17, 8, -19);
  ctx.lineTo(-24, -20);
  ctx.quadraticCurveTo(6, -10, 42, -4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = def.trim;
  ctx.beginPath(); ctx.roundRect(-6, -27, 30, 11, 5); ctx.fill();
  ctx.beginPath(); ctx.roundRect(-6, 16, 30, 11, 5); ctx.fill();
  // Racing stripe and number roundel.
  ctx.fillStyle = def.trim;
  ctx.fillRect(-40, -5, 82, 10);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(24, 0, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b1a4d';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.index + 1), 24, 1);

  // Driver: suit, arms to the wheel, helmet with visor.
  ctx.fillStyle = def.trim;
  ctx.beginPath(); ctx.ellipse(-12, 0, 17, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = def.trim;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-6, -11); ctx.lineTo(10, -8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, 11); ctx.lineTo(10, 8); ctx.stroke();
  ctx.strokeStyle = '#2b1a4d';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(13, 0, 9, -1.2, 1.2); ctx.stroke();
  ctx.fillStyle = def.helmet;
  ctx.beginPath(); ctx.arc(-14, 0, 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = def.body;
  ctx.beginPath(); ctx.arc(-14, 0, 14, Math.PI * 0.72, Math.PI * 1.28); ctx.fill();
  ctx.fillStyle = '#22304d';
  ctx.beginPath(); ctx.ellipse(-5, 0, 6, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-7, -4, 2.6, 4.4, 0.4, 0, Math.PI * 2); ctx.fill();

  ctx.restore();

  // Bubble shield and name plate ride above the kart, screen-aligned.
  if (kart.shield > 0) {
    const pulse = 1 + Math.sin(t * 6 + kart.index) * 0.05;
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.scale(pulse, pulse);
    const grad = ctx.createRadialGradient(-16, -18, 8, 0, 0, 62);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.75, 'rgba(127,231,255,0.16)');
    grad.addColorStop(1, 'rgba(127,231,255,0.5)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(190,245,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 60, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.ellipse(-24, -30, 13, 7, -0.7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(kart.x, kart.y - 58);
  ctx.font = '800 17px system-ui, sans-serif';
  const label = kart.isPlayer ? 'YOU ▼' : kart.name;
  const w = ctx.measureText(label).width + 18;
  ctx.fillStyle = kart.isPlayer ? 'rgba(255,207,63,0.94)' : 'rgba(27,16,53,0.72)';
  ctx.beginPath(); ctx.roundRect(-w / 2, -15, w, 28, 9); ctx.fill();
  ctx.fillStyle = kart.isPlayer ? '#2b1a4d' : '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 1);
  if (kart.item) {
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(ITEMS[kart.item].icon, w / 2 + 14, 1);
  }
  ctx.restore();
}
