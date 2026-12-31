/* Scale and rotate the selection on the sphere, around its center. */
import { PI, RAD, angle, cross, dot, matVec, norm, rotAxis } from '../core/vector.js';
import { strokePath } from '../core/clip.js';
import { sel, state, vsel } from './state.js';
import { css, toast } from './dom.js';
import { getPoint, isCircle, layerOf, objOf } from './document.js';
import { commit, restore } from './history.js';
import { tracePath } from './scene.js';
import { globeCtx, toScr } from './views.js';
import { anyAnti } from './editing.js';
import { panel } from './panel.js';

export function xfIds() {
  const s = new Set();
  if (vsel.size > 1) for (const p of vsel) s.add(p);
  else
    for (const id of sel) {
      const l = layerOf(id);
      if (l && !l.locked && l.visible) for (const p of objOf(id).pts) s.add(p);
    }
  return s;
}
export function xfInfo() {
  // pivot, ring radius and handle positions for the selection
  const ids = xfIds();
  if (ids.size < 2) return null;
  let c = [0, 0, 0];
  for (const p of ids) {
    const v = getPoint(p);
    c = [c[0] + v[0], c[1] + v[1], c[2] + v[2]];
  }
  if (Math.hypot(...c) < 1e-6 * ids.size) return null;
  c = norm(c);
  let r = 0;
  for (const p of ids) r = Math.max(r, angle(c, getPoint(p)));
  if (r < 1e-9) return null;
  const R = Math.min(r + 22 / state.globeView.T.s, 1.3);
  const e = Math.abs(c[2]) > 0.999999 ? [0, 1, 0] : norm(cross([0, 0, 1], c));
  const n = cross(c, e);
  const at = (t) => {
    const k = Math.sin(R);
    const x = Math.cos(R);
    return norm([0, 1, 2].map((i) => c[i] * x + k * (e[i] * Math.cos(t) + n[i] * Math.sin(t))));
  };
  return { ids, c, e, n, at, rot: at(PI / 2), scl: at(-PI / 4) };
}
export const xfAz = (X, v) => Math.atan2(dot(v, X.n), dot(v, X.e));
export function xfPoint(c, v, k, t) {
  // distance from the pivot times k, bearing plus t
  const a = angle(c, v);
  if (a > 1e-12 && k !== 1) {
    const b = Math.min(a * k, 3.1);
    const u = norm(cross(cross(c, v), c));
    v = [0, 1, 2].map((i) => c[i] * Math.cos(b) + u[i] * Math.sin(b));
  }
  return norm(t ? matVec(rotAxis(c, t), v) : v);
}
function dropLocked(ids) {
  let hit = false;
  for (const l of state.doc.layers)
    if (l.locked) for (const o of l.objects) for (const p of o.pts) if (ids.delete(p)) hit = true;
  if (hit) toast('Points shared with a locked layer stay where they are.');
  return ids;
}
/* Selected circles whose centres are among the moved points, with their radii */
export function scaledCircles(ids) {
  if (vsel.size > 1) return [];
  return [...sel]
    .map(objOf)
    .filter((o) => o && isCircle(o) && ids.has(o.pts[0]))
    .map((o) => [o, o.radius]);
}
export function transformSel(k, deg) {
  const X = xfInfo();
  if (!X) return toast('Select a shape, or at least two objects or points.');
  const ids = dropLocked(X.ids);
  for (const p of ids) state.doc.points[p] = xfPoint(X.c, getPoint(p), k, deg * RAD);
  for (const [o, r] of scaledCircles(ids)) o.radius = Math.min(179.9, r * k);
  if (anyAnti()) {
    restore(state.lastSnapshot);
    return toast('That would place two neighbors exactly opposite each other.');
  }
  commit();
  panel();
}
export function drawXf() {
  const X = xfInfo();
  if (!X) return;
  const M = css('--accent');
  const ring = [];
  for (let i = 0; i < 48; i++) ring.push(matVec(state.globeView.P.R, X.at((i * PI) / 24)));
  tracePath(
    globeCtx,
    strokePath(state.globeView.P, ring, true, 0.5 / state.globeView.T.s),
    state.globeView.T,
  );
  globeCtx.strokeStyle = M;
  globeCtx.globalAlpha = 0.45;
  globeCtx.lineWidth = 1;
  globeCtx.setLineDash([3, 4]);
  globeCtx.stroke();
  globeCtx.setLineDash([]);
  globeCtx.globalAlpha = 1;
  const c = toScr(X.c);
  const a = toScr(X.rot);
  const b = toScr(X.scl);
  globeCtx.fillStyle = css('--panel');
  globeCtx.lineWidth = 1.6;
  if (c) {
    globeCtx.beginPath();
    globeCtx.moveTo(c[0] - 5, c[1]);
    globeCtx.lineTo(c[0] + 5, c[1]);
    globeCtx.moveTo(c[0], c[1] - 5);
    globeCtx.lineTo(c[0], c[1] + 5);
    globeCtx.stroke();
  }
  if (a) {
    globeCtx.beginPath();
    globeCtx.arc(a[0], a[1], 9, 0, 7);
    globeCtx.fill();
    globeCtx.stroke();
    globeCtx.beginPath();
    globeCtx.arc(a[0], a[1], 4.2, -2.6, 1.6);
    globeCtx.stroke();
    globeCtx.beginPath();
    globeCtx.moveTo(a[0] - 3.5, a[1] + 2.2);
    globeCtx.lineTo(a[0] + 0.2, a[1] + 4.2);
    globeCtx.lineTo(a[0] - 2.4, a[1] + 7);
    globeCtx.stroke();
  }
  if (b) {
    globeCtx.beginPath();
    globeCtx.rect(b[0] - 8, b[1] - 8, 16, 16);
    globeCtx.fill();
    globeCtx.stroke();
    globeCtx.beginPath();
    globeCtx.moveTo(b[0] - 4, b[1] - 4);
    globeCtx.lineTo(b[0] + 4, b[1] + 4);
    globeCtx.moveTo(b[0] - 4, b[1] - 0.5);
    globeCtx.lineTo(b[0] - 4, b[1] - 4);
    globeCtx.lineTo(b[0] - 0.5, b[1] - 4);
    globeCtx.moveTo(b[0] + 4, b[1] + 0.5);
    globeCtx.lineTo(b[0] + 4, b[1] + 4);
    globeCtx.lineTo(b[0] + 0.5, b[1] + 4);
    globeCtx.stroke();
  }
}
export function pickXf(x, y) {
  const X = xfInfo();
  if (!X) return null;
  for (const k of ['rot', 'scl']) {
    const s = toScr(X[k]);
    if (s && Math.hypot(s[0] - x, s[1] - y) < 12) return { X, k };
  }
  return null;
}
