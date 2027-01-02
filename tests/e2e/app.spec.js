import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { pathLength } from '../../src/core/arcs.js';
import { fromLL } from '../../src/core/vector.js';

const fixture = (f) => fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url));
let errors;

/* Screen position of a lat/long on the globe */
const at = (page, lon, lat) =>
  page.evaluate(
    ([a, b]) => {
      const s = sd.toScr(sd.fromLL(a, b));
      const r = document.getElementById('globe').getBoundingClientRect();
      return [s[0] + r.left, s[1] + r.top];
    },
    [lon, lat],
  );
const click = async (page, lon, lat, modifiers = []) => {
  const [x, y] = await at(page, lon, lat);
  for (const m of modifiers) await page.keyboard.down(m);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  for (const m of modifiers) await page.keyboard.up(m);
};
const drag = async (page, from, to) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 6, from[1] + 6);
  await page.mouse.move(...to);
  await page.mouse.up();
};
const sizes = (page) =>
  page.evaluate(() => sd.state.doc.layers.map((l) => l.objects.map((o) => o.pts.length)));
const addSquare = (page) =>
  page.evaluate(() => {
    const pts = [
      [-15, 10],
      [15, 10],
      [15, 30],
      [-15, 30],
    ].map((p) => sd.addPoint(sd.fromLL(...p)));
    sd.state.doc.layers[0].objects.push({ id: 'square', type: 'polygon', name: 'Square', pts });
    sd.commit();
    sd.sel.add('square');
    sd.panel();
    sd.dirtyAll();
  });
const importDialog = async (page, text, name = 'x.svg') => {
  await page.evaluate(([t, n]) => void sd.importText(t, n), [text, name]);
  await page.locator('#impd[open]').waitFor();
};

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#debug');
  await page.waitForFunction(() => window.sd && sd.state.globeView && sd.state.ready);
  // the tests start from a blank map, as New gives, not the Earth map shown on opening
  await page.evaluate(() => sd.loadDoc(sd.newDoc()));
  // Screen positions come from the last globe drawing. Wait for the one that shows the blank map,
  // or a redraw between computing a position and clicking it moves the target.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
});
test.afterEach(() => expect(errors).toEqual([]));

test('neighbors share a border, and edits move both', async ({ page }) => {
  await page.keyboard.press('p');
  for (const p of [
    [-40, 50],
    [-10, 60],
    [0, 40],
    [5, 20],
    [-5, 0],
    [-35, 10],
    [-40, 50],
  ])
    await click(page, ...p);
  await click(page, -10, 60);
  await click(page, -5, 0, ['Shift']); // follow the border
  await click(page, 30, 5);
  await click(page, 40, 45);
  await page.keyboard.press('Enter');
  expect((await sizes(page))[0]).toEqual([6, 6]);
  expect(await page.evaluate(() => Object.keys(sd.state.doc.points).length)).toBe(8);

  await page.keyboard.press('v');
  await drag(page, await at(page, 5, 20), await at(page, 12, 25));
  const [a, b, where] = await page.evaluate(() => {
    const [p, q] = sd.state.doc.layers[0].objects;
    return [p.pts[3], q.pts, sd.toLL(sd.getPoint(p.pts[3]))];
  });
  expect(b).toContain(a);
  expect(where[0]).toBeCloseTo(12, 0);
  expect(where[1]).toBeCloseTo(25, 0);

  await page.keyboard.press('i');
  const mid = await page.evaluate(() => {
    const { pts } = sd.state.doc.layers[0].objects[0];
    return sd.toLL(sd.lerpN(sd.getPoint(pts[3]), sd.getPoint(pts[4]), 0.4));
  });
  await click(page, ...mid);
  expect((await sizes(page))[0]).toEqual([7, 7]);
  await page.keyboard.press('Delete');
  expect((await sizes(page))[0]).toEqual([6, 6]);
  await page.keyboard.press('Control+z');
  expect((await sizes(page))[0]).toEqual([7, 7]);
});

/* Two squares side by side on the first layer, sharing their middle edge. Returns their point ids. */
const twoSquares = (page) =>
  page.evaluate(() => {
    const [a, b, c, d, e, f] = [
      [0, 0],
      [10, 0],
      [20, 0],
      [20, 10],
      [10, 10],
      [0, 10],
    ].map((p) => sd.addPoint(sd.fromLL(...p)));
    sd.state.doc.layers[0].objects.push(
      { id: 'west', type: 'polygon', name: 'West', pts: [a, b, e, f] },
      { id: 'east', type: 'polygon', name: 'East', pts: [b, c, d, e] },
    );
    sd.commit();
    return { a, b, c, d, e, f };
  });
const select = (page, objects, points = []) =>
  page.evaluate(
    ([o, p]) => {
      sd.sel.clear();
      sd.vsel.clear();
      o.forEach((i) => sd.sel.add(i));
      p.forEach((i) => sd.vsel.add(i));
      sd.panel();
    },
    [objects, points],
  );
const shapes = (page) =>
  page.evaluate(() => sd.state.doc.layers[0].objects.map((o) => [o.type, o.pts.length]));

