/* The side panel: Layers, Map and Image tabs. Rebuilt from state by panel(). */
import { DEG, RAD, clamp, fromLL, toLL } from '../core/vector.js';
import { PROJ } from '../core/projections.js';
import { boxOf } from '../core/raster.js';
import { sel, state, vsel } from './state.js';
import { $, el, toast, uid } from './dom.js';
import {
  actLayer,
  getPoint,
  imgSrc,
  isCircle,
  isEllipse,
  isPath,
  isPoly,
  layer,
  layerOf,
  objOf,
} from './document.js';
import { commit, round9 } from './history.js';
import { gridGeo, imageChanged, outProj } from './caches.js';
import { dirtyAll } from './views.js';
import { antipodal, badEdges } from './picking.js';
import { draftBar, setTool } from './drawing.js';
import { measureBar, measureText } from './measure.js';
import { setPlacing } from './image-place.js';
import {
  canMerge,
  canSplit,
  circleToPolygon,
  duplicate,
  mergeSelection,
  moveTo,
  removeObjects,
  reorder,
  splitSelection,
  unlink,
  usersOf,
} from './editing.js';
import { transformSel, xfIds } from './transform.js';
import { exportPNG, exportSVG } from './export.js';

export const row = (label, ...c) => el('label', { class: 'row' }, el('span', {}, label), ...c);
function live(get, set, kind, o = {}) {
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
const btn = (t, f, o = {}) => el('button', { type: 'button', onclick: f, ...o }, t);
const head = (t) => el('h3', {}, t);
const subhead = (t) => el('h4', {}, t);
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
function layersTab(B) {
  const list = el('div', { class: 'layers' });
  [...state.doc.layers].reverse().forEach((l) => {
    const i = state.doc.layers.indexOf(l);
    list.append(
      el(
        'div',
        {
          class: 'layer' + (l.id === state.activeLayerId ? ' on' : ''),
          onclick: (e) => {
            if (e.target.closest('button')) return;
            if (state.activeLayerId !== l.id) {
              state.activeLayerId = l.id;
              panel();
            }
          },
        },
        btn(
          l.visible ? '◉' : '○',
          () => {
            l.visible = !l.visible;
            commit();
            panel();
          },
          {
            title: l.visible ? 'Hide layer' : 'Show layer',
            ariaLabel: (l.visible ? 'Hide ' : 'Show ') + l.name,
            class: 'ic',
          },
        ),
        el('input', {
          value: l.name,
          ariaLabel: 'Layer name',
          onfocus: () => {
            if (state.activeLayerId !== l.id) {
              state.activeLayerId = l.id;
              for (const x of list.children) x.classList.toggle('on', x.contains(document.activeElement));
            }
          },
          onchange: (e) => {
            l.name = e.target.value || 'Layer';
            commit();
          },
        }),
        el('span', { class: 'n' }, String(l.objects.length)),
        btn(
          l.locked ? 'Unlock' : 'Lock',
          () => {
            l.locked = !l.locked;
            if (l.locked) for (const o of l.objects) sel.delete(o.id);
            commit();
            panel();
          },
          { class: 'sm' },
        ),
        btn(
          '↑',
          () => {
            if (i < state.doc.layers.length - 1) {
              state.doc.layers.splice(i, 1);
              state.doc.layers.splice(i + 1, 0, l);
              commit();
              panel();
            }
          },
          {
            class: 'ic',
            title: 'Move up',
            ariaLabel: 'Move layer up',
            disabled: i === state.doc.layers.length - 1,
          },
        ),
        btn(
          '↓',
          () => {
            if (i > 0) {
              state.doc.layers.splice(i, 1);
              state.doc.layers.splice(i - 1, 0, l);
              commit();
              panel();
            }
          },
          { class: 'ic', title: 'Move down', ariaLabel: 'Move layer down', disabled: i === 0 },
        ),
      ),
    );
  });
  const A = actLayer();
  B.append(
    head('Layers'),
    list,
    el(
      'div',
      { class: 'btns' },
      btn('Add layer', () => {
        const l = layer('Layer ' + (state.doc.layers.length + 1));
        state.doc.layers.push(l);
        state.activeLayerId = l.id;
        commit();
        panel();
      }),
      btn(
        'Delete layer',
        () => {
          state.doc.layers = state.doc.layers.filter((l) => l !== A);
          state.activeLayerId = state.doc.layers[state.doc.layers.length - 1].id;
          sel.clear();
          vsel.clear();
          commit();
          panel();
          if (A.objects.length)
            toast(`Deleted "${A.name}" and its ${A.objects.length} objects. Undo brings them back.`);
        },
        { disabled: state.doc.layers.length < 2 },
      ),
    ),
    row(
      'Layer opacity',
      live(
        () => A.opacity,
        (v) => (A.opacity = v),
        'range',
        { min: 0, max: 1, step: 0.05 },
      ),
    ),
    row(
      'Background color',
      live(
        () => state.doc.background,
        (v) => (state.doc.background = v),
        'color',
      ),
    ),
    Object.assign(
      row(
        'Sphere radius',
        live(
          () => state.doc.sphereRadius,
          (v) => (state.doc.sphereRadius = v),
          'num',
          { min: 1e-9, step: 'any', after: (done) => done && panel() },
        ),
      ),
      { title: 'For lengths and areas, in any unit. 6371 gives kilometers on the Earth.' },
    ),
  );
  const O = [...sel].map(objOf).filter(Boolean);
  if (O.length) {
    const one = O.length === 1 && O[0];
    const n = { polygon: 'Polygon', line: 'Polyline', poi: 'Point of interest', circle: 'Circle' };
    B.append(head(one ? n[one.type] : O.length + ' objects'));
    if (one) {
      B.append(
        row(
          'Name',
          el('input', {
            id: 'f-name',
            type: 'text',
            value: one.name || '',
            oninput: (e) => {
              one.name = e.target.value;
              dirtyAll();
            },
            onchange: commit,
          }),
        ),
      );
      const sh = one.pts.filter((p) => usersOf(p).length > 1).length;
      if (isPath(one))
        B.append(
          el(
            'p',
            { class: 'note' },
            `${one.pts.length} points${sh ? `, ${sh} shared` : ''}${vsel.size ? `, ${vsel.size} selected` : ''}`,
          ),
        );
    }
    if (O.some((o) => isPath(o) || isCircle(o)))
      B.append(el('p', { class: 'note', id: 'measures' }, measureText(O)));
    if (one && isCircle(one)) {
      const after = (done) => {
        if (!done) return;
        const m = $('measures');
        if (m) m.textContent = measureText(O);
      };
      // lengths in the unit of the sphere radius; a second radius unlike the first makes an ellipse
      const len = (label, k) =>
        row(
          label,
          live(
            () => Number(((one[k] ?? one.radius) * RAD * state.doc.sphereRadius).toPrecision(6)),
            (v) => {
              one[k] = clamp((v / state.doc.sphereRadius) * DEG, 1e-4, 179.9);
              if (one.radius2 === one.radius) delete one.radius2;
            },
            'num',
            { min: 0, step: 'any', after },
          ),
        );
      const seg = el('input', { type: 'number', min: 3, max: 1000, step: 1, value: 64 });
      B.append(
        len(isEllipse(one) ? 'First radius' : 'Radius', 'radius'),
        len('Second radius', 'radius2'),
        row(
          'Rotation (degrees)',
          live(
            () => Number((one.rotation || 0).toFixed(4)),
            (v) => {
              one.rotation = ((((v + 90) % 180) + 180) % 180) - 90;
              if (!one.rotation) delete one.rotation;
            },
            'num',
            { min: -360, max: 360, step: 'any' },
          ),
        ),
        row('Segments', seg),
        el(
          'div',
          { class: 'btns' },
          btn('Convert to polygon', () => {
            const n = Math.round(+seg.value);
            if (!(n >= 3 && n <= 1000)) return toast('Use 3 to 1000 segments.');
            circleToPolygon(one, n);
          }),
        ),
      );
    }
    if (one) {
      const pid = isPath(one) ? (vsel.size === 1 ? [...vsel][0] : null) : one.pts[0];
      if (pid && getPoint(pid)) {
        const q = toLL(getPoint(pid));
        const set = (a, b) => {
          const old = getPoint(pid);
          state.doc.points[pid] = fromLL(a, b);
          if (badEdges(new Set([pid]))) {
            state.doc.points[pid] = old;
            toast('That would place two neighbors exactly opposite each other.');
          }
        };
        B.append(
          row(
            'Latitude',
            live(
              () => round9(toLL(getPoint(pid))[1]).toFixed(4),
              (v) => set((q[0] = toLL(getPoint(pid))[0]), v),
              'num',
              { min: -90, max: 90, step: 'any' },
            ),
          ),
          row(
            'Longitude',
            live(
              () => q[0].toFixed(4),
              (v) => set(v, toLL(getPoint(pid))[1]),
              'num',
              { min: -180, max: 180, step: 'any' },
            ),
          ),
        );
      }
    }
    if (O.some(isPoly))
      B.append(
        row(
          'Fill the larger side',
          live(
            () => O.filter(isPoly).every((o) => o.invert),
            (v) =>
              O.filter(isPoly).forEach((o) => {
                if (v) o.invert = true;
                else delete o.invert;
              }),
            'check',
            { rebuild: true },
          ),
        ),
      );
    if (xfIds().size > 1 || O.some(isCircle)) {
      const pc = () => el('input', { type: 'number', value: '100', min: 1, max: 1000 });
      const a = pc();
      const sx = pc();
      const sy = pc();
      const b = el('input', { type: 'number', value: '0', min: -360, max: 360 });
      B.append(
        row('Scale by (%)', a),
        row('Stretch E-W (%)', sx),
        row('Stretch N-S (%)', sy),
        row('Rotate by (degrees)', b),
        el(
          'div',
          { class: 'btns' },
          btn('Apply', () => {
            const [k, kx, ky] = [a, sx, sy].map((i) => +i.value / 100);
            const t = +b.value;
            if (!(k > 0 && kx > 0 && ky > 0) || !isFinite(t)) return toast('Enter scales above 0.');
            transformSel(k, t, kx, ky);
          }),
        ),
      );
    }
    B.append(
      row(
        'On layer',
        el(
          'select',
          { onchange: (e) => moveTo(e.target.value) },
          state.doc.layers.map((l) =>
            el('option', { value: l.id, selected: l === layerOf(O[0].id) }, l.name),
          ),
        ),
      ),
      el(
        'div',
        { class: 'btns' },
        btn('To front', () => reorder(true)),
        btn('To back', () => reorder(false)),
        btn('Duplicate', duplicate),
        canMerge()
          ? btn('Merge', mergeSelection, {
              title: 'Join two polylines, or two polygons that overlap or share a border',
            })
          : null,
        canSplit() ? btn('Split', splitSelection, { title: splitHint }) : null,
        O.some((o) => o.pts.some((p) => usersOf(p).length > 1)) ? btn('Unlink points', unlink) : null,
        one && one.type === 'line'
          ? btn('Continue line', () => {
              setTool('line');
              state.draft = { type: 'line', pts: one.pts.slice(), cont: one.id };
              draftBar();
              dirtyAll();
            })
          : null,
        one && one.type === 'line' && one.pts.length > 2
          ? btn('Close to polygon', () => {
              if (antipodal(getPoint(one.pts[0]), getPoint(one.pts[one.pts.length - 1])))
                return toast('The ends are exactly opposite. Add a point first.');
              if (one.pts[0] === one.pts[one.pts.length - 1]) one.pts.pop();
              if (one.pts.length < 3) return;
              one.type = 'polygon';
              commit();
              panel();
            })
          : null,
        one && isPoly(one)
          ? btn('Open to line', () => {
              one.type = 'line';
              one.pts.push(one.pts[0]);
              delete one.invert;
              commit();
              panel();
            })
          : null,
        btn('Delete', () => removeObjects(new Set(sel)), { class: 'danger' }),
      ),
    );
  }
  styleSection(B, A);
}
const splitHint =
  'Polyline: at its selected point. Polygon: between two selected points, or along a polyline on the same layer that runs from border to border';
function styleSection(B, A) {
  const s = A.style;
  const f = (label, k, kind, o) =>
    row(
      label,
      live(
        () => s[k],
        (v) => (s[k] = v),
        kind,
        o,
      ),
    );
  // only what the layer holds; everything while it is empty
  const types = new Set(A.objects.map((o) => o.type));
  const has = (t) => !types.size || types.has(t);
  const op = (...a) => ({ opts: a.map((x) => [x, x[0].toUpperCase() + x.slice(1)]) });
  const re = { rebuild: true };
  B.append(head(`Style of layer "${A.name}"`));
  if (has('line') || has('polygon') || has('circle')) {
    B.append(subhead('Lines and shapes'), f('Line', 'stroke', 'check', re));
    if (s.stroke)
      B.append(
        f('Line color', 'color', 'color'),
        f('Line width', 'width', 'num', { min: 0, max: 60, step: 0.25 }),
        f('Line opacity', 'opacity', 'range', { min: 0, max: 1, step: 0.05 }),
        f('Dash', 'dash', 'select', {
          opts: [
            ['solid', 'Solid'],
            ['dash', 'Dashed'],
            ['dot', 'Dotted'],
            ['dashdot', 'Dash-dot'],
          ],
        }),
        f('Line ends', 'cap', 'select', op('round', 'butt', 'square')),
        f('Corners', 'join', 'select', op('round', 'miter', 'bevel')),
      );
  }
  if (has('polygon') || has('circle')) {
    B.append(f('Fill', 'fill', 'check', re));
    if (s.fill)
      B.append(
        f('Fill color', 'fillColor', 'color'),
        f('Fill opacity', 'fillOpacity', 'range', { min: 0, max: 1, step: 0.05 }),
        f('Pattern', 'pattern', 'select', {
          opts: [
            ['solid', 'Solid'],
            ['hatch', 'Hatch'],
            ['cross', 'Crosshatch'],
            ['dots', 'Dots'],
          ],
        }),
      );
  }
  if (!has('poi')) return;
  B.append(subhead('Points and labels'), f('Show point', 'showMarker', 'check', re));
  if (s.showMarker)
    B.append(
      f('Marker', 'marker', 'select', op('circle', 'square', 'diamond', 'triangle', 'star')),
      f('Marker size', 'markerSize', 'num', { min: 1, max: 80 }),
      f('Marker color', 'markerColor', 'color'),
    );
  B.append(f('Show name', 'showName', 'check', re));
  if (s.showName)
    B.append(
      f('Font', 'font', 'select', {
        opts: [
          ['sans', 'Sans-serif'],
          ['serif', 'Serif'],
          ['mono', 'Monospace'],
        ],
      }),
      f('Text size', 'fontSize', 'num', { min: 4, max: 200 }),
      f('Text color', 'fontColor', 'color'),
      f('Bold', 'bold', 'check'),
      f('Italic', 'italic', 'check'),
      f('Letter spacing', 'spacing', 'num', { min: 0, max: 60, step: 0.5 }),
    );
  if (s.showMarker || s.showName) {
    B.append(f('Halo', 'halo', 'check', re));
    if (s.halo) B.append(f('Halo color', 'haloColor', 'color'));
  }
}
function projFields(B, o, after, imgMode) {
  const g = {};
  for (const id in PROJ) (g[PROJ[id].g] = g[PROJ[id].g] || []).push(id);
  B.append(
    row(
      'Projection',
      el(
        'select',
        {
          id: imgMode ? 'imgproj' : 'outproj',
          onchange: (e) => {
            o.id = e.target.value;
            const d = PROJ[o.id];
            if (d.t === 'azi') o.radius = d.r;
            if (!imgMode) {
              state.flat = { zoom: 1, x: 0, y: 0 };
            }
            after();
            commit();
            panel();
          },
        },
        Object.keys(g).map((k) =>
          el(
            'optgroup',
            { label: k },
            g[k].map((i) => el('option', { value: i, selected: i === o.id }, PROJ[i].n)),
          ),
        ),
      ),
    ),
  );
  const d = PROJ[o.id];
  const F = (l, k, a, b, s) =>
    row(
      l,
      live(
        () => o[k],
        (v) => (o[k] = v),
        'num',
        {
          min: a,
          max: b,
          step: s || 1,
          after: (done) => {
            if (!imgMode || done) after();
          },
        },
      ),
    );
  if (d.t === 'poly')
    B.append(
      row(
        'Pole at',
        live(
          () => o.pole,
          (v) => (o.pole = v),
          'select',
          {
            opts: [
              ['vertex', 'Vertex'],
              ['face', 'Face'],
            ],
            after,
          },
        ),
      ),
    );
  B.append(
    F('Center latitude', 'lat', -90, 90),
    F('Center longitude', 'lon', -180, 180),
    F('Spin', 'spin', -180, 180),
  );
  if (d.t === 'azi')
    B.append(
      row(
        'Double hemisphere',
        live(
          () => o.double,
          (v) => (o.double = v),
          'check',
          {
            rebuild: true,
            after: () => {
              if (!imgMode) state.flat = { zoom: 1, x: 0, y: 0 };
              after();
            },
          },
        ),
      ),
    );
  if (d.t === 'azi' && d.max > 90 && !o.double) B.append(F('Radius (degrees)', 'radius', 5, d.max));
}
function mapTab(B) {
  const o = state.doc.output;
  const f = (l, k, kind, x) =>
    row(
      l,
      live(
        () => o[k],
        (v) => (o[k] = v),
        kind,
        x,
      ),
    );
  B.append(head('Projection'));
  projFields(B, o, () => {}, false);
  B.append(
    el(
      'div',
      { class: 'btns' },
      btn('Center on globe view', () => {
        o.lon = +state.view.lon.toFixed(2);
        o.lat = +state.view.lat.toFixed(2);
        commit();
        panel();
      }),
      btn('Reset orientation', () => {
        o.lon = o.lat = o.spin = 0;
        commit();
        panel();
      }),
    ),
  );
  B.append(
    head('Grid template'),
    row(
      'Cells',
      live(
        () => o.grid,
        (v) => (o.grid = v),
        'select',
        {
          rebuild: true,
          opts: [
            ['none', 'None'],
            ['hex', 'Hexes, pointy top'],
            ['hexflat', 'Hexes, flat top'],
            ['tri', 'Triangles'],
            ['square', 'Lat/long squares'],
          ],
        },
      ),
    ),
  );
  if (o.grid !== 'none') {
    const cnt = el('p', { class: 'note' });
    const upd = () => {
      const G = gridGeo();
      cnt.textContent =
        o.grid === 'square'
          ? `${G.count.toLocaleString()} cells, ${+(360 / o.gridCols).toFixed(3)}° each`
          : o.grid === 'tri'
            ? `${G.count.toLocaleString()} triangles`
            : `${G.count.toLocaleString()} cells, including ${G.odd} ${G.sides} at the corners`;
      if (o.grid !== 'square' && o.gridSolid === 'match' && PROJ[o.id].t !== 'poly')
        cnt.textContent += '. This projection has no faces, so the grid uses the icosahedron.';
    };
    if (o.grid === 'square')
      B.append(
        f('Cells around equator', 'gridCols', 'num', { min: 4, max: 360, int: true, step: 2, after: upd }),
      );
    else
      B.append(
        row(
          'Solid',
          live(
            () => o.gridSolid,
            (v) => (o.gridSolid = v),
            'select',
            {
              rebuild: true,
              opts: [
                ['match', 'Match projection'],
                ['ico', 'Icosahedron'],
                ['octa', 'Octahedron'],
                ['tetra', 'Tetrahedron'],
              ],
            },
          ),
        ),
        f('Cells per face edge', 'gridN', 'num', { min: 1, max: 60, int: true, after: upd }),
      );
    upd();
    B.append(
      cnt,
      f('Color', 'gridColor', 'color'),
      f('Width', 'gridWidth', 'num', { min: 0.1, max: 10, step: 0.1 }),
      f('Opacity', 'gridOpacity', 'range', { min: 0, max: 1, step: 0.05 }),
    );
  }
  B.append(
    f('Draw grid below shapes', 'gridUnder', 'check'),
    head('Lat/long lines'),
    f('Show', 'grat', 'check', { rebuild: true }),
  );
  if (o.grat)
    B.append(
      row(
        'Latitude every',
        live(
          () => String(o.gratLat),
          (v) => (o.gratLat = +v),
          'select',
          { opts: ['1', '2', '3', '5', '10', '15', '20', '30', '45'].map((x) => [x, x + '°']) },
        ),
      ),
      row(
        'Longitude every',
        live(
          () => String(o.gratLon),
          (v) => (o.gratLon = +v),
          'select',
          { opts: ['1', '2', '3', '5', '10', '15', '20', '30', '45', '60', '90'].map((x) => [x, x + '°']) },
        ),
      ),
      f('Thicker equator', 'gratEquator', 'check'),
      f('Color', 'gratColor', 'color'),
      f('Width', 'gratWidth', 'num', { min: 0.1, max: 10, step: 0.1 }),
      f('Opacity', 'gratOpacity', 'range', { min: 0, max: 1, step: 0.05 }),
    );
  B.append(
    head('Include in map'),
    f('Background color', 'sea', 'check'),
    f('Background image', 'image', 'check'),
    f('Drawing', 'drawing', 'check'),
    Object.assign(f('Keep labels inside the map', 'labelsInside', 'check'), {
      title: 'Move names that would cross the edge of the map. Off: names and markers may stick out past it.',
    }),
    f('Map outline', 'outline', 'check'),
    PROJ[o.id].t === 'poly' ? f('Face folds', 'folds', 'check') : '',
  );
  const dim = el('p', { class: 'note' });
  const ud = () => {
    const b = outProj().bounds;
    dim.textContent = `${o.width} × ${Math.round((o.width * (b[3] - b[1])) / (b[2] - b[0]))} px`;
  };
  ud();
  B.append(
    head('Export'),
    f('Width in pixels', 'width', 'num', { min: 200, max: 12000, int: true, after: ud }),
    dim,
    f('Transparent outside map', 'transparent', 'check'),
    el(
      'div',
      { class: 'btns' },
      btn('Export PNG', exportPNG, { class: 'pri', id: 'xpng' }),
      btn('Export SVG', exportSVG, { id: 'xsvg' }),
    ),
  );
}
const r2 = (x) => Math.round(x * 100) / 100;
const wrap180 = (x) => ((((x + 180) % 360) + 360) % 360) - 180;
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
function imageTab(B) {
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
  state.doc.image = {
    name: file.name,
    ref,
    spin: 0,
    pole: 'vertex',
    radius: 90,
    double: false,
    ...partAt('equirect', 0, 0, 40),
    id: 'equirect',
    lon: 0,
    lat: 0,
    aspect: true,
    opacity: 1,
    visible: true,
    embed: true,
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
