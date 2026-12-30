/* PNG and SVG export. */
import { makeProj } from '../core/projections.js';
import { rasterRows } from '../core/raster.js';
import { state } from './state.js';
import { $, el, toast } from './dom.js';
import { cfgOf } from './caches.js';
import { FONTS, MARK, dashOf, gridItems, isLabel, labelAt, layerItems, paintMap } from './scene.js';

export const slug = () =>
  state.doc.name
    .replace(/[^\p{L}\p{N} _.-]+/gu, '')
    .trim()
    .replace(/\s+/g, '-') || 'world';
export function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function hiRaster(P, W, H, T, note) {
  const o = state.doc.output;
  if (!state.img || !state.img.sampler || !state.doc.image || !state.doc.image.visible || !o.image)
    return null;
  const c = el('canvas', { width: W, height: H });
  const x = c.getContext('2d');
  const rows = Math.max(8, Math.round(300000 / W));
  for (let j = 0; j < H; j += rows) {
    const n = Math.min(rows, H - j);
    const d = x.createImageData(W, n);
    rasterRows(P, state.img.sampler, W, j, j + n, T.s, T.cx, T.cy, d.data);
    x.putImageData(d, 0, j);
    if (note) note(Math.round((100 * (j + n)) / H));
    await new Promise((r) => setTimeout(r));
  }
  return c;
}
let busy = false;
async function exporting(id, label, fn) {
  if (busy) return;
  busy = true;
  const set = (t) => {
    const b = $(id);
    if (b) b.textContent = t;
  };
  try {
    await fn((p) => set(p + '%'));
  } catch (e) {
    console.error(e);
    toast('Export failed. Try a smaller width.');
  }
  busy = false;
  set(label);
}
export function outDims() {
  const P = makeProj(cfgOf(state.doc.output));
  const b = P.bounds;
  const W = state.doc.output.width;
  const pad = Math.ceil(W / 1200);
  const s = (W - 2 * pad) / (b[2] - b[0]);
  const H = Math.max(1, Math.round((b[3] - b[1]) * s + 2 * pad));
  return { P, W, H, T: { s, cx: W / 2, cy: H / 2 }, u: W / 1200, tol: 0.12 / s };
}
export async function pngBlob(note) {
  const { P, W, H, T, u, tol } = outDims();
  const r = await hiRaster(P, W, H, T, note);
  const c = el('canvas', { width: W, height: H });
  const x = c.getContext('2d');
  if (!x) throw Error('canvas');
  if (!state.doc.output.transparent) {
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);
  }
  paintMap(
    x,
    P,
    T,
    u,
    tol,
    r &&
      ((k) => {
        k.globalAlpha = state.doc.image.opacity;
        k.drawImage(r, 0, 0);
        k.globalAlpha = 1;
      }),
    false,
  );
  const b = await new Promise((q) => c.toBlob(q, 'image/png'));
  if (!b) throw Error('blob');
  return b;
}
export const exportPNG = () =>
  exporting('xpng', 'Export PNG', async (n) =>
    download(await pngBlob(n), `${slug()}-${state.doc.output.id}.png`),
  );
export const exportSVG = () =>
  exporting('xsvg', 'Export SVG', async (n) =>
    download(new Blob([await svgText(n)], { type: 'image/svg+xml' }), `${slug()}-${state.doc.output.id}.svg`),
  );
