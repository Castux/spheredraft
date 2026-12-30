/* Placing part of a map on the globe by hand: drag inside it to move it, drag a corner to scale it,
   and, for a local map, the handle above it to turn it. */
import { DEG, fromLL, matMul, matTVec, matVec, orient, rotAB, toLL } from '../core/vector.js';
import { AZI } from '../core/projections.js';
import { boxOf, inBox, localPart } from '../core/raster.js';
import { state } from './state.js';
import { $ } from './dom.js';
import { imageChanged } from './caches.js';
import { TOOLS } from './drawing.js';
import { dirtyAll, toScr } from './views.js';

const wrap = (x) => ((((x + 180) % 360) + 360) % 360) - 180;
const r3 = (x) => Math.round(x * 1000) / 1000;
const placing = () => state.imgPlace && state.doc.image && state.doc.image.part;
const isLocal = (I) => I.id !== 'equirect';
/* the picture's size, before it has loaded: square */
const local = (I) => localPart(I, state.img ? state.img.w : 1, state.img ? state.img.h : 1);

export function setPlacing(on) {
  on = !!on && !!state.doc.image && state.doc.image.part;
  if (on === !!state.imgPlace) return;
  state.imgPlace = on;
  const I = state.doc.image;
  $('hint').textContent = on
    ? `Drag the image to move it, and a corner to scale it${isLocal(I) ? '. Drag the round handle to turn it (Shift: 15° steps)' : ''}. Drag outside it to turn the globe. Esc when done.`
    : TOOLS[state.tool][2];
  if (on) {
    // bring the image into view if it is behind the globe
    let c;
    if (isLocal(I)) c = fromLL(I.lon, I.lat);
    else c = fromLL(wrap(I.west + boxOf(I).span / 2), (I.north + I.south) / 2);
    if (!toScr(c)) [state.view.lon, state.view.lat] = toLL(c);
  }
  dirtyAll();
}

/* The image's outline, corners and turning handle, as world vectors */
export function placeShape() {
  if (!placing()) return null;
  const I = state.doc.image;
  const ring = [];
  if (isLocal(I)) {
    const L = local(I);
    const side = (x0, y0, x1, y1) => {
      for (let i = 0; i < 24; i++) ring.push(L.toWorld(x0 + ((x1 - x0) * i) / 24, y0 + ((y1 - y0) * i) / 24));
    };
    const { X, Y } = L;
    side(-X, Y, X, Y);
    side(X, Y, X, -Y);
    side(X, -Y, -X, -Y);
    side(-X, -Y, -X, Y);
    const corners = [
      ['nw', -X, Y],
      ['ne', X, Y],
      ['se', X, -Y],
      ['sw', -X, -Y],
    ].map(([k, x, y]) => ({ k, v: L.toWorld(x, y) }));
    const top = L.toWorld(0, Y);
    return { ring, corners, stem: [top, L.toWorld(0, Y + 0.12 * Math.max(X, Y))] };
  }
  const { span } = boxOf(I);
  const n = Math.max(2, Math.ceil(span / 2));
  const m = Math.max(2, Math.ceil(Math.abs(I.north - I.south) / 2));
  for (let i = 0; i < n; i++) ring.push(fromLL(I.west + (span * i) / n, I.north));
  for (let i = 0; i < m; i++) ring.push(fromLL(I.west + span, I.north + ((I.south - I.north) * i) / m));
  for (let i = 0; i < n; i++) ring.push(fromLL(I.west + span - (span * i) / n, I.south));
  for (let i = 0; i < m; i++) ring.push(fromLL(I.west, I.south + ((I.north - I.south) * i) / m));
  const corners = [
    ['nw', I.west, I.north],
    ['ne', I.west + span, I.north],
    ['se', I.west + span, I.south],
    ['sw', I.west, I.south],
  ].map(([k, lon, lat]) => ({ k, v: fromLL(lon, lat) }));
  return { ring, corners };
}

