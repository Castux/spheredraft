import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arcsCross } from '../../src/core/arcs.js';

for (const file of ['demo.json', 'earth.json', 'agareth.json'])
  test(`${file}: polygons are simple rings`, () => {
    const d = JSON.parse(readFileSync(new URL(`../../examples/${file}`, import.meta.url)));
    for (const l of d.layers)
      for (const o of l.objects) {
        if (o.type !== 'polygon') continue;
        assert.equal(new Set(o.pts).size, o.pts.length, `${o.name} passes through a point twice`);
        const v = o.pts.map((p) => d.points[p]);
        const n = v.length;
        for (let i = 0; i < n; i++)
          for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue; // neighbors around the end
            assert.ok(!arcsCross(v[i], v[(i + 1) % n], v[j], v[(j + 1) % n]), `${o.name} crosses itself`);
          }
      }
  });
