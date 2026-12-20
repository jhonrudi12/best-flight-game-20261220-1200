// ui.js — every menu screen of Ember Archipelago, drawn over the live
// 3D world: title, campaign map, mission briefing, hangar with paints
// and upgrades, free-flight setup, contract board, codex, pilot profile
// with achievements, settings, help, pause, victory and game over.
//
// Screens are pure drawing: each returns clickable button rectangles
// with string ids; main.js owns the state and acts on the ids.

import { clamp, rgb, formatClock } from './util.js';
import { AIRCRAFT, PAINTS, UPGRADES, MISSIONS, CHAPTERS, ACHIEVEMENTS, CODEX, PILOT_RANKS } from './data.js';
import { panel } from './cockpit.js';

export const INK = '#eef6ff';
export const DIM = 'rgba(190,214,238,0.85)';
export const AMBER = '#ffc45e';
export const GREEN = '#5ee8a8';
export const RED = '#ff6a5e';
export const CYAN = '#63e6d8';

export function text(ctx, str, x, y, size = 15, color = INK, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function wrapText(ctx, str, x, y, maxWidth, lineHeight, size = 15, color = INK, weight = 500) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  const words = str.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(ctx, line, x, cy, size, color, 'left', weight);
      line = word; cy += lineHeight;
    } else line = test;
  }
  if (line) { text(ctx, line, x, cy, size, color, 'left', weight); cy += lineHeight; }
  return cy;
}

export function button(ctx, buttons, G, id, x, y, w, h, label, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  const disabled = !!opts.disabled;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, opts.radius ?? 11);
  if (opts.primary) ctx.fillStyle = disabled ? 'rgba(90,90,90,0.6)' : hover ? '#ffb13e' : '#f59a2e';
  else if (opts.selected) ctx.fillStyle = 'rgba(255,170,60,0.30)';
  else ctx.fillStyle = hover && !disabled ? 'rgba(64,110,160,0.82)' : 'rgba(14,32,52,0.78)';
  ctx.fill();
  ctx.strokeStyle = opts.selected ? AMBER : hover && !disabled ? 'rgba(190,230,255,0.9)' : 'rgba(140,200,240,0.4)';
  ctx.lineWidth = opts.selected ? 2.4 : 1.3;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size ?? 16,
    disabled ? 'rgba(180,195,215,0.5)' : opts.primary ? '#20140a' : INK, 'center', opts.weight ?? 700);
  if (!disabled) buttons.push({ id, x, y, w, h });
  return hover;
}

export function totalStars(save) {
  return Object.values(save.starsByMission).reduce((a, b) => a + b, 0);
}
export function pilotRank(save) {
  const stars = totalStars(save);
  let rank = PILOT_RANKS[0];
  for (const r of PILOT_RANKS) if (stars >= r.stars) rank = r;
  return rank.title;
}

function header(ctx, W, title, subtitle, G, buttons, backId = 'nav:title') {
  panel(ctx, 26, 22, W - 52, 76, 0.62);
  text(ctx, title, 52, 52, 30, AMBER, 'left', 800);
  if (subtitle) text(ctx, subtitle, 52, 82, 14.5, DIM, 'left', 500);
  text(ctx, `◉ ${G.save.coins} coins    ★ ${totalStars(G.save)}    ${pilotRank(G.save)}`, W - 230, 60, 16, INK, 'right', 700);
  button(ctx, buttons, G, backId, W - 196, 38, 144, 44, '← Back');
}