test('polygons merge across a shared border, and split again', async ({ page }) => {
  const p = await twoSquares(page);
  await select(page, ['west', 'east']);
  await page.getByRole('button', { name: 'Merge', exact: true }).click();
  expect(await shapes(page)).toEqual([['polygon', 6]]);
  const id = await page.evaluate(() => sd.state.doc.layers[0].objects[0].id);

  // straight across, between two of its points
  await select(page, [id], [p.b, p.e]);
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  expect(await shapes(page)).toEqual([
    ['polygon', 4],
    ['polygon', 4],
  ]);
  await page.keyboard.press('Control+z');
  expect(await shapes(page)).toEqual([['polygon', 6]]);

  // along a polyline drawn from border to border, which becomes the new border
  await page.evaluate(
    ([b, e]) => {
      sd.state.doc.layers[0].objects.push({
        id: 'cut',
        type: 'line',
        name: '',
        pts: [b, sd.addPoint(sd.fromLL(12, 5)), e],
      });
      sd.commit();
    },
    [p.b, p.e],
  );
  await select(page, [id, 'cut']);
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  expect(await shapes(page)).toEqual([
    ['polygon', 5],
    ['polygon', 5],
  ]);
  const area = await page.evaluate(() =>
    sd.state.doc.layers[0].objects.reduce((t, o) => t + sd.signedArea(sd.ringOf(o)), 0),
  );
  expect(area).toBeCloseTo(
    await page.evaluate(
      () =>
        2 *
        sd.signedArea(
          [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
          ].map((q) => sd.fromLL(...q)),
        ),
    ),
    6,
  );
});

test('a polygon splits along a polyline drawn across it', async ({ page }) => {
  await addSquare(page);
  await page.keyboard.press('l');
  await click(page, 0, 10); // snaps onto the bottom edge and becomes one of its points
  await click(page, 3, 20);
  await click(page, 0, 30);
  await page.keyboard.press('Enter');
  await page.keyboard.press('v');
  await click(page, -10, 20);
  await click(page, 1.5, 15, ['Shift']);
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  expect(await shapes(page)).toEqual([
    ['polygon', 5],
    ['polygon', 5],
  ]);
});

test('overlapping polygons drawn separately merge into their union', async ({ page }) => {
  await addSquare(page); // lon -15..15, lat 10..30
  await page.evaluate(() => {
    const pts = [
      [0, 20],
      [30, 20],
      [30, 40],
      [0, 40],
    ].map((p) => sd.addPoint(sd.fromLL(...p)));
    sd.state.doc.layers[0].objects.push({ id: 'other', type: 'polygon', name: '', pts });
    sd.commit();
  });
  await select(page, ['square', 'other']);
  await page.getByRole('button', { name: 'Merge', exact: true }).click();
  expect(await shapes(page)).toEqual([['polygon', 8]]);
  const inside = await page.evaluate(() => {
    const r = sd.ringOf(sd.state.doc.layers[0].objects[0]);
    return [
      [-10, 15],
      [25, 35],
      [5, 25],
      [25, 12],
    ].map((p) => sd.ringContains(r, sd.fromLL(...p)));
  });
  expect(inside).toEqual([true, true, true, false]);
});

test('polylines merge, and split at a point', async ({ page }) => {
  const p = await twoSquares(page);
  await page.evaluate(
    ([a, b, c]) => {
      sd.state.doc.layers[0].objects = [
        { id: 'l1', type: 'line', name: 'Road', pts: [a, b] },
        { id: 'l2', type: 'line', name: '', pts: [c, b] },
      ];
      sd.commit();
    },
    [p.a, p.b, p.c],
  );
  await select(page, ['l1', 'l2']);
  await page.getByRole('button', { name: 'Merge', exact: true }).click();
  expect(
    await page.evaluate(() => sd.state.doc.layers[0].objects.map((o) => [o.name, o.pts.length])),
  ).toEqual([['Road', 3]]);
  await select(page, ['l1'], [p.b]);
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  expect(await shapes(page)).toEqual([
    ['line', 2],
    ['line', 2],
  ]);
});

test('shapes on different layers do not merge', async ({ page }) => {
  await twoSquares(page);
  await page.evaluate(() => {
    const [, east] = sd.state.doc.layers[0].objects;
    sd.state.doc.layers[0].objects.pop();
    sd.state.doc.layers[1].objects.push(east);
    sd.commit();
  });
  await select(page, ['west', 'east']);
  await expect(page.getByRole('button', { name: 'Merge', exact: true })).toHaveCount(0);
});

test('a layer can show points, names or both', async ({ page }) => {
  const items = () =>
    page.evaluate(() => {
      sd.state.activeLayerId = sd.state.doc.layers[2].id;
      return sd.layerItems(sd.outProj(), 0.01)[2].items.map((i) => [i.t, i.beside ?? null]);
    });
  await page.evaluate(() => {
    sd.state.doc.layers[2].objects.push({
      id: 'x',
      type: 'poi',
      name: 'Here',
      pts: [sd.addPoint([1, 0, 0])],
    });
    sd.commit();
  });
  expect(await items()).toEqual([
    ['mark', null],
    ['text', true],
  ]);
  await page.evaluate(() => (sd.state.doc.layers[2].style.showMarker = false));
  expect(await items()).toEqual([['text', false]]);
});

test('scale and rotate handles', async ({ page }) => {
  await addSquare(page);
  const screen = (k) =>
    page.evaluate((key) => {
      const s = sd.toScr(sd.xfInfo()[key]);
      const r = document.getElementById('globe').getBoundingClientRect();
      return [s[0] + r.left, s[1] + r.top];
    }, k);
  const diagonal = () =>
    page.evaluate(() => {
      const p = sd.state.doc.layers[0].objects[0].pts.map((p) => sd.state.doc.points[p]);
      return sd.angle(p[0], p[2]);
    });
  const before = await diagonal();
  const c = await screen('c');
  const h = await screen('scl');
  await drag(page, h, [(h[0] + c[0]) / 2, (h[1] + c[1]) / 2]);
  expect((await diagonal()) / before).toBeCloseTo(0.5, 1);
  const half = await diagonal();
  await drag(page, await screen('rot'), [c[0] + 60, c[1]]);
  expect(await diagonal()).toBeCloseTo(half, 6);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await diagonal()).toBeCloseTo(before, 9);
});

