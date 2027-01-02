# Architecture

## Layout

```
index.html        page markup
src/main.js       startup, and the debug handle
src/styles.css
src/core/         geometry. No DOM, no imports from src/app (enforced by lint)
src/app/          state, drawing, input, files, and the side panel:
                    panel.js (shared helpers, tabs), panel-layers.js, panel-map.js, panel-image.js
                    views.js draws the globe and flat map, overlay.js the editing handles over the globe
tests/unit/       Node tests for src/core
tests/e2e/        Playwright tests against the built file
examples/         sample maps: the Earth from Natural Earth data, and an invented world
docs/guide.md     the user guide, also built into the page and shown by Help
```

Each module starts with a comment saying what it is for.

## Conventions

- **World frame:** x points to lat 0 lon 0, y to lat 0 lon 90E, z to the north pole.
- **Local frame:** the world turned by a projection's orientation. A projection is centered on +x, with north towards +z.
- **Plane:** what a projection returns. y points up. Pixels are `cx + x * s`, `cy - y * s`, with `T = { s, cx, cy }`.
- Rings run counterclockwise seen from outside the sphere, with the inside on the left. `orientRing()` guarantees it.
- Widths and text sizes are in 1/1200 of the flat map's width, so preview and exports look the same. On the globe they are pixels.

Short names used throughout: `v` a unit vector, `P` a projection, `T` a plane-to-pixel transform, `u` the size of one style unit in pixels, `sel` and `vsel` the selected object and point ids.

## From document to pixels

1. `makeProj(cfg)` in `core/projections.js` builds a projection. It sets `R` and `R0`, then one builder per kind (`cylProj`, `aziProj`, `luneProj`, `polyProj`) fills in the rest:
   - `R`, `R0`: world to local matrices. `R` includes a tiny rotation (3e-7 rad), explained below. `R0` does not.
   - `fwd(v)`, `inv(x, y)`: local vector to plane and back. `inv` returns `null` outside the map.
   - `bounds`, `outline`, `folds`: for fitting, clipping and drawing the frame.
   - `pieces`: the parts between cuts. One for world maps (cut at the antimeridian), one or two discs for azimuthal maps and Nicolosi, one per face for polyhedra, one cut along half meridians for HEALPix and Peirce quincuncial.
2. `strokePath()` and `fillPath()` in `core/clip.js` clip arcs and rings to each piece and return plane polylines.
3. `layerItems()` and `gridItems()` in `app/scene.js` turn the document into a display list.
4. `paintMap()` draws that list to a canvas. `svgText()` in `app/export.js` writes the same list as SVG.

The globe is just another projection (orthographic, centered on the camera) and uses the same path.

### Clipping

Each piece has `clip(a, b, out)`, which pushes the visible parts of an arc. Where a part starts or ends on the piece's border, it also gives the position along that border as a number from 0 to `L`, counterclockwise. `fillPath()` joins the parts by walking the border from each exit to the next entry. A ring that never meets the border is either inside, outside, or around the whole piece, which one point test settles.

This works for polygons of any size, including those around a pole or larger than a hemisphere.

The tiny rotation in `R` is there because snapping puts points exactly on poles, the antimeridian and face edges, where "inside or outside" has no answer. Turning everything by an invisible amount avoids that. Do not remove it. Use `R` for shapes and `R0` for images, the pointer and grid placement.

After projection, `paintMap()` and `svgText()` also cut everything at the map's outline, item by item so that layers keep their order. Markers and names are not cut on the globe, nor when `output.labelsInside` is off. When it is on, `labelAt()` in `app/scene.js` moves a name that would cross the outline to the nearest place where it fits.

## State and history

`app/state.js` holds one mutable `state` object. `state.doc` is the document, and is the only part that is saved or undone.

To change the document: modify it, then call `commit()`. That removes unused points, stores an undo step, redraws and schedules an autosave. While a gesture is in progress, change the document and call `dirtyAll()`, then `commit()` once at the end. `restore(state.lastSnapshot)` abandons uncommitted changes.

On startup, `start()` in `main.js` restores the autosaved session, or else loads `examples/earth.json`, which the build includes in the page (about 625 KB of its 740 KB). The browser tests wait for `state.ready`, then start each test from a blank map.

`panel()` in `app/panel.js` rebuilds the side panel from state, one tab per module (`panel-layers.js`, `panel-map.js`, `panel-image.js`). Call it when the selection or the shown fields change.

## Styles

