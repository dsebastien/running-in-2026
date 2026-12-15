# Running in 2026

My running year 2026 as a small static website: every picture, the statistics, the records and the charts.

Site: https://dsebastien.github.io/running-in-2026/

## How it works

- `tools/build.ts` reads one Markdown note per running session (YAML front matter with the figures of the watch, a `### Strava` comment, a `## Splits` table, embedded pictures). It writes `docs/data/sessions.js` and web-size copies of the pictures in `docs/photos/`.
- `docs/` is the site: one HTML page, one style sheet, one script, no framework and no dependency. The script computes every figure, record and chart from `docs/data/sessions.js` in the browser.
- GitHub Pages serves the `docs/` folder of the `main` branch.

## Update the site

Requirements: [Bun](https://bun.sh) and ImageMagick 7 (`magick`) on the PATH.

1. Copy `.env.example` to `.env` and set the two folders.
2. Run `bun tools/build.ts`.
3. Open `docs/index.html` in a browser to look at the result.
4. Commit and push `docs/`.

`EXCLUDE_PICTURES` in `.env` holds the public names of pictures to leave out (for example `2026-05-14-1.webp`), separated by commas.

## What is published

The figures of each run and the Strava comment. Pain notes, effort scores and the activity identifiers of the watch and of Strava are not published.
