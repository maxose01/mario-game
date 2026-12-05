'use strict';
// Kart physics (pure simulation, shared with the Node tests).
// Arcade model: a heading plus a world-space velocity whose sideways part is bled away by tyre
// grip, so karts carve on asphalt and slide on ice. Hop-drifts charge blue, orange and purple
// mini-turbos; ramps and hill crests throw karts into the air; walls bounce, edges drop.
// Glide ramps open a glider, anti-gravity road turns bumps into spin boosts, water currents
// carry karts along, and the ends of a point-to-point road are barriers.

const KART_R = 1.05; // collision radius
const STEEP_BANK = 0.7; // tan(35 degrees): too steep to be set down on by the rescue cloud

class Kart {
  constructor(race, idx, o) {
    this.race = race;
    this.track = race.track;
    this.idx = idx;
    this.name = o.name || 'Racer ' + (idx + 1);
    // a staff ghost drives the course like a bot but touches nothing and is never placed
    this.ghost = !!o.ghost;
    this.bot = !!o.bot || this.ghost;
    this.slot = o.slot !== undefined ? o.slot : -1; // human player slot (0..3) or -1
    this.color = o.color || null;
    this.setConfig(o.config);
    // physics state
    this.x = 0; this.y = 0; this.z = 0;
    this.head = 0;
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.vf = 0; // forward speed (signed), refreshed every step
    this.steer = 0;
    this.onGround = true;
    this.airT = 0;
    this.loc = null;
    this.path = null;
    this.surface = 'road';
    // drifting & boosting
    this.drift = 0; this.driftT = 0; this.driftLevel = 0;
    this.hopping = false;
    this.boostT = 0; this.boostKind = '';
    this.trick = false; this.trickT = 0;
    this.startCharge = null; this.stallT = 0;
    // status
    this.spinT = 0; this.spinTotal = 0;
    this.starT = 0;
    this.squishT = 0;
    this.falling = false; this.fallT = 0; this.rescueT = 0;
    this.lastSafe = null; this.safeT = 0;
    this.rescueTime = 0; // how long the cloud takes to carry you back (longer across a big chasm)
    // road shape and course features
    this.bank = 0; // road roll under the kart, radians, + = right side low (eased; 0 in the air)
    this.slopePitch = 0; // road pitch along the kart, radians, + = nose up (eased)
    this.gliding = false; this.glideT = 0; // glider open, seconds since it opened
    this.antigrav = false; this.agBlend = 0; // on anti-gravity road (kept in the air), eased 0..1
    this.spinBoostCD = 0; // anti-gravity spin boosts come at most every 0.5 s
    // items
    this.item = null; this.itemN = 0; this.roulette = 0; this.pending = null;
    this.key = false;
    this.coins = 0; this.coinsGot = 0;
    this.trailing = null;
    this.itemCooldown = 0;
    this.rubber = 0; // bots only: catch-up (+) or ease-off (-) fraction
    // race progress
    this.totalS = 0; this.lap = 0; this.lastMainS = 0;
    this.finished = false; this.finishTime = 0; this.place = idx + 1;
    this.lapTimes = []; this.lapStart = 0;
    this.section = 0; this.splits = []; // point-to-point: current section (1-based), entry times
    this.teleported = false; this.progT = 0; // set by a rescue / time since progress was measured
    this.wrongT = 0;
    this.routes = {};
    // controls (written by the player's input or the bot brain every step)
    this.ctl = { steer: 0, gas: false, brake: false, drift: false, item: false, back: false };
    this.prevCtl = { drift: false, item: false };
    // visual-only state, read by the renderer
    this.vis = { roll: 0, pitch: 0, squash: 0, spin: 0, wheel: 0, hopY: 0, sparks: 0, bump: 0, shake: 0 };
  }

  setConfig(cfg) {
    this.config = sanitizeKart(cfg);
    this.tune = kartTuning(this.config);
  }