Styles belong to layers. Objects have none of their own, so every object on a layer looks the same, and each category of data gets its own layer. A point of interest shows its marker, its name or both, as its layer's `showMarker` and `showName` say. With the marker hidden, the name is centered on the point.

Imports keep this rule: each style found in an SVG becomes a layer. Importing into the active layer gives everything that layer's style.

## Merge and split

`core/topology.js` works on lists of point ids, and has unit tests. Merging two polygons gives their union, as drawn: they need not share any points. Crossings of the two outlines become new points. Neighbors that share one continuous border, and do not otherwise overlap, are joined along it exactly instead. A union that would enclose a hole, or two polygons that do not overlap, are refused.

The union nudges one outline by 2e-9 radians while computing, because points the two shapes share, or that sit exactly on the other's outline, have no clear inside or outside. Crossings within 1e-7 radians of an existing point become that point. A randomized test checks unions point by point.

A polygon splits along a path whose ends are points of its border: two selected points, or a polyline drawn across it, which then becomes the shared border of the two pieces. Merge and split work only within one layer. `app/editing.js` turns the selection into those calls. It also holds the other edits to shapes: placing and inserting points, and the check that no edge joins two exactly opposite points.

Rings are oriented with the inside on the left before merging or splitting, so polygons that cover the larger side of the sphere work too. A result's `invert` is set from its area.

## Circles and ellipses

Circles are the one shape whose outline is not made of great-circle arcs. A circle is stored as a center and a `radius`, in degrees; an ellipse adds `radius2` and `rotation`. Both are measured from the center along the sphere (see `docs/file-format.md`). `ellipseRing()` in `core/arcs.js` turns either into a ring of 256 short arcs wherever it is drawn, so the projection and clipping code never sees a curve. A round circle is picked and measured exactly from its center and radius; an ellipse is picked on its ring, and measured on a finer ring of 2048 arcs. Merge, split, snapping and shared points ignore their outlines.

When the selection moves, scales or stretches, `moveCircles()` in `app/transform.js` works out the new radii and rotation from where the ellipse's axes went.

## Import

SVG and GeoJSON both become the same flat shapes (`app/import-svg.js`, `geoShapes()`), then `placeShapes()` puts them on the sphere. Straight segments are subdivided until they match the great circles closely enough.

SVG files are untrusted. They are laid out in a sandboxed frame with scripts and network turned off, which lets the browser resolve stylesheets and transforms. Keep the `sandbox` attribute and the content security policy. The build prints a warning about that policy, which can be ignored: the plugin mistakes the frame's policy for the page's own.

## Recipes

**Add a world map projection:** add it to `PROJ` and `CYL` in `core/projections.js`. `CYL[id]` takes a latitude in radians and returns `[xScale, y]`, where x is longitude times `xScale`. The inverse is built automatically. Poles must be at a finite height.

**Add an interrupted world map** whose cuts are half meridians around some axis: see `cutPiece()` in `core/lunes.js`, which HEALPix (around the poles) and Peirce quincuncial (around the center) use. The formula is given per lune, and must map each lune's border to straight segments. The map is still one piece, cut only along the listed half meridians, so shapes stay whole wherever the lunes join.

**Add an azimuthal projection:** add it to `PROJ` and `AZI`, as a pair of functions: radius from angle, and angle from radius.

**Add a net:** add a branch to `solid()` in `core/solids.js`, listing faces with 3D and flat vertices, counterclockwise in both. Add it to `PROJ`, and to the solid test. Grids need all faces to be equal equilateral triangles.

New projections appear in the menus on their own, and the projection tests pick them up from `PROJ`.

**Add a tool:** add it to `TOOLS` in `app/drawing.js`, add its button to `index.html`, and handle it in `clickDraw()` or in `app/pointer-globe.js`.

**Add a style property:** add a default to `STYLE` in `app/document.js` (loading validates against it), a field in `styleSection()` in `app/panel-layers.js`, and drawing in both `paint()` and `svgText()`.

**Change the guide:** edit `docs/guide.md`. The Help dialog (`app/help.js`) reads it with `core/markdown.js`, which knows only headings, paragraphs, `- ` lists, tables, bold, code and links. A unit test fails if the guide uses anything else. Links inside the repository show as plain text in the dialog.

## Debugging

In development, or with `#debug` at the end of the address, `window.sd` exposes the state and most functions. For example, `sd.state.doc` or `sd.toLL(sd.getPoint(id))`. The browser tests rely on it.
