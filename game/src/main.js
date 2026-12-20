// main.js — Ember Archipelago game orchestration: screens and state
// machine, the mission/contract/trial/endless engines, objective
// checking, lead and rival aircraft, falling crates and water drops,
// particles (volcano smoke, spray, fire, confetti), input, saving,
// achievements and deterministic screenshot staging (?shot=1..4).
//
// Rendering lives in render.js, the panel/HUD in cockpit.js, menus in
// ui.js, the flight model in flight.js, the world in world.js.

import { clamp, lerp, makeRng, bearingDeg, angleDeltaDeg, dist2d, formatClock, DEG, TAU, ParticlePool } from './util.js';
import { heightAt, PLACES, RUNWAYS, PALETTES, WEATHERS, buildScenery, FIRE_SITES } from './world.js';
import { AIRCRAFT, PAINTS, MISSIONS, ACHIEVEMENTS, RADIO, CONTRACT_TEMPLATES } from './data.js';
import { FlightModel } from './flight.js';
import { Renderer } from './render.js';
import { drawHud, drawCockpit } from './cockpit.js';
import * as UI from './ui.js';
import { AudioEngine } from './audio.js';

const SAVE_KEY = 'ember-archipelago-save-v1';
const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

function defaultSave() {
  return {
    coins: 400, owned: ['sparrow'], paint: 'rescue', upgrades: {},
    starsByMission: {}, achievements: [], contractsDone: 0, contractSeed: 7,
    bestTrial: null, bestEndless: 0, ghost: null,
    stats: { missions: 0, contracts: 0, rings: 0, rescues: 0, fires: 0, waterLandings: 0, greased: 0, airSeconds: 0, coinsEarned: 0 },
    settings: { quality: 'high', invertY: false, camera: 'chase', muted: false, volume: 0.8 },
  };
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw);
    const base = defaultSave();
    return { ...base, ...parsed, stats: { ...base.stats, ...(parsed.stats || {}) }, settings: { ...base.settings, ...(parsed.settings || {}) } };
  } catch { return defaultSave(); }
}

class Game {
  constructor() {
    this.save = loadSave();
    this.scenery = buildScenery();
    this.renderer = new Renderer(canvas, this.scenery);
    this.renderer.quality = this.save.settings.quality;
    this.audio = new AudioEngine();
    this.audio.setMuted(this.save.settings.muted);
    this.audio.setVolume(this.save.settings.volume);
    this.particles = new ParticlePool(1100);
    this.screen = 'title';
    this.paused = false;
    this.time = 0;
    this.mouse = { x: -99, y: -99, down: false, dragX: 0 };
    this.keys = new Set();
    this.buttons = [];
    this.selectedMission = 'm01';
    this.selectedAircraft = this.save.owned.includes('sparrow') ? 'sparrow' : this.save.owned[0];
    this.freeSetup = { time: 'golden', weather: 'breezy', start: 'saffron' };
    this.codexPage = 0;
    this.confirmReset = false;
    this.contracts = this.generateContracts();
    this.radio = [];
    this.banner = null;
    this.result = null;
    this.crashReason = '';
    this.session = null;
    this.cameraMode = this.save.settings.camera || 'chase';
    this.camYaw = 0;
    this.shotMode = null;
    this.smokeTimer = 0;
    this.setupDemoFlight();
    this.bindInput();
    this.renderer.resize();
    window.addEventListener('resize', () => this.renderer.resize());
    this.applyShotStaging();
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ------------------------------------------------------------ persistence
  persist() {
    if (this.shotMode) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch { /* private mode */ }
  }
  aircraftById(id) { return AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0]; }
  paint() { return PAINTS.find((p) => p.id === this.save.paint) || PAINTS[0]; }

  // ------------------------------------------------------------- demo world
  // Behind every menu the Albatross circles Emberfall at golden hour.
  setupDemoFlight() {
    this.demoAircraft = this.aircraftById('albatross');
    this.demoPlane = {
      x: 0, y: 640, z: 0, heading: 90, pitch: 0.02, roll: 0.34, speed: 57,
      throttle: 0.72, propAngle: 0, gearDown: true, flaps: 0,
      fuel: 100, maxFuel: 120, hull: 70, maxHull: 70, waterLoad: 0, cargo: 0,
      stalled: false, onGround: false, onWater: false, altitudeAgl: 500,
      airspeedKt: 110, verticalFpm: 0, headingDeg: 90, aircraft: this.demoAircraft,
    };
    this.demoAngle = 2.4;
  }
  updateDemo(dt) {
    this.demoAngle += dt * 0.021;
    const cx = 200, cz = -2700, r = 2750;
    const p = this.demoPlane;
    p.x = cx + Math.cos(this.demoAngle) * r;
    p.z = cz + Math.sin(this.demoAngle) * r;
    p.y = 640 + Math.sin(this.time * 0.24) * 46;
    p.heading = ((Math.atan2(-Math.sin(this.demoAngle), -Math.cos(this.demoAngle)) / DEG) + 360) % 360;
    p.headingDeg = p.heading;
    p.roll = 0.36 + Math.sin(this.time * 0.5) * 0.05;
    p.propAngle += dt * 38;
    this.emitVolcanoSmoke(dt);
    this.particles.update(dt);
  }

  emitVolcanoSmoke(dt) {
    this.smokeTimer -= dt;
    if (this.smokeTimer > 0) return;
    this.smokeTimer = 0.14;
    const rng = Math.random;
    this.particles.spawn({
      x: 200 + (rng() - 0.5) * 130, y: 800, z: -2700 + (rng() - 0.5) * 130,
      vx: 7 + rng() * 5, vy: 26 + rng() * 16, vz: -3 + (rng() - 0.5) * 5,
      life: 7 + rng() * 5, size: 26 + rng() * 30, grow: 15,
      color: [118, 112, 116], alpha: 0.34, kind: 'puff',
    });
    if (rng() < 0.4) {
      this.particles.spawn({
        x: 200 + (rng() - 0.5) * 90, y: 790, z: -2700 + (rng() - 0.5) * 90,
        vx: 5, vy: 18 + rng() * 10, vz: 0,
        life: 2.6, size: 12 + rng() * 12, grow: 8,
        color: [255, 128, 52], alpha: 0.3, kind: 'puff',
      });
    }
  }

