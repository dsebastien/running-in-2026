(() => {
    "use strict";

    const { year, built, sessions: S } = window.RUNNING;


    // ---- Helpers ------------------------------------------------------------

    const TROPHY = '<svg class="trophy" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v6a5 5 0 0 1-10 0z"/><path class="handle" d="M7 5H4.5v3a3.5 3.5 0 0 0 3 3.4M17 5h2.5v3a3.5 3.5 0 0 1-3 3.4"/><rect x="11" y="13.5" width="2" height="4.5"/><rect x="8" y="18" width="8" height="2.5" rx=".5"/></svg>';
    // Run id -> the records and milestones of that run. The face animation reads it too.
    const trophies = new Map();
    const award = (s, title) => trophies.set(s.id, [...(trophies.get(s.id) ?? []), title]);
    window.TROPHY = TROPHY;
    window.TROPHIES = trophies;

    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const DAY = 86400000;
    const $ = (selector) => document.querySelector(selector);
    const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const pad = (value) => String(value).padStart(2, "0");
    const at = (iso) => new Date(`${iso}T12:00:00Z`);
    const iso = (date) => date.toISOString().slice(0, 10);
    const n = (value, digits = 0) => value.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const sum = (list, f) => list.reduce((total, item) => total + (f(item) || 0), 0);
    const best = (list, f, sign = 1) => list.reduce((a, item) => (a === null || sign * f(item) > sign * f(a) ? item : a), null);
    const weekday = (isoDate) => (at(isoDate).getUTCDay() + 6) % 7;
    const monday = (isoDate) => iso(new Date(at(isoDate).getTime() - weekday(isoDate) * DAY));

    const fmtDate = (isoDate, long) => {
        const date = at(isoDate);
        const month = MONTHS[date.getUTCMonth()];
        return `${date.getUTCDate()} ${long ? month : month.slice(0, 3)}`;
    };
    const pace = (seconds) => {
        const rounded = Math.round(seconds);
        return `${Math.floor(rounded / 60)}:${pad(rounded % 60)}`;
    };
    const clock = (seconds) => {
        const r = Math.round(seconds);
        const h = Math.floor(r / 3600);
        const m = Math.floor((r % 3600) / 60);
        return h > 0 ? `${h}:${pad(m)}:${pad(r % 60)}` : `${m}:${pad(r % 60)}`;
    };
    const dur = (minutes) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h ${pad(Math.round(minutes % 60))}` : `${Math.round(minutes)} min`);
    const line = (s) => [`${n(s.km, 2)} km`, dur(s.min), s.pace ? `${pace(s.pace)}/km` : null, s.place].filter(Boolean).join(" · ");

    // The other scripts of the page write figures in the same way.
    window.UTIL = { n, pace, dur, fmtDate };

    // ---- Aggregates ---------------------------------------------------------

    const first = S[0];
    const last = S[S.length - 1];
    const timed = S.filter((s) => s.pace);

    const days = new Map();
    for (const s of S) {
        const day = days.get(s.date) ?? { date: s.date, km: 0, runs: 0 };
        day.km += s.km;
        day.runs += 1;
        days.set(s.date, day);
    }

    const months = [];
    for (let i = at(first.date).getUTCMonth(); i <= at(last.date).getUTCMonth(); i++) {
        const runs = S.filter((s) => at(s.date).getUTCMonth() === i);
        months.push({ i, name: MONTHS[i], runs, km: sum(runs, (s) => s.km) });
    }

    const weeks = [];
    for (let t = at(monday(first.date)).getTime(); t <= at(last.date).getTime(); t += 7 * DAY) {
        const start = iso(new Date(t));
        const runs = S.filter((s) => monday(s.date) === start);
        weeks.push({ start, runs: runs.length, km: sum(runs, (s) => s.km) });
    }

    const totalKm = sum(S, (s) => s.km);
    const totalMin = sum(S, (s) => s.min);

    // ---- Text ---------------------------------------------------------------

    const longestRun = best(S, (s) => s.km);
    const fastestFive = best(timed.filter((s) => s.km >= 5), (s) => s.pace, -1);
    const vo2Values = S.filter((s) => s.vo2).map((s) => s.vo2);
    const COPY = {
        lede: `This is my running year: ${S.length} runs between ${fmtDate(first.date, true)} and ${fmtDate(last.date, true)} ${year}, in selfies, watch screenshots and charts. I made this page to remember the effort. If you're a friend or another runner, have a look around.`,
        figures: `I ran ${S.length} times on ${days.size} days in ${year}: ${n(totalKm, 1)} km, about ${n(totalMin / 60)} hours and ${n(sum(S, (s) => s.up))} m of climb.`,
        records: `My longest run was ${n(longestRun.km, 2)} km on ${fmtDate(longestRun.date, true)}, and my fastest 5 km came on ${fmtDate(fastestFive.date, true)}, at ${pace(fastestFive.pace)}/km.`,
        progress: `My watch's VO2 max estimate (how much oxygen my body can use at full effort) went from ${vo2Values[0]} to ${Math.max(...vo2Values)}.`,
        timeline: "In April, after an injury, running 1.6 km without a stop was a record; in November, I ran 28.36 km.",
        pictures: "Almost every one of my runs ends with a selfie, most of them in and around Binche. This is the whole collection. My Strava comments stay in French, as I wrote them.",
        faces: "My face morphs from one run to the next, aligned on the eyes, with the date, distance and kilometres so far.",
        trophies: "Trophies mark my records and my milestones: first 5, 10 and 15 km, half marathon distance and 25 km.",
        sessions: `Here are all ${S.length} runs, one by one.`,
        footer: "I build this page from my running session notes in Obsidian; the figures come from my Garmin watch.",
    };


    for (const node of document.querySelectorAll("[data-copy]")) {
        node.textContent = COPY[node.dataset.copy];
        if (node.dataset.copy === "trophies") node.insertAdjacentHTML("afterbegin", TROPHY);
        if (!node.textContent) node.remove();
    }
    $("#lede").textContent = COPY.lede;
    $("#period").textContent = `Sébastien Dubois · ${fmtDate(first.date, true)} to ${fmtDate(last.date, true)}`;
    $("#built").textContent = `Last update: ${fmtDate(built, true)} ${year}`;

    const pairs = (list) => list.map(([value, label]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");
    $("#totals").innerHTML = pairs([
        [n(totalKm, 1), "kilometres"],
        [n(S.length), "runs"],
        [n(days.size), "days with a run"],
        [n(totalMin / 60), "hours"],
    ]);
    $("#facts").innerHTML = pairs([
        [`${n(sum(S, (s) => s.up))} m`, "of climb"],
        [n(sum(S, (s) => s.steps)), "steps"],
        [n(sum(S, (s) => s.cal)), "kilocalories"],
        [`${n(totalKm / S.length, 1)} km`, "average run"],
        [`${pace(sum(timed, (s) => s.km * s.pace) / sum(timed, (s) => s.km))}/km`, "average pace"],
        [`${n(sum(S, (s) => (s.hr ?? 0) * s.min) / sum(S, (s) => (s.hr ? s.min : 0)))} bpm`, "average heart rate"],
        [n(S.length / weeks.length, 1), "runs per week"],
        [n(totalKm / 42.195, 1), "times the marathon distance"],
    ]);

    // ---- Chart primitives ---------------------------------------------------

    function ticks(max, count = 4) {
        const raw = max / count;
        const magnitude = 10 ** Math.floor(Math.log10(raw));
        const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw);
        const out = [];
        for (let v = 0; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(6)));
        return out;
    }

    // The width of a chart follows its container, so the text keeps its size on a phone.
    const fit = (id, max) => Math.max(300, Math.min(max, Math.round($(id).clientWidth) || max));

    // On a phone, every second month keeps its label, so that two labels never touch.
    const NARROW = 440;
    const sparse = (width, index) => width < NARROW && index % 2 === 1;

    function frame(o) {
        const w = o.w ?? 720;
        const h = o.h ?? 300;
        const l = o.l ?? 40;
        const r = o.r ?? 10;
        const t = o.t ?? 20;
        const b = o.b ?? 26;
        const sx = (v) => l + ((v - o.x0) / (o.x1 - o.x0)) * (w - l - r);
        const sy = (v) => h - b - ((v - o.y0) / (o.y1 - o.y0)) * (h - t - b);
        let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.label)}">`;
        for (const v of o.yTicks ?? []) {
            svg += `<line class="grid" x1="${l}" x2="${w - r}" y1="${sy(v)}" y2="${sy(v)}"/>`;
            svg += `<text x="${l - 6}" y="${sy(v) + 4}" text-anchor="end">${(o.yFmt ?? String)(v)}</text>`;
        }
        (o.xTicks ?? []).forEach(([v, text], i) => {
            if (!sparse(w, i)) svg += `<text x="${sx(v)}" y="${h - 6}" text-anchor="middle">${text}</text>`;
        });
        return { svg, sx, sy, w, h, l, r };
    }

    function bars(id, items, o) {
        const max = Math.max(...items.map((item) => item.v));
        const f = frame({ ...o, w: fit(id, o.w ?? 1120), x0: 0, x1: items.length, y0: 0, y1: max * 1.12, yTicks: ticks(max) });
        const band = f.sx(1) - f.sx(0);
        const gap = Math.min(band * 0.24, 12);
        let svg = f.svg;
        items.forEach((item, i) => {
            const x = f.sx(i) + gap / 2;
            const y = f.sy(item.v);
            const middle = x + (band - gap) / 2;
            svg += `<rect class="bar${item.v === max ? " top" : ""}" x="${x}" y="${y}" width="${band - gap}" height="${f.sy(0) - y}" rx="2"><title>${esc(item.tip)}</title></rect>`;
            if (o.values && item.v > 0) svg += `<text class="value" x="${middle}" y="${y - 5}" text-anchor="middle">${(o.fmt ?? String)(item.v)}</text>`;
            if (item.k && !(o.thin && band < 32 && i % 2)) svg += `<text x="${middle}" y="${f.h - 6}" text-anchor="middle">${item.k}</text>`;
        });
        $(id).innerHTML = `${svg}</svg>`;
    }

    function rows(id, items, o) {
        const max = Math.max(...items.map((item) => item.v));
        const rowHeight = 34;
        const left = 140;
        const w = fit(id, 560);
        const h = items.length * rowHeight;
        let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.label)}">`;
        items.forEach((item, i) => {
            const y = i * rowHeight;
            const width = (item.v / max) * (w - left - 44);
            svg += `<text x="${left - 10}" y="${y + 21}" text-anchor="end">${esc(item.k)}</text>`;
            svg += `<rect class="bar${item.v === max ? " top" : ""}" x="${left}" y="${y + 6}" width="${width}" height="${rowHeight - 12}" rx="2"/>`;
            svg += `<text class="value" x="${left + width + 8}" y="${y + 21}">${item.v}</text>`;
        });
        $(id).innerHTML = `${svg}</svg>`;
    }

    // Time axis shared by the charts of the Progress section.
    const T0 = Date.UTC(year, months[0].i, 1);
    const T1 = Date.UTC(year, months[months.length - 1].i + 1, 1);
    const monthTicks = months.map((m) => [Date.UTC(year, m.i, 15), m.name.slice(0, 3)]);
    const time = (s) => at(s.date).getTime();

    function series(id, points, o) {
        const f = frame({ h: 280, ...o, w: fit(id, 560), x0: T0, x1: T1, xTicks: monthTicks });
        let d = "";
        points.forEach((p, i) => {
            const x = f.sx(p.x);
            const y = f.sy(p.y);
            d += i === 0 ? `M${x} ${y}` : o.step ? `H${x}V${y}` : `L${x} ${y}`;
        });
        const end = f.sx(time(last));
        if (o.step) d += `H${end}`;
        let svg = f.svg;
        if (o.area) svg += `<path class="area" d="${d}V${f.sy(o.y0)}H${f.sx(points[0].x)}Z"/>`;
        svg += `<path class="path" d="${d}"/>`;
        const final = points[points.length - 1];
        svg += `<text class="value" x="${end - 4}" y="${f.sy(final.y) - 8}" text-anchor="end">${(o.endFmt ?? o.yFmt ?? String)(final.y)}</text>`;
        $(id).innerHTML = `${svg}</svg>`;
    }

    // ---- The year in figures ------------------------------------------------

    bars(
        "#chart-months",
        months.map((m) => ({ k: m.name.slice(0, 3), v: Math.round(m.km * 10) / 10, tip: `${m.name}: ${n(m.km, 1)} km in ${m.runs.length} runs` })),
        { label: "Kilometres per month", values: true, thin: true, fmt: (v) => n(v), h: 280 },
    );

    let seenMonth = -1;
    bars(
        "#chart-weeks",
        weeks.map((w) => {
            const month = at(w.start).getUTCMonth();
            const k = month !== seenMonth && !sparse(fit("#chart-weeks", 1120), month - months[0].i) ? MONTHS[month].slice(0, 3) : "";
            seenMonth = month;
            return { k, v: Math.round(w.km * 10) / 10, tip: `Week of ${fmtDate(w.start)}: ${n(w.km, 1)} km in ${w.runs} runs` };
        }),
        { label: "Kilometres per week", h: 240 },
    );

    (function calendar() {
        const cell = 13;
        const gap = 3;
        const left = 32;
        const top = 18;
        const start = at(monday(first.date)).getTime();
        const count = weeks.length;
        const level = (km) => (km === 0 ? 0 : km <= 5 ? 0.3 : km <= 10 ? 0.5 : km <= 16 ? 0.75 : 1);
        const w = left + count * (cell + gap) + 16;
        let svg = `<svg viewBox="0 0 ${w} ${top + 7 * (cell + gap)}" role="img" aria-label="Calendar of the year: one square per day, darker for more kilometres">`;
        [0, 2, 4, 6].forEach((d) => (svg += `<text x="0" y="${top + d * (cell + gap) + 11}">${WEEKDAYS[d]}</text>`));
        let labelled = -1;
        for (let wk = 0; wk < count; wk++) {
            for (let d = 0; d < 7; d++) {
                const date = iso(new Date(start + (wk * 7 + d) * DAY));
                const day = days.get(date);
                const month = at(date).getUTCMonth();
                if (at(date).getUTCDate() <= 7 && d === 0 && month !== labelled) {
                    svg += `<text x="${left + wk * (cell + gap)}" y="11">${MONTHS[month].slice(0, 3)}</text>`;
                    labelled = month;
                }
                const fill = day ? `fill="var(--accent)" fill-opacity="${level(day.km)}"` : `fill="var(--cell-empty)"`;
                const tip = day ? `${fmtDate(date)}: ${n(day.km, 2)} km${day.runs > 1 ? ` in ${day.runs} runs` : ""}` : `${fmtDate(date)}: no run`;
                svg += `<rect class="cell" x="${left + wk * (cell + gap)}" y="${top + d * (cell + gap)}" width="${cell}" height="${cell}" rx="2" ${fill}><title>${tip}</title></rect>`;
            }
        }
        const legend = [
            ["var(--cell-empty)", 1, "no run"],
            ["var(--accent)", 0.3, "up to 5 km"],
            ["var(--accent)", 0.5, "up to 10 km"],
            ["var(--accent)", 0.75, "up to 16 km"],
            ["var(--accent)", 1, "more than 16 km"],
        ];
        $("#chart-calendar").innerHTML = `${svg}</svg>`;
        $("#chart-calendar").insertAdjacentHTML(
            "afterend",
            `<p class="legend">${legend.map(([color, opacity, text]) => `<span><i style="background:${color};opacity:${opacity}"></i>${text}</span>`).join("")}</p>`,
        );
    })();

    // ---- Records ------------------------------------------------------------

    const records = [];
    const longest = best(S, (s) => s.km);
    records.push({ s: longest, what: "Longest run", value: `${n(longest.km, 2)} km`, when: `${fmtDate(longest.date, true)} · ${dur(longest.min)} · ${pace(longest.pace)}/km` });

    let fastestBand = null;
    for (const [distance, label] of [
        [5, "Fastest run of 5 km or more"],
        [10, "Fastest run of 10 km or more"],
        [15, "Fastest run of 15 km or more"],
        [21.0975, "Fastest half marathon distance"],
    ]) {
        const s = best(
            timed.filter((x) => x.km >= distance),
            (x) => x.pace,
            -1,
        );
        if (s && s.id === fastestBand) records.pop();
        fastestBand = s?.id;
        if (s) records.push({ s, what: label, value: `${pace(s.pace)}/km`, when: `${fmtDate(s.date, true)} · ${n(s.km, 2)} km in ${clock(s.km * s.pace)}` });
    }

    const kilometres = S.flatMap((s) =>
        s.splits.map((split, i) => ({ s, split, length: split.km - (i > 0 ? s.splits[i - 1].km : 0) })).filter((x) => Math.abs(x.length - 1) < 0.011 && x.split.p > 180),
    );
    const fastestKm = best(kilometres, (x) => x.split.p, -1);
    if (fastestKm) records.push({ s: fastestKm.s, what: "Fastest kilometre inside a run", value: clock(fastestKm.split.p), when: `${fmtDate(fastestKm.s.date, true)} · kilometre ${Math.round(fastestKm.split.km)} of ${n(fastestKm.s.km, 2)}` });

    const climb = best(S, (s) => s.up ?? 0);
    records.push({ s: climb, what: "Most climb in one run", value: `${n(climb.up)} m`, when: `${fmtDate(climb.date, true)} · ${n(climb.km, 2)} km` });

    const bigWeek = best(weeks, (w) => w.km);
    records.push({ what: "Biggest week", value: `${n(bigWeek.km, 1)} km`, when: `Week of ${fmtDate(bigWeek.start, true)} · ${bigWeek.runs} runs` });
    const bigMonth = best(months, (m) => m.km);
    records.push({ what: "Biggest month", value: `${n(bigMonth.km, 1)} km`, when: `${bigMonth.name} · ${bigMonth.runs.length} runs` });
    const busyMonth = best(months, (m) => m.runs.length);
    records.push({ what: "Most runs in a month", value: `${busyMonth.runs.length} runs`, when: `${busyMonth.name} · ${n(busyMonth.km, 1)} km` });

    let streak = { length: 0 };
    let run = null;
    for (const date of [...days.keys()].sort()) {
        run = run && at(date) - at(run.end) === DAY ? { start: run.start, end: date, length: run.length + 1 } : { start: date, end: date, length: 1 };
        if (run.length > streak.length) streak = run;
    }
    records.push({ what: "Most days in a row", value: `${streak.length} days`, when: `${fmtDate(streak.start, true)} to ${fmtDate(streak.end, true)}` });

    const heart = best(S, (s) => s.hrMax ?? 0);
    records.push({ s: heart, what: "Highest heart rate", value: `${heart.hrMax} bpm`, when: `${fmtDate(heart.date, true)} · ${n(heart.km, 2)} km` });
    const energy = best(S, (s) => s.cal ?? 0);
    records.push({ s: energy, what: "Most energy in one run", value: `${n(energy.cal)} kcal`, when: `${fmtDate(energy.date, true)} · ${n(energy.km, 2)} km` });
    const vo2 = S.filter((s) => s.vo2);
    const topVo2 = best(vo2, (s) => s.vo2);
    records.push({ what: "Highest VO2 max estimate", value: String(topVo2.vo2), when: `First on ${fmtDate(topVo2.date, true)} · ${vo2[0].vo2} at the start` });

    for (const r of records) if (r.s) award(r.s, r.what);
    $("#record-list").innerHTML = records.map((r) => `<li>${TROPHY}<strong>${r.value}</strong><span class="what">${r.what}</span><span class="when">${r.when}</span></li>`).join("");

    // ---- Progress -----------------------------------------------------------

    (function paceChart() {
        const slow = Math.ceil(Math.max(...timed.map((s) => s.pace)) / 30) * 30;
        const fast = Math.floor(Math.min(...timed.map((s) => s.pace)) / 30) * 30;
        const step = slow - fast > 300 ? 60 : 30;
        const yTicks = [];
        for (let v = fast; v <= slow; v += step) yTicks.push(v);
        const f = frame({ w: fit("#chart-pace", 1120), h: 340, x0: T0, x1: T1, y0: slow, y1: fast, yTicks, yFmt: pace, xTicks: monthTicks, label: "Pace of every run through the year" });
        let svg = f.svg;
        for (const s of timed) {
            svg += `<circle class="dot" cx="${f.sx(time(s))}" cy="${f.sy(s.pace)}" r="${2.5 + Math.sqrt(s.km) * 1.5}"><title>${fmtDate(s.date)}: ${n(s.km, 2)} km at ${pace(s.pace)}/km</title></circle>`;
        }
        const medians = months
            .map((m) => {
                const list = m.runs.filter((s) => s.pace).map((s) => s.pace).sort((a, b) => a - b);
                return list.length ? [Date.UTC(year, m.i, 15), list[Math.floor(list.length / 2)]] : null;
            })
            .filter(Boolean);
        svg += `<path class="path ink" d="${medians.map(([x, y], i) => `${i ? "L" : "M"}${f.sx(x)} ${f.sy(y)}`).join("")}"/>`;
        $("#chart-pace").innerHTML = `${svg}</svg>`;
    })();

    // The same pace at a lower heart rate, or a faster pace at the same one, is better fitness. Each half
    // of the year gets its own line (least squares), so that the two lines answer the question.
    (function heartChart() {
        const list = timed.filter((s) => s.hr && s.km >= 3);
        const fitLine = (runs) => {
            const mx = sum(runs, (s) => s.hr) / runs.length;
            const my = sum(runs, (s) => s.pace) / runs.length;
            const slope = sum(runs, (s) => (s.hr - mx) * (s.pace - my)) / sum(runs, (s) => (s.hr - mx) ** 2);
            return { mx, from: Math.min(...runs.map((s) => s.hr)), to: Math.max(...runs.map((s) => s.hr)), at: (hr) => my + slope * (hr - mx) };
        };
        const before = fitLine(list.filter((s) => at(s.date).getUTCMonth() < 6));
        const after = fitLine(list.filter((s) => at(s.date).getUTCMonth() >= 6));
        const slow = Math.ceil(Math.max(...list.map((s) => s.pace)) / 30) * 30;
        const fast = Math.floor(Math.min(...list.map((s) => s.pace)) / 30) * 30;
        const yTicks = [];
        for (let v = fast; v <= slow; v += 60) yTicks.push(v);
        const x0 = Math.floor(Math.min(...list.map((s) => s.hr)) / 5) * 5;
        const x1 = Math.ceil(Math.max(...list.map((s) => s.hr)) / 5) * 5;
        const xTicks = [];
        for (let v = Math.ceil(x0 / 10) * 10; v <= x1; v += 10) xTicks.push([v, `${v} bpm`]);
        const f = frame({ w: fit("#chart-heart", 1120), h: 380, r: 20, x0, x1, y0: slow, y1: fast, yTicks, yFmt: pace, xTicks, label: "Pace of every run of 3 km or more against its average heart rate" });
        let svg = f.svg;
        for (const s of list) {
            const color = at(s.date).getUTCMonth() < 6 ? "var(--brand)" : "var(--accent)";
            svg += `<circle class="dot" style="fill:${color}" cx="${f.sx(s.hr)}" cy="${f.sy(s.pace)}" r="${2.5 + Math.sqrt(s.km) * 1.5}"><title>${fmtDate(s.date)}: ${n(s.km, 2)} km at ${pace(s.pace)}/km and ${s.hr} bpm</title></circle>`;
        }
        for (const [l, color] of [[before, "--brand"], [after, "--accent-text"]]) {
            svg += `<path class="path" style="stroke:var(${color})" d="M${f.sx(l.from)} ${f.sy(l.at(l.from))}L${f.sx(l.to)} ${f.sy(l.at(l.to))}"/>`;
        }
        $("#chart-heart").innerHTML =
            `${svg}</svg><p class="legend"><span><i style="background:var(--brand)"></i>Until June, and its line</span><span><i style="background:var(--accent)"></i>Since July, and its line</span></p>`;

        const REFERENCE = 145;
        const gain = before.at(REFERENCE) - after.at(REFERENCE);
        const verdict =
            Math.abs(gain) < 10
                ? "That is almost the same: over these runs, my faster runs came with a higher heart rate."
                : gain > 0
                  ? "So I run faster at the same heart rate."
                  : "So I run slower at the same heart rate.";
        $("#heart-note").textContent =
            `At ${REFERENCE} bpm, the lines give ${pace(before.at(REFERENCE))}/km until June and ${pace(after.at(REFERENCE))}/km since July. ${verdict} Distance, hills and heat also change the heart rate, so this is a trend and not a test.`;
    })();

    let running = 0;
    const cumulative = S.map((s) => ({ x: time(s), y: (running += s.km) }));
    series("#chart-total", cumulative, { y0: 0, y1: totalKm * 1.08, yTicks: ticks(totalKm), yFmt: (v) => n(v), endFmt: (v) => `${n(v, 1)} km`, area: true, label: "Total distance since the first run" });

    let record = 0;
    const longestSoFar = S.filter((s) => s.km > record && (record = s.km)).map((s) => ({ x: time(s), y: s.km }));
    series("#chart-longest", longestSoFar, { y0: 0, y1: longest.km * 1.12, yTicks: ticks(longest.km), yFmt: (v) => n(v), endFmt: (v) => `${n(v, 2)} km`, step: true, label: "Longest run so far" });

    const vo2Low = Math.min(...vo2.map((s) => s.vo2)) - 1;
    const vo2High = topVo2.vo2 + 1;
    series(
        "#chart-vo2",
        vo2.map((s) => ({ x: time(s), y: s.vo2 })),
        { y0: vo2Low, y1: vo2High, yTicks: Array.from({ length: vo2High - vo2Low + 1 }, (_, i) => vo2Low + i), step: true, label: "VO2 max estimate of the watch" },
    );

    (function zones() {
        const f = frame({ w: fit("#chart-zones", 560), h: 280, x0: 0, x1: months.length, y0: 0, y1: 100, yTicks: [0, 25, 50, 75, 100], yFmt: (v) => `${v}%`, label: "Share of the time in each heart rate zone, per month" });
        const band = f.sx(1) - f.sx(0);
        let svg = f.svg;
        const totals = [0, 0, 0, 0, 0];
        months.forEach((m, i) => {
            const minutes = [0, 1, 2, 3, 4].map((z) => sum(m.runs, (s) => (s.zones ? s.zones[z] : 0)));
            const all = sum(minutes, (v) => v) || 1;
            let from = 0;
            minutes.forEach((value, z) => {
                totals[z] += value;
                const share = (value / all) * 100;
                svg += `<rect x="${f.sx(i) + 4}" y="${f.sy(from + share)}" width="${band - 8}" height="${f.sy(from) - f.sy(from + share)}" fill="var(--zone-${z + 1})"><title>${m.name}, zone ${z + 1}: ${dur(value)} (${Math.round(share)}%)</title></rect>`;
                from += share;
            });
            if (!sparse(f.w, i)) svg += `<text x="${f.sx(i) + band / 2}" y="${f.h - 6}" text-anchor="middle">${m.name.slice(0, 3)}</text>`;
        });
        $("#chart-zones").innerHTML = `${svg}</svg><p class="legend">${totals.map((value, z) => `<span><i style="background:var(--zone-${z + 1})"></i>Zone ${z + 1}: ${dur(value)}</span>`).join("")}</p>`;
    })();

    const bins = [
        [0, 3, "< 3"],
        [3, 5, "3–5"],
        [5, 8, "5–8"],
        [8, 12, "8–12"],
        [12, 16, "12–16"],
        [16, 21, "16–21"],
        [21, Infinity, "21+"],
    ];
    bars(
        "#chart-lengths",
        bins.map(([from, to, k]) => {
            const v = S.filter((s) => s.km >= from && s.km < to).length;
            return { k, v, tip: `${k} km: ${v} runs` };
        }),
        { w: 560, h: 280, values: true, thin: true, label: "Number of runs per length in kilometres" },
    );

    const effects = new Map();
    for (const s of S) if (s.effect) effects.set(s.effect, (effects.get(s.effect) ?? 0) + 1);
    rows(
        "#chart-effects",
        [...effects].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v),
        { label: "Number of runs per kind of training" },
    );

    bars(
        "#chart-weekdays",
        WEEKDAYS.map((k, d) => {
            const v = S.filter((s) => weekday(s.date) === d).length;
            return { k, v, tip: `${k}: ${v} runs` };
        }),
        { w: 560, h: 280, values: true, thin: true, label: "Number of runs per day of the week" },
    );

    const startHours = S.filter((s) => s.start).map((s) => Number(s.start.slice(0, 2)));
    const hours = [];
    for (let h = Math.min(...startHours); h <= Math.max(...startHours); h++) {
        const v = startHours.filter((x) => x === h).length;
        hours.push({ k: `${h}h`, v, tip: `Start between ${h}:00 and ${h}:59: ${v} runs` });
    }
    bars("#chart-hours", hours, { w: 560, h: 280, values: true, thin: true, label: "Number of runs per start hour" });

    // ---- Timeline -----------------------------------------------------------

    const marks = new Map();
    const mark = (s, title) => s && marks.set(s.id, { s, titles: [...(marks.get(s.id)?.titles ?? []), title] });
    mark(S.find((s) => s.km >= 1), "First run of the year");
    mark(S.find((s) => s.text), "First comment on Strava");
    for (const [distance, label] of [
        [5, "First 5 km"],
        [10, "First 10 km"],
        [15, "First 15 km"],
        [21.0975, "First half marathon distance"],
        [25, "First 25 km"],
    ]) {
        const reached = S.find((s) => s.km >= distance);
        mark(reached, label);
        if (reached) award(reached, label);
    }
    mark(longest, "Longest run of the year");
    mark(best(timed.filter((s) => s.km >= 5), (s) => s.pace, -1), "Fastest 5 km of the year");

    $("#timeline-list").innerHTML = [...marks.values()]
        .sort((a, b) => S.indexOf(a.s) - S.indexOf(b.s))
        .map(({ s, titles }) => {
            const quote = s.text ? `<blockquote lang="fr">${esc(s.text)}</blockquote>` : "";
            return `<li><time datetime="${s.date}">${fmtDate(s.date, true)}</time><h3>${trophies.has(s.id) ? TROPHY : ""}${titles.map((title, i) => (i ? title[0].toLowerCase() + title.slice(1) : title)).join(", ")}</h3><p>${line(s)}</p>${quote}</li>`;
        })
        .join("");

    // ---- Picture wall -------------------------------------------------------

    const pictures = [];
    $("#wall").innerHTML = months
        .map((m) => {
            const tiles = m.runs.flatMap((s) =>
                s.photos.map((p) => {
                    const index = pictures.push({ s, p }) - 1;
                    const won = trophies.get(s.id);
                    const badge = won ? `<i class="badge" title="${esc(won.join(", "))}">${TROPHY}</i>` : "";
                    const alt = p.k === "screen" ? `Screen of the watch application for the run of ${fmtDate(s.date, true)}` : `Picture of the run of ${fmtDate(s.date, true)}`;
                    return `<button type="button" class="tile" data-index="${index}" data-kind="${p.k}"><img src="photos/t/${p.f}" width="${p.w}" height="${p.h}" loading="lazy" alt="${alt}">${badge}<span>${fmtDate(s.date)} · ${n(s.km, 1)} km</span></button>`;
                }),
            );
            if (tiles.length === 0) return "";
            return `<div class="month"><h3>${m.name}<span>${m.runs.length} runs · ${n(m.km, 1)} km · ${tiles.length} pictures</span></h3><div class="tiles">${tiles.join("")}</div></div>`;
        })
        .join("");

    const tiles = [...document.querySelectorAll(".tile")];
    for (const button of document.querySelectorAll("[data-filter]")) {
        button.addEventListener("click", () => {
            const kind = button.dataset.filter;
            for (const other of document.querySelectorAll("[data-filter]")) other.setAttribute("aria-pressed", String(other === button));
            for (const tile of tiles) tile.hidden = kind !== "all" && tile.dataset.kind !== kind;
            for (const month of document.querySelectorAll(".month")) month.hidden = !month.querySelector(".tile:not([hidden])");
        });
    }

    const viewer = $("#viewer");
    let current = 0;
    function show(index) {
        current = index;
        const { s, p } = pictures[index];
        const image = $("#viewer-image");
        image.src = `photos/l/${p.f}`;
        image.alt = tiles[index].querySelector("img").alt;
        const detail = [dur(s.min), s.pace ? `${pace(s.pace)}/km` : null, s.hr ? `${s.hr} bpm` : null, s.place].filter(Boolean).join(" · ");
        $("#viewer-caption").innerHTML = `<b>${fmtDate(s.date, true)} · ${n(s.km, 2)} km</b>${detail}${trophies.has(s.id) ? `<span class="won">${TROPHY}${esc(trophies.get(s.id).join(", "))}</span>` : ""}${s.text ? `<q lang="fr">${esc(s.text)}</q>` : ""}`;
        if (!viewer.open) viewer.showModal();
    }
    function step(direction) {
        let index = current;
        do index = (index + direction + pictures.length) % pictures.length;
        while (tiles[index].hidden && index !== current);
        show(index);
    }
    $("#wall").addEventListener("click", (event) => {
        const tile = event.target.closest(".tile");
        if (tile) show(Number(tile.dataset.index));
    });
    viewer.addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (button?.dataset.step) step(Number(button.dataset.step));
        else if (button?.hasAttribute("data-close") || event.target === viewer || event.target.tagName === "FIGURE") viewer.close();
    });
    viewer.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") step(-1);
        if (event.key === "ArrowRight") step(1);
    });
    viewer.addEventListener("close", () => tiles[current].focus());

    // ---- Table of every run -------------------------------------------------

    const columns = [
        { label: "Date", value: (s) => S.indexOf(s), cell: (s) => `${trophies.has(s.id) ? `<span title="${esc(trophies.get(s.id).join(", "))}">${TROPHY}</span> ` : ""}${fmtDate(s.date)}${s.start ? ` <span class="small">${s.start}</span>` : ""}` },
        { label: "Place", text: true, value: (s) => s.place ?? "", cell: (s) => esc(s.place ?? "") },
        { label: "km", value: (s) => s.km, cell: (s) => n(s.km, 2) },
        { label: "Time", value: (s) => s.min, cell: (s) => dur(s.min) },
        { label: "Pace", value: (s) => s.pace ?? Infinity, cell: (s) => (s.pace ? pace(s.pace) : "") },
        { label: "Heart", value: (s) => s.hr ?? 0, cell: (s) => s.hr ?? "" },
        { label: "Climb", value: (s) => s.up ?? 0, cell: (s) => (s.up === null ? "" : `${s.up} m`) },
        { label: "Training", text: true, value: (s) => s.effect ?? "", cell: (s) => esc(s.effect ?? "") },
        {
            label: "Pictures",
            value: (s) => s.photos.length,
            cell: (s) => (s.photos.length ? `<button type="button" class="open" data-open="${pictures.findIndex((x) => x.s === s)}" aria-label="${s.photos.length} pictures of ${fmtDate(s.date, true)}">${s.photos.length}</button>` : ""),
        },
    ];
    const table = $("#run-table");
    let sort = { column: 0, direction: 1 };
    function renderTable() {
        table.tHead.innerHTML = `<tr>${columns
            .map((c, i) => {
                const state = sort.column === i ? ` aria-sort="${sort.direction > 0 ? "ascending" : "descending"}"` : "";
                return `<th scope="col"${c.text ? ' class="text"' : ""}${state}><button type="button" data-sort="${i}">${c.label}</button></th>`;
            })
            .join("")}</tr>`;
        const column = columns[sort.column];
        const sorted = [...S].sort((a, b) => {
            const [x, y] = [column.value(a), column.value(b)];
            return sort.direction * (typeof x === "string" ? x.localeCompare(y) : x - y);
        });
        table.tBodies[0].innerHTML = sorted.map((s) => `<tr>${columns.map((c) => `<td${c.text ? ' class="text"' : ""}>${c.cell(s)}</td>`).join("")}</tr>`).join("");
    }
    table.addEventListener("click", (event) => {
        const header = event.target.closest("[data-sort]");
        const open = event.target.closest("[data-open]");
        if (header) {
            const column = Number(header.dataset.sort);
            sort = { column, direction: sort.column === column ? -sort.direction : 1 };
            renderTable();
            table.querySelector(`[data-sort="${column}"]`).focus();
        }
        if (open) {
            document.querySelector('[data-filter="all"]').click();
            show(Number(open.dataset.open));
        }
    });
    renderTable();
})();
