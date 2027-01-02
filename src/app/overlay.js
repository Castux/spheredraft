/* The editing overlay drawn over the globe: selection outlines and handles, the transform handles,
   the shape being drawn, the image placing frame, the measure, the snap cursor and the marquee. */
import { PI, RAD, angle, lerpN, matVec } from '../core/vector.js';
import { circleRing } from '../core/arcs.js';
import { strokePath } from '../core/clip.js';
import { sel, state, vsel } from './state.js';
import { css } from './dom.js';
import { circleOf, edgesOf, getPoint, isCircle, isPath, isPoly, objOf } from './document.js';
import { tracePath } from './scene.js';
import { circleHandles } from './picking.js';
import { xfInfo } from './transform.js';
import { placeShape } from './image-place.js';
import { fmtLength, measureEnds } from './measure.js';
import { globeCtx, toScr } from './views.js';

// set at the start of each drawing: the accent colour and the globe's plane-to-pixel transform
let M = '';
let T = null;

function path(pts, closed, w, dash) {
  const L = strokePath(
    state.globeView.P,
    pts.map((v) => matVec(state.globeView.P.R, v)),
    closed,
    0.25 / T.s,
  );
  tracePath(globeCtx, L, T);
  globeCtx.strokeStyle = M;
  globeCtx.lineWidth = w;
  globeCtx.setLineDash(dash || []);
  globeCtx.stroke();
  globeCtx.setLineDash([]);
}
// a square handle, filled with the accent when on
function box(p, r, on) {
  globeCtx.beginPath();
  globeCtx.rect(p[0] - r, p[1] - r, 2 * r, 2 * r);
  globeCtx.fillStyle = on ? M : '#fff';
  globeCtx.fill();
  globeCtx.strokeStyle = M;
  globeCtx.lineWidth = 1.3;
  globeCtx.stroke();
}
// a round handle: white disc (filled at the given alpha) with an accent outline
function disc(p, r, w, alpha = 1) {
  globeCtx.beginPath();
  globeCtx.arc(p[0], p[1], r, 0, 7);
  globeCtx.fillStyle = '#fff';
  if (alpha < 1) globeCtx.globalAlpha = alpha;
  globeCtx.fill();
  globeCtx.globalAlpha = 1;
  globeCtx.strokeStyle = M;
  globeCtx.lineWidth = w;
  globeCtx.stroke();
}

// a radius length, beside its handle h and away from the center c
function radiusLabel(text, h, c) {
  const dx = c ? h[0] - c[0] : 1;
  const dy = c ? h[1] - c[1] : 0;
  const l = Math.hypot(dx, dy) || 1;
  globeCtx.font = '600 11px system-ui, sans-serif';
  globeCtx.textAlign = dx / l < -0.3 ? 'right' : dx / l > 0.3 ? 'left' : 'center';
  globeCtx.textBaseline = dy / l < -0.3 ? 'bottom' : dy / l > 0.3 ? 'top' : 'middle';
  const x = h[0] + (dx / l) * 9;
  const y = h[1] + (dy / l) * 9;
  globeCtx.lineWidth = 3;
  globeCtx.strokeStyle = '#fff';
  globeCtx.strokeText(text, x, y);
  globeCtx.fillStyle = M;
  globeCtx.fillText(text, x, y);
  globeCtx.textAlign = 'start';
  globeCtx.textBaseline = 'alphabetic';
}

function selectedCircle(o) {
  path(circleOf(o), true, 1.4);
  const cv = getPoint(o.pts[0]);
  const c = toScr(cv);
  if (c) box(c, 3.2, false);
  // each radius, as a dashed line with its length at the handle
  for (const { k, v } of circleHandles(o)) {
    path([cv, v], false, 1, [3, 4]);
    const h = toScr(v);
    if (!h) continue;
    disc(h, 4.5, 1.4);
    radiusLabel(fmtLength(o[k] * RAD), h, c);
  }
}

function selectedPath(o) {
  path(o.pts.map(getPoint), isPoly(o), 1.4);
  for (const [a, b] of edgesOf(o)) {
    const p = toScr(getPoint(a));
    const q = toScr(getPoint(b));
    if (!p || !q || Math.hypot(p[0] - q[0], p[1] - q[1]) < 34) continue;
    const m = toScr(lerpN(getPoint(a), getPoint(b), 0.5));
    if (m) disc(m, 3.2, 1, 0.9);
  }
  for (const p of o.pts) {
    const s = toScr(getPoint(p));
    if (s) box(s, vsel.has(p) ? 4.5 : 3.2, vsel.has(p));
  }
}

