# File format

A map is a JSON file with `"format": "spheredraft"` and `"version": 1`. See `examples/agareth.json`.

```json
{
  "format": "spheredraft",
  "version": 1,
  "name": "Agareth",
  "background": "#cfe3ea",
  "sphereRadius": 1014,
  "image": null,
  "points": { "p1": [0.8214, -0.3744, 0.4304] },
  "layers": [
    {
      "id": "L1",
      "name": "Cities",
      "visible": true,
      "locked": false,
      "opacity": 1,
      "style": {},
      "objects": [{ "id": "o1", "type": "poi", "name": "Bandargah", "pts": ["p1"] }]
    }
  ],
  "output": {},
  "view": { "lon": 0, "lat": 20 }
}
```

`sphereRadius` is the sphere's radius for measuring lengths and areas, in any unit. It must be above 0, and defaults to 6371, the Earth in kilometers.

## Points

`points` maps an id to a unit vector `[x, y, z]`, saved with nine decimals. x points to lat 0 lon 0, y to lat 0 lon 90E, z to the north pole. Vectors are normalized again on loading.

Objects refer to points by id. Two objects with the same id share that point: moving it moves both.

## Layers and objects

Layers are listed bottom to top, and so are the objects in them.

| Field      | Meaning                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`     | `line`, `polygon`, `circle` or `poi`                                                                                                                 |
| `pts`      | Point ids: at least 2 for a line, 3 for a polygon, exactly 1 otherwise. Polygons close by themselves                                                 |
| `name`     | Name, shown for points of interest when their layer's `showName` is on                                                                               |
| `invert`   | `true` when a polygon covers the larger side of its ring                                                                                             |
| `radius`   | For a circle, its radius in degrees of arc, above 0 and below 180. Its one point is its center                                                       |
| `radius2`  | For an ellipse, its second radius, across `radius`, in degrees. Absent for a round circle                                                            |
| `rotation` | For an ellipse, the direction of `radius` from its center, in degrees counterclockwise from east. At a pole, east is the direction of longitude 90°E |

Edges are the shortest great-circle arcs between consecutive points. Two neighbors must not be exactly opposite. A circle has no edges: it is every point at `radius` degrees from its center. An ellipse is measured from its center along the sphere too: a point of its outline lies `radius · cos t` along the `rotation` direction and `radius2 · sin t` across it, as a distance and a direction from the center.

Objects have no style of their own: every object on a layer is drawn with the layer's `style`. Style properties and their defaults are in `STYLE` in `src/app/document.js`. Colors are always `#rrggbb`. Sizes are in 1/1200 of the flat map's width.

## Output

`output` holds the settings of the Map tab: projection `id`, orientation (`lon`, `lat`, `spin`, `pole`), `radius`, `double`, grid and export options. Defaults are in `OUT` in `src/app/document.js`. Projection ids are the keys of `PROJ` in `src/core/projections.js`.

## Background image

`image` is `null` or an object with the image's own projection settings (`id`, `lon`, `lat`, `spin`, `pole`, `radius`, `double`), plus `name`, `opacity`, `visible` and `embed`. When `part` is true, the image is instead part of a map. With `id` `stereo`, `laea` or `aeqd`, it is a local map centered on `lon`, `lat`, turned by `spin`, and `width` degrees of arc across its middle; its height follows from the picture's proportions. With `id` `equirect`, its edges are `west`, `east`, `south` and `north` in degrees (with `aspect` true, `south` follows from the others and the picture's proportions). When `embed` is true, `src` contains the image as a data URL.

## Loading

`parseDoc()` in `src/app/files.js` validates everything. Unknown fields are dropped, wrong values fall back to defaults, objects with too few valid points are skipped and reported, and a higher `version` is refused. When you change the format in a way old versions cannot read, raise `version` and convert older files in `parseDoc()`.

## Clipboard

Copied objects use `"format": "spheredraft-clip"` with `points` and `objects`. Pasted objects take the style of the layer they land on.
