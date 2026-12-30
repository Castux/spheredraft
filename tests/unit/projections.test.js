import test from 'node:test';
import assert from 'node:assert/strict';
import { angle, matVec } from '../../src/core/vector.js';
import { nearestOnArc, orientRing, ringContains } from '../../src/core/arcs.js';
import { fillPath, strokePath } from '../../src/core/clip.js';
import { makeProj } from '../../src/core/projections.js';
import { boxOf, boxSampler, eqSampler, localPart, localSampler } from '../../src/core/raster.js';
import { fromLL } from '../../src/core/vector.js';
import { allConfigs, planarWinding, random, star } from './helpers.js';

const name = (c) => JSON.stringify(c);
/* Points this close to a map edge are skipped: the outline is a polygon, not a true curve */
const nearMapEdge = (c, P, l) =>
  (c.id === 'mercator' && Math.abs(l[2]) > 0.99) ||
  (P.type === 'cyl' && l[0] < 0 && Math.abs(l[1]) < 0.01) ||
  (c.id === 'ortho' && Math.abs(l[0]) < 0.02) ||
  (c.double && Math.abs(l[0]) < 0.005) ||
  (P.type === 'azi' && l[0] < -0.999);

test('inverse undoes forward for every projection', () => {
  const rnd = random();
  for (const c of allConfigs()) {
    const P = makeProj(c);
    for (let i = 0; i < 1500; i++) {
      const v = rnd.vector();
      if (!P.visible(v) || (c.id === 'mercator' && Math.abs(v[2]) > 0.99)) continue;
      const back = P.inv(...P.fwd(v));
      assert.ok(back, `${name(c)}: no inverse`);
      assert.ok(angle(v, back) < (P.type === 'cyl' ? 1e-4 : 1e-6), `${name(c)}: off by ${angle(v, back)}`);
    }
  }
});

test('world maps stay accurate right beside the poles', () => {
  for (const id of ['equirect', 'mollweide', 'robinson', 'equalearth']) {
    const P = makeProj({ id });
    for (let lat = 85; lat < 89.999; lat += 0.003)
      for (const [lon, sign] of [
        [10, 1],
        [170, 1],
        [-179, -1],
      ]) {
        const v = fromLL(lon, sign * lat);
        const back = P.inv(...P.fwd(v));
        assert.ok(back && angle(v, back) < 1e-3, `${id} at ${lon}, ${sign * lat}`);
      }
  }
});

test('filled polygons cover exactly the right points, across every map cut', () => {
  const rnd = random();
  const rings = Array.from({ length: 14 }, (_, i) => [
    star(rnd, rnd.vector(), 0.1 + rnd.next() * 1.3, 5 + (i % 9)),
    i % 3 === 0,
  ]);
  const ll = (...p) => p.map(([lon, lat]) => fromLL(lon, lat));
  // Hard cases: vertices and edges exactly on the antimeridian, the equator, face edges and a pole
  rings.push([ll([170, 60], [180, 60], [180, -20], [170, -20]), false]);
  rings.push([ll([0, 60], [90, 60], [180, 60], [-90, 60]), false]);
  rings.push([ll([0, 60], [90, 60], [180, 60], [-90, 60]), true]);
  rings.push([ll([-180, 0], [-90, 0], [-90, 90]), false]);
  rings.push([ll([0, 0], [90, 0], [180, 0], [-90, 0.1]), false]);
  for (const c of allConfigs()) {
    const P = makeProj(c);
    for (const [r, invert] of rings) {
      const ring = orientRing(r, invert);
      const loops = fillPath(
        P,
        ring.map((v) => matVec(P.R, v)),
        1e-4,
      );
      for (let i = 0; i < 200; i++) {
        const v = rnd.vector();
        const l = matVec(P.R, v);
        if (!P.visible(l) || nearMapEdge(c, P, l)) continue;
        if (ring.some((a, j) => angle(v, nearestOnArc(v, a, ring[(j + 1) % ring.length])) < 0.006)) continue;
        assert.equal(planarWinding(loops, ...P.fwd(l)) !== 0, ringContains(ring, v), name(c));
      }
    }
  }
});

