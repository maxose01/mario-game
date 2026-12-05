'use strict';
// The big-screen app: boots the renderer, runs the fixed-timestep loop, moves between the
// title (an attract-mode race), lobby, garage, race and results, routes race events to the
// speakers and the phones, and keeps the frame rate up on slow screens (Perf, below).
// The race moves in fixed steps and is drawn in between them (Smooth, in view.js), so the
// picture stays even at any screen rate.
// On a point-to-point run the music follows the sections (whichever human is furthest along
// picks the song), and a racer alone on the course without bots gets a staff ghost to chase.

// The staff ghost's kart: the fastest stock build (course staff times are set with it).
const STAFF_KART = { character: 'mudlet', body: 'classic', wheels: 'standard', paint: 'gold' };

// The frame-rate governor (Edit Panel: "Auto-lower resolution when slow"). A frame that misses
// the screen's refresh is a stutter, and a stuttering picture is what makes you oversteer. So it
// watches how much of each second went into slow frames and, when that is a lot, takes quality
// away step by step: the 3D resolution down to 72%, then the real-time shadows, then the
// resolution on down to 50%. It only ever gives quality back while nobody is steering (the
// title screen's attract race, a race's intro and countdown), because trying a step up costs a
// second of stutter if the screen can't take it. What a screen settled on is remembered, so the
// next race (and the next visit) starts there instead of finding it out again.
// If everything has been taken away and the frames are no quicker for it, the limit isn't the
// graphics card (a TV fed 30 pictures a second, say): it then gives all of it back and leaves
// the picture alone.
const PERF_KEY = 'claykart.perf.v1';
const PERF_STEP = 0.85, PERF_MIN = 0.5, PERF_SHADOWS_AT = 0.73;
// A frame longer than this missed its refresh (50 Hz screens take 20 ms per frame, 60 Hz 16.7).
const PERF_SLOW_DT = 0.0215;
// The 3D view is never drawn with more pixels than this (2560 x 1440) times the Edit Panel's
// render resolution squared: on a 4K or retina screen the clay looks the same and the graphics
// card has less than half the work. The HUD keeps the screen's full resolution.
const PERF_PIXELS = 2560 * 1440;
const Perf = {
  scale: 1,
  t: 0, // the window being measured: seconds, and how many of them went into slow frames
  slowT: 0,
  n: 0, // frames in the window
  calm: 0, // seconds without stutter since the last change
  hold: 0, // seconds to look away after a change (the change itself costs a frame or two)
  triedShadows: false, // shadows get one try at coming back per visit
  from: null, // where a run of lowering started: { scale, noShadows, dt (the frame time then) }
  capped: 0, // the frame time lowering couldn't improve (0 = not found to be capped)
  init() {
    const s = Store.get(PERF_KEY, null);
    if (!s || !CFG.autoRes) return;
    this.scale = U.clamp(Number(s.scale) || 1, PERF_MIN, 1);
    Quality.noShadows = !!s.noShadows;
  },
  save() {
    Store.set(PERF_KEY, { scale: this.scale, noShadows: Quality.noShadows });
  },
  // Is nobody steering right now? (The showroom screens are light, so they say nothing about
  // what a race can take.)
  free() {
    if (App.screen === 'race') return !!App.race && (App.race.state === 'intro' || App.race.state === 'countdown') && !App.paused;
    return App.screen === 'title' && !!App.demo;
  },
  // rawDt: the real time since the last frame
  frame(rawDt) {
    if (!CFG.autoRes) {
      if (this.scale !== 1 || Quality.noShadows) {
        this.scale = 1;
        Quality.noShadows = false;
        App.resize(true);
      }
      return;
    }
    // a hidden tab, or a stall that isn't the renderer's speed (a course being built): start over
    if (document.visibilityState !== 'visible' || rawDt > 0.5) {
      this.t = this.slowT = this.n = 0;
      return;
    }
    if (this.hold > 0) {
      this.hold -= rawDt;
      return;
    }
    this.t += rawDt;
    this.n++;
    if (rawDt > PERF_SLOW_DT) this.slowT += rawDt;
    if (this.t < 1) return;
    const slow = this.slowT / this.t, dt = this.t / this.n;
    this.t = this.slowT = this.n = 0;
    if (slow > 0.3) {
      this.calm = 0;
      // (found to be capped: only frames that got a good deal slower still are ours to fix)
      if (this.capped && dt < this.capped * 1.4) return;
      this.capped = 0;
      this.lower(dt);
    } else {
      this.from = null;
      if (slow < 0.04) {
        this.calm += 1;
        if (this.calm >= 4 && this.free()) this.raise();
      } else this.calm = 0;
    }
  },
  // dt: the average frame time of the slow second that asked for this
  lower(dt) {
    if (!this.from) this.from = { scale: this.scale, noShadows: Quality.noShadows, dt };
    if (this.scale <= PERF_SHADOWS_AT && Quality.shadows()) Quality.noShadows = true;
    else if (this.scale > PERF_MIN) this.scale = Math.max(PERF_MIN, this.scale * PERF_STEP);
    else {
      // nothing left to take away. If the frames are no quicker than when this started, it was
      // never the graphics card: give everything back and leave the picture alone.
      if (dt > this.from.dt * 0.85) {
        this.scale = this.from.scale;
        Quality.noShadows = this.from.noShadows;
        this.capped = dt;
        this.from = null;
        this.changed();
      }
      return;
    }
    this.changed();
  },
  raise() {
    if (this.scale < 1) this.scale = Math.min(1, this.scale / PERF_STEP + 0.001);
    else if (Quality.noShadows && !this.triedShadows && this.calm >= 10) {
      Quality.noShadows = false;
      this.triedShadows = true;
    } else return;
    this.changed();
  },
  changed() {
    this.calm = 0;
    this.hold = 0.6;
    App.resize(true);
    this.save();
  },
};

