/* JSON save and load, validation, and autosave in IndexedDB. */
import { clamp, norm } from '../core/vector.js';
import { PROJ } from '../core/projections.js';
import { sel, state, vsel } from './state.js';
import { $, toast, uid } from './dom.js';
import { OUT, STYLE, imgSrc, layer, newDoc } from './document.js';
import { redoStack, round9, setDirty, snapshot, undoStack } from './history.js';
import { imageChanged } from './caches.js';
import { DASH, FONTS, MARK } from './scene.js';
import { draftBar } from './drawing.js';
import { PART_PROJ, panel } from './panel.js';
import { download, slug } from './export.js';

export function toJSON() {
  const d = JSON.parse(snapshot());
  d.view = { lon: round9(state.view.lon), lat: round9(state.view.lat) };
  for (const p in d.points) d.points[p] = d.points[p].map(round9);
  if (d.image && d.image.embed && imgSrc[d.image.ref]) d.image.src = imgSrc[d.image.ref];
  if (d.image) delete d.image.ref;
  return JSON.stringify(d, null, 1).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (m, a) =>
    a.length > 400000 ? m : '[' + a.replace(/\s*\n\s*/g, ' ') + ']',
  );
}
export function parseDoc(text) {
  // validates, so a damaged or foreign file cannot half-load
  const d = JSON.parse(text);
  if (!d || d.format !== 'spheredraft' || !Array.isArray(d.layers) || typeof d.points !== 'object')
    throw Error('format');
  if (d.version > 1) throw Error('version');
  const N = newDoc();
  const col = (c, f) => (/^#[0-9a-f]{6}$/i.test(c) ? c : f);
  const like = (src, ref) => {
    const r = {};
    for (const k in ref)
      if (
        src &&
        k in src &&
        typeof src[k] === typeof ref[k] &&
        (typeof src[k] !== 'number' || isFinite(src[k]))
      )
        r[k] = /color$/i.test(k) ? col(src[k], ref[k]) : src[k];
    if (r.dash && !DASH[r.dash]) delete r.dash;
    if (r.marker && !(r.marker in MARK)) delete r.marker;
    if (r.font && !FONTS[r.font]) delete r.font;
    if (r.cap && !['round', 'butt', 'square'].includes(r.cap)) delete r.cap;
    if (r.join && !['round', 'miter', 'bevel'].includes(r.join)) delete r.join;
    if (r.pattern && !['solid', 'hatch', 'cross', 'dots'].includes(r.pattern)) delete r.pattern;
    return r;
  };
  N.name = String(d.name || 'Untitled world');
  N.background = col(d.background, N.background);
  if (+d.sphereRadius > 0 && isFinite(d.sphereRadius)) N.sphereRadius = +d.sphereRadius;
  N.points = Object.create(null);
  for (const p in d.points) {
    const v = d.points[p];
    if (
      Array.isArray(v) &&
      v.length === 3 &&
      v.every((x) => typeof x === 'number' && isFinite(x)) &&
      Math.hypot(...v) > 1e-9
    )
      N.points[p] = norm(v);
  }
  N.points = { ...N.points };
  const ids = new Set();
  const fresh = (id, p) => {
    id = typeof id === 'string' && id && !ids.has(id) ? id : uid(p);
    ids.add(id);
    return id;
  };
  let dropped = 0;
  N.layers = d.layers.map((l) => ({
    id: fresh(l.id, 'L'),
    name: String(l.name || 'Layer'),
    visible: l.visible !== false,
    locked: !!l.locked,
    opacity: typeof l.opacity === 'number' ? clamp(l.opacity, 0, 1) : 1,
    style: { ...STYLE, ...like(l.style, STYLE) },
    objects: (Array.isArray(l.objects) ? l.objects : []).flatMap((o) => {
      const pts = (Array.isArray(o.pts) ? o.pts : []).filter((p) => Object.hasOwn(N.points, p));
      const min = { polygon: 3, line: 2, poi: 1, circle: 1 }[o.type];
      const badRadius = o.type === 'circle' && !(o.radius > 0 && o.radius < 180);
      if (!min || pts.length < min || badRadius) {
        dropped++;
        return [];
      }
      const r = {
        id: fresh(o.id, 'o'),
        type: o.type,
        name: String(o.name || ''),
        pts: min === 1 ? pts.slice(0, 1) : pts,
      };
      if (o.invert && o.type === 'polygon') r.invert = true;
      if (o.type === 'circle') {
        r.radius = o.radius;
        // an ellipse: a valid second radius, and its rotation if any
        if (o.radius2 > 0 && o.radius2 < 180 && o.radius2 !== o.radius) r.radius2 = o.radius2;
        if (Number.isFinite(o.rotation) && o.rotation) r.rotation = o.rotation;
      }
      return [r];
    }),
  }));
  if (!N.layers.length) N.layers = [layer('Layer 1')];
  const O = (N.output = { ...OUT, ...like(d.output, OUT) });
  if (!PROJ[O.id]) O.id = 'ico';
  O.gridN = clamp(Math.round(O.gridN), 1, 60);
  O.gridCols = clamp(Math.round(O.gridCols), 4, 360);
  O.width = clamp(Math.round(O.width), 200, 12000);
  // Files from before 0.2 had one step for both directions
  const step = d.output?.gratStep;
  if (typeof step === 'number' && d.output.gratLat === undefined) O.gratLat = O.gratLon = step;
  O.gratLat = clamp(O.gratLat, 1, 90);
  O.gratLon = clamp(O.gratLon, 1, 180);
  O.radius = clamp(O.radius, 5, 180);
  if (!['none', 'hex', 'hexflat', 'tri', 'square'].includes(O.grid)) O.grid = 'none';
  if (!['match', 'ico', 'octa', 'tetra'].includes(O.gridSolid)) O.gridSolid = 'match';
  if (d.image) {
    const D = {
      name: 'Image',
      id: 'equirect',
      lon: 0,
      lat: 0,
      spin: 0,
      pole: 'vertex',
      radius: 90,
      double: false,
      part: false,
      west: -10,
      east: 30,
      south: 30,
      north: 60,
      width: 30,
      aspect: true,
      opacity: 1,
      visible: true,
      embed: true,
    };
    const I = { ...D, ...like(d.image, D), ref: uid('i') };
    I.south = clamp(I.south, -90, 90);
    I.north = clamp(I.north, -90, 90);
    if (!PROJ[I.id]) I.id = 'equirect';
    if (I.part && !PART_PROJ.includes(I.id)) I.id = 'stereo';
    I.width = clamp(I.width, 0.5, 180);
    if (typeof d.image.src === 'string' && /^data:image\//.test(d.image.src)) imgSrc[I.ref] = d.image.src;
    N.image = I;
  }
  if (d.view) N.view = { lon: +d.view.lon || 0, lat: clamp(+d.view.lat || 0, -90, 90) };
  return { d: N, dropped };
}
export function loadDoc(d, handle) {
  state.doc = d;
  state.draft = null;
  draftBar();
  sel.clear();
  vsel.clear();
  state.activeLayerId = state.doc.layers[0].id;
  undoStack.length = redoStack.length = 0;
  state.lastSnapshot = snapshot();
  state.view = { lon: state.doc.view.lon, lat: state.doc.view.lat, zoom: 1 };
  state.flat = { zoom: 1, x: 0, y: 0 };
  state.fileHandle = handle || null;
  state.img = null;
  imageChanged();
  setDirty(false);
  panel();
}
export const canDiscard = () =>
  !state.dirty ||
  !state.doc.layers.some((l) => l.objects.length) ||
  confirm('Your latest changes are not saved to a file. Continue without saving?');
export async function readFile(f, handle) {
  try {
    const r = parseDoc(await f.text());
    loadDoc(r.d, handle);
    autosave();
    if (r.dropped) toast(`${r.dropped} damaged objects were skipped.`);
  } catch (e) {
    toast(
      e.message === 'version'
        ? 'This file was made by a newer version of the tool.'
        : 'This is not a map file from this tool.',
    );
  }
}
export async function openFile() {
  if (!canDiscard()) return;
  if (window.showOpenFilePicker) {
    try {
      const [h] = await showOpenFilePicker({
        types: [{ description: 'Map JSON', accept: { 'application/json': ['.json'] } }],
      });
      return readFile(await h.getFile(), h);
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  $('jsonfile').click();
}
export async function save(as) {
  if (state.draft) return toast('Finish or cancel the shape you are drawing first.');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const text = toJSON();
  if (window.showSaveFilePicker) {
    try {
      if (!state.fileHandle || as)
        state.fileHandle = await showSaveFilePicker({
          suggestedName: slug() + '.json',
          types: [{ description: 'Map JSON', accept: { 'application/json': ['.json'] } }],
        });
      const w = await state.fileHandle.createWritable();
      await w.write(text);
      await w.close();
      setDirty(false);
      return toast('Saved ' + state.fileHandle.name);
    } catch (e) {
      if (e.name === 'AbortError') return;
      if (state.fileHandle && !as && e.name !== 'SecurityError') {
        return toast('Could not write to the file. Use Save as to pick another place.');
      }
      state.fileHandle = null;
    }
  }
  download(new Blob([text], { type: 'application/json' }), slug() + '.json');
  setDirty(false);
  toast('Downloaded ' + slug() + '.json');
}
let storedImg = null;
export const openDB = () =>
  new Promise((r) => {
    try {
      const q = indexedDB.open('spheredraft', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('s');
      q.onsuccess = () => r(q.result);
      q.onerror = () => r(null);
    } catch (e) {
      r(null);
    }
  });
export function autosave() {
  clearTimeout(autosave.t);
  autosave.t = setTimeout(() => {
    if (!state.db) return;
    try {
      const t = state.db.transaction('s', 'readwrite');
      const s = t.objectStore('s');
      const ref = state.doc.image && state.doc.image.ref;
      s.put(snapshot(), 'doc');
      if (ref !== storedImg) {
        ref && imgSrc[ref] ? s.put({ ref, src: imgSrc[ref] }, 'img') : s.delete('img');
        storedImg = ref;
      }
    } catch (e) {}
  }, 800);
}
export const dbGet = (k) =>
  new Promise((r) => {
    try {
      const q = state.db.transaction('s').objectStore('s').get(k);
      q.onsuccess = () => r(q.result);
      q.onerror = () => r(null);
    } catch (e) {
      r(null);
    }
  });
