'use strict';
// Course: Big Blue Dive. One run from a sunny beach to the bottom of the sea and back up, in four
// sections, each with its own look, song and obstacles (sections; see js/tracks.js):
//   1 Sunny Beach   palms, beach huts and sandcastles. Crabs scuttle sideways across the road,
//                   loose sand holds you back and the dark wet sand by the waterline is hard and
//                   fast; beach balls bounce across the volleyball court. A long pier ends in a big
//                   jump out over the sea. Hidden route: Sandcastle Keep (a key opens its gate).
//   2 Ocean Surface a buoy-lined lane on the open sea. The swell lifts and drops you, rolling waves
//                   come through (hop off a crest for a trick boost), buoys and sea rocks stand in
//                   the lane, dolphins leap over it and two whirlpools pull you in. Hidden route:
//                   Smugglers' Cave, behind a sea stack. A giant wave throws you into the dive.
//   3 Coral Reef    under water: everything floats (hops hang in the water, falls are slow).
//                   Fish schools sweep across the road, jellyfish bob up and down and sting,
//                   bubble columns lift you, and the first loop runs through a hollow coral arch.
//                   Hidden route: the Bubble Shelf, a ledge over a crack that only the bubbles
//                   rising from it can carry you up to (a key waits up there).
//   4 Deep Sea      a glass tunnel among sharks, mantas and a whale, then the dark seabed lit by
//                   glowing creatures and your headlights: narrow trench roads (fall in and you
//                   are set back), an anglerfish whose lure lights a false road over the edge,
//                   octopus tentacles that wobble before they swipe, steam vents, a sunken pirate
//                   ship with cannons firing slow cannonballs, electric eels pulsing along the
//                   floor and a giant double loop through a whale's ribcage. Then the Leviathan
//                   wakes and chases you, and a fast current carries you up and out of the sea to
//                   the finish. Hidden route: Kelp Crevice (a key opens its gate).
// The road is written with named segments (at.*), as in fablefair.js. Loops: see js/loop.js (the
// two arcs LoopKit.segments gives are the road under a loop, never driven and never drawn).
// Sea level is y = 0 (the ocean lane floats on it); below water.level a kart is under water.
(() => {
  const road = [];
  const at = {};
  let style = 'beach', look = 'dune', deck = false;
  const add = (name, seg) => {
    at[name] = road.length;
    road.push(Object.assign({ style }, look ? { look } : {}, deck ? { deck: true } : {}, seg));
  };
  // a loop: its two arcs go into the walk (name, then name + 'B'), the spec into loops
  const loops = [];
  const addLoop = (name, spec) => {
    const [a, b] = LoopKit.segments(spec);
    add(name, a);
    add(name + 'B', b);
    loops.push(Object.assign({ seg: at[name] }, spec));
  };

  // ---------------------------------------------------------------- 1: Sunny Beach
  // (the sea lies to the left of the road all along the beach)
  add('start', { s: 100 });
  add('shore', { r: 55, rad: 75, bank: 6 });
  add('huts', { s: 70 }); // beach huts and sandcastles; wet sand by the water, soft sand inland
  add('crabCove', { l: 75, rad: 55, bank: 8 });
  add('crabRun', { s: 55 });
  add('castleArc', { r: 140, rad: 50 }); // round the dunes: Sandcastle Keep cuts through them (flat: see fablefair.js)
  add('court', { s: 60 }); // the beach volleyball court
  add('duneL', { l: 70, rad: 60, y: 5, bank: 8 });
  add('duneTop', { s: 36, y: 6 });
  add('walkBend', { r: 55, rad: 60, y: 7 });
  style = 'pier';
  look = 'pierrail';
  deck = true;
  add('pier', { s: 110, hw: 8, sh: 1 });
  add('pierEnd', { s: 24 }); // the jump
  // off the end of the pier and down onto the sea
  style = 'sea';
  look = 'buoyline';
  add('jumpDrop', { s: 36, y: 0, hw: 9.5 });

  // ---------------------------------------------------------------- 2: Ocean Surface
  add('splash', { s: 50 });
  add('swellBend', { l: 60, rad: 90 });
  add('waveRun', { s: 100 }); // rolling waves
  add('caveArc', { r: 120, rad: 60 }); // sea stacks; Smugglers' Cave cuts across
  add('dolphinRun', { s: 80 });
  add('whirlBend', { l: 80, rad: 70 });
  add('whirlRun', { s: 60 });
  add('bigWaves', { r: 45, rad: 100 });
  add('diveRun', { s: 64 }); // the giant wave at its end throws you into the dive
  // ---------------------------------------------------------------- 3: Coral Reef
  style = 'reef';
  look = 'coral';
  deck = false;
  add('dive', { s: 75, y: -24 });
  add('reefLanding', { s: 45, y: -26 });
  add('reefBendA', { r: 70, rad: 60, bank: 8 });
  add('jellyRun', { s: 75, y: -25 });
  add('shelfArc', { l: 150, rad: 55, y: -26 }); // the Bubble Shelf cuts across (flat)
  add('anemone', { s: 50 });
  add('loopIn', { s: 40, hw: 6.5, sh: 1 });
  addLoop('loop1', { r: 11, k: 2.6, w: 15, turns: 1, side: 1, hw: 6.5 });
  add('loopOut', { s: 50, hw: 9, sh: 3 });
  add('reefBendB', { r: 80, rad: 60, bank: 8 });
  add('reefRun', { s: 70, y: -28 });
  // ---------------------------------------------------------------- 4: Deep Sea
  style = 'abyss';
  look = 'rockwall';
  add('dropOff', { s: 50, y: -34 });
  add('glassTube', { s: 100, y: -46, style: 'glass', look: 'glass' });
  add('tubeBend', { l: 50, rad: 70, y: -48 });
  // the trenches: narrow, rugged, a drop on one side
  add('trenchA', { s: 60, y: -50, hw: 6, sh: 1, wallR: false });
  add('anglerBend', { r: 80, rad: 50, y: -52, wallR: true, wallL: false }); // the lure waits off the outside
  add('trenchB', { s: 60, wallL: true, wallR: false }); // octopus
  add('ventBend', { l: 70, rad: 60, hw: 8, sh: 2, wallL: true, wallR: true }); // steam vents
  add('wreckRun', { s: 90, hw: 8 }); // through the sunken pirate ship
  add('crevArc', { r: 140, rad: 50 }); // Kelp Crevice cuts across
  add('eelRun', { s: 84 }); // electric eels
  add('ribIn', { s: 40, hw: 6.5, sh: 1 });
  addLoop('loop2', { r: 14, k: 3, w: 16, turns: 2, side: -1, hw: 6.5 });
  add('chaseRun', { s: 90, y: -55, hw: 9, sh: 3 }); // the Leviathan wakes
  add('chaseBend', { l: 55, rad: 80 });
  add('chaseRun2', { s: 60 });
  style = 'current';
  add('climb', { s: 170, y: -1 }); // up the current and out of the sea
  style = 'beach';
  look = 'dune';
  add('breach', { s: 40, y: 2 });
  style = 'pier';
  look = 'pierrail';
  deck = true;
  add('finishRun', { s: 70 });

  // under water below level (gravity and sinking scaled); the sea's surface is drawn at surface
  const water = { level: -2, gravity: 0.5, sink: 7, surface: -0.95 };
  // waves: rolling crests (hop off one near its top for a trick boost) and the slow swell
  const crests = (seg, t, t1, o = {}) => Object.assign({ kind: 'wave', seg, t, t1, d: 0, w: 40, h: 1.5, crest: 10, every: 30, c: 7 }, o);
  const swell = (seg, t, t1, o = {}) => Object.assign({ kind: 'swell', seg, t, t1, d: 0, w: 40, h: 0.7, wl: 34, c: -5 }, o);

  TRACK_DEFS.push({
    id: 'bluedive',
    name: 'Big Blue Dive',
    blurb: 'From a sunny beach out over the waves, down through a coral reef to the deep, dark sea, and back up again with something big on your tail.',
    music: 'dive1',
    staff: { 150: 129.5, 200: 110.2 },
    difficulty: 4,
    theme: 'beach',
    p2p: true,
    startAt: 46,
    runout: 60,
    y: 3,
    hw: 9.5, sh: 3, wallL: true, wallR: true,
    style: 'beach',
    water,
    sections: [
      { name: 'Sunny Beach', music: 'dive1', theme: 'beach' },
      { name: 'Ocean Surface', music: 'dive2', theme: 'ocean', seg: at.jumpDrop, t: 0.25 },
      { name: 'Coral Reef', music: 'dive3', theme: 'reef', seg: at.dive, t: 0.3 },
      { name: 'Deep Sea', music: 'dive4', theme: 'abyss', seg: at.dropOff, t: 0 },
    ],
    // the look follows the water, not the sections: it turns blue as you go under (just before the
    // reef's title card) and sunny again as you break the surface for the finish
    looks: [
      { theme: 'beach' },
      { theme: 'ocean', seg: at.jumpDrop, t: 0.25 },
      { theme: 'reef', seg: at.dive, t: 0.1 },
      { theme: 'twilight', seg: at.dropOff, t: 0 }, // the glass tunnel: still light enough to watch the whale
      { theme: 'abyss', seg: at.tubeBend, t: 0.5 },
      { theme: 'reef', seg: at.climb, t: 0.5 },
      { theme: 'beach', seg: at.climb, t: 0.86 },
    ],
    // the chase gets a song of its own (main.js switches to it as the Leviathan wakes)
    chaseMusic: 'dive5',
    themeFog: true, // the looks' fogNear / fogFar apply: thick blue water, the black deep
    segments: road,
    names: at, // segment indices by name (the tests drive to named places)
    loops,
    branches: [
      { id: 'keep', name: 'Sandcastle Keep', seg: at.castleArc, phi: 50, gate: 'auto', style: 'beach', hw: 5.5, sh: 1.5 },
      { id: 'cave', name: "Smugglers' Cave", seg: at.caveArc, phi: 15, style: 'sea', hw: 5.5, sh: 1, botTake: 0.15 },
      // the Bubble Shelf: across the crack (a gap), up onto a ledge 8 units over the reef and down again
      { id: 'shelf', name: 'Bubble Shelf', seg: at.shelfArc, phi: 70, style: 'reef', hw: 5, sh: 1, botTake: 0.3, rise: [[0, 0], [0.18, 0], [0.4, 7.5], [0.62, 7.5], [0.9, 0], [1, 0]] },
      { id: 'crevice', name: 'Kelp Crevice', seg: at.crevArc, phi: 40, gate: 'auto', style: 'abyss', hw: 5, sh: 1 },
    ],
    zones: [
      // ---- 1: the wet sand by the waterline is hard and fast (a trail of small boosts on the sea
      // side), the loose sand inland holds you back
      ...[[at.start, 0.62], [at.shore, 0.3], [at.shore, 0.75], [at.huts, 0.25], [at.huts, 0.6], [at.crabCove, 0.4], [at.crabRun, 0.2], [at.crabRun, 0.6]].map(([seg, t]) => ({ kind: 'boost', look: 'wetsand', power: 0.35, seg, t, len: 6, d: -6.6, w: 3.6 })),
      { kind: 'softsand', seg: at.huts, t: 0.05, t1: 0.95, d: 6, w: 7 },
      { kind: 'softsand', seg: at.crabRun, t: 0.1, t1: 0.9, d: 6, w: 7 },
      { kind: 'softsand', seg: at.court, t: 0.05, t1: 0.35, d: 0, w: 9 },
      { kind: 'softsand', seg: at.duneL, t: 0.2, t1: 0.8, d: -6, w: 7 },
      { kind: 'hump', seg: at.duneTop, t: 0.45, len: 9, d: 0, w: 30, h: 1.1 },
      { kind: 'boost', seg: at.walkBend, t: 0.8, len: 6, d: 0, w: 6 },
      { kind: 'boost', seg: at.pier, t: 0.5, len: 6, d: 0, w: 6 },
      // the jump off the end of the pier
      { kind: 'boost', seg: at.pierEnd, t: 0, len: 7, d: 0, w: 16 },
      { kind: 'ramp', seg: at.pierEnd, t: 0.4, len: 13, d: 0, w: 16, h: 2.6 },
      // ---- 2: the swell everywhere, rolling waves on the long runs, a boost on the landing
      swell(at.jumpDrop, 0.6, 1),
      swell(at.splash, 0, 1),
      swell(at.swellBend, 0, 1),
      crests(at.waveRun, 0.05, 0.95),
      swell(at.caveArc, 0, 1),
      swell(at.dolphinRun, 0, 1, { h: 0.9 }),
      swell(at.whirlBend, 0, 1),
      swell(at.whirlRun, 0, 1),
      crests(at.bigWaves, 0.1, 1, { h: 1.9, crest: 12, every: 34, c: 8 }),
      crests(at.diveRun, 0, 0.45, { h: 1.9, crest: 12, every: 34, c: 8 }),
      { kind: 'boost', seg: at.splash, t: 0.5, len: 6, d: 0, w: 6 },
      { kind: 'boost', seg: at.caveArc, t: 0.55, len: 6, d: 4, w: 4.5 },
      { kind: 'boost', seg: at.whirlRun, t: 0.85, len: 6, d: 0, w: 5 },
      { kind: 'swell', path: 'cave', u: 0, u1: 1, d: 0, w: 20, h: 0.5, wl: 26, c: -4 },
      // the giant wave: pads up its face and a lip that throws you off, down into the sea
      { kind: 'boost', seg: at.diveRun, t: 0.55, len: 7, d: 0, w: 18 },
      { kind: 'ramp', seg: at.diveRun, t: 0.75, len: 16, d: 0, w: 20, h: 3, look: 'wave' },
      // ---- 3: bubble columns (a lift to the coins and a ring), the Bubble Shelf's crack
      { kind: 'boost', seg: at.reefLanding, t: 0.5, len: 6, d: 0, w: 6 },
      { kind: 'bubbles', seg: at.anemone, t: 0.35, len: 7, d: 0, w: 7, h: 7, lift: 10 },
      { kind: 'boost', seg: at.loopIn, t: 0.4, len: 7, d: 0, w: 10 },
      { kind: 'bubbles', seg: at.reefRun, t: 0.45, len: 7, d: -3, w: 7, h: 7, lift: 10 },
      { kind: 'bubbles', path: 'shelf', u: 0.15, u1: 0.36, d: 0, w: 14, h: 3.2, lift: 10 },
      { kind: 'gap', path: 'shelf', u: 0.26, u1: 0.38, d: 0, w: 40, back: true },
      { kind: 'boost', path: 'shelf', u: 0.44, len: 6, d: 0, w: 5 },
      // ---- 4: rugged trench floors, pads, the climb's current and the breach out of the sea
      { kind: 'boost', seg: at.dropOff, t: 0.3, len: 7, d: 0, w: 6 },
      { kind: 'boost', seg: at.glassTube, t: 0.75, len: 7, d: 0, w: 6 },
      ...[[at.trenchA, 0.3], [at.trenchA, 0.7], [at.trenchB, 0.6]].map(([seg, t]) => ({ kind: 'hump', seg, t, len: 6, d: 0, w: 30, h: 0.45 })),
      { kind: 'boost', seg: at.ribIn, t: 0.3, len: 7, d: 0, w: 10 },
      { kind: 'boost', seg: at.chaseRun, t: 0.4, len: 6, d: -3, w: 5 },
      { kind: 'boost', seg: at.chaseBend, t: 0.6, len: 6, d: 3, w: 5 },
      { kind: 'boost', seg: at.chaseRun2, t: 0.5, len: 6, d: 0, w: 6 },
      { kind: 'current', seg: at.climb, t: 0, t1: 1, d: 0, w: 30, flow: 9 },
      { kind: 'boost', seg: at.climb, t: 0.35, len: 7, d: 0, w: 8 },
      { kind: 'ramp', seg: at.breach, t: 0.05, len: 12, d: 0, w: 22, h: 2.2, look: 'wave' },
      { kind: 'boost', path: 'crevice', u: 0.5, len: 6, d: 0, w: 5 },
    ],
    // rings up the current and one over the reef's second bubble column
    rings: [
      { seg: at.reefRun, t: 0.62, d: -3, h: 7, r: 3.6 },
      { seg: at.climb, t: 0.55, d: 0, h: 2.8, r: 3.8 },
      { seg: at.climb, t: 0.75, d: 0, h: 2.8, r: 3.8 },
    ],
    boxes: [
      { seg: at.start, t: 0.85, d: [-6, -2, 2, 6] },
      { seg: at.huts, t: 0.75, d: [-6, -2, 2, 6] },
      { seg: at.castleArc, t: 0.5, d: [-6, -2, 2, 6] },
      { seg: at.duneTop, t: 0.15, d: [-6, -2, 2, 6] },
      { seg: at.pier, t: 0.3, d: [-5, -1.7, 1.7, 5] },
      { seg: at.splash, t: 0.75, d: [-6, -2, 2, 6] },
      { seg: at.waveRun, t: 0.02, d: [-6, -2, 2, 6] },
      { seg: at.dolphinRun, t: 0.05, d: [-6, -2, 2, 6] },
      { seg: at.whirlRun, t: 0.6, d: [-6, -2, 2, 6] },
      { seg: at.bigWaves, t: 0.05, d: [-6, -2, 2, 6] },
      { seg: at.reefLanding, t: 0.8, d: [-6, -2, 2, 6] },
      { seg: at.jellyRun, t: 0.1, d: [-6, -2, 2, 6] },
      { seg: at.anemone, t: 0.8, d: [-6, -2, 2, 6] },
      { seg: at.loopOut, t: 0.7, d: [-6, -2, 2, 6] },
      { seg: at.reefRun, t: 0.2, d: [-6, -2, 2, 6] },
      { seg: at.dropOff, t: 0.6, d: [-6, -2, 2, 6] },
      { seg: at.glassTube, t: 0.45, d: [-5, -1.7, 1.7, 5] },
      { seg: at.ventBend, t: 0.05, d: [-5, -1.7, 1.7, 5] },
      { seg: at.crevArc, t: 0.5, d: [-5, -1.7, 1.7, 5] },
      { seg: at.chaseRun, t: 0.2, d: [-6, -2, 2, 6] },
      { path: 'keep', u: 0.5, d: [-2, 2] },
      { path: 'cave', u: 0.5, d: [-2, 2] },
    ],
    coins: [
      { seg: at.start, t: 0.3, d: 3, n: 6, gap: 3 },
      { seg: at.huts, t: 0.2, d: -6.6, n: 6, gap: 4 }, // along the wet sand
      { seg: at.court, t: 0.5, d: 0, n: 6, gap: 3 },
      { seg: at.duneTop, t: 0.35, d: 0, n: 5, gap: 2.5, h: 1.2 }, // caught over the hump
      { seg: at.pier, t: 0.6, d: 0, n: 10, gap: 3.5 },
      { seg: at.waveRun, t: 0.2, d: 3, n: 8, gap: 4 },
      { seg: at.dolphinRun, t: 0.25, d: 0, n: 8, gap: 4 },
      { seg: at.whirlBend, t: 0.2, d: 4, n: 6, gap: 3.5 },
      { seg: at.reefBendA, t: 0.2, d: -3, n: 6, gap: 3.5 },
      { seg: at.anemone, t: 0.4, d: 0, n: 5, gap: 2.5, h: 6 }, // up the bubble column
      { seg: at.loopOut, t: 0.2, d: 0, n: 6, gap: 3 },
      { seg: at.tubeBend, t: 0.2, d: 2, n: 7, gap: 3.5 },
      { seg: at.wreckRun, t: 0.2, d: 0, n: 10, gap: 4 },
      { seg: at.chaseBend, t: 0.2, d: -2, n: 7, gap: 4 },
      { seg: at.climb, t: 0.1, d: 0, n: 10, gap: 5 },
      { path: 'keep', u: 0.65, d: 0, n: 8, gap: 2.5 },
      { path: 'cave', u: 0.2, d: 0, n: 8, gap: 3 },
      { path: 'shelf', u: 0.45, d: 0, n: 8, gap: 3 },
      { path: 'crevice', u: 0.3, d: 0, n: 8, gap: 3 },
    ],
    // a key on the wet sand among the crabs (for Sandcastle Keep), and one up on the Bubble Shelf
    // (carry it down to Kelp Crevice)
    keys: [
      { seg: at.crabCove, t: 0.7, d: -6.4, h: 1.3 },
      { path: 'shelf', u: 0.58, d: 0, h: 1.3 },
    ],
    hazards: [
      // ---- 1: crabs scuttle sideways across the road, beach balls bounce to and fro
      { kind: 'walker', look: 'crab', seg: at.huts, t: 0.45, d: -2, range: 5, speed: 3 },
      { kind: 'walker', look: 'crab', seg: at.crabCove, t: 0.3, d: 1, range: 5.5, speed: 3.4 },
      { kind: 'walker', look: 'crab', seg: at.crabCove, t: 0.85, d: -3, range: 4.5, speed: 3 },
      { kind: 'walker', look: 'crab', seg: at.crabRun, t: 0.25, d: 2, range: 6, speed: 3.6 },
      { kind: 'walker', look: 'crab', seg: at.crabRun, t: 0.55, d: -3, range: 5, speed: 3.2 },
      { kind: 'walker', look: 'crab', seg: at.crabRun, t: 0.85, d: 1, range: 6, speed: 3.8 },
      { kind: 'roller', look: 'beachball', seg: at.court, t: 0.45, d: 0, range: 8.5, period: 3.6, r: 1.5, phase: 0 },
      { kind: 'roller', look: 'beachball', seg: at.court, t: 0.8, d: 0, range: 8.5, period: 3.6, r: 1.5, phase: 0.5 },
      { kind: 'roller', look: 'beachball', seg: at.duneL, t: 0.45, d: 0, range: 8, period: 4, r: 1.5, phase: 0.25 },
      // ---- 2: buoys and sea rocks in the lane, dolphins leaping over it, two whirlpools
      { kind: 'bumper', look: 'buoy', seg: at.swellBend, t: 0.35, d: -3.5, r: 1.3 },
      { kind: 'bumper', look: 'buoy', seg: at.swellBend, t: 0.7, d: 4, r: 1.3 },
      { kind: 'bumper', look: 'buoy', seg: at.caveArc, t: 0.25, d: -4.5, r: 1.3 },
      { kind: 'pole', look: 'searock', seg: at.caveArc, t: 0.45, d: 2.5, r: 1.8 },
      { kind: 'pole', look: 'searock', seg: at.caveArc, t: 0.8, d: -3.5, r: 1.8 },
      { kind: 'podoboo', look: 'dolphin', seg: at.dolphinRun, t: 0.3, d: 0, height: 8, period: 3.4, phase: 0 },
      { kind: 'podoboo', look: 'dolphin', seg: at.dolphinRun, t: 0.6, d: 0, height: 9, period: 3.4, phase: 0.33 },
      { kind: 'podoboo', look: 'dolphin', seg: at.dolphinRun, t: 0.9, d: 0, height: 8, period: 3.4, phase: 0.66 },
      { kind: 'pole', look: 'searock', seg: at.dolphinRun, t: 0.45, d: 5, r: 1.6 },
      { kind: 'whirlpool', seg: at.whirlBend, t: 0.45, d: -3, r: 7.5 },
      { kind: 'whirlpool', seg: at.whirlRun, t: 0.4, d: 3.5, r: 7 },
      { kind: 'bumper', look: 'buoy', seg: at.whirlRun, t: 0.75, d: -4, r: 1.3 },
      { kind: 'bumper', look: 'buoy', seg: at.bigWaves, t: 0.5, d: 3, r: 1.3 },
      // ---- 3: fish schools sweep across (they hide what is behind them), jellyfish bob and sting
      { kind: 'school', seg: at.reefLanding, t: 0.3, d: 0, period: 5, phase: 0 },
      { kind: 'school', seg: at.reefBendA, t: 0.6, d: 0, period: 5.5, phase: 0.4 },
      { kind: 'school', seg: at.jellyRun, t: 0.55, d: 0, period: 6, phase: 0.2 },
      { kind: 'school', seg: at.reefBendB, t: 0.5, d: 0, period: 5, phase: 0.7 },
      { kind: 'jelly', seg: at.reefBendA, t: 0.35, d: 3, period: 3.6, phase: 0 },
      { kind: 'jelly', seg: at.jellyRun, t: 0.25, d: -4, period: 3.6, phase: 0.2 },
      { kind: 'jelly', seg: at.jellyRun, t: 0.45, d: 2, period: 3.6, phase: 0.55 },
      { kind: 'jelly', seg: at.jellyRun, t: 0.65, d: -1, period: 3.6, phase: 0.85 },
      { kind: 'jelly', seg: at.jellyRun, t: 0.85, d: 4, period: 3.6, phase: 0.35 },
      { kind: 'jelly', seg: at.shelfArc, t: 0.5, d: -4, period: 4, phase: 0.1 },
      { kind: 'jelly', seg: at.shelfArc, t: 0.7, d: 3, period: 4, phase: 0.6 },
      { kind: 'jelly', seg: at.reefRun, t: 0.8, d: 3, period: 3.6, phase: 0.4 },
      // ---- 4: tentacles, steam vents, the wreck's cannons, eels and the Leviathan
      { kind: 'tentacle', seg: at.trenchB, t: 0.3, d: -7.5, period: 5, phase: 0 },
      { kind: 'tentacle', seg: at.ventBend, t: 0.85, d: 9.5, period: 5, phase: 0.5 },
      { kind: 'geyser', look: 'vent', seg: at.ventBend, t: 0.2, d: -3, period: 3.6, phase: 0, height: 6, r: 2 },
      { kind: 'geyser', look: 'vent', seg: at.ventBend, t: 0.45, d: 3.5, period: 3.6, phase: 0.33, height: 6, r: 2 },
      { kind: 'geyser', look: 'vent', seg: at.ventBend, t: 0.68, d: -1, period: 3.6, phase: 0.66, height: 6, r: 2 },
      { kind: 'cannon', seg: at.wreckRun, t: 0.25, d: -10.5, period: 4.2, phase: 0 },
      { kind: 'cannon', seg: at.wreckRun, t: 0.45, d: 10.5, period: 4.2, phase: 0.35 },
      { kind: 'cannon', seg: at.wreckRun, t: 0.65, d: -10.5, period: 4.2, phase: 0.7 },
      { kind: 'cannon', seg: at.wreckRun, t: 0.85, d: 10.5, period: 4.2, phase: 0.15 },
      { kind: 'eel', seg: at.eelRun, t: 0.2, d: -4, len: 24, w: 8, period: 3.2, phase: 0 },
      { kind: 'eel', seg: at.eelRun, t: 0.5, d: 4, len: 24, w: 8, period: 3.2, phase: 0.5 },
      { kind: 'eel', seg: at.eelRun, t: 0.8, d: -4, len: 24, w: 8, period: 3.2, phase: 0 },
      { kind: 'serpent', seg: at.chaseRun, t: 0.35, seg1: at.climb, t1: 0.15, lead: 28, speed: 0.8 },
    ],
    landmarks: [
      { kind: 'gantry', seg: at.start, t: 0 },
      { kind: 'banner', seg: at.start, t: 0.5, d: 0, text: 'BIG BLUE DIVE', color: '#1f8fd0' },
      // 1: Sunny Beach
      { kind: 'beachhuts', seg: at.huts, t: 0, seg1: at.huts, t1: 1, d: 19 },
      { kind: 'sandcastle', seg: at.huts, t: 0.55, d: 30, s: 1 },
      { kind: 'lifeguard', seg: at.shore, t: 0.5, d: -20 },
      { kind: 'sandcastle', seg: at.crabRun, t: 0.5, d: 24, s: 0.8 },
      { kind: 'sandkeep', path: 'keep', u: 0.5 },
      { kind: 'volleynet', seg: at.court, t: 0.5, d: 20 },
      { kind: 'parasols', seg: at.court, t: 0, seg1: at.duneTop, t1: 1, every: 30, off: [14, 24], seed: 3 },
      { kind: 'lighthouse', seg: at.walkBend, t: 0.5, d: -60, far: true },
      { kind: 'pier', seg: at.pier, t: 0, seg1: at.pierEnd, t1: 1 },
      { kind: 'piergate', seg: at.pier, t: 0.05, text: 'BIG BLUE PIER', sub: 'HOLD ON TO YOUR TOWEL' },
      { kind: 'seagulls', seg: at.start, t: 0, seg1: at.pierEnd, t1: 1, n: 14, seed: 2 },
      // 2: Ocean Surface
      { kind: 'seacave', path: 'cave', u: 0.5 },
      { kind: 'seastack', seg: at.swellBend, t: 0.5, d: -45, s: 0.8 },
      { kind: 'seastack', seg: at.dolphinRun, t: 0.6, d: 40, s: 1.2 },
      { kind: 'sailboat', seg: at.waveRun, t: 0.5, d: -70, far: true },
      { kind: 'sailboat', seg: at.whirlRun, t: 0.5, d: 80, far: true },
      { kind: 'island', seg: at.bigWaves, t: 0.5, d: -120, far: true },
      { kind: 'bigwave', seg: at.diveRun, t: 0.75 },
      // 3: Coral Reef
      { kind: 'reefgate', seg: at.reefLanding, t: 0.1 },
      { kind: 'sunbeams', seg: at.dive, t: 0.5, seg1: at.reefRun, t1: 1, every: 28, seed: 5 },
      { kind: 'reef', seg: at.reefLanding, t: 0, seg1: at.reefRun, t1: 1, every: 9, off: [4, 30], seed: 7 },
      { kind: 'bubblecrack', path: 'shelf', u: 0.3 },
      { kind: 'coralarch', loop: 0 },
      { kind: 'anemone', seg: at.anemone, t: 0.5, d: -18 },
      { kind: 'turtle', seg: at.jellyRun, t: 0.5, d: 26, h: 12 },
      // 4: Deep Sea
      { kind: 'tunnel', look: 'glass', seg: at.glassTube, t: 0.02, seg1: at.glassTube, t1: 0.98 },
      { kind: 'whale', seg: at.glassTube, t: 0.5, d: -55, h: 14 },
      { kind: 'sharks', seg: at.glassTube, t: 0, seg1: at.tubeBend, t1: 0.5, n: 5, seed: 4 },
      { kind: 'mantas', seg: at.dropOff, t: 0.5, seg1: at.glassTube, t1: 1, n: 3, seed: 9 },
      { kind: 'glowlife', seg: at.tubeBend, t: 0, seg1: at.chaseRun2, t1: 1, every: 12, off: [5, 34], seed: 13 },
      { kind: 'angler', seg: at.anglerBend, t: 0.15, d: -36 },
      { kind: 'octopus', seg: at.trenchB, t: 0.3, d: -24 },
      { kind: 'wreck', seg: at.wreckRun, t: 0.06, seg1: at.wreckRun, t1: 0.94 },
      { kind: 'treasure', path: 'crevice', u: 0.5 },
      { kind: 'ribcage', loop: 1 },
      { kind: 'abysslights', seg: at.chaseRun, t: 0, seg1: at.climb, t1: 0.2 },
      { kind: 'surfacelight', seg: at.climb, t: 0.4, seg1: at.breach, t1: 1 },
      { kind: 'finishisle', seg: at.breach, t: 0.5, seg1: at.finishRun, t1: 1 },
      { kind: 'grandstand', seg: at.finishRun, t: 0.45, d: 1, len: 24 },
      { kind: 'lighthouse', seg: at.finishRun, t: 1, ds: 60, d: 0 },
    ],
  });
})();
