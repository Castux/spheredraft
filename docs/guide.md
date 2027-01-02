# SphereDraft guide

SphereDraft draws maps directly on a sphere, then projects them flat. You draw on the globe on the left. The flat map on the right shows the result in the projection of your choice, and is what you export.

It is meant for data visualization: each category of data goes on its own layer, and the layer decides how it looks.

## Concepts

### Everything lives on the sphere

Shapes are stored as points on the globe, not as positions on a flat map. A shape that crosses the date line, surrounds a pole, or covers half the world is drawn the same way as any other, and looks right in every projection.

### Every edge is a great circle

Between two points, an edge always takes the shortest path on the sphere: an arc of a great circle, like a flight route. On a flat map most edges therefore look curved, and a line drawn "along" a parallel bends toward the pole. Add points to make an edge follow a different path.

Two points exactly opposite each other on the globe have no single shortest path, so an edge between them is refused.

### Shared points

Shapes can share points. Two neighboring countries drawn with "share points" on use the very same points along their border: move one and both borders move, with no gap or overlap. "Unlink points" makes the selected shapes' points independent again.

### The inside of a polygon

On a sphere, an outline splits the surface into two parts, and both could be its inside. A polygon fills the smaller part, unless "Fill the larger side" is on. Use that for an ocean, or for everything outside a region.

### Polygons have no holes

A polygon has one outline. To show a lake or a hole, draw it as a shape on a layer above, filled with the background color. Imported shapes with holes are turned into such shapes.

### One layer, one style

Objects have no style of their own: every object on a layer looks the same. Content and form are separate. To show a different category, such as roads next to rivers, or capitals next to cities, use another layer.

### Points of interest and labels

A point of interest is a single point with a name. Its layer decides whether it shows a marker, its name, or both. With the marker hidden, the name is centered on the point, which makes it a label.

### Sizes

Line widths, marker sizes and text sizes are in 1/1200 of the flat map's width. The flat preview and exports at any width look the same. On the globe, the same numbers are pixels.

### Distances and areas

Every length and area is measured on the sphere, along the same great circles the edges follow, so a measure does not depend on the projection. The sphere has a radius, set in the Layers tab, in whatever unit you choose: the default, 6371, makes the Earth's distances kilometers and its areas square kilometers. For an invented world, pick the radius that makes its distances what you want. The radius is saved with the map.

### The globe and the flat map

You draw on the globe only. The flat map is a live preview of the projected map, with its own zoom; click it to turn the globe to that place.

## Moving around

- **Rotate the globe:** drag empty space with the select tool, or drag with the right button or while holding Space with any tool. With the globe focused, the arrow keys turn it too.
- **Zoom:** the mouse wheel, the − and + buttons, or pinch on a touch screen. Fit resets the zoom.
- **The flat map:** drag to pan, use the wheel or the buttons to zoom, and click to turn the globe to that place.

The bottom right corner shows the latitude and longitude under the pointer.

## Drawing

| Tool              | Key | Use                                                                                                                             |
| ----------------- | --- | ------------------------------------------------------------------------------------------------------------------------------- |
| Select and move   | V   | Select, move, scale, stretch and rotate shapes and points. See Editing                                                          |
| Insert point      | I   | Click an edge to add a point on it                                                                                              |
| Delete            | X   | Click a point of the selected shape to remove it, or click any object to delete it                                              |
| Polyline          | L   | Click to add points. Click the last point again, or press Enter, to finish                                                      |
| Polygon           | P   | Click to add points. Click the first point, or press Enter, to close it. Shift-click a border point to follow that border to it |
| Freehand          | F   | Hold the button and draw. Ending near the start makes a polygon                                                                 |
| Circle            | C   | Click the center, then click again for the radius. See Circles                                                                  |
| Point of interest | O   | Click to place it, then type its name in the panel                                                                              |
| Measure           | M   | Click two points to measure the distance between them. See Measuring                                                            |

New shapes go on the active layer, highlighted in the layer list. A locked or hidden layer cannot be drawn on.

While drawing a polyline or polygon, a bar shows Finish, Remove last (also Backspace) and Cancel (also Esc).

Following a border with Shift-click is how neighbors get an exact shared border: start the new polygon on a point of the existing one, then Shift-click another of its points, and the whole border between them is added.

### Circles

A circle is every place at the same distance from its center, measured along the sphere: a range, a zone of influence, a distance from a city. While drawing, the bar shows the radius in the unit of the sphere radius. The center snaps like any point, so with "share points" on, a circle drawn from a place stays centered on it when the place moves.

