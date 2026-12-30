import { cross, norm } from '../../src/core/vector.js';
import { PROJ } from '../../src/core/projections.js';

/* Seeded, so a failure can be reproduced */
export function random(seed = 7) {
  let s = seed;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return { next, vector: () => norm([next() - 0.5, next() - 0.5, next() - 0.5]) };
}

/* Every projection, in every variant the interface offers, upright and tilted */
export function allConfigs() {
  const out = [];
  for (const [id, def] of Object.entries(PROJ)) {
    const variants =
      def.t === 'poly'
        ? [{ pole: 'vertex' }, { pole: 'face' }]
        : def.t === 'azi'
          ? [{ radius: def.r }, { double: true }]
          : [{}];
    for (const v of variants)
      for (const [lon, lat, spin] of [
        [0, 0, 0],
        [37, -52, 20],
        [0, 90, 0],
      ])
        out.push({ id, lon, lat, spin, ...v });
  }
  out.push({ id: 'stereo', radius: 140 }, { id: 'aeqd', radius: 60 });
  return out;
}

/* A random star-shaped ring around c, up to r radians in size */
export function star(rnd, c, r, n) {
  const e = norm(cross(c, [0.3, 0.5, 0.81]));
  const f = cross(c, e);
  return Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    const q = r * (0.55 + 0.45 * rnd.next());
    return norm(
      [0, 1, 2].map((k) => c[k] * Math.cos(q) + (e[k] * Math.cos(t) + f[k] * Math.sin(t)) * Math.sin(q)),
    );
  });
}

export const planarWinding = (loops, x, y) => {
  let w = 0;
  for (const l of loops)
    for (let i = 0; i < l.length; i++) {
      const a = l[i];
      const b = l[(i + 1) % l.length];
      if (a[1] > y === b[1] > y) continue;
      if (a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) > x) w += b[1] > a[1] ? 1 : -1;
    }
  return w;
};
