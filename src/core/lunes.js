/* Formulas for HEALPix, Peirce quincuncial and Nicolosi globular, and the single piece the first
 * two are drawn in, cut along half meridians. See docs/architecture.md. */
import { PI, dot, lerpN } from './vector.js';
import { area2, joinOutline } from './rings2d.js';

const H = PI / 2;
const Q = PI / 4;

/* ---- One piece, cut along some half meridians around an axis ----
   The map is drawn in n lunes, between azimuths a0 + k·w and a0 + (k+1)·w (w = 2π/n), measured
   around A from E towards F. raw(v, k) places a local vector of lune k on the plane. It must be
   continuous across lune borders, except along the cuts, and map each lune's border to straight
   segments that bend only at the angles from A listed in bends. A cut is {al, t0, t1}: the
   border at azimuth al, between angles t0 and t1 from A. Cuts are where the map's outline runs;
   elsewhere the lunes join. */
export function cutPiece(A, E, F, n, a0, raw, bends, cuts) {
  const w = (2 * PI) / n;
  const at = (al, th) => {
    const c = Math.cos(al) * Math.sin(th);
    const s = Math.sin(al) * Math.sin(th);
    const h = Math.cos(th);
    return [0, 1, 2].map((i) => A[i] * h + E[i] * c + F[i] * s);
  };
  const lune = (al) => ((Math.floor((al - a0) / w) % n) + n) % n;
  const fwd = (v) => raw(v, lune(Math.atan2(dot(v, F), dot(v, E))));
  // the outline: each lune's border on the plane, joined where lunes meet
  const ts = [0, ...bends, PI];
  const polys = [];
  for (let k = 0; k < n; k++) {
    const m0 = a0 + k * w;
    const q = [
      ...ts.map((t) => raw(at(m0, t), k)),
      ...ts
        .slice(1, -1)
        .reverse()
        .map((t) => raw(at(m0 + w, t), k)),
    ];
    polys.push(area2(q) < 0 ? q.reverse() : q);
  }
  const J = joinOutline(polys);
  const out = J.outline[0];
  const N = out.length;
  // position along the outline of a plane point on it: edge index plus fraction
  const bOf = (p) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < N; i++) {
      const a = out[i];
      const b = out[(i + 1) % N];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const f = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(a[0] + dx * f - p[0], a[1] + dy * f - p[1]);
      if (d < bd) {
        bd = d;
        best = i + f;
      }
    }
    return best >= N ? best - N : best;
  };
  const C = cuts.map(({ al, t0, t1 }) => ({
    t0,
    t1,
    n: [0, 1, 2].map((i) => F[i] * Math.cos(al) - E[i] * Math.sin(al)), // positive where the azimuth grows
    u: [0, 1, 2].map((i) => E[i] * Math.cos(al) + F[i] * Math.sin(al)),
    below: lune(al - w / 2),
    above: lune(al + w / 2),
  }));
  const thOf = (v) => Math.atan2(Math.hypot(dot(v, E), dot(v, F)), dot(v, A));
  const pc = {
    L: N,
    bp: out.map((_, i) => i),
    fwd,
    bpt: (b) => {
      const i = Math.floor(b) % N;
      const f = b - Math.floor(b);
      const a = out[i];
      const c = out[(i + 1) % N];
      return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
    },
    // on a cut, so never strictly inside a ring that does not cross the outline
    test: at(cuts[0].al, (cuts[0].t0 + cuts[0].t1) / 2 + 0.0123),
    clip(a, b, res) {
      const xs = [];
      for (const c of C) {
        const sa = dot(c.n, a);
        const sb = dot(c.n, b);
        if (sa < 0 === sb < 0) continue;
        const t = sa / (sa - sb);
        const m = lerpN(a, b, t);
        if (dot(m, c.u) <= 0) continue;
        const th = thOf(m);
        if (th < c.t0 || th > c.t1) continue;
        // leaving the lune on one side of the cut, entering the one on the other
        const [from, to] = sa < 0 ? [c.below, c.above] : [c.above, c.below];
        xs.push({ t, m, out: bOf(raw(m, from)), in: bOf(raw(m, to)) });
      }
      if (!xs.length) {
        res.push({ k: 0, v0: a, v1: b, b0: null, b1: null, pc });
        return;
      }
      xs.sort((x, y) => x.t - y.t);
      let v0 = a;
      let b0 = null;
      let k = 0;
      for (const x of xs) {
        res.push({ k, v0, v1: x.m, b0, b1: x.out, pc });
        v0 = x.m;
        b0 = x.in;
        k = x.t;
      }
      res.push({ k, v0, v1: b, b0, b1: null, pc });
    },
  };
  return { pieces: [pc], fwd, outline: J.outline, polys };
}