Selected, a circle shows its center, which drags to move it, and its radius as a dashed line with its length, ending in a round handle that drags to change it. The panel gives the exact radius, in the unit of the sphere radius. Scaling a selection with the handles or the panel scales its circles too.

Stretching a circle makes it an ellipse, with a second radius across the first. Both show, each with its own handle, and the panel gives both and the rotation: the direction of the first radius, counterclockwise from east. Like a circle, an ellipse is measured from its center along the sphere, so it keeps its shape anywhere on the globe. Typing a second radius in the panel also makes an ellipse, and making it equal to the first makes the circle round again.

"Convert to polygon" turns a circle or ellipse into a polygon with the given number of points on its outline, to edit like any other polygon.

A circle takes its layer's line and fill. It fills everything within its radius, even past a hemisphere. Circles stay circles: they do not merge or split, and their outline has no points to snap to or share.

## Snapping

The bar above the globe sets what the pointer snaps to while drawing or dragging a point:

- **points:** existing points.
- **edges:** the nearest place on an existing edge.
- **grid:** the corners and centers of the grid cells (choose which), when a grid is shown.
- **share points:** a point snapped onto an existing point becomes that same point, and a point snapped onto an edge is added to that edge too. This is what makes borders shared. With it off, snapping only places the new point at the same position.

Hold Ctrl (Cmd on a Mac) to turn snapping off for one click.

## Measuring

With the Measure tool (M), click two points on the globe. A bar above the globe shows the distance between them along the great circle, following the cursor until the second click. The next click starts a new measure, and Esc or Clear removes it. Snapping works as when drawing, so measuring between two places on the map is exact.

A measure is not part of the map: it is not saved, exported or undone.

For shapes, select them: the panel shows the length of polylines, and the perimeter and area of polygons, circles and ellipses, in total when several are selected. A polygon with "Fill the larger side" on counts the larger side.

## Editing

### Selecting

- Click a shape to select it, and Shift-click to add or remove shapes. Clicking a shape also makes its layer the active one.
- Shift-drag to select with a box, starting anywhere, even on a shape: with no shape selected, the box selects shapes; once shapes are selected, it selects their points. With Shift held, a drag never moves anything.
- Click a point of a selected shape to select that point, and Shift-click to select several.
- Selected points move, scale and rotate together: drag one of them, or use the outer handles. To reshape a border between two polygons, select one of them, box the border points and drag: the other polygon follows, since the points are shared.
- Ctrl+A selects everything on visible, unlocked layers. Esc clears the point selection, then the shape selection. A click on empty space, on the globe or beside it, clears both.

### Moving, scaling and rotating

- Drag a selected shape to move the selection. Shapes move along the sphere, keeping their size and form.
- Drag the outer handles to scale or rotate the selection. Hold Shift while rotating to turn in steps of 15°.
- The two diamond handles, east and south of the center, stretch the selection east-west or north-south only. Distances are measured from the center along the sphere. A stretched circle becomes an ellipse.
- With several shapes, or a circle, selected, the panel can also scale, stretch and rotate by exact amounts.

### Points

- Drag a point to move it. Dropped on another point with "share points" on, the two become one shared point. Dropped on an edge, it is added to that edge.
- Drag the small handle in the middle of a long edge, or double-click an edge of a selected shape, to add a point there.
- Delete or Backspace removes the selected points, or the selected shapes when no point is selected.
- For a point of interest, a circle's center or a single selected point, the panel shows its latitude and longitude for exact values.

### The selection panel

When shapes are selected, the Layers tab shows:

- **Measures:** length, or perimeter and area. See Measuring.
- **Name:** the name of a single selected shape, shown on the map for points of interest.
- **Radius, Second radius, Rotation, Segments, Convert to polygon:** for a circle or ellipse. See Circles.
- **Fill the larger side:** for polygons. See The inside of a polygon.
- **Scale by, Stretch, Rotate by:** exact transforms, for several shapes or a circle. See Moving, scaling and rotating.
- **On layer:** moves the selection to another layer, where it takes that layer's style.
- **To front, To back:** order within the layer.
- **Duplicate:** a copy, slightly offset (also Ctrl+D).
- **Merge, Split:** see below.
- **Unlink points:** makes shared points independent. Limited to the selected points if any.
- **Continue line:** adds points to the end of a polyline.
- **Close to polygon, Open to line:** turn a polyline into a polygon and back.
- **Delete.**

