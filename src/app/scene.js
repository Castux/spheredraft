/* Turns the document into a display list for one projection, and paints it to a canvas. */
import { PI, matVec } from '../core/vector.js';
import { orientRing } from '../core/arcs.js';
import { fillPath, strokePath } from '../core/clip.js';
import { in2 } from '../core/rings2d.js';
import { state } from './state.js';
import { el } from './dom.js';
import { circleOf, getPoint, isCircle, isPath, isPoly } from './document.js';
import { equatorGeo, gratGeo, gridGeo } from './caches.js';

export const FONTS = {
  sans: 'system-ui, "Segoe UI", Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Consolas, monospace',
};
const geoCache = new WeakMap();
function projGrid(P, G, tol) {
  let m = geoCache.get(P);
  if (!m) geoCache.set(P, (m = {}));
  const k = G.key;
  if (!m[k]) {
    const L = [];
    for (const l of G.lines)
      for (const s of strokePath(
        P,
        l.map((v) => matVec(P.R, v)),
        false,
        tol,
      ))
        L.push(s);
    m[k] = L;
  }
  return m[k];
}
export function gridItems(P, tol, globe) {
  const o = state.doc.output;
  const out = [];
  const add = (G, color, width, opacity, id) => {
    if (!G) return;
    if (globe && state.globeMoving && G.lines.length > 15000) return;
    let lines;
    if (globe && G.short && G.lines.length > 800) {
      lines = [];
      for (const [a, b] of G.lines) {
        const u = matVec(P.R, a);
        const v = matVec(P.R, b);
        if (u[0] > 0 && v[0] > 0)
          lines.push({
            pts: [
              [u[1], u[2]],
              [v[1], v[2]],
            ],
            closed: false,
          });
      }
    } else lines = projGrid(P, G, tol);
    out.push({
      t: 'path',
      lines,
      stroke: { color, width, opacity, dash: 'solid', cap: 'butt', join: 'round' },
      id,
    });
  };
  add(gratGeo(), o.gratColor, o.gratWidth, o.gratOpacity, 'graticule');
  add(equatorGeo(), o.gratColor, o.gratWidth * 2, o.gratOpacity, 'equator');
  add(gridGeo(), o.gridColor, o.gridWidth, o.gridOpacity, 'grid');
  return out;
}
export function ringOf(o) {
  return orientRing(o.pts.map(getPoint), o.invert);
}
export function layerItems(P, tol) {
  const groups = [];
  for (const l of state.doc.layers) {
    if (!l.visible) continue;
    const items = [];
    const s = l.style;
    for (const o of l.objects) {
      if (isPath(o) || isCircle(o)) {
        const it = { t: 'path', id: o.id, name: o.name };
        const ring = isCircle(o) ? circleOf(o) : null;
        if ((isPoly(o) || ring) && s.fill) {
          const r = ring || ringOf(o);
          it.fill = { color: s.fillColor, opacity: s.fillOpacity, pattern: s.pattern };
          it.loops = fillPath(
            P,
            r.map((v) => matVec(P.R, v)),
            tol,
          );
        }
        if (s.stroke && s.width > 0) {
          it.stroke = s;
          it.lines = strokePath(
            P,
            (ring || o.pts.map(getPoint)).map((v) => matVec(P.R, v)),
            isPoly(o) || !!ring,
            tol,
          );
        }
        items.push(it);
      } else {
        const v = matVec(P.R, getPoint(o.pts[0]));
        if (!P.visible(v)) continue;
        const p = P.fwd(v);
        if (s.showMarker) items.push({ t: 'mark', p, s });
        // beside the point when it shows, centered on it otherwise
        if (o.name && s.showName) items.push({ t: 'text', p, s, text: o.name, beside: s.showMarker });
      }
    }
    groups.push({ name: l.name, opacity: l.opacity, items });
  }
  return groups;
}
/* Labels */
let measurer;
export const fontOf = (s, u) =>
  `${s.italic ? 'italic ' : ''}${s.bold ? '700 ' : '400 '}${s.fontSize * u}px ${FONTS[s.font]}`;
