// Phoenixia admin panel (Google Apps Script).
//
// Paste this whole file into the sheet's Extensions → Apps Script (replacing what
// is there: it already contains the "Dernière mise à jour" stamp), add an HTML file
// named "Admin" with the content of admin/Admin.html, then Deploy → New deployment
// → Web app, "Execute as: Me", "Who has access: Only myself".
//
// It keeps two tabs (created on first use, not published):
//   Signatures       Date | Famille | Signatures | Multiplicateur | Points | Note
//   Multiplicateurs  Famille | Facteur | Début | Fin | Note
// A multiplier is fixed into each entry when it is recorded, so it only counts for
// signatures made while it was active; ending it never changes past points.
// The active multipliers are also written on the published "Site" tab (row 1, from
// column F) so the website can show a "×2" badge.

var PHX = {
  SITE: "Site",
  LOG: "Signatures",
  MULT: "Multiplicateurs",
  FAMILIES: ["Grizzly", "Condor", "Espadon", "Guepard"],
  ALL: "Toutes",
  LOG_HEAD: ["Date", "Famille", "Signatures", "Multiplicateur", "Points", "Note"],
  MULT_HEAD: ["Famille", "Facteur", "Début", "Fin", "Note"]
};

// ── Web app ──────────────────────────────────────────────────
function doGet() {
  return HtmlService.createHtmlOutputFromFile("Admin")
    .setTitle("Admin · Phoenixia")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

// Hand edits in the sheet still stamp the date; editing the Multiplicateurs tab
// by hand also refreshes the badges on the site.
function onEdit(e) {
  phxStamp_();
  var sh = e && e.range && e.range.getSheet();
  if (sh && sh.getName() === PHX.MULT) phxPublish_();
}

// ── Helpers ──────────────────────────────────────────────────
function phxTz_() { return Session.getScriptTimeZone(); }
function phxToday_() { return Utilities.formatDate(new Date(), phxTz_(), "yyyy-MM-dd"); }

// Dates are kept as plain "yyyy-MM-dd" text; a cell Sheets turned into a date is read back the same way.
function phxDay_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, phxTz_(), "yyyy-MM-dd");
  var s = String(v == null ? "" : v).trim(), m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return m[1] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[3]).slice(-2);
  if ((m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/.exec(s))) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  return "";
}

function phxNum_(v) {
  var n = parseFloat(String(v == null ? "" : v).replace(",", "."));
  return isFinite(n) ? n : 0;
}

function phxFamily_(name) {
  var s = String(name || "").trim().toLowerCase();
  if (s === PHX.ALL.toLowerCase()) return PHX.ALL;
  for (var i = 0; i < PHX.FAMILIES.length; i++) if (PHX.FAMILIES[i].toLowerCase() === s) return PHX.FAMILIES[i];
  return null;
}

function phxSheet_(name, head) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold");
    sh.setFrozenRows(1);
  }
  return sh;
}

// Rows below the header, each with its sheet row number.
function phxRows_(sh, width) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, width).getValues().map(function (r, i) { return { row: i + 2, v: r }; });
}

function phxStamp_() {
  var site = SpreadsheetApp.getActive().getSheetByName(PHX.SITE);
  if (!site) return;
  var stamp = Utilities.formatDate(new Date(), phxTz_(), "yyyy-MM-dd HH:mm");
  site.getRange("B1").setValue("Dernière mise à jour:");
  site.getRange("C1").setNumberFormat("@").setValue(stamp);
}

function phxMultipliers_() {
  return phxRows_(phxSheet_(PHX.MULT, PHX.MULT_HEAD), 5).map(function (o) {
    return {
      row: o.row,
      family: phxFamily_(o.v[0]) || String(o.v[0]),
      factor: phxNum_(o.v[1]),
      start: phxDay_(o.v[2]),
      end: phxDay_(o.v[3]),
      note: String(o.v[4] || "")
    };
  }).filter(function (m) { return m.factor > 0 && m.start; });
}

// Product of every multiplier covering this family on this day (1 if none).
function phxFactorFor_(family, day, mults) {
  return (mults || phxMultipliers_()).reduce(function (f, m) {
    var who = m.family === PHX.ALL || m.family === family;
    var when = m.start <= day && (!m.end || day <= m.end);
    return who && when ? f * m.factor : f;
  }, 1);
}