export async function svgText(note) {
  const { P, W, H, T, u, tol } = outDims();
  const o = state.doc.output;
  const E = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const n = (x) => +x.toFixed(2);
  const defs = [];
  const pid = {};
  const D = (list, closed) =>
    list
      .map((l) => {
        const p = l.pts || l;
        return (
          'M' +
          p.map((q) => n(T.cx + q[0] * T.s) + ' ' + n(T.cy - q[1] * T.s)).join('L') +
          (closed || l.closed ? 'Z' : '')
        );
      })
      .join('');
  const pat = (f) => {
    if (f.pattern === 'solid') return E(f.color);
    const k = f.pattern + f.color;
    if (!pid[k]) {
      pid[k] = 'pat' + Object.keys(pid).length;
      const a = 8 * u;
      const c = E(f.color);
      defs.push(
        `<pattern id="${pid[k]}" width="${n(a)}" height="${n(a)}" patternUnits="userSpaceOnUse">` +
          (f.pattern === 'dots'
            ? `<circle cx="${n(a / 2)}" cy="${n(a / 2)}" r="${n(a / 6)}" fill="${c}"/>`
            : `<path d="M${n(-a)} ${n(a)}L${n(a)} ${n(-a)}M0 ${n(a)}L${n(a)} 0M0 ${n(2 * a)}L${n(2 * a)} 0${f.pattern === 'cross' ? `M0 0L${n(a)} ${n(a)}M${n(-a)} 0L${n(a)} ${n(2 * a)}M0 ${n(-a)}L${n(2 * a)} ${n(a)}` : ''}" stroke="${c}" stroke-width="${n(a / 7)}"/>`) +
          '</pattern>',
      );
    }
    return `url(#${pid[k]})`;
  };
  const item = (it) => {
    if (it.t === 'path') {
      let r = '';
      if (it.fill && it.loops.length)
        r += `<path d="${D(it.loops, true)}" fill="${pat(it.fill)}" fill-opacity="${it.fill.opacity}"/>`;
      if (it.stroke && it.lines.length) {
        const s = it.stroke;
        const da = dashOf(s, u);
        r += `<path d="${D(it.lines)}" fill="none" stroke="${E(s.color)}" stroke-width="${n(s.width * u)}" stroke-opacity="${s.opacity}" stroke-linecap="${s.dash === 'dot' || s.dash === 'dashdot' ? 'round' : s.cap}" stroke-linejoin="${s.join}"${da.length ? ` stroke-dasharray="${da.map(n).join(' ')}"` : ''}/>`;
      }
      return it.name ? `<g><title>${E(it.name)}</title>${r}</g>` : r;
    }
    const s = it.s;
    const x = T.cx + it.p[0] * T.s;
    const y = T.cy - it.p[1] * T.s;
    if (it.t === 'mark') {
      const r = (s.markerSize / 2) * u;
      const st = `fill="${E(s.markerColor)}"${s.halo ? ` stroke="${E(s.haloColor)}" stroke-width="${n(2.4 * u)}" stroke-linejoin="round" paint-order="stroke"` : ''}`;
      return MARK[s.marker]
        ? `<path d="M${MARK[s.marker].map((q) => n(x + q[0] * r) + ' ' + n(y + q[1] * r)).join('L')}Z" ${st}/>`
        : `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${st}/>`;
    }
    const at = labelAt(it, T, u, o.labelsInside ? P : null);
    return `<text x="${n(at.x)}" y="${n(at.y)}" dy="0.35em" font-family="${E(FONTS[s.font])}" font-size="${n(s.fontSize * u)}"${s.bold ? ' font-weight="700"' : ''}${s.italic ? ' font-style="italic"' : ''}${s.spacing ? ` letter-spacing="${n(s.spacing * u)}"` : ''} text-anchor="${at.align === 'left' ? 'start' : 'middle'}" fill="${E(s.fontColor)}"${s.halo ? ` stroke="${E(s.haloColor)}" stroke-width="${n(3 * u)}" stroke-linejoin="round" paint-order="stroke"` : ''}>${E(it.text)}</text>`;
  };
  const out = D(P.outline, true);
  let m = '';
  if (o.sea) m += `<path id="background" d="${out}" fill="${E(state.doc.background)}"/>`;
  const r = await hiRaster(P, W, H, T, note);
  if (r)
    m += `<image width="${W}" height="${H}" opacity="${state.doc.image.opacity}" href="${r.toDataURL('image/png')}"/>`;
  const grid = gridItems(P, tol, false)
    .map((g) => `<g id="${g.id}">${item(g)}</g>`)
    .join('');
  if (o.gridUnder) m += grid;
  // shapes are cut at the map's edge; labels and markers only when they are kept inside (see paintMap)
  const clipped = (s) => (s ? `<g clip-path="url(#map)">${s}</g>` : '');
  let layers = '';
  if (o.drawing)
    for (const g of layerItems(P, tol))
      layers += `<g data-layer="1" opacity="${g.opacity}"><title>${E(g.name)}</title>${g.items.map((it) => (isLabel(it) && !o.labelsInside ? item(it) : clipped(item(it)))).join('')}</g>`;
  const over = o.gridUnder ? '' : grid;
  let top = '';
  if (o.folds && P.folds.length)
    top += `<path id="folds" d="${D(P.folds)}" fill="none" stroke="#1d2b36" stroke-opacity=".55" stroke-width="${n(0.8 * u)}" stroke-dasharray="${n(6 * u)} ${n(4 * u)}"/>`;
  if (o.outline)
    top += `<path id="outline" d="${out}" fill="none" stroke="#1d2b36" stroke-width="${n(1.2 * u)}" stroke-linejoin="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-spheredraft="${E(JSON.stringify(cfgOf(o)))}"><title>${E(state.doc.name)}</title><defs><clipPath id="map"><path d="${out}"/></clipPath>${defs.join('')}</defs>${o.transparent ? '' : '<rect width="100%" height="100%" fill="#fff"/>'}${clipped(m)}${layers}${clipped(over)}${top}<rect id="outline-box" x="${n(T.cx + P.bounds[0] * T.s)}" y="${n(T.cy - P.bounds[3] * T.s)}" width="${n((P.bounds[2] - P.bounds[0]) * T.s)}" height="${n((P.bounds[3] - P.bounds[1]) * T.s)}" fill="none"/></svg>`;
}
