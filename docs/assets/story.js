// The moving parts of the page: the replay of the year, the race of all the runs, the year spiral,
// and the charts that draw themselves when they come into view. Loads after app.js (window.UTIL).
// The replay and the race move only after a press on play. A reader who asks for less motion gets
// the finished charts at once.
(() => {
    "use strict";

    const { year, sessions: S } = window.RUNNING;
    const { n, pace, dur, fmtDate } = window.UTIL;
    const TROPHIES = window.TROPHIES;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const DAY = 86400000;
    const $ = (selector) => document.querySelector(selector);
    const at = (iso) => Date.parse(`${iso}T12:00:00Z`);
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const totalKm = S.reduce((sum, s) => sum + s.km, 0);

    // ---- Player: a play button, a slider and a position from 0 to 1 ----------

    function player(root, seconds, render) {
        const button = root.querySelector("button");
        const range = root.querySelector("input");
        let position = 1;
        let playing = false;
        let request = 0;
        let last = 0;

        function draw() {
            render(position);
            range.value = String(Math.round(position * 1000));
        }
        function set(value) {
            playing = value;
            button.textContent = playing ? "Pause" : "Play";
            cancelAnimationFrame(request);
            if (!playing) return;
            last = performance.now();
            request = requestAnimationFrame(frame);
        }
        function frame(now) {
            position = Math.min(1, position + Math.min(now - last, 100) / 1000 / seconds);
            last = now;
            draw();
            if (position >= 1) set(false);
            else request = requestAnimationFrame(frame);
        }
        function play() {
            if (position >= 1) position = 0;
            set(true);
        }
        button.addEventListener("click", () => (playing ? set(false) : play()));
        range.addEventListener("input", () => {
            set(false);
            position = Number(range.value) / 1000;
            draw();
        });
        new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting && playing) set(false);
        }).observe(root);
        draw();
        return { play, draw };
    }

    // ---- Replay of the year --------------------------------------------------

    (function replay() {
        const FACE_TIME = 400; // milliseconds that a face stays at least, so that the picture never flickers
        const start = at(S[0].date);
        const end = at(S[S.length - 1].date);
        const monday = start - ((new Date(start).getUTCDay() + 6) % 7) * DAY;
        const weeks = Math.floor((end - monday) / DAY / 7) + 1;
        const faces = new Map((window.FACES?.faces ?? []).map((face) => [face.id, `photos/f/${face.f}`]));
        const level = (km) => (km <= 5 ? 0.3 : km <= 10 ? 0.5 : km <= 16 ? 0.75 : 1);

        let km = 0;
        let face = null;
        const steps = S.map((s) => {
            face = faces.get(s.id) ?? face;
            return { s, time: at(s.date), before: km, after: (km += s.km), face };
        });
        const firstFace = [...faces.values()][0];

        const cells = [];
        const dayKm = new Map();
        for (const s of S) dayKm.set(s.date, (dayKm.get(s.date) ?? 0) + s.km);
        let svg = `<svg viewBox="0 0 ${weeks * 16 - 3} ${7 * 16 - 3}" aria-hidden="true">`;
        for (let t = start; t <= end; t += DAY) {
            const i = Math.round((t - monday) / DAY);
            svg += `<rect x="${Math.floor(i / 7) * 16}" y="${(i % 7) * 16}" width="13" height="13" rx="2"/>`;
        }
        $("#replay-days").innerHTML = `${svg}</svg>`;
        $("#replay-days").querySelectorAll("rect").forEach((rect, i) => {
            const ran = dayKm.get(new Date(start + i * DAY).toISOString().slice(0, 10));
            if (ran) rect.style.setProperty("--level", level(ran));
            cells.push({ rect, time: start + i * DAY, ran: Boolean(ran) });
        });

        const image = $("#replay-face");
        let shown = "";
        let shownAt = 0;
        function showFace(index) {
            const wanted = steps[index]?.face ?? firstFace;
            if (!wanted) return image.remove();
            // The next faces load ahead of time.
            for (const step of steps.slice(index + 1, index + 14)) if (step.face) new Image().src = step.face;
            const now = performance.now();
            if (wanted === shown || (now - shownAt < FACE_TIME && index < steps.length - 1)) return;
            shown = wanted;
            shownAt = now;
            image.src = wanted;
        }

        let lastTrophy = -2;
        function render(position) {
            const time = start - DAY + position * (end - start + DAY);
            let index = -1;
            while (index + 1 < steps.length && steps[index + 1].time <= time) index++;
            const step = steps[index];
            // The counter climbs during the day of the run.
            const value = step ? step.before + (step.after - step.before) * clamp((time - step.time) / DAY + (position === 1 ? 1 : 0), 0, 1) : 0;
            $("#replay-date").textContent = fmtDate(new Date(clamp(time, start, end)).toISOString().slice(0, 10), true);
            $("#replay-km").textContent = `${n(value, 1)} km`;
            $("#replay-runs").textContent = `Run ${index + 1} of ${S.length}`;
            for (const cell of cells) cell.rect.classList.toggle("on", cell.ran && cell.time <= time);

            let won = index;
            while (won >= 0 && !TROPHIES.has(steps[won].s.id)) won--;
            if (won !== lastTrophy) {
                lastTrophy = won;
                $("#replay-trophy").innerHTML =
                    won < 0 ? "" : `<span class="pop">${window.TROPHY}<span>${TROPHIES.get(steps[won].s.id).join(", ")}<small>${fmtDate(steps[won].s.date, true)} · ${n(steps[won].s.km, 2)} km</small></span></span>`;
            }
            showFace(index);
        }
        const control = player($("#replay-controls"), 30, render);
        $("#replay-link").addEventListener("click", () => control.play());
    })();

    // ---- Race of all the runs ------------------------------------------------

    (function race() {
        const canvas = $("#race-canvas");
        const g = canvas.getContext("2d");
        const seconds = (text) => text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);

        // The course of a run: [second, kilometre] at each split. A run whose splits do not match its
        // distance moves at its average pace.
        const runners = S.filter((s) => s.pace).map((s) => {
            const total = s.km * s.pace;
            const course = [[0, 0]];
            for (const split of s.splits) course.push([course[course.length - 1][0] + seconds(split.t), split.km]);
            const [time, km] = course[course.length - 1];
            const fits = Math.abs(km - s.km) < 0.05 && Math.abs(time - total) < 60 && course.every((p, i) => i === 0 || p[1] > course[i - 1][1]);
            return { s, course: fits ? course : [[0, 0], [total, s.km]] };
        });
        runners.sort((a, b) => b.s.km - a.s.km);
        const finish = (r) => r.course[r.course.length - 1][0];
        const longest = runners[0];
        const lastFinish = Math.max(...runners.map(finish));
        const maxKm = Math.ceil(longest.s.km);
        $("#race-intro").textContent = `${runners.length} runs start together and move at their real pace, kilometre by kilometre. The longest one finishes alone, after ${dur(lastFinish / 60)}.`;

        const where = (r, time) => {
            const i = r.course.findIndex((p) => p[0] >= time);
            if (i < 0) return r.s.km;
            if (i === 0) return 0;
            const [t0, k0] = r.course[i - 1];
            const [t1, k1] = r.course[i];
            return k0 + ((k1 - k0) * (time - t0)) / (t1 - t0);
        };

        let width = 0;
        let height = 0;
        let position = 1;
        let picked = null;
        let colors = {};
        const LEFT = 8;
        const RIGHT = 14;
        const TOP = 8;
        const BOTTOM = 26;
        const x = (km) => LEFT + (km / maxKm) * (width - LEFT - RIGHT);
        const y = (i) => TOP + ((i + 0.5) / runners.length) * (height - TOP - BOTTOM);

        const mix = (a, b, share) => a.map((v, i) => Math.round(v + (b[i] - v) * share));
        const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        function readColors() {
            const style = getComputedStyle(document.documentElement);
            const get = (name) => style.getPropertyValue(name).trim();
            colors = { text: get("--text"), muted: get("--muted"), line: get("--border-strong"), early: rgb(get("--brand")), middle: rgb(get("--violet")), late: rgb(get("--accent")) };
            // From turquoise (the first runs of the year) through violet to magenta (the last ones).
            runners.forEach((r) => {
                const share = S.indexOf(r.s) / (S.length - 1);
                r.color = `rgb(${(share < 0.5 ? mix(colors.early, colors.middle, share * 2) : mix(colors.middle, colors.late, share * 2 - 1)).join(" ")})`;
            });
        }
        function measure() {
            width = canvas.clientWidth;
            height = canvas.clientHeight;
            const ratio = Math.min(devicePixelRatio || 1, 2);
            canvas.width = width * ratio;
            canvas.height = height * ratio;
            g.setTransform(ratio, 0, 0, ratio, 0, 0);
        }

        function render(value) {
            position = value;
            const time = position * lastFinish;
            g.clearRect(0, 0, width, height);
            g.font = `12px ${getComputedStyle(canvas).fontFamily}`;
            g.textAlign = "center";
            g.lineWidth = 1;
            for (let km = 0; km <= maxKm; km += 5) {
                g.strokeStyle = colors.line;
                g.beginPath();
                g.moveTo(x(km), TOP);
                g.lineTo(x(km), height - BOTTOM);
                g.stroke();
                g.fillStyle = colors.muted;
                g.fillText(km === 0 ? "0" : `${km} km`, x(km) + (km === 0 ? 4 : 0), height - 8);
            }
            let active = 0;
            runners.forEach((r, i) => {
                const km = where(r, time);
                const done = time >= finish(r);
                if (!done) active++;
                const strong = picked === r;
                g.strokeStyle = g.fillStyle = strong ? colors.text : r.color;
                g.globalAlpha = strong ? 1 : done && active > 0 ? 0.35 : 0.6;
                g.lineWidth = strong ? 3 : 1.5;
                g.beginPath();
                g.moveTo(x(0), y(i));
                g.lineTo(x(km), y(i));
                g.stroke();
                g.globalAlpha = 1;
                g.beginPath();
                g.arc(x(km), y(i), strong ? 5 : done ? 2 : 3.2, 0, 7);
                g.fill();
            });
            if (picked) return;
            $("#race-status").textContent = position >= 1 ? "Point at a line to see its run." : `After ${dur(time / 60)}: ${active} ${active === 1 ? "run" : "runs"} still going, ${runners.length - active} finished.`;
        }

        function pick(event) {
            const box = canvas.getBoundingClientRect();
            const i = Math.floor(((event.clientY - box.top - TOP) / (height - TOP - BOTTOM)) * runners.length);
            picked = runners[i] ?? null;
            if (picked) $("#race-status").textContent = `${fmtDate(picked.s.date, true)}: ${n(picked.s.km, 2)} km in ${dur(finish(picked) / 60)}, ${pace(picked.s.pace)}/km`;
            render(position);
        }
        canvas.addEventListener("pointermove", pick);
        canvas.addEventListener("pointerdown", pick);
        canvas.addEventListener("pointerleave", () => {
            picked = null;
            render(position);
        });

        readColors();
        measure();
        player($("#race-controls"), 36, render);
        new ResizeObserver(() => {
            if (canvas.clientWidth === width && canvas.clientHeight === height) return;
            measure();
            render(position);
        }).observe(canvas);
        new MutationObserver(() => {
            readColors();
            render(position);
        }).observe(document.documentElement, { attributeFilter: ["data-theme"] });
        document.fonts?.ready.then(() => render(position));
    })();

    // ---- The year spiral -----------------------------------------------------

    (function spiral() {
        const box = $("#spiral-chart");
        const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const newYear = Date.UTC(year, 0, 1);
        const yearDays = (Date.UTC(year + 1, 0, 1) - newYear) / DAY;
        const longest = Math.max(...S.map((s) => s.km));
        const mainZone = (s) => (s.zones && Math.max(...s.zones) > 0 ? s.zones.indexOf(Math.max(...s.zones)) + 1 : 0);
        const middle = (big, small) => {
            $("#spiral-big").textContent = big;
            $("#spiral-small").textContent = small;
        };
        const rest = () => middle(`${n(totalKm, 1)} km`, `${S.length} runs in ${year}`);
        let width = 0;

        // Sizes in units of the radius on 1 January; the scale then fits the drawing to its box.
        const GROW = 0.2; // what one turn adds to the radius
        const REACH = 1.6; // the longest run
        const angle = (day) => (day / yearDays) * 2 * Math.PI - Math.PI / 2;
        const base = (day) => 1 + (day / yearDays) * GROW;
        const point = (day, radius) => [Math.cos(angle(day)) * radius, Math.sin(angle(day)) * radius];
        const used = new Map();
        const rays = S.map((s) => {
            const day = (Date.parse(`${s.date}T00:00:00Z`) - newYear) / DAY + 0.5;
            // A second run of the same day continues the line of the first one.
            const from = used.get(s.date) ?? base(day) + 0.03;
            const to = from + Math.max(0.015, (s.km / longest) * REACH);
            used.set(s.date, to + 0.02);
            return { zone: mainZone(s), from: point(day, from), to: point(day, to) };
        });
        const thread = Array.from({ length: yearDays + 1 }, (_, day) => point(day, base(day)));
        const all = [...thread, ...rays.map((r) => r.to)];
        const [left, right] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
        const [top, bottom] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];

        function draw() {
            width = Math.min(box.clientWidth, 760);
            const pad = 4;
            const scale = (width - 2 * pad) / (right - left);
            const height = Math.round((bottom - top) * scale + 2 * pad);
            const put = ([px, py]) => `${(pad + (px - left) * scale).toFixed(1)} ${(pad + (py - top) * scale).toFixed(1)}`;
            const small = width < 480;

            let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="One line per run around a circle of the year, longer for more kilometres, coloured by the main heart rate zone">`;
            svg += `<path class="thread" d="M${thread.map(put).join("L")}"/>`;
            MONTHS.forEach((name, i) => {
                const day = (Date.UTC(year, i, 15) - newYear) / DAY;
                const [tx, ty] = put(point(day, base(day) - (small ? 12 : 20) / scale)).split(" ");
                svg += `<text x="${tx}" y="${Number(ty) + 4}" text-anchor="middle">${small ? name[0] : name}</text>`;
            });
            rays.forEach((r, i) => {
                svg += `<path class="ray" data-run="${i}" pathLength="1" style="--i:${i};stroke:${r.zone ? `var(--zone-${r.zone})` : "var(--muted)"}" stroke-width="${Math.max(2, width / 170).toFixed(1)}" d="M${put(r.from)}L${put(r.to)}"/>`;
            });
            box.innerHTML = `${svg}</svg>`;
            // The text in the middle of the circle, which is not the middle of the box.
            const [cx, cy] = put([0, 0]).split(" ");
            box.parentElement.style.setProperty("--cx", `${cx}px`);
            box.parentElement.style.setProperty("--cy", `${cy}px`);
        }
        draw();
        rest();

        const counts = [1, 2, 3, 4, 5].map((zone) => S.filter((s) => mainZone(s) === zone).length);
        $("#spiral-legend").innerHTML = counts.map((count, i) => (count ? `<span><i style="background:var(--zone-${i + 1})"></i>Zone ${i + 1}: ${count} ${count === 1 ? "run" : "runs"}</span>` : "")).join("");

        // The pointer picks the run whose day is the nearest one in its direction.
        let lit = null;
        function pick(event) {
            const area = box.getBoundingClientRect();
            const center = getComputedStyle(box);
            const dx = event.clientX - area.left - parseFloat(center.getPropertyValue("--cx"));
            const dy = event.clientY - area.top - parseFloat(center.getPropertyValue("--cy"));
            const day = (((Math.atan2(dy, dx) + Math.PI / 2) / (2 * Math.PI) + 1) % 1) * yearDays;
            const reachable = S.map((s, i) => ({ s, i, gap: Math.abs((at(s.date) - newYear) / DAY - day) })).filter((r) => r.gap < 4);
            const nearest = Math.min(...reachable.map((r) => r.gap));
            const hits = reachable.filter((r) => r.gap === nearest);
            // Two runs on one day: the longer one.
            const hit = hits.sort((a, b) => b.s.km - a.s.km)[0];
            lit?.classList.remove("lit");
            lit = hit ? box.querySelector(`[data-run="${hit.i}"]`) : null;
            lit?.classList.add("lit");
            if (hit) middle(`${n(hit.s.km, 2)} km`, `${fmtDate(hit.s.date, true)}${hit.s.hr ? ` · ${hit.s.hr} bpm` : ""}`);
            else rest();
        }
        box.addEventListener("pointermove", pick);
        box.addEventListener("pointerdown", pick);
        box.addEventListener("pointerleave", () => {
            lit?.classList.remove("lit");
            rest();
        });
        new ResizeObserver(() => {
            if (Math.min(box.clientWidth, 760) !== width) draw();
        }).observe(box);
    })();

    // ---- Charts that draw themselves -----------------------------------------

    if (calm) return;

    const DRAWING = 2600; // milliseconds; the longest delay and duration of the style sheet fit in it
    const watcher = new IntersectionObserver(
        (entries) => {
            for (const { isIntersecting, target } of entries) {
                if (!isIntersecting) continue;
                watcher.unobserve(target);
                target.classList.replace("waiting", "drawing");
                setTimeout(() => target.classList.remove("drawing"), DRAWING);
            }
        },
        { threshold: 0.25 },
    );
    for (const chart of document.querySelectorAll(".chart, #spiral-chart")) {
        for (const path of chart.querySelectorAll(".path")) path.setAttribute("pathLength", "1");
        chart.querySelectorAll(".bar").forEach((bar, i) => bar.style.setProperty("--i", i));
        chart.classList.add("waiting");
        watcher.observe(chart);
    }

    // The totals under the first screen count up once.
    const totals = [...document.querySelectorAll("#totals dd")].map((node) => ({ node, text: node.textContent, value: Number(node.textContent.replace(/,/g, "")), digits: node.textContent.split(".")[1]?.length ?? 0 }));
    const counter = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        counter.disconnect();
        const begin = performance.now();
        (function count(now) {
            const share = clamp((now - begin) / 1400, 0, 1);
            for (const t of totals) t.node.textContent = share === 1 ? t.text : n(t.value * (1 - (1 - share) ** 3), t.digits);
            if (share < 1) requestAnimationFrame(count);
        })(begin);
    });
    counter.observe($("#totals"));
})();
