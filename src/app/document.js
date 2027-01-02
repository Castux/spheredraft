/* The document model: defaults, lookups and point access.
   Styles belong to layers: every object on a layer looks the same. */
import { RAD, clamp, dot, norm } from '../core/vector.js';
import { ellipseRing } from '../core/arcs.js';
import { state } from './state.js';
import { uid } from './dom.js';

export const STYLE = {
  stroke: true,
  color: '#4a3b28',
  width: 1.5,
  opacity: 1,
  dash: 'solid',
  cap: 'round',
  join: 'round',
  fill: true,
  fillColor: '#efd998',
  fillOpacity: 1,
  pattern: 'solid',
  showMarker: true,
  marker: 'circle',
  markerSize: 7,
  markerColor: '#1d2b36',
  showName: true,
  font: 'sans',
  fontSize: 13,
  fontColor: '#1d2b36',
  bold: false,
  italic: false,
  spacing: 0,
  halo: true,
  haloColor: '#ffffff',
};
export const OUT = {
  id: 'ico',
  lon: 0,
  lat: 0,
  spin: 0,
  pole: 'vertex',
  radius: 90,
  double: false,
  outline: true,
  folds: true,
  sea: true,
  image: true,
  drawing: true,
  labelsInside: true, // move labels that would cross the map's edge; off: draw them whole, past the edge
  grid: 'hex',
  gridSolid: 'match',
  gridN: 8,
  gridCols: 36,
  gridColor: '#1d2b36',
  gridWidth: 0.6,
  gridOpacity: 0.45,
  gridUnder: false,
  grat: false,
  gratLat: 15,
  gratLon: 15,
  gratEquator: true,
  gratColor: '#2f6f8f',
  gratWidth: 0.6,
  gratOpacity: 0.6,
  width: 4096,
  margin: 0,
  transparent: true,
};
export const IMAGE = {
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
// allowed values of the option fields, for loading and for the panel
export const CAPS = ['round', 'butt', 'square'];
export const JOINS = ['round', 'miter', 'bevel'];
export const PATTERNS = ['solid', 'hatch', 'cross', 'dots'];
export const GRIDS = ['none', 'hex', 'hexflat', 'tri', 'square'];
export const GRID_SOLIDS = ['match', 'ico', 'octa', 'tetra'];
export const layer = (name, style) => ({
  id: uid('L'),
  name,
  visible: true,
  locked: false,
  opacity: 1,
  style: { ...STYLE, ...style },
  objects: [],
});
export const newDoc = () => ({
  format: 'spheredraft',
  version: 1,
  name: 'Untitled world',
  background: '#cfe3ea',
  sphereRadius: 6371, // for measuring, in any unit: 6371 gives kilometers on the Earth
  image: null,
  points: {},
  layers: [layer('Land'), layer('Rivers', { color: '#3a7ca5', width: 2, fill: false }), layer('Places')],
  output: { ...OUT },
  view: { lon: 0, lat: 20 },
});
export const imgSrc = {};
export const layerOf = (id) => state.doc.layers.find((l) => l.objects.some((o) => o.id === id));
export const objOf = (id) => {
  for (const l of state.doc.layers) for (const o of l.objects) if (o.id === id) return o;
};
export const actLayer = () =>
  state.doc.layers.find((l) => l.id === state.activeLayerId) ||
  ((state.activeLayerId = state.doc.layers[state.doc.layers.length - 1].id),
  state.doc.layers[state.doc.layers.length - 1]);
export const getPoint = (id) => state.doc.points[id];
export const addPoint = (v) => {
  const id = uid('p');
  state.doc.points[id] = norm(v);
  return id;
};
export const isPoly = (o) => o.type === 'polygon';
export const isPath = (o) => o.type === 'line' || o.type === 'polygon';
export const isCircle = (o) => o.type === 'circle';
/* A circle's radii and rotation, in radians. Stored in degrees; an ellipse also has radius2, across
   radius, and rotation, the direction of radius counterclockwise from east. */
export const radiiOf = (o) => [o.radius * RAD, (o.radius2 ?? o.radius) * RAD, (o.rotation || 0) * RAD];
export const isEllipse = (o) => isCircle(o) && o.radius2 != null && o.radius2 !== o.radius;
/* A circle's outline, as world vectors */
export const circleOf = (o) => ellipseRing(getPoint(o.pts[0]), ...radiiOf(o));
/* Limits of a circle's radius, in degrees, and the nearest allowed radius */
export const RADIUS_MAX = 179.9;
export const RADIUS_MIN = 1e-4;
export const clampRadius = (deg) => clamp(deg, RADIUS_MIN, RADIUS_MAX);
/* A line's or polygon's edges, as [a, b] pairs of point ids */
export const edgesOf = (o) => {
  const e = [];
  for (let i = 0; i + 1 < o.pts.length; i++) e.push([o.pts[i], o.pts[i + 1]]);
  if (isPoly(o)) e.push([o.pts[o.pts.length - 1], o.pts[0]]);
  return e;
};
/* Exactly opposite points have no great circle between them, so no edge may join them */
export const antipodal = (a, b) => dot(a, b) < -0.999998;
export function* editable() {
  for (const l of state.doc.layers) if (l.visible && !l.locked) for (const o of l.objects) yield [o, l];
}
