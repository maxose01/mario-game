'use strict';
// Big Blue Dive's hazard models (loaded after fx3d.js; see HAZARD_FX there for the format) and its
// weather (AMBIENT_LOOKS). Looks of existing kinds keep the kind's behaviour and only change its
// clay: a walker that is a crab, a roller that is a beach ball, a bumper that is a channel buoy, a
// pole that is a sea rock, a podoboo that is a dolphin, a geyser that is a deep-sea steam vent.
// The sea's own kinds: whirlpool, jelly, school, tentacle, cannon, eel and the serpent (the
// Leviathan). Every one shows what it is about to do before it does it (see items.js for timings).
(() => {
  const at = GK.at.bind(GK);
  const g01 = () => (CFG.glow !== undefined ? CFG.glow : 1);

  // How far the sea's waves lift the water at s along a path (things that float ride them).
  const seaLift = (track, path, s) => track.seaLift(path, s);
  DiveKit.seaLift = seaLift;

  // A look-aware override: when h.look is `look`, use the given parts; otherwise the kind's own.
  const lookOf = (kind, look, spec) => {
    const base = HAZARD_FX[kind];
    HAZARD_FX[kind] = Object.assign({}, base, {
      build(fx, h, hm) {
        hm.dive = h.look === look;
        return hm.dive ? spec.build.call(this, fx, h, hm, base) : base.build.call(this, fx, h, hm);
      },
      update(fx, hm, h, time, dt) {
        if (hm.dive) spec.update.call(this, fx, hm, h, time, dt, base);
        else if (base.update) base.update.call(this, fx, hm, h, time, dt);
      },
      bits(h) {
        return h.look === look ? spec.bits(h) : base.bits ? base.bits(h) : ['#b8693e', '#ffffff'];
      },
    });
  };

  // ---------------------------------------------------------------- geometry (built once)
  const memoG = (fn) => {
    let g = null;
    return () => g || (g = fn());
  };
  const CRAB_BODY = memoG(() => {
    const P = [], red = '#ff5a3c', dark = '#c9361f';
    P.push(at(GK.blob(0.9, 0.42, 0.75, red, { seed: 3, lump: 0.05 }), 0, 0.75, 0));
    P.push(at(GK.blob(0.7, 0.2, 0.55, '#ffb08a', { seed: 4, lump: 0 }), 0, 0.5, 0));
    for (const s of [-1, 1]) {
      // eyes on stalks, looking at the racers coming (-x)
      P.push(at(GK.cyl(0.06, 0.07, 0.5, dark, { segs: 5, lump: 0 }), -0.45, 1.25, s * 0.25));
      P.push(at(GK.blob(0.17, 0.17, 0.17, '#ffffff', { seed: 5, lump: 0 }), -0.47, 1.52, s * 0.25));
      P.push(at(GK.blob(0.09, 0.09, 0.09, '#1b1726', { seed: 6, lump: 0 }), -0.6, 1.54, s * 0.25));
    }
    P.push(at(GK.box(0.05, 0.08, 0.3, '#1b1726', { lump: 0, r: 0.02 }), -0.85, 0.72, 0));
    return GK.merge(P);
  });
  const CRAB_LEG = memoG(() => GK.merge([at(GK.cyl(0.07, 0.09, 0.8, '#e8452a', { segs: 5, lump: 0 }), 0, 0, 0.4, Math.PI / 2, 0, 0), at(GK.cyl(0.05, 0.07, 0.7, '#e8452a', { segs: 5, lump: 0 }), 0, -0.3, 0.82, 0.5, 0, 0)]));
  const CRAB_CLAW = memoG(() => GK.merge([at(GK.cyl(0.1, 0.12, 0.6, '#e8452a', { segs: 5, lump: 0 }), -0.3, 0, 0, 0, 0, Math.PI / 2), at(GK.blob(0.36, 0.26, 0.22, '#ff5a3c', { seed: 9, lump: 0.02 }), -0.75, 0.05, 0)]));
  const CRAB_PINCER = memoG(() => at(GK.cone(0.12, 0.5, '#ff7a5a', { segs: 4, lump: 0 }), -0.2, 0, 0, 0, 0, Math.PI / 2));

  const BEACHBALL = memoG(() => {
    const g = GK.blob(1, 1, 1, '#ffffff', { seed: 3, lump: 0, ws: 18, hs: 12 });
    const pos = g.attributes.position, c = g.attributes.color;
    const cols = ['#ff4f5a', '#ffffff', '#ffd166', '#ffffff', '#3f8fe0', '#ffffff'].map((h) => new THREE.Color(h));
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v), a = Math.atan2(pos.getZ(v), pos.getX(v));
      const q = Math.abs(y) > 0.92 ? new THREE.Color('#ffffff') : cols[Math.floor(((a + Math.PI) / TAU) * 6) % 6];
      c.setXYZ(v, q.r, q.g, q.b);
    }
    return g;
  });
  const BUOY = memoG(() => {
    const P = [];
    P.push(at(GK.cyl(0.95, 1.1, 0.9, '#e8483f', { segs: 12, seed: 3 }), 0, 0.25, 0));
    P.push(at(GK.cyl(0.7, 0.95, 0.4, '#ffffff', { segs: 12, seed: 4 }), 0, 0.9, 0));
    P.push(at(GK.cyl(0.3, 0.55, 1.4, '#e8483f', { segs: 8, seed: 5 }), 0, 1.8, 0));
    for (const s of [-1, 1]) P.push(at(GK.box(0.1, 1.0, 0.6, '#ffffff', { seed: 6, lump: 0 }), 0, 2.0, s * 0.35));
    P.push(at(GK.cone(0.3, 0.4, '#3a3048', { segs: 6, seed: 7, lump: 0 }), 0, 2.8, 0));
    P.push(at(GK.torus(1.15, 0.12, '#f2fbff', { seed: 8, ts: 16, rs: 4 }), 0, 0.05, 0, Math.PI / 2, 0, 0));
    return GK.merge(P);
  });
  const SEAROCK = memoG(() => {
    const P = [];
    const cols = ['#6e6a70', '#5d5a62', '#7a766e'];
    for (let k = 0; k < 4; k++) P.push(at(GK.blob(1.6 - k * 0.3, 1.2, 1.4 - k * 0.25, cols[k % 3], { seed: 3 + k, lump: 0.35 }), Math.sin(k * 2) * 0.2, 0.4 + k * 1.3, Math.cos(k * 2) * 0.2));
    P.push(at(GK.blob(0.6, 0.3, 0.6, '#f2f0ea', { seed: 9, lump: 0.1 }), 0.1, 4.6, 0));
    P.push(at(GK.torus(1.75, 0.22, '#f2fbff', { seed: 10, ts: 16, rs: 4, lump: 0.1 }), 0, 0.15, 0, Math.PI / 2, 0, 0));
    return GK.merge(P);
  });
  // a dolphin swimming along +x, its belly down
  const DOLPHIN = memoG(() => {
    const P = [], skin = '#6f8fb0', belly = '#dfe8f2';
    P.push(GK.blob(1.6, 0.55, 0.55, skin, { seed: 3, lump: 0.02 }));
    P.push(at(GK.blob(1.2, 0.3, 0.42, belly, { seed: 4, lump: 0 }), 0.1, -0.25, 0));
    P.push(at(GK.blob(0.55, 0.16, 0.16, skin, { seed: 5, lump: 0 }), 1.7, -0.12, 0));
    P.push(at(GK.cone(0.32, 0.8, skin, { segs: 5, seed: 6, lump: 0 }), -0.1, 0.6, 0, 0, 0, -0.4, [1, 1, 0.3]));
    P.push(at(GK.blob(0.3, 0.12, 0.7, skin, { seed: 7, lump: 0 }), -1.75, 0.05, 0));
    for (const s of [-1, 1]) {
      P.push(at(GK.blob(0.36, 0.08, 0.2, skin, { seed: 8, lump: 0 }), 0.45, -0.3, s * 0.55, s * 0.4, 0, 0));
      P.push(at(GK.blob(0.08, 0.08, 0.06, '#1b1726', { seed: 9, lump: 0 }), 1.15, 0.08, s * 0.33));
    }
    return GK.merge(P);
  });
  // a chimney of black rock with an orange-hot throat (a hydrothermal vent)
  const CHIMNEY = memoG(() => {
    const P = [];
    P.push(at(GK.cyl(1.3, 2.1, 1.6, '#2a2e3a', { segs: 10, seed: 3, lump: 0.25, open: true }), 0, 0.6, 0));
    P.push(at(GK.torus(1.25, 0.35, '#3a2a2a', { seed: 4, ts: 14, rs: 5, lump: 0.1 }), 0, 1.4, 0, Math.PI / 2, 0, 0));
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      P.push(at(GK.blob(0.6, 0.9, 0.6, '#232733', { seed: 5 + k, lump: 0.2 }), Math.cos(a) * 2.2, 0.3, Math.sin(a) * 2.2));
    }
    return GK.merge(P);
  });
  const CHIMNEY_HOT = memoG(() => at(GK.blob(1.05, 0.18, 1.05, '#ff9a3c', { seed: 3, lump: 0 }), 0, 1.2, 0));

  // ---------------------------------------------------------------- beach and sea looks
  lookOf('walker', 'crab', {
    build(fx, h, hm) {
      const body = new THREE.Group();
      body.add(new THREE.Mesh(CRAB_BODY(), fx.mats.clay));
      hm.legs = [];
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const leg = new THREE.Mesh(CRAB_LEG(), fx.mats.clay);
          leg.position.set(-0.35 + k * 0.4, 0.7, s * 0.55);
          leg.scale.z = s;
          body.add(leg);
          hm.legs.push({ leg, k, s });
        }
        const arm = new THREE.Group();
        arm.position.set(-0.6, 0.85, s * 0.6);
        arm.rotation.y = s * 0.5;
        arm.add(new THREE.Mesh(CRAB_CLAW(), fx.mats.clay));
        const pin = new THREE.Mesh(CRAB_PINCER(), fx.mats.clay);
        pin.position.set(-0.85, 0.2, 0);
        arm.add(pin);
        body.add(arm);
        hm.legs.push({ pin, s });
      }
      body.scale.setScalar(1.25);
      return body;
    },
    update(fx, hm, h, time) {
      // it faces the racers and scuttles sideways (h.face: which way across the road)
      const step = time * 14;
      hm.body.position.y = Math.abs(Math.sin(step)) * 0.08;
      hm.body.rotation.x = Math.sin(step) * 0.05 * (h.face || 1);
      for (const l of hm.legs) {
        if (l.leg) l.leg.rotation.x = Math.sin(step + l.k * 2.1 + (l.s > 0 ? 0 : Math.PI)) * 0.4 * l.s;
        else l.pin.rotation.z = 0.3 + Math.abs(Math.sin(time * 5 + l.s)) * 0.5;
      }
    },
    bits: () => ['#ff5a3c', '#ffb08a', '#ffffff'],
  });

  lookOf('roller', 'beachball', {
    build(fx, h, hm) {
      const r = h.r || 1.5;
      const body = new THREE.Group();
      body.position.y = r;
      const ball = new THREE.Mesh(BEACHBALL(), fx.mats.clay);
      ball.scale.setScalar(r);
      body.add(ball);
      hm.ball = ball;
      hm.shadow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: KartModels.shadowTexture(), transparent: true, opacity: 0.4, depthWrite: false, fog: true }));
      hm.shadow.position.y = 0.06;
      return body;
    },
    update(fx, hm, h, time) {
      const r = h.r || 1.5;
      hm.ball.rotation.x = h.roll || 0;
      // it bounces as it rolls: a hop every half metre of travel (only a little: it is still in the way)
      const b = Math.abs(Math.sin((h.roll || 0) * 1.1));
      hm.body.position.y = r + b * 1.1;
      hm.ball.scale.set(r * (1 + (1 - b) * 0.06), r * (1 - (1 - b) * 0.08), r * (1 + (1 - b) * 0.06));
      if (!hm.shadow.parent) hm.mesh.add(hm.shadow);
      hm.shadow.material.opacity = 0.45 - b * 0.2;
      if (hm.near && b < 0.08 && Math.random() < 0.5 * CFG.particles) fx.clay.spawn(h.x, h.y + 0.2, h.z, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 3, 0.18 + Math.random() * 0.15, Math.random() < 0.6 ? '#f2dca8' : '#e6c886', 1, 8, 1.2);
    },
    bits: () => ['#ff4f5a', '#ffd166', '#3f8fe0', '#ffffff'],
  });

  lookOf('bumper', 'buoy', {
    build(fx, h, hm) {
      const body = new THREE.Group();
      body.scale.setScalar((h.r || 1.3) / 1.2);
      hm.squash = new THREE.Group();
      hm.squash.add(new THREE.Mesh(BUOY(), fx.mats.clay));
      body.add(hm.squash);
      hm.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff6a4a, fog: true }));
      hm.lamp.position.y = 2.55;
      hm.squash.add(hm.lamp);
      hm.glow = fx.glowSprite(0xff7a5a, 3.2);
      hm.glow.position.y = 2.6;
      hm.squash.add(hm.glow);
      return body;
    },
    update(fx, hm, h, time) {
      const p = U.clamp(h.pulse || 0, 0, 1), wob = p * Math.cos((1 - p) * 14);
      // it rides the waves and rocks; a hit sets it ringing and rocking harder
      hm.body.position.y = seaLift(fx.race.track, h.path, h.s) + Math.sin(time * 1.7 + h.id) * 0.12 - 0.25;
      hm.squash.rotation.set(Math.sin(time * 1.3 + h.id) * 0.08 + wob * 0.3, 0, Math.cos(time * 1.1 + h.id) * 0.08);
      hm.squash.scale.set(1 + 0.2 * wob, 1 - 0.1 * wob, 1 + 0.2 * wob);
      const blink = Math.sin(time * 3 + h.id) > 0.3 || p > 0.2;
      hm.lamp.material.color.setHex(blink ? 0xff8a6a : 0x7a2a20);
      hm.glow.material.opacity = blink ? g01() * (0.7 + 0.3 * p) : 0;
    },
    bits: () => ['#e8483f', '#ffffff'],
  });

  lookOf('pole', 'searock', {
    build(fx, h) {
      const m = new THREE.Mesh(SEAROCK(), fx.mats.clay);
      m.scale.setScalar((h.r || 1.8) / 1.6);
      m.rotation.y = h.id * 1.7;
      return m;
    },
    update() {},
    bits: () => ['#6e6a70', '#ffffff'],
  });

  lookOf('podoboo', 'dolphin', {
    build(fx, h, hm) {
      const body = new THREE.Group();
      hm.ball = new THREE.Group();
      hm.ball.add(new THREE.Mesh(DOLPHIN(), fx.mats.clay));
      hm.ball.visible = false;
      body.add(hm.ball);
      // where it will come up: a ring of foam and bubbles on the water first
      hm.spot = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.6, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: true }));
      hm.spot.renderOrder = 2;
      body.add(hm.spot);
      hm.was = false;
      return body;
    },
    update(fx, hm, h, time, dt) {
      const act = !!h.active && h.alive !== false;
      const T = fx.race.track;
      if (act !== hm.was && hm.near) {
        const x = act ? h.x : hm.px, y = act ? h.y : hm.py, z = act ? h.z : hm.pz;
        if (x !== undefined) fx.burst(fx.clay, x, y + 0.3, z, 16, ['#ffffff', '#d6f3ff', '#9fdcff'], 6, 0.3, 0.7, 12);
      }
      hm.was = act;
      hm.ball.visible = act;
      if (act) {
        if (dt > 0 && hm.px !== undefined) {
          const vx = (h.x - hm.px) / dt, vy = (h.y - hm.py) / dt, vz = (h.z - hm.pz) / dt;
          if (vx * vx + vz * vz + vy * vy > 0.01) hm.ball.rotation.set(0, -Math.atan2(vz, vx), Math.atan2(vy, Math.hypot(vx, vz)), 'YZX');
        }
        hm.ball.position.set(h.x, h.y, h.z);
        if (hm.near && Math.random() < 0.6 * CFG.particles) fx.clay.spawn(h.x, h.y - 0.4, h.z, (Math.random() - 0.5), -1, (Math.random() - 0.5), 0.12 + Math.random() * 0.1, '#e8f8ff', 1, 10, 0.6);
      }
      hm.px = h.x;
      hm.py = h.y;
      hm.pz = h.z;
      const period = h.period || 3, c = (h.t || 0) / period + (h.phase || 0), u = c - Math.floor(c);
      const warn = !act && h.alive !== false && u > 0.7 && h.path;
      if (warn) {
        const dir = (Math.floor(c) + 1) % 2 === 0 ? 1 : -1;
        const span = h.span || 20;
        const p = h.path.point(h.s, (h.d || 0) - (dir * span) / 2, fx._hp || (fx._hp = {}));
        const k = (u - 0.7) / 0.3;
        hm.spot.position.set(p.x, p.y + 0.25 + seaLift(T, h.path, h.s), p.z);
        hm.spot.material.opacity = (0.35 + 0.5 * k) * (0.8 + Math.sin(time * 14) * 0.2);
        hm.spot.scale.setScalar(0.8 + 0.5 * k);
        if (hm.near && Math.random() < 0.5 * CFG.particles) fx.clay.spawn(p.x + (Math.random() - 0.5) * 2, p.y + 0.3, p.z + (Math.random() - 0.5) * 2, 0, 1.5 + Math.random() * 1.5, 0, 0.12 + Math.random() * 0.1, '#ffffff', 0.6, 8, 0.8);
      } else hm.spot.material.opacity = 0;
    },
    bits: () => ['#6f8fb0', '#dfe8f2'],
  });

  lookOf('geyser', 'vent', {
    build(fx, h, hm, base) {
      const body = base.build.call(this, fx, Object.assign({}, h, { look: 'water' }), hm);
      // swap the stone ring for a black chimney with a glowing throat
      body.children[0].visible = false;
      body.children[1].visible = false;
      const R = h.r || 2;
      const ch = new THREE.Mesh(CHIMNEY(), fx.mats.clay);
      ch.scale.set(R / 2, 1, R / 2);
      body.add(ch);
      hm.hot = new THREE.Mesh(CHIMNEY_HOT(), new THREE.MeshBasicMaterial({ color: 0xff8a3c, fog: true }));
      hm.hot.scale.set(R / 2, 1, R / 2);
      body.add(hm.hot);
      hm.ventGlow = fx.glowSprite(0xff8a3c, R * 3);
      hm.ventGlow.position.y = 1.6;
      body.add(hm.ventGlow);
      hm.bulge.position.y = 0.9;
      return body;
    },
    update(fx, hm, h, time, dt, base) {
      base.update.call(this, fx, hm, h, time, dt);
      // the throat glows brighter and flickers as the pressure builds (warn), white-hot when it blows
      const p = U.clamp(h.power || 0, 0, 1);
      const k = h.warn ? 0.55 + 0.45 * Math.abs(Math.sin(time * 9 + h.id)) : 0.25 + 0.75 * p;
      hm.hot.material.color.setRGB(1, 0.42 + 0.5 * k, 0.15 + 0.6 * p);
      hm.ventGlow.material.opacity = g01() * (0.25 + 0.75 * k);
      hm.ventGlow.scale.setScalar((h.r || 2) * (2.4 + 2 * k));
      if (hm.near && h.warn && Math.random() < 0.6 * CFG.particles) fx.glow.spawn(h.x + (Math.random() - 0.5), h.y + 1.4, h.z + (Math.random() - 0.5), 0, 1.5 + Math.random() * 2, 0, 0.1 + Math.random() * 0.08, Math.random() < 0.5 ? '#ffb347' : '#ffe066', 0.6, 0, 1);
    },
    bits: () => ['#2a2e3a', '#ff8a3c', '#ffffff'],
  });

  // ---------------------------------------------------------------- the sea's own kinds
  // a spiral of foam on a canvas (the whirlpool's face)
  let swirlTex = null;
  const SWIRL_TEX = () => {
    if (swirlTex) return swirlTex;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 4, 128, 128, 128);
    gr.addColorStop(0, 'rgba(6,40,80,1)');
    gr.addColorStop(0.35, 'rgba(20,100,160,0.95)');
    gr.addColorStop(0.85, 'rgba(60,170,220,0.7)');
    gr.addColorStop(1, 'rgba(60,170,220,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(240,252,255,0.85)';
    for (let arm = 0; arm < 5; arm++) {
      g.lineWidth = 5 - arm * 0.5;
      g.beginPath();
      for (let t = 0; t <= 1; t += 0.01) {
        const a = (arm / 5) * TAU + t * 7, r = 10 + t * 112;
        const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
        if (t === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    swirlTex = new THREE.CanvasTexture(c);
    swirlTex.colorSpace = THREE.SRGBColorSpace;
    return swirlTex;
  };
  // ---- a whirlpool: a spinning funnel of water with foam spiralling into its dark eye ----
  HAZARD_FX.whirlpool = {
    keep: true,
    tilt: false,
    build(fx, h, hm) {
      const R = h.r || 7;
      const body = new THREE.Group();
      // a shallow funnel: rings from the rim down to the eye
      const geo = new THREE.CylinderGeometry(R, 0.4, 2.2, 40, 6, true);
      geo.translate(0, -1.1, 0);
      const uv = geo.attributes.uv, pos = geo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        // planar uvs from above, so the spiral texture lies on it like on a disc
        uv.setXY(v, 0.5 + pos.getX(v) / (2 * R), 0.5 + pos.getZ(v) / (2 * R));
      }
      hm.funnel = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: SWIRL_TEX(), transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: true }));
      hm.funnel.renderOrder = 1;
      body.add(hm.funnel);
      // a ring of foam round the rim
      const foam = [];
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * TAU;
        foam.push(at(GK.blob(1.1, 0.25, 0.7, '#ffffff', { seed: k, lump: 0.1 }), Math.cos(a) * R * 0.95, 0.1, Math.sin(a) * R * 0.95, 0, -a, 0));
      }
      hm.foam = new THREE.Mesh(GK.merge(foam), fx.mats.clay);
      body.add(hm.foam);
      return body;
    },
    update(fx, hm, h, time) {
      const lift = seaLift(fx.race.track, h.path, h.s);
      hm.body.position.y = lift + 0.15;
      hm.funnel.rotation.y = -(h.spin || 0);
      hm.foam.rotation.y = -(h.spin || 0) * 0.6;
      if (hm.near && Math.random() < 0.8 * CFG.particles) {
        // spray swirling in toward the eye
        const R = h.r || 7, a = Math.random() * TAU, r = R * (0.4 + Math.random() * 0.6);
        fx.clay.spawn(h.x + Math.cos(a) * r, h.y + lift + 0.4, h.z + Math.sin(a) * r, -Math.sin(a) * 3 - Math.cos(a) * 1.5, 0.8, Math.cos(a) * 3 - Math.sin(a) * 1.5, 0.16 + Math.random() * 0.12, '#ffffff', 0.7, 4, 0.8);
      }
    },
    bits: () => ['#ffffff', '#3faee0'],
  };

  // ---- a jellyfish: a glowing bell trailing tentacles; it sinks to the road (glowing brighter) ----
  const JELLY_BELL = memoG(() => {
    const g = new THREE.SphereGeometry(1, 16, 10, 0, TAU, 0, Math.PI * 0.55);
    const pos = g.attributes.position;
    for (let v = 0; v < pos.count; v++) pos.setY(v, pos.getY(v) * 0.8 - 0.25);
    g.computeVertexNormals();
    return g;
  });
  const JELLY_STRANDS = memoG(() => {
    const P = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU, r = 0.6 + (k % 2) * 0.25;
      let x = Math.cos(a) * r, z = Math.sin(a) * r, y = -0.2;
      for (let q = 0; q < 6; q++) {
        const ny = y - 0.45, nx = x + Math.sin(q * 1.3 + k) * 0.12;
        P.push(DiveKit.tube([x, y, z], [nx, ny, z], 0.05, 0.04, k % 3 ? '#ffc6f0' : '#c8a8ff', { lump: 0, segs: 4 }));
        x = nx;
        y = ny;
      }
    }
    return GK.merge(P);
  });
  HAZARD_FX.jelly = {
    tilt: false,
    build(fx, h, hm) {
      const r = h.r || 1.3;
      const body = new THREE.Group();
      hm.bob = new THREE.Group();
      body.add(hm.bob);
      hm.bellMat = new THREE.MeshStandardMaterial({ color: 0xff9ad8, emissive: 0xff5ac0, emissiveIntensity: 0.5, transparent: true, opacity: 0.72, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false });
      hm.bell = new THREE.Mesh(JELLY_BELL(), hm.bellMat);
      hm.bell.scale.setScalar(r);
      hm.bell.position.y = r * 0.9;
      hm.bell.renderOrder = 2;
      hm.bob.add(hm.bell);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.45 * r, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe6fa, fog: true }));
      core.position.y = r * 0.75;
      hm.bob.add(core);
      hm.strands = new THREE.Mesh(JELLY_STRANDS(), fx.mats.glowClay);
      hm.strands.scale.setScalar(r);
      hm.strands.position.y = r * 0.7;
      hm.bob.add(hm.strands);
      hm.glow = fx.glowSprite(0xff7ad8, r * 4);
      hm.glow.position.y = r * 0.8;
      hm.bob.add(hm.glow);
      return body;
    },
    update(fx, hm, h, time) {
      const r = h.r || 1.3;
      hm.bob.position.y = h.lift !== undefined ? h.lift : h.top || 6;
      // the bell pulses as it swims; brighter and faster as it sinks toward the road (warn)
      const beat = Math.sin(time * (h.warn ? 7 : 3.2) + h.id);
      hm.bell.scale.set(r * (1 + beat * 0.08), r * (1 - beat * 0.1), r * (1 + beat * 0.08));
      hm.strands.rotation.y = time * 0.4 + h.id;
      hm.strands.scale.y = r * (1 + beat * 0.12);
      const k = h.warn ? 0.75 + 0.25 * Math.sin(time * 14) : hm.bob.position.y < 1 ? 1 : 0.35;
      hm.bellMat.emissiveIntensity = 0.3 + 0.9 * k;
      hm.glow.material.opacity = g01() * (0.35 + 0.65 * k);
      hm.glow.scale.setScalar(r * (3.4 + 2 * k));
    },
    bits: () => ['#ff9ad8', '#ffe6fa', '#c8a8ff'],
  };

  // ---- a shoal of fish sweeping across the road (harmless, but you can't see through it) ----
  const FISH = memoG(() => {
    const P = [];
    DiveKit.fish(P, 0, 0, 0, 1.0, '#ffffff', '#ffffff', 3);
    return GK.merge(P);
  });
  HAZARD_FX.school = {
    moves: true,
    build(fx, h, hm) {
      const n = 46, R = h.r || 4.5;
      hm.fish = new THREE.InstancedMesh(FISH(), fx.mats.clay, n);
      hm.fish.frustumCulled = false;
      const cols = ['#ffd84a', '#4fb8ff', '#ffd84a', '#ff9a4a', '#ffffff'].map((c) => new THREE.Color(c));
      hm.spots = [];
      const rnd = U.rng(h.id + 5);
      for (let i = 0; i < n; i++) {
        hm.fish.setColorAt(i, cols[i % cols.length]);
        const a = rnd() * TAU, rr = Math.sqrt(rnd()) * R;
        hm.spots.push({ x: Math.cos(a) * rr * 0.6, y: (rnd() - 0.5) * 3.2, z: Math.sin(a) * rr, ph: rnd() * TAU, s: 0.7 + rnd() * 0.6 });
      }
      hm.fish.instanceColor.needsUpdate = true;
      hm.M = new THREE.Matrix4();
      hm.q = new THREE.Quaternion();
      hm.v = new THREE.Vector3();
      hm.sc = new THREE.Vector3();
      const body = new THREE.Group();
      body.add(hm.fish);
      return body;
    },
    update(fx, hm, h, time) {
      hm.mesh.visible = !!h.active;
      if (!h.active) return;
      // the shoal swims across the road (+z in the road frame is the right-hand side)
      const yaw = (h.dir || 1) > 0 ? -Math.PI / 2 : Math.PI / 2;
      hm.mesh.position.y = h.y;
      // it bunches up as it crosses the middle and spreads at the edges
      const tight = 0.75 + 0.25 * Math.abs((h.u || 0) * 2 - 1);
      hm.spots.forEach((p, i) => {
        const w = Math.sin(time * 6 + p.ph);
        hm.v.set(p.x * tight + Math.sin(time * 1.3 + p.ph) * 0.4, p.y + Math.sin(time * 2 + p.ph) * 0.3, p.z * tight);
        hm.q.setFromEuler(new THREE.Euler(0, yaw + w * 0.15, 0));
        hm.M.compose(hm.v, hm.q, hm.sc.set(p.s, p.s, p.s));
        hm.fish.setMatrixAt(i, hm.M);
      });
      hm.fish.instanceMatrix.needsUpdate = true;
    },
    bits: () => ['#ffd84a', '#4fb8ff'],
  };

  // ---- an octopus tentacle: rises out of the floor beside the road and wobbles (warn), then lies
  // across the road and sweeps along it, lifts and sinks back ----
  const TENT_N = 9;
  const TENT_SEG = memoG(() => {
    const P = [];
    P.push(at(GK.cyl(0.5, 0.5, 1, '#b0466e', { segs: 8, seed: 3, lump: 0.03, hsegs: 1 }), 0.5, 0, 0, 0, 0, Math.PI / 2));
    // suckers along the underside
    for (const x of [0.25, 0.75]) P.push(at(GK.cyl(0.16, 0.18, 0.12, '#ffc2d4', { segs: 6, lump: 0 }), x, -0.45, 0));
    return GK.merge(P);
  });
  HAZARD_FX.tentacle = {
    keep: true,
    build(fx, h, hm) {
      const body = new THREE.Group(); // at the base, in the road's frame
      hm.yawG = new THREE.Group();
      body.add(hm.yawG);
      hm.root = new THREE.Group();
      hm.yawG.add(hm.root);
      const L = h.len || 9, seg = L / TENT_N;
      hm.segs = [];
      let parent = hm.root;
      for (let k = 0; k < TENT_N; k++) {
        const g = new THREE.Group();
        g.position.x = k ? seg : 0;
        const m = new THREE.Mesh(TENT_SEG(), fx.mats.clay);
        const w = 1.25 - (k / TENT_N) * 0.95;
        m.scale.set(seg, w, w);
        g.add(m);
        parent.add(g);
        hm.segs.push(g);
        parent = g;
      }
      // where it will rise: the floor cracks and glows red, pebbles jump
      hm.mark = new THREE.Mesh(new THREE.RingGeometry(0.8, 2.2, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a7a, transparent: true, opacity: 0, depthWrite: false, fog: true }));
      hm.mark.position.y = 0.12;
      body.add(hm.mark);
      return body;
    },
    update(fx, hm, h, time) {
      const st = h.state || 'hide', rise = h.rise || 0, side = h.side || 1;
      const a = h.angle || 0;
      // which way it lies: straight across the road, turned toward the road's direction by angle
      hm.yawG.rotation.y = Math.atan2(side * Math.cos(a), Math.sin(a));
      // (while it hides it is sunk out of sight under the floor, not switched off)
      let pitch, curl;
      if (st === 'warn') {
        // up out of the floor, standing tall and wobbling: you see it coming
        pitch = 1.25 + Math.sin(time * 5 + h.id) * 0.15;
        curl = 0.12 + Math.sin(time * 7 + h.id) * 0.1;
      } else if (st === 'swipe') {
        pitch = 0.05;
        curl = 0.02;
      } else if (st === 'lift') {
        pitch = 0.05 + (1 - rise) * 1.2;
        curl = 0.15;
      } else {
        pitch = 1.3;
        curl = 0.2;
      }
      hm.root.rotation.z = pitch;
      hm.root.position.y = st === 'hide' ? -12 : -(1 - rise) * (h.len || 9) + 0.5;
      hm.segs.forEach((g, k) => {
        if (k) g.rotation.z = -curl * (1 + k * 0.1) + Math.sin(time * 4 - k * 0.7) * (st === 'warn' ? 0.08 : 0.03);
      });
      const warnK = st === 'warn' ? 0.4 + 0.6 * (h.warnU || 0) : 0;
      hm.mark.material.opacity = warnK * (0.6 + 0.4 * Math.sin(time * 16));
      if (hm.near && st === 'warn' && Math.random() < 0.5 * CFG.particles) fx.clay.spawn(h.x + (Math.random() - 0.5) * 2, h.y + 0.3, h.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.15 + Math.random() * 0.1, '#3a4252', 1, 10, 1);
    },
    bits: () => ['#b0466e', '#ffc2d4'],
  };

  // ---- a ship's cannon: its fuse fizzes, it booms, a slow ball rolls across the road ----
  const CANNON = memoG(() => {
    const P = [];
    P.push(at(GK.box(1.6, 0.6, 1.4, '#5a3a2a', { seed: 3 }), 0, 0.3, 0));
    for (const x of [-0.6, 0.6]) for (const z of [-0.75, 0.75]) P.push(at(GK.cyl(0.35, 0.35, 0.15, '#3a2a20', { segs: 8, lump: 0 }), x, 0.3, z, Math.PI / 2, 0, 0));
    // barrel along -z (into the road when turned)
    P.push(at(GK.cyl(0.42, 0.55, 2.4, '#2c3038', { segs: 10, seed: 4, lump: 0.03 }), 0, 0.95, -0.4, Math.PI / 2, 0, 0));
    P.push(at(GK.torus(0.5, 0.12, '#3a4048', { seed: 5, ts: 10, rs: 4, lump: 0 }), 0, 0.95, -1.55, 0, 0, 0));
    P.push(at(GK.blob(0.5, 0.5, 0.5, '#2c3038', { seed: 6, lump: 0 }), 0, 0.95, 0.85));
    P.push(at(GK.cyl(0.04, 0.04, 0.4, '#d8c8a8', { segs: 4, lump: 0 }), 0, 1.55, 0.6));
    return GK.merge(P);
  });
  HAZARD_FX.cannon = {
    keep: true,
    build(fx, h, hm) {
      const body = new THREE.Group();
      const gun = new THREE.Mesh(CANNON(), fx.mats.clay);
      gun.scale.setScalar(1.3);
      // it points across the road (side: which side it stands on)
      gun.rotation.y = (h.side || 1) > 0 ? 0 : Math.PI;
      gun.position.y = 0.2;
      body.add(gun);
      hm.fuse = fx.glowSprite(0xffd06a, 1.4);
      hm.fuse.position.set(0, 2.3, (h.side || 1) * 0.8);
      body.add(hm.fuse);
      hm.ballM = new THREE.Mesh(new THREE.SphereGeometry(h.r || 0.9, 14, 10), Clay3D.material({ color: 0x25282f, rough: 0.5, metal: 0.3, wobble: 0.01 }));
      hm.ballM.castShadow = true;
      hm.ballM.visible = false;
      fx.scene.add(hm.ballM);
      hm.wasBall = false;
      return body;
    },
    update(fx, hm, h, time) {
      const warn = !!h.warn;
      hm.fuse.visible = warn;
      if (warn) {
        hm.fuse.material.opacity = g01() * (0.6 + 0.4 * Math.sin(time * 40));
        hm.fuse.scale.setScalar(1.2 + 0.8 * (h.warnU || 0) + Math.sin(time * 33) * 0.2);
        if (hm.near && Math.random() < 0.7 * CFG.particles) fx.glow.spawn(hm.mesh.position.x, h.y + 2.4, hm.mesh.position.z, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.08 + Math.random() * 0.06, Math.random() < 0.5 ? '#ffe066' : '#ff8a3d', 0.4, 4, 2);
      }
      const ball = !!h.ball;
      if (ball && !hm.wasBall && hm.near) {
        // the boom: a flash and a cloud of bubbles out of the muzzle
        fx.burst(fx.glow, h.bx, h.by, h.bz, 14, ['#ffe066', '#ffffff'], 6, 0.25, 0.4, 2);
        fx.burst(fx.clay, h.bx, h.by, h.bz, 20, ['#e8f8ff', '#bfe3f6', '#ffffff'], 5, 0.3, 1.0, -2);
      }
      hm.wasBall = ball;
      hm.ballM.visible = ball;
      if (ball) {
        hm.ballM.position.set(h.bx, h.by, h.bz);
        hm.ballM.rotation.x += 0.05;
        if (hm.near && Math.random() < 0.6 * CFG.particles) fx.clay.spawn(h.bx, h.by + 0.6, h.bz, 0, 1.5, 0, 0.12 + Math.random() * 0.1, '#e8f8ff', 0.7, -2, 1);
      }
    },
    bits: () => ['#2c3038', '#5a3a2a'],
  };

  // ---- an electric eel lying along the road: it hums and glows, then lightning runs down it ----
  const EEL_N = 12;
  const EEL_SEG = memoG(() => {
    const P = [];
    P.push(at(GK.cyl(0.55, 0.55, 1, '#2c4a5a', { segs: 8, seed: 3, lump: 0.02, hsegs: 1 }), 0, 0, 0, 0, 0, Math.PI / 2));
    for (const x of [-0.25, 0.25]) P.push(at(GK.blob(0.14, 0.08, 0.14, '#e8e05a', { seed: 4, lump: 0 }), x, 0.45, (x > 0 ? 1 : -1) * 0.2));
    return GK.merge(P);
  });
  const EEL_HEAD = memoG(() => {
    const P = [];
    P.push(at(GK.blob(1.0, 0.6, 0.7, '#2c4a5a', { seed: 5, lump: 0.02 }), 0, 0, 0));
    for (const s of [-1, 1]) {
      P.push(at(GK.blob(0.18, 0.18, 0.12, '#ffffff', { seed: 6, lump: 0 }), -0.5, 0.25, s * 0.5));
      P.push(at(GK.blob(0.09, 0.09, 0.08, '#1b1726', { seed: 7, lump: 0 }), -0.6, 0.27, s * 0.56));
    }
    P.push(at(GK.box(0.6, 0.06, 0.5, '#1b1726', { lump: 0, r: 0.02 }), -0.65, -0.18, 0));
    return GK.merge(P);
  });
  HAZARD_FX.eel = {
    keep: true,
    build(fx, h, hm) {
      const body = new THREE.Group();
      const L = h.len || 24, seg = L / EEL_N;
      hm.stripeMat = new THREE.MeshBasicMaterial({ color: 0x4ff6ff, fog: true });
      hm.segs = [];
      for (let k = 0; k < EEL_N; k++) {
        const g = new THREE.Group();
        const m = new THREE.Mesh(EEL_SEG(), fx.mats.clay);
        m.scale.set(seg * 1.05, 1 - Math.max(0, k - EEL_N + 4) * 0.18, 1 - Math.max(0, k - EEL_N + 4) * 0.18);
        g.add(m);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.3), hm.stripeMat);
        stripe.scale.x = seg * 0.9;
        stripe.position.y = 0.5;
        g.add(stripe);
        body.add(g);
        hm.segs.push(g);
      }
      hm.head = new THREE.Mesh(EEL_HEAD(), fx.mats.clay);
      body.add(hm.head);
      // the danger strip on the floor (lights up while it hums)
      const w = h.w || 8;
      hm.strip = new THREE.Mesh(new THREE.PlaneGeometry(L, w).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4ff6ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
      hm.strip.position.y = 0.14;
      body.add(hm.strip);
      hm.bolt = fx.glowSprite(0xbfffff, 7);
      hm.bolt.visible = false;
      body.add(hm.bolt);
      hm.L = L;
      return body;
    },
    update(fx, hm, h, time) {
      const L = hm.L, seg = L / EEL_N, st = h.state || 'idle';
      // it lies along the road and slowly writhes; its head at the end the racers come from
      hm.segs.forEach((g, k) => {
        const x = -L / 2 + (k + 0.5) * seg;
        g.position.set(x + seg * 0.5, 0.55, Math.sin(time * 1.6 + k * 0.6 + h.id) * 0.7);
        g.rotation.y = -Math.cos(time * 1.6 + k * 0.6 + h.id) * 0.25;
      });
      hm.head.position.set(-L / 2 + 0.2, 0.6, Math.sin(time * 1.6 - 0.6 + h.id) * 0.7);
      const warn = st === 'warn', zap = st === 'zap';
      const k = zap ? 1 : warn ? 0.3 + 0.6 * (h.warnU || 0) * (0.6 + 0.4 * Math.sin(time * 30)) : 0.15;
      hm.stripeMat.color.setRGB(0.3 + 0.7 * k, 0.7 + 0.3 * k, 1);
      hm.strip.material.opacity = zap ? 0.35 : warn ? (0.08 + 0.2 * (h.warnU || 0)) * (0.7 + 0.3 * Math.sin(time * 24)) : 0;
      hm.bolt.visible = zap;
      if (zap) {
        const x = -L / 2 + L * (h.zapU || 0);
        hm.bolt.position.set(x, 1, 0);
        hm.bolt.material.opacity = g01();
        hm.bolt.scale.setScalar(6 + Math.sin(time * 50) * 1.5);
        if (hm.near && Math.random() < CFG.particles) {
          const v = hm.bolt.getWorldPosition(hm.tmp || (hm.tmp = new THREE.Vector3()));
          for (let i = 0; i < 3; i++) fx.glow.spawn(v.x, v.y, v.z, (Math.random() - 0.5) * 10, Math.random() * 4, (Math.random() - 0.5) * 10, 0.1 + Math.random() * 0.08, Math.random() < 0.5 ? '#bfffff' : '#ffffff', 0.25, 0, 3);
        }
      }
    },
    bits: () => ['#2c4a5a', '#e8e05a', '#4ff6ff'],
  };

  // ---- the Leviathan: a vast sea serpent that rises out of the abyss and chases the racers ----
  const SERP_N = 30;
  const SERP_SEG = memoG(() => {
    const P = [];
    P.push(GK.blob(1, 1, 1, '#3a6680', { seed: 3, lump: 0.06 }));
    P.push(at(GK.blob(0.7, 0.4, 0.8, '#8fb0a0', { seed: 4, lump: 0 }), 0, -0.6, 0));
    // a ridge of fin spikes along its back
    P.push(at(GK.cone(0.3, 1.0, '#c8344a', { segs: 4, seed: 5, lump: 0 }), 0, 1.15, 0));
    return GK.merge(P);
  });
  const SERP_SPOTS = memoG(() => {
    const P = [];
    // a line of glowing spots down each flank: in the dark you see the lights before the beast
    for (const s of [-1, 1]) {
      P.push(at(GK.blob(0.3, 0.3, 0.3, '#7ff6ff', { seed: 6, lump: 0 }), 0, 0.3, s * 0.9));
      P.push(at(GK.blob(0.18, 0.18, 0.18, '#bffbff', { seed: 7, lump: 0 }), 0.5, 0.62, s * 0.74));
    }
    return GK.merge(P);
  });
  const SERP_HEAD = memoG(() => {
    const P = [], skin = '#3a6680';
    P.push(at(GK.blob(3.2, 1.6, 2.2, skin, { seed: 3, lump: 0.1 }), 0.8, 0.5, 0));
    P.push(at(GK.blob(1.6, 1.2, 1.6, skin, { seed: 4, lump: 0.1 }), -1.6, 0.6, 0));
    for (const s of [-1, 1]) {
      // brow ridges and horns
      P.push(at(GK.blob(1.2, 0.4, 0.5, '#1f3a4a', { seed: 5, lump: 0.05 }), 1.0, 1.6, s * 1.2));
      P.push(at(GK.cone(0.4, 2.4, '#d8d0bc', { segs: 6, seed: 6, lump: 0 }), -1.2, 2.2, s * 1.0, s * 0.5, 0, 0.9));
      // fins at the cheeks
      P.push(at(GK.cone(0.9, 2.6, '#c8344a', { segs: 4, seed: 7, lump: 0 }), -1.4, 0.4, s * 2.1, s * 1.3, 0, 1.2, [1, 1, 0.3]));
      // teeth on the upper jaw
      for (let k = 0; k < 5; k++) P.push(at(GK.cone(0.16, 0.6, '#fff6ea', { segs: 4, lump: 0 }), 3.2 - k * 0.6, -0.5, s * (1.3 - k * 0.05), Math.PI, 0, 0));
    }
    return GK.merge(P);
  });
  const SERP_JAW = memoG(() => {
    const P = [];
    P.push(at(GK.blob(2.8, 0.6, 1.8, '#3a6680', { seed: 8, lump: 0.08 }), 2.4, -0.3, 0));
    P.push(at(GK.blob(2.2, 0.3, 1.3, '#a83a4a', { seed: 9, lump: 0 }), 2.4, 0.05, 0));
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) P.push(at(GK.cone(0.15, 0.55, '#fff6ea', { segs: 4, lump: 0 }), 4.4 - k * 0.6, 0.4, s * (1.15 - k * 0.04)));
    return GK.merge(P);
  });
  HAZARD_FX.serpent = {
    keep: true,
    place: false,
    build(fx, h, hm) {
      const body = new THREE.Group();
      // it has to read in the black water: its own skin, faintly lit from within and without the
      // clay's dark outline, and lights that shine through the murk (no fog on the eyes and spots)
      const skin = Clay3D.material({ vertexColors: true, wobble: 0.03, freq: 1.2, emissive: 0x0f3644, rim: 0.2 });
      hm.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
      hm.head = new THREE.Group();
      hm.head.add(new THREE.Mesh(SERP_HEAD(), skin));
      hm.jaw = new THREE.Group();
      hm.jaw.position.set(-0.8, -0.4, 0);
      hm.jaw.add(new THREE.Mesh(SERP_JAW(), skin));
      hm.head.add(hm.jaw);
      // great glowing eyes: you see them in the dark before the rest of it
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff27a, fog: false });
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), eyeMat);
        eye.position.set(1.7, 1.3, s * 1.55);
        hm.head.add(eye);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1b1726, fog: false }));
        pupil.position.set(2.0, 1.3, s * 1.6);
        pupil.scale.set(0.5, 1.4, 0.5);
        hm.head.add(pupil);
        const g = fx.glowSprite(0xfff27a, 7);
        g.position.set(2.0, 1.3, s * 1.6);
        hm.head.add(g);
      }
      // glowing markings along the head, and a faint halo of light round it in the dark water
      const marks = [];
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) marks.push(at(GK.blob(0.26, 0.26, 0.26, '#7ff6ff', { seed: 10 + k, lump: 0 }), 0.4 - k * 0.9, 1.0 - k * 0.12, s * (1.75 - k * 0.12)));
      hm.head.add(new THREE.Mesh(GK.merge(marks), hm.glowMat));
      hm.halo = fx.glowSprite(0x7ff6ff, 14);
      hm.halo.position.set(0.5, 0.8, 0);
      hm.head.add(hm.halo);
      hm.head.scale.setScalar(1.35);
      body.add(hm.head);
      hm.segs = new THREE.InstancedMesh(SERP_SEG(), skin, SERP_N);
      hm.spots = new THREE.InstancedMesh(SERP_SPOTS(), hm.glowMat, SERP_N);
      hm.spots.setColorAt(0, new THREE.Color()); // (a glow that ripples down the body: see update)
      hm.col = new THREE.Color();
      for (const m of [hm.segs, hm.spots]) {
        m.frustumCulled = false;
        body.add(m);
      }
      // the light it carries: lights the road round its head and the kart it is after. In the
      // scene from the start (at 0 while it sleeps), not in its group, which hides while it
      // sleeps: a light coming and going would rebuild every material's shader mid-race
      hm.light = new THREE.PointLight(0x7ff6ff, 0, 36, 1.2);
      fx.scene.add(hm.light);
      hm.M = new THREE.Matrix4();
      hm.q = new THREE.Quaternion();
      hm.v = new THREE.Vector3();
      hm.sc = new THREE.Vector3();
      hm.e = new THREE.Euler(0, 0, 0, 'YXZ');
      hm.pt = {};
      hm.prev = new THREE.Vector3();
      return body;
    },
    update(fx, hm, h, time) {
      const T = fx.race.track, p = T.main;
      const rise = h.rise || 0;
      hm.mesh.visible = rise > 0.01 || h.mode === 'chase';
      if (!hm.mesh.visible) {
        hm.light.intensity = 0;
        return;
      }
      const sink = (1 - rise) * 14;
      // the body: segments following the road behind the head, writhing from side to side and
      // trailing down into the deep
      let px = 0, py = 0, pz = 0;
      for (let k = 0; k < SERP_N; k++) {
        const s = (h.hs || 0) - 2.2 - k * 2.6;
        const d = (h.hd || 0) + Math.sin(time * 2.4 - k * 0.45) * (1.2 + k * 0.08);
        const q = p.point(Math.max(0, s), d, hm.pt);
        const y = q.y + 2.2 - sink - k * 0.22 + Math.sin(time * 1.7 - k * 0.5) * 0.6;
        const r = 2.1 * (1 - (k / SERP_N) * 0.65);
        if (k > 0) {
          hm.e.set(-Math.atan2(y - py, Math.hypot(q.x - px, q.z - pz)) * 0, -Math.atan2(pz - q.z, px - q.x), 0);
          hm.q.setFromEuler(hm.e);
        } else hm.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -q.head);
        hm.M.compose(hm.v.set(q.x, y, q.z), hm.q, hm.sc.set(r, r, r));
        hm.segs.setMatrixAt(k, hm.M);
        hm.spots.setMatrixAt(k, hm.M);
        // a pulse of light running down its flanks, head to tail, again and again
        const wave = Math.max(0, Math.sin(time * 6 - k * 0.55));
        hm.spots.setColorAt(k, hm.col.setScalar(0.35 + 0.65 * wave * wave));
        px = q.x;
        py = y;
        pz = q.z;
      }
      hm.segs.instanceMatrix.needsUpdate = true;
      hm.spots.instanceMatrix.needsUpdate = true;
      hm.spots.instanceColor.needsUpdate = true;
      // the head: at the hazard, along the road, rearing up as it nears its prey
      const lunge = h.gap < 12 ? 1 - h.gap / 12 : 0;
      hm.head.position.set(h.x, h.y + 1.2 + lunge * 1.2 + Math.sin(time * 2.4) * 0.3, h.z);
      hm.head.rotation.set(0, -(h.head || 0) + Math.sin(time * 2.4) * 0.12, Math.sin(time * 1.3) * 0.08 + lunge * 0.15, 'YXZ');
      hm.jaw.rotation.z = -(0.15 + (h.jaw || 0) * 0.75) * (0.8 + 0.2 * Math.sin(time * 9));
      // its light: above and ahead of the snout, brighter as it closes in; the halo breathes
      const fx0 = Math.cos(h.head || 0), fz0 = Math.sin(h.head || 0);
      hm.light.position.set(h.x + fx0 * 5, hm.head.position.y + 4, h.z + fz0 * 5);
      hm.light.intensity = rise * (40 + lunge * 15) * (0.9 + 0.1 * Math.sin(time * 3));
      // (the halo fades as it closes in: right behind you it would only wash out the picture)
      hm.halo.material.opacity = rise * (0.3 + 0.12 * Math.sin(time * 3)) * (1 - lunge * 0.8);
      if (hm.near && rise > 0.2 && Math.random() < CFG.particles) fx.clay.spawn(h.x + (Math.random() - 0.5) * 4, h.y + 2 + Math.random() * 2, h.z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.18 + Math.random() * 0.2, '#cfeeff', 0.9, -2, 1);
    },
    bits: () => ['#3a6680', '#c8344a', '#7ff6ff'],
  };

  // ---------------------------------------------------------------- weather
  Object.assign(AMBIENT_LOOKS, {
    // fine spray blowing off the sea
    spray: { n: 420, box: [100, 30, 100], drift: [2.2, 0.15, 0.8], sway: 1.1, size: 0.16, color: '#ffffff', opacity: 0.55 },
    // plankton and sand motes drifting in the reef's sunlit water
    plankton: { n: 700, box: [80, 40, 80], drift: [0.25, 0.35, 0.12], sway: 1.5, size: 0.18, color: '#eafcff', opacity: 0.7, add: true, twinkle: 0.4 },
    // marine snow falling through the dark, and glowing specks
    abyssal: { n: 900, box: [80, 40, 80], drift: [0.05, -0.45, 0.03], sway: 0.6, size: 0.2, color: '#9fe8ff', opacity: 0.85, add: true, twinkle: 0.7 },
  });
})();
