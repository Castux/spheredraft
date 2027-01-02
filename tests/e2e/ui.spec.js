import { expect, test } from '@playwright/test';
import { pathLength } from '../../src/core/arcs.js';
import { fromLL } from '../../src/core/vector.js';
import { addSquare, at, click, drag, setup, sizes } from './helpers.js';

setup();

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
