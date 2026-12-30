/* Import of GeoJSON and SVG. Both become flat shapes first, then placeShapes() puts
 * them on the sphere. */
import { PI, RAD, angle, clamp, cross, dot, lerpN, matTVec, norm, orient } from '../core/vector.js';
import { orientRing, ringContains, signedArea } from '../core/arcs.js';
import { makeProj } from '../core/projections.js';
import { area2, in2, inner2 } from '../core/rings2d.js';
import { sel, state, vsel } from './state.js';
import { toast, uid } from './dom.js';
import { actLayer, addPoint, getPoint, isPath, layer, objOf } from './document.js';
import { antipodal, edgesOf } from './picking.js';
import { anyAnti } from './editing.js';
import { pasteClip } from './clipboard.js';
import { svgShapes } from './import-svg.js';
import { importDialog } from './import-dialog.js';

export const isSVG = (f) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
export async function importText(t, name, pasted) {
  t = (t || '').trim();
  if (!t) return toast('The clipboard has no shapes. Copy SVG code, GeoJSON or objects from this tool.');
  try {
    if (t[0] === '{') {
      const j = JSON.parse(t);
      if (j.format === 'spheredraft-clip') return pasteClip(j);
      if (j.format === 'spheredraft') return toast('That is a whole map file. Use Open instead.');
      return importDialog(geoShapes(j), name);
    }
    const i = t.search(/<svg[\s>]/i);
    if (i < 0) throw Error('none');
    const S = await svgShapes(t.slice(i));
    S.pasted = pasted;
    importDialog(S, name);
  } catch (e) {
    console.warn(e);
    toast(e.message === 'empty' ? 'No shapes were found in it.' : 'No usable SVG or GeoJSON was found.');
  }
}
function geoShapes(j) {
  const shapes = [];
  const pt = (c) => [+c[0], -c[1]];
  const ring = (r) => {
    const p = r.map(pt);
    if (p.length > 1 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop();
    return { pts: p, closed: true };
  };
  const geom = (g, name) => {
    if (!g) return;
    const add = (subs) => shapes.push({ subs, rule: 'evenodd', style: {}, name });
    const C = g.coordinates;
    if (g.type === 'Polygon') add(C.map(ring));
    else if (g.type === 'MultiPolygon') C.forEach((p) => add(p.map(ring)));
    else if (g.type === 'LineString') add([{ pts: C.map(pt), closed: false }]);
    else if (g.type === 'MultiLineString') C.forEach((l) => add([{ pts: l.map(pt), closed: false }]));
    else if (g.type === 'Point') shapes.push({ poi: true, x: +C[0], y: -C[1], text: name, style: {} });
    else if (g.type === 'MultiPoint')
      C.forEach((c) => shapes.push({ poi: true, x: +c[0], y: -c[1], text: name, style: {} }));
    else if (g.type === 'GeometryCollection') g.geometries.forEach((x) => geom(x, name));
  };
  const feat = (f) => {
    if (f.type === 'FeatureCollection') return f.features.forEach(feat);
    if (f.type === 'Feature') {
      const p = f.properties || {};
      return geom(f.geometry, String(p.name || p.NAME || p.Name || p.label || ''));
    }
    geom(f, '');
  };
  feat(j);
  if (!shapes.length) throw Error('empty');
  return { shapes, page: [-180, -90, 360, 180], art: null, groups: [], geo: true };
}
/* o: {mode:'map'|'art', cfg, box:'page'|'art', deg, target:'new'|'groups'|'active', join} */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export function placeShapes(S, o, name) {
  const box = o.mode === 'art' || o.box === 'art' ? S.art || S.page : S.page;
  const [bx, by, bw, bh] = box;
  const map = o.mode === 'map';
  let inv;
  let wk;
  const stat = { objs: 0, skipped: 0, holes: 0 };
  if (map) {
    const P = makeProj(o.cfg);
    const [x0, y0, x1, y1] = P.bounds;
    const e = (x1 - x0) * 4e-4;
    const J = [[0, 0]];
    for (const m of [1, 3])
      for (let i = 0; i < 8; i++) J.push([Math.cos((i * PI) / 4) * e * m, Math.sin((i * PI) / 4) * e * m]);
    inv = (x, y) => {
      const X = x0 + ((x - bx) / (bw || 1)) * (x1 - x0);
      const Y = y1 - ((y - by) / (bh || 1)) * (y1 - y0);
      for (const [a, b] of J) {
        const l = P.inv(clamp(X + a, x0, x1), clamp(Y + b, y0, y1));
        if (l && Math.abs(clamp(X, x0, x1) - X) < e * 3 && Math.abs(clamp(Y, y0, y1) - Y) < e * 3)
          return norm(matTVec(P.R0, l));
      }
      return null;
    };
    wk = 1200 / bw;
  } else {
    const k = (o.deg * RAD) / Math.max(bw, bh, 1e-9);
    const R = orient(state.view.lon, state.view.lat, 0);
    const mx = bx + bw / 2;
    const my = by + bh / 2;
    inv = (x, y) => {
      const a = (x - mx) * k;
      const b = (my - y) * k;
      const r = Math.hypot(a, b);
      if (r > 3.1) return null;
      if (r < 1e-12) return matTVec(R, [1, 0, 0]);
      const s = Math.sin(r) / r;
      return norm(matTVec(R, [Math.cos(r), a * s, b * s]));
    };
    wk = (k * state.globeView.T.s) / state.view.zoom;
  }
  const cache = new Map();
  const pid = (v) => {
    if (!o.join) return addPoint(v);
    const k = v.map((c) => Math.round(c * 1e5)).join();
    if (!cache.has(k)) cache.set(k, addPoint(v));
    return cache.get(k);
  };
  /* Whether an imported polygon covers the larger side of the sphere. Its flat inside lies to the
     left or the right of its outline; the projection keeps or mirrors that, which a small step
     shows. Testing a point just inside the outline is not enough: on the sphere a long edge bows
     away from the straight flat one, and the point can end up outside. */
  const coversLarger = (flat, g) => {
    const xs = flat.map((q) => q[0]);
    const ys = flat.map((q) => q[1]);
    const d = 1e-4 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1e-9);
    for (const [x, y] of [inner2(flat), [bx + bw / 2, by + bh / 2]]) {
      const v = inv(x, y);
      const a = inv(x + d, y);
      const b = inv(x, y + d);
      if (!v || !a || !b) continue;
      const h = dot(v, cross(sub(a, v), sub(b, v)));
      if (Math.abs(h) < 1e-24) continue;
      const left = area2(flat) > 0 === h > 0;
      const s = signedArea(g);
      return left ? s < 0 : s > 0;
    }
    const v = inv(...inner2(flat));
    return !!v && !ringContains(orientRing(g, false), v);
  };
  const toSphere = (pts, closed) => {
    const out = [];
    const n = pts.length;
    let pv = null;
    let pp = null;
    const push = (v) => {
      if (!out.length || angle(out[out.length - 1], v) > 2e-6) out.push(v);
    };
    const seg = (p, v, q, w, d) => {
      if (d > 7) return;
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const u = inv(m[0], m[1]);
      if (!u) return;
      const g = dot(v, w) < -0.9999 ? 9 : angle(u, lerpN(v, w, 0.5));
      if (g < 1.5e-3) return;
      seg(p, v, m, u, d + 1);
      push(u);
      seg(m, u, q, w, d + 1);
    };
    for (let i = 0; i < (closed ? n + 1 : n); i++) {
      const p = pts[i % n];
      const v = inv(p[0], p[1]);
      if (!v) {
        stat.skipped++;
        pv = null;
        continue;
      }
      if (pv) seg(pp, pv, p, v, 0);
      push(v);
      pv = v;
      pp = p;
    }
    if (closed) {
      const same = (a, b) => angle(a, b) < 2e-6;
      while (out.length > 1 && same(out[0], out[out.length - 1])) out.pop();
      for (let ch = true; ch && out.length > 2;) {
        ch = false;
        for (let i = 0; i < out.length && out.length > 2; i++) {
          const n = out.length;
          if (same(out[(i + n - 1) % n], out[(i + 1) % n])) {
            const j = (i + 1) % n;
            if (j > i) out.splice(i, 2);
            else {
              out.splice(i, 1);
              out.splice(0, 1);
            }
            ch = true;
            i--;
          }
        }
      }
    }
    return out;
  };
  /* Styles belong to layers, so each group gets one layer per style it uses.
     Shapes imported into the active layer take its style instead. */
  const layers = new Map();
  const added = [];
  const put = (g, ob, hole) => {
    const style = {};
    for (const k in ob.style) if (ob.style[k] !== undefined) style[k] = ob.style[k];
    delete ob.style;
    ob.id = uid('o');
    added.push(ob.id);
    stat.objs++;
    if (o.target === 'active') return actLayer().objects.push(ob);
    const byGroup = o.target === 'groups' && g != null;
    const key = (byGroup ? 'g' + g : 'x') + JSON.stringify(style, Object.keys(style).sort());
    if (!layers.has(key)) {
      const base = (byGroup ? S.groups[g] : S.groups.length === 1 ? S.groups[0] : name) || 'Imported';
      layers.set(key, { base: hole ? base + ' holes' : base, l: layer('', style) });
    }
    layers.get(key).l.objects.push(ob);
  };
  for (const s of S.shapes) {
    if (!s.subs) {
      const v = inv(s.x, s.y);
      if (!v) {
        stat.skipped++;
        continue;
      }
      put(s.group, {
        type: 'poi',
        name: s.text || '',
        pts: [pid(v)],
        style: {
          ...s.style,
          ...(s.poi ? {} : { showMarker: false }),
          ...(s.fs ? { fontSize: clamp(+(s.fs * wk).toFixed(1), 4, 200) } : {}),
        },
      });
      continue;
    }
    const w = s.sw != null ? { width: clamp(+(s.sw * wk).toFixed(2), 0.1, 60) } : {};
    const fill = s.style.fill !== false;
    const rings = s.subs.map((q) => ({
      q,
      a: area2(q.pts),
      poly: q.pts.length > 2 && (q.closed || (fill && s.style.stroke === false)),
    }));
    for (const r of rings) {
      r.hole = false;
      if (!r.poly || !fill || rings.length < 2) continue;
      const [x, y] = inner2(r.q.pts);
      let nIn = 0;
      let wd = Math.sign(r.a);
      for (const t of rings)
        if (t !== r && t.poly && Math.abs(t.a) > Math.abs(r.a) && in2(t.q.pts, x, y)) {
          nIn++;
          wd += Math.sign(t.a);
        }
      r.hole = nIn > 0 && (s.rule === 'evenodd' ? nIn % 2 === 1 : wd === 0);
    }
    rings.sort((a, b) => (a.poly && b.poly ? Math.abs(b.a) - Math.abs(a.a) : 0));
    for (const r of rings) {
      const V = toSphere(r.q.pts, r.poly);
      let ids = V.map(pid);
      ids = ids.filter((p, i) => i === 0 || p !== ids[i - 1]);
      if (r.poly && ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
      if (ids.length < (r.poly ? 3 : 2)) {
        stat.skipped++;
        continue;
      }
      const ob = {
        type: r.poly ? 'polygon' : 'line',
        name: s.name || '',
        pts: ids,
        style: { ...s.style, ...w },
      };
      if (!r.poly) delete ob.style.fill;
      if (r.hole) {
        stat.holes++;
        ob.style.fill = true;
        ob.style.fillColor = state.doc.background;
        ob.style.fillOpacity = 1;
        ob.name = ob.name ? ob.name + ' (hole)' : 'Hole';
      }
      if (r.poly && coversLarger(r.q.pts, ids.map(getPoint))) ob.invert = true;
      put(s.group, ob, r.hole);
    }
  }
  const uses = {};
  for (const { base } of layers.values()) uses[base] = (uses[base] || 0) + 1;
  const nth = {};
  for (const { base, l } of layers.values()) {
    l.name = uses[base] > 1 ? `${base} ${(nth[base] = (nth[base] || 0) + 1)}` : base;
    state.doc.layers.push(l);
    state.activeLayerId = l.id;
  }
  if (anyAnti()) {
    for (const l of state.doc.layers)
      l.objects = l.objects.filter(
        (q) => !isPath(q) || !edgesOf(q).some(([a, b]) => antipodal(getPoint(a), getPoint(b))),
      );
  }
  sel.clear();
  vsel.clear();
  for (const i of added) if (objOf(i)) sel.add(i);
  return stat;
}