// ------------------------------------------------------------------ title
export function drawTitle(ctx, W, H, G, buttons) {
  // Left title block over the live archipelago.
  const tx = Math.max(44, W * 0.055);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  text(ctx, 'EMBER', tx, H * 0.16, Math.min(92, W * 0.072), '#ffffff', 'left', 900);
  text(ctx, 'ARCHIPELAGO', tx, H * 0.16 + Math.min(84, W * 0.066), Math.min(92, W * 0.072), AMBER, 'left', 900);
  ctx.restore();
  text(ctx, '✈  AIR RESCUE & FREIGHT', tx + 4, H * 0.16 + Math.min(140, W * 0.11), 21, CYAN, 'left', 800);
  wrapText(ctx, 'Sixteen missions of mail runs, winch rescues, wildfire drops and night landings across a volcanic island chain — in six very different aeroplanes.',
    tx + 4, H * 0.16 + Math.min(182, W * 0.143), Math.min(560, W * 0.44), 25, 16.5, 'rgba(238,246,255,0.94)', 500);

  panel(ctx, tx, H * 0.16 + Math.min(268, W * 0.21), Math.min(560, W * 0.44), 46, 0.55);
  text(ctx, `◉ ${G.save.coins} coins     ★ ${totalStars(G.save)} / 48     ${pilotRank(G.save)}     ${G.save.owned.length} aircraft`,
    tx + 20, H * 0.16 + Math.min(292, W * 0.21) + 1, 15.5, INK, 'left', 700);

  const menu = [
    ['nav:campaign', '🗺  Campaign — 16 missions'],
    ['nav:free', '🌅  Free Flight'],
    ['nav:contracts', '📋  Contract Board'],
    ['nav:timetrial', '⏱  Time Trial — ghost race'],
    ['nav:endless', '⭕  Endless Rings'],
    ['nav:hangar', '🛩  Hangar — aircraft, paint, upgrades'],
    ['nav:pilot', '🏅  Pilot Profile & Achievements'],
    ['nav:codex', '📖  Codex of the Archipelago'],
    ['nav:help', '🎮  How to Fly'],
    ['nav:settings', '⚙  Settings'],
  ];
  const mw = Math.min(430, W * 0.36);
  const mh = Math.min(47, (H * 0.52) / menu.length);
  const startY = H - 44 - menu.length * (mh + 7);
  menu.forEach(([id, label], i) => {
    button(ctx, buttons, G, id, W - mw - Math.max(40, W * 0.045), startY + i * (mh + 7), mw, mh, label,
      { size: 16.5, primary: i === 0 });
  });
  text(ctx, 'Arrows pitch & roll · W/S throttle · A/D rudder · F flaps · G gear · B drop · C camera · M mute',
    tx + 4, H - 30, 13.5, 'rgba(220,238,255,0.85)', 'left', 600);
}

// --------------------------------------------------------------- campaign
export function missionUnlocked(save, mission) {
  const idx = MISSIONS.indexOf(mission);
  if (idx === 0) return true;
  const prev = MISSIONS[idx - 1];
  return (save.starsByMission[prev.id] || 0) > 0 || (save.starsByMission[mission.id] || 0) > 0;
}

export function drawCampaign(ctx, W, H, G, buttons) {
  header(ctx, W, 'Campaign', 'Four chapters · sixteen missions · three stars each. Finish a mission to unlock the next.', G, buttons);
  const cols = 4, rows = 4;
  const gap = 16;
  const gridX = 30, gridY = 122;
  const cw = (W - 60 - gap * (cols - 1)) / cols;
  const ch = (H - gridY - 34 - gap * (rows - 1)) / rows;
  MISSIONS.forEach((mission, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const x = gridX + col * (cw + gap), y = gridY + row * (ch + gap);
    const unlocked = missionUnlocked(G.save, mission);
    const stars = G.save.starsByMission[mission.id] || 0;
    const hover = G.mouse.x >= x && G.mouse.x <= x + cw && G.mouse.y >= y && G.mouse.y <= y + ch;
    panel(ctx, x, y, cw, ch, unlocked ? (hover ? 0.82 : 0.68) : 0.5);
    if (hover && unlocked) {
      ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 10);
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2.2; ctx.stroke();
    }
    text(ctx, CHAPTERS[mission.chapter].name.split('—')[0].trim() + ' · ' + (i + 1), x + 16, y + 20, 11.5, CYAN, 'left', 800);
    text(ctx, unlocked ? mission.title : '🔒 Locked', x + 16, y + 46, Math.min(19, cw / 13), unlocked ? INK : DIM, 'left', 800);
    const aircraft = AIRCRAFT.find((a) => a.id === mission.aircraft);
    text(ctx, unlocked ? `${aircraft.name} · ${mission.time} · ${mission.weather}` : 'Finish the previous mission',
      x + 16, y + 72, 12.5, DIM, 'left', 500);
    text(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), x + 16, y + ch - 22, 19, stars ? AMBER : 'rgba(160,185,215,0.55)', 'left', 800);
    text(ctx, '◉ ' + mission.reward, x + cw - 16, y + ch - 22, 14, AMBER, 'right', 700);
    if (unlocked) buttons.push({ id: 'mission:' + mission.id, x, y, w: cw, h: ch });
  });
}

