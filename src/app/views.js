/* Draws the globe with its editing overlay, and the flat map preview. */
import { angle, lerpN, matTVec, matVec, norm } from '../core/vector.js';
import { circleRing } from '../core/arcs.js';
import { makeProj } from '../core/projections.js';
import { strokePath } from '../core/clip.js';
import { rasterRows } from '../core/raster.js';
import { sel, state, vsel } from './state.js';
import { $, css, el } from './dom.js';
import { circleOf, getPoint, isCircle, isPath, isPoly, objOf } from './document.js';
import { outKey, outProj } from './caches.js';
import { paintMap, tracePath } from './scene.js';
import { circleHandles, edgesOf } from './picking.js';
import { drawXf } from './transform.js';
import { placeShape } from './image-place.js';
import { fmtLength, measureEnds } from './measure.js';

export const globeCanvas = $('globe');
export const flatCanvas = $('flat');
export const globeCtx = globeCanvas.getContext('2d');
const flatCtx = flatCanvas.getContext('2d');
let globeDirty = true;
let flatDirty = true;
let raf = 0;
const rasG = { k: '' };
const rasF = { k: '' };
export const dirtyAll = () => {
  globeDirty = flatDirty = true;
  sched();
};
export const dirtyGlobe = () => {
  globeDirty = true;
  sched();
};
export const dirtyFlat = () => {
  flatDirty = true;
  sched();
};
export const refresh = dirtyAll;
function sched() {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (globeDirty) {
        globeDirty = false;
        drawGlobe();
      }
      if (flatDirty) {
        flatDirty = false;
        drawFlat();
      }
    });
}
function fitCanvas(c) {
  const d = Math.min(2, window.devicePixelRatio || 1);
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
  }
  return { w, h, d };
}
function rasterTo(store, key, P, w, h, T, step) {
  // draws the background image, cached on key
  if (!state.img || !state.img.view || !state.doc.image || !state.doc.image.visible) return null;
  const k = [key, w, h, T.s, T.cx, T.cy, step, state.img.ref, state.img.n].join();
  if (store.k !== k) {
    store.k = k;
    const W = Math.ceil(w / step);
    const H = Math.ceil(h / step);
    if (!store.c) store.c = el('canvas');
    store.c.width = W;
    store.c.height = H;
    const x = store.c.getContext('2d');
    const d = x.createImageData(W, H);
    rasterRows(P, state.img.view, W, 0, H, T.s / step, T.cx / step, T.cy / step, d.data);
    x.putImageData(d, 0, 0);
    store.step = step;
  }
  return (ctx) => {
    ctx.globalAlpha = state.doc.image.opacity;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(store.c, 0, 0, store.c.width * step, store.c.height * step);
    ctx.globalAlpha = 1;
  };
}
function globeT(w, h) {
  return { s: Math.max(40, Math.min(w, h) / 2 - 18) * state.view.zoom, cx: w / 2, cy: h / 2 };
}
function drawGlobe() {
  const { w, h, d } = fitCanvas(globeCanvas);
  if (!w || !h) return;
  const T = globeT(w, h);
  const P = makeProj({ id: 'ortho', lon: state.view.lon, lat: state.view.lat, spin: 0 });
  state.globeView = { P, T, w, h };
  globeCtx.setTransform(d, 0, 0, d, 0, 0);
  globeCtx.clearRect(0, 0, w, h);
  paintMap(
    globeCtx,
    P,
    T,
    1,
    0.25 / T.s,
    rasterTo(rasG, state.view.lon + ',' + state.view.lat, P, w, h, T, state.globeMoving ? 3 : 1),
    true,
  );
  globeCtx.beginPath();
  globeCtx.arc(T.cx, T.cy, T.s, 0, 7);
  globeCtx.strokeStyle = css('--edge');
  globeCtx.lineWidth = 1;
  globeCtx.stroke();
  overlay();
}
export const toScr = (v) => {
  const l = matVec(state.globeView.P.R0, v);
  return l[0] <= 0
    ? null
    : [state.globeView.T.cx + l[1] * state.globeView.T.s, state.globeView.T.cy - l[2] * state.globeView.T.s];
};
export const fromScr = (x, y) => {
  const a = (x - state.globeView.T.cx) / state.globeView.T.s;
  const b = (state.globeView.T.cy - y) / state.globeView.T.s;
  const r = a * a + b * b;
  return r > 1 ? null : norm(matTVec(state.globeView.P.R0, [Math.sqrt(1 - r), a, b]));
};
function overlay() {
  const M = css('--accent');
  const T = state.globeView.T;
  const path = (pts, closed, w, dash) => {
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
  };
  const box = (p, r, on) => {
    globeCtx.beginPath();
    globeCtx.rect(p[0] - r, p[1] - r, 2 * r, 2 * r);
    globeCtx.fillStyle = on ? M : '#fff';
    globeCtx.fill();
    globeCtx.strokeStyle = M;
    globeCtx.lineWidth = 1.3;
    globeCtx.stroke();
  };
  globeCtx.lineCap = globeCtx.lineJoin = 'round';
  for (const id of sel) {
    const o = objOf(id);
    if (!o) continue;
    if (isCircle(o)) {
      path(circleOf(o), true, 1.4);
      const cv = getPoint(o.pts[0]);
      const c = toScr(cv);
      if (c) box(c, 3.2, false);
      // each radius, as a dashed line with its length at the handle
      for (const { k, v } of circleHandles(o)) {
        path([cv, v], false, 1, [3, 4]);
        const h = toScr(v);
        if (!h) continue;
        globeCtx.beginPath();
        globeCtx.arc(h[0], h[1], 4.5, 0, 7);
        globeCtx.fillStyle = '#fff';
        globeCtx.fill();
        globeCtx.strokeStyle = M;
        globeCtx.lineWidth = 1.4;
        globeCtx.stroke();
        const t = fmtLength(o[k] * (Math.PI / 180));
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
        globeCtx.strokeText(t, x, y);
        globeCtx.fillStyle = M;
        globeCtx.fillText(t, x, y);
        globeCtx.textAlign = 'start';
        globeCtx.textBaseline = 'alphabetic';
      }
    } else if (isPath(o)) {
      path(o.pts.map(getPoint), isPoly(o), 1.4);
      for (const [a, b] of edgesOf(o)) {
        const p = toScr(getPoint(a));
        const q = toScr(getPoint(b));
        if (!p || !q || Math.hypot(p[0] - q[0], p[1] - q[1]) < 34) continue;
        const m = toScr(lerpN(getPoint(a), getPoint(b), 0.5));
        if (m) {
          globeCtx.beginPath();
          globeCtx.arc(m[0], m[1], 3.2, 0, 7);
          globeCtx.fillStyle = '#fff';
          globeCtx.globalAlpha = 0.9;
          globeCtx.fill();
          globeCtx.globalAlpha = 1;
          globeCtx.strokeStyle = M;
          globeCtx.lineWidth = 1;
          globeCtx.stroke();
        }
      }
      for (const p of o.pts) {
        const s = toScr(getPoint(p));
        if (s) box(s, vsel.has(p) ? 4.5 : 3.2, vsel.has(p));
      }
    } else {
      const s = toScr(getPoint(o.pts[0]));
      if (s) {
        globeCtx.beginPath();
        globeCtx.arc(s[0], s[1], 11, 0, 7);
        globeCtx.strokeStyle = M;
        globeCtx.lineWidth = 1.6;
        globeCtx.stroke();
      }
    }
  }
  if (
    state.tool === 'select' &&
    !state.draft &&
    !state.marquee &&
    (!state.drag || state.drag.mode === 'rot' || state.drag.mode === 'xf')
  )
    drawXf();
  if (state.draft) {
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
  const Pl = placeShape();
  if (Pl) {
    path(Pl.ring, true, 1.6, [7, 4]);
    for (const c of Pl.corners) {
      const s = toScr(c.v);
      if (s) box(s, 5, false);
    }
    const t = Pl.stem && toScr(Pl.stem[1]);
    if (t) {
      path(Pl.stem, false, 1.4);
      globeCtx.beginPath();
      globeCtx.arc(t[0], t[1], 5.5, 0, 7);
      globeCtx.fillStyle = '#fff';
      globeCtx.fill();
      globeCtx.strokeStyle = M;
      globeCtx.lineWidth = 1.4;
      globeCtx.stroke();
    }
  }
  const Me = measureEnds();
  if (Me) {
    if (Me.length > 1) path(Me, false, 2, [7, 4]);
    for (const p of Me) {
      const s = toScr(p);
      if (s) box(s, 3.2, true);
    }
  }
  if (state.cursor && state.cursor.kind && !state.globeMoving) {
    const s = toScr(state.cursor.v);
    if (s) {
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
  }
  if (state.marquee) {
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
}
function drawFlat() {
  const { w, h, d } = fitCanvas(flatCanvas);
  if (!w || !h) return;
  const P = outProj();
  const b = P.bounds;
  const bw = b[2] - b[0];
  const bh = b[3] - b[1];
  const s = Math.max(0.1, Math.min((w - 28) / bw, (h - 28) / bh)) * state.flat.zoom;
  const T = { s, cx: w / 2 + state.flat.x, cy: h / 2 + state.flat.y };
  state.flatView = { P, T, w, h };
  flatCtx.setTransform(d, 0, 0, d, 0, 0);
  flatCtx.clearRect(0, 0, w, h);
  paintMap(
    flatCtx,
    P,
    T,
    (s * bw) / 1200,
    bw / 5000,
    state.doc.output.image ? rasterTo(rasF, outKey, P, w, h, T, state.flatMoving ? 3 : 1) : null,
    false,
  );
  if (state.hover) {
    const l = matVec(P.R, state.hover);
    if (P.visible(l)) {
      const p = P.fwd(l);
      const x = T.cx + p[0] * s;
      const y = T.cy - p[1] * s;
      flatCtx.beginPath();
      flatCtx.arc(x, y, 5, 0, 7);
      flatCtx.strokeStyle = css('--accent');
      flatCtx.lineWidth = 1.6;
      flatCtx.stroke();
    }
  }
}
