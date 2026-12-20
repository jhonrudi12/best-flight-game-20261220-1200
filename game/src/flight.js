// flight.js — the aeroplane. An arcade-honest flight model: throttle,
// pitch, roll and rudder, lift and stall, drag, wind and gusts, fuel,
// damage, gear and flaps, ground roll, water handling for floats, and
// landing judgement. It knows nothing about missions or rendering;
// main.js feeds it input and weather and reads its state.

import { clamp, lerp, damp, wrapDegrees, angleDeltaDeg, DEG } from './util.js';
import { heightAt, runwayLocal, RUNWAYS } from './world.js';

export class FlightModel {
  constructor(aircraft, upgrades = {}) {
    this.aircraft = aircraft;
    this.upgrades = upgrades;
    this.reset({ x: 0, z: 0, y: 400, heading: 90, speed: 50, ground: false });
  }

  get engineFactor() { return 1 + 0.08 * (this.upgrades.engine || 0); }
  get maxFuel() { return this.aircraft.fuel * (1 + 0.3 * (this.upgrades.tank || 0)); }
  get maxHull() { return this.aircraft.armour + 25 * (this.upgrades.armour || 0); }
  get stallSpeed() {
    const flapFactor = [1, 0.88, 0.76][this.flaps];
    return this.aircraft.stall * flapFactor * (this.waterLoad > 0.5 ? 1.12 : 1);
  }

  reset(start) {
    const a = this.aircraft;
    this.x = start.x; this.z = start.z; this.y = start.y;
    this.heading = start.heading ?? 90;
    this.pitch = 0; this.roll = 0; this.gamma = 0; // flight-path angle, rad
    this.speed = start.speed ?? 0;
    this.vspeed = 0;
    this.throttle = start.ground ? 0 : 0.62;
    this.onGround = !!start.ground;
    this.onWater = !!start.water;
    this.gearDown = true;
    this.flaps = 0;
    this.fuel = this.maxFuel;
    this.hull = this.maxHull;
    this.waterLoad = 0;      // 0..1 tanker tank
    this.cargo = a.capacity; // droppable crates / loads aboard
    this.stalled = false;
    this.buffet = 0;
    this.gForce = 1;
    this.propAngle = 0;
    this.touchdown = null;   // last landing judgement record
    this.crashed = false;
    this.crashReason = '';
    this.splashing = false;
    this.scooping = false;
    this.distanceFlown = 0;
    this.airTime = 0;
    this.groundSpeed = this.speed;
  }

  get altitudeAgl() { return this.y - Math.max(0, heightAt(this.x, this.z)); }
  get headingDeg() { return wrapDegrees(this.heading); }
  get airspeedKt() { return this.speed * 1.94384; }
  get verticalFpm() { return this.vspeed * 196.85; }

