// world.js — the Ember Archipelago itself: a seeded volcanic island chain
// in a turquoise sea, with harbour towns, lighthouse rocks, grass strips,
// a smoking volcano and the weather that rolls over all of it.
//
// The terrain is an analytic heightfield: heightAt(x, z) can be asked
// anywhere, any time, with no stored grid. The renderer samples it into
// a mesh around the camera; the flight model samples it for ground
// collision, water landings and landing judgement.

import { clamp, lerp, smoothstep, fbm, makeRng, mixColor, gradientStops, DEG } from './util.js';

// ---------------------------------------------------------------- islands
// x/z in metres (x east, z south), r = dry-land radius, h = summit height.
export const ISLANDS = [
  { name: 'Mount Emberfall', x: 200, z: -2700, r: 2500, h: 820, volcano: true, seed: 11 },
  { name: 'Port Saffron Isle', x: -3600, z: 1700, r: 2050, h: 240, seed: 23 },
  { name: 'Ternwick', x: 2900, z: 2500, r: 1650, h: 285, seed: 37 },
  { name: 'Gullrest', x: -1000, z: 3600, r: 1250, h: 145, seed: 41 },
  { name: 'Cinder Cay', x: 4100, z: -500, r: 1150, h: 175, seed: 53 },
  { name: 'Brineholm', x: 1300, z: 950, r: 950, h: 105, seed: 67 },
  { name: 'Mistral Rock', x: -4500, z: -1500, r: 1050, h: 340, seed: 71 },
  { name: 'Palmreach', x: 800, z: -5600, r: 1400, h: 190, seed: 83 },
  { name: 'Widow’s Tooth', x: -2100, z: -900, r: 620, h: 210, seed: 97 },
  { name: 'Sister Lumen', x: 5200, z: 1700, r: 760, h: 130, seed: 103 },
  { name: 'Kelpbank', x: -5600, z: 3300, r: 900, h: 80, seed: 109 },
  { name: 'Ashfall Minor', x: -1500, z: -4300, r: 850, h: 260, seed: 127 },
  { name: 'Tidepool Islets', x: 2400, z: -1600, r: 700, h: 55, seed: 131 },
  { name: 'Far Lantern', x: 5800, z: -3200, r: 820, h: 150, seed: 139 },
];

// Flattened discs: towns, strips and harbour aprons are graded flat so
// buildings sit level and runways are landable.
const FLATS = [
  { x: -4050, z: 1350, r: 620, y: 16 },   // Port Saffron town
  { x: -3300, z: 2150, r: 1080, y: 22 },  // Port Saffron runway + approach
  { x: 2550, z: 2150, r: 560, y: 18 },    // Ternwick town
  { x: 3250, z: 2850, r: 1020, y: 30 },   // Ternwick runway + approach
  { x: -1150, z: 3450, r: 640, y: 14 },   // Gullrest strip + village
  { x: 4050, z: -350, r: 680, y: 20 },    // Cinder Cay strip
  { x: 1150, z: 800, r: 480, y: 12 },     // Brineholm harbour town
  { x: 950, z: -5450, r: 520, y: 15 },    // Palmreach village
];

function islandHeight(isl, x, z) {
  const dx = x - isl.x, dz = z - isl.z;
  const d = Math.hypot(dx, dz);
  const reach = isl.r * 1.55;
  if (d >= reach) return -60;
  const t = d / reach;
  let profile;
  if (isl.volcano) {
    profile = Math.pow(1 - t, 1.12);
    // Crater bowl with a raised rim, lava lake at its heart.
    if (d < 340) profile -= 0.16 * (1 - d / 340);
    if (d < 150) profile -= 0.05 * (1 - d / 150);
  } else {
    profile = Math.pow(Math.max(0, 1 - t * t), 1.3);
  }
  let h = -34 + (isl.h + 34) * profile;
  if (h > 2) {
    const n = fbm(x * 0.00055 + isl.seed, z * 0.00055 - isl.seed, 4);
    const ridge = fbm(x * 0.0021 - isl.seed, z * 0.0021 + isl.seed, 3);
    h *= 0.86 + 0.3 * n;
    h += (ridge - 0.5) * Math.min(46, h * 0.22);
  }
  return h;
}

