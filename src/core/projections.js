/* Projection definitions and makeProj(), which returns everything a view needs:
 * fwd, inv, bounds, outline, folds and the clippable pieces. See docs/architecture.md. */
import { DEG, JITTER, PI, RAD, angle, dot, lerpN, matMul, matVec, norm, orient } from './vector.js';
import { SIN60, inv3, solid } from './solids.js';
import {
  HEALPIX_BENDS,
  HEALPIX_CUTS,
  PEIRCE_BENDS,
  PEIRCE_CUTS,
  healpix,
  healpixInv,
  cutPiece,
  nicolosi,
  nicolosiInv,
  peirce,
  peirceInv,
} from './lunes.js';
import { joinOutline } from './rings2d.js';

export const PROJ = {
  equirect: { n: 'Equirectangular', g: 'World maps', t: 'cyl' },
  mercator: { n: 'Mercator', g: 'World maps', t: 'cyl' },
  mollweide: { n: 'Mollweide', g: 'World maps', t: 'cyl' },
  robinson: { n: 'Robinson', g: 'World maps', t: 'cyl' },
  equalearth: { n: 'Equal Earth', g: 'World maps', t: 'cyl' },
  healpix: { n: 'HEALPix', g: 'World maps', t: 'lune' },
  peirce: { n: 'Peirce quincuncial', g: 'World maps', t: 'lune' },
  ico: { n: 'Icosahedron', g: 'Polyhedra', t: 'poly' },
  octa: { n: 'Octahedron', g: 'Polyhedra', t: 'poly' },
  octabutterfly: { n: 'Octahedron butterfly', g: 'Polyhedra', t: 'poly' },
  tetra: { n: 'Tetrahedron', g: 'Polyhedra', t: 'poly' },
  tetrastrip: { n: 'Tetrahedron strip', g: 'Polyhedra', t: 'poly' },
  stereo: { n: 'Stereographic', g: 'Azimuthal', t: 'azi', r: 90, max: 150 },
  laea: { n: 'Lambert equal-area', g: 'Azimuthal', t: 'azi', r: 180, max: 180 },
  aeqd: { n: 'Azimuthal equidistant', g: 'Azimuthal', t: 'azi', r: 180, max: 180 },
  ortho: { n: 'Orthographic', g: 'Azimuthal', t: 'azi', r: 90, max: 90 },
  nicolosi: { n: 'Nicolosi globular', g: 'Azimuthal', t: 'azi', r: 90, max: 90 },
};
const RX = [
  1, 0.9986, 0.9954, 0.99, 0.9822, 0.973, 0.96, 0.9427, 0.9216, 0.8962, 0.8679, 0.835, 0.7986, 0.7597, 0.7186,
  0.6732, 0.6213, 0.5722, 0.5322,
];
const RY = [
  0, 0.062, 0.124, 0.186, 0.248, 0.31, 0.372, 0.434, 0.4958, 0.5571, 0.6176, 0.6769, 0.7346, 0.7903, 0.8435,
  0.8936, 0.9394, 0.9761, 1,
];
const cubic = (T, x, odd) => {
  const i = Math.min(17, Math.floor(x));
  const f = x - i;
  const g = (j) => (j < 0 ? (odd ? -T[-j] : T[-j]) : j > 18 ? 2 * T[18] - T[17] : T[j]);
  const a = g(i - 1);
  const b = g(i);
  const c = g(i + 1);
  const d = g(i + 2);
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
};
const MERC = 85.0511287798 * RAD;
const CYL = {
  // x = lon * k(lat), y = y(lat); returns [k, y]
  equirect: (p) => [1, p],
  mercator: (p) => {
    p = Math.max(-MERC, Math.min(MERC, p));
    return [1, Math.log(Math.tan(PI / 4 + p / 2))];
  },
  mollweide: (p) => {
    if (Math.abs(p) > PI / 2 - 1e-9) return [0, Math.sign(p) * Math.SQRT2];
    let t = p;
    const q = PI * Math.sin(p);
    let lo = -PI / 2;
    let hi = PI / 2;
    for (let i = 0; i < 40; i++) {
      const f = 2 * t + Math.sin(2 * t) - q;
      if (Math.abs(f) < 1e-13) break;
      f > 0 ? (hi = t) : (lo = t);
      const n = t - f / (2 + 2 * Math.cos(2 * t));
      t = n > lo && n < hi ? n : (lo + hi) / 2;
    }
    return [((2 * Math.SQRT2) / PI) * Math.cos(t), Math.SQRT2 * Math.sin(t)];
  },
  robinson: (p) => {
    const a = Math.min(18, (Math.abs(p) * DEG) / 5);
    return [0.8487 * cubic(RX, a, false), Math.sign(p) * 1.3523 * cubic(RY, a, true)];
  },
  equalearth: (p) => {
    const A = 1.340264;
    const B = -0.081106;
    const C = 0.000893;
    const D = 0.003796;
    const t = Math.asin(SIN60 * Math.sin(p));
    const t2 = t * t;
    const t6 = t2 * t2 * t2;
    return [
      (2 * Math.sqrt(3) * Math.cos(t)) / (3 * (9 * D * t6 * t2 + 7 * C * t6 + 3 * B * t2 + A)),
      t * (A + B * t2 + t6 * (C + D * t2)),
    ];
  },
};
export const AZI = {
  // radius from angle, angle from radius
  ortho: [Math.sin, (r) => Math.asin(Math.min(1, r))],
  stereo: [(c) => 2 * Math.tan(c / 2), (r) => 2 * Math.atan(r / 2)],
  laea: [(c) => 2 * Math.sin(c / 2), (r) => 2 * Math.asin(Math.min(1, r / 2))],
  aeqd: [(c) => c, (r) => r],
};
const invTables = {};
/* Map height -> sine of latitude (S) and squared x scale (K). Stored in this form because latitude,
   and Mollweide's x scale, change infinitely fast with height at the poles. These do not. */
