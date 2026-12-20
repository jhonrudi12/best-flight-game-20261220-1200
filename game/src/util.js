// util.js — small maths, seeded randomness, colour and formatting helpers
// shared by every Ember Archipelago module. No state lives here.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function invLerp(a, b, v) { return clamp((v - a) / (b - a), 0, 1); }
export function smoothstep(a, b, v) { const t = invLerp(a, b, v); return t * t * (3 - 2 * t); }
export function damp(current, target, rate, dt) { return lerp(current, target, 1 - Math.exp(-rate * dt)); }
export function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
export function wrapDegrees(d) { d %= 360; return d < 0 ? d + 360 : d; }
export function angleDeltaDeg(a, b) { let d = wrapDegrees(a - b); if (d > 180) d -= 360; return d; }
export function dist2d(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return Math.hypot(dx, dz); }
export function dist3d(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
export function bearingDeg(fromX, fromZ, toX, toZ) {
  // Compass bearing: 0 = north (-z), 90 = east (+x).
  return wrapDegrees(Math.atan2(toX - fromX, -(toZ - fromZ)) / DEG);
}
export function headingVector(headingDeg) {
  const h = headingDeg * DEG;
  return { x: Math.sin(h), z: -Math.cos(h) };
}
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
export function formatInt(n) { return Math.round(n).toLocaleString('en-US'); }
export function pad3(n) { return String(Math.round(wrapDegrees(n))).padStart(3, '0'); }
export function knots(ms) { return ms * 1.94384; }
export function feet(m) { return m * 3.28084; }

// Deterministic PRNG (mulberry32) so the archipelago, contracts and
// screenshot staging are identical on every machine and every run.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(
    lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
    lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}
export function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    freq *= 2.03; amp *= 0.5;
  }
  return sum;
}

// Colours are [r,g,b] triples in 0..255 so the renderer can shade and
// fog-blend them numerically before handing a css string to the canvas.
export function rgb(c, alpha = 1) {
  return alpha >= 1
    ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
    : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
}
export function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
export function shadeColor(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }
export function hexColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function gradientStops(stops, t) {
  // stops: [[position, [r,g,b]], ...] sorted by position.
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [p0, c0] = stops[i - 1], [p1, c1] = stops[i];
      return mixColor(c0, c1, (t - p0) / Math.max(1e-6, p1 - p0));
    }
  }
  return stops[stops.length - 1][1];
}

// A tiny event-free particle pool used for smoke, spray, fire, rain
// splashes, confetti and water drops. Fixed capacity, no allocation
// in the hot loop beyond the initial array.
export class ParticlePool {
  constructor(capacity = 900) {
    this.items = [];
    for (let i = 0; i < capacity; i++) {
      this.items.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1, grow: 0, drag: 0, gravity: 0, color: [255, 255, 255], alpha: 1, kind: 'puff' });
    }
    this.cursor = 0;
  }
  spawn(props) {
    const p = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    Object.assign(p, { alive: true, vx: 0, vy: 0, vz: 0, grow: 0, drag: 0, gravity: 0, alpha: 1, kind: 'puff' }, props);
    p.maxLife = p.life;
    return p;
  }
  update(dt) {
    for (const p of this.items) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
    }
  }
  clear() { for (const p of this.items) p.alive = false; }
}
