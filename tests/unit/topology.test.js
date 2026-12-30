import test from 'node:test';
import assert from 'node:assert/strict';
import { fromLL } from '../../src/core/vector.js';
import { signedArea } from '../../src/core/arcs.js';
import {
  coversLarger,
  joinLines,
  mergeRings,
  orientIds,
  splitLine,
  splitRing,
} from '../../src/core/topology.js';

/* Named points on a 10° grid: 'a' is lon 0 lat 0, and so on */
const P = {
  a: [0, 0],
  b: [10, 0],
  c: [10, 10],
  d: [0, 10],
  e: [20, 0],
  f: [20, 10],
  m: [5, 5],
  x: [15, 5],
};
const pos = (id) => fromLL(...P[id]);
const area = (ids) => signedArea(ids.map(pos));
const sameRing = (r, ids) => {
  assert.equal(r.length, ids.length);
  const k = r.indexOf(ids[0]);
  assert.deepEqual([...r.slice(k), ...r.slice(0, k)], ids);
};

test('orientIds puts the inside on the left, whichever way the ring was drawn', () => {
  for (const ring of [
    ['a', 'b', 'c', 'd'],
    ['d', 'c', 'b', 'a'],
  ]) {
    assert.ok(area(orientIds(ring, false, pos)) > 0);
    const big = orientIds(ring, true, pos);
    assert.ok(area(big) < 0 && coversLarger(big, pos));
  }
});

test('neighbors merge across their shared border', () => {
  const A = orientIds(['a', 'b', 'c', 'd'], false, pos);
  const B = orientIds(['c', 'f', 'e', 'b'], false, pos);
  const { ring } = mergeRings(A, B);
  sameRing(ring, ['a', 'b', 'e', 'f', 'c', 'd']);
  assert.ok(Math.abs(area(ring) - area(A) - area(B)) < 1e-12);
  sameRing(mergeRings(B, A).ring, ['a', 'b', 'e', 'f', 'c', 'd']);
});

test('merging needs one continuous shared border', () => {
  const A = orientIds(['a', 'b', 'c', 'd'], false, pos);
  assert.equal(mergeRings(A, orientIds(['b', 'e', 'x'], false, pos)).error, 'border'); // one point
  assert.equal(mergeRings(A, orientIds(['b', 'x', 'd', 'm'], false, pos)).error, 'border'); // two separate points
});

test('a polygon splits along a straight cut or a path', () => {
  const R = orientIds(['a', 'b', 'c', 'd'], false, pos);
  for (const cut of [
    ['a', 'c'],
    ['a', 'm', 'c'],
    ['c', 'm', 'a'],
  ]) {
    const { rings } = splitRing(R, cut, pos);
    assert.equal(rings.length, 2);
    for (const r of rings) assert.ok(area(r) > 0, 'both pieces keep the inside on the left');
    assert.ok(Math.abs(area(rings[0]) + area(rings[1]) - area(R)) < 1e-12);
  }
});

test('a cut that leaves the polygon, or follows an edge, is refused', () => {
  const R = orientIds(['a', 'b', 'c', 'd'], false, pos);
  assert.equal(splitRing(R, ['b', 'x', 'd'], pos).error, 'outside');
  assert.equal(splitRing(R, ['a', 'b'], pos).error, 'edge');
  assert.equal(splitRing(R, ['a', 'm'], pos).error, 'ends');
  assert.equal(splitRing(R, ['a', 'a'], pos).error, 'ends');
});

test('splitting a polygon that covers the larger side', () => {
  const R = orientIds(['a', 'b', 'c', 'd'], true, pos);
  const { rings } = splitRing(R, ['b', 'x', 'c'], pos);
  assert.deepEqual(rings.map((r) => coversLarger(r, pos)).sort(), [false, true]);
});

test('polylines join at a shared end, or at their nearest ends', () => {
  assert.deepEqual(joinLines(['a', 'b'], ['e', 'b'], pos), ['a', 'b', 'e']);
  assert.deepEqual(joinLines(['b', 'a'], ['b', 'e'], pos), ['e', 'b', 'a']);
  assert.deepEqual(joinLines(['a', 'b'], ['f', 'e'], pos), ['a', 'b', 'e', 'f']);
  assert.deepEqual(splitLine(['a', 'b', 'e', 'f'], 'e'), [
    ['a', 'b', 'e'],
    ['e', 'f'],
  ]);
  assert.equal(splitLine(['a', 'b', 'e'], 'a'), null);
});
