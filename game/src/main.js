// Sunset Speedway GP — game orchestration: race state machine, input,
// camera, particles, positions and the screenshot staging scenes.

import { at, LENGTH, START_S } from './track.js';
import { makeKart, driveKart, collideKarts, aiInput } from './karts.js';
import { makeItemBoxes, makeBoostPads, stepItems, useItem, ITEMS } from './items.js';
import { drawWorld } from './render.js';
import { drawHud, drawTitle, drawResults } from './hud.js';
import { initAudio, engineSound, playEvent } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const view = { w: 1280, h: 800 };
const LAPS = 3;
const GRID_ORDER = [1, 2, 3, 0, 4, 5, 6, 7]; // player starts 4th, mid-pack

const race = {
  state: 'title',           // title | countdown | racing | finished
  time: 0, raceTime: 0, countdown: 0, lastCount: 4,
  laps: LAPS, karts: [], boxes: [], pads: [], slicks: [], melons: [],
  particles: [], confetti: [], banner: null,
  playerTotal: 0, bestLap: 0, lapStart: 0, resultsAt: 0,
  camera: { x: 1500, y: 1500, scale: 0.62 },
  shake: 0,
};

function resetRace() {
  race.karts = GRID_ORDER.map((racerIndex, slot) => makeKart(racerIndex, slot));
  // Keep karts[0] as the player for every system that asks.
  race.karts.sort((a, b) => a.index - b.index);
  race.boxes = makeItemBoxes();
  race.pads = makeBoostPads();
  race.slicks = [];
  race.melons = [];
  race.particles = [];
  race.confetti = [];
  race.raceTime = 0;
  race.bestLap = 0;
  race.lapStart = 0;
  race.banner = null;
  updatePositions();
  snapCamera();
}

function startCountdown() {
  resetRace();
  race.state = 'countdown';
  race.countdown = 3.6;
  race.lastCount = 4;
}

function banner(text, seconds = 1.6, color = '#ffcf3f', big = false) {
  race.banner = { text, until: race.time + seconds, color, big };
}

function updatePositions() {
  const sorted = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  race.playerTotal = race.karts[0].total;
}

// ---------------------------------------------------------------- input
const keys = new Set();
const mouse = { x: view.w / 2, y: view.h / 2, down: false };
let itemQueued = false;

window.addEventListener('keydown', (e) => {
  initAudio();
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  if (key === ' ' && !keys.has(' ')) itemQueued = true;
  keys.add(key);
  if (key === 'enter' && race.state === 'title') startCountdown();
  if (key === 'r' && race.state !== 'title') startCountdown();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - rect.left) * (view.w / rect.width);
  mouse.y = (e.clientY - rect.top) * (view.h / rect.height);
});
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  mouse.down = true;
  if (race.state === 'title') { startCountdown(); return; }
  if (race.state === 'finished' && race.time > race.resultsAt + 1) { startCountdown(); return; }
  itemQueued = true;
});
window.addEventListener('pointerup', () => { mouse.down = false; });

function playerInput() {
  const player = race.karts[0];
  let throttle = 0, steer = 0;
  if (keys.has('w') || keys.has('arrowup')) throttle += 1;
  if (keys.has('s') || keys.has('arrowdown')) throttle -= 1;
  if (keys.has('a') || keys.has('arrowleft')) steer -= 1;
  if (keys.has('d') || keys.has('arrowright')) steer += 1;
  // Holding the mouse steers toward the cursor and keeps the throttle open,
  // so the whole race is playable one-handed.
  if (mouse.down && race.state === 'racing') {
    const dx = mouse.x - view.w / 2, dy = mouse.y - view.h / 2;
    if (Math.hypot(dx, dy) > 40) {
      let diff = Math.atan2(dy, dx) - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      steer = Math.max(-1, Math.min(1, diff * 2.2));
      throttle = Math.abs(diff) > 2.4 ? -0.6 : 1;
    }
  }
  return { throttle, steer, drift: keys.has('shift') };
}

// ---------------------------------------------------------------- effects
function spawnParticles(x, y, count, color, speed, size, life, grow = false, alpha = 0.7) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    race.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      color, size: size * (0.6 + Math.random() * 0.8),
      life: life * (0.6 + Math.random() * 0.7), maxLife: life, grow, alpha,
    });
  }
}

function burstConfetti(x, y, count = 160) {
  const colors = ['#ffcf3f', '#ef476f', '#4cc9f0', '#5fbf77', '#ff8c42', '#7b61ff', '#ffffff'];
  for (let i = 0; i < count; i++) {
    race.confetti.push({
      x: x + (Math.random() - 0.5) * 520,
      y: y - 260 - Math.random() * 320,
      vx: (Math.random() - 0.5) * 90,
      vy: 130 + Math.random() * 170,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 9,
      size: 13 + Math.random() * 13,
      color: colors[i % colors.length],
      life: 5 + Math.random() * 3,
    });
  }
}