// Writes the multipliers that are not over yet on the Site tab, row 1 from F1:
// "Multiplicateurs:" then one cell per multiplier, e.g. "Condor x2 (2026-12-05 → 2026-12-12)".
function phxPublish_() {
  var site = SpreadsheetApp.getActive().getSheetByName(PHX.SITE);
  if (!site) return;
  var today = phxToday_();
  var cells = phxMultipliers_().filter(function (m) { return !m.end || m.end >= today; }).map(function (m) {
    return m.family + " x" + m.factor + " (" + m.start + " → " + (m.end || "…") + ")";
  });
  site.getRange(1, 6, 1, 21).clearContent();
  site.getRange(1, 6, 1, cells.length + 1).setNumberFormat("@").setValues([["Multiplicateurs:"].concat(cells)]);
}

function phxDone_() {
  phxPublish_();
  phxStamp_();
  return phxState();
}

// ── Called by the panel ──────────────────────────────────────
function phxState() {
  var mults = phxMultipliers_();
  var entries = phxRows_(phxSheet_(PHX.LOG, PHX.LOG_HEAD), 6).map(function (o) {
    return {
      row: o.row,
      date: phxDay_(o.v[0]),
      family: String(o.v[1]),
      signatures: phxNum_(o.v[2]),
      factor: phxNum_(o.v[3]) || 1,
      points: phxNum_(o.v[4]),
      note: String(o.v[5] || "")
    };
  });
  var totals = PHX.FAMILIES.map(function (f) {
    var mine = entries.filter(function (e) { return e.family === f; });
    return {
      family: f,
      signatures: mine.reduce(function (s, e) { return s + e.signatures; }, 0),
      points: mine.reduce(function (s, e) { return s + e.points; }, 0)
    };
  });
  return {
    today: phxToday_(),
    families: PHX.FAMILIES,
    all: PHX.ALL,
    multipliers: mults,
    entries: entries.slice(-40).reverse(),
    totals: totals
  };
}

// gains: { "Grizzly": 5, "Condor": 0, ... } signatures earned on that day.
function phxAddEntries(day, gains, note) {
  day = phxDay_(day);
  if (!day) throw new Error("Date invalide.");
  var mults = phxMultipliers_();
  var rows = [];
  PHX.FAMILIES.forEach(function (f) {
    var n = phxNum_(gains && gains[f]);
    if (!n) return;
    var factor = phxFactorFor_(f, day, mults);
    rows.push([day, f, n, factor, n * factor, String(note || "")]);
  });
  if (!rows.length) throw new Error("Aucune signature à enregistrer.");
  var sh = phxSheet_(PHX.LOG, PHX.LOG_HEAD);
  var at = sh.getLastRow() + 1;
  sh.getRange(at, 1, rows.length, 1).setNumberFormat("@");
  sh.getRange(at, 1, rows.length, 6).setValues(rows);
  return phxDone_();
}

// The panel sends back what it showed, so a row that moved is never deleted by mistake.
function phxDeleteEntry(row, date, family) {
  var sh = phxSheet_(PHX.LOG, PHX.LOG_HEAD);
  if (row < 2 || row > sh.getLastRow()) throw new Error("Entrée introuvable, rechargez la page.");
  var v = sh.getRange(row, 1, 1, 2).getValues()[0];
  if (phxDay_(v[0]) !== date || String(v[1]) !== family) throw new Error("La feuille a changé, rechargez la page.");
  sh.deleteRow(row);
  return phxDone_();
}

function phxAddMultiplier(family, factor, start, end, note) {
  family = phxFamily_(family);
  factor = phxNum_(factor);
  start = phxDay_(start);
  end = phxDay_(end);
  if (!family) throw new Error("Famille inconnue.");
  if (!(factor > 0)) throw new Error("Facteur invalide.");
  if (!start) throw new Error("Date de début invalide.");
  if (end && end < start) throw new Error("La fin est avant le début.");
  var sh = phxSheet_(PHX.MULT, PHX.MULT_HEAD);
  var at = sh.getLastRow() + 1;
  sh.getRange(at, 3, 1, 2).setNumberFormat("@");
  sh.getRange(at, 1, 1, 5).setValues([[family, factor, start, end, String(note || "")]]);
  return phxDone_();
}

function phxDeleteMultiplier(row, family, start) {
  var sh = phxSheet_(PHX.MULT, PHX.MULT_HEAD);
  if (row < 2 || row > sh.getLastRow()) throw new Error("Multiplicateur introuvable, rechargez la page.");
  var v = sh.getRange(row, 1, 1, 3).getValues()[0];
  if ((phxFamily_(v[0]) || String(v[0])) !== family || phxDay_(v[2]) !== start) throw new Error("La feuille a changé, rechargez la page.");
  sh.deleteRow(row);
  return phxDone_();
}
