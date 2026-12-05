'use strict';
// Big Blue Dive, above the water (see js/scenery/bluedive.js for the course's road, wall, lamp and
// decor looks): the landmarks of the beach and the open sea, and the finish island.
//   beach:  beach huts on stilts, sandcastles, a lifeguard tower, Sandcastle Keep (the hidden
//           route through the dunes), a volleyball court, parasols and towels, lighthouses, the
//           pier and its gate, wheeling seagulls.
//   sea:    sea stacks, Smugglers' Cave, sailboats and a palm island far out, and the giant wave
//           that curls over the last ramp and throws the racers down into the dive.
// Builders are called with this = World3D (see LANDMARKS in world3d.js).
(() => {
  const at = GK.at.bind(GK);
  const K = DiveKit;
  const HUTS = ['#ff6f91', '#58b4ff', '#ffd166', '#7ddc6f', '#b48cff', '#ff9a4a'];

  // An instanced flock: n copies of a body and of a pair of wings that flap (scaled through a V),
  // posed every frame by place(i, t, pos, quat) -> flap (-1..1). Two draw calls for the lot.
  function flock(world, n, bodyGeo, wingGeo, place) {
    const body = new THREE.InstancedMesh(bodyGeo, world.clayMat, n);
    const wings = new THREE.InstancedMesh(wingGeo, world.clayMat, n);
    for (const m of [body, wings]) {
      m.frustumCulled = false;
      m.castShadow = false;
      world.scene.add(m);
      world.keep(m.geometry);
    }
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(), M = new THREE.Matrix4();
    world.anims.push((t) => {
      for (let i = 0; i < n; i++) {
        const flap = place(i, t, pos, q);
        M.compose(pos, q, one);
        body.setMatrixAt(i, M);
        M.compose(pos, q, sc.set(1, flap, 1));
        wings.setMatrixAt(i, M);
      }
      body.instanceMatrix.needsUpdate = true;
      wings.instanceMatrix.needsUpdate = true;
    });
    return { body, wings };
  }
  DiveKit.flock = flock;

  // y of the sea's surface (the open-water things float on it)
  const seaY = (w) => (w.seaY !== undefined ? w.seaY : -1);

  Object.assign(LANDMARKS, {
    // {seg, t, seg1, t1, d}: a row of beach huts on stilts beside the road, doors to the road.
    beachhuts(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, side = (lm.d || 1) > 0 ? 1 : -1;
      let n = 0;
      for (let s = r.s0 + 6; s < r.s1 - 4; s += 17, n++) {
        const pt = p.point(s, lm.d + (n % 2) * 2 * side);
        const g0 = this.heightAt(pt.x, pt.z);
        const y = g0 === null ? pt.y : g0;
        const col = HUTS[n % HUTS.length], P = [];
        for (const [x, z] of [[-2, -1.8], [2, -1.8], [-2, 1.8], [2, 1.8]]) P.push(at(GK.cyl(0.18, 0.22, 1.6, '#8a6440', { segs: 6, seed: n * 9 + x }), x, 0.8, z));
        P.push(at(GK.box(5, 0.35, 4.4, '#b98352', { seed: n + 3, lump: 0.03 }), 0, 1.6, 0));
        // striped walls
        for (let k = 0; k < 5; k++) P.push(at(GK.box(0.86, 3, 3.6, k % 2 ? '#fff6ea' : col, { seed: n * 5 + k, lump: 0.02, r: 0.1 }), -1.72 + k * 0.86, 3.25, 0));
        P.push(at(GK.box(1.3, 2.1, 0.2, '#5a3a2a', { seed: n + 30, lump: 0 }), 0, 2.85, -1.85 * side));
        P.push(at(GK.box(0.8, 0.8, 0.2, '#bfeaff', { seed: n + 31, lump: 0 }), 1.5, 3.6, -1.85 * side));
        P.push(at(GK.cone(3.9, 2.2, '#e6bf6a', { segs: 4, seed: n + 40, lump: 0.08 }), 0, 5.85, 0, 0, Math.PI / 4, 0, [1.05, 1, 0.9]));
        // steps down to the sand and a surfboard against the wall
        for (let k = 0; k < 3; k++) P.push(at(GK.box(1.2, 0.18, 0.5, '#a87447', { seed: n + 50 + k, lump: 0 }), 0, 1.3 - k * 0.45, (-2.4 - k * 0.45) * side));
        P.push(at(GK.blob(0.55, 2.2, 0.12, HUTS[(n + 2) % HUTS.length], { seed: n + 60, lump: 0 }), 2.9, 2.6, -1.2 * side, 0.1 * side, 0, -0.15));
        this.putAt(GK.merge(P), this.flatFrame(pt.x, y, pt.z, pt.head), this.clayMat, { name: 'landmark' });
      }
    },
    // {seg, t, d, s}: a sandcastle: towers, walls with battlements, a moat and pennants.
    sandcastle(lm, x, y, z, head, parts) {
      const s = lm.s || 1, P = [], sand = '#e9cb8c', wet = '#d4ad6c';
      P.push(at(GK.torus(6.2, 0.7, '#6fc6e6', { seed: 3, ts: 20, rs: 5, lump: 0.05 }), 0, 0.05, 0, Math.PI / 2, 0, 0, [1, 1, 0.3]));
      P.push(at(GK.box(6, 2.6, 6, sand, { seed: 4, lump: 0.25 }), 0, 1.3, 0));
      for (const [tx, tz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
        P.push(at(GK.cyl(1.0, 1.3, 3.8, wet, { segs: 9, seed: tx * 3 + tz, lump: 0.12 }), tx, 1.9, tz));
        P.push(at(GK.cyl(1.15, 1.05, 0.6, sand, { segs: 9, seed: tx + tz + 9, lump: 0.08 }), tx, 4.0, tz));
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * TAU;
          P.push(at(GK.box(0.4, 0.5, 0.4, sand, { seed: k, lump: 0.05 }), tx + Math.cos(a) * 0.9, 4.5, tz + Math.sin(a) * 0.9));
        }
      }
      P.push(at(GK.cyl(1.6, 2.0, 3.0, sand, { segs: 10, seed: 20, lump: 0.15 }), 0, 4.0, 0));
      P.push(at(GK.cone(1.7, 2.4, wet, { segs: 10, seed: 21, lump: 0.1 }), 0, 6.7, 0));
      P.push(at(GK.cyl(0.05, 0.05, 2.2, '#8a6440', { segs: 4, seed: 22, lump: 0 }), 0, 8.8, 0));
      P.push(at(GK.cone(0.5, 1.3, '#ff4f5a', { segs: 3, seed: 23, lump: 0 }), 0.6, 9.4, 0, 0, 0, -Math.PI / 2, [1, 1, 0.25]));
      // a gate, shells pressed in the walls, and the bucket and spade left beside it
      P.push(at(GK.box(0.3, 1.6, 1.4, '#a9844e', { seed: 24, lump: 0 }), -3.05, 0.8, 0));
      for (let k = 0; k < 6; k++) P.push(at(GK.blob(0.22, 0.22, 0.1, k % 2 ? '#fff2e4' : '#ffc4b0', { seed: 30 + k, lump: 0 }), -3.05, 1.6 + (k % 2) * 0.5, -2 + k * 0.8));
      P.push(at(GK.cyl(0.8, 0.6, 1.2, '#ff6f91', { segs: 10, seed: 40, lump: 0.02 }), 5.5, 0.6, 3.5));
      P.push(at(GK.box(0.25, 2.2, 0.1, '#58b4ff', { seed: 41, lump: 0 }), 6.6, 1.0, 2.2, 0, 0, 0.4));
      for (const g of P) parts.push(at(g, x, y, z, 0, -head, 0, s));
    },
    // {seg, t, d}: a lifeguard tower on tall legs, with a ladder, a flag and a rescue float.
    lifeguard(lm, x, y, z, head, parts) {
      const P = [];
      for (const [a, b] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) P.push(K.tube([a * 1.25, 0, b * 1.25], [a, 6, b], 0.22, 0.2, '#fff6ea', { seed: a * 7 + b }));
      P.push(at(GK.box(4.4, 0.4, 4.4, '#b98352', { seed: 5, lump: 0.03 }), 0, 6.1, 0));
      P.push(at(GK.box(3.4, 2.6, 3.4, '#ff6b5a', { seed: 6, lump: 0.04 }), 0, 7.6, 0));
      P.push(at(GK.box(3.5, 0.5, 3.5, '#fff6ea', { seed: 7, lump: 0.02 }), 0, 7.9, 0));
      P.push(at(GK.box(2.4, 1.0, 0.2, '#bfeaff', { seed: 8, lump: 0 }), 0, 8.0, -1.75));
      P.push(at(GK.cone(3.3, 1.6, '#ffd166', { segs: 4, seed: 9, lump: 0.04 }), 0, 9.7, 0, 0, Math.PI / 4, 0));
      // the ladder
      for (const s of [-0.6, 0.6]) P.push(K.tube([s, 0, -4.4], [s, 6, -2.2], 0.1, 0.1, '#fff6ea', { seed: 20 }));
      for (let k = 1; k < 8; k++) P.push(at(GK.cyl(0.07, 0.07, 1.2, '#b98352', { segs: 4, lump: 0 }), 0, (k / 8) * 6, -4.4 + (k / 8) * 2.2, 0, 0, Math.PI / 2));
      P.push(at(GK.cyl(0.06, 0.06, 4, '#8a6440', { segs: 4, lump: 0 }), 1.8, 11, 1.8));
      P.push(at(GK.box(0.05, 1.0, 1.6, '#ff8a3d', { seed: 30, lump: 0 }), 1.8, 12.4, 2.6));
      P.push(at(GK.box(0.06, 0.34, 1.62, '#ffd166', { seed: 31, lump: 0 }), 1.8, 12.4, 2.6));
      P.push(at(GK.torus(0.6, 0.2, '#ff4f5a', { seed: 32, ts: 12, rs: 5 }), 2.25, 6.8, 0, 0, Math.PI / 2, 0));
      for (const g of P) parts.push(at(g, x, y, z, 0, -head, 0));
    },
    // {path: 'keep', u}: Sandcastle Keep, the hidden route through the dunes: sand walls with
    // battlements and towers all along the branch, an arch at each end and a tall keep.
    sandkeep(lm) {
      const p = this.track.byId[lm.path];
      if (!p) return;
      const sand = '#e9cb8c', wet = '#d4ad6c';
      const P = [];
      const i0 = (p.gate ? p.gate.i : 0) + 8, i1 = p.n - 8;
      const towerAt = (i, side, h, seed) => {
        const v = this.gp(p, i, side * (p.hw[i] + p.sh[i] + 1.6), 0);
        P.push(at(GK.cyl(1.4, 1.7, h, wet, { segs: 10, seed, lump: 0.14 }), v.x, v.y + h / 2 - 0.4, v.z));
        P.push(at(GK.cyl(1.7, 1.5, 0.7, sand, { segs: 10, seed: seed + 1, lump: 0.08 }), v.x, v.y + h, v.z));
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU;
          P.push(at(GK.box(0.5, 0.6, 0.5, sand, { seed: seed + k, lump: 0.05 }), v.x + Math.cos(a) * 1.35, v.y + h + 0.6, v.z + Math.sin(a) * 1.35));
        }
        P.push(at(GK.cone(0.55, 1.2, '#ff4f5a', { segs: 3, seed: seed + 9, lump: 0 }), v.x, v.y + h + 2.3, v.z, 0, 0, -Math.PI / 2, [1, 1, 0.25]));
        P.push(at(GK.cyl(0.05, 0.05, 2, '#8a6440', { segs: 4, lump: 0 }), v.x, v.y + h + 1.6, v.z));
      };
      // walls between the towers
      const step = 16;
      for (let i = i0; i < i1; i += step) {
        const j = Math.min(i1, i + step);
        for (const side of [-1, 1]) {
          towerAt(i, side, 4.6, i * 3 + side);
          const a = this.gp(p, i, side * (p.hw[i] + p.sh[i] + 1.6), 0), b = this.gp(p, j, side * (p.hw[j] + p.sh[j] + 1.6), 0);
          const len = Math.hypot(b.x - a.x, b.z - a.z), hd = Math.atan2(b.z - a.z, b.x - a.x);
          const m = this.flatFrame((a.x + b.x) / 2, Math.min(a.y, b.y), (a.z + b.z) / 2, hd);
          const W = [at(GK.box(len, 3.2, 1.3, sand, { seed: i + side, lump: 0.2 }), 0, 1.3, 0)];
          for (let c = -len / 2 + 0.6; c < len / 2 - 0.4; c += 1.4) W.push(at(GK.box(0.7, 0.7, 1.3, sand, { seed: i + c * 3, lump: 0.05 }), c, 3.2, 0));
          for (let c = -len / 2 + 2; c < len / 2 - 1; c += 3.1) W.push(at(GK.blob(0.22, 0.22, 0.12, (c | 0) % 2 ? '#fff2e4' : '#ffc4b0', { seed: c * 9, lump: 0 }), c, 1.6, -0.7 * side));
          this.putAt(GK.merge(W), m, this.clayMat, { name: 'landmark' });
        }
      }
      // arches at both ends
      for (const i of [i0, i1]) {
        const m = this.frame(p, p.s[i]);
        const e = p.hw[i] + p.sh[i] + 1.6, A = [];
        A.push(at(GK.box(2.2, 2.2, e * 2 + 2, sand, { seed: i, lump: 0.2 }), 0, 7, 0));
        for (let k = -4; k <= 4; k++) A.push(at(GK.box(1.4, 0.8, 0.8, sand, { seed: i + k, lump: 0.05 }), 0, 8.5, (k / 4.4) * (e + 0.6)));
        A.push(at(GK.box(0.3, 1.2, 4.6, '#ff6f91', { seed: i + 1, lump: 0 }), -1.15, 7.0, 0));
        this.putAt(GK.merge(A), m, this.clayMat, { name: 'landmark' });
        for (const side of [-1, 1]) towerAt(i, side, 9, i * 7 + side);
      }
      // the keep: a tall round tower inside the curve, a flag on top
      const im = Math.floor((i0 + i1) / 2), side = p.curv[im] > 0 ? 1 : -1;
      const v = this.gp(p, im, side * (p.hw[im] + p.sh[im] + 9), 0);
      P.push(at(GK.cyl(4.2, 5.4, 12, wet, { segs: 14, seed: 70, lump: 0.25 }), v.x, v.y + 5.6, v.z));
      P.push(at(GK.cyl(5.0, 4.6, 1.2, sand, { segs: 14, seed: 71, lump: 0.15 }), v.x, v.y + 12, v.z));
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU;
        P.push(at(GK.box(1.2, 1.2, 1.0, sand, { seed: 80 + k, lump: 0.05 }), v.x + Math.cos(a) * 4.5, v.y + 13.2, v.z + Math.sin(a) * 4.5, 0, -a, 0));
      }
      P.push(at(GK.cyl(2.2, 2.8, 5, sand, { segs: 10, seed: 72, lump: 0.15 }), v.x, v.y + 15, v.z));
      P.push(at(GK.cone(2.8, 4.5, '#ff6f91', { segs: 10, seed: 73, lump: 0.05 }), v.x, v.y + 19.7, v.z));
      P.push(at(GK.cone(0.9, 2.6, '#ffd166', { segs: 3, seed: 74, lump: 0 }), v.x + 1.3, v.y + 23.4, v.z, 0, 0, -Math.PI / 2, [1, 1, 0.25]));
      P.push(at(GK.cyl(0.08, 0.08, 3, '#8a6440', { segs: 4, lump: 0 }), v.x, v.y + 22.8, v.z));
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + 0.4;
        P.push(at(GK.box(0.9, 1.4, 0.3, '#3a2a30', { seed: 90 + k, lump: 0 }), v.x + Math.cos(a) * 4.9, v.y + 8, v.z + Math.sin(a) * 4.9, 0, -a + Math.PI / 2, 0));
      }
      this.put(GK.merge(P), this.clayMat, { far: true, name: 'landmark' });
    },
    // {seg, t, d}: a beach volleyball court beside the road: net, posts, rope lines, a spare ball.
    volleynet(lm, x, y, z, head, parts) {
      const P = [];
      for (const s of [-5.5, 5.5]) {
        P.push(at(GK.cyl(0.16, 0.2, 3.4, '#fff6ea', { segs: 6, seed: s > 0 ? 3 : 4 }), s, 1.7, 0));
        P.push(at(GK.blob(0.3, 0.3, 0.3, '#ff6b5a', { seed: 5, lump: 0 }), s, 3.45, 0));
      }
      // the net: a band and a mesh of thin cords
      P.push(at(GK.box(11, 0.18, 0.06, '#fff6ea', { seed: 6, lump: 0 }), 0, 3.1, 0));
      for (let k = -10; k <= 10; k++) P.push(at(GK.box(0.04, 1.0, 0.04, '#2b2b3a', { lump: 0 }), k * 0.52, 2.5, 0));
      for (let k = 0; k < 4; k++) P.push(at(GK.box(11, 0.04, 0.04, '#2b2b3a', { lump: 0 }), 0, 2.1 + k * 0.28, 0));
      // rope lines on the sand
      for (const [w, h, cx, cz] of [[16, 0.12, 0, -4], [16, 0.12, 0, 4], [0.12, 8, -8, 0], [0.12, 8, 8, 0]]) P.push(at(GK.box(w, 0.08, h, '#ff6b5a', { lump: 0 }), cx, 0.05, cz));
      const ball = GK.blob(0.55, 0.55, 0.55, '#fff6ea', { seed: 9, lump: 0 });
      const pos = ball.attributes.position, c = ball.attributes.color, cols = [new THREE.Color('#ffd166'), new THREE.Color('#58b4ff'), new THREE.Color('#ff6f91')];
      for (let v = 0; v < pos.count; v++) {
        const a = Math.atan2(pos.getZ(v), pos.getX(v));
        const k = Math.floor(((a + Math.PI) / TAU) * 6) % 6;
        if (k % 2 === 0) c.setXYZ(v, cols[k / 2].r, cols[k / 2].g, cols[k / 2].b);
      }
      P.push(at(ball, 3.2, 0.55, 2.2));
      for (const g of P) parts.push(at(g, x, y, z, 0, -head, 0));
    },
    // {seg, t, seg1, t1, every, off: [min, max], seed}: striped parasols with towels and coolers.
    parasols(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(lm.seed || 1);
      const off = lm.off || [14, 24];
      let n = 0;
      for (let s = r.s0; s < r.s1; s += lm.every || 30, n++) {
        const side = n % 2 ? 1 : -1, pt = p.point(s, side * (off[0] + rnd() * (off[1] - off[0])));
        const g0 = this.heightAt(pt.x, pt.z);
        if (g0 === null || g0 < seaY(this) + 0.5) continue;
        const P = [], c1 = HUTS[Math.floor(rnd() * HUTS.length)], tilt = (rnd() - 0.5) * 0.3;
        P.push(at(GK.cyl(0.07, 0.07, 3.6, '#fff6ea', { segs: 5, lump: 0 }), 0, 1.8, 0, tilt, 0, 0));
        const top = GK.cone(2.4, 0.9, c1, { segs: 12, seed: n, lump: 0 });
        const tp = top.attributes.position, tc = top.attributes.color;
        for (let v = 0; v < tp.count; v++) {
          const a = Math.atan2(tp.getZ(v), tp.getX(v));
          if (Math.floor(((a + Math.PI) / TAU) * 8) % 2) tc.setXYZ(v, 1, 0.97, 0.92);
        }
        P.push(at(top, 0, 3.6, 0, tilt, 0, 0));
        P.push(at(GK.box(1.2, 0.06, 2.4, HUTS[(n + 3) % HUTS.length], { seed: n + 5, lump: 0 }), 1.4, 0.05, 0.4, 0, rnd(), 0));
        if (rnd() < 0.5) P.push(at(GK.box(0.9, 0.6, 0.6, '#58b4ff', { seed: n + 6, r: 0.12 }), -1.3, 0.3, -0.6));
        this.stamp(GK.merge(P), pt.x, g0, pt.z, rnd() * TAU, 1, this.clayMat, { name: 'landmark' });
      }
    },
    // {seg, t, d, far}: a red-and-white lighthouse on rocks, its lamp turning.
    lighthouse(lm, x, y, z, head, parts) {
      const sy = seaY(this), base = Math.max(y, sy - 1);
      const P = [];
      for (let k = 0; k < 6; k++) {
        const a = k * 1.1;
        P.push(at(GK.blob(3 + (k % 3), 2.4, 3, k % 2 ? '#7a7468' : '#8c8478', { seed: k + 3 }), x + Math.cos(a) * 4, base, z + Math.sin(a) * 4));
      }
      const H = 26, n = 7;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        P.push(at(GK.cyl(3.2 - 1.2 * t1, 3.2 - 1.2 * t0, H / n, k % 2 ? '#fff6ea' : '#e8483f', { segs: 14, seed: k + 10, lump: 0.05, hsegs: 1 }), x, base + 1 + (t0 + 0.5 / n) * H, z));
      }
      P.push(at(GK.cyl(2.6, 2.6, 0.4, '#3a3048', { segs: 14, seed: 20, lump: 0 }), x, base + H + 1.2, z));
      P.push(at(GK.torus(2.5, 0.12, '#3a3048', { seed: 21, ts: 16, rs: 3, lump: 0 }), x, base + H + 2.2, z, Math.PI / 2, 0, 0));
      P.push(at(GK.cyl(1.4, 1.4, 2.2, '#fff4c8', { segs: 10, seed: 22, lump: 0 }), x, base + H + 2.6, z));
      P.push(at(GK.cone(1.9, 1.8, '#e8483f', { segs: 10, seed: 23, lump: 0.03 }), x, base + H + 4.6, z));
      P.push(at(GK.blob(0.35, 0.35, 0.35, '#3a3048', { seed: 24, lump: 0 }), x, base + H + 5.6, z));
      for (const g of P) parts.push(g);
      const ly = base + H + 2.6;
      this.glow(x, ly, z, 9, '#fff2b0', 0);
      // the beams: two long soft cones turning round
      const tex = this.texCache.beam || (this.texCache.beam = this.canvasTex(32, 64, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, 64);
        gr.addColorStop(0, 'rgba(255,246,200,0)');
        gr.addColorStop(1, 'rgba(255,246,200,0.55)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 32, 64);
      }));
      const mat = this.matCache.beam || (this.matCache.beam = this.keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true })));
      const cone = new THREE.ConeGeometry(4, 60, 12, 1, true);
      cone.translate(0, -30, 0);
      cone.rotateZ(Math.PI / 2);
      const beam2 = cone.clone().rotateY(Math.PI);
      const beams = new THREE.Mesh(GK.merge([cone, beam2]), mat);
      beams.position.set(x, ly, z);
      this.scene.add(beams);
      this.keep(beams.geometry);
      this.anims.push((t) => {
        beams.rotation.y = t * 0.8;
      });
    },
    // {seg, t, seg1, t1}: the pier: posts and bracing under the deck down to the seabed, lamp
    // posts and life rings along the rails, crates and a bench.
    pier(lm, x, y, z, head, parts) {
      LANDMARKS.bridge.call(this, Object.assign({}, lm, { look: 'wood' }), x, y, z, head, parts);
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main;
      let n = 0;
      for (let s = r.s0 + 10; s < r.s1 - 6; s += 22, n++) {
        for (const side of [-1, 1]) {
          const m = this.frame(p, s, side * (p.point(s, 0).hw + p.point(s, 0).sh + 0.2), 0);
          const P = [];
          P.push(at(GK.cyl(0.14, 0.18, 4.6, '#3a3048', { segs: 6, seed: n, lump: 0 }), 0, 2.3, 0));
          P.push(at(GK.box(0.8, 0.12, 0.12, '#3a3048', { lump: 0 }), 0, 4.5, -0.35 * side));
          P.push(at(GK.blob(0.35, 0.3, 0.35, '#fff4c8', { seed: n + 3, lump: 0 }), 0, 4.25, -0.7 * side));
          if (n % 2 === 0) P.push(at(GK.torus(0.5, 0.15, '#ff4f5a', { seed: n + 4, ts: 12, rs: 5 }), 3, 0.9, 0, 0, 0, 0));
          this.putAt(GK.merge(P), m, this.clayMat, { name: 'landmark' });
          const v = new THREE.Vector3(0, 4.2, -0.7 * side).applyMatrix4(m);
          this.glow(v.x, v.y, v.z, 2.4, '#ffe3a0', 0);
        }
      }
    },
    // {seg, t, text, sub}: the pier's gate: two thick posts wound with rope, a sign board and
    // nautical flags strung over the road.
    piergate(lm) {
      const w = this.track.where(lm), p = w.path;
      const q = p.point(w.s, 0);
      const e = q.hw + q.sh + 0.9, H = 7.6;
      const m = this.frame(p, w.s);
      const P = [];
      for (const zz of [-e, e]) {
        P.push(at(GK.cyl(0.75, 0.85, H + 1, '#8a6440', { segs: 9, seed: zz > 0 ? 3 : 4, lump: 0.06 }), 0, (H + 1) / 2, zz));
        for (let k = 0; k < 4; k++) P.push(at(GK.torus(0.85, 0.16, '#e8d6a8', { seed: 5 + k, ts: 12, rs: 4, lump: 0 }), 0, 1.5 + k * 0.4, zz, Math.PI / 2, 0, 0));
        P.push(at(GK.blob(0.95, 0.5, 0.95, '#ffd166', { seed: 9, lump: 0 }), 0, H + 1.1, zz));
      }
      P.push(at(GK.box(0.6, 0.6, e * 2 + 1.6, '#8a6440', { seed: 10, lump: 0.05 }), 0, H, 0));
      // flags along a line from post to post
      for (let k = 0; k < 12; k++) {
        const zz = -e + ((k + 0.5) / 12) * 2 * e, sag = 1.2 * (1 - Math.pow((2 * (k + 0.5)) / 12 - 1, 2));
        P.push(at(GK.box(0.06, 0.9, 0.7, HUTS[k % HUTS.length], { seed: 20 + k, lump: 0 }), 0, H - 0.9 - sag, zz));
      }
      this.putAt(GK.merge(P), m, this.clayMat, { name: 'landmark' });
      const tex = this.signTexture('dive:gate:' + (lm.text || ''), 512, 160, '#1f8fd0', '#fff6ea', [[lm.text || 'BIG BLUE PIER', 58], ...(lm.sub ? [[lm.sub, 26]] : [])]);
      const sign = this.signGeo(Math.min(2 * e - 3, 14), 3.4);
      sign.translate(0, H + 2.2, 0);
      this.putAt(sign, m, this.signMat(tex), { cast: false });
      this.putAt(at(GK.box(0.4, 3.8, Math.min(2 * e - 3, 14) + 0.5, '#fff6ea', { seed: 30, lump: 0.02 }), 0.25, H + 2.2, 0), m, this.clayMat);
    },
    // {seg, t, seg1, t1, n, seed}: seagulls wheeling over the beach and the pier.
    seagulls(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(lm.seed || 1), n = lm.n || 10;
      const birds = [];
      for (let i = 0; i < n; i++) {
        const pt = p.point(r.s0 + rnd() * (r.s1 - r.s0), (rnd() - 0.5) * 60);
        birds.push({ x: pt.x, y: pt.y + 12 + rnd() * 10, z: pt.z, r: 5 + rnd() * 8, w: (0.35 + rnd() * 0.3) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * TAU, f: 5 + rnd() * 3 });
      }
      const body = GK.merge([
        GK.blob(0.6, 0.32, 0.3, '#ffffff', { seed: 1, lump: 0 }),
        at(GK.blob(0.24, 0.22, 0.22, '#ffffff', { seed: 2, lump: 0 }), 0.55, 0.15, 0),
        at(GK.cone(0.08, 0.3, '#ffb347', { segs: 4, lump: 0 }), 0.85, 0.12, 0, 0, 0, -Math.PI / 2),
        at(GK.cone(0.2, 0.4, '#d8dde6', { segs: 4, lump: 0 }), -0.65, 0.02, 0, 0, 0, Math.PI / 2, [1, 1, 0.4]),
      ]);
      // wings: a shallow V (y grows with |z|), grey with dark tips
      const wing = GK.merge([GK.blob(0.35, 0.05, 1.1, '#d8dde6', { seed: 3, lump: 0, ws: 8, hs: 3 }), at(GK.blob(0.22, 0.05, 0.35, '#3a3048', { seed: 4, lump: 0, ws: 6, hs: 3 }), -0.05, 0, 1.0), at(GK.blob(0.22, 0.05, 0.35, '#3a3048', { seed: 5, lump: 0, ws: 6, hs: 3 }), -0.05, 0, -1.0)]);
      const wp = wing.attributes.position;
      for (let v = 0; v < wp.count; v++) wp.setY(v, wp.getY(v) + Math.abs(wp.getZ(v)) * 0.35);
      wing.translate(0, 0.15, 0);
      const Y = new THREE.Vector3(0, 1, 0);
      flock(this, n, body, wing, (i, t, pos, q) => {
        const b = birds[i], a = b.ph + t * b.w;
        pos.set(b.x + Math.cos(a) * b.r, b.y + Math.sin(t * 0.7 + b.ph) * 0.8, b.z + Math.sin(a) * b.r);
        q.setFromAxisAngle(Y, -(a + (b.w > 0 ? Math.PI / 2 : -Math.PI / 2)));
        return Math.sin(t * b.f + b.ph) > -0.2 ? Math.sin(t * b.f + b.ph) : -0.2;
      });
    },
    // {seg, t, d, s}: a sea stack: a tall pillar of layered rock out of the water, grass on top,
    // foam round its foot.
    seastack(lm, x, y, z, head, parts) {
      const s = lm.s || 1, sy = seaY(this), bot = this.voidY + 3;
      const P = [], cols = ['#8a7a6a', '#7a6c5e', '#9a8a76'];
      const H = 26 * s, top = sy + H;
      for (let k = 0; k < 9; k++) {
        const t = k / 8, yy = U.lerp(bot, top, t), w = (7 - t * 2.5) * s * (0.9 + 0.2 * Math.sin(k * 2.1));
        P.push(at(GK.blob(w, (top - bot) / 8, w * 0.85, cols[k % 3], { seed: k + 3, lump: 1.2 }), x + Math.sin(k) * 0.8, yy, z + Math.cos(k * 1.3) * 0.8));
      }
      P.push(at(GK.blob(4.6 * s, 1.2, 4.2 * s, '#6fae4a', { seed: 20, lump: 0.5 }), x, top + 2.2, z));
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3;
        P.push(at(GK.cone(0.3, 1.6, '#8aa84e', { segs: 4, seed: 21 + k, lump: 0 }), x + Math.cos(a) * 3 * s, top + 3.2, z + Math.sin(a) * 3 * s));
      }
      P.push(at(GK.torus(7.6 * s, 0.6, '#f2fbff', { seed: 30, ts: 18, rs: 4, lump: 0.3 }), x, sy + 0.1, z, Math.PI / 2, 0, 0));
      for (const g of P) parts.push(g);
    },
    // {path: 'cave', u}: Smugglers' Cave: a rock island the hidden lane runs through, lanterns
    // hanging inside, crates and barrels on the ledges.
    seacave(lm) {
      const p = this.track.byId[lm.path];
      if (!p) return;
      // the rock may not reach the main lane: the tunnel covers the stretch that clears it
      const m = this.track.main, R = (i) => p.hw[i] + p.sh[i] + 1.0, Hh = (i) => R(i) * 0.95 + 1.5;
      const clear = (i) => {
        let bd = Infinity;
        for (let j = 0; j < m.n; j += 2) bd = Math.min(bd, Math.hypot(m.x[j] - p.x[i], m.z[j] - p.z[i]) - m.hw[j] - m.sh[j]);
        return bd;
      };
      const ids = [];
      for (let i = 4; i <= p.n - 4; i++) if (clear(i) > R(i) + 3.2) ids.push(i);
      if (ids.length < 3) return;
      const mat = this.matCache['tube-seacave'] || (this.matCache['tube-seacave'] = this.keep(Clay3D.material({ vertexColors: true, wobble: 0.03, freq: 0.9, bump: false, emissive: '#3a5060', emissiveIntensity: 0.5, rough: 0.8 })));
      for (let a = 0; a < ids.length - 1; a += 60) {
        const part = ids.slice(a, Math.min(ids.length, a + 61));
        this.put(this.tubeGeo(p, part, { R, H: Hh, thick: 2.2, lump: 1.6, mound: 9, inner: '#6a6470', outer: '#7e766a' }), mat, { far: true, name: 'seacave' });
      }
      const P = [], v = {};
      // the stack the cave runs through: layered rock rising over the tunnel, grass on top
      const im = ids[Math.floor(ids.length / 2)], top = this.gp(p, im, 0, Hh(im) + 9);
      const cols = ['#8a7a6a', '#7a6c5e', '#9a8a76'];
      for (let k = 0; k < 6; k++) P.push(at(GK.blob(6.5 - k * 0.7, 3.2, 5.5 - k * 0.5, cols[k % 3], { seed: 50 + k, lump: 1.0 }), top.x + Math.sin(k) * 0.8, top.y + k * 2.6, top.z + Math.cos(k) * 0.8));
      P.push(at(GK.blob(3.6, 1.0, 3.2, '#6fae4a', { seed: 60, lump: 0.4 }), top.x, top.y + 16.2, top.z));
      // rocks and foam at the mouths
      for (const i of [ids[0], ids[ids.length - 1]]) {
        for (const side of [-1, 1]) {
          this.gp(p, i, side * (R(i) + 1.5), 0, v);
          P.push(at(GK.blob(2.6, 3.5, 2.4, cols[(i + side) & 1], { seed: i + side, lump: 0.8 }), v.x, v.y + 1, v.z));
          P.push(at(GK.blob(2.2, 0.35, 1.8, '#f2fbff', { seed: i + side + 5, lump: 0.2 }), v.x, this.seaY + 0.15, v.z));
        }
      }
      for (let k = 0; k < ids.length; k += 9) {
        const i = ids[k];
        this.gp(p, i, 0, Hh(i) - 1.6, v);
        P.push(at(GK.cyl(0.03, 0.03, 1.2, '#3a3048', { segs: 3, lump: 0 }), v.x, v.y + 0.9, v.z));
        P.push(at(GK.box(0.5, 0.7, 0.5, '#3a3048', { seed: k, r: 0.1 }), v.x, v.y, v.z));
        P.push(at(GK.blob(0.22, 0.3, 0.22, '#ffd98a', { seed: k + 1, lump: 0 }), v.x, v.y, v.z));
        this.glow(v.x, v.y, v.z, 3.2, '#ffc070', 2);
        if (k % 18 === 0) {
          const side = k % 36 ? 1 : -1;
          this.gp(p, i, side * (R(i) - 0.6), 0, v);
          P.push(at(GK.box(1.2, 1.0, 1.2, '#8a6440', { seed: k + 2 }), v.x, v.y + 0.5, v.z));
          P.push(at(GK.cyl(0.5, 0.5, 1.2, '#6b4a3a', { segs: 8, seed: k + 3 }), v.x + 1.0, v.y + 0.6, v.z + 0.6));
          P.push(at(GK.blob(0.5, 0.3, 0.4, '#ffd166', { seed: k + 4, lump: 0.05 }), v.x, v.y + 1.2, v.z));
        }
      }
      this.put(GK.merge(P), this.clayMat, { name: 'landmark' });
    },
    // {seg, t, d, far}: a sailboat bobbing at anchor, its striped sail up.
    sailboat(lm, x, y, z, head) {
      const sy = seaY(this), P = [];
      const hull = GK.blob(4.2, 1.3, 1.6, '#fff6ea', { seed: 3, lump: 0.05 });
      const hp = hull.attributes.position;
      for (let v = 0; v < hp.count; v++) if (hp.getY(v) > 0.3) hp.setY(v, 0.3 + (hp.getY(v) - 0.3) * 0.2);
      P.push(at(hull, 0, 0, 0));
      P.push(at(GK.box(8.2, 0.3, 0.2, '#1f8fd0', { lump: 0 }), 0, 0.1, 1.3));
      P.push(at(GK.box(8.2, 0.3, 0.2, '#1f8fd0', { lump: 0 }), 0, 0.1, -1.3));
      P.push(at(GK.cyl(0.12, 0.15, 11, '#8a6440', { segs: 5, lump: 0 }), 0.4, 5.6, 0));
      // the sail: a triangle in stripes
      const verts = [], cols = [], idx = [];
      const cs = [new THREE.Color('#fff6ea'), new THREE.Color('#ff6f91')];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5, c = cs[k % 2];
        verts.push(0.55, 1.2 + t * 9.5, 0, 0.55 + (1 - t) * 4.2, 1.2 + t * 9.5 * 0.92, 0);
        cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
        if (k) idx.push(k * 2 - 2, k * 2, k * 2 - 1, k * 2 - 1, k * 2, k * 2 + 1);
      }
      const sail = this.geo(verts, cols, idx);
      const boat = new THREE.Group();
      boat.add(new THREE.Mesh(GK.merge(P), this.clayMat));
      boat.add(new THREE.Mesh(sail, this.sheetMat));
      boat.position.set(x, sy - 0.2, z);
      boat.rotation.y = -head + 0.6;
      this.scene.add(boat);
      const ph = x * 0.1;
      this.anims.push((t) => {
        boat.position.y = sy - 0.2 + Math.sin(t * 1.1 + ph) * 0.35;
        boat.rotation.z = Math.sin(t * 0.9 + ph) * 0.06;
        boat.rotation.x = Math.sin(t * 0.7 + ph) * 0.04;
      });
    },
    // {seg, t, d, far}: a little palm island far out: a sandbar, palms, a hut, rocks.
    island(lm, x, y, z, head, parts) {
      const sy = seaY(this), P = [], rnd = U.rng(17);
      P.push(at(GK.blob(26, 4, 18, '#efd9a0', { seed: 3, lump: 1.2 }), 0, sy - 1.5, 0));
      P.push(at(GK.blob(14, 3, 10, '#6fae4a', { seed: 4, lump: 1 }), -3, sy + 0.8, 0));
      for (let k = 0; k < 5; k++) K.palm(P, -10 + k * 5, sy + 1.6, (rnd() - 0.5) * 8, 9 + rnd() * 5, rnd() * TAU, 40 + k * 10, rnd);
      P.push(at(GK.box(5, 3.4, 4, '#ff9a4a', { seed: 5 }), 7, sy + 3.2, 3));
      P.push(at(GK.cone(4.2, 2.4, '#e6bf6a', { segs: 4, seed: 6 }), 7, sy + 6.1, 3, 0, Math.PI / 4, 0));
      P.push(at(GK.torus(27, 0.8, '#f2fbff', { seed: 7, ts: 24, rs: 4, lump: 0.3 }), 0, sy + 0.1, 0, Math.PI / 2, 0, 0, [1, 0.68, 1]));
      for (const g of P) parts.push(at(g, x, 0, z, 0, -head, 0));
    },
    // {seg, t}: the giant wave over the last ramp of the sea: a wall of water that rises out of the
    // swell, curls right over the road and breaks in foam: the racers fly off its face into the dive.
    bigwave(lm) {
      const T = this.track, p = T.main;
      const sR = T.segS(lm.seg, lm.t || 0);
      const s0 = sR - 46, s1 = sR + 16, sy = seaY(this);
      const verts = [], cols = [], idx = [];
      const A = 15; // profile points from the right-hand foot over the top to the hanging lip
      const deep = new THREE.Color('#0f6fb0'), mid = new THREE.Color('#2fb6e6'), pale = new THREE.Color('#bff3ff'), foam = new THREE.Color('#ffffff');
      const rows = Math.ceil((s1 - s0) / 1.5);
      const pt = {};
      for (let r = 0; r <= rows; r++) {
        const u = r / rows, s = s0 + (s1 - s0) * u;
        p.point(s, 0, pt);
        // the wave grows out of the sea toward the ramp, then stands curled over it
        const grow = U.clamp((s - s0) / 34, 0, 1), g2 = grow * grow * (3 - 2 * grow);
        const R = 11 + 3 * g2, reach = 0.25 + 0.95 * g2; // how far round the curl goes (x pi)
        for (let k = 0; k <= A; k++) {
          const a = (k / A) * Math.PI * reach;
          // right foot (a = 0) up and over to the left; the lip drops a little
          const d = Math.cos(a) * R * (k === 0 ? 1.15 : 1), h = Math.sin(a) * R * 1.05 - (a > Math.PI * 0.85 ? (a - Math.PI * 0.85) * 4 : 0);
          verts.push(pt.x + pt.nx * d, sy + Math.max(-0.5, h) - 0.3, pt.z + pt.nz * d);
          const t = k / A;
          const c = t < 0.4 ? deep.clone().lerp(mid, t / 0.4) : t < 0.8 ? mid.clone().lerp(pale, (t - 0.4) / 0.4) : pale.clone().lerp(foam, (t - 0.8) / 0.2);
          const n = (U.hash2(r, k, 3) - 0.5) * 0.06;
          cols.push(c.r + n, c.g + n, c.b + n);
        }
        if (r > 0) {
          const r0 = (r - 1) * (A + 1), r1 = r * (A + 1);
          for (let k = 0; k < A; k++) idx.push(r0 + k, r1 + k, r0 + k + 1, r0 + k + 1, r1 + k, r1 + k + 1);
        }
      }
      const mat = this.matCache.bigwave || (this.matCache.bigwave = this.keep(Clay3D.material({ vertexColors: true, wobble: 0.08, freq: 0.6, bump: false, rough: 0.25, rim: 0.5, side: THREE.DoubleSide, emissive: '#1a6a9a', emissiveIntensity: 0.25 })));
      this.put(this.geo(verts, cols, idx), mat, { far: true, cast: false, name: 'bigwave' });
      // foam along the lip and spray clouds at the foot, swaying
      const F = [];
      for (let s = s0 + 20; s < s1; s += 1.6) {
        p.point(s, 0, pt);
        const R = 14, a = Math.PI * 1.15;
        const d = Math.cos(a) * R, h = Math.sin(a) * R * 1.05 + 1.2;
        F.push(at(GK.blob(1.4, 1.0, 1.2, '#ffffff', { seed: s | 0, lump: 0.3 }), pt.x + pt.nx * d, sy + Math.max(h, 8) , pt.z + pt.nz * d));
        F.push(at(GK.blob(1.6, 0.9, 1.4, '#f2fbff', { seed: (s | 0) + 1, lump: 0.3 }), pt.x + pt.nx * (R + 1), sy + 0.6, pt.z + pt.nz * (R + 1)));
      }
      const foamMesh = new THREE.Mesh(GK.merge(F), this.clayMat);
      this.scene.add(foamMesh);
      this.keep(foamMesh.geometry);
      this.anims.push((t) => {
        foamMesh.position.y = Math.sin(t * 2.2) * 0.25;
      });
      const c = p.point(sR, 0);
      this.glow(c.x, sy + 13, c.z, 12, '#e8fbff', 3);
    },
    // {seg, t, seg1, t1}: the finish island: palms, huts, bunting and balloons round the last pier.
    finishisle(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(31);
      const P = [];
      let n = 0;
      for (let s = r.s0; s < r.s1; s += 9, n++) {
        for (const side of [-1, 1]) {
          const pt = p.point(s, side * (p.point(s, 0).hw + 6 + rnd() * 10));
          const g0 = this.heightAt(pt.x, pt.z);
          if (g0 === null || g0 < seaY(this) + 0.3) continue;
          if (n % 2 === 0) K.palm(P, pt.x, g0, pt.z, 7 + rnd() * 3, rnd() * TAU, n * 13 + side, rnd);
          else {
            // a balloon bunch on a post
            P.push(at(GK.cyl(0.06, 0.06, 5, '#fff6ea', { segs: 4, lump: 0 }), pt.x, g0 + 2.5, pt.z));
            for (let k = 0; k < 4; k++) P.push(at(GK.blob(0.7, 0.85, 0.7, HUTS[(n + k) % HUTS.length], { seed: n + k, lump: 0 }), pt.x + Math.cos(k * 1.6) * 0.7, g0 + 5.6 + (k % 2) * 0.6, pt.z + Math.sin(k * 1.6) * 0.7));
          }
        }
      }
      this.put(GK.merge(P), this.clayMat, { name: 'landmark' });
    },
  });
})();