  // input: {pitch -1..1 (up positive), roll -1..1, rudder -1..1,
  //         throttleDelta, brake bool}
  // env: {windDeg, windMs, gust, time}
  step(dt, input, env) {
    if (this.crashed) return;
    const a = this.aircraft;
    dt = Math.min(dt, 0.05);
    this.propAngle += dt * (4 + this.throttle * 46) * (a.style.jet ? 0 : 1);

    // --- throttle & fuel -------------------------------------------------
    this.throttle = clamp(this.throttle + (input.throttleDelta || 0) * dt, 0, 1);
    if (this.fuel > 0) {
      const burn = (0.14 + this.throttle * this.throttle * 0.85) * (a.style.jet ? 1.7 : 1);
      this.fuel = Math.max(0, this.fuel - burn * dt * (100 / this.maxFuel) * 0.15);
    }
    const thrust = this.fuel > 0 ? this.throttle : 0;

    // --- attitude --------------------------------------------------------
    const authority = clamp(this.speed / (a.stall * 1.7), 0.18, 1);
    if (!this.onGround) {
      const pitchRate = input.pitch * 0.85 * authority * (a.hover ? 1.25 : 1);
      this.pitch = clamp(this.pitch + pitchRate * dt, -0.72, 0.66);
      if (input.pitch === 0) this.pitch = damp(this.pitch, this.gamma * 0.85, 0.7, dt);
      const rollTarget = input.roll * 1.05;
      if (input.roll !== 0) this.roll = damp(this.roll, rollTarget, 3.4, dt);
      else this.roll = damp(this.roll, 0, 1.9, dt);
    } else {
      this.roll = damp(this.roll, 0, 6, dt);
      // Rotation: pull back once fast enough to lift the nose.
      const canRotate = this.speed > a.stall * 0.92;
      this.pitch = damp(this.pitch, canRotate && input.pitch > 0 ? 0.17 : 0.01, 4, dt);
    }

    // Stall: too slow for the wing (autogyro rotor forgives almost all).
    const stallNow = !this.onGround && this.speed < this.stallSpeed && !a.hover;
    this.stalled = stallNow;
    this.buffet = damp(this.buffet, stallNow ? 1 : 0, stallNow ? 7 : 3, dt);
    if (stallNow) this.pitch = damp(this.pitch, -0.34, 1.7, dt);

    // --- heading ---------------------------------------------------------
    let turnRate = 0;
    if (!this.onGround) {
      turnRate = (9.81 * Math.tan(clamp(this.roll, -1.1, 1.1))) / Math.max(16, this.speed);
      turnRate += input.rudder * 0.11 * authority;
      if (a.hover && this.speed < 22) turnRate += input.rudder * 0.5;
    } else {
      const steer = clamp(this.speed / 14, 0, 1);
      turnRate = (input.rudder * 0.55 + input.roll * 0.3) * steer * (this.onWater ? 0.55 : 1);
    }
    this.heading = wrapDegrees(this.heading + turnRate / DEG * dt);
    this.gForce = 1 / Math.max(0.35, Math.cos(this.roll)) + Math.abs(input.pitch) * clamp(this.speed / a.cruise, 0, 1.4) * 0.7;

    // --- speed -----------------------------------------------------------
    const dragBase = 0.00083;
    const gearDrag = this.gearDown && a.retractGear ? 0.00035 : 0;
    const flapDrag = [0, 0.00025, 0.00062][this.flaps];
    const loadDrag = this.waterLoad * 0.0003;
    const drag = (dragBase + gearDrag + flapDrag + loadDrag) * this.speed * this.speed * (62 / a.maxSpeed);
    let accel = thrust * a.accel * this.engineFactor * (1 - this.speed / (a.maxSpeed * 1.28)) - drag * 0.62;
    if (!this.onGround) accel -= 9.81 * Math.sin(this.gamma) * 0.92;
    if (this.onGround) {
      const rolling = this.onWater ? 2.6 : 1.15;
      accel -= rolling * clamp(this.speed / 22, 0, 1);
      if (input.brake) accel -= this.onWater ? 3.2 : 7.5;
      if (this.speed <= 0.05 && thrust < 0.08) accel = Math.min(accel, 0);
    }
    this.speed = clamp(this.speed + accel * dt, 0, a.maxSpeed * 1.32);

    // --- flight path -----------------------------------------------------
    if (!this.onGround) {
      const liftFactor = clamp(this.speed / (this.stallSpeed * 1.55), 0.25, 1.25);
      const targetGamma = this.pitch * liftFactor - (stallNow ? 0.24 : 0.015);
      const climbCap = a.climb * this.engineFactor / Math.max(18, this.speed);
      this.gamma = damp(this.gamma, clamp(targetGamma, -0.62, Math.max(0.1, climbCap + 0.18)), 1.65, dt);
      this.vspeed = this.speed * Math.sin(this.gamma);
      if (a.hover && this.speed < 20 && thrust > 0.55) {
        // Rotor lift: the Kestrel can climb almost vertically at a crawl.
        this.vspeed += (thrust - 0.55) * 7.5;
      }
      this.airTime += dt;
    } else {
      this.gamma = 0;
      this.vspeed = 0;
    }

    // --- wind ------------------------------------------------------------
    const windRad = (env.windDeg + 180) * DEG; // direction wind blows toward
    const gustWave = Math.sin(env.time * 0.9 + this.x * 0.001) * 0.6
      + Math.sin(env.time * 2.3 + this.z * 0.0016) * 0.4;
    const windMs = env.windMs + env.gust * gustWave;
    const windX = Math.sin(windRad) * windMs;
    const windZ = -Math.cos(windRad) * windMs;
    this.windX = windX; this.windZ = windZ;
    this.turbulence = env.gust * clamp(this.altitudeAgl / 500, 0.25, 1);

    // --- move ------------------------------------------------------------
    const hRad = this.heading * DEG;
    const fx = Math.sin(hRad), fz = -Math.cos(hRad);
    const horiz = this.speed * Math.cos(this.gamma);
    const windFactor = this.onGround ? 0.12 : 1;
    this.x += (fx * horiz + windX * windFactor) * dt;
    this.z += (fz * horiz + windZ * windFactor) * dt;
    this.y += this.vspeed * dt;
    this.distanceFlown += this.speed * dt;
    this.groundSpeed = Math.hypot(fx * horiz + windX * windFactor, fz * horiz + windZ * windFactor);

    // World edge: a gentle wall of weather turns you back.
    const R = 8200;
    const dc = Math.hypot(this.x, this.z);
    if (dc > R) {
      this.x *= R / dc; this.z *= R / dc;
      this.atEdge = true;
    } else this.atEdge = false;

    // --- ground / water contact ------------------------------------------
    const groundH = heightAt(this.x, this.z);
    const surfaceY = Math.max(groundH, 0);
    const gearHeight = a.floats ? 1.7 : 1.45;
    this.splashing = false;
    this.scooping = false;

    if (this.onGround) {
      this.y = surfaceY + gearHeight;
      this.onWater = groundH < 0.4;
      // Lift-off: enough speed and a raised nose (or floats planing fast).
      const liftSpeed = a.stall * (a.floats ? 1.08 : 1.02) * [1, 0.9, 0.8][this.flaps];
      if (this.speed > liftSpeed && (this.pitch > 0.05 || this.speed > liftSpeed * 1.22)) {
        this.onGround = false;
        this.gamma = 0.06;
        this.vspeed = this.speed * 0.06;
        this.justTookOff = true;
      }
      // Rolling into a hillside or building-height terrain at speed.
      if (groundH > surfaceY + 0.01) { /* surfaceY already tracks terrain */ }
    } else if (this.y <= surfaceY + gearHeight) {
      this.y = surfaceY + gearHeight;
      const onWaterNow = groundH < 0.4;
      this.judgeTouchdown(onWaterNow);
      if (!this.crashed) {
        this.onGround = true;
        this.onWater = onWaterNow;
        this.gamma = 0;
        this.justLanded = true;
      }
    }

    // Scooping: tanker skimming open water with the tank open.
    if (a.id === 'tanker' && !this.onGround && groundH < -3
        && this.y < 16 && this.speed > 34 && this.speed < 78 && this.waterLoad < 1) {
      this.scooping = true;
      this.splashing = true;
      this.waterLoad = clamp(this.waterLoad + dt / 3.4, 0, 1);
      this.speed = Math.max(30, this.speed - dt * 2.2);
    }
    if (this.onWater && this.onGround && this.speed > 9) this.splashing = true;
  }

