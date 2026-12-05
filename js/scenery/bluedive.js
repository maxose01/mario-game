'use strict';
// 3D looks for Big Blue Dive (browser only; see js/courses/bluedive.js): the road surfaces, wall
// looks, lamp posts and decor of its four looks, which World3D finds in the ROAD_TEXTURES,
// ROAD_EMISSIVE, WALL_LOOKS, THEME_WALLS, CURB_STYLES, FLUSH_STYLES, SHOULDER_COL, LAMPS and
// DECOR_PIECES registries, and the distant backdrops (SKY_BACKDROPS).
//   beach:  packed sand with tyre ruts and shells, a wooden pier, sand dunes, tiki torches, palms.
//   ocean:  the lane over the waves (drawn by world3d's sea shader) between lines of floats, channel
//           buoys, sea rocks; atolls on the horizon.
//   reef:   rippled sand under shifting light, coral walls, glowing coral posts, coral of every kind.
//   abyss:  dark rock lit by the karts' lamps, rugged walls, lure lamps, glowing tube worms and fungi.
// The landmarks live in bluedive-beach.js and bluedive-deep.js, the hazard models in
// bluedive-hazards.js. Everything is lumpy clay (GK) or painted on a canvas: no files.

// Helpers shared by the Big Blue Dive scenery files.
const DiveKit = {
  Y: new THREE.Vector3(0, 1, 0),
  _q: new THREE.Quaternion(),
  _v: new THREE.Vector3(),
  // a tapering cylinder from point a to point b (radius r0 at a, r1 at b)
  tube(a, b, r0, r1, col, o = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
    const g = GK.cyl(r1, r0, L, col, Object.assign({ segs: 6, hsegs: 1 }, o));
    g.applyQuaternion(this._q.setFromUnitVectors(this.Y, this._v.set(dx / L, dy / L, dz / L)));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return g;
  },
  // a palm: a curving ringed trunk, drooping fronds and coconuts (h tall, leaning toward dir)
  palm(P, x, y, z, h, dir, seed, rnd) {
    const lean = 0.18 + rnd() * 0.25, n = 6;
    let prev = [x, y, z];
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const pt = [x + Math.cos(dir) * lean * h * t * t, y + h * t, z + Math.sin(dir) * lean * h * t * t];
      P.push(this.tube(prev, pt, 0.36 - 0.1 * ((k - 1) / n), 0.36 - 0.1 * t, k % 2 ? '#a8794e' : '#8f6440', { seed: seed + k, lump: 0.03 }));
      prev = pt;
    }
    const [tx, ty, tz] = prev;
    const greens = ['#3f9a4c', '#4fae55', '#358a44'];
    const fronds = 7;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * TAU + rnd() * 0.4, len = 2.4 + rnd() * 1.0;
      const c = greens[f % 3];
      // an inner half rising a little, an outer half drooping
      P.push(GK.at(GK.blob(len * 0.55, 0.1, 0.5, c, { seed: seed + 20 + f, lump: 0.04, ws: 8, hs: 4 }), tx + Math.cos(a) * len * 0.5, ty + 0.25, tz + Math.sin(a) * len * 0.5, 0, -a, 0.18));
      P.push(GK.at(GK.blob(len * 0.5, 0.09, 0.42, c, { seed: seed + 40 + f, lump: 0.04, ws: 8, hs: 4 }), tx + Math.cos(a) * len * 1.35, ty - 0.25, tz + Math.sin(a) * len * 1.35, 0, -a, -0.55));
    }
    for (let c = 0; c < 3; c++) {
      const a = (c / 3) * TAU + 0.4;
      P.push(GK.at(GK.blob(0.32, 0.34, 0.32, '#6b4a2a', { seed: seed + 60 + c, lump: 0.02, ws: 6, hs: 5 }), tx + Math.cos(a) * 0.4, ty - 0.35, tz + Math.sin(a) * 0.4));
    }
  },
  // a fish swimming along +x (body, tail, fin, eye), len long
  fish(P, x, y, z, len, col, belly, seed, ry = 0) {
    const g = [];
    g.push(GK.blob(len * 0.5, len * 0.24, len * 0.16, col, { seed, lump: 0.02, ws: 8, hs: 6 }));
    g.push(GK.at(GK.blob(len * 0.32, len * 0.12, len * 0.12, belly, { seed: seed + 1, lump: 0, ws: 6, hs: 4 }), len * 0.05, -len * 0.1, 0));
    g.push(GK.at(GK.cone(len * 0.22, len * 0.3, col, { segs: 4, seed: seed + 2, lump: 0 }), -len * 0.58, 0, 0, 0, 0, Math.PI / 2, [1, 1, 0.3]));
    g.push(GK.at(GK.cone(len * 0.12, len * 0.22, col, { segs: 4, seed: seed + 3, lump: 0 }), 0, len * 0.26, 0, 0, 0, -0.5, [1, 1, 0.3]));
    for (const s of [-1, 1]) g.push(GK.at(GK.blob(len * 0.05, len * 0.05, len * 0.03, '#1b1726', { seed: seed + 4, lump: 0, ws: 5, hs: 4 }), len * 0.32, len * 0.05, s * len * 0.14));
    for (const q of g) P.push(GK.at(q, x, y, z, 0, ry, 0));
  },
  // a material that glows in its vertex colours (unlit, fogged), one per world
  glowMat(world) {
    return world.glowMat;
  },
  // see-through glass (the tunnel, bubbles)
  glassMat(world, o = {}) {
    const key = 'dive-glass' + (o.opacity || '');
    if (!world.matCache[key]) world.matCache[key] = world.keep(new THREE.MeshStandardMaterial({ color: o.color || '#bfefff', roughness: 0.08, metalness: 0.1, transparent: true, opacity: o.opacity || 0.2, depthWrite: false, side: THREE.DoubleSide, emissive: o.emissive || '#1a4a6a', emissiveIntensity: 0.4 }));
    return world.matCache[key];
  },
  // where a landmark spec sits: {path, s, pt} on its road
  spot(world, lm) {
    const w = world.track.where(lm);
    return { path: w.path, s: w.s, pt: w.path.point(w.s, lm.d || 0) };
  },
  // s ranges of {seg, t, seg1, t1}
  range(world, lm) {
    const T = world.track;
    const s0 = T.segS(lm.seg, lm.t || 0) + (lm.ds || 0);
    const s1 = lm.seg1 !== undefined ? T.segS(lm.seg1, lm.t1 || 0) : s0 + (lm.len || 60);
    return [s0, s1];
  },
};

