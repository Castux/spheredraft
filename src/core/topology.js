/* Merging and splitting shapes. Shapes are lists of point ids; pos(id) gives the point's unit vector.
   Rings passed in and returned are oriented: inside on the left, as orientIds() makes them. */
import { angle, cross, dot, lerpN, matVec, norm, rotAxis } from './vector.js';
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

/* Do two oriented rings properly cross anywhere, other than at points they share? */
export function ringsCross(A, B, pos) {
  for (let i = 0; i < A.length; i++) {
    const a = [A[i], A[(i + 1) % A.length]];
    for (let j = 0; j < B.length; j++) {
      const b = [B[j], B[(j + 1) % B.length]];
      if (a.some((p) => b.includes(p))) continue;
      if (arcsCross(pos(a[0]), pos(a[1]), pos(b[0]), pos(b[1]))) return true;
    }
  }
  return false;
}

/* The union of two polygons, whether or not they share points. Returns {ring} or {error}:
   'apart' when they do not overlap, 'hole' when the union would have a hole, 'tangle' when
   the outlines are too irregular (one crosses itself).
   Items of the ring are point ids, or unit vectors for new points where the outlines cross.

   Points the two shapes share, or that lie exactly on the other's outline, have no clear
   inside or outside. So B is turned by an invisible amount for the computation only, and
   crossings that land within SNAP of an existing point become that point again. */
const NUDGE = rotAxis([0.31, -0.72, 0.62], 2e-9);
const SNAP = 1e-7;
export function unionRings(A, B, pos) {
  const VA = A.map(pos);
  const VB = B.map((id) => matVec(NUDGE, pos(id)));
  const insA = A.map(() => []);
  const insB = B.map(() => []);
  const nodes = [];
  for (let i = 0; i < A.length; i++) {
    const a = VA[i];
    const a2 = VA[(i + 1) % A.length];
    for (let j = 0; j < B.length; j++) {
      const b = VB[j];
      const b2 = VB[(j + 1) % B.length];
      if (!arcsCross(a, a2, b, b2)) continue;
      let v = norm(cross(cross(a, a2), cross(b, b2)));
      if (dot(v, a) + dot(v, a2) < 0) v = v.map((c) => -c);
      // B's inside is on the left of its edges: A enters B where it ends up on that side
      const node = { x: true, v, enters: dot(a2, cross(b, b2)) > 0, ta: angle(a, v), tb: angle(b, v) };
      insA[i].push(node);
      insB[j].push(node);
      nodes.push(node);
    }
  }
  if (!nodes.length) {
    if (ringContains(VA, VB[0])) return { ring: A.slice() };
    if (ringContains(VB, VA[0])) return { ring: B.slice() };
    return { error: 'apart' };
  }
  // each outline as a sequence of its points and its crossings, in order
  const seq = (ids, V, ins, t, at) => {
    const s = [];
    ids.forEach((id, i) => {
      s.push({ id, v: V[i] });
      for (const n of ins[i].sort((p, q) => p[t] - q[t])) {
        n[at] = s.length;
        s.push(n);
      }
    });
    return s;
  };
  const SA = seq(A, VA, insA, 'ta', 'ia');
  const SB = seq(B, VB, insB, 'tb', 'ib');
  // The union's outline leaves each crossing along whichever outline is heading out of the other
  const loops = [];
  for (const start of nodes) {
    if (start.seen) continue;
    const loop = [];
    let n = start;
    do {
      n.seen = true;
      loop.push(n);
      const onA = !n.enters;
      const S = onA ? SA : SB;
      for (let k = onA ? n.ia : n.ib; ;) {
        const it = S[(k = (k + 1) % S.length)];
        if (it.x) {
          n = it;
          break;
        }
        loop.push(it);
      }
    } while (n !== start && !n.seen);
    if (n !== start) return { error: 'tangle' }; // crossings that do not pair up: outlines cross themselves
    loops.push(loop);
  }
  // crossings near an existing point are that point; loops that shrink to nothing were never there
  const orig = [...A.map((id, i) => ({ id, v: VA[i] })), ...B.map((id) => ({ id, v: pos(id) }))];
  const named = loops.map((loop) => {
    const out = loop.map((it) => {
      if (!it.x) return it.id;
      const near = orig.find((o) => angle(o.v, it.v) < SNAP);
      return near ? near.id : it.v;
    });
    return out.filter((p, i) => p !== out[(i + 1) % out.length]);
  });
  const real = named.filter((r) => {
    const vs = r.map((p) => (typeof p === 'string' ? pos(p) : p));
    return vs.length > 2 && vs.some((v) => angle(v, vs[0]) > SNAP * 10);
  });
  if (real.length !== 1) return { error: real.length ? 'hole' : 'apart' };
  return { ring: real[0] };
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