/* ---- HEALPix: equal-area, with the polar caps cut into four triangles each ---- */
const HC = (k) => -3 * Q + k * H; // the middle of lune k, as a longitude
export function healpix(v, k) {
  const L = HC(k);
  const c = Math.cos(L);
  const s = Math.sin(L);
  const d = Math.atan2(v[1] * c - v[0] * s, v[0] * c + v[1] * s);
  const z = Math.max(-1, Math.min(1, v[2]));
  if (Math.abs(z) <= 2 / 3) return [L + d, ((3 * PI) / 8) * z];
  // √(3(1 − |z|)), written so that it stays accurate beside the poles
  const sg = Math.hypot(v[0], v[1]) * Math.sqrt(3 / (1 + Math.abs(z)));
  return [L + d * sg, Math.sign(z) * Q * (2 - sg)];
}
export function healpixInv(x, y) {
  if (!(Math.abs(x) <= PI && Math.abs(y) <= H)) return null;
  let lon;
  let z;
  let c;
  if (Math.abs(y) <= Q) {
    lon = x;
    z = (8 * y) / (3 * PI);
    c = Math.sqrt(1 - z * z);
  } else {
    const sg = 2 - Math.abs(y) / Q;
    const L = HC(Math.max(0, Math.min(3, Math.floor((x + PI) / H))));
    lon = sg < 1e-12 ? L : L + (x - L) / sg;
    if (Math.abs(lon - L) > Q + 1e-9) return null;
    z = Math.sign(y) * (1 - (sg * sg) / 3);
    c = sg * Math.sqrt((2 - (sg * sg) / 3) / 3);
  }
  return [c * Math.cos(lon), c * Math.sin(lon), z];
}
export const HEALPIX_BENDS = [H - Math.asin(2 / 3), H + Math.asin(2 / 3)];
// angles are measured from the South Pole; the polar caps are cut at longitudes −90, 0 and 90
export const HEALPIX_CUTS = [
  { al: PI, t0: 0, t1: PI },
  ...[-H, 0, H].flatMap((al) => [
    { al, t0: 0, t1: HEALPIX_BENDS[0] },
    { al, t0: HEALPIX_BENDS[1], t1: PI },
  ]),
];

