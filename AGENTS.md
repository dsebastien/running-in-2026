# AGENTS.md

A small static website about one running year: every picture, the statistics, the records and the charts. The owner reads it as a reminder of the effort; friends and other runners can read it too. GitHub Pages serves the `docs/` folder of `main`.

## How to work here

- `tools/build.ts` (Bun, ImageMagick 7) turns the running session notes into `docs/data/sessions.js` and `docs/photos/`. Its input folders come from `.env` (see `.env.example`); `.env` is never committed.
- `tools/faces.ts` (Bun, ImageMagick 7, Chrome) runs after the build. It aligns every face on the eyes (`docs/photos/f/`) and writes the landmark points (`docs/data/faces.js`) for the face animation in `docs/assets/faces.js`. A photo with no face or with two faces is left out of the animation.
- `docs/index.html`, `docs/assets/style.css`, `docs/assets/mode.js`, `docs/assets/app.js`, `docs/assets/story.js` and `docs/assets/faces.js` are the whole site. No framework, no dependency, no bundler. `app.js` computes every figure from the data, so no number is written by hand in the page.
- A record or a milestone gives its run a trophy: `app.js` keeps them in one map (`window.TROPHIES`) that the cards, the timeline, the picture wall, the table and the face animation read.
- `docs/assets/story.js` holds the replay of the year, the race of all the runs, the year spiral and the charts that draw themselves. It loads after `app.js` and uses its formats (`window.UTIL`). The replay and the race start only on a press; the charts do not move for a reader who asks for less motion.
- The generated files in `docs/data/` and `docs/photos/` are committed: the notes are not available to a pipeline.
- Check a change by opening `docs/index.html` at a phone width and a desktop width.
- Privacy: publish the figures and the Strava comment only. Do not add pain notes, effort scores or activity identifiers to the data. A picture that shows another person goes in `EXCLUDE_PICTURES` until the owner says that it can be public.
- Design: the look of developassion.be. The tokens at the top of `style.css` are the values of its theme Aurora ([DeveloPassion/website](https://github.com/DeveloPassion/website), `src/styles/themes/aurora.css`), in a dark and a light mode. When that theme changes, copy the new values here. Rules read the tokens, never a raw colour (the picture viewer and the captions on pictures are the exceptions: they stay dark in both modes).
- `docs/assets/mode.js` sets the mode before the first paint. Check a change in both modes: `?mode=dark` and `?mode=light`.

## Documentation surfaces

- `README.md`: landing page. What this is and how to update it.
- `GLOSSARY.md`: the domain language. Terms only, no implementation details. Created when the first term is settled.
- `documentation/`: technical documentation for contributors and coding agents.
  - `adr/`: architecture decision records, `0001-slug.md`, one short paragraph each.
  - `plans/`: specs and plans.
