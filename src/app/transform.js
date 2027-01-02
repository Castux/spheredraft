/* Scale, stretch and rotate the selection on the sphere, around its center. */
import { DEG, PI, RAD, angle, dot, matVec, norm, rotAxis } from '../core/vector.js';
import { ellipseAxes, offsetAt, tangentFrame, travel } from '../core/arcs.js';
import { strokePath } from '../core/clip.js';
import { sel, state, vsel } from './state.js';
import { css, toast } from './dom.js';
import { getPoint, isCircle, isEllipse, layerOf, objOf, radiiOf } from './document.js';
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
/* Selected circles that the transform handles act on */
const selCircles = () =>
  vsel.size > 1
    ? []
    : [...sel].map(objOf).filter((o) => {
        const l = o && isCircle(o) && layerOf(o.id);
        return l && !l.locked && l.visible;
      });
export function xfInfo() {
  // pivot, ring radius and handle positions for the selection
  const ids = xfIds();
  const circ = selCircles();
  if (ids.size < 2 && !circ.length) return null;
  let c = [0, 0, 0];
  for (const p of ids) {
    const v = getPoint(p);
    c = [c[0] + v[0], c[1] + v[1], c[2] + v[2]];
  }
  if (Math.hypot(...c) < 1e-6 * ids.size) return null;
  c = norm(c);
  let r = 0;
  for (const p of ids) r = Math.max(r, angle(c, getPoint(p)));
  for (const o of circ) r = Math.max(r, angle(c, getPoint(o.pts[0])) + Math.max(...radiiOf(o).slice(0, 2)));
  if (r < 1e-9) return null;
  const R = Math.min(r + 22 / state.globeView.T.s, 1.3);
  const [e, n] = tangentFrame(c);
  const at = (t) => {
    const k = Math.sin(R);
    const x = Math.cos(R);
    return norm([0, 1, 2].map((i) => c[i] * x + k * (e[i] * Math.cos(t) + n[i] * Math.sin(t))));
  };
  return { ids, c, e, n, R, at, rot: at(PI / 2), scl: at(-PI / 4), sx: at(0), sy: at(-PI / 2) };
}
/* v, stretched by kx east-west and ky north-south of the pivot, then turned by t: distances and
   directions are taken from the pivot, along the sphere */
export function xfMap(X, v, kx, ky, t) {
  if (kx !== 1 || ky !== 1) {
    const [x, y] = offsetAt(X.c, v, [X.e, X.n]);
    const a = Math.hypot(x * kx, y * ky);
    v =
      a < 1e-15
        ? X.c
        : travel(
            X.c,
            [0, 1, 2].map((i) => (X.e[i] * x * kx + X.n[i] * y * ky) / a),
            Math.min(a, 3.1),
          );
  }
  return norm(t ? matVec(rotAxis(X.c, t), v) : v);
}
/* How far v lies from the pivot, east-west or north-south, for the stretch handles */
export const xfOffset = (X, v) => offsetAt(X.c, v, [X.e, X.n]);

/* Circles whose centres are among the points ids, as they are before a move. Their radii scale
   when they are selected; the axes of ellipses turn with any move. */
export function circlesOf(ids) {
  const scaled = new Set(selCircles());
  const out = [];
  for (const l of state.doc.layers)
    for (const o of l.objects)
      if (isCircle(o) && ids.has(o.pts[0]) && (scaled.has(o) || isEllipse(o))) {
        const c = getPoint(o.pts[0]);
        const [rx, ry, rot] = radiiOf(o);
        out.push({ o, c, rx, ry, axes: ellipseAxes(c, rot), scale: scaled.has(o) });
      }
  return out;
}
/* After the points moved by f (from where they were): new radii and rotation for those circles.
   k: the scale, when it is the same in every direction; null for a stretch. */
