(function () {
  "use strict";

  var nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
  var df = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) for (var k in attrs) node.setAttribute(k, attrs[k]);
    if (text != null) node.textContent = text;
    return node;
  }

  // Decorative emoji are hidden from screen readers; the text next to them carries the meaning.
  function withIcon(icon, text, attrs) {
    var node = el("span", attrs || null);
    if (icon) node.appendChild(el("span", { "aria-hidden": "true" }, icon + " "));
    node.appendChild(document.createTextNode(text));
    return node;
  }

  // Minimal CSV parser (handles quoted fields, commas and newlines inside quotes).
  function parseCsv(text) {
    var rows = [], row = [], field = "", inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') inQuotes = false;
        else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (v) { return v.trim() !== ""; }); });
  }

  function norm(s) {
    return String(s == null ? "" : s).trim().toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s_-]+/g, "");
  }

  function toNumber(v) {
    var n = parseFloat(String(v).replace(",", "."));
    return isFinite(n) ? n : 0;
  }

  // ── "Last change" date ─────────────────────────────────────
  // A published sheet cannot tell us when it was edited, so the sheet carries the
  // date itself: any row with a label like "Dernière mise à jour:" followed by a
  // date (ISO "2026-11-28 14:05", or day/month/year). It is shown as written, with
  // no time-zone conversion.
  var WHEN_LABEL = /derni[eè]re\s+(mise\s+[àa]\s+jour|modification)|mise\s+[àa]\s+jour|last\s+(update|change|modified)/i;

  function parseWhen(v) {
    var s = String(v == null ? "" : v).trim(), m, y, mo, d, h = null, mi = null;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2}))?/.exec(s))) {
      y = +m[1]; mo = +m[2]; d = +m[3]; if (m[4] != null) { h = +m[4]; mi = +m[5]; }
    } else if ((m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/.exec(s))) {
      var a = +m[1], b = +m[2]; y = +m[3];
      if (b > 12 && a <= 12) { mo = a; d = b; } else { d = a; mo = b; } // day first, like in French
      if (m[4] != null) { h = +m[4]; mi = +m[5]; }
    } else return null;
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || (h != null && (h > 23 || mi > 59))) return null;
    return { y: y, mo: mo, d: d, h: h, mi: mi };
  }

  // Finds the date row, returns it and the rows without it.
  function extractWhen(rows) {
    var when = null, rest = [];
    rows.forEach(function (r) {
      var hit = false;
      for (var i = 0; i < r.length && !hit; i++) {
        if (!WHEN_LABEL.test(String(r[i]))) continue;
        hit = true;
        // the date can be in the same cell ("Dernière mise à jour : 2026-11-28 14:05") or in the next cells
        var inline = parseWhen(String(r[i]).replace(WHEN_LABEL, "").replace(/^[\s:–-]+/, ""));
        if (inline) when = inline;
        for (var j = i + 1; j < r.length && !when; j++) when = parseWhen(r[j]);
      }
      if (!hit) rest.push(r);
    });
    return { when: when, rows: rest };
  }

  function two(n) { return n < 10 ? "0" + n : String(n); }

  function formatWhen(w) {
    var day = df.format(new Date(Date.UTC(w.y, w.mo - 1, w.d, 12)));
    return "Dernière modification : " + day + (w.h != null ? " à " + two(w.h) + ":" + two(w.mi) : "");
  }

  // ── Multipliers ────────────────────────────────────────────
  // A formula on the Site tab lists the multipliers: a "Multiplicateurs:" cell followed
  // by one or more cells like "Condor x2 (2026-12-05 → 2026-12-12)", several per cell
  // separated by ";" ("Toutes" for every family, "…" for no end). Only the ones
  // running today are kept, so a finished multiplier disappears on its own.
  var MULT_LABEL = /^multiplicateurs?\s*:?\s*$/i;
  var MULT_CELL = /^(.+?)\s+[x×]\s*([\d.,]+)\s*\(\s*(\d{4}-\d{2}-\d{2})\s*(?:→|->)\s*(\d{4}-\d{2}-\d{2}|…|\.\.\.)?\s*\)/i;

  function localDay() {
    var d = new Date();
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  }

  function extractMults(rows) {
    var today = localDay(), list = [];
    rows.forEach(function (r) {
      for (var i = 0; i < r.length; i++) {
        if (!MULT_LABEL.test(String(r[i]))) continue;
        for (var j = i + 1; j < r.length; j++) {
          String(r[j]).split(/[;\n]/).forEach(function (part) {
            var m = MULT_CELL.exec(part.trim());
            if (!m) return;
            var end = /^\d/.test(m[4] || "") ? m[4] : null;
            if (m[3] <= today && (!end || today <= end)) list.push({ who: norm(m[1]), factor: toNumber(m[2]), end: end });
          });
        }
      }
    });
    return list;
  }

  // Combined multiplier for one family today: { factor, end } or null.
  function multFor(name, mults) {
    var k = norm(name), factor = 1, end = null;
    (mults || []).forEach(function (m) {
      if (m.who !== k && m.who !== "toutes" && m.who !== "all") return;
      factor *= m.factor;
      if (m.end && (!end || m.end < end)) end = m.end;
    });
    return factor !== 1 ? { factor: factor, end: end } : null;
  }

  // Replace the JSON scores with the ones found in the published Google Sheet.
  // The sheet layout is forgiving: blank rows/columns are fine, the family column
  // is found by its names, the header row is the row just above the first family,
  // and a criterion column can be titled with its id, label or any of its "aliases".
  function applySheet(data, csv) {
    var all = parseCsv(csv);
    var mults = extractMults(all);
    var parsed = extractWhen(all);
    var rows = parsed.rows;
    var known = {};
    data.patrols.forEach(function (p) { known[norm(p.name)] = p; });

    // Family column: the one where the most cells are known family names.
    var width = rows.reduce(function (w, r) { return Math.max(w, r.length); }, 0);
    var nameCol = -1, best = 0;
    for (var c = 0; c < width; c++) {
      var hits = rows.filter(function (r) { return known[norm(r[c])]; }).length;
      if (hits > best) { best = hits; nameCol = c; }
    }
    if (nameCol < 0) return data;

    var first = rows.findIndex(function (r) { return known[norm(r[nameCol])]; });
    if (first < 1) return data;
    var header = rows[first - 1].map(norm);

    var colFor = {};
    data.criteria.forEach(function (crit) {
      var names = [crit.id, crit.label].concat(crit.aliases || []).map(norm);
      var idx = header.findIndex(function (h, i) { return i !== nameCol && h && names.indexOf(h) >= 0; });
      if (idx >= 0) colFor[crit.id] = idx;
    });

    var patrols = rows.slice(first).filter(function (r) { return norm(r[nameCol]); }).map(function (r) {
      var k = known[norm(r[nameCol])];
      var scores = {};
      for (var id in colFor) scores[id] = toNumber(r[colFor[id]]);
      return Object.assign({}, k || {}, { name: k ? k.name : String(r[nameCol]).trim(), scores: scores });
    });
    patrols.forEach(function (p) { p.mult = multFor(p.name, mults); });
    if (patrols.length) data.patrols = patrols;
    data.updated = null;       // the JSON date no longer applies: the sheet is the source
    data.lastChange = parsed.when;
    return data;
  }

  function rank(data) {
    var active = data.criteria.filter(function (c) { return !c.locked; });
    var useAverage = data.ranking === "average";
    var list = (data.patrols || []).map(function (p, i) {
      return p ? Object.assign({ order: i }, p) : p;
    }).filter(function (p) {
      return p && String(p.name || "").trim();
    }).map(function (p) {
      var sum = active.reduce(function (s, c) { return s + toNumber((p.scores || {})[c.id]); }, 0);
      return {
        name: String(p.name).trim(),
        image: p.image,
        color: p.color,
        accent: p.accent,
        mult: p.mult || null,
        order: p.order,
        scores: p.scores || {},
        value: useAverage && active.length ? sum / active.length : sum
      };
    });
    list.sort(function (a, b) { return b.value - a.value || a.name.localeCompare(b.name, "fr"); });
    // Shared rank on ties (1, 1, 3, 4).
    list.forEach(function (p, i) {
      p.rank = i > 0 && p.value === list[i - 1].value ? list[i - 1].rank : i + 1;
    });
    return list;
  }

  var Art = window.PhenixArt;

  // Every family has two colours: "color" (main) and "accent" (second).
  function hex(v, fallback) {
    return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v || "") ? v : fallback;
  }
  function colorOf(p) { return hex(p.color, "#e0a526"); }
  function accentOf(p) { return hex(p.accent, "#ffd86b"); }

  // ── Kingdom background ─────────────────────────────────────
  // Paint once with the default family colours (so the flags are there
  // immediately), then repaint with the colours from the data.
  function paintKingdom(patrols) {
    var canvas = document.getElementById("kingdom");
    var colors = [["#8a5a32", "#f2f1ec"], ["#d83a2e", "#f5c518"], ["#26262c", "#f2f1ec"], ["#2f7fe0", "#f08a24"]];
    (patrols || []).slice(0, 4).forEach(function (p, i) { if (p) colors[i] = [colorOf(p), accentOf(p)]; });
    if (Art && canvas) Art.paintKingdom(canvas, colors);
  }

  // ── Throne ─────────────────────────────────────────────────
  // The throne stays empty until data.throne names a family.
  function renderThrone(list, data) {
    var holderName = String(data.throne || "").trim();
    var holder = list.filter(function (p) { return norm(p.name) === norm(holderName); })[0];
    var art = document.getElementById("throne-art");
    if (Art) Art.paintThrone(art, holder ? colorOf(holder) : null, holder ? accentOf(holder) : null);
    art.setAttribute("aria-label", holder ? "Le trône royal, aux couleurs de " + holder.name : "Le trône royal, vide");

    var state = document.getElementById("throne");
    state.textContent = "";
    if (holder) {
      state.appendChild(el("span", { translate: "no" }, holder.name));
      state.appendChild(document.createTextNode(" règne sur Phoenixia"));
    } else {
      state.textContent = "Le trône est vide";
    }
  }

  // ── Ranking ────────────────────────────────────────────────
  // Bar scale per criterion: its "max" from the data file if set, otherwise the
  // best score among the families (so the leader in that criterion fills the bar).
  // How full a bar is (0..1). "scale": "log" in the data file makes early points
  // count for more: the first few points already fill a visible part of the bar.
  function barFraction(c, v, max) {
    if (!(max > 0) || v <= 0) return 0;
    var f = c.scale === "log" ? Math.log1p(v) / Math.log1p(max) : v / max;
    return Math.min(1, Math.max(0, f));
  }

  function scaleFor(c, list) {
    if (c.max > 0) return c.max;
    return list.reduce(function (m, p) { return Math.max(m, toNumber(p.scores[c.id])); }, 0);
  }

  function crest(p, eager) {
    var canvas = el("canvas", { "class": "crest", "aria-hidden": "true" });
    if (Art) Art.paintCrest(canvas, colorOf(p), accentOf(p));
    if (!p.image) return canvas;
    var img = el("img", { "class": "crest-img", src: p.image, alt: "", width: "48", height: "48", decoding: "async" });
    if (eager) img.setAttribute("fetchpriority", "high"); else img.setAttribute("loading", "lazy");
    img.hidden = true;
    img.addEventListener("load", function () { img.hidden = false; canvas.remove(); });
    img.addEventListener("error", function () { img.remove(); });
    var frag = document.createDocumentFragment();
    frag.appendChild(canvas);
    frag.appendChild(img);
    return frag;
  }

  function multBadge(m) {
    var until = m.end ? " jusqu’au " + df.format(new Date(m.end + "T12:00:00Z")) : "";
    var b = el("span", { "class": "mult", title: "Multiplicateur actif" + until });
    b.appendChild(el("span", { "aria-hidden": "true" }, "×" + nf.format(m.factor)));
    b.appendChild(el("span", { "class": "sr-only" }, " (multiplicateur ×" + nf.format(m.factor) + " actif" + until + ")"));
    return b;
  }

  function ordinal(n) { return n === 1 ? "1re place" : n + "e place"; }

  function renderRanks(list, data) {
    var ol = document.getElementById("ranks");
    ol.textContent = "";
    var scales = {};
    data.criteria.forEach(function (c) { if (!c.locked) scales[c.id] = scaleFor(c, list); });
    var unit = data.ranking === "average" ? "moyenne" : "points";
    var started = list[0] && list[0].value > 0;
    var fills = [];

    list.forEach(function (p, i) {
      var li = el("li", { "class": "rank" });
      li.style.setProperty("--c", colorOf(p));
      li.style.setProperty("--c2", accentOf(p));

      li.appendChild(el("p", { "class": "rank-num", "aria-hidden": "true" }, started ? String(p.rank) : "–"));
      li.appendChild(crest(p, i < 2));
      var name = el("div", { "class": "rank-name" });
      name.appendChild(el("h3", { translate: "no" }, p.name));
      var tied = list.filter(function (q) { return q.rank === p.rank; }).length > 1;
      name.appendChild(el("p", null, !started ? "En attente" : ordinal(p.rank) + (tied ? " (ex æquo)" : "")));
      li.appendChild(name);
      var total = el("p", { "class": "rank-total" }, nf.format(p.value));
      total.appendChild(el("small", null, unit));
      li.appendChild(total);

      var ul = el("ul", { "class": "stats" });
      data.criteria.forEach(function (c) {
        var item = el("li", { "class": "stat" + (c.locked ? " locked" : "") });
        var row = el("div", { "class": "stat-row" });
        var label = withIcon(c.locked ? "🔒" : "", c.locked ? "???" : c.label);
        if (c.locked) label.appendChild(el("span", { "class": "sr-only" }, " (critère verrouillé)"));
        if (c.multiplied && !c.locked && p.mult) label.appendChild(multBadge(p.mult));
        row.appendChild(label);
        var v = toNumber(p.scores[c.id]);
        var max = scales[c.id];
        row.appendChild(el("span", null, c.locked ? "Bientôt" : nf.format(v)));
        item.appendChild(row);
        var bar = el("div", { "class": "bar" });
        if (c.locked) {
          bar.setAttribute("aria-hidden", "true");
        } else {
          bar.setAttribute("role", "meter");
          bar.setAttribute("aria-label", c.label + " — " + p.name);
          bar.setAttribute("aria-valuemin", "0");
          bar.setAttribute("aria-valuemax", String(max || 1));
          bar.setAttribute("aria-valuenow", String(v));
          var fill = el("div", { "class": "bar-fill" });
          bar.appendChild(fill);
          fills.push([fill, barFraction(c, v, max)]);
        }
        item.appendChild(bar);
        ul.appendChild(item);
      });
      li.appendChild(ul);
      ol.appendChild(li);
    });

    // Fill the bars after the first paint.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        fills.forEach(function (f) { f[0].style.setProperty("--p", f[1]); });
      });
    });

    var updated = document.getElementById("updated");
    var when = data.lastChange || (data.updated ? parseWhen(data.updated) : null);
    updated.textContent = when ? formatWhen(when) : "";
  }

  function renderCriteria(data) {
    var ul = document.getElementById("criteria");
    ul.textContent = "";
    data.criteria.forEach(function (c) {
      var li = el("li", { "class": "quest" + (c.locked ? " locked" : "") });
      var name = el("span", { "class": "quest-name" });
      name.appendChild(withIcon(c.locked ? "🔒" : "", c.locked ? "???" : c.label));
      if (c.locked) name.appendChild(el("span", { "class": "sr-only" }, " (critère verrouillé)"));
      li.appendChild(name);
      li.appendChild(el("span", { "class": "quest-hint" }, c.locked ? "Révélé plus tard" : (c.hint || "")));
      ul.appendChild(li);
    });
  }

  function render(data) {
    var list = rank(data);
    paintKingdom(data.patrols);
    renderThrone(list, data);
    renderRanks(list, data);
    renderCriteria(data);
  }

  function showError() {
    document.getElementById("throne").textContent = "Le trône est vide";
    var ol = document.getElementById("ranks");
    ol.textContent = "";
    ol.appendChild(el("li", { "class": "quest" },
      "Impossible de charger le classement. Vérifiez votre connexion puis rechargez la page."));
  }

  // Fade the background a little more as the page scrolls.
  (function () {
    var root = document.documentElement, ticking = false;
    function update() {
      ticking = false;
      var f = Math.min(1, Math.max(0, window.scrollY / 500));
      root.style.setProperty("--fade", f.toFixed(3));
    }
    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  })();

  paintKingdom();
  if (Art) Art.paintThrone(document.getElementById("throne-art"), null);

  var cfg = window.PHENIX_CONFIG || {};
  fetch("data/patrols.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      if (!cfg.SHEET_CSV_URL) return data;
      return fetch(cfg.SHEET_CSV_URL, { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (csv) { return applySheet(data, csv); })
        .catch(function () { return data; }); // fall back to the JSON scores
    })
    .then(render)
    .catch(showError);
})();
