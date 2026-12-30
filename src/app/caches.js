/* Derived data that is expensive to rebuild: output projection, grids, background image. */
import { clamp, fromLL, orient } from '../core/vector.js';
import { PROJ, makeProj } from '../core/projections.js';
import { llGrid, polyGrid } from '../core/grids.js';
import { boxOf, boxSampler, eqSampler, imageSampler, localSampler } from '../core/raster.js';
import { state } from './state.js';
import { el, toast } from './dom.js';
import { imgSrc } from './document.js';
import { dirtyAll } from './views.js';
import { panel } from './panel.js';

let outP = null;
export let outKey = '';
let gridC = null;
let gridKey = '';
let gratC = null;
let gratKey = '';
export const cfgOf = (o) => ({
  id: o.id,
  lon: o.lon,
  lat: o.lat,
  spin: o.spin,
  pole: o.pole,
  radius: o.radius,
  double: !!o.double,
});
export function outProj() {
  const k = JSON.stringify(cfgOf(state.doc.output));
  if (k !== outKey) {
    outKey = k;
    outP = makeProj(cfgOf(state.doc.output));
  }
  return outP;
}
function gridSolidOf() {
  const o = state.doc.output;
  if (o.gridSolid !== 'match') return o.gridSolid;
  return PROJ[o.id].t === 'poly' ? o.id : 'ico';
}
export function gridGeo() {
  const o = state.doc.output;
  if (o.grid === 'none') return null;
  const k =
    o.grid === 'square'
      ? 'sq' + o.gridCols
      : [o.grid, gridSolidOf(), o.gridN, o.pole, o.lon, o.lat, o.spin].join();
  if (k !== gridKey) {
    gridKey = k;
    const s = 360 / o.gridCols;
    gridC =
      o.grid === 'square'
        ? llGrid(s, s, true)
        : polyGrid(gridSolidOf(), o.grid, o.gridN, o.pole, orient(o.lon, o.lat, o.spin));
    gridC.key = k;
  }
  return gridC;
}
export function gratGeo() {
  const o = state.doc.output;
  if (!o.grat) return null;
  const k = ['g', o.gratLon, o.gratLat, o.gratEquator].join();
  if (k !== gratKey) {
    gratKey = k;
    gratC = llGrid(o.gratLon, o.gratLat, false, o.gratEquator);
    gratC.key = k;
  }
  return gratC;
}
const EQUATOR = {
  key: 'equator',
  short: false,
  lines: [Array.from({ length: 145 }, (_, i) => fromLL(-180 + i * 2.5, 0))],
};
/* The equator, when it is drawn thicker than the other lat/long lines */
export const equatorGeo = () => (state.doc.output.grat && state.doc.output.gratEquator ? EQUATOR : null);

let imgTok = 0;
function buildEq() {
  const I = state.doc.image;
  if (!state.img || !I) return;
  const local = I.part && I.id !== 'equirect';
  const k = JSON.stringify(local ? [I.id, I.lon, I.lat, I.spin, I.width] : I.part ? boxOf(I) : cfgOf(I));
  if (state.img.key === k) return;
  state.img.key = k;
  state.img.n = (state.img.n || 0) + 1;
  state.img.P = null;
  if (local) {
    // a local map is drawn straight from the picture
    state.img.sampler = state.img.view = localSampler(state.img, I);
    return;
  }
  if (I.part) {
    // a part of an equirectangular map is its own cache, at full resolution
    const box = boxOf(I);
    state.img.sampler = boxSampler(state.img, box);
    state.img.view = eqSampler({ w: state.img.w, h: state.img.h, data: state.img.data, box });
    return;
  }
  state.img.P = makeProj(cfgOf(I));
  state.img.sampler = imageSampler(state.img, state.img.P);
  const w = clamp(state.img.w, 512, 2048);
  const h = (w / 2) | 0;
  const d = new Uint8ClampedArray(w * h * 4);
  const o = [0, 0, 0, 0];
  for (let j = 0, z = 0; j < h; j++) {
    const la = 90 - ((j + 0.5) * 180) / h;
    for (let i = 0; i < w; i++, z += 4) {
      state.img.sampler(fromLL(((i + 0.5) * 360) / w - 180, la), o);
      d[z] = o[0];
      d[z + 1] = o[1];
      d[z + 2] = o[2];
      d[z + 3] = o[3];
    }
  }
  state.img.view = eqSampler({ w, h, data: d });
}
export async function imageChanged() {
  const I = state.doc.image;
  const t = ++imgTok;
  if (!I || !imgSrc[I.ref]) {
    state.img = null;
    dirtyAll();
    return;
  }
  if (state.img && state.img.ref === I.ref) {
    buildEq();
    dirtyAll();
    return;
  }
  try {
    const im = new Image();
    im.src = imgSrc[I.ref];
    await im.decode();
    if (t !== imgTok) return;
    const f = Math.min(1, 8192 / Math.max(im.naturalWidth, im.naturalHeight));
    const w = Math.max(1, (im.naturalWidth * f) | 0);
    const h = Math.max(1, (im.naturalHeight * f) | 0);
    const c = el('canvas', { width: w, height: h });
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, w, h);
    state.img = { ref: I.ref, w, h, data: x.getImageData(0, 0, w, h).data };
    buildEq();
  } catch (e) {
    state.img = null;
    toast('That image could not be read. Try a PNG or JPEG.');
  }
  dirtyAll();
  panel();
}
