/* Finds what is under the pointer, and snaps to points, edges and grid. */
import { RAD, angle, dot, lerpN } from '../core/vector.js';
import { ellipsePoint, nearestOnArc, onCircle, ringContains } from '../core/arcs.js';
import { sel, snapOpt, state } from './state.js';
import {
  addPoint,
  circleOf,
  editable,
  getPoint,
  isCircle,
  isEllipse,
  isPath,
  isPoly,
  objOf,
  radiiOf,
} from './document.js';
import { gridGeo } from './caches.js';
import { FONTS, ringOf } from './scene.js';
import { globeCtx, toScr } from './views.js';

export const edgesOf = (o) => {
  const e = [];
  for (let i = 0; i + 1 < o.pts.length; i++) e.push([o.pts[i], o.pts[i + 1]]);
  if (isPoly(o)) e.push([o.pts[o.pts.length - 1], o.pts[0]]);
  return e;
};
export const dpx = (a, b) => angle(a, b) * state.globeView.T.s;
/* A circle's handles, at the ends of its radii: [{k, v}], k being the field each one sets.
   A round circle has one, to the right of its centre on screen. */
export function circleHandles(o) {
  const c = getPoint(o.pts[0]);
  if (!isEllipse(o)) {
    const R = state.globeView.P.R0;
    const v = onCircle(c, o.radius * RAD, R[1]) || onCircle(c, o.radius * RAD, R[2]);
    return v ? [{ k: 'radius', v }] : [];
  }
  const [rx, ry, t] = radiiOf(o);
  return [
    { k: 'radius', v: ellipsePoint(c, rx, ry, t, 0) },
    { k: 'radius2', v: ellipsePoint(c, rx, ry, t, Math.PI / 2) },
  ];
}
export function pickVertex(v, objs, tol) {
  let best = null;
  let d = tol || 9;
  for (const o of objs)
    for (const p of o.pts) {
      const k = dpx(v, getPoint(p));
      if (k < d) {
        d = k;
        best = { o, p };
      }
    }
  return best;
}
export function pickEdge(v, objs, tol) {
  let best = null;
  let d = tol || 8;
  for (const o of objs)
    if (isPath(o))
      for (const [a, b] of edgesOf(o)) {
        const q = nearestOnArc(v, getPoint(a), getPoint(b));
        const k = dpx(v, q);
        if (k < d) {
          d = k;
          best = { o, a, b, q };
        }
      }
  return best;
}
export function pickMid(v) {
  for (const id of sel) {
    const o = objOf(id);
    if (!o || !isPath(o)) continue;
    for (const [a, b] of edgesOf(o))
      if (dpx(getPoint(a), getPoint(b)) > 34 && dpx(v, lerpN(getPoint(a), getPoint(b), 0.5)) < 8)
        return { o, a, b, q: lerpN(getPoint(a), getPoint(b), 0.5) };
  }
}
export function pickObject(v, x, y) {
  const L = state.doc.layers;
  for (let i = L.length - 1; i >= 0; i--) {
    const l = L[i];
    if (!l.visible || l.locked) continue;
    const s = l.style;
    for (let j = l.objects.length - 1; j >= 0; j--) {
      const o = l.objects[j];
      if (isPath(o)) {
        if (pickEdge(v, [o], Math.max(6, s.width / 2 + 3))) return o;
        if (isPoly(o) && s.fill && ringContains(ringOf(o), v)) return o;
      } else if (isEllipse(o)) {
        const ring = circleOf(o);
        if (s.fill && ringContains(ring, v)) return o;
        const tol = Math.max(6, s.width / 2 + 3);
        for (let i = 0; i < ring.length; i++)
          if (dpx(v, nearestOnArc(v, ring[i], ring[(i + 1) % ring.length])) < tol) return o;
      } else if (isCircle(o)) {
        const a = angle(getPoint(o.pts[0]), v);
        const r = o.radius * RAD;
        if (Math.abs(a - r) * state.globeView.T.s < Math.max(6, s.width / 2 + 3)) return o;
        if (s.fill && a < r) return o;
      } else {
        const p = toScr(getPoint(o.pts[0]));
        if (!p) continue;
        const r = s.showMarker ? s.markerSize / 2 + 4 : 4;
        if (Math.hypot(p[0] - x, p[1] - y) < Math.max(8, r)) return o;
        if (o.name && s.showName) {
          globeCtx.font = `${s.bold ? '700 ' : ''}${s.fontSize}px ${FONTS[s.font]}`;
          const w = globeCtx.measureText(o.name).width + s.spacing * o.name.length;
          const dx = x - p[0];
          const x0 = s.showMarker ? 0 : -w / 2;
          if (dx > x0 - 3 && dx < x0 + w + 14 && Math.abs(y - p[1]) < s.fontSize * 0.7) return o;
        }
      }
    }
  }
}
export function snapTo(v, ev, skip) {
  // skip: Set of point ids to ignore
  if (ev && (ev.ctrlKey || ev.metaKey)) return { v };
  let best = null;
  let d = 11;
  if (snapOpt.points) {
    for (const l of state.doc.layers)
      if (l.visible)
        for (const o of l.objects)
          for (const p of o.pts) {
            if (skip && skip.has(p)) continue;
            const k = dpx(v, getPoint(p));
            if (k < d) {
              d = k;
              best = { v: getPoint(p), kind: 'point', id: p };
            }
          }
    if (state.draft && !state.draft.free)
      for (const p of state.draft.pts) {
        const k = dpx(v, getPoint(p));
        if (k < d) {
          d = k;
          best = { v: getPoint(p), kind: 'point', id: p };
        }
      }
  }
  if (best) return best;
  if (snapOpt.grid) {
    const G = gridGeo();
    if (G) {
      d = 14;
      for (const [n, A] of [
        ['corners', G.corners],
        ['centers', G.centers],
      ])
        if (snapOpt.gridWhat === 'both' || snapOpt.gridWhat === n)
          for (const q of A)
            if (dot(q, v) > 0.9) {
              const k = dpx(v, q);
              if (k < d) {
                d = k;
                best = { v: q, kind: 'grid' };
              }
            }
    }
  }
  if (best) return best;
  if (snapOpt.edges) {
    d = 8;
    for (const l of state.doc.layers)
      if (l.visible)
        for (const o of l.objects)
          if (isPath(o))
            for (const [a, b] of edgesOf(o)) {
              if (skip && (skip.has(a) || skip.has(b))) continue;
              const q = nearestOnArc(v, getPoint(a), getPoint(b));
              const k = dpx(v, q);
              if (k < d) {
                d = k;
                best = { v: q, kind: 'edge', a, b };
              }
            }
  }
  return best || { v };
}
export function insertOnEdge(a, b, id) {
  for (const [o] of editable())
    if (isPath(o))
      for (let i = 0; i < o.pts.length; i++) {
        const j = (i + 1) % o.pts.length;
        if (j === 0 && !isPoly(o)) continue;
        const p = o.pts[i];
        const q = o.pts[j];
        if ((p === a && q === b) || (p === b && q === a)) {
          o.pts.splice(i + 1, 0, id);
          i++;
        }
      }
}
export function placePoint(s) {
  if (s.kind === 'point' && snapOpt.link) return s.id;
  const id = addPoint(s.v);
  if (s.kind === 'edge' && snapOpt.link) insertOnEdge(s.a, s.b, id);
  return id;
}
export const antipodal = (a, b) => dot(a, b) < -0.999998;
export const badEdges = (ids) => {
  for (const l of state.doc.layers)
    for (const o of l.objects)
      if (isPath(o))
        for (const [a, b] of edgesOf(o))
          if ((ids.has(a) || ids.has(b)) && antipodal(getPoint(a), getPoint(b))) return true;
  return false;
};
