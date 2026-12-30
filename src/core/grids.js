/* Hex, triangle and lat/long grids, as arcs in the world frame. */
import { fromLL, matTVec, norm } from './vector.js';
import { solid } from './solids.js';

export function polyGrid(kind, type, n, pole, R0) {
  const F = solid(kind, pole);
  const lines = [];
  const corners = new Map();
  const centers = new Map();
  const seen = new Set();
  const flat = type === 'hexflat';
  const N = flat ? 3 * n : n;
  const k3 = (v) => Math.round(v[0] * 1e6) + ',' + Math.round(v[1] * 1e6) + ',' + Math.round(v[2] * 1e6);
  const put = (m, v) => {
    const k = k3(v);
    if (!m.has(k)) m.set(k, v);
  };
  for (const f of F) {
    const at = (i, j, k) => {
      const V = f.v;
      return matTVec(R0, norm([0, 1, 2].map((c) => V[0][c] * i + V[1][c] * j + V[2][c] * k)));
    };
    const ln = (a, b) => {
      const x = k3(a);
      const y = k3(b);
      const k = x < y ? x + '|' + y : y + '|' + x;
      if (seen.has(k)) return;
      seen.add(k);
      lines.push([a, b]);
    };
    if (type === 'tri') {
      for (let i = 0; i < N; i++) {
        ln(at(i, N - i, 0), at(i, 0, N - i));
        ln(at(N - i, i, 0), at(0, i, N - i));
        ln(at(N - i, 0, i), at(0, N - i, i));
      }
      for (let i = 0; i <= N; i++)
        for (let j = 0; i + j <= N; j++) {
          put(corners, at(i, j, N - i - j));
          if (i + j < N) put(centers, at(i + 1 / 3, j + 1 / 3, N - i - j - 2 / 3));
          if (i + j < N - 1) put(centers, at(i + 2 / 3, j + 2 / 3, N - i - j - 4 / 3));
        }
      continue;
    }
    for (let i = 0; i <= N; i++) {
      for (let j = 0; i + j <= N; j++) {
        const k = N - i - j;
        if (!flat) put(centers, at(i, j, k));
        else if ((((i - j) % 3) + 3) % 3 === 0) put(centers, at(i, j, k));
        else put(corners, at(i, j, k));
        if (k < 1) continue;
        const K = k - 1; // upright cell (i,j,K) with corners +1 on each axis
        if (flat) {
          const c = [
            [i + 1, j, K],
            [i, j + 1, K],
            [i, j, K + 1],
          ];
          const z = c.findIndex((q) => (((q[0] - q[1]) % 3) + 3) % 3 === 0);
          ln(at(...c[(z + 1) % 3]), at(...c[(z + 2) % 3]));
        } else {
          const t = 1 / 3;
          const m = at(i + t, j + t, K + t);
          put(corners, m);
          ln(m, i ? at(i - t, j + 2 * t, K + 2 * t) : at(0, j + 0.5, K + 0.5));
          ln(m, j ? at(i + 2 * t, j - t, K + 2 * t) : at(i + 0.5, 0, K + 0.5));
          ln(m, K ? at(i + 2 * t, j + 2 * t, K - t) : at(i + 0.5, j + 0.5, 0));
          if (i) put(corners, at(i - t, j + 2 * t, K + 2 * t));
          if (j) put(corners, at(i + 2 * t, j - t, K + 2 * t));
          if (K) put(corners, at(i + 2 * t, j + 2 * t, K - t));
        }
      }
    }
  }
  const T = (F.length / 2) * (flat ? 3 * n * n : n * n);
  return {
    lines,
    short: type !== 'tri',
    corners: [...corners.values()],
    centers: [...centers.values()],
    count: type === 'tri' ? 2 * T : T + 2,
    odd: F.length === 20 ? 12 : F.length === 8 ? 6 : 4,
    sides: F.length === 20 ? 'pentagons' : F.length === 8 ? 'squares' : 'triangles',
  };
}
/* skipEquator leaves out latitude 0, so it can be drawn on its own */
export function llGrid(stepLon, stepLat, wantSnap, skipEquator = false) {
  const lines = [];
  const corners = [];
  const centers = [];
  const nl = Math.round(360 / stepLon);
  const S = [0, 0, -1];
  const N = [0, 0, 1];
  for (let i = 0; i < nl; i++) {
    const lo = -180 + i * stepLon;
    lines.push([S, fromLL(lo, 0), N]);
  }
  const la = [];
  for (let k = Math.ceil((-90 + 1e-6) / stepLat); k * stepLat < 90 - 1e-6; k++) la.push(k * stepLat);
  for (const a of la) {
    if (skipEquator && a === 0) continue;
    const l = [];
    for (let d = -180; d <= 180; d += 2.5) l.push(fromLL(d, a));
    lines.push(l);
  }
  if (wantSnap) {
    for (const a of la) for (let i = 0; i < nl; i++) corners.push(fromLL(-180 + i * stepLon, a));
    corners.push(N, S);
    const e = [-90, ...la, 90];
    for (let j = 0; j + 1 < e.length; j++)
      for (let i = 0; i < nl; i++) centers.push(fromLL(-180 + (i + 0.5) * stepLon, (e[j] + e[j + 1]) / 2));
  }
  return { lines, short: false, corners, centers, count: nl * (la.length + 1) };
}
