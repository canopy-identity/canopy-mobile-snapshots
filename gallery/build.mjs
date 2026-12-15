#!/usr/bin/env node
// Builds gallery/index.html: every state of every set, side by side.
//
//   node gallery/build.mjs          writes gallery/index.html
//   node gallery/build.mjs --check  exits 1 when gallery/index.html is not what it would write
//
// Plain Node, no dependencies, no network. The output is deterministic: the
// same images on disk always give the same bytes.

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, openSync, readSync, closeSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const GALLERY_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(GALLERY_DIR);
const OUT = join(GALLERY_DIR, "index.html");

const SETS = [
  { id: "ios", label: "iOS" },
  { id: "android", label: "Android" },
  { id: "flutter-ios", label: "Flutter on iPhone" },
  { id: "flutter-android", label: "Flutter on Android" },
];

const VARIANTS = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "largest-text", label: "Largest text" },
  { id: "rtl", label: "Right-to-left" },
  { id: "brand", label: "Brand" },
];

// Sign-in flow first, then the account form, then load. A group not named
// here sorts alphabetically after the account groups, before load.
const GROUP_ORDER = [
  "sign-in",
  "sign-up",
  "verify",
  "second-factor",
  "set-up",
  "profile",
  "reset",
  "invitation",
  "signed-in",
  "account-security",
  "account-profile",
  "account-email",
  "account-email-code",
  "account-password",
  "account-add-method",
  "account-add-key",
  "account-add-totp",
  "account-codes",
  "account-step-up",
  "account-first-proof",
  "account-linked",
  "account-confirm",
  "account-ended",
];
const LAST_GROUP = "load";

function byCodePoint(a, b) {
  if (a < b) {
    return -1;
  }

  return a > b ? 1 : 0;
}

function groupRank(group) {
  const index = GROUP_ORDER.indexOf(group);

  if (index >= 0) {
    return [0, index, ""];
  }

  if (group === LAST_GROUP) {
    return [2, 0, ""];
  }

  return [1, 0, group];
}

function compareGroups(a, b) {
  const ra = groupRank(a);
  const rb = groupRank(b);

  if (ra[0] !== rb[0]) {
    return ra[0] - rb[0];
  }

  if (ra[1] !== rb[1]) {
    return ra[1] - rb[1];
  }

  return byCodePoint(ra[2], rb[2]);
}

function isDirectory(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

// Width and height from a PNG's IHDR chunk, read without decoding the image.
function pngSize(path) {
  const fd = openSync(path, "r");
  const header = Buffer.alloc(24);

  try {
    readSync(fd, header, 0, 24, 0);
  } finally {
    closeSync(fd);
  }

  if (header.toString("latin1", 12, 16) !== "IHDR") {
    throw new Error(`Not a PNG: ${path}`);
  }

  return [header.readUInt32BE(16), header.readUInt32BE(20)];
}

function scan() {
  // states: id -> { group, name, dims: [setIndex][variantIndex] = [w, h] | 0 }
  const states = new Map();
  const renderedWith = [];

  SETS.forEach((set, setIndex) => {
    const setDir = join(ROOT, set.id);
    const infoPath = join(setDir, "rendered-with.txt");
    renderedWith.push(existsSync(infoPath) ? readFileSync(infoPath, "utf8").trim() : "");

    VARIANTS.forEach((variant, variantIndex) => {
      const variantDir = join(setDir, variant.id);

      if (!isDirectory(variantDir)) {
        return;
      }

      for (const group of readdirSync(variantDir).sort(byCodePoint)) {
        const groupDir = join(variantDir, group);

        if (!isDirectory(groupDir)) {
          continue;
        }

        for (const file of readdirSync(groupDir).sort(byCodePoint)) {
          if (!file.endsWith(".png")) {
            continue;
          }

          const name = file.slice(0, -4);
          const id = `${group}/${name}`;

          if (!states.has(id)) {
            states.set(id, {
              group,
              name,
              dims: SETS.map(() => VARIANTS.map(() => 0)),
            });
          }

          states.get(id).dims[setIndex][variantIndex] = pngSize(join(groupDir, file));
        }
      }
    });
  });

  const groupNames = [...new Set([...states.values()].map((state) => state.group))].sort(compareGroups);
  const groups = groupNames.map((group) => ({
    name: group,
    states: [...states.values()]
      .filter((state) => state.group === group)
      .sort((a, b) => byCodePoint(a.name, b.name))
      .map((state) => [state.name, state.dims]),
  }));

  return { renderedWith, groups };
}

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function render(manifest) {
  const data = {
    sets: SETS.map((set, index) => ({ ...set, renderedWith: manifest.renderedWith[index] })),
    variants: VARIANTS,
    groups: manifest.groups,
  };
  const json = JSON.stringify(data).replace(/</g, "\\u003c");

  return TEMPLATE.replace("/*__DATA__*/null", () => json)
    .replace("<!--__COLUMNS__-->", () =>
      SETS.map((set) => `<div class="col-head" role="columnheader">${escapeHtml(set.label)}</div>`).join(""),
    );
}

const TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Mobile Snapshots Gallery</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root {
  --chrome: #f4f4f5;
  --chrome-2: #e7e7e9;
  --line: #d4d4d8;
  --text: #1f1f23;
  --muted: #6b6b73;
  --accent: #3f3f46;
  --select: #dcdce0;
  --canvas: #74767a;
  --frame: rgba(0, 0, 0, 0.45);
  --sidebar: 248px;
  --topbar: 48px;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--text);
}
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; background: var(--chrome); }
button { font: inherit; color: inherit; }
.app {
  display: grid;
  grid-template-columns: var(--sidebar) minmax(0, 1fr);
  grid-template-rows: var(--topbar) minmax(0, 1fr);
  height: 100vh;
}

