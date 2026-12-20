// render.js — a hand-written software 3D renderer on 2D canvas. It draws
// the whole archipelago: sky, sun and stars, a heightfield terrain mesh
// with a glittering sea, harbour towns with lit windows, lighthouses
// with rotating beams, boats, birds, clouds, runways with PAPI lights,
// target rings, wildfires and procedurally-built aircraft models.
//
// Everything is painter-sorted polygons projected through one camera.
// No libraries, no assets, no network: geometry comes from world.js and
// the aircraft style table in data.js.

import { clamp, lerp, mixColor, shadeColor, rgb, hash2, DEG, TAU, wrapDegrees } from './util.js';
import { heightAt, landColor, RUNWAYS, LIGHTHOUSES, runwayEnds } from './world.js';

// ------------------------------------------------------------- vector kit
const v3 = (x, y, z) => ({ x, y, z });
const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
const scale = (a, s) => v3(a.x * s, a.y * s, a.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return scale(a, 1 / l); };

// Orientation basis from compass heading, pitch and roll (radians).
// Positive roll = right wing down.
export function basisFrom(headingDeg, pitch, roll) {
  const h = headingDeg * DEG;
  const fwd = v3(Math.sin(h) * Math.cos(pitch), Math.sin(pitch), -Math.cos(h) * Math.cos(pitch));
  let right0 = norm(cross(fwd, v3(0, 1, 0)));
  if (!isFinite(right0.x)) right0 = v3(1, 0, 0);
  const up0 = norm(cross(right0, fwd));
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = add(scale(right0, cr), scale(up0, -sr));
  const up = add(scale(right0, sr), scale(up0, cr));
  return { fwd, right, up };
}

export class Renderer {
  constructor(canvas, scenery) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scenery = scenery;
    this.W = 1280; this.H = 720;
    this.camera = null;
    this.drawList = [];
    this.quality = 'high';
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Camera placement per mode. Returns {pos, basis, focal}.
  computeCamera(scene) {
    const p = scene.plane;
    const focal = this.H * 1.04;
    let pos, basis;
    if (scene.cameraMode === 'cockpit') {
      basis = basisFrom(p.heading, p.pitch, p.roll);
      pos = add(v3(p.x, p.y + 1.25, p.z), scale(basis.fwd, 1.6));
    } else if (scene.cameraMode === 'tower') {
      const t = scene.towerAt || { x: p.x + 700, z: p.z + 700 };
      pos = v3(t.x, Math.max(60, heightAt(t.x, t.z) + 55), t.z);
      const d = sub(v3(p.x, p.y, p.z), pos);
      const heading = wrapDegrees(Math.atan2(d.x, -d.z) / DEG);
      const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
      basis = basisFrom(heading, pitch, 0);
    } else if (scene.cameraMode === 'orbit') {
      const a = scene.time * 0.045 + (scene.orbitPhase || 0);
      const c = scene.orbitCenter || { x: p.x, z: p.z, y: p.y };
      pos = v3(c.x + Math.sin(a) * 1500, (c.y || 200) + 420, c.z + Math.cos(a) * 1500);
      const d = sub(v3(c.x, c.y || 200, c.z), pos);
      const heading = wrapDegrees(Math.atan2(d.x, -d.z) / DEG);
      const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
      basis = basisFrom(heading, pitch, 0);
    } else { // chase
      const dist = 25 + clamp(p.speed - 40, 0, 90) * 0.16;
      const back = basisFrom(p.heading + (scene.camYaw || 0), 0, 0);
      pos = v3(
        p.x - back.fwd.x * dist,
        p.y + 6.4 + clamp(-p.pitch, -0.2, 0.5) * 7,
        p.z - back.fwd.z * dist);
      const minY = Math.max(0, heightAt(pos.x, pos.z)) + 3.2;
      if (pos.y < minY) pos.y = minY;
      basis = basisFrom(p.heading + (scene.camYaw || 0), p.pitch * 0.42 - 0.055, p.roll * 0.52);
    }
    this.camera = { pos, basis, focal };
    return this.camera;
  }

  // World point -> camera space {x right, y up, z forward}.
  toCam(pt) {
    const { pos, basis } = this.camera;
    const d = sub(pt, pos);
    return { x: dot(d, basis.right), y: dot(d, basis.up), z: dot(d, basis.fwd) };
  }
  project(pt) {
    const c = this.toCam(pt);
    if (c.z < 0.6) return null;
    const f = this.camera.focal;
    return {
      x: this.W / 2 + (c.x / c.z) * f,
      y: this.H / 2 - (c.y / c.z) * f,
      z: c.z, scale: f / c.z,
    };
  }