function handleEvents(events) {
  const player = race.karts[0];
  for (const ev of events) {
    if (ev.type === 'pickup' && ev.kart.isPlayer) {
      playEvent('pickup');
      banner(`${ITEMS[ev.kart.item].icon} ${ITEMS[ev.kart.item].label}!`, 1.3, ITEMS[ev.kart.item].color);
      spawnParticles(ev.kart.x, ev.kart.y, 22, '#ffe27a', 190, 6, 0.7);
    } else if (ev.type === 'pad' && ev.kart.isPlayer) {
      playEvent('pad');
      race.shake = Math.max(race.shake, 3);
    } else if (ev.type === 'spin') {
      spawnParticles(ev.kart.x, ev.kart.y, 26, '#ffd166', 240, 7, 0.8);
      if (ev.kart.isPlayer) { playEvent('spin'); banner('💫 SPUN OUT!', 1.4, '#ff8fab'); race.shake = 7; }
    } else if (ev.type === 'shield-pop') {
      spawnParticles(ev.kart.x, ev.kart.y, 30, '#7fe7ff', 260, 6, 0.7);
      if (ev.kart.isPlayer) { playEvent('shield-pop'); banner('🫧 Shield saved you!', 1.4, '#7fe7ff'); }
    } else if (ev.type === 'melon-hit') {
      spawnParticles(ev.x, ev.y, 42, '#57d977', 340, 8, 0.9);
      spawnParticles(ev.x, ev.y, 20, '#ff8fab', 260, 7, 0.8);
      playEvent('melon-hit');
    } else if (ev.type === 'melon-trail') {
      spawnParticles(ev.x, ev.y, 1, 'rgba(255,180,90,0.9)', 24, 6, 0.45);
    } else if (ev.type === 'pepper' && ev.kart.isPlayer) playEvent('pepper');
    else if (ev.type === 'bubble' && ev.kart.isPlayer) playEvent('bubble');
    else if (ev.type === 'syrup' && ev.kart.isPlayer) playEvent('syrup');
    else if (ev.type === 'melon' && ev.kart.isPlayer) playEvent('melon');
  }
  void player;
}

// ---------------------------------------------------------------- camera
function snapCamera() {
  const player = race.karts[0];
  if (!player) return;
  race.camera.x = player.x;
  race.camera.y = player.y;
}

function updateCamera(dt) {
  const player = race.karts[0];
  let tx, ty, targetScale;
  if (race.state === 'title') {
    const t = race.time * 0.045;
    tx = 1600 + Math.cos(t) * 620;
    ty = 1180 + Math.sin(t * 1.3) * 430;
    targetScale = 0.52;
  } else {
    const look = 190;
    tx = player.x + Math.cos(player.angle) * look + player.vx * 0.16;
    ty = player.y + Math.sin(player.angle) * look + player.vy * 0.16;
    targetScale = race.state === 'countdown' ? 0.78 : player.boost > 0 ? 0.60 : 0.68;
  }
  const ease = Math.min(1, dt * (race.state === 'title' ? 0.7 : 3.4));
  race.camera.x += (tx - race.camera.x) * ease;
  race.camera.y += (ty - race.camera.y) * ease;
  race.camera.scale += (targetScale - race.camera.scale) * Math.min(1, dt * 2.2);
  if (race.shake > 0) race.shake = Math.max(0, race.shake - dt * 16);
}

