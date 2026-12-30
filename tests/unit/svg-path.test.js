import test from 'node:test';
import assert from 'node:assert/strict';
import { pathSubs } from '../../src/core/svg-path.js';

const parse = (d) => pathSubs(d, (x, y) => [x, y], 0.01);
const round = (subs) => subs.map((s) => s.pts.map((p) => p.map((x) => +x.toFixed(3))));

test('relative and absolute lines, implicit repeats', () => {
  assert.deepEqual(round(parse('M1 2 3 4l1,1-1-1H9v2')), [
    [
      [1, 2],
      [3, 4],
      [4, 5],
      [3, 4],
      [9, 4],
      [9, 6],
    ],
  ]);
});

test('closing, and starting again after a close', () => {
  const s = parse('M0 0h4v4zl-2-2');
  assert.deepEqual(
    s.map((x) => x.closed),
    [true, false],
  );
  assert.deepEqual(round(s)[1], [
    [0, 0],
    [-2, -2],
  ]);
});

test('arcs with packed flags stay on the circle', () => {
  const [s] = parse('M0,0a5 5 0 0110 0');
  assert.ok(s.pts.length > 5);
  for (const [x, y] of s.pts) assert.ok(Math.abs(Math.hypot(x - 5, y) - 5) < 1e-9);
});

test('smooth curves mirror the previous control point', () => {
  const [a] = parse('M0 0C0 5 5 5 5 0S10-5 10 0');
  const [b] = parse('M0 0C0 5 5 5 5 0C5-5 10-5 10 0');
  assert.deepEqual(round([a]), round([b]));
});

test('a damaged path keeps the part before the error', () => {
  assert.deepEqual(round(parse('M0 0L5 5L')), [
    [
      [0, 0],
      [5, 5],
    ],
  ]);
  assert.deepEqual(parse('nonsense'), []);
});
