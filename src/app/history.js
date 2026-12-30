/* Undo, redo and commit(). Every finished edit must end in commit(). */
import { sel, state, vsel } from './state.js';
import { $ } from './dom.js';
import { getPoint, objOf } from './document.js';
import { imageChanged } from './caches.js';
import { refresh } from './views.js';
import { cancelDraft } from './drawing.js';
import { panel } from './panel.js';
import { autosave } from './files.js';

export const undoStack = [];
export const redoStack = [];
export const round9 = (x) => Math.round(x * 1e9) / 1e9;
export const snapshot = () => JSON.stringify(state.doc);
function pruneOrphanPoints() {
  const u = new Set(state.draft ? state.draft.pts : []);
  for (const l of state.doc.layers) for (const o of l.objects) for (const p of o.pts) u.add(p);
  for (const p in state.doc.points) if (!u.has(p)) delete state.doc.points[p];
}
export function commit() {
  pruneOrphanPoints();
  const s = snapshot();
  if (s === state.lastSnapshot) return;
  undoStack.push(state.lastSnapshot);
  if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0;
  state.lastSnapshot = s;
  setDirty(true);
  refresh();
}
export function restore(s) {
  state.doc = JSON.parse(s);
  state.lastSnapshot = s;
  state.draft = null;
  for (const i of [...sel]) if (!objOf(i)) sel.delete(i);
  for (const i of [...vsel]) if (!getPoint(i)) vsel.delete(i);
  imageChanged();
  refresh();
  panel();
}
export function undo() {
  if (state.draft) return cancelDraft();
  if (!undoStack.length) return;
  redoStack.push(state.lastSnapshot);
  restore(undoStack.pop());
  setDirty(true);
}
export function redo() {
  if (state.draft || !redoStack.length) return;
  undoStack.push(state.lastSnapshot);
  restore(redoStack.pop());
  setDirty(true);
}
export function setDirty(d) {
  state.dirty = d;
  $('undo').disabled = !undoStack.length;
  $('redo').disabled = !redoStack.length;
  $('fstate').textContent =
    (state.fileHandle ? state.fileHandle.name : 'Not saved to a file') + (d ? ' (edited)' : '');
  if (d) autosave();
}