test('copy, paste and cut', async ({ page }) => {
  await addSquare(page);
  await page.locator('#globe').focus();
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect.poll(async () => (await sizes(page))[0]).toEqual([4, 4]);
  await page.keyboard.press('Control+x');
  await expect.poll(async () => (await sizes(page))[0]).toEqual([4]);
});

test('SVG import: one layer per style, transforms, holes, and no scripts', async ({ page }) => {
  await page.setInputFiles('#vecfile', fixture('mixed.svg'));
  await page.click('#impgo');
  const layers = await page.evaluate(() => sd.state.doc.layers.slice(3));
  expect(layers.map((l) => [l.name, l.objects.length])).toEqual([
    ['Continents 1', 1],
    ['Continents holes', 1],
    ['Continents 2', 1],
    ['Continents 3', 1],
    ['Continents 4', 1],
    ['misc 1', 1],
    ['misc 2', 1],
    ['misc 3', 1],
    ['misc 4', 1],
  ]);
  expect(layers.flatMap((l) => l.objects).some((o) => 'style' in o)).toBe(false);
  const [land, hole, left, right, pole] = layers.slice(0, 5);
  expect(land.style.fillColor).toBe('#cc9966');
  expect(hole.style.fillColor).toBe('#cfe3ea');
  expect(left.objects[0].pts.filter((p) => right.objects[0].pts.includes(p))).toHaveLength(2);
  expect(await page.evaluate((o) => sd.ringContains(sd.ringOf(o), [0, 0, -1]), pole.objects[0])).toBe(true);
  const text = layers.find((l) => l.objects[0].name === 'Ring & Sea');
  expect([text.objects[0].type, text.style.showMarker]).toEqual(['poi', false]);
  expect(await page.evaluate(() => window.HACK)).toBeUndefined();
});

test('GeoJSON import', async ({ page }) => {
  const ring = [
    [0, 50],
    [90, 50],
    [90, 70],
    [0, 70],
    [0, 50],
  ];
  await importDialog(
    page,
    JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'A' }, geometry: { type: 'Polygon', coordinates: [ring] } },
        { type: 'Feature', properties: { name: 'T' }, geometry: { type: 'Point', coordinates: [18, 59] } },
      ],
    }),
    'g.geojson',
  );
  await page.click('#impgo');
  const got = await page.evaluate(() => sd.state.doc.layers.at(-1).objects.map((o) => [o.type, o.name]));
  expect(got).toEqual([
    ['polygon', 'A'],
    ['poi', 'T'],
  ]);
});

test('imported countries cover their own side of the sphere', async ({ page }) => {
  // Natural Earth's Egypt: its straight 22nd-parallel border bows north on the sphere,
  // which once made it cover the rest of the world instead
  const egypt = [
    [36.86623, 22],
    [32.9, 22],
    [29.02, 22],
    [25, 22],
    [25, 25.6825],
    [25, 29.238655],
    [24.70007, 30.04419],
    [24.95762, 30.6616],
    [24.80287, 31.08929],
    [25.16482, 31.56915],
    [26.49533, 31.58568],
    [27.45762, 31.32126],
    [28.45048, 31.02577],
    [28.91353, 30.87005],
    [29.68342, 31.18686],
    [30.09503, 31.4734],
    [30.97693, 31.55586],
    [31.68796, 31.4296],
    [31.96041, 30.9336],
    [32.19247, 31.26034],
    [32.99392, 31.02407],
    [33.7734, 30.96746],
    [34.265435, 31.219357],
    [34.823243, 29.761081],
    [34.9226, 29.50133],
    [34.64174, 29.09942],
    [34.42655, 28.34399],
    [34.15451, 27.8233],
    [33.92136, 27.6487],
    [33.58811, 27.97136],
    [33.13676, 28.41765],
    [32.42323, 29.85108],
    [32.32046, 29.76043],
    [32.73482, 28.70523],
    [33.34876, 27.69989],
    [34.10455, 26.14227],
    [34.47387, 25.59856],
    [34.79507, 25.03375],
    [35.69241, 23.92671],
    [35.49372, 23.75237],
    [35.52598, 23.10244],
    [36.69069, 22.20485],
    [36.86623, 22],
  ];
  // the same ring drawn the other way round, as some files do
  const features = [egypt, egypt.slice().reverse()].map((ring) => ({
    type: 'Feature',
    properties: { name: 'Egypt' },
    geometry: { type: 'Polygon', coordinates: [ring] },
  }));
  await importDialog(page, JSON.stringify({ type: 'FeatureCollection', features }), 'egypt.geojson');
  await page.click('#impgo');
  const result = await page.evaluate(() =>
    sd.state.doc.layers
      .at(-1)
      .objects.map((o) => [!!o.invert, sd.ringContains(sd.ringOf(o), sd.fromLL(30, 27))]),
  );
  expect(result).toEqual([
    [false, true],
    [false, true],
  ]);
});