  // Queue a world-space polygon. Clipped against the near plane in
  // camera space, fogged and lit by the caller via `color`.
  poly(points, color, alpha = 1, depthBias = 0) {
    let camPts = points.map((pt) => this.toCam(pt));
    const clipped = [];
    for (let i = 0; i < camPts.length; i++) {
      const cur = camPts[i], nxt = camPts[(i + 1) % camPts.length];
      if (cur.z >= 1.4) clipped.push(cur);
      if ((cur.z >= 1.4) !== (nxt.z >= 1.4)) {
        const t = (1.4 - cur.z) / (nxt.z - cur.z);
        clipped.push({ x: lerp(cur.x, nxt.x, t), y: lerp(cur.y, nxt.y, t), z: 1.4 });
      }
    }
    if (clipped.length < 3) return;
    const f = this.camera.focal;
    let depth = 0;
    const screen = clipped.map((c) => {
      depth += c.z;
      return [this.W / 2 + (c.x / c.z) * f, this.H / 2 - (c.y / c.z) * f];
    });
    depth = depth / clipped.length + depthBias;
    // Cheap off-screen rejection.
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const s of screen) {
      if (s[0] < minX) minX = s[0]; if (s[0] > maxX) maxX = s[0];
      if (s[1] < minY) minY = s[1]; if (s[1] > maxY) maxY = s[1];
    }
    if (maxX < -60 || minX > this.W + 60 || maxY < -60 || minY > this.H + 60) return;
    this.drawList.push({ depth, screen, color, alpha });
  }

  flushDrawList() {
    const ctx = this.ctx;
    this.drawList.sort((a, b) => b.depth - a.depth);
    for (const item of this.drawList) {
      ctx.beginPath();
      ctx.moveTo(item.screen[0][0], item.screen[0][1]);
      for (let i = 1; i < item.screen.length; i++) ctx.lineTo(item.screen[i][0], item.screen[i][1]);
      ctx.closePath();
      ctx.fillStyle = rgb(item.color, item.alpha);
      ctx.fill();
    }
    this.drawList.length = 0;
  }

  fogMix(color, depth, scene) {
    const density = scene.palette.fogDensity * scene.weather.fogMul;
    const t = 1 - Math.exp(-depth * density);
    return mixColor(color, scene.palette.fog, clamp(t, 0, 0.96));
  }
  lit(color, normal, scene, depth) {
    const pal = scene.palette;
    const diff = Math.max(0, dot(normal, scene.sunDir));
    const f = pal.ambient + pal.diffuse * diff;
    return this.fogMix(shadeColor(color, f), depth, scene);
  }
  depthOf(x, y, z) {
    const c = this.camera.pos;
    return Math.hypot(x - c.x, y - c.y, z - c.z);
  }
  facingCamera(x, z) {
    // Horizontal right vector for billboards at a world point.
    return this.camera.basis.right;
  }

  // ------------------------------------------------------------------ sky
  drawSky(scene) {
    const ctx = this.ctx, pal = scene.palette;
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, rgb(pal.skyTop));
    grad.addColorStop(0.52, rgb(pal.skyMid));
    grad.addColorStop(0.78, rgb(pal.skyHorizon));
    grad.addColorStop(1, rgb(pal.fog));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);

    // Stars on the celestial dome.
    if (pal.stars > 0.02) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 340; i++) {
        const az = hash2(i, 77) * TAU;
        const el = Math.asin(hash2(i, 131) * 0.98);
        const dir = v3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
        const pt = add(this.camera.pos, scale(dir, 9000));
        const s = this.project(pt);
        if (!s || s.x < 0 || s.x > this.W || s.y < 0 || s.y > this.H) continue;
        const tw = 0.55 + 0.45 * Math.sin(scene.time * 2 + i * 1.7);
        ctx.globalAlpha = pal.stars * tw * clamp(el * 2.2, 0, 1);
        const r = hash2(i, 55) < 0.08 ? 1.9 : 1.1;
        ctx.fillRect(s.x - r / 2, s.y - r / 2, r, r);
      }
      ctx.globalAlpha = 1;
    }

    // Sun (or moon) disc with halo.
    const sunPt = add(this.camera.pos, scale(scene.sunDir, 9000));
    const sp = this.project(sunPt);
    if (sp && sp.x > -300 && sp.x < this.W + 300 && sp.y > -300 && sp.y < this.H + 300) {
      const night = pal.stars > 0.6;
      const halo = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, night ? 90 : 340);
      halo.addColorStop(0, rgb(pal.sun, night ? 0.5 : 0.85));
      halo.addColorStop(0.25, rgb(pal.sun, night ? 0.16 : 0.34));
      halo.addColorStop(1, rgb(pal.sun, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(sp.x - 360, sp.y - 360, 720, 720);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, night ? 21 : 34, 0, TAU);
      ctx.fillStyle = rgb(night ? [232, 238, 250] : [255, 246, 224]);
      ctx.fill();
      if (night) { // moon maria shading
        ctx.beginPath();
        ctx.arc(sp.x - 7, sp.y - 4, 5, 0, TAU);
        ctx.arc(sp.x + 8, sp.y + 7, 4, 0, TAU);
        ctx.fillStyle = 'rgba(170,182,205,0.55)';
        ctx.fill();
      }
    }
  }

  // -------------------------------------------------------------- terrain
  drawTerrain(scene) {
    const cam = this.camera.pos;
    const alt = Math.max(60, cam.y);
    const N = this.quality === 'high' ? 86 : this.quality === 'medium' ? 66 : 50;
    const cell = clamp(alt * 0.36, 98, 320);
    const extent = N * cell;
    const ox = Math.round((cam.x - extent / 2) / cell) * cell;
    const oz = Math.round((cam.z - extent / 2) / cell) * cell;
    const heights = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        heights[j * (N + 1) + i] = heightAt(ox + i * cell, oz + j * cell);
      }
    }
    const pal = scene.palette;
    // Far sea disc under everything, fog-coloured at the rim.
    const disc = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      disc.push(v3(cam.x + Math.cos(a) * 26000, -3, cam.z + Math.sin(a) * 26000));
    }
    this.poly(disc, this.fogMix(pal.seaDeep, 9000, scene), 1, 4000);

    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x0 = ox + i * cell, z0 = oz + j * cell;
        const h00 = heights[j * (N + 1) + i], h10 = heights[j * (N + 1) + i + 1];
        const h01 = heights[(j + 1) * (N + 1) + i], h11 = heights[(j + 1) * (N + 1) + i + 1];
        const cx = x0 + cell / 2, cz = z0 + cell / 2;
        const depth = this.depthOf(cx, 0, cz);
        if (depth > extent * 0.98) continue;
        const hAvg = (h00 + h10 + h01 + h11) / 4;
        let color;
        if (hAvg < 1.2 && Math.max(h00, h10, h01, h11) < 3.2) {
          // Sea cell: depth gradient, wave stripes, sun glitter.
          const depthT = clamp(-hAvg / 30, 0, 1);
          color = mixColor(pal.seaShallow, pal.seaDeep, depthT);
          const wave = Math.sin(cx * 0.021 + cz * 0.013 + scene.time * 1.15)
            + Math.sin(cx * 0.007 - cz * 0.017 - scene.time * 0.7);
          color = shadeColor(color, 1 + wave * 0.024);
          const sparkle = hash2(Math.round(cx / cell), Math.round(cz / cell) + Math.floor(scene.time * 2.4));
          if (sparkle > 0.95 - pal.glitter * 0.04) {
            color = mixColor(color, pal.sun, (sparkle - 0.9) * 2.1 * pal.glitter);
          }
          const y = -0.6;
          this.poly([v3(x0, y, z0), v3(x0 + cell, y, z0), v3(x0 + cell, y, z0 + cell), v3(x0, y, z0 + cell)],
            this.fogMix(shadeColor(color, pal.ambient + pal.diffuse * 0.72), depth, scene));
        } else {
          const slope = Math.hypot(h10 - h00, h01 - h00) / cell;
          color = landColor(Math.max(hAvg, 0.4), slope, cx, cz);
          // Per-cell tonal variation so big slopes read as vegetation
          // and rock rather than flat facets.
          const vary = 0.92 + hash2(Math.round(cx / cell), Math.round(cz / cell)) * 0.16;
          color = shadeColor(color, vary);
          const n = norm(v3(-(h10 - h00) / cell, 1, -(h01 - h00) / cell));
          const lit = this.lit(color, n, scene, depth);
          const y00 = Math.max(h00, -1.5), y10 = Math.max(h10, -1.5);
          const y01 = Math.max(h01, -1.5), y11 = Math.max(h11, -1.5);
          this.poly([v3(x0, y00, z0), v3(x0 + cell, y10, z0), v3(x0 + cell, y11, z0 + cell), v3(x0, y01, z0 + cell)], lit);
        }
      }
    }
  }

  // -------------------------------------------------------------- objects
  box(cx, cy, cz, w, h, d, rot, color, scene, roofColor = null) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const corner = (lx, ly, lz) => v3(cx + lx * cos - lz * sin, cy + ly, cz + lx * sin + lz * cos);
    const depth = this.depthOf(cx, cy, cz);
    const faces = [
      { pts: [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, h, -d / 2], [-w / 2, h, -d / 2]], n: v3(sin, 0, -cos) },
      { pts: [[w / 2, 0, d / 2], [-w / 2, 0, d / 2], [-w / 2, h, d / 2], [w / 2, h, d / 2]], n: v3(-sin, 0, cos) },
      { pts: [[w / 2, 0, -d / 2], [w / 2, 0, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2]], n: v3(cos, 0, sin) },
      { pts: [[-w / 2, 0, d / 2], [-w / 2, 0, -d / 2], [-w / 2, h, -d / 2], [-w / 2, h, d / 2]], n: v3(-cos, 0, -sin) },
    ];
    for (const f of faces) {
      if (dot(f.n, sub(this.camera.pos, v3(cx, cy, cz))) <= 0) continue;
      this.poly(f.pts.map((p) => corner(p[0], p[1], p[2])), this.lit(color, f.n, scene, depth));
    }
    if (roofColor) {
      const rh = Math.min(w, d) * 0.42;
      const ridge1 = corner(-w / 2, h + rh, 0), ridge2 = corner(w / 2, h + rh, 0);
      const e1 = corner(-w / 2 - 1, h, -d / 2 - 1), e2 = corner(w / 2 + 1, h, -d / 2 - 1);
      const e3 = corner(w / 2 + 1, h, d / 2 + 1), e4 = corner(-w / 2 - 1, h, d / 2 + 1);
      const n1 = norm(cross(sub(e2, e1), sub(ridge1, e1)));
      const n2 = norm(cross(sub(e4, e3), sub(ridge2, e3)));
      this.poly([e1, e2, ridge2, ridge1], this.lit(roofColor, n1.y < 0 ? scale(n1, -1) : n1, scene, depth));
      this.poly([e3, e4, ridge1, ridge2], this.lit(roofColor, n2.y < 0 ? scale(n2, -1) : n2, scene, depth));
      this.poly([e4, e1, ridge1], this.lit(color, v3(-cos, 0, -sin), scene, depth));
      this.poly([e2, e3, ridge2], this.lit(color, v3(cos, 0, sin), scene, depth));
    } else {
      const top = [corner(-w / 2, h, -d / 2), corner(w / 2, h, -d / 2), corner(w / 2, h, d / 2), corner(-w / 2, h, d / 2)];
      this.poly(top, this.lit(color, v3(0, 1, 0), scene, depth));
    }
  }

  drawHouses(scene) {
    const lamps = scene.palette.lamps;
    for (const house of this.scenery.houses) {
      const depth = this.depthOf(house.x, house.y, house.z);
      if (depth > 6800) continue;
      this.box(house.x, house.y - 1, house.z, house.w, house.hgt, house.d, house.rot, house.wall, scene, house.roof);
      if (lamps > 0.25 && depth < 2600) {
        // Lit windows on the camera side.
        const toCam = norm(sub(this.camera.pos, v3(house.x, house.y, house.z)));
        const rows = Math.max(1, Math.floor(house.hgt / 6));
        for (let r = 0; r < rows; r++) {
          for (let cIdx = 0; cIdx < 3; cIdx++) {
            if (hash2(house.x + cIdx * 13, house.z + r * 29) < 0.42) continue;
            const off = (cIdx - 1) * house.w * 0.28;
            const wx = house.x + toCam.x * (house.d / 2 + 0.4) - toCam.z * off;
            const wz = house.z + toCam.z * (house.d / 2 + 0.4) + toCam.x * off;
            const wy = house.y + 3 + r * 5.6;
            const s = this.project(v3(wx, wy, wz));
            if (!s) continue;
            const size = clamp(s.scale * 1.7, 1, 7);
            this.drawList.push({
              depth: depth - 2, alpha: 0.92,
              color: [255, 196, 110],
              screen: [[s.x - size / 2, s.y - size / 2], [s.x + size / 2, s.y - size / 2], [s.x + size / 2, s.y + size / 2], [s.x - size / 2, s.y + size / 2]],
            });
          }
        }
      }
    }
  }

  drawTrees(scene) {
    const right = this.camera.basis.right;
    for (const tree of this.scenery.trees) {
      const depth = this.depthOf(tree.x, tree.y, tree.z);
      if (depth > 4200) continue;
      const s = tree.s;
      if (tree.kind === 'palm') {
        const topX = tree.x + tree.lean * 26, topY = tree.y + 15 * s;
        const trunkC = this.lit([122, 94, 66], v3(0.4, 0.6, 0.4), scene, depth);
        this.poly([
          v3(tree.x - right.x * 0.7, tree.y, tree.z - right.z * 0.7),
          v3(tree.x + right.x * 0.7, tree.y, tree.z + right.z * 0.7),
          v3(topX, topY, tree.z)], trunkC);
        const frondC = this.lit(mixColor([46, 148, 74], [92, 178, 84], tree.hue), v3(0, 1, 0), scene, depth);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + tree.hue * 3;
          const ex = topX + Math.cos(a) * 8.5 * s, ez = tree.z + Math.sin(a) * 8.5 * s;
          this.poly([v3(topX, topY, tree.z),
            v3((topX + ex) / 2, topY + 2.6 * s, (tree.z + ez) / 2),
            v3(ex, topY - 2.2 * s, ez)], frondC);
        }
      } else {
        const pine = tree.kind === 'pine';
        const base = pine ? [34, 96, 58] : mixColor([52, 138, 66], [110, 176, 74], tree.hue);
        const hgt = (pine ? 21 : 15) * s;
        const wid = (pine ? 5.2 : 7.4) * s;
        const layers = pine ? 3 : 2;
        for (let i = 0; i < layers; i++) {
          const y0 = tree.y + hgt * (i / (layers + 0.6));
          const y1 = tree.y + hgt * ((i + 1.15) / (layers + 0.6));
          const w = wid * (1 - i * 0.24);
          const c = this.lit(shadeColor(base, 0.82 + i * 0.16), v3(0.3, 0.8, 0.3), scene, depth);
          this.poly([
            v3(tree.x - right.x * w, y0, tree.z - right.z * w),
            v3(tree.x + right.x * w, y0, tree.z + right.z * w),
            v3(tree.x, y1, tree.z)], c);
        }
      }
    }
  }

  drawLighthouses(scene) {
    const lamps = scene.palette.lamps;
    for (const lh of LIGHTHOUSES) {
      const groundY = Math.max(0, heightAt(lh.x, lh.z));
      const depth = this.depthOf(lh.x, groundY, lh.z);
      if (depth > 11000) continue;
      const H = 44;
      const bands = 5;
      for (let i = 0; i < bands; i++) {
        const y0 = groundY + (H * i) / bands, y1 = groundY + (H * (i + 1)) / bands;
        const r0 = lerp(7.5, 4.6, i / bands), r1 = lerp(7.5, 4.6, (i + 1) / bands);
        const color = i % 2 === 0 ? [240, 238, 232] : [196, 52, 48];
        const seg = 10;
        for (let k = 0; k < seg; k++) {
          const a0 = (k / seg) * TAU, a1 = ((k + 1) / seg) * TAU;
          const mid = (a0 + a1) / 2;
          const n = v3(Math.cos(mid), 0, Math.sin(mid));
          if (dot(n, sub(this.camera.pos, v3(lh.x, y0, lh.z))) <= 0) continue;
          this.poly([
            v3(lh.x + Math.cos(a0) * r0, y0, lh.z + Math.sin(a0) * r0),
            v3(lh.x + Math.cos(a1) * r0, y0, lh.z + Math.sin(a1) * r0),
            v3(lh.x + Math.cos(a1) * r1, y1, lh.z + Math.sin(a1) * r1),
            v3(lh.x + Math.cos(a0) * r1, y1, lh.z + Math.sin(a0) * r1),
          ], this.lit(color, n, scene, depth));
        }
      }
      // Gallery, lamp room and cap.
      this.box(lh.x, groundY + H, lh.z, 11, 2.4, 11, 0, [52, 56, 64], scene);
      this.box(lh.x, groundY + H + 2.4, lh.z, 7, 6.5, 7, 0, lamps > 0.3 ? [255, 214, 130] : [150, 180, 200], scene);
      this.box(lh.x, groundY + H + 8.9, lh.z, 8.6, 3.4, 8.6, 0, [40, 44, 54], scene);
      // Rotating beams after dark.
      if (lamps > 0.18) {
        const lampY = groundY + H + 5.6;
        const beamA = scene.time * 0.55 + lh.phase;
        for (const dir of [beamA, beamA + Math.PI]) {
          const ex = lh.x + Math.cos(dir) * 1500, ez = lh.z + Math.sin(dir) * 1500;
          const spread = 130;
          const px = -Math.sin(dir), pz = Math.cos(dir);
          this.poly([
            v3(lh.x, lampY, lh.z),
            v3(ex + px * spread, lampY - 60, ez + pz * spread),
            v3(ex - px * spread, lampY - 60, ez - pz * spread),
          ], [255, 226, 160], 0.10 * lamps + 0.03);
        }
        const s = this.project(v3(lh.x, lampY, lh.z));
        if (s) {
          const r = clamp(s.scale * 26, 3, 60);
          this.drawList.push({
            depth: depth - 4, alpha: 0.32 * lamps, color: [255, 220, 150],
            screen: [[s.x - r, s.y - r], [s.x + r, s.y - r], [s.x + r, s.y + r], [s.x - r, s.y + r]],
          });
        }
      }
    }
  }

  drawBoatsAndBuoys(scene) {
    for (const boat of this.scenery.boats) {
      const depth = this.depthOf(boat.x, 0, boat.z);
      if (depth > 7000) continue;
      const bob = Math.sin(scene.time * 0.9 + boat.drift) * 0.5;
      const move = boat.underway ? (scene.time * 4.5) % 900 - 450 : 0;
      const x = boat.x + Math.sin(boat.rot) * move * 0.2;
      const z = boat.z - Math.cos(boat.rot) * move * 0.2;
      const hullColor = mixColor([196, 70, 56], [52, 110, 160], boat.hue);
      this.box(x, bob, z, 4.6 * boat.s, 2.6 * boat.s, 15 * boat.s, boat.rot, hullColor, scene);
      this.box(x, 2.4 * boat.s + bob, z, 3.6 * boat.s, 2.2 * boat.s, 5 * boat.s, boat.rot, [242, 240, 234], scene);
      if (boat.sail) {
        const mastTop = v3(x, 17 * boat.s + bob, z);
        const stern = v3(x - Math.sin(boat.rot) * 6 * boat.s, 3 * boat.s + bob, z + Math.cos(boat.rot) * 6 * boat.s);
        const bow = v3(x + Math.sin(boat.rot) * 6.4 * boat.s, 3 * boat.s + bob, z - Math.cos(boat.rot) * 6.4 * boat.s);
        this.poly([mastTop, stern, v3(x, 3.4 * boat.s + bob, z)], this.lit([250, 248, 240], v3(0.5, 0.4, 0.5), scene, depth), 0.96);
        this.poly([mastTop, bow, v3(x, 3.4 * boat.s + bob, z)], this.lit([238, 232, 218], v3(-0.5, 0.4, -0.5), scene, depth), 0.96);
      }
    }
    for (const buoy of this.scenery.buoys) {
      const depth = this.depthOf(buoy.x, 0, buoy.z);
      if (depth > 5000) continue;
      const bob = Math.sin(scene.time * 1.3 + buoy.phase) * 0.6;
      this.box(buoy.x, bob, buoy.z, 2.6, 3.4, 2.6, buoy.phase, buoy.red ? [210, 60, 50] : [60, 170, 90], scene);
      const blink = (Math.sin(scene.time * 2.2 + buoy.phase * 3) > 0.72);
      if (blink && scene.palette.lamps > 0.15) {
        const s = this.project(v3(buoy.x, 5 + bob, buoy.z));
        if (s) {
          const r = clamp(s.scale * 3.2, 1.5, 9);
          this.drawList.push({
            depth: depth - 2, alpha: 0.9, color: buoy.red ? [255, 90, 70] : [110, 255, 150],
            screen: [[s.x - r, s.y - r], [s.x + r, s.y - r], [s.x + r, s.y + r], [s.x - r, s.y + r]],
          });
        }
      }
    }
    for (const turbine of this.scenery.turbines) {
      const depth = this.depthOf(turbine.x, turbine.y, turbine.z);
      if (depth > 8000) continue;
      const topY = turbine.y + 52;
      const right = this.camera.basis.right;
      this.poly([
        v3(turbine.x - right.x * 1.6, turbine.y, turbine.z - right.z * 1.6),
        v3(turbine.x + right.x * 1.6, turbine.y, turbine.z + right.z * 1.6),
        v3(turbine.x, topY, turbine.z)], this.lit([232, 236, 240], v3(0.4, 0.5, 0.4), scene, depth));
      const hub = this.project(v3(turbine.x, topY, turbine.z));
      if (hub) {
        for (let i = 0; i < 3; i++) {
          const a = scene.time * 1.9 + turbine.phase + (i / 3) * TAU;
          const len = hub.scale * 24;
          const tip = [hub.x + Math.cos(a) * len, hub.y + Math.sin(a) * len];
          const side = [hub.x + Math.cos(a + 1.57) * len * 0.07, hub.y + Math.sin(a + 1.57) * len * 0.07];
          this.drawList.push({
            depth: depth - 3, alpha: 0.95, color: this.fogMix([240, 244, 248], depth, scene),
            screen: [[hub.x, hub.y], side, tip],
          });
        }
      }
    }
  }

  drawRunways(scene) {
    const lamps = scene.palette.lamps;
    for (const rw of RUNWAYS) {
      const depth = this.depthOf(rw.x, rw.elev, rw.z);
      if (depth > 12000) continue;
      const { a, b, fx, fz } = runwayEnds(rw);
      const px = -fz, pz = fx; // across vector
      const hw = rw.width / 2;
      const y = rw.elev + 0.55;
      const corner = (end, side) => v3(end.x + px * hw * side, y, end.z + pz * hw * side);
      const surface = rw.surface === 'asphalt' ? [58, 62, 70] : rw.surface === 'grass' ? [96, 150, 78] : [148, 134, 116];
      this.poly([corner(a, -1), corner(a, 1), corner(b, 1), corner(b, -1)],
        this.lit(surface, v3(0, 1, 0), scene, depth), 1, -4);
      // Threshold piano keys + centreline dashes + edge stripes.
      const marking = [246, 246, 240];
      for (const end of [a, b]) {
        const dirSign = end === a ? 1 : -1;
        for (let i = -2; i <= 2; i++) {
          const cxm = end.x + fx * dirSign * 26 + px * i * (hw / 2.6);
          const czm = end.z + fz * dirSign * 26 + pz * i * (hw / 2.6);
          const wHalf = 2.4, lHalf = 17;
          this.poly([
            v3(cxm - px * wHalf - fx * lHalf, y + 0.15, czm - pz * wHalf - fz * lHalf),
            v3(cxm + px * wHalf - fx * lHalf, y + 0.15, czm + pz * wHalf - fz * lHalf),
            v3(cxm + px * wHalf + fx * lHalf, y + 0.15, czm + pz * wHalf + fz * lHalf),
            v3(cxm - px * wHalf + fx * lHalf, y + 0.15, czm - pz * wHalf + fz * lHalf),
          ], this.lit(marking, v3(0, 1, 0), scene, depth), 0.95, -5);
        }
      }
      const dashes = Math.floor(rw.length / 90);
      for (let i = 0; i < dashes; i++) {
        const t = -rw.length / 2 + 70 + i * 90;
        const cxm = rw.x + fx * t, czm = rw.z + fz * t;
        this.poly([
          v3(cxm - px * 1.6 - fx * 22, y + 0.15, czm - pz * 1.6 - fz * 22),
          v3(cxm + px * 1.6 - fx * 22, y + 0.15, czm + pz * 1.6 - fz * 22),
          v3(cxm + px * 1.6 + fx * 22, y + 0.15, czm + pz * 1.6 + fz * 22),
          v3(cxm - px * 1.6 + fx * 22, y + 0.15, czm - pz * 1.6 + fz * 22),
        ], this.lit(marking, v3(0, 1, 0), scene, depth), 0.9, -5);
      }
      // Edge lights + PAPI beside each threshold.
      const plane = scene.plane;
      for (const end of [a, b]) {
        const dirSign = end === a ? 1 : -1;
        // Glide angle of the player relative to this threshold.
        const dx = plane.x - end.x, dz = plane.z - end.z;
        const alongOut = -(dx * fx + dz * fz) * dirSign;
        const glide = alongOut > 40 ? Math.atan2(plane.y - rw.elev, alongOut) / DEG : 3;
        const whites = glide > 3.6 ? 4 : glide > 3.1 ? 3 : glide > 2.6 ? 2 : glide > 2.1 ? 1 : 0;
        for (let i = 0; i < 4; i++) {
          const lx = end.x + fx * dirSign * 40 + px * (hw + 14 + i * 9);
          const lz = end.z + fz * dirSign * 40 + pz * (hw + 14 + i * 9);
          const s = this.project(v3(lx, y + 2.2, lz));
          if (!s) continue;
          const r = clamp(s.scale * 2.6, 1.4, 10);
          this.drawList.push({
            depth: depth - 6, alpha: 0.95,
            color: i < whites ? [255, 250, 235] : [255, 64, 48],
            screen: [[s.x - r, s.y - r * 0.7], [s.x + r, s.y - r * 0.7], [s.x + r, s.y + r * 0.7], [s.x - r, s.y + r * 0.7]],
          });
        }
      }
      if (lamps > 0.12) {
        const steps = Math.floor(rw.length / 110);
        for (let i = 0; i <= steps; i++) {
          const t = -rw.length / 2 + (i / steps) * rw.length;
          for (const side of [-1, 1]) {
            const lx = rw.x + fx * t + px * (hw + 3) * side;
            const lz = rw.z + fz * t + pz * (hw + 3) * side;
            const s = this.project(v3(lx, y + 1.6, lz));
            if (!s) continue;
            const r = clamp(s.scale * 2.1, 1.1, 7);
            this.drawList.push({
              depth: depth - 6, alpha: 0.55 + lamps * 0.45, color: [255, 214, 140],
              screen: [[s.x - r, s.y - r], [s.x + r, s.y - r], [s.x + r, s.y + r], [s.x - r, s.y + r]],
            });
          }
        }
      }
    }
  }

  // Target rings, drop zones, fires, raft, falling crates.
  drawObjectives(scene) {
    const obj = scene.objective;
    if (obj && (obj.t === 'ring' || obj.t === 'goto')) {
      const pulse = 1 + Math.sin(scene.time * 3.2) * 0.035;
      const r = (obj.r || 95) * pulse;
      const heading = obj.ringHeading ?? scene.plane.heading;
      const basis = basisFrom(heading, 0, 0);
      const centre = v3(obj.x, obj.y ?? 320, obj.z);
      const seg = 36;
      const ringPts = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * TAU;
        ringPts.push(add(centre, add(scale(basis.right, Math.cos(a) * r), scale(v3(0, 1, 0), Math.sin(a) * r))));
      }
      // Translucent disc + bright rim + chevron markers.
      this.poly(ringPts.slice(0, seg), [64, 224, 200], 0.10);
      for (let i = 0; i < seg; i++) {
        const inner = add(centre, scale(sub(ringPts[i], centre), 0.94));
        const inner2 = add(centre, scale(sub(ringPts[i + 1], centre), 0.94));
        const outer = add(centre, scale(sub(ringPts[i], centre), 1.045));
        const outer2 = add(centre, scale(sub(ringPts[i + 1], centre), 1.045));
        const c = i % 6 < 3 ? [84, 240, 210] : [255, 214, 92];
        this.poly([inner, inner2, outer2, outer], c, 0.96);
      }
    }
    if (obj && (obj.t === 'drop' || obj.t === 'fire')) {
      const gy = Math.max(0, heightAt(obj.x, obj.z)) + 1.2;
      for (const [rr, alpha] of [[obj.r * 0.55, 0.5], [obj.r * 0.34, 0.65], [obj.r * 0.16, 0.8]]) {
        const pts = [];
        for (let i = 0; i < 30; i++) {
          const a = (i / 30) * TAU;
          pts.push(v3(obj.x + Math.cos(a) * rr, gy, obj.z + Math.sin(a) * rr));
        }
        this.poly(pts, obj.t === 'fire' ? [255, 120, 60] : [255, 214, 92], alpha * 0.4);
      }
    }
    if (scene.raft) {
      const raft = scene.raft;
      const bob = Math.sin(scene.time * 1.6) * 0.5;
      this.box(raft.x, bob, raft.z, 7, 1.8, 10, scene.time * 0.05, [244, 112, 48], scene);
      this.box(raft.x, 1.8 + bob, raft.z, 4.5, 1.6, 6, scene.time * 0.05, [250, 246, 238], scene);
      const s = this.project(v3(raft.x, 9 + bob, raft.z));
      if (s) {
        const flicker = 0.75 + Math.sin(scene.time * 13) * 0.25;
        const r = clamp(s.scale * 15, 3, 46) * flicker;
        this.drawList.push({
          depth: s.z - 3, alpha: 0.5, color: [255, 120, 70],
          screen: [[s.x - r, s.y - r], [s.x + r, s.y - r], [s.x + r, s.y + r], [s.x - r, s.y + r]],
        });
      }
    }
    for (const fire of scene.fires || []) {
      if (fire.intensity <= 0.02) continue;
      const gy = Math.max(0, heightAt(fire.x, fire.z));
      const right = this.camera.basis.right;
      const depth = this.depthOf(fire.x, gy, fire.z);
      const flames = 16;
      for (let i = 0; i < flames; i++) {
        const a = hash2(i, fire.x) * TAU;
        const rr = hash2(i, fire.z) * 95 * fire.intensity;
        const fx = fire.x + Math.cos(a) * rr, fz = fire.z + Math.sin(a) * rr;
        const fy = Math.max(0, heightAt(fx, fz));
        const flick = 0.75 + Math.sin(scene.time * 9 + i * 2.4) * 0.35;
        const hgt = (34 + hash2(i, 9) * 42) * fire.intensity * flick;
        const wid = 13 * fire.intensity + 4;
        const outer = mixColor([214, 64, 24], [255, 128, 36], hash2(i, 4));
        this.poly([
          v3(fx - right.x * wid, fy, fz - right.z * wid),
          v3(fx + right.x * wid, fy, fz + right.z * wid),
          v3(fx + Math.sin(scene.time * 3 + i) * 6, fy + hgt, fz)], outer, 0.88);
        this.poly([
          v3(fx - right.x * wid * 0.52, fy, fz - right.z * wid * 0.52),
          v3(fx + right.x * wid * 0.52, fy, fz + right.z * wid * 0.52),
          v3(fx, fy + hgt * 0.66, fz)], [255, 206, 92], 0.92);
      }
      // (Flame cones + smoke carry the fire; a screen-space glow quad
      // showed hard edges against the sky, so there is none.)
    }
    for (const drop of scene.drops || []) {
      // Crate under a parachute, or a water plume head.
      if (drop.kind === 'crate') {
        this.box(drop.x, drop.y, drop.z, 3.4, 3, 3.4, drop.rot || 0, [176, 132, 84], scene);
        const canopyY = drop.y + 8.5;
        const pts = [];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          pts.push(v3(drop.x + Math.cos(a) * 6.4, canopyY - Math.abs(Math.sin(a)) * 1.2, drop.z + Math.sin(a) * 6.4));
        }
        this.poly(pts, [244, 112, 48], 0.96);
        this.poly([v3(drop.x, canopyY + 2.6, drop.z), pts[0], pts[6]], [250, 246, 238], 0.9);
      }
    }
  }

  // ------------------------------------------------------------- aircraft
  // Procedural model from the style table: tapered fuselage sections,
  // wings, tail, engines, floats, rotor, glass. Faces join the global
  // painter list so the aeroplane sorts correctly against terrain.
  drawAircraft(plane, aircraft, paint, scene, opts = {}) {
    const style = aircraft.style;
    const basis = basisFrom(plane.heading, plane.pitch, plane.roll);
    const origin = v3(plane.x, plane.y, plane.z);
    const L = (lx, ly, lz) => add(origin, add(add(scale(basis.right, lx), scale(basis.up, ly)), scale(basis.fwd, lz)));
    const depth = this.depthOf(plane.x, plane.y, plane.z);
    const alpha = opts.alpha ?? 1;
    const ghost = opts.ghost;
    const body = ghost ? [140, 220, 255] : paint.body;
    const trim = ghost ? [200, 240, 255] : paint.trim;
    const accent = ghost ? [90, 180, 240] : paint.accent;
    const glass = ghost ? [200, 240, 255] : [38, 74, 104];
    const dark = [42, 46, 54];

    const face = (pts, color, a = alpha) => {
      const world = pts.map((p) => L(p[0], p[1], p[2]));
      const n = norm(cross(sub(world[1], world[0]), sub(world[2], world[0])));
      const lit = ghost ? color : this.lit(color, n.y < -0.9 ? scale(n, -1) : n, scene, Math.min(depth, 2600));
      this.poly(world, lit, a, -1.5);
    };
    const quad = (a, b, c, d, color, al) => face([a, b, c, d], color, al);

    // Fuselage: octagonal sections from nose (+z) to tail.
    const len = style.length;
    const sections = [
      { z: len * 0.5, r: 0.14, y: 0.1 },
      { z: len * 0.42, r: 0.78, y: 0.12 },
      { z: len * 0.22, r: 1.02, y: 0.18 },
      { z: -len * 0.05, r: 1.06, y: 0.2 },
      { z: -len * 0.34, r: 0.72, y: 0.34 },
      { z: -len * 0.5, r: 0.3, y: 0.52 },
    ];
    const ringPoint = (sec, k) => {
      const a = (k / 8) * TAU + Math.PI / 8;
      return [Math.cos(a) * sec.r, sec.y + Math.sin(a) * sec.r * 0.92, sec.z];
    };
    for (let sIdx = 0; sIdx < sections.length - 1; sIdx++) {
      const s0 = sections[sIdx], s1 = sections[sIdx + 1];
      for (let k = 0; k < 8; k++) {
        const k2 = (k + 1) % 8;
        const isStripe = sIdx === 2 && (k === 0 || k === 4);
        const isBelly = k === 5 || k === 6;
        quad(ringPoint(s0, k), ringPoint(s0, k2), ringPoint(s1, k2), ringPoint(s1, k),
          isStripe ? trim : isBelly ? shadeColor(body, 0.82) : body);
      }
    }
    // Canopy glasshouse.
    const cz0 = len * 0.30, cz1 = len * 0.02;
    quad([-0.62, 0.72, cz0], [0.62, 0.72, cz0], [0.72, 1.28, cz1 + 0.7], [-0.72, 1.28, cz1 + 0.7], glass, alpha * 0.94);
    quad([-0.72, 1.28, cz1 + 0.7], [0.72, 1.28, cz1 + 0.7], [0.6, 0.86, cz1 - 0.9], [-0.6, 0.86, cz1 - 0.9], shadeColor(glass, 1.25), alpha * 0.94);
    quad([-0.86, 0.5, cz0 - 0.3], [-0.62, 0.72, cz0], [-0.72, 1.28, cz1 + 0.7], [-0.9, 0.62, cz1], glass, alpha * 0.9);
    quad([0.62, 0.72, cz0], [0.86, 0.5, cz0 - 0.3], [0.9, 0.62, cz1], [0.72, 1.28, cz1 + 0.7], glass, alpha * 0.9);

    // Wings (tapered, optional sweep / second wing for the autogyro stub).
    const wing = (y, z, span, chord, sweep, color, tipColor) => {
      for (const side of [-1, 1]) {
        const root = side * 0.7, tip = side * span / 2;
        const tipZ = z - sweep;
        // Top and bottom skins + tip cap + leading edge.
        quad([root, y, z + chord / 2], [tip, y + 0.22, tipZ + chord * 0.32], [tip, y + 0.22, tipZ - chord * 0.32], [root, y, z - chord / 2], color);
        quad([root, y - 0.17, z - chord / 2], [tip, y + 0.05, tipZ - chord * 0.32], [tip, y + 0.05, tipZ + chord * 0.32], [root, y - 0.17, z + chord / 2], shadeColor(color, 0.78));
        quad([tip, y + 0.05, tipZ + chord * 0.32], [tip, y + 0.22, tipZ + chord * 0.32], [tip, y + 0.22, tipZ - chord * 0.32], [tip, y + 0.05, tipZ - chord * 0.32], tipColor);
        // Accent band near the tip on the top skin.
        const bandX = side * (span / 2 - span * 0.13);
        quad([bandX, y + 0.19, tipZ + chord * 0.36], [tip, y + 0.225, tipZ + chord * 0.32], [tip, y + 0.225, tipZ - chord * 0.32], [bandX, y + 0.19, tipZ - chord * 0.36], tipColor);
      }
    };
    const chord = clamp(len * 0.21, 1.7, 3.1);
    wing(style.wingY, style.wingZ, style.span, chord, style.swept ? 2.6 : 0.35, body, accent);
    if (style.biplane) wing(style.wingY - 1.5, style.wingZ, style.span * 0.92, chord * 0.92, 0.3, trim, accent);
    if (style.rotor) {
      // Autogyro: mast + spinning rotor disc and blades.
      quad([-0.16, 1.1, 0.2], [0.16, 1.1, 0.2], [0.1, 2.5, -0.3], [-0.1, 2.5, -0.3], dark);
      const rotorA = (plane.propAngle || 0) * 1.6;
      const hubY = 2.62;
      const discPts = [];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU;
        discPts.push([Math.cos(a) * style.span * 0.52, hubY + Math.sin(a) * 0.35, -0.3 + Math.sin(a) * style.span * 0.52]);
      }
      face(discPts, [220, 228, 236], alpha * 0.16);
      for (const off of [0, Math.PI]) {
        const a = rotorA + off;
        const ex = Math.cos(a) * style.span * 0.52, ez = -0.3 + Math.sin(a) * style.span * 0.52;
        quad([-0.14, hubY, -0.3], [0.14, hubY, -0.3], [ex, hubY + Math.sin(a) * 0.35, ez], [ex * 0.98, hubY + Math.sin(a) * 0.35, ez], dark, alpha * 0.85);
      }
    }

    // Tailplane + fin(s).
    const tailZ = -len * 0.46;
    wing(style.tail === 't-tail' ? 2.5 : 0.78, tailZ, style.span * 0.36, chord * 0.55, 0.5, trim, accent);
    const fin = (xOff) => {
      quad([xOff - 0.09, 0.6, tailZ + 1.15], [xOff - 0.09, 0.6, tailZ - 0.75], [xOff - 0.09, 2.35, tailZ - 0.55], [xOff - 0.09, 2.1, tailZ + 0.55], accent);
      quad([xOff + 0.09, 0.6, tailZ - 0.75], [xOff + 0.09, 0.6, tailZ + 1.15], [xOff + 0.09, 2.1, tailZ + 0.55], [xOff + 0.09, 2.35, tailZ - 0.55], accent);
      quad([xOff - 0.09, 2.1, tailZ + 0.55], [xOff - 0.09, 2.35, tailZ - 0.55], [xOff + 0.09, 2.35, tailZ - 0.55], [xOff + 0.09, 2.1, tailZ + 0.55], trim);
    };
    if (style.tail === 'twin-fin') { fin(-style.span * 0.17); fin(style.span * 0.17); }
    else fin(0);

    // Engines and propellers / jet exhaust.
    const propDisc = (cx, cy, cz, radius) => {
      const pts = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        pts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, cz]);
      }
      face(pts, [226, 232, 238], alpha * (0.13 + (plane.throttle || 0) * 0.1));
      const pa = plane.propAngle || 0;
      for (const off of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const a = pa + off;
        quad([cx - 0.09, cy, cz + 0.05], [cx + 0.09, cy, cz + 0.05],
          [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, cz + 0.05], [cx + Math.cos(a) * radius * 0.96, cy + Math.sin(a) * radius * 0.96, cz + 0.05],
          dark, alpha * 0.55);
      }
      quad([cx - 0.24, cy - 0.24, cz + 0.34], [cx + 0.24, cy - 0.24, cz + 0.34], [cx + 0.1, cy + 0.1, cz + 0.72], [cx - 0.1, cy + 0.1, cz + 0.72], accent);
    };
    if (style.jet) {
      quad([-0.55, -0.5, len * 0.34], [0.55, -0.5, len * 0.34], [0.5, 0.28, len * 0.34], [-0.5, 0.28, len * 0.34], dark);
      const glow = 0.35 + (plane.throttle || 0) * 0.65;
      const exhaust = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        exhaust.push([Math.cos(a) * 0.42, 0.28 + Math.sin(a) * 0.42, -len * 0.52]);
      }
      face(exhaust, mixColor([70, 90, 120], [255, 160, 70], glow), alpha * 0.95);
    } else if (style.twin) {
      for (const side of [-1, 1]) {
        const ex = side * style.span * 0.21;
        const ey = style.wingY - 0.55, ez = style.wingZ + chord * 0.42;
        quad([ex - 0.52, ey - 0.52, ez + 1.5], [ex + 0.52, ey - 0.52, ez + 1.5], [ex + 0.52, ey + 0.52, ez + 1.5], [ex - 0.52, ey + 0.52, ez + 1.5], trim);
        quad([ex - 0.52, ey + 0.52, ez + 1.5], [ex + 0.52, ey + 0.52, ez + 1.5], [ex + 0.42, ey + 0.42, ez - 2.4], [ex - 0.42, ey + 0.42, ez - 2.4], body);
        quad([ex - 0.52, ey - 0.52, ez + 1.5], [ex - 0.42, ey - 0.42, ez - 2.4], [ex - 0.42, ey + 0.42, ez - 2.4], [ex - 0.52, ey + 0.52, ez + 1.5], shadeColor(body, 0.85));
        quad([ex + 0.52, ey - 0.52, ez + 1.5], [ex + 0.52, ey + 0.52, ez + 1.5], [ex + 0.42, ey + 0.42, ez - 2.4], [ex + 0.42, ey - 0.42, ez - 2.4], shadeColor(body, 0.85));
        propDisc(ex, ey, ez + 1.72, 1.72);
      }
    } else if (style.rotor) {
      propDisc(0, 0.75, -len * 0.34, 1.45); // pusher prop
    } else {
      propDisc(0, 0.14, len * 0.52, clamp(len * 0.17, 1.25, 1.8));
    }

    // Tanker belly tank, floats, gear.
    if (style.bellyTank) {
      quad([-0.95, -1.55, len * 0.2], [0.95, -1.55, len * 0.2], [0.8, -1.35, -len * 0.26], [-0.8, -1.35, -len * 0.26], accent);
      quad([-0.95, -1.55, len * 0.2], [-0.8, -1.35, -len * 0.26], [-0.8, -0.55, -len * 0.26], [-0.95, -0.6, len * 0.2], shadeColor(accent, 0.85));
      quad([0.95, -1.55, len * 0.2], [0.95, -0.6, len * 0.2], [0.8, -0.55, -len * 0.26], [0.8, -1.35, -len * 0.26], shadeColor(accent, 0.85));
    }
    if (aircraft.floats) {
      for (const side of [-1, 1]) {
        const fx = side * 1.55;
        quad([fx - 0.42, -2.5, len * 0.34], [fx + 0.42, -2.5, len * 0.34], [fx + 0.42, -2.5, -len * 0.3], [fx - 0.42, -2.5, -len * 0.3], trim);
        quad([fx - 0.42, -1.85, len * 0.3], [fx + 0.42, -1.85, len * 0.3], [fx + 0.42, -1.85, -len * 0.3], [fx - 0.42, -1.85, -len * 0.3], accent);
        quad([fx - 0.42, -2.5, len * 0.34], [fx - 0.42, -1.85, len * 0.3], [fx + 0.42, -1.85, len * 0.3], [fx + 0.42, -2.5, len * 0.34], trim);
        quad([fx - 0.1, -1.85, len * 0.18], [fx + 0.1, -1.85, len * 0.18], [side * 0.5, -0.7, len * 0.1], [side * 0.5, -0.7, len * 0.2], dark);
        quad([fx - 0.1, -1.85, -len * 0.16], [fx + 0.1, -1.85, -len * 0.16], [side * 0.5, -0.7, -len * 0.2], [side * 0.5, -0.7, -len * 0.1], dark);
      }
    } else if (plane.gearDown !== false) {
      for (const side of [-1, 1]) {
        const gx = side * 1.25;
        quad([gx - 0.11, -2.05, 0.55], [gx + 0.11, -2.05, 0.55], [side * 0.62, -0.75, 0.35], [side * 0.62, -0.75, 0.62], dark);
        const wheel = [];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU;
          wheel.push([gx, -2.15 + Math.sin(a) * 0.44, 0.55 + Math.cos(a) * 0.44]);
        }
        face(wheel, [30, 32, 38]);
      }
      quad([-0.1, -1.95, len * 0.36], [0.1, -1.95, len * 0.36], [0.08, -0.8, len * 0.34], [-0.08, -0.8, len * 0.34], dark);
      const noseWheel = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        noseWheel.push([0, -2.05 + Math.sin(a) * 0.36, len * 0.36 + Math.cos(a) * 0.36]);
      }
      face(noseWheel, [30, 32, 38]);
    }

    // Navigation lights: red left, green right, white tail — always lit,
    // brightest after dark.
    const lampBoost = 0.55 + scene.palette.lamps * 0.45;
    const navLight = (lx, ly, lz, color) => {
      const s = this.project(L(lx, ly, lz));
      if (!s) return;
      const r = clamp(s.scale * 0.55, 1.6, 9) * lampBoost;
      this.drawList.push({
        depth: s.z - 2, alpha: 0.9, color,
        screen: [[s.x - r, s.y - r], [s.x + r, s.y - r], [s.x + r, s.y + r], [s.x - r, s.y + r]],
      });
    };
    navLight(-style.span / 2, style.wingY + 0.2, style.wingZ, [255, 70, 60]);
    navLight(style.span / 2, style.wingY + 0.2, style.wingZ, [80, 255, 140]);
    navLight(0, 0.8, -len * 0.52, [255, 252, 240]);
  }

  // ------------------------------------------------------- clouds & birds
  drawClouds(scene) {
    const ctx = this.ctx;
    const cover = scene.weather.cloudCover;
    const dark = scene.palette.stars > 0.5 ? 0.32 : 1 - cover * 0.34;
    const base = shadeColor(mixColor([255, 252, 248], scene.palette.skyHorizon, 0.24), dark);
    const shadow = shadeColor(base, 0.72);
    const items = [];
    for (const cloud of this.scenery.clouds) {
      if (cloud.seed > cover + 0.18) continue;
      // Clouds drift with the wind and wrap around the world.
      const drift = scene.time * (3 + scene.weather.windMs * 0.9);
      let x = cloud.x + drift;
      x = ((x + 9000) % 18000) - 9000;
      const depth = this.depthOf(x, cloud.y, cloud.z);
      if (depth > 15000) continue;
      const s = this.project(v3(x, cloud.y, cloud.z));
      if (!s) continue;
      items.push({ s, cloud, depth });
    }
    items.sort((a, b) => b.depth - a.depth);
    for (const { s, cloud } of items) {
      const w = cloud.s * s.scale;
      if (w < 14 || s.x < -w || s.x > this.W + w || s.y < -w * 0.5 || s.y > this.H + w * 0.5) continue;
      const alpha = clamp(0.5 - s.z / 26000, 0.1, 0.5) * (0.55 + cover * 0.6);
      for (let i = 0; i < 7; i++) {
        const ox = (hash2(cloud.seed * 997, i) - 0.5) * w * 1.15;
        const oy = (hash2(i, cloud.seed * 613) - 0.5) * w * 0.2;
        const r = w * (0.2 + hash2(i * 7, cloud.seed * 331) * 0.22);
        ctx.beginPath();
        ctx.ellipse(s.x + ox, s.y + oy + r * 0.24, r, r * 0.52, 0, 0, TAU);
        ctx.fillStyle = rgb(shadow, alpha * 0.8);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(s.x + ox, s.y + oy, r, r * 0.55, 0, 0, TAU);
        ctx.fillStyle = rgb(base, alpha);
        ctx.fill();
      }
    }
  }

  drawBirds(scene) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(30,38,48,0.85)';
    ctx.lineWidth = 1.7;
    for (const flock of this.scenery.flocks) {
      for (let i = 0; i < flock.count; i++) {
        const a = scene.time * flock.speed + flock.phase + i * 0.16;
        const x = flock.cx + Math.cos(a) * flock.r + (i % 3) * 22;
        const z = flock.cz + Math.sin(a) * flock.r + Math.floor(i / 3) * 26;
        const y = flock.y + Math.sin(scene.time * 0.8 + i) * 9;
        const s = this.project(v3(x, y, z));
        if (!s || s.z > 3200) continue;
        const w = clamp(s.scale * 3.4, 2, 15);
        const flap = Math.sin(scene.time * 9 + i * 1.9) * w * 0.55;
        ctx.beginPath();
        ctx.moveTo(s.x - w, s.y - flap);
        ctx.quadraticCurveTo(s.x - w * 0.35, s.y + w * 0.22, s.x, s.y);
        ctx.quadraticCurveTo(s.x + w * 0.35, s.y + w * 0.22, s.x + w, s.y - flap);
        ctx.stroke();
      }
    }
  }

  // ------------------------------------------------------------ particles
  drawParticles(scene) {
    const ctx = this.ctx;
    const items = [];
    for (const p of scene.particles.items) {
      if (!p.alive) continue;
      const s = this.project(v3(p.x, p.y, p.z));
      if (!s) continue;
      items.push({ p, s });
    }
    items.sort((a, b) => b.s.z - a.s.z);
    for (const { p, s } of items) {
      const lifeT = p.life / p.maxLife;
      const r = clamp(p.size * s.scale, 0.7, 190);
      const alpha = p.alpha * clamp(lifeT * 1.6, 0, 1);
      if (p.kind === 'streak') {
        ctx.strokeStyle = rgb(p.color, alpha);
        ctx.lineWidth = clamp(r * 0.16, 0.6, 2.4);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - p.vx * s.scale * 0.06, s.y + p.vy * s.scale * 0.06);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, TAU);
        ctx.fillStyle = rgb(p.color, alpha);
        ctx.fill();
      }
    }
  }

  drawRain(scene) {
    const rain = scene.weather.rain;
    if (rain <= 0.02) return;
    const ctx = this.ctx;
    ctx.strokeStyle = `rgba(205,225,245,${0.34 * rain})`;
    ctx.lineWidth = 1.1;
    const count = Math.floor(190 * rain);
    const windSlant = scene.weather.windMs * 0.7;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const x = (hash2(i, Math.floor(scene.time * 24)) * (this.W + 120)) - 60;
      const y = (hash2(Math.floor(scene.time * 24), i) * (this.H + 80)) - 40;
      ctx.moveTo(x, y);
      ctx.lineTo(x - windSlant, y + 17);
    }
    ctx.stroke();
  }

  // ---------------------------------------------------------------- frame
  render(scene) {
    this.computeCamera(scene);
    const az = scene.palette.sunAz * DEG, el = scene.palette.sunEl * DEG;
    scene.sunDir = norm(v3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)));
    this.drawSky(scene);
    this.drawClouds(scene);
    this.drawTerrain(scene);
    this.drawRunways(scene);
    this.drawHouses(scene);
    this.drawTrees(scene);
    this.drawLighthouses(scene);
    this.drawBoatsAndBuoys(scene);
    this.drawObjectives(scene);
    if (scene.lead) this.drawAircraft(scene.lead.plane, scene.lead.aircraft, scene.lead.paint, scene);
    if (scene.ghost) this.drawAircraft(scene.ghost.plane, scene.aircraft, scene.paint, scene, { alpha: 0.34, ghost: true });
    if (scene.cameraMode !== 'cockpit' && !scene.hidePlane) {
      this.drawAircraft(scene.plane, scene.aircraft, scene.paint, scene);
    }
    this.flushDrawList();
    this.drawParticles(scene);
    this.drawBirds(scene);
    this.drawRain(scene);
    // Soft vignette for depth.
    const ctx = this.ctx;
    const vg = ctx.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.52, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(4,10,20,0.26)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.W, this.H);
  }
}