// --------------------------------------------------------------- briefing
export function drawBriefing(ctx, W, H, G, buttons) {
  const mission = MISSIONS.find((m) => m.id === G.selectedMission) || MISSIONS[0];
  header(ctx, W, mission.title, CHAPTERS[mission.chapter].name + ' · ' + CHAPTERS[mission.chapter].blurb, G, buttons, 'nav:campaign');
  const bx = 40, by = 126, bw = Math.min(760, W * 0.58);
  panel(ctx, bx, by, bw, H - by - 40, 0.72);
  let cy = by + 38;
  text(ctx, 'BRIEFING', bx + 28, cy, 13, CYAN, 'left', 800); cy += 30;
  cy = wrapText(ctx, mission.brief, bx + 28, cy, bw - 56, 26, 16.5, INK, 500);
  cy += 14;
  text(ctx, 'OBJECTIVES', bx + 28, cy, 13, CYAN, 'left', 800); cy += 28;
  mission.objectives.forEach((obj, i) => {
    text(ctx, `${i + 1}.  ${obj.label}`, bx + 28, cy, 14.5, DIM, 'left', 500);
    cy += 24;
  });
  cy += 8;
  text(ctx, `Reward ◉ ${mission.reward}    ·    Par time ${formatClock(mission.par)}    ·    ${mission.time} · ${mission.weather}`,
    bx + 28, cy, 15, AMBER, 'left', 700);

  const rx = bx + bw + 28, rw = W - rx - 40;
  panel(ctx, rx, by, rw, H - by - 40, 0.72);
  text(ctx, 'AIRCRAFT', rx + 24, by + 36, 13, CYAN, 'left', 800);
  let ay = by + 62;
  for (const aircraft of AIRCRAFT) {
    const owned = G.save.owned.includes(aircraft.id);
    const recommended = aircraft.id === mission.aircraft;
    button(ctx, buttons, G, 'brief-aircraft:' + aircraft.id, rx + 20, ay, rw - 40, 46,
      `${aircraft.name}${recommended ? '  ★ recommended' : ''}${owned ? '' : '  🔒 ◉' + aircraft.price}`,
      { size: 14.5, selected: G.selectedAircraft === aircraft.id, disabled: !owned });
    ay += 56;
  }
  text(ctx, 'Paint: ' + (PAINTS.find((p) => p.id === G.save.paint)?.name || ''), rx + 24, ay + 12, 13.5, DIM, 'left', 600);
  button(ctx, buttons, G, 'start-mission', rx + 20, H - 150, rw - 40, 62, '▶  START MISSION', { primary: true, size: 20 });
  text(ctx, 'Stars: finish · beat par · keep her unbent', rx + rw / 2, H - 66, 12.5, DIM, 'center', 500);
}

// ----------------------------------------------------------------- hangar
function statBar(ctx, x, y, w, label, frac, color) {
  text(ctx, label, x, y, 11, DIM, 'left', 700);
  ctx.beginPath(); ctx.roundRect(x + 58, y - 5, w - 58, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 58, y - 5, (w - 58) * clamp(frac, 0, 1), 10, 5);
  ctx.fillStyle = color; ctx.fill();
}