for (const cfg of [
  { id: 'laea', double: true, lat: 20 },
  { id: 'peirce', lat: 60, lon: 10 },
  { id: 'healpix', lat: 20 },
  { id: 'nicolosi', double: true, lat: 20 },
])
  test(`our own SVG export comes back unchanged, through ${cfg.id}`, async ({ page }) => {
    await addSquare(page);
    const svg = await page.evaluate((cfg) => {
      Object.assign(sd.state.doc.output, cfg, { width: 2000 });
      return sd.svgText();
    }, cfg);
    await importDialog(page, svg);
    await page.click('#impgo');
    const areas = await page.evaluate(() =>
      [sd.state.doc.layers[0], sd.state.doc.layers.at(-1)].map((l) => [
        l.name,
        l.objects.length,
        Math.abs(sd.signedArea(l.objects[0].pts.map((p) => sd.state.doc.points[p]))),
      ]),
    );
    expect(areas[1].slice(0, 2)).toEqual(areas[0].slice(0, 2));
    expect(areas[1][2]).toBeCloseTo(areas[0][2], 3);
  });

test('every projection exports a PNG, with a background image', async ({ page }) => {
  await addSquare(page);
  await page.setInputFiles('#imgfile', fixture('equirect.png'));
  await page.waitForFunction(() => sd.state.img?.sampler);
  const small = await page.evaluate(async () => {
    const bad = [];
    for (const id in sd.PROJ)
      for (const double of sd.PROJ[id].t === 'azi' ? [false, true] : [false]) {
        Object.assign(sd.state.doc.output, { id, double, radius: sd.PROJ[id].r || 90, width: 500 });
        const blob = await sd.pngBlob();
        if (blob.size < 20000) bad.push(id);
      }
    return bad;
  });
  expect(small).toEqual([]);
});

for (const cfg of [
  { id: 'ico', pole: 'face' },
  { id: 'peirce' },
  { id: 'healpix' },
  { id: 'nicolosi', double: true },
])
  test(`an image survives export and reimport through ${cfg.id}`, async ({ page }) => {
    await page.setInputFiles('#imgfile', fixture('equirect.png'));
    await page.waitForFunction(() => sd.state.img?.sampler);
    const error = await page.evaluate(async (cfg) => {
      const o = sd.state.doc.output;
      Object.assign(o, { lat: 20, lon: 30, spin: 10, width: 2000 }, cfg);
      const { P, W, H, T } = sd.outDims();
      const canvas = await sd.hiRaster(P, W, H, T);
      const { data } = canvas.getContext('2d').getImageData(0, 0, W, H);
      const back = sd.imageSampler({ w: W, h: H, data }, sd.makeProj(o));
      let sum = 0;
      const a = [0, 0, 0, 0];
      const b = [0, 0, 0, 0];
      for (let i = 0; i < 3000; i++) {
        const v = sd.norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
        sd.state.img.sampler(v, a);
        back(v, b);
        sum += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
      }
      return sum / 3000;
    }, cfg);
    expect(error).toBeLessThan(4);
  });

test('an image can be part of an equirectangular map, placed by its edges', async ({ page }) => {
  await page.setInputFiles('#imgfile', fixture('equirect.png')); // 720 × 360 px
  await page.waitForFunction(() => sd.state.img?.sampler);
  await page.getByLabel('Covers').selectOption('part');
  await page.getByLabel('Projection').selectOption('equirect');
  const field = (l) => page.getByLabel(l, { exact: true });
  for (const [l, v] of [
    ['West', '-20'],
    ['East', '40'],
    ['North', '50'],
  ]) {
    await field(l).fill(v);
    await field(l).press('Enter');
  }
  // with the proportions kept, South follows: 60° wide makes 30° high
  await expect(field('South')).toBeDisabled();
  await expect(field('South')).toHaveValue('20');
  const r = await page.evaluate(() => {
    const a = [0, 0, 0, 0];
    const alpha = (lon, lat) => (sd.state.img.sampler(sd.fromLL(lon, lat), a), a[3]);
    return {
      image: sd.state.doc.image,
      inside: alpha(10, 35),
      outside: [alpha(-30, 35), alpha(10, 55), alpha(50, 35), alpha(10, 15)],
    };
  });
  expect(r.image).toMatchObject({ part: true, west: -20, east: 40, north: 50, south: 20 });
  expect(r.inside).toBeGreaterThan(0);
  expect(r.outside).toEqual([0, 0, 0, 0]);
  // free proportions: South can be typed, and is checked against North
  await page.getByLabel('Keep proportions').uncheck();
  await field('South').fill('60');
  await field('South').press('Enter');
  await expect(page.getByText('North must be above South.')).toBeVisible();
  await page.getByLabel('Keep proportions').check();
  await expect(field('South')).toHaveValue('20');
  await expect(page.getByText('North must be above South.')).toBeHidden();
});

test('part of a map moves and scales by dragging it on the globe', async ({ page }) => {
  await page.setInputFiles('#imgfile', fixture('equirect.png')); // 720 × 360 px
  await page.waitForFunction(() => sd.state.img?.sampler);
  await page.evaluate(() => {
    sd.state.view.lon = 10;
    sd.state.view.lat = 30;
    sd.dirtyAll();
  });
  await page.getByLabel('Covers').selectOption('part'); // starts placing
  await page.getByLabel('Projection').selectOption('equirect');
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  const box = () =>
    page.evaluate(() =>
      (({ west, east, north, south }) => ({ west, east, north, south }))(sd.state.doc.image),
    );
  const b0 = await box();
  expect(b0.east - b0.west).toBeCloseTo(30, 1);
  // move by 10° east and 5° north
  const c = [(b0.west + b0.east) / 2, (b0.north + b0.south) / 2];
  await drag(page, await at(page, ...c), await at(page, c[0] + 10, c[1] + 5));
  const b1 = await box();
  expect(b1.west - b0.west).toBeCloseTo(10, 0);
  expect(b1.north - b0.north).toBeCloseTo(5, 0);
  // drag the north-east corner outwards: the south-west corner stays, proportions are kept
  await drag(page, await at(page, b1.east, b1.north), await at(page, b1.east + 10, b1.north + 5));
  const b2 = await box();
  expect(b2.west).toBeCloseTo(b1.west, 3);
  expect(b2.south).toBeCloseTo(b1.south, 3);
  expect(b2.east - b2.west).toBeGreaterThan(b1.east - b1.west + 5);
  expect((b2.east - b2.west) / (b2.north - b2.south)).toBeCloseTo(2, 2);
  // the panel shows the new edges, and Esc ends placing
  await expect(page.getByLabel('East', { exact: true })).toHaveValue(String(b2.east));
  await page.locator('#globe').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Place on globe' })).toBeVisible();
  // undo puts the image back where the corner drag started
  await page.keyboard.press('Control+z');
  expect(await box()).toEqual(b1);
});

