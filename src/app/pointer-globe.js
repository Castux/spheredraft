/* Pointer input on the globe. */
import { DEG, PI, RAD, angle, clamp, matVec, norm, rotAB, toLL, wrap180 } from '../core/vector.js';
import { sel, snapOpt, state, vsel } from './state.js';
import { $, toast } from './dom.js';
import { addPoint, clampRadius, editable, getPoint, isCircle, isPath, layerOf, objOf } from './document.js';
import { commit, restore } from './history.js';
import { dirtyAll, dirtyGlobe, fromScr, globeCanvas, toScr } from './views.js';
import { dpx, pickEdge, pickMid, pickObject, pickVertex, circleHandles, snapTo } from './picking.js';
import { canDraw, clickDraw, draftBar, endFree } from './drawing.js';
import { anyAnti, insertOnEdge, mergePoint, removeObjects, removePoints } from './editing.js';
import { circlesOf, dropLocked, moveCircles, pickXf, xfAz, xfMap, xfOffset } from './transform.js';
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
    if (d.empty) {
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

/* state.drag: the pointer gesture in progress on the globe, or null. It is created on pointerdown
   (onDown) and dropped on pointerup or pointercancel (endPointer). Fields, and when they are set:

   On every press
     x, y    last pointer position in CSS pixels; turnGlobe moves it along with the pointer
     sx, sy  position of the press; a move under 4 pixels from it is still a click. The marquee's corner
     v       world vector under the press (null beside the globe): the reference for moving shapes
     mode    what the gesture does, see below
     moved   false until the pointer has gone 4 pixels from the press; set by onMove, which also runs
             beginMove once

   mode
     rot     turn the globe. The default; also a press that grabbed nothing
     img     a handle of the image placing frame (place)
     free    freehand drawing (state.draft.free)
     rad     a circle's radius handle (o, k)
     vert    move points: a vertex (p), a circle's center (p), or a new point made from an edge
             midpoint handle (mid)
     marq    box selection, always with Shift; a click without moving toggles tap
     xf      a rotate, scale or stretch handle (xf)
     obj     move the selected objects, grabbed by o
     none    an obj press whose object was no longer selected when the pointer first moved: does nothing

   Set by onDown, only on some presses
     pan     the press is not a primary click, or Space is held, or it is beside the globe: the gesture
             only turns the globe
     off     with pan: a plain primary click beside the globe, which deselects on release
     place   the image placing handle that was grabbed (img)
     o       the circle (rad) or the object (obj) that was grabbed
     k       the circle's radius field, 'radius' or 'radius2' (rad)
     p       id of the point being moved (vert). For a midpoint handle it is made by beginMove
     tap     {p} or {o}: what a click without moving toggles (marq, with Shift)
     xf      {X, k} from pickXf: the transform and the handle grabbed (xf)
     mid     {a, b, q, o} from pickMid: the edge midpoint handle grabbed (vert). Released without
             moving, it inserts the point (endPointer)
     empty   a plain press on empty space with the select tool: a click without moving deselects all

   Set by beginMove, for vert, xf and obj
     ids     Set of the point ids being moved, without those that locked layers use
     circ    circlesOf(ids): circles whose radii or axes follow the move, as they were before it
     orig    {id: position} of those points before the move; every move is computed from these

   Set by dragPoints
     snap    where the moved point snapped to (a snapTo result or null); endPointer links it on release */

function onDown(e) {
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
  state.drag = { x, y, sx: x, sy: y, v, mode: 'rot', moved: false };
  if (e.button !== 0 || state.spaceHeld || !v) {
    state.drag.pan = true;
    // a plain click beside the globe deselects (see endPointer)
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
  if (state.tool === 'select') grab(e, x, y, v);
}

/* What a press with the select tool grabs. The order decides which handle wins where they overlap. */
function grab(e, x, y, v) {
  const d = state.drag;
  const S = [...sel].map(objOf).filter((o) => o && !layerOf(o.id).locked && layerOf(o.id).visible);
  for (const o of S.filter(isCircle))
    for (const { k, v: hv } of circleHandles(o)) {
      const h = toScr(hv);
      if (h && Math.hypot(h[0] - x, h[1] - y) < 9) {
        d.mode = 'rad';
        d.o = o;
        d.k = k;
        return;
      }
    }
  const pv = pickVertex(v, S.filter(isPath));
  // a circle's centre drags like a point, but is not a point to select
  const pc = !pv && !e.shiftKey && pickVertex(v, S.filter(isCircle));
  if (pc) {
    d.mode = 'vert';
    d.p = pc.p;
    return;
  }
  // with Shift, a drag is always a box; a click toggles what is under it (see endPointer)
  if (pv && e.shiftKey) {
    d.mode = 'marq';
    d.tap = { p: pv.p };
    return;
  }
  if (pv) {
    d.mode = 'vert';
    d.p = pv.p;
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
    d.mode = 'xf';
    d.xf = xf;
    return;
  }
  const m = !e.shiftKey && pickMid(v);
  if (m && S.includes(m.o)) {
    d.mode = 'vert';
    d.mid = m;
    return;
  }
  const o = pickObject(v, x, y);
  if (e.shiftKey) {
    d.mode = 'marq';
    if (o) d.tap = { o };
    return;
  }
  if (o) {
    d.mode = 'obj';
    d.o = o;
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
  d.mode = 'rot';
  d.empty = true;
}

function onMove(e) {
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
  const d = state.drag;
  if (!d) return hover(v, e);
  if (!d.moved && Math.hypot(x - d.sx, y - d.sy) < 4) return;
  if (!d.moved) beginMove(d);
  if (d.mode === 'rad') return dragRadius(d, v);
  if (d.mode === 'img') {
    state.globeMoving = true;
    dragPlace(d.place, v, e.shiftKey);
    return;
  }
  if (d.mode === 'rot') return turnGlobe(d, x, y);
  if (d.mode === 'marq') {
    state.marquee = [d.sx, d.sy, x, y];
    dirtyGlobe();
    return;
  }
  if (!v) return;
  if (d.mode === 'free') return dragFree(v);
  if (d.mode === 'xf') return dragXf(d, v, e);
  if (d.ids && d.ids.size) dragPoints(d, v, e);
}

// no gesture in progress: the snap cursor follows the pointer
function hover(v, e) {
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
}

// the first move of a gesture: find what moves, and remember where it was
function beginMove(d) {
  d.moved = true;
  state.globeMoving = d.mode === 'rot';
  if (d.mid) {
    d.p = addPoint(d.mid.q);
    insertOnEdge(d.mid.a, d.mid.b, d.p);
    vsel.clear();
    vsel.add(d.p);
  }
  if (d.mode === 'obj' && !sel.has(d.o.id)) d.mode = 'none';
  const ids =
    d.mode === 'vert'
      ? new Set(vsel.has(d.p) ? vsel : [d.p])
      : d.mode === 'xf'
        ? new Set(d.xf.X.ids)
        : d.mode === 'obj'
          ? new Set(
              [...sel]
                .filter((i) => {
                  const l = layerOf(i);
                  return l && !l.locked;
                })
                .flatMap((i) => objOf(i).pts),
            )
          : null;
  if (!ids) return;
  d.ids = dropLocked(ids);
  // circles scale their radii with the scale handles, and ellipses turn with any move
  d.circ = circlesOf(ids);
  d.orig = {};
  for (const p of ids) d.orig[p] = getPoint(p);
}

function dragRadius(d, v) {
  const o = d.o;
  if (v) o[d.k] = clampRadius(angle(getPoint(o.pts[0]), v) * DEG);
  $('pos').textContent = `Radius ${fmtLength(o[d.k] * RAD)}`;
  dirtyAll();
}

function turnGlobe(d, x, y) {
  const s = state.globeView.T.s;
  state.view.lon -= ((x - d.x) / s / Math.max(0.25, Math.cos(state.view.lat * RAD))) * DEG;
  state.view.lat = clamp(state.view.lat + ((y - d.y) / s) * DEG, -90, 90);
  state.view.lon = wrap180(state.view.lon);
  d.x = x;
  d.y = y;
  dirtyGlobe();
}

function dragFree(v) {
  if (dpx(getPoint(state.draft.pts[state.draft.pts.length - 1]), v) > 2.5) state.draft.pts.push(addPoint(v));
  dirtyGlobe();
}

// rotate, scale or stretch: every move is computed from the points as they were (orig)
function dragXf(d, v, e) {
  const X = d.xf.X;
  const h = X[d.xf.k];
  const kind = d.xf.k;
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
  for (const p of d.ids) {
    keep[p] = getPoint(p);
    state.doc.points[p] = f(d.orig[p]);
  }
  if (anyAnti(d.ids)) for (const p of d.ids) state.doc.points[p] = keep[p];
  else moveCircles(d.circ, f, kx === ky ? kx : null);
  $('pos').textContent =
    kind === 'rot'
      ? `Rotated ${wrap180(t * DEG).toFixed(1)}°`
      : kind === 'scl'
        ? `Scaled to ${(kx * 100).toFixed(0)}%`
        : `Stretched to ${((kind === 'sx' ? kx : ky) * 100).toFixed(0)}% ${kind === 'sx' ? 'east-west' : 'north-south'}`;
  dirtyAll();
}

// move points, or the objects that use them, by the turn that takes the press to the pointer
function dragPoints(d, v, e) {
  let to = v;
  let s = null;
  const ref = d.mode === 'vert' ? d.orig[d.p] || d.v : d.v;
  // a point, or a lone point of interest, goes where the pointer snaps; shapes keep their offset
  const single = d.mode === 'vert' || (sel.size === 1 && !isPath(d.o) && !isCircle(d.o));
  if (single) {
    s = snapTo(v, e, d.ids);
    to = s.v;
  }
  const R = rotAB(single && d.mode === 'obj' ? d.orig[d.o.pts[0]] || ref : ref, to);
  const keep = {};
  for (const p of d.ids) {
    keep[p] = getPoint(p);
    state.doc.points[p] = norm(matVec(R, d.orig[p]));
  }
  if (anyAnti(d.ids)) {
    for (const p of d.ids) state.doc.points[p] = keep[p];
    s = null;
  } else moveCircles(d.circ, (w) => norm(matVec(R, w)), 1);
  d.snap = s;
  state.cursor = s && s.kind ? s : null;
  dirtyAll();
}

export function initPointerGlobe() {
  globeCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  globeCanvas.addEventListener('pointerdown', onDown);
  globeCanvas.addEventListener('pointermove', onMove);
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
