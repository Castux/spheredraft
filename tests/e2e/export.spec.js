import { expect, test } from '@playwright/test';
import { addSquare, fixture, importDialog, setup } from './helpers.js';

setup();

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

test('the equator is drawn on its own in the SVG', async ({ page }) => {
  const svg = await page.evaluate(() => {
    Object.assign(sd.state.doc.output, { grat: true, gratEquator: true });
    return sd.svgText();
  });
  expect(svg).toContain('<g id="equator">');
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
