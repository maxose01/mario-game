#!/usr/bin/env node
'use strict';
// Headless race simulation: runs full bot races on every course with the real track, kart,
// item and AI code, and checks that the courses are drivable end to end: everyone finishes,
// nobody gets stuck or falls off constantly, the hidden routes and their gates work, keys can
// be collected, the ramp jumps clear their chasms and the glider jumps clear theirs.
// Circuits are raced over laps; point-to-point courses are one run through their sections.
// Then scripted experiments check the driving mechanics, the new course features (gliders,
// boost rings, anti-gravity, currents, banking, end barriers, forks, staff ghosts) and that
// every moving hazard can hit a kart.
//
//   node tests/sim.js            -> summary + exit code
//   node tests/sim.js --verbose  -> per-kart detail

const fs = require('fs');
const path = require('path');
const { loadGame } = require('./load');
const G = loadGame();
const verbose = process.argv.includes('--verbose');
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

const TRACKS = G('TRACK_DEFS').map((t) => t.id);
const Race = G('Race');
const randomKart = G('randomKart');
const BotBrain = G('BotBrain');
const U = G('U');
const CFG = G('CFG');
const getTrack = (id) => G(`getTrack('${id}')`);

function botRace(track, seed, opts = {}) {
  const rnd = U.rng(seed);
  const racers = [];
  for (let i = 0; i < 8; i++) racers.push({ name: 'Bot ' + i, bot: true, config: randomKart(rnd) });
  for (const extra of opts.extra || []) racers.push(extra);
  const race = new Race({ track, laps: opts.laps || 3, cc: 150, racers, seed, items: opts.items !== false });
  if (opts.setup) opts.setup(race);
  const stats = race.karts.map(() => ({ falls: 0, walls: 0, stuck: 0, maxStill: 0, still: 0, keys: 0, gates: 0, hits: 0, uses: 0, boosts: 0, rings: 0, glides: 0, sections: [], paths: new Set() }));
  const dt = 1 / 60;
  let t = 0, steps = 0, busy = 0;
  const counts = {};
  const bumps = [];
  while (race.state !== 'done' && t < (opts.maxTime || 260)) {
    const t0 = process.hrtime.bigint();
    race.update(dt);
    busy += Number(process.hrtime.bigint() - t0);
    steps++;
    t += dt;
    for (const e of race.drainEvents()) {
      counts[e.type] = (counts[e.type] || 0) + 1;
      if (e.type === 'bump') bumps.push([e.kart, e.a]);
      if (!e.kart) continue;
      const s = stats[e.kart.idx];
      if (e.type === 'fall') s.falls++;
      if (e.type === 'wall') s.walls++;
      if (e.type === 'key') s.keys++;
      if (e.type === 'gate') s.gates++;
      if (e.type === 'hit') s.hits++;
      if (e.type === 'use') s.uses++;
      if (e.type === 'boost') s.boosts++;
      if (e.type === 'ring') s.rings++;
      if (e.type === 'glide') s.glides++;
      if (e.type === 'section' || e.type === 'finalsection') s.sections.push(e.type === 'finalsection' ? -e.a : e.a);
    }
    for (const k of race.karts) {
      const s = stats[k.idx];
      if (k.path && k.loc && k.loc.s > 30) s.paths.add(k.path.id);
      if (race.state === 'race') {
        if (!k.finished && k.speed < 1.5 && k.controllable) s.still += dt;
        else s.still = 0;
        s.maxStill = Math.max(s.maxStill, s.still);
      }
      if (![k.x, k.y, k.z, k.vx, k.vz].every(Number.isFinite)) throw new Error(`NaN kart ${k.idx} on ${track}`);
    }
  }
  return { race, stats, counts, t, bumps, msPerStep: busy / 1e6 / Math.max(1, steps) };
}

const mountRaces = {};
for (const track of TRACKS) {
  const T = getTrack(track);
  const { race, stats, counts, t, msPerStep } = botRace(track, 1234);
  if (T.p2p) mountRaces[track] = { race, stats, counts };
  const fin = race.karts.filter((k) => k.finished);
  const what = T.p2p ? `the ${T.sections.length}-section run` : `${race.laps} laps`;
  check(`${track}: all 8 bots finish ${what}`, fin.length === 8, `${fin.length}/8 in ${t.toFixed(0)}s sim, ${msPerStep.toFixed(2)} ms/step`);
  const times = fin.map((k) => k.finishTime).sort((a, b) => a - b);
  // the winner's average speed must be believable whatever the course length
  const lo = race.goal / 34, hi = race.goal / 12.5;
  if (times.length) check(`${track}: race length is sensible`, times[0] > lo && times[0] < hi, `winner ${times[0].toFixed(1)}s, last ${times[times.length - 1].toFixed(1)}s, bounds ${lo.toFixed(0)}-${hi.toFixed(0)}s`);
  // (a bot that keeps butting an obstacle never stands still for 3 s, so "nobody gets stuck" misses it)
  if (times.length === 8) check(`${track}: no bot is held up for long`, times[7] < times[0] * 1.6, `last home in ${times[7].toFixed(1)}s, ${(times[7] / times[0]).toFixed(2)}x the winner`);
  const falls = stats.reduce((a, s) => a + s.falls, 0);
  check(`${track}: bots rarely fall off`, falls <= 8, `${falls} falls total`);
  const stuck = Math.max(...stats.map((s) => s.maxStill));
  check(`${track}: nobody gets stuck`, stuck < 3, `longest stop ${stuck.toFixed(1)}s`);
  check(`${track}: items get used`, (counts.use || 0) > 10, `${counts.use || 0} uses, ${counts.hit || 0} hits, ${counts.box || 0} boxes`);
  check(`${track}: bots drift for mini-turbos`, (counts.sparks || 0) > 20, `${counts.sparks || 0} spark level-ups`);
  if (T.p2p) {
    // one run, no laps: every kart passes each checkpoint once, in order, the last one flagged final
    const n = T.sections.length;
    const want = [];
    for (let i = 2; i <= n; i++) want.push(i === n ? -i : i);
    const inOrder = stats.every((s) => s.sections.join() === want.join());
    check(`${track}: sections fire in order for every kart`, inOrder && !counts.lap && !counts.finallap, `kart 0: ${stats[0].sections.join(' ')}`);
    const glides = T.main.zones.filter((z) => z.kind === 'glide').length;
    const glided = stats.filter((s) => s.glides >= glides).length;
    check(`${track}: every bot glides over every glider chasm`, glided === 8, `${glided}/8 opened the glider ${glides}x, ${falls} falls`);
    if (T.objects.rings.length) {
      const ringers = stats.filter((s) => s.rings > 0).length;
      check(`${track}: bots fly through boost rings`, ringers >= 6 && (counts.ring || 0) >= 12, `${counts.ring || 0} ring boosts, ${ringers}/8 bots`);
    }
    const fork = T.branches.find((b) => b.open);
    if (fork) {
      const took = stats.filter((s) => s.paths.has(fork.id)).length;
      check(`${track}: bots split at the ${fork.routeName} fork`, took >= 1 && took <= 7, `${took}/8 took the side road`);
    }
    // (the race ends as the last one crosses the line: look at those home a while)
    const home = race.karts.filter((k) => k.finished && k.finishTime < race.raceTime - 3);
    const parked = home.every((k) => k.loc.over === 0 && k.speed < 3);
    check(`${track}: finishers stop in the run-out`, home.length >= 2 && parked && stats.every((s) => s.walls < 25), `speeds ${home.map((k) => k.speed.toFixed(1)).join(' ')}`);
  }
  if (verbose) {
    for (const k of race.order) {
      const s = stats[k.idx];
      console.log(`   ${k.place}. ${k.name.padEnd(6)} ${k.config.character.padEnd(9)} ${G('fmtTime')(k.finishTime)} falls ${s.falls} walls ${s.walls} hits ${s.hits} keys ${s.keys} gates ${s.gates} coins ${k.coinsGot} rings ${s.rings} roads ${[...s.paths].join('/')}`);
    }
    console.log('   events', JSON.stringify(counts));
  }

  // hidden route: a bot that starts with a key should open the gate and take the branch
  const r2 = botRace(track, 77, {
    laps: 1, items: false,
    setup: (race) => {
      race.karts[0].key = true;
      CFG.botKeyHunt = 0;
    },
  });
  CFG.botKeyHunt = G('CFG_DEFAULTS').botKeyHunt;
  const k0 = r2.race.karts[0];
  const branch = r2.race.track.branches.find((b) => b.gate);
  check(`${track}: key opens the ${branch.routeName}`, !!k0.routes[branch.id], `gates opened ${r2.counts.gate || 0}`);
  const without = r2.race.karts.slice(1).some((k) => k.routes[branch.id]);
  check(`${track}: no keyless bot passes a locked gate`, !without || (r2.counts.gate || 0) > 0);

  // keys: a straight run at the key spot should collect it
  check(`${track}: has a key, a gate and item boxes`, T.objects.keys.length >= 1 && T.objects.gates.length >= 1 && T.objects.boxes.length >= 8);
}

