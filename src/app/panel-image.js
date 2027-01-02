/* The Image tab of the side panel, and loading a background image. */
import { clamp, wrap180 } from '../core/vector.js';
import { PROJ } from '../core/projections.js';
import { boxOf } from '../core/raster.js';
import { state } from './state.js';
import { $, el, toast, uid } from './dom.js';
import { IMAGE, imgSrc } from './document.js';
import { commit } from './history.js';
import { imageChanged } from './caches.js';
import { setPlacing } from './image-place.js';
import { btn, head, live, panel, row } from './panel.js';
import { projFields } from './panel-map.js';

const r2 = (x) => Math.round(x * 100) / 100;
/* Projections a part of a map can be in */
export const PART_PROJ = ['stereo', 'laea', 'aeqd', 'equirect'];
/* Places a part of a map, id wide degrees across, centred on lon, lat, keeping the picture's proportions */
function partAt(id, lon, lat, wide, img) {
  const k = img ? img.h / img.w : 0.75;
  const hh = Math.min(80, (wide * k) / 2);
  const lo = clamp(lat - hh, -90, 90 - 2 * hh);
  return {
    id,
    lon: r2(lon),
    lat: r2(lat),
    width: r2(wide),
    west: r2(wrap180(lon - wide / 2)),
    east: r2(wrap180(lon + wide / 2)),
    south: r2(lo),
    north: r2(lo + 2 * hh),
  };
}
/* With the proportions kept, South follows from the other edges: a degree takes as many pixels across as down */
function fitSouth(I) {
  if (!I.part || I.id !== 'equirect' || !I.aspect || !state.img) return;
  I.south = r2(Math.max(-90, I.north - (boxOf(I).span * state.img.h) / state.img.w));
}
function partFields(B, I) {
  const local = I.id !== 'equirect';
  B.append(
    row(
      'Projection',
      live(
        () => I.id,
        (v) => {
          // keep the part where it is, about as large
          const L = I.id !== 'equirect';
          const b = boxOf(I);
          const c = L ? [I.lon, I.lat] : [wrap180(I.west + b.span / 2), (I.north + I.south) / 2];
          Object.assign(I, partAt(v, c[0], c[1], L ? I.width : b.span, state.img));
          if (L) I.spin = 0;
        },
        'select',
        {
          opts: PART_PROJ.map((k) => [k, PROJ[k].n]),
          after: () => imageChanged(),
          rebuild: true,
        },
      ),
    ),
    el(
      'p',
      { class: 'note' },
      local
        ? 'A local map, drawn flat: stereographic keeps its shapes, the others its areas or its distances from the center. Drag the image on the globe to move it, its corners to scale it and the round handle to turn it.'
        : 'A map with straight, evenly spaced lines of longitude and latitude. Drag the image on the globe to move it, and its corners to scale it.',
    ),
    el(
      'div',
      { class: 'btns' },
      btn(state.imgPlace ? 'Done' : 'Place on globe', () => (setPlacing(!state.imgPlace), panel()), {
        class: state.imgPlace ? 'pri' : '',
      }),
    ),
  );
  if (local) {
    for (const [l, k, a, b] of [
      ['Center longitude', 'lon', -180, 180],
      ['Center latitude', 'lat', -90, 90],
      ['Rotation', 'spin', -180, 180],
      ['Width (degrees)', 'width', 0.5, 180],
    ])
      B.append(
        row(
          l,
          live(
            () => I[k],
            (v) => (I[k] = v),
            'num',
            { min: a, max: b, step: 0.01, after: (done) => done && imageChanged() },
          ),
        ),
      );
    return;
  }
  const warn = el('p', { class: 'note', hidden: !(I.north <= I.south) }, 'North must be above South.');
  const F = {};
  const changed = () => {
    fitSouth(I);
    F.south.value = I.south;
    F.south.disabled = !!I.aspect;
    warn.hidden = I.north > I.south;
    imageChanged();
  };
  for (const [l, k, a] of [
    ['West', 'west', 180],
    ['East', 'east', 180],
    ['North', 'north', 90],
    ['South', 'south', 90],
  ])
    B.append(
      row(
        l,
        (F[k] = live(
          () => I[k],
          (v) => (I[k] = v),
          'num',
          { min: -a, max: a, step: 0.01, after: (done) => done && changed() },
        )),
      ),
    );
  B.append(
    row(
      'Keep proportions',
      live(
        () => I.aspect,
        (v) => (I.aspect = v),
        'check',
        { after: changed },
      ),
    ),
    warn,
  );
  F.south.disabled = !!I.aspect;
}
export function imageTab(B) {
  const I = state.doc.image;
  B.append(head('Background image'));
  if (!I) {
    B.append(
      el(
        'p',
        { class: 'note' },
        'Load a map to trace over: a whole map, in any projection this tool exports and cropped to its edges, or part of an equirectangular map, such as one continent.',
      ),
      el(
        'div',
        { class: 'btns' },
        btn('Load image', () => $('imgfile').click(), { class: 'pri' }),
      ),
    );
    return;
  }
  B.append(
    el(
      'p',
      { class: 'note' },
      state.img
        ? `${I.name}, ${state.img.w} × ${state.img.h} px`
        : `${I.name} is not in this file. Load it again to see it.`,
    ),
    row(
      'Show on globe',
      live(
        () => I.visible,
        (v) => (I.visible = v),
        'check',
      ),
    ),
    row(
      'Opacity',
      live(
        () => I.opacity,
        (v) => (I.opacity = v),
        'range',
        { min: 0, max: 1, step: 0.05 },
      ),
    ),
    row(
      'Store inside the JSON',
      live(
        () => I.embed,
        (v) => (I.embed = v),
        'check',
      ),
    ),
    head('What the image shows'),
    row(
      'Covers',
      live(
        () => (I.part ? 'part' : 'whole'),
        (v) => {
          I.part = v === 'part';
          if (I.part)
            Object.assign(I, partAt('stereo', state.view.lon, state.view.lat, 30, state.img), {
              spin: 0,
              aspect: true,
            });
          setPlacing(I.part);
        },
        'select',
        {
          opts: [
            ['whole', 'Whole map'],
            ['part', 'Part of a map'],
          ],
          after: () => imageChanged(),
          rebuild: true,
        },
      ),
    ),
  );
  if (I.part) partFields(B, I);
  else {
    B.append(head('Projection of the image'));
    projFields(B, I, imageChanged, true);
  }
  B.append(
    el(
      'div',
      { class: 'btns' },
      btn('Replace image', () => $('imgfile').click()),
      btn(
        'Remove',
        () => {
          setPlacing(false);
          state.doc.image = null;
          commit();
          imageChanged();
          panel();
        },
        { class: 'danger' },
      ),
    ),
  );
}
export async function loadImage(file) {
  if (!file) return;
  const url = await new Promise((r, j) => {
    const f = new FileReader();
    f.onload = () => r(f.result);
    f.onerror = j;
    f.readAsDataURL(file);
  }).catch(() => null);
  if (!url) return toast('That image could not be read.');
  const ref = uid('i');
  imgSrc[ref] = url;
  const o = state.doc.image;
  const img = {
    ...IMAGE,
    name: file.name,
    ref,
    ...partAt('equirect', 0, 0, 40),
    ...(o
      ? {
          id: o.id,
          lon: o.lon,
          lat: o.lat,
          spin: o.spin,
          pole: o.pole,
          radius: o.radius,
          double: !!o.double,
          part: o.part,
          west: o.west,
          east: o.east,
          south: o.south,
          north: o.north,
          width: o.width,
          aspect: o.aspect,
          opacity: o.opacity,
          embed: o.embed,
        }
      : {}),
  };
  state.doc.image = img;
  await imageChanged();
  if (state.img && state.img.ref === ref) {
    fitSouth(state.doc.image);
    imageChanged();
  }
  commit();
  state.tab = 'image';
  panel();
  setPlacing(state.doc.image.part);
}
