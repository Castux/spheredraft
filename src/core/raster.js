/* Samples background images through any projection, pixel by pixel. */
import { PI, RAD, matTVec, matVec, orient } from './vector.js';
import { AZI } from './projections.js';

/* A part of an equirectangular map: box {west, east, south, north} in degrees.
   West may be greater than east, for a part that crosses the 180° meridian. */
export const boxOf = (I) => ({
  west: I.west,
  span: (((I.east - I.west) % 360) + 360) % 360 || 360,
  south: I.south,
  north: I.north,
});
const WORLD = { west: -180, span: 360, south: -90, north: 90 };
/* Position of a world vector in the box, as fractions of its width and height, or null outside */
export function inBox(b, v) {
  const lon = (Math.atan2(v[1], v[0]) * 180) / PI;
  const lat = (Math.asin(v[2] > 1 ? 1 : v[2] < -1 ? -1 : v[2]) * 180) / PI;
  const u = ((((lon - b.west) % 360) + 360) % 360) / b.span;
  const t = (b.north - lat) / (b.north - b.south);
  return u > 1 || !(t >= 0 && t <= 1) ? null : [u, t];
}
/* Bilinear lookup at pixel position x, y, wrapping horizontally if asked */
function bilinear(img, x, y, wrap, o) {
  const { w, h, data: D } = img;
  if (!wrap) x = Math.max(0, Math.min(w - 1, x));
  y = Math.max(0, Math.min(h - 1, y));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = x - i;
  const g = y - j;
  const i0 = (i + w) % w;
  const i1 = wrap ? (i + 1 + w) % w : Math.min(w - 1, i + 1);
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
}
/* img: {w,h,data} covering box b of an equirectangular map. Returns sampler(worldVec, out[4]) */
export function boxSampler(img, b) {
  if (!(b.north > b.south)) return (v, o) => void (o[3] = 0);
  return (v, o) => {
    const p = inBox(b, v);
    if (!p) o[3] = 0;
    else bilinear(img, p[0] * img.w - 0.5, p[1] * img.h - 0.5, false, o);
  };
}
/* A local map: a picture w × h px of the plane of an azimuthal projection (I.id) centred on I.lon, I.lat,
   turned by I.spin, I.width degrees of arc across its middle. Converts between the globe and the picture. */
export function localPart(I, w, h) {
  const [rf, ri] = AZI[I.id];
  const R = orient(I.lon, I.lat, I.spin);
  const X = rf((Math.min(180, Math.max(0.01, I.width)) / 2) * RAD);
  const Y = (X * h) / w;
  return {
    R,
    X,
    Y,
    // plane position of a world vector, or null on the far side
    toPlane(v) {
      const l = matVec(R, v);
      const d = Math.hypot(l[1], l[2]);
      const c = Math.atan2(d, l[0]);
      if (c > PI - 1e-6) return null;
      const r = d < 1e-15 ? 0 : rf(c) / d;
      return [l[1] * r, l[2] * r];
    },
    toWorld(x, y) {
      const r = Math.hypot(x, y);
      if (r < 1e-15) return matTVec(R, [1, 0, 0]);
      const c = ri(r);
      const s = Math.sin(c) / r;
      return matTVec(R, [Math.cos(c), x * s, y * s]);
    },
    // as fractions of the picture's width and height, or null outside it
    uv(v) {
      const p = this.toPlane(v);
      if (!p || Math.abs(p[0]) > X || Math.abs(p[1]) > Y) return null;
      return [(p[0] + X) / (2 * X), (Y - p[1]) / (2 * Y)];
    },
  };
}
export function localSampler(img, I) {
  const L = localPart(I, img.w, img.h);
  return (v, o) => {
    const p = L.uv(v);
    if (!p) o[3] = 0;
    else bilinear(img, p[0] * img.w - 0.5, p[1] * img.h - 0.5, false, o);
  };
}
/* img: {w,h,data} ; P: its projection. Returns sampler(worldVec, out[4]) */
export function imageSampler(img, P) {
  const [x0, y0, x1, y1] = P.bounds;
  const sx = img.w / (x1 - x0);
  const sy = img.h / (y1 - y0);
  const wrap = P.type === 'cyl';
  const R = P.R0;
  return (v, o) => {
    const l = matVec(R, v);
    if (!P.visible(l)) {
      o[3] = 0;
      return;
    }
    const p = P.fwd(l);
    bilinear(img, (p[0] - x0) * sx - 0.5, (y1 - p[1]) * sy - 0.5, wrap, o);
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
/* Fast nearest lookup in an equirectangular cache {w, h, data, box}, the whole world without a box */
export function eqSampler(e) {
  const { w, h, data: D } = e;
  const b = e.box || WORLD;
  if (!(b.north > b.south)) return (v, o) => void (o[3] = 0);
  return (v, o) => {
    const p = inBox(b, v);
    if (!p) {
      o[3] = 0;
      return;
    }
    const z = (Math.min(h - 1, (p[1] * h) | 0) * w + Math.min(w - 1, (p[0] * w) | 0)) * 4;
    o[0] = D[z];
    o[1] = D[z + 1];
    o[2] = D[z + 2];
    o[3] = D[z + 3];
  };
}