  // ----------------------------------------------------------------- input
  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.audio.ensureStarted();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.onKeyPress(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    canvas.addEventListener('mousemove', (e) => {
      const dx = e.clientX - this.mouse.x;
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (this.mouse.down && this.screen === 'flight' && this.cameraMode === 'chase') {
        this.camYaw = clamp(this.camYaw + dx * 0.22, -130, 130);
      }
    });
    canvas.addEventListener('mousedown', (e) => {
      this.audio.ensureStarted();
      this.mouse.down = true;
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      this.handleClick(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    canvas.addEventListener('wheel', (e) => {
      if (this.screen === 'flight' && this.session) {
        this.session.plane.throttle = clamp(this.session.plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
      }
    }, { passive: true });
  }

  onKeyPress(code) {
    if (code === 'KeyM') {
      this.save.settings.muted = !this.save.settings.muted;
      this.audio.setMuted(this.save.settings.muted);
      this.persist();
      this.showBanner(this.save.settings.muted ? '🔇 Sound muted' : '🔊 Sound on', '#ffc45e');
      return;
    }
    if (this.screen === 'flight') {
      const s = this.session;
      if (!s) return;
      if (code === 'Escape' || code === 'KeyP') { this.paused = !this.paused; this.audio.click(); }
      if (this.paused) return;
      if (code === 'KeyC') {
        const modes = ['chase', 'cockpit', 'tower'];
        this.cameraMode = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
        this.camYaw = 0;
        this.showBanner('📷 ' + this.cameraMode[0].toUpperCase() + this.cameraMode.slice(1) + ' view', '#63e6d8');
        this.audio.click();
      }
      if (code === 'KeyF') {
        const f = s.plane.cycleFlaps();
        this.showBanner('Flaps ' + ['UP', 'TAKE-OFF', 'FULL'][f], '#eef6ff');
        this.audio.blip(520, 0.08, 0.05, 'triangle');
      }
      if (code === 'KeyG') {
        if (s.plane.toggleGear()) {
          this.showBanner(s.plane.gearDown ? 'Gear DOWN ▼' : 'Gear UP ▲', s.plane.gearDown ? '#5ee8a8' : '#ffc45e');
          this.audio.blip(340, 0.12, 0.06, 'triangle');
        }
      }
      if (code === 'KeyB' || code === 'Space') this.dropLoad();
      if (code === 'KeyR' && s.plane.crashed) this.restartSession();
    } else if (this.screen === 'gameover' && code === 'KeyR') {
      this.restartSession();
    } else if (code === 'Escape') {
      if (this.screen !== 'title') this.goScreen('title');
    } else if (code === 'Enter' && this.screen === 'title') {
      this.goScreen('campaign');
    }
  }

  flightInput() {
    const k = this.keys;
    const invert = this.save.settings.invertY;
    let pitch = 0;
    if (k.has('ArrowUp')) pitch += invert ? -1 : 1;
    if (k.has('ArrowDown')) pitch += invert ? 1 : -1;
    let roll = 0;
    if (k.has('ArrowLeft')) roll -= 1;
    if (k.has('ArrowRight')) roll += 1;
    let rudder = 0;
    if (k.has('KeyA')) rudder -= 1;
    if (k.has('KeyD')) rudder += 1;
    let throttleDelta = 0;
    if (k.has('KeyW') || k.has('ShiftLeft') || k.has('ShiftRight')) throttleDelta += 0.55;
    if (k.has('KeyS') || k.has('ControlLeft') || k.has('ControlRight')) throttleDelta -= 0.55;
    this.inputPitch = pitch;
    this.inputRoll = roll;
    return { pitch, roll, rudder, throttleDelta, brake: k.has('Space') && this.session?.plane.onGround };
  }

  // --------------------------------------------------------------- screens
  goScreen(screen) {
    this.screen = screen;
    this.paused = false;
    this.confirmReset = false;
    this.audio.click();
    if (screen === 'title' || screen === 'campaign' || screen === 'hangar') this.audio.startPad();
    statusEl.textContent = 'Ember Archipelago — ' + screen;
  }

  handleClick(x, y) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        this.activate(b.id);
        return;
      }
    }
  }

  activate(id) {
    this.audio.ensureStarted();
    const [verb, arg] = id.split(/:(.+)/);
    switch (verb) {
      case 'nav': this.goScreen(arg); break;
      case 'mission': {
        this.selectedMission = arg;
        const mission = MISSIONS.find((m) => m.id === arg);
        if (mission && this.save.owned.includes(mission.aircraft)) this.selectedAircraft = mission.aircraft;
        this.goScreen('briefing');
        break;
      }
      case 'brief-aircraft': case 'free-aircraft': case 'select-aircraft':
        this.selectedAircraft = arg; this.audio.click(); break;
      case 'buy-aircraft': {
        const aircraft = this.aircraftById(arg);
        if (this.save.coins >= aircraft.price && !this.save.owned.includes(arg)) {
          this.save.coins -= aircraft.price;
          this.save.owned.push(arg);
          this.selectedAircraft = arg;
          this.audio.fanfare();
          if (this.save.owned.length >= 4) this.unlock('collector');
          this.persist();
        } else this.audio.deny();
        break;
      }
      case 'paint': this.save.paint = arg; this.audio.click(); this.persist(); break;
      case 'upgrade': {
        const upgrade = { engine: [250, 550, 1100], armour: [200, 450, 900], tank: [200, 500, 1000], avionics: [300, 650, 1200] }[arg];
        const level = this.save.upgrades[arg] || 0;
        if (upgrade && level < 3 && this.save.coins >= upgrade[level]) {
          this.save.coins -= upgrade[level];
          this.save.upgrades[arg] = level + 1;
          this.audio.chime();
          this.persist();
        } else this.audio.deny();
        break;
      }
      case 'free-time': this.freeSetup.time = arg; this.audio.click(); break;
      case 'free-weather': this.freeSetup.weather = arg; this.audio.click(); break;
      case 'free-start': this.freeSetup.start = arg; this.audio.click(); break;
      case 'codex': this.codexPage = Number(arg); this.audio.click(); break;
      case 'contract': this.startContract(this.contracts[Number(arg)]); break;
      case 'refresh-contracts':
        this.save.contractSeed += 1;
        this.contracts = this.generateContracts();
        this.audio.click(); this.persist();
        break;
      case 'setting': this.applySetting(arg); break;
      case 'start-mission': this.startMission(this.selectedMission); break;
      case 'start-free': this.startFreeFlight(); break;
      case 'start-trial': this.startTrial(); break;
      case 'start-endless': this.startEndless(); break;
      case 'next-mission': if (this.result?.nextMission) { this.selectedMission = this.result.nextMission; const m = MISSIONS.find((x) => x.id === this.selectedMission); if (m && this.save.owned.includes(m.aircraft)) this.selectedAircraft = m.aircraft; this.goScreen('briefing'); } break;
      case 'replay': case 'restart': this.restartSession(); break;
      case 'resume': this.paused = false; this.audio.click(); break;
      case 'quit-title': this.session = null; this.goScreen('title'); break;
      default: break;
    }
  }

  applySetting(arg) {
    const s = this.save.settings;
    if (arg === 'quality') {
      const order = ['low', 'medium', 'high'];
      s.quality = order[(order.indexOf(s.quality) + 1) % order.length];
      this.renderer.quality = s.quality;
    } else if (arg === 'invertY') s.invertY = !s.invertY;
    else if (arg === 'camera') {
      const order = ['chase', 'cockpit', 'tower'];
      s.camera = order[(order.indexOf(s.camera) + 1) % order.length];
      this.cameraMode = s.camera;
    } else if (arg === 'muted') {
      s.muted = !s.muted;
      this.audio.setMuted(s.muted);
    } else if (arg === 'vol-up') { s.volume = clamp(s.volume + 0.1, 0, 1); this.audio.setVolume(s.volume); }
    else if (arg === 'vol-down') { s.volume = clamp(s.volume - 0.1, 0, 1); this.audio.setVolume(s.volume); }
    else if (arg === 'reset') {
      if (!this.confirmReset) { this.confirmReset = true; this.audio.deny(); return; }
      this.save = defaultSave();
      this.contracts = this.generateContracts();
      this.selectedAircraft = 'sparrow';
      this.confirmReset = false;
      this.audio.fanfare();
    }
    this.audio.click();
    this.persist();
  }

  // -------------------------------------------------------------- contracts
  generateContracts() {
    const rng = makeRng(9000 + this.save.contractSeed * 131);
    const placeKeys = Object.keys(PLACES).filter((k) => !k.includes('Strip'));
    const times = ['dawn', 'day', 'golden', 'dusk', 'night'];
    const weathers = ['calm', 'breezy', 'gusty'];
    const contracts = [];
    for (let i = 0; i < 6; i++) {
      let template = CONTRACT_TEMPLATES[Math.floor(rng() * CONTRACT_TEMPLATES.length)];
      if (template.kind === 'fire' && !this.save.owned.includes('tanker')) template = CONTRACT_TEMPLATES[0];
      const place = PLACES[placeKeys[Math.floor(rng() * placeKeys.length)]];
      const reward = Math.round((template.reward[0] + rng() * (template.reward[1] - template.reward[0])) / 10) * 10;
      contracts.push({
        kind: template.kind,
        title: template.title.replace('{to}', place.name),
        desc: template.desc.replace('{to}', place.name),
        place, reward,
        time: times[Math.floor(rng() * times.length)],
        weather: weathers[Math.floor(rng() * weathers.length)],
      });
    }
    return contracts;
  }

  // ----------------------------------------------------------- session setup
  newSession(kind, opts) {
    const aircraft = this.aircraftById(opts.aircraftId || this.selectedAircraft);
    const plane = new FlightModel(aircraft, this.save.upgrades);
    plane.reset(opts.start);
    const dropCount = (opts.objectives || []).filter((o) => o.t === 'drop').length;
    plane.cargo = Math.max(aircraft.capacity, dropCount);
    if (opts.waterLoad) plane.waterLoad = opts.waterLoad;
    this.session = {
      kind, aircraft, plane,
      title: opts.title,
      mission: opts.mission || null,
      contract: opts.contract || null,
      objectives: (opts.objectives || []).map((o) => ({ ...o })),
      objIndex: 0, timer: 0, score: opts.score ?? null,
      paletteKey: opts.time || 'day', weatherKey: opts.weather || 'calm',
      fires: [], drops: [], raft: null, lead: null, rival: null, ghost: null,
      hold: 0, combo: 0, endlessTimeLeft: opts.endlessTimeLeft || null,
      ghostRec: [], ghostTimer: 0, finished: false, crashTimer: 0,
      radioWarned: false, hardLanding: false, par: opts.par || null,
      reward: opts.reward || 0, debrief: opts.debrief || '',
      seedRng: makeRng(opts.seed || 4242),
    };
    // Fires and raft from objectives.
    for (const obj of this.session.objectives) {
      if (obj.t === 'fire' && !this.session.fires.some((f) => f.x === obj.x && f.z === obj.z)) {
        this.session.fires.push({ x: obj.x, z: obj.z, intensity: 1 });
      }
      if (obj.t === 'rescue') this.session.raft = { x: obj.x, z: obj.z };
      if (obj.t === 'land') {
        const rw = RUNWAYS.find((r) => r.id === obj.runway) || RUNWAYS[0];
        obj.x = rw.x; obj.z = rw.z; obj.y = rw.elev + 30;
      }
    }
    if (opts.lead) this.session.lead = opts.lead;
    if (opts.rival) this.session.rival = opts.rival;
    this.cameraMode = this.save.settings.camera || 'chase';
    this.camYaw = 0;
    this.paused = false;
    this.screen = 'flight';
    this.audio.stopPad();
    this.radio = [];
    this.pushRadio(RADIO.start[Math.floor(Math.random() * RADIO.start.length)]);
    this.armObjective();
    statusEl.textContent = 'Flying: ' + this.session.title;
  }

  startMission(missionId) {
    const mission = MISSIONS.find((m) => m.id === missionId);
    if (!mission) return;
    const opts = {
      title: mission.title, mission, objectives: mission.objectives,
      start: mission.start, time: mission.time, weather: mission.weather,
      aircraftId: this.selectedAircraft, par: mission.par, reward: mission.reward,
      debrief: mission.debrief,
    };
    if (mission.id === 'm12') {
      opts.lead = this.makeLeadAircraft('albatross', -4150, 820, 430, 120, 46,
        this.circleWaypoints(-3300, 500, 1550, 430, 10));
    }
    if (mission.id === 'm13') {
      opts.rival = this.makeLeadAircraft('dart', 1620, 720, 620, 350, 86,
        [[1200, -900, 700], [1500, -2600, 760], [1100, -4200, 640], [950, -5200, 420], [700, -5650, 120]]);
    }
    this.newSession('mission', opts);
  }

  startContract(contract) {
    if (!contract) return;
    const place = contract.place;
    const start = { x: place.x - 2600, z: place.z + 1400, y: 520, heading: bearingDeg(place.x - 2600, place.z + 1400, place.x, place.z), speed: 52, ground: false };
    const objectives = [];
    const gy = Math.max(30, heightAt(place.x, place.z) + 40);
    if (contract.kind === 'drop') objectives.push({ t: 'drop', x: place.x, z: place.z, y: gy, r: 300, label: 'Drop the crate on the target at ' + place.name + ' (B)' });
    else if (contract.kind === 'photo') objectives.push({ t: 'photo', x: place.x, z: place.z, y: gy, r: 1600, label: 'Photograph ' + place.name });
    else if (contract.kind === 'rescue') objectives.push({ t: 'rescue', x: place.x + 500, z: place.z - 500, y: 26, r: 170, hold: 4, label: 'Hover over the raft — winch the survivor up' });
    else if (contract.kind === 'fire') {
      const site = FIRE_SITES[0];
      objectives.push({ t: 'scoop', label: 'Scoop water from the sea' });
      objectives.push({ t: 'fire', x: site.x, z: site.z, y: 120, r: 340, label: 'Drop water on the fire (B)' });
    } else if (contract.kind === 'rings') {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        objectives.push({ t: 'ring', x: place.x + Math.cos(a) * 1300, z: place.z + Math.sin(a) * 1300, y: 420, r: 110, label: `Ring ${i + 1} of 4 around ${place.name}` });
      }
    } else if (contract.kind === 'land') {
      objectives.push({ t: 'goto', x: place.x, z: place.z, y: 420, r: 700, label: 'Fly to ' + place.name });
    }
    // Every contract ends with a landing at the nearest strip.
    let nearest = RUNWAYS[0], best = Infinity;
    for (const rw of RUNWAYS) {
      const d = dist2d(place.x, place.z, rw.x, rw.z);
      if (d < best) { best = d; nearest = rw; }
    }
    objectives.push({ t: 'land', runway: nearest.id, label: 'Land at ' + nearest.name });
    const aircraftId = contract.kind === 'fire' ? 'tanker' : this.selectedAircraft;
    this.newSession('contract', {
      title: contract.title, contract, objectives, start,
      time: contract.time, weather: contract.weather, aircraftId,
      reward: contract.reward, par: 480,
      debrief: 'Contract paid in full. The board already has more work with your name on it.',
    });
  }