export function drawHangar(ctx, W, H, G, buttons) {
  header(ctx, W, 'Hangar', 'Buy aircraft with contract and campaign coins. Paint and upgrades apply to the whole fleet.', G, buttons);
  const gap = 14;
  const cw = (W - 60 - gap * 5) / 6;
  const cy0 = 124, ch = Math.min(430, H * 0.56);
  AIRCRAFT.forEach((aircraft, i) => {
    const x = 30 + i * (cw + gap);
    const owned = G.save.owned.includes(aircraft.id);
    const selected = G.selectedAircraft === aircraft.id;
    panel(ctx, x, cy0, cw, ch, selected ? 0.86 : 0.68);
    if (selected) {
      ctx.beginPath(); ctx.roundRect(x, cy0, cw, ch, 10);
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2.4; ctx.stroke();
    }
    // Silhouette glyph by role.
    text(ctx, aircraft.style.jet ? '🛩' : aircraft.style.rotor ? '🚁' : aircraft.floats ? '🛶' : '✈',
      x + cw / 2, cy0 + 42, 40, INK, 'center', 400);
    const nameParts = aircraft.name.split(' ');
    text(ctx, nameParts.slice(0, -1).join(' ') || aircraft.name, x + cw / 2, cy0 + 84, 16, INK, 'center', 800);
    text(ctx, nameParts[nameParts.length - 1], x + cw / 2, cy0 + 106, 16, INK, 'center', 800);
    text(ctx, aircraft.role, x + cw / 2, cy0 + 132, 11.5, CYAN, 'center', 700);
    let sy = cy0 + 162;
    statBar(ctx, x + 14, sy, cw - 28, 'SPEED', aircraft.maxSpeed / 150, AMBER); sy += 24;
    statBar(ctx, x + 14, sy, cw - 28, 'CLIMB', aircraft.climb / 23, GREEN); sy += 24;
    statBar(ctx, x + 14, sy, cw - 28, 'TURN', aircraft.turn / 1.3, CYAN); sy += 24;
    statBar(ctx, x + 14, sy, cw - 28, 'FUEL', aircraft.fuel / 200, '#b48cff'); sy += 24;
    statBar(ctx, x + 14, sy, cw - 28, 'HULL', aircraft.armour / 115, RED); sy += 34;
    wrapText(ctx, aircraft.desc, x + 14, sy, cw - 28, 17, 12, DIM, 500);
    if (owned) {
      button(ctx, buttons, G, 'select-aircraft:' + aircraft.id, x + 14, cy0 + ch - 58, cw - 28, 44,
        selected ? '✓ SELECTED' : 'Select', { size: 15, selected });
    } else {
      button(ctx, buttons, G, 'buy-aircraft:' + aircraft.id, x + 14, cy0 + ch - 58, cw - 28, 44,
        'Buy ◉ ' + aircraft.price, { size: 15, primary: G.save.coins >= aircraft.price, disabled: G.save.coins < aircraft.price });
    }
  });

  const by = cy0 + ch + 22;
  panel(ctx, 30, by, W * 0.44, H - by - 30, 0.7);
  text(ctx, 'PAINT SCHEME', 54, by + 28, 13, CYAN, 'left', 800);
  PAINTS.forEach((paint, i) => {
    const px = 54 + i * 86;
    ctx.beginPath(); ctx.roundRect(px, by + 48, 72, 40, 9);
    ctx.fillStyle = rgb(paint.body); ctx.fill();
    ctx.fillStyle = rgb(paint.trim); ctx.fillRect(px, by + 72, 72, 16);
    ctx.strokeStyle = G.save.paint === paint.id ? AMBER : 'rgba(160,200,240,0.45)';
    ctx.lineWidth = G.save.paint === paint.id ? 3 : 1.3;
    ctx.beginPath(); ctx.roundRect(px, by + 48, 72, 40, 9); ctx.stroke();
    buttons.push({ id: 'paint:' + paint.id, x: px, y: by + 48, w: 72, h: 40 });
    text(ctx, paint.name.split(' ')[0], px + 36, by + 104, 11, DIM, 'center', 600);
  });

  const ux = W * 0.44 + 56;
  panel(ctx, ux, by, W - ux - 30, H - by - 30, 0.7);
  text(ctx, 'FLEET UPGRADES', ux + 24, by + 28, 13, CYAN, 'left', 800);
  UPGRADES.forEach((upgrade, i) => {
    const level = G.save.upgrades[upgrade.id] || 0;
    const y = by + 58 + i * 52;
    text(ctx, upgrade.name, ux + 24, y, 15, INK, 'left', 700);
    text(ctx, '●'.repeat(level) + '○'.repeat(3 - level), ux + 250, y, 15, AMBER, 'left', 800);
    text(ctx, upgrade.desc, ux + 24, y + 21, 12, DIM, 'left', 500);
    if (level < 3) {
      const cost = upgrade.costs[level];
      button(ctx, buttons, G, 'upgrade:' + upgrade.id, W - 190, y - 16, 140, 40, '◉ ' + cost,
        { size: 14.5, primary: G.save.coins >= cost, disabled: G.save.coins < cost });
    } else {
      text(ctx, 'MAX', W - 120, y, 14, GREEN, 'center', 800);
    }
  });
}

// ------------------------------------------------------------- free flight
const TIMES = [['dawn', '🌄 Dawn'], ['day', '☀ Midday'], ['golden', '🌇 Golden hour'], ['dusk', '🌆 Dusk'], ['night', '🌙 Night'], ['storm', '⛈ Storm light']];
const WEATHER_OPTS = [['calm', 'Calm'], ['breezy', 'Sea breeze'], ['gusty', 'Gusty front'], ['storm', 'Storm']];
const STARTS = [['saffron', 'Saffron Field'], ['ternwick', 'Ternwick'], ['harbour', 'Harbour water'], ['volcano', 'Emberfall orbit']];

