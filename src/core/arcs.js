/* Great-circle arcs and closed rings on the sphere. */
import { PI, angle, cross, dot, lerpN, norm } from './vector.js';

export function nearestOnArc(p, a, b) {
  const n = cross(a, b);
  const l = Math.hypot(...n);
  if (l < 1e-13) return a;
  const u = [n[0] / l, n[1] / l, n[2] / l];
  const d = dot(u, p);
  const q = norm([p[0] - u[0] * d, p[1] - u[1] * d, p[2] - u[2] * d]);
  if (dot(cross(a, q), u) >= 0 && dot(cross(q, b), u) >= 0) return q;
  return dot(p, a) > dot(p, b) ? a : b;
}
export function arcsCross(a, b, c, d) {
  const n1 = cross(a, b);
  const n2 = cross(c, d);
  const s1 = -dot(n1, c);
  const s2 = dot(n1, d);
  const s3 = -dot(n2, b);
  const s4 = dot(n2, a);
  return (s1 > 0 && s2 > 0 && s3 > 0 && s4 > 0) || (s1 < 0 && s2 < 0 && s3 < 0 && s4 < 0);
}
export function signedArea(r) {
  // area to the left of the ring, folded into (-2pi, 2pi]
  let o = [0.0012, 0.0017, 0.0009];
  for (const v of r) o = [o[0] + v[0], o[1] + v[1], o[2] + v[2]];
  o = norm(o);
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i];
    const b = r[(i + 1) % r.length];
    s += 2 * Math.atan2(dot(o, cross(a, b)), 1 + dot(o, a) + dot(a, b) + dot(b, o));
  }
  s %= 4 * PI;
  if (s > 2 * PI) s -= 4 * PI;
  if (s <= -2 * PI) s += 4 * PI;
  return s;
}
/* Interior on the left: the smaller side, or the larger one when inverted */
export function orientRing(r, invert) {
  const pos = signedArea(r) >= 0;
  return pos !== !!invert ? r : r.slice().reverse();
}
export function ringRef(r) {
  let best = 0;
  let L = -1;
  for (let i = 0; i < r.length; i++) {
    const l = angle(r[i], r[(i + 1) % r.length]);
    if (l > L) {
      L = l;
      best = i;
    }
  }
  const a = r[best];
  const b = r[(best + 1) % r.length];
  const n = norm(cross(a, b));
  const m = lerpN(a, b, 0.4871);
  const e = Math.min(1e-5, L * 1e-3);
  return norm([m[0] + n[0] * e, m[1] + n[1] * e, m[2] + n[2] * e]);
}
export function ringContains(r, p, ref) {
  // r oriented by orientRing
  ref = ref || ringRef(r);
  let c = 0;
  const run = (u, v) => {
    for (let i = 0; i < r.length; i++) if (arcsCross(u, v, r[i], r[(i + 1) % r.length])) c++;
  };
  if (dot(ref, p) < -0.9) {
    const q = norm(cross(ref, [0.31, -0.52, 0.79]));
    run(ref, q);
    run(q, p);
  } else run(ref, p);
  return c % 2 === 0;
}
/* Length of a path on the unit sphere, along great circles. Multiply by the radius. */
export function pathLength(r, closed) {
  let s = 0;
  for (let i = 1; i < r.length; i++) s += angle(r[i - 1], r[i]);
  if (closed && r.length > 2) s += angle(r[r.length - 1], r[0]);
  return s;
}
/* Area a polygon covers on the unit sphere: its smaller side, or the larger one when inverted.
   Multiply by the radius squared. */
export function ringArea(r, invert) {
  const s = signedArea(orientRing(r, invert));
  return s < 0 ? s + 4 * PI : s;
}

/* Circles: every point at `r` radians from the centre `c`. They are drawn as a ring of
   short great-circle arcs, `n` of them, which no screen can tell from the true circle. */
export const CIRCLE_N = 256;
export function circleRing(c, r, n = CIRCLE_N) {
  const a = Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = norm(cross(c, a));
  const w = cross(c, u);
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * PI * i) / n;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    out.push(norm([0, 1, 2].map((k) => c[k] * cr + sr * (u[k] * ct + w[k] * st))));
  }
  // counterclockwise around the centre, which is then on the left: the inside, even past a hemisphere
  return dot(cross(out[0], out[1]), c) > 0 ? out : out.reverse();
}
/* Point of the circle in the direction of v from the centre, or null when v is the centre or its opposite */
export function onCircle(c, r, v) {
  const t = cross(cross(c, v), c);
  const l = Math.hypot(...t);
  if (l < 1e-12) return null;
  return [0, 1, 2].map((k) => c[k] * Math.cos(r) + (t[k] / l) * Math.sin(r));
}
export const circleLength = (r) => 2 * PI * Math.sin(r);
export const circleArea = (r) => 2 * PI * (1 - Math.cos(r));
