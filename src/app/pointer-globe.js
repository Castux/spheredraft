/* Pointer input on the globe. */
import { DEG, PI, RAD, angle, clamp, matVec, norm, rotAB, toLL } from '../core/vector.js';
import { sel, snapOpt, state, vsel } from './state.js';
import { $, toast } from './dom.js';
import { addPoint, editable, getPoint, isCircle, isPath, layerOf, objOf } from './document.js';
import { commit, restore } from './history.js';
import { dirtyAll, dirtyGlobe, fromScr, globeCanvas, toScr } from './views.js';
import {
  badEdges,
  dpx,
  insertOnEdge,
  pickEdge,
  pickMid,
  pickObject,
  pickVertex,
  circleHandles,
  snapTo,
} from './picking.js';
import { canDraw, clickDraw, draftBar, endFree } from './drawing.js';
import { anyAnti, mergePoint, removeObjects, removePoints } from './editing.js';
import { circlesOf, moveCircles, pickXf, xfAz, xfMap, xfOffset } from './transform.js';
import { panel } from './panel.js';
import { clickMeasure, fmtLength, measureBar } from './measure.js';
import { dragPlace, pickPlace } from './image-place.js';

const pointers = new Map();
let pinch = null;
export const pointerXY = (e, c) => {
  const r = c.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pinch) {
    if (!pointers.size) pinch = null;
    return;
  }
  const d = state.drag;
  state.drag = null;
  state.globeMoving = false;
  if (!d) return;
  const [x, y] = pointerXY(e, globeCanvas);
  const v = fromScr(x, y);
  if (e.type === 'pointercancel') {
    state.marquee = null;
    state.globeMoving = false;
    if (d.mode !== 'rot') {
      state.draft = state.draft && state.draft.free ? null : state.draft;
      if (!state.draft) restore(state.lastSnapshot);
    }
    return;
  }
  if (d.mode === 'free') return endFree();
  if (d.mode === 'img' || d.mode === 'rad') {
    if (d.moved) {
      state.globeMoving = false;
      commit();
      panel();
      dirtyAll();
    }
    return;
  }
  if (d.moved) {
    if (d.mode === 'marq') {
      const [a, b, c, f] = state.marquee;
      const x0 = Math.min(a, c);
      const x1 = Math.max(a, c);
      const y0 = Math.min(b, f);
      const y1 = Math.max(b, f);
      const inb = (p) => {
        const s = toScr(getPoint(p));
        return s && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1;
      };
      state.marquee = null;
      const S = [...sel].map(objOf).filter((o) => o && isPath(o));
      if (S.length) {
        for (const o of S) for (const p of o.pts) if (inb(p)) vsel.add(p);
      } else for (const [o] of editable()) if (o.pts.some(inb)) sel.add(o.id);
      panel();
    } else if (d.ids) {
      if (d.mode === 'vert' && d.snap && d.ids.size === 1 && snapOpt.link) {
        if (d.snap.kind === 'point') {
          if (!mergePoint(d.p, d.snap.id))
            toast('Points coincide but were not joined: the shape would collapse.');
          else if (anyAnti()) restore(state.lastSnapshot);
        } else if (d.snap.kind === 'edge') insertOnEdge(d.snap.a, d.snap.b, d.p);
      }
      state.cursor = null;
      commit();
      panel();
    }
    dirtyAll();
    return;
  }
  if (d.mid) {
    const id = addPoint(d.mid.q);
    insertOnEdge(d.mid.a, d.mid.b, id);
    vsel.clear();
    vsel.add(id);
    commit();
    panel();
    return;
  }
  if (d.pan || !v) {
    if (d.off && !v && !state.draft && !state.imgPlace) {
      sel.clear();
      vsel.clear();
      panel();
    }
    dirtyGlobe();
    return;
  }
  if (state.tool === 'select') {
    const t = d.tap;
    if (t && t.p) {
      vsel.has(t.p) ? vsel.delete(t.p) : vsel.add(t.p);
    } else if (t) {
      const was = sel.delete(t.o.id);
      if (!was) {
        sel.add(t.o.id);
        state.activeLayerId = layerOf(t.o.id).id;
      }
      vsel.clear();
    }
    if (t) {
      panel();
      dirtyGlobe();
      return;
    }
    if (d.empty && !d.e0.shiftKey) {
      sel.clear();
      vsel.clear();
      panel();
      dirtyGlobe();
    }
    return;
  }
  if (state.tool === 'insert') {
    const q = pickEdge(
      v,
      [...editable()].map((a) => a[0]),
    );
    if (!q) return toast('Click closer to an edge.');
    const id = addPoint(q.q);
    insertOnEdge(q.a, q.b, id);
    sel.clear();
    sel.add(q.o.id);
    vsel.clear();
    vsel.add(id);
    commit();
    panel();
    return;
  }
  if (state.tool === 'erase') {
    const S = [...sel].map(objOf).filter((o) => o && isPath(o) && !layerOf(o.id).locked);
    const q = pickVertex(v, S);
    if (q) return removePoints(new Set([q.p]));
    const o = pickObject(v, x, y);
    if (o) removeObjects(new Set([o.id]));
    return;
  }
  if (state.tool === 'measure') return clickMeasure(v, e);
  clickDraw(v, e);
}
export const setZoom = (z) => {
  state.view.zoom = clamp(z, 0.5, 60);
  state.globeMoving = !!state.img;
  clearTimeout(setZoom.t);
  setZoom.t = setTimeout(() => {
    state.globeMoving = false;
    dirtyGlobe();
  }, 160);
  dirtyGlobe();
};
export function readout(v) {
  if (!v) {
    $('pos').textContent = '';
    return;
  }
  const [o, a] = toLL(v);
  $('pos').textContent =
    `${Math.abs(a).toFixed(2)}°${a < 0 ? 'S' : 'N'} ${Math.abs(o).toFixed(2)}°${o < 0 ? 'W' : 'E'}   [${v.map((k) => k.toFixed(4)).join(', ')}]`;
}

