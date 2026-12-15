// The face animation: every face of the year, aligned on the eyes, morphs into the next one.
// Each face has the same landmark points (data/faces.js). Between two faces, a mesh of triangles
// over these points moves from the first shape to the second while the two pictures cross-fade.
(() => {
    "use strict";

    const data = window.FACES;
    const canvas = document.querySelector("#faces-canvas");
    if (!data || !canvas || data.faces.length < 2) {
        document.querySelector("#faces")?.remove();
        document.querySelector('.nav a[href="#faces"]')?.remove();
        return;
    }

    const { w: W, h: H, faces } = data;
    const N = faces.length;
    const HOLD = 260; // milliseconds a face stays still
    const MORPH = 520; // milliseconds of the change to the next face
    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const caption = document.querySelector("#faces-caption");
    const toggle = document.querySelector("#faces-toggle");
    const range = document.querySelector("#faces-range");

    const runs = new Map();
    let total = 0;
    for (const s of window.RUNNING.sessions) {
        total += s.km;
        runs.set(s.id, { s, total });
    }

    // Eight fixed points on the frame keep the background attached to the edges.
    const BORDER = [[0, 0], [0.5, -0.002], [1, 0], [1.002, 0.5], [1, 1], [0.5, 1.002], [0, 1], [-0.002, 0.5]];
    const QUAD = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const QUAD_TRIANGLES = [[0, 1, 2], [0, 2, 3]];
    const points = faces.map((face) => {
        const list = [];
        for (let i = 0; i < face.p.length; i += 2) list.push([face.p[i] / W, face.p[i + 1] / H]);
        return list.concat(BORDER);
    });

    // ---- Triangles (Bowyer-Watson) ------------------------------------------

    function circle(a, b, c) {
        const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
        if (Math.abs(d) < 1e-12) return null;
        const a2 = a[0] * a[0] + a[1] * a[1];
        const b2 = b[0] * b[0] + b[1] * b[1];
        const c2 = c[0] * c[0] + c[1] * c[1];
        const x = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
        const y = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
        return [x, y, (a[0] - x) ** 2 + (a[1] - y) ** 2];
    }

    function triangulate(list) {
        const n = list.length;
        const all = list.concat([[-50, -50], [50, -50], [0.5, 80]]);
        const make = (i, j, k) => ({ v: [i, j, k], c: circle(all[i], all[j], all[k]) });
        let triangles = [make(n, n + 1, n + 2)];
        for (let i = 0; i < n; i++) {
            const p = all[i];
            const edges = new Map();
            const kept = [];
            for (const t of triangles) {
                if ((p[0] - t.c[0]) ** 2 + (p[1] - t.c[1]) ** 2 >= t.c[2]) {
                    kept.push(t);
                    continue;
                }
                for (let e = 0; e < 3; e++) {
                    const a = t.v[e];
                    const b = t.v[(e + 1) % 3];
                    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
                    if (edges.has(key)) edges.delete(key);
                    else edges.set(key, [a, b]);
                }
            }
            for (const [a, b] of edges.values()) {
                const t = make(a, b, i);
                if (t.c) kept.push(t);
            }
            triangles = kept;
        }
        return triangles.filter((t) => t.v.every((v) => v < n)).map((t) => t.v);
    }

    const meshes = new Map();
    function mesh(i) {
        if (!meshes.has(i)) {
            const a = points[i];
            const b = points[(i + 1) % N];
            meshes.set(i, triangulate(a.map((p, k) => [(p[0] + b[k][0]) / 2, (p[1] + b[k][1]) / 2])));
            if (meshes.size > 12) meshes.delete(meshes.keys().next().value);
        }
        return meshes.get(i);
    }

    // ---- Drawing ------------------------------------------------------------

    // A page opened from the disk cannot give its pictures to WebGL: it gets the plain cross-fade.
    const gl = location.protocol === "file:" ? null : canvas.getContext("webgl", { alpha: false, antialias: true });
    const flat = gl ? null : canvas.getContext("2d");
    let alphaUniform = null;

    if (gl) {
        const shader = (type, source) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, source);
            gl.compileShader(s);
            return s;
        };
        const program = gl.createProgram();
        gl.attachShader(program, shader(gl.VERTEX_SHADER, "attribute vec2 p; attribute vec2 uv; varying vec2 v; void main() { v = uv; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); }"));
        gl.attachShader(program, shader(gl.FRAGMENT_SHADER, "precision mediump float; varying vec2 v; uniform sampler2D t; uniform float a; void main() { gl_FragColor = vec4(texture2D(t, v).rgb, a); }"));
        gl.linkProgram(program);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        const position = gl.getAttribLocation(program, "p");
        const texture = gl.getAttribLocation(program, "uv");
        gl.enableVertexAttribArray(position);
        gl.enableVertexAttribArray(texture);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0);
        gl.vertexAttribPointer(texture, 2, gl.FLOAT, false, 16, 8);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        alphaUniform = gl.getUniformLocation(program, "a");
    }

    function drawMesh(texture, from, to, triangles, alpha) {
        const vertices = new Float32Array(triangles.length * 12);
        let o = 0;
        for (const t of triangles) {
            for (const v of t) {
                vertices[o++] = to[v][0];
                vertices[o++] = to[v][1];
                vertices[o++] = from[v][0];
                vertices[o++] = from[v][1];
            }
        }
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
        gl.uniform1f(alphaUniform, alpha);
        gl.drawArrays(gl.TRIANGLES, 0, triangles.length * 3);
    }

    const slots = new Array(N).fill(null);
    function load(i) {
        if (slots[i]) return slots[i];
        const slot = { ready: false, texture: null, image: new Image() };
        slot.image.onload = () => {
            if (slots[i] !== slot) return;
            if (gl) {
                slot.texture = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, slot.texture);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, slot.image);
            }
            slot.ready = true;
            if (!frameRequest) paint();
        };
        slot.image.src = `photos/f/${faces[i].f}`;
        slots[i] = slot;
        return slot;
    }
    function prune(current) {
        slots.forEach((slot, j) => {
            const ahead = (j - current + N) % N;
            if (!slot || ahead <= 5 || ahead >= N - 2) return;
            if (slot.texture) gl.deleteTexture(slot.texture);
            slots[j] = null;
        });
    }

    // Draws face i, changed by the share m (0 to 1) into the next face.
    function render(i, m) {
        const a = slots[i];
        const b = slots[(i + 1) % N];
        if (!a?.ready) return;
        const morph = m > 0 && b?.ready;
        const e = morph ? m * m * (3 - 2 * m) : 0;
        if (flat) {
            flat.globalAlpha = 1;
            flat.drawImage(a.image, 0, 0, W, H);
            if (morph) {
                flat.globalAlpha = e;
                flat.drawImage(b.image, 0, 0, W, H);
            }
            return;
        }
        gl.disable(gl.BLEND);
        drawMesh(a.texture, QUAD, QUAD, QUAD_TRIANGLES, 1);
        if (!morph) return;
        const from = points[i];
        const to = points[(i + 1) % N];
        const between = from.map((p, k) => [p[0] + (to[k][0] - p[0]) * e, p[1] + (to[k][1] - p[1]) * e]);
        const triangles = mesh(i);
        drawMesh(a.texture, from, between, triangles, 1);
        gl.enable(gl.BLEND);
        drawMesh(b.texture, to, between, triangles, e);
    }

    // ---- Caption ------------------------------------------------------------

    let labelled = -1;
    function label(i) {
        if (i === labelled) return;
        labelled = i;
        const { s, total: soFar } = runs.get(faces[i].id);
        const date = new Date(`${s.date}T12:00:00Z`);
        const trophies = window.TROPHIES?.get(s.id);
        const km = (value, digits) => value.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
        caption.innerHTML =
            `<b>${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}</b>` +
            `<span class="faces-km">${km(s.km, 2)} km</span>` +
            `<span>${km(soFar, 0)} km since the first run</span>` +
            `<span>Face ${i + 1} of ${N}</span>` +
            (trophies ? `<span class="faces-trophy">${window.TROPHY}${trophies.join(", ")}</span>` : "");
        range.value = String(i);
    }

    // ---- Playback -----------------------------------------------------------

    let index = 0;
    let elapsed = 0;
    let last = 0;
    let frameRequest = 0;
    let visible = false;
    let wanted = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function paint() {
        render(index, 0);
        label(index);
    }
    function frame(now) {
        frameRequest = 0;
        const next = (index + 1) % N;
        load(next);
        load((index + 2) % N);
        load((index + 3) % N);
        if (load(index).ready) {
            elapsed += Math.min(now - last, 100);
            if (elapsed > HOLD && !slots[next].ready) elapsed = HOLD;
            if (elapsed >= HOLD + MORPH) {
                index = next;
                elapsed = 0;
                prune(index);
            }
            render(index, Math.max(0, (elapsed - HOLD) / MORPH));
            label(elapsed - HOLD > MORPH / 2 ? (index + 1) % N : index);
        }
        last = now;
        if (wanted && visible) frameRequest = requestAnimationFrame(frame);
    }
    function start() {
        if (!wanted || !visible || frameRequest) return;
        last = performance.now();
        frameRequest = requestAnimationFrame(frame);
    }
    function stop() {
        cancelAnimationFrame(frameRequest);
        frameRequest = 0;
    }
    function setWanted(value) {
        wanted = value;
        toggle.textContent = wanted ? "Pause" : "Play";
        if (wanted) start();
        else stop();
    }

    range.max = String(N - 1);
    toggle.addEventListener("click", () => setWanted(!wanted));
    range.addEventListener("input", () => {
        setWanted(false);
        index = Number(range.value);
        elapsed = 0;
        load(index);
        load((index + 1) % N);
        paint();
    });
    new IntersectionObserver(
        ([entry]) => {
            visible = entry.isIntersecting;
            if (visible) start();
            else stop();
        },
        { threshold: 0.3 },
    ).observe(canvas);

    // A fixed frame for a check of the drawing: ?face=12.5 shows face 12, half changed into face 13.
    const fixed = Number(new URLSearchParams(location.search).get("face"));
    if (fixed > 0) {
        wanted = false;
        index = Math.floor(fixed) % N;
        const wait = setInterval(() => {
            if (!load(index).ready || !load((index + 1) % N).ready) return;
            clearInterval(wait);
            render(index, fixed % 1);
            label(index);
        }, 50);
    }

    toggle.textContent = wanted ? "Pause" : "Play";
    load(0);
    load(1);
})();