test('a local map moves, scales and turns on the globe, and keeps its shape over a pole', async ({
  page,
}) => {
  await page.setInputFiles('#imgfile', fixture('equirect.png')); // 720 × 360 px
  await page.waitForFunction(() => sd.state.img?.sampler);
  await page.evaluate(() => {
    sd.state.view.lon = 0;
    sd.state.view.lat = 60;
    sd.dirtyAll();
  });
  await page.getByLabel('Covers').selectOption('part');
  await expect(page.getByLabel('Projection')).toHaveValue('stereo');
  const get = () =>
    page.evaluate(() => (({ lon, lat, spin, width }) => ({ lon, lat, spin, width }))(sd.state.doc.image));
  const shape = () =>
    page.evaluate(() => {
      // the picture's corners, seen from its centre
      const L = sd.localPart(sd.state.doc.image, sd.state.img.w, sd.state.img.h);
      const c = L.toWorld(0, 0);
      return [L.toWorld(L.X, L.Y), L.toWorld(-L.X, -L.Y / 3)].map((v) => sd.angle(c, v));
    });
  const a = await get();
  expect(a).toMatchObject({ lon: 0, lat: 60, spin: 0, width: 30 });
  const s0 = await shape();
  // move it over the North Pole: a rigid turn, so it keeps its shape
  await drag(page, await at(page, 0, 60), await at(page, 180, 75));
  const b = await get();
  expect(b.lat).toBeCloseTo(75, 0);
  expect(Math.abs(b.lon)).toBeCloseTo(180, 0);
  expect(await shape()).toEqual(s0.map((x) => expect.closeTo(x, 9)));
  // scale by a corner
  const corner = await page.evaluate(() => {
    const L = sd.localPart(sd.state.doc.image, sd.state.img.w, sd.state.img.h);
    const g = (v) => {
      const s = sd.toScr(v);
      const r = document.getElementById('globe').getBoundingClientRect();
      return [s[0] + r.left, s[1] + r.top];
    };
    return [g(L.toWorld(L.X, L.Y)), g(L.toWorld(1.3 * L.X, 1.3 * L.Y)), g(L.toWorld(0, 1.12 * L.Y))];
  });
  await drag(page, corner[0], corner[1]);
  const c = await get();
  expect(c.width).toBeGreaterThan(36);
  // turn it with the round handle, in 15° steps with Shift
  const h = await page.evaluate(() => {
    const L = sd.localPart(sd.state.doc.image, sd.state.img.w, sd.state.img.h);
    const g = (v) => {
      const s = sd.toScr(v);
      const r = document.getElementById('globe').getBoundingClientRect();
      return [s[0] + r.left, s[1] + r.top];
    };
    return [g(L.toWorld(0, 1.12 * L.Y)), g(L.toWorld(0.8 * L.X, 0.9 * L.Y))];
  });
  await page.keyboard.down('Shift');
  await drag(page, h[0], h[1]);
  await page.keyboard.up('Shift');
  const d = await get();
  expect(d.spin).not.toBe(c.spin);
  expect(Math.abs(d.spin % 15)).toBeLessThan(1e-9);
  await expect(page.getByLabel('Rotation')).toHaveValue(String(d.spin));
});