// ---------------------------------------------------------------- update
function stepRace(dt) {
  race.time += dt;

  if (race.state === 'countdown') {
    race.countdown -= dt;
    const count = Math.ceil(race.countdown);
    if (count !== race.lastCount && count >= 1 && count <= 3) {
      race.lastCount = count;
      banner(String(count), 0.95, '#ffffff', true);
      playEvent('count');
    }
    if (race.countdown <= 0) {
      race.state = 'racing';
      race.raceTime = 0;
      race.lapStart = 0;
      banner('GO!', 1.1, '#57d977', true);
      playEvent('go');
    }
  }

  if (race.state === 'racing' || race.state === 'finished') {
    race.raceTime += dt;
    const player = race.karts[0];
    const prevLap = player.lap;

    if (itemQueued) {
      itemQueued = false;
      const ev = useItem(race, player);
      if (ev) handleEvents([ev]);
    }

    for (const kart of race.karts) {
      let input;
      if (kart.finished) {
        input = aiInput(kart, race, dt);
        input.throttle = Math.min(input.throttle, 0.55);
      } else if (kart.isPlayer) {
        input = race.state === 'finished' ? aiInput(kart, race, dt) : playerInput();
      } else {
        input = aiInput(kart, race, dt);
        // AI item timing: leaders defend, chasers attack.
        if (kart.item && kart.itemTimer <= 0 && Math.random() < dt * (0.25 + kart.def.aggression * 0.5)) {
          const ev = useItem(race, kart);
          if (ev) handleEvents([ev]);
        }
      }
      const events = driveKart(kart, input, dt, race);
      for (const name of events) {
        if (name === 'flame' && Math.random() < 0.75) {
          spawnParticles(
            kart.x - Math.cos(kart.angle) * 46, kart.y - Math.sin(kart.angle) * 46,
            2, Math.random() < 0.5 ? '#ff8c42' : '#ffd166', 70, 8, 0.4);
        } else if (name === 'smoke') {
          spawnParticles(kart.x, kart.y, 2, 'rgba(240,240,245,0.9)', 60, 10, 0.8, true, 0.4);
        }
      }
      if (kart.offTrack && Math.abs(kart.speed) > 200 && Math.random() < 0.5) {
        spawnParticles(kart.x, kart.y, 2, '#c9a86a', 120, 6, 0.6);
      }
    }
    collideKarts(race.karts);
    handleEvents(stepItems(race, dt));
    updatePositions();

    // Lap and finish bookkeeping.
    if (player.lap !== prevLap && !player.finished) {
      const lapTime = race.raceTime - race.lapStart;
      race.lapStart = race.raceTime;
      if (prevLap >= 1 && lapTime > 5 && (!race.bestLap || lapTime < race.bestLap)) race.bestLap = lapTime;
      if (player.lap === LAPS) { banner('🔔 FINAL LAP!', 1.8, '#ff8fab'); playEvent('final-lap'); }
      else if (player.lap <= LAPS) { banner(`LAP ${player.lap}`, 1.5); playEvent('lap'); }
    }
    for (const kart of race.karts) {
      if (!kart.finished && kart.total >= LAPS * LENGTH) {
        kart.finished = true;
        kart.finishTime = race.raceTime;
        if (kart.isPlayer) {
          race.state = 'finished';
          race.resultsAt = race.time + 2.4;
          banner(kart.position === 1 ? '🏆 YOU WIN!' : '🏁 FINISH!', 2.6, '#ffcf3f', true);
          playEvent('finish');
          burstConfetti(kart.x, kart.y, kart.position === 1 ? 240 : 130);
        }
      }
    }
    if (race.state === 'finished' && Math.random() < dt * 2.2) {
      burstConfetti(player.x, player.y, 26);
    }
  }

  // Particles and confetti always drift.
  for (const p of race.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2.4 * dt);
    p.vy *= Math.exp(-2.4 * dt);
  }
  race.particles = race.particles.filter((p) => p.life > 0);
  for (const piece of race.confetti) {
    piece.life -= dt;
    piece.x += (piece.vx + Math.sin(race.time * 3 + piece.rot) * 40) * dt;
    piece.y += piece.vy * dt;
    piece.rot += piece.vr * dt;
  }
  race.confetti = race.confetti.filter((p) => p.life > 0);

  updateCamera(dt);
  const player = race.karts[0];
  engineSound(player ? player.speed / 640 : 0, player?.boost > 0,
              race.state === 'racing' || race.state === 'countdown');
}

