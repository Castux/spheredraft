/* Helpers for flat rings: importing, and the outlines of maps made of pieces. */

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

const key2 = (p) => Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5);
/* Counterclockwise pieces on the plane -> the loops around them, and the edges two pieces share */
export function joinOutline(polys) {
  const edges = new Map();
  const shared = [];
  for (const q of polys)
    for (let i = 0; i < q.length; i++) {
      const a = q[i];
      const b = q[(i + 1) % q.length];
      const ka = key2(a);
      const kb = key2(b);
      if (ka === kb) continue;
      if (edges.has(kb + '|' + ka)) {
        shared.push([a, b]);
        edges.delete(kb + '|' + ka);
      } else edges.set(ka + '|' + kb, [a, b]);
    }
  const outline = [];
  const st = new Map();
  for (const [k, e] of edges) {
    const s = k.split('|')[0];
    st.has(s) ? st.get(s).push(e) : st.set(s, [e]);
  }
  for (const l of st.values())
    while (l.length) {
      const loop = [];
      let e = l.pop();
      while (e) {
        loop.push(e[0]);
        const n = st.get(key2(e[1]));
        e = n && n.pop();
      }
      outline.push(loop);
    }
  return { outline, shared };
}
