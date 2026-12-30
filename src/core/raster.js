/* Samples background images through any projection, pixel by pixel. */
import { PI, matTVec, matVec } from './vector.js';

/* img: {w,h,data} ; P: its projection. Returns sampler(worldVec, out[4]) */
export function imageSampler(img, P) {
  const [x0, y0, x1, y1] = P.bounds;
  const sx = img.w / (x1 - x0);
  const sy = img.h / (y1 - y0);
  const D = img.data;
  const w = img.w;
  const h = img.h;
  const wrap = P.type === 'cyl';
  const R = P.R0;
  return (v, o) => {
    const l = matVec(R, v);
    if (!P.visible(l)) {
      o[3] = 0;
      return;
    }
    const p = P.fwd(l);
    let x = (p[0] - x0) * sx - 0.5;
    let y = (y1 - p[1]) * sy - 0.5;
    if (!wrap) x = Math.max(0, Math.min(w - 1, x));
    y = Math.max(0, Math.min(h - 1, y));
    const i = Math.floor(x);
    const j = Math.floor(y);
    const f = x - i;
    const g = y - j;
    const i0 = (i + w) % w;
    const i1 = (i + 1 + w) % w;
    const a = j * w;
    const b = Math.min(h - 1, j + 1) * w;
    const q = [a + i0, a + i1, b + i0, b + i1];
    const W = [(1 - f) * (1 - g), f * (1 - g), (1 - f) * g, f * g];
    let A = 0;
    let r = 0;
    let gg = 0;
    let bb = 0;
    for (let k = 0; k < 4; k++) {
      const z = q[k] * 4;
      const m = W[k] * D[z + 3];
      A += m;
      r += m * D[z];
      gg += m * D[z + 1];
      bb += m * D[z + 2];
    }
    if (A > 0) {
      o[0] = r / A;
      o[1] = gg / A;
      o[2] = bb / A;
    }
    o[3] = A;
  };
}
/* Fills rows [j0,j1) of an RGBA buffer that starts at row j0. Pixel -> plane by scale s and centre cx,cy. */
export function rasterRows(P, sampler, W, j0, j1, s, cx, cy, buf) {
  const o = [0, 0, 0, 0];
  const R = P.R0;
  let z = 0;
  for (let j = j0; j < j1; j++) {
    const y = (cy - j - 0.5) / s;
    for (let i = 0; i < W; i++, z += 4) {
      const l = P.inv((i + 0.5 - cx) / s, y);
      if (!l) {
        buf[z + 3] = 0;
        continue;
      }
      sampler(matTVec(R, l), o);
      buf[z] = o[0];
      buf[z + 1] = o[1];
      buf[z + 2] = o[2];
      buf[z + 3] = o[3];
    }
  }
}
/* Fast nearest lookup in an equirectangular cache */
export function eqSampler(e) {
  const { w, h, data: D } = e;
  return (v, o) => {
    const x = Math.min(w - 1, ((Math.atan2(v[1], v[0]) / (2 * PI) + 0.5) * w) | 0);
    const y = Math.min(h - 1, ((0.5 - Math.asin(v[2] > 1 ? 1 : v[2] < -1 ? -1 : v[2]) / PI) * h) | 0);
    const z = (y * w + x) * 4;
    o[0] = D[z];
    o[1] = D[z + 1];
    o[2] = D[z + 2];
    o[3] = D[z + 3];
  };
}
