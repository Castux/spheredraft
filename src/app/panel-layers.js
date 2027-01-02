/* The Layers tab of the side panel: layers, document fields, the selection and the layer style. */
import { DEG, RAD, fromLL, toLL, round9, wrap90 } from '../core/vector.js';
import { sel, state, vsel } from './state.js';
import { $, el, toast } from './dom.js';
import {
  actLayer,
  antipodal,
  CAPS,
  clampRadius,
  getPoint,
  isCircle,
  isEllipse,
  isPath,
  isPoly,
  JOINS,
  layer,
  layerOf,
  objOf,
} from './document.js';
import { commit } from './history.js';
import { dirtyAll } from './views.js';
import { draftBar, setTool } from './drawing.js';
import { measureText } from './measure.js';
import {
  anyAnti,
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
import { btn, head, live, panel, row, subhead } from './panel.js';

export function layersTab(B) {
  const list = layerList();
  const A = actLayer();
  B.append(head('Layers'), list, ...layerButtons(A), ...docFields(A));
  selectionSection(B);
  styleSection(B, A);
}
function layerList() {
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
  return list;
}
// Add and delete layer; A is the active layer
function layerButtons(A) {
  return [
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
  ];
}
// Layer opacity and the fields of the document itself
function docFields(A) {
  return [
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
  ];
}
function selectionSection(B) {
  const O = [...sel].map(objOf).filter(Boolean);
  if (!O.length) return;
  const one = O.length === 1 && O[0];
  const n = { polygon: 'Polygon', line: 'Polyline', poi: 'Point of interest', circle: 'Circle' };
  B.append(head(one ? n[one.type] : O.length + ' objects'));
  if (one) nameFields(B, one);
  if (O.some((o) => isPath(o) || isCircle(o)))
    B.append(el('p', { class: 'note', id: 'measures' }, measureText(O)));
  if (one && isCircle(one)) circleFields(B, one, O);
  if (one) pointFields(B, one);
  if (O.some(isPoly)) B.append(fillSide(O));
  if (xfIds().size > 1 || O.some(isCircle)) transformFields(B);
  actionButtons(B, O, one);
}
// name, and the point count of a path
function nameFields(B, one) {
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
function circleFields(B, one, O) {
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
          one[k] = clampRadius((v / state.doc.sphereRadius) * DEG);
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
          one.rotation = wrap90(v);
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
// latitude and longitude of the one point selected, or of a point object
function pointFields(B, one) {
  const pid = isPath(one) ? (vsel.size === 1 ? [...vsel][0] : null) : one.pts[0];
  if (!pid || !getPoint(pid)) return;
  const q = toLL(getPoint(pid));
  const set = (a, b) => {
    const old = getPoint(pid);
    state.doc.points[pid] = fromLL(a, b);
    if (anyAnti(new Set([pid]))) {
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
const fillSide = (O) =>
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
  );
function transformFields(B) {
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
const splitHint =
  'Polyline: at its selected point. Polygon: between two selected points, or along a polyline on the same layer that runs from border to border';
// the layer of the selection, and what can be done with it
function actionButtons(B, O, one) {
  B.append(
    row(
      'On layer',
      el(
        'select',
        { onchange: (e) => moveTo(e.target.value) },
        state.doc.layers.map((l) => el('option', { value: l.id, selected: l === layerOf(O[0].id) }, l.name)),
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
export function styleSection(B, A) {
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
        f('Line ends', 'cap', 'select', op(...CAPS)),
        f('Corners', 'join', 'select', op(...JOINS)),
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