  setPos(x, y, z, head) {
    this.x = x; this.y = y; this.z = z;
    this.head = head;
    this.loop = null; // (a teleport or respawn never leaves a kart on a loop's rail)
    this.underWater = undefined; // (nor splashes it: Race.watchWater starts afresh)
    this.vx = this.vz = this.vy = 0;
    this.vf = 0;
    this.onGround = true;
    this.gliding = false;
    this.glideT = 0;
    this.loc = this.track.locate(x, z, y, null, {});
    this.path = this.loc ? this.loc.path : this.track.main;
    if (this.loc) {
      this.lastMainS = this.loc.mainS;
      this.lastSafe = { x, y, z, head };
    }
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  get controllable() {
    return this.spinT <= 0 && !this.falling && this.stallT <= 0 && this.squishT <= 0;
  }

  // Top speed right now, before boosts.
  baseSpeed() {
    const cc = this.race.cc;
    let v = CFG.topSpeed * cc.speed * this.tune.speed * (1 + Math.min(10, this.coins) * CFG.coinSpeedBonus);
    // bots drive a touch slower and rubber-band; a staff ghost drives at full skill
    if (this.bot && !this.ghost) v *= CFG.botSkill * cc.bots * (1 + this.rubber);
    return v;
  }

  update(dt) {
    const c = this.ctl;
    const v = this.vis;
    this.itemCooldown = Math.max(0, this.itemCooldown - dt);
    if (this.falling) {
      this.updateFall(dt);
      return;
    }
    if (this.loop) {
      this.updateLoop(dt);
      return;
    }
    // where on the main road we start this step (a loop's entrance is crossed between two steps)
    const sBefore = this.track.loops.length && this.loc && this.loc.path === this.track.main ? this.loc.s : null;
    if (this.boostT > 0) this.boostT -= dt;
    if (this.starT > 0) this.starT -= dt;
    if (this.stallT > 0) this.stallT -= dt;
    if (this.squishT > 0) this.squishT -= dt;
    if (this.spinBoostCD > 0) this.spinBoostCD -= dt;
    if (this.spinT > 0) {
      this.spinT -= dt;
      v.spin += dt * 14 * Math.min(1, this.spinT * 2 + 0.3);
      if (this.spinT <= 0) v.spin = 0;
    }
    const ok = this.controllable && (this.race.state === 'race' || this.race.state === 'done');
    const steerIn = ok ? U.clamp(c.steer, -1, 1) : 0;
    const gas = ok && c.gas;
    const brake = ok && c.brake;
    this.steer = U.approach(this.steer, steerIn, CFG.steerResponse * dt);

    // ---- decompose velocity in the kart's frame ----
    const fx = Math.cos(this.head), fz = Math.sin(this.head);
    const rx = -fz, rz = fx;
    let vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * rx + this.vz * rz;
    const loc = this.loc;
    const surf = (this.surface = this.onGround ? this.track.surface(loc) : 'air');
    const ice = surf === 'ice';

    // ---- target speed ----
    const base = this.baseSpeed();
    let max = base;
    const shielded = this.boostT > 0 || this.starT > 0;
    if (surf === 'offroad' && !shielded) max *= Math.min(1, CFG.offroadSpeed + this.tune.offroad);
    if (surf === 'mud' && !shielded) max *= 0.42;
    if (surf === 'softsand' && !shielded) max *= 0.66;
    if (surf === 'shallow' && !shielded) max *= 0.82;
    // wading into a splash pool (a shallow zone with look 'splash') at speed: one big splash per entry
    const inPool = surf === 'shallow' && this.onGround;
    if (inPool && !this.inPool && Math.abs(this.vf) > 8) {
      const pool = this.track.zoneAt(loc, 'shallow');
      if (pool && pool.look === 'splash') this.race.emit('bigsplash', this, Math.abs(this.vf));
    }
    this.inPool = inPool;
    if (this.boostT > 0) max = base * CFG.boostSpeed;
    if (this.starT > 0) max = Math.max(max, base * CFG.starSpeed);
    this.maxNow = max;

    // ---- longitudinal ----
    if (this.onGround) {
      if (surf === 'boost' && this.race.state === 'race') {
        // a candy trail's pads give a share of a full pad's boost (zone.power)
        const pad = this.track.zoneAt(loc, 'boost');
        this.giveBoost(CFG.padBoostTime * ((pad && pad.power) || 1), 'pad');
      }
      const accel = CFG.accel * this.race.cc.accel * this.tune.accel;
      if (this.boostT > 0 && vf < max) vf = Math.min(max, vf + CFG.boostAccel * dt);
      else if (gas && !brake) {
        if (vf < 0) vf = Math.min(0, vf + CFG.brakeDecel * dt);
        else if (vf < max) vf = Math.min(max, vf + accel * (1 - 0.72 * (vf / max) ** 2) * dt);
        else vf = U.approach(vf, max, 26 * dt);
      } else if (brake) {
        if (vf > 0.5) vf -= CFG.brakeDecel * dt;
        else vf = U.approach(vf, -CFG.reverseSpeed, accel * 0.7 * dt);
      } else {
        vf = U.approach(vf, 0, CFG.coastDecel * dt);
        if (vf > max) vf = U.approach(vf, max, 26 * dt);
      }
    } else if (this.gliding) {
      // a glider holds its speed (no air drag) and boost rings push it on
      if (this.boostT > 0 && vf < max) vf = Math.min(max, vf + CFG.boostAccel * dt);
      vf = Math.max(vf, base * 0.9);
    } else {
      vf *= 1 - 0.05 * dt;
    }

    // ---- steering / yaw ----
    const sp = Math.abs(vf);
    let turn = 0;
    if (this.drift) {
      const m = 1 + this.steer * this.drift * CFG.driftSteerRange;
      turn = this.drift * CFG.steerRate * CFG.driftTurn * 0.78 * m * this.tune.handling * Math.min(1, sp / 10);
    } else {
      const low = Math.min(1, sp / 7);
      const high = 1 - 0.2 * U.clamp((sp - base * 0.55) / (base * 0.6), 0, 1);
      turn = this.steer * CFG.steerRate * this.tune.handling * low * high * (vf < -0.3 ? -1 : 1);
    }
    if (!this.onGround) turn *= this.gliding ? CFG.glideSteer : this.hopping ? 0.8 : CFG.airSteer;
    this.yawRate = turn;
    this.head += turn * dt;

    // ---- lateral grip ----
    let grip = CFG.grip * this.tune.grip * (ice ? CFG.iceGrip : 1);
    // in the air you keep sliding the way you were going, but a glider flies where it points
    if (!this.onGround) grip = this.gliding ? 6 : grip * 0.08;
    const slide = this.drift ? -this.drift * sp * CFG.driftSlide * 0.32 : 0;
    vl += (slide - vl) * (1 - Math.exp(-grip * dt));

    // ---- recompose in the new heading ----
    const nfx = Math.cos(this.head), nfz = Math.sin(this.head);
    this.vx = nfx * vf - nfz * vl;
    this.vz = nfz * vf + nfx * vl;
    this.vf = vf;

    // ---- drifting ----
    this.updateDrift(dt, ok, sp);

    // ---- integrate ----
    const px = this.x, pz = this.z, py = this.y;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (this.onGround && loc) {
      // a water current carries everything in it along the road, like a conveyor belt
      const cur = this.track.zoneAt(loc, 'current');
      if (cur) {
        const f = cur.flow * CFG.currentScale * dt;
        this.x += loc.tx * f;
        this.z += loc.tz * f;
      }
    }
    this.relocate();
    this.collideEdges(px, pz);
    this.collideEnds();
    this.updateVertical(dt, py, surf);
    // a loop's entrance: the kart is put on the loop's rail (and is never left on the road under it)
    if (sBefore !== null && this.loc && this.loc.path === this.track.main && !this.falling) {
      const lp = this.track.inLoop(this.loc.s);
      if (lp && this.loc.s < lp.s1 - 0.25 && this.y < this.loc.y + 3) {
        this.enterLoop(lp);
        return;
      }
    }
    if (this.onGround && this.loc) this.antigrav = this.track.isAntigrav(this.loc);
    this.agBlend = U.approach(this.agBlend, this.antigrav ? 1 : 0, 4 * dt);
    this.updatePose(dt);

    // ---- visuals ----
    const sk = CFG.squashStretch;
    v.roll = U.lerp(v.roll, (-this.steer * 0.08 - this.drift * 0.16) * Math.min(1, sp / 15), 1 - Math.exp(-10 * dt));
    v.pitch = U.lerp(v.pitch, (gas && sp < base * 0.6 ? -0.05 : 0) + (brake && vf > 2 ? 0.06 : 0) + (this.onGround ? 0 : U.clamp(-this.vy * 0.012, -0.2, 0.2)), 1 - Math.exp(-8 * dt));
    v.squash = U.lerp(v.squash, 0, 1 - Math.exp(-9 * dt)) * (sk > 0 ? 1 : 0);
    v.wheel += vf * dt * 2.2;
    v.bump = Math.max(0, v.bump - dt * 3);
    v.shake = Math.max(0, v.shake - dt * 2.5);
  }

  updateDrift(dt, ok, sp) {
    const c = this.ctl, pc = this.prevCtl;
    const pressed = c.drift && !pc.drift;
    pc.drift = c.drift;
    if (!ok) {
      this.drift = 0;
      this.driftT = 0;
      this.driftLevel = 0;
      return;
    }
    if (pressed && this.onGround && !this.drift && this.race.state === 'race') {
      // hop! (drift direction is picked on landing)
      this.vy = CFG.hopVelocity;
      this.onGround = false;
      this.hopping = true;
      this.vis.squash = -0.25;
      this.race.emit('hop', this);
      // a hop off a ramp lip earns a trick boost on landing
      if (this.airT < 0.25 && this.lastLaunch && this.race.time - this.lastLaunch < 0.25) this.doTrick();
    }
    if (!this.onGround && pressed && !this.trick && this.lastLaunch && this.race.time - this.lastLaunch < 0.35) this.doTrick();
    if (this.drift) {
      if (!c.drift || sp < CFG.driftMinSpeed * 0.7) {
        this.endDrift(c.drift);
        return;
      }
      if (this.onGround && this.surface !== 'offroad' && this.surface !== 'mud') {
        const into = Math.max(0, this.steer * this.drift);
        this.driftT += dt * (0.9 + 0.6 * into) * this.tune.turbo;
      }
      const lvl = this.driftT >= CFG.driftCharge3 ? 3 : this.driftT >= CFG.driftCharge2 ? 2 : this.driftT >= CFG.driftCharge1 ? 1 : 0;
      if (lvl > this.driftLevel) this.race.emit('sparks', this, lvl);
      this.driftLevel = lvl;
    }
  }
  startDrift() {
    const c = this.ctl;
    if (!c.drift || this.drift || Math.abs(this.steer) < 0.2 || Math.abs(this.vf) < CFG.driftMinSpeed) return;
    this.drift = this.steer > 0 ? 1 : -1;
    this.driftT = 0;
    this.driftLevel = 0;
  }
  endDrift(held) {
    if (this.driftLevel > 0) {
      const t = [0, CFG.miniTurbo1, CFG.miniTurbo2, CFG.miniTurbo3][this.driftLevel] * this.tune.turbo;
      this.giveBoost(t, 'turbo' + this.driftLevel);
    }
    this.drift = 0;
    this.driftT = 0;
    this.driftLevel = 0;
  }
  doTrick() {
    this.trick = true;
    this.vis.spinTrick = 1;
    this.race.emit('trick', this);
  }

  giveBoost(t, kind) {
    if (t <= 0) return;
    // boost pads re-trigger every frame you sit on them: only announce fresh boosts
    const announce = this.boostT <= 0.05 || (kind !== 'pad' && kind !== this.boostKind);
    this.boostT = Math.max(this.boostT, t);
    this.boostKind = kind;
    if (announce) this.race.emit('boost', this, kind);
  }

  relocate() {
    const loc = this.track.locate(this.x, this.z, this.y, this.path, this.loc || (this.loc = {}));
    if (loc) {
      this.loc = loc;
      this.path = loc.path;
      this.lostT = 0;
    } else {
      // over the void, beyond every road: keep the last frame's road for reference
      this.lostT = (this.lostT || 0) + 1;
      if (this.loc) this.loc.excess = 99;
    }
  }

  // Walls bounce, drops let you fall.
  collideEdges(px, pz) {
    const loc = this.loc;
    if (!loc || loc.excess > 4) return;
    const lim = loc.hw + loc.sh - KART_R * 0.8;
    const ad = Math.abs(loc.d);
    if (ad <= lim) return;
    const side = loc.d > 0 ? 1 : -1;
    const p = loc.path;
    const flag = side > 0 ? p.wallR[loc.i] : p.wallL[loc.i];
    if (flag === 0) return; // a drop: no wall, gravity will take over
    if (this.y < loc.y - 1.2) return; // already below the deck
    // push back inside
    const push = ad - lim;
    this.x -= loc.nx * push * side;
    this.z -= loc.nz * push * side;
    const vn = (this.vx * loc.nx + this.vz * loc.nz) * side;
    if (vn > 0) {
      const k = 1 + CFG.wallBounce;
      this.vx -= loc.nx * side * vn * k;
      this.vz -= loc.nz * side * vn * k;
      const sp = this.speed || 1;
      const loss = 1 - CFG.wallSpeedLoss * U.clamp(vn / sp, 0, 1);
      this.vx *= loss;
      this.vz *= loss;
      if (vn > 4) {
        this.race.emit('wall', this, vn);
        this.vis.bump = Math.min(1, vn / 20);
        if (vn > 9 && this.drift) this.endDrift(false);
      }
    }
    this.relocate();
  }

  // The two ends of a point-to-point road are barriers across it: push back and bounce.
  collideEnds() {
    const loc = this.loc;
    if (!loc || !(loc.over > 0) || loc.path !== this.track.main || loc.excess > 4) return;
    const dir = loc.s <= 0 ? 1 : -1; // which way is back onto the road
    this.x += loc.tx * loc.over * dir;
    this.z += loc.tz * loc.over * dir;
    const vn = -(this.vx * loc.tx + this.vz * loc.tz) * dir; // speed into the barrier
    if (vn > 0) {
      const k = 1 + CFG.wallBounce * 0.5;
      this.vx += loc.tx * dir * vn * k;
      this.vz += loc.tz * dir * vn * k;
      this.vx *= 1 - CFG.wallSpeedLoss;
      this.vz *= 1 - CFG.wallSpeedLoss;
      if (vn > 4) {
        this.race.emit('wall', this, vn);
        this.vis.bump = Math.min(1, vn / 20);
        if (this.drift) this.endDrift(false);
      }
    }
    this.relocate();
  }

  // Gravity right now: scaled down under water (track.water), the same as ever everywhere else.
  gravNow() {
    const w = this.track.water;
    return w && this.y < w.level ? CFG.gravity * w.gravity : CFG.gravity;
  }
  // Under water nothing sinks faster than water.sink (a glider keeps its own glide path).
  sinkCap() {
    const w = this.track.water;
    if (w && this.y < w.level && !this.gliding && this.vy < -w.sink) this.vy = -w.sink;
  }

  updateVertical(dt, py, surf) {
    const g = this.track.groundY(this.loc && this.loc.excess < 4 ? this.loc : null);
    // a column of bubbles rising from the floor lifts whatever drives into it (at up to lift.lift
    // units/s), easing off as it nears lift.h above the road, so it hovers there while it is in the
    // column (over a rising ledge it rides up with it); out of the column it floats back down
    const lift = this.loc && this.loc.excess < 4 ? this.track.zoneAt(this.loc, 'bubbles') : null;
    if (lift && !this.gliding && this.y < this.loc.y + lift.h) {
      if (this.onGround) {
        this.onGround = false;
        this.airT = 0;
        this.hopping = false;
        this.vy = Math.max(this.vy, 3);
        if (!(this.liftAt > this.race.time - 0.6)) this.race.emit('bubblelift', this, lift);
        this.liftAt = this.race.time;
      }
      const want = Math.min(lift.lift || 11, (this.loc.y + lift.h - this.y) * 4);
      this.vy = U.approach(this.vy, want, (this.gravNow() + 24) * dt) + this.gravNow() * dt;
    }
    if (this.onGround) {
      const lip = surf === 'ramp' || surf === 'glide';
      if (g === -Infinity && !lip) {
        this.onGround = false;
        this.airT = 0;
        return;
      }
      const yAir = this.y + this.vy * dt - 0.5 * this.gravNow() * dt * dt;
      if (g === -Infinity || g < yAir - 0.05 || (surf === 'ramp' && this.overCrest())) {
        // the ground fell away faster than gravity (or a ramp ran straight into a chasm): launch!
        this.onGround = false;
        this.airT = 0;
        if (surf === 'ramp') {
          this.vy *= CFG.rampLaunch;
          this.lastLaunch = this.race.time;
          this.race.emit('launch', this);
        } else if (surf === 'glide') {
          this.vy *= CFG.rampLaunch * CFG.glideLaunch;
          this.lastLaunch = this.race.time;
          this.openGlider();
        }
        this.y = yAir;
        this.vy -= (this.gliding ? CFG.glideGravity * this.glideFactor() ** 2 : this.gravNow()) * dt;
        return;
      }
      this.vy = (g - this.y) / dt;
      if (this.vy > 30) this.vy = 30;
      this.y = g;
      this.trackSafe(dt);
      return;
    }
    // airborne: a glider sinks gently, everything else falls
    this.airT += dt;
    if (this.gliding) {
      this.glideT += dt;
      // over the chasm it sinks gently; once there is road below again it tips into a dive
      // to land, so a fast glider doesn't sail on over the walls and bends beyond
      const f = this.glideFactor();
      const dive = g !== -Infinity && this.y > g + 1.5;
      const sink = (dive ? CFG.glideSink * CFG.glideDive : CFG.glideSink) * f;
      this.vy = Math.max(-sink, this.vy - CFG.glideGravity * f * f * (dive ? 2 : 1) * dt);
    } else {
      this.vy -= this.gravNow() * dt;
      this.sinkCap();
    }
    this.y += this.vy * dt;
    if (g !== -Infinity && this.y <= g) {
      if (this.y >= g - 0.9 || this.airT < 0.05) this.land(g);
    }
    const ref = this.loc ? this.loc.y : py;
    if (this.y < ref - 9 || this.lostT > 120) this.startFall();
  }

  // Topping a mogul fast enough that its crest curves away quicker than gravity can hold the
  // kart down (from just before the top): it takes off.
  overCrest() {
    if (!this.loc) return false;
    const z = this.track.zoneAt(this.loc, 'hump');
    if (!z) {
      // a rolling wave's crest, met at the kart's speed relative to the wave
      const w = this.track.water ? this.track.zoneAt(this.loc, 'wave') : null;
      if (!w) return false;
      const q = this.track.waveAt(w, this.loc.s);
      if (q.u < 0.35 || q.u > 0.8) return false;
      const crest = w.crest || 9, rel = this.vf - (w.c || 0);
      return w.h * (Math.PI / crest) ** 2 * Math.sin(Math.PI * q.u) * rel * rel > this.gravNow();
    }
    const L = z.s1 - z.s0 || 1, u = (this.loc.s - z.s0) / L;
    if (u < 0.4 || u > 0.75) return false;
    const curve = z.h * (Math.PI / L) ** 2 * Math.sin(Math.PI * u);
    return curve * this.vf * this.vf > this.gravNow();
  }

  // A glider flies a fixed glide path whatever the engine class: it sinks in proportion to its
  // speed (exactly CFG.glideSink at boosted top speed) and its glide gravity goes with the
  // square, so slow and fast karts trace the same arc and course gaps suit every class.
  glideFactor() {
    return U.clamp(Math.max(0, this.vf) / (CFG.topSpeed * CFG.boostSpeed), 0.4, 1.6);
  }

  // Off a glide ramp: the glider unfolds. A drift in progress fires its mini-turbo now.
  openGlider() {
    if (this.drift) this.endDrift(true);
    this.hopping = false;
    this.gliding = true;
    this.glideT = 0;
    this.race.emit('glide', this);
  }

  // Bumping on anti-gravity road (another kart or a bumper) gives a little spin boost.
  spinBoost() {
    if (this.spinBoostCD > 0 || this.falling || this.race.state !== 'race') return false;
    this.spinBoostCD = 0.5;
    this.giveBoost(CFG.spinBoostTime, 'spin');
    this.race.emit('spinboost', this);
    return true;
  }

  // Lean and pitch with the road under the wheels (visual and camera only), measured in the
  // kart's own frame so a kart crossing a banked road at an angle tilts the right way.
  updatePose(dt) {
    let roll = 0, pitch = 0;
    const loc = this.loc;
    if (this.onGround && loc && loc.excess < 4) {
      const fx = Math.cos(this.head), fz = Math.sin(this.head);
      const slope = (loc.slope || 0) + this.track.zoneSlope(loc);
      const bank = loc.bank || 0;
      // ground rise per unit forward and per unit to the right (road frame: +t uphill by slope,
      // +n downhill by bank)
      const upF = slope * (fx * loc.tx + fz * loc.tz) - bank * (fx * loc.nx + fz * loc.nz);
      const upR = slope * (-fz * loc.tx + fx * loc.tz) - bank * (-fz * loc.nx + fx * loc.nz);
      pitch = Math.atan(upF);
      roll = Math.atan(-upR);
    }
    const e = 1 - Math.exp(-10 * dt);
    this.bank += (roll - this.bank) * e;
    this.slopePitch += (pitch - this.slopePitch) * e;
  }

  land(g) {
    const impact = -this.vy;
    this.y = g;
    // touch down moving with the ground: on a steep downhill (or sliding down a banked curve) a
    // kart that stopped dead would find the road dropping away on the very next step and bounce
    // off it again after every hop
    this.vy = Math.min(0, this.groundRate());
    this.onGround = true;
    this.gliding = false;
    this.glideT = 0;
    this.vis.squash = Math.min(0.35, 0.05 + impact * 0.018) * CFG.squashStretch;
    if (this.airT > 0.35) this.race.emit('land', this, impact);
    if (this.hopping) {
      this.hopping = false;
      this.startDrift();
    }
    if (this.trick) {
      this.trick = false;
      this.giveBoost(CFG.trickBoostTime, 'trick');
    }
    this.airT = 0;
  }

  // How fast the ground under the kart rises (+) or falls as it drives over it: the road's slope
  // (with ramps and moguls) along the way it moves, and its bank across.
  groundRate() {
    const loc = this.loc;
    if (!loc || !loc.path || loc.excess > 0.25) return 0;
    const vt = this.vx * loc.tx + this.vz * loc.tz, vn = this.vx * loc.nx + this.vz * loc.nz;
    return ((loc.slope || 0) + this.track.zoneSlope(loc)) * vt - (loc.bank || 0) * vn;
  }

  // Remember where we last drove safely, for the cloud rescue.
  trackSafe(dt) {
    this.safeT += dt;
    const loc = this.loc;
    if (this.safeT < 0.25 || !loc || !loc.onRoad || loc.excess > -1) return;
    const T = this.track;
    if (T.zoneAt(loc, 'gap') || T.zoneAt(loc, 'ramp')) return;
    // nor on a glide ramp, a mogul, a steep anti-gravity bank or the run-up to a chasm: the
    // last flatter spot behind is kept instead
    if (T.zoneAt(loc, 'glide') || T.zoneAt(loc, 'hump') || Math.abs(loc.bank || 0) > STEEP_BANK) return;
    if (T.gapAhead(loc.path, loc.s, 15)) return;
    this.safeT = 0;
    const p = loc.path;
    // keep rescues off the very edges and away from gate mouths
    const s = loc.s, d = U.clamp(loc.d, -loc.hw * 0.4, loc.hw * 0.4);
    const pt = p.point(s, d);
    this.lastSafe = { x: pt.x, y: pt.y, z: pt.z, head: pt.head, path: p, s };
  }

  // cause 'stuck': the rescue cloud lifts a wedged kart out, without the fall's coin penalty
  startFall(cause) {
    if (this.falling) return;
    this.falling = true;
    this.fallT = 0;
    this.drift = 0;
    this.boostT = 0;
    this.gliding = false;
    this.glideT = 0;
    this.rescueTime = CFG.respawnTime;
    // fell into a jump's chasm (or came down short of its far side)? get set down on the far
    // side instead of in front of it again
    const loc = this.loc, safe = this.lastSafe;
    if (loc && loc.path) {
      for (const z of loc.path.zones) {
        // (a gap marked back sets you down where you last drove safely, in front of it again)
        if (z.kind !== 'gap' || z.back || loc.s < z.s0 - 24) continue;
        const short = safe && safe.path === loc.path && safe.s < z.s0 && loc.s < z.s1 + 60;
        if (loc.s > z.s1 + 3 && !short) continue;
        const p = loc.path.point(z.s1 + 6, 0);
        this.lastSafe = { x: p.x, y: p.y, z: p.z, head: p.head, path: loc.path, s: z.s1 + 6 };
        // across a long glider chasm the cloud takes its time: falling is never a shortcut
        const carried = z.s1 + 6 - Math.max(loc.s, z.s0);
        if (carried > 40) this.rescueTime += (carried - 40) / Math.max(10, this.baseSpeed());
      }
    }
    if (cause === 'stuck') {
      // no drop first (it is on solid ground): the cloud lifts it straight out
      this.fallT = 0.6;
      this.vx = this.vz = this.vy = 0;
      this.race.emit('stuck', this);
      return;
    }
    this.race.emit('fall', this);
    // drop a third of your coins into the void
    this.loseCoins(Math.min(this.coins, 3));
  }
  updateFall(dt) {
    this.fallT += dt;
    if (this.fallT < 0.6) {
      this.vy -= this.gravNow() * dt;
      this.sinkCap();
      this.y += this.vy * dt;
      this.x += this.vx * dt * 0.5;
      this.z += this.vz * dt * 0.5;
      return;
    }
    const rescue = this.rescueTime || CFG.respawnTime;
    if (this.fallT < rescue + 0.6) {
      // the rescue cloud carries you back
      const s = this.lastSafe;
      const k = U.clamp((this.fallT - 0.6) / rescue, 0, 1);
      if (!this.rescueFrom) this.rescueFrom = { x: this.x, y: Math.max(this.y, s.y - 6), z: this.z };
      const e = U.easeInOut(k);
      this.x = U.lerp(this.rescueFrom.x, s.x, e);
      this.z = U.lerp(this.rescueFrom.z, s.z, e);
      this.y = U.lerp(this.rescueFrom.y, s.y + 4, e) + Math.sin(k * Math.PI) * 3;
      this.head = s.head;
      return;
    }
    const s = this.lastSafe;
    this.falling = false;
    this.rescueFrom = null;
    // the race counts the distance the cloud carried you (forward over a chasm, or back)
    const was = this.lastMainS;
    this.setPos(s.x, s.y + 0.6, s.z, s.head);
    this.lastMainS = was;
    this.teleported = true;
    this.onGround = false;
    this.airT = 0.1;
    this.race.emit('respawn', this);
  }

  // ---------- loops (see js/loop.js) ----------
  // Put the kart on a loop's rail. lu = distance into the loop, ld = offset across it, lyaw =
  // heading relative to the loop's forward, lvl = sideways slide, lh = hop height off the road.
  enterLoop(lp) {
    const loc = this.loc;
    const fx = Math.cos(this.head), fz = Math.sin(this.head);
    const vf = this.vx * fx + this.vz * fz, vl = -this.vx * fz + this.vz * fx;
    const frac = U.clamp((loc.s - lp.s0) / (lp.s1 - lp.s0), 0, 1);
    this.loop = lp;
    this.lu = frac * lp.length;
    this.ld = U.clamp(loc.d, -(lp.hw - KART_R * 0.8), lp.hw - KART_R * 0.8);
    let yaw = this.head - lp.head0;
    while (yaw > Math.PI) yaw -= Math.PI * 2;
    while (yaw < -Math.PI) yaw += Math.PI * 2;
    this.lyaw = U.clamp(yaw, -0.7, 0.7);
    this.vf = Math.max(vf, this.baseSpeed() * 0.5);
    this.lvl = vl;
    this.lh = this.onGround ? 0 : Math.max(0, this.y - loc.y);
    if (this.lh <= 0) this.onGround = true;
    this.gliding = false;
    this.antigrav = true;
    this.loopF = this.loopF || [1, 0, 0];
    this.loopU = this.loopU || [0, 1, 0];
    this.loopLoc = this.loopLoc || {};
    this.race.emit('loop', this, lp);
    this.placeOnLoop(1 / 60);
  }

  // One step on a loop: the same driving as on the road (gas, boosts, steering, grip, drifting,
  // walls), on the loop unrolled into a straight strip. Magnetic like anti-gravity road: a little
  // of gravity slows the climb and speeds the way down, nobody falls off, and nobody drops below
  // half their top speed inside (a spin-out or a stomp can't leave a kart hanging upside down).
  updateLoop(dt) {
    const lp = this.loop, c = this.ctl, v = this.vis;
    if (this.boostT > 0) this.boostT -= dt;
    if (this.starT > 0) this.starT -= dt;
    if (this.stallT > 0) this.stallT -= dt;
    if (this.squishT > 0) this.squishT -= dt;
    if (this.spinBoostCD > 0) this.spinBoostCD -= dt;
    if (this.spinT > 0) {
      this.spinT -= dt;
      v.spin += dt * 14 * Math.min(1, this.spinT * 2 + 0.3);
      if (this.spinT <= 0) v.spin = 0;
    }
    const ok = this.controllable && (this.race.state === 'race' || this.race.state === 'done');
    const gas = ok && c.gas, brake = ok && c.brake;
    this.steer = U.approach(this.steer, ok ? U.clamp(c.steer, -1, 1) : 0, CFG.steerResponse * dt);
    const fr = lp.frame(this.lu, this._lfr || (this._lfr = {}));
    this.surface = this.onGround ? 'road' : 'air';
    const base = this.baseSpeed();
    let max = base;
    if (this.boostT > 0) max = base * CFG.boostSpeed;
    if (this.starT > 0) max = Math.max(max, base * CFG.starSpeed);
    this.maxNow = max;
    let vf = this.vf, vl = this.lvl || 0;
    if (this.onGround) {
      const accel = CFG.accel * this.race.cc.accel * this.tune.accel;
      if (this.boostT > 0 && vf < max) vf = Math.min(max, vf + CFG.boostAccel * dt);
      else if (gas && !brake) {
        if (vf < max) vf = Math.min(max, vf + accel * (1 - 0.72 * (vf / max) ** 2) * dt);
        else vf = U.approach(vf, max, 26 * dt);
      } else if (brake) vf -= CFG.brakeDecel * dt;
      else {
        vf = U.approach(vf, 0, CFG.coastDecel * dt);
        if (vf > max) vf = U.approach(vf, max, 26 * dt);
      }
    }
    vf -= this.gravNow() * fr.fy * 0.3 * dt;
    vf = Math.max(vf, base * 0.5);
    const sp = Math.abs(vf);
    let turn;
    if (this.drift) {
      const m = 1 + this.steer * this.drift * CFG.driftSteerRange;
      turn = this.drift * CFG.steerRate * CFG.driftTurn * 0.78 * m * this.tune.handling * Math.min(1, sp / 10);
    } else {
      const high = 1 - 0.2 * U.clamp((sp - base * 0.55) / (base * 0.6), 0, 1);
      turn = this.steer * CFG.steerRate * this.tune.handling * high;
    }
    if (!this.onGround) turn *= 0.8;
    this.yawRate = turn;
    this.lyaw = U.clamp(this.lyaw + turn * dt, -0.7, 0.7);
    const grip = CFG.grip * this.tune.grip * (this.onGround ? 1 : 0.08);
    const slide = this.drift ? -this.drift * sp * CFG.driftSlide * 0.32 : 0;
    vl += (slide - vl) * (1 - Math.exp(-grip * dt));
    this.vf = vf;
    this.lvl = vl;
    this.updateDrift(dt, ok, sp);
    // a hop leaves the loop's road along its normal and falls back onto it
    if (!this.onGround) {
      this.airT += dt;
      this.vy -= CFG.gravity * dt;
      this.lh = (this.lh || 0) + this.vy * dt;
      if (this.lh <= 0) {
        this.lh = 0;
        this.vy = 0;
        this.onGround = true;
        this.airT = 0;
        if (this.hopping) {
          this.hopping = false;
          this.startDrift();
        }
      }
    } else this.lh = 0;
    // along and across the strip
    const cu = Math.cos(this.lyaw), su = Math.sin(this.lyaw);
    let va = this.vf * cu - this.lvl * su, vc = this.vf * su + this.lvl * cu;
    this.lu += va * dt;
    this.ld += vc * dt;
    const lim = lp.hw - KART_R * 0.8;
    if (Math.abs(this.ld) > lim) {
      const side = this.ld > 0 ? 1 : -1;
      this.ld = side * lim;
      if (vc * side > 0) {
        if (vc * side > 4) {
          this.race.emit('wall', this, vc * side);
          this.vis.bump = Math.min(1, (vc * side) / 20);
        }
        vc = -vc * CFG.wallBounce;
        va *= 1 - CFG.wallSpeedLoss * U.clamp(Math.abs(vc) / (Math.abs(va) + 1), 0, 1);
        this.lyaw *= 0.5;
        const c2 = Math.cos(this.lyaw), s2 = Math.sin(this.lyaw);
        this.vf = Math.max(base * 0.5, va * c2 + vc * s2);
        this.lvl = -va * s2 + vc * c2;
      }
    }
    if (this.lu >= lp.length) {
      this.leaveLoop();
      return;
    }
    this.placeOnLoop(dt);
    this.agBlend = U.approach(this.agBlend, 1, 4 * dt);
    // visuals, as on the road
    v.roll = U.lerp(v.roll, (-this.steer * 0.08 - this.drift * 0.16) * Math.min(1, sp / 15), 1 - Math.exp(-10 * dt));
    v.pitch = U.lerp(v.pitch, 0, 1 - Math.exp(-8 * dt));
    v.squash = U.lerp(v.squash, 0, 1 - Math.exp(-9 * dt));
    v.wheel += this.vf * dt * 2.2;
    v.bump = Math.max(0, v.bump - dt * 3);
    v.shake = Math.max(0, v.shake - dt * 2.5);
  }

  // World position, velocity, pose and a road location (for progress) from the kart's place on
  // its loop.
  placeOnLoop(dt) {
    const lp = this.loop;
    const fr = lp.point(this.lu, this.ld, this.lh || 0, this._lpt || (this._lpt = {}));
    const px = this.x, py = this.y, pz = this.z;
    this.x = fr.x;
    this.y = fr.y;
    this.z = fr.z;
    this.vx = (this.x - px) / dt;
    this.vz = (this.z - pz) / dt;
    this.loopVY = (this.y - py) / dt;
    this.head = lp.head0 + this.lyaw;
    // the kart's own forward (the loop's, turned by its yaw about the loop's normal) and normal
    const cu = Math.cos(this.lyaw), su = Math.sin(this.lyaw);
    const F = this.loopF, Up = this.loopU;
    F[0] = fr.fx * cu + fr.rx * su;
    F[1] = fr.fy * cu + fr.ry * su;
    F[2] = fr.fz * cu + fr.rz * su;
    Up[0] = fr.ux;
    Up[1] = fr.uy;
    Up[2] = fr.uz;
    this.loopPitch = Math.asin(U.clamp(fr.fy, -1, 1));
    this.bank = 0;
    this.slopePitch = 0;
    // where it counts as being on the main road
    const T = this.track, s = lp.mainS(this.lu);
    const p = T.main.point(s, 0, this._lmp || (this._lmp = {}));
    const L = this.loopLoc;
    L.path = T.main;
    L.i = p.i;
    L.s = s;
    L.mainS = s;
    L.d = this.ld;
    L.hw = lp.hw;
    L.sh = 1;
    L.excess = -1;
    L.onRoad = true;
    L.over = 0;
    L.yc = p.yc;
    L.y = p.yc;
    L.bank = 0;
    L.tx = p.tx;
    L.tz = p.tz;
    L.nx = p.nx;
    L.nz = p.nz;
    L.slope = 0;
    this.loc = L;
    this.path = T.main;
  }

  // Off the end of the loop and back onto the road, moving the way it was.
  leaveLoop() {
    const lp = this.loop, T = this.track;
    const over = this.lu - lp.length;
    const p = T.main.point(lp.s1 + over, this.ld);
    this.loop = null;
    this.head = p.head + this.lyaw;
    const fx = Math.cos(this.head), fz = Math.sin(this.head);
    this.vx = fx * this.vf - fz * this.lvl;
    this.vz = fz * this.vf + fx * this.lvl;
    this.x = p.x;
    this.z = p.z;
    this.y = p.y + (this.lh || 0);
    if (this.onGround) this.vy = 0;
    this.loc = {};
    this.relocate();
    this.race.emit('loopout', this, lp);
  }

  // ---------- damage ----------
  spinOut(t, cause) {
    if (this.starT > 0 || this.falling) return false;
    if (!this.bot && CFG.godMode) return false;
    if (this.spinT > 0.2) return false;
    this.spinT = t;
    this.spinTotal = t;
    this.drift = 0;
    this.driftT = 0;
    this.driftLevel = 0;
    this.boostT = 0;
    // shed speed fast
    this.vx *= 0.35;
    this.vz *= 0.35;
    if (this.loop) this.vf *= 0.35;
    this.loseCoins(Math.min(this.coins, cause === 'banana' ? 1 : 3));
    this.race.emit('hit', this, cause);
    return true;
  }
  squish(t) {
    if (this.starT > 0) return false;
    if (!this.bot && CFG.godMode) return false;
    if (this.squishT > 0) return false;
    this.squishT = t;
    this.vx *= 0.2;
    this.vz *= 0.2;
    if (this.loop) this.vf *= 0.2;
    this.loseCoins(Math.min(this.coins, 2));
    this.race.emit('squish', this);
    return true;
  }
  loseCoins(n) {
    if (n <= 0) return;
    this.coins -= n;
    this.race.emit('coinloss', this, n);
  }
  addCoins(n) {
    const before = this.coins;
    this.coins = Math.min(10, this.coins + n);
    this.coinsGot += n;
    this.race.emit('coin', this, n, before);
  }
}
