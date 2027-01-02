/* Edits to the document's shapes: delete, merge and split, unlink, duplicate, reorder, and placing and inserting points. */
import { PI, RAD, matVec, rotAxis } from '../core/vector.js';
import { ellipseRing, leftArea } from '../core/arcs.js';
import {
  coversLarger,
  joinLines,
  mergeRings,
  orientIds,
  ringsCross,
  splitLine,
  splitRing,
  unionRings,
} from '../core/topology.js';
import { sel, snapOpt, state, vsel } from './state.js';
import { toast, uid } from './dom.js';
import {
  addPoint,
  antipodal,
  edgesOf,
  editable,
  getPoint,
  isPath,
  isPoly,
  layerOf,
  objOf,
  radiiOf,
} from './document.js';
import { commit, restore } from './history.js';
import { popDraft } from './drawing.js';
import { panel } from './panel.js';

const minPts = (o) => (o.type === 'polygon' ? 3 : o.type === 'line' ? 2 : 1);
export function removePoints(ids) {
  for (const [o, l] of [...editable()]) {
    if (!o.pts.some((p) => ids.has(p)) || !isPath(o)) continue;
    o.pts = o.pts.filter((p) => !ids.has(p));
    o.pts = o.pts.filter(
      (p, i) =>
        o.pts.length < 2 || p !== o.pts[(i + 1) % o.pts.length] || (!isPoly(o) && i === o.pts.length - 1),
    );
    if (o.pts.length < minPts(o)) {
      l.objects.splice(l.objects.indexOf(o), 1);
      sel.delete(o.id);
    }
  }
  vsel.clear();
  if (anyAnti()) {
    restore(state.lastSnapshot);
    return toast('Removing that point would join two exactly opposite points.');
  }
  commit();
  panel();
}
/* Whether some edge joins two exactly opposite points; with ids, only edges that end at one of those points */
export function anyAnti(ids) {
  for (const l of state.doc.layers)
    for (const o of l.objects)
      if (isPath(o))
        for (const [a, b] of edgesOf(o))
          if ((!ids || ids.has(a) || ids.has(b)) && antipodal(getPoint(a), getPoint(b))) return true;
  return false;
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
export function removeObjects(ids) {
  for (const l of state.doc.layers) if (!l.locked) l.objects = l.objects.filter((o) => !ids.has(o.id));
  for (const i of ids) sel.delete(i);
  vsel.clear();
  commit();
  panel();
}
export function deleteSelection() {
  if (state.draft) return popDraft();
  if (vsel.size) return removePoints(new Set(vsel));
  if (sel.size) removeObjects(new Set(sel));
}
export function mergePoint(from, to) {
  const plan = [];
  for (const [o] of editable())
    if (o.pts.includes(from)) {
      let q = o.pts.map((p) => (p === from ? to : p));
      q = q.filter((p, i) => i === 0 || p !== q[i - 1]);
      if (isPoly(o) && q.length > 1 && q[0] === q[q.length - 1]) q.pop();
      if (q.length < minPts(o) || (isPoly(o) && new Set(q).size < 3)) return false;
      plan.push([o, q]);
    }
  for (const [o, q] of plan) o.pts = q;
  vsel.delete(from);
  vsel.add(to);
  return true;
}
export const usersOf = (p) => {
  const r = [];
  for (const l of state.doc.layers) for (const o of l.objects) if (o.pts.includes(p)) r.push(o);
  return r;
};
export function unlink() {
  let n = 0;
  for (const id of sel) {
    const o = objOf(id);
    const l = layerOf(id);
    if (l.locked) continue;
    o.pts = o.pts.map((p) => {
      if ((vsel.size && !vsel.has(p)) || usersOf(p).length < 2) return p;
      n++;
      const q = addPoint(getPoint(p));
      if (vsel.delete(p)) vsel.add(q);
      return q;
    });
  }
  commit();
  panel();
  toast(
    n ? `${n} ${n === 1 ? 'point is' : 'points are'} now independent.` : 'No shared points in the selection.',
  );
}
/* A circle or ellipse becomes a polygon of n points on its outline, keeping its id and name */
export function circleToPolygon(o, n) {
  if (layerOf(o.id).locked) return toast('The layer is locked.');
  const ring = ellipseRing(getPoint(o.pts[0]), ...radiiOf(o), n);
  o.type = 'polygon';
  o.pts = ring.map(addPoint);
  // a polygon fills its smaller side unless told otherwise
  if (leftArea(ring) > 2 * PI) o.invert = true;
  delete o.radius;
  delete o.radius2;
  delete o.rotation;
  vsel.clear();
  commit();
  panel();
}
export function duplicate() {
  const m = {};
  const add = [];
  for (const id of sel) {
    const o = objOf(id);
    const l = layerOf(id);
    if (l.locked) continue;
    const c = JSON.parse(JSON.stringify(o));
    c.id = uid('o');
    const R = rotAxis([0, 0, 1], (3 * RAD) / state.view.zoom);
    c.pts = o.pts.map((p) => m[p] || (m[p] = addPoint(matVec(R, getPoint(p)))));
    l.objects.push(c);
    add.push(c.id);
  }
  if (!add.length) return;
  sel.clear();
  vsel.clear();
  add.forEach((i) => sel.add(i));
  commit();
  panel();
}
export function reorder(front) {
  for (const l of state.doc.layers) {
    const a = l.objects.filter((o) => sel.has(o.id));
    const b = l.objects.filter((o) => !sel.has(o.id));
    if (a.length) l.objects = front ? b.concat(a) : a.concat(b);
  }
  commit();
}
export function moveTo(lid) {
  const to = state.doc.layers.find((l) => l.id === lid);
  for (const id of [...sel]) {
    const l = layerOf(id);
    if (l === to || l.locked) continue;
    const o = objOf(id);
    l.objects.splice(l.objects.indexOf(o), 1);
    to.objects.push(o);
  }
  state.activeLayerId = lid;
  commit();
  panel();
}

/* Merge and split work on shapes of one layer, so the result looks like what it came from. */
const selected = () => [...sel].map(objOf).filter(Boolean);
const oneLayer = (O) => O.every((o) => layerOf(o.id) === layerOf(O[0].id)) && !layerOf(O[0].id).locked;
const oriented = (o) => orientIds(o.pts, o.invert, getPoint);
function setRing(o, ring) {
  o.pts = ring;
  if (coversLarger(ring, getPoint)) o.invert = true;
  else delete o.invert;
}
/* Ends the edit, or abandons it when it made an edge between two exactly opposite points */
function finishEdit() {
  if (anyAnti()) {
    restore(state.lastSnapshot);
    return toast('That would join two exactly opposite points.');
  }
  commit();
  panel();
}
export function canMerge() {
  const O = selected();
  return O.length === 2 && isPath(O[0]) && O[0].type === O[1].type && oneLayer(O);
}
export function mergeSelection() {
  if (!canMerge()) return toast('Select two polylines or two polygons on the same unlocked layer.');
  const [a, b] = selected();
  if (isPoly(a)) {
    const A = oriented(a);
    const B = oriented(b);
    // neighbors that share a border join along it exactly; anything else is a union
    let r = mergeRings(A, B);
    if (r.error || ringsCross(A, B, getPoint)) r = unionRings(A, B, getPoint);
    if (r.error)
      return toast(
        {
          apart: 'The polygons neither overlap nor share a border.',
          hole: 'Together they would enclose a hole, and polygons cannot have holes.',
          tangle: 'An outline crosses itself. Fix that first.',
        }[r.error],
      );
    setRing(
      a,
      r.ring.map((p) => (typeof p === 'string' ? p : addPoint(p))),
    );
  } else a.pts = joinLines(a.pts, b.pts, getPoint);
  a.name = a.name || b.name;
  const l = layerOf(b.id);
  l.objects.splice(l.objects.indexOf(b), 1);
  sel.delete(b.id);
  vsel.clear();
  finishEdit();
}
/* What Split would do with the selection: null, or {o, at} for a polyline, or {o, cut, knife} for a polygon */
function splitPlan() {
  const O = selected();
  if (!O.length || O.length > 2 || !oneLayer(O)) return null;
  if (O.length === 1) {
    const [o] = O;
    const v = [...vsel].filter((p) => o.pts.includes(p));
    if (o.type === 'line' && v.length === 1) return { o, at: v[0] };
    if (isPoly(o) && v.length === 2) return { o, cut: v };
    return null;
  }
  const o = O.find(isPoly);
  const knife = O.find((x) => x.type === 'line');
  return o && knife ? { o, cut: knife.pts, knife } : null;
}
export const canSplit = () => !!splitPlan();
export function splitSelection() {
  const S = splitPlan();
  if (!S) return toast('Select a polyline and one of its points, or a polygon and two of its points.');
  const l = layerOf(S.o.id);
  const copy = { id: uid('o'), type: S.o.type, name: S.o.name, pts: [] };
  if (S.at) {
    const halves = splitLine(S.o.pts, S.at);
    if (!halves) return toast('Pick a point inside the polyline, not one of its ends.');
    [S.o.pts, copy.pts] = halves;
  } else {
    const r = splitRing(oriented(S.o), S.cut, getPoint);
    if (r.error)
      return toast(
        {
          ends: 'The cut must start and end on two different points of the polygon border. Snap its ends to the border.',
          edge: 'Those two points are neighbors. Pick two points that are not joined by an edge.',
          outside: 'The cut must stay inside the polygon.',
        }[r.error],
      );
    setRing(S.o, r.rings[0]);
    setRing(copy, r.rings[1]);
    if (S.knife) {
      l.objects.splice(l.objects.indexOf(S.knife), 1);
      sel.delete(S.knife.id);
    }
  }
  l.objects.splice(l.objects.indexOf(S.o) + 1, 0, copy);
  sel.clear();
  vsel.clear();
  sel.add(S.o.id).add(copy.id);
  finishEdit();
}
