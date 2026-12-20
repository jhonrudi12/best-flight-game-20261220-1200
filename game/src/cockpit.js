// cockpit.js — everything between the pilot and the sky: the lit
// instrument panel (six-pack gauges, engine cluster, warning lamps,
// moving yoke and throttle quadrant, GPS moving map) and the head-up
// display shared by chase and cockpit views (compass tape, speed and
// altitude tapes, objective banner, radio feed, minimap, target marker).

import { clamp, lerp, rgb, wrapDegrees, pad3, formatClock, DEG, TAU } from './util.js';
import { ISLANDS, RUNWAYS, PLACES } from './world.js';

const INK = '#eef6ff';
const DIM = 'rgba(190,214,238,0.82)';
const AMBER = '#ffc45e';
const GREEN = '#5ee8a8';
const RED = '#ff6a5e';
const CYAN = '#63e6d8';

export function panel(ctx, x, y, w, h, alpha = 0.58) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = `rgba(8,18,30,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,240,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size = 14, color = INK, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// ------------------------------------------------------------- HUD pieces
function compassTape(ctx, W, heading) {
  const w = Math.min(460, W * 0.42), x = W / 2 - w / 2, y = 14;
  panel(ctx, x, y, w, 40, 0.5);
  const pxPerDeg = w / 90;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, 34, 8); ctx.clip();
  for (let d = -50; d <= 50; d += 5) {
    const deg = wrapDegrees(Math.round((heading + d) / 5) * 5);
    const offset = ((deg - heading + 540) % 360) - 180;
    const tx = W / 2 + offset * pxPerDeg;
    if (tx < x + 8 || tx > x + w - 8) continue;
    const major = deg % 30 === 0;
    ctx.fillStyle = major ? INK : DIM;
    ctx.fillRect(tx - 0.75, y + (major ? 22 : 27), 1.5, major ? 11 : 6);
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
      text(ctx, label, tx, y + 13, 13, deg % 90 === 0 ? AMBER : INK, 'center', 700);
    }
  }
  ctx.restore();
  // Lubber line + digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, y + 40); ctx.lineTo(W / 2 + 7, y + 40); ctx.lineTo(W / 2, y + 50);
  ctx.closePath(); ctx.fill();
  panel(ctx, W / 2 - 34, y + 52, 68, 26, 0.62);
  text(ctx, pad3(heading) + '°', W / 2, y + 66, 16, AMBER, 'center', 800);
}

function tape(ctx, x, y, h, value, step, format, label, color = INK, warnBelow = null) {
  panel(ctx, x, y, 76, h, 0.5);
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, 70, h - 6, 8); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const ty = y + h / 2 - (v - value) * pxPerUnit;
    if (ty < y + 8 || ty > y + h - 8) continue;
    ctx.fillStyle = warnBelow !== null && v < warnBelow ? RED : DIM;
    ctx.fillRect(x + 8, ty - 0.75, 12, 1.5);
    text(ctx, format(v), x + 66, ty, 12.5, warnBelow !== null && v < warnBelow ? RED : INK, 'right', 600);
  }
  ctx.restore();
  // Current value box.
  ctx.beginPath(); ctx.roundRect(x - 4, y + h / 2 - 15, 84, 30, 7);
  ctx.fillStyle = 'rgba(10,26,42,0.92)'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, format(Math.round(value)), x + 38, y + h / 2 + 1, 19, color, 'center', 800);
  text(ctx, label, x + 38, y - 13, 11, DIM, 'center', 700);
}

export function drawMinimap(ctx, cx, cy, r, plane, objective, time) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.fillStyle = 'rgba(10,52,84,0.88)';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = r / 6800;
  const toMap = (x, z) => [cx + x * scale, cy + z * scale];
  for (const isl of ISLANDS) {
    const [ix, iy] = toMap(isl.x, isl.z);
    ctx.beginPath();
    ctx.ellipse(ix, iy, isl.r * scale * 0.74, isl.r * scale * 0.68, 0, 0, TAU);
    ctx.fillStyle = isl.volcano ? '#8a6a58' : '#3f9e63';
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,230,190,0.75)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  for (const rw of RUNWAYS) {
    const [rx, ry] = toMap(rw.x, rw.z);
    ctx.fillStyle = '#eef6ff';
    ctx.fillRect(rx - 2.4, ry - 2.4, 4.8, 4.8);
  }
  const [hx, hy] = toMap(PLACES.portSaffron.x, PLACES.portSaffron.z);
  text(ctx, 'Saffron', hx + 5, hy - 6, 9.5, 'rgba(230,244,255,0.9)', 'left', 600);
  if (objective && objective.x !== undefined) {
    const [ox, oy] = toMap(objective.x, objective.z);
    const pulse = 5 + Math.sin(time * 5) * 2;
    ctx.beginPath(); ctx.arc(ox, oy, pulse + 4, 0, TAU);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(ox, oy, 3, 0, TAU);
    ctx.fillStyle = AMBER; ctx.fill();
    // Course line from plane to objective.
    const [px, py] = toMap(plane.x, plane.z);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255,196,94,0.65)';
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(ox, oy); ctx.stroke();
    ctx.setLineDash([]);
  }
  // Player arrow.
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading * DEG);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.strokeStyle = '#123'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = 'rgba(140,200,240,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'N', cx, cy - r - 11, 12, AMBER, 'center', 800);
}

export function drawHud(ctx, W, H, state, renderer) {
  const plane = state.plane;
  compassTape(ctx, W, plane.headingDeg);

  // Objective banner, top-left.
  const obj = state.objective;
  panel(ctx, 16, 14, Math.min(430, W * 0.4), obj ? 76 : 52, 0.58);
  text(ctx, state.missionTitle || 'Free flight', 30, 34, 15, AMBER, 'left', 800);
  if (obj) {
    text(ctx, obj.label, 30, 57, 13.5, INK, 'left', 600);
    const bits = [];
    if (state.objectiveDist !== null && state.objectiveDist !== undefined) {
      bits.push(state.objectiveDist >= 1000
        ? (state.objectiveDist / 1000).toFixed(1) + ' km'
        : Math.round(state.objectiveDist) + ' m');
    }
    if (state.objectiveCount) bits.push(state.objectiveCount);
    if (state.timer !== null && state.timer !== undefined) bits.push('⏱ ' + formatClock(state.timer));
    if (state.score !== null && state.score !== undefined) bits.push('Score ' + state.score);
    text(ctx, bits.join('   ·   '), 30, 79, 12.5, CYAN, 'left', 700);
  } else if (state.timer !== null && state.timer !== undefined) {
    text(ctx, '⏱ ' + formatClock(state.timer) + (state.score != null ? '   ·   Score ' + state.score : ''), 30, 57, 13, CYAN, 'left', 700);
  }

  // Minimap top-right + coins/stars.
  const mapR = Math.min(86, W * 0.075);
  drawMinimap(ctx, W - mapR - 22, mapR + 30, mapR, plane, obj, state.time);
  panel(ctx, W - 352, mapR * 2 + 48, 162, 34, 0.55);
  text(ctx, `◉ ${state.coins}    ★ ${state.stars}`, W - 271, mapR * 2 + 66, 15, AMBER, 'center', 800);

  // Speed + altitude tapes (chase/tower only — the cockpit panel has
  // real gauges for these, and duplicating them just clutters the glass).
  const tapeH = Math.min(300, H * 0.44);
  const tapeY = H / 2 - tapeH / 2;
  if (state.cameraMode !== 'cockpit') {
    tape(ctx, 22, tapeY, tapeH, plane.airspeedKt, 20, (v) => String(v), 'KNOTS',
      plane.stalled ? RED : INK, plane.aircraft.stall * 1.94);
    tape(ctx, W - 98, tapeY, tapeH, Math.max(0, plane.y * 3.28084), 500,
      (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v), 'ALT FT');

    // Vertical speed + AGL readout under altitude tape.
    const vs = Math.round(plane.verticalFpm / 50) * 50;
    panel(ctx, W - 112, tapeY + tapeH + 14, 104, 52, 0.55);
    text(ctx, (vs > 0 ? '▲ ' : vs < 0 ? '▼ ' : '■ ') + Math.abs(vs) + ' fpm', W - 60, tapeY + tapeH + 30, 13,
      Math.abs(vs) > 900 ? RED : INK, 'center', 700);
    text(ctx, 'AGL ' + Math.round(plane.altitudeAgl * 3.28084) + ' ft', W - 60, tapeY + tapeH + 51, 11.5, DIM, 'center', 600);
  }

  // Engine / fuel / hull cluster bottom-right (chase view).
  if (state.cameraMode !== 'cockpit') {
    const bx = W - 216, by = H - 118;
    panel(ctx, bx, by, 200, 102, 0.55);
    const bar = (label, frac, color, y, valueText) => {
      text(ctx, label, bx + 14, y, 11, DIM, 'left', 700);
      ctx.beginPath(); ctx.roundRect(bx + 62, y - 6, 86, 11, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
      ctx.beginPath(); ctx.roundRect(bx + 62, y - 6, 86 * clamp(frac, 0, 1), 11, 5);
      ctx.fillStyle = color; ctx.fill();
      text(ctx, valueText, bx + 186, y, 11.5, INK, 'right', 700);
    };
    bar('THR', plane.throttle, AMBER, by + 20, Math.round(plane.throttle * 100) + '%');
    bar('FUEL', plane.fuel / plane.maxFuel, plane.fuel / plane.maxFuel < 0.18 ? RED : GREEN, by + 44,
      Math.round(plane.fuel / plane.maxFuel * 100) + '%');
    bar('HULL', plane.hull / plane.maxHull, plane.hull / plane.maxHull < 0.35 ? RED : CYAN, by + 68,
      Math.round(plane.hull / plane.maxHull * 100) + '%');
    const extras = [];
    if (plane.aircraft.id === 'tanker') extras.push('💧 ' + Math.round(plane.waterLoad * 100) + '%');
    if (plane.cargo > 0) extras.push('📦 ×' + plane.cargo);
    extras.push('FLAP ' + ['UP', 'T/O', 'FULL'][plane.flaps]);
    if (plane.aircraft.retractGear) extras.push('GEAR ' + (plane.gearDown ? 'DOWN' : 'UP'));
    text(ctx, extras.join('   '), bx + 100, by + 90, 11.5, DIM, 'center', 700);
  }

  // Radio feed bottom-left.
  if (state.radio && state.radio.length) {
    const lines = state.radio.slice(-3);
    panel(ctx, 16, H - 30 - lines.length * 21, Math.min(520, W * 0.46), 18 + lines.length * 21, 0.46);
    lines.forEach((line, i) => {
      const age = state.time - line.at;
      ctx.globalAlpha = clamp(1.15 - age / 14, 0.25, 1);
      text(ctx, '📻 ' + line.text, 28, H - 30 - (lines.length - 1 - i) * 21, 12.5, 'rgba(205,232,255,0.95)', 'left', 500);
      ctx.globalAlpha = 1;
    });
  }

  // Centre warnings.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL', RED]);
  if (plane.fuel / plane.maxFuel < 0.12 && !plane.onGround) warnings.push(['LOW FUEL', AMBER]);
  if (plane.aircraft.retractGear && !plane.gearDown && plane.altitudeAgl < 90 && !plane.onGround) warnings.push(['GEAR UP', RED]);
  if (state.holdProgress !== null && state.holdProgress !== undefined) {
    warnings.push([state.holdLabel + ' ' + Math.round(state.holdProgress * 100) + '%', CYAN]);
  }
  warnings.forEach(([label, color], i) => {
    const blink = label === 'STALL' ? (Math.sin(state.time * 10) > -0.2 ? 1 : 0.25) : 1;
    ctx.globalAlpha = blink;
    panel(ctx, W / 2 - 110, H * 0.3 + i * 44, 220, 36, 0.66);
    text(ctx, label, W / 2, H * 0.3 + i * 44 + 19, 19, color, 'center', 800);
    ctx.globalAlpha = 1;
  });

  // Hold-progress ring (rescue / formation).
  if (state.holdProgress !== null && state.holdProgress !== undefined) {
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 44, -Math.PI / 2, -Math.PI / 2 + state.holdProgress * TAU);
    ctx.strokeStyle = CYAN; ctx.lineWidth = 6; ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 44, 0, TAU);
    ctx.strokeStyle = 'rgba(120,200,230,0.3)'; ctx.lineWidth = 2; ctx.stroke();
  }

  // Target marker projected into the world, with edge arrow if off-screen.
  if (obj && obj.x !== undefined && renderer) {
    const targetY = obj.y ?? Math.max(24, plane.y);
    const s = renderer.project({ x: obj.x, y: targetY, z: obj.z });
    const distText = state.objectiveDist != null
      ? (state.objectiveDist >= 1000 ? (state.objectiveDist / 1000).toFixed(1) + ' km' : Math.round(state.objectiveDist) + ' m')
      : '';
    if (s && s.x > 30 && s.x < W - 30 && s.y > 30 && s.y < H - 30) {
      const pulse = 13 + Math.sin(state.time * 4) * 2.5;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2.6;
      ctx.strokeRect(-pulse, -pulse, pulse * 2, pulse * 2);
      ctx.restore();
      text(ctx, distText, s.x, s.y + pulse + 16, 13, AMBER, 'center', 800);
    } else {
      // Bearing arrow around the screen centre.
      const rel = (state.objectiveBearing - plane.headingDeg) * DEG;
      const ax = W / 2 + Math.sin(rel) * Math.min(W, H) * 0.34;
      const ay = H / 2 - Math.cos(rel) * Math.min(W, H) * 0.3;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(rel);
      ctx.beginPath();
      ctx.moveTo(0, -17); ctx.lineTo(11, 12); ctx.lineTo(0, 5); ctx.lineTo(-11, 12);
      ctx.closePath();
      ctx.fillStyle = AMBER; ctx.fill();
      ctx.restore();
      text(ctx, distText, ax, ay + 30, 13, AMBER, 'center', 800);
    }
  }

  // Transient centre message (objective complete, landing grade...).
  if (state.banner && state.time - state.banner.at < 3.4) {
    const age = state.time - state.banner.at;
    ctx.globalAlpha = clamp(Math.min(age * 4, (3.4 - age) * 2), 0, 1);
    panel(ctx, W / 2 - 300, H * 0.16, 600, 54, 0.68);
    text(ctx, state.banner.text, W / 2, H * 0.16 + 28, 21, state.banner.color || GREEN, 'center', 800);
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------ cockpit
function gaugeFace(ctx, cx, cy, r, label) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = '#10161f'; ctx.fill();
  ctx.strokeStyle = 'rgba(190,220,250,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.92, 0, TAU);
  ctx.strokeStyle = 'rgba(255,196,94,0.16)'; ctx.lineWidth = r * 0.1; ctx.stroke();
  text(ctx, label, cx, cy + r * 0.58, Math.max(9, r * 0.2), DIM, 'center', 700);
}
function needle(ctx, cx, cy, r, angle, color = '#ffd98a', width = 3) {
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.8, cy + Math.sin(angle) * r * 0.8);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.1, 0, TAU);
  ctx.fillStyle = '#dfe9f4'; ctx.fill();
}
function dialTicks(ctx, cx, cy, r, count, startAngle, sweep, labels = null) {
  for (let i = 0; i <= count; i++) {
    const a = startAngle + (i / count) * sweep;
    const major = i % 2 === 0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * (major ? 0.76 : 0.83), cy + Math.sin(a) * r * (major ? 0.76 : 0.83));
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
    ctx.strokeStyle = major ? INK : DIM; ctx.lineWidth = major ? 2 : 1.2; ctx.stroke();
    if (labels && labels[i] !== undefined && labels[i] !== '') {
      text(ctx, labels[i], cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, Math.max(9, r * 0.24), INK, 'center', 700);
    }
  }
}

export function drawCockpit(ctx, W, H, state) {
  const plane = state.plane;
  const dashTop = H * 0.635;
  // Windscreen pillars and glareshield.
  ctx.fillStyle = '#141a24';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(W * 0.055, 0); ctx.lineTo(W * 0.13, dashTop); ctx.lineTo(0, dashTop + H * 0.1);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W * 0.945, 0); ctx.lineTo(W * 0.87, dashTop); ctx.lineTo(W, dashTop + H * 0.1);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W * 0.47, 0); ctx.lineTo(W * 0.53, 0); ctx.lineTo(W * 0.535, dashTop * 0.52); ctx.lineTo(W * 0.465, dashTop * 0.52);
  ctx.closePath(); ctx.fill();
  // (Heading is on the HUD compass tape and the heading gyro below.)

  // Dashboard body with a lit top edge.
  const dashGrad = ctx.createLinearGradient(0, dashTop, 0, H);
  dashGrad.addColorStop(0, '#232c3a');
  dashGrad.addColorStop(0.12, '#1a222f');
  dashGrad.addColorStop(1, '#0d1219');
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, dashTop + H * 0.07);
  ctx.quadraticCurveTo(W * 0.5, dashTop - H * 0.045, W, dashTop + H * 0.07);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = dashGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,94,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, dashTop + H * 0.07);
  ctx.quadraticCurveTo(W * 0.5, dashTop - H * 0.045, W, dashTop + H * 0.07);
  ctx.stroke();

  const r = Math.min(H * 0.066, W * 0.046);
  const gy1 = dashTop + H * 0.098;
  const gy2 = gy1 + r * 2 + 13;
  const gx = (i) => W * 0.5 + (i - 1) * (r * 2 + 26);

  // --- Airspeed indicator
  gaugeFace(ctx, gx(0), gy1, r, 'KNOTS');
  dialTicks(ctx, gx(0), gy1, r, 12, Math.PI * 0.75, Math.PI * 1.5,
    ['0', '', '40', '', '80', '', '120', '', '160', '', '200', '', '240']);
  // Green arc + stall band.
  ctx.beginPath(); ctx.arc(gx(0), gy1, r * 0.86, Math.PI * 0.75 + (plane.aircraft.stall * 1.94 / 240) * Math.PI * 1.5, Math.PI * 0.75 + Math.PI * 1.05);
  ctx.strokeStyle = GREEN; ctx.lineWidth = 4; ctx.stroke();
  ctx.beginPath(); ctx.arc(gx(0), gy1, r * 0.86, Math.PI * 0.75, Math.PI * 0.75 + (plane.aircraft.stall * 1.94 / 240) * Math.PI * 1.5);
  ctx.strokeStyle = RED; ctx.lineWidth = 4; ctx.stroke();
  needle(ctx, gx(0), gy1, r, Math.PI * 0.75 + clamp(plane.airspeedKt / 240, 0, 1) * Math.PI * 1.5);

  // --- Attitude indicator (the star of the panel)
  const ax = gx(1), ay = gy1;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, TAU); ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch / DEG, -30, 30) * (r / 26);
  ctx.fillStyle = '#2e7fc4';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5c33';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.6, pitchPx - 1.4, r * 3.2, 2.8);
  for (const p of [-20, -10, 10, 20]) {
    const y = pitchPx - p * (r / 26);
    ctx.fillRect(-r * 0.34, y - 1, r * 0.68, 2);
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, TAU);
  ctx.strokeStyle = 'rgba(190,220,250,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  // Fixed aircraft symbol + roll pointer.
  ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax - r * 0.62, ay); ctx.lineTo(ax - r * 0.2, ay); ctx.lineTo(ax - r * 0.2, ay + r * 0.14);
  ctx.moveTo(ax + r * 0.62, ay); ctx.lineTo(ax + r * 0.2, ay); ctx.lineTo(ax + r * 0.2, ay + r * 0.14);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(ax, ay, 3.4, 0, TAU); ctx.fillStyle = AMBER; ctx.fill();
  const rollPtr = -Math.PI / 2 + clamp(plane.roll, -1.1, 1.1);
  ctx.beginPath();
  ctx.moveTo(ax + Math.cos(rollPtr) * r * 0.98, ay + Math.sin(rollPtr) * r * 0.98);
  ctx.lineTo(ax + Math.cos(rollPtr - 0.1) * r * 0.8, ay + Math.sin(rollPtr - 0.1) * r * 0.8);
  ctx.lineTo(ax + Math.cos(rollPtr + 0.1) * r * 0.8, ay + Math.sin(rollPtr + 0.1) * r * 0.8);
  ctx.closePath(); ctx.fillStyle = '#ffffff'; ctx.fill();

  // --- Altimeter
  gaugeFace(ctx, gx(2), gy1, r, 'ALT ×100 FT');
  dialTicks(ctx, gx(2), gy1, r, 10, -Math.PI / 2, TAU, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '']);
  const altFt = Math.max(0, plane.y * 3.28084);
  needle(ctx, gx(2), gy1, r, -Math.PI / 2 + ((altFt % 1000) / 1000) * TAU);
  needle(ctx, gx(2), gy1, r * 0.62, -Math.PI / 2 + ((altFt % 10000) / 10000) * TAU, INK, 4.4);
  panel(ctx, gx(2) - 30, gy1 + r * 0.3, 60, 19, 0.8);
  text(ctx, String(Math.round(altFt)), gx(2), gy1 + r * 0.3 + 10, 12, CYAN, 'center', 800);

  // --- Turn coordinator
  gaugeFace(ctx, gx(0), gy2, r, 'TURN');
  ctx.save();
  ctx.translate(gx(0), gy2);
  ctx.rotate(clamp(plane.roll, -0.7, 0.7) * 0.85);
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.66, r * 0.16); ctx.lineTo(0, -r * 0.1); ctx.lineTo(r * 0.66, r * 0.16);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(gx(0), gy2 + r * 0.52, r * 0.11, 0, TAU);
  ctx.fillStyle = '#dfe9f4'; ctx.fill();

  // --- Heading gyro
  gaugeFace(ctx, gx(1), gy2, r, 'HEADING');
  for (let d = 0; d < 360; d += 30) {
    const a = -Math.PI / 2 + (d - plane.headingDeg) * DEG;
    const label = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10);
    text(ctx, label, gx(1) + Math.cos(a) * r * 0.66, gy2 + Math.sin(a) * r * 0.66, Math.max(10, r * 0.26),
      d % 90 === 0 ? AMBER : INK, 'center', 800);
    ctx.beginPath();
    ctx.moveTo(gx(1) + Math.cos(a) * r * 0.84, gy2 + Math.sin(a) * r * 0.84);
    ctx.lineTo(gx(1) + Math.cos(a) * r * 0.92, gy2 + Math.sin(a) * r * 0.92);
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(gx(1) - 6, gy2 - r * 0.98); ctx.lineTo(gx(1) + 6, gy2 - r * 0.98); ctx.lineTo(gx(1), gy2 - r * 0.8);
  ctx.closePath(); ctx.fill();
  // Objective bug on the gyro.
  if (state.objectiveBearing !== null && state.objectiveBearing !== undefined) {
    const a = -Math.PI / 2 + (state.objectiveBearing - plane.headingDeg) * DEG;
    ctx.beginPath(); ctx.arc(gx(1) + Math.cos(a) * r * 0.88, gy2 + Math.sin(a) * r * 0.88, 4.4, 0, TAU);
    ctx.fillStyle = GREEN; ctx.fill();
  }

  // --- Vertical speed
  gaugeFace(ctx, gx(2), gy2, r, 'VERT SPEED');
  dialTicks(ctx, gx(2), gy2, r, 8, Math.PI * 0.72, Math.PI * 1.56, ['-2', '', '-1', '', '0', '', '1', '', '2']);
  needle(ctx, gx(2), gy2, r, Math.PI * 1.5 + clamp(plane.verticalFpm / 2000, -1, 1) * Math.PI * 0.78);

  // --- Engine cluster (left of six-pack)
  const ex = gx(0) - r - 214;
  const ey = gy1 - r - 4;
  const panelH = (gy2 + r + 8) - ey;
  panel(ctx, ex, ey, 196, panelH, 0.72);
  text(ctx, plane.aircraft.style.jet ? 'JET' : 'ENGINE', ex + 98, ey + 18, 12, DIM, 'center', 800);
  const miniGauge = (cx, cy, rr, frac, label, color) => {
    gaugeFace(ctx, cx, cy, rr, label);
    dialTicks(ctx, cx, cy, rr, 6, Math.PI * 0.75, Math.PI * 1.5);
    needle(ctx, cx, cy, rr, Math.PI * 0.75 + clamp(frac, 0, 1.08) * Math.PI * 1.5, color, 2.6);
  };
  miniGauge(ex + 52, ey + 64, 32, plane.throttle, plane.aircraft.style.jet ? 'N1 %' : 'RPM', AMBER);
  miniGauge(ex + 144, ey + 64, 32, plane.fuel / plane.maxFuel, 'FUEL', plane.fuel / plane.maxFuel < 0.18 ? RED : GREEN);
  miniGauge(ex + 52, ey + 144, 32, 0.35 + plane.throttle * 0.5, 'OIL °C', CYAN);
  miniGauge(ex + 144, ey + 144, 32, plane.hull / plane.maxHull, 'HULL', plane.hull / plane.maxHull < 0.35 ? RED : CYAN);
  if (plane.aircraft.id === 'tanker') {
    text(ctx, 'WATER ' + Math.round(plane.waterLoad * 100) + '%', ex + 98, ey + panelH - 16, 13, CYAN, 'center', 800);
  }

  // --- Warning lamps (right of six-pack, above GPS)
  const wx = gx(2) + r + 20;
  const lamps = [
    ['STALL', plane.stalled, RED],
    ['GEAR', plane.aircraft.retractGear && !plane.gearDown, AMBER],
    ['FUEL', plane.fuel / plane.maxFuel < 0.15, AMBER],
    ['FLAP', plane.flaps > 0, GREEN],
    ['DOOR', false, GREEN],
    ['PITOT', plane.speed > 4, GREEN],
  ];
  lamps.forEach(([label, on, color], i) => {
    const lx = wx + (i % 3) * 64, ly = ey + Math.floor(i / 3) * 40;
    ctx.beginPath(); ctx.roundRect(lx, ly, 58, 32, 6);
    ctx.fillStyle = on ? color : 'rgba(40,52,68,0.9)';
    ctx.fill();
    if (on) { ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0; }
    text(ctx, label, lx + 29, ly + 17, 11, on ? '#10161f' : 'rgba(170,195,220,0.6)', 'center', 800);
  });

  // --- GPS moving map (right)
  const gpsX = wx, gpsY = ey + 92, gpsW = 196, gpsH = panelH - 92;
  panel(ctx, gpsX, gpsY, gpsW, gpsH, 0.85);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(gpsX + 6, gpsY + 24, gpsW - 12, gpsH - 32, 8); ctx.clip();
  ctx.fillStyle = '#0a3454'; ctx.fillRect(gpsX, gpsY, gpsW, gpsH);
  const gScale = (gpsW - 12) / 13000;
  const gTo = (x, z) => [gpsX + gpsW / 2 + x * gScale, gpsY + gpsH / 2 + 8 + z * gScale];
  for (const isl of ISLANDS) {
    const [ix, iy] = gTo(isl.x, isl.z);
    ctx.beginPath(); ctx.ellipse(ix, iy, isl.r * gScale, isl.r * gScale * 0.92, 0, 0, TAU);
    ctx.fillStyle = isl.volcano ? '#8a6a58' : '#3f9e63'; ctx.fill();
  }
  if (state.objective && state.objective.x !== undefined) {
    const [ox, oy] = gTo(state.objective.x, state.objective.z);
    ctx.beginPath(); ctx.arc(ox, oy, 5 + Math.sin(state.time * 5) * 1.6, 0, TAU);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.stroke();
    const [px, py] = gTo(plane.x, plane.z);
    ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(255,196,94,0.7)';
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(ox, oy); ctx.stroke(); ctx.setLineDash([]);
  }
  const [px, py] = gTo(plane.x, plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(plane.heading * DEG);
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.4, 6.4); ctx.lineTo(0, 3); ctx.lineTo(-5.4, 6.4);
  ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'GPS · EMBER CHART', gpsX + gpsW / 2, gpsY + 14, 11, CYAN, 'center', 800);

  // --- Radio stack (far left)
  const rx = Math.max(18, ex - 176);
  panel(ctx, rx, ey, 158, 118, 0.72);
  text(ctx, 'COM1  118.70', rx + 79, ey + 22, 14, GREEN, 'center', 800);
  text(ctx, 'SAFFRON TWR', rx + 79, ey + 44, 11, DIM, 'center', 700);
  text(ctx, 'NAV1  110.30', rx + 79, ey + 70, 14, AMBER, 'center', 800);
  text(ctx, 'ILS RWY 27', rx + 79, ey + 92, 11, DIM, 'center', 700);

  // --- Throttle quadrant + flap/gear levers (far right)
  const qx = Math.min(W - 140, gpsX + gpsW + 22);
  panel(ctx, qx, ey, 118, panelH, 0.72);
  text(ctx, 'THROTTLE', qx + 59, ey + 18, 11, DIM, 'center', 800);
  const slotY = ey + 38, slotH = panelH - 128;
  ctx.beginPath(); ctx.roundRect(qx + 48, slotY, 26, slotH, 12);
  ctx.fillStyle = '#0b1017'; ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,240,0.35)'; ctx.stroke();
  const knobY = slotY + slotH - plane.throttle * slotH;
  ctx.beginPath(); ctx.roundRect(qx + 34, knobY - 13, 54, 26, 9);
  ctx.fillStyle = '#e8eef6'; ctx.fill();
  ctx.fillStyle = RED; ctx.fillRect(qx + 34, knobY - 3, 54, 6);
  text(ctx, Math.round(plane.throttle * 100) + '%', qx + 61, slotY + slotH + 22, 14, AMBER, 'center', 800);
  text(ctx, 'FLAP ' + ['UP', 'T/O', 'FULL'][plane.flaps], qx + 61, slotY + slotH + 48, 12, INK, 'center', 700);
  if (plane.aircraft.retractGear) {
    text(ctx, 'GEAR ' + (plane.gearDown ? '▼ DOWN' : '▲ UP'), qx + 61, slotY + slotH + 72, 12,
      plane.gearDown ? GREEN : RED, 'center', 800);
  }

  // --- Yoke, moving with the pilot's inputs.
  const yokeX = W * 0.5 + (state.inputRoll || 0) * 26;
  const yokeY = H - 22 - (state.inputPitch || 0) * 16;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate((state.inputRoll || 0) * 0.55);
  ctx.strokeStyle = '#2c3646'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-104, -30); ctx.quadraticCurveTo(0, 22, 104, -30); ctx.stroke();
  ctx.strokeStyle = '#46566c'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-104, -34); ctx.quadraticCurveTo(0, 17, 104, -34); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(-52, -30, 104, 44, 14);
  ctx.fillStyle = '#1c2534'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,94,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, 'EMBER', 0, -8, 15, AMBER, 'center', 800);
  ctx.restore();
  // Column.
  ctx.fillStyle = '#141b27';
  ctx.fillRect(W * 0.5 - 13, yokeY - 6, 26, H - yokeY + 6);
}
