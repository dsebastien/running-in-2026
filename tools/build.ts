// Builds the data and the pictures of the site from the running session notes.
//
// Usage: bun tools/build.ts
// Input (environment, see .env.example):
//   SESSIONS_DIR  folder with one Markdown note per running session
//   PICTURES_DIR  folder with the pictures that the notes embed
//   YEAR          the year to build (default 2026)
//   EXCLUDE_PICTURES  public picture names to leave out, separated by commas (optional)
// Output: docs/data/sessions.js and docs/photos/{t,l}/*.webp
// Requires ImageMagick 7 (`magick`) on the PATH.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = resolve(import.meta.dir, "..");
const OUT = join(ROOT, "docs");
const YEAR = process.env.YEAR ?? "2026";
const SESSIONS_DIR = process.env.SESSIONS_DIR;
const PICTURES_DIR = process.env.PICTURES_DIR;
const THUMB_WIDTH = 520;
const LARGE_BOX = 1600;
const EXCLUDED = new Set((process.env.EXCLUDE_PICTURES ?? "").split(",").map((name) => name.trim()).filter(Boolean));

if (!SESSIONS_DIR || !PICTURES_DIR) {
    console.error("Set SESSIONS_DIR and PICTURES_DIR (see .env.example).");
    process.exit(1);
}

type Photo = { f: string; w: number; h: number; k: "photo" | "screen" };
type Split = { km: number; t: string; p: number; hr: number | null };
type Session = {
    id: string;
    date: string;
    start: string | null;
    min: number;
    km: number;
    pace: number | null;
    hr: number | null;
    hrMax: number | null;
    cal: number | null;
    zones: number[] | null;
    steps: number | null;
    up: number | null;
    down: number | null;
    cad: number | null;
    stride: number | null;
    watts: number | null;
    vo2: number | null;
    effect: string | null;
    place: string | null;
    name: string | null;
    text: string | null;
    splits: Split[];
    photos: Photo[];
};

