/* Merging and splitting shapes. Shapes are lists of point ids; pos(id) gives the point's unit vector.
   Rings passed in and returned are oriented: inside on the left, as orientIds() makes them. */
import { angle, lerpN } from './vector.js';
import { arcsCross, ringContains, signedArea } from './arcs.js';

/* A polygon's ids turned so its inside is on the left. Same rule as orientRing() */
export function orientIds(ids, invert, pos) {
  const small = signedArea(ids.map(pos)) >= 0;
  return small !== !!invert ? ids.slice() : ids.slice().reverse();
}
/* For an oriented ring: does it cover the larger side of the sphere? That is a polygon's `invert` */
export const coversLarger = (ring, pos) => signedArea(ring.map(pos)) < 0;

/* Two polylines become one. They join where they share an end, otherwise at their nearest ends. */
export function joinLines(a, b, pos) {
  const ends = [
    [a, b],
    [a, b.slice().reverse()],
    [b, a],
    [b.slice().reverse(), a],
  ];
  for (const [x, y] of ends) if (x.at(-1) === y[0]) return x.concat(y.slice(1));
  let best = ends[0];
  let d = Infinity;
  for (const e of ends) {
    const k = angle(pos(e[0].at(-1)), pos(e[1][0]));
    if (k < d) {
      d = k;
      best = e;
    }
  }
  return best[0].concat(best[1]);
}

/* Two polygons that share one continuous border, at least one edge long, become one.
   Returns {ring} or {error: 'border'}. */
export function mergeRings(A, B) {
  const inB = new Set(B);
  const n = A.length;
  const m = B.length;
  const shared = A.map((p) => inB.has(p));
  const k = shared.filter(Boolean).length;
  if (k < 2 || (k === n && k === m)) return { error: 'border' };
  if (k === n) return mergeRings(B, A);
  const starts = A.flatMap((_, i) => (shared[i] && !shared[(i + n - 1) % n] ? [i] : []));
  if (starts.length !== 1) return { error: 'border' };
  const s = starts[0];
  const run = Array.from({ length: k }, (_, i) => A[(s + i) % n]);
  // Seen from B, the shared border runs the other way
  const j = B.indexOf(run[k - 1]);
  for (let i = 0; i < k; i++) if (B[(j + i) % m] !== run[k - 1 - i]) return { error: 'border' };
  const ring = [];
  for (let i = 0; i <= n - k + 1; i++) ring.push(A[(s + k - 1 + i) % n]); // end of the border, round A, to its start
  for (let i = 1; i <= m - k; i++) ring.push(B[(j + k - 1 + i) % m]); // then round B, back to the end
  return { ring };
}

/* Cuts a polygon in two along a path whose ends are points of the ring and whose other points
   are inside it. A path of two points cuts straight across. Returns {rings: [a, b]} or {error},
   where error is 'ends' (an end is not on the ring, or both are the same point),
   'edge' (the path is an existing edge) or 'outside' (the path leaves the polygon). */
export function splitRing(R, cut, pos) {
  const n = R.length;
  const i = R.indexOf(cut[0]);
  const j = R.indexOf(cut.at(-1));
  if (i < 0 || j < 0 || i === j) return { error: 'ends' };
  const mid = cut.slice(1, -1);
  if (!mid.length && ((i + 1) % n === j || (j + 1) % n === i)) return { error: 'edge' };
  if (mid.some((p) => R.includes(p))) return { error: 'outside' };
  const V = R.map(pos);
  for (let a = 0; a + 1 < cut.length; a++) {
    const p = pos(cut[a]);
    const q = pos(cut[a + 1]);
    for (let b = 0; b < n; b++) {
      const e = [R[b], R[(b + 1) % n]];
      if (e.includes(cut[a]) || e.includes(cut[a + 1])) continue;
      if (arcsCross(p, q, V[b], V[(b + 1) % n])) return { error: 'outside' };
    }
    if (!ringContains(V, lerpN(p, q, 0.5))) return { error: 'outside' };
  }
  const walk = (from, to) => {
    const out = [R[from]];
    for (let x = from; x !== to;) out.push(R[(x = (x + 1) % n)]);
    return out;
  };
  return {
    rings: [walk(i, j).concat(mid.slice().reverse()), walk(j, i).concat(mid)],
  };
}

/* A polyline cut in two at one of its inner points. Both halves keep that point. */
export function splitLine(ids, at) {
  const k = ids.indexOf(at);
  if (k < 1 || k > ids.length - 2) return null;
  return [ids.slice(0, k + 1), ids.slice(k)];
}