// ------------------------------------------------- screenshot staging
// ?shot=grid|race|item|finish stages a real race moment for the dossier
// screenshots; the simulation keeps running so flames and confetti live.
function stageShot(name) {
  resetRace();
  race.state = 'racing';
  const place = (kart, total, lateral, speed) => {
    const spot = at(START_S + total, lateral);
    kart.x = spot.x; kart.y = spot.y; kart.angle = spot.angle;
    kart.s = ((START_S + total) % LENGTH + LENGTH) % LENGTH;
    kart.total = total;
    kart.lap = Math.max(1, Math.floor(total / LENGTH) + 1);
    kart.vx = Math.cos(spot.angle) * speed;
    kart.vy = Math.sin(spot.angle) * speed;
    kart.speed = speed;
  };
  const byIndex = (i) => race.karts[i];

  if (name === 'grid') {
    race.state = 'countdown';
    race.countdown = 9;
    race.lastCount = 3;
    banner('3', 30, '#ffffff', true);
    race.camera.scale = 0.8;
  } else if (name === 'race') {
    race.raceTime = 74.32;
    race.bestLap = 41.87;
    race.lapStart = 41.87;
    const base = LENGTH + 1500;
    place(byIndex(1), base + 210, -30, 520);
    place(byIndex(2), base + 120, 42, 535);
    place(byIndex(0), base, -8, 640);
    place(byIndex(3), base - 130, 55, 505);
    place(byIndex(4), base - 260, -58, 495);
    place(byIndex(5), base - 420, 20, 480);
    place(byIndex(6), base - 590, -40, 465);
    place(byIndex(7), base - 780, 48, 450);
    byIndex(0).boost = 2.0;
    byIndex(0).item = 'melon';
    byIndex(2).item = 'pepper';
    banner('🔥 TURBO!', 30, '#ff8c42');
  } else if (name === 'item') {
    race.raceTime = 118.54;
    race.bestLap = 39.42;
    race.lapStart = 78.84;
    const base = LENGTH * 2 + 2350;
    place(byIndex(1), base + 150, 36, 515);
    place(byIndex(0), base, -20, 545);
    place(byIndex(3), base - 170, -52, 500);
    place(byIndex(2), base - 330, 30, 520);
    place(byIndex(4), base - 520, -14, 485);
    place(byIndex(5), base - 700, 58, 470);
    place(byIndex(6), base - 880, -44, 455);
    place(byIndex(7), base - 1080, 24, 440);
    byIndex(0).item = 'pepper';
    byIndex(1).shield = 8;
    byIndex(3).item = 'syrup';
    const slickSpot = at(START_S + base - 90, 44);
    race.slicks.push({ x: slickSpot.x, y: slickSpot.y, lateral: 44, life: 26, owner: 2 });
    banner('🌶 Turbo Pepper!', 30, '#ff5347');
  } else if (name === 'finish') {
    race.raceTime = 121.08;
    race.bestLap = 38.96;
    race.lapStart = 82.12;
    const base = LAPS * LENGTH;
    place(byIndex(0), base + 130, -10, 560);
    place(byIndex(1), base - 240, 40, 530);
    place(byIndex(2), base - 430, -48, 515);
    place(byIndex(3), base - 640, 18, 500);
    place(byIndex(4), base - 860, -30, 488);
    place(byIndex(5), base - 1090, 52, 472);
    place(byIndex(6), base - 1330, -56, 458);
    place(byIndex(7), base - 1590, 30, 445);
    const player = byIndex(0);
    player.finished = true;
    player.finishTime = 121.08;
    race.state = 'finished';
    race.resultsAt = race.time + 999; // hold the celebration, not the panel
    banner('🏆 YOU WIN!', 30, '#ffcf3f', true);
    burstConfetti(player.x, player.y, 260);
  }
  updatePositions();
  snapCamera();
  // Player drives itself in staged scenes so the pack stays composed.
  race.staged = name !== 'grid';
}

// ---------------------------------------------------------------- loop
function fitCanvas() {
  const scale = Math.min(window.innerWidth / view.w, window.innerHeight / view.h) * 0.985;
  canvas.style.width = `${Math.floor(view.w * scale)}px`;
  canvas.style.height = `${Math.floor(view.h * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

resetRace();
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (race.staged && race.state === 'racing') {
    // Autopilot the player kart in staged scenes via the AI driver.
    const player = race.karts[0];
    const input = aiInput(player, race, dt);
    driveKart(player, input, dt, race);
    if (player.boost > 0 && Math.random() < 0.8) {
      spawnParticles(player.x - Math.cos(player.angle) * 46, player.y - Math.sin(player.angle) * 46,
                     2, '#ff8c42', 70, 8, 0.4);
    }
    race.time += dt;
    race.raceTime += dt;
    for (const kart of race.karts) {
      if (kart.isPlayer) continue;
      driveKart(kart, aiInput(kart, race, dt), dt, race);
    }
    collideKarts(race.karts);
    handleEvents(stepItems(race, dt));
    updatePositions();
    for (const p of race.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    race.particles = race.particles.filter((p) => p.life > 0);
    for (const piece of race.confetti) {
      piece.life -= dt;
      piece.x += (piece.vx + Math.sin(race.time * 3 + piece.rot) * 40) * dt;
      piece.y += piece.vy * dt;
      piece.rot += piece.vr * dt;
    }
    race.confetti = race.confetti.filter((p) => p.life > 0);
    if (race.state === 'finished' && Math.random() < dt * 2.4) burstConfetti(player.x, player.y, 24);
    updateCamera(dt);
  } else {
    stepRace(dt);
  }

  const camera = { ...race.camera };
  if (race.shake > 0) {
    camera.x += (Math.random() - 0.5) * race.shake * 2;
    camera.y += (Math.random() - 0.5) * race.shake * 2;
  }
  drawWorld(ctx, race, camera, view);
  if (race.state === 'title') drawTitle(ctx, race, view);
  else {
    drawHud(ctx, race, view);
    if (race.state === 'finished' && race.time > race.resultsAt) drawResults(ctx, race, view);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
