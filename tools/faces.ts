// Finds the face in each photo of the site and writes aligned crops for the face animation.
//
// Usage: bun tools/faces.ts   (after bun tools/build.ts)
// Input: docs/data/sessions.js and docs/photos/l/*.webp
// Output: docs/photos/f/*.webp (every face at the same place and size) and docs/data/faces.js
// Requires ImageMagick 7 (`magick`), and Chrome or Edge (set CHROME_PATH when it is in an unusual place).
// The detection runs in headless Chrome with the MediaPipe face landmarker, which it downloads at run time.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";

const ROOT = resolve(import.meta.dir, "..");
const DOCS = join(ROOT, "docs");
const WIDTH = 480;
const HEIGHT = 600;
const EYE_DISTANCE = 0.27 * WIDTH; // distance between the eyes in the crop
const EYE_Y = 0.42 * HEIGHT; // height of the eye line in the crop
const MEDIAPIPE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

// Landmarks of the MediaPipe face mesh that the animation moves.
// The first four are the eye corners: they give the position, the size and the tilt of the face.
const KEEP = [
    33, 133, 362, 263,
    // face outline
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
    // eyelids, brows, nose, mouth
    159, 145, 386, 374, 70, 105, 107, 336, 334, 300, 1, 168, 6, 98, 327, 61, 291, 13, 14, 0, 17,
];

function chrome(): string {
    const fromEnv = process.env.CHROME_PATH;
    if (fromEnv && existsSync(fromEnv)) return fromEnv;
    const roots = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean) as string[];
    const candidates = [
        ...roots.flatMap((root) => [join(root, "Google/Chrome/Application/chrome.exe"), join(root, "Microsoft/Edge/Application/msedge.exe")]),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
    ];
    const found = candidates.find((path) => existsSync(path));
    if (!found) throw new Error("Chrome not found. Set CHROME_PATH.");
    return found;
}

const sessions = JSON.parse(readFileSync(join(DOCS, "data/sessions.js"), "utf8").replace(/^window\.RUNNING = /, "").replace(/;\s*$/, "")).sessions;
const photos: { name: string; id: string }[] = sessions.flatMap((s: any) => s.photos.filter((p: any) => p.k === "photo").map((p: any) => ({ name: p.f, id: s.id })));

const PAGE = `<!doctype html><meta charset="utf-8"><script type="module">
import { FaceLandmarker, FilesetResolver } from "${MEDIAPIPE}/vision_bundle.mjs";
const KEEP = ${JSON.stringify(KEEP)};
const send = (body) => fetch("/result", { method: "POST", body: JSON.stringify(body) });
try {
    const names = await (await fetch("/names")).json();
    const fileset = await FilesetResolver.forVisionTasks("${MEDIAPIPE}/wasm");
    const landmarker = await FaceLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: "${MODEL}", delegate: "CPU" }, runningMode: "IMAGE", numFaces: 2 });
    const out = {};
    for (const name of names) {
        const image = new Image();
        image.src = "/photos/l/" + name;
        await image.decode();
        const faces = landmarker.detect(image).faceLandmarks;
        out[name] = { w: image.naturalWidth, h: image.naturalHeight, faces: faces.map((face) => KEEP.map((i) => [face[i].x, face[i].y])) };
    }
    await send(out);
} catch (error) {
    await send({ error: String(error) });
}
</script>`;

let finish: (value: any) => void = () => {};
const detected = new Promise<any>((done) => (finish = done));
const server = Bun.serve({
    port: 0,
    async fetch(request) {
        const path = decodeURIComponent(new URL(request.url).pathname);
        if (path === "/detect.html") return new Response(PAGE, { headers: { "content-type": "text/html" } });
        if (path === "/names") return Response.json(photos.map((p) => p.name));
        if (path === "/result") {
            finish(await request.json());
            return new Response("ok");
        }
        if (/^\/photos\/l\/[\w.-]+$/.test(path)) return new Response(Bun.file(join(DOCS, path)));
        return new Response("", { status: 404 });
    },
});

const profile = mkdtempSync(join(tmpdir(), "faces-"));
const browser = spawn(chrome(), ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, `http://localhost:${server.port}/detect.html`], { stdio: "ignore" });
const timeout = setTimeout(() => finish({ error: "No answer from the browser after 10 minutes." }), 600000);
const result = await detected;
clearTimeout(timeout);
if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(browser.pid), "/T", "/F"]);
else browser.kill();
server.stop(true);
if (result.error) {
    console.error(result.error);
    process.exit(1);
}

// ---- Aligned crops ----------------------------------------------------------

const target = join(DOCS, "photos/f");
mkdirSync(target, { recursive: true });
const faces: { f: string; id: string; p: number[] }[] = [];
const skipped: string[] = [];

for (const { name, id } of photos) {
    const found = result[name];
    if (!found || found.faces.length !== 1) {
        skipped.push(`${name} (${found ? found.faces.length : 0} faces)`);
        continue;
    }
    const points: [number, number][] = found.faces[0].map(([x, y]: [number, number]) => [x * found.w, y * found.h]);
    const left = [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2];
    const right = [(points[2][0] + points[3][0]) / 2, (points[2][1] + points[3][1]) / 2];
    const distance = Math.hypot(right[0] - left[0], right[1] - left[1]);
    if (distance < 40) {
        skipped.push(`${name} (face too small)`);
        continue;
    }
    const origin = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
    const scale = EYE_DISTANCE / distance;
    const angle = -Math.atan2(right[1] - left[1], right[0] - left[0]);
    const srt = `${origin[0]},${origin[1]} ${scale} ${(angle * 180) / Math.PI} ${WIDTH / 2},${EYE_Y}`;
    const run = spawnSync("magick", [join(DOCS, "photos/l", name), "-virtual-pixel", "Mirror", "-define", `distort:viewport=${WIDTH}x${HEIGHT}+0+0`, "-distort", "SRT", srt, "+repage", "-quality", "78", join(target, name)], { encoding: "utf8" });
    if (run.status !== 0) throw new Error(run.stderr);
    const moved = points.flatMap(([x, y]) => {
        const dx = x - origin[0];
        const dy = y - origin[1];
        return [Math.round(scale * (Math.cos(angle) * dx - Math.sin(angle) * dy) + WIDTH / 2), Math.round(scale * (Math.sin(angle) * dx + Math.cos(angle) * dy) + EYE_Y)];
    });
    faces.push({ f: name, id, p: moved });
}

for (const name of readdirSync(target)) if (!faces.some((face) => face.f === name)) rmSync(join(target, name));
writeFileSync(join(DOCS, "data/faces.js"), `window.FACES = ${JSON.stringify({ w: WIDTH, h: HEIGHT, faces })};\n`);
console.log(`${faces.length} faces aligned.`);
if (skipped.length > 0) console.log(`Skipped: ${skipped.join(", ")}`);
process.exit(0);
