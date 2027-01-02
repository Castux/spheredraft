/* Tools that create shapes: lines, polygons, freehand, points of interest. */
import { DEG, RAD, angle } from '../core/vector.js';
import { nearestOnArc } from '../core/arcs.js';
import { sel, snapOpt, state, vsel } from './state.js';
import { $, toast, uid } from './dom.js';
import { actLayer, addPoint, antipodal, RADIUS_MAX, getPoint, isPath, isPoly, objOf } from './document.js';
import { placePoint } from './editing.js';
import { commit, restore } from './history.js';
import { dirtyAll, dirtyGlobe, globeCanvas } from './views.js';
import { dpx, snapTo } from './picking.js';
import { panel } from './panel.js';
import { fmtLength, measureBar } from './measure.js';
import { setPlacing } from './image-place.js';

export const TOOLS = {
  select: [
    'Select and move',
    'V',
    'Click to select, drag to move. Shift-click adds, Shift-drag boxes. Drag a midpoint to insert a point. Use the outer handles to scale, stretch and rotate. Drag empty space to rotate.',
  ],
  insert: ['Insert point', 'I', 'Click an edge to add a point on it.'],
  erase: [
    'Delete',
    'X',
    'Click a point of the selected shape to remove it, or click any object to delete it.',
  ],
  line: ['Polyline', 'L', 'Click to add points. Click the last point again, or press Enter, to finish.'],
  polygon: [
    'Polygon',
    'P',
    'Click to add points. Click the first point, or press Enter, to close. Shift-click a border point to follow that border.',
  ],
  free: [
    'Freehand',
    'F',
    'Hold and draw. End near the start to make a polygon. Rotate with the right button or while holding Space.',
  ],
  circle: [
    'Circle',
    'C',
    'Click the center, then click again for the radius. The center snaps like any point, so a circle can be centered on a place.',
  ],
  poi: [
    'Point of interest',
    'O',
    'Click to place, then name it in the panel. The layer decides whether the point, the name or both show.',
  ],
  measure: [
    'Measure',
    'M',
    'Click two points for the distance between them, along the great circle. Esc clears.',
  ],
};
export function setTool(t) {
  if (state.draft) cancelDraft();
  if (state.imgPlace) {
    setPlacing(false);
    panel();
  }
  state.tool = t;
  state.cursor = null;
  if (t !== 'measure') state.measure = null;
  measureBar();
  for (const b of $('tools').querySelectorAll('[data-t]')) b.setAttribute('aria-pressed', b.dataset.t === t);
  globeCanvas.className = t === 'select' ? 'cs' : 'cx';
  $('hint').textContent = TOOLS[t][2];
  dirtyGlobe();
}
export function canDraw() {
  const l = actLayer();
  if (l.locked || !l.visible) {
    toast(
      `Layer "${l.name}" is ${l.locked ? 'locked' : 'hidden'}. Pick another layer or ${l.locked ? 'unlock' : 'show'} it.`,
    );
    return false;
  }
  return true;
}
function borderBetween(a, b) {
  let best = null;
  let L = 1e9;
  for (const l of state.doc.layers) {
    if (l.visible) {
      for (const o of l.objects) {
        if (!isPath(o)) continue;
        const i = o.pts.indexOf(a);
        const j = o.pts.indexOf(b);
        const n = o.pts.length;
        if (i < 0 || j < 0) continue;
        for (const s of [1, -1]) {
          const w = [a];
          let k = i;
          let ok = true;
          while (k !== j) {
            k += s;
            if (k < 0 || k >= n) {
              if (!isPoly(o)) {
                ok = false;
                break;
              }
              k = (k + n) % n;
            }
            w.push(o.pts[k]);
          }
          if (!ok) continue;
          let t = 0;
          for (let q = 1; q < w.length; q++) t += angle(getPoint(w[q - 1]), getPoint(w[q]));
          if (t < L) {
            L = t;
            best = w.slice(1);
          }
        }
      }
    }
  }
  return best;
}
export function clickDraw(v, ev) {
  if (!state.draft && !canDraw()) return;
  const s = snapTo(v, ev);
  if (state.tool === 'circle') return clickCircle(s);
  if (state.tool === 'poi') {
    const o = {
      id: uid('o'),
      type: 'poi',
      name: 'New place',
      pts: [placePoint(s)],
    };
    actLayer().objects.push(o);
    sel.clear();
    vsel.clear();
    sel.add(o.id);
    commit();
    state.tab = 'layers';
    panel();
    const f = $('f-name');
    if (f) {
      f.focus();
      f.select();
    }
    return;
  }
  if (!state.draft) {
    state.draft = { type: state.tool, pts: [] };
    draftBar();
  }
  const D = state.draft.pts;
  if (s.kind === 'point' && D.length) {
    if (s.id === D[D.length - 1]) {
      if (D.length > 1) finish();
      return;
    }
    if (state.draft.type === 'polygon' && s.id === D[0] && D.length > 2) {
      return finish();
    }
    if (ev.shiftKey && snapOpt.link) {
      const w = borderBetween(D[D.length - 1], s.id);
      if (w) {
        D.push(...w.filter((p) => !D.includes(p)));
        draftBar();
        dirtyAll();
        return;
      }
      toast('No single border joins those two points.');
      return;
    }
  }
  if (D.length && dpx(getPoint(D[D.length - 1]), s.v) < 3) {
    if (D.length > 1) finish();
    return;
  }
  if (D.length && antipodal(getPoint(D[D.length - 1]), s.v))
    return toast(
      'Those points are exactly opposite, so there is no single shortest arc. Add a point in between.',
    );
  D.push(placePoint(s));
  draftBar();
  dirtyAll();
}
/* Circle tool: the first click places the centre, the second sets the radius */
function clickCircle(s) {
  if (!state.draft) {
    state.draft = { type: 'circle', pts: [placePoint(s)] };
    draftBar();
    return dirtyAll();
  }
  const c = state.draft.pts[0];
  if (dpx(getPoint(c), s.v) < 3) return;
  const o = { id: uid('o'), type: 'circle', name: '', pts: [c], radius: circleRadius(s.v) };
  actLayer().objects.push(o);
  state.draft = null;
  draftBar();
  sel.clear();
  vsel.clear();
  sel.add(o.id);
  commit();
  panel();
}
/* Radius in degrees of the circle being drawn, out to v */
const circleRadius = (v) =>
  Math.round(Math.min(RADIUS_MAX, angle(getPoint(state.draft.pts[0]), v) * DEG) * 1e6) / 1e6;
