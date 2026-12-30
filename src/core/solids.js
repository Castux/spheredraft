/* Polyhedra as faces: 3D vertices plus their place in the flat net. Counterclockwise from outside. */
import { DEG, RAD, cross, dot, fromLL, matVec, norm, rotAB } from './vector.js';

export const SIN60 = Math.sqrt(3) / 2;
export function solid(kind, pole) {
  let F = [];
  const N = [0, 0, 1];
  const S = [0, 0, -1];
  if (kind.startsWith('ico')) {
    const la = Math.atan(0.5) * DEG;
    const U = (i) => fromLL(-180 + 72 * i, la);
    const L = (i) => fromLL(-144 + 72 * i, -la);
    for (let i = 0; i < 5; i++) {
      F.push([
        [N, U(i), U(i + 1)],
        [
          [i + 0.5, 3 * SIN60],
          [i, 2 * SIN60],
          [i + 1, 2 * SIN60],
        ],
      ]);
      F.push([
        [U(i), L(i), U(i + 1)],
        [
          [i, 2 * SIN60],
          [i + 0.5, SIN60],
          [i + 1, 2 * SIN60],
        ],
      ]);
      F.push([
        [U(i + 1), L(i), L(i + 1)],
        [
          [i + 1, 2 * SIN60],
          [i + 0.5, SIN60],
          [i + 1.5, SIN60],
        ],
      ]);
      F.push([
        [L(i), S, L(i + 1)],
        [
          [i + 0.5, SIN60],
          [i + 1, 0],
          [i + 1.5, SIN60],
        ],
      ]);
    }
  } else if (kind === 'octa') {
    const E = (i) => fromLL(-180 + 90 * i, 0);
    for (let i = 0; i < 4; i++) {
      F.push([
        [N, E(i), E(i + 1)],
        [
          [i + 0.5, 2 * SIN60],
          [i, SIN60],
          [i + 1, SIN60],
        ],
      ]);
      F.push([
        [E(i), S, E(i + 1)],
        [
          [i, SIN60],
          [i + 0.5, 0],
          [i + 1, SIN60],
        ],
      ]);
    }
  } else if (kind === 'octabutterfly') {
    const E = (i) => fromLL(-180 + 90 * i, 0);
    const A = [150, 210, 270, 330];
    for (let i = 0; i < 4; i++) {
      const p = [Math.cos(A[i] * RAD), Math.sin(A[i] * RAD)];
      const q = [Math.cos((A[i] + 60) * RAD), Math.sin((A[i] + 60) * RAD)];
      F.push([
        [N, E(i), E(i + 1)],
        [[0, 0], p, q],
      ]);
      F.push([
        [E(i), S, E(i + 1)],
        [p, [p[0] + q[0], p[1] + q[1]], q],
      ]);
    }
  } else {
    const la = -Math.asin(1 / 3) * DEG;
    const A = fromLL(-60, la);
    const B = fromLL(60, la);
    const C = fromLL(180, la);
    if (kind === 'tetrastrip') {
      F.push(
        [
          [N, A, B],
          [
            [0.5, SIN60],
            [0, 0],
            [1, 0],
          ],
        ],
        [
          [N, B, C],
          [
            [0.5, SIN60],
            [1, 0],
            [1.5, SIN60],
          ],
        ],
        [
          [C, B, A],
          [
            [1.5, SIN60],
            [1, 0],
            [2, 0],
          ],
        ],
        [
          [N, C, A],
          [
            [2.5, SIN60],
            [1.5, SIN60],
            [2, 0],
          ],
        ],
      );
    } else {
      F.push(
        [
          [N, A, B],
          [
            [1, 2 * SIN60],
            [0.5, SIN60],
            [1.5, SIN60],
          ],
        ],
        [
          [N, C, A],
          [
            [1, 2 * SIN60],
            [0, 2 * SIN60],
            [0.5, SIN60],
          ],
        ],
        [
          [N, B, C],
          [
            [1, 2 * SIN60],
            [1.5, SIN60],
            [2, 2 * SIN60],
          ],
        ],
        [
          [A, C, B],
          [
            [0.5, SIN60],
            [1, 0],
            [1.5, SIN60],
          ],
        ],
      );
    }
  }
  if (pole === 'face') {
    let best = null;
    for (const [v] of F)
      if (v.includes(N)) {
        const c = norm([0, 1, 2].map((k) => v[0][k] + v[1][k] + v[2][k]));
        if (!best || c[0] > best[0] + 1e-9) best = c;
      }
    const R = rotAB(best, N);
    F = F.map(([v, p]) => [v.map((x) => matVec(R, x)), p]);
  }
  return F.map(([v, p]) => ({ v, p }));
}
export function inv3(a, b, c) {
  // inverse of the matrix with columns a,b,c
  const d = dot(a, cross(b, c));
  const s = (u) => [u[0] / d, u[1] / d, u[2] / d];
  return [s(cross(b, c)), s(cross(c, a)), s(cross(a, b))];
}
