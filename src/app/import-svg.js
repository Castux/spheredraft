/* Reads an SVG into flat shapes, using a sandboxed frame. */
import { DEG } from '../core/vector.js';
import { PROJ } from '../core/projections.js';
import { pathSubs } from '../core/svg-path.js';
import { el } from './dom.js';

/* The SVG is laid out in a sandboxed frame: scripts and network are off, but the
   browser still resolves its stylesheets, transforms and text boxes for us. */
export async function svgShapes(text) {
  const fr = el('iframe', {
    sandbox: 'allow-same-origin',
    style: 'position:fixed;left:-20000px;top:0;width:4000px;height:4000px;border:0;visibility:hidden',
  });
  const src = new DOMParser().parseFromString(text, 'image/svg+xml');
  let root = src.documentElement;
  if (src.querySelector('parsererror') || root.localName !== 'svg') {
    root = new DOMParser().parseFromString(text, 'text/html').querySelector('svg');
    if (!root) throw Error('none');
  }
  fr.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{margin:0}svg:first-child{position:absolute;left:0;top:0;overflow:visible}</style><body></body>`;
  await new Promise((r) => {
    fr.onload = r;
    document.body.append(fr);
  });
  try {
    const D = fr.contentDocument;
    const R = D.importNode(root, true);
    D.body.append(R);
    const vb = (R.getAttribute('viewBox') || '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      const f = 2000 / Math.max(vb[2], vb[3]);
      R.setAttribute('width', vb[2] * f);
      R.setAttribute('height', vb[3] * f);
      R.style.width = vb[2] * f + 'px';
      R.style.height = vb[3] * f + 'px';
    }
    let uses = 0;
    for (let pass = 0; pass < 4; pass++)
      for (const u of [...R.querySelectorAll('use')]) {
        if (++uses > 5000) break;
        const ref = u.getAttribute('href') || u.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
        const t = ref[0] === '#' && D.getElementById(ref.slice(1));
        if (!t || t.contains(u)) {
          u.remove();
          continue;
        }
        const g = D.createElementNS('http://www.w3.org/2000/svg', 'g');
        for (const a of u.attributes)
          if (!/href$|^(x|y|width|height|id)$/.test(a.name)) g.setAttribute(a.name, a.value);
        g.setAttribute(
          'transform',
          `${u.getAttribute('transform') || ''} translate(${parseFloat(u.getAttribute('x')) || 0} ${parseFloat(u.getAttribute('y')) || 0})`,
        );
        if (t.localName === 'symbol') for (const c of t.children) g.append(c.cloneNode(true));
        else {
          const c = t.cloneNode(true);
          c.removeAttribute('id');
          g.append(c);
        }
        u.replaceWith(g);
      }
    const W = D.defaultView;
    const bb = R.getBoundingClientRect();
    const page = [bb.left, bb.top, bb.width, bb.height];
    const tol = Math.max(page[2], page[3], 1) / 6000;
    const shapes = [];
    const own = R.hasAttribute('data-spheredraft');
    const skip = new Set([
      'defs',
      'clipPath',
      'mask',
      'symbol',
      'pattern',
      'marker',
      'title',
      'desc',
      'metadata',
      'style',
      'script',
      'linearGradient',
      'radialGradient',
      'filter',
      'foreignObject',
      'image',
    ]);
    const sys = own
      ? new Set(['background', 'outline', 'outline-box', 'folds', 'grid', 'graticule', 'equator'])
      : new Set();
    const GEO = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
    const nm = (e) => {
      const t = [...e.children].find((c) => c.localName === 'title');
      return (
        (t && t.textContent.trim()) || e.getAttribute('inkscape:label') || e.getAttribute('data-name') || ''
      );
    };
    const kids = (e) => [...e.children].filter((c) => !skip.has(c.localName) && !sys.has(c.id));
    const hasG = (e) => GEO.has(e.localName) || e.localName === 'text' || kids(e).some(hasG);
    let top = R;
    for (;;) {
      const k = kids(top).filter(hasG);
      if (k.length === 1 && ['g', 'svg'].includes(k[0].localName)) top = k[0];
      else break;
    }
    if (own) {
      const l = R.querySelector('[data-layer]');
      if (l) top = l.parentNode;
    }
    const G = kids(top).filter((e) => e.localName === 'g' && hasG(e));
    const groups = G.map((g, i) => nm(g) || g.id || 'Group ' + (i + 1));
    const rgb = (c) => {
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m) return { c: '#9aa5a8', a: 1 };
      const v = m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(parseFloat);
      return {
        c:
          '#' +
          v
            .slice(0, 3)
            .map((x) => Math.round(x).toString(16).padStart(2, '0'))
            .join(''),
        a: v.length > 3 ? v[3] : 1,
      };
    };
    const walk = (e, op, grp, name) => {
      if (skip.has(e.localName) || sys.has(e.id)) return;
      const cs = W.getComputedStyle(e);
      if (cs.display === 'none') return;
      op *= parseFloat(cs.opacity);
      const gi = G.indexOf(e);
      if (gi >= 0) {
        grp = gi;
        name = '';
      } else name = nm(e) || name;
      const M = GEO.has(e.localName) || e.localName === 'text' ? e.getScreenCTM() : null;
      if (M && cs.visibility !== 'hidden') {
        const k = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c));
        const T = (x, y) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f];
        if (e.localName === 'text') {
          const t = e.textContent.replace(/\s+/g, ' ').trim();
          const b = t && e.getBBox();
          if (t && cs.fill !== 'none') {
            const p = T(b.x + b.width / 2, b.y + b.height / 2);
            const ff = cs.fontFamily.toLowerCase();
            const hs = cs.stroke !== 'none' ? rgb(cs.stroke).c : null;
            shapes.push({
              text: t,
              x: p[0],
              y: p[1],
              fs: parseFloat(cs.fontSize) * k,
              group: grp,
              style: {
                fontColor: rgb(cs.fill).c,
                bold: +cs.fontWeight >= 600,
                italic: cs.fontStyle !== 'normal',
                font: /mono|courier|consol/.test(ff)
                  ? 'mono'
                  : /sans|arial|helvet|system/.test(ff)
                    ? 'sans'
                    : /serif|georgia|times|garamond/.test(ff)
                      ? 'serif'
                      : 'sans',
                angle: Math.round(Math.atan2(M.b, M.a) * DEG),
                halo: !!hs,
                ...(hs ? { haloColor: hs } : {}),
              },
            });
          }
        } else {
          const fill = cs.fill !== 'none';
          const stroke = cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0;
          const fo = fill ? rgb(cs.fill) : null;
          const st = stroke ? rgb(cs.stroke) : null;
          const subs = fill || stroke ? pathSubs(shapeD(e), T, tol) : [];
          if (subs.length)
            shapes.push({
              subs,
              rule: cs.fillRule,
              name,
              group: grp,
              sw: parseFloat(cs.strokeWidth) * k,
              style: {
                stroke,
                fill,
                ...(stroke
                  ? {
                      color: st.c,
                      opacity: +(op * st.a * parseFloat(cs.strokeOpacity)).toFixed(3),
                      dash:
                        cs.strokeDasharray === 'none'
                          ? 'solid'
                          : cs.strokeLinecap === 'round' && parseFloat(cs.strokeDasharray) < 0.1
                            ? 'dot'
                            : 'dash',
                      cap: ['round', 'square'].includes(cs.strokeLinecap) ? cs.strokeLinecap : 'butt',
                      join: ['round', 'bevel'].includes(cs.strokeLinejoin) ? cs.strokeLinejoin : 'miter',
                    }
                  : {}),
                ...(fill
                  ? { fillColor: fo.c, fillOpacity: +(op * fo.a * parseFloat(cs.fillOpacity)).toFixed(3) }
                  : {}),
              },
            });
        }
      } else for (const c of e.children) walk(c, op, grp, name);
    };
    walk(R, 1, null, '');
    if (own) {
      for (let i = shapes.length - 1; i > 0; i--) {
        const f = shapes[i - 1];
        const k = shapes[i]; // our export writes fill and outline as two paths
        if (
          f.subs &&
          k.subs &&
          f.name === k.name &&
          f.group === k.group &&
          f.style.fill &&
          !f.style.stroke &&
          !k.style.fill &&
          f.subs.length === k.subs.length &&
          f.subs.every((q, j) => {
            const r = k.subs[j];
            const n = q.pts.length;
            if (!r.closed || r.pts.length !== n) return false;
            const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
            const o = r.pts.findIndex((p) => near(p, q.pts[0]));
            return o >= 0 && [1, n - 1].some((d) => q.pts.every((p, m) => near(p, r.pts[(o + d * m) % n])));
          })
        ) {
          f.style = { ...k.style, ...f.style, stroke: true };
          f.sw = k.sw;
          shapes.splice(i, 1);
        }
      }
    }
    if (!shapes.length) throw Error('empty');
    let a = [1e9, 1e9, -1e9, -1e9];
    const ex = (p) => {
      a = [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])];
    };
    for (const s of shapes) s.subs ? s.subs.forEach((q) => q.pts.forEach(ex)) : ex([s.x, s.y]);
    const out = { shapes, page, art: [a[0], a[1], a[2] - a[0], a[3] - a[1]], groups };
    if (own)
      try {
        const c = JSON.parse(R.getAttribute('data-spheredraft'));
        if (PROJ[c.id]) {
          out.cfg = {
            id: c.id,
            lon: +c.lon || 0,
            lat: +c.lat || 0,
            spin: +c.spin || 0,
            pole: c.pole === 'face' ? 'face' : 'vertex',
            radius: +c.radius || 90,
            double: c.double === true,
          };
          const o = R.querySelector('#outline-box');
          if (o) {
            const b = o.getBoundingClientRect();
            out.page = [b.left, b.top, b.width, b.height];
          }
        }
      } catch (e) {}
    return out;
  } finally {
    fr.remove();
  }
}
function shapeD(e) {
  const v = (k) => e[k].baseVal.value;
  switch (e.localName) {
    case 'path':
      return e.getAttribute('d') || '';
    case 'line':
      return `M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`;
    case 'polyline':
    case 'polygon': {
      const p = [...e.points].map((q) => q.x + ' ' + q.y);
      return p.length ? 'M' + p.join('L') + (e.localName === 'polygon' ? 'Z' : '') : '';
    }
    case 'rect': {
      const x = v('x');
      const y = v('y');
      const w = v('width');
      const h = v('height');
      if (!w || !h) return '';
      let rx = v('rx');
      let ry = v('ry');
      if (!e.hasAttribute('rx')) rx = ry;
      if (!e.hasAttribute('ry')) ry = rx;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      return rx > 0 && ry > 0
        ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
        : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    }
    default: {
      const cx = v('cx');
      const cy = v('cy');
      const rx = e.localName === 'circle' ? v('r') : v('rx');
      const ry = e.localName === 'circle' ? rx : v('ry');
      return rx > 0 && ry > 0
        ? `M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`
        : '';
    }
  }
}