/* ---- Peirce quincuncial: conformal. The hemisphere around the centre fills a square through
   f(z) = ∫ dt / √(1 + t⁴), z being its stereographic projection; the other hemisphere folds out
   of the square's sides as four triangles. ---- */
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const csqrt = (a) => {
  const r = Math.hypot(a[0], a[1]);
  const x = Math.sqrt((r + Math.abs(a[0])) / 2);
  if (x === 0) return [0, 0];
  return a[0] >= 0 ? [x, a[1] / (2 * x)] : [Math.abs(a[1]) / (2 * x), a[1] < 0 ? -x : x];
};
/* Carlson's symmetric elliptic integral R_F, for complex arguments off the negative real axis */
function carlsonRF(x, y, z) {
  for (let i = 0; i < 40; i++) {
    const a = [(x[0] + y[0] + z[0]) / 3, (x[1] + y[1] + z[1]) / 3];
    const m = Math.max(
      Math.hypot(x[0] - a[0], x[1] - a[1]),
      Math.hypot(y[0] - a[0], y[1] - a[1]),
      Math.hypot(z[0] - a[0], z[1] - a[1]),
    );
    if (m < 1e-4 * Math.hypot(a[0], a[1])) break;
    const sx = csqrt(x);
    const sy = csqrt(y);
    const sz = csqrt(z);
    const p = cmul(sx, sy);
    const q = cmul(sy, sz);
    const r = cmul(sz, sx);
    const l = [p[0] + q[0] + r[0], p[1] + q[1] + r[1]];
    x = [(x[0] + l[0]) / 4, (x[1] + l[1]) / 4];
    y = [(y[0] + l[0]) / 4, (y[1] + l[1]) / 4];
    z = [(z[0] + l[0]) / 4, (z[1] + l[1]) / 4];
  }
  const A = [(x[0] + y[0] + z[0]) / 3, (x[1] + y[1] + z[1]) / 3];
  const X = cdiv(x, A).map((t, i) => (i ? -t : 1 - t));
  const Y = cdiv(y, A).map((t, i) => (i ? -t : 1 - t));
  const Z = [-X[0] - Y[0], -X[1] - Y[1]];
  const XY = cmul(X, Y);
  const Z2 = cmul(Z, Z);
  const E2 = [XY[0] - Z2[0], XY[1] - Z2[1]];
  const E3 = cmul(XY, Z);
  const E22 = cmul(E2, E2);
  const E23 = cmul(E2, E3);
  const s = [
    1 - E2[0] / 10 + E3[0] / 14 + E22[0] / 24 - (3 * E23[0]) / 44,
    -E2[1] / 10 + E3[1] / 14 + E22[1] / 24 - (3 * E23[1]) / 44,
  ];
  return cdiv(s, csqrt(A));
}
/* Jacobi sn, cn, dn of a real u for parameter m = 1/2 (Numerical Recipes' sncndn) */
function sncndn(u) {
  const em = [];
  const en = [];
  let emc = 0.5;
  let a = 1;
  let c = 1;
  let d = 1;
  let l = 0;
  for (let i = 0; i < 13; i++) {
    l = i;
    em[i] = a;
    emc = Math.sqrt(emc);
    en[i] = emc;
    c = 0.5 * (a + emc);
    if (Math.abs(a - emc) <= 1e-9 * a) break;
    emc *= a;
    a = c;
  }
  u *= c;
  let sn = Math.sin(u);
  let cn = Math.cos(u);
  if (sn) {
    a = cn / sn;
    c *= a;
    for (let i = l; i >= 0; i--) {
      const b = em[i];
      a *= c;
      c *= d;
      d = (en[i] + a) / (b + a);
      a = c / b;
    }
    a = 1 / Math.sqrt(c * c + 1);
    sn = sn >= 0 ? a : -a;
    cn = c * sn;
  }
  return [sn, cn, d];
}
/* Both f and its inverse commute with turning by 90° and with mirroring in the real axis: work in
   the eighth 0 ≤ arg ≤ 45°, where the formulas are well behaved */
const turn = (p, k) => (k === 0 ? p : k === 1 ? [-p[1], p[0]] : k === 2 ? [-p[0], -p[1]] : [p[1], -p[0]]);
function octant(p, fn) {
  if (p[0] === 0 && p[1] === 0) return [0, 0];
  const k = (((Math.round(Math.atan2(p[1], p[0]) / H) % 4) + 4) % 4) | 0;
  let q = turn(p, (4 - k) % 4);
  const m = q[1] < 0;
  if (m) q = [q[0], -q[1]];
  q = fn(q);
  if (m) q = [q[0], -q[1]];
  return turn(q, k);
}
const sqF = (z) => {
  const w = cmul(z, z);
  const a = [1 - w[0], -w[1]];
  const b = [1 + w[0], w[1]];
  const w2 = cmul(w, w);
  return cmul(z, carlsonRF(cmul(a, a), [1 + w2[0], w2[1]], cmul(b, b)));
};
// z = tan(am(2w)/2), with sn and cn of a complex argument built from real ones
const sqInv = (w) => {
  const [s, c, d] = sncndn(2 * w[0]);
  const [s1, c1, d1] = sncndn(2 * w[1]);
  const del = c1 * c1 + 0.5 * s * s * s1 * s1;
  return cdiv([s * d1, c * d * s1 * c1], [del + c * c1, -s * d * s1 * d1]);
};
const PK = 1.8540746773013719; // K(1/√2)
const PA = PK / 2; // half the side of the square
const R2 = Math.SQRT1_2;
// the hemisphere opposite the centre, folded out of side k of the square
const fold = (p, k) => {
  const q = turn(p, (4 - k) % 4);
  return turn([2 * PA - q[0], q[1]], k);
};
export function peirce(v, k) {
  const back = v[0] < 0;
  const t = 1 + Math.abs(v[0]);
  let p = octant([v[1] / t, v[2] / t], sqF);
  if (back) p = fold(p, k);
  // a quarter turn, so that the map is a square standing on its side
  return [(p[0] - p[1]) * R2, (p[0] + p[1]) * R2];
}
export function peirceInv(x, y) {
  let p = [(x + y) * R2, (y - x) * R2];
  const ax = Math.abs(p[0]);
  const ay = Math.abs(p[1]);
  let back = false;
  if (ax > PA || ay > PA) {
    if (ax + ay > 2 * PA * (1 + 1e-12)) return null;
    p = fold(p, ax >= ay ? (p[0] > 0 ? 0 : 2) : p[1] > 0 ? 1 : 3);
    back = true;
  }
  const z = octant(p, sqInv);
  const r = z[0] * z[0] + z[1] * z[1];
  return [((1 - r) / (1 + r)) * (back ? -1 : 1), (2 * z[0]) / (1 + r), (2 * z[1]) / (1 + r)];
}
export const PEIRCE_BENDS = [H];
// from the corners of the middle square to the point opposite the centre
export const PEIRCE_CUTS = [0, 1, 2, 3].map((k) => ({ al: Q + k * H, t0: H, t1: PI }));