// ---------------------------------------------------------------------------
// Jumps: ramps must clear their chasms at a decent speed; glider chasms must be crossed on the
// glider at race speed, landing on the far side.
{
  for (const track of TRACKS) {
    const T = getTrack(track);
    const gaps = T.main.zones.filter((z) => z.kind === 'gap');
    for (const gz of gaps) {
      const glideZ = T.main.zones.find((z) => z.kind === 'glide' && z.s1 <= gz.s0 + 1 && z.s1 > gz.s0 - 15);
      const racers = [{ name: 'Jumper', bot: false, config: { character: 'pepper' } }];
      if (!glideZ) {
        const race = new Race({ track, laps: 1, cc: 150, racers, seed: 1, items: false });
        race.state = 'race';
        race.items.hazards = [];
        const k = race.karts[0];
        const p = T.main.point(gz.s0 - 40, 0);
        k.setPos(p.x, p.y, p.z, p.head);
        let fell = false;
        for (let i = 0; i < 60 * 6; i++) {
          k.ctl.gas = true;
          k.ctl.steer = 0;
          race.update(1 / 60);
          for (const e of race.drainEvents()) if (e.type === 'fall') fell = true;
          if (k.loc && k.loc.s > gz.s1 + 10) break;
        }
        check(`${track}: the ramp clears the chasm at speed`, !fell && k.loc.s > gz.s1, `kart at s ${k.loc.s.toFixed(0)} vs chasm end ${gz.s1.toFixed(0)}`);
        continue;
      }
      // a glider chasm: arrive at race speed, steered like a bot, over the boost pad if any;
      // the glider must carry every engine class across and through the rings over the chasm
      const rings = T.objects.rings.filter((r) => r.path === T.main && r.s > gz.s0 && r.s < gz.s1);
      for (const cc of [50, 150, 200]) {
        const race = new Race({ track, laps: 1, cc, racers, seed: 1, items: false });
        race.state = 'race';
        race.items.hazards = [];
        const k = race.karts[0];
        const steer = new BotBrain(k, U.rng(5));
        const p = T.main.point(glideZ.s0 - 26, 0);
        k.setPos(p.x, p.y, p.z, p.head);
        const v0 = k.baseSpeed();
        k.vx = Math.cos(p.head) * v0;
        k.vz = Math.sin(p.head) * v0;
        let fell = false, glided = false, landed = null, minV = Infinity, ringsGot = 0;
        for (let i = 0; i < 60 * 14 && landed === null && !fell; i++) {
          steer.update(1 / 60);
          race.update(1 / 60);
          for (const e of race.drainEvents()) {
            if (e.type === 'fall') fell = true;
            if (e.type === 'glide') glided = true;
            if (e.type === 'ring') ringsGot++;
            if (e.type === 'land' && glided) landed = k.loc.s;
          }
          if (k.gliding) minV = Math.min(minV, k.speed);
        }
        check(`${track}: the glider clears the ${(gz.s1 - gz.s0).toFixed(0)}-unit chasm at ${cc}cc`, glided && !fell && landed > gz.s1 && landed < gz.s1 + 60 && ringsGot === rings.length,
          `landed at s ${landed === null ? '-' : landed.toFixed(0)} vs chasm end ${gz.s1.toFixed(0)}, rings ${ringsGot}/${rings.length}, slowest ${minV.toFixed(1)}`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Driving mechanics with a scripted human kart.
function soloRace(track, setup, racers) {
  const race = new Race({ track, laps: 3, cc: 150, racers: racers || [{ name: 'Tester', bot: false, config: { character: 'pepper' } }], seed: 3, items: true });
  race.items.hazards = []; // an empty course: no Mudlets wandering into the experiments
  if (setup) setup(race);
  return race;
}
function placeOn(race, s, d = 0, speed = 0, k = race.karts[0]) {
  const T = race.track;
  const p = T.main.point(s, d);
  k.setPos(p.x, p.y, p.z, p.head);
  k.vx = Math.cos(p.head) * speed;
  k.vz = Math.sin(p.head) * speed;
  return k;
}
function run(race, secs, fn) {
  const ev = [];
  for (let i = 0; i < Math.round(secs * 60); i++) {
    if (fn) fn(i / 60);
    race.update(1 / 60);
    for (const e of race.drainEvents()) ev.push(e);
  }
  return ev;
}
{
  // rocket start: gas as the 1 shows
  let race = soloRace('meadow');
  let k = race.karts[0];
  run(race, 3.2, () => (k.ctl.gas = race.state === 'countdown' ? race.count < 0.8 : true));
  check('rocket start: gas on the 1 gives a boost', k.boostKind === 'rocket' || k.boostT > 0, `kind ${k.boostKind}`);
  race = soloRace('meadow');
  k = race.karts[0];
  run(race, 3.2, () => (k.ctl.gas = true));
  check('holding gas from the start floods the engine', k.stallT > 0 || race.events.some((e) => e.type === 'stall') || k.speed < 6, `speed ${k.speed.toFixed(1)}`);

  // hop-drift through the long final bend for an orange mini-turbo: the bot's steering keeps
  // the line, the test holds and releases the Drift button like a player would
  race = soloRace('meadow');
  race.state = 'race';
  const T = race.track;
  k = placeOn(race, T.segS(9, 0) - 4, -2, 24);
  const steerer = new BotBrain(k, U.rng(1));
  let released = false;
  const ev = run(race, 3.6, (t) => {
    steerer.update(1 / 60);
    if (t < 0.25) k.ctl.steer = 1;
    k.ctl.gas = true;
    k.ctl.brake = false;
    k.ctl.item = false;
    k.ctl.drift = t < 2.8;
    if (t >= 2.8) released = true;
  });
  const sparks = ev.filter((e) => e.type === 'sparks').map((e) => e.a);
  const boosts = ev.filter((e) => e.type === 'boost' && /turbo/.test(e.a)).map((e) => e.a);
  check('holding a drift charges blue then orange sparks', sparks.includes(1) && sparks.includes(2), `levels ${sparks}`);
  check('releasing the drift fires a mini-turbo', released && boosts.length > 0, `boosts ${boosts}`);

  // walls bounce and never let you through
  race = soloRace('meadow');
  race.state = 'race';
  k = placeOn(race, 30, 0, 26);
  k.head += 0.7; // aim at the right-hand hedge
  let maxD = 0;
  const wallEv = run(race, 1.5, () => {
    k.ctl.gas = true;
    maxD = Math.max(maxD, Math.abs(k.loc.d) - (k.loc.hw + k.loc.sh));
  });
  check('walls stop karts at the road edge', maxD < 0.2 && !k.falling, `overshoot ${maxD.toFixed(2)}`);
  check('hitting a wall costs speed', wallEv.some((e) => e.type === 'wall'), `${wallEv.filter((e) => e.type === 'wall').length} hits`);

  // a banana spins you out, then you recover
  race = soloRace('meadow');
  race.state = 'race';
  k = placeOn(race, 40, 0, 20);
  const bp = T.main.point(46, 0);
  race.items.spawn({ kind: 'banana', x: bp.x, y: bp.y, z: bp.z, owner: null, vx: 0, vz: 0 });
  let spun = false;
  run(race, 3, () => {
    k.ctl.gas = true;
    if (k.spinT > 0) spun = true;
  });
  check('bananas spin karts out', spun);
  check('and they recover afterwards', k.spinT <= 0 && k.speed > 10, `speed ${k.speed.toFixed(1)}`);

  // locked gate: bounce without a key, open with one
  const br = T.branches[0], gate = race.items.gates[0];
  const tryGate = (withKey) => {
    const r = soloRace('meadow');
    r.state = 'race';
    const kk = r.karts[0];
    const p = br.point(Math.max(0, br.s[gate.i] - 8), 0);
    kk.setPos(p.x, p.y, p.z, p.head);
    kk.vx = Math.cos(p.head) * 15;
    kk.vz = Math.sin(p.head) * 15;
    kk.key = withKey;
    const e = run(r, 2, () => {
      kk.ctl.gas = true;
      kk.ctl.steer = 0;
    });
    return { passed: kk.path === br && kk.loc.i > gate.i + 3, events: e.map((x) => x.type) };
  };
  const locked = tryGate(false), open = tryGate(true);
  check('a locked gate turns keyless karts away', !locked.passed && locked.events.includes('locked'));
  check('a key opens the gate and lets you through', open.passed && open.events.includes('gate'));

  // ramp + hop at the lip = trick boost on landing
  race = soloRace('meadow');
  race.state = 'race';
  const rz = T.main.zones.find((z) => z.kind === 'ramp');
  k = placeOn(race, rz.s0 - 25, 0, 26);
  const rampEv = run(race, 3, () => {
    k.ctl.gas = true;
    k.ctl.drift = !k.onGround && k.airT < 0.15 && race.time - (k.lastLaunch || -9) < 0.2;
  });
  check('ramps launch karts', rampEv.some((e) => e.type === 'launch'));
  check('a hop off the lip lands a trick boost', rampEv.some((e) => e.type === 'trick') && rampEv.some((e) => e.type === 'boost' && e.a === 'trick'));

  // coins raise top speed
  race = soloRace('meadow');
  k = race.karts[0];
  const v0 = k.baseSpeed();
  k.coins = 10;
  check('10 coins raise top speed', k.baseSpeed() > v0 * 1.05, `${v0.toFixed(1)} -> ${k.baseSpeed().toFixed(1)}`);
}

// ---------------------------------------------------------------------------
// Course features: gliders, rings, anti-gravity, currents, banking, end barriers, moguls.
{
  const M = getTrack('mount');
  const zone = (kind, from = 0) => M.main.zones.find((z) => z.kind === kind && z.s0 >= from);
  // the middle of the first anti-gravity stretch, and the most steeply banked spot
  let agFrom = -1, agTo = -1, steepest = 0;
  for (let i = 0; i < M.main.n; i++) {
    if (M.main.ag[i] && agFrom < 0) agFrom = i;
    if (agFrom >= 0 && agTo < 0 && !M.main.ag[i]) agTo = i;
    if (Math.abs(M.main.bank[i]) > Math.abs(M.main.bank[steepest])) steepest = i;
  }
  const agS = M.main.s[Math.round((agFrom + agTo) / 2)], bankS = M.main.s[steepest];

  // the glider: sinks far slower than a free fall, keeps its speed, steers, closes on landing
  let race = soloRace('mount');
  race.state = 'race';
  const gl = zone('glide');
  let k = placeOn(race, gl.s0 - 26, 0, 0);
  const steer = new BotBrain(k, U.rng(9));
  k.vx = Math.cos(k.head) * k.baseSpeed();
  k.vz = Math.sin(k.head) * k.baseSpeed();
  let opened = null, apex = null, after2 = null, slowest = Infinity, closed = false;
  run(race, 9, (t) => {
    steer.update(1 / 60);
    if (k.gliding) {
      if (!opened) opened = { t, y: k.y };
      if (k.vy <= 0 && !apex) apex = { t, y: k.y };
      if (apex && !after2 && t - apex.t >= 2) after2 = { y: k.y, t };
      slowest = Math.min(slowest, k.speed);
    } else if (opened && k.onGround) closed = true;
  });
  const glideDrop = apex && after2 ? apex.y - after2.y : Infinity;
  const freeDrop = 0.5 * CFG.gravity * 4;
  check('a glide ramp opens the glider', !!opened, opened ? `opened at t ${opened.t.toFixed(2)}` : 'never opened');
  check('the glider sinks far slower than a free fall', glideDrop < freeDrop * 0.25, `${glideDrop.toFixed(1)} units in 2 s vs ${freeDrop.toFixed(0)} falling`);
  check('the glider keeps its speed and folds away on landing', slowest >= k.baseSpeed() * 0.9 - 0.01 && closed && !k.gliding && k.glideT === 0, `slowest ${slowest.toFixed(1)} of ${k.baseSpeed().toFixed(1)}`);

  // a boost ring boosts whoever flies through its middle (once per pass)
  race = soloRace('mount');
  race.state = 'race';
  const ring = race.items.rings[0];
  k = race.karts[0];
  k.setPos(ring.x - ring.tx * 6, ring.y - 0.7, ring.z - ring.tz * 6, Math.atan2(ring.tz, ring.tx));
  k.onGround = false;
  k.gliding = true;
  k.vx = ring.tx * 30;
  k.vz = ring.tz * 30;
  let ev = run(race, 0.5);
  const rung = ev.filter((e) => e.type === 'ring');
  check('a boost ring gives a boost', rung.length === 1 && k.boostKind === 'ring' && ring.flash > 0, `${rung.length} ring events, boost ${k.boostKind}`);
  // ... and misses one that flies past outside it
  race = soloRace('mount');
  race.state = 'race';
  k = race.karts[0];
  const ring2 = race.items.rings[0];
  k.setPos(ring2.x - ring2.tx * 6, ring2.y + ring2.r + 1.5, ring2.z - ring2.tz * 6, Math.atan2(ring2.tz, ring2.tx));
  k.onGround = false;
  k.gliding = true;
  k.vx = ring2.tx * 30;
  k.vz = ring2.tz * 30;
  ev = run(race, 0.5);
  check('flying over a ring gives nothing', !ev.some((e) => e.type === 'ring'));

  // anti-gravity: a bump gives both karts a spin boost
  const two = [{ name: 'A', bot: false, config: { character: 'pepper' } }, { name: 'B', bot: false, config: { character: 'mudlet' } }];
  race = soloRace('mount', null, two);
  race.state = 'race';
  const ag = agS;
  const a = placeOn(race, ag, -1.3, 0, race.karts[0]);
  const b = placeOn(race, ag, 1.3, 0, race.karts[1]);
  a.vx += a.loc.nx * 6;
  a.vz += a.loc.nz * 6;
  b.vx -= b.loc.nx * 6;
  b.vz -= b.loc.nz * 6;
  ev = run(race, 0.4);
  const spun2 = ev.filter((e) => e.type === 'spinboost').map((e) => e.kart.name);
  check('an anti-gravity bump gives both karts a spin boost', spun2.includes('A') && spun2.includes('B') && a.antigrav && b.antigrav, `spin boosts ${spun2.join(',')}`);
  // ... but not on ordinary road
  race = soloRace('mount', null, two);
  race.state = 'race';
  const c0 = placeOn(race, 60, -1.3, 0, race.karts[0]);
  const c1 = placeOn(race, 60, 1.3, 0, race.karts[1]);
  c0.vx += c0.loc.nx * 6;
  c0.vz += c0.loc.nz * 6;
  c1.vx -= c1.loc.nx * 6;
  c1.vz -= c1.loc.nz * 6;
  ev = run(race, 0.4);
  check('an ordinary bump gives no spin boost', !ev.some((e) => e.type === 'spinboost') && ev.some((e) => e.type === 'bump'));

  // a water current carries a kart that sits still
  race = soloRace('mount');
  race.state = 'race';
  const cz = zone('current');
  k = placeOn(race, cz.s0 + 10, 0, 0);
  const s0 = k.loc.s;
  run(race, 1, () => (k.ctl.gas = false));
  const carried = k.loc.s - s0;
  check('a current carries a stationary kart along the road', Math.abs(carried - cz.flow * CFG.currentScale) < 2, `moved ${carried.toFixed(1)} units, flow ${cz.flow}`);

  // banking: the ground at d is the centre height minus d * bank, and karts sit and lean on it
  const sb = bankS;
  const pc = M.main.point(sb, 0), pd = M.main.point(sb, 6);
  const banked = Math.abs(pd.y - (pc.yc - 6 * pc.bank)) < 1e-4 && pc.bank > 0.7;
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, sb, 6, 0);
  run(race, 1);
  const g = M.groundY(k.loc);
  check('banked ground height = centre - d * bank', banked && Math.abs(k.y - g) < 0.05 && Math.abs(g - (k.loc.yc - k.loc.d * k.loc.bank)) < 1e-3, `bank ${pc.bank.toFixed(2)}, kart y ${k.y.toFixed(2)} vs ground ${g.toFixed(2)}`);
  check('karts lean with the road bank', Math.abs(k.bank - Math.atan(k.loc.bank)) < 0.05 && Math.abs(k.slopePitch) < 0.6, `roll ${k.bank.toFixed(2)} vs ${Math.atan(k.loc.bank).toFixed(2)}`);

  // the ends of a point-to-point road are barriers
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, M.length - 30, 0, 30);
  let over = 0;
  ev = run(race, 3, () => {
    k.ctl.gas = true;
    over = Math.max(over, k.loc.over);
  });
  check('the end barrier stops a kart at the end of the road', over < 1 && k.loc.s > M.length - 6 && !k.falling && ev.some((e) => e.type === 'wall'), `max overshoot ${over.toFixed(2)}, s ${k.loc.s.toFixed(1)}`);
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, 12, 0, 0);
  k.head += Math.PI;
  k.vx = Math.cos(k.head) * 20;
  k.vz = Math.sin(k.head) * 20;
  over = 0;
  run(race, 2, () => {
    k.ctl.gas = true;
    over = Math.max(over, k.loc.over);
  });
  check('and so is the start of the road', over < 1 && !k.falling, `max overshoot ${over.toFixed(2)}`);

  // moguls throw a fast kart into the air
  race = soloRace('mount');
  race.state = 'race';
  const hz = zone('hump');
  k = placeOn(race, hz.s0 - 20, 0, 0);
  k.vx = Math.cos(k.head) * k.baseSpeed();
  k.vz = Math.sin(k.head) * k.baseSpeed();
  ev = run(race, 1.2, () => (k.ctl.gas = true));
  check('moguls launch a fast kart', ev.some((e) => e.type === 'launch'));

  // safe spots: the rescue cloud never sets you down on a glide ramp, a steep bank or just
  // before a chasm, and falling into a glider chasm is never a shortcut
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, gl.s0 - 40, 0, 0);
  k.vx = Math.cos(k.head) * 10;
  k.vz = Math.sin(k.head) * 10;
  run(race, 3.5, () => (k.ctl.gas = true));
  const gap = zone('gap');
  const safeOk = k.lastSafe && k.lastSafe.s < gap.s0 - 15 && k.lastSafe.s < gl.s0;
  const safeAt = k.lastSafe && k.lastSafe.s.toFixed(0);
  k = placeOn(race, gap.s0 + 5, 0, 0);
  k.y -= 20;
  let respawned = 0;
  const t0 = race.time;
  const before = k.totalS;
  ev = run(race, 12, () => {
    if (!respawned && !k.falling && race.time - t0 > 0.5) respawned = race.time - t0;
  });
  check('rescues avoid glide ramps and chasm run-ups', safeOk, `last safe spot ${safeAt} vs ramp ${gl.s0.toFixed(0)}`);
  const glideTime = (gap.s1 - gap.s0) / k.baseSpeed();
  check('falling into a glider chasm costs more than gliding it', respawned > glideTime && k.loc.s > gap.s1, `rescue ${respawned.toFixed(1)}s vs glide ${glideTime.toFixed(1)}s`);
  check('the race counts the ground the rescue cloud covered', k.totalS - before > gap.s1 - gap.s0, `progress +${(k.totalS - before).toFixed(0)} for a ${(gap.s1 - gap.s0).toFixed(0)}-unit chasm`);
}

// ---------------------------------------------------------------------------
// Point-to-point race flow: one run, sections, the cargo-plane intro.
{
  const M = getTrack('mount');
  const race = new Race({ track: 'mount', laps: 3, cc: 150, racers: [{ name: 'P', bot: false, config: { character: 'pepper' } }], seed: 4, intro: 4.6 });
  const k = race.karts[0];
  check('a point-to-point race is one run', race.p2p && race.laps === 1 && Math.abs(race.goal - M.lapLen) < 1e-6 && k.totalS < 0 && k.section === 1, `goal ${race.goal.toFixed(0)}, start totalS ${k.totalS.toFixed(1)}`);
  const o0 = race.introOffset(k);
  run(race, 1.0);
  const drop = race.introOffset(k);
  const mid = M.main.point(M.startS - 16, 0);
  const overGrid = drop.plane && Math.hypot(drop.plane.x - mid.x, drop.plane.z - mid.z) < 6 && drop.plane.y > mid.y + 30;
  run(race, 1.3);
  const o1 = race.introOffset(k);
  run(race, 2.5);
  const o2 = race.introOffset(k);
  run(race, 4);
  const o3 = race.introOffset(k);
  check('the cargo-plane intro drops the karts on gliders', o0.y === 40 && o0.plane && !o0.glide && o1.glide && o1.y > 0 && o1.y < 40 && o2.y === 0 && !o2.glide && race.state === 'race', `y ${o0.y} -> ${o1.y.toFixed(1)} -> ${o2.y}`);
  check('the plane is over the grid as the karts drop, then flies off', overGrid && o3.plane === null, `plane ${drop.plane ? Math.hypot(drop.plane.x - mid.x, drop.plane.z - mid.z).toFixed(1) : '-'} from the grid`);
  const flat = new Race({ track: 'meadow', laps: 3, cc: 150, racers: [{ name: 'P', bot: false, config: {} }], seed: 4, intro: 2.6 });
  const of = flat.introOffset(flat.karts[0]);
  check('circuits have no plane', of.y === 0 && !of.glide && of.plane === null && flat.karts[0].section === 0 && flat.goal === 3 * flat.track.length);
}

// ---------------------------------------------------------------------------
// Staff ghosts: they race the course but touch nothing and take no place.
{
  const ghost = { name: 'Staff Ghost', bot: true, ghost: true, config: { character: 'pepper' } };
  const res = botRace('mount', 31, { extra: [ghost], maxTime: 200 });
  const gk = res.race.karts[8];
  const ghostBumps = res.bumps.filter(([a, b]) => a === gk || b === gk).length;
  const rows = res.race.results();
  const st = res.stats[8];
  check('a staff ghost never collides or takes a place', gk.ghost && ghostBumps === 0 && !res.race.order.includes(gk) && gk.place === 0 && rows.length === 8 && st.hits === 0 && st.keys === 0,
    `bumps ${ghostBumps}, place ${gk.place}, rows ${rows.length}, hits ${st.hits}`);
  check('the race ends when the real racers are home', res.race.state === 'done' && res.race.order.every((k) => k.finished), `ghost ${gk.finished ? 'finished in ' + res.race.ghostTime.toFixed(1) + 's' : 'still out'}`);
  // driven straight into another kart, it passes through
  const race = soloRace('meadow', null, [{ name: 'P', bot: false, config: {} }, ghost]);
  race.state = 'race';
  const [p, gh] = race.karts;
  check('a ghost starts in the human\'s grid slot', gh.gridSlot === p.gridSlot);
  // a race straight after another: those who raced it line up in the order they finished it
  // (grid 0 = pole), anyone new behind them, bots before humans
  {
    const rr = [
      { name: 'Ann', bot: false, config: {}, grid: 2 },
      { name: 'Ben', bot: false, config: {} },
      { name: 'Cog', bot: true, config: {}, grid: 0 },
      { name: 'Dot', bot: true, config: {}, grid: 1 },
      { name: 'Eel', bot: true, config: {} },
      { name: 'Staff Ghost', bot: true, ghost: true, config: {} },
    ];
    const gr = soloRace('meadow', null, rr);
    const lined = gr.karts.filter((k) => !k.ghost).sort((a, b) => a.gridSlot - b.gridSlot).map((k) => k.name).join(' ');
    check('a race straight after another lines up in the last finishing order, newcomers behind', lined === 'Cog Dot Ann Eel Ben' && gr.karts[5].gridSlot === gr.karts[0].gridSlot, lined);
  }
  placeOn(race, 50, 0, 0, p);
  placeOn(race, 50, 0.4, 0, gh);
  race.brains[1] = null;
  const x0 = p.x, gx = gh.x;
  run(race, 0.2);
  check('karts pass straight through a ghost', Math.abs(p.x - x0) < 0.05 && Math.abs(gh.x - gx) < 0.05);
}

// ---------------------------------------------------------------------------
// Every moving hazard kind can hit a kart (scripted on the summit start straight).
{
  const M = getTrack('mount');
  const S = M.startS + 30; // the start straight
  const tryHazard = (spec, secs, driveIn, kartD = 0) => {
    const race = soloRace('mount');
    race.state = 'race';
    const p = M.main.point(S, spec.d || 0);
    const h = race.items.makeHazard(Object.assign({}, spec, { x: p.x, y: p.y, z: p.z, head: p.head, path: M.main, s: S }), 0);
    race.items.hazards = [h];
    const k = placeOn(race, driveIn ? S - 16 : S, kartD, driveIn ? 16 : 0);
    let maxVy = 0, minAlong = Infinity, maxHop = 0;
    const ev = run(race, secs, () => {
      k.ctl.gas = !!driveIn;
      k.ctl.steer = 0;
      maxVy = Math.max(maxVy, k.vy);
      minAlong = Math.min(minAlong, k.vx * p.tx + k.vz * p.tz);
      maxHop = Math.max(maxHop, h.hop || 0);
    });
    const hit = (cause) => ev.some((e) => e.type === 'hit' && e.a === cause);
    return { race, k, h, ev, hit, maxVy, minAlong, maxHop, past: k.loc.s > S + 2, has: (type) => ev.some((e) => e.type === type) };
  };
  let r = tryHazard({ kind: 'roller', d: 0, range: 0.3, period: 4 }, 2, true);
  check('a rolling snowball bowls a kart over', r.hit('roller') && r.maxVy > 3, `vy ${r.maxVy.toFixed(1)}`);
  r = tryHazard({ kind: 'penguin', d: 0, range: 0.2, lat: 0 }, 2, true);
  check('a sliding penguin spins a kart', r.hit('penguin'));
  r = tryHazard({ kind: 'skier', d: 0, range: 0.2, along: 0 }, 2, true);
  check('a skier spins a kart', r.hit('skier'));
  r = tryHazard({ kind: 'cow', d: 0, range: 0.01 }, 2, true);
  check('a cow is solid, moos and hops', r.has('moo') && !r.past && r.maxHop > 0.5, `moos ${r.ev.filter((e) => e.type === 'moo').length}`);
  r = tryHazard({ kind: 'mole', d: 0, period: 3.5 }, 4, false);
  check('a mole pops up under a kart', r.has('mole') && r.hit('mole') && r.maxVy > 3);
  r = tryHazard({ kind: 'geyser', d: 0, period: 4 }, 4.5, false);
  check('a geyser throws a kart into the air', r.has('geyser') && r.hit('geyser') && r.maxVy > 8, `vy ${r.maxVy.toFixed(1)}`);
  r = tryHazard({ kind: 'podoboo', d: 0, span: 20, period: 3 }, 6.5, false, -8);
  check('a leaping fireball burns a kart near the edge', r.hit('fire'));
  r = tryHazard({ kind: 'bumper', d: 0 }, 1.2, true);
  check('a bumper bounces a kart back hard', r.has('bumper') && r.minAlong < -5, `bounced back at ${(-r.minAlong).toFixed(1)}`);
  r = tryHazard({ kind: 'icicle', d: 0, period: 3.6 }, 4, false);
  check('a falling icicle shatters on a kart', r.has('icicle') && r.hit('icicle'));
  r = tryHazard({ kind: 'pole', d: 0 }, 1.5, true);
  check('a slalom pole is solid', !r.past && !r.has('hit'));
  r = tryHazard({ kind: 'thorn', d: 0 }, 1.5, true);
  check('a thorn hedge is solid', !r.past && !r.has('hit'));
  // Fable Fair's dream lap: a troll in its mound is a mole with a bigger reach (the radius comes
  // from the course), a toadstool a bumper with a radius of its own, and a falling star an icicle
  // that hangs high in the sky and takes about a second to come down
  r = tryHazard({ kind: 'mole', look: 'troll', r: 2.2, d: 0, period: 4.4 }, 5, false, 2.8);
  const molehill = tryHazard({ kind: 'mole', d: 0, period: 4.4 }, 5, false, 2.8);
  check('a troll in its mound reaches further than a mole', r.has('mole') && r.hit('mole') && !molehill.hit('mole'), `troll hit ${r.hit('mole')}, mole hit ${molehill.hit('mole')} (a kart 2.8 units off its middle)`);
  r = tryHazard({ kind: 'bumper', look: 'toadstool', r: 1.7, d: 0 }, 1.2, true);
  check('a toadstool bounces a kart back, like a bumper', r.has('bumper') && r.minAlong < -5, `bounced back at ${(-r.minAlong).toFixed(1)}`);
  r = tryHazard({ kind: 'icicle', look: 'star', d: 0, period: 5.6, ceil: 16 }, 6.2, false);
  check('a falling star drops from the sky onto a kart under it', r.has('icicle') && r.hit('icicle'), `${r.ev.filter((e) => e.type === 'icicle').length} landed`);
  // Fable Fair's hazards: a water jet shoves (never spins) a kart away from its wall, on a steady
  // beat that gurgles first; a talking tree chatters before its acorns land
  let jet = tryHazard({ kind: 'jet', d: -11, period: 3.2 }, 3.4, false);
  check('a water jet on the left wall shoves a kart to the right, without a spin-out', jet.has('jet') && jet.has('jetpush') && jet.k.loc.d > 2.5 && !jet.has('hit'), `moved to d ${jet.k.loc.d.toFixed(1)}`);
  jet = tryHazard({ kind: 'jet', d: 11, period: 3.2 }, 3.4, false);
  check('and one on the right wall shoves it to the left', jet.k.loc.d < -2.5 && !jet.has('hit'), `moved to d ${jet.k.loc.d.toFixed(1)}`);
  {
    // the beat: gurgle first (warning), the same time between blasts, off in between
    const race = soloRace('mount');
    race.state = 'race';
    const p0 = M.main.point(S, -11);
    const h = race.items.makeHazard({ kind: 'jet', d: -11, period: 3.2, phase: 0.2, x: p0.x, y: p0.y, z: p0.z, head: p0.head, path: M.main, s: S }, 0);
    race.items.hazards = [h];
    placeOn(race, S + 60, 0, 0); // far away
    const warnAt = [], blastAt = [];
    run(race, 10, () => {
      if (h.warn && !warnAt.some((t) => race.time - t < 1)) warnAt.push(race.time);
      if (h.power > 0.9 && !blastAt.some((t) => race.time - t < 1)) blastAt.push(race.time);
    });
    const lead = blastAt[0] - warnAt[0], beat = blastAt[1] - blastAt[0];
    check('a water jet gurgles at least 0.7 s before it blasts, and the beat is steady', lead >= 0.7 && Math.abs(beat - 3.2) < 0.05 && blastAt.length >= 3, `warning ${lead.toFixed(2)} s, beat ${beat.toFixed(2)} s, ${blastAt.length} blasts`);
  }
  r = tryHazard({ kind: 'acorntree', d: 14, spots: [{ ds: 0, d: 0 }], period: 4.8 }, 5.6, false);
  {
    const acorn = r.ev.find((e) => e.type === 'acorn');
    check('a talking tree drops an acorn on a kart under it', !!acorn && r.hit('acorn'), `${r.ev.filter((e) => e.type === 'acorn').length} acorn(s) landed`);
  }
  {
    // chatter first: from the first word to the splat
    const race = soloRace('mount');
    race.state = 'race';
    const p0 = M.main.point(S, 14);
    const h = race.items.makeHazard({ kind: 'acorntree', d: 14, spots: [{ ds: 0, d: 0 }], period: 4.8, x: p0.x, y: p0.y, z: p0.z, head: p0.head, path: M.main, s: S }, 0);
    race.items.hazards = [h];
    placeOn(race, S + 60, 0, 0);
    let t0 = null, t1 = null;
    run(race, 6, () => {
      if (h.talk && t0 === null) t0 = race.time;
      if (h.spots[0].state === 'gone' && t1 === null) t1 = race.time;
    });
    check('a talking tree chatters for over a second before its acorn lands', t0 !== null && t1 !== null && t1 - t0 >= 1.2, `chatter ${t0 === null ? '-' : t0.toFixed(2)} s, splat ${t1 === null ? '-' : t1.toFixed(2)} s`);
  }
  // fairness on every course: wherever thorns or acorns block part of the road, a kart can
  // always drive through the rest (a gap at least 3 units wide for its centre), and every timed
  // hazard warns first
  {
    let worst = Infinity, where = '', rows = 0;
    for (const track of TRACKS) {
      const T = getTrack(track);
      const blockers = [];
      for (const h of T.objects.hazards) {
        if (h.kind === 'thorn') blockers.push({ s: h.s, path: h.path, d: h.d || 0, R: (h.r || 1.6) + 0.9, id: track + ' thorn' });
        if (h.kind === 'acorntree') for (const sp of h.spots || [{ ds: 0, d: 0 }]) blockers.push({ s: h.s + (sp.ds || 0), path: h.path, d: sp.d || 0, R: (h.r || 2.2) + 0.9, id: track + ' acorn' });
      }
      for (const b of blockers) {
        rows++;
        const same = blockers.filter((o) => o.path === b.path && Math.abs(o.s - b.s) < 3);
        const i = b.path.indexAt(b.s), lim = b.path.hw[i] + b.path.sh[i] - 0.8;
        // the largest free stretch for the kart's centre between the blocked intervals
        const iv = same.map((o) => [o.d - o.R, o.d + o.R]).sort((a, c) => a[0] - c[0]);
        let free = 0, cursor = -lim;
        for (const [a, c] of iv) {
          free = Math.max(free, a - cursor);
          cursor = Math.max(cursor, c);
        }
        free = Math.max(free, lim - cursor);
        if (free < worst) {
          worst = free;
          where = `${b.id} at s ${b.s.toFixed(0)}`;
        }
      }
    }
    check('thorn hedges and acorn spots always leave a gap to drive through', rows === 0 || worst >= 3, rows ? `narrowest gap ${worst.toFixed(1)} units (${where}), ${rows} blockers` : 'no thorns or acorns on any course yet');
    let shortest = Infinity;
    for (const track of TRACKS) {
      for (const h of getTrack(track).objects.hazards) {
        if (h.kind === 'jet') shortest = Math.min(shortest, (h.period || 3.2) * 0.26);
        if (h.kind === 'acorntree') shortest = Math.min(shortest, (h.period || 4.8) * 0.36);
      }
    }
    check('water jets and talking trees warn for at least 0.7 s first', shortest >= 0.7, shortest === Infinity ? 'none on any course yet' : `shortest warning ${shortest.toFixed(2)} s`);
  }
  {
    // a candy trail's pads give a share of a full pad's boost (zone power), a plain pad the whole of it
    const peakBoost = (track, z) => {
      const race = soloRace(track);
      race.state = 'race';
      const k = placeOn(race, (z.s0 + z.s1) / 2 - 3, (z.d0 + z.d1) / 2, 20);
      let peak = 0;
      run(race, 0.5, () => {
        k.ctl.gas = true;
        peak = Math.max(peak, k.boostT);
      });
      return peak;
    };
    const candy = getTrack('fablefair').main.zones.find((z) => z.kind === 'boost' && z.look === 'candy');
    const plain = M.main.zones.find((z) => z.kind === 'boost');
    const a = candy ? peakBoost('fablefair', candy) : 0, b = peakBoost('mount', plain);
    check("a candy pad gives half of a full pad's boost", !!candy && Math.abs(a - CFG.padBoostTime * candy.power) < 0.15 && Math.abs(b - CFG.padBoostTime) < 0.15, `candy ${a.toFixed(2)} s (power ${candy ? candy.power : '-'}), plain ${b.toFixed(2)} s`);
  }
  // a star shatters a snowball instead
  const st = tryHazard({ kind: 'roller', d: 0, range: 0.3 }, 0, true);
  st.k.starT = 5;
  const ev = run(st.race, 1.5, () => (st.k.ctl.gas = true));
  check('a star shatters a snowball', !st.h.alive && ev.some((e) => e.type === 'squash') && !ev.some((e) => e.type === 'hit'));
  // shells stop on solid hazards
  const sr = tryHazard({ kind: 'bumper', d: 0 }, 0, false);
  placeOn(sr.race, S - 20, 0, 0);
  sr.k.item = 'green';
  sr.k.itemN = 1;
  sr.race.items.use(sr.k);
  const sev = run(sr.race, 1.5);
  check('shells break on solid hazards', sev.some((e) => e.type === 'poof') && !sr.race.items.objects.some((o) => o.kind === 'shell'));
}

// ---------------------------------------------------------------------------
// Haptics: what a racer's phone is told to feel (js/haptics.js), from real driving.
{
  const HapticTracker = G('HapticTracker');
  // run the race, feeding a tracker for kart k every step; collect its shots and rumble
  const feel = (race, k, secs, fn) => {
    const h = new HapticTracker(k);
    const shots = [], rumble = [];
    for (let i = 0; i < Math.round(secs * 60); i++) {
      if (fn) fn(i / 60);
      race.update(1 / 60);
      h.update(race, race.drainEvents(), 1 / 60, false);
      shots.push(...h.take());
      rumble.push(Object.assign({}, h.rumble));
    }
    return { h, shots, rumble, named: (n) => shots.filter((s) => s[0] === n) };
  };
  const drive = (k, gas = true) => () => {
    k.ctl.gas = gas;
    k.ctl.steer = 0;
  };
  const Mt = getTrack('meadow'), mainS = Mt.startS + 20;

  // braking at speed judders, harder the faster you go, and stops once the kart has stopped
  let race = soloRace('meadow');
  race.state = 'race';
  let k = placeOn(race, mainS, 0, 26);
  let f = feel(race, k, 2.5, () => {
    k.ctl.gas = false;
    k.ctl.brake = true;
    k.ctl.steer = 0;
  });
  const early = f.rumble[5], late = f.rumble[f.rumble.length - 1];
  check('braking at speed judders the phone, and stops once the kart has stopped', early.a > 0.5 && early.f === 17 && late.a === 0, `a ${early.a} at speed, ${late.a} stopped`);

  // smooth tarmac is quiet; off the road it rumbles, coarse and irregular
  race = soloRace('meadow');
  race.state = 'race';
  k = placeOn(race, mainS, 0, 24);
  f = feel(race, k, 0.5, drive(k));
  const tarmac = Math.max(...f.rumble.map((r) => r.a));
  race = soloRace('meadow');
  race.state = 'race';
  const pM = Mt.main.point(mainS, 0), hwM = pM.hw, shM = Mt.main.sh[Mt.main.indexAt(mainS)];
  k = placeOn(race, mainS, hwM + shM * 0.6, 24);
  f = feel(race, k, 0.3, drive(k));
  const off = f.rumble[f.rumble.length - 1];
  check('tarmac is quiet, off the road the phone rumbles coarse and irregular', tarmac === 0 && off.a > 0.3 && off.j >= 0.5, `tarmac ${tarmac}, off-road a ${off.a} j ${off.j}`);

  // the kerb buzzes once per red-and-white stripe
  race = soloRace('meadow');
  race.state = 'race';
  k = placeOn(race, mainS, hwM + 0.4, 22);
  f = feel(race, k, 0.2, drive(k));
  const kerb = f.rumble[f.rumble.length - 1], want = Math.abs(k.vf) / 2.2;
  check('kerbs buzz once per stripe at the kart\'s speed', kerb.a > 0.3 && Math.abs(kerb.f - want) <= 1.5 && kerb.j === 0, `${kerb.f} Hz at ${Math.abs(k.vf).toFixed(1)} u/s (want ${want.toFixed(1)})`);

  // wooden planks rattle faster the faster you go; glassy ice is silent
  const M = getTrack('mount');
  const plankS = M.segS(25, 0.4), iceS = M.segS(8, 0.5);
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, plankS, 0, 14);
  const slow = feel(race, k, 0.2, drive(k, false)).rumble.pop();
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, plankS, 0, 26);
  const fast = feel(race, k, 0.2, drive(k, false)).rumble.pop();
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, iceS, 0, 26);
  const ice = feel(race, k, 0.4, drive(k)).rumble;
  check('wooden planks rattle faster at speed, glassy ice is silent', slow.a > 0 && fast.f > slow.f + 4 && ice.every((r) => r.a === 0), `planks ${slow.f} -> ${fast.f} Hz, ice max ${Math.max(...ice.map((r) => r.a))}`);

  // moguls kick the wheels
  const hz = M.main.zones.find((z) => z.kind === 'hump' && z.d1 - z.d0 >= 20);
  race = soloRace('mount');
  race.state = 'race';
  k = placeOn(race, hz.s0 - 12, 0, 16);
  f = feel(race, k, 2.2, drive(k));
  check('moguls kick the wheels', f.named('jolt').length >= 2, `${f.named('jolt').length} jolts`);

  // a wall hit jolts by its impact speed; a gentle brush doesn't
  const wallHit = (deg, speed) => {
    const r = soloRace('meadow');
    r.state = 'race';
    const kk = placeOn(r, mainS, hwM - 2, 0);
    kk.head += (deg * Math.PI) / 180;
    kk.vx = Math.cos(kk.head) * speed;
    kk.vz = Math.sin(kk.head) * speed;
    return feel(r, kk, 0.6, () => {
      kk.ctl.gas = true;
      kk.ctl.steer = 0;
    }).named('wall');
  };
  const hard = wallHit(45, 26), brush = wallHit(8, 10);
  check('a wall hit jolts the phone by its impact speed, a gentle brush does not', hard.length >= 1 && hard[0][1] > 0.6 && brush.length === 0, `hard ${JSON.stringify(hard[0])}, brush ${brush.length}`);

  // a kart bump reaches both karts' phones
  const two = [{ name: 'A', bot: false, config: { character: 'pepper' } }, { name: 'B', bot: false, config: { character: 'mudlet' } }];
  race = soloRace('meadow', null, two);
  race.state = 'race';
  const a = placeOn(race, mainS, -1.3, 0, race.karts[0]), b = placeOn(race, mainS, 1.3, 0, race.karts[1]);
  a.vx += a.loc.nx * 7;
  a.vz += a.loc.nz * 7;
  b.vx -= b.loc.nx * 7;
  b.vz -= b.loc.nz * 7;
  const ha = new HapticTracker(a), hb = new HapticTracker(b);
  let bumps = [0, 0];
  for (let i = 0; i < 24; i++) {
    race.update(1 / 60);
    const ev = race.drainEvents();
    ha.update(race, ev, 1 / 60, false);
    hb.update(race, ev, 1 / 60, false);
    bumps[0] += ha.take().filter((s) => s[0] === 'bump').length;
    bumps[1] += hb.take().filter((s) => s[0] === 'bump').length;
  }
  check('a kart bump reaches both karts\' phones', bumps[0] > 0 && bumps[1] > 0, `bumps ${bumps.join('/')}`);

  // revving on the grid: rough when it floods (too early), smooth in the rocket-start window
  race = soloRace('meadow');
  k = race.karts[0];
  let h = new HapticTracker(k);
  const revs = [];
  for (let i = 0; i < 60 * 4 && race.state === 'countdown'; i++) {
    k.ctl.gas = true;
    race.update(1 / 60);
    h.update(race, race.drainEvents(), 1 / 60, false);
    if (race.state === 'countdown') revs.push(Object.assign({ count: race.count }, h.rumble));
  }
  race = soloRace('meadow');
  k = race.karts[0];
  h = new HapticTracker(k);
  let sweet = null;
  for (let i = 0; i < 60 * 4 && race.state === 'countdown'; i++) {
    k.ctl.gas = race.count <= 1;
    race.update(1 / 60);
    h.update(race, race.drainEvents(), 1 / 60, false);
    if (race.state === 'countdown' && k.ctl.gas) sweet = Object.assign({}, h.rumble);
  }
  const flooded = revs[revs.length - 1];
  check('revving on the grid: rough when the engine floods, smooth in the rocket-start window', flooded.j >= 0.6 && sweet && sweet.j <= 0.1 && sweet.a > flooded.a, `flooded ${JSON.stringify(flooded)}, sweet spot ${JSON.stringify(sweet)}`);

  // a stomper slamming down next to you thumps; across the course it doesn't; pausing is quiet
  race = soloRace('meadow');
  race.state = 'race';
  k = placeOn(race, mainS, 0, 0);
  h = new HapticTracker(k);
  h.update(race, [{ type: 'stomp', kart: null, a: { x: k.x + 5, y: k.y, z: k.z } }, { type: 'stomp', kart: null, a: { x: k.x + 60, y: k.y, z: k.z } }], 1 / 60, false);
  const thuds = h.take().filter((s) => s[0] === 'thud');
  h.rumble.a = 0.5;
  h.update(race, [], 1 / 60, true);
  check('a stomper slamming down nearby thumps, far away it does not; pausing is quiet', thuds.length === 1 && thuds[0][1] > 0.6 && h.rumble.a === 0, JSON.stringify(thuds));

  // every jolt the big screen can send has a pattern on the phone
  const fxNames = new Set([...fs.readFileSync(path.join(__dirname, '..', 'js', 'buzz.js'), 'utf8').matchAll(/^ {2}(\w+): \[\d/gm)].map((m) => m[1]));
  race = soloRace('meadow');
  race.state = 'race';
  k = race.karts[0];
  h = new HapticTracker(k);
  const near = { x: k.x + 2, y: k.y, z: k.z };
  const all = ['count', 'go', 'squish', 'fall', 'glide', 'trick', 'rocket', 'stall', 'key', 'gate', 'ring', 'star', 'lap', 'finallap', 'section', 'finalsection', 'respawn', 'launch', 'spinboost', 'box', 'itemget', 'use', 'coin', 'coinloss', 'locked', 'bumper', 'squash']
    .map((type) => ({ type, kart: k }))
    .concat([{ type: 'wall', kart: k, a: 20 }, { type: 'land', kart: k, a: 15 }, { type: 'sparks', kart: k, a: 3 }, { type: 'hit', kart: k, a: 'banana' }, { type: 'hit', kart: k, a: 'shell' }, { type: 'bump', kart: k, a: race.karts[0], b: 8 }])
    .concat(Object.keys(G('HAPTIC_BOOSTS')).map((a2) => ({ type: 'boost', kart: k, a: a2 })))
    .concat(['stomp', 'blast'].map((type) => ({ type, kart: null, a: near })))
    .concat([{ type: 'finish', kart: k, a: 1 }]);
  h.update(race, all, 1 / 60, false);
  const sent = new Set(h.take().map((s) => s[0]).concat(['jolt']));
  const missing = [...sent].filter((n) => !fxNames.has(n));
  check('every jolt the big screen sends has a vibration pattern on the phone', missing.length === 0 && sent.size >= 30, missing.length ? 'missing ' + missing.join(', ') : `${sent.size} kinds`);
}

