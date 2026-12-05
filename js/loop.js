'use strict';
// Loops (pure: no rendering, shared with the Node tests).
// The road is a height field (track.js): every sample has a position, a height and a bank, and
// gravity points down. A loop goes vertical and upside down, which a height field cannot hold, so
// a loop is a rail of its own: a 3D curve with a frame (forward, up, right) every half unit, that
// a kart is locked onto from its entrance to its exit (see Kart.updateLoop).
//
// Inside a loop the kart drives on the loop "unrolled" into a flat strip: u = distance along the
// loop, d = offset across it, yaw = heading relative to the loop's own forward. So steering,
// drifting, boosts, walls and bumps work as on a straight road, and only its 3D position and
// orientation come from the curve. Like anti-gravity road it is magnetic: the wheels fold, nobody
// falls off and a kart never drops below a minimum speed inside.
//
// Shape. A loop of radius r climbs from the road, turns over at the top (2r up) and comes down
// again, moving forward k units per radian as it goes round, so the way down passes beside the
// way up. To pass *beside* it the loop also shifts sideways by w over each turn: the exit lies w
// units to one side of the entrance (side 1 right, -1 left), like a real roller-coaster loop.
// turns: 2 makes a double loop (two loops one after the other, each shifting by w).
//
// The main road under a loop is a pair of arcs (an S) that carries the road from the loop's
// entrance to its exit, with the same heading at both ends. It is never driven (a kart crossing
// the entrance is put on the loop) and never drawn; it only keeps the road continuous, so race
// progress, places and timing map the loop onto the main road. LoopKit.segments(spec) gives the
// two arcs for a course to put in its walk; the course lists the loop in loops: [{seg, ...spec}]
// with seg = the index of the first arc.

const LoopKit = {
  // defaults for a loop spec
  spec(o) {
    return Object.assign({ r: 12, k: 2.6, w: 15, turns: 1, side: 1, hw: 6.2 }, o);
  },
  // The S of two arcs under a loop: forward D = 2 pi k turns, sideways W = w turns.
  segments(o) {
    const q = LoopKit.spec(o);
    const D = 2 * Math.PI * q.k * q.turns, W = q.w * q.turns;
    const half = Math.atan2(W, D); // half the turn of each arc
    const a = 2 * half;
    const rad = D / (2 * Math.sin(a));
    const deg = (a * 180) / Math.PI;
    const base = { rad, hw: q.hw, sh: 1, wallL: true, wallR: true, loop: true };
    return q.side > 0 ? [Object.assign({ r: deg }, base), Object.assign({ l: deg }, base)] : [Object.assign({ l: deg }, base), Object.assign({ r: deg }, base)];
  },
};