/* ---- Nicolosi globular: a hemisphere in a disc of radius π/2. Meridians are circle arcs through
   the poles and equally spaced points of the equator; parallels are arcs through equally spaced
   points of the central meridian and of the rim. ---- */
export function nicolosi(lon, lat) {
  const sx = lon < 0 ? -1 : 1;
  const sy = lat < 0 ? -1 : 1;
  const l = Math.min(H, Math.abs(lon));
  const f = Math.min(H, Math.abs(lat));
  if (f > H - 1e-12) return [0, sy * H];
  if (l < 1e-12) return [0, sy * f];
  if (f < 1e-12) return [sx * l, 0];
  // meridian: l(ρ − H²) = (l² − H²)x ; parallel: (f − H sin f)ρ − (f² − H²)y = fH(H − f sin f)
  const q = f * f - H * H;
  const B = (f - H * Math.sin(f)) / q;
  const C = (f * H * (H - f * Math.sin(f))) / q;
  let x;
  let y;
  if (H - l < 1e-9) {
    y = B * H * H - C;
    x = Math.sqrt(Math.max(0, H * H - y * y));
  } else {
    const A = l / (l * l - H * H);
    const a = A * A + B * B;
    const b = 2 * A * A * H * H + 2 * B * C + 1;
    const c = A * A * H ** 4 + C * C;
    const D = Math.sqrt(Math.max(0, b * b - 4 * a * c));
    const rho = b > 0 ? (2 * c) / (b + D) : (b - D) / (2 * a); // the crossing inside the disc
    y = B * rho - C;
    x = Math.abs(A) > 1 ? Math.sqrt(Math.max(0, rho - y * y)) : A * (rho - H * H);
  }
  return [sx * x, sy * y];
}
export function nicolosiInv(x, y) {
  const rho = x * x + y * y;
  const H2 = H * H;
  if (rho > H2 * (1 + 1e-12)) return null;
  const g = H2 - Math.min(rho, H2);
  const den = g + Math.sqrt(g * g + 4 * H2 * x * x);
  const lon = den > 1e-300 ? (2 * H2 * x) / den : 0;
  const ay = Math.abs(y);
  let lat = 0;
  if (ay > 1e-15) {
    // the parallel through the point; g has a second, false root at the pole, beyond this one
    const G = (f) => (f - H * Math.sin(f)) * rho - (f * f - H2) * ay - f * H * (H - f * Math.sin(f));
    const dG = (f) =>
      (1 - H * Math.cos(f)) * rho - 2 * f * ay - H2 + 2 * H * f * Math.sin(f) + H * f * f * Math.cos(f);
    let lo = 0;
    let hi = H;
    let f = Math.min(ay, H * (1 - 1e-9));
    let step = H;
    for (let i = 0; i < 100; i++) {
      const v = G(f);
      if (v > 0) lo = f;
      else hi = f;
      let n = f - v / dG(f);
      if (!(n > lo && n < hi) || Math.abs(n - f) > step / 2) n = (lo + hi) / 2;
      step = Math.abs(n - f);
      f = n;
      if (step < 1e-14 || hi - lo < 1e-14) break;
    }
    lat = Math.sign(y) * f;
  }
  return [lon, lat];
}