export function drawFreeFlight(ctx, W, H, G, buttons) {
  header(ctx, W, 'Free Flight', 'No objectives, no clock. The whole archipelago, your choice of light and weather.', G, buttons);
  const bx = Math.max(40, W * 0.16), bw = Math.min(880, W * 0.68);
  panel(ctx, bx, 130, bw, H - 210, 0.72);
  let cy = 172;
  const optionRow = (label, options, current, prefix) => {
    text(ctx, label, bx + 30, cy, 13, CYAN, 'left', 800); cy += 18;
    const ow = (bw - 60 - (options.length - 1) * 10) / options.length;
    options.forEach(([id, name], i) => {
      button(ctx, buttons, G, prefix + id, bx + 30 + i * (ow + 10), cy, ow, 46, name,
        { size: 14.5, selected: current === id });
    });
    cy += 78;
  };
  text(ctx, 'AIRCRAFT', bx + 30, cy, 13, CYAN, 'left', 800); cy += 18;
  const owned = AIRCRAFT.filter((a) => G.save.owned.includes(a.id));
  const ow = (bw - 60 - (owned.length - 1) * 10) / Math.max(1, owned.length);
  owned.forEach((aircraft, i) => {
    button(ctx, buttons, G, 'free-aircraft:' + aircraft.id, bx + 30 + i * (ow + 10), cy, ow, 46, aircraft.name,
      { size: 13.5, selected: G.selectedAircraft === aircraft.id });
  });
  cy += 78;
  optionRow('TIME OF DAY', TIMES, G.freeSetup.time, 'free-time:');
  optionRow('WEATHER', WEATHER_OPTS, G.freeSetup.weather, 'free-weather:');
  optionRow('START', STARTS, G.freeSetup.start, 'free-start:');
  button(ctx, buttons, G, 'start-free', bx + bw / 2 - 170, H - 158, 340, 60, '▶  FLY', { primary: true, size: 20 });
}

// --------------------------------------------------------------- contracts
export function drawContracts(ctx, W, H, G, buttons) {
  header(ctx, W, 'Contract Board', 'Odd jobs from every island. Pick one, fly it, get paid. New contracts whenever you refresh.', G, buttons);
  const cols = 3, gap = 16;
  const cw = (W - 60 - gap * (cols - 1)) / cols;
  const ch = (H - 230) / 2;
  G.contracts.forEach((contract, i) => {
    const x = 30 + (i % cols) * (cw + gap);
    const y = 126 + Math.floor(i / cols) * (ch + gap);
    panel(ctx, x, y, cw, ch, 0.72);
    text(ctx, contract.kind.toUpperCase(), x + 20, y + 28, 12, CYAN, 'left', 800);
    text(ctx, contract.title, x + 20, y + 58, 19, INK, 'left', 800);
    wrapText(ctx, contract.desc, x + 20, y + 92, cw - 40, 22, 14.5, DIM, 500);
    text(ctx, `${contract.time} · ${contract.weather}`, x + 20, y + ch - 76, 13, DIM, 'left', 600);
    text(ctx, '◉ ' + contract.reward, x + 20, y + ch - 40, 19, AMBER, 'left', 800);
    button(ctx, buttons, G, 'contract:' + i, x + cw - 170, y + ch - 62, 150, 46, 'Accept ▶', { primary: true, size: 15.5 });
  });
  button(ctx, buttons, G, 'refresh-contracts', W / 2 - 150, H - 72, 300, 48, '↻  New contracts', { size: 15.5 });
}

// ----------------------------------------------------- time trial / endless
export function drawModeInfo(ctx, W, H, G, buttons, mode) {
  const isTrial = mode === 'timetrial';
  header(ctx, W, isTrial ? 'Time Trial' : 'Endless Rings',
    isTrial ? 'Eight rings around Emberfall against your own ghost.' : 'Rings forever. How long can you keep the chain alive?',
    G, buttons);
  const bx = Math.max(40, W * 0.2), bw = Math.min(760, W * 0.6);
  panel(ctx, bx, 150, bw, 330, 0.74);
  const lines = isTrial ? [
    'Fly the eight-ring Emberfall course as fast as you can.',
    'Your best run is recorded and replayed as a translucent ghost.',
    G.save.bestTrial ? `Best time so far: ${formatClock(G.save.bestTrial)}` : 'No time set yet — the course is yours to claim.',
    'Aircraft: ' + (AIRCRAFT.find((a) => a.id === G.selectedAircraft)?.name || ''),
  ] : [
    'A new ring always waits ahead. Each one cleared adds time and points.',
    'Miss the clock and the run ends. Chain rings for combo bonuses.',
    G.save.bestEndless ? `Best chain so far: ${G.save.bestEndless} rings` : 'No chain yet — set the first record.',
    'Aircraft: ' + (AIRCRAFT.find((a) => a.id === G.selectedAircraft)?.name || ''),
  ];
  let cy = 204;
  for (const line of lines) { cy = wrapText(ctx, line, bx + 36, cy, bw - 72, 27, 16.5, INK, 500); cy += 12; }
  const owned = AIRCRAFT.filter((a) => G.save.owned.includes(a.id));
  const ow = (bw - 72 - (owned.length - 1) * 10) / Math.max(1, owned.length);
  owned.forEach((aircraft, i) => {
    button(ctx, buttons, G, 'free-aircraft:' + aircraft.id, bx + 36 + i * (ow + 10), 402, ow, 44, aircraft.name,
      { size: 13, selected: G.selectedAircraft === aircraft.id });
  });
  button(ctx, buttons, G, isTrial ? 'start-trial' : 'start-endless', bx + bw / 2 - 170, 516, 340, 62,
    isTrial ? '▶  START TIME TRIAL' : '▶  START ENDLESS', { primary: true, size: 19 });
}