/* What a press at world vector v, screen x, y grabs: the turning handle, a corner, the image, or nothing */
export function pickPlace(v, x, y) {
  const S = placeShape();
  if (!S) return null;
  const near = (w) => {
    const s = toScr(w);
    return s && Math.hypot(s[0] - x, s[1] - y) < 10;
  };
  if (S.stem && near(S.stem[1])) return start('turn', v);
  for (const c of S.corners) if (near(c.v)) return start(c.k, v);
  const I = state.doc.image;
  const inside = v && (isLocal(I) ? local(I).uv(v) : inBox(boxOf(I), v));
  return inside ? start('move', v) : null;
}
function start(k, v) {
  const I = state.doc.image;
  return {
    k,
    v0: v,
    ll: v ? toLL(v) : null,
    I0: { ...I, span: boxOf(I).span },
    L0: isLocal(I) ? local(I) : null,
  };
}

/* Applies a drag from the press to world vector v; shift for 15° steps when turning */
export function dragPlace(d, v, shift) {
  if (!v || !d.v0) return;
  const I = state.doc.image;
  if (isLocal(I)) dragLocal(d, v, shift, I);
  else dragBox(d, v, I);
  imageChanged();
}
function dragLocal(d, v, shift, I) {
  const O = d.I0;
  const L = d.L0;
  if (d.k === 'move') {
    // a rigid turn of the sphere taking the press point to the pointer: no distortion, even across a pole
    const R = matMul(L.R, rotAB(v, d.v0));
    const c = matTVec(R, [1, 0, 0]);
    const [lon, lat] = toLL(c);
    const S = matMul(R, transpose(orient(lon, lat, 0)));
    Object.assign(I, { lon: r3(lon), lat: r3(lat), spin: r3(wrap(Math.atan2(S[2][1], S[1][1]) * DEG)) });
  } else if (d.k === 'turn') {
    const a = (w) => {
      const l = matVec(L.R, w);
      return Math.atan2(l[2], l[1]);
    };
    let g = O.spin + (a(d.v0) - a(v)) * DEG;
    if (shift) g = Math.round(g / 15) * 15;
    I.spin = r3(wrap(g));
  } else {
    // scale about the centre, so the corner follows the pointer
    const p = L.toPlane(v);
    if (!p) return;
    const s = Math.hypot(...p) / Math.hypot(L.X, L.Y);
    const [, ri] = AZI[I.id];
    I.width = r3(Math.min(180, Math.max(0.5, 2 * ri(L.X * s) * DEG)));
  }
}
const transpose = (m) => m[0].map((_, i) => m.map((r) => r[i]));
function dragBox(d, v, I) {
  const O = d.I0;
  const [lon, lat] = toLL(v);
  if (d.k === 'move') {
    const dl = wrap(lon - d.ll[0]);
    const dp = Math.min(90 - O.north, Math.max(-90 - O.south, lat - d.ll[1]));
    Object.assign(I, {
      west: r3(wrap(O.west + dl)),
      east: r3(wrap(O.east + dl)),
      north: r3(O.north + dp),
      south: r3(O.south + dp),
    });
    return;
  }
  const east = d.k[1] === 'e';
  const north = d.k[0] === 'n';
  // corner moved: west or east, north or south; the opposite one stays
  const cl = east ? O.west + O.span : O.west;
  let span = Math.min(360, Math.max(0.1, O.span + (east ? 1 : -1) * wrap(lon - cl)));
  const h0 = O.north - O.south;
  let h = Math.max(0.1, north ? lat - O.south : O.north - lat);
  if (I.aspect && state.img) {
    // one scale for both, so the picture keeps its proportions
    let s = (span + h) / (O.span + h0);
    s = Math.min(s, 360 / O.span, (north ? 90 - O.south : O.north + 90) / h0);
    span = O.span * s;
    h = h0 * s;
  }
  if (east) I.east = r3(wrap(O.west + span));
  else I.west = r3(wrap(O.west + O.span - span));
  if (north) I.north = r3(Math.min(90, O.south + h));
  else I.south = r3(Math.max(-90, O.north - h));
}
