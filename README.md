# SphereDraft

Draw maps directly on a sphere, then project them flat. Made with hex maps for games in mind, but useful for any world map.

**Use it online: <https://snake-eyes.io/spheredraft/>**

![The globe editor on the left, the projected icosahedron net on the right](docs/screenshot.png)

- **Drawing on the globe:** polylines, polygons, freehand and points of interest, in layers. Neighboring shapes can share border points.
- **One style per layer:** every object on a layer looks the same, so each category of data gets its own layer. A point layer can show the point, its name or both.
- **Editing:** move, scale, rotate, insert and delete points, merge and split shapes, copy and paste, undo.
- **Measuring:** the distance between two points, and the length, perimeter and area of selected shapes, on a sphere of the radius you set, in any unit.
- **14 projections:** five world maps, five polyhedral nets and four azimuthal, the last with an optional double hemisphere.
- **Templates:** hexes or triangles built on the polyhedron's faces, lat/long squares, lat/long lines.
- **Background images** in any of those projections.
- **Files:** JSON for saving, PNG and SVG export, SVG and GeoJSON import.

The [guide](docs/guide.md) explains every feature and the ideas behind them. The same text opens in the tool with Help or the `?` key.

It runs entirely in the browser. There is no server, no account and no runtime dependency.

## Getting started

You need Node 22.18 or later.

```sh
npm install
npm run dev
```

Open the address it prints. The tool opens with the Earth map, unless it can restore your last session. New starts a blank map. The examples can also be opened with Open:

- `examples/earth.json`: the world's countries and the capitals of over 5 million people, from [Natural Earth](https://www.naturalearthdata.com/) (public domain, 1:110m)
- `examples/demo.json`: a small invented world, with shared borders and a polygon around a pole
- `examples/agareth.json`: an invented world traced from a hand-drawn map in double stereographic: five subdivisions with shared borders, one of them around the South Pole, an inland sea, rivers, towns and labels on a sphere of 1014 km, from the map's scale key

## Commands

| Command            | What it does                                                 |
| ------------------ | ------------------------------------------------------------ |
| `npm run dev`      | Development server with live reload                          |
| `npm run build`    | Builds `dist/index.html`, one self-contained file            |
| `npm run preview`  | Serves the build locally                                     |
| `npm test`         | Unit tests for the geometry core, about 2 seconds            |
| `npm run test:e2e` | Builds, then tests the build in Chromium                     |
| `npm run lint`     | ESLint and a Prettier check                                  |
| `npm run format`   | Formats everything                                           |
| `npm run check`    | Lint, unit tests and browser tests. Run this before you push |

The browser tests need Chromium once: `npx playwright install chromium`. To use a browser you already have, set `PW_CHROMIUM` to its path.

## Deploying

Every push to `main` runs `npm run check` on GitHub, then publishes the build to GitHub Pages.

To host it elsewhere, upload `dist/index.html` anywhere. It also works when opened from disk. Saving in place needs Chrome or Edge, and `https` or `localhost` when served. Other browsers download the JSON instead.

## Documentation

- [HANDOVER.md](HANDOVER.md): current state, decisions, known limits, what to do next
- [docs/architecture.md](docs/architecture.md): how the code fits together, and how to add a projection or a tool
- [docs/file-format.md](docs/file-format.md): the JSON format
- [CHANGELOG.md](CHANGELOG.md)

## License

MIT. See [LICENSE](LICENSE).