/* Sidebar */
.side {
  grid-row: 1 / 3;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--line);
  background: var(--chrome);
}
.side__head { padding: 10px 10px 8px; border-bottom: 1px solid var(--line); }
.side__title { font-size: 13px; font-weight: 600; margin: 0; }
.side__search {
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  font: inherit;
  font-size: 12px;
  color: var(--text);
}
.side__search:focus { outline: 2px solid #a1a1aa; outline-offset: -1px; }
.side__summary { margin-top: 6px; font-size: 11px; color: var(--muted); }
.side__list { flex: 1; overflow-y: auto; padding: 4px 0 12px; }
.side__empty { padding: 12px; color: var(--muted); font-size: 12px; }
.group__head {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 5px 10px 3px;
  border: 0;
  background: none;
  cursor: pointer;
  text-align: left;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  letter-spacing: 0.02em;
}
.group__head:hover { color: var(--text); }
.group__caret { width: 12px; flex: none; transition: transform 0.1s; }
.group--collapsed .group__caret { transform: rotate(-90deg); }
.group--collapsed .group__items { display: none; }
.group__name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.group__count { font-weight: 400; font-variant-numeric: tabular-nums; }
.group__items { list-style: none; margin: 0; padding: 0; }
.item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px 2px 22px;
  cursor: pointer;
  font-family: var(--mono);
  font-size: 11.5px;
  line-height: 18px;
  white-space: nowrap;
}
.item:hover { background: var(--chrome-2); }
.item--selected, .item--selected:hover { background: var(--select); font-weight: 600; }
.item__name { overflow: hidden; text-overflow: ellipsis; flex: 1; }
.item__missing {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #a1a1aa;
  border: 1px solid #71717a;
}
[hidden] { display: none !important; }

