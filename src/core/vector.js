/* Vectors, rotations and lat/long conversion.
 * World frame: x = lat 0 lon 0, y = lat 0 lon 90E, z = north pole. Vectors are [x, y, z]. */

export const PI = Math.PI;
export const RAD = PI / 180;
export const DEG = 180 / PI;
export const round9 = (x) => Math.round(x * 1e9) / 1e9; // drops float noise before saving
export const wrap180 = (x) => ((((x + 180) % 360) + 360) % 360) - 180; // degrees into [-180, 180)
export const wrap90 = (x) => ((((x + 90) % 180) + 180) % 180) - 90; // degrees into [-90, 90): an ellipse turned half a turn is the same
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerpN = (a, b, t) =>
  norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
export const angle = (a, b) => {
  const c = cross(a, b);
  return Math.atan2(Math.hypot(c[0], c[1], c[2]), dot(a, b));
};
export const fromLL = (lon, lat) => {
  const c = Math.cos(lat * RAD);
  return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)];
};
export const toLL = (v) => [Math.atan2(v[1], v[0]) * DEG, Math.atan2(v[2], Math.hypot(v[0], v[1])) * DEG];
export const matVec = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const matTVec = (m, v) => [
  m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
  m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
  m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
];
export const matMul = (a, b) => {
  const c = (i) => [b[0][i], b[1][i], b[2][i]];
  return a.map((r) => [dot(r, c(0)), dot(r, c(1)), dot(r, c(2))]);
};
export const rotAxis = (k, t) => {
  const [x, y, z] = norm(k);
  const c = Math.cos(t);
  const s = Math.sin(t);
  const C = 1 - c;
  return [
    [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
    [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
    [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
  ];
};
export const rotAB = (a, b) => {
  const k = cross(a, b);
  const l = Math.hypot(...k);
  return l < 1e-14
    ? [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]
    : rotAxis(k, Math.atan2(l, dot(a, b)));
};
/* Rotation taking (lon,lat) to +x, then spinning about it */
export function orient(lon, lat, spin) {
  const a = lon * RAD;
  const b = lat * RAD;
  const g = (spin || 0) * RAD;
  const Rz = [
    [Math.cos(a), Math.sin(a), 0],
    [-Math.sin(a), Math.cos(a), 0],
    [0, 0, 1],
  ];
  const Ry = [
    [Math.cos(b), 0, Math.sin(b)],
    [0, 1, 0],
    [-Math.sin(b), 0, Math.cos(b)],
  ];
  const Rx = [
    [1, 0, 0],
    [0, Math.cos(g), -Math.sin(g)],
    [0, Math.sin(g), Math.cos(g)],
  ];
  return matMul(Rx, matMul(Ry, Rz));
}
/* A 3e-7 rad generic rotation keeps snapped points (poles, antimeridian, face
   edges) from landing exactly on a map cut, where clipping would be ambiguous. */
export const JITTER = rotAxis([0.5377, 0.2713, 0.7981], 3e-7);

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