// ------------------------------------------------------------------- codex
export function drawCodex(ctx, W, H, G, buttons) {
  header(ctx, W, 'Codex of the Archipelago', 'Notes from the hangar wall, the harbour bar and forty years of Ember pilots.', G, buttons);
  const lx = 40, lw = 300;
  CODEX.forEach((page, i) => {
    button(ctx, buttons, G, 'codex:' + i, lx, 140 + i * 62, lw, 52, page.title,
      { size: 15.5, selected: G.codexPage === i });
  });
  const page = CODEX[G.codexPage] || CODEX[0];
  panel(ctx, lx + lw + 30, 140, W - lx - lw - 70, H - 200, 0.74);
  text(ctx, page.title, lx + lw + 66, 184, 27, AMBER, 'left', 800);
  let cy = 232;
  for (const para of page.body) {
    cy = wrapText(ctx, para, lx + lw + 66, cy, W - lx - lw - 142, 28, 16.5, INK, 500);
    cy += 20;
  }
}

// ------------------------------------------------------------------- pilot
export function drawPilot(ctx, W, H, G, buttons) {
  header(ctx, W, 'Pilot Profile', pilotRank(G.save) + ' of Ember Air Rescue & Freight', G, buttons);
  const stats = G.save.stats;
  panel(ctx, 40, 130, 400, 300, 0.74);
  text(ctx, 'SERVICE RECORD', 66, 164, 13, CYAN, 'left', 800);
  const rows = [
    ['Missions completed', stats.missions || 0],
    ['Contracts completed', stats.contracts || 0],
    ['Rings flown through', stats.rings || 0],
    ['Survivors winched', stats.rescues || 0],
    ['Fires doused', stats.fires || 0],
    ['Water alightings', stats.waterLandings || 0],
    ['Greased landings', stats.greased || 0],
    ['Hours in the air', ((stats.airSeconds || 0) / 3600).toFixed(2)],
    ['Coins earned', stats.coinsEarned || 0],
  ];
  rows.forEach(([label, value], i) => {
    text(ctx, label, 66, 198 + i * 27, 15, DIM, 'left', 500);
    text(ctx, String(value), 414, 198 + i * 27, 15, INK, 'right', 800);
  });
  panel(ctx, 40, 452, 400, H - 492, 0.74);
  text(ctx, `★ ${totalStars(G.save)} / 48 campaign stars`, 66, 488, 17, AMBER, 'left', 800);
  text(ctx, `◉ ${G.save.coins} coins in the company tin`, 66, 520, 15, INK, 'left', 600);
  text(ctx, `${G.save.owned.length} of 6 aircraft in the hangar`, 66, 548, 15, INK, 'left', 600);

  const ax = 472;
  panel(ctx, ax, 130, W - ax - 40, H - 170, 0.74);
  text(ctx, 'ACHIEVEMENTS', ax + 28, 164, 13, CYAN, 'left', 800);
  const cols = 2;
  const cw = (W - ax - 96) / cols;
  ACHIEVEMENTS.forEach((ach, i) => {
    const x = ax + 28 + (i % cols) * cw;
    const y = 196 + Math.floor(i / cols) * 66;
    const got = G.save.achievements.includes(ach.id);
    text(ctx, got ? '🏅' : '○', x, y, 20, got ? AMBER : DIM, 'left', 700);
    text(ctx, ach.name, x + 38, y - 10, 15.5, got ? INK : DIM, 'left', 800);
    text(ctx, ach.desc, x + 38, y + 13, 12.5, DIM, 'left', 500);
  });
}

// ---------------------------------------------------------------- settings
export function drawSettings(ctx, W, H, G, buttons) {
  header(ctx, W, 'Settings', 'Tuned for desktop Chrome. Progress saves automatically in this browser.', G, buttons);
  const bx = Math.max(40, W * 0.22), bw = Math.min(720, W * 0.56);
  panel(ctx, bx, 140, bw, 470, 0.76);
  const s = G.save.settings;
  let cy = 196;
  const row = (label, valueLabel, id) => {
    text(ctx, label, bx + 36, cy, 16.5, INK, 'left', 600);
    button(ctx, buttons, G, id, bx + bw - 236, cy - 23, 200, 46, valueLabel, { size: 15 });
    cy += 70;
  };
  row('Graphics quality', s.quality[0].toUpperCase() + s.quality.slice(1), 'setting:quality');
  row('Invert pitch (pull = climb)', s.invertY ? 'On' : 'Off', 'setting:invertY');
  row('Default camera', s.camera === 'cockpit' ? 'Cockpit' : s.camera === 'tower' ? 'Tower' : 'Chase', 'setting:camera');
  row('Sound', s.muted ? 'Muted' : 'On', 'setting:muted');
  text(ctx, 'Volume', bx + 36, cy, 16.5, INK, 'left', 600);
  button(ctx, buttons, G, 'setting:vol-down', bx + bw - 236, cy - 23, 58, 46, '−', { size: 20 });
  text(ctx, Math.round(s.volume * 100) + '%', bx + bw - 136, cy, 16, AMBER, 'center', 800);
  button(ctx, buttons, G, 'setting:vol-up', bx + bw - 94, cy - 23, 58, 46, '+', { size: 20 });
  cy += 86;
  button(ctx, buttons, G, 'setting:reset', bx + 36, cy, 300, 48,
    G.confirmReset ? '⚠ Click again to erase everything' : 'Erase all progress', { size: 14.5 });
}

