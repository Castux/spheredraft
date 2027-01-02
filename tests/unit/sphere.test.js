import test from 'node:test';
import assert from 'node:assert/strict';
import { angle, cross, dot, fromLL, norm, orient, toLL } from '../../src/core/vector.js';
import {
  circleArea,
  circleLength,
  circleRing,
  ellipseAxes,
  ellipsePoint,
  ellipseRing,
  leftArea,
  tangentFrame,
  onCircle,
  orientRing,
  pathLength,
  ringArea,
  ringContains,
  signedArea,
} from '../../src/core/arcs.js';
import { solid } from '../../src/core/solids.js';
import { llGrid, polyGrid } from '../../src/core/grids.js';

const cap = Array.from({ length: 360 }, (_, i) => fromLL(i, 30));

test('lat/long conversion round trips', () => {
  const [lon, lat] = toLL(fromLL(-123.4, 56.7));
  assert.ok(Math.abs(lon + 123.4) < 1e-9 && Math.abs(lat - 56.7) < 1e-9);
});

test('area and interior of a polar cap', () => {
  assert.ok(Math.abs(signedArea(cap) - Math.PI) < 1e-3);
  const small = orientRing(cap.slice().reverse(), false);
  assert.ok(ringContains(small, [0, 0, 1]));
  assert.ok(!ringContains(small, [0, 0, -1]));
  const large = orientRing(cap, true);
  assert.ok(!ringContains(large, [0, 0, 1]));
  assert.ok(ringContains(large, [0, 0, -1]));
});

for (const kind of ['ico', 'octa', 'octabutterfly', 'tetra', 'tetrastrip'])
  test(`${kind} is regular and its net matches the solid`, () => {
    for (const pole of ['vertex', 'face']) {
      const faces = solid(kind, pole);
      const sides = faces.flatMap((f) => [0, 1, 2].map((i) => angle(f.v[i], f.v[(i + 1) % 3])));
      assert.ok(Math.max(...sides) - Math.min(...sides) < 1e-9);
      const key = (p) => p.map((x) => Math.round(x * 1e5)).join();
      const seen = new Map();
      for (const f of faces) {
        assert.ok(dot(f.v[0], cross(f.v[1], f.v[2])) > 0, 'faces are counterclockwise from outside');
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3;
          const twin = seen.get(key(f.p[j]) + '|' + key(f.p[i]));
          if (twin) assert.ok(angle(twin[0], f.v[j]) < 1e-9 && angle(twin[1], f.v[i]) < 1e-9);
          seen.set(key(f.p[i]) + '|' + key(f.p[j]), [f.v[i], f.v[j]]);
        }
      }
    }
  });

test('hex grids have the expected cell counts', () => {
  const R = orient(0, 0, 0);
  for (const [kind, half] of [
    ['ico', 10],
    ['octa', 4],
    ['tetra', 2],
  ])
    for (const n of [1, 2, 3, 6]) {
      const pointy = polyGrid(kind, 'hex', n, 'vertex', R);
      assert.equal(pointy.centers.length, half * n * n + 2);
      assert.equal(pointy.count, half * n * n + 2);
      const flat = polyGrid(kind, 'hexflat', n, 'vertex', R);
      assert.equal(flat.centers.length, half * 3 * n * n + 2);
      assert.equal(flat.count, flat.centers.length);
      assert.equal(flat.corners.length, 2 * half * 3 * n * n);
    }
});

test('lat/long lines take separate steps, and can leave out the equator', () => {
  const g = llGrid(30, 10, false);
  const parallels = g.lines.filter((l) => l.length > 3);
  assert.equal(g.lines.length - parallels.length, 12);
  assert.equal(parallels.length, 17);
  const onEquator = (l) => l.every((v) => Math.abs(v[2]) < 1e-12);
  assert.ok(parallels.some(onEquator));
  assert.ok(!llGrid(30, 10, false, true).lines.some(onEquator));
});