// ---------------------------------------------------------------------------
// Every race ends: a racer who can't finish (wedged, or their phone gone quiet) never holds it up.
{
  const two = [{ name: 'Home', bot: false, config: { character: 'pepper' } }, { name: 'Idle', bot: false, config: { character: 'mudlet' } }];
  let race = new Race({ track: 'meadow', laps: 1, cc: 150, racers: two, seed: 5, items: false });
  race.items.hazards = [];
  const [home, idle] = race.karts;
  race.setAutopilot(home, true);
  const ev = [];
  for (let i = 0; i < 60 * 600 && race.state !== 'done'; i++) {
    race.update(1 / 60); // nobody touches Idle's controls
    for (const e of race.drainEvents()) ev.push(e);
  }
  const up = ev.find((e) => e.type === 'timeup');
  const left = race.raceTime - home.finishTime;
  check('once one racer is home the rest get three quarters of the winner\'s time (at least a minute) to finish', home.finished && !idle.finished && race.timedOut && up && up.a.length === 1 && up.a[0] === idle && Math.abs(left - Math.max(60, home.finishTime * 0.75)) < 0.1,
    `home at ${home.finishTime.toFixed(1)} s, race over at ${race.raceTime.toFixed(1)} s`);
  check('a kart nobody drives is not "rescued": it just waits for the finish window', !ev.some((e) => e.type === 'stuck' || e.type === 'fall'));

  // with nobody home at all, the time cap ends it
  race = new Race({ track: 'meadow', laps: 1, cc: 150, racers: [two[1]], seed: 5, items: false });
  race.items.hazards = [];
  for (let i = 0; i < 60 * 900 && race.state !== 'done'; i++) race.update(1 / 60);
  check('no race outlasts its time cap', race.state === 'done' && race.timedOut && Math.abs(race.raceTime - race.maxTime) < 0.1, `cap ${race.maxTime.toFixed(0)} s, over at ${race.raceTime.toFixed(1)} s`);

  // a kart wedged with its driver on the gas: after 8 s the rescue cloud lifts it out, for free
  race = soloRace('meadow');
  race.state = 'race';
  const k = placeOn(race, 40, 0, 0);
  k.coins = 5;
  let stuckAt = -1, wedged = true;
  const ev2 = [];
  for (let i = 0; i < 60 * 14; i++) {
    k.ctl.gas = true;
    if (wedged && !k.falling) k.vx = k.vz = 0; // held fast, as if jammed against something
    race.update(1 / 60);
    for (const e of race.drainEvents()) {
      ev2.push(e);
      if (e.type === 'stuck' && e.kart === k) {
        stuckAt = i / 60;
        wedged = false;
      }
    }
  }
  check('a kart wedged on the gas for 8 s is lifted out by the rescue cloud, without losing coins', stuckAt > 7.9 && stuckAt < 8.5 && !ev2.some((e) => e.type === 'fall') && k.coins === 5 && !k.falling && k.onGround,
    `rescued after ${stuckAt.toFixed(2)} s, coins ${k.coins}, falling ${k.falling}`);
}