export function heightAt(x, z) {
  let h = -34 + fbm(x * 0.0004 + 9, z * 0.0004 - 4, 3) * 10; // sea floor
  for (const isl of ISLANDS) {
    const ih = islandHeight(isl, x, z);
    if (ih > h) h = ih;
  }
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r) {
      const t = smoothstep(f.r, f.r * 0.55, d);
      h = lerp(h, f.y, t);
    }
  }
  return h;
}

export function slopeAt(x, z) {
  const e = 26;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

export function isWater(x, z) { return heightAt(x, z) < 0.4; }

// ------------------------------------------------------------------ places
export const PLACES = {
  portSaffron: { name: 'Port Saffron', x: -4050, z: 1350 },
  saffronStrip: { name: 'Saffron Field', x: -3300, z: 2150 },
  ternwick: { name: 'Ternwick', x: 2550, z: 2150 },
  ternwickStrip: { name: 'Ternwick Strip', x: 3250, z: 2850 },
  gullrest: { name: 'Gullrest', x: -1150, z: 3450 },
  cinderCay: { name: 'Cinder Cay', x: 4050, z: -350 },
  brineholm: { name: 'Brineholm', x: 1150, z: 800 },
  palmreach: { name: 'Palmreach', x: 950, z: -5450 },
  volcano: { name: 'Mount Emberfall', x: 200, z: -2700 },
  mistral: { name: 'Mistral Rock', x: -4500, z: -1500 },
  widowsTooth: { name: 'Widow’s Tooth', x: -2100, z: -900 },
  sisterLumen: { name: 'Sister Lumen', x: 5200, z: 1700 },
  farLantern: { name: 'Far Lantern', x: 5800, z: -3200 },
  kelpbank: { name: 'Kelpbank', x: -5600, z: 3300 },
};

// heading = compass direction of the runway centreline (landing either way).
export const RUNWAYS = [
  { id: 'saffron', name: 'Saffron Field 09/27', x: -3300, z: 2150, heading: 90, length: 980, width: 46, elev: 22, surface: 'asphalt', ils: true },
  { id: 'ternwick', name: 'Ternwick 03/21', x: 3250, z: 2850, heading: 30, length: 860, width: 42, elev: 30, surface: 'asphalt', ils: true },
  { id: 'gullrest', name: 'Gullrest Grass 14/32', x: -1150, z: 3450, heading: 140, length: 640, width: 38, elev: 14, surface: 'grass', ils: false },
  { id: 'cinder', name: 'Cinder Cay 36/18', x: 4050, z: -350, heading: 0, length: 720, width: 40, elev: 20, surface: 'gravel', ils: false },
];

export function runwayEnds(rw) {
  const h = rw.heading * DEG;
  const fx = Math.sin(h), fz = -Math.cos(h);
  return {
    a: { x: rw.x - fx * rw.length / 2, z: rw.z - fz * rw.length / 2 },
    b: { x: rw.x + fx * rw.length / 2, z: rw.z + fz * rw.length / 2 },
    fx, fz,
  };
}

// Local runway coordinates: along (m from centre, +heading dir), across.
export function runwayLocal(rw, x, z) {
  const { fx, fz } = runwayEnds(rw);
  const dx = x - rw.x, dz = z - rw.z;
  return { along: dx * fx + dz * fz, across: dx * -fz + dz * fx };
}

export function nearestRunway(x, z) {
  let best = null, bestD = Infinity;
  for (const rw of RUNWAYS) {
    const d = Math.hypot(x - rw.x, z - rw.z);
    if (d < bestD) { bestD = d; best = rw; }
  }
  return { runway: best, distance: bestD };
}

export const TOWNS = [
  { name: 'Port Saffron', x: -4050, z: 1350, r: 430, houses: 90, harbour: { x: -4620, z: 1180 } },
  { name: 'Ternwick', x: 2550, z: 2150, r: 380, houses: 66, harbour: { x: 2050, z: 1850 } },
  { name: 'Brineholm', x: 1150, z: 800, r: 330, houses: 48, harbour: { x: 760, z: 560 } },
  { name: 'Gullrest Village', x: -1400, z: 3300, r: 260, houses: 34, harbour: { x: -1750, z: 3050 } },
  { name: 'Palmreach', x: 950, z: -5450, r: 300, houses: 40, harbour: { x: 620, z: -5750 } },
  { name: 'Cinder Cay Camp', x: 3850, z: -620, r: 220, houses: 22, harbour: { x: 3550, z: -800 } },
];

export const LIGHTHOUSES = [
  { name: 'Mistral Light', x: -4620, z: -1720, phase: 0.0 },
  { name: 'Sister Lumen Light', x: 5350, z: 1500, phase: 2.1 },
  { name: 'Far Lantern Light', x: 5950, z: -3350, phase: 4.0 },
  { name: 'Gullrest Light', x: -1620, z: 3850, phase: 1.2 },
  { name: 'Widow’s Tooth Light', x: -2250, z: -1050, phase: 5.3 },
];

// Wildfire sites used by firefighting missions and free-flight events.
export const FIRE_SITES = [
  { x: 3450, z: 2050, name: 'Ternwick pine ridge' },
  { x: -3050, z: 1150, name: 'Saffron olive terraces' },
  { x: 900, z: -5050, name: 'Palmreach grove' },
  { x: 4300, z: -900, name: 'Cinder Cay scrub' },
];

// ------------------------------------------------------- scenery generation
// Built once at boot from a fixed seed: every pilot flies the same
// archipelago, and screenshots stage against known landmarks.
export function buildScenery() {
  const rng = makeRng(20261220);
  const trees = [];
  for (let i = 0; i < 5200 && trees.length < 1500; i++) {
    const isl = ISLANDS[Math.floor(rng() * ISLANDS.length)];
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * isl.r * 1.28;
    const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
    const h = heightAt(x, z);
    if (h < 5 || h > 330) continue;
    if (slopeAt(x, z) > 0.85) continue;
    let inTown = false;
    for (const t of TOWNS) if (Math.hypot(x - t.x, z - t.z) < t.r * 0.95) inTown = true;
    for (const rw of RUNWAYS) {
      const l = runwayLocal(rw, x, z);
      if (Math.abs(l.along) < rw.length / 2 + 90 && Math.abs(l.across) < 110) inTown = true;
    }
    if (inTown) continue;
    const palm = h < 46 && rng() < 0.55;
    trees.push({ x, z, y: h, s: 0.75 + rng() * 0.9, kind: palm ? 'palm' : (h > 190 ? 'pine' : 'broadleaf'), lean: rng() * 0.16 - 0.08, hue: rng() });
  }

  const houses = [];
  const roofPalette = [[176, 84, 60], [150, 70, 54], [196, 108, 66], [122, 88, 70], [168, 92, 52]];
  const wallPalette = [[242, 232, 214], [238, 220, 192], [230, 206, 178], [246, 240, 228], [224, 196, 170]];
  for (const town of TOWNS) {
    let placed = 0, guard = 0;
    while (placed < town.houses && guard++ < town.houses * 30) {
      const a = rng() * Math.PI * 2;
      const d = Math.pow(rng(), 0.62) * town.r;
      const x = town.x + Math.cos(a) * d, z = town.z + Math.sin(a) * d;
      const h = heightAt(x, z);
      if (h < 3) continue;
      let clash = false;
      for (const o of houses) if (Math.hypot(x - o.x, z - o.z) < 34) { clash = true; break; }
      if (clash) continue;
      houses.push({
        x, z, y: h, w: 15 + rng() * 15, d: 13 + rng() * 13,
        hgt: 8 + rng() * 13, rot: Math.floor(rng() * 4) * Math.PI / 2 + (rng() - 0.5) * 0.35,
        roof: roofPalette[Math.floor(rng() * roofPalette.length)],
        wall: wallPalette[Math.floor(rng() * wallPalette.length)],
        seed: rng(),
      });
      placed++;
    }
  }

  const boats = [];
  for (const town of TOWNS) {
    for (let i = 0; i < 7; i++) {
      const x = town.harbour.x + (rng() - 0.5) * 520;
      const z = town.harbour.z + (rng() - 0.5) * 520;
      if (heightAt(x, z) > -2) continue;
      boats.push({ x, z, rot: rng() * Math.PI * 2, s: 0.8 + rng() * 1.1, sail: rng() < 0.6, hue: rng(), drift: rng() * Math.PI * 2 });
    }
  }
  for (let i = 0; i < 14; i++) {
    const x = (rng() - 0.5) * 12000, z = (rng() - 0.5) * 12000;
    if (heightAt(x, z) > -6) continue;
    boats.push({ x, z, rot: rng() * Math.PI * 2, s: 1.2 + rng() * 1.6, sail: rng() < 0.4, hue: rng(), drift: rng() * Math.PI * 2, underway: true });
  }

  const clouds = [];
  for (let i = 0; i < 110; i++) {
    clouds.push({
      x: (rng() - 0.5) * 17000, z: (rng() - 0.5) * 17000,
      y: 780 + rng() * 620, s: 260 + rng() * 620, seed: rng(), dark: rng(),
    });
  }

  const flocks = [];
  for (let i = 0; i < 6; i++) {
    const isl = ISLANDS[Math.floor(rng() * 8)];
    flocks.push({ cx: isl.x, cz: isl.z, r: 500 + rng() * 700, y: 190 + rng() * 190, phase: rng() * 9, count: 7 + Math.floor(rng() * 7), speed: 0.05 + rng() * 0.04 });
  }

  const buoys = [];
  for (const town of TOWNS) {
    for (let i = 0; i < 5; i++) {
      const x = town.harbour.x + (rng() - 0.5) * 900;
      const z = town.harbour.z + (rng() - 0.5) * 900;
      if (heightAt(x, z) > -2) continue;
      buoys.push({ x, z, phase: rng() * 9, red: i % 2 === 0 });
    }
  }

  const turbines = [];
  for (let i = 0; i < 5; i++) {
    const x = -4450 + i * 210, z = -1250 + Math.sin(i * 1.7) * 160;
    const h = heightAt(x, z);
    if (h > 8) turbines.push({ x, z, y: h, phase: rng() * 9 });
  }

  return { trees, houses, boats, clouds, flocks, buoys, turbines };
}

// ------------------------------------------------------------ sky palettes
// One palette per time of day. sunAz/sunEl in degrees (compass azimuth,
// elevation). The renderer derives light direction, fog and lamp glow.
export const PALETTES = {
  dawn: {
    label: 'Dawn', sunAz: 96, sunEl: 9,
    skyTop: [62, 96, 152], skyMid: [238, 168, 128], skyHorizon: [255, 205, 150],
    sun: [255, 214, 160], fog: [240, 196, 160], fogDensity: 0.000052,
    ambient: 0.52, diffuse: 0.62, stars: 0.12, lamps: 0.75,
    seaShallow: [64, 178, 178], seaDeep: [18, 84, 118], glitter: 0.9,
  },
  day: {
    label: 'Midday', sunAz: 168, sunEl: 57,
    skyTop: [52, 128, 208], skyMid: [126, 192, 238], skyHorizon: [206, 236, 248],
    sun: [255, 248, 224], fog: [196, 226, 242], fogDensity: 0.00004,
    ambient: 0.62, diffuse: 0.72, stars: 0, lamps: 0.12,
    seaShallow: [52, 196, 190], seaDeep: [14, 92, 138], glitter: 0.65,
  },
  golden: {
    label: 'Golden hour', sunAz: 262, sunEl: 13,
    skyTop: [58, 92, 164], skyMid: [244, 158, 104], skyHorizon: [255, 196, 128],
    sun: [255, 196, 120], fog: [246, 192, 148], fogDensity: 0.000055,
    ambient: 0.5, diffuse: 0.68, stars: 0.05, lamps: 0.65,
    seaShallow: [58, 182, 176], seaDeep: [16, 78, 112], glitter: 1.0,
  },
  dusk: {
    label: 'Dusk', sunAz: 278, sunEl: 2,
    skyTop: [34, 48, 104], skyMid: [150, 92, 128], skyHorizon: [252, 152, 96],
    sun: [255, 150, 90], fog: [168, 126, 142], fogDensity: 0.000062,
    ambient: 0.4, diffuse: 0.45, stars: 0.35, lamps: 1.0,
    seaShallow: [40, 128, 142], seaDeep: [12, 54, 88], glitter: 0.8,
  },
  night: {
    label: 'Night', sunAz: 40, sunEl: 38, // moonlight
    skyTop: [6, 12, 34], skyMid: [16, 30, 64], skyHorizon: [38, 58, 96],
    sun: [214, 228, 255], fog: [26, 42, 70], fogDensity: 0.000066,
    ambient: 0.4, diffuse: 0.38, stars: 1.0, lamps: 1.0,
    seaShallow: [18, 62, 88], seaDeep: [6, 26, 52], glitter: 0.45,
  },
  storm: {
    label: 'Storm light', sunAz: 210, sunEl: 34,
    skyTop: [52, 64, 84], skyMid: [96, 110, 128], skyHorizon: [150, 162, 172],
    sun: [220, 226, 232], fog: [138, 150, 162], fogDensity: 0.00011,
    ambient: 0.48, diffuse: 0.34, stars: 0, lamps: 0.7,
    seaShallow: [44, 118, 126], seaDeep: [16, 62, 84], glitter: 0.25,
  },
};

export const WEATHERS = {
  calm: { label: 'Calm', windDeg: 240, windMs: 2.5, gust: 0.6, rain: 0, fogMul: 1, cloudCover: 0.35 },
  breezy: { label: 'Sea breeze', windDeg: 255, windMs: 6.5, gust: 2.2, rain: 0, fogMul: 1.05, cloudCover: 0.5 },
  gusty: { label: 'Gusty front', windDeg: 290, windMs: 10, gust: 5.5, rain: 0.15, fogMul: 1.3, cloudCover: 0.75 },
  storm: { label: 'Storm', windDeg: 315, windMs: 15, gust: 9, rain: 1, fogMul: 1.9, cloudCover: 1 },
};

// Terrain colour by elevation, slope and moisture noise, before lighting
// and fog. Black volcanic sand, white coral beaches, jungle, pine, ash.
const LAND_STOPS = [
  [0.5, [238, 222, 182]],   // coral sand
  [4, [226, 208, 160]],
  [14, [140, 188, 96]],     // coastal grass
  [60, [74, 152, 78]],      // jungle green
  [150, [52, 124, 70]],
  [260, [74, 110, 66]],     // pine belt
  [400, [104, 96, 84]],     // weathered rock
  [560, [86, 76, 74]],      // ash slopes
  [760, [64, 56, 58]],      // summit cinder
];
export function landColor(h, slope, x, z) {
  let c = gradientStops(LAND_STOPS, h);
  const moisture = fbm(x * 0.0011 + 31, z * 0.0011 - 17, 3);
  if (h > 10 && h < 300) c = mixColor(c, [38, 118, 62], clamp((moisture - 0.42) * 1.5, 0, 0.55));
  // Black-sand beaches near the volcano and Cinder Cay.
  const dv = Math.hypot(x - 200, z + 2700);
  if (h < 7 && dv < 3400) c = mixColor(c, [52, 48, 50], clamp((3400 - dv) / 2200, 0, 0.85));
  const dc = Math.hypot(x - 4100, z + 500);
  if (h < 7 && dc < 1500) c = mixColor(c, [60, 54, 52], clamp((1500 - dc) / 1000, 0, 0.7));
  // Exposed rock on steep faces.
  if (slope > 0.55) c = mixColor(c, [112, 100, 92], clamp((slope - 0.55) * 1.6, 0, 0.8));
  // Lava glow inside the crater bowl.
  if (dv < 190 && h > 560) c = mixColor(c, [255, 96, 32], clamp((190 - dv) / 150, 0, 0.9));
  return c;
}
