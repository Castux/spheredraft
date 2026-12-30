/* Clips arcs and polygons to a projection's pieces and returns plane polylines. */
import { dot, norm } from './vector.js';
import { ringContains, ringRef } from './arcs.js';

function sampleArc(iv, tol, out) {
  // appends points after the first one
  const pc = iv.pc;
  const p1 = iv.b1 != null ? pc.bpt(iv.b1) : pc.fwd(iv.v1);
  if (!pc.linear) {
    const rec = (v0, p0, v1, p1, d) => {
      if (d > 11) return;
      const w = dot(v0, v1);
      if (w > 1 - 1e-13) return;
      const m = norm([v0[0] + v1[0], v0[1] + v1[1], v0[2] + v1[2]]);
      const p = pc.fwd(m);
      const ex = p[0] - (p0[0] + p1[0]) / 2;
      const ey = p[1] - (p0[1] + p1[1]) / 2;
      if (w > 0.97 && ex * ex + ey * ey < tol * tol) return;
      rec(v0, p0, m, p, d + 1);
      out.push(p);
      rec(m, p, v1, p1, d + 1);
    };
    rec(iv.v0, out[out.length - 1], iv.v1, p1, 0);
  }
  out.push(p1);
}
const near2 = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
/* pts are in the projection's local frame. Returns [{pts, closed}] */
export function strokePath(P, pts, closed, tol) {
  const out = [];
  let cur = null;
  const n = pts.length;
  const m = closed ? n : n - 1;
  const ivs = [];
  for (let i = 0; i < m; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    ivs.length = 0;
    const short = P.type === 'poly' && dot(a, b) > 0.9;
    for (const pc of P.pieces) {
      if (short && dot(a, pc.c) < pc.far) continue;
      pc.clip(a, b, ivs);
    }
    if (ivs.length > 1) ivs.sort((x, y) => x.k - y.k);
    for (const iv of ivs) {
      const s = iv.b0 != null ? iv.pc.bpt(iv.b0) : iv.pc.fwd(iv.v0);
      if (!cur || !near2(cur.pts[cur.pts.length - 1], s)) out.push((cur = { pts: [s], closed: false }));
      sampleArc(iv, tol, cur.pts);
    }
  }
  if (closed && out.length) {
    const f = out[0];
    const l = out[out.length - 1];
    if (near2(l.pts[l.pts.length - 1], f.pts[0])) {
      if (f === l) {
        f.pts.pop();
        f.closed = true;
      } else {
        l.pts.pop();
        f.pts = l.pts.concat(f.pts);
        out.pop();
      }
    }
  }
  if (P.clampY) {
    const r = [];
    for (const l of out) {
      const q = l.closed ? l.pts.concat([l.pts[0]]) : l.pts;
      let c = null;
      let cut = false;
      for (let i = 0; i + 1 < q.length; i++) {
        if (Math.abs(q[i][1]) >= P.clampY && Math.abs(q[i + 1][1]) >= P.clampY) {
          c = null;
          cut = true;
          continue;
        }
        if (!c) r.push((c = { pts: [q[i]], closed: false }));
        c.pts.push(q[i + 1]);
      }
      if (l.closed && !cut && c) {
        c.pts.pop();
        c.closed = true;
      }
    }
    return r;
  }
  return out;
}
/* ring: local frame, interior on the left. Returns loops for a nonzero fill. */
export function fillPath(P, ring, tol) {
  const loops = [];
  const n = ring.length;
  const ref = ringRef(ring);
  for (const pc of P.pieces) {
    const chains = [];
    let cur = null;
    const ivs = [];
    for (let i = 0; i < n; i++) {
      ivs.length = 0;
      pc.clip(ring[i], ring[(i + 1) % n], ivs);
      for (const iv of ivs) {
        if (!cur || iv.b0 != null)
          cur = { s: iv.b0, e: null, pts: [iv.b0 != null ? pc.bpt(iv.b0) : pc.fwd(iv.v0)] };
        sampleArc(iv, tol, cur.pts);
        if (iv.b1 != null) {
          cur.e = iv.b1;
          chains.push(cur);
          cur = null;
        }
      }
    }
    if (cur && chains.length && chains[0].s == null) {
      cur.pts.pop();
      chains[0].pts = cur.pts.concat(chains[0].pts);
      chains[0].s = cur.s;
      cur = null;
    }
    const good = chains.filter((c) => c.s != null && c.e != null);
    if (!good.length) {
      if (cur) loops.push(cur.pts);
      if (ringContains(ring, pc.test, ref)) loops.push(pc.bp.map(pc.bpt));
      continue;
    }
    const L = pc.L;
    const gap = (a, b) => {
      const d = (b - a) % L;
      return d < 0 ? d + L : d;
    };
    const left = new Set(good);
    while (left.size) {
      const first = left.values().next().value;
      left.delete(first);
      let c = first;
      const loop = [];
      for (;;) {
        for (const p of c.pts) loop.push(p);
        let nx = first;
        let bd = gap(c.e, first.s);
        for (const o of left) {
          const d = gap(c.e, o.s);
          if (d < bd) {
            bd = d;
            nx = o;
          }
        }
        const add = [];
        for (const b of pc.bp) {
          const d = gap(c.e, b);
          if (d > 0 && d < bd) add.push([d, b]);
        }
        add.sort((x, y) => x[0] - y[0]);
        for (const a of add) loop.push(pc.bpt(a[1]));
        if (nx === first) break;
        left.delete(nx);
        c = nx;
      }
      loops.push(loop);
    }
  }
  return loops;
}