function invTable(id) {
  if (invTables[id]) return invTables[id];
  const f = CYL[id];
  const n = 4096;
  const Y = f(PI / 2)[1];
  const S = new Float64Array(n + 1);
  const K = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const y = -Y + (2 * Y * i) / n;
    let lo = -PI / 2;
    let hi = PI / 2;
    if (id === 'mercator') {
      lo = -MERC;
      hi = MERC;
    }
    for (let j = 0; j < 44; j++) {
      const m = (lo + hi) / 2;
      f(m)[1] < y ? (lo = m) : (hi = m);
    }
    S[i] = Math.sin((lo + hi) / 2);
    K[i] = f((lo + hi) / 2)[0] ** 2;
  }
  return (invTables[id] = { S, K, Y, n });
}
function boundsOf(polys) {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const q of polys)
    for (const p of q) {
      x0 = Math.min(x0, p[0]);
      y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]);
      y1 = Math.max(y1, p[1]);
    }
  return [x0, y0, x1, y1];
}

/* cfg: {id, lon, lat, spin, pole, radius, double} */
export function makeProj(cfg) {
  const id = cfg.id;
  const def = PROJ[id];
  const R0 = orient(cfg.lon || 0, cfg.lat || 0, cfg.spin || 0);
  const R = matMul(JITTER, R0);
  const P = { id, type: def.t, R, R0, pieces: [], folds: [] };
  if (def.t === 'cyl') {
    const raw = CYL[id];
    const fw = (lo, la) => {
      const q = raw(la);
      return [lo * q[0], q[1]];
    };
    const ll = (v) => [Math.atan2(v[1], v[0]), Math.atan2(v[2], Math.hypot(v[0], v[1]))];
    P.fwd = (v) => {
      const l = ll(v);
      return fw(l[0], l[1]);
    };
    const T = invTable(id);
    const W = PI * raw(0)[0];
    P.inv = (x, y) => {
      const f = ((y / T.Y + 1) / 2) * T.n;
      if (f < 0 || f > T.n) return null;
      const i = Math.min(T.n - 1, f | 0);
      const u = f - i;
      const k = Math.sqrt(T.K[i] + (T.K[i + 1] - T.K[i]) * u);
      const s = T.S[i] + (T.S[i + 1] - T.S[i]) * u;
      const lo = x / k;
      if (!(Math.abs(lo) <= PI)) return null;
      const c = Math.sqrt(1 - s * s);
      return [c * Math.cos(lo), c * Math.sin(lo), s];
    };
    const bp = [];
    for (let i = 0; i <= 90; i++) bp.push(i / 90);
    for (let i = 0; i <= 90; i++) bp.push(2 + i / 90);
    const pc = {
      L: 4,
      bp,
      fwd: P.fwd,
      test: norm([-1, 0, 0.3137]),
      bpt: (b) =>
        b <= 1
          ? fw(PI, (b - 0.5) * PI)
          : b < 2
            ? fw(PI * (3 - 2 * b), PI / 2)
            : b <= 3
              ? fw(-PI, (2.5 - b) * PI)
              : fw(PI * (2 * b - 7), -PI / 2),
      clip(a, b, out) {
        const sa = a[1] >= 0;
        const sb = b[1] >= 0;
        if (sa !== sb) {
          const t = a[1] / (a[1] - b[1]);
          const x = a[0] + (b[0] - a[0]) * t;
          if (x < 0) {
            const z = a[2] + (b[2] - a[2]) * t;
            const la = Math.atan2(z, -x);
            const e = la / PI + 0.5;
            const w = 2.5 - la / PI;
            const m = norm([x, 0, z]);
            out.push(
              { k: 0, v0: a, v1: m, b0: null, b1: sa ? e : w, pc },
              { k: t, v0: m, v1: b, b0: sa ? w : e, b1: null, pc },
            );
            return;
          }
        }
        out.push({ k: 0, v0: a, v1: b, b0: null, b1: null, pc });
      },
    };
    P.pieces = [pc];
    P.outline = [bp.map(pc.bpt)];
    P.bounds = [-W, -T.Y, W, T.Y];
    P.clampY = id === 'mercator' ? T.Y - 1e-7 : 0;
  } else if (def.t === 'azi') {
    /* One disc, or two hemispheres side by side: the right-hand disc is centred on
       the antipode and turned about the local vertical, so the discs touch at a true
       shared point and both keep the same "up". */
    const two = !!cfg.double;
    const glob = id === 'nicolosi';
    const [rf, ri] = AZI[id] || [];
    const th = two
      ? PI / 2
      : Math.min(id === 'ortho' ? 89.999 : 179.9, Math.min(def.max, cfg.radius || def.r)) * RAD;
    const ct = two ? 0 : Math.cos(th);
    const rm = glob ? PI / 2 : rf(th);
    const bp = [];
    for (let i = 0; i < 360; i++) bp.push(i * RAD);
    const az = (v) => {
      const a = Math.atan2(v[2], v[1]);
      return a < 0 ? a + 2 * PI : a;
    };
    const disc = (g, ox) => {
      const flip = g > 0 ? (v) => v : (v) => [-v[0], -v[1], v[2]];
      const fwd = (w) => {
        const v = flip(w);
        if (glob) {
          const p = nicolosi(Math.atan2(v[1], v[0]), Math.atan2(v[2], Math.hypot(v[0], v[1])));
          return [ox + p[0], p[1]];
        }
        const h = Math.hypot(v[1], v[2]);
        if (h < 1e-15) return [ox, 0];
        const r = rf(Math.atan2(h, v[0])) / h;
        return [ox + v[1] * r, v[2] * r];
      };
      const inv = (x, y) => {
        x -= ox;
        const r = Math.hypot(x, y);
        if (r > rm) return null;
        if (glob) {
          const [lo, la] = nicolosiInv(x, y);
          const c = Math.cos(la);
          return flip([c * Math.cos(lo), c * Math.sin(lo), Math.sin(la)]);
        }
        if (r < 1e-12) return flip([1, 0, 0]);
        const c = ri(r);
        const s = Math.sin(c) / r;
        return flip([Math.cos(c), x * s, y * s]);
      };
      const pc = {
        L: 2 * PI,
        bp,
        fwd,
        inv,
        test: flip([ct, Math.sin(th) * Math.cos(1.2345), Math.sin(th) * Math.sin(1.2345)]),
        bpt: (b) => [ox + rm * Math.cos(b), rm * Math.sin(b)],
        clip(a0, b0, out) {
          const a = flip(a0);
          const b = flip(b0);
          if (th < 1.5708 && a[0] < 0 && b[0] < 0) return;
          const w = angle(a, b);
          const all = { k: 0, v0: a0, v1: b0, b0: null, b1: null, pc };
          if (w < 1e-15) {
            if (a[0] >= ct) out.push(all);
            return;
          }
          const d = dot(a, b);
          const u = norm([b[0] - a[0] * d, b[1] - a[1] * d, b[2] - a[2] * d]);
          const Q = Math.hypot(a[0], u[0]);
          const k = ct / Q;
          if (k >= 1) return;
          if (k <= -1) {
            out.push(all);
            return;
          }
          const f0 = Math.atan2(u[0], a[0]);
          const h = Math.acos(k);
          const at = (f) => {
            const c = Math.cos(f);
            const s = Math.sin(f);
            return [a[0] * c + u[0] * s, a[1] * c + u[1] * s, a[2] * c + u[2] * s];
          };
          for (let m = -1; m <= 1; m++) {
            const s = f0 - h + m * 2 * PI;
            const e = f0 + h + m * 2 * PI;
            const lo = Math.max(0, s);
            const hi = Math.min(w, e);
            if (lo >= hi) continue;
            const v0 = lo > 0 ? at(lo) : a;
            const v1 = hi < w ? at(hi) : b;
            out.push({
              k: lo,
              v0: flip(v0),
              v1: flip(v1),
              b0: lo > 0 ? az(v0) : null,
              b1: hi < w ? az(v1) : null,
              pc,
            });
          }
        },
      };
      return pc;
    };
    P.pieces = two ? [disc(1, -rm), disc(-1, rm)] : [disc(1, 0)];
    const [A, B] = P.pieces;
    P.fwd = two ? (v) => (v[0] >= 0 ? A : B).fwd(v) : A.fwd;
    P.inv = two ? (x, y) => (x < 0 ? A : B).inv(x, y) : A.inv;
    if (!two) P.inside = (v) => v[0] >= ct;
    P.outline = P.pieces.map((pc) => bp.map(pc.bpt));
    P.bounds = two ? [-2 * rm, -rm, 2 * rm, rm] : [-rm, -rm, rm, rm];
  } else if (def.t === 'lune') {
    /* Drawn in four lunes between half meridians: around the poles for HEALPix, around the centre
       for Peirce. One piece, cut only where the map's outline runs between the lunes. */
    const L =
      id === 'healpix'
        ? cutPiece([0, 0, -1], [1, 0, 0], [0, 1, 0], 4, -PI, healpix, HEALPIX_BENDS, HEALPIX_CUTS)
        : cutPiece([1, 0, 0], [0, 1, 0], [0, 0, 1], 4, -PI / 4, peirce, PEIRCE_BENDS, PEIRCE_CUTS);
    P.pieces = L.pieces;
    P.fwd = L.fwd;
    P.inv = id === 'healpix' ? healpixInv : peirceInv;
    P.outline = L.outline;
    P.bounds = boundsOf(L.polys);
  } else {
    const F = solid(id, cfg.pole);
    const [x0, y0, x1, y1] = boundsOf(F.map((f) => f.p));
    const ox = (x0 + x1) / 2;
    const oy = (y0 + y1) / 2;
    P.bounds = [x0 - ox, y0 - oy, x1 - ox, y1 - oy];
    P.pieces = F.map((f) => {
      const [A, B, C] = f.v;
      const q = f.p.map((p) => [p[0] - ox, p[1] - oy]);
      const M = inv3(A, B, C);
      const c = norm([A[0] + B[0] + C[0], A[1] + B[1] + C[1], A[2] + B[2] + C[2]]);
      const flat = (w) => {
        const s = w[0] + w[1] + w[2];
        return [
          (w[0] * q[0][0] + w[1] * q[1][0] + w[2] * q[2][0]) / s,
          (w[0] * q[0][1] + w[1] * q[1][1] + w[2] * q[2][1]) / s,
        ];
      };
      const D = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      const pc = {
        L: 3,
        bp: [0, 1, 2],
        c,
        M,
        q,
        V: f.v,
        far: Math.cos(Math.min(PI, angle(c, A) + 0.46)),
        linear: true,
        fwd: (v) => flat(matVec(M, v)),
        test: lerpN(A, B, 0.3719),
        bary: (x, y) => {
          const u = ((x - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (y - q[0][1])) / D;
          const w = ((q[1][0] - q[0][0]) * (y - q[0][1]) - (x - q[0][0]) * (q[1][1] - q[0][1])) / D;
          return [1 - u - w, u, w];
        },
        bpt: (b) => {
          b = ((b % 3) + 3) % 3;
          const i = Math.min(2, Math.floor(b));
          const t = b - i;
          const m = q[i];
          const n = q[(i + 1) % 3];
          return [m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t];
        },
        clip(a, b, out) {
          const wa = matVec(M, a);
          const wb = matVec(M, b);
          let t0 = 0;
          let t1 = 1;
          let e0 = -1;
          let e1 = -1;
          for (let i = 0; i < 3; i++) {
            const p = wa[i];
            const r = wb[i];
            if (p < 0 && r < 0) return;
            if (p < 0) {
              const t = p / (p - r);
              if (t > t0) {
                t0 = t;
                e0 = i;
              }
            } else if (r < 0) {
              const t = p / (p - r);
              if (t < t1) {
                t1 = t;
                e1 = i;
              }
            }
          }
          if (t0 >= t1) return;
          const bpar = (t, o) => {
            const i = (o + 1) % 3;
            const j = (o + 2) % 3;
            const wi = wa[i] + (wb[i] - wa[i]) * t;
            const wj = wa[j] + (wb[j] - wa[j]) * t;
            return i + Math.max(0, Math.min(1, wj / (wi + wj)));
          };
          out.push({
            k: t0,
            v0: e0 < 0 ? a : lerpN(a, b, t0),
            v1: e1 < 0 ? b : lerpN(a, b, t1),
            b0: e0 < 0 ? null : bpar(t0, e0),
            b1: e1 < 0 ? null : bpar(t1, e1),
            pc,
          });
        },
      };
      return pc;
    });
    const J = joinOutline(P.pieces.map((pc) => pc.q));
    P.outline = J.outline;
    P.folds = J.shared;
    P.fwd = (v) => {
      let b = P.pieces[0];
      let d = -2;
      for (const pc of P.pieces) {
        const k = dot(pc.c, v);
        if (k > d) {
          d = k;
          b = pc;
        }
      }
      return b.fwd(v);
    };
    let last = P.pieces[0];
    const hit = (pc, x, y) => {
      const w = pc.bary(x, y);
      if (w[0] < -1e-9 || w[1] < -1e-9 || w[2] < -1e-9) return null;
      const V = pc.V;
      return norm([0, 1, 2].map((k) => w[0] * V[0][k] + w[1] * V[1][k] + w[2] * V[2][k]));
    };
    P.inv = (x, y) => {
      let v = hit(last, x, y);
      if (v) return v;
      for (const pc of P.pieces)
        if ((v = hit(pc, x, y))) {
          last = pc;
          return v;
        }
      return null;
    };
  }
  P.visible = (v) => !P.inside || P.inside(v);
  return P;
}
