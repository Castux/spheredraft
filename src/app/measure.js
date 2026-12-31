/* The measuring tool, and the lengths and areas shown for selected shapes.
   Distances follow great circles. The sphere's radius is a document setting, in whatever unit the user means. */
import { circleArea, circleLength, pathLength, ringArea } from '../core/arcs.js';
import { RAD } from '../core/vector.js';
import { state } from './state.js';
import { $, toast } from './dom.js';
import { getPoint, isCircle, isPoly } from './document.js';
import { dirtyGlobe } from './views.js';
import { antipodal, dpx, snapTo } from './picking.js';

const fmt = (x) =>
  x >= 1000
    ? Math.round(x).toLocaleString()
    : Number(x.toPrecision(4)).toLocaleString(undefined, { maximumFractionDigits: 6 });
export const fmtLength = (a) => fmt(a * state.doc.sphereRadius);
export const fmtArea = (a) => fmt(a * state.doc.sphereRadius ** 2);

/* Text for selected objects: the length of lines, the perimeter and area of polygons and circles */
export function measureText(O) {
  const lines = O.filter((o) => o.type === 'line');
  const polys = O.filter((o) => isPoly(o) || isCircle(o));
  if (!lines.length && !polys.length) return '';
  const len = (o) =>
    isCircle(o) ? circleLength(o.radius * RAD) : pathLength(o.pts.map(getPoint), isPoly(o));
  const area = (o) => (isCircle(o) ? circleArea(o.radius * RAD) : ringArea(o.pts.map(getPoint), o.invert));
  const sum = (A, f) => A.reduce((s, o) => s + f(o), 0);
  const total = O.length > 1 ? 'total ' : '';
  const out = [];
  if (O.length === 1 && isCircle(O[0])) out.push(`radius ${fmtLength(O[0].radius * RAD)}`);
  if (lines.length) out.push(`${total}length ${fmtLength(sum(lines, len))}`);
  if (polys.length)
    out.push(`${total}perimeter ${fmtLength(sum(polys, len))}`, `${total}area ${fmtArea(sum(polys, area))}`);
  const s = out.join(', ');
  return s[0].toUpperCase() + s.slice(1);
}

/* state.measure: { a, b } unit vectors while measuring. Until b is set, the cursor is the other end. */
export function clickMeasure(v, ev) {
  const s = snapTo(v, ev);
  const M = state.measure;
  if (!M || M.b) state.measure = { a: s.v, b: null };
  else if (antipodal(s.v, M.a))
    toast('Exactly opposite points have no single shortest path. Measure in two steps.');
  else if (dpx(s.v, M.a) > 3) M.b = s.v;
  measureBar();
  dirtyGlobe();
}
export function clearMeasure() {
  if (!state.measure) return false;
  state.measure = null;
  measureBar();
  dirtyGlobe();
  return true;
}
/* The ends to draw and measure, the cursor standing in for the second one */
export function measureEnds() {
  const M = state.measure;
  if (!M) return null;
  const b = M.b || (state.cursor && state.cursor.v);
  return b ? [M.a, b] : [M.a];
}

/* The bar over the globe while the tool is on */
export function measureBar() {
  const bar = $('measure');
  bar.hidden = state.tool !== 'measure';
  if (bar.hidden) return;
  const E = measureEnds();
  $('mtext').textContent = !E
    ? 'Click two points to measure'
    : `Distance ${E.length > 1 ? fmtLength(pathLength(E)) : 0}`;
}
export function initMeasure() {
  $('mclr').onclick = clearMeasure;
}