function selectedPoint(o) {
  const s = toScr(getPoint(o.pts[0]));
  if (s) {
    globeCtx.beginPath();
    globeCtx.arc(s[0], s[1], 11, 0, 7);
    globeCtx.strokeStyle = M;
    globeCtx.lineWidth = 1.6;
    globeCtx.stroke();
  }
}

function selection() {
  for (const id of sel) {
    const o = objOf(id);
    if (!o) continue;
    if (isCircle(o)) selectedCircle(o);
    else if (isPath(o)) selectedPath(o);
    else selectedPoint(o);
  }
}

// the rotate, scale and stretch handles around the selection's pivot
function xfHandles() {
  const X = xfInfo();
  if (!X) return;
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

// the shape being drawn, with the segment the next click would add
function draft() {
  const v = state.draft.pts.map(getPoint);
  if (v.length > 1) path(v, false, 2);
  if (state.cursor && state.draft.type === 'circle')
    path(circleRing(v[0], angle(v[0], state.cursor.v)), true, 1.6);
  if (state.cursor && !state.draft.free && v.length) {
    const e = state.cursor.v;
    path([v[v.length - 1], e], false, 1.2, [4, 4]);
    if (state.draft.type === 'polygon' && v.length > 1) path([e, v[0]], false, 1, [2, 5]);
  }
  for (const p of v) {
    const s = toScr(p);
    if (s && !state.draft.free) box(s, 3.2, false);
  }
}

// the frame for moving and scaling part of a map (see image-place.js)
function placingFrame(Pl) {
  path(Pl.ring, true, 1.6, [7, 4]);
  for (const c of Pl.corners) {
    const s = toScr(c.v);
    if (s) box(s, 5, false);
  }
  const t = Pl.stem && toScr(Pl.stem[1]);
  if (t) {
    path(Pl.stem, false, 1.4);
    disc(t, 5.5, 1.4);
  }
}

function measure(Me) {
  if (Me.length > 1) path(Me, false, 2, [7, 4]);
  for (const p of Me) {
    const s = toScr(p);
    if (s) box(s, 3.2, true);
  }
}

// what the pointer would snap to: a square for a point, a cross for an edge, a circle otherwise
function snapCursor() {
  const s = toScr(state.cursor.v);
  if (!s) return;
  globeCtx.strokeStyle = M;
  globeCtx.lineWidth = 1.6;
  globeCtx.beginPath();
  if (state.cursor.kind === 'point') globeCtx.rect(s[0] - 7, s[1] - 7, 14, 14);
  else if (state.cursor.kind === 'edge') {
    globeCtx.moveTo(s[0] - 6, s[1] - 6);
    globeCtx.lineTo(s[0] + 6, s[1] + 6);
    globeCtx.moveTo(s[0] + 6, s[1] - 6);
    globeCtx.lineTo(s[0] - 6, s[1] + 6);
  } else globeCtx.arc(s[0], s[1], 6, 0, 7);
  globeCtx.stroke();
}

function marquee() {
  globeCtx.strokeStyle = M;
  globeCtx.setLineDash([4, 3]);
  globeCtx.lineWidth = 1;
  globeCtx.strokeRect(
    state.marquee[0],
    state.marquee[1],
    state.marquee[2] - state.marquee[0],
    state.marquee[3] - state.marquee[1],
  );
  globeCtx.setLineDash([]);
}

export function drawOverlay() {
  M = css('--accent');
  T = state.globeView.T;
  globeCtx.lineCap = globeCtx.lineJoin = 'round';
  selection();
  if (
    state.tool === 'select' &&
    !state.draft &&
    !state.marquee &&
    (!state.drag || state.drag.mode === 'rot' || state.drag.mode === 'xf')
  )
    xfHandles();
  if (state.draft) draft();
  const Pl = placeShape();
  if (Pl) placingFrame(Pl);
  const Me = measureEnds();
  if (Me) measure(Me);
  if (state.cursor && state.cursor.kind && !state.globeMoving) snapCursor();
  if (state.marquee) marquee();
}