test('strokes stay inside the map and never jump across a cut', () => {
  const rnd = random();
  for (const c of allConfigs()) {
    const P = makeProj(c);
    const [x0, y0, x1, y1] = P.bounds.map((b, i) => b + (i < 2 ? -1e-6 : 1e-6));
    for (let i = 0; i < 60; i++) {
      const pts = [rnd.vector(), rnd.vector(), rnd.vector()].map((v) => matVec(P.R, v));
      for (const line of strokePath(P, pts, true, 1e-3)) {
        for (const [x, y] of line.pts)
          assert.ok(x >= x0 && x <= x1 && y >= y0 && y <= y1, `${name(c)}: ${x}, ${y} is outside`);
        if (P.type !== 'cyl') continue;
        for (let j = 1; j < line.pts.length; j++)
          assert.ok(Math.abs(line.pts[j][0] - line.pts[j - 1][0]) < 2.2, `${name(c)}: jump`);
      }
    }
  }
});

test('double hemisphere discs touch at the same place on the globe', () => {
  const P = makeProj({ id: 'stereo', lon: 20, lat: 40, double: true });
  assert.ok(angle(P.inv(-1e-7, 0), P.inv(1e-7, 0)) < 1e-5);
});

test('part of an equirectangular map is sampled inside its edges only', () => {
  // 4 × 2 pixels: left half red, right half blue
  const data = new Uint8ClampedArray(4 * 2 * 4);
  for (let i = 0; i < 8; i++) data.set(i % 4 < 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
  const img = { w: 4, h: 2, data };
  const o = [0, 0, 0, 0];
  for (const [box, inside, outside] of [
    [
      { west: 10, east: 50, south: 20, north: 40 },
      [
        [15, 30, 'red'],
        [45, 30, 'blue'],
      ],
      [
        [5, 30],
        [30, 45],
        [55, 30],
      ],
    ],
    // across the 180° meridian
    [
      { west: 170, east: -170, south: -10, north: 10 },
      [
        [172, 0, 'red'],
        [-172, 0, 'blue'],
      ],
      [
        [160, 0],
        [-160, 0],
      ],
    ],
  ]) {
    const b = boxOf(box);
    for (const S of [boxSampler(img, b), eqSampler({ ...img, box: b })]) {
      for (const [lon, lat, c] of inside) {
        S(fromLL(lon, lat), o);
        assert.equal(o[3], 255);
        assert.equal(c === 'red' ? o[0] : o[2], 255, `${lon}, ${lat}`);
      }
      for (const [lon, lat] of outside) {
        S(fromLL(lon, lat), o);
        assert.equal(o[3], 0, `${lon}, ${lat}`);
      }
    }
  }
});

test('a local map is the same shape wherever it is placed, even on a pole', () => {
  const w = 300;
  const h = 200;
  // the corners of the picture, seen from its centre: same distances and bearings anywhere
  const shape = (I) => {
    const L = localPart(I, w, h);
    const c = L.toWorld(0, 0);
    return [
      [L.X, L.Y],
      [-L.X, L.Y],
      [L.X * 0.3, -L.Y],
    ].map(([x, y]) => {
      const v = L.toWorld(x, y);
      // round trip through the plane
      const p = L.toPlane(v);
      assert.ok(Math.abs(p[0] - x) < 1e-9 && Math.abs(p[1] - y) < 1e-9);
      return angle(c, v);
    });
  };
  for (const id of ['stereo', 'laea', 'aeqd']) {
    const a = shape({ id, lon: 10, lat: 0, spin: 0, width: 40 });
    for (const [lon, lat, spin] of [
      [-120, 89.9, 30],
      [0, 90, 0],
      [45, -90, -70],
      [170, 60, 180],
    ])
      shape({ id, lon, lat, spin, width: 40 }).forEach((b, i) => assert.ok(Math.abs(b - a[i]) < 1e-9, id));
  }
  // width is measured in degrees of arc across the middle
  const L = localPart({ id: 'stereo', lon: 0, lat: 0, spin: 0, width: 40 }, w, h);
  assert.ok(Math.abs(angle(L.toWorld(-L.X, 0), L.toWorld(L.X, 0)) - (40 * Math.PI) / 180) < 1e-9);
  // the picture is sampled inside its rectangle only; up is north with no rotation
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(i < (w * h) / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
  const S = localSampler({ w, h, data }, { id: 'stereo', lon: 0, lat: 0, spin: 0, width: 40 });
  const o = [0, 0, 0, 0];
  S(fromLL(0, 5), o);
  assert.deepEqual([o[0], o[3]], [255, 255]);
  S(fromLL(0, -5), o);
  assert.deepEqual([o[2], o[3]], [255, 255]);
  for (const p of [fromLL(25, 0), fromLL(0, 16), fromLL(180, 0)]) {
    S(p, o);
    assert.equal(o[3], 0);
  }
});