test('circles: drawn around a shared center, resized, measured, scaled, saved and deleted', async ({
  page,
}) => {
  await page.evaluate(() => {
    sd.state.doc.sphereRadius = 1;
    sd.state.view.lon = 0;
    sd.state.view.lat = 20;
    sd.dirtyAll();
  });
  // a point of interest, then a circle centered on it
  await page.keyboard.press('o');
  await click(page, 0, 20);
  await page.locator('#globe').focus();
  await page.keyboard.press('c');
  await click(page, 0, 20);
  await click(page, 0, 30);
  const one = () =>
    page.evaluate(() => {
      const o = sd.state.doc.layers[0].objects.find((x) => x.type === 'circle');
      return (
        o && {
          radius: o.radius,
          shared: sd.state.doc.layers[0].objects.filter((x) => x.pts[0] === o.pts[0]).length,
        }
      );
    });
  const a = await one();
  expect(a.radius).toBeCloseTo(10, 1);
  expect(a.shared).toBe(2);
  await expect(page.locator('#measures')).toContainText('Radius 0.1745');
  // drag the radius handle out to 15°
  await page.keyboard.press('v');
  const h = await page.evaluate(() => {
    const o = sd.state.doc.layers[0].objects.find((x) => x.type === 'circle');
    const s = sd.toScr(sd.circleHandles(o)[0].v);
    const r = document.getElementById('globe').getBoundingClientRect();
    return [s[0] + r.left, s[1] + r.top];
  });
  await drag(page, h, await at(page, 0, 35));
  expect((await one()).radius).toBeCloseTo(15, 0);
  // exact radius from the panel, in sphere units
  await page.getByLabel('Radius', { exact: true }).fill(String(Math.PI / 18));
  await page.getByLabel('Radius', { exact: true }).press('Enter');
  expect((await one()).radius).toBeCloseTo(10, 6);
  await expect(page.locator('#measures')).toContainText(
    `area ${(2 * Math.PI * (1 - Math.cos(Math.PI / 18))).toPrecision(4)}`,
  );
  // saved and opened again
  const back = await page.evaluate(() => {
    const { d } = sd.parseDoc(sd.toJSON());
    return d.layers[0].objects.find((x) => x.type === 'circle');
  });
  expect(back.radius).toBeCloseTo(10, 6);
  // scaling a selection scales the circle's radius too
  await page.evaluate(() => {
    const L = sd.state.doc.layers[0];
    const pts = [
      [40, 0],
      [50, 0],
      [45, 10],
    ].map((p) => sd.addPoint(sd.fromLL(...p)));
    L.objects.push({ id: 'tri', type: 'polygon', name: '', pts });
    sd.commit();
    sd.sel.clear();
    for (const o of L.objects) if (o.type !== 'poi') sd.sel.add(o.id);
    sd.transformSel(2, 0);
  });
  expect((await one()).radius).toBeCloseTo(20, 6);
  // SVG export draws it, and Delete removes the circle but keeps the place
  expect(await page.evaluate(async () => (await sd.svgText()).match(/<path/g).length)).toBeGreaterThan(1);
  await page.evaluate(() => {
    sd.sel.clear();
    sd.sel.add(sd.state.doc.layers[0].objects.find((x) => x.type === 'circle').id);
    sd.panel();
  });
  await page.locator('#globe').focus();
  await page.keyboard.press('Delete');
  expect(await one()).toBeUndefined();
  expect(await page.evaluate(() => sd.state.doc.layers[0].objects.map((o) => o.type))).toEqual([
    'poi',
    'polygon',
  ]);
});

test('circles move by where they are held, stretch into ellipses, turn, and become polygons', async ({
  page,
}) => {
  const scr = (v) =>
    page.evaluate((v) => {
      const s = sd.toScr(v);
      const r = document.getElementById('globe').getBoundingClientRect();
      return [s[0] + r.left, s[1] + r.top];
    }, v);
  const circle = () => page.evaluate(() => sd.state.doc.layers[0].objects.find((o) => o.id === 'c'));
  await page.evaluate(() => {
    Object.assign(sd.state.view, { lon: 10, lat: 20, zoom: 1.5 });
    sd.state.doc.sphereRadius = 1;
    sd.state.doc.layers[0].style.fill = true;
    const p = sd.addPoint(sd.fromLL(0, 20));
    sd.state.doc.layers[0].objects.push({ id: 'c', type: 'circle', name: '', pts: [p], radius: 10 });
    sd.commit();
    sd.sel.add('c');
    sd.panel();
    sd.dirtyAll();
  });
  await page.keyboard.press('v');
  // held 5° north of its centre and dragged: the centre keeps that offset, not the pointer's place
  await drag(page, await at(page, 0, 25), await at(page, 20, 25));
  const moved = await page.evaluate(() => {
    const o = sd.state.doc.layers[0].objects.find((x) => x.id === 'c');
    const c = sd.getPoint(o.pts[0]);
    return [sd.angle(c, sd.fromLL(20, 25)) / sd.RAD, sd.toLL(c)[1]];
  });
  expect(moved[0]).toBeGreaterThan(4);
  expect(moved[1]).toBeLessThan(22);
  // the stretch handle doubles it east-west: an ellipse, 20 by 10
  const X = await page.evaluate(() => {
    const X = sd.xfInfo();
    return { sx: X.sx, to: sd.travel(X.c, X.e, 2 * X.R) };
  });
  await drag(page, await scr(X.sx), await scr(X.to));
  let o = await circle();
  expect(o.radius).toBeCloseTo(20, 0);
  expect(o.radius2).toBeCloseTo(10, 4);
  expect(o.rotation || 0).toBeCloseTo(0, 0);
  await expect(page.locator('#measures')).toContainText('Radii 0.3');
  expect(await page.evaluate(() => sd.circleHandles(sd.objOf('c')).length)).toBe(2);
  // turned a quarter, with Shift for whole steps
  const T = await page.evaluate(() => {
    const X = sd.xfInfo();
    return { rot: X.rot, to: X.at(0) };
  });
  await page.keyboard.down('Shift');
  await drag(page, await scr(T.rot), await scr(T.to));
  await page.keyboard.up('Shift');
  o = await circle();
  expect(Math.abs(o.rotation)).toBeCloseTo(90, 3);
  expect(o.radius).toBeCloseTo(20, 0);
  // its outline is where the radii say
  const ends = await page.evaluate(() => {
    const o = sd.objOf('c');
    const c = sd.getPoint(o.pts[0]);
    return sd.circleHandles(o).map((h) => sd.angle(c, h.v) / sd.RAD);
  });
  expect(ends[0]).toBeCloseTo(o.radius, 6);
  expect(ends[1]).toBeCloseTo(o.radius2, 6);
  // saved and opened again
  const back = await page.evaluate(() =>
    sd.parseDoc(sd.toJSON()).d.layers[0].objects.find((x) => x.type === 'circle'),
  );
  expect([back.radius2, back.rotation]).toEqual([o.radius2, o.rotation]);
  // the panel: a second radius equal to the first makes it round again
  await page.getByLabel('Second radius').fill(String((o.radius * Math.PI) / 180));
  await page.getByLabel('Second radius').press('Enter');
  expect((await circle()).radius2).toBeUndefined();
  await page.getByLabel('Second radius').fill('0.1');
  await page.getByLabel('Second radius').press('Enter');
  const area = await page.locator('#measures').textContent();
  // a polygon of 12 points on its outline, inside it
  await page.getByLabel('Segments').fill('12');
  await page.getByRole('button', { name: 'Convert to polygon' }).click();
  const poly = await page.evaluate(() => {
    const o = sd.objOf('c');
    return { type: o.type, n: o.pts.length, invert: !!o.invert, radius: o.radius };
  });
  expect(poly).toEqual({ type: 'polygon', n: 12, invert: false, radius: undefined });
  expect(area).toMatch(/Radii/);
  // stretching a polygon moves its points
  const w = await page.evaluate(() => {
    const o = sd.objOf('c');
    const width = () =>
      Math.max(...o.pts.map((p) => sd.toLL(sd.getPoint(p))[0])) -
      Math.min(...o.pts.map((p) => sd.toLL(sd.getPoint(p))[0]));
    const a = width();
    sd.transformSel(1, 0, 1.5, 1);
    return width() / a;
  });
  expect(w).toBeCloseTo(1.5, 1);
});