// -------------------------------------------------------------------- help
export function drawHelp(ctx, W, H, G, buttons) {
  header(ctx, W, 'How to Fly', 'Keyboard and mouse. Everything also works from the pause menu (Esc).', G, buttons);
  const bx = 40, bw = (W - 110) / 2;
  panel(ctx, bx, 130, bw, H - 170, 0.76);
  text(ctx, 'CONTROLS', bx + 28, 164, 13, CYAN, 'left', 800);
  const controls = [
    ['W / S or Shift / Ctrl', 'Throttle up / down'],
    ['↑ / ↓', 'Pitch (nose up / down; stick-style inversion in Settings)'],
    ['← / →', 'Roll — bank to turn'],
    ['A / D', 'Rudder — yaw, ground steering'],
    ['Space', 'Wheel brake'],
    ['F', 'Flaps: up → take-off → full'],
    ['G', 'Landing gear (retractable types)'],
    ['B', 'Drop cargo / water load'],
    ['C', 'Camera: chase → cockpit → tower'],
    ['Mouse drag', 'Look around (chase view)'],
    ['P or Esc', 'Pause'],
    ['M', 'Mute'],
    ['R', 'Restart after a crash'],
  ];
  controls.forEach(([key, desc], i) => {
    const y = 200 + i * 36;
    panel(ctx, bx + 28, y - 15, 218, 30, 0.5);
    text(ctx, key, bx + 137, y + 1, 13.5, AMBER, 'center', 800);
    text(ctx, desc, bx + 264, y + 1, 15, INK, 'left', 500);
  });
  const rx = bx + bw + 30;
  panel(ctx, rx, 130, bw, H - 170, 0.76);
  text(ctx, 'PILOT NOTES', rx + 28, 164, 13, CYAN, 'left', 800);
  const notes = [
    'Take off: full throttle, let speed build past the red band, then gentle back-pressure. Raise gear and flaps once climbing.',
    'Land: flaps full, gear down, aim for the threshold. PAPI lights beside the runway: two white + two red = on the glidepath. Sink rate decides your grade — under 130 fpm is “greased”.',
    'Stall: too slow and the horn sounds, the nose drops. Lower the nose, add power, let speed return.',
    'Water: only floatplanes and the tanker may alight on the sea. Come in flat and slow, then taxi with rudder.',
    'Rescue: the Kestrel hangs almost still. Slow below 30 kt, stay low over the raft, hold position until the winch ring fills.',
    'Firefighting: skim the sea under 40 m to scoop, then press B over the flames. A full tank makes the tanker heavy — climb early.',
    'Stars: one for finishing, one for beating par, one for bringing her home unbent.',
  ];
  let cy = 202;
  for (const note of notes) {
    cy = wrapText(ctx, '•  ' + note, rx + 28, cy, bw - 56, 24, 14.5, DIM, 500);
    cy += 14;
  }
}

// ------------------------------------------------------- pause / end screens
export function drawPause(ctx, W, H, G, buttons) {
  ctx.fillStyle = 'rgba(5,12,22,0.55)';
  ctx.fillRect(0, 0, W, H);
  const bw = 430, bx = W / 2 - bw / 2, by = H / 2 - 250;
  panel(ctx, bx, by, bw, 500, 0.88);
  text(ctx, 'Paused', W / 2, by + 56, 34, AMBER, 'center', 900);
  text(ctx, G.missionTitle || 'Free flight', W / 2, by + 96, 15, DIM, 'center', 600);
  const items = [
    ['resume', '▶  Resume'],
    ['restart', '↻  Restart'],
    ['nav:help', '🎮  How to Fly'],
    ['quit-title', '⌂  Quit to Title'],
  ];
  items.forEach(([id, label], i) => {
    button(ctx, buttons, G, id, bx + 55, by + 140 + i * 68, bw - 110, 54, label, { size: 17, primary: i === 0 });
  });
  text(ctx, 'Arrows pitch & roll · W/S throttle · C camera · B drop', W / 2, by + 452, 12.5, DIM, 'center', 500);
}

