# Notes for coding agents

Read `HANDOVER.md` for decisions and limits, and `docs/architecture.md` before touching geometry or rendering.

- Run `npm run check` before calling work done. For geometry alone, `npm test` is enough while iterating.
- `src/core` has no DOM access and never imports from `src/app`.
- Every edit to `state.doc` ends in `commit()`.
- No module in `src/app` does work while loading. Startup code goes in an `init…()` function called from `src/main.js`.
- Drawing changes go in both `paint()` (canvas) and `svgText()` (SVG).
- Use `P.R` for shapes, `P.R0` for images, pointer and grid placement.
- Polygons have no holes, and objects have no style of their own (styles belong to layers). Both are decisions, not gaps.
- No runtime dependencies without asking.