### Merge and split

Merging and splitting work on shapes of the same layer.

- **Merge two polygons:** select both and click Merge. The result is their union, as drawn: they only need to overlap. Neighbors with a shared border are joined along it. Merging is refused when the polygons do not overlap, or when together they would enclose a hole.
- **Merge two polylines:** they join where they share an end, or else at their nearest ends.
- **Split a polygon between two points:** select it and two of its points, not neighbors, then click Split. It is cut straight between them.
- **Split a polygon along a polyline:** draw a polyline across it, from one point of its border to another, with snapping on so the ends land on the border. Select the polygon and the line, then click Split. The line becomes the shared border of the two pieces.
- **Split a polyline:** select it and one of its inner points, then click Split.

## Layers and styles

The Layers tab lists layers from top to bottom. For each layer:

- the eye shows or hides it,
- the name can be edited in place,
- the number counts its objects,
- Lock prevents selecting and editing its objects,
- the arrows move it up or down.

Click a layer to make it active. Add layer and Delete layer act on the active layer; Undo brings a deleted layer back. Layer opacity applies to the whole layer. Background color is the sea, behind everything. Sphere radius sets the unit of measures, see Distances and areas.

Below, the style of the active layer, in two groups. A layer shows only the groups for what it holds, and an empty layer shows both.

- **Lines and shapes**, for polylines, polygons and circles: line on or off, color, width, opacity, dash, line ends, corners; fill on or off, color, opacity and pattern (solid, hatch, crosshatch, dots).
- **Points and labels:** show the point, its marker, size and color; show the name, its font, size, color, bold, italic, letter spacing; a halo around both, in its own color, to keep them readable over other shapes.

## The Map tab

### Projection

The projection of the flat map and of exports:

- **World maps:** Equirectangular, Mercator, Mollweide, Robinson, Equal Earth, HEALPix, Peirce quincuncial.
  - HEALPix keeps areas. It is cut at the poles into four triangles each, at longitudes 0, ±90 and 180 from the center.
  - Peirce quincuncial keeps angles and fills a square. The hemisphere around the center is the diamond in the middle, and the other one folds out into the four corners. It is usually centered on a pole: set Center latitude to 90.
- **Polyhedra:** nets of the icosahedron, octahedron, octahedron butterfly, tetrahedron and tetrahedron strip. Each face is a gnomonic projection, so great circles stay straight within a face. "Pole at" puts a vertex or the middle of a face at the North Pole.
- **Azimuthal:** Stereographic, Lambert equal-area, Azimuthal equidistant, Orthographic, and Nicolosi globular, which is not azimuthal but is also a disc around its center. "Double hemisphere" shows the two halves of the globe side by side; otherwise "Radius" sets how far from the center the map reaches. Orthographic and Nicolosi always show one hemisphere.

Center latitude, Center longitude and Spin turn the globe before projecting it. "Center on globe view" uses the globe's current position. "Reset orientation" goes back to 0, 0, 0.

### Grid template

A grid of cells on the whole sphere, to snap to and to export:

- **Hexes, pointy or flat top, and triangles:** built on the faces of a polyhedron. With "Match projection" they follow the polyhedron of the current projection, so hexes line up with its net; other projections use the icosahedron. Corners of the solid get pentagons (icosahedron), squares (octahedron) or triangles (tetrahedron); the panel counts them. "Cells per face edge" sets their size.
- **Lat/long squares:** cells between meridians and parallels, set by the number around the equator.

Color, width and opacity style the grid. "Draw grid below shapes" puts it under the drawing instead of over it.

### Lat/long lines

Parallels and meridians, each with its own step, and a thicker equator if you like. Color, width and opacity style them.

### Include in map

Which parts appear in the flat map and exports: the background color, the background image, the drawing, the map outline, and the face folds of polyhedral nets.

Shapes are always cut at the edge of the map. **Keep labels inside the map**, on by default, moves a name that would cross the edge to where it fits: the other side of its marker, above or below it, or shifted inwards. Turned off, names and markers are drawn whole, even past the edge, which suits a map with room around it. On the globe, names are never cut.

### Export

- **PNG:** at the width set here, from 200 to 12,000 pixels. "Transparent outside map" leaves the area around the map empty, otherwise white.
- **SVG:** the same map as vector paths, one group per layer, with names kept as titles.

Shapes cut by the edge of the map come out in pieces. Keep the JSON file as the master copy.