const App = {
  screen: null,
  history: [],
  solo: false,
  race: null,
  view: null,
  demo: null,
  demoView: null,
  showroom: null,
  paused: false,
  fps: 0,
  pxW: 0,
  pxH: 0,
  alpha: 1, // how far the frame being drawn is between the last two simulation steps
  lastResults: null,

  boot() {
    Clay.init();
    Clay3D.init();
    loadParams();
    Save.load();
    Party.init();
    this.gl = $('gl');
    this.hud = $('hud');
    this.hctx = this.hud.getContext('2d');
    this.frameEl = $('frame');
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.gl, antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
      $('ui').innerHTML = '<div class="card fatal"><h2>WebGL is not available</h2><p>Clay Kart needs a browser with WebGL. Try a recent Chrome, Edge, Firefox or Safari.</p></div>';
      return;
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor('#2b1838');
    // (asking the graphics driver for every shader's error log makes it finish each one on the
    // spot, one at a time; without that it can build them side by side)
    this.renderer.debug.checkShaderErrors = false;
    Perf.init();
    window.clayKart = this; // handy from the console
    Input.init();
    Input.onUiKey = (code) => this.uiKey(code);
    Input.onNav = (dir, e) => this.nav(dir, e);
    Screens.init();
    EditPanel.init();
    Monitor.init();
    this.initButtons();
    this.initTouch();
    this.resize(true);
    window.addEventListener('resize', () => this.resize());
    if (document.fonts && document.fonts.load) document.fonts.load(`700 20px ${FONT}`).catch(() => {});
    this.go('title');
    // reloaded mid-party? reopen the same room straight away so the phones reconnect
    try {
      if (sessionStorage.getItem('claykart.room')) Party.open();
    } catch (e) {
      /* storage unavailable */
    }
    let last = performance.now(), acc = 0, frames = 0, fpsT = last;
    const loop = (now) => {
      requestAnimationFrame(loop);
      // (the first frame's clock can be older than the end of a long start-up: never go backwards,
      // or the race would stand still until the time was made up)
      let dt = Math.max(0, (now - last) / 1000);
      last = now;
      Monitor.frame(dt);
      Perf.frame(dt);
      if (dt > 0.1) dt = 0.1;
      Clay.setTime(now / 1000);
      // (a frame that threw left the karts where they were drawn: put the real state back first)
      Smooth.restore();
      acc = this.tick(dt, acc);
      this.draw(dt);
      Smooth.restore();
      frames++;
      if (now - fpsT >= 1000) {
        this.fps = Math.round((frames * 1000) / (now - fpsT));
        frames = 0;
        fpsT = now;
      }
    };
    requestAnimationFrame(loop);
  },

  // ---------- screens ----------
  phase() {
    return this.screen === 'race' ? 'race' : this.screen === 'results' ? 'results' : this.screen === 'garage' ? 'garage' : 'lobby';
  },

  go(name) {
    if (this.screen && this.screen !== name && this.screen !== 'race') this.history.push(this.screen);
    this.screen = name;
    if (name !== 'title') this.stopDemo();
    if (name === 'title') {
      this.endRace();
      this.startDemo();
      Sound.playSong('title');
    } else if (name === 'lobby' || name === 'garage' || name === 'howto') {
      if (name !== 'howto') this.endRace();
      Sound.playSong('lobby');
    }
    Screens.show(name === 'race' ? null : name);
    this.refreshShowroom();
    this.showTouch();
    Party.sendState();
  },

  menu(target) {
    Sound.init();
    Sound.play('select');
    if (target === 'lobby') {
      this.solo = false;
      Party.open();
      this.go('lobby');
    } else if (target === 'quick') {
      this.solo = true;
      if (!Party.list().length) Party.localJoin(matchMedia('(pointer: coarse)').matches ? 'touch' : 'kb');
      this.go('lobby');
    } else if (target === 'back') {
      let prev = this.history.pop();
      while (prev === this.screen && this.history.length) prev = this.history.pop();
      this.go(prev && prev !== 'race' ? prev : 'title');
    } else this.go(target);
  },

  addKeyboard() {
    const kbs = Party.list().filter((p) => p.kind === 'local' && p.src.startsWith('kb'));
    if (kbs.length >= 2) return this.toast('Two keyboard racers is the limit');
    if (kbs.length === 1) {
      // split the keyboard: first player WASD, second the arrow keys
      kbs[0].src = 'kb1';
      Party.localJoin('kb2');
      this.toast('Keyboard split: WASD + Shift/Q, and arrows + / and .');
    } else Party.localJoin('kb');
    this.refreshShowroom();
  },

  // Settings and flow, from the big screen or the party leader's phone.
  leaderAction(act, v) {
    const s = Party.settings;
    Sound.init();
    switch (act) {
      case 'track':
        if (TRACK_DEFS.some((t) => t.id === v)) s.track = v;
        break;
      case 'laps':
        s.laps = U.clamp(Math.round(Number(v)) || 3, 1, 9);
        break;
      case 'cc':
        if (CC_CLASSES[v]) s.cc = Number(v);
        break;
      case 'bots':
        s.bots = !!v;
        break;
      case 'items':
        s.items = !!v;
        break;
      case 'start':
      case 'again':
      case 'restart':
        // a new race waits for everyone's Ready (restarting the race on screen doesn't)
        if (act !== 'restart' && !this.readyCheck()) return;
        this.paused = false;
        // (straight on from the results, or a restart: the grid carries over; see startRace)
        return this.startRace(act === 'start' ? null : act);
      case 'next': {
        if (!this.readyCheck()) return;
        const i = TRACK_DEFS.findIndex((t) => t.id === s.track);
        s.track = TRACK_DEFS[(i + 1) % TRACK_DEFS.length].id;
        Party.saveSettings();
        return this.startRace('next');
      }
      case 'lobby':
        this.paused = false;
        return this.go('lobby');
      case 'resume':
        return this.togglePause(false);
      case 'pause':
        return this.togglePause(true);
      default:
        return;
    }
    Sound.play('select');
    Party.saveSettings();
    Party.changed();
  },

  // Is everyone ready for a new race? If not, say who we are waiting for, here and on the
  // leader's phone.
  readyCheck() {
    const waiting = Party.waiting();
    if (!waiting.length) return true;
    const who = Party.names(waiting);
    this.toast(`Waiting for ${who} to tap Ready`);
    Sound.play('locked');
    Party.tellLeader({ t: 'wait', who });
    return false;
  },

  onPartyChange(kind, p) {
    if (this.screen === 'lobby' || this.screen === 'garage') this.refreshShowroom();
    if (this.screen === 'race' && this.race && p.kartIdx !== undefined) {
      const k = this.race.karts[p.kartIdx];
      if (kind === 'leave' && !k.finished) this.race.setAutopilot(k, true);
      if (kind === 'join' && !k.finished) this.race.setAutopilot(k, false);
    }
  },

  // ---------- 3D backdrops ----------
  // The title screen's attract-mode race, on a random course (avoid: a course id to skip).
  startDemo(avoid) {
    if (this.demo) return;
    const rnd = U.rng((Math.random() * 1e9) | 0);
    const others = TRACK_DEFS.filter((t) => t.id !== avoid);
    const pool = others.length ? others : TRACK_DEFS;
    const track = pool[Math.floor(rnd() * pool.length)].id;
    this.demoEndT = 0;
    const racers = [];
    for (let i = 0; i < 8; i++) {
      const cfg = randomKart(rnd);
      racers.push({ name: findPart('character', cfg.character).name, bot: true, config: cfg });
    }
    this.demo = new Race({ track, laps: 99, cc: 150, racers, demo: true, items: true });
    this.demo.state = 'race';
    this.demoView = new RaceView(this.demo, [], { spectator: true });
    this.demoView.warm(this.renderer);
  },
  stopDemo() {
    if (!this.demo) return;
    Smooth.restore();
    this.demoView.dispose();
    this.demo = this.demoView = null;
  },
  // A point-to-point attract race never finishes (its bots park in the run-out), so a couple
  // of seconds after its leader reaches the finish line the show moves on to another course.
  watchDemo(dt) {
    const d = this.demo;
    if (!d.p2p || !(d.goal > 0)) return;
    if (d.leaderS < d.goal - 20) return;
    this.demoEndT += dt;
    if (this.demoEndT < 2.5) return;
    const was = d.track.id;
    this.stopDemo();
    this.startDemo(was);
  },

  refreshShowroom() {
    const scr = this.screen;
    if (scr !== 'lobby' && scr !== 'garage' && scr !== 'results' && scr !== 'howto') return;
    if (!this.showroom) this.showroom = new Showroom();
    if (scr === 'lobby' || scr === 'howto') {
      this.showroom.setLayout('row', Party.players.map((p) => p && { config: p.config, color: SLOT_COLORS[p.slot], label: p.name, slot: p.slot }));
    } else if (scr === 'garage') {
      const p = Screens.garagePlayer();
      const cfg = p ? p.config : Save.ownedConfig(Save.data.local.kb && Save.data.local.kb.config, Save.wallet('local:kb'));
      this.showroom.setLayout('single', [{ config: cfg, color: p ? SLOT_COLORS[p.slot] : '#8a6a9a' }]);
    } else if (scr === 'results' && this.lastResults) {
      this.showroom.setLayout('podium', this.lastResults.slice(0, 3).map((r) => ({ config: r.config, color: r.slot >= 0 ? SLOT_COLORS[r.slot] : null, label: r.name, slot: r.slot })));
    }
  },

  // ---------- racing ----------
  // carry: how the race follows the one before. 'again' or 'next' (straight on from its results):
  // the same bots come back and everyone lines up in the order they finished it, the winner on
  // pole; 'restart': the same field lines up as that race did. Otherwise (a race started from
  // the lobby) new bots, with the humans at the back. Anyone who wasn't in the race before
  // starts behind those who were.
  startRace(carry) {
    const humans = Party.list();
    if (!humans.length) {
      this.toast('Add a racer first');
      return;
    }
    // building a course can hold this screen up for a moment: the phones give it time
    Party.broadcast({ t: 'loading' });
    this.endRace('restart');
    this.stopDemo();
    const s = Party.settings;
    const racers = [], keys = [];
    const rnd = U.rng((Math.random() * 1e9) | 0);
    const prev = this.lineup;
    const grid = prev && carry ? (carry === 'restart' ? prev.start : prev.finish) : null;
    for (const p of humans) {
      p.inputAge = 0;
      p.result = null;
      p.kartIdx = racers.length;
      const key = Save.walletKey(p);
      keys.push(key);
      racers.push({ name: p.name, config: p.config, bot: false, slot: p.slot, color: SLOT_COLORS[p.slot], grid: grid ? grid.get(key) : undefined });
    }
    const total = s.bots ? 8 : humans.length;
    const used = humans.map((p) => p.config.character);
    // the bots of the race before, back for this one (any whose character a human now drives
    // stays out)
    if (grid) {
      // (the best placed first, should there be fewer seats for bots now)
      const at = (b) => (grid.has(b.key) ? grid.get(b.key) : Infinity);
      for (const b of prev.bots.slice().sort((a, c) => at(a) - at(c))) {
        if (racers.length >= total || used.includes(b.config.character)) continue;
        used.push(b.config.character);
        keys.push(b.key);
        racers.push({ name: b.name, config: b.config, bot: true, grid: grid.get(b.key) });
      }
    }
    while (racers.length < total) {
      const cfg = randomKart(rnd, used);
      used.push(cfg.character);
      keys.push('bot:' + cfg.character);
      racers.push({ name: findPart('character', cfg.character).name, config: cfg, bot: true });
    }
    // racing alone without bots: the staff ghost shows the way (and the time to beat)
    if (this.staffGhostOn()) racers.push({ name: 'Staff Ghost', bot: true, ghost: true, config: Object.assign({}, STAFF_KART) });
    const def = TRACK_DEFS.find((t) => t.id === s.track) || {};
    // the cargo-plane drop takes longer than the usual sweep down the start straight
    this.race = new Race({ track: s.track, laps: s.laps, cc: s.cc, racers, items: s.items, intro: def.planeDrop ? 4.6 : 2.6 });
    // who raced, and where they lined up (the finishing order is added with the results)
    const start = new Map();
    keys.forEach((key, i) => start.set(key, this.race.karts[i].gridSlot));
    this.lineup = { keys, start, finish: null, bots: racers.map((r, i) => r.bot && !r.ghost && { key: keys[i], name: r.name, config: r.config }).filter(Boolean) };
    Monitor.raceStart(this.race, humans);
    this.view = new RaceView(this.race, humans.map((p) => ({ slot: p.slot, idx: p.kartIdx, touch: p.src === 'touch' })));
    // every shader compiled and every mesh uploaded now, not the first time it comes into view
    this.view.warm(this.renderer);
    this.alpha = 1;
    this.raceDoneT = 0;
    this.paused = false;
    this.screen = 'race';
    this.audio = { wet: [], splashAt: [], rings: [], plane: null, drop: false };
    Screens.show(null);
    this.showTouch();
    Sound.tempoMul = 1;
    this.music = this.raceMusic();
    Sound.playSong(this.music);
    Party.sendState();
    const secs = this.race.p2p && this.race.sections ? this.race.sections.length : 0;
    Party.broadcast({ t: 'go', track: this.race.track.def.name, secs, lapMode: !!this.race.track.def.lapMode });
    $('gl').focus && $('gl').focus();
  },
  // A lone racer with bots off races the staff ghost (Edit Panel: Bots).
  staffGhostOn() {
    return !!CFG.staffGhost && !Party.settings.bots && Party.list().length === 1;
  },

  // why: 'quit' or 'restart' when a race ends before its results (for the health log)
  endRace(why = 'quit') {
    Smooth.restore();
    if (this.race && Monitor.race) Monitor.raceEnd(this.race, why);
    if (this.view) this.view.dispose();
    this.view = null;
    this.race = null;
    Engines.silence();
    for (const p of Party.list()) delete p.kartIdx;
  },

  // Pause or resume (by: the name of whoever did it from their phone). Any racer can pause and
  // resume; the race leader's phone also gets Restart and Quit while paused.
  togglePause(on, by) {
    if (this.screen !== 'race') return;
    const was = this.paused;
    this.paused = on === undefined ? !this.paused : on;
    if (this.paused === was && by) return;
    this.pausedBy = this.paused ? by || '' : '';
    Screens.show(this.paused ? 'pause' : null);
    $('pauseBy').textContent = this.paused ? (by ? `Paused by ${by}. ` : '') + (Party.leader() && Party.leader().kind === 'phone' ? `${Party.leader().name} can restart or quit from their phone.` : '') : '';
    Sound.play('select');
    if (this.paused) Engines.silence();
    Party.broadcast({ t: 'paused', v: this.paused, by: this.pausedBy });
  },

  applyControls() {
    const race = this.race;
    for (const p of Party.list()) {
      if (p.kartIdx === undefined) continue;
      const k = race.karts[p.kartIdx];
      if (!k || k.finished) continue;
      // a phone that dropped out, or one the big screen hasn't heard from for 1.5 s (a link that
      // silently stalled), hands its kart to the autopilot instead of steering it blind; it gets
      // it back the moment its input arrives again
      const away = p.kind === 'phone' && (!p.connected || p.inputAge > 1.5);
      if (away !== !!k.auto) race.setAutopilot(k, away);
      if (k.auto) continue;
      const c = p.ctl;
      k.ctl.steer = c.steer;
      k.ctl.gas = c.gas;
      k.ctl.brake = c.brake || !!c.brakeTap;
      k.ctl.drift = c.drift || !!c.driftTap;
      c.brakeTap = c.driftTap = false;
      // with auto-gas the engine would always flood on the grid: Drift revs it instead,
      // so holding Drift as the "1" appears gives the rocket start
      if (race.state === 'countdown' && c.autoGas) {
        k.ctl.gas = c.drift;
        k.ctl.drift = false;
      }
      k.ctl.item = c.item;
      k.ctl.back = c.back;
    }
  },

  tick(dt, acc) {
    const frozen = this.paused || (EditPanel.open && CFG.pauseWhileEditing);
    const scr = this.screen;
    this.handlePads();
    if (scr === 'race' && this.race) {
      const events = [];
      if (!frozen) {
        acc += dt * CFG.timeScale;
        let n = 0;
        while (acc >= STEP && n < 5) {
          Party.readControls();
          this.applyControls();
          Smooth.save(this.race);
          this.race.update(STEP);
          for (const e of this.race.drainEvents()) events.push(e);
          acc -= STEP;
          n++;
        }
        if (n >= 5) acc = 0;
        this.alpha = acc / STEP;
      }
      this.raceEvents(events);
      Party.sendRaceHud(this.race, dt);
      Party.sendHaptics(this.race, dt, events, frozen);
      Party.ageInputs(dt);
      Monitor.watch(this.race, dt, frozen);
      // from here to the end of the frame the karts are where they are between the last two
      // steps (the loop puts the real state back once the frame is drawn)
      Smooth.apply(this.race, this.alpha);
      this.view.update(frozen ? 0 : dt * CFG.timeScale, events);
      this.engineSounds(frozen, dt);
      if (this.race.state === 'done') {
        this.raceDoneT += dt;
        if (this.raceDoneT > 1.2) this.showResults();
      }
    } else if (this.demo) {
      if (!frozen) {
        acc += dt;
        let n = 0;
        while (acc >= STEP && n < 3) {
          Smooth.save(this.demo);
          this.demo.update(STEP);
          acc -= STEP;
          n++;
        }
        if (n >= 3) acc = 0;
        this.alpha = acc / STEP;
      }
      if (!frozen) this.watchDemo(dt);
      if (this.demo) {
        Smooth.apply(this.demo, this.alpha);
        this.demoView.update(dt, this.demo.drainEvents());
      }
    } else if (this.showroom) {
      this.showroom.update(dt);
      acc = 0;
    }
    return acc;
  },

  // Continuous sounds: an engine hum per view, wind while gliding (or dropping out of the
  // cargo plane), the plane's drone during the intro, and splashes into water.
  engineSounds(frozen, dt) {
    const race = this.race;
    const intro = race.state === 'intro';
    const planeDrop = !!(race.track.def.planeDrop && race.introOffset);
    this.view.views.forEach((v, i) => {
      const k = race.karts[v.idx];
      const on = !frozen && !intro && !k.falling;
      const speed01 = U.clamp(Math.abs(k.vf) / (CFG.topSpeed * 1.25), 0, 1);
      Engines.set(i, on, speed01, k.boostT > 0);
      const dropping = planeDrop && intro && race.introOffset(k).glide;
      const wind = frozen || k.falling ? 0 : k.gliding ? 0.6 + speed01 * 0.4 : dropping ? 0.7 : 0;
      Engines.wind(i, wind, k.gliding ? speed01 : 0.6);
    });
    if (planeDrop) this.planeSounds(frozen, dt);
    if (!frozen) this.splashes();
  },

  // The cargo-plane intro: the drone swells as the plane passes over the first view's camera
  // and drops in pitch as it flies away (Doppler), with a whoosh as everyone jumps out and a
  // thump as they land. The plane is gone a few seconds into the countdown.
  planeSounds(frozen, dt) {
    const race = this.race, a = this.audio, v = this.view.views[0];
    if (!a || a.planeGone || !v) return;
    if (frozen) return Engines.plane(0);
    const io = race.introOffset(race.karts[v.idx]);
    if (race.state === 'intro') {
      if (io.glide && !a.drop) {
        a.drop = true;
        Sound.play('glide');
      } else if (!io.glide && a.drop && !a.landed) {
        a.landed = true;
        Sound.play('land');
      }
    }
    if (!io.plane) {
      if (race.state !== 'intro') {
        a.planeGone = true;
        Engines.plane(0);
      }
      return;
    }
    const p = v.cam.position, q = io.plane;
    const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    const recede = a.plane !== null && dt > 0 ? (d - a.plane) / dt : 0; // units/s away from us
    a.plane = d;
    a.rate = U.lerp(a.rate || 1, U.clamp(1 - recede / 420, 0.78, 1.22), 0.2);
    Engines.plane(Math.pow(U.clamp(1.25 - d / 170, 0, 1), 1.5), a.rate);
  },

  // Are this kart's tyres in water (shallows, a water channel, a current)?
  isWet(k) {
    const loc = k.loc, T = this.race.track;
    if (!k.onGround || k.falling || !loc || !loc.path || loc.excess > 0.5) return false;
    return k.surface === 'shallow' || (loc.path.style && loc.path.style[loc.i] === 'water') || !!T.zoneAt(loc, 'current');
  },
  // A splash when a human racer drives (or lands) into water (at most every half second, so
  // skimming the edge of the shallows doesn't rattle).
  splashes() {
    const race = this.race, a = this.audio;
    for (const k of race.humans) {
      const wet = this.isWet(k);
      if (wet && !a.wet[k.idx] && !(race.time - a.splashAt[k.idx] < 0.5)) {
        Sound.play('splash');
        a.splashAt[k.idx] = race.time;
      }
      a.wet[k.idx] = wet;
    }
  },

  // Is any human racer within r units of a spot (and roughly level with it, since mountain
  // roads pass above and below each other)?
  near(p, r) {
    return !!p && this.race.humans.some((h) => (h.x - p.x) ** 2 + (h.z - p.z) ** 2 < r * r && Math.abs(h.y - p.y) < 25);
  },

  // The song for the race: the course's own, or on a point-to-point run the song of the
  // section that the human furthest along has reached.
  raceMusic() {
    const race = this.race, T = race.track, secs = race.sections;
    if (!race.p2p || !secs || !secs.length) return T.def.music;
    let lead = null;
    for (const h of race.humans) if (!lead || h.totalS > lead.totalS) lead = h;
    const n = lead ? lead.section || T.sectionAt(T.startS + lead.totalS) : 1;
    const sec = secs[U.clamp(n, 1, secs.length) - 1];
    // a chase at the end of the run (def.chaseMusic): its song from the moment the beast wakes
    // behind a player until the finish
    if (T.def.chaseMusic && this.chaseStarted(lead)) return T.def.chaseMusic;
    return (sec && sec.music) || T.def.music;
  },
  // Has the lead human reached the point where the chaser (a serpent hazard) wakes?
  chaseStarted(lead) {
    if (!lead || !lead.loc) return false;
    const sv = this.race.items.hazards.find((h) => h.kind === 'serpent');
    if (!sv) return false;
    return sv.mode === 'chase' || lead.lastMainS >= sv.s;
  },

  // Sounds, haptics and save-worthy moments from the race. Effects play for the humans' own
  // karts, or for things happening near one of them.
  raceEvents(events) {
    const race = this.race;
    for (const e of events) {
      Party.raceEvent(e);
      const k = e.kart;
      const mine = k && !k.bot;
      switch (e.type) {
        case 'count':
          Sound.play('count');
          break;
        case 'go':
          Sound.play('go');
          break;
        case 'hop':
          if (mine) Sound.play('hop');
          break;
        case 'sparks':
          if (mine) Sound.play('sparks' + e.a);
          break;
        case 'boost':
          // rings and anti-gravity spins have their own sounds
          if (mine && e.a !== 'ring' && e.a !== 'spin') Sound.play('boost');
          break;
        case 'box':
          if (mine) Sound.play('box');
          break;
        case 'itemget':
          if (mine) Sound.play('itemget');
          break;
        case 'use':
          if (mine && ['banana', 'green', 'red', 'bomb'].includes(e.a)) Sound.play('throw');
          break;
        case 'hit':
          if (mine) Sound.play(e.a === 'banana' || e.a === 'penguin' || e.a === 'skier' ? 'slip' : e.a === 'jelly' ? 'sting' : e.a === 'zap' ? 'zap' : 'hit');
          break;
        case 'squish':
          if (mine) Sound.play('squish');
          break;
        case 'coin':
          if (mine) Sound.play('coin');
          break;
        case 'coinloss':
          if (mine) Sound.play('coinloss');
          break;
        case 'key':
          if (mine) Sound.play('key');
          break;
        case 'gate':
          Sound.play('gate');
          if (mine && Save.routeFound(race.track.id, e.a.path.id)) {
            // finding a secret route pays 15 coins into the finder's own wallet
            const finder = Party.players[k.slot];
            if (finder) Save.wallet(finder).coins += 15;
            Save.persist();
            this.newRoutes = (this.newRoutes || []).concat(`${finder ? finder.name : 'You'} found a secret route: ${e.a.name}! +15 coins`);
          }
          break;
        case 'locked':
          if (mine) Sound.play('locked');
          break;
        case 'lap':
          if (mine) Sound.play('lap');
          break;
        case 'finallap':
          if (mine) {
            Sound.play('finallap');
            if (!race.p2p) Sound.tempoMul = 1.12; // a point-to-point run changes songs instead
          }
          break;
        case 'section':
          if (mine) Sound.play('section');
          break;
        case 'finalsection':
          if (mine) Sound.play('finalsection');
          break;
        case 'finish':
          if (mine) Sound.play('finish');
          break;
        case 'stuck':
          // a human kart wedged somewhere: the cloud lifts it out (and the health log hears of it)
          if (mine) {
            Sound.play('fall');
            Monitor.note('warn', 'stuck', `${k.name} was stuck for 8 s: the rescue cloud lifted them out`, Monitor.kartInfo(k), true);
          }
          break;
        case 'timeup': {
          // someone couldn't finish in time: the race ends anyway
          const left = (e.a || []).map((q) => q.name);
          Sound.play('finish');
          Monitor.note('warn', 'race-timeout', `Time's up: ${left.join(', ') || 'a racer'} didn't finish in time`, { left: (e.a || []).map((q) => Monitor.kartInfo(q)) }, true);
          break;
        }
        case 'glide':
          if (mine) Sound.play('glide');
          break;
        case 'ring': {
          if (!mine) break;
          // rings flown in a row chime up the scale
          const r = this.audio.rings[k.idx] || (this.audio.rings[k.idx] = { n: 0, t: -9 });
          r.n = race.time - r.t < 2.5 ? r.n + 1 : 0;
          r.t = race.time;
          Sound.play('ring', r.n);
          break;
        }
        case 'spinboost':
          if (mine) Sound.play('spinboost');
          break;
        case 'launch':
          if (mine) Sound.play('launch');
          break;
        case 'squash':
          if (mine) Sound.play('bonk');
          break;
        case 'moo':
          if (mine || this.near(e.a, 40)) Sound.play('moo');
          break;
        case 'bumper':
          if (mine || this.near(e.a, 30)) Sound.play('bumper', e.a && e.a.look);
          break;
        case 'mole':
          if (this.near(e.a, 35)) Sound.play('mole', e.a.look);
          break;
        case 'geyser':
          if (this.near(e.a, 45)) Sound.play('geyser', e.a.look);
          break;
        case 'icicle':
          if (this.near(e.a, 40)) Sound.play('icicle', e.a.look);
          break;
        case 'jetwarn':
          if (this.near(e.a, 45)) Sound.play('jetwarn');
          break;
        case 'jet':
          if (this.near(e.a, 55)) Sound.play('jet');
          break;
        case 'jetpush':
          if (mine) Sound.play('splash');
          break;
        case 'bigsplash':
          if (mine || this.near(k, 40)) Sound.play('bigsplash');
          break;
        case 'dive':
          if (mine) Sound.play('dive');
          break;
        // the deep sea's creatures (each for whoever is near enough to see it coming)
        case 'serpent':
          if (mine || this.near(k, 80)) Sound.play('serpent');
          break;
        case 'serpentdive':
          if (this.near(e.a, 80)) Sound.play('serpentdive');
          break;
        case 'chomp':
          if (mine || this.near(k, 40)) Sound.play('chomp');
          break;
        case 'tentaclewarn':
        case 'tentacle':
        case 'fuse':
        case 'cannon':
        case 'zap':
          if (this.near(e.a, e.type === 'cannon' ? 60 : 40)) Sound.play(e.type);
          break;
        case 'cannonhit':
          if (mine) Sound.play('hit');
          break;
        case 'whirl':
        case 'whirlpull':
        case 'bubblelift':
        case 'loop':
        case 'loopout':
          if (mine) Sound.play(e.type);
          break;
        case 'breach':
          if (mine) Sound.play('bigsplash');
          break;
        case 'acorn':
          if (this.near(e.a, 45)) Sound.play('acorn');
          break;
        case 'treetalk':
          if (this.near(e.a, 55)) Sound.play('treetalk');
          break;
        case 'bump':
          if (mine || (e.a && !e.a.bot)) Sound.play('bump');
          break;
        case 'wall':
          if (mine && e.a > 8) Sound.play('wall');
          break;
        case 'land':
          if (mine && !this.isWet(k)) Sound.play('land'); // into water it splashes instead
          break;
        case 'fall':
          if (mine) Sound.play('fall');
          break;
        case 'respawn':
          if (mine) Sound.play('respawn');
          break;
        case 'star':
          if (mine) Sound.play('star');
          break;
        case 'blast':
          Sound.play('blast');
          break;
        case 'stomp':
          if (this.near(e.a, 45)) Sound.play('stomp');
          break;
        case 'trick':
          if (mine) Sound.play('trick');
          break;
        case 'rocket':
          if (mine) Sound.play('rocket');
          break;
        case 'stall':
          if (mine) Sound.play('stall');
          break;
      }
    }
    // music: the course (or section) song, the star song while a human has star power; a new
    // section's song comes in on the next bar line
    let music = this.raceMusic();
    if (race.humans.some((h) => h.starT > 0)) music = 'star';
    this.music = music;
    // (the star song, and a chase, cut in at once; a new section's song waits for the bar line)
    const now = music === 'star' || Sound.songName === 'star' || music === race.track.def.chaseMusic;
    if (Sound.songName !== music || Sound.queued) Sound.playSong(music, !now);
  },

  showResults() {
    const race = this.race;
    if (!race || this.screen !== 'race') return;
    const rows = race.results();
    const n = rows.length;
    const news = (this.newRoutes || []).slice();
    this.newRoutes = [];
    // every racer's winnings go into their own wallet
    const paid = [];
    for (const r of rows) {
      if (r.slot < 0) continue;
      r.earned = r.coins + placeBonus(r.place, n);
      const p = Party.players[r.slot];
      if (p) {
        const w = Save.wallet(p);
        w.coins += r.earned;
        paid.push(`${p.name} +${r.earned} (now ${w.coins})`);
      }
      const best = Save.data.best[race.track.id];
      if (r.finished && (!best || r.time < best)) {
        Save.data.best[race.track.id] = r.time;
        news.push(`New course record: ${fmtTime(r.time)}`);
      }
      if (r.place === 1) Save.data.wins++;
    }
    Save.data.races++;
    Save.persist();
    if (paid.length) news.unshift('Coins: ' + paid.join(' · '));
    const staff = this.staffNews(race, rows);
    if (staff) news.push(staff);
    // anything that went wrong this race is in the health log
    const health = Monitor.raceEnd(race);
    if (health) news.push(health);
    this.lastResults = rows;
    // the finishing order, for the grid of a race straight after this one (0 = pole)
    if (this.lineup) {
      const finish = new Map();
      rows.filter((r) => this.lineup.keys[r.idx] !== undefined).forEach((r, n) => finish.set(this.lineup.keys[r.idx], n));
      this.lineup.finish = finish;
    }
    const secs = race.p2p && race.sections ? race.sections.length : 0;
    const lapMode = !!race.track.def.lapMode;
    this.endRace();
    this.screen = 'results';
    Screens.show('results');
    Screens.renderResults(rows, news, secs, lapMode);
    this.refreshShowroom();
    this.showTouch();
    Sound.tempoMul = 1;
    Sound.playSong('results');
    // each phone's result (kept, for a phone that comes back while the results are up), then
    // the new state
    const top = rows.slice(0, 8).map((r) => ({ place: r.place, name: r.name, slot: r.slot, time: fmtTime(r.time) }));
    for (const p of Party.list()) {
      if (p.kind !== 'phone') continue;
      const mine = rows.find((r) => r.slot === p.slot);
      p.result = { t: 'results', place: mine ? mine.place : 0, n, earned: mine ? mine.earned : 0, bank: Save.wallet(p).coins, note: staff, rows: top };
      if (p.connected) Party.link.send(p.pid, p.result);
    }
    Party.sendState();
  },

  // The best human finish against the course's staff time for this engine class (when the
  // course has one), or else against the staff ghost if one raced.
  staffNews(race, rows) {
    const me = rows.filter((r) => r.slot >= 0 && r.finished).sort((a, b) => a.time - b.time)[0];
    if (!me) return '';
    const gap = (t) => Math.abs(me.time - t).toFixed(2) + ' s';
    const def = race.track.def;
    const staff = def.staff && def.staff[race.ccName];
    if (staff > 0) return me.time <= staff ? `Staff time ${fmtTime(staff)} beaten by ${gap(staff)}!` : `Staff time ${fmtTime(staff)}: ${gap(staff)} to go`;
    if (!race.karts.some((k) => k.ghost)) return '';
    const g = race.ghostTime || 0;
    return g > 0 && g < me.time ? `The Staff Ghost won by ${gap(g)}` : `You beat the Staff Ghost${g > 0 ? ' by ' + gap(g) : ''}!`;
  },

  // ---------- drawing ----------
  draw(dt) {
    const R = this.renderer;
    const ctx = this.hctx;
    ctx.setTransform(this.hudScale, 0, 0, this.hudScale, 0, 0);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    R.setScissorTest(false);
    const size = R.getSize(new THREE.Vector2());
    if (this.screen === 'race' && this.view) {
      this.view.render(R);
      const rects = this.view.views.map((v) => ({ x: (v.rect.x / size.x) * VIEW_W, y: (v.rect.y / size.y) * VIEW_H, w: (v.rect.w / size.x) * VIEW_W, h: (v.rect.h / size.y) * VIEW_H }));
      Post.draw(ctx, rects.length ? rects : [{ x: 0, y: 0, w: VIEW_W, h: VIEW_H }]);
      this.view.drawHUD(ctx, size.x, size.y);
    } else if (this.demoView) {
      this.demoView.render(R);
      Post.draw(ctx, [{ x: 0, y: 0, w: VIEW_W, h: VIEW_H }]);
      if (this.screen === 'title') this.drawLogo(ctx);
    } else if (this.showroom) {
      this.showroom.render(R);
      Post.draw(ctx, [{ x: 0, y: 0, w: VIEW_W, h: VIEW_H }]);
      if (this.screen === 'lobby') this.drawNameTags(ctx);
    }
    if (this.toastMsg) {
      this.toastMsg.t -= dt;
      const t = this.toastMsg;
      if (t.t <= 0) this.toastMsg = null;
      else {
        ctx.globalAlpha = Math.min(1, t.t * 3);
        ctx.font = `700 17px ${FONT}`;
        const w = ctx.measureText(t.text).width + 40;
        Hud.panel(ctx, VIEW_W / 2 - w / 2, 16, w, 38, 14);
        Clay.label(ctx, t.text, VIEW_W / 2, 35, 17, '#fff8ec', 'center');
        ctx.globalAlpha = 1;
      }
    }
  },

  drawLogo(ctx) {
    const drawWord = (w, y, size, cols, phase) => {
      ctx.font = `700 ${size}px ${FONT}`;
      const total = ctx.measureText(w).width + (w.length - 1) * 4;
      let x = VIEW_W / 2 - total / 2;
      for (let i = 0; i < w.length; i++) {
        const ch = w[i];
        const cw = ctx.measureText(ch).width;
        const bob = Math.sin(Clay.boil * 0.9 + i * 0.8 + phase) * 3;
        const rot = (U.hash(i * 13 + Clay.boil) - 0.5) * 0.06;
        ctx.save();
        ctx.translate(x + cw / 2, y + bob);
        ctx.rotate(rot);
        if (ch !== ' ') Clay.text(ctx, ch, 0, 0, size, cols[i % cols.length]);
        ctx.restore();
        x += cw + 4;
      }
    };
    drawWord('CLAY KART', 86, 92, ['#ff7b8a', '#ffb347', '#ffd84a', '#7ddc6f', '#ffffff', '#6ec6ff', '#b48cff', '#ff8fb1', '#ffb347'], 1);
    drawWord('PARTY GRAND PRIX', 146, 30, ['#fff3c4'], 0);
  },

  drawNameTags(ctx) {
    const sr = this.showroom;
    const cam = sr.camera;
    const party = Party.list().some((q) => q.kind === 'phone');
    const v = new THREE.Vector3();
    sr.slots.forEach((s, i) => {
      const p = Party.players[i];
      v.set(s.root.position.x, 3.1, s.root.position.z).project(cam);
      const x = (v.x * 0.5 + 0.5) * VIEW_W, y = (-v.y * 0.5 + 0.5) * VIEW_H;
      if (!p) {
        Clay.label(ctx, `P${i + 1}`, x, y + 30, 16, 'rgba(255,248,236,0.55)', 'center');
        return;
      }
      ctx.font = `700 17px ${FONT}`;
      const w = Math.max(70, ctx.measureText(p.name).width + 34);
      ctx.fillStyle = SLOT_COLORS[i];
      Clay.rrect(ctx, x - w / 2, y - 16, w, 30, 14);
      ctx.fill();
      Clay.label(ctx, `P${i + 1} ${p.name}`, x, y - 1, 16, '#ffffff', 'center', '#2b1838');
      // in a party: a green READY badge under the name, or an amber NOT READY one
      if (party) {
        const ready = p.kind !== 'phone' || p.ready;
        const txt = ready ? '✓ READY' : 'NOT READY';
        ctx.font = `700 13px ${FONT}`;
        const bw = ctx.measureText(txt).width + 20;
        ctx.fillStyle = ready ? '#7ddc6f' : '#ffe2a8';
        Clay.rrect(ctx, x - bw / 2, y + 17, bw, 21, 10.5);
        ctx.fill();
        Clay.label(ctx, txt, x, y + 27.5, 13, ready ? '#1f4f22' : '#8a5a10', 'center', ready ? '#c9f5c1' : '#fff3d6');
      }
    });
  },

  toast(text) {
    this.toastMsg = { text, t: 2.6 };
  },

  // ---------- sizing ----------
  resize(force) {
    const stage = $('stage');
    const aw = stage.clientWidth, ah = stage.clientHeight;
    const scale = Math.max(0.1, Math.min(aw / VIEW_W, ah / VIEW_H));
    const w = Math.floor(VIEW_W * scale), h = Math.floor(VIEW_H * scale);
    if (!force && w === this.cssW && h === this.cssH) return;
    this.cssW = w;
    this.cssH = h;
    const f = this.frameEl;
    f.style.width = w + 'px';
    f.style.height = h + 'px';
    f.style.setProperty('--fw', w + 'px');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // the 3D view: the screen's pixels, but no more than the pixel budget, times the Edit
    // Panel's render resolution and whatever the frame-rate governor has settled on
    const budget = Math.min(dpr, Math.sqrt(PERF_PIXELS / Math.max(1, w * h)));
    const pr = U.clamp(budget * CFG.renderScale * (CFG.autoRes ? Perf.scale : 1), 0.3, 3);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.gl.style.width = this.hud.style.width = w + 'px';
    this.gl.style.height = this.hud.style.height = h + 'px';
    this.pxW = Math.round(w * pr);
    this.pxH = Math.round(h * pr);
    const hr = Math.min(2, dpr);
    this.hud.width = Math.round(w * hr);
    this.hud.height = Math.round(h * hr);
    this.hudScale = (w * hr) / VIEW_W;
    if (this.view) this.view.minimap = null;
    if (this.demoView) this.demoView.minimap = null;
  },

  // ---------- input plumbing ----------
  uiKey(code) {
    if (code === 'Tab' || code === 'Backquote') {
      EditPanel.toggle();
      return true;
    }
    if (code === 'KeyM') {
      Sound.init();
      this.setMuted(Sound.toggleMute());
      return true;
    }
    if (code === 'KeyF' && this.screen !== 'race') {
      this.fullscreen();
      return true;
    }
    if ((code === 'Escape' || code === 'KeyP') && this.screen === 'race') {
      this.togglePause();
      return true;
    }
    return false;
  },
  nav(dir, e) {
    if (this.screen === 'race' && !this.paused) return false;
    const scr = Screens.current && $('scr-' + Screens.current);
    if (!scr) return false;
    if (dir === 'back') {
      if (this.paused) this.togglePause(false);
      else if (this.screen !== 'title') this.menu('back');
      return true;
    }
    if (dir === 'ok') return false; // the focused button handles Enter itself
    if (e && e.target && e.target.type === 'range') return false;
    return Nav.move(dir, scr);
  },
  handlePads() {
    const presses = Input.padPresses();
    if (!presses.length) return;
    for (const pr of presses) {
      const src = 'pad' + pr.pad;
      const joined = Party.list().some((p) => p.src === src);
      if (this.screen === 'race') {
        if (pr.btn === 'start') this.togglePause();
        if (!this.paused) continue;
      }
      if (this.screen === 'lobby' && !joined && (pr.btn === 'a' || pr.btn === 'start')) {
        Party.localJoin(src);
        this.refreshShowroom();
        continue;
      }
      const scr = Screens.current && $('scr-' + Screens.current);
      if (!scr) continue;
      if (['up', 'down', 'left', 'right'].includes(pr.btn)) Nav.move(pr.btn, scr);
      else if (pr.btn === 'a' && document.activeElement && document.activeElement.click) document.activeElement.click();
      else if (pr.btn === 'b') this.nav('back');
    }
  },

  setMuted(m) {
    const b = $('muteBtn');
    b.textContent = m ? 'Sound off' : 'Sound on';
    b.setAttribute('aria-pressed', String(!m));
  },
  fullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    } catch (e) {
      /* optional */
    }
  },
  initButtons() {
    $('muteBtn').addEventListener('click', (e) => {
      Sound.init();
      Sound.resume();
      this.setMuted(Sound.toggleMute());
      e.currentTarget.blur();
    });
    $('fullBtn').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.fullscreen();
    });
  },

  // On-screen controls for a touch racer playing on the big screen itself (tablet / phone).
  initTouch() {
    const pad = $('tSteer');
    let id = null, x0 = 0;
    const knob = pad.querySelector('.t-knob');
    pad.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      x0 = e.clientX;
      pad.setPointerCapture(id);
      Sound.init();
      Sound.resume();
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      // (the knob follows the finger; the kart gets it through the same gentle curve as a phone's wheel)
      const w = Math.max(90, pad.clientWidth * 0.32);
      const pos = U.clamp((e.clientX - x0) / w, -1, 1);
      Input.touch.steer = U.steerCurve(pos, 0.4);
      knob.style.transform = `translateX(${pos * 40}%)`;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      Input.touch.steer = 0;
      knob.style.transform = '';
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    for (const b of document.querySelectorAll('#touch [data-t]')) {
      const act = b.dataset.t;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('down');
        if (act === 'pause') return this.togglePause(true);
        if (act === 'item') Input.touch.item = true;
        else Input.touch[act] = true;
        if (act === 'brake') Input.touch.gas = false;
      });
      const up = () => {
        b.classList.remove('down');
        if (act === 'drift') Input.touch.drift = false;
        if (act === 'brake') {
          Input.touch.brake = false;
          Input.touch.gas = true;
        }
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    }
  },
  showTouch() {
    const on = this.screen === 'race' && Party.list().some((p) => p.src === 'touch');
    $('touch').hidden = !on;
  },
};

window.addEventListener('DOMContentLoaded', () => App.boot());