  startFreeFlight() {
    const starts = {
      saffron: { x: -3720, z: 2150, y: 24, heading: 90, speed: 0, ground: true },
      ternwick: { x: 3250 - Math.sin(30 * DEG) * 340, z: 2850 + Math.cos(30 * DEG) * 340, y: 32, heading: 30, speed: 0, ground: true },
      harbour: { x: -4700, z: 1250, y: 2, heading: 120, speed: 0, ground: true, water: true },
      volcano: { x: -1900, z: -2700, y: 980, heading: 90, speed: 62, ground: false },
    };
    this.newSession('free', {
      title: 'Free Flight', objectives: [], start: starts[this.freeSetup.start],
      time: this.freeSetup.time, weather: this.freeSetup.weather,
    });
  }

  trialCourse() {
    const rings = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.4;
      rings.push({
        t: 'ring', x: 200 + Math.cos(a) * 2150, z: -2700 + Math.sin(a) * 2150,
        y: 760 + Math.sin(i * 1.7) * 170, r: 125, label: `Trial ring ${i + 1} of 8`,
      });
    }
    return rings;
  }

  startTrial() {
    const course = this.trialCourse();
    const first = course[0];
    this.newSession('trial', {
      title: 'Time Trial — Emberfall Course', objectives: course,
      start: { x: first.x - 1500, z: first.z, y: first.y, heading: 90, speed: 74, ground: false },
      time: 'golden', weather: 'calm', par: this.save.bestTrial || 240,
      debrief: 'The volcano keeps your time. Beat it next run.',
    });
    if (this.save.ghost && this.save.ghost.length) {
      this.session.ghost = { points: this.save.ghost, index: 0 };
    }
  }

  startEndless() {
    this.newSession('endless', {
      title: 'Endless Rings', objectives: [], score: 0, endlessTimeLeft: 50,
      start: { x: -2600, z: 900, y: 520, heading: 70, speed: 58, ground: false },
      time: 'golden', weather: 'breezy',
      debrief: 'The chain ends, the sky remains. Fine flying.',
    });
    this.session.objectives = [this.nextEndlessRing()];
    this.armObjective();
  }

  nextEndlessRing() {
    const s = this.session, plane = s.plane;
    const rng = s.seedRng;
    const bearing = plane.heading + (rng() - 0.5) * 105;
    const dist = 950 + rng() * 650;
    const x = clamp(plane.x + Math.sin(bearing * DEG) * dist, -6800, 6800);
    const z = clamp(plane.z - Math.cos(bearing * DEG) * dist, -6800, 6800);
    const groundY = Math.max(0, heightAt(x, z));
    const y = clamp(plane.y + (rng() - 0.5) * 420, groundY + 130, 1150);
    return { t: 'ring', x, z, y, r: 105, label: 'Endless ring — keep the chain alive' };
  }

  circleWaypoints(cx, cz, r, y, count) {
    const pts = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, y]);
    }
    return pts;
  }

  makeLeadAircraft(aircraftId, x, z, y, heading, speed, waypoints) {
    const aircraft = this.aircraftById(aircraftId);
    return {
      aircraft,
      paint: PAINTS.find((p) => p.id === 'saffron'),
      waypoints, wpIndex: 0, speed,
      plane: {
        x, y, z, heading, pitch: 0, roll: 0, speed, throttle: 0.7,
        propAngle: 0, gearDown: false, flaps: 0, aircraft,
      },
    };
  }

  updateLead(lead, dt) {
    if (!lead) return;
    const p = lead.plane;
    const wp = lead.waypoints[lead.wpIndex % lead.waypoints.length];
    const targetBearing = bearingDeg(p.x, p.z, wp[0], wp[1]);
    const delta = angleDeltaDeg(targetBearing, p.heading);
    const turn = clamp(delta, -26 * dt, 26 * dt);
    p.heading = ((p.heading + turn) % 360 + 360) % 360;
    p.roll = lerp(p.roll, clamp(delta * DEG * 1.4, -0.62, 0.62), dt * 2.2);
    p.y = lerp(p.y, wp[2], dt * 0.5);
    p.pitch = clamp((wp[2] - p.y) * 0.0012, -0.14, 0.14);
    p.x += Math.sin(p.heading * DEG) * lead.speed * dt;
    p.z += -Math.cos(p.heading * DEG) * lead.speed * dt;
    p.propAngle += dt * 40;
    if (dist2d(p.x, p.z, wp[0], wp[1]) < 260) lead.wpIndex++;
  }

  restartSession() {
    const s = this.session;
    if (!s) { this.goScreen('title'); return; }
    if (s.kind === 'mission') this.startMission(s.mission.id);
    else if (s.kind === 'contract') this.startContract(s.contract);
    else if (s.kind === 'trial') this.startTrial();
    else if (s.kind === 'endless') this.startEndless();
    else this.startFreeFlight();
  }

  // -------------------------------------------------------------- objectives
  currentObjective() {
    const s = this.session;
    if (!s || s.objIndex >= s.objectives.length) return null;
    return s.objectives[s.objIndex];
  }

  armObjective() {
    const s = this.session, obj = this.currentObjective();
    if (!s) return;
    s.hold = 0;
    if (!obj) return;
    if (obj.t === 'ring' || obj.t === 'goto') {
      obj.ringHeading = bearingDeg(s.plane.x, s.plane.z, obj.x, obj.z);
    }
    if (obj.t === 'rescue') s.raft = { x: obj.x, z: obj.z };
    if (obj.t === 'takeoff') s.tookOffArmed = s.plane.onGround;
  }

  objectiveTarget() {
    const s = this.session, obj = this.currentObjective();
    if (!obj) return null;
    if (obj.t === 'formation' && s.lead) {
      return { x: s.lead.plane.x, y: s.lead.plane.y, z: s.lead.plane.z, ...obj };
    }
    if (obj.t === 'scoop' || obj.t === 'takeoff') return null;
    return obj;
  }

  completeObjective(message) {
    const s = this.session, obj = this.currentObjective();
    if (!obj) return;
    this.showBanner('✓ ' + (message || obj.label), '#5ee8a8');
    this.audio.chime();
    if (obj.t === 'ring') {
      this.save.stats.rings++;
      if (s.kind === 'endless') {
        s.combo++;
        s.score += 100 + s.combo * 25;
        s.endlessTimeLeft += 9;
        s.objectives = [this.nextEndlessRing()];
        s.objIndex = 0;
        this.armObjective();
        this.persist();
        return;
      }
    }
    if (obj.t === 'rescue') {
      this.save.stats.rescues++;
      this.unlock('lifesaver');
      this.pushRadio(RADIO.rescue[Math.floor(Math.random() * RADIO.rescue.length)]);
      s.raft = null;
    }
    if (obj.t === 'fire') {
      this.save.stats.fires++;
      this.unlock('firefighter');
      this.pushRadio(RADIO.fire[Math.floor(Math.random() * RADIO.fire.length)]);
    }
    if (obj.t === 'formation') this.unlock('formation');
    s.objIndex++;
    if (s.objIndex >= s.objectives.length) {
      this.finishSession();
    } else {
      this.pushRadio(RADIO.objective[Math.floor(Math.random() * RADIO.objective.length)]);
      this.armObjective();
    }
    this.persist();
  }

  checkObjective(dt) {
    const s = this.session, obj = this.currentObjective(), plane = s.plane;
    if (!obj || s.finished) return;
    const avionics = 1 + 0.16 * (this.save.upgrades.avionics || 0);
    switch (obj.t) {
      case 'takeoff':
        if (!plane.onGround && plane.altitudeAgl > 28) this.completeObjective('Airborne — nicely done');
        break;
      case 'ring': case 'goto': {
        const d = Math.hypot(plane.x - obj.x, plane.y - (obj.y ?? plane.y), plane.z - obj.z);
        if (d < (obj.r || 95)) this.completeObjective(obj.t === 'ring' ? 'Through the ring!' : 'On station');
        break;
      }
      case 'photo': {
        const d = dist2d(plane.x, plane.z, obj.x, obj.z);
        const bearing = bearingDeg(plane.x, plane.z, obj.x, obj.z);
        const offNose = Math.abs(angleDeltaDeg(bearing, plane.headingDeg));
        if (d < obj.r * avionics && offNose < 30) {
          this.audio.shutter();
          this.completeObjective('📸 Photograph captured');
        }
        break;
      }
      case 'rescue': {
        const d = dist2d(plane.x, plane.z, obj.x, obj.z);
        const inPosition = d < obj.r * avionics && plane.y < 95 && plane.speed < 21 && !plane.onGround;
        if (inPosition) {
          s.hold += dt / (obj.hold || 4);
          if (Math.random() < dt * 2) this.audio.winch();
          if (s.hold >= 1) this.completeObjective('Survivor winched aboard!');
        } else s.hold = Math.max(0, s.hold - dt * 0.35);
        break;
      }
      case 'formation': {
        if (!s.lead) { this.completeObjective(); break; }
        const d = Math.hypot(plane.x - s.lead.plane.x, plane.y - s.lead.plane.y, plane.z - s.lead.plane.z);
        if (d < 150 * avionics) {
          s.hold += dt / (obj.hold || 26);
          if (s.hold >= 1) this.completeObjective('Formation held — cover shot secured');
        } else s.hold = Math.max(0, s.hold - dt * 0.12);
        break;
      }
      case 'scoop':
        if (plane.waterLoad >= 0.97) this.completeObjective('Tank full — 6,000 litres aboard');
        break;
      case 'land':
        if (plane.onGround && plane.speed < 6.5) {
          const rw = plane.runwayUnder();
          if (rw && rw.id === obj.runway) {
            this.pushRadio(RADIO.land[Math.floor(Math.random() * RADIO.land.length)]);
            this.completeObjective('Down and stopped at ' + rw.name);
          }
        }
        break;
      case 'waterland':
        if (plane.onGround && plane.onWater && plane.speed < 7 && dist2d(plane.x, plane.z, obj.x, obj.z) < obj.r) {
          this.save.stats.waterLandings++;
          if (this.save.stats.waterLandings >= 3) this.unlock('water-baby');
          this.completeObjective('Alighted on the water');
        }
        break;
      default: break; // drop / fire complete via dropLoad + crate landing
    }
  }

  dropLoad() {
    const s = this.session;
    if (!s || s.finished) return;
    const plane = s.plane, obj = this.currentObjective();
    if (plane.aircraft.id === 'tanker' && plane.waterLoad > 0.2) {
      const amount = plane.dropWater();
      // Water plume particles streaming from the belly.
      for (let i = 0; i < 130; i++) {
        this.particles.spawn({
          x: plane.x + (Math.random() - 0.5) * 7, y: plane.y - 3, z: plane.z + (Math.random() - 0.5) * 7,
          vx: Math.sin(plane.heading * DEG) * plane.speed * 0.55 + (Math.random() - 0.5) * 7,
          vy: -7 - Math.random() * 7,
          vz: -Math.cos(plane.heading * DEG) * plane.speed * 0.55 + (Math.random() - 0.5) * 7,
          life: 2.6 + Math.random() * 1.6, size: 3.4 + Math.random() * 4, grow: 7,
          gravity: 8.5, color: [196, 232, 248], alpha: 0.62, kind: 'puff',
        });
      }
      this.audio.splash(true);
      if (obj && obj.t === 'fire') {
        const d = dist2d(plane.x, plane.z, obj.x, obj.z);
        if (d < obj.r + 130 && plane.y < 420) {
          const fire = s.fires.find((f) => f.x === obj.x && f.z === obj.z);
          if (fire) fire.intensity = Math.max(0.06, fire.intensity - amount * 0.95);
          this.completeObjective('Direct hit — steam everywhere!');
          return;
        }
        this.showBanner('Water away — off target', '#ffc45e');
      } else {
        // Dousing a fire outside an objective still counts for the islands.
        for (const fire of s.fires) {
          if (dist2d(plane.x, plane.z, fire.x, fire.z) < 420) fire.intensity = Math.max(0.05, fire.intensity - amount * 0.9);
        }
        this.showBanner('💧 Water dropped', '#63e6d8');
      }
      return;
    }
    if (plane.cargo > 0 && !plane.onGround) {
      plane.dropCargo();
      s.drops.push({
        kind: 'crate', x: plane.x, y: plane.y - 3, z: plane.z,
        vx: Math.sin(plane.heading * DEG) * plane.speed * 0.8,
        vy: -2, vz: -Math.cos(plane.heading * DEG) * plane.speed * 0.8,
        rot: Math.random() * TAU,
      });
      this.audio.blip(300, 0.14, 0.06, 'triangle');
      this.showBanner('📦 Crate away under parachute', '#ffc45e');
    } else {
      this.audio.deny();
      this.showBanner(plane.onGround ? 'Cannot drop on the ground' : 'Nothing aboard to drop', '#ff6a5e');
    }
  }

  updateDrops(dt) {
    const s = this.session;
    if (!s) return;
    const weather = WEATHERS[s.weatherKey];
    for (let i = s.drops.length - 1; i >= 0; i--) {
      const drop = s.drops[i];
      drop.vy = Math.max(drop.vy - 9.8 * dt, -9.5); // parachute terminal rate
      drop.vx *= Math.exp(-0.7 * dt);
      drop.vz *= Math.exp(-0.7 * dt);
      drop.x += (drop.vx + Math.sin((weather.windDeg + 180) * DEG) * weather.windMs * 0.5) * dt;
      drop.z += (drop.vz - Math.cos((weather.windDeg + 180) * DEG) * weather.windMs * 0.5) * dt;
      drop.y += drop.vy * dt;
      const groundY = Math.max(0, heightAt(drop.x, drop.z));
      if (drop.y <= groundY + 2) {
        s.drops.splice(i, 1);
        this.audio.thud(false);
        const obj = this.currentObjective();
        if (obj && obj.t === 'drop') {
          const d = dist2d(drop.x, drop.z, obj.x, obj.z);
          if (d < obj.r) this.completeObjective('Crate on target — bullseye!');
          else this.showBanner(`Crate landed ${Math.round(d)} m from the target`, '#ffc45e');
        }
      }
    }
  }

  // ---------------------------------------------------------------- endings
  unlock(id) {
    if (this.save.achievements.includes(id)) return;
    this.save.achievements.push(id);
    const ach = ACHIEVEMENTS.find((a) => a.id === id);
    if (ach) {
      (this.pendingAchievements = this.pendingAchievements || []).push(ach.name);
      this.showBanner('🏅 ' + ach.name, '#ffc45e');
      this.audio.fanfare();
    }
    this.persist();
  }

  finishSession() {
    const s = this.session;
    if (!s || s.finished) return;
    s.finished = true;
    const plane = s.plane;
    let stars = 1;
    if (s.par && s.timer <= s.par) stars++;
    if (plane.hull / plane.maxHull >= 0.85 && !s.hardLanding) stars++;
    let coins = s.reward;
    if (s.kind === 'mission') {
      const previous = this.save.starsByMission[s.mission.id] || 0;
      if (previous > 0) coins = Math.round(s.reward * 0.35);
      this.save.starsByMission[s.mission.id] = Math.max(previous, stars);
      this.save.stats.missions++;
      this.unlock('first-flight');
      if (stars === 3) this.unlock('three-stars');
      if (s.paletteKey === 'night') this.unlock('night-owl');
      if (s.weatherKey === 'storm') this.unlock('storm-rider');
      if (s.mission.id === 'm16') this.unlock('tourist');
    } else if (s.kind === 'contract') {
      this.save.stats.contracts++;
      this.save.contractsDone++;
      if (this.save.stats.contracts >= 5) this.unlock('contractor');
      if (s.paletteKey === 'night') this.unlock('night-owl');
    } else if (s.kind === 'trial') {
      coins = 240;
      if (!this.save.bestTrial || s.timer < this.save.bestTrial) {
        this.save.bestTrial = Math.round(s.timer * 10) / 10;
        this.save.ghost = s.ghostRec;
        coins = 420;
      }
      stars = s.timer <= (s.par || 240) ? 3 : 2;
    } else if (s.kind === 'endless') {
      coins = Math.round(s.score / 8);
      stars = s.combo >= 20 ? 3 : s.combo >= 10 ? 2 : 1;
      if (s.combo > this.save.bestEndless) this.save.bestEndless = s.combo;
      if (s.combo >= 20) this.unlock('endless-20');
    }
    this.save.coins += coins;
    this.save.stats.coinsEarned += coins;
    const idx = s.mission ? MISSIONS.indexOf(s.mission) : -1;
    const touchdown = plane.touchdown;
    this.result = {
      title: s.title, stars, coins, time: s.timer, par: s.par,
      debrief: s.debrief, at: this.time,
      hull: plane.hull / plane.maxHull * 100,
      landing: touchdown ? `${touchdown.quality} · ${touchdown.sinkFpm} fpm` : (s.kind === 'endless' ? s.combo + ' rings chained' : '—'),
      score: s.kind === 'endless' ? s.score : null,
      nextMission: idx >= 0 && idx < MISSIONS.length - 1 ? MISSIONS[idx + 1].id : null,
      isContract: s.kind === 'contract',
      newAchievements: this.pendingAchievements || [],
    };
    this.pendingAchievements = [];
    this.screen = 'victory';
    this.audio.fanfare();
    // Confetti over the aeroplane.
    for (let i = 0; i < 130; i++) {
      this.particles.spawn({
        x: plane.x + (Math.random() - 0.5) * 60, y: plane.y + 16 + Math.random() * 22, z: plane.z + (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 9, vy: -3 - Math.random() * 5, vz: (Math.random() - 0.5) * 9,
        life: 2.6 + Math.random() * 1.8, size: 1.1 + Math.random() * 1.4, grow: 0,
        color: [[255, 196, 94], [94, 232, 168], [99, 230, 216], [255, 130, 120]][i % 4],
        alpha: 0.95, kind: 'puff',
      });
    }
    this.persist();
    statusEl.textContent = 'Mission complete: ' + s.title;
  }

  crashSession(reason) {
    const s = this.session;
    if (!s || s.finished) return;
    s.finished = true;
    this.crashReason = reason;
    this.screen = 'gameover';
    this.audio.thud(true);
    this.audio.splash(true);
    const plane = s.plane;
    for (let i = 0; i < 90; i++) {
      this.particles.spawn({
        x: plane.x, y: plane.y + 2, z: plane.z,
        vx: (Math.random() - 0.5) * 26, vy: Math.random() * 17, vz: (Math.random() - 0.5) * 26,
        life: 1.6 + Math.random() * 2.2, size: 2 + Math.random() * 4, grow: 6,
        gravity: 5, color: i % 3 ? [255, 140, 60] : [90, 86, 90], alpha: 0.8, kind: 'puff',
      });
    }
    statusEl.textContent = 'Aeroplane down: ' + reason;
  }

  showBanner(text, color = '#5ee8a8') {
    this.banner = { text, at: this.time, color };
  }
  pushRadio(text) {
    this.radio.push({ text, at: this.time });
    if (this.radio.length > 5) this.radio.shift();
  }

  // -------------------------------------------------------------- simulation
  updateFlight(dt) {
    const s = this.session;
    if (!s) return;
    const plane = s.plane;
    const weather = WEATHERS[s.weatherKey];
    s.timer += dt;
    this.save.stats.airSeconds += plane.onGround ? 0 : dt;

    const wasGround = plane.onGround;
    plane.step(dt, this.flightInput(), {
      windDeg: weather.windDeg, windMs: weather.windMs, gust: weather.gust, time: this.time,
    });
    if (plane.justTookOff) { plane.justTookOff = false; this.audio.blip(880, 0.12, 0.05); }
    if (plane.justLanded) {
      plane.justLanded = false;
      const td = plane.touchdown;
      if (td) {
        this.audio.thud(td.quality === 'hard' || td.quality === 'gear-up');
        if (td.onWater) this.audio.splash(false);
        if (td.quality === 'greased') {
          this.save.stats.greased++;
          this.unlock('greased');
          this.showBanner('✨ Greased it — ' + td.sinkFpm + ' fpm', '#5ee8a8');
        } else if (td.quality === 'hard' || td.quality === 'gear-up' || td.quality === 'crosswise') {
          s.hardLanding = true;
          this.showBanner('⚠ ' + td.quality + ' landing — ' + td.sinkFpm + ' fpm', '#ff6a5e');
        } else {
          this.showBanner('Touchdown: ' + td.quality + ' · ' + td.sinkFpm + ' fpm', '#eef6ff');
        }
        if (td.onWater && plane.aircraft.floats) this.save.stats.waterLandings += 0; // counted at objective
      }
    }
    if (plane.atEdge && !s.radioWarned) {
      s.radioWarned = true;
      this.pushRadio('Tower: That is the edge of the chart, Ember flight. Turn back.');
    }
    if (plane.crashed && !s.finished) {
      s.crashTimer += dt;
      if (s.crashTimer > 0.85) this.crashSession(plane.crashReason);
    }
    if (plane.fuel <= 0 && plane.onGround && plane.speed < 1 && !s.finished && s.kind !== 'free') {
      const obj = this.currentObjective();
      if (!obj || obj.t !== 'land') this.crashSession('Out of fuel, down in the wilds');
    }

    this.updateLead(s.lead, dt);
    this.updateLead(s.rival, dt);
    this.updateDrops(dt);
    this.checkObjective(dt);

    if (s.kind === 'endless' && !s.finished) {
      s.endlessTimeLeft -= dt;
      if (s.endlessTimeLeft <= 0) this.finishSession();
    }
    if (s.kind === 'trial') {
      s.ghostTimer -= dt;
      if (s.ghostTimer <= 0) {
        s.ghostTimer = 0.22;
        s.ghostRec.push([Math.round(plane.x), Math.round(plane.y), Math.round(plane.z),
          Math.round(plane.heading), Math.round(plane.pitch * 100) / 100, Math.round(plane.roll * 100) / 100]);
      }
      if (s.ghost) {
        s.ghost.index = Math.min(s.ghost.points.length - 1, Math.floor(s.timer / 0.22));
      }
    }

    // Ambient particles: volcano, fires, spray, exhaust, rain splashes.
    this.emitVolcanoSmoke(dt);
    for (const fire of s.fires) {
      if (fire.intensity <= 0.03) continue;
      if (Math.random() < dt * 22 * fire.intensity) {
        const a = Math.random() * TAU, rr = Math.random() * 80 * fire.intensity;
        const fx = fire.x + Math.cos(a) * rr, fz = fire.z + Math.sin(a) * rr;
        this.particles.spawn({
          x: fx, y: Math.max(0, heightAt(fx, fz)) + 26, z: fz,
          vx: 6 + Math.random() * 6, vy: 20 + Math.random() * 15, vz: (Math.random() - 0.5) * 6,
          life: 4.5 + Math.random() * 3, size: 15 + Math.random() * 18, grow: 13,
          color: [74, 68, 70], alpha: 0.42, kind: 'puff',
        });
      }
    }
    if ((plane.splashing || plane.scooping) && Math.random() < dt * 60) {
      this.particles.spawn({
        x: plane.x + (Math.random() - 0.5) * 9, y: 1.5, z: plane.z + (Math.random() - 0.5) * 9,
        vx: (Math.random() - 0.5) * 12 - Math.sin(plane.heading * DEG) * plane.speed * 0.4,
        vy: 4 + Math.random() * 8,
        vz: (Math.random() - 0.5) * 12 + Math.cos(plane.heading * DEG) * plane.speed * 0.4,
        life: 0.8 + Math.random() * 0.7, size: 2 + Math.random() * 3, grow: 5,
        gravity: 9, color: [225, 244, 252], alpha: 0.75, kind: 'puff',
      });
      if (plane.scooping && Math.random() < dt * 3) this.audio.splash(false);
    }
    if (!plane.onGround && plane.throttle > 0.72 && Math.random() < dt * 26) {
      this.particles.spawn({
        x: plane.x - Math.sin(plane.heading * DEG) * 7, y: plane.y - 0.4,
        z: plane.z + Math.cos(plane.heading * DEG) * 7,
        vx: -Math.sin(plane.heading * DEG) * 9, vy: -1.4, vz: Math.cos(plane.heading * DEG) * 9,
        life: 0.7, size: 0.65, grow: 2.1, color: [205, 214, 224], alpha: 0.17, kind: 'puff',
      });
    }
    this.particles.update(dt);
    this.camYaw = lerp(this.camYaw, 0, dt * 0.35);
  }

  // ------------------------------------------------------------------ frame
  sceneForRender() {
    if (this.session && (this.screen === 'flight' || this.screen === 'victory' || this.screen === 'gameover')) {
      const s = this.session;
      let ghost = null;
      if (s.ghost && s.ghost.points[s.ghost.index]) {
        const g = s.ghost.points[s.ghost.index];
        ghost = { plane: { x: g[0], y: g[1], z: g[2], heading: g[3], pitch: g[4], roll: g[5], speed: 70, throttle: 0.7, propAngle: this.time * 40, gearDown: false } };
      }
      const towerTarget = RUNWAYS[0];
      return {
        plane: s.plane, aircraft: s.aircraft, paint: this.paint(),
        palette: PALETTES[s.paletteKey], weather: WEATHERS[s.weatherKey],
        time: this.time, cameraMode: this.cameraMode, camYaw: this.camYaw,
        objective: this.objectiveTarget(), fires: s.fires, drops: s.drops,
        raft: s.raft, lead: s.lead || s.rival, ghost, particles: this.particles,
        towerAt: { x: towerTarget.x + 620, z: towerTarget.z + 620 },
      };
    }
    return {
      plane: this.demoPlane, aircraft: this.demoAircraft, paint: this.paint(),
      palette: PALETTES.golden, weather: WEATHERS.breezy,
      time: this.time, cameraMode: 'chase', camYaw: 0,
      objective: null, fires: [], drops: [], raft: null, lead: null, ghost: null,
      particles: this.particles,
    };
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    let dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (this.shotMode) dt = Math.min(dt, 0.016);
    this.time += dt;
    const ctx = this.renderer.ctx;
    const W = this.renderer.W, H = this.renderer.H;

    const inFlight = this.screen === 'flight' && this.session;
    if (inFlight && !this.paused && !this.shotMode) this.updateFlight(dt);
    else if (!this.session || (this.screen !== 'flight' && this.screen !== 'victory' && this.screen !== 'gameover')) this.updateDemo(dt);
    else { this.emitVolcanoSmoke(dt); this.particles.update(dt); }

    const scene = this.sceneForRender();
    this.renderer.render(scene);
    this.buttons = [];

    if (inFlight || this.screen === 'victory' || this.screen === 'gameover') {
      if (this.screen === 'flight') {
        const s = this.session;
        const obj = this.currentObjective();
        const target = this.objectiveTarget();
        const holdObj = obj && (obj.t === 'rescue' || obj.t === 'formation');
        const hudState = {
          plane: s.plane, objective: target, missionTitle: s.title,
          objectiveDist: target ? dist2d(s.plane.x, s.plane.z, target.x, target.z) : null,
          objectiveBearing: target ? bearingDeg(s.plane.x, s.plane.z, target.x, target.z) : null,
          objectiveCount: s.objectives.length > 1 ? `Objective ${Math.min(s.objIndex + 1, s.objectives.length)} / ${s.objectives.length}` : '',
          timer: s.kind === 'endless' ? Math.max(0, s.endlessTimeLeft) : (s.kind === 'free' ? null : s.timer),
          score: s.kind === 'endless' ? s.score : null,
          coins: this.save.coins, stars: UI.totalStars(this.save),
          radio: this.radio, banner: this.banner, time: this.time,
          cameraMode: this.cameraMode,
          holdProgress: holdObj ? s.hold : null,
          holdLabel: obj && obj.t === 'rescue' ? 'WINCHING' : 'FORMATION',
          inputPitch: this.inputPitch || 0, inputRoll: this.inputRoll || 0,
        };
        if (obj) hudState.objective = { ...target, label: obj.label };
        else hudState.objective = null;
        if (this.cameraMode === 'cockpit') drawCockpit(ctx, W, H, hudState);
        drawHud(ctx, W, H, hudState, this.renderer);
        if (this.paused) UI.drawPause(ctx, W, H, this, this.buttons);
      } else if (this.screen === 'victory') {
        UI.drawVictory(ctx, W, H, this, this.buttons);
      } else {
        UI.drawGameOver(ctx, W, H, this, this.buttons);
      }
    } else {
      const draw = {
        title: UI.drawTitle, campaign: UI.drawCampaign, briefing: UI.drawBriefing,
        hangar: UI.drawHangar, free: UI.drawFreeFlight, contracts: UI.drawContracts,
        codex: UI.drawCodex, pilot: UI.drawPilot, settings: UI.drawSettings, help: UI.drawHelp,
      }[this.screen];
      if (draw) draw(ctx, W, H, this, this.buttons);
      else if (this.screen === 'timetrial') UI.drawModeInfo(ctx, W, H, this, this.buttons, 'timetrial');
      else if (this.screen === 'endless') UI.drawModeInfo(ctx, W, H, this, this.buttons, 'endless');
    }

    // Audio follows the world.
    const plane = this.session && this.screen === 'flight' ? this.session.plane : null;
    this.audio.update({
      mode: plane && !this.paused ? 'flight' : 'menu',
      throttle: plane ? plane.throttle : 0,
      speed: plane ? plane.speed : 0,
      jet: plane ? plane.aircraft.style.jet : false,
      stalled: plane ? plane.stalled : false,
      buffet: plane ? plane.buffet : 0,
      nearSea: plane ? plane.y < 130 : true,
      rain: this.session && this.screen === 'flight' ? WEATHERS[this.session.weatherKey].rain : 0,
    });
  }

  // -------------------------------------------------------- shot staging
  // Deterministic poses for the four store screenshots. Real renders of
  // the game's own code; only the initial state is posed.
  applyShotStaging() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (!shot) return;
    const aliases = { start: '1', play: '2', end: '4' };
    const n = aliases[shot] || shot;
    if (!['1', '2', '3', '4'].includes(n)) return;
    this.shotMode = n;
    this.save.coins = 2480;
    this.save.owned = AIRCRAFT.map((a) => a.id);
    this.save.starsByMission = { m01: 3, m02: 3, m03: 2, m04: 3, m05: 2, m06: 3, m07: 2, m08: 2, m09: 3, m10: 2, m11: 3, m12: 2 };
    this.save.paint = 'rescue';
    this.time = 40;

    if (n === '1') {
      // Cover: banked floatplane over turquoise sea, volcano ahead,
      // target ring in frame, full HUD.
      this.selectedAircraft = 'albatross';
      this.newSession('mission', {
        title: 'The Grand Ember Tour', mission: MISSIONS[15],
        objectives: [{ t: 'ring', x: 2608, z: -1789, y: 660, r: 105, label: 'Thread the Emberfall ring' }],
        start: { x: 3400, z: -1900, y: 620, heading: 262, speed: 57, ground: false },
        time: 'golden', weather: 'breezy', aircraftId: 'albatross', par: 900, reward: 1500,
      });
      const p = this.session.plane;
      p.roll = -0.44; p.pitch = 0.07; p.throttle = 0.8; p.gearDown = false; p.flaps = 0;
      this.session.timer = 184;
      this.pushRadio('Saffron Tower: Ember flight, wind calm, cleared as filed. Good hunting.');
      this.cameraMode = 'chase';
    } else if (n === '2') {
      // Cockpit at dusk on final approach, instruments lit, runway ahead.
      this.selectedAircraft = 'pelican';
      this.newSession('mission', {
        title: 'Medevac at Dusk', mission: MISSIONS[5],
        objectives: [{ t: 'land', runway: 'saffron', label: 'Land at Saffron Field under the lights' }],
        start: { x: -2280, z: 2150, y: 268, heading: 270, speed: 52, ground: false },
        time: 'dusk', weather: 'breezy', aircraftId: 'pelican', par: 420, reward: 460,
      });
      const p = this.session.plane;
      p.roll = 0.05; p.pitch = -0.045; p.throttle = 0.38; p.gearDown = true; p.flaps = 2;
      this.session.timer = 356;
      this.pushRadio('Saffron Tower: Ember flight, cleared to land runway 27, wind calm.');
      this.cameraMode = 'cockpit';
    } else if (n === '3') {
      // Firefighting: tanker just dropped on the pine-ridge fire.
      this.selectedAircraft = 'tanker';
      this.newSession('mission', {
        title: 'First Smoke', mission: MISSIONS[8],
        objectives: [{ t: 'fire', x: 3450, z: 2050, y: 120, r: 340, label: 'Drop water on the pine-ridge fire (B)' }],
        start: { x: 2980, z: 2520, y: 315, heading: 44, speed: 64, ground: false },
        time: 'day', weather: 'breezy', aircraftId: 'tanker', par: 480, reward: 700,
      });
      const p = this.session.plane;
      p.roll = 0.34; p.pitch = 0.03; p.throttle = 0.86; p.gearDown = false; p.waterLoad = 0.12;
      this.session.timer = 141;
      this.showBanner('💧 Water away — direct hit!', '#63e6d8');
      this.banner.at = this.time - 0.4;
      // Plume of water falling toward the flames + fire smoke.
      for (let i = 0; i < 170; i++) {
        const t = i / 170;
        this.particles.spawn({
          x: lerp(3100, 3420, t) + (Math.random() - 0.5) * (16 + t * 90),
          y: lerp(308, 150, t) + (Math.random() - 0.5) * 18,
          z: lerp(2400, 2090, t) + (Math.random() - 0.5) * (16 + t * 90),
          vx: 8, vy: -6, vz: -6, life: 3.4, size: 2 + t * 4.5, grow: 2,
          color: [198, 234, 250], alpha: 0.55, kind: 'puff',
        });
      }
      for (let i = 0; i < 30; i++) {
        this.particles.spawn({
          x: 3450 + (Math.random() - 0.5) * 200, y: 190 + Math.random() * 300, z: 2050 + (Math.random() - 0.5) * 200,
          vx: 7, vy: 15, vz: 0, life: 6, size: 13 + Math.random() * 16, grow: 7,
          color: [80, 74, 76], alpha: 0.3, kind: 'puff',
        });
      }
      this.cameraMode = 'chase';
    } else if (n === '4') {
      // Mission complete over a night approach: stars, coins, lit runway.
      this.selectedAircraft = 'pelican';
      this.newSession('mission', {
        title: 'Night ILS', mission: MISSIONS[10],
        objectives: [{ t: 'land', runway: 'saffron', label: 'Land at Saffron Field by the lights' }],
        start: { x: -2320, z: 2150, y: 190, heading: 270, speed: 54, ground: false },
        time: 'night', weather: 'calm', aircraftId: 'pelican', par: 360, reward: 700,
      });
      const p = this.session.plane;
      p.roll = -0.06; p.pitch = -0.04; p.throttle = 0.42; p.gearDown = true; p.flaps = 2;
      this.result = {
        title: 'Night ILS', stars: 3, coins: 700, time: 318, par: 360,
        debrief: 'Greased it on under the stars. The night crew applauds with their torches.',
        at: this.time - 2.2, hull: 100, landing: 'greased · 84 fpm',
        score: null, nextMission: 'm12', isContract: false,
        newAchievements: ['Night Owl'],
      };
      this.screen = 'victory';
      this.cameraMode = 'chase';
      this.camYaw = -46; // aeroplane + lit runway visible left of the panel
    }
    // Pre-fill volcano smoke so the plume is established in frame one.
    for (let i = 0; i < 60; i++) {
      const t = i / 60;
      this.particles.spawn({
        x: 200 + t * 620 + (Math.random() - 0.5) * 160, y: 810 + t * 330, z: -2700 - t * 180 + (Math.random() - 0.5) * 160,
        vx: 8, vy: 24, vz: -3, life: 8, size: 30 + t * 90, grow: 12,
        color: [118, 112, 116], alpha: 0.32, kind: 'puff',
      });
    }
  }
}

const game = new Game();
window.__EMBER__ = game;
