import { expect, test } from '@playwright/test';
import { at, click, drag, setup } from './helpers.js';

setup();

test('circles: drawn around a shared center, resized, measured, scaled, saved and deleted', async ({
  page,
}) => {
  await page.evaluate(() => {
    sd.state.doc.sphereRadius = 1;
    sd.state.view.lon = 0;
    sd.state.view.lat = 20;
    sd.dirtyAll();
    // screen positions come from the last globe drawing: wait for the one with the new view
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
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
    // screen positions come from the last globe drawing: wait for the one with the new view
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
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
