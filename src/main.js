import './styles.css';
import * as vector from './core/vector.js';
import * as arcs from './core/arcs.js';
import * as projections from './core/projections.js';
import * as raster from './core/raster.js';
import { state, sel, vsel } from './app/state.js';
import { toast } from './app/dom.js';
import * as documentModel from './app/document.js';
import * as history from './app/history.js';
import * as caches from './app/caches.js';
import { layerItems, ringOf } from './app/scene.js';
import * as views from './app/views.js';
import * as picking from './app/picking.js';
import * as drawing from './app/drawing.js';
import * as transform from './app/transform.js';
import * as editing from './app/editing.js';
import * as importVector from './app/import-vector.js';
import * as exporting from './app/export.js';
import * as files from './app/files.js';
import { panel } from './app/panel.js';
import { initClipboard } from './app/clipboard.js';
import { initPointerGlobe } from './app/pointer-globe.js';
import { initPointerFlat } from './app/pointer-flat.js';
import { initKeyboard } from './app/keyboard.js';
import { initToolbar } from './app/toolbar.js';

async function restoreAutosave() {
  state.db = await files.openDB();
  if (!state.db) return;
  const text = await files.dbGet('doc');
  const untouched = () =>
    state.lastSnapshot === history.snapshot() && !history.undoStack.length && !state.draft;
  if (!text || !untouched()) return;
  try {
    const storedRef = JSON.parse(text).image?.ref;
    const image = await files.dbGet('img');
    const { d } = files.parseDoc(text);
    if (!d.layers.some((l) => l.objects.length) && !d.image) return;
    if (d.image && image && image.ref === storedRef) documentModel.imgSrc[d.image.ref] = image.src;
    files.loadDoc(d);
    history.setDirty(true);
    toast('Restored your last session.');
  } catch (e) {
    console.warn('Autosave could not be restored', e);
  }
}

state.doc = documentModel.newDoc();
state.activeLayerId = state.doc.layers[0].id;
initPointerGlobe();
initPointerFlat();
initKeyboard();
initClipboard();
initToolbar();
state.lastSnapshot = history.snapshot();
drawing.setTool('select');
history.setDirty(false);
panel();
views.dirtyAll();
restoreAutosave();

/* Handle for the console and the browser tests: open the page with #debug */
if (import.meta.env.DEV || location.hash === '#debug') {
  window.sd = {
    state,
    ringOf,
    layerItems,
    sel,
    vsel,
    panel,
    ...vector,
    ...arcs,
    ...projections,
    ...raster,
    ...documentModel,
    ...history,
    ...caches,
    ...views,
    ...picking,
    ...drawing,
    ...transform,
    ...editing,
    ...importVector,
    ...exporting,
    ...files,
  };
}
