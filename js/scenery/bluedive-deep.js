'use strict';
// Big Blue Dive, under the water (see js/scenery/bluedive.js for the course's road, wall, lamp and
// decor looks): the landmarks of the coral reef and the deep sea.
//   reef:  the coral gate, sunbeams, coral gardens and reef fish, the Bubble Shelf's crack, the
//          hollow coral arch round the first loop, a giant anemone, a sea turtle.
//   deep:  the glass tunnel (TUNNEL_LOOKS.glass) with a whale, sharks and manta rays outside,
//          glowing creatures in the dark, the anglerfish and its false trail, an octopus, the
//          sunken pirate ship, the treasure of Kelp Crevice, the whale skeleton round the double
//          loop, eyes in the dark for the chase, and the light of the surface up the climb.
// Builders are called with this = World3D (see LANDMARKS in world3d.js).
(() => {
  const at = GK.at.bind(GK);
  const K = DiveKit;
  const CORAL = ['#ff8fb8', '#ffb35c', '#c48af0', '#ff6f91', '#ffd166', '#7fd0c0'];

  // soft vertical light shafts (additive), from y0 down to y1, in one merged geometry
  function beamMat(world) {
    if (world.matCache.sunbeam) return world.matCache.sunbeam;
    const tex = world.canvasTex(32, 128, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, 'rgba(255,255,255,0.75)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 32, 128);
      const sx = g.createLinearGradient(0, 0, 32, 0);
      sx.addColorStop(0, 'rgba(0,0,0,1)');
      sx.addColorStop(0.5, 'rgba(0,0,0,0)');
      sx.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = sx;
      g.fillRect(0, 0, 32, 128);
    }, { clamp: true });
    const mat = world.keep(new THREE.MeshBasicMaterial({ map: tex, color: '#dff8ff', transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true }));
    world.anims.push((t) => {
      mat.opacity = 0.32 + 0.1 * Math.sin(t * 0.7) + 0.05 * Math.sin(t * 1.9);
    });
    return (world.matCache.sunbeam = mat);
  }
  function beam(x, z, y0, y1, w, lean, rot) {
    const P = [];
    for (const a of [0, Math.PI / 2]) {
      const g = new THREE.PlaneGeometry(w, y0 - y1);
      g.rotateY(a + rot);
      g.translate(0, (y0 + y1) / 2, 0);
      // lean: the top shifted toward the sun
      const pos = g.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const t = (pos.getY(v) - y1) / (y0 - y1);
        pos.setX(v, pos.getX(v) + lean * t);
      }
      P.push(g);
    }
    for (const g of P) g.translate(x, 0, z);
    return P;
  }

  // a swimming crowd (instanced: one draw call): n copies of geo posed by place(i, t, pos, q, sc)
  function swimmers(world, n, geo, mat, place) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false;
    world.scene.add(m);
    world.keep(geo);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4();
    world.anims.push((t) => {
      for (let i = 0; i < n; i++) {
        sc.set(1, 1, 1);
        place(i, t, pos, q, sc);
        M.compose(pos, q, sc);
        m.setMatrixAt(i, M);
      }
      m.instanceMatrix.needsUpdate = true;
    });
    return m;
  }
  const Y = new THREE.Vector3(0, 1, 0);

  // ---------------------------------------------------------------- the glass tunnel
  TUNNEL_LOOKS.glass = function (p, ids, tu) {
    const R = (i) => tu.R(i) - 0.2, H = (i) => R(i) * 0.82 + 2;
    const glass = K.glassMat(this, { opacity: 0.16, color: '#cff6ff', emissive: '#1a5a7a' });
    for (let a = 0; a < ids.length - 1; a += 60) {
      const part = ids.slice(a, Math.min(ids.length, a + 61));
      this.put(this.tubeGeo(p, part, { R, H, thick: 0.12, lump: 0, inner: '#dff8ff', outer: '#bfefff', steps: 16 }), glass, { far: true, cast: false, receive: false, name: 'glass' });
    }
    // steel ribs every few units, a lit spine along the top
    const steelMat = this.matCache['dive-steel'] || (this.matCache['dive-steel'] = this.keep(Clay3D.material({ vertexColors: true, wobble: 0, rim: 0.3, rough: 0.35, metal: 0.4, bump: false, emissive: '#22384a', emissiveIntensity: 0.5 })));
    const v = {};
    for (let r = 0; r < ids.length - 2; r += 9) {
      const part = [ids[r], ids[r + 1], ids[Math.min(ids.length - 1, r + 2)]];
      this.put(this.tubeGeo(p, part, { R: (i) => R(i) + 0.05, H: (i) => H(i) + 0.05, thick: 0.35, lump: 0, inner: '#7a8aa0', outer: '#56657a', steps: 16 }), steelMat, { far: true, cast: false, name: 'glass' });
      const i = ids[r];
      this.gp(p, i, 0, H(i) - 0.3, v);
      this.glow(v.x, v.y, v.z, 3, '#9ff6ff', 0);
    }
    // a glowing strip along both sides of the floor
    for (const side of [-1, 1]) this.put(this.strip(p, p.s[ids[0]], p.s[ids[ids.length - 1]], side * (R(ids[0]) - 0.55), side * (R(ids[0]) - 0.25), 0.12, { step: 2 }), this.neonMat, { cast: false, receive: false, name: 'glass' });
  };

  Object.assign(LANDMARKS, {
    // ---------------------------------------------------------------- the reef
    // {seg, t}: a gate of coral over the road where the reef begins.
    reefgate(lm) {
      const w = this.track.where(lm), p = w.path;
      const q = p.point(w.s, 0);
      const e = q.hw + q.sh + 1.5, H = 10;
      const m = this.frame(p, w.s);
      const P = [];
      const rnd = U.rng(5);
      for (let k = 0; k <= 30; k++) {
        const a = (k / 30) * Math.PI;
        const zz = -Math.cos(a) * e, y = Math.sin(a) * H;
        const r = 1.4 + rnd() * 0.9 + (k < 4 || k > 26 ? 0.8 : 0);
        P.push(at(GK.blob(r, r * 0.9, r, CORAL[k % CORAL.length], { seed: k, lump: 0.25 }), (rnd() - 0.5) * 0.8, y, zz));
        if (k % 4 === 1) P.push(at(GK.cone(0.3, 1.6, CORAL[(k + 2) % CORAL.length], { segs: 5, seed: k + 40, lump: 0 }), 0, y + r, zz, 0, 0, (rnd() - 0.5) * 0.6));
      }
      // fans and tube coral on its shoulders
      for (const zz of [-e, e]) {
        P.push(at(GK.blob(2.2, 1.8, 0.15, '#b06ad8', { seed: zz > 0 ? 60 : 61, lump: 0.05 }), 0.5, 5.5, zz * 0.92));
        for (let k = 0; k < 4; k++) P.push(at(GK.cyl(0.3, 0.35, 1.5 + k * 0.4, '#ffd166', { segs: 7, open: true, seed: 70 + k, lump: 0 }), -0.8 + k * 0.5, 1.6 + k * 0.4, zz * 1.05));
      }
      this.putAt(GK.merge(P), m, this.clayMat, { name: 'landmark' });
    },
    // {seg, t, seg1, t1, every, seed}: shafts of sunlight slanting down through the water.
    sunbeams(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(lm.seed || 3), top = this.seaY;
      const P = [];
      for (let s = r.s0; s < r.s1; s += lm.every || 28) {
        for (let k = 0; k < 2; k++) {
          const pt = p.point(s + rnd() * 10, (rnd() - 0.5) * 70);
          P.push(...beam(pt.x, pt.z, top, pt.y - 4, 3 + rnd() * 5, 6 + rnd() * 4, rnd() * TAU));
        }
      }
      this.put(GK.merge(P), beamMat(this), { cast: false, receive: false, name: 'sunbeams' });
    },
    // {seg, t, seg1, t1, every, off: [min, max], seed}: coral gardens beside the road and the fish
    // that live in them.
    reef(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(lm.seed || 7), off = lm.off || [4, 30];
      const kinds = ['brain', 'fan', 'staghorn', 'tubecoral', 'anemonebed', 'staghorn', 'fan', 'reefrock'];
      const cache = {};
      const homes = [];
      for (let s = r.s0; s < r.s1; s += lm.every || 9) {
        const side = rnd() < 0.5 ? -1 : 1;
        const q = p.point(s, 0);
        const d = side * (q.hw + q.sh + off[0] + rnd() * (off[1] - off[0]));
        const pt = p.point(s, d);
        const g0 = this.heightAt(pt.x, pt.z);
        if (g0 === null) continue;
        const kind = kinds[Math.floor(rnd() * kinds.length)], v = Math.floor(rnd() * 3);
        const key = kind + v;
        if (!cache[key]) cache[key] = DECOR_PIECES[kind].call(this, U.rng(v * 7 + 1), v * 11 + 3, this.theme);
        this.stamp(cache[key], pt.x, g0, pt.z, rnd() * TAU, 1.1 + rnd() * 0.9, this.clayMat, { name: 'decor' });
        if (rnd() < 0.3) homes.push({ x: pt.x, y: g0 + 2 + rnd() * 3, z: pt.z, r: 2 + rnd() * 3, w: (0.4 + rnd() * 0.5) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * TAU, c: Math.floor(rnd() * 4) });
      }
      // little reef fish circling their coral
      const per = 4, n = homes.length * per;
      if (!n) return;
      const fishGeo = (() => {
        const P = [];
        K.fish(P, 0, 0, 0, 0.7, '#ffffff', '#ffffff', 9);
        return GK.merge(P);
      })();
      const cols = ['#ffd84a', '#4fb8ff', '#ff8a4a', '#c48af0'].map((c) => new THREE.Color(c));
      const m = swimmers(this, n, fishGeo, this.clayMat, (i, t, pos, q) => {
        const h = homes[Math.floor(i / per)], j = i % per;
        const a = h.ph + j * 0.5 + t * h.w;
        pos.set(h.x + Math.cos(a) * (h.r + j * 0.3), h.y + Math.sin(t * 1.3 + j) * 0.4 + j * 0.3, h.z + Math.sin(a) * (h.r + j * 0.3));
        q.setFromAxisAngle(Y, -(a + (h.w > 0 ? Math.PI / 2 : -Math.PI / 2)));
      });
      for (let i = 0; i < n; i++) m.setColorAt(i, cols[(homes[Math.floor(i / per)].c + (i % 2)) % 4]);
      m.instanceColor.needsUpdate = true;
    },
    // {path: 'shelf', u}: the crack under the Bubble Shelf: a glowing fissure with bubbles roaring up.
    bubblecrack(lm) {
      const p = this.track.byId[lm.path];
      if (!p) return;
      const P = [], v = {};
      const s0 = p.length * 0.22, s1 = p.length * 0.42;
      for (let s = s0; s < s1; s += 1.2) {
        const i = p.indexAt(s);
        for (const side of [-1, 1]) {
          this.gp(p, i, side * (2.5 + U.hash2(i, side, 3) * 1.5), -5, v);
          P.push(at(GK.blob(1.4, 2.5, 1.2, side > 0 ? '#6a5a6a' : '#7a6a7a', { seed: i + side, lump: 0.4 }), v.x, v.y, v.z));
        }
        this.gp(p, i, 0, -7, v);
        if (Math.round(s) % 3 === 0) this.glow(v.x, v.y + 1, v.z, 4, '#bff6ff', 3);
      }
      this.put(GK.merge(P), this.clayMat, { name: 'landmark' });
      K.bubbles(this, 160, () => {
        const i = p.indexAt(s0 + Math.random() * (s1 - s0));
        this.gp(p, i, (Math.random() - 0.5) * 4, -7, v);
        return [v.x, v.y, v.z];
      }, 18, 6);
    },
    // {loop: 0}: the first loop runs through a hollow coral arch: coral crusts its outside and its
    // edges, and grows in pillars at its feet.
    coralarch(lm) {
      const rail = lm.rail, P = [], G = [];
      const rnd = U.rng(11), hw = rail.hw, v = {};
      for (let u = 0; u <= rail.length; u += 1.1) {
        for (const side of [-1, 1]) {
          rail.point(u, side * (hw + 0.9 + rnd() * 0.5), -0.3 + rnd() * 0.6, v);
          const r = 0.7 + rnd() * 0.8;
          P.push(at(GK.blob(r, r, r, CORAL[Math.floor(rnd() * CORAL.length)], { seed: (u * 10) | 0, lump: 0.25 }), v.x, v.y, v.z));
          if (rnd() < 0.35) {
            rail.point(u, side * (hw + 1.6), 0.8, v);
            G.push(at(GK.blob(0.3, 0.3, 0.3, '#fff3b0', { seed: 5, lump: 0 }), v.x, v.y, v.z));
          }
        }
        // the crust round the outside
        const r = 1.2 + rnd() * 1.2;
        rail.point(u, (rnd() - 0.5) * hw * 1.6, -r - 0.5, v);
        P.push(at(GK.blob(r, r, r, rnd() < 0.5 ? '#c96a9a' : '#e8a070', { seed: (u * 7) | 0, lump: 0.35 }), v.x, v.y, v.z));
      }
      // pillars at the feet
      for (const u of [0, rail.length]) {
        for (const side of [-1, 1]) {
          rail.point(u, side * (hw + 3), 0, v);
          for (let k = 0; k < 4; k++) P.push(at(GK.blob(2.2 - k * 0.3, 1.6, 2.2 - k * 0.3, CORAL[(k + (side > 0 ? 0 : 3)) % CORAL.length], { seed: k + (u | 0), lump: 0.3 }), v.x, v.y + k * 2.4, v.z));
        }
      }
      this.put(GK.merge(P), this.clayMat, { far: true, name: 'landmark' });
      if (G.length) this.put(GK.merge(G), this.glowMat, { far: true, cast: false, name: 'landmark' });
    },
    // {seg, t, d}: a giant anemone, its tentacles swaying, two clownfish darting in and out.
    anemone(lm, x, y, z, head, parts) {
      parts.push(at(GK.cyl(3.2, 4, 2.4, '#8a5a7a', { segs: 14, seed: 3, lump: 0.2 }), x, y + 1, z));
      const T = [];
      for (let k = 0; k < 40; k++) {
        const a = (k / 40) * TAU * 3, r = 0.6 + (k / 40) * 2.6, h = 2.4 + (1 - k / 40) * 2;
        T.push(at(GK.cyl(0.12, 0.28, h, k % 2 ? '#ff9ec4' : '#ffc2dc', { segs: 5, seed: k, lump: 0 }), Math.cos(a) * r, h / 2, Math.sin(a) * r, Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3));
        T.push(at(GK.blob(0.22, 0.22, 0.22, '#ffe6f2', { seed: k + 50, lump: 0 }), Math.cos(a) * r * 1.1, h, Math.sin(a) * r * 1.1));
      }
      const tent = new THREE.Mesh(GK.merge(T), this.clayMat);
      tent.position.set(x, y + 2.2, z);
      this.scene.add(tent);
      this.keep(tent.geometry);
      const fishGeo = (() => {
        const P = [];
        K.fish(P, 0, 0, 0, 0.9, '#ff7a2a', '#fff6ea', 4);
        // white bands
        P.push(at(GK.blob(0.1, 0.25, 0.17, '#ffffff', { lump: 0 }), 0.15, 0, 0));
        P.push(at(GK.blob(0.1, 0.22, 0.15, '#ffffff', { lump: 0 }), -0.25, 0, 0));
        return GK.merge(P);
      })();
      swimmers(this, 2, fishGeo, this.clayMat, (i, t, pos, q) => {
        const a = t * (0.9 + i * 0.3) + i * 3;
        pos.set(x + Math.cos(a) * (2.5 + Math.sin(t * 1.7 + i) * 1.2), y + 5 + Math.sin(t * 2 + i) * 0.8, z + Math.sin(a) * (2.5 + Math.sin(t * 1.7 + i) * 1.2));
        q.setFromAxisAngle(Y, -(a + Math.PI / 2));
      });
      this.anims.push((t) => {
        tent.rotation.set(Math.sin(t * 0.9) * 0.05, t * 0.05, Math.cos(t * 0.7) * 0.05);
      });
    },
    // {seg, t, d, h}: a sea turtle gliding in slow circles over the reef.
    turtle(lm, x, y, z) {
      const P = [];
      P.push(at(GK.blob(2.2, 0.8, 1.8, '#6a8a4a', { seed: 3, lump: 0.1 }), 0, 0.2, 0));
      for (let k = 0; k < 7; k++) P.push(at(GK.blob(0.6, 0.25, 0.5, '#8aa85a', { seed: 4 + k, lump: 0.05 }), -1 + (k % 3), 0.75, -0.8 + Math.floor(k / 3) * 0.8));
      P.push(at(GK.blob(1.8, 0.4, 1.5, '#e8d8a0', { seed: 12, lump: 0 }), 0, -0.25, 0));
      P.push(at(GK.blob(0.7, 0.55, 0.55, '#9ab86a', { seed: 13, lump: 0.02 }), 2.6, 0.3, 0));
      for (const s of [-1, 1]) P.push(at(GK.blob(0.12, 0.12, 0.1, '#1b1726', { lump: 0 }), 3.0, 0.5, s * 0.35));
      const body = new THREE.Mesh(GK.merge(P), this.clayMat);
      const fl = [];
      for (const s of [-1, 1]) fl.push(at(GK.blob(1.6, 0.12, 0.5, '#9ab86a', { seed: 20, lump: 0 }), 1.0, 0, s * 2.2, 0, s * 0.5, 0));
      const front = new THREE.Mesh(GK.merge(fl), this.clayMat);
      const grp = new THREE.Group();
      grp.add(body, front);
      this.scene.add(grp);
      const cy = y + (lm.h || 10);
      this.anims.push((t) => {
        const a = t * 0.12;
        grp.position.set(x + Math.cos(a) * 18, cy + Math.sin(t * 0.5) * 1.5, z + Math.sin(a) * 18);
        grp.rotation.set(0, -(a + Math.PI / 2), Math.sin(t * 0.5) * 0.08);
        front.scale.y = Math.sin(t * 1.6);
      });
    },

    // ---------------------------------------------------------------- the deep
    // {seg, t, d, h}: a whale swimming slowly along beside the glass tunnel.
    whale(lm, x, y, z, head) {
      const L = 30, P = [], skin = '#3a5a7a', belly = '#b8c8d8';
      P.push(GK.blob(L / 2, 4.2, 4.6, skin, { seed: 3, lump: 0.25, ws: 20, hs: 12 }));
      // the pleated throat: pale grooves under the head
      for (let k = 0; k < 6; k++) P.push(at(GK.blob(5, 0.35, 0.5, belly, { seed: 4 + k, lump: 0 }), 7, -3.6 + k * 0.1, -2.5 + k, 0, 0, 0.05));
      P.push(at(GK.blob(7, 2.2, 3.2, belly, { seed: 12, lump: 0 }), 6, -2.6, 0));
      for (const s of [-1, 1]) {
        P.push(at(GK.blob(4.5, 0.4, 1.2, skin, { seed: 13, lump: 0.05 }), 4, -2.5, s * 5, s * 0.6, s * 0.4, -0.3));
        P.push(at(GK.blob(0.4, 0.4, 0.3, '#1b1726', { seed: 14, lump: 0 }), 11, -0.6, s * 3.3));
      }
      P.push(at(GK.cone(1.2, 2, skin, { segs: 5, seed: 15, lump: 0 }), -7, 4.4, 0, 0, 0, 0.5, [1, 1, 0.4]));
      const body = new THREE.Mesh(GK.merge(P), this.clayMat);
      const tail = new THREE.Group();
      tail.position.x = -L / 2 + 1;
      const tp = [at(GK.cyl(1.5, 2.6, 6, skin, { segs: 8, seed: 16 }), -3, 0, 0, 0, 0, Math.PI / 2), at(GK.blob(1.6, 0.4, 5.5, skin, { seed: 17, lump: 0.05 }), -6.6, 0, 0)];
      tail.add(new THREE.Mesh(GK.merge(tp), this.clayMat));
      const grp = new THREE.Group();
      grp.add(body, tail);
      this.scene.add(grp);
      const cy = y + (lm.h || 14), tx = Math.cos(head), tz = Math.sin(head);
      this.anims.push((t) => {
        // up and down the tunnel's length on a slow loop, turning at each end
        const c = t / 60, u = c - Math.floor(c), dir = u < 0.5 ? 1 : -1;
        const w = u < 0.5 ? u * 2 : 2 - u * 2, a = (w - 0.5) * 120;
        grp.position.set(x + tx * a, cy + Math.sin(t * 0.3) * 2, z + tz * a);
        grp.rotation.set(0, -head + (dir > 0 ? 0 : Math.PI), Math.sin(t * 0.6) * 0.05);
        tail.rotation.z = Math.sin(t * 1.2) * 0.3;
      });
    },
    // {seg, t, seg1, t1, n, seed}: sharks circling round the glass tunnel.
    sharks(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(lm.seed || 4), n = lm.n || 5;
      const P = [], skin = '#7a8a9a';
      P.push(GK.blob(2.6, 0.75, 0.8, skin, { seed: 3, lump: 0.03 }));
      P.push(at(GK.blob(2.0, 0.45, 0.6, '#e8ecf0', { seed: 4, lump: 0 }), 0.3, -0.4, 0));
      P.push(at(GK.cone(0.6, 1.4, skin, { segs: 4, seed: 5, lump: 0 }), -0.2, 1.1, 0, 0, 0, -0.4, [1, 1, 0.3]));
      P.push(at(GK.cone(0.7, 1.8, skin, { segs: 4, seed: 6, lump: 0 }), -2.9, 0.3, 0, 0, 0, 0.9, [1, 1, 0.3]));
      P.push(at(GK.cone(0.5, 1.2, skin, { segs: 4, seed: 7, lump: 0 }), -2.8, -0.4, 0, 0, 0, 2.3, [1, 1, 0.3]));
      for (const s of [-1, 1]) {
        P.push(at(GK.blob(0.9, 0.1, 0.5, skin, { seed: 8, lump: 0 }), 0.4, -0.4, s * 0.9, s * 0.4, s * 0.5, 0));
        P.push(at(GK.blob(0.1, 0.1, 0.08, '#1b1726', { lump: 0 }), 1.9, 0.15, s * 0.45));
      }
      const geo = GK.merge(P);
      const sharks = [];
      for (let i = 0; i < n; i++) {
        const pt = p.point(r.s0 + ((i + 0.5) / n) * (r.s1 - r.s0), 0);
        sharks.push({ x: pt.x, y: pt.y + 4 + rnd() * 10, z: pt.z, R: 19 + rnd() * 8, w: (0.18 + rnd() * 0.1) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * TAU });
      }
      swimmers(this, n, geo, this.clayMat, (i, t, pos, q) => {
        const s = sharks[i], a = s.ph + t * s.w;
        pos.set(s.x + Math.cos(a) * s.R, s.y + Math.sin(t * 0.4 + s.ph) * 2, s.z + Math.sin(a) * s.R);
        q.setFromAxisAngle(Y, -(a + (s.w > 0 ? Math.PI / 2 : -Math.PI / 2)) + Math.sin(t * 3 + s.ph) * 0.12);
      });
    },
    // {seg, t, seg1, t1, n, seed}: manta rays gliding overhead, flapping slowly.
    mantas(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(lm.seed || 9), n = lm.n || 3;
      const body = GK.merge([GK.blob(1.6, 0.4, 1.2, '#2a3444', { seed: 3, lump: 0.03 }), at(GK.cone(0.08, 3, '#2a3444', { segs: 4, lump: 0 }), -2.6, 0, 0, 0, 0, Math.PI / 2), at(GK.blob(1.3, 0.2, 0.9, '#e8ecf0', { seed: 4, lump: 0 }), 0, -0.2, 0)]);
      const wing = GK.blob(1.2, 0.18, 3.6, '#2a3444', { seed: 5, lump: 0.02, ws: 10, hs: 4 });
      const wp = wing.attributes.position;
      for (let v = 0; v < wp.count; v++) {
        wp.setX(v, wp.getX(v) - Math.abs(wp.getZ(v)) * 0.25);
        wp.setY(v, wp.getY(v) + Math.abs(wp.getZ(v)) * 0.25);
      }
      const ms = [];
      for (let i = 0; i < n; i++) {
        const pt = p.point(r.s0 + rnd() * (r.s1 - r.s0), (rnd() - 0.5) * 30);
        ms.push({ x: pt.x, y: pt.y + 15 + rnd() * 6, z: pt.z, R: 26 + rnd() * 14, w: 0.08 + rnd() * 0.05, ph: rnd() * TAU });
      }
      K.flock(this, n, body, wing, (i, t, pos, q) => {
        const m = ms[i], a = m.ph + t * m.w;
        pos.set(m.x + Math.cos(a) * m.R, m.y + Math.sin(t * 0.3 + i) * 1.5, m.z + Math.sin(a) * m.R * 0.6);
        q.setFromAxisAngle(Y, -(a + Math.PI / 2));
        return Math.sin(t * 1.3 + m.ph);
      });
    },
    // {seg, t, seg1, t1, every, off, seed}: glowing life in the dark: lantern jellies drifting,
    // glowing anemones on the rocks.
    glowlife(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(lm.seed || 13), off = lm.off || [5, 34];
      const P = [], G = [];
      const glows = ['#7ff6ff', '#9f8aff', '#ff7ad8', '#7affc0'];
      for (let s = r.s0; s < r.s1; s += lm.every || 12) {
        const side = rnd() < 0.5 ? -1 : 1, q = p.point(s, 0);
        const pt = p.point(s, side * (q.hw + q.sh + off[0] + rnd() * (off[1] - off[0])));
        const g0 = this.heightAt(pt.x, pt.z), y = g0 === null ? pt.y - 2 : g0;
        const col = glows[Math.floor(rnd() * glows.length)];
        if (rnd() < 0.5) {
          // a lantern jelly hanging in the water
          const h = y + 3 + rnd() * 7;
          G.push(at(GK.blob(0.7, 0.5, 0.7, col, { seed: (s | 0) + 1, lump: 0 }), pt.x, h, pt.z));
          for (let k = 0; k < 4; k++) G.push(at(GK.cyl(0.04, 0.03, 1.6, col, { segs: 3, lump: 0 }), pt.x + Math.cos(k * 1.6) * 0.35, h - 1.0, pt.z + Math.sin(k * 1.6) * 0.35));
          this.glow(pt.x, h, pt.z, 3, col, 3);
        } else {
          // a glowing anemone on a rock
          P.push(at(GK.blob(1.2, 0.8, 1.1, '#262d3b', { seed: s | 0, lump: 0.3 }), pt.x, y + 0.3, pt.z));
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * TAU;
            G.push(at(GK.cyl(0.06, 0.12, 1.1, col, { segs: 4, lump: 0 }), pt.x + Math.cos(a) * 0.4, y + 1.4, pt.z + Math.sin(a) * 0.4, Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4));
          }
          this.glow(pt.x, y + 1.6, pt.z, 2.4, col, 3);
        }
      }
      if (P.length) this.put(GK.merge(P), this.clayMat, { name: 'decor' });
      if (G.length) this.put(GK.merge(G), this.glowMat, { cast: false, name: 'decor' });
    },
    // {seg, t, d}: the anglerfish: a monster in the dark off the outside of the bend, its glowing
    // lure at the end of a trail of lights that look just like the road's edge markers, and lead
    // straight off the edge into its mouth. (Its teeth and eyes glow too, if you look.)
    angler(lm, x, y, z, head) {
      const T = this.track, p = T.main;
      const s0 = T.segS(lm.seg, 0) - 6;
      const a0 = p.point(s0, 0);
      const fy = y + 4;
      // the fish
      const P = [], G = [], skin = '#2a2230';
      P.push(at(GK.blob(5, 4, 4.2, skin, { seed: 3, lump: 0.4 }), 0, 0, 0));
      P.push(at(GK.blob(3, 1.2, 3.4, '#3a2a3a', { seed: 4, lump: 0.2 }), 3.5, -2.2, 0));
      P.push(at(GK.blob(2.6, 0.5, 2.8, '#6a1a2a', { seed: 5, lump: 0 }), 3.8, -0.8, 0));
      P.push(at(GK.cone(1.5, 3, skin, { segs: 5, seed: 6, lump: 0.2 }), -5.6, 0, 0, 0, 0, Math.PI / 2, [1, 1, 0.3]));
      for (let k = 0; k < 9; k++) {
        const zz = -2.4 + k * 0.6;
        G.push(at(GK.cone(0.18, 1.1, '#f2fff8', { segs: 4, lump: 0 }), 4.9, 0.2, zz, Math.PI, 0, 0));
        G.push(at(GK.cone(0.18, 1.0, '#f2fff8', { segs: 4, lump: 0 }), 4.6, -1.5, zz));
      }
      for (const s of [-1, 1]) G.push(at(GK.blob(0.5, 0.5, 0.4, '#d8ff7a', { seed: 7, lump: 0 }), 2.6, 2.2, s * 2.6));
      // the stalk arching forward over its head to the lure
      const pts = [[1, 3.6, 0], [2.5, 6, 0], [5, 7.2, 0], [7.5, 6.6, 0], [8.6, 5.2, 0]];
      for (let k = 1; k < pts.length; k++) P.push(K.tube(pts[k - 1], pts[k], 0.3 - k * 0.04, 0.26 - k * 0.04, '#3a2a3a', { seed: k + 10, lump: 0.02 }));
      // the fish looks back at the road (toward the end of the false trail)
      const look = Math.atan2(a0.z - z, a0.x - x);
      const m = this.flatFrame(x, fy, z, look);
      this.putAt(GK.merge(P), m, this.clayMat, { name: 'angler' });
      this.putAt(GK.merge(G), m, this.glowMat, { cast: false, name: 'angler' });
      const lure = new THREE.Vector3(8.8, 4.6, 0).applyMatrix4(m);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10), new THREE.MeshBasicMaterial({ color: 0xe8ffff, fog: true }));
      bulb.position.copy(lure);
      this.scene.add(bulb);
      this.glow(lure.x, lure.y, lure.z, 7, '#9ff6ff', 1);
      // the false trail: pairs of lights, spaced and coloured like the road's markers, from the
      // road's edge just before the bend straight out to the lure
      const startD = -(a0.hw - 1);
      const st = p.point(s0, startD);
      const dx = lure.x - st.x, dz = lure.z - st.z, L = Math.hypot(dx, dz);
      const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
      const L2 = [];
      for (let k = 1; k * 4 < L - 3; k++) {
        const t = (k * 4) / L;
        const cx = st.x + dx * t, cz = st.z + dz * t, cy = U.lerp(st.y, lure.y - 2, t * t) + 0.15;
        for (const s of [-1, 1]) {
          const gx = cx + nx * s * 4.2, gz = cz + nz * s * 4.2;
          L2.push(at(GK.blob(0.3, 0.12, 0.3, '#c8fbff', { lump: 0 }), gx, cy, gz));
          this.glow(gx, cy + 0.2, gz, 1.6, '#7ff6ff', 1);
        }
      }
      if (L2.length) this.put(GK.merge(L2), this.glowMat, { cast: false, name: 'angler' });
      this.anims.push((t) => {
        bulb.scale.setScalar(1 + Math.sin(t * 3) * 0.15);
        bulb.position.y = lure.y + Math.sin(t * 1.4) * 0.3;
      });
    },
    // {seg, t, d}: a giant octopus peering over the rocks, arms curled round them (its arms that
    // reach for the road are the 'tentacle' hazards).
    octopus(lm, x, y, z, head, parts) {
      const P = [], skin = '#a8406a', dark = '#7a2a4a';
      P.push(at(GK.blob(5, 6, 5, skin, { seed: 3, lump: 0.3 }), 0, 7, 0));
      P.push(at(GK.blob(4, 2.5, 4.2, skin, { seed: 4, lump: 0.2 }), 0, 2.6, 0));
      for (const s of [-1, 1]) {
        P.push(at(GK.blob(1.4, 1.2, 1.0, '#fff2c8', { seed: 5, lump: 0 }), 3.2, 4, s * 2.2));
        P.push(at(GK.box(0.4, 1.2, 0.5, '#1b1726', { lump: 0, r: 0.15 }), 4.1, 4, s * 2.2));
      }
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.3;
        let px = Math.cos(a) * 3, pz = Math.sin(a) * 3, py = 1.2;
        for (let q = 1; q <= 6; q++) {
          const b = a + q * 0.35;
          const nx = Math.cos(b) * (3 + q * 1.4), nz = Math.sin(b) * (3 + q * 1.4), ny = 0.6 + Math.sin(q) * 0.6;
          P.push(K.tube([px, py, pz], [nx, ny, nz], 0.9 - q * 0.12, 0.8 - q * 0.12, q % 2 ? skin : dark, { seed: k * 7 + q, lump: 0.05 }));
          (px = nx), (py = ny), (pz = nz);
        }
      }
      const toRoad = Math.atan2(-(z - this.track.main.point(this.track.segS(lm.seg, lm.t || 0), 0).z), -(x - this.track.main.point(this.track.segS(lm.seg, lm.t || 0), 0).x));
      for (const g of P) parts.push(at(g, x, y - 1, z, 0, -toRoad, 0));
    },
    // {seg, t, seg1, t1}: the sunken pirate ship: the road runs through its broken middle, between
    // the two halves of the hull (the cannons poke out of their gunports), under its fallen masts.
    wreck(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(21);
      const planks = ['#6b4a34', '#5a3d2c', '#7a5640'].map((c) => new THREE.Color(c));
      // hull sides: a curved wall of planks each side, opening out from the road
      for (const side of [-1, 1]) {
        const verts = [], cols = [], idx = [];
        const prof = [[0, -2], [1.6, 0.5], [2.6, 3], [2.4, 6], [1.4, 8.2], [0.6, 8.6]];
        const rows = Math.ceil((r.s1 - r.s0) / 1);
        const pt = {};
        for (let k = 0; k <= rows; k++) {
          const s = r.s0 + ((r.s1 - r.s0) * k) / rows;
          p.point(s, 0, pt);
          // the hull narrows to the bow and stern at the ends
          const u = k / rows, pinch = Math.sin(Math.PI * Math.min(1, Math.max(0, u * 1.15 - 0.075)));
          const e = pt.hw + pt.sh + 1.2 + (1 - pinch) * -1.5;
          for (let j = 0; j < prof.length; j++) {
            const [o, h] = prof[j];
            const d = side * (e + o * (0.6 + 0.4 * pinch));
            verts.push(pt.x + pt.nx * d, pt.y + h * (0.5 + 0.5 * pinch), pt.z + pt.nz * d);
            const c = planks[(j + (k % 7 === 0 ? 1 : 0)) % 3];
            const n = (U.hash2(k, j, side + 4) - 0.5) * 0.08;
            cols.push(c.r + n, c.g + n, c.b + n);
          }
          if (k > 0) {
            const a = (k - 1) * prof.length, b = k * prof.length;
            for (let j = 0; j < prof.length - 1; j++) {
              if (side > 0) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
              else idx.push(a + j, a + j + 1, b + j, a + j + 1, b + j + 1, b + j);
            }
          }
        }
        this.put(this.geo(verts, cols, idx), this.sheetMat, { far: true, name: 'wreck' });
      }
      const P = [], G = [];
      // deck beams across overhead, barnacles, gunport frames, lanterns
      for (let s = r.s0 + 6; s < r.s1 - 4; s += 9) {
        const m = this.frame(p, s);
        const q = p.point(s, 0), e = q.hw + q.sh + 2;
        if (rnd() < 0.7) P.push(...[at(GK.box(0.7, 0.7, e * 2, '#5a3d2c', { seed: s | 0, lump: 0.08 }), 0, 8.4, 0)].map((g) => g.applyMatrix4(m)));
        const lx = new THREE.Vector3(0, 6.8, (rnd() < 0.5 ? -1 : 1) * (e - 1)).applyMatrix4(m);
        P.push(at(GK.box(0.5, 0.7, 0.5, '#3a3048', { r: 0.1 }), lx.x, lx.y, lx.z));
        G.push(at(GK.blob(0.22, 0.3, 0.22, '#ffd98a', { lump: 0 }), lx.x, lx.y, lx.z));
        this.glow(lx.x, lx.y, lx.z, 3, '#ffc070', 2);
      }
      // the masts, fallen across above the road, and tattered sails hanging from them
      for (const f of [0.3, 0.7]) {
        const s = r.s0 + (r.s1 - r.s0) * f, q = p.point(s, 0);
        const lean = f < 0.5 ? 1 : -1;
        const a = [q.x - q.nx * lean * 16, q.y - 1, q.z - q.nz * lean * 16];
        const b = [q.x + q.nx * lean * 10 + q.tx * 6, q.y + 17, q.z + q.nz * lean * 10 + q.tz * 6];
        P.push(K.tube(a, b, 0.7, 0.5, '#4a3424', { seed: (s | 0) + 1, lump: 0.05 }));
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 2, (a[2] + b[2]) / 2];
        P.push(K.tube([mid[0] - q.tx * 6, mid[1], mid[2] - q.tz * 6], [mid[0] + q.tx * 6, mid[1], mid[2] + q.tz * 6], 0.3, 0.3, '#4a3424', { seed: s | 0 }));
        P.push(at(GK.blob(5, 3.5, 0.15, '#d8ccb0', { seed: (s | 0) + 2, lump: 0.3 }), mid[0], mid[1] - 3.5, mid[2], 0, -Math.atan2(q.tz, q.tx), 0.1));
      }
      // the stern castle at the far end, its windows lit
      const qe = p.point(r.s1 + 3, 0);
      const me = this.frame(p, r.s1 + 3);
      const S = [at(GK.box(5, 9, qe.hw * 2 + 10, '#5a3d2c', { seed: 50, lump: 0.1 }), 4, 9.5, 0)];
      for (let k = -2; k <= 2; k++) S.push(at(GK.box(0.3, 1.4, 1.4, '#ffd98a', { lump: 0 }), 1.4, 9.5, k * 2.6));
      this.putAt(GK.merge(S), me, this.clayMat, { name: 'wreck' });
      for (let k = -2; k <= 2; k++) {
        const v = new THREE.Vector3(1.2, 9.5, k * 2.6).applyMatrix4(me);
        this.glow(v.x, v.y, v.z, 2.4, '#ffc070', 0);
      }
      // the figurehead at the bow (the near end): a mermaid of clay
      const mb = this.frame(p, r.s0 - 2);
      const F = [at(GK.blob(0.7, 1.4, 0.6, '#d8a878', { seed: 60 }), -1, 6.5, 0), at(GK.blob(0.5, 0.55, 0.5, '#d8a878', { seed: 61 }), -1.3, 8.2, 0), at(GK.blob(0.6, 0.9, 0.5, '#3fb89a', { seed: 62 }), -0.8, 4.8, 0), at(GK.blob(0.6, 0.6, 0.5, '#c8443a', { seed: 63 }), -1.1, 8.7, 0)];
      for (const side of [-1, 1]) F.push(at(GK.box(1.2, 8, 1.2, '#5a3d2c', { seed: 64 + side }), 0.5, 3, side * (qe.hw + 3)));
      this.putAt(GK.merge(F), mb, this.clayMat, { name: 'wreck' });
      this.put(GK.merge(P), this.clayMat, { far: true, name: 'wreck' });
      if (G.length) this.put(GK.merge(G), this.glowMat, { cast: false, name: 'wreck' });
    },
    // {path: 'crevice', u}: the treasure at the heart of Kelp Crevice: an open chest heaped with
    // gold, kelp walls all along the crevice.
    treasure(lm) {
      const p = this.track.byId[lm.path];
      if (!p) return;
      const P = [], G = [], v = {};
      const i = p.indexAt(p.length * (lm.u || 0.5));
      this.gp(p, i, p.hw[i] + p.sh[i] + 2, 0, v);
      P.push(at(GK.box(3, 1.6, 2, '#7a5034', { seed: 3 }), v.x, v.y + 0.8, v.z));
      P.push(at(GK.box(3.1, 0.3, 2.1, '#d8a83a', { seed: 4, lump: 0 }), v.x, v.y + 1.2, v.z));
      P.push(at(GK.box(3, 1.2, 0.3, '#7a5034', { seed: 5 }), v.x, v.y + 2.2, v.z - 1.1, -0.6, 0, 0));
      for (let k = 0; k < 14; k++) G.push(at(GK.cyl(0.3, 0.3, 0.08, '#ffd84a', { segs: 8, lump: 0 }), v.x + (Math.random() - 0.5) * 2.6, v.y + 1.7 + Math.random() * 0.4, v.z + (Math.random() - 0.5) * 1.4, Math.random(), 0, Math.random()));
      G.push(at(GK.blob(0.35, 0.35, 0.35, '#ff4f7a', { lump: 0 }), v.x + 0.6, v.y + 2.1, v.z));
      this.glow(v.x, v.y + 2.2, v.z, 6, '#ffe066', 3);
      // kelp along both sides of the crevice
      const kelp = DECOR_PIECES.kelp.call(this, U.rng(3), 5, this.theme);
      for (let j = 6; j < p.n - 6; j += 5) {
        for (const side of [-1, 1]) {
          this.gp(p, j, side * (p.hw[j] + p.sh[j] + 1 + U.hash2(j, side, 2) * 2), 0, v);
          this.stamp(kelp, v.x, v.y - 0.3, v.z, U.hash2(j, side, 5) * TAU, 0.8 + U.hash2(j, side, 6) * 0.6, this.clayMat, { name: 'decor' });
        }
      }
      this.put(GK.merge(P), this.clayMat, { name: 'landmark' });
      this.put(GK.merge(G), this.glowMat, { cast: false, name: 'landmark' });
    },
    // {loop: 1}: the double loop runs through the ribcage of a giant whale's skeleton: ribs hoop
    // round the outside of the loop, its backbone runs under them, its skull guards the entrance.
    ribcage(lm) {
      const rail = lm.rail, P = [], G = [], v = {}, w = {};
      const hw = rail.hw, bone = '#efe6d0', bone2 = '#d8ccb0';
      for (let u = 2; u < rail.length - 1; u += 3.2) {
        // a rib: from the left edge round the outside to the right edge
        const R = hw + 1.8, n = 9;
        for (let k = 0; k < n; k++) {
          const a0 = (k / n) * Math.PI, a1 = ((k + 1) / n) * Math.PI;
          rail.point(u, -Math.cos(a0) * R, -Math.sin(a0) * R * 0.75 + 0.6, v);
          rail.point(u, -Math.cos(a1) * R, -Math.sin(a1) * R * 0.75 + 0.6, w);
          P.push(K.tube([v.x, v.y, v.z], [w.x, w.y, w.z], 0.42, 0.42, k % 2 ? bone : bone2, { seed: (u * 3 + k) | 0, lump: 0.05 }));
        }
        // the tips curl inward a little above the road's edges
        for (const side of [-1, 1]) {
          rail.point(u, side * R, 0.6, v);
          rail.point(u, side * (R - 0.6), 2.2, w);
          P.push(K.tube([v.x, v.y, v.z], [w.x, w.y, w.z], 0.4, 0.25, bone, { seed: (u * 5) | 0 }));
          if ((u | 0) % 2) G.push(at(GK.blob(0.2, 0.2, 0.2, '#7ff6ff', { lump: 0 }), w.x, w.y, w.z));
        }
        // a vertebra of the backbone under the middle of the rib
        rail.point(u, 0, -R * 0.75, v);
        P.push(at(GK.blob(1.4, 1.4, 1.4, bone2, { seed: (u * 7) | 0, lump: 0.1 }), v.x, v.y, v.z));
      }
      // the skull: two great jawbones arching either side of the entrance
      rail.point(0, 0, 0, v);
      const f = rail.frame(0, {});
      for (const side of [-1, 1]) {
        let prev = null;
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          const px = v.x - f.fx * (4 + t * 22) + f.rx * side * (hw + 3 + Math.sin(t * Math.PI) * 4);
          const pz = v.z - f.fz * (4 + t * 22) + f.rz * side * (hw + 3 + Math.sin(t * Math.PI) * 4);
          const py = v.y + 1 + Math.sin(t * Math.PI) * 3;
          if (prev) P.push(K.tube(prev, [px, py, pz], 1.0 - t * 0.4, 1.0 - t * 0.4, bone, { seed: k + side * 10, lump: 0.05 }));
          prev = [px, py, pz];
        }
      }
      // the cranium over the entrance
      P.push(at(GK.blob(6, 3, 8, bone2, { seed: 90, lump: 0.3 }), v.x - f.fx * 3 + f.ux * 13, v.y + 13, v.z - f.fz * 3));
      this.put(GK.merge(P), this.clayMat, { far: true, name: 'ribcage' });
      if (G.length) this.put(GK.merge(G), this.glowMat, { far: true, cast: false, name: 'ribcage' });
    },
    // {seg, t, seg1, t1}: the chase: eyes in the dark all round, watching.
    abysslights(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(41);
      const eyes = [];
      for (let s = r.s0; s < r.s1; s += 14) {
        for (const side of [-1, 1]) {
          if (rnd() < 0.4) continue;
          const pt = p.point(s + rnd() * 8, side * (28 + rnd() * 40));
          const y = pt.y + 2 + rnd() * 12, gap = 0.8 + rnd() * 1.2;
          const col = rnd() < 0.6 ? '#fff27a' : '#ff6a5a';
          eyes.push([pt.x, y, pt.z, gap, col, pt.head]);
        }
      }
      for (const [x, y, z, gap, col, hd] of eyes) {
        for (const s of [-1, 1]) this.glow(x + Math.cos(hd) * s * gap, y, z + Math.sin(hd) * s * gap, 1.2 + gap * 0.5, col, 3);
      }
    },
    // {seg, t, seg1, t1}: up the climb: the light of the surface pouring down, bubbles rising.
    surfacelight(lm) {
      const r = this.rangeOf(lm);
      if (!r) return;
      const p = this.track.main, rnd = U.rng(43), top = this.seaY;
      const P = [];
      for (let s = r.s0; s < r.s1; s += 14) {
        for (let k = 0; k < 2; k++) {
          const pt = p.point(s + rnd() * 10, (rnd() - 0.5) * 50);
          if (pt.y > top - 3) continue;
          P.push(...beam(pt.x, pt.z, top, pt.y - 6, 4 + rnd() * 5, 5, rnd() * TAU));
        }
      }
      if (P.length) this.put(GK.merge(P), beamMat(this), { cast: false, receive: false, name: 'sunbeams' });
      // bubbles only where they stay under water all the way up (none above the surface)
      K.bubbles(this, 240, () => {
        let q;
        for (let k = 0; k < 8; k++) {
          q = p.point(r.s0 + rnd() * (r.s1 - r.s0), (rnd() - 0.5) * 40);
          if (q.y < top - 15) break;
        }
        return [q.x, Math.min(q.y - 2, top - 15), q.z];
      }, 12, 5, rnd);
    },
  });
})();
