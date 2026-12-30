/* Operations on the selection: delete, merge, unlink, duplicate, reorder. */
import { RAD, matVec, rotAxis } from '../core/vector.js';
import { sel, state, vsel } from './state.js';
import { toast, uid } from './dom.js';
import { addPoint, editable, getPoint, isPath, isPoly, layerOf, objOf } from './document.js';
import { commit, restore } from './history.js';
import { antipodal, edgesOf } from './picking.js';
import { popDraft } from './drawing.js';
import { panel } from './panel.js';

const minPts = (o) => (o.type === 'polygon' ? 3 : o.type === 'line' ? 2 : 1);
export function removePoints(ids) {
  for (const [o, l] of [...editable()]) {
    if (!o.pts.some((p) => ids.has(p))) continue;
    if (!isPath(o)) {
      continue;
    }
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
export function anyAnti() {
  for (const l of state.doc.layers)
    for (const o of l.objects)
      if (isPath(o)) for (const [a, b] of edgesOf(o)) if (antipodal(getPoint(a), getPoint(b))) return true;
  return false;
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
