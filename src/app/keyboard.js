/* Keyboard shortcuts. */
import { sel, state, vsel } from './state.js';
import { setPlacing } from './image-place.js';
import { editable } from './document.js';
import { redo, undo } from './history.js';
import { dirtyGlobe, globeCanvas } from './views.js';
import { TOOLS, cancelDraft, finish, setTool } from './drawing.js';
import { deleteSelection, duplicate } from './editing.js';
import { panel } from './panel.js';
import { openFile, save } from './files.js';
import { openHelp } from './help.js';
import { clearMeasure } from './measure.js';

export function initKeyboard() {
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    const cm = e.ctrlKey || e.metaKey;
    if (cm && k === 's') {
      e.preventDefault();
      return save(e.shiftKey);
    }
    if (cm && k === 'o') {
      e.preventDefault();
      return openFile();
    }
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t.matches('input:not([type=checkbox]):not([type=range]):not([type=color]),select,textarea')) {
      if (k === 'enter' && t.tagName === 'INPUT') t.blur();
      return;
    }
    if (cm && k === 'z') {
      e.preventDefault();
      return e.shiftKey ? redo() : undo();
    }
    if (cm && k === 'y') {
      e.preventDefault();
      return redo();
    }
    if (cm && k === 'd') {
      e.preventDefault();
      return duplicate();
    }
    if (cm && k === 'a') {
      e.preventDefault();
      sel.clear();
      for (const [o] of editable()) sel.add(o.id);
      panel();
      return dirtyGlobe();
    }
    if (cm || e.altKey) return;
    if (e.key === '?') return openHelp();
    if (k === ' ' && (t === globeCanvas || t === document.body)) {
      e.preventDefault();
      state.spaceHeld = true;
      return;
    }
    if (k === 'enter') {
      if (state.draft) {
        e.preventDefault();
        finish();
      }
      return;
    }
    if (k === 'escape') {
      if (state.draft) cancelDraft();
      else if (state.imgPlace) setPlacing(false);
      else if (state.measure) clearMeasure();
      else if (vsel.size) vsel.clear();
      else if (sel.size) sel.clear();
      else setTool('select');
      panel();
      return dirtyGlobe();
    }
    if (k === 'delete' || k === 'backspace') {
      e.preventDefault();
      if (state.tool === 'measure') return clearMeasure();
      return deleteSelection();
    }
    if (t === globeCanvas && k.startsWith('arrow')) {
      e.preventDefault();
      const s = 8 / state.view.zoom;
      if (k === 'arrowleft') state.view.lon -= s;
      if (k === 'arrowright') state.view.lon += s;
      if (k === 'arrowup') state.view.lat = Math.min(90, state.view.lat + s);
      if (k === 'arrowdown') state.view.lat = Math.max(-90, state.view.lat - s);
      return dirtyGlobe();
    }
    for (const n in TOOLS) if (TOOLS[n][1].toLowerCase() === k) return setTool(n);
  });
  addEventListener('keyup', (e) => {
    if (e.key === ' ') state.spaceHeld = false;
  });
  addEventListener('blur', () => (state.spaceHeld = false));
}
