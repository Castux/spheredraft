import { expect, test } from '@playwright/test';
import { fixture, importDialog, setup } from './helpers.js';

setup();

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
