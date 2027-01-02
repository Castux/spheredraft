import { expect, test } from '@playwright/test';
import { addSquare, at, click, drag, setup, sizes } from './helpers.js';

setup();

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
