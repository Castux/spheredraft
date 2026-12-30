# Handover

State of the project on 2026-12-30, version 0.3.0.

## Where it stands

Everything in the README works. The tool began as a single generated HTML file. This repository is that file split into modules, with the behavior kept and one bug fixed (see the changelog).

**Tested automatically:** projection round trips, polygon filling across every map cut, nets, grid counts, SVG path parsing, and in Chromium: drawing, shared borders, transforms, clipboard, imports, exports, saving, opening and autosave.

**Not tested:**

- Saving through the real system file dialog. The tests replace it with a stand-in.
- Firefox and Safari.
- Touch, including pinch zoom. The code is there but has never been tried on a device.
- SVG files from real Illustrator, Inkscape, Figma or Affinity exports. The fixture is handwritten.

## Decisions, and why

| Decision                                                              | Reason                                                                                                               |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Points are unit vectors `[x, y, z]`, stored once and referenced by id | No special cases at poles or the antimeridian, and shared borders come for free                                      |
| Every edge is the shortest great-circle arc                           | Project requirement. Two exactly opposite points have no single shortest arc, so such edges are refused              |
| Styles belong to layers, objects have none                            | Decided by the owner: this is for data visualization. Each category of data gets its own layer                       |
| Points of interest and labels are one type                            | Decided by the owner. The layer decides whether the point, the name or both show                                     |
| Polygons have one ring and no holes                                   | Decided by the owner: a layer on top, filled with the sea color, does the job. SVG holes are imported as such shapes |
| A polygon's inside is its smaller side, unless `invert` is set        | A ring on a sphere has two possible insides                                                                          |
| Polyhedral faces use the gnomonic projection                          | Great circles stay straight within a face, and hex grids match across folds                                          |
| Hexes follow the selected polyhedron                                  | Requested. Other projections fall back to the icosahedron                                                            |
| Matching PolyGlobe's nets was not required                            | Decided by the owner                                                                                                 |
| Drawing happens on the globe only, with a live flat preview           | Decided by the owner. Editing on the flat map would need care around cuts                                            |
| One HTML file, no framework, no runtime dependency                    | Easy to host, and runs from disk                                                                                     |

## Known limits

- PolyGlobe (an earlier draft) shares these layouts exactly: icosahedron and octahedron with a vertex at the pole, equirectangular, and the two-hemisphere stereographic. Its tetrahedron, butterfly and face-at-pole layouts differ. Matching them is not a goal.
- An SVG export contains the projected map. Shapes cut by a map edge come back in pieces when reimported, so JSON is the master format.
- The orthographic projection squeezes the rim, so images reimported from it lose detail there.
- Lake shapes do not follow the background color, and they cover a background image.
- With thousands of shapes, each redraw projects everything again. 200 polygons with 10,000 points took about 20 ms for the globe and 30 ms for the flat map.
- Self-crossing polygons are not checked for, and their fill is not well defined.
- `src/app` modules import each other in cycles. That is safe because no module does work while loading, apart from looking up its canvas. Keep it that way: put startup code in an `init…()` function called from `src/main.js`.

## Suggested next steps

1. Try saving over a local file in Chrome or Edge, then the untested browsers and touch.
2. Import a few real files from the vector editors you use, and add any that fail as fixtures.
3. Pick a final name. "SphereDraft" was a placeholder. The name is also in the JSON `format` field and the IndexedDB name, so renaming those would need a migration.
4. Ideas not started: GeoJSON export, simplifying imported shapes, editing on the flat map, curved labels, printing across pages, merging polygons that overlap without sharing a border.

## Publishing

The code is at <https://github.com/Castux/spheredraft>. `.github/workflows/ci.yml` runs `npm run check` on every push and pull request. On pushes to `main` it then publishes `dist/` to <https://snake-eyes.io/spheredraft/>. There are no releases or version tags.