// ---------------------------------------------------------------------------
// Fable Fair's rides, ridden alone by a bot with no items: the coaster throws a kart into the air
// (briefly), the Flying Dutchman's plunge ends in the splash pool, and nobody falls off.
{
  const F = getTrack('fablefair');
  const segs = F.def.segments;
  const ids = (pred) => segs.map((sg, i) => (pred(sg) ? i : -1)).filter((i) => i >= 0);
  const coaster = ids((sg) => sg.look === 'coaster');
  const plunge = ids((sg) => sg.look === 'flume')[0];
  const cS0 = F.marks[coaster[0]].s, last = coaster[coaster.length - 1], cS1 = F.marks[last].s + F.marks[last].len;
  const ride = (cc) => {
    const race = new Race({ track: 'fablefair', laps: 3, cc, racers: [{ name: 'Rider', bot: true, config: { character: 'pepper' } }], seed: 7, items: false });
    race.state = 'race';
    const k = race.karts[0];
    const air = [];
    let cur = null, falls = 0, splashes = 0, t = 0;
    while (!k.finished && t < 200) {
      race.update(1 / 60);
      t += 1 / 60;
      for (const e of race.drainEvents()) {
        if (e.type === 'fall' && e.kart === k) falls++;
        if (e.type === 'bigsplash' && e.kart === k) splashes++;
      }
      const s = k.loc ? k.loc.s : 0;
      if (!k.onGround && !k.falling) {
        if (!cur) cur = { s0: s, t0: t };
        cur.s1 = s;
      } else if (cur) {
        cur.dur = t - cur.t0;
        air.push(cur);
        cur = null;
      }
    }
    return { k, air, falls, splashes, t };
  };
  for (const [cc, want] of [[100, 2], [150, 3], [200, 3]]) {
    const r = ride(cc);
    const hops = r.air.filter((a) => a.s0 >= cS0 - 2 && a.s0 <= cS1 && a.dur >= 0.3);
    const longest = Math.max(0, ...hops.map((a) => a.dur));
    check(`fablefair at ${cc}cc: the coaster's crests throw a kart into the air, briefly`, hops.length >= want && longest <= 1.7, `${hops.length} flights, ${hops.map((a) => a.dur.toFixed(2)).join('/')} s`);
    const drop = r.air.find((a) => a.s0 >= F.marks[plunge].s - 14 && a.s0 <= F.marks[plunge].s + 10);
    check(`fablefair at ${cc}cc: the plunge is a leap off the bow and ends in one big splash, with nobody falling off`, !!drop && drop.dur >= 0.6 && r.splashes === 1 && r.falls === 0 && r.k.finished, `${drop ? drop.dur.toFixed(2) : '-'} s in the air, ${r.splashes} splash(es), ${r.falls} falls, home in ${r.t.toFixed(0)} s`);
  }
}