test('save writes back to the open file, and opening restores the map', async ({ page }) => {
  // The system file dialog cannot be automated, so stand in for it
  await page.evaluate(() => {
    window.written = [];
    window.showSaveFilePicker = async () => ({
      name: 'world.json',
      createWritable: async () => ({ write: async (t) => void written.push(t), close: async () => {} }),
    });
  });
  await addSquare(page);
  await page.click('#save');
  await expect(page.locator('#fstate')).toHaveText('world.json');
  await page.fill('#docname', 'Second');
  await page.keyboard.press('Control+s');
  await expect.poll(() => page.evaluate(() => written.length)).toBe(2);
  const text = await page.evaluate(() => written[1]);
  expect(JSON.parse(text).name).toBe('Second');
  await page.click('#new');
  expect(await sizes(page)).toEqual([[], [], []]);
  await page.setInputFiles('#jsonfile', {
    name: 'w.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  });
  await expect.poll(() => sizes(page)).toEqual([[4], [], []]);
});

test('without the file API, save downloads', async ({ page }) => {
  await page.evaluate(() => (window.showSaveFilePicker = undefined));
  const download = page.waitForEvent('download');
  await page.click('#save');
  expect((await download).suggestedFilename()).toBe('Untitled-world.json');
});

test('the Earth map opens when there is no last session', async ({ page }) => {
  await page.reload();
  await page.waitForFunction(() => window.sd && sd.state.ready);
  expect(await page.evaluate(() => [sd.state.doc.name, sd.state.dirty, sd.undoStack.length])).toEqual([
    'Earth',
    false,
    0,
  ]);
  await page.click('#new'); // unedited, so nothing to confirm
  expect(await page.evaluate(() => sd.state.doc.name)).toBe('Untitled world');
});

test('autosave survives a reload', async ({ page }) => {
  await addSquare(page);
  await page.waitForTimeout(1200);
  await page.reload();
  await expect.poll(() => sizes(page).catch(() => null)).toEqual([[4], [], []]);
});

test('damaged and foreign files are refused or cleaned', async ({ page }) => {
  const parse = (t) =>
    page.evaluate((x) => {
      try {
        return sd.parseDoc(x).dropped;
      } catch (e) {
        return e.message;
      }
    }, t);
  expect(await parse('{}')).toBe('format');
  expect(await parse('{"format":"spheredraft","version":99,"layers":[],"points":{}}')).toBe('version');
  const bad = {
    format: 'spheredraft',
    points: {},
    layers: [{ objects: [{ type: 'line', pts: ['__proto__', 'x'] }] }],
  };
  expect(await parse(JSON.stringify(bad))).toBe(1);
});

test('files with one lat/long step load it into both', async ({ page }) => {
  const out = await page.evaluate(
    () =>
      sd.parseDoc(
        JSON.stringify({
          format: 'spheredraft',
          version: 1,
          points: {},
          layers: [],
          output: { gratStep: 5 },
        }),
      ).d.output,
  );
  expect([out.gratLat, out.gratLon, 'gratStep' in out]).toEqual([5, 5, false]);
});

test('the equator is drawn on its own in the SVG', async ({ page }) => {
  const svg = await page.evaluate(() => {
    Object.assign(sd.state.doc.output, { grat: true, gratEquator: true });
    return sd.svgText();
  });
  expect(svg).toContain('<g id="equator">');
});

for (const [file, name] of [
  ['earth.json', 'Earth'],
  ['agareth.json', 'Agareth: subdivisions, rivers and cities'],
])
  test(`the example ${file} opens`, async ({ page }) => {
    await page.setInputFiles('#jsonfile', fileURLToPath(new URL(`../../examples/${file}`, import.meta.url)));
    await expect(page.locator('#docname')).toHaveValue(name);
    expect(JSON.parse(readFileSync(new URL(`../../examples/${file}`, import.meta.url))).version).toBe(1);
  });

test('Help shows the guide, with contents that scroll to a section', async ({ page }) => {
  await page.click('#help');
  const d = page.locator('#helpd');
  await expect(d).toBeVisible();
  await expect(d.locator('h2')).toHaveText('SphereDraft guide');
  await expect(d.locator('h3', { hasText: 'Concepts' })).toBeVisible();
  await expect(d.locator('table').first()).toBeVisible();
  await d.locator('.toc button', { hasText: 'Keyboard shortcuts' }).click();
  await expect(d.locator('h3', { hasText: 'Keyboard shortcuts' })).toBeInViewport();
  await d.locator('button', { hasText: 'Close' }).click();
  await expect(d).toBeHidden();
  await page.keyboard.press('?');
  await expect(d).toBeVisible();
  await expect(d.locator('#helpbody nav')).toHaveCount(1);
});

test('the measuring tool gives the distance between two points', async ({ page }) => {
  await page.keyboard.press('m');
  const bar = page.locator('#mtext');
  await expect(bar).toHaveText('Click two points to measure');
  const n = (x) => Math.round(x).toLocaleString('en-US');
  const d = (a, b) => pathLength([fromLL(...a), fromLL(...b)]);
  await click(page, 0, 0);
  const [x, y] = await at(page, 10, 10);
  await page.mouse.move(x, y);
  await expect(bar).toHaveText(`Distance ${n(d([0, 0], [10, 10]) * 6371)}`); // follows the cursor
  await click(page, 10, 0);
  await page.mouse.move(x, y);
  await expect(bar).toHaveText(`Distance ${n(d([0, 0], [10, 0]) * 6371)}`); // the second click fixes it
  // measuring adds nothing to the map
  expect(await sizes(page)).toEqual([[], [], []]);
  await page.evaluate(() => {
    sd.state.doc.sphereRadius = 1;
    sd.panel();
  });
  await expect(bar).toHaveText(`Distance ${Number(d([0, 0], [10, 0]).toPrecision(4))}`);
  await click(page, 0, 20); // a third click starts again
  await expect(bar).toHaveText(/^Distance /);
  await page.keyboard.press('Escape');
  await expect(bar).toHaveText('Click two points to measure');
  await page.keyboard.press('v');
  await expect(page.locator('#measure')).toBeHidden();
});

test('Shift-drag over a selected shape boxes its points, and moves nothing', async ({ page }) => {
  await addSquare(page); // lon -15..15, lat 10..30, selected
  await page.keyboard.press('v');
  const before = await page.evaluate(() =>
    sd.state.doc.layers[0].objects[0].pts.map((p) => sd.state.doc.points[p]),
  );
  // start inside the square, box its bottom right corner
  await page.keyboard.down('Shift');
  await drag(page, await at(page, 5, 20), await at(page, 20, 5));
  await page.keyboard.up('Shift');
  expect(await page.evaluate(() => [...sd.vsel].length)).toBe(1);
  expect(
    await page.evaluate(() => sd.state.doc.layers[0].objects[0].pts.map((p) => sd.state.doc.points[p])),
  ).toEqual(before);
  // Shift-click on the shape still removes it from the selection
  await click(page, -5, 20, ['Shift']);
  expect(await page.evaluate(() => sd.sel.size)).toBe(0);
});

test('a click beside the globe deselects, a drag there does not', async ({ page }) => {
  await addSquare(page);
  await page.keyboard.press('v');
  const r = await page.evaluate(() => {
    const b = document.getElementById('globe').getBoundingClientRect();
    return [b.left + 5, b.top + 5];
  });
  expect(await page.evaluate(([x, y]) => sd.fromScr(x, y), [5, 5])).toBeFalsy();
  await drag(page, r, [r[0] + 60, r[1] + 5]);
  expect(await page.evaluate(() => sd.sel.size)).toBe(1);
  await page.mouse.click(...r);
  expect(await page.evaluate(() => sd.sel.size)).toBe(0);
});

test('selected shapes show their length or perimeter and area', async ({ page }) => {
  await addSquare(page);
  const m = page.locator('#measures');
  await expect(m).toContainText('Perimeter');
  const area = async () => +(await m.textContent()).match(/area ([\d,]+)/)[1].replaceAll(',', '');
  const small = await area();
  await page.getByText('Fill the larger side').click();
  const large = await area();
  // both sides together are the whole Earth
  expect(Math.abs(small + large - 4 * Math.PI * 6371 ** 2)).toBeLessThan(2);
  const parse = (r) =>
    page.evaluate(
      (x) =>
        sd.parseDoc(JSON.stringify({ format: 'spheredraft', points: {}, layers: [], sphereRadius: x })).d
          .sphereRadius,
      r,
    );
  expect(await parse(1737.4)).toBe(1737.4);
  expect(await parse(-3)).toBe(6371);
  expect(await parse('big')).toBe(6371);
});

test('labels at the edge move inside, or cross it whole when allowed', async ({ page }) => {
  const svgLabel = (inside) =>
    page.evaluate(async (inside) => {
      const d = sd.state.doc;
      Object.assign(d.output, { id: 'equirect', lon: 0, lat: 0, spin: 0, labelsInside: inside });
      if (!d.layers[2].objects.length)
        d.layers[2].objects.push({
          id: 'far',
          type: 'poi',
          name: 'Far eastern harbour',
          pts: [sd.addPoint(sd.fromLL(178, 0))],
        });
      const svg = new DOMParser().parseFromString(await sd.svgText(), 'image/svg+xml');
      const t = svg.querySelector('[data-layer] text');
      const c = svg.querySelector('[data-layer] circle');
      return {
        x: +t.getAttribute('x'),
        cx: +c.getAttribute('cx'),
        clipped: !!t.closest('[clip-path]'),
        width: +svg.documentElement.getAttribute('width'),
      };
    }, inside);
  const kept = await svgLabel(true);
  expect(kept.x).toBeLessThan(kept.cx); // moved to the left of its marker
  expect(kept.clipped).toBe(true);
  const free = await svgLabel(false);
  expect(free.x).toBeGreaterThan(free.cx); // beside the marker, past the edge
  expect(free.clipped).toBe(false);
});
