# Running in 2026

My running year 2026 as a small static website: every picture, the statistics, the records and the charts.

Site: https://dsebastien.github.io/running-in-2026/

## How it works

- `tools/build.ts` reads one Markdown note per running session (YAML front matter with the figures of the watch, a `### Strava` comment, a `## Splits` table, embedded pictures). It writes `docs/data/sessions.js` and web-size copies of the pictures in `docs/photos/`.
- `tools/faces.ts` finds the face in each photo with the MediaPipe face landmarker (in headless Chrome), writes one crop per face with the eyes at the same place (`docs/photos/f/`), and writes the landmark points in `docs/data/faces.js`. The page uses them to morph each face into the next one.
- `docs/` is the site: one HTML page, one style sheet, a few small scripts, no framework and no dependency. `docs/assets/story.js` replays the year, races all the runs and draws the year spiral. `docs/assets/app.js` computes every figure, record and chart from `docs/data/sessions.js` in the browser.
- GitHub Pages serves the `docs/` folder of the `main` branch.

## Update the site

Requirements: [Bun](https://bun.sh), ImageMagick 7 (`magick`) on the PATH, and Chrome or Edge for the face step (set `CHROME_PATH` when it is in an unusual place).

1. Copy `.env.example` to `.env` and set the two folders.
2. Run `bun tools/build.ts`, then `bun tools/faces.ts`.
3. Open `docs/index.html` in a browser to look at the result. From the disk, the faces cross-fade; the morph needs a web server (`?face=12.5` in the address shows face 12 half changed into face 13).
4. Commit and push `docs/`.

`EXCLUDE_PICTURES` in `.env` holds the public names of pictures to leave out (for example `2026-05-14-1.webp`), separated by commas.

## Look

The page has the look of [developassion.be](https://developassion.be): the colours of its theme Aurora in a dark and a light mode, its shapes and its logo. The font is Noto Sans, self-hosted (SIL Open Font License 1.1, see `docs/assets/fonts/noto-sans-LICENSE.txt`).

## What is published

The figures of each run and the Strava comment. Pain notes, effort scores and the activity identifiers of the watch and of Strava are not published.
