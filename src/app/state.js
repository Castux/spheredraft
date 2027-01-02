/* Shared mutable state. Other modules read and write fields of `state` directly. */

export const state = {
  doc: null, // the document; this is what gets saved. See docs/file-format.md
  activeLayerId: null, // new shapes go here
  lastSnapshot: '', // JSON of the last committed document, used by undo

  tool: 'select',
  draft: null, // shape being drawn: {type, pts, free?, cont?}
  view: { lon: 0, lat: 20, zoom: 1 }, // globe camera
  flat: { zoom: 1, x: 0, y: 0 }, // flat map zoom and pan
  tab: 'layers',

  hover: null, // world vector under the pointer, in either view
  cursor: null, // snapped pointer position while drawing: {v, kind?}
  drag: null, // pointer gesture in progress on the globe; every field is described in app/pointer-globe.js
  marquee: null, // [x0, y0, x1, y1] of the box selection
  spaceHeld: false,
  globeMoving: false, // true while rotating or zooming: draw faster, coarser
  flatMoving: false,

  globeView: null, // {P, T, w, h} of the last globe drawing
  flatView: null, // same for the flat map
  img: null, // decoded background image: {ref, w, h, data, sampler, view}: view is the fast sampler for the screen
  imgPlace: false, // moving and scaling part of a map on the globe, see app/image-place.js

  fileHandle: null, // open file, where the File System Access API exists
  dirty: false,
  db: null, // IndexedDB for autosave, null when unavailable
  measure: null, // the measuring tool's points, see app/measure.js
  ready: false, // startup has finished: the last session or the Earth example is loaded
};
/* Selected object ids, and selected point ids within them */

export const sel = new Set();
export const vsel = new Set();
export const snapOpt = { points: true, edges: true, grid: false, gridWhat: 'both', link: true };
