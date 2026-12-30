/* Copy, cut and paste. */
import { RAD, matVec, rotAxis } from '../core/vector.js';
import { sel, state, vsel } from './state.js';
import { toast, uid } from './dom.js';
import { actLayer, addPoint, getPoint } from './document.js';
import { commit, round9 } from './history.js';
import { canDraw } from './drawing.js';
import { removeObjects } from './editing.js';
import { importText, isSVG } from './import-vector.js';
import { panel } from './panel.js';
import { parseDoc } from './files.js';

const inField = (t) =>
  t &&
  t.matches &&
  t.matches('input:not([type=checkbox]):not([type=range]):not([type=color]),select,textarea');
function clipText() {
  const pts = {};
  const objects = [];
  for (const l of state.doc.layers)
    for (const o of l.objects)
      if (sel.has(o.id)) {
        objects.push({ ...o, style: { ...l.style, ...o.style } });
        for (const p of o.pts) pts[p] = getPoint(p).map(round9);
      }
  return JSON.stringify({ format: 'spheredraft-clip', points: pts, objects });
}
export function pasteClip(c) {
  if (!canDraw()) return;
  const N = parseDoc(
    JSON.stringify({ format: 'spheredraft', layers: [{ objects: c.objects }], points: c.points }),
  ).d;
  const R = rotAxis([0, 0, 1], (3 * RAD) / state.view.zoom);
  const m = {};
  const L = actLayer();
  sel.clear();
  vsel.clear();
  for (const o of N.layers[0].objects) {
    o.id = uid('o');
    o.pts = o.pts.map((p) => m[p] || (m[p] = addPoint(matVec(R, N.points[p]))));
    L.objects.push(o);
    sel.add(o.id);
  }
  if (!sel.size) return toast('Nothing to paste.');
  commit();
  panel();
}

export function initClipboard() {
  for (const ev of ['copy', 'cut'])
    addEventListener(ev, (e) => {
      if (inField(e.target) || document.querySelector('dialog[open]') || !sel.size || String(getSelection()))
        return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', clipText());
      const n = sel.size;
      if (ev === 'cut') removeObjects(new Set(sel));
      toast(`${n} ${n === 1 ? 'object' : 'objects'} ${ev === 'cut' ? 'cut' : 'copied'}.`);
    });
  addEventListener('paste', (e) => {
    if (inField(e.target) || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (state.draft) return toast('Finish or cancel the shape you are drawing first.');
    const f = [...e.clipboardData.files].find(isSVG);
    if (f) return f.text().then((t) => importText(t, 'Pasted', true));
    importText(
      e.clipboardData.getData('image/svg+xml') ||
        e.clipboardData.getData('text/plain') ||
        e.clipboardData.getData('text/html'),
      'Pasted',
      true,
    );
  });
}