class LoopRail {
  // track: the Track (its main road must already be built); o: the course's loop spec; id: index
  constructor(track, o, id) {
    const q = LoopKit.spec(o);
    this.id = id;
    this.spec = q;
    this.track = track;
    const main = track.main;
    this.s0 = track.segS(q.seg, 0);
    this.s1 = track.segS(q.seg + 1, 1);
    this.hw = q.hw;
    this.turns = q.turns;
    this.r = q.r;
    const p0 = main.point(this.s0, 0), p1 = main.point(this.s1, 0);
    // the entrance frame: T along the road, N to its right, Y up. (Taken from the straight road
    // just before it: a sample's own tangent averages its neighbours, and the S under a loop is
    // tight enough to tilt it.)
    const T = flatDir(main.point(this.s0 - 4, 0), p0), N = [-T[2], 0, T[0]];
    this.base = [p0.x, p0.yc, p0.z];
    this.head0 = Math.atan2(T[2], T[0]); // the road's heading at the entrance (and at the exit)
    // check the S under the loop really ends where the loop does
    const D = 2 * Math.PI * q.k * q.turns, W = q.w * q.turns * q.side;
    const ex = p0.x + T[0] * D + N[0] * W, ez = p0.z + T[2] * D + N[2] * W;
    if (Math.hypot(ex - p1.x, ez - p1.z) > 0.6) throw new Error(`${track.id}: loop ${id} does not land on its exit (off by ${Math.hypot(ex - p1.x, ez - p1.z).toFixed(2)})`);
    if (Math.abs(p1.yc - p0.yc) > 0.05) throw new Error(`${track.id}: loop ${id} must start and end at the same height`);
    // the centre line, finely in the turning angle th
    const R = q.r, k = q.k, turns = q.turns, n = Math.ceil(900 * turns);
    const thMax = 2 * Math.PI * turns;
    // sideways shift: over each turn it grows with the distance travelled (so the loop twists
    // evenly), eased in and out at the bottom so the road runs straight into and out of it
    const ease = (x) => x * x * (3 - 2 * x);
    const lat = new Float64Array(n + 1);
    {
      const per = Math.round(n / turns);
      for (let t = 0; t < turns; t++) {
        let acc = 0;
        const w = new Float64Array(per + 1);
        for (let j = 1; j <= per; j++) {
          const ph = ((j - 0.5) / per) * 2 * Math.PI;
          const sp = Math.sqrt(k * k + R * R + 2 * k * R * Math.cos(ph));
          const e = ease(Math.min(1, ph / 0.7)) * ease(Math.min(1, (2 * Math.PI - ph) / 0.7));
          acc += sp * e;
          w[j] = acc;
        }
        for (let j = 0; j <= per; j++) {
          const i = t * per + j;
          if (i <= n) lat[i] = (t + w[j] / acc) * q.w * q.side;
        }
      }
    }
    const raw = [];
    for (let i = 0; i <= n; i++) {
      const th = (i / n) * thMax;
      const a = k * th + R * Math.sin(th), h = R * (1 - Math.cos(th)), l = lat[i];
      raw.push([this.base[0] + T[0] * a + N[0] * l, this.base[1] + h, this.base[2] + T[2] * a + N[2] * l, th]);
    }
    // resample by arc length every half unit
    const cum = [0];
    for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]));
    const L = cum[cum.length - 1];
    this.length = L;
    this.step = 0.5;
    const m = Math.ceil(L / this.step) + 1;
    this.n = m;
    this.step = L / (m - 1);
    const P = (this.P = new Float32Array(m * 3));
    const th = (this.th = new Float32Array(m));
    let j = 0;
    for (let i = 0; i < m; i++) {
      const s = i * this.step;
      while (j < cum.length - 2 && cum[j + 1] < s) j++;
      const f = Math.min(1, Math.max(0, (s - cum[j]) / (cum[j + 1] - cum[j] || 1)));
      for (let c = 0; c < 3; c++) P[i * 3 + c] = raw[j][c] + (raw[j + 1][c] - raw[j][c]) * f;
      th[i] = raw[j][3] + (raw[j + 1][3] - raw[j][3]) * f;
    }
    // frames: F forward, U "up" (towards the middle of the loop: the road's normal), Rt right
    const F = (this.F = new Float32Array(m * 3)), Up = (this.U = new Float32Array(m * 3)), Rt = (this.R = new Float32Array(m * 3));
    for (let i = 0; i < m; i++) {
      const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
      let fx = P[b * 3] - P[a * 3], fy = P[b * 3 + 1] - P[a * 3 + 1], fz = P[b * 3 + 2] - P[a * 3 + 2];
      let fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      // inward normal of the plain (unshifted) loop at this angle: forward of the circle turned up
      const t = th[i];
      const pa = k + R * Math.cos(t), ph = R * Math.sin(t), pl = Math.hypot(pa, ph) || 1;
      let ux = T[0] * (-ph / pl), uy = pa / pl, uz = T[2] * (-ph / pl);
      const dot = ux * fx + uy * fy + uz * fz;
      ux -= dot * fx; uy -= dot * fy; uz -= dot * fz;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      // right = forward x up
      const rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux;
      F.set([fx, fy, fz], i * 3);
      Up.set([ux, uy, uz], i * 3);
      Rt.set([rx, ry, rz], i * 3);
    }
    // the very ends are exactly the road's frame, so a kart drives on and off without a kink
    F.set(T, 0); Up.set([0, 1, 0], 0); Rt.set(N, 0);
    const pe = main.point(this.s1, 0), Te = flatDir(pe, main.point(this.s1 + 4, 0));
    F.set(Te, (m - 1) * 3); Up.set([0, 1, 0], (m - 1) * 3); Rt.set([-Te[2], 0, Te[0]], (m - 1) * 3);
    this.exit = [pe.x, pe.yc, pe.z];
  }

  // The main-road s a kart u units into the loop counts as (for progress and places).
  mainS(u) {
    return this.s0 + (this.s1 - this.s0) * U.clamp(u / this.length, 0, 1);
  }

  // Frame at u (interpolated). Beyond either end it runs straight on along the end's tangent
  // (the camera looks there). out: {x, y, z, fx, fy, fz, ux, uy, uz, rx, ry, rz}
  frame(u, out = {}) {
    const P = this.P, F = this.F, Up = this.U, Rt = this.R, m = this.n;
    let i0, i1, f, ext = 0;
    if (u <= 0) {
      i0 = i1 = 0;
      f = 0;
      ext = u;
    } else if (u >= this.length) {
      i0 = i1 = m - 1;
      f = 0;
      ext = u - this.length;
    } else {
      const x = u / this.step;
      i0 = Math.floor(x);
      i1 = Math.min(m - 1, i0 + 1);
      f = x - i0;
    }
    const L = (A, c) => A[i0 * 3 + c] + (A[i1 * 3 + c] - A[i0 * 3 + c]) * f;
    out.fx = L(F, 0); out.fy = L(F, 1); out.fz = L(F, 2);
    out.ux = L(Up, 0); out.uy = L(Up, 1); out.uz = L(Up, 2);
    out.rx = L(Rt, 0); out.ry = L(Rt, 1); out.rz = L(Rt, 2);
    // renormalise (lerped unit vectors shrink a little)
    const nf = Math.hypot(out.fx, out.fy, out.fz) || 1, nu = Math.hypot(out.ux, out.uy, out.uz) || 1, nr = Math.hypot(out.rx, out.ry, out.rz) || 1;
    out.fx /= nf; out.fy /= nf; out.fz /= nf;
    out.ux /= nu; out.uy /= nu; out.uz /= nu;
    out.rx /= nr; out.ry /= nr; out.rz /= nr;
    out.x = L(P, 0) + out.fx * ext;
    out.y = L(P, 1) + out.fy * ext;
    out.z = L(P, 2) + out.fz * ext;
    return out;
  }
  // World position u along, d right of the centre line and h above the road.
  point(u, d = 0, h = 0, out = {}) {
    const fr = this.frame(u, out);
    out.x += fr.rx * d + fr.ux * h;
    out.y += fr.ry * d + fr.uy * h;
    out.z += fr.rz * d + fr.uz * h;
    return out;
  }
}

// Unit direction from road point a to road point b, level.
function flatDir(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  return [dx / l, 0, dz / l];
}