// The Rabbit Hole runs level with the road it leaves: a branch is drawn at the height of the main
// road's centre line, so on a banked turn its mouth would stand above the road's low edge, and a
// kart driving in from there is thrown up the step (it was: 13 units into the air).
{
  const F = getTrack('fablefair');
  const main = F.main, b = F.byId.burrow, tmp = {};
  let worst = 0, where = 0, n = 0;
  for (let i = 0; i < b.n; i++) {
    const ms = F.mainS(b, b.s[i]);
    const j0 = main.indexAt(Math.max(0, ms - 40)), j1 = main.indexAt(Math.min(main.length, ms + 40));
    for (let e = -b.hw[i]; e <= b.hw[i] + 1e-9; e += 1) {
      const x = b.x[i] + b.nx[i] * e, z = b.z[i] + b.nz[i] * e;
      let best = -1, bd = Infinity;
      for (let j = j0; j <= j1; j++) {
        const dd = (x - main.x[j]) ** 2 + (z - main.z[j]) ** 2;
        if (dd < bd) {
          bd = dd;
          best = j;
        }
      }
      const c = F.project(main, best, x, z, tmp);
      if (Math.abs(c.d) > c.hw + c.sh - 0.5) continue; // not on the main road any more
      n++;
      const dy = Math.abs(b.y[i] - e * b.bank[i] - c.y);
      if (dy > worst) {
        worst = dy;
        where = b.s[i];
      }
    }
  }
  check('fablefair: the Rabbit Hole is level with the road wherever the two overlap', n > 100 && worst < 0.3, `${n} overlapping spots, worst step ${worst.toFixed(2)} at s ${where.toFixed(0)}`);

  // A bot that comes out of the hole aims down the road ahead of it. (A kart past the end of a branch
  // counts as still on it, with its s held at the end; the bot's aim point was held there too, so a
  // kart that had driven on a few units had it behind it, circled the tunnel's mouth, then butted
  // the hedge that waits there.)
  const race = new Race({ track: 'fablefair', laps: 3, cc: 150, racers: [{ name: 'Bot', bot: true, config: { character: 'pepper' } }], seed: 3, items: false });
  race.state = 'race';
  const k = race.karts[0];
  const mouth = b.point(b.length, 0);
  k.setPos(mouth.x + mouth.tx * 22, mouth.y + 0.05, mouth.z + mouth.tz * 22, mouth.head);
  k.vx = Math.cos(mouth.head) * 26;
  k.vz = Math.sin(mouth.head) * 26;
  k.path = b;
  k.relocate();
  race.brains[0].route = b;
  run(race, 0.1);
  const t = race.brains[0].target;
  const aheadBy = (t.x - k.x) * Math.cos(k.head) + (t.z - k.z) * Math.sin(k.head);
  check('fablefair: a bot past the Rabbit Hole\'s end aims ahead of itself', k.loc.path === b && k.loc.over > 15 && aheadBy > 12, `on ${k.loc.path.id}, ${k.loc.over.toFixed(0)} past its end, aim point ${aheadBy.toFixed(1)} units ahead`);
}