(() => {
  const at = GK.at.bind(GK);
  const K = DiveKit;

  // ------------------------------------------------------------------------ road surfaces
  Object.assign(ROAD_TEXTURES, {
    // the beach: packed sand, two firmer tyre ruts, ripples and shells
    beach(g, rnd, smear) {
      g.fillStyle = '#ecd6a4';
      g.fillRect(0, 0, 128, 256);
      smear(g, 128, 256, 40, 0.05);
      g.lineWidth = 1.4;
      for (let k = 0; k < 40; k++) {
        const y = rnd() * 256, x = 8 + rnd() * 90, w = 16 + rnd() * 30;
        g.strokeStyle = rnd() < 0.5 ? 'rgba(170,125,70,0.22)' : 'rgba(255,250,232,0.45)';
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + w * 0.3, y - 3, x + w * 0.7, y + 3, x + w, y);
        g.stroke();
      }
      for (const cx of [36, 92]) {
        g.fillStyle = 'rgba(150,108,60,0.14)';
        g.fillRect(cx - 10, 0, 20, 256);
        g.fillStyle = 'rgba(120,85,50,0.16)';
        for (let y = 0; y < 256; y += 8) g.fillRect(cx - 7, y, 14, 2.5);
      }
      const shells = ['#fff6ea', '#ffc6b4', '#f2dcc8', '#c9ae92', '#ffe2a8'];
      for (let k = 0; k < 16; k++) {
        g.fillStyle = shells[Math.floor(rnd() * shells.length)];
        g.beginPath();
        g.ellipse(rnd() * 128, rnd() * 256, 1.5 + rnd() * 2.5, 1.2 + rnd() * 1.8, rnd() * 3, 0, TAU);
        g.fill();
      }
      g.fillStyle = 'rgba(160,118,64,0.3)';
      g.fillRect(0, 0, 5, 256);
      g.fillRect(123, 0, 5, 256);
    },
    // the pier: weathered planks across the road, nail heads, dark gaps
    pier(g, rnd) {
      g.fillStyle = '#4a3020';
      g.fillRect(0, 0, 128, 256);
      const woods = ['#b98352', '#a87447', '#c08c5a', '#9c6a40'];
      for (let y = 0; y < 256; y += 16) {
        g.fillStyle = woods[(y / 16) % woods.length];
        Clay.rrect(g, 1, y + 1.5, 126, 13, 3);
        g.fill();
        g.strokeStyle = 'rgba(90,55,30,0.3)';
        g.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          const yy = y + 4 + k * 3.5 + rnd();
          g.beginPath();
          g.moveTo(4 + rnd() * 10, yy);
          g.lineTo(60 + rnd() * 60, yy + (rnd() - 0.5) * 1.5);
          g.stroke();
        }
        g.fillStyle = 'rgba(255,240,210,0.18)';
        g.fillRect(3, y + 2.5, 122, 2);
        g.fillStyle = '#3a2a20';
        for (const x of [8, 64, 120]) {
          g.fillRect(x - 1, y + 4, 2.2, 2.2);
          g.fillRect(x - 1, y + 10, 2.2, 2.2);
        }
      }
    },
    // the reef floor: pale rippled sand netted with shifting light
    reef(g, rnd, smear) {
      g.fillStyle = '#e3d6ae';
      g.fillRect(0, 0, 128, 256);
      smear(g, 128, 256, 36, 0.05);
      g.lineWidth = 1.6;
      for (let k = 0; k < 34; k++) {
        const y = rnd() * 256, x = rnd() * 100;
        g.strokeStyle = 'rgba(170,140,90,0.22)';
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + 10, y - 4, x + 22, y + 4, x + 34, y);
        g.stroke();
      }
      // the light: a net of soft bright wiggles
      g.strokeStyle = 'rgba(255,255,255,0.42)';
      g.lineWidth = 2.2;
      for (let k = 0; k < 46; k++) {
        const x = rnd() * 128, y = rnd() * 256, a = rnd() * TAU, l = 10 + rnd() * 16;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.6, y + Math.sin(a + 1) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
      // coral pebbles along both edges
      const pebbles = ['#ff9ec4', '#ffc27a', '#c7a4ff', '#fff2e0'];
      for (let y = 0; y < 256; y += 7) {
        for (const x0 of [0, 117]) {
          g.fillStyle = pebbles[Math.floor(rnd() * pebbles.length)];
          g.beginPath();
          g.ellipse(x0 + 3 + rnd() * 6, y + rnd() * 4, 2.5 + rnd() * 1.5, 2 + rnd(), rnd() * 3, 0, TAU);
          g.fill();
        }
      }
    },
    // the glass tunnel's floor: dark glass panels in a steel frame, lit down the middle
    glass(g) {
      g.fillStyle = '#5a6a80';
      g.fillRect(0, 0, 128, 256);
      for (let y = 0; y < 256; y += 32) {
        for (let x = 0; x < 128; x += 32) {
          g.fillStyle = (x + y) % 64 ? '#22344e' : '#1c2c44';
          Clay.rrect(g, x + 2.5, y + 2.5, 27, 27, 3);
          g.fill();
          g.fillStyle = 'rgba(160,230,255,0.16)';
          g.fillRect(x + 5, y + 5, 10, 3);
        }
      }
      g.fillStyle = '#9ff6ff';
      for (let y = 6; y < 256; y += 32) Clay.rrect(g, 61, y, 6, 18, 3), g.fill();
      g.fillStyle = '#e8fbff';
      g.fillRect(0, 0, 3, 256);
      g.fillRect(125, 0, 3, 256);
    },
    // the deep: dark basalt, cracks, and rows of glowing markers along both edges
    abyss(g, rnd, smear) {
      g.fillStyle = '#4a5264';
      g.fillRect(0, 0, 128, 256);
      smear(g, 128, 256, 46, 0.07);
      g.strokeStyle = 'rgba(20,24,36,0.55)';
      g.lineWidth = 1.5;
      for (let k = 0; k < 16; k++) {
        let x = rnd() * 128, y = rnd() * 256;
        g.beginPath();
        g.moveTo(x, y);
        for (let q = 0; q < 4; q++) {
          x += (rnd() - 0.5) * 22;
          y += 6 + rnd() * 12;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      for (let y = 8; y < 256; y += 32) {
        for (const x of [9, 119]) {
          g.fillStyle = 'rgba(127,246,255,0.35)';
          g.beginPath();
          g.arc(x, y, 6, 0, TAU);
          g.fill();
          g.fillStyle = '#c8fbff';
          g.beginPath();
          g.arc(x, y, 3, 0, TAU);
          g.fill();
        }
      }
      g.fillStyle = 'rgba(127,246,255,0.5)';
      for (let y = 0; y < 256; y += 64) g.fillRect(62, y + 10, 4, 22);
    },
    // the current up from the deep: blue rock under the stream, arrows pointing up it
    current(g, rnd, smear) {
      g.fillStyle = '#2a6688';
      g.fillRect(0, 0, 128, 256);
      smear(g, 128, 256, 30, 0.06);
      for (let y = 0; y < 256; y += 64) {
        g.fillStyle = 'rgba(190,245,255,0.5)';
        g.beginPath();
        g.moveTo(24, y + 50);
        g.lineTo(64, y + 22);
        g.lineTo(104, y + 50);
        g.lineTo(104, y + 36);
        g.lineTo(64, y + 8);
        g.lineTo(24, y + 36);
        g.closePath();
        g.fill();
      }
      g.fillStyle = 'rgba(220,250,255,0.6)';
      g.fillRect(2, 0, 4, 256);
      g.fillRect(122, 0, 4, 256);
    },
  });
  Object.assign(ROAD_EMISSIVE, { abyss: 0.22, glass: 0.3, current: 0.12 });
  Object.assign(FLUSH_STYLES, { pier: true, glass: true });
  Object.assign(SHOULDER_COL, { beach: '#f2dca8', pier: '#7a5034', reef: '#e2d2a4', glass: '#3a4a62', abyss: '#343c4c', current: '#2a6a8a' });

  // ------------------------------------------------------------------------ walls
  Object.assign(WALL_LOOKS, {
    // a soft sand dune bank
    dune: { prof: [[-0.2, -0.3], [-0.1, 0.5], [0.6, 1.05], [1.5, 1.2], [2.3, 0.7], [2.7, -0.3]], col: '#efd49a', wob: true, depth: 2.7 },
    // the pier's wooden rail
    pierrail: { prof: [[-0.1, -0.2], [-0.1, 1.05], [0.05, 1.25], [0.3, 1.25], [0.35, -0.2]], col: '#9a6a44', depth: 0.4 },
    // a rope of orange floats at the lane's edge
    buoyline: { prof: [[-0.08, -0.25], [-0.15, 0.3], [0.1, 0.55], [0.35, 0.3], [0.28, -0.25]], col: '#ff8a3d', depth: 0.35 },
    // lumpy coral, pink and orange
    coral: { prof: [[-0.2, -0.4], [-0.3, 0.8], [0.2, 1.6], [0.9, 1.9], [1.6, 1.3], [2.1, 1.8], [2.6, 0.6], [2.8, -0.4]], col: '#ff8fb8', wob: true, depth: 2.8 },
    // rugged dark rock along the trenches
    rockwall: { prof: [[-0.2, -0.6], [-0.2, 1.4], [0.4, 2.4], [1.4, 2.9], [2.4, 2.3], [3.2, -0.6]], col: '#2e3646', wob: true, depth: 3.2 },
    // the steel sill the glass tube stands on
    glass: { prof: [[-0.1, -0.3], [-0.1, 0.6], [0.25, 0.72], [0.6, -0.3]], col: '#56657a', depth: 0.6 },
  });
  Object.assign(THEME_WALLS, { beach: 'dune', ocean: 'buoyline', reef: 'coral', abyss: 'rockwall' });

  // ------------------------------------------------------------------------ lamps
  Object.assign(LAMPS, {
    // a tiki torch: a bamboo pole, a woven cup and a flame
    beach: {
      every: 38, glow: '#ffb35c', y: 4.55, size: 3.2, mode: 2,
      geo: () => {
        const P = [];
        P.push(at(GK.cyl(0.14, 0.18, 4.2, '#c9a464', { segs: 6, seed: 3 }), 0, 2.1, 0));
        for (let k = 1; k < 4; k++) P.push(at(GK.torus(0.17, 0.05, '#a8844a', { seed: 4 + k, ts: 8, rs: 3, lump: 0 }), 0, k * 1.05, 0, Math.PI / 2, 0, 0));
        P.push(at(GK.cyl(0.42, 0.24, 0.55, '#8a5a34', { segs: 7, seed: 9 }), 0, 4.3, 0));
        P.push(at(GK.blob(0.3, 0.5, 0.3, '#ffb347', { seed: 10, lump: 0.05 }), 0, 4.75, 0));
        P.push(at(GK.blob(0.16, 0.3, 0.16, '#fff1a8', { seed: 11, lump: 0 }), 0, 4.8, 0));
        P.push(at(GK.blob(0.5, 0.18, 0.5, '#e8cf94', { seed: 12 }), 0, 0.1, 0));
        return GK.merge(P);
      },
    },
    // a red-and-white channel buoy with a blinking light
    ocean: {
      every: 46, glow: '#ff7a5a', y: 3.4, size: 3.4, mode: 1,
      geo: () => {
        const P = [];
        P.push(at(GK.cyl(0.9, 1.05, 0.9, '#e8483f', { segs: 10, seed: 3 }), 0, 0.2, 0));
        P.push(at(GK.cyl(0.35, 0.6, 1.0, '#ffffff', { segs: 8, seed: 4 }), 0, 1.15, 0));
        P.push(at(GK.cyl(0.3, 0.35, 1.1, '#e8483f', { segs: 8, seed: 5 }), 0, 2.2, 0));
        P.push(at(GK.blob(0.3, 0.34, 0.3, '#ffd6c8', { seed: 6, lump: 0 }), 0, 3.0, 0));
        P.push(at(GK.cone(0.36, 0.4, '#3a3048', { segs: 6, seed: 7, lump: 0 }), 0, 3.45, 0));
        return GK.merge(P);
      },
    },
    // a glowing tube coral on a coral boulder
    reef: {
      every: 34, glow: '#ffa8e0', y: 3.3, size: 3.0, mode: 3,
      geo: () => {
        const P = [];
        P.push(at(GK.blob(0.9, 0.6, 0.9, '#c96a9a', { seed: 3 }), 0, 0.3, 0));
        P.push(at(GK.cyl(0.32, 0.4, 2.6, '#f08ac0', { segs: 7, seed: 4, lump: 0.05 }), 0, 1.8, 0, 0.08, 0, 0.05));
        P.push(at(GK.torus(0.33, 0.1, '#ffc2e4', { seed: 5, ts: 10, rs: 4, lump: 0 }), 0.1, 3.1, 0, Math.PI / 2, 0, 0));
        P.push(at(GK.blob(0.24, 0.24, 0.24, '#ffe8f6', { seed: 6, lump: 0 }), 0.1, 3.25, 0));
        return GK.merge(P);
      },
    },
    // a lure lamp: a dark stalk curling over a glowing bulb
    abyss: {
      every: 26, glow: '#7ff6ff', y: 4.0, size: 3.8, mode: 1,
      geo: () => {
        const P = [];
        P.push(at(GK.blob(0.8, 0.45, 0.8, '#232a38', { seed: 3 }), 0, 0.2, 0));
        const pts = [[0, 0.3, 0], [0.05, 1.6, 0], [0.25, 2.9, 0], [0.7, 3.8, 0], [1.2, 4.1, 0]];
        for (let k = 1; k < pts.length; k++) P.push(K.tube(pts[k - 1], pts[k], 0.16 - k * 0.02, 0.16 - (k + 1) * 0.02, '#2c3546', { seed: 4 + k, lump: 0.02 }));
        P.push(at(GK.blob(0.34, 0.4, 0.34, '#d8ffff', { seed: 9, lump: 0 }), 1.25, 3.85, 0));
        return GK.merge(P);
      },
    },
  });

  // ------------------------------------------------------------------------ decor
  const glowy = (P, G) => {
    const g = GK.merge(P);
    if (G.length) g.userData.glow = GK.merge(G);
    return g;
  };
  Object.assign(DECOR_PIECES, {
    // ---- the beach ----
    beachpalm(rnd, seed) {
      const P = [];
      K.palm(P, 0, 0, 0, 6.5 + rnd() * 3, rnd() * TAU, seed, rnd);
      P.push(at(GK.blob(1.1, 0.3, 1.1, '#e6c886', { seed: seed + 90 }), 0, 0.05, 0));
      return GK.merge(P);
    },
    shellpile(rnd, seed) {
      const P = [];
      const cols = ['#fff2e4', '#ffc4b0', '#f6d6a8', '#ffb3c6'];
      for (let k = 0; k < 3; k++) {
        const a = rnd() * TAU, r = 0.4 + rnd() * 0.8;
        // a scallop: a fan of ridges
        const fan = GK.cone(0.55, 0.3, cols[k % 4], { segs: 9, seed: seed + k, lump: 0.02 });
        P.push(at(fan, Math.cos(a) * r, 0.12, Math.sin(a) * r, -0.3, a, 0, [1, 1, 0.7]));
      }
      // a starfish
      const sx = (rnd() - 0.5) * 1.6, sz = (rnd() - 0.5) * 1.6;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        P.push(at(GK.cone(0.13, 0.6, '#ff7a4a', { segs: 4, seed: seed + 10 + k, lump: 0 }), sx + Math.cos(a) * 0.28, 0.08, sz + Math.sin(a) * 0.28, 0, -a, -Math.PI / 2, [1, 1, 0.5]));
      }
      P.push(at(GK.blob(0.18, 0.08, 0.18, '#ff8a5a', { seed: seed + 20, lump: 0 }), sx, 0.1, sz));
      return GK.merge(P);
    },
    beachgrass(rnd, seed) {
      const P = [];
      const cols = ['#9fbe5a', '#b8c96a', '#8aa84e'];
      for (let k = 0; k < 7; k++) {
        const a = rnd() * TAU, r = rnd() * 0.6, h = 0.9 + rnd() * 0.9;
        P.push(at(GK.cone(0.08, h, cols[k % 3], { segs: 4, seed: seed + k, lump: 0 }), Math.cos(a) * r, h / 2, Math.sin(a) * r, (rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5));
      }
      P.push(at(GK.blob(0.7, 0.2, 0.7, '#e6c886', { seed: seed + 9 }), 0, 0.05, 0));
      return GK.merge(P);
    },
    driftwood(rnd, seed) {
      const P = [];
      const L = 2.4 + rnd() * 1.6;
      P.push(at(GK.cyl(0.24, 0.32, L, '#d9cbb4', { segs: 6, seed, lump: 0.06 }), 0, 0.25, 0, 0, 0, Math.PI / 2 - 0.06));
      P.push(K.tube([0.3, 0.3, 0], [0.9, 1.0, 0.4], 0.14, 0.06, '#cfc0a6', { seed: seed + 1 }));
      return GK.merge(P);
    },
    beachrock(rnd, seed) {
      const P = [];
      P.push(at(GK.blob(1.2 + rnd() * 0.6, 0.8, 1.0, '#b9a48a', { seed }), 0, 0.4, 0));
      P.push(at(GK.blob(0.6, 0.45, 0.55, '#a89478', { seed: seed + 1 }), 1.1, 0.25, 0.4));
      return GK.merge(P);
    },
    // ---- the open sea ----
    searockpile(rnd, seed) {
      const P = [];
      for (let k = 0; k < 4; k++) {
        const a = rnd() * TAU, r = rnd() * 1.6, s = 0.8 + rnd() * 1.2;
        P.push(at(GK.blob(s, s * (0.9 + rnd() * 0.7), s, k % 2 ? '#5d5a62' : '#6e6a70', { seed: seed + k }), Math.cos(a) * r, s * 0.5, Math.sin(a) * r));
      }
      P.push(at(GK.torus(2.0, 0.3, '#f2fbff', { seed: seed + 9, ts: 14, rs: 4 }), 0, 0.15, 0, Math.PI / 2, 0, 0));
      return GK.merge(P);
    },
    // ---- the reef ----
    brain(rnd, seed) {
      const P = [];
      const col = ['#e8b46a', '#c9d86a', '#e48aa0'][seed % 3];
      const b = GK.blob(1.3, 0.85, 1.2, col, { seed, lump: 0.08 });
      // winding grooves: darker bands in the paint
      const pos = b.attributes.position, c = b.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        const w = Math.sin(pos.getX(i) * 6 + Math.sin(pos.getZ(i) * 5) * 2) > 0.55 ? 0.78 : 1;
        c.setXYZ(i, c.getX(i) * w, c.getY(i) * w, c.getZ(i) * w);
      }
      P.push(at(b, 0, 0.55, 0));
      return GK.merge(P);
    },
    fan(rnd, seed) {
      const P = [];
      const col = ['#b06ad8', '#ff6f91', '#ff9a4a'][seed % 3];
      P.push(at(GK.cyl(0.1, 0.16, 0.8, '#7a4a6a', { segs: 5, seed }), 0, 0.4, 0));
      const h = 2.2 + rnd() * 1.2;
      const fan = GK.blob(h * 0.6, h * 0.5, 0.1, col, { seed: seed + 1, lump: 0.04, ws: 10, hs: 7 });
      // lacy: lighten a ring of ribs
      const pos = fan.attributes.position, c = fan.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        const a = Math.atan2(pos.getY(i), pos.getX(i));
        const w = Math.sin(a * 9) > 0.6 ? 1.2 : 1;
        c.setXYZ(i, Math.min(1, c.getX(i) * w), Math.min(1, c.getY(i) * w), Math.min(1, c.getZ(i) * w));
      }
      P.push(at(fan, 0, 0.7 + h * 0.45, 0));
      return GK.merge(P);
    },
    staghorn(rnd, seed) {
      const P = [];
      const col = ['#ff9a4a', '#ffc24a', '#7fd0c0'][seed % 3];
      const grow = (p, dir, len, r, depth) => {
        const q = [p[0] + dir[0] * len, p[1] + dir[1] * len, p[2] + dir[2] * len];
        P.push(K.tube(p, q, r, r * 0.7, col, { seed: seed + depth * 7, lump: 0.02 }));
        if (depth >= 2) {
          P.push(at(GK.blob(r * 0.8, r * 0.8, r * 0.8, U.shade(col, 0.15), { seed: seed + 30, lump: 0, ws: 5, hs: 4 }), q[0], q[1], q[2]));
          return;
        }
        for (let k = 0; k < 2; k++) {
          const a = rnd() * TAU;
          const nd = [dir[0] + Math.cos(a) * 0.6, dir[1] + 0.3, dir[2] + Math.sin(a) * 0.6];
          const l = Math.hypot(...nd);
          grow(q, nd.map((v) => v / l), len * 0.7, r * 0.7, depth + 1);
        }
      };
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + rnd();
        grow([0, 0, 0], [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4], 1.2 + rnd() * 0.5, 0.2, 0);
      }
      return GK.merge(P);
    },
    tubecoral(rnd, seed) {
      const P = [];
      const col = ['#c48af0', '#ffd166', '#5fd0e0'][seed % 3];
      for (let k = 0; k < 5; k++) {
        const a = rnd() * TAU, r = rnd() * 0.7, h = 0.8 + rnd() * 1.6;
        P.push(at(GK.cyl(0.22, 0.26, h, col, { segs: 7, seed: seed + k, open: true, lump: 0.02 }), Math.cos(a) * r, h / 2, Math.sin(a) * r));
        P.push(at(GK.torus(0.22, 0.06, U.shade(col, 0.2), { seed: seed + 10 + k, ts: 8, rs: 3, lump: 0 }), Math.cos(a) * r, h, Math.sin(a) * r, Math.PI / 2, 0, 0));
      }
      return GK.merge(P);
    },
    kelp(rnd, seed) {
      const P = [];
      const n = 2 + Math.floor(rnd() * 2);
      for (let s = 0; s < n; s++) {
        let x = (rnd() - 0.5) * 1.2, z = (rnd() - 0.5) * 1.2, y = 0;
        const h = 6 + rnd() * 6, ph = rnd() * TAU;
        for (let k = 0; k < 8; k++) {
          const ny = y + h / 8, nx = x + Math.sin(ph + k * 0.8) * 0.35;
          P.push(K.tube([x, y, z], [nx, ny, z], 0.09, 0.08, '#4f8a3a', { seed: seed + s * 10 + k, lump: 0 }));
          P.push(at(GK.blob(0.55, 0.12, 0.25, k % 2 ? '#6aa848' : '#5c9a40', { seed: seed + 50 + k, lump: 0.03, ws: 6, hs: 3 }), nx + (k % 2 ? 0.4 : -0.4), ny - 0.2, z, 0, 0, k % 2 ? 0.5 : -0.5));
          x = nx;
          y = ny;
        }
      }
      return GK.merge(P);
    },
    anemonebed(rnd, seed) {
      const P = [];
      const col = ['#ff7fae', '#a6f07a', '#ffb05a'][seed % 3];
      P.push(at(GK.cyl(0.55, 0.7, 0.5, '#8a5a7a', { segs: 8, seed }), 0, 0.25, 0));
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * TAU, r = 0.35 + (k % 2) * 0.15;
        P.push(at(GK.cone(0.08, 0.9 + rnd() * 0.4, col, { segs: 4, seed: seed + k, lump: 0 }), Math.cos(a) * r, 0.9, Math.sin(a) * r, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5));
      }
      return GK.merge(P);
    },
    reefrock(rnd, seed) {
      const P = [];
      P.push(at(GK.blob(1.4, 1.0, 1.2, '#8a7a8a', { seed }), 0, 0.5, 0));
      P.push(at(GK.blob(0.5, 0.4, 0.5, '#ff9ec4', { seed: seed + 1 }), 0.6, 1.2, 0.3));
      P.push(at(GK.blob(0.4, 0.3, 0.4, '#ffd166', { seed: seed + 2 }), -0.7, 1.0, -0.2));
      return GK.merge(P);
    },
    // ---- the deep (parts in G glow in the dark) ----
    tubeworms(rnd, seed) {
      const P = [], G = [];
      for (let k = 0; k < 7; k++) {
        const a = rnd() * TAU, r = rnd() * 0.8, h = 1 + rnd() * 2;
        P.push(at(GK.cyl(0.12, 0.16, h, '#e8e2d4', { segs: 5, seed: seed + k, lump: 0.02 }), Math.cos(a) * r, h / 2, Math.sin(a) * r));
        G.push(at(GK.blob(0.22, 0.3, 0.22, k % 2 ? '#ff4a6a' : '#ff7a8a', { seed: seed + 10 + k, lump: 0.03, ws: 6, hs: 4 }), Math.cos(a) * r, h + 0.2, Math.sin(a) * r));
      }
      P.push(at(GK.blob(1.0, 0.35, 1.0, '#2c3442', { seed: seed + 20 }), 0, 0.1, 0));
      return glowy(P, G);
    },
    glowrock(rnd, seed) {
      const P = [], G = [];
      const s = 1.2 + rnd() * 0.8;
      P.push(at(GK.blob(s, s * 0.8, s, '#262d3b', { seed }), 0, s * 0.35, 0));
      P.push(at(GK.blob(s * 0.6, s * 0.5, s * 0.6, '#2c3442', { seed: seed + 1 }), s * 0.8, s * 0.25, s * 0.3));
      const col = ['#7ff6ff', '#9f8aff', '#7affc0'][seed % 3];
      for (let k = 0; k < 7; k++) {
        const a = rnd() * TAU, e = rnd() * 0.9;
        G.push(at(GK.blob(0.14 + rnd() * 0.12, 0.12, 0.14, col, { seed: seed + 5 + k, lump: 0, ws: 5, hs: 3 }), Math.cos(a) * s * 0.85 * Math.cos(e), s * 0.35 + Math.sin(e) * s * 0.75, Math.sin(a) * s * 0.85 * Math.cos(e)));
      }
      return glowy(P, G);
    },
    seapen(rnd, seed) {
      const P = [], G = [];
      const h = 2 + rnd() * 1.5;
      P.push(at(GK.cyl(0.08, 0.12, h, '#3a2a48', { segs: 5, seed }), 0, h / 2, 0));
      for (let k = 0; k < 8; k++) {
        const y = h * 0.45 + (k / 8) * h * 0.55;
        for (const s of [-1, 1]) G.push(at(GK.blob(0.36 - k * 0.025, 0.06, 0.1, '#ff9ad8', { seed: seed + k, lump: 0, ws: 5, hs: 3 }), s * 0.3, y, 0, 0, 0, s * 0.4));
      }
      return glowy(P, G);
    },
    blackrock(rnd, seed) {
      const P = [];
      const s = 1.2 + rnd() * 1.4;
      P.push(at(GK.blob(s, s * 1.3, s * 0.9, '#1e2430', { seed }), 0, s * 0.6, 0));
      P.push(at(GK.blob(s * 0.5, s * 0.8, s * 0.5, '#252c3a', { seed: seed + 1 }), s * 0.7, s * 0.4, -s * 0.2));
      return GK.merge(P);
    },
    glowshrooms(rnd, seed) {
      const P = [], G = [];
      const col = ['#7affc0', '#7ff6ff', '#c79aff'][seed % 3];
      for (let k = 0; k < 4; k++) {
        const a = rnd() * TAU, r = rnd() * 0.8, h = 0.5 + rnd() * 0.9;
        P.push(at(GK.cyl(0.07, 0.1, h, '#d8d0e8', { segs: 5, seed: seed + k }), Math.cos(a) * r, h / 2, Math.sin(a) * r));
        G.push(at(GK.blob(0.34 - k * 0.04, 0.16, 0.34 - k * 0.04, col, { seed: seed + 10 + k, lump: 0.02, ws: 7, hs: 4 }), Math.cos(a) * r, h + 0.05, Math.sin(a) * r));
      }
      return glowy(P, G);
    },
  });

  // ------------------------------------------------------------------------ zones
  // Rising bubbles: points that climb from their base to h and start again (all in the shader).
  const BUBBLE_VERT = `
uniform float uTime;
uniform float uScale;
attribute vec4 aB; // wobble phase, height, start phase, speed
varying float vA;
varying float vFogDepth;
void main() {
  float t = fract(aB.z + uTime * aB.w / aB.y);
  vec3 p = position + vec3(sin(uTime * 2.3 + aB.x) * 0.3, t * aB.y, cos(uTime * 1.9 + aB.x) * 0.3);
  vA = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.8, 1.0, t));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uScale * (0.55 + fract(aB.x * 7.31) * 0.9) / -mv.z;
  gl_Position = projectionMatrix * mv;
  vFogDepth = -mv.z;
}`;
  const BUBBLE_FRAG = `
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying float vA;
varying float vFogDepth;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5) discard;
  float ring = smoothstep(0.5, 0.4, d) * (0.25 + 0.75 * smoothstep(0.22, 0.44, d));
  float spec = smoothstep(0.16, 0.05, length(q - vec2(-0.16, -0.16)));
  float a = (ring + spec) * vA * (1.0 - smoothstep(fogNear, fogFar, vFogDepth));
  gl_FragColor = vec4(vec3(0.92, 0.99, 1.0), a);
}`;
  DiveKit.bubbleMat = function (world) {
    if (world.matCache.bubbles) return world.matCache.bubbles;
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), { uTime: world.uTime, uScale: { value: 260 } }),
      vertexShader: BUBBLE_VERT,
      fragmentShader: BUBBLE_FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    return (world.matCache.bubbles = world.keep(mat));
  };
  // n bubbles rising from points given by base(k) -> [x, y, z] to height h (speed v)
  DiveKit.bubbles = function (world, n, base, h, v = 3, rnd = Math.random) {
    const pos = new Float32Array(n * 3), b = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      const q = base(k);
      pos.set(q, k * 3);
      b.set([rnd() * TAU, h * (0.7 + rnd() * 0.3), rnd(), v * (0.8 + rnd() * 0.4)], k * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aB', new THREE.BufferAttribute(b, 4));
    geo.computeBoundingSphere(); // around the bases, grown by the climb
    geo.boundingSphere.center.y += h / 2;
    geo.boundingSphere.radius += h;
    const pts = new THREE.Points(geo, DiveKit.bubbleMat(world));
    world.scene.add(pts);
    world.keep(geo);
    return pts;
  };

  Object.assign(ZONE_LOOKS, {
    // the hard wet sand by the waterline: dark, glossy, washed-in arrows and foam
    'boost:wetsand'(p, z) {
      if (!this.padLooks.wetsand) {
        const tex = this.canvasTex(64, 64, (g) => {
          const gr = g.createLinearGradient(0, 0, 64, 0);
          gr.addColorStop(0, 'rgba(150,118,72,0)');
          gr.addColorStop(0.18, 'rgba(150,118,72,0.95)');
          gr.addColorStop(0.82, 'rgba(150,118,72,0.95)');
          gr.addColorStop(1, 'rgba(150,118,72,0)');
          g.fillStyle = gr;
          g.fillRect(0, 0, 64, 64);
          g.fillStyle = 'rgba(255,246,226,0.75)';
          g.beginPath();
          g.moveTo(14, 48);
          g.lineTo(32, 24);
          g.lineTo(50, 48);
          g.lineTo(42, 48);
          g.lineTo(32, 35);
          g.lineTo(22, 48);
          g.closePath();
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.55)';
          for (let k = 0; k < 10; k++) {
            g.beginPath();
            g.arc(10 + ((k * 23) % 44), (k * 37) % 64, 1.2 + (k % 3) * 0.6, 0, TAU);
            g.fill();
          }
        });
        const mat = this.keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.12, metalness: 0.1, emissive: '#5ab8e0', emissiveIntensity: 0.22, emissiveMap: tex, transparent: true }));
        this.padLooks.wetsand = { tex, mat, spec: { scroll: 0.7 } };
      }
      const a = (pt) => Math.max(z.d0, -pt.hw - pt.sh), b = (pt) => Math.min(z.d1, pt.hw + pt.sh);
      const g = this.strip(p, z.s0, z.s1, a, b, 0.08, { vScale: 3 });
      const uv = g.attributes.uv;
      for (let v = 0; v < uv.count; v++) uv.setY(v, -uv.getY(v));
      this.put(g, this.padLooks.wetsand.mat, { cast: false, name: 'boost' });
      const c = p.point((z.s0 + z.s1) / 2, (z.d0 + z.d1) / 2);
      this.glow(c.x, c.y + 0.4, c.z, 2.2, '#dff8ff', 3);
    },
    // loose sand: a lumpy, rippled mound (it holds the karts back)
    softsand(p, z) {
      const key = 'softsand';
      const tex = this.texCache[key] || (this.texCache[key] = this.canvasTex(64, 128, (g) => {
        g.fillStyle = '#f6e2b2';
        g.fillRect(0, 0, 64, 128);
        g.strokeStyle = 'rgba(170,125,70,0.35)';
        g.lineWidth = 2;
        for (let y = 4; y < 128; y += 7) {
          g.beginPath();
          g.moveTo(0, y);
          for (let x = 0; x <= 64; x += 8) g.lineTo(x, y + Math.sin(x * 0.3 + y) * 2);
          g.stroke();
        }
        g.fillStyle = 'rgba(255,252,240,0.5)';
        for (let k = 0; k < 30; k++) g.fillRect((k * 29) % 64, (k * 53) % 128, 2, 2);
      }));
      const mat = this.matCache[key] || (this.matCache[key] = this.keep(Clay3D.material({ map: tex, wobble: 0.02, rim: 0.3, rough: 1, bumpScale: 0.4 })));
      const a = (pt) => Math.max(z.d0, -pt.hw - pt.sh), b = (pt) => Math.min(z.d1, pt.hw + pt.sh);
      this.put(this.strip(p, z.s0, z.s1, a, b, 0.14, { across: 6, vScale: 8 }), mat, { cast: false, name: 'softsand' });
      // little heaps along its edges so it reads as a bank of loose sand
      const P = [];
      for (let s = z.s0 + 1.5; s < z.s1 - 1; s += 2.6) {
        for (const d of [z.d0 + 0.3, z.d1 - 0.3]) {
          const q = p.point(s, d);
          if (Math.abs(d) > q.hw + q.sh) continue;
          P.push(GK.at(GK.blob(0.9, 0.28, 0.7, '#f2dca8', { seed: (s * 7) | 0, lump: 0.08 }), q.x, q.y + 0.1, q.z));
        }
      }
      if (P.length) this.put(GK.merge(P), this.clayMat, { cast: false, name: 'softsand' });
    },
    // a bubble column: a vent in the floor and a stream of bubbles as tall as its lift
    bubbles(p, z) {
      const rnd = U.rng(Math.round(z.s0));
      const len = z.s1 - z.s0, wid = z.d1 - z.d0, n = Math.min(260, Math.round(len * wid * 1.3) + 30);
      const top = (z.h || 6) + 5;
      K.bubbles(this, n, () => {
        const q = p.point(z.s0 + rnd() * len, z.d0 + rnd() * wid);
        return [q.x, q.y, q.z];
      }, top, 4.5, rnd);
      // the vents: rings of rock with a pale glow in the middle
      const P = [];
      for (let k = 0; k < Math.max(1, Math.round(len / 7)); k++) {
        const q = p.point(z.s0 + ((k + 0.5) / Math.max(1, Math.round(len / 7))) * len, (z.d0 + z.d1) / 2);
        const r = Math.min(3, wid * 0.3);
        P.push(GK.at(GK.torus(r, 0.45, '#7a6a7a', { seed: k + 3, ts: 14, rs: 5, lump: 0.15 }), q.x, q.y + 0.15, q.z, Math.PI / 2, 0, 0));
        P.push(GK.at(GK.blob(r * 0.9, 0.08, r * 0.9, '#dffaff', { seed: k + 4, lump: 0 }), q.x, q.y + 0.1, q.z));
        this.glow(q.x, q.y + 1.2, q.z, r * 1.6 + 1, '#cff6ff', 3);
      }
      this.put(GK.merge(P), this.clayMat, { cast: false, name: 'bubbles' });
    },
    // a ramp of water: the giant wave's face (blue to foam) and the breach out of the sea
    'ramp:wave'(p, z) {
      this.rampGeo(p, Object.assign({}, z, { cols: ['#2aa6e0', '#d8f6ff'] }));
      const P = [];
      const s = z.s1 - 0.3;
      for (let d = z.d0 + 0.8; d < z.d1; d += 1.4) {
        const q = p.point(s, d);
        if (Math.abs(d) > q.hw + q.sh) continue;
        P.push(GK.at(GK.blob(0.8, 0.5, 0.7, '#ffffff', { seed: (d * 13) | 0, lump: 0.15 }), q.x, q.y + z.h + 0.15, q.z));
      }
      if (P.length) this.put(GK.merge(P), this.clayMat, { cast: false, name: 'ramps' });
    },
  });

  // ------------------------------------------------------------------------ distant backdrops
  // Atolls on the horizon: low sandy islands with palms, and a green volcanic peak or two, all
  // standing in the sea (the ring keeps its world height: the sea's surface).
  SKY_BACKDROPS.atolls = function (parts) {
    const rnd = U.rng(7);
    const y0 = (this.def.water && this.def.water.surface) || 0;
    const P = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU + rnd() * 0.25, r = 470 + rnd() * 110;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, w = 22 + rnd() * 40;
      P.push(at(GK.blob(w, 3 + rnd() * 2, w * 0.45, '#efd9a0', { seed: k, lump: 1.2, ws: 12, hs: 5 }), x, y0, z, 0, -a, 0));
      P.push(at(GK.blob(w * 0.6, 5 + rnd() * 5, w * 0.3, '#4f9a52', { seed: k + 40, lump: 1.5, ws: 10, hs: 6 }), x, y0 + 2, z, 0, -a, 0));
      for (let q = 0; q < 3; q++) {
        const off = (rnd() - 0.5) * w * 1.2;
        const px = x - Math.sin(a) * off, pz = z + Math.cos(a) * off;
        const h = 14 + rnd() * 9;
        P.push(K.tube([px, y0 + 2, pz], [px + 2, y0 + h, pz], 0.9, 0.6, '#8a6440', { segs: 5, lump: 0 }));
        for (let f = 0; f < 5; f++) {
          const fa = (f / 5) * TAU;
          P.push(at(GK.blob(5, 0.7, 2, '#3f8a46', { seed: f, lump: 0.2, ws: 6, hs: 3 }), px + 2 + Math.cos(fa) * 4, y0 + h - 1, pz + Math.sin(fa) * 4, 0, -fa, -0.4));
        }
      }
      if (k % 5 === 2) P.push(at(GK.cone(w * 0.9, 60 + rnd() * 40, '#3f7a52', { segs: 10, seed: k + 80, lump: 4 }), x * 1.08, y0 + 25, z * 1.08));
    }
    for (const g of P) parts.push(this.bake(g, { y0, y1: y0 + 90, hazeLo: 0.42, hazeHi: 0.3, air: 0.25 }));
  };
  // Under the sea: tall rock pinnacles and coral heads fading into the blue all round.
  SKY_BACKDROPS.reefwall = function (parts) {
    const rnd = U.rng(11);
    const top = ((this.def.water && this.def.water.surface) || 0) - 4, bot = this.floorY;
    const P = [];
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * TAU + rnd() * 0.2, r = 300 + rnd() * 140;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = (top - bot) * (0.35 + rnd() * 0.55), w = 18 + rnd() * 30;
      P.push(at(GK.cyl(w * 0.45, w, h, '#4a6a8a', { segs: 9, seed: k, lump: 3 }), x, bot + h / 2, z));
      P.push(at(GK.blob(w * 0.7, w * 0.4, w * 0.7, k % 3 ? '#8a6aa0' : '#a07a6a', { seed: k + 30, lump: 3 }), x, bot + h, z));
    }
    for (const g of P) parts.push(this.bake(g, { y0: bot, y1: top, hazeLo: 0.85, hazeHi: 0.62, air: 0.4 }));
  };
})();