function textWidth(text, s, u) {
  measurer ||= document.createElement('canvas').getContext('2d');
  measurer.font = fontOf(s, u);
  if ('letterSpacing' in measurer) measurer.letterSpacing = s.spacing * u + 'px';
  return measurer.measureText(text).width;
}
/* Where a label goes, in pixels: { x, y, align }. Beside its marker when the marker shows, centered on
   the point otherwise. With P given, a label that would cross the map's edge moves to the nearest place
   where it fits: the other side of the marker, above, below, or shifted inwards. */
export function labelAt(it, T, u, P) {
  const s = it.s;
  const x = T.cx + it.p[0] * T.s;
  const y = T.cy - it.p[1] * T.s;
  const gap = it.beside ? (s.markerSize / 2 + 5) * u : 0;
  if (!P) return { x: x + gap, y, align: it.beside ? 'left' : 'center' };
  const w = textWidth(it.text, s, u);
  const pad = s.halo ? 1.5 * u : 0;
  const h = s.fontSize * u * 1.15 + 2 * pad;
  const inPlane = (px, py) => [(px - T.cx) / T.s, (T.cy - py) / T.s];
  const fits = (left) => {
    const x0 = left - pad;
    const x1 = left + w + pad;
    const S = [];
    for (const fx of [0, 0.5, 1])
      for (const fy of [-0.5, 0, 0.5]) S.push(inPlane(x0 + (x1 - x0) * fx, y0 + h * fy));
    return P.outline.some((r) => S.every((q) => in2(r, q[0], q[1])));
  };
  let y0 = y;
  const first = it.beside
    ? [
        [x + gap, y],
        [x - gap - w, y],
        [x - w / 2, y - gap - h / 2],
        [x - w / 2, y + gap + h / 2],
      ]
    : [[x - w / 2, y]];
  const tries = [...first];
  // then shifts inwards, nearest first
  const step = h / 2;
  for (let k = 1; k <= 12; k++)
    for (let a = 0; a < 8; a++) {
      const t = (a * Math.PI) / 4;
      tries.push([first[0][0] + Math.cos(t) * k * step * 2, first[0][1] + Math.sin(t) * k * step]);
    }
  for (const [lx, ly] of tries) {
    y0 = ly;
    if (fits(lx)) return { x: lx, y: ly, align: 'left' };
  }
  return { x: x + gap, y, align: it.beside ? 'left' : 'center' };
}
export const isLabel = (it) => it.t === 'text' || it.t === 'mark';
export const DASH = { solid: [], dash: [5, 3.5], dot: [0.01, 2.5], dashdot: [6, 3, 0.01, 3] };
export const dashOf = (s, u) => DASH[s.dash].map((x) => x * Math.max(1, s.width) * u);
export const MARK = {
  circle: null,
  square: [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ],
  diamond: [
    [0, -1.3],
    [1.3, 0],
    [0, 1.3],
    [-1.3, 0],
  ],
  triangle: [
    [0, -1.25],
    [1.15, 0.85],
    [-1.15, 0.85],
  ],
  star: Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 0.6 : 1.45;
    const a = (i / 5 - 0.5) * PI;
    return [r * Math.cos(a), r * Math.sin(a)];
  }),
};
const pats = {};
function pattern(ctx, f, u) {
  if (f.pattern === 'solid') return f.color;
  const n = Math.max(4, Math.round(8 * u));
  const k = f.pattern + f.color + n;
  if (!pats[k]) {
    const c = el('canvas', { width: n, height: n });
    const x = c.getContext('2d');
    x.strokeStyle = x.fillStyle = f.color;
    x.lineWidth = n / 7;
    x.beginPath();
    if (f.pattern === 'dots') {
      x.arc(n / 2, n / 2, n / 6, 0, 7);
      x.fill();
    } else {
      for (const d of [-n, 0, n]) {
        x.moveTo(d - 1, n + 1);
        x.lineTo(d + n + 1, -1);
        if (f.pattern === 'cross') {
          x.moveTo(d - 1, -1);
          x.lineTo(d + n + 1, n + 1);
        }
      }
      x.stroke();
    }
    pats[k] = ctx.createPattern(c, 'repeat');
  }
  return pats[k];
}
export function tracePath(ctx, list, T, closed) {
  ctx.beginPath();
  for (const l of list) {
    const p = l.pts || l;
    for (let i = 0; i < p.length; i++) {
      const x = T.cx + p[i][0] * T.s;
      const y = T.cy - p[i][1] * T.s;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    if (closed || l.closed) ctx.closePath();
  }
}
/* inside: the projection, to keep labels inside its outline, or null */
function paint(ctx, it, T, u, al, inside) {
  if (it.t === 'path') {
    if (it.fill && it.loops.length) {
      tracePath(ctx, it.loops, T, true);
      ctx.globalAlpha = al * it.fill.opacity;
      ctx.fillStyle = pattern(ctx, it.fill, u);
      ctx.fill('nonzero');
    }
    if (it.stroke && it.lines.length) {
      const s = it.stroke;
      tracePath(ctx, it.lines, T);
      ctx.globalAlpha = al * s.opacity;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * u;
      ctx.lineCap = s.dash === 'dot' || s.dash === 'dashdot' ? 'round' : s.cap;
      ctx.lineJoin = s.join;
      ctx.miterLimit = 4;
      ctx.setLineDash(dashOf(s, u));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else {
    const s = it.s;
    const x = T.cx + it.p[0] * T.s;
    const y = T.cy - it.p[1] * T.s;
    ctx.globalAlpha = al;
    if (it.t === 'mark') {
      const r = (s.markerSize / 2) * u;
      ctx.beginPath();
      if (MARK[s.marker]) {
        MARK[s.marker].forEach((q, i) =>
          i ? ctx.lineTo(x + q[0] * r, y + q[1] * r) : ctx.moveTo(x + q[0] * r, y + q[1] * r),
        );
        ctx.closePath();
      } else ctx.arc(x, y, r, 0, 7);
      ctx.lineJoin = 'round';
      if (s.halo) {
        ctx.strokeStyle = s.haloColor;
        ctx.lineWidth = 2.4 * u;
        ctx.stroke();
      }
      ctx.fillStyle = s.markerColor;
      ctx.fill();
    } else {
      const at = labelAt(it, T, u, inside);
      ctx.save();
      ctx.font = fontOf(s, u);
      if ('letterSpacing' in ctx) ctx.letterSpacing = s.spacing * u + 'px';
      ctx.textBaseline = 'middle';
      ctx.textAlign = at.align;
      ctx.lineJoin = 'round';
      if (s.halo) {
        ctx.strokeStyle = s.haloColor;
        ctx.lineWidth = 3 * u;
        ctx.strokeText(it.text, at.x, at.y);
      }
      ctx.fillStyle = s.fontColor;
      ctx.fillText(it.text, at.x, at.y);
      ctx.restore();
    }
  }
}
export function paintMap(ctx, P, T, u, tol, raster, globe) {
  const o = state.doc.output;
  const inc = globe ? { sea: true, image: true, drawing: true } : o;
  ctx.save();
  tracePath(ctx, P.outline, T, true);
  if (inc.sea) {
    ctx.fillStyle = state.doc.background;
    ctx.globalAlpha = 1;
    ctx.fill('nonzero');
  }
  ctx.clip('nonzero');
  // Shapes are cut at the map's edge. Labels and markers are not, on the globe or when they may cross
  // the edge; otherwise they move inside. Clipping is switched per item so layers keep their order.
  const free = globe || !o.labelsInside;
  let clipped = true;
  const clip = (on) => {
    if (on === clipped) return;
    if (on) {
      ctx.save();
      tracePath(ctx, P.outline, T, true);
      ctx.clip('nonzero');
    } else ctx.restore();
    clipped = on;
  };
  if (raster) raster(ctx);
  const grid = gridItems(P, tol, globe);
  if (o.gridUnder) for (const g of grid) paint(ctx, g, T, u, 1);
  if (inc.drawing) {
    for (const g of layerItems(P, tol))
      for (const it of g.items) {
        clip(!(free && isLabel(it)));
        paint(ctx, it, T, u, g.opacity, free ? null : P);
      }
    clip(true);
  }
  if (!o.gridUnder) for (const g of grid) paint(ctx, g, T, u, 1);
  ctx.restore();
  ctx.globalAlpha = 1;
  if (!globe) {
    if (o.folds && P.folds.length) {
      tracePath(ctx, P.folds, T);
      ctx.strokeStyle = '#1d2b36';
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 0.8 * u;
      ctx.setLineDash([6 * u, 4 * u]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    if (o.outline) {
      tracePath(ctx, P.outline, T, true);
      ctx.strokeStyle = '#1d2b36';
      ctx.lineWidth = 1.2 * u;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
}