export function drawVictory(ctx, W, H, G, buttons) {
  const result = G.result || {};
  ctx.fillStyle = 'rgba(5,12,22,0.42)';
  ctx.fillRect(0, 0, W, H);
  const bw = 620, bx = Math.min(W - bw - 36, W / 2 - bw / 2 + 170), by = Math.max(36, H / 2 - 320);
  const cx = bx + bw / 2;
  panel(ctx, bx, by, bw, 640, 0.9);
  text(ctx, 'MISSION COMPLETE', cx, by + 54, 17, CYAN, 'center', 800);
  text(ctx, result.title || '', cx, by + 96, 34, '#ffffff', 'center', 900);
  // Stars pop in one by one.
  for (let i = 0; i < 3; i++) {
    const earned = i < (result.stars || 0);
    const pop = clamp((G.time - (result.at || 0) - i * 0.45) * 3, 0, 1);
    const size = 64 * (earned ? 0.4 + pop * 0.6 : 1);
    text(ctx, earned ? '★' : '☆', cx + (i - 1) * 104, by + 176, size,
      earned ? AMBER : 'rgba(160,185,215,0.5)', 'center', 900);
  }
  let cy = by + 238;
  if (result.debrief) cy = wrapText(ctx, result.debrief, bx + 56, cy, bw - 112, 25, 15.5, DIM, 500) + 12;
  const rows = [
    ['Time', formatClock(result.time || 0) + (result.par ? '  (par ' + formatClock(result.par) + ')' : '')],
    ['Coins earned', '◉ ' + (result.coins || 0)],
    ['Landing', result.landing || '—'],
    ['Hull remaining', Math.round(result.hull || 0) + '%'],
  ];
  if (result.score !== undefined && result.score !== null) rows.splice(1, 0, ['Score', String(result.score)]);
  for (const [label, value] of rows) {
    text(ctx, label, bx + 90, cy, 15.5, DIM, 'left', 500);
    text(ctx, value, bx + bw - 90, cy, 15.5, INK, 'right', 800);
    cy += 30;
  }
  if (result.newAchievements && result.newAchievements.length) {
    cy += 6;
    for (const name of result.newAchievements) {
      text(ctx, '🏅 Achievement: ' + name, cx, cy, 15, AMBER, 'center', 800);
      cy += 28;
    }
  }
  const btnY = by + 640 - 148;
  if (result.nextMission) {
    button(ctx, buttons, G, 'next-mission', bx + 56, btnY, bw - 112, 56, '▶  Next Mission', { primary: true, size: 18 });
  }
  button(ctx, buttons, G, 'replay', bx + 56, btnY + 68, (bw - 128) / 2, 50, '↻  Replay', { size: 15.5 });
  button(ctx, buttons, G, result.isContract ? 'nav:contracts' : 'nav:campaign',
    bx + 72 + (bw - 128) / 2, btnY + 68, (bw - 128) / 2, 50,
    result.isContract ? '📋  Contracts' : '🗺  Campaign', { size: 15.5 });
}

export function drawGameOver(ctx, W, H, G, buttons) {
  ctx.fillStyle = 'rgba(20,6,6,0.5)';
  ctx.fillRect(0, 0, W, H);
  const bw = 580, bx = W / 2 - bw / 2, by = H / 2 - 250;
  panel(ctx, bx, by, bw, 500, 0.9);
  text(ctx, '💥', W / 2, by + 76, 54, INK, 'center', 400);
  text(ctx, 'Aeroplane Down', W / 2, by + 142, 36, RED, 'center', 900);
  text(ctx, G.crashReason || 'The archipelago wins this round.', W / 2, by + 186, 16.5, DIM, 'center', 600);
  wrapText(ctx, 'The crew is pulled from the wreckage, bruised and already arguing about whose fault it was. The company kettle, as ever, is on.',
    bx + 60, by + 232, bw - 120, 25, 15, DIM, 500);
  button(ctx, buttons, G, 'restart', bx + 70, by + 336, bw - 140, 58, '↻  Try Again (R)', { primary: true, size: 18 });
  button(ctx, buttons, G, 'nav:campaign', bx + 70, by + 408, (bw - 156) / 2, 50, '🗺  Campaign', { size: 15 });
  button(ctx, buttons, G, 'quit-title', bx + 86 + (bw - 156) / 2, by + 408, (bw - 156) / 2, 50, '⌂  Title', { size: 15 });
}