export function initPointerGlobe() {
  globeCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  globeCanvas.addEventListener('pointerdown', (e) => {
    if (!state.globeView) return;
    globeCanvas.setPointerCapture(e.pointerId);
    globeCanvas.focus({ preventScroll: true });
    const [x, y] = pointerXY(e, globeCanvas);
    pointers.set(e.pointerId, [x, y]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      if (state.drag && state.drag.mode !== 'rot') {
        if (state.draft && state.draft.free) state.draft = null;
        if (state.drag.moved && state.drag.mode !== 'marq') restore(state.lastSnapshot);
      }
      state.marquee = null;
      state.drag = null;
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: state.view.zoom };
      return;
    }
    const v = fromScr(x, y);
    state.drag = { x, y, sx: x, sy: y, v, mode: 'rot', moved: false, e0: { shiftKey: e.shiftKey } };
    if (e.button !== 0 || state.spaceHeld || !v) {
      state.drag.pan = true;
      // a plain click beside the globe deselects (see endDrag)
      state.drag.off = !v && e.button === 0 && !state.spaceHeld && !e.shiftKey;
      return;
    }
    const pl = pickPlace(v, x, y);
    if (pl) {
      state.drag.mode = 'img';
      state.drag.place = pl;
      return;
    }
    if (state.tool === 'free') {
      if (!canDraw()) {
        state.drag = null;
        return;
      }
      state.draft = { type: 'line', pts: [addPoint(v)], free: true };
      state.drag.mode = 'free';
      return;
    }
    if (state.tool !== 'select') return;
    const S = [...sel].map(objOf).filter((o) => o && !layerOf(o.id).locked && layerOf(o.id).visible);
    for (const o of S.filter(isCircle))
      for (const { k, v: hv } of circleHandles(o)) {
        const h = toScr(hv);
        if (h && Math.hypot(h[0] - x, h[1] - y) < 9) {
          state.drag.mode = 'rad';
          state.drag.o = o;
          state.drag.k = k;
          return;
        }
      }
    const pv = pickVertex(v, S.filter(isPath));
    // a circle's centre drags like a point, but is not a point to select
    const pc = !pv && !e.shiftKey && pickVertex(v, S.filter(isCircle));
    if (pc) {
      state.drag.mode = 'vert';
      state.drag.p = pc.p;
      return;
    }
    // with Shift, a drag is always a box; a click toggles what is under it (see endDrag)
    if (pv && e.shiftKey) {
      state.drag.mode = 'marq';
      state.drag.tap = { p: pv.p };
      return;
    }
    if (pv) {
      state.drag.mode = 'vert';
      state.drag.p = pv.p;
      if (!vsel.has(pv.p)) {
        vsel.clear();
        vsel.add(pv.p);
      }
      dirtyGlobe();
      panel();
      return;
    }
    const xf = pickXf(x, y);
    if (xf) {
      state.drag.mode = 'xf';
      state.drag.xf = xf;
      return;
    }
    const m = !e.shiftKey && pickMid(v);
    if (m && S.includes(m.o)) {
      state.drag.mode = 'vert';
      state.drag.mid = m;
      return;
    }
    const o = pickObject(v, x, y);
    if (e.shiftKey) {
      state.drag.mode = 'marq';
      if (o) state.drag.tap = { o };
      return;
    }
    if (o) {
      state.drag.mode = 'obj';
      state.drag.o = o;
      if (!sel.has(o.id)) {
        sel.clear();
        sel.add(o.id);
      }
      state.activeLayerId = layerOf(o.id).id;
      vsel.clear();
      panel();
      dirtyGlobe();
      return;
    }
    state.drag.mode = 'rot';
    state.drag.empty = true;
  });
  globeCanvas.addEventListener('pointermove', (e) => {
    if (!state.globeView) return;
    const [x, y] = pointerXY(e, globeCanvas);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [x, y]);
    if (pinch) {
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        setZoom((pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / pinch.d);
      }
      return;
    }
    const v = fromScr(x, y);
    state.hover = v;
    readout(v);
    if (!state.drag) {
      state.cursor =
        v && ['line', 'polygon', 'poi', 'measure', 'circle'].includes(state.tool) ? snapTo(v, e) : null;
      if (state.cursor && !state.cursor.kind) state.cursor = { v };
      if (state.tool === 'insert' && v) {
        const q = pickEdge(
          v,
          [...editable()].map((a) => a[0]),
        );
        state.cursor = q ? { v: q.q, kind: 'edge' } : null;
      }
      if (state.tool === 'measure') measureBar();
      if (state.draft && state.draft.type === 'circle') draftBar();
      dirtyAll();
      return;
    }
    if (!state.drag.moved && Math.hypot(x - state.drag.sx, y - state.drag.sy) < 4) return;
    if (!state.drag.moved) {
      state.drag.moved = true;
      state.globeMoving = state.drag.mode === 'rot';
      if (state.drag.mid) {
        state.drag.p = addPoint(state.drag.mid.q);
        insertOnEdge(state.drag.mid.a, state.drag.mid.b, state.drag.p);
        vsel.clear();
        vsel.add(state.drag.p);
      }
      if (state.drag.mode === 'obj' && !sel.has(state.drag.o.id)) state.drag.mode = 'none';
      const ids =
        state.drag.mode === 'vert'
          ? new Set(vsel.has(state.drag.p) ? vsel : [state.drag.p])
          : state.drag.mode === 'xf'
            ? new Set(state.drag.xf.X.ids)
            : state.drag.mode === 'obj'
              ? new Set(
                  [...sel]
                    .filter((i) => {
                      const l = layerOf(i);
                      return l && !l.locked;
                    })
                    .flatMap((i) => objOf(i).pts),
                )
              : null;
      if (ids) {
        const lk = new Set();
        for (const l of state.doc.layers)
          if (l.locked) for (const o of l.objects) for (const p of o.pts) lk.add(p);
        for (const p of [...ids])
          if (lk.has(p)) {
            ids.delete(p);
            state.drag.lk = true;
          }
        if (state.drag.lk) toast('Points shared with a locked layer stay where they are.');
        state.drag.ids = ids;
        // circles scale their radii with the scale handles, and ellipses turn with any move
        state.drag.circ = circlesOf(ids);
        state.drag.orig = {};
        for (const p of ids) state.drag.orig[p] = getPoint(p);
      }
    }
    if (state.drag.mode === 'rad') {
      const o = state.drag.o;
      if (v) o[state.drag.k] = clamp(angle(getPoint(o.pts[0]), v) * DEG, 1e-4, 179.9);
      $('pos').textContent = `Radius ${fmtLength(o[state.drag.k] * RAD)}`;
      dirtyAll();
      return;
    }
    if (state.drag.mode === 'img') {
      state.globeMoving = true;
      dragPlace(state.drag.place, v, e.shiftKey);
      return;
    }
    if (state.drag.mode === 'rot') {
      const s = state.globeView.T.s;
      state.view.lon -= ((x - state.drag.x) / s / Math.max(0.25, Math.cos(state.view.lat * RAD))) * DEG;
      state.view.lat = clamp(state.view.lat + ((y - state.drag.y) / s) * DEG, -90, 90);
      state.view.lon = ((state.view.lon + 540) % 360) - 180;
      state.drag.x = x;
      state.drag.y = y;
      dirtyGlobe();
      return;
    }
    if (state.drag.mode === 'marq') {
      state.marquee = [state.drag.sx, state.drag.sy, x, y];
      dirtyGlobe();
      return;
    }
    if (!v) return;
    if (state.drag.mode === 'free') {
      if (dpx(getPoint(state.draft.pts[state.draft.pts.length - 1]), v) > 2.5)
        state.draft.pts.push(addPoint(v));
      dirtyGlobe();
      return;
    }
    if (state.drag.mode === 'xf') {
      const X = state.drag.xf.X;
      const h = X[state.drag.xf.k];
      const kind = state.drag.xf.k;
      let kx = 1;
      let ky = 1;
      let t = 0;
      if (kind === 'rot') {
        t = xfAz(X, v) - xfAz(X, h);
        if (e.shiftKey) t = (Math.round(t / (PI / 12)) * PI) / 12;
      } else if (kind === 'scl') kx = ky = clamp(angle(X.c, v) / angle(X.c, h), 0.01, 100);
      else {
        // stretch along one axis of the pivot, by how far the pointer is along it
        const i = kind === 'sx' ? 0 : 1;
        const s = clamp(xfOffset(X, v)[i] / xfOffset(X, h)[i], 0.01, 100);
        if (i) ky = s;
        else kx = s;
      }
      const f = (w) => xfMap(X, w, kx, ky, t);
      const keep = {};
      for (const p of state.drag.ids) {
        keep[p] = getPoint(p);
        state.doc.points[p] = f(state.drag.orig[p]);
      }
      if (badEdges(state.drag.ids)) for (const p of state.drag.ids) state.doc.points[p] = keep[p];
      else moveCircles(state.drag.circ, f, kx === ky ? kx : null);
      $('pos').textContent =
        kind === 'rot'
          ? `Rotated ${(((t * DEG + 540) % 360) - 180).toFixed(1)}°`
          : kind === 'scl'
            ? `Scaled to ${(kx * 100).toFixed(0)}%`
            : `Stretched to ${((kind === 'sx' ? kx : ky) * 100).toFixed(0)}% ${kind === 'sx' ? 'east-west' : 'north-south'}`;
      dirtyAll();
      return;
    }
    if (state.drag.ids && state.drag.ids.size) {
      let to = v;
      let s = null;
      const ref = state.drag.mode === 'vert' ? state.drag.orig[state.drag.p] || state.drag.v : state.drag.v;
      // a point, or a lone point of interest, goes where the pointer snaps; shapes keep their offset
      const single =
        state.drag.mode === 'vert' || (sel.size === 1 && !isPath(state.drag.o) && !isCircle(state.drag.o));
      if (single) {
        s = snapTo(v, e, state.drag.ids);
        to = s.v;
      }
      const R = rotAB(
        single && state.drag.mode === 'obj' ? state.drag.orig[state.drag.o.pts[0]] || ref : ref,
        to,
      );
      const keep = {};
      for (const p of state.drag.ids) {
        keep[p] = getPoint(p);
        state.doc.points[p] = norm(matVec(R, state.drag.orig[p]));
      }
      if (badEdges(state.drag.ids)) {
        for (const p of state.drag.ids) state.doc.points[p] = keep[p];
        s = null;
      } else moveCircles(state.drag.circ, (w) => norm(matVec(R, w)), 1);
      state.drag.snap = s;
      state.cursor = s && s.kind ? s : null;
      dirtyAll();
    }
  });
  globeCanvas.addEventListener('pointerup', endPointer);
  globeCanvas.addEventListener('pointercancel', endPointer);
  globeCanvas.addEventListener('pointerleave', () => {
    if (!state.drag) {
      state.hover = state.cursor = null;
      readout(null);
      dirtyAll();
    }
  });
  globeCanvas.addEventListener('dblclick', (e) => {
    if (state.tool !== 'select') return;
    const v = fromScr(...pointerXY(e, globeCanvas));
    if (!v) return;
    const S = [...sel].map(objOf).filter((o) => o && isPath(o) && !layerOf(o.id).locked);
    if (pickVertex(v, S)) return;
    const q = pickEdge(v, S);
    if (q) {
      const id = addPoint(q.q);
      insertOnEdge(q.a, q.b, id);
      vsel.clear();
      vsel.add(id);
      commit();
      panel();
    }
  });
  globeCanvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      setZoom(state.view.zoom * Math.exp(-clamp(e.deltaY, -120, 120) * 0.0018));
    },
    { passive: false },
  );
}
