/* The Map tab of the side panel: projection, grid, lat/long lines and export. */
import { PROJ } from '../core/projections.js';
import { state } from './state.js';
import { el } from './dom.js';
import { commit } from './history.js';
import { gridGeo, outProj } from './caches.js';
import { exportPNG, exportSVG } from './export.js';
import { btn, head, live, panel, row } from './panel.js';

// the projection picker and its orientation fields, for the map and for an image
export function projFields(B, o, after, imgMode) {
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
export function mapTab(B) {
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
