# Changelog

## 0.2.0 (2026-12-30)

- Lat/long lines take separate steps for latitude and longitude, and the equator can be drawn thicker (on by default).
- Files saved with the single `gratStep` load it into both steps.
- MIT license. Published to GitHub Pages on every push to `main`.
- Fixed: browser tests could not find their fixture files on Windows.

## 0.1.0 (2026-12-30)

First version as a repository. Same features as the single-file version, split into modules, with unit and browser tests.

- Fixed: right beside the poles, Equal Earth read background images up to 0.24° off, and Mollweide could leave gaps.