const num = (v: string | undefined): number | null => {
    if (v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

const str = (v: string | undefined): string | null => (v === undefined || v === "" ? null : v);

function frontmatter(source: string): { fm: Record<string, string>; body: string } {
    const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    const fm: Record<string, string> = {};
    if (!match) return { fm, body: source };
    for (const line of match[1].split(/\r?\n/)) {
        const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
        if (kv) fm[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
    }
    return { fm, body: source.slice(match[0].length) };
}

// The text under a heading, up to the next heading of the same or a higher level.
function section(body: string, heading: string): string {
    const lines = body.split(/\r?\n/);
    const level = heading.match(/^#+/)![0].length;
    const start = lines.findIndex((l) => l.trim() === heading);
    if (start < 0) return "";
    const out: string[] = [];
    for (const line of lines.slice(start + 1)) {
        const h = line.match(/^(#+)\s/);
        if (h && h[1].length <= level) break;
        out.push(line);
    }
    return out.join("\n");
}

const EMBED = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;

function comment(body: string): string | null {
    const text = section(body, "### Strava")
        .replace(EMBED, "")
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l !== "" && l !== "-")
        .join("\n");
    return text === "" ? null : text;
}

function paceSeconds(text: string): number {
    const m = text.match(/(\d+):(\d+)/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

function splits(body: string): Split[] {
    const rows: Split[] = [];
    for (const line of section(body, "## Splits").split(/\r?\n/)) {
        const cells = line.split("|").map((c) => c.trim());
        if (cells.length < 6 || !/^\d/.test(cells[1])) continue;
        rows.push({ km: Number(cells[1]), t: cells[2], p: paceSeconds(cells[3]), hr: num(cells[4]) });
    }
    return rows;
}

function magick(args: string[]): string {
    const run = spawnSync("magick", args, { encoding: "utf8" });
    if (run.status !== 0) throw new Error(`magick ${args.join(" ")}\n${run.stderr}`);
    return run.stdout;
}

function convert(source: string, target: string, resize: string, quality: number): boolean {
    if (existsSync(target) && statSync(target).mtimeMs >= statSync(source).mtimeMs) return false;
    magick([source, "-auto-orient", "-strip", "-resize", resize, "-quality", String(quality), target]);
    return true;
}

// ---- Sessions ---------------------------------------------------------------

const pictureFiles = readdirSync(PICTURES_DIR).filter((f) => f.startsWith(`${YEAR}-`) && /\.(jpe?g|png|webp)$/i.test(f));
const unclaimed = new Set(pictureFiles);
const sessions: Session[] = [];
const sources = new Map<string, string>(); // public name -> source file

for (const file of readdirSync(SESSIONS_DIR).filter((f) => f.startsWith(`${YEAR}-`) && f.endsWith(".md")).sort()) {
    const { fm, body } = frontmatter(readFileSync(join(SESSIONS_DIR, file), "utf8"));
    const id = file.replace(/\s*\(Running Session\)\.md$/, "").replace(/\.md$/, "");
    const km = num(fm.distance_kilometers);
    if (!fm.date || km === null) {
        console.warn(`Skipped (no date or distance): ${file}`);
        continue;
    }
    const zones = [1, 2, 3, 4, 5].map((z) => num(fm[`heart_rate_zone_${z}_minutes`]));
    const embedded = [...body.matchAll(EMBED)].map((m) => m[1].trim()).filter((name) => unclaimed.has(name));
    // Pictures in the folder that carry the session name and that the note does not embed.
    const extra = pictureFiles.filter((name) => unclaimed.has(name) && !embedded.includes(name) && name.startsWith(`${id} - `));
    const photos: Photo[] = [];
    [...new Set([...embedded, ...extra])].forEach((name, index) => {
        unclaimed.delete(name);
        const [w, h] = magick(["identify", "-format", "%w %h", join(PICTURES_DIR, name)]).trim().split(" ").map(Number);
        const publicName = `${id.replace(/\s+/g, "-")}-${index + 1}.webp`;
        if (EXCLUDED.has(publicName)) return;
        sources.set(publicName, name);
        // The phone screenshots of the watch application share one shape.
        const screen = w === 921 && h === 2048;
        photos.push({ f: publicName, w, h, k: screen ? "screen" : "photo" });
    });
    sessions.push({
        id,
        date: fm.date,
        start: str(fm.start_time),
        min: num(fm.time_spent) ?? 0,
        km,
        pace: num(fm.pace_seconds_per_kilometer),
        hr: num(fm.heart_rate_average),
        hrMax: num(fm.heart_rate_maximum),
        cal: num(fm.calories),
        zones: zones.every((z) => z !== null) ? (zones as number[]) : null,
        steps: num(fm.steps),
        up: num(fm.elevation_gain_meters),
        down: num(fm.elevation_loss_meters),
        cad: num(fm.cadence_steps_per_minute),
        stride: num(fm.stride_length_meters),
        watts: num(fm.power_average_watts),
        vo2: num(fm.vo2_maximum),
        effect: str(fm.training_effect_label),
        place: str(fm.location),
        name: str(fm.activity_name),
        text: comment(body),
        splits: splits(body),
        photos,
    });
}

sessions.sort((a, b) => (a.date + (a.start ?? "")).localeCompare(b.date + (b.start ?? "")));

// ---- Pictures ---------------------------------------------------------------

for (const dir of ["data", "photos/t", "photos/l"]) mkdirSync(join(OUT, dir), { recursive: true });

let written = 0;
for (const [publicName, sourceName] of sources) {
    const source = join(PICTURES_DIR, sourceName);
    if (convert(source, join(OUT, "photos/t", publicName), `${THUMB_WIDTH}x`, 74)) written++;
    convert(source, join(OUT, "photos/l", publicName), `${LARGE_BOX}x${LARGE_BOX}>`, 80);
}

// Remove the pictures of an earlier build that are no longer part of the site.
for (const dir of ["photos/t", "photos/l"]) {
    for (const name of readdirSync(join(OUT, dir))) if (!sources.has(name)) rmSync(join(OUT, dir, name));
}

const payload = { year: Number(YEAR), built: new Date().toISOString().slice(0, 10), sessions };
writeFileSync(join(OUT, "data/sessions.js"), `window.RUNNING = ${JSON.stringify(payload)};\n`);

const pictures = sessions.reduce((n, s) => n + s.photos.length, 0);
console.log(`${sessions.length} sessions, ${pictures} pictures (${written} converted).`);
if (unclaimed.size > 0) console.warn(`Pictures with no session: ${[...unclaimed].join(", ")}`);