  // Grade a touchdown: sink rate, speed, gear, surface and alignment.
  // Sets this.touchdown and applies damage or a crash as earned.
  judgeTouchdown(onWaterNow) {
    const a = this.aircraft;
    const sinkFpm = -this.vspeed * 196.85;
    const bankDeg = Math.abs(this.roll / DEG);
    let quality, damage = 0;
    const runway = this.runwayUnder();
    const aligned = runway
      ? Math.min(Math.abs(angleDeltaDeg(this.heading, runway.heading)),
                 Math.abs(angleDeltaDeg(this.heading, runway.heading + 180))) < 22
      : false;

    if (onWaterNow && !a.floats && this.speed > 13) {
      return this.crash('Ditched in the sea without floats');
    }
    if (!onWaterNow && a.floats && !this.gearDown && this.speed > 16) {
      return this.crash('Floats dug into the ground');
    }
    if (!this.gearDown && a.retractGear && this.speed > 15) {
      damage = 34; quality = 'gear-up';
    } else if (sinkFpm > 950 || bankDeg > 34) {
      return this.crash(sinkFpm > 950 ? 'Came down far too hard' : 'Caught a wingtip');
    } else if (sinkFpm > 560) { quality = 'hard'; damage = 16; }
    else if (sinkFpm > 300) { quality = 'firm'; damage = 5; }
    else if (sinkFpm > 130) quality = 'smooth';
    else quality = 'greased';
    if (runway && !aligned && this.speed > 20) { damage += 8; quality = 'crosswise'; }
    if (!runway && !onWaterNow && this.speed > 24) { damage += 7; if (quality === 'greased') quality = 'rough-field'; }

    this.hull = Math.max(0, this.hull - damage);
    this.touchdown = {
      quality, sinkFpm: Math.round(sinkFpm), speedKt: Math.round(this.airspeedKt),
      runway: runway ? runway.id : null, aligned, onWater: onWaterNow, damage,
      at: performance.now(),
    };
    if (this.hull <= 0) this.crash('Airframe written off');
  }

  runwayUnder() {
    for (const rw of RUNWAYS) {
      const l = runwayLocal(rw, this.x, this.z);
      if (Math.abs(l.along) < rw.length / 2 && Math.abs(l.across) < rw.width / 2 + 8) return rw;
    }
    return null;
  }

  crash(reason) {
    this.crashed = true;
    this.crashReason = reason;
    this.hull = 0;
    this.speed = 0;
    this.throttle = 0;
  }

  toggleGear() {
    if (!this.aircraft.retractGear || this.onGround) return false;
    this.gearDown = !this.gearDown;
    return true;
  }
  cycleFlaps() {
    this.flaps = (this.flaps + 1) % 3;
    return this.flaps;
  }
  dropCargo() {
    if (this.cargo <= 0) return false;
    this.cargo--;
    return true;
  }
  dropWater() {
    if (this.waterLoad < 0.25) return 0;
    const amount = this.waterLoad;
    this.waterLoad = 0;
    return amount;
  }
}