export function finish() {
  if (!state.draft) return;
  if (state.draft.type === 'circle') return toast('Click on the globe to set the radius.');
  const min = state.draft.type === 'polygon' ? 3 : 2;
  const D = state.draft.pts;
  if (D.length < min) {
    toast(`A ${state.draft.type === 'polygon' ? 'polygon' : 'line'} needs at least ${min} points.`);
    return;
  }
  if (state.draft.type === 'polygon' && antipodal(getPoint(D[0]), getPoint(D[D.length - 1])))
    return toast('The first and last points are exactly opposite. Add a point in between.');
  if (state.draft.cont) {
    const o = objOf(state.draft.cont);
    o.pts = D.slice();
    sel.clear();
    sel.add(o.id);
  } else {
    const o = { id: uid('o'), type: state.draft.type, name: '', pts: D.slice() };
    actLayer().objects.push(o);
    sel.clear();
    sel.add(o.id);
  }
  vsel.clear();
  state.draft = null;
  draftBar();
  commit();
  panel();
}
export function cancelDraft() {
  if (!state.draft) return;
  state.draft = null;
  restore(state.lastSnapshot);
  draftBar();
}
export function popDraft() {
  if (!state.draft) return;
  state.draft.pts.pop();
  if (!state.draft.pts.length) cancelDraft();
  draftBar();
  dirtyAll();
}
export function draftBar() {
  $('draft').hidden = !state.draft || state.draft.free;
  const circle = state.draft && state.draft.type === 'circle';
  $('dfin').hidden = $('dpop').hidden = circle;
  if (circle)
    $('draftn').textContent = state.cursor
      ? `Radius ${fmtLength(circleRadius(state.cursor.v) * RAD)}`
      : 'Radius';
  else if (state.draft)
    $('draftn').textContent = state.draft.pts.length + (state.draft.pts.length === 1 ? ' point' : ' points');
}
function simplify(V, eps) {
  if (V.length < 3) return V;
  const keep = new Uint8Array(V.length);
  keep[0] = keep[V.length - 1] = 1;
  const st = [[0, V.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let m = -1;
    let d = eps;
    for (let i = a + 1; i < b; i++) {
      const k = angle(V[i], nearestOnArc(V[i], V[a], V[b]));
      if (k > d) {
        d = k;
        m = i;
      }
    }
    if (m > 0) {
      keep[m] = 1;
      st.push([a, m], [m, b]);
    }
  }
  return V.filter((_, i) => keep[i]);
}
export function endFree() {
  let V = state.draft.pts.map(getPoint);
  const first = V[0];
  const end = V[V.length - 1];
  let len = 0;
  for (let i = 1; i < V.length; i++) len += dpx(V[i - 1], V[i]);
  const closed = V.length > 5 && dpx(first, end) < 16 && len > 50;
  state.draft = null;
  if (V.length < 2 || len < 6) {
    restore(state.lastSnapshot);
    return;
  }
  const e = 1.1 / state.globeView.T.s;
  if (closed) {
    let m = 0;
    let d = 0;
    V.forEach((q, i) => {
      const k = angle(q, first);
      if (k > d) {
        d = k;
        m = i;
      }
    });
    V = simplify(V.slice(0, m + 1), e).concat(simplify(V.slice(m), e).slice(1));
    if (dpx(V[0], V[V.length - 1]) < 16) V.pop();
  } else V = simplify(V, e);
  const s = snapTo(first);
  const t = snapTo(end);
  const o = {
    id: uid('o'),
    type: closed && V.length > 2 ? 'polygon' : 'line',
    name: '',
    pts: V.map((q, i) =>
      i === 0 && s.kind === 'point'
        ? placePoint(s)
        : !closed && i === V.length - 1 && t.kind === 'point'
          ? placePoint(t)
          : addPoint(q),
    ),
  };
  o.pts = o.pts.filter((p, i) => i === 0 || p !== o.pts[i - 1]);
  if (o.pts.length < 2) {
    restore(state.lastSnapshot);
    return;
  }
  actLayer().objects.push(o);
  sel.clear();
  vsel.clear();
  sel.add(o.id);
  commit();
  panel();
}
