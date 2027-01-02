import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

export const fixture = (f) => fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url));
let errors;

/* Screen position of a lat/long on the globe */
export const at = (page, lon, lat) =>
  page.evaluate(
    ([a, b]) => {
      const s = sd.toScr(sd.fromLL(a, b));
      const r = document.getElementById('globe').getBoundingClientRect();
      return [s[0] + r.left, s[1] + r.top];
    },
    [lon, lat],
  );
export const click = async (page, lon, lat, modifiers = []) => {
  const [x, y] = await at(page, lon, lat);
  for (const m of modifiers) await page.keyboard.down(m);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  for (const m of modifiers) await page.keyboard.up(m);
};
export const drag = async (page, from, to) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 6, from[1] + 6);
  await page.mouse.move(...to);
  await page.mouse.up();
};
export const sizes = (page) =>
  page.evaluate(() => sd.state.doc.layers.map((l) => l.objects.map((o) => o.pts.length)));
export const addSquare = (page) =>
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
export const importDialog = async (page, text, name = 'x.svg') => {
  await page.evaluate(([t, n]) => void sd.importText(t, n), [text, name]);
  await page.locator('#impd[open]').waitFor();
};

/* Registers the hooks every spec file needs: call it once at the top of each file */
export const setup = () => {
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
};
