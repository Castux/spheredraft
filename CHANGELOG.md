# Changelog

## 0.8.0 (2027-01-02)

- Ellipses: stretch a circle with the new stretch handles, or type a second radius. An ellipse has two radii and a rotation, each with a handle or a field.
- Stretch handles, east and south of the selection's center, stretch any selection in one direction. The panel can stretch by exact amounts too.
- Circles and ellipses show their radii on the globe while selected, with their lengths.
- "Convert to polygon" turns a circle or ellipse into a polygon with a chosen number of points.
- A click beside the globe clears the selection, as a click on empty space on it does.
- Fixed: dragging a circle by its outline put its center under the pointer. It now keeps its offset, as other shapes do.
- Fixed: clicking an italic label sometimes missed it, because it was measured as upright text.
- Three more projections: HEALPix (equal-area, with cut polar caps), Peirce quincuncial (conformal, in a square) and Nicolosi globular (a hemisphere, or two side by side). They work everywhere projections do: the flat map, PNG and SVG exports, background images and importing maps drawn in them.
- Circles (C): click a center, then a radius. For ranges, zones and distances: the radius shows in the unit of the sphere radius, the center can be shared with a place, and the perimeter and area are exact. A round handle changes the radius. Circles are their own kind of shape and do not merge or split with polygons.
- Removed the small demo map, `examples/demo.json`. The Earth and Agareth examples show more.
- The octahedron butterfly now joins its two halves along an edge, as Cahill and Waterman butterflies do: the four northern faces fan around the pole without gaps, with the southern faces hanging below. Before, the halves touched only at the pole.
- Shift-drag now always draws a selection box, even when it starts on a shape. Before, starting on a shape moved it, so a border between two polygons could not be boxed. Shift-click still adds or removes a shape or point.
- The background image can be part of a map, such as one continent, so regional maps can be traced one at a time. It is moved, scaled and turned by dragging it on the globe, or placed by typing values. A local map drawn flat is placed in a stereographic projection (or equal-area, or equidistant) centered on itself, so it keeps its shape anywhere, even over a pole. A part of an equirectangular map is placed by the longitudes and latitudes of its edges. Either keeps its full resolution on the globe.

## 0.7.0 (2026-12-30)

- Labels near the edge of the flat map move inside it, to the other side of their marker, above, below or inwards, instead of being cut. A new option in the Map tab, "Keep labels inside the map", on by default, can instead let names and markers cross the edge whole.
- On the globe, names and markers near the rim are no longer cut.
- Shapes are still cut at the edge. Layers keep their order: only the cutting changes, per item, in the preview and in PNG and SVG exports.

## 0.6.0 (2026-12-30)

- Measure tool (M): click two points for the distance between them along the great circle. Snapping works as when drawing. Measures are not part of the map.
- Selected shapes show their length, or their perimeter and area, in total when several are selected.
- The sphere has a radius, `sphereRadius` in the file, in any unit. It defaults to 6371, which gives kilometers on the Earth.
- Fixed: the panel did not update after switching "Fill the larger side".
- New example, `examples/agareth.json`: an invented world traced from a hand-drawn map. One layer per subdivision, with shared borders; an inland sea drawn above the land; rivers; towns, cities and a capital; names of subdivisions and seas. Shown in double stereographic, on a sphere of 1014 km, from the map's scale key.

## 0.5.0 (2026-12-30)

- The tool opens with the Earth map when there is no last session to restore. New still starts a blank map. The built page grows from about 115 KB to 740 KB.
- The layer style settings are grouped under "Polylines and polygons" and "Points and labels".
- A user guide, `docs/guide.md`, covers every feature and the ideas behind them: great-circle edges, shared points, which side of a polygon is inside, one style per layer. The Help button (formerly Shortcuts) and the `?` key show it in the tool, with a table of contents.

## 0.4.0 (2026-12-30)

- Merging two polygons gives their union. They no longer need to share points: overlapping shapes drawn separately merge, with new points where their outlines cross. Neighbors with a shared border still join along it exactly. A merge that would leave a hole, or of polygons that do not overlap, is refused with a message.
- Fixed: in the Earth example, Antarctica had a circle of stray points around the South Pole, left over from the date-line cut in the source data. It filled the world maps entirely with land. Also moved one point on the Sudan / South Sudan border by 0.01°, where Natural Earth's outline almost touches itself and crosses on the sphere.
- A unit test checks that no polygon in the examples passes through a point twice or crosses itself.

## 0.3.1 (2026-12-30)

- New example, `examples/earth.json`: countries and capitals over 5 million, from Natural Earth. Pieces of Russia and Fiji cut by the date line are merged.
- Fixed: imported polygons with long straight edges, such as Canada or Egypt from GeoJSON, could fill the rest of the world instead of themselves. Which side is inside now follows the flat drawing's outline direction, not a test point that the curved edge could leave outside.

## 0.3.0 (2026-12-30)

Meant for data visualization, so simpler. Files from earlier versions may lose styles and labels.

- Styles belong to layers. Objects have no style of their own, and each category of data gets its own layer.
- Labels and points of interest are one type. A layer shows the point, the name or both. With the point hidden, the name is centered on it.
- Label rotation is gone.
- SVG import makes one layer per style.
- Merge two polylines, or two polygons that share a border, on the same layer.
- Split a polyline at a selected point, or a polygon between two selected points or along a polyline drawn across it.

## 0.2.0 (2026-12-30)

- Lat/long lines take separate steps for latitude and longitude, and the equator can be drawn thicker (on by default).
- Files saved with the single `gratStep` load it into both steps.
- MIT license. Published to GitHub Pages on every push to `main`.
- Fixed: browser tests could not find their fixture files on Windows.

## 0.1.0 (2026-12-30)

First version as a repository. Same features as the single-file version, split into modules, with unit and browser tests.

- Fixed: right beside the poles, Equal Earth read background images up to 0.24° off, and Mollweide could leave gaps.
