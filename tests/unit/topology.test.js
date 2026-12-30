import test from 'node:test';
import assert from 'node:assert/strict';
import { angle, fromLL } from '../../src/core/vector.js';
import { ringContains, signedArea } from '../../src/core/arcs.js';
import { random } from './helpers.js';
import {
  coversLarger,
  joinLines,
  mergeRings,
  orientIds,
  splitLine,
  splitRing,
  unionRings,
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

/* Squares by their corners in degrees, as oriented rings of named points */
function shapes(defs) {
  const P2 = {};
  const pos2 = (id) => fromLL(...P2[id]);
  const ring = (name, pts) => {
    const ids = pts.map((p, i) => {
      const id = Array.isArray(p) ? `${name}${i}` : p;
      if (Array.isArray(p)) P2[id] = p;
      return id;
    });
    return orientIds(ids, false, pos2);
  };
  return { pos2, rings: defs.map(([n, pts]) => ring(n, pts)) };
}
const box = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/* A point is in the union exactly when it is in either shape: checked on a grid around them */
function checkUnion(ring, A, B, pos2) {
  const v = (p) => (typeof p === 'string' ? pos2(p) : p);
  const [U, VA, VB] = [ring, A, B].map((r) => r.map(v));
  let n = 0;
  for (let lon = -4.9; lon < 20; lon += 0.71)
    for (let lat = -4.9; lat < 20; lat += 0.73) {
      const q = fromLL(lon, lat);
      assert.equal(ringContains(U, q), ringContains(VA, q) || ringContains(VB, q), `at ${lon} ${lat}`);
      n++;
    }
  assert.ok(n > 1000);
}

test('overlapping polygons merge into their union', () => {
  const { pos2, rings } = shapes([
    ['a', box(0, 0, 10, 10)],
    ['b', box(5, 5, 15, 15)],
  ]);
  const { ring } = unionRings(...rings, pos2);
  assert.equal(ring.length, 8);
  assert.equal(ring.filter((p) => typeof p !== 'string').length, 2, 'two new points where outlines cross');
  checkUnion(ring, ...rings, pos2);
  checkUnion(unionRings(rings[1], rings[0], pos2).ring, ...rings, pos2);
});

test('union: one inside the other, apart, or leaving a hole', () => {
  let s = shapes([
    ['a', box(0, 0, 20, 20)],
    ['b', box(5, 5, 10, 10)],
  ]);
  assert.deepEqual(unionRings(...s.rings, s.pos2).ring, s.rings[0]);
  assert.deepEqual(unionRings(s.rings[1], s.rings[0], s.pos2).ring, s.rings[0]);
  s = shapes([
    ['a', box(0, 0, 10, 10)],
    ['b', box(20, 0, 30, 10)],
  ]);
  assert.equal(unionRings(...s.rings, s.pos2).error, 'apart');
  // a U and a bar across its top enclose a hole
  s = shapes([
    [
      'u',
      [
        [0, 0],
        [30, 0],
        [30, 20],
        [20, 20],
        [20, 10],
        [10, 10],
        [10, 20],
        [0, 20],
      ],
    ],
    ['b', box(-5, 15, 35, 25)],
  ]);
  assert.equal(unionRings(...s.rings, s.pos2).error, 'hole');
});

test('union with points the shapes share, or that sit on the other outline', () => {
  // b reuses a's corner a2 and reaches inside a: no duplicate or near-duplicate points come out
  const s = shapes([
    ['a', box(0, 0, 10, 10)],
    ['b', ['a2', [15, 12], [5, 5]]],
  ]);
  const { ring } = unionRings(...s.rings, s.pos2);
  checkUnion(ring, ...s.rings, s.pos2);
  const vs = ring.map((p) => (typeof p === 'string' ? s.pos2(p) : p));
  for (let i = 0; i < vs.length; i++) assert.ok(angle(vs[i], vs[(i + 1) % vs.length]) > 1e-6);
  assert.ok(ring.includes('a2'));
  // b's corner lies exactly on a's edge, b outside a
  const t = shapes([
    ['a', box(0, 0, 10, 10)],
    [
      'b',
      [
        [10, 5],
        [20, 0],
        [20, 10],
      ],
    ],
  ]);
  assert.equal(unionRings(...t.rings, t.pos2).error, 'apart', 'touching at one point is not overlapping');
  // b's corner on a's edge, reaching inside
  const w = shapes([
    ['a', box(0, 0, 10, 10)],
    [
      'b',
      [
        [10, 5],
        [20, 0],
        [20, 10],
        [5, 8],
      ],
    ],
  ]);
  checkUnion(unionRings(...w.rings, w.pos2).ring, ...w.rings, w.pos2);
});

test('union with a polygon that covers the larger side', () => {
  const s = shapes([
    ['a', box(0, 0, 10, 10)],
    ['b', box(5, 5, 15, 15)],
  ]);
  const big = s.rings[0].slice().reverse(); // everything outside the square
  const { ring } = unionRings(big, s.rings[1], s.pos2);
  assert.ok(coversLarger(ring, (p) => (typeof p === 'string' ? s.pos2(p) : p)));
});

test('union of random irregular shapes matches either-shape membership', () => {
  const rnd = random(11);
  const star = (name, cx, cy) => {
    const n = 5 + Math.floor(rnd.next() * 6);
    return [
      name,
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 2 * Math.PI;
        const r = 2 + rnd.next() * 6;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      }),
    ];
  };
  const seen = { ring: 0, apart: 0, hole: 0 };
  for (let k = 0; k < 300; k++) {
    const s = shapes([
      star('a', 5 + rnd.next() * 5, 5 + rnd.next() * 5),
      star('b', 5 + rnd.next() * 5, 5 + rnd.next() * 5),
    ]);
    const r = unionRings(...s.rings, s.pos2);
    assert.notEqual(r.error, 'tangle');
    if (r.ring) checkUnion(r.ring, ...s.rings, s.pos2);
    seen[r.ring ? 'ring' : r.error]++;
  }
  assert.ok(seen.ring > 250, JSON.stringify(seen));
});
