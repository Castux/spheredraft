/* Pointer input on the flat map. */
import { clamp, matTVec, toLL } from '../core/vector.js';
import { state } from './state.js';
import { dirtyAll, dirtyFlat, flatCanvas } from './views.js';
import { pointerXY, readout } from './pointer-globe.js';

let flatDrag = null;
export const zoomFlat = (k, x, y) => {
  const z = clamp(state.flat.zoom * k, 0.5, 40);
  k = z / state.flat.zoom;
  const w = flatCanvas.clientWidth / 2;
  const h = flatCanvas.clientHeight / 2;
  x = x == null ? w : x;
  y = y == null ? h : y;
  state.flat.x = (state.flat.x + w - x) * k + x - w;
  state.flat.y = (state.flat.y + h - y) * k + y - h;
  state.flat.zoom = z;
  state.flatMoving = !!state.img;
  clearTimeout(zoomFlat.t);
  zoomFlat.t = setTimeout(() => {
    state.flatMoving = false;
    dirtyFlat();
  }, 160);
  dirtyFlat();
};

export function initPointerFlat() {
  flatCanvas.addEventListener('pointerdown', (e) => {
    flatCanvas.setPointerCapture(e.pointerId);
    const [x, y] = pointerXY(e, flatCanvas);
    flatDrag = { x, y, m: false };
  });
  flatCanvas.addEventListener('pointermove', (e) => {
    if (!state.flatView) return;
    const [x, y] = pointerXY(e, flatCanvas);
    if (flatDrag) {
      if (!flatDrag.m && Math.hypot(x - flatDrag.x, y - flatDrag.y) < 4) return;
      flatDrag.m = state.flatMoving = true;
      state.flat.x += x - flatDrag.x;
      state.flat.y += y - flatDrag.y;
      flatDrag.x = x;
      flatDrag.y = y;
      dirtyFlat();
      return;
    }
    const l = state.flatView.P.inv(
      (x - state.flatView.T.cx) / state.flatView.T.s,
      (state.flatView.T.cy - y) / state.flatView.T.s,
    );
    state.hover = l ? matTVec(state.flatView.P.R0, l) : null;
    readout(state.hover);
    dirtyFlat();
  });
  flatCanvas.addEventListener('pointerup', (e) => {
    const d = flatDrag;
    flatDrag = null;
    state.flatMoving = false;
    if (d && !d.m && state.flatView) {
      const [x, y] = pointerXY(e, flatCanvas);
      const l = state.flatView.P.inv(
        (x - state.flatView.T.cx) / state.flatView.T.s,
        (state.flatView.T.cy - y) / state.flatView.T.s,
      );
      if (l) {
        const q = toLL(matTVec(state.flatView.P.R0, l));
        state.view.lon = q[0];
        state.view.lat = q[1];
      }
    }
    dirtyAll();
  });
  flatCanvas.addEventListener('pointercancel', () => {
    flatDrag = null;
    state.flatMoving = false;
    dirtyFlat();
  });
  flatCanvas.addEventListener('pointerleave', () => {
    state.hover = null;
    readout(null);
    dirtyFlat();
  });
  flatCanvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoomFlat(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0018), ...pointerXY(e, flatCanvas));
    },
    { passive: false },
  );
}