test('pathLength and ringArea measure on the unit sphere', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  const octant = [fromLL(0, 0), fromLL(90, 0), fromLL(0, 90)];
  close(pathLength(octant, false), Math.PI);
  close(pathLength(octant, true), (3 * Math.PI) / 2);
  close(ringArea(octant), Math.PI / 2);
  close(ringArea(octant.slice().reverse()), Math.PI / 2);
  close(ringArea(octant, true), 4 * Math.PI - Math.PI / 2);
  // a 1° square at the equator is about (π/180)² in area
  const sq = [fromLL(0, 0), fromLL(1, 0), fromLL(1, 1), fromLL(0, 1)];
  assert.ok(Math.abs(ringArea(sq) / (Math.PI / 180) ** 2 - 1) < 1e-3);
  // the northern hemisphere, as a ring around the equator
  const eq = [0, 90, 180, 270].map((l) => fromLL(l, 0));
  close(pathLength(eq, true), 2 * Math.PI);
  close(ringArea(eq), 2 * Math.PI);
});

test('circles: outline, inside, length and area, up to almost the whole sphere', () => {
  for (const [lon, lat] of [
    [0, 90],
    [175, 0],
    [-60, -30],
    [33, 89.99],
  ])
    for (const deg of [0.5, 8, 60, 90, 120, 179]) {
      const c = fromLL(lon, lat);
      const r = (deg * Math.PI) / 180;
      const ring = circleRing(c, r);
      for (const v of ring) assert.ok(Math.abs(angle(c, v) - r) < 1e-9);
      // counterclockwise around the centre, so the cap around it is on the left, even past a hemisphere
      assert.ok(dot(cross(ring[0], ring[1]), c) > 0, `${deg}`);
      if (deg !== 90) {
        assert.equal(ringContains(orientRing(ring, deg > 90), c), true, `${deg}`);
        assert.ok(Math.abs(ringArea(ring, deg > 90) - circleArea(r)) / circleArea(r) < 1e-3, `${deg}`);
      }
      assert.ok(Math.abs(pathLength(ring, true) - circleLength(r)) / circleLength(r) < 1e-4);
      const q = onCircle(c, r, fromLL(lon + 40, lat - 40));
      assert.ok(Math.abs(angle(c, q) - r) < 1e-9);
    }
  assert.ok(Math.abs(circleArea(Math.PI / 2) - 2 * Math.PI) < 1e-12);
});

test('ellipses: a circle when both radii agree, radii along their directions, area as on a plane when small', () => {
  const c = norm([0.3, -0.5, 0.8]);
  for (const r of [0.2, 1.4, 2.9]) {
    const a = circleRing(c, r, 64);
    const b = ellipseRing(c, r, r, 0.7, 64);
    for (const v of b) assert.ok(Math.abs(angle(c, v) - r) < 1e-12);
    assert.ok(Math.abs(leftArea(a) - leftArea(b)) < 1e-9);
  }
  const rot = 0.6;
  const [u, w] = ellipseAxes(c, rot);
  const p = ellipsePoint(c, 0.3, 0.1, rot, 0);
  const q = ellipsePoint(c, 0.3, 0.1, rot, Math.PI / 2);
  assert.ok(Math.abs(angle(c, p) - 0.3) < 1e-12 && Math.abs(angle(c, q) - 0.1) < 1e-12);
  assert.ok(dot(p, u) > 0 && dot(q, w) > 0);
  // u is rot radians counterclockwise from east
  const [e, n] = tangentFrame(c);
  assert.ok(Math.abs(Math.atan2(dot(u, n), dot(u, e)) - rot) < 1e-12);
  const A = leftArea(ellipseRing(c, 0.003, 0.001, rot, 2048));
  assert.ok(Math.abs(A / (Math.PI * 0.003 * 0.001) - 1) < 1e-4);
  // a large ellipse past a hemisphere still has its inside on the left
  assert.ok(leftArea(ellipseRing(c, 2.8, 2.0, rot)) > 2 * Math.PI);
});
