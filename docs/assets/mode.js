// The dark or light mode, as on developassion.be: `?mode=` wins for this view,
// then the stored choice, then the mode of the system. It loads in the head,
// before the styles, so the page never shows the wrong mode first.
(() => {
    "use strict";

    const KEY = "running-mode";
    const root = document.documentElement;
    const asked = new URLSearchParams(location.search).get("mode");
    const system = matchMedia("(prefers-color-scheme: light)");
    const valid = (mode) => mode === "dark" || mode === "light";
    let stored = null;
    try {
        stored = localStorage.getItem(KEY);
    } catch {
        // Storage can be off: the choice then lasts for this page only.
    }

    let button = null;
    function show(mode) {
        root.dataset.theme = mode;
        for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.media = meta.dataset.mode === mode ? "all" : "not all";
        if (!button) return;
        const label = mode === "dark" ? "Switch to the light mode" : "Switch to the dark mode";
        button.setAttribute("aria-label", label);
        button.title = label;
    }

    show([asked, stored].find(valid) ?? (system.matches ? "light" : "dark"));
    system.addEventListener("change", () => {
        if (!valid(asked) && !valid(stored)) show(system.matches ? "light" : "dark");
    });
    document.addEventListener("DOMContentLoaded", () => {
        button = document.querySelector("#mode-switch");
        button.hidden = false;
        show(root.dataset.theme);
        button.addEventListener("click", () => {
            stored = root.dataset.theme === "dark" ? "light" : "dark";
            show(stored);
            try {
                localStorage.setItem(KEY, stored);
            } catch {
                // See above.
            }
        });
    });
})();
