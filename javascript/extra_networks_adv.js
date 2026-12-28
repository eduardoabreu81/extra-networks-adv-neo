/*
 * Extra Networks Advanced - a precise search and folder filter for the Forge Neo Extra Networks.
 *
 * Forge's own filter matches every space-separated word as a substring of
 * "relative path + hash + description", and a folder click just types the folder path
 * into the search box. This replaces both:
 *
 *   flux dev           every word must match (at the start of a word, "_-." count as spaces)
 *   "blue hair"        exact words, in this order
 *   -style             exclude
 *   anime | manga      either one
 *   *flux              match anywhere inside a word
 *   name: folder: tag: base: hash: desc:   search one field only (tag:"blue hair")
 *
 * Folders (tree or folder buttons): click = only this folder, Ctrl+click = add,
 * Alt+click = exclude. The folder selection is kept apart from the search text.
 */
(function () {
    "use strict";

    // ------------------------------------------------------------------ query engine

    const FIELDS = {
        name: "name",
        n: "name",
        folder: "folder",
        dir: "folder",
        path: "folder",
        tag: "tag",
        tags: "tag",
        trigger: "tag",
        base: "base",
        arch: "base",
        hash: "hash",
        desc: "desc",
        description: "desc",
    };

    function norm(s) {
        return String(s == null ? "" : s)
            .toLowerCase()
            .normalize("NFD")
            .replace(/[̀-ͯ]/g, "")
            .replace(/[\s_\-.,;:/\\|()[\]{}'"`!?+=~^]+/g, " ")
            .trim();
    }

    function normPath(s) {
        return String(s == null ? "" : s)
            .trim()
            .toLowerCase()
            .replace(/\\/g, "/")
            .replace(/\/+/g, "/")
            .replace(/^\/|\/$/g, "");
    }

    function tokenize(q) {
        const out = [];
        const n = q.length;
        let i = 0;
        while (i < n) {
            const c = q[i];
            if (/\s/.test(c)) {
                i++;
                continue;
            }
            if (c === "|") {
                out.push({ op: "or" });
                i++;
                continue;
            }
            let neg = false;
            if (c === "-" && i + 1 < n && !/[\s|]/.test(q[i + 1])) {
                neg = true;
                i++;
            }
            let field = null;
            const m = /^([a-z]+):/i.exec(q.slice(i));
            if (m && FIELDS[m[1].toLowerCase()]) {
                field = FIELDS[m[1].toLowerCase()];
                i += m[0].length;
            }
            let value;
            let quoted = false;
            if (q[i] === '"') {
                const end = q.indexOf('"', i + 1);
                value = end < 0 ? q.slice(i + 1) : q.slice(i + 1, end);
                i = end < 0 ? n : end + 1;
                quoted = true;
            } else {
                let j = i;
                while (j < n && !/\s/.test(q[j]) && q[j] !== "|") j++;
                value = q.slice(i, j);
                i = j;
            }
            out.push({ neg, field, value, quoted });
        }
        return out;
    }

    function makeTerm(tok) {
        let value = tok.value;
        let anywhere = false;
        if (!tok.quoted && value.startsWith("*")) {
            anywhere = true;
            value = value.replace(/^\*+/, "");
        }
        if (!tok.quoted) value = value.replace(/\*+$/, "");
        const text = tok.field === "folder" ? normPath(value) : tok.field === "hash" ? value.trim().toLowerCase() : norm(value);
        if (!text) return null;
        return { field: tok.field, text, exact: tok.quoted, anywhere };
    }

    /** Parses a query into clauses: [{neg, alts: [term]}]. All clauses must hold. */
    function parseQuery(q) {
        const clauses = [];
        let pendingOr = false;
        for (const tok of tokenize(String(q || ""))) {
            if (tok.op === "or") {
                pendingOr = true;
                continue;
            }
            const term = makeTerm(tok);
            if (!term) continue;
            const last = clauses[clauses.length - 1];
            if (pendingOr && last && !last.neg && !tok.neg) {
                last.alts.push(term);
            } else {
                clauses.push({ neg: tok.neg, alts: [term] });
            }
            pendingOr = false;
        }
        return clauses;
    }

    function textMatch(hay, term, anywhereMode) {
        if (!hay) return false;
        if (term.exact) return (" " + hay + " ").indexOf(" " + term.text + " ") !== -1;
        if (term.anywhere || anywhereMode) return hay.indexOf(term.text) !== -1;
        return (" " + hay).indexOf(" " + term.text) !== -1;
    }

    function termMatch(rec, term, opt) {
        const anywhere = !!(opt && opt.anywhere);
        switch (term.field) {
            case "name":
                return textMatch(rec.name, term, anywhere);
            case "folder": {
                // folder: matches folder names; a value with "/" must match whole path segments.
                if (term.text.indexOf("/") !== -1) {
                    if (term.exact) return rec.dir === term.text || rec.dir.endsWith("/" + term.text);
                    return ("/" + rec.dir).indexOf("/" + term.text) !== -1;
                }
                return textMatch(norm(rec.dir), { text: norm(term.text), exact: term.exact, anywhere: term.anywhere }, anywhere);
            }
            case "tag":
                return textMatch(rec.tags, term, anywhere);
            case "base":
                return rec.base ? textMatch(rec.base, term, anywhere) : term.text === "unknown";
            case "hash":
                return !!rec.hash && rec.hash.indexOf(term.text) === 0;
            case "desc":
                return textMatch(rec.desc, term, anywhere);
            default:
                return textMatch(rec.all, term, anywhere) || (!!(opt && opt.description) && textMatch(rec.desc, term, anywhere));
        }
    }

    function matchQuery(rec, clauses, opt) {
        for (const clause of clauses) {
            let hit = false;
            for (const term of clause.alts) {
                if (termMatch(rec, term, opt)) {
                    hit = true;
                    break;
                }
            }
            if (clause.neg ? hit : !hit) return false;
        }
        return true;
    }

    /**
     * Folder filter. `folder` is a normalized path relative to the parent of the model root
     * ("lora/flux/chars", as the tree gives it) or "*\/flux/chars" for the folder buttons,
     * which are relative to the root itself.
     */
    function folderMatch(recDir, folder, subfolders) {
        let dir = recDir;
        let f = folder;
        if (f.indexOf("*/") === 0) {
            f = f.slice(2);
            const cut = dir.indexOf("/");
            dir = cut === -1 ? "" : dir.slice(cut + 1);
        }
        if (dir === f) return true;
        return subfolders && dir.indexOf(f + "/") === 0;
    }

    function foldersMatch(recDir, folders, subfolders) {
        let hasInclude = false;
        let included = false;
        for (const f of folders) {
            const hit = folderMatch(recDir, f.path, subfolders);
            if (f.mode === "exclude") {
                if (hit) return false;
            } else {
                hasInclude = true;
                if (hit) included = true;
            }
        }
        return !hasInclude || included;
    }

    /** Builds the searchable record of one card from its DOM data and its index entry. */
    function makeRecord(data, entry) {
        const rel = normPath(data.rel || "");
        const cut = rel.lastIndexOf("/");
        const dir = cut === -1 ? "" : rel.slice(0, cut);
        const file = cut === -1 ? rel : rel.slice(cut + 1);
        const names = [data.name, file.replace(/\.[a-z0-9]+$/, "")].concat(entry && entry.n ? entry.n : []);
        const name = norm(names.join(" ¦ "));
        const tags = entry && entry.t ? entry.t.map(norm).join(" ¦ ") : "";
        const base = entry && entry.b ? entry.b : "";
        return {
            name,
            dir,
            tags,
            base: norm(base),
            baseLabel: base,
            hash: String(data.hash || "").trim().toLowerCase(),
            desc: norm(data.desc),
            all: [name, norm(dir), tags, norm(base)].join(" ¦ "),
        };
    }

    const api = { norm, normPath, tokenize, parseQuery, matchQuery, folderMatch, foldersMatch, makeRecord };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
    if (typeof document === "undefined") return;

    // ------------------------------------------------------------------ browser side

    const state = {}; // tabFull -> tab state
    const records = new WeakMap(); // card element -> {key, rec}
    let installed = false;
    let origTreeDir = null;
    let origSearchButton = null;
    let origSort = {};
    const origFilter = {};
    let active = false;

    function app() {
        return typeof gradioApp === "function" ? gradioApp() : document;
    }

    function opt(key, fallback) {
        return typeof opts !== "undefined" && opts && opts[key] !== undefined ? opts[key] : fallback;
    }

    function enabled() {
        return opt("ena_enabled", true) !== false;
    }

    function st(tabFull) {
        if (!state[tabFull]) {
            state[tabFull] = {
                folders: [],
                bases: new Set(),
                subfolders: true,
                index: null,
                indexVersion: 0,
                indexLoading: false,
                indexFetchedAt: 0,
                refetchedFor: 0,
                timer: null,
                lastBar: "",
                pane: null,
            };
        }
        return state[tabFull];
    }

    function splitTabFull(tabFull) {
        const cut = tabFull.indexOf("_");
        return { tabname: tabFull.slice(0, cut), extraTab: tabFull.slice(cut + 1) };
    }

    function loadIndex(tabFull) {
        const s = st(tabFull);
        if (s.indexLoading) return;
        s.indexLoading = true;
        const extraTab = splitTabFull(tabFull).extraTab;
        fetch("./extra-networks-adv/index?tab=" + encodeURIComponent(extraTab), { cache: "no-store" })
            .then(function (r) {
                if (!r.ok) throw new Error("HTTP " + r.status);
                return r.json();
            })
            .then(function (data) {
                s.index = data && data.items ? data.items : {};
                s.indexVersion++;
                s.indexFetchedAt = Date.now();
            })
            .catch(function (e) {
                console.warn("[Extra-Networks-Adv] index unavailable for " + tabFull + ":", e);
                s.index = s.index || {};
                s.indexFetchedAt = Date.now();
            })
            .finally(function () {
                s.indexLoading = false;
                applyFilter(tabFull, true);
            });
    }

    function cardRecord(card, s) {
        const key = card.dataset.sortPath || "";
        const cached = records.get(card);
        if (cached && cached.key === key && cached.v === s.indexVersion) return cached.rec;
        const terms = card.querySelectorAll(".search_terms");
        const descEl = card.querySelector(".description");
        const entry = s.index ? s.index[key] : null;
        let rel = terms[0] ? terms[0].textContent : "";
        if (!rel) rel = key.split(/[\\/]/).slice(-3).join("/");
        const rec = makeRecord(
            {
                name: card.dataset.name || "",
                rel,
                hash: terms[1] ? terms[1].textContent : "",
                desc: descEl ? descEl.textContent : "",
            },
            entry,
        );
        rec.inIndex = !!entry;
        rec.searchOnly = !!card.querySelector(".search_only");
        records.set(card, { key, v: s.indexVersion, rec });
        return rec;
    }

    function hasQueryText(clauses) {
        return clauses.some(function (c) {
            return !c.neg && c.alts.some(function (t) {
                return t.text.length >= 4;
            });
        });
    }

    function applyFilter(tabFull, force) {
        if (!active) return;
        const s = st(tabFull);
        const search = app().querySelector("#" + tabFull + "_extra_search");
        const cards = app().querySelectorAll("#" + tabFull + "_cards div.card");
        if (!search) return;
        s.pane = document.getElementById(tabFull + "_pane");

        if (!s.index && !s.indexLoading) loadIndex(tabFull);

        const clauses = parseQuery(search.value);
        const matchOpt = {
            anywhere: opt("ena_match_mode", "Word start") === "Anywhere",
            description: !!opt("ena_search_description", false),
        };
        const revealHidden = hasQueryText(clauses) || s.folders.some((f) => f.mode !== "exclude");
        const baseCounts = new Map();
        let visible = 0;
        let missing = 0;

        cards.forEach(function (card) {
            const rec = cardRecord(card, s);
            if (s.index && !rec.inIndex) missing++;
            let show = true;
            if (rec.searchOnly && !revealHidden) show = false;
            if (show && s.folders.length && !foldersMatch(rec.dir, s.folders, s.subfolders)) show = false;
            if (show && clauses.length && !matchQuery(rec, clauses, matchOpt)) show = false;
            // Base model chips count what the other filters leave, so they never offer a dead end.
            if (show) {
                const label = rec.baseLabel || "?";
                baseCounts.set(label, (baseCounts.get(label) || 0) + 1);
            }
            if (show && s.bases.size && !s.bases.has(rec.baseLabel || "?")) show = false;
            card.classList.toggle("hidden", !show);
            if (show) visible++;
        });

        // New files after a Refresh: fetch the index again, at most once a minute.
        if (missing && !s.indexLoading && Date.now() - s.indexFetchedAt > 3000 && Date.now() - s.refetchedFor > 60000) {
            s.refetchedFor = Date.now();
            s.index = null;
            loadIndex(tabFull);
        }

        markFolders(tabFull);
        renderBar(tabFull, visible, cards.length, baseCounts);

        const sort = origSort[tabFull] || (typeof extraNetworksApplySort !== "undefined" ? extraNetworksApplySort[tabFull] : null);
        if (sort) sort(force);
    }

    function scheduleFilter(tabFull) {
        const s = st(tabFull);
        clearTimeout(s.timer);
        s.timer = setTimeout(function () {
            applyFilter(tabFull, false);
        }, 70);
    }

    // ------------------------------------------------------------------ folders

    function toggleFolder(tabFull, path, mode, additive, label) {
        const s = st(tabFull);
        const existing = s.folders.find((f) => f.path === path);
        if (additive) {
            if (existing && existing.mode === mode) s.folders = s.folders.filter((f) => f !== existing);
            else if (existing) existing.mode = mode;
            else s.folders.push({ path, mode, label });
        } else if (s.folders.length === 1 && existing && existing.mode === mode) {
            s.folders = [];
        } else {
            s.folders = [{ path, mode, label }];
        }
    }

    function folderMode(s, path) {
        const f = s.folders.find((x) => x.path === path);
        return f ? f.mode : "";
    }

    function markFolders(tabFull) {
        const s = st(tabFull);
        app()
            .querySelectorAll("#" + tabFull + "_tree .tree-list-content-dir")
            .forEach(function (btn) {
                delete btn.dataset.selected;
                const mode = folderMode(s, normPath(btn.dataset.path));
                if (mode) btn.dataset.ena = mode;
                else delete btn.dataset.ena;
            });
        app()
            .querySelectorAll("#" + tabFull + "_dirs button")
            .forEach(function (btn) {
                const mode = btn.classList.contains("search-all")
                    ? s.folders.length
                        ? ""
                        : "include"
                    : folderMode(s, "*/" + normPath(btn.textContent));
                if (mode) btn.dataset.ena = mode;
                else delete btn.dataset.ena;
            });
    }

    function expand(ul, btn, open) {
        if (!ul) return;
        const isOpen = !ul.hasAttribute("hidden");
        if (open === isOpen) return;
        if (open) {
            ul.removeAttribute("hidden");
            btn.dataset.expanded = "";
        } else {
            ul.setAttribute("hidden", "");
            delete btn.dataset.expanded;
        }
    }

    function onTreeDirClick(event, btn, tabname, extraTab) {
        if (!enabled()) return origTreeDir.apply(this, arguments);
        const tabFull = tabname + "_" + extraTab;
        const ul = btn.nextElementSibling;
        if (event.target.closest(".tree-list-item-action--leading, .tree-list-item-action-chevron")) {
            expand(ul, btn, ul ? ul.hasAttribute("hidden") : false);
            return;
        }
        const path = normPath(btn.dataset.path);
        const additive = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
        toggleFolder(tabFull, path, event.altKey ? "exclude" : "include", additive, String(btn.dataset.path || "").split(/[\\/]/).pop());
        if (folderMode(st(tabFull), path) === "include") expand(ul, btn, true);
        applyFilter(tabFull, true);
    }

    function onDirButtonClick(tabname, extraTab, event) {
        if (!enabled()) return origSearchButton.apply(this, arguments);
        const tabFull = tabname + "_" + extraTab;
        const btn = event.target.closest("button") || event.target;
        if (btn.classList.contains("search-all")) {
            st(tabFull).folders = [];
        } else {
            const additive = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
            const text = btn.textContent.trim().replace(/[\\/]+$/, "");
            toggleFolder(tabFull, "*/" + normPath(text), event.altKey ? "exclude" : "include", additive, text.split(/[\\/]/).pop());
        }
        applyFilter(tabFull, true);
    }

    // ------------------------------------------------------------------ filter bar

    const HELP = [
        "flux dev — every word must match (start of a word; _ - . count as spaces)",
        '"blue hair" — exact words in this order',
        "-style — exclude",
        "anime | manga — either one",
        "*flux — anywhere inside a word",
        "name: folder: tag: base: hash: desc: — one field only, e.g. tag:\"blue hair\"",
        "",
        "Folders: click = only this one, Ctrl+click = add, Alt+click = exclude",
        "Base chips: click to filter, Ctrl+click to add more",
    ].join("\n");

    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }

    function renderBar(tabFull, visible, total, baseCounts) {
        if (!opt("ena_show_bar", true)) return;
        const pane = app().querySelector("#" + tabFull + "_pane");
        if (!pane) return;
        const s = st(tabFull);
        let bar = pane.querySelector(":scope > .ena-bar");
        if (!bar) {
            bar = document.createElement("div");
            bar.className = "ena-bar";
            bar.dataset.tab = tabFull;
            bar.addEventListener("click", onBarClick);
            pane.insertBefore(bar, pane.firstChild);
            s.lastBar = "";
            requestAnimationFrame(function () {
                markScrolled(tabFull);
            });
        }

        const parts = [];
        parts.push('<span class="ena-count" title="Shown / total">' + visible + " / " + total + "</span>");

        s.folders.forEach(function (f, i) {
            const label = f.label || f.path.replace(/^\*\//, "").split("/").pop() || f.path;
            parts.push(
                '<button class="ena-chip ena-folder' + (f.mode === "exclude" ? " ena-exclude" : "") + '" data-act="rm-folder" data-i="' + i + '" title="' + esc(f.path.replace(/^\*\//, "") + (f.mode === "exclude" ? " (excluded)" : "") + " — click to remove") + '">' + (f.mode === "exclude" ? "not " : "") + esc(label) + " ×</button>",
            );
        });
        if (s.folders.length) {
            parts.push('<label class="ena-sub" title="Include models in subfolders"><input type="checkbox" data-act="subfolders"' + (s.subfolders ? " checked" : "") + "> subfolders</label>");
        }

        const labels = new Set(baseCounts.keys());
        s.bases.forEach((b) => labels.add(b));
        const sorted = Array.from(labels).sort(function (a, b) {
            if (a === "?") return 1;
            if (b === "?") return -1;
            return (baseCounts.get(b) || 0) - (baseCounts.get(a) || 0) || a.localeCompare(b);
        });
        if (sorted.length > 1 || s.bases.size) {
            parts.push('<span class="ena-sep"></span>');
            sorted.forEach(function (b) {
                const on = s.bases.has(b);
                parts.push(
                    '<button class="ena-chip ena-base' + (on ? " ena-on" : "") + '" data-act="base" data-base="' + esc(b) + '" title="' + (b === "?" ? "Base model unknown" : esc(b)) + '">' + esc(b) + ' <span class="ena-n">' + (baseCounts.get(b) || 0) + "</span></button>",
                );
            });
        }

        const search = app().querySelector("#" + tabFull + "_extra_search");
        const active = s.folders.length || s.bases.size || (search && search.value.trim());
        parts.push('<span class="ena-grow"></span>');
        if (s.indexLoading) parts.push('<span class="ena-loading" title="Reading model names, tags and base models">indexing…</span>');
        // Always there, shown by the ena-scrolled class of the bar: scrolling never rebuilds the bar.
        parts.push('<button class="ena-chip ena-top" data-act="top" title="Back to the top of the list">↑ top</button>');
        if (active) parts.push('<button class="ena-chip ena-clear" data-act="clear" title="Clear search, folders and base models">clear</button>');
        parts.push('<span class="ena-help" title="' + esc(HELP) + '">?</span>');

        const html = parts.join("");
        if (html !== s.lastBar) {
            bar.innerHTML = html;
            s.lastBar = html;
        }
    }

    /** The "top" button is only shown while the list is scrolled down. */
    function markScrolled(tabFull) {
        const el = document.getElementById(tabFull + "_cards");
        const bar = app().querySelector("#" + tabFull + "_pane > .ena-bar");
        if (el && bar) bar.classList.toggle("ena-scrolled", el.scrollTop > 0);
    }

    function onCardsScroll(event) {
        const id = event.target && event.target.id;
        if (active && id && /_cards$/.test(id)) markScrolled(id.replace(/_cards$/, ""));
    }

    function onBarClick(event) {
        const bar = event.currentTarget;
        const tabFull = bar.dataset.tab;
        const s = st(tabFull);
        const el = event.target.closest("[data-act]");
        if (!el) return;
        const act = el.dataset.act;
        if (act === "top") {
            const cards = document.getElementById(tabFull + "_cards");
            if (cards) cards.scrollTop = 0;
            return;
        }
        if (act === "rm-folder") {
            s.folders.splice(parseInt(el.dataset.i, 10), 1);
        } else if (act === "subfolders") {
            s.subfolders = el.checked;
        } else if (act === "base") {
            const b = el.dataset.base;
            const additive = event.ctrlKey || event.metaKey || event.shiftKey;
            if (additive) {
                if (s.bases.has(b)) s.bases.delete(b);
                else s.bases.add(b);
            } else if (s.bases.size === 1 && s.bases.has(b)) {
                s.bases.clear();
            } else {
                s.bases = new Set([b]);
            }
        } else if (act === "clear") {
            s.folders = [];
            s.bases.clear();
            const search = app().querySelector("#" + tabFull + "_extra_search");
            if (search) search.value = "";
        } else {
            return;
        }
        applyFilter(tabFull, true);
    }

    // ------------------------------------------------------------------ cards only while their tab is open
    //
    // Forge fills every Extra Networks tab of txt2img and of img2img when the page loads, so a big
    // LoRA folder sits in the page twice, open or not, and every click and UI update pays for it.
    // The cards of a closed tab wait in a DocumentFragment: the same nodes, so previews, classes and
    // listeners stay as they were, and they go back the moment the tab is shown again. Only panes
    // that hold nothing but cards are touched; custom pages (their own UI elsewhere) are left alone.
    //
    // An emptied pane goes back to the top, so its scroll position is kept here and put back with the cards.

    const lazy = {}; // tabFull -> {el, stored, keepUntil, top, restore}
    let lazyOn = false;

    function lazyEnabled() {
        return opt("ena_lazy_cards", true) !== false;
    }

    function cardsEl(tabFull) {
        return document.getElementById(tabFull + "_cards");
    }

    function onlyCards(el) {
        const kids = el.children;
        if (!kids.length) return false;
        for (let i = 0; i < kids.length; i++) {
            if (!kids[i].matches("div.card")) return false;
        }
        return true;
    }

    function paneShown(el) {
        // A closed tab (Extra Networks or txt2img/img2img) is display:none, which leaves no offsetParent.
        return !!el && el.isConnected && el.offsetParent !== null;
    }

    function stash(tabFull) {
        const s = lazy[tabFull];
        if (!s || s.stored || !s.el.isConnected || Date.now() < s.keepUntil) return;
        const frag = document.createDocumentFragment();
        while (s.el.firstChild) frag.appendChild(s.el.firstChild);
        s.stored = frag;
    }

    function unstash(tabFull, refilter) {
        const s = lazy[tabFull];
        if (!s) return;
        s.keepUntil = Date.now() + 600;
        if (!s.stored) return;
        const frag = s.stored;
        s.stored = null;
        // A Refresh replaces the whole pane: these cards are old, the new ones are already in place.
        if (cardsEl(tabFull) !== s.el) return;
        s.el.appendChild(frag);
        s.restore = true;
        const filter = refilter && typeof extraNetworksApplyFilter !== "undefined" ? extraNetworksApplyFilter[tabFull] : null;
        if (filter) filter(true);
        restoreScroll(s);
    }

    /** Remembers where the pane is, except while it is closed or empty: it reads 0 then. */
    function trackScroll(s) {
        s.top = s.el.scrollTop;
        s.el.addEventListener(
            "scroll",
            function () {
                if (!s.stored && !s.restore && paneShown(s.el)) s.top = s.el.scrollTop;
            },
            { passive: true },
        );
    }

    /** A pane that is still closed cannot be scrolled: syncPanes tries again once it is shown. */
    function restoreScroll(s) {
        if (!s.restore || !paneShown(s.el)) return;
        s.el.scrollTop = s.top;
        s.restore = false;
    }

    /** Takes over the card panes filled since the last look: page load, Refresh, a tab mounted late on Gradio 6. */
    function adoptPanes() {
        if (!lazyOn || typeof extraNetworksApplyFilter === "undefined") return;
        Object.keys(extraNetworksApplyFilter).forEach(function (tabFull) {
            const el = cardsEl(tabFull);
            if (!el || (lazy[tabFull] && lazy[tabFull].el === el) || !onlyCards(el)) return;
            lazy[tabFull] = { el: el, stored: null, keepUntil: 0, top: 0, restore: false };
            trackScroll(lazy[tabFull]);
            if (!paneShown(el)) stash(tabFull);
        });
    }

    function syncPanes() {
        if (!lazyOn) return;
        adoptPanes();
        Object.keys(lazy).forEach(function (tabFull) {
            const s = lazy[tabFull];
            if (!s.el.isConnected) {
                delete lazy[tabFull];
                return;
            }
            const shown = paneShown(s.el);
            if (shown && s.stored) unstash(tabFull, true);
            else if (shown) restoreScroll(s);
            else if (!shown && !s.stored) stash(tabFull);
        });
    }

    function scheduleSync() {
        setTimeout(syncPanes, 50);
        setTimeout(syncPanes, 300);
    }

    function setLazy(on) {
        lazyOn = on;
        if (on) {
            syncPanes();
            return;
        }
        Object.keys(lazy).forEach(function (tabFull) {
            unstash(tabFull, true);
            delete lazy[tabFull];
        });
    }

    function wrapGlobal(name, before) {
        const orig = window[name];
        if (typeof orig !== "function" || orig.__ena) return;
        const wrapped = function () {
            if (lazyOn) before.apply(this, arguments);
            return orig.apply(this, arguments);
        };
        wrapped.__ena = true;
        window[name] = wrapped;
    }

    function installLazy() {
        // Called from Python when an Extra Networks tab is selected; Forge filters it right after.
        wrapGlobal("extraNetworksTabSelected", function (tabname, id, showPrompt, showNegativePrompt, tabnameFull) {
            adoptPanes();
            Object.keys(lazy).forEach(function (tabFull) {
                if (tabFull === tabnameFull) unstash(tabFull, false);
                else if (tabFull.indexOf(tabname + "_") === 0) stash(tabFull);
            });
            scheduleSync();
        });
        // Called when Generation (or any tab that is not an Extra Networks one) is selected.
        wrapGlobal("extraNetworksUnrelatedTabSelected", function (tabname) {
            Object.keys(lazy).forEach(function (tabFull) {
                if (tabFull.indexOf(tabname + "_") === 0) stash(tabFull);
            });
            scheduleSync();
        });
        // Edit metadata -> Save refreshes one card in place: it must be in the page.
        wrapGlobal("extraNetworksRefreshSingleCard", function (page, tabname) {
            unstash(tabname + "_" + String(page).replace(" ", "_"), false);
            setTimeout(syncPanes, 2000);
        });

        // txt2img <-> img2img (and every other tab) shows or hides whole sets of panes.
        if (typeof onUiTabChange === "function") onUiTabChange(scheduleSync);
        document.addEventListener(
            "click",
            function (event) {
                if (lazyOn && event.target.closest && event.target.closest('[role="tab"], .tab-nav > button')) scheduleSync();
            },
            true,
        );
        if (typeof onAfterUiUpdate === "function") onAfterUiUpdate(adoptPanes);
        if (typeof onOptionsChanged === "function") {
            onOptionsChanged(function () {
                if (lazyEnabled() !== lazyOn) setLazy(lazyEnabled());
            });
        }
        setLazy(lazyEnabled());
    }

    // ------------------------------------------------------------------ install

    function onSearchInput(event) {
        if (!enabled()) return;
        const target = event.composedPath ? event.composedPath()[0] : event.target;
        if (!target || !target.id || !/_extra_search$/.test(target.id)) return;
        // Keep Forge's own substring filter from running on top of ours.
        event.stopImmediatePropagation();
        scheduleFilter(target.id.replace(/_extra_search$/, ""));
    }

    function forEachTab(fn) {
        Object.keys(origFilter).forEach(fn);
    }

    /** Turns the advanced filter on or off without a reload; Forge's own filter takes over when off. */
    function setActive(on) {
        active = on;
        document.body.classList.toggle("ena-active", on);
        if (on) {
            forEachTab(function (tabFull) {
                applyFilter(tabFull, true);
            });
            return;
        }
        document.querySelectorAll(".ena-bar").forEach(function (bar) {
            bar.remove();
        });
        document.querySelectorAll("[data-ena]").forEach(function (el) {
            delete el.dataset.ena;
        });
        // Forge's filter applies one tab's search to the cards of every tab of txt2img/img2img,
        // so the tab on screen has to run last.
        const shown = function (tabFull) {
            const btn = document.getElementById(tabFull + "-button");
            return btn && btn.getAttribute("aria-selected") === "true" ? 1 : 0;
        };
        Object.keys(origFilter)
            .sort(function (a, b) {
                return shown(a) - shown(b);
            })
            .forEach(function (tabFull) {
                st(tabFull).lastBar = "";
                origFilter[tabFull](true);
            });
    }

    function wrapTabs() {
        Object.keys(extraNetworksApplyFilter).forEach(function (tabFull) {
            if (origFilter[tabFull]) return;
            origFilter[tabFull] = extraNetworksApplyFilter[tabFull];
            if (typeof extraNetworksApplySort !== "undefined") origSort[tabFull] = extraNetworksApplySort[tabFull];
            extraNetworksApplyFilter[tabFull] = function (force) {
                if (enabled()) applyFilter(tabFull, force);
                else origFilter[tabFull](force);
            };
            if (active) applyFilter(tabFull, true);
        });
    }

    /** Forge sends the cards after the page loads: a tab opened before that gets a new pane, not filtered yet. */
    function filterNewPanes() {
        if (!active) return;
        forEachTab(function (tabFull) {
            const pane = document.getElementById(tabFull + "_pane");
            if (pane && pane !== st(tabFull).pane && pane.offsetParent !== null) applyFilter(tabFull, true);
        });
    }

    function install() {
        if (installed) return true;
        if (typeof extraNetworksApplyFilter === "undefined" || !Object.keys(extraNetworksApplyFilter).length) return false;
        installed = true;

        document.addEventListener("input", onSearchInput, true);
        // Scroll events do not bubble: caught on the way down, so a pane replaced by Refresh needs no new listener.
        document.addEventListener("scroll", onCardsScroll, { capture: true, passive: true });

        if (typeof window.extraNetworksTreeProcessDirectoryClick === "function") {
            origTreeDir = window.extraNetworksTreeProcessDirectoryClick;
            window.extraNetworksTreeProcessDirectoryClick = onTreeDirClick;
        }
        if (typeof window.extraNetworksSearchButton === "function") {
            origSearchButton = window.extraNetworksSearchButton;
            window.extraNetworksSearchButton = onDirButtonClick;
        }

        wrapTabs();
        // Gradio 6 mounts img2img (and its Extra Networks tabs) only when it is first opened:
        // the filters registered after this point are wrapped on the next UI update
        if (typeof onAfterUiUpdate === "function") {
            onAfterUiUpdate(wrapTabs);
            onAfterUiUpdate(filterNewPanes);
        }

        // The on/off setting applies live: Settings -> Apply, or a Quicksettings checkbox.
        if (typeof onOptionsChanged === "function") {
            onOptionsChanged(function () {
                if (enabled() !== active) setActive(enabled());
            });
        }

        setActive(enabled());
        installLazy();
        return true;
    }

    function tryInstall(attempt) {
        if (install() || attempt > 120) return;
        setTimeout(function () {
            tryInstall(attempt + 1);
        }, 500);
    }

    if (typeof uiAfterScriptsCallbacks !== "undefined") {
        uiAfterScriptsCallbacks.push(function () {
            tryInstall(0);
        });
    }
    if (typeof onUiLoaded === "function") {
        onUiLoaded(function () {
            tryInstall(0);
        });
    }
    // Gradio 6 may only set up the Extra Networks tabs when one is first opened, long after tryInstall has stopped
    if (typeof onAfterUiUpdate === "function") onAfterUiUpdate(install);

    window.extraNetworksAdv = { api, state, applyFilter, install, lazy, syncPanes };
})();
