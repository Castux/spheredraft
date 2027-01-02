/* Draws the globe (its editing overlay is in overlay.js) and the flat map preview. */
import { matTVec, matVec, norm } from '../core/vector.js';
import { makeProj } from '../core/projections.js';
import { rasterRows } from '../core/raster.js';
import { state } from './state.js';
import { $, css, el } from './dom.js';
import { outKey, outProj } from './caches.js';
import { paintMap } from './scene.js';
import { drawOverlay } from './overlay.js';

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
  drawOverlay();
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
