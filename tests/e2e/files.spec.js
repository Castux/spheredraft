import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { addSquare, setup, sizes } from './helpers.js';

setup();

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

for (const [file, name] of [
  ['earth.json', 'Earth'],
  ['agareth.json', 'Agareth: subdivisions, rivers and cities'],
])
  test(`the example ${file} opens`, async ({ page }) => {
    await page.setInputFiles('#jsonfile', fileURLToPath(new URL(`../../examples/${file}`, import.meta.url)));
    await expect(page.locator('#docname')).toHaveValue(name);
    expect(JSON.parse(readFileSync(new URL(`../../examples/${file}`, import.meta.url))).version).toBe(1);
  });
