/* The side panel: shared form helpers, and panel(), which rebuilds the tab from state. */
import { clamp } from '../core/vector.js';
import { state } from './state.js';
import { $, el } from './dom.js';
import { commit } from './history.js';
import { dirtyAll } from './views.js';
import { measureBar } from './measure.js';
import { setPlacing } from './image-place.js';
import { layersTab } from './panel-layers.js';
import { mapTab } from './panel-map.js';
import { imageTab } from './panel-image.js';

export const row = (label, ...c) => el('label', { class: 'row' }, el('span', {}, label), ...c);
export function live(get, set, kind, o = {}) {
  // builds a bound input
  const up = (e, done) => {
    let v =
      kind === 'check'
        ? e.target.checked
        : kind === 'num' || kind === 'range'
          ? +e.target.value
          : e.target.value;
    if (kind === 'num') {
      if (e.target.value === '' || !isFinite(v)) {
        if (done) e.target.value = get();
        return;
      }
      if ((o.min != null && v < o.min) || (o.max != null && v > o.max)) {
        if (!done) return;
        v = clamp(v, o.min ?? v, o.max ?? v);
        e.target.value = v;
      }
      if (o.int) v = Math.round(v);
    }
    set(v);
    if (o.after) o.after(done);
    dirtyAll();
    if (done) commit();
  };
  if (kind === 'select')
    return el(
      'select',
      {
        onchange: (e) => {
          set(e.target.value);
          if (o.after) o.after(true);
          commit();
          if (o.rebuild) panel();
        },
      },
      o.opts.map(([v, n]) => el('option', { value: v, selected: v === get() }, n)),
    );
  if (kind === 'check')
    return el('input', {
      type: 'checkbox',
      checked: !!get(),
      onchange: (e) => {
        up(e, true);
        if (o.rebuild) panel();
      },
    });
  const i = el('input', {
    type: kind === 'num' ? 'number' : kind,
    oninput: (e) => up(e, false),
    onchange: (e) => up(e, true),
  });
  for (const a of ['min', 'max', 'step']) if (o[a] != null) i[a] = o[a];
  i.value = get();
  return i;
}
export const btn = (t, f, o = {}) => el('button', { type: 'button', onclick: f, ...o }, t);
export const head = (t) => el('h3', {}, t);
export const subhead = (t) => el('h4', {}, t);
export function panel() {
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.p === state.tab);
  const B = $('body');
  const sc = B.scrollTop;
  B.replaceChildren();
  if (state.tab !== 'image') setPlacing(false);
  (state.tab === 'layers' ? layersTab : state.tab === 'map' ? mapTab : imageTab)(B);
  B.scrollTop = sc;
  $('docname').value = state.doc.name;
  measureBar();
}
