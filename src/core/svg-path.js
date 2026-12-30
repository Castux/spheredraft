/* SVG path data parser that flattens curves to polylines. */
import { PI, RAD, clamp } from './vector.js';

/* SVG path data -> polylines. T maps local units to page units. */
export function pathSubs(d, T, tol) {
  let i = 0;
  const n = d.length;
  const subs = [];
  let cur = null;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cx = 0;
  let cy = 0;
  let prev = '';
  let cmd = '';
  const ws = () => {
    while (i < n && /[\s,]/.test(d[i])) i++;
  };
  const more = () => {
    ws();
    return i < n && /[-+.\d]/.test(d[i]);
  };
  const re = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
  const num = () => {
    ws();
    re.lastIndex = i;
    const m = re.exec(d);
    if (!m) throw 0;
    i = re.lastIndex;
    return +m[0];
  };
  const flag = () => {
    ws();
    const c = d[i++];
    if (c !== '0' && c !== '1') throw 0;
    return c === '1';
  };
  const start = () => {
    if (!cur) subs.push((cur = { pts: [T(x, y)], closed: false }));
  };
  const put = (a, b) => {
    start();
    cur.pts.push(T(a, b));
  };
  const cubic = (x1, y1, x2, y2, X, Y) => {
    start();
    const a = T(x, y);
    const b = T(x1, y1);
    const c = T(x2, y2);
    const e = T(X, Y);
    const dd = Math.max(
      Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1]),
      Math.hypot(b[0] - 2 * c[0] + e[0], b[1] - 2 * c[1] + e[1]),
    );
    const k = clamp(Math.ceil(Math.sqrt((0.75 * dd) / tol)), 1, 80);
    for (let j = 1; j <= k; j++) {
      const t = j / k;
      const u = 1 - t;
      const p = u * u * u;
      const q = 3 * u * u * t;
      const r = 3 * u * t * t;
      const s = t * t * t;
      cur.pts.push([p * a[0] + q * b[0] + r * c[0] + s * e[0], p * a[1] + q * b[1] + r * c[1] + s * e[1]]);
    }
  };
  const arc = (rx, ry, ph, la, sw, X, Y) => {
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (!rx || !ry) return put(X, Y);
    if (X === x && Y === y) return;
    const c = Math.cos(ph * RAD);
    const s = Math.sin(ph * RAD);
    const dx = (x - X) / 2;
    const dy = (y - Y) / 2;
    const a = c * dx + s * dy;
    const b = -s * dx + c * dy;
    const l = (a * a) / (rx * rx) + (b * b) / (ry * ry);
    if (l > 1) {
      rx *= Math.sqrt(l);
      ry *= Math.sqrt(l);
    }
    const q =
      Math.sqrt(
        Math.max(
          0,
          (rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a) / (rx * rx * b * b + ry * ry * a * a),
        ),
      ) * (la === sw ? -1 : 1);
    const u = (q * rx * b) / ry;
    const v = (-q * ry * a) / rx;
    const mx = c * u - s * v + (x + X) / 2;
    const my = s * u + c * v + (y + Y) / 2;
    const t0 = Math.atan2((b - v) / ry, (a - u) / rx);
    let dt = Math.atan2((-b - v) / ry, (-a - u) / rx) - t0;
    if (sw && dt < 0) dt += 2 * PI;
    if (!sw && dt > 0) dt -= 2 * PI;
    const o = T(0, 0);
    const p1 = T(rx, 0);
    const p2 = T(0, ry);
    const R = Math.max(Math.hypot(p1[0] - o[0], p1[1] - o[1]), Math.hypot(p2[0] - o[0], p2[1] - o[1]));
    const k = clamp(
      Math.ceil(Math.abs(dt) / (2 * Math.acos(Math.max(0.5, 1 - tol / Math.max(R, tol))))),
      2,
      180,
    );
    for (let j = 1; j < k; j++) {
      const t = t0 + (dt * j) / k;
      const e = rx * Math.cos(t);
      const f = ry * Math.sin(t);
      put(mx + c * e - s * f, my + s * e + c * f);
    }
    put(X, Y);
  };
  try {
    for (;;) {
      ws();
      if (i >= n) break;
      if (/[a-zA-Z]/.test(d[i])) cmd = d[i++];
      else if (!cmd || /z/i.test(cmd)) throw 0;
      const r = cmd === cmd.toLowerCase();
      const C = cmd.toUpperCase();
      const ox = r ? x : 0;
      const oy = r ? y : 0;
      if (C === 'Z') {
        if (cur) cur.closed = true;
        cur = null;
        x = sx;
        y = sy;
        prev = 'Z';
        continue;
      }
      if (!more()) throw 0;
      let X = x;
      let Y = y;
      if (C === 'M') {
        X = ox + num();
        Y = oy + num();
        cur = null;
        x = sx = X;
        y = sy = Y;
        cmd = r ? 'l' : 'L';
        prev = 'M';
        continue;
      }
      if (C === 'L') {
        X = ox + num();
        Y = oy + num();
        put(X, Y);
      } else if (C === 'H') {
        X = ox + num();
        put(X, Y);
      } else if (C === 'V') {
        Y = oy + num();
        put(X, Y);
      } else if (C === 'C' || C === 'S') {
        let a;
        let b;
        if (C === 'C') {
          a = ox + num();
          b = oy + num();
        } else if (/[CS]/.test(prev)) {
          a = 2 * x - cx;
          b = 2 * y - cy;
        } else {
          a = x;
          b = y;
        }
        const e = ox + num();
        const f = oy + num();
        X = ox + num();
        Y = oy + num();
        cubic(a, b, e, f, X, Y);
        cx = e;
        cy = f;
      } else if (C === 'Q' || C === 'T') {
        if (C === 'Q') {
          cx = ox + num();
          cy = oy + num();
        } else if (/[QT]/.test(prev)) {
          cx = 2 * x - cx;
          cy = 2 * y - cy;
        } else {
          cx = x;
          cy = y;
        }
        X = ox + num();
        Y = oy + num();
        cubic(
          x + ((cx - x) * 2) / 3,
          y + ((cy - y) * 2) / 3,
          X + ((cx - X) * 2) / 3,
          Y + ((cy - Y) * 2) / 3,
          X,
          Y,
        );
      } else if (C === 'A') {
        const a = num();
        const b = num();
        const p = num();
        const l = flag();
        const s = flag();
        X = ox + num();
        Y = oy + num();
        arc(a, b, p, l, s, X, Y);
      } else throw 0;
      x = X;
      y = Y;
      prev = C;
    }
  } catch (e) {
    if (e !== 0) throw e; /* like browsers: keep what was valid before the error */
  }
  for (const s of subs) {
    const p = s.pts;
    const a = p[0];
    const b = p[p.length - 1];
    if (p.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < tol * 0.05) {
      p.pop();
      s.closed = true;
    }
  }
  return subs.filter((s) => s.pts.length > 1);
}
