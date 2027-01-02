/* Header buttons, tool strip, zoom buttons, snapping options, drag and drop. */
import { snapOpt, state } from './state.js';
import { $, toast } from './dom.js';
import { newDoc } from './document.js';
import { commit, redo, undo } from './history.js';
import { dirtyAll, dirtyFlat, flatCanvas, globeCanvas } from './views.js';
import { cancelDraft, finish, popDraft, setTool } from './drawing.js';
import { importText, isSVG } from './import-vector.js';
import { setZoom } from './pointer-globe.js';
import { zoomFlat } from './pointer-flat.js';
import { panel } from './panel.js';
import { loadImage } from './panel-image.js';
import { autosave, canDiscard, loadDoc, openFile, readFile, save } from './files.js';
import { openHelp } from './help.js';

export function initToolbar() {
  $('new').onclick = () => {
    if (canDiscard()) {
      loadDoc(newDoc());
      autosave();
    }
  };
  $('open').onclick = openFile;
  $('save').onclick = () => save(false);
  $('saveas').onclick = () => save(true);
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('help').onclick = openHelp;
  $('docname').onchange = (e) => {
    state.doc.name = e.target.value.trim() || 'Untitled world';
    commit();
    panel();
  };
  $('jsonfile').onchange = (e) => {
    if (e.target.files[0]) readFile(e.target.files[0]);
    e.target.value = '';
  };
  $('import').onclick = () => {
    if (state.draft) return toast('Finish or cancel the shape you are drawing first.');
    $('vecfile').click();
  };
  $('vecfile').onchange = (e) => {
    const f = e.target.files[0];
    if (f) f.text().then((t) => importText(t, f.name));
    e.target.value = '';
  };
  $('imgfile').onchange = (e) => {
    loadImage(e.target.files[0]);
    e.target.value = '';
  };
  $('tools').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (b) setTool(b.dataset.t);
  });
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]');
    if (b) {
      state.tab = b.dataset.p;
      panel();
      $('body').scrollTop = 0;
    }
  });
  $('dfin').onclick = finish;
  $('dpop').onclick = popDraft;
  $('dcan').onclick = cancelDraft;
  $('gin').onclick = () => setZoom(state.view.zoom * 1.4);
  $('gout').onclick = () => setZoom(state.view.zoom / 1.4);
  $('gfit').onclick = () => setZoom(1);
  $('fin').onclick = () => zoomFlat(1.4);
  $('fout').onclick = () => zoomFlat(1 / 1.4);
  $('ffit').onclick = () => {
    state.flat = { zoom: 1, x: 0, y: 0 };
    dirtyFlat();
  };
  for (const k of ['points', 'edges', 'grid', 'link']) {
    const c = $('s-' + k);
    c.checked = snapOpt[k];
    c.onchange = () => {
      snapOpt[k] = c.checked;
      if (k === 'grid' && c.checked && state.doc.output.grid === 'none')
        toast('Turn on a grid in the Map tab to snap to it.');
    };
  }
  $('s-what').onchange = (e) => (snapOpt.gridWhat = e.target.value);
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (isSVG(f) || /\.geojson$/i.test(f.name)) f.text().then((t) => importText(t, f.name));
    else if (f.type.startsWith('image/')) loadImage(f);
    else if (canDiscard()) readFile(f);
  });
  addEventListener('beforeunload', (e) => {
    if (state.dirty && !state.db && state.doc.layers.some((l) => l.objects.length)) e.preventDefault();
  });
  new ResizeObserver(dirtyAll).observe(globeCanvas);
  new ResizeObserver(dirtyAll).observe(flatCanvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', dirtyAll);
  $('impcancel').onclick = () => $('impd').close();
}