export function moveCircles(list, f, k) {
  const h = 1e-6;
  for (const s of list) {
    const o = s.o;
    if (!isEllipse(o) && (!s.scale || k === 1)) continue; // a round circle that only moved
    const c = getPoint(o.pts[0]);
    const F = tangentFrame(c);
    // where each axis goes, as [east, north] per radian
    const [A, B] = s.axes.map((d) => offsetAt(c, f(travel(s.c, d, h)), F).map((x) => x / h));
    const keep = (a, b, t) => {
      o.radius = Math.min(179.9, a * DEG);
      if (isEllipse(o) || Math.abs(a - b) > 1e-9) {
        o.radius2 = Math.min(179.9, b * DEG);
        o.rotation = Number(((((t * DEG + 90) % 180) + 180) % 180) - 90);
      }
    };
    if (!s.scale || k) {
      const m = s.scale ? k : 1;
      keep(s.rx * m, s.ry * m, Math.atan2(A[1], A[0]));
      continue;
    }
    // a stretch: the axes of the image of the ellipse, from M·Mᵀ with M = [rx·A, ry·B]
    const a = [s.rx * A[0], s.rx * A[1]];
    const b = [s.ry * B[0], s.ry * B[1]];
    const p = a[0] * a[0] + b[0] * b[0];
    const q = a[0] * a[1] + b[0] * b[1];
    const r = a[1] * a[1] + b[1] * b[1];
    const m = Math.hypot((p - r) / 2, q);
    const big = Math.sqrt((p + r) / 2 + m);
    const small = Math.sqrt(Math.max(0, (p + r) / 2 - m));
    const t = 0.5 * Math.atan2(2 * q, p - r);
    // radius stays the one nearer where it was going
    const d = Math.atan2(A[1], A[0]) - t;
    if (Math.abs(Math.cos(d)) >= Math.SQRT1_2) keep(big, small, t);
    else keep(small, big, t + PI / 2);
  }
}
export const xfAz = (X, v) => Math.atan2(dot(v, X.n), dot(v, X.e));
function dropLocked(ids) {
  let hit = false;
  for (const l of state.doc.layers)
    if (l.locked) for (const o of l.objects) for (const p of o.pts) if (ids.delete(p)) hit = true;
  if (hit) toast('Points shared with a locked layer stay where they are.');
  return ids;
}
/* k: scale; kx, ky: stretch east-west and north-south; deg: rotation */
export function transformSel(k, deg, kx = 1, ky = 1) {
  const X = xfInfo();
  if (!X) return toast('Select a shape, or at least two objects or points.');
  const ids = dropLocked(X.ids);
  for (const o of selCircles()) ids.add(o.pts[0]);
  const circ = circlesOf(ids);
  const f = (v) => xfMap(X, v, k * kx, k * ky, deg * RAD);
  for (const p of ids) state.doc.points[p] = f(getPoint(p));
  moveCircles(circ, f, kx === ky ? k * kx : null);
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
  // stretch handles: a double arrow pointing away from the pivot
  for (const k of ['sx', 'sy']) {
    const p = toScr(X[k]);
    if (!p || !c) continue;
    const l = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1;
    const dx = (p[0] - c[0]) / l;
    const dy = (p[1] - c[1]) / l;
    globeCtx.beginPath();
    globeCtx.moveTo(p[0] + dx * 9, p[1] + dy * 9);
    globeCtx.lineTo(p[0] - dy * 6, p[1] + dx * 6);
    globeCtx.lineTo(p[0] - dx * 9, p[1] - dy * 9);
    globeCtx.lineTo(p[0] + dy * 6, p[1] - dx * 6);
    globeCtx.closePath();
    globeCtx.fill();
    globeCtx.stroke();
    globeCtx.beginPath();
    for (const g of [1, -1]) {
      const tx = p[0] + g * dx * 5;
      const ty = p[1] + g * dy * 5;
      globeCtx.moveTo(p[0] - g * dx * 1, p[1] - g * dy * 1);
      globeCtx.lineTo(tx, ty);
      globeCtx.moveTo(tx - g * dx * 2.5 - dy * 2.5, ty - g * dy * 2.5 + dx * 2.5);
      globeCtx.lineTo(tx, ty);
      globeCtx.lineTo(tx - g * dx * 2.5 + dy * 2.5, ty - g * dy * 2.5 - dx * 2.5);
    }
    globeCtx.stroke();
  }
}
export function pickXf(x, y) {
  const X = xfInfo();
  if (!X) return null;
  for (const k of ['rot', 'scl', 'sx', 'sy']) {
    const s = toScr(X[k]);
    if (s && Math.hypot(s[0] - x, s[1] - y) < 12) return { X, k };
  }
  return null;
}
