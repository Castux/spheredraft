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
import { labelAt, layerItems, ringOf } from './app/scene.js';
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
import { initMeasure } from './app/measure.js';
import { initToolbar } from './app/toolbar.js';
import EARTH from '../examples/earth.json?raw';

/* Nothing drawn or loaded since the page opened */
const untouched = () =>
  state.lastSnapshot === history.snapshot() && !history.undoStack.length && !state.draft;
/* Returns whether the last session came back */
async function restoreAutosave() {
  state.db = await files.openDB();
  if (!state.db) return false;
  const text = await files.dbGet('doc');
  if (!text || !untouched()) return false;
  try {
    const storedRef = JSON.parse(text).image?.ref;
    const image = await files.dbGet('img');
    const { d } = files.parseDoc(text);
    if (!d.layers.some((l) => l.objects.length) && !d.image) return false;
    if (d.image && image && image.ref === storedRef) documentModel.imgSrc[d.image.ref] = image.src;
    files.loadDoc(d);
    history.setDirty(true);
    toast('Restored your last session.');
    return true;
  } catch (e) {
    console.warn('Autosave could not be restored', e);
    return false;
  }
}
/* The last session if there is one, otherwise the Earth example */
async function start() {
  if (!(await restoreAutosave()) && untouched()) files.loadDoc(files.parseDoc(EARTH).d);
  state.ready = true;
}

state.doc = documentModel.newDoc();
state.activeLayerId = state.doc.layers[0].id;
initPointerGlobe();
initPointerFlat();
initKeyboard();
initMeasure();
initClipboard();
initToolbar();
state.lastSnapshot = history.snapshot();
drawing.setTool('select');
history.setDirty(false);
panel();
views.dirtyAll();
start();

/* Handle for the console and the browser tests: open the page with #debug */
if (import.meta.env.DEV || location.hash === '#debug') {
  window.sd = {
    state,
    ringOf,
    layerItems,
    labelAt,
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