## The Image tab

A background image to trace over. Under "Covers", it can be:

- **Whole map:** a map in any projection the tool offers, cropped exactly to the map's edges. Set its projection and orientation to match how it was made, and it wraps onto the globe.
- **Part of a map:** a regional map, such as one continent, laid on the globe where it belongs. Choosing it starts placing the image: drag it to move it, and drag a corner to scale it. Dragging outside it still turns the globe. Press Esc or Done when it is in place; Place on globe starts again. Its projection can be:
  - **Stereographic** (the default), **Lambert equal-area** or **Azimuthal equidistant**, for a local map drawn flat. The map is centered on its own middle, so it looks the same anywhere on the globe, even over a pole. Stereographic keeps shapes, the others keep areas or distances from the center; on small maps they hardly differ. Drag the round handle to turn it (with Shift, in 15° steps). The fields give its center, rotation and width in degrees.
  - **Equirectangular**, for a map with straight, evenly spaced lines of longitude and latitude. Dragging a corner keeps the opposite one in place. The fields give its West, East, North and South edges. With "Keep proportions" on, the picture keeps its shape and South follows from the other edges; turn it off to stretch it. West can be greater than East, for a part that crosses the 180° meridian.

To build a world from regional maps, trace them one at a time: load one, set its edges, trace it, then use Replace image for the next. Your shapes stay where they are.

Show on globe and Opacity control how it appears, on the globe and in exports. "Background image" in the Map tab can leave it out of the flat map and exports only.

"Store inside the JSON" keeps the picture in the saved file. Otherwise the file only remembers its name and settings, and the image must be loaded again after opening.

## Files

### Saving and opening

- **New** starts a blank map with three empty layers. **Open** reads a map file (JSON).
- **Save** writes back to the open file in Chrome and Edge; elsewhere it downloads the file. **Save as** always asks for a new file.
- Your work is also kept in the browser as you go. When you come back, the last session is restored. Without one, the tool opens with a map of the Earth.
- Undo and Redo keep the last 150 steps.

The JSON format is described in `docs/file-format.md` in the repository.

### Importing

Import (or drop a file on the window) reads SVG and GeoJSON files.

- **GeoJSON** is placed by its longitudes and latitudes. Feature names come from the `name` property (or `NAME`, `Name`, `label`).
- **SVG** can be placed as **a flat map**, in a projection you choose, filling the page or the artwork's own edges, or as **artwork to place**, a given number of degrees wide at the center of the globe view, to move and scale afterwards. An SVG exported from this tool remembers its projection.
- **Put it in:** a new layer, one layer per group of the SVG, or the active layer. Shapes imported into a new layer keep their look: each distinct style becomes its own layer. Shapes imported into the active layer take its style.
- **Join matching points:** points at the same place become shared points, so borders are shared.

SVG text becomes points of interest with their names shown and markers hidden.

### The clipboard

Ctrl+C, X and V copy, cut and paste shapes, also between two windows. Pasted shapes go on the active layer and take its style. Pasting SVG code or GeoJSON from another program imports it.

### Dropping files

Drop a map file to open it, an SVG or GeoJSON file to import it, or an image to use it as the background image.

## Keyboard shortcuts

| Keys                     | Action                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| V I X                    | Select, insert point, delete                                                                |
| L P F C O                | Polyline, polygon, freehand, circle, point of interest                                      |
| M                        | Measure                                                                                     |
| Enter, Esc               | Finish or cancel the shape being drawn; Esc also ends placing an image and clears a measure |
| Backspace, Delete        | Remove the last drawn point, or delete the selection                                        |
| Shift-click              | Add to the selection. While drawing, follow a border to that point                          |
| Shift-drag               | Box select: shapes first, then points of the selected shapes                                |
| Ctrl or Cmd held         | Turn off snapping for that click                                                            |
| Right-drag, Space-drag   | Rotate the globe with any tool                                                              |
| Arrow keys               | Rotate the globe, when it has the focus                                                     |
| Shift while rotating     | Turn a shape in steps of 15°                                                                |
| Ctrl/Cmd + C, X, V       | Copy, cut, paste                                                                            |
| Ctrl/Cmd + Z, Y          | Undo, redo (also Ctrl+Shift+Z)                                                              |
| Ctrl/Cmd + D, A          | Duplicate, select all                                                                       |
| Ctrl/Cmd + S, Shift+S, O | Save, save as, open                                                                         |
| ?                        | This guide                                                                                  |