// Fable Fair's last lap is the longest, and the road never runs back close to itself (the scenery of
// two stretches would overlap, and a kart could see straight across to the other).
{
  const F = getTrack('fablefair'), p = F.main;
  const starts = F.sections.map((sec) => sec.s), ends = starts.slice(1).concat([F.finishS]);
  const laps = starts.map((a, i) => ends[i] - a);
  check('fablefair: the Dream Skyway is the longest lap, over 1500 units', laps[2] > 1500 && laps[2] > laps[0] && laps[2] > laps[1], `laps ${laps.map((l) => l.toFixed(0)).join(' / ')} units`);
  let closest = Infinity, at1 = 0, at2 = 0;
  for (let i = 0; i < p.n; i += 2) {
    for (let j = i + 40; j < p.n; j += 2) {
      if (p.s[j] - p.s[i] < 100) continue;
      const d = Math.hypot(p.x[i] - p.x[j], p.z[i] - p.z[j]);
      if (d < closest && Math.abs(p.y[i] - p.y[j]) < 14) {
        closest = d;
        at1 = p.s[i];
        at2 = p.s[j];
      }
    }
  }
  check('fablefair: the road never comes within 40 units of itself', closest >= 40, `closest ${closest.toFixed(1)} units, s ${at1.toFixed(0)} against s ${at2.toFixed(0)}`);
}

