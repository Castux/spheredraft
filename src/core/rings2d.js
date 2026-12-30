/* Helpers for flat rings, used while importing. */

export const area2 = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - a[1] * b[0];
  }
  return s / 2;
};
export const in2 = (p, x, y) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i];
    const b = p[j];
    if (a[1] > y !== b[1] > y && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])) c = !c;
  }
  return c;
};
/* A point just inside a flat ring, next to its longest edge */
export function inner2(p) {
  let k = 0;
  let L = -1;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (l > L) {
      L = l;
      k = i;
    }
  }
  const a = p[k];
  const b = p[(k + 1) % p.length];
  const s = Math.sign(area2(p)) || 1;
  const e = 2e-3;
  return [
    a[0] + (b[0] - a[0]) * 0.47 - (b[1] - a[1]) * e * s,
    a[1] + (b[1] - a[1]) * 0.47 + (b[0] - a[0]) * e * s,
  ];
}