/* Top bar */
.top {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line);
  background: var(--chrome);
  min-width: 0;
  position: relative;
}
.top__id {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--mono);
  font-size: 13px;
  font-weight: 600;
}
.top__pos { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.seg { display: inline-flex; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; flex: none; }
.seg button {
  border: 0;
  border-left: 1px solid var(--line);
  background: #fff;
  padding: 4px 9px;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.seg button:first-child { border-left: 0; }
.seg button:hover { background: var(--chrome-2); }
.seg button[aria-pressed="true"] { background: var(--accent); color: #fff; }
.btn {
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  padding: 4px 9px;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
  flex: none;
}
.btn:hover { background: var(--chrome-2); }
.btn:disabled { opacity: 0.45; cursor: default; background: #fff; }
.nav { display: inline-flex; gap: 4px; flex: none; }
.info {
  position: absolute;
  top: calc(var(--topbar) - 4px);
  right: 12px;
  z-index: 10;
  width: 520px;
  max-width: calc(100vw - var(--sidebar) - 24px);
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
}
.info__title { font-weight: 600; margin: 0 0 8px; }
.info__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.info__set { font-weight: 600; font-size: 12px; }
.info__path { font-family: var(--mono); font-size: 10.5px; color: var(--muted); }
.info__text {
  margin: 4px 0 0;
  font-family: var(--mono);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
  color: #3f3f46;
}
.info__keys { margin: 10px 0 0; color: var(--muted); font-size: 11px; }

/* Main area */
.main { overflow: auto; background: var(--canvas); min-width: 0; min-height: 0; }
.grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  column-gap: 16px;
  padding: 0 16px 24px;
  min-width: 100%;
}
.grid--fixed { width: max-content; }
.size-50 .grid { grid-template-columns: repeat(4, 375px); }
.size-100 .grid { grid-template-columns: repeat(4, 750px); }
.col-head {
  position: sticky;
  top: 0;
  z-index: 2;
  margin: 0 -8px;
  padding: 8px;
  background: var(--canvas);
  color: #fff;
  font-weight: 600;
  font-size: 12.5px;
  letter-spacing: 0.01em;
  border-bottom: 1px solid rgba(255, 255, 255, 0.18);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cell { padding-top: 12px; min-width: 0; }
.shot { display: block; line-height: 0; border: 1px solid var(--frame); background: rgba(255, 255, 255, 0.06); }
.shot img { display: block; width: 100%; height: auto; }
.shot:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.dims {
  margin-top: 6px;
  color: #f1f1f3;
  font-family: var(--mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}
.missing {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 750 / 1334;
  border: 1px dashed rgba(255, 255, 255, 0.5);
  color: #f1f1f3;
  font-size: 13px;
  background: rgba(255, 255, 255, 0.05);
}
</style>
</head>
<body>
<div class="app">
  <aside class="side">
    <div class="side__head">
      <h1 class="side__title">Mobile Snapshots Gallery</h1>
      <input id="search" class="side__search" type="search" placeholder="Filter states  ( / )" aria-label="Filter states by id" autocomplete="off" spellcheck="false">
      <div id="summary" class="side__summary"></div>
    </div>
    <nav id="list" class="side__list" aria-label="States"></nav>
  </aside>
  <header class="top">
    <div id="state-id" class="top__id"></div>
    <span id="pos" class="top__pos"></span>
    <div id="variants" class="seg" role="group" aria-label="Variant"></div>
    <div class="nav">
      <button id="prev" class="btn" type="button" title="Previous state (left arrow)">Previous</button>
      <button id="next" class="btn" type="button" title="Next state (right arrow)">Next</button>
    </div>
    <div id="sizes" class="seg" role="group" aria-label="Size"></div>
    <button id="info-btn" class="btn" type="button" aria-expanded="false" aria-controls="info">Rendered With</button>
    <div id="info" class="info" hidden></div>
  </header>
  <main id="main" class="main">
    <div class="grid" role="table" aria-label="Screenshots">
      <!--__COLUMNS__-->
      <div class="cell" id="cell-0"></div><div class="cell" id="cell-1"></div><div class="cell" id="cell-2"></div><div class="cell" id="cell-3"></div>
    </div>
  </main>
</div>
<script>
(function () {
  "use strict";

  var DATA = /*__DATA__*/null;
  var SIZES = [
    { id: "fit", label: "Fit" },
    { id: "50", label: "50%" },
    { id: "100", label: "100%" }
  ];

  // Flatten the manifest into one ordered list of states.
  var states = [];
  var byId = {};

  DATA.groups.forEach(function (group) {
    group.states.forEach(function (entry) {
      var dims = entry[1];
      var missingSets = [];

      DATA.sets.forEach(function (set, si) {
        var all = dims[si].every(function (d) { return d !== 0; });

        if (!all) {
          missingSets.push(set.label);
        }
      });

      var state = {
        id: group.name + "/" + entry[0],
        group: group.name,
        name: entry[0],
        dims: dims,
        missingSets: missingSets,
        index: states.length
      };

      states.push(state);
      byId[state.id] = state;
    });
  });

  var view = { state: states[0].id, variant: DATA.variants[0].id, size: "fit", q: "" };
  var collapsed = {};
  var filtered = states.slice();

  var el = {
    list: document.getElementById("list"),
    search: document.getElementById("search"),
    summary: document.getElementById("summary"),
    stateId: document.getElementById("state-id"),
    pos: document.getElementById("pos"),
    variants: document.getElementById("variants"),
    sizes: document.getElementById("sizes"),
    prev: document.getElementById("prev"),
    next: document.getElementById("next"),
    main: document.getElementById("main"),
    infoBtn: document.getElementById("info-btn"),
    info: document.getElementById("info"),
    cells: [0, 1, 2, 3].map(function (i) { return document.getElementById("cell-" + i); })
  };

  function make(tag, cls, text) {
    var node = document.createElement(tag);

    if (cls) {
      node.className = cls;
    }

    if (text !== undefined) {
      node.textContent = text;
    }

    return node;
  }

  function imagePath(set, variant, state) {
    return "../" + [set, variant, state.group, state.name + ".png"].map(encodeURIComponent).join("/");
  }

  // Sidebar, built once; filtering only toggles visibility.
  var groupNodes = [];
  var itemNodes = {};

  DATA.groups.forEach(function (group) {
    var wrap = make("section", "group");
    var head = make("button", "group__head");
    var caret = make("span", "group__caret", "\\u25BE");
    var name = make("span", "group__name", group.name);
    var count = make("span", "group__count");
    var items = make("ul", "group__items");

    head.type = "button";
    head.setAttribute("aria-expanded", "true");
    head.appendChild(caret);
    head.appendChild(name);
    head.appendChild(count);
    head.addEventListener("click", function () {
      collapsed[group.name] = !collapsed[group.name];
      paintGroups();
    });

    group.states.forEach(function (entry) {
      var state = byId[group.name + "/" + entry[0]];
      var li = make("li", "item");
      li.appendChild(make("span", "item__name", state.name));
      li.title = state.id;

      if (state.missingSets.length) {
        var dot = make("span", "item__missing");
        dot.title = "Not on: " + state.missingSets.join(", ");
        li.title = state.id + "\\nNot on: " + state.missingSets.join(", ");
        dot.setAttribute("aria-label", dot.title);
        li.appendChild(dot);
      }

      li.addEventListener("click", function () {
        select(state.id);
      });
      items.appendChild(li);
      itemNodes[state.id] = li;
    });

    wrap.appendChild(head);
    wrap.appendChild(items);
    el.list.appendChild(wrap);
    groupNodes.push({ name: group.name, wrap: wrap, head: head, count: count, total: group.states.length });
  });

  var empty = make("div", "side__empty", "No state matches.");
  empty.hidden = true;
  el.list.appendChild(empty);

  DATA.variants.forEach(function (variant, i) {
    var b = make("button", "", variant.label);
    b.type = "button";
    b.dataset.id = variant.id;
    b.title = variant.label + " (" + (i + 1) + ")";
    b.addEventListener("click", function () {
      setView({ variant: variant.id });
    });
    el.variants.appendChild(b);
  });

  SIZES.forEach(function (size) {
    var b = make("button", "", size.label);
    b.type = "button";
    b.dataset.id = size.id;
    b.addEventListener("click", function () {
      setView({ size: size.id });
    });
    el.sizes.appendChild(b);
  });

  // Rendered-with popover.
  (function () {
    el.info.appendChild(make("p", "info__title", "What Drew Each Set"));
    var grid = make("div", "info__grid");

    DATA.sets.forEach(function (set) {
      var box = make("div");
      box.appendChild(make("div", "info__set", set.label));
      box.appendChild(make("div", "info__path", set.id + "/rendered-with.txt"));
      box.appendChild(make("pre", "info__text", set.renderedWith || "(no rendered-with.txt)"));
      grid.appendChild(box);
    });

    el.info.appendChild(grid);
    el.info.appendChild(make("p", "info__keys", "Keys: left and right or up and down arrows: previous and next state. 1 to 5: variant. /: filter."));
  })();

  function toggleInfo(open) {
    var show = open === undefined ? el.info.hidden : open;
    el.info.hidden = !show;
    el.infoBtn.setAttribute("aria-expanded", String(show));
  }

  el.infoBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    toggleInfo();
  });
  document.addEventListener("click", function (e) {
    if (!el.info.hidden && !el.info.contains(e.target)) {
      toggleInfo(false);
    }
  });

  // Hash: #state=<group/name>&variant=<id>&size=<fit|50|100>&q=<filter>
  function readHash() {
    var raw = location.hash.replace(/^#/, "");
    var out = {};

    if (!raw) {
      return out;
    }

    if (raw.indexOf("=") < 0) {
      out.state = decodeURIComponent(raw);

      return out;
    }

    raw.split("&").forEach(function (pair) {
      var at = pair.indexOf("=");

      if (at < 0) {
        out[decodeURIComponent(pair)] = "1";

        return;
      }

      try {
        out[decodeURIComponent(pair.slice(0, at))] = decodeURIComponent(pair.slice(at + 1));
      } catch (err) {
        // A malformed escape leaves that one value out.
      }
    });

    return out;
  }

  function enc(value) {
    return encodeURIComponent(value).replace(/%2F/g, "/");
  }

  function writeHash() {
    var parts = ["state=" + enc(view.state), "variant=" + enc(view.variant), "size=" + enc(view.size)];

    if (view.q) {
      parts.push("q=" + enc(view.q));
    }

    var next = "#" + parts.join("&");

    if (location.hash !== next) {
      history.replaceState(null, "", next);
    }
  }

  function applyHash() {
    var h = readHash();
    var patch = {};

    if (h.state && byId[h.state]) {
      patch.state = h.state;
    }

    if (h.variant && DATA.variants.some(function (v) { return v.id === h.variant; })) {
      patch.variant = h.variant;
    }

    if (h.size && SIZES.some(function (s) { return s.id === h.size; })) {
      patch.size = h.size;
    }

    patch.q = h.q || "";
    el.search.value = patch.q;

    if (h.info === "1") {
      toggleInfo(true);
    }

    setView(patch, true);
  }

  function applyFilter() {
    var q = view.q.trim().toLowerCase();
    filtered = q ? states.filter(function (s) { return s.id.toLowerCase().indexOf(q) >= 0; }) : states.slice();
    var visible = {};

    filtered.forEach(function (s) {
      visible[s.id] = true;
    });

    states.forEach(function (s) {
      itemNodes[s.id].hidden = !visible[s.id];
    });

    groupNodes.forEach(function (g) {
      var shown = 0;

      states.forEach(function (s) {
        if (s.group === g.name && visible[s.id]) {
          shown += 1;
        }
      });

      g.wrap.hidden = shown === 0;
      g.count.textContent = q ? shown + " of " + g.total : String(g.total);
    });

    empty.hidden = filtered.length > 0;
    el.summary.textContent = q
      ? filtered.length + " of " + states.length + " states"
      : states.length + " states, " + DATA.groups.length + " groups";
  }

  function paintGroups() {
    groupNodes.forEach(function (g) {
      var isCollapsed = !!collapsed[g.name];
      g.wrap.classList.toggle("group--collapsed", isCollapsed);
      g.head.setAttribute("aria-expanded", String(!isCollapsed));
    });
  }

  function renderCell(cell, si, state) {
    var set = DATA.sets[si];
    var vi = 0;

    DATA.variants.forEach(function (v, i) {
      if (v.id === view.variant) {
        vi = i;
      }
    });

    var d = state.dims[si][vi];
    cell.textContent = "";

    if (!d) {
      cell.appendChild(make("div", "missing", "Not on this platform"));

      return;
    }

    var href = imagePath(set.id, view.variant, state);
    var a = make("a", "shot");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.title = "Open full size: " + set.id + "/" + view.variant + "/" + state.id + ".png";

    var img = new Image();
    img.decoding = "async";
    img.width = d[0];
    img.height = d[1];
    img.alt = set.label + ": " + state.id + " (" + view.variant + ")";
    img.src = href;
    a.appendChild(img);
    cell.appendChild(a);
    cell.appendChild(make("div", "dims", d[0] + " x " + d[1] + " px"));
  }

  var painted = { state: null, variant: null };

  function paint() {
    var state = byId[view.state];

    el.stateId.textContent = state.id;
    el.stateId.title = state.id;
    document.title = state.id + " : Mobile Snapshots Gallery";

    var at = filtered.indexOf(state);
    el.pos.textContent = at >= 0 ? at + 1 + " / " + filtered.length : "not in filter";
    el.prev.disabled = filtered.length === 0 || at === 0;
    el.next.disabled = filtered.length === 0 || at === filtered.length - 1;

    Array.prototype.forEach.call(el.variants.children, function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.id === view.variant));
    });
    Array.prototype.forEach.call(el.sizes.children, function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.id === view.size));
    });

    el.main.className = "main size-" + view.size;
    el.main.firstElementChild.classList.toggle("grid--fixed", view.size !== "fit");

    Object.keys(itemNodes).forEach(function (id) {
      itemNodes[id].classList.toggle("item--selected", id === state.id);
    });

    if (painted.state !== state.id || painted.variant !== view.variant) {
      if (painted.state !== state.id) {
        el.main.scrollTop = 0;
      }

      el.cells.forEach(function (cell, si) {
        renderCell(cell, si, state);
      });
      painted.state = state.id;
      painted.variant = view.variant;
    }
  }

  function revealSelected(center) {
    var state = byId[view.state];

    if (collapsed[state.group]) {
      collapsed[state.group] = false;
      paintGroups();
    }

    var node = itemNodes[state.id];

    if (!node.hidden) {
      node.scrollIntoView({ block: center ? "center" : "nearest" });
    }
  }

  function setView(patch, fromHash) {
    var filterChanged = patch.q !== undefined && patch.q !== view.q;
    var stateChanged = patch.state !== undefined && patch.state !== view.state;

    Object.keys(patch).forEach(function (k) {
      view[k] = patch[k];
    });

    if (filterChanged || fromHash) {
      applyFilter();
    }

    paint();
    writeHash();

    if (stateChanged || fromHash) {
      revealSelected(!!fromHash);
    }
  }

  function select(id) {
    setView({ state: id });
  }

  function step(delta) {
    if (!filtered.length) {
      return;
    }

    var at = filtered.indexOf(byId[view.state]);
    var next;

    if (at < 0) {
      next = delta > 0 ? 0 : filtered.length - 1;
    } else {
      next = Math.min(filtered.length - 1, Math.max(0, at + delta));
    }

    select(filtered[next].id);
  }

  el.prev.addEventListener("click", function () { step(-1); });
  el.next.addEventListener("click", function () { step(1); });

  el.search.addEventListener("input", function () {
    setView({ q: el.search.value });
  });

  el.search.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      step(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter" || e.key === "Escape") {
      if (e.key === "Escape" && el.search.value) {
        el.search.value = "";
        setView({ q: "" });
      } else {
        el.search.blur();
      }
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }

    var t = e.target;

    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
      return;
    }

    if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      step(-1);
    } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      step(1);
    } else if (e.key >= "1" && e.key <= String(DATA.variants.length) && e.key.length === 1) {
      e.preventDefault();
      setView({ variant: DATA.variants[Number(e.key) - 1].id });
    } else if (e.key === "/") {
      e.preventDefault();
      el.search.focus();
      el.search.select();
    } else if (e.key === "Escape") {
      toggleInfo(false);
    }
  });

  window.addEventListener("hashchange", applyHash);
  paintGroups();
  applyHash();
})();
</script>
</body>
</html>
`;

function main() {
  const html = render(scan());

  if (process.argv.includes("--check")) {
    const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : null;

    if (current !== html) {
      console.error("gallery/index.html is out of date: run node gallery/build.mjs");
      process.exit(1);
    }

    console.log("gallery/index.html is up to date.");

    return;
  }

  writeFileSync(OUT, html);
  console.log(`Wrote gallery/index.html (${html.length} bytes).`);
}

main();