// ---------------------------------------------------------------------------
// Big Blue Dive: loops, the sea (floaty water, the swell, rolling waves, bubbles) and its creatures.
{
  const B = getTrack('bluedive'), at = B.def.names, main = B.main;
  const S = (name, t = 0) => B.segS(at[name], t);
  const solo = (setup) => {
    const race = soloRace('bluedive', setup);
    race.state = 'race';
    return race;
  };
  // the bots of the course's race (raced above): everyone drives both loops
  const mr = mountRaces.bluedive;
  if (mr) check('bluedive: every bot drives round both loops', (mr.counts.loop || 0) === 16 && (mr.counts.loopout || 0) === 16, `${mr.counts.loop || 0} loops entered, ${mr.counts.loopout || 0} left`);
  if (mr) check('bluedive: the Leviathan wakes for the chase', (mr.counts.serpent || 0) >= 1, `${mr.counts.serpent || 0} wake-ups, ${mr.counts.chomp || 0} bites`);
  check('bluedive: four sections, each a world of its own', B.sections.length === 4 && new Set(B.sections.map((s) => s.theme)).size === 4 && new Set(B.sections.map((s) => s.music)).size === 4, B.sections.map((s) => `${s.name} @${s.s.toFixed(0)}`).join(', '));

  // Loops: a kart at race speed goes round upside down and comes out on the road beyond, the race
  // counting its progress all the way
  B.loops.forEach((lp) => {
    const race = solo();
    const k = placeOn(race, lp.s0 - 30, 0, 24);
    const baseY = lp.base[1];
    let entered = false, out = false, topY = -Infinity, minUp = 1, back = 0, prevS = k.totalS, tops = 0, wasUp = false, wallHit = 0;
    let after = false;
    const ev = run(race, 14, () => {
      k.ctl.gas = true;
      k.ctl.steer = 0;
      if (!after && !k.loop && k.loc && k.loc.path === main && k.loc.s > lp.s1 + 10 && k.loc.s < lp.s1 + 30) after = Math.abs(k.loc.d) < k.loc.hw && !k.falling && k.onGround;
      if (k.loop) {
        entered = true;
        topY = Math.max(topY, k.y - baseY);
        minUp = Math.min(minUp, k.loopU[1]);
        const up = k.loopU[1] < -0.5;
        if (up && !wasUp) tops++;
        wasUp = up;
      }
      back = Math.min(back, k.totalS - prevS);
      prevS = k.totalS;
    });
    out = ev.some((e) => e.type === 'loopout');
    check(`bluedive: loop ${lp.id + 1} (${lp.turns === 2 ? 'the double loop' : 'the coral arch'}): driven round upside down and out onto the road beyond`,
      entered && out && after && topY > 2 * lp.r - 1.5 && minUp < -0.95 && tops === lp.turns && back > -0.5 && !ev.some((e) => e.type === 'fall'),
      `top ${topY.toFixed(1)} up, upside down ${tops}x (normal y ${minUp.toFixed(2)}), back on the road beyond: ${after}, progress step ${back.toFixed(2)}`);
    // crawling in with the gas off: the loop still carries it round (nobody hangs upside down)
    const r2 = solo();
    const k2 = placeOn(r2, lp.s0 - 1, 0, 8);
    let minV = Infinity;
    const ev2 = run(r2, 20, () => {
      k2.ctl.gas = false;
      k2.ctl.steer = 0.6; // and steering into the wall
      if (k2.loop) minV = Math.min(minV, k2.vf);
    });
    check(`bluedive: loop ${lp.id + 1}: a kart crawling in with the gas off still gets round, against the wall and all`, ev2.some((e) => e.type === 'loopout') && !ev2.some((e) => e.type === 'fall') && minV >= k2.baseSpeed() * 0.5 - 0.01,
      `slowest ${minV.toFixed(1)} (half top speed ${(k2.baseSpeed() * 0.5).toFixed(1)}), ${ev2.filter((e) => e.type === 'wall').length} wall hits`);
  });

  // Under water everything floats: a hop hangs about twice as long in the reef as on the beach
  const hopTime = (s) => {
    const race = solo();
    const k = placeOn(race, s, 0, 0);
    run(race, 0.5);
    let air = 0, pressed = false;
    run(race, 2, () => {
      k.ctl.drift = !pressed;
      pressed = true;
      if (!k.onGround) air += 1 / 60;
    });
    return air;
  };
  const beachHop = hopTime(S('start', 0.6)), reefHop = hopTime(S('reefLanding', 0.5));
  check('bluedive: under water a hop floats about twice as long', reefHop > beachHop * 1.7 && reefHop < beachHop * 2.6, `${beachHop.toFixed(2)} s on the beach, ${reefHop.toFixed(2)} s in the reef`);

  // The swell lifts and lowers the ocean road as it rolls by
  {
    const loc = B.locate(main.point(S('splash', 0.5), 0).x, main.point(S('splash', 0.5), 0).z, 0, main, {});
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < 8; t += 0.1) {
      B.time = t;
      const g = B.groundY(loc);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    B.time = 0;
    check('bluedive: the swell lifts and lowers the ocean road', hi - lo > 1.1 && hi - lo < 2, `rises and falls ${(hi - lo).toFixed(2)} units`);
  }

  // Rolling waves throw a fast kart into the air; a hop as it leaves a crest is a trick (a boost)
  {
    const race = solo();
    const k = placeOn(race, S('waveRun', 0.02), 0, 25);
    let tricks = 0, launches = 0, hopNext = false;
    const ev = run(race, 4.5, () => {
      k.ctl.gas = true;
      k.ctl.steer = 0;
      k.ctl.drift = hopNext;
      hopNext = false;
    });
    launches = ev.filter((e) => e.type === 'launch').length;
    const r2 = solo();
    const k2 = placeOn(r2, S('waveRun', 0.02), 0, 25);
    const ev2 = [];
    for (let i = 0; i < 60 * 4.5; i++) {
      k2.ctl.gas = true;
      k2.ctl.steer = 0;
      r2.update(1 / 60);
      const got = r2.drainEvents();
      ev2.push(...got);
      k2.ctl.drift = got.some((e) => e.type === 'launch' && e.kart === k2);
    }
    tricks = ev2.filter((e) => e.type === 'boost' && e.a === 'trick').length;
    check('bluedive: rolling waves throw a fast kart, and a hop off a crest earns a trick boost', launches >= 2 && tricks >= 1, `${launches} launches off crests, ${tricks} trick boosts`);
  }

  // Beach sand: loose sand holds you back, the wet sand by the water is fast
  {
    const race = solo();
    const z = B.main.zones.find((q) => q.kind === 'softsand');
    const k = placeOn(race, z.s0 + 2, (z.d0 + z.d1) / 2, 0);
    let top = 0;
    run(race, 3, () => {
      k.ctl.gas = true;
      k.ctl.steer = 0;
      if (k.loc.s < z.s1) top = Math.max(top, k.vf);
    });
    const wet = B.main.zones.filter((q) => q.kind === 'boost' && q.look === 'wetsand');
    const r2 = solo();
    const w0 = wet[0];
    const k2 = placeOn(r2, w0.s0 - 10, (w0.d0 + w0.d1) / 2, 20);
    const ev = run(r2, 1.2, () => {
      k2.ctl.gas = true;
      k2.ctl.steer = 0;
    });
    check('bluedive: loose sand holds a kart back, wet sand boosts it', top < k.baseSpeed() * 0.7 && ev.some((e) => e.type === 'boost' && e.kart === k2), `top ${top.toFixed(1)} of ${k.baseSpeed().toFixed(1)} in soft sand, ${wet.length} wet patches`);
  }

  // The Bubble Shelf: the bubbles rising from the crack carry a kart over it, up onto the ledge,
  // and the shelf beats the road round the bend
  {
    const shelf = B.byId.shelf;
    const lap = (useShelf) => {
      const race = new Race({ track: 'bluedive', laps: 1, cc: 150, racers: [{ name: 'Bot', bot: true, config: { character: 'pepper' } }], seed: 3, items: false });
      race.items.hazards = [];
      race.state = 'race';
      const k = race.karts[0];
      const p = main.point(shelf.branch.fromS - 30, 0);
      k.setPos(p.x, p.y, p.z, p.head);
      k.vx = Math.cos(p.head) * 24;
      k.vz = Math.sin(p.head) * 24;
      race.brains[0].forks = { shelf: { lap: k.lap, take: useShelf } };
      let high = -Infinity, lifted = false, t = 0, fell = false;
      for (let i = 0; i < 60 * 14; i++) {
        race.update(1 / 60);
        for (const e of race.drainEvents()) {
          if (e.type === 'bubblelift') lifted = true;
          if (e.type === 'fall') fell = true;
        }
        if (k.path === shelf && k.onGround) high = Math.max(high, k.y - main.point(B.mainS(shelf, k.loc.s), 0).yc);
        t += 1 / 60;
        if (k.loc.path === main && k.loc.s > shelf.branch.toS + 10) break;
      }
      return { t, high, lifted, fell, k };
    };
    const up = lap(true), round = lap(false);
    check('bluedive: the bubbles carry a kart over the crack onto the Bubble Shelf', up.lifted && up.high > 6.5 && !up.fell, `drove ${up.high.toFixed(1)} units over the reef, ${up.fell ? 'fell' : 'no fall'}`);
    check('bluedive: and the Bubble Shelf is a shortcut', up.t < round.t - 0.6, `${up.t.toFixed(2)} s over the shelf, ${round.t.toFixed(2)} s round the bend`);
  }

  // The new creatures, one at a time on a quiet stretch of the beach
  const SB = S('start', 0.4);
  const tryIt = (spec, secs, driveIn, kartD = 0, fn, at0 = SB) => {
    const race = solo();
    const p = main.point(at0, spec.d || 0);
    const h = race.items.makeHazard(Object.assign({}, spec, { x: p.x, y: p.y, z: p.z, head: p.head, path: main, s: at0 }), 0);
    race.items.hazards = [h];
    const k = placeOn(race, driveIn ? at0 - 16 : at0, kartD, driveIn ? 16 : 0);
    const trace = [];
    const ev = run(race, secs, (t) => {
      k.ctl.gas = !!driveIn;
      k.ctl.steer = 0;
      if (fn) fn(k, h, t);
      trace.push({ t, warn: h.warn || h.state === 'warn', state: h.state, d: k.loc.d });
    });
    const hit = (cause) => ev.some((e) => e.type === 'hit' && e.a === cause);
    const firstHit = (cause) => {
      const e = ev.find((q) => q.type === 'hit' && q.a === cause);
      return e ? e.t : null;
    };
    return { race, k, h, ev, hit, trace, has: (type) => ev.some((e) => e.type === type) };
  };
  let r = tryIt({ kind: 'jelly', d: 0, period: 3.6, phase: 0 }, 1, false);
  const early = r.hit('jelly');
  r = tryIt({ kind: 'jelly', d: 0, period: 3.6, phase: 0 }, 3, false);
  check('bluedive: a jellyfish floats high (drive under it), then sinks and stings', !early && r.hit('jelly'));
  r = tryIt({ kind: 'whirlpool', d: 0, r: 7 }, 2.5, false, 3);
  check('bluedive: a whirlpool drags a kart in, its eye spins it out and throws it clear', r.has('whirlpull') && r.hit('whirlpool') && Math.hypot(r.k.x - r.h.x, r.k.z - r.h.z) > r.h.r, `ended ${Math.hypot(r.k.x - r.h.x, r.k.z - r.h.z).toFixed(1)} from its eye`);
  {
    const near = tryIt({ kind: 'tentacle', d: -11, period: 5 }, 5, false, -6);
    const far = tryIt({ kind: 'tentacle', d: -11, period: 5 }, 5, false, 6);
    const warnAt = near.trace.find((q) => q.state === 'warn'), swipeAt = near.trace.find((q) => q.state === 'swipe');
    check('bluedive: a tentacle wobbles for over a second, then swipes across its side of the road', near.hit('tentacle') && !far.hit('tentacle') && swipeAt.t - warnAt.t >= 1.2, `warning ${(swipeAt.t - warnAt.t).toFixed(2)} s; the far side is clear`);
  }
  r = tryIt({ kind: 'cannon', d: -10.5, period: 5 }, 5, false, 0);
  {
    const fuse = r.ev.find((e) => e.type === 'fuse'), shot = r.ev.find((e) => e.type === 'cannon');
    check('bluedive: a cannon fizzes for over a second, then a slow ball rolls across and knocks a kart', r.hit('cannon') && fuse && shot && shot.t - fuse.t >= 1.1, `fuse ${(shot.t - fuse.t).toFixed(2)} s before the shot`);
  }
  // (on the seabed, where the eels live: a hop floats long enough there to clear a jolt)
  const SE = S('eelRun', 0.5);
  r = tryIt({ kind: 'eel', d: -4, len: 24, w: 8, period: 3.2 }, 3.4, false, -4, null, SE);
  const other = tryIt({ kind: 'eel', d: -4, len: 24, w: 8, period: 3.2 }, 3.4, false, 4, null, SE);
  const hopper = tryIt({ kind: 'eel', d: -4, len: 24, w: 8, period: 3.2 }, 3.4, false, -4, (k, h) => {
    // hop as the pulse comes (it reaches the middle of the strip half way through the zap)
    k.ctl.drift = h.state === 'zap' && h.zapU > 0.25 && h.zapU < 0.45 && k.onGround;
  }, SE);
  check('bluedive: an eel jolts its half of the road (not the other, and a hop clears it)', r.hit('zap') && !other.hit('zap') && !hopper.hit('zap'), `hopper ${hopper.hit('zap') ? 'jolted' : 'clear'}`);
  r = tryIt({ kind: 'podoboo', look: 'dolphin', d: 0, span: 28, period: 3.4 }, 7, false, -9);
  check('bluedive: a leaping dolphin knocks a kart near the edge (lightly)', r.hit('dolphin') && !r.hit('fire'));
  r = tryIt({ kind: 'roller', look: 'beachball', d: 0, range: 0.3, period: 4, r: 1.5 }, 1.5, true);
  check('bluedive: a beach ball bounces a kart off it, without a spin-out', r.has('bumper') && !r.has('hit'));

  // The Leviathan: it wakes behind the first player into the chase and swims after them, slower
  // than a kart at full throttle, so only one that stops gets caught
  {
    const spec = B.objects.hazards.find((h) => h.kind === 'serpent');
    const chase = (stopAt) => {
      const race = solo();
      race.items.hazards = [race.items.makeHazard(spec, 0)];
      const sv = race.items.hazards[0];
      const k = placeOn(race, spec.s - 6, 0, 22);
      let woke = false, bites = 0, minGap = Infinity;
      const ev = run(race, 16, (t) => {
        k.ctl.gas = t < stopAt;
        k.ctl.brake = t >= stopAt;
        k.ctl.steer = U.clamp(-k.loc.d * 0.15, -1, 1);
        if (sv.mode === 'chase') minGap = Math.min(minGap, k.loc.mainS - sv.hs);
      });
      woke = ev.some((e) => e.type === 'serpent');
      bites = ev.filter((e) => e.type === 'chomp').length;
      return { woke, bites, minGap, k, sv };
    };
    const fast = chase(99), stop = chase(2.5);
    check('bluedive: the Leviathan chases a kart at full throttle but never catches it', fast.woke && fast.bites === 0 && fast.minGap > 6, `closest ${fast.minGap.toFixed(1)} units behind`);
    check('bluedive: and catches one that stops', stop.woke && stop.bites === 1, `${stop.bites} bite(s)`);
  }

  // The trenches: fall off the edge and the cloud sets you back on the road behind
  {
    const race = solo();
    const s0 = S('trenchA', 0.3);
    const k = placeOn(race, s0, 0, 20);
    let furthest = 0, fell = false, back = null;
    const ev = run(race, 6, () => {
      k.ctl.gas = !fell;
      k.ctl.steer = fell ? 0 : 1;
      if (k.falling) fell = true;
      else if (!fell && k.loc.onRoad) furthest = Math.max(furthest, k.loc.s);
      else if (fell && back === null) back = k.loc;
    });
    check('bluedive: falling into a trench sets you back on the road behind', ev.some((e) => e.type === 'respawn') && fell && back && back.path === main && back.s <= furthest + 0.5, `furthest on the road s ${furthest.toFixed(0)}, set back at ${back ? back.s.toFixed(0) : '-'}`);
  }

  // The finale: up the current and out of the sea in a leap, onto the finish island
  {
    const race = solo();
    const k = placeOn(race, S('climb', 0.05), 0, 20);
    let maxY = -Infinity, airOut = 0;
    const ev = run(race, 12, () => {
      k.ctl.gas = true;
      k.ctl.steer = U.clamp(-k.loc.d * 0.15, -1, 1);
      maxY = Math.max(maxY, k.y);
      if (!k.onGround && k.y > 0) airOut += 1 / 60;
    });
    check('bluedive: the current carries you up and out of the sea in a leap', airOut > 0.4 && maxY > 3 && !ev.some((e) => e.type === 'fall') && k.loc.s > S('breach', 0.5), `${airOut.toFixed(2)} s in the air over the surface, up to y ${maxY.toFixed(1)}`);
  }

  // the road never runs back close to itself (a loop's ribbon is its own business)
  let closest = Infinity;
  for (let i = 0; i < main.n; i += 2) {
    for (let j = i + 40; j < main.n; j += 2) {
      if (main.s[j] - main.s[i] < 100) continue;
      const d = Math.hypot(main.x[i] - main.x[j], main.z[i] - main.z[j]);
      if (d < closest) closest = d;
    }
  }
  check('bluedive: the road never comes within 40 units of itself', closest >= 40, `closest ${closest.toFixed(1)} units`);
}

