/* The dialog that asks how to place imported shapes. */
import { clamp, toLL } from '../core/vector.js';
import { PROJ } from '../core/projections.js';
import { state } from './state.js';
import { $, el, toast } from './dom.js';
import { commit, restore } from './history.js';
import { dirtyAll } from './views.js';
import { canDraw, setTool } from './drawing.js';
import { xfInfo } from './transform.js';
import { placeShapes } from './import-vector.js';
import { panel, row } from './panel.js';

export function importDialog(S, name) {
  const D = $('impd');
  const F = $('impf');
  const clean = name.replace(/\.(svg|geojson|json)$/i, '') || 'Imported';
  const o = {
    mode: S.geo || !S.pasted || S.cfg ? 'map' : 'art',
    cfg: S.cfg || { id: 'equirect', lon: 0, lat: 0, spin: 0, pole: 'vertex', radius: 90, double: false },
    box: 'page',
    deg: 40,
    target: S.groups.length > 1 ? 'groups' : 'new',
    join: true,
  };
  const pick = (ob, k, opts, re) =>
    el(
      'select',
      {
        onchange: (e) => {
          ob[k] = e.target.value;
          if (k === 'id' && PROJ[ob.id].t === 'azi') ob.radius = PROJ[ob.id].r;
          if (re) draw();
        },
      },
      opts.map(([v, n]) => el('option', { value: v, selected: v === ob[k] }, n)),
    );
  const num = (ob, k, a, b) => {
    const i = el('input', {
      type: 'number',
      step: 'any',
      onchange: (e) => {
        ob[k] = clamp(+e.target.value || 0, a, b);
        e.target.value = ob[k];
      },
    });
    i.value = ob[k];
    return i;
  };
  const draw = () => {
    F.replaceChildren(
      el(
        'p',
        { class: 'note' },
        `${S.shapes.length.toLocaleString()} ${S.shapes.length === 1 ? 'shape' : 'shapes'} found in ${name === 'Pasted' ? 'the clipboard' : name}.`,
      ),
    );
    const d = PROJ[o.cfg.id];
    if (!S.geo)
      F.append(
        row(
          'Treat it as',
          pick(
            o,
            'mode',
            [
              ['art', 'Artwork to place'],
              ['map', 'A flat map'],
            ],
            true,
          ),
        ),
      );
    if (o.mode === 'art')
      F.append(
        row('Size (degrees)', num(o, 'deg', 0.1, 300)),
        el(
          'p',
          { class: 'note' },
          'Placed at the center of the globe view. You can move, scale and rotate it afterwards.',
        ),
      );
    else if (!S.geo) {
      F.append(
        row(
          'Projection',
          pick(
            o.cfg,
            'id',
            Object.keys(PROJ).map((i) => [i, PROJ[i].n]),
            true,
          ),
        ),
        row(
          'Map edges are',
          pick(o, 'box', [
            ['page', 'The page edges'],
            ['art', 'The artwork edges'],
          ]),
        ),
      );
      if (d.t === 'poly')
        F.append(
          row(
            'Pole at',
            pick(o.cfg, 'pole', [
              ['vertex', 'Vertex'],
              ['face', 'Face'],
            ]),
          ),
        );
      F.append(
        row('Center latitude', num(o.cfg, 'lat', -90, 90)),
        row('Center longitude', num(o.cfg, 'lon', -180, 180)),
        row('Spin', num(o.cfg, 'spin', -180, 180)),
      );
      if (d.t === 'azi')
        F.append(
          row(
            'Double hemisphere',
            el('input', {
              type: 'checkbox',
              checked: !!o.cfg.double,
              onchange: (e) => {
                o.cfg.double = e.target.checked;
                draw();
              },
            }),
          ),
        );
      if (d.t === 'azi' && o.cfg.id !== 'ortho' && !o.cfg.double)
        F.append(row('Radius (degrees)', num(o.cfg, 'radius', 5, d.max)));
    }
    F.append(
      row(
        'Put it in',
        pick(o, 'target', [
          ['new', 'A new layer'],
          ...(S.groups.length > 1 ? [['groups', `${S.groups.length} layers, by group`]] : []),
          ['active', 'The active layer'],
        ]),
      ),
      row(
        'Join matching points',
        el('input', { type: 'checkbox', checked: o.join, onchange: (e) => (o.join = e.target.checked) }),
      ),
    );
  };
  draw();
  $('impgo').onclick = () => {
    if (document.activeElement) document.activeElement.blur();
    if (o.target === 'active' && !canDraw()) return;
    D.close();
    let r;
    try {
      r = placeShapes(S, o, clean);
    } catch (e) {
      console.error(e);
      restore(state.lastSnapshot);
      return toast('The import failed on this file.');
    }
    if (!r.objs) {
      restore(state.lastSnapshot);
      return toast('Nothing fell inside the map. Check the projection and map edges.');
    }
    commit();
    state.tab = 'layers';
    setTool('select');
    panel();
    const c = xfInfo();
    if (c && o.mode === 'map') {
      const q = toLL(c.c);
      state.view.lon = q[0];
      state.view.lat = q[1];
    }
    dirtyAll();
    toast(
      `Imported ${r.objs} ${r.objs === 1 ? 'object' : 'objects'}.` +
        (r.holes
          ? ` ${r.holes} ${r.holes === 1 ? 'hole became a shape' : 'holes became shapes'} in the background color.`
          : '') +
        (r.skipped ? ` ${r.skipped} points or shapes outside the map were skipped.` : ''),
    );
  };
  D.showModal();
}
