import { expect, test } from '@playwright/test';
import { at, drag, fixture, setup } from './helpers.js';

setup();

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
