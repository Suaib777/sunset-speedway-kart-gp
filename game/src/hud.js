// Heads-up display, title screen and results panel. Everything is drawn on
// the same canvas as the game so screenshots show exactly what players see.

import { points, WORLD } from './track.js';
import { ITEMS } from './items.js';

const INK = '#2b1a4d';
const PAPER = 'rgba(255,246,234,0.94)';
const GOLD = '#ffcf3f';

function panel(ctx, x, y, w, h, r = 16) {
  ctx.fillStyle = 'rgba(27,16,53,0.78)';
  ctx.strokeStyle = 'rgba(255,183,94,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] ?? 'th');
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function drawHud(ctx, race, view) {
  const player = race.karts[0];

  // Position and lap, top left.
  panel(ctx, 18, 16, 238, 104);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GOLD;
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText(ordinal(player.position), 36, 78);
  ctx.fillStyle = PAPER;
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(`of ${race.karts.length}`, 150, 78);
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, race.laps)}/${race.laps}`, 36, 108);

  // Race clock and best lap, top centre.
  panel(ctx, view.w / 2 - 118, 16, 236, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = PAPER;
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText(formatTime(race.raceTime), view.w / 2, 58);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#ffd9a8';
  ctx.fillText(race.bestLap ? `BEST LAP ${formatTime(race.bestLap)}` : 'SUNSET SPEEDWAY GP', view.w / 2, 76);

  // Live standings, top right.
  const standings = [...race.karts].sort((a, b) => a.position - b.position);
  panel(ctx, view.w - 216, 16, 198, 34 + standings.length * 27);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillText('STANDINGS', view.w - 198, 42);
  standings.forEach((kart, i) => {
    const y = 70 + i * 27;
    ctx.fillStyle = kart.def.body;
    ctx.beginPath(); ctx.roundRect(view.w - 198, y - 14, 18, 18, 5); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? GOLD : PAPER;
    ctx.font = kart.isPlayer ? '900 17px system-ui, sans-serif' : '700 17px system-ui, sans-serif';
    ctx.fillText(`${kart.position}. ${kart.name}`, view.w - 172, y);
    if (kart.finished) {
      ctx.fillStyle = '#8ef0b3';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText('FIN', view.w - 62, y);
    }
  });

  // Item slot, bottom left.
  panel(ctx, 18, view.h - 128, 196, 110);
  ctx.fillStyle = '#ffd9a8';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ITEM  [SPACE]', 36, view.h - 100);
  if (player.item) {
    const item = ITEMS[player.item];
    const ready = player.itemTimer <= 0;
    ctx.globalAlpha = ready ? 1 : 0.45 + Math.sin(race.time * 18) * 0.3;
    ctx.font = '52px system-ui, sans-serif';
    ctx.fillText(item.icon, 34, view.h - 38);
    ctx.globalAlpha = 1;
    ctx.fillStyle = item.color;
    ctx.font = '900 19px system-ui, sans-serif';
    ctx.fillText(item.label, 96, view.h - 62);
    ctx.fillStyle = PAPER;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(ready ? item.blurb : 'Rolling…', 96, view.h - 40);
  } else {
    ctx.fillStyle = 'rgba(255,246,234,0.55)';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText('Grab a ? box!', 36, view.h - 52);
  }
  if (player.shield > 0) {
    ctx.fillStyle = '#7fe7ff';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(`🫧 shield ${player.shield.toFixed(0)}s`, 36, view.h - 24);
  }

  // Speedometer, bottom right.
  const kmh = Math.round(Math.abs(player.speed) * 0.36);
  panel(ctx, view.w - 216, view.h - 128, 198, 110);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boost > 0 ? '#ff8c42' : PAPER;
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText(String(kmh), view.w - 84, view.h - 58);
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillStyle = '#ffd9a8';
  ctx.fillText('km/h', view.w - 36, view.h - 58);
  // Speed bar.
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(view.w - 198, view.h - 44, 162, 13, 7); ctx.fill();
  const ratio = Math.min(1, Math.abs(player.speed) / 820);
  const grad = ctx.createLinearGradient(view.w - 198, 0, view.w - 36, 0);
  grad.addColorStop(0, '#57d977');
  grad.addColorStop(0.65, GOLD);
  grad.addColorStop(1, '#ff5347');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(view.w - 198, view.h - 44, 162 * ratio, 13, 7); ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd9a8';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText(player.boost > 0 ? '🔥 BOOST!' : 'SPEED', view.w - 198, view.h - 100);

  drawMinimap(ctx, race, view);

  // Centre banner: countdown, lap calls, item toasts.
  if (race.banner && race.banner.until > race.time) {
    const left = race.banner.until - race.time;
    const scale = race.banner.big ? Math.min(1.3, 1 + Math.max(0, left - 0.75) * 0.35) : 1;
    ctx.save();
    ctx.translate(view.w / 2, view.h * 0.34);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, left * 2.2);
    ctx.font = `900 ${race.banner.big ? 118 : 54}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 12;
    ctx.strokeStyle = INK;
    ctx.strokeText(race.banner.text, 0, 0);
    ctx.fillStyle = race.banner.color ?? GOLD;
    ctx.fillText(race.banner.text, 0, 0);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function drawMinimap(ctx, race, view) {
  const w = 252, h = 182, x = view.w - w - 18, y = view.h - 128 - h - 14;
  panel(ctx, x, y, w, h, 14);
  const sx = (w - 28) / WORLD.w, sy = (h - 28) / WORLD.h;
  const px = (wx) => x + 14 + wx * sx;
  const py = (wy) => y + 14 + wy * sy;
  ctx.beginPath();
  points.forEach((p, i) => { if (i === 0) ctx.moveTo(px(p.x), py(p.y)); else ctx.lineTo(px(p.x), py(p.y)); });
  ctx.closePath();
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(255,246,234,0.85)';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#4a4a58';
  ctx.stroke();
  for (const kart of race.karts) {
    ctx.fillStyle = kart.def.body;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(27,16,53,0.8)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(px(kart.x), py(kart.y), kart.isPlayer ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

export function drawTitle(ctx, race, view) {
  const grad = ctx.createLinearGradient(0, 0, 0, view.h);
  grad.addColorStop(0, 'rgba(43,16,84,0.42)');
  grad.addColorStop(0.55, 'rgba(43,16,84,0.10)');
  grad.addColorStop(1, 'rgba(20,8,44,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.w, view.h);

  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(view.w / 2, 168);
  ctx.rotate(-0.022);
  ctx.font = '900 96px system-ui, sans-serif';
  ctx.lineWidth = 16;
  ctx.strokeStyle = INK;
  ctx.strokeText('SUNSET SPEEDWAY', 0, 0);
  const titleGrad = ctx.createLinearGradient(0, -80, 0, 10);
  titleGrad.addColorStop(0, '#ffe27a');
  titleGrad.addColorStop(0.55, '#ff9e45');
  titleGrad.addColorStop(1, '#ff5347');
  ctx.fillStyle = titleGrad;
  ctx.fillText('SUNSET SPEEDWAY', 0, 0);
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.lineWidth = 11;
  ctx.strokeText('★ KART GP ★', 0, 66);
  ctx.fillStyle = '#7fe7ff';
  ctx.fillText('★ KART GP ★', 0, 66);
  ctx.restore();

  ctx.fillStyle = PAPER;
  ctx.font = '700 23px system-ui, sans-serif';
  ctx.fillText('8 karts · 3 laps · turbo peppers, bubble shields and rocket melons', view.w / 2, 300);

  const pulse = 1 + Math.sin(race.time * 4) * 0.03;
  ctx.save();
  ctx.translate(view.w / 2, view.h - 150);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e33e2b';
  ctx.strokeStyle = '#ffd9a8';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(-190, -40, 380, 80, 20); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏁  START RACE', 0, 2);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,246,234,0.92)';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('or press ENTER — WASD/arrows drive · SPACE item · SHIFT drift · hold mouse to steer', view.w / 2, view.h - 84);
}

export function drawResults(ctx, race, view) {
  ctx.fillStyle = 'rgba(20,8,44,0.45)';
  ctx.fillRect(0, 0, view.w, view.h);
  const w = 560, h = 120 + race.karts.length * 46, x = (view.w - w) / 2, y = (view.h - h) / 2;
  panel(ctx, x, y, w, h, 22);
  const player = race.karts[0];
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(player.position === 1 ? '🏆 YOU WIN!' : `🏁 ${ordinal(player.position)} PLACE`, view.w / 2, y + 66);
  ctx.fillStyle = PAPER;
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText(`Your time ${formatTime(player.finishTime || race.raceTime)} · best lap ${race.bestLap ? formatTime(race.bestLap) : '—'}`, view.w / 2, y + 96);

  const standings = [...race.karts].sort((a, b) => a.position - b.position);
  standings.forEach((kart, i) => {
    const rowY = y + 140 + i * 46;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,207,63,0.22)';
      ctx.beginPath(); ctx.roundRect(x + 22, rowY - 30, w - 44, 40, 10); ctx.fill();
    }
    ctx.fillStyle = kart.def.body;
    ctx.beginPath(); ctx.roundRect(x + 40, rowY - 24, 26, 26, 7); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = kart.isPlayer ? GOLD : PAPER;
    ctx.font = kart.isPlayer ? '900 24px system-ui, sans-serif' : '700 24px system-ui, sans-serif';
    ctx.fillText(`${kart.position}.  ${kart.name}`, x + 84, rowY);
    ctx.textAlign = 'right';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = '#ffd9a8';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : 'racing…', x + w - 44, rowY);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = PAPER;
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('Press R or click to race again', view.w / 2, y + h - 24);
}