// Every song is well-formed: whole bars, lines of one length, drum patterns the length of the bar,
// real note names (a "d" after a note lowers it a quarter tone).
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'audio.js'), 'utf8').split('const Sound = {')[0];
  const ctx = require('vm').createContext({ U: G('U') });
  require('vm').runInContext(src + '\nthis.SONGS = SONGS; this.noteFreq = noteFreq;', ctx);
  const bad = [];
  for (const [name, sg] of Object.entries(ctx.SONGS)) {
    const bar = sg.bar || 8, L = sg.leadSteps.length;
    if (L % bar) bad.push(`${name}: lead is ${L} steps, not whole bars of ${bar}`);
    if (sg.bassSteps.length !== L) bad.push(`${name}: bass is ${sg.bassSteps.length} steps, lead ${L}`);
    if (sg.arpSteps && sg.arpSteps.length !== L) bad.push(`${name}: arp is ${sg.arpSteps.length} steps, lead ${L}`);
    if (sg.drums.length !== bar) bad.push(`${name}: drum pattern ${sg.drums.length} long, bar ${bar}`);
    if (sg.fill && sg.fill.length !== bar) bad.push(`${name}: fill ${sg.fill.length} long`);
    for (const tok of [].concat(sg.leadSteps, sg.bassSteps, sg.arpSteps || [])) if (tok !== '-' && tok !== '.' && !ctx.noteFreq(tok)) bad.push(`${name}: bad note ${tok}`);
  }
  check(`every song is well-formed (${Object.keys(ctx.SONGS).length} songs)`, bad.length === 0, bad.slice(0, 4).join('; '));
  check('a quarter-tone flat note sits half way between two semitones', Math.abs(ctx.noteFreq('Ed5') / Math.sqrt(ctx.noteFreq('E5') * ctx.noteFreq('Eb5')) - 1) < 1e-9);
  // Desert Mirage plays the Puffball Circuit tune: the same rhythm and contour, only the second and
  // sixth step of the scale lowered (maqam hijaz), at the same tempo
  {
    const a = ctx.SONGS.meadow, b = ctx.SONGS.fable2;
    const flat = { A: 'Ab', E: 'Eb' };
    let same = a.bpm === b.bpm && a.leadSteps.length === b.leadSteps.length, notes = 0;
    a.leadSteps.forEach((tok, i) => {
      const t2 = b.leadSteps[i];
      if (tok === '.' || tok === '-') return void (same = same && t2 === tok);
      notes++;
      const m = /^([A-G])(\d)$/.exec(tok);
      same = same && !!m && t2 === (flat[m[1]] || m[1]) + m[2];
    });
    check('Desert Mirage plays the Puffball Circuit tune in maqam hijaz (same rhythm and tempo)', same && notes > 20, `${notes} notes compared`);
  }
}

// ---------------------------------------------------------------------------
// Steering feel: an analog wheel is shaped so that small movements are small corrections.
{
  const g = loadGame(['config', 'util']);
  const curve = (x, e) => g(`U.steerCurve(${x}, ${e})`);
  let mono = true, odd = true, gentle = true;
  for (const e of [0, 0.3, 0.4, 0.6]) {
    for (let x = 0.05; x <= 1.0001; x += 0.05) {
      if (curve(x, e) <= curve(x - 0.05, e)) mono = false;
      if (Math.abs(curve(-x, e) + curve(x, e)) > 1e-9) odd = false;
      if (e > 0 && x < 0.99 && curve(x, e) >= x) gentle = false;
    }
  }
  check('the steering curve rises all the way, the same to the left as to the right', mono && odd);
  check('...is gentler than the wheel everywhere short of full lock', gentle);
  check('...and full lock is still full lock (also past the end of the travel)', [0, 0.4, 0.6].every((e) => curve(1, e) === 1 && curve(-1, e) === -1 && curve(1.7, e) === 1));
  check('a tenth of the wheel steers about 6% at the normal feel, and straight through at Direct', Math.abs(curve(0.1, 0.4) - 0.0604) < 1e-6 && curve(0.1, 0) === 0.1, `${curve(0.1, 0.4)}`);
  const dz = (x) => g(`U.deadzone(${x}, 0.12)`);
  check('a dead zone has no jump at its edge and still reaches full lock', dz(0.1) === 0 && dz(-0.12) === 0 && dz(0.13) > 0 && dz(0.13) < 0.02 && dz(1) === 1 && dz(-1) === -1, `${dz(0.13)}`);
}

// ---------------------------------------------------------------------------
// The big screen loads every script as a classic script into one global scope: two files
// declaring the same top-level const/let/class name would stop the game from loading.
{
  const root = path.join(__dirname, '..');
  for (const page of ['index.html', 'pad.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const srcs = [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map((m) => m[1]);
    const lexical = {}, fns = {};
    for (const src of srcs) {
      const code = fs.readFileSync(path.join(root, src), 'utf8');
      for (const m of code.matchAll(/^(const|let|class|function|var)\s+([A-Za-z_$][\w$]*)/gm)) {
        const bag = m[1] === 'function' || m[1] === 'var' ? fns : lexical;
        (bag[m[2]] = bag[m[2]] || []).push(src);
      }
    }
    const clashes = Object.keys(lexical).filter((n) => lexical[n].length > 1 || fns[n]);
    check(`${page}: scripts declare no clashing globals`, clashes.length === 0, clashes.map((n) => `${n} in ${lexical[n].concat(fns[n] || []).join(', ')}`).join('; '));
  }
}

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
