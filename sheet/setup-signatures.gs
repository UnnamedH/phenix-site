// One-time setup: log signatures in the "Signatures" tab and have them appear in
// the "Trimestre 1" grid automatically. After it has run, everything works with
// sheet formulas only; the script is not needed any more (you can delete it).
//
// How to run: in the sheet, Extensions → Apps Script, add a new file, paste this,
// save, choose "phxSetupSignatures" in the function menu and click Run.
// Undo if needed: File → Version history.
//
// What it does:
//  1. Trimestre 1, row 5: the real date of each meeting column (from the month in
//     row 6 and the day in row 7; "Camp" = the day after the last meeting), plus,
//     just after the last column, the date the trimester ends.
//     Column A: each scout's family (hidden helper for the Signatures tab).
//  2. Moves every code already typed in the grid into the Signatures tab (one row
//     per cell, note "Migré"), then replaces those grid cells with a formula that
//     shows the codes logged for that scout between this column's date and the next.
//  3. Signatures tab: Date | Membre | Signatures | Famille | Nombre | Multiplicateur
//     | Points | Note. You type Date, Membre (drop-down), Signatures (the codes, as in
//     the grid, e.g. "SC8,9,B172.1") and Note; the rest are formulas.
//  4. Site tab: Trophies now uses the multiplied points from Signatures.
//  5. Multiplicateurs: dates typed as text become real dates.
//  6. Count formulas that ignore empty formula cells (COUNTA would count them).
//  7. Fixes the grid's "Total" row, which left out Guepard.

var PHX_GRID = "Trimestre 1";
var PHX_ROWS = 2000; // Signatures rows prepared with formulas

function phxSetupSignatures() {
  var ss = SpreadsheetApp.getActive();
  var grid = ss.getSheetByName(PHX_GRID);
  if (!grid) throw new Error("Onglet introuvable : " + PHX_GRID);
  var log = ss.getSheetByName("Signatures") || ss.insertSheet("Signatures");
  var tz = ss.getSpreadsheetTimeZone();

  // ── Grid layout ──
  var lastCol = grid.getLastColumn();
  var top = grid.getRange(1, 1, 7, lastCol).getValues();
  var years = String(top[3][1]).match(/(\d{4})\D+(\d{4})/); // B4 "2026-2027"
  if (!years) throw new Error("B4 doit contenir l'année scolaire, ex. 2026-2027.");
  var MONTHS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8,
    septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function plain(s) { return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); }

  var cols = [], month = null, prev = null;
  for (var c = 4; c <= lastCol; c++) { // from column D
    var head = plain(top[5][c - 1]), day = top[6][c - 1];
    if (head && MONTHS[head.split(/\W/)[0]]) month = MONTHS[head.split(/\W/)[0]];
    if (day === "" || day == null) break;
    var date;
    if (typeof day === "number" && month) {
      date = new Date(month >= 9 ? +years[1] : +years[2], month - 1, day);
    } else if (prev) {
      date = new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 1); // e.g. "Camp"
    } else throw new Error("Impossible de lire la date de la colonne " + c);
    cols.push({ col: c, date: date });
    prev = date;
  }
  if (!cols.length) throw new Error("Aucune colonne de date trouvée en ligne 7.");
  var endCol = cols[cols.length - 1].col + 1;
  var endDate = new Date(prev.getFullYear(), prev.getMonth() + 1, 1); // 1st of next month

  // Family rows ("Patrouille X") and scout rows, until "Total".
  var lastRow = grid.getLastRow();
  var names = grid.getRange(1, 2, lastRow, 1).getValues().map(function (r) { return String(r[0]); });
  var firstRow = -1, totalRow = -1, famRows = [], scouts = [];
  for (var r = 8; r <= lastRow; r++) {
    var nm = names[r - 1].trim();
    if (/^total$/i.test(nm)) { totalRow = r; break; }
    if (/^patrouille\b/i.test(nm)) { famRows.push(r); if (firstRow < 0) firstRow = r; }
    else if (nm && firstRow > 0) scouts.push(r);
  }
  if (firstRow < 0 || !scouts.length) throw new Error("Familles introuvables dans " + PHX_GRID);
  var lastScout = scouts[scouts.length - 1];

  // ── 1. Dates row and family helper column ──
  grid.getRange(5, 1).setValue("Dates →").setFontColor("#999999");
  // dates are written as "yyyy-mm-dd" text, which Sheets reads as a date in its own time zone
  var dateRow = cols.map(function (o) { return iso(o.date); }).concat([iso(endDate)]);
  grid.getRange(5, cols[0].col, 1, dateRow.length).setNumberFormat("d mmm yyyy").setFontColor("#999999")
    .setValues([dateRow]);
  grid.getRange(5, endCol).setNote("Fin du trimestre : les signatures à partir de cette date ne comptent plus ici.");
  var fam = [];
  for (r = firstRow; r <= lastScout; r++) {
    fam.push(["=IF(LEFT(B" + r + ",10)=\"Patrouille\",TRIM(MID(B" + r + ",11,50)),A" + (r - 1) + ")"]);
  }
  grid.getRange(firstRow, 1, fam.length, 1).setFormulas(fam).setFontColor("#999999");

  // ── 2. Move typed codes into Signatures, then put formulas in the grid ──
  var LOG_HEAD = ["Date", "Membre", "Signatures", "Famille", "Nombre", "Multiplicateur", "Points", "Note"];
  log.getRange(1, 1, 1, LOG_HEAD.length).setValues([LOG_HEAD]).setFontWeight("bold");
  log.setFrozenRows(1);
  var existing = log.getRange(2, 1, Math.max(1, log.getLastRow() - 1), 8).getValues()
    .filter(function (v) { return v[1] !== "" || v[2] !== ""; })
    .map(function (v) { return [v[0] instanceof Date ? iso(v[0]) : v[0], v[1], v[2], v[7]]; });

  var width = cols.length;
  var gridVals = grid.getRange(1, cols[0].col, lastScout, width).getValues();
  var gridForms = grid.getRange(1, cols[0].col, lastScout, width).getFormulas();
  var moved = [];
  scouts.forEach(function (row) {
    for (var k = 0; k < width; k++) {
      var v = gridVals[row - 1][k], f = gridForms[row - 1][k];
      if (f || v === "" || v == null) continue;
      moved.push([iso(cols[k].date), names[row - 1], String(v), "Migré"]);
    }
  });
  var rows = existing.concat(moved);

  log.getRange(2, 1, PHX_ROWS, 8).clearContent();
  log.getRange(2, 1, PHX_ROWS, 1).setNumberFormat("yyyy-mm-dd");
  if (rows.length) {
    log.getRange(2, 1, rows.length, 3).setValues(rows.map(function (x) { return x.slice(0, 3); }));
    log.getRange(2, 8, rows.length, 1).setValues(rows.map(function (x) { return [x[3]]; }));
  }

  function L(c) { return String.fromCharCode(64 + c); }
  var G = "'" + PHX_GRID + "'";
  var forms = [];
  scouts.forEach(function (row) {
    var line = [];
    for (var k = 0; k < width; k++) {
      var cur = L(cols[k].col) + "$5", nxt = L(cols[k].col + 1) + "$5";
      line.push("=IFERROR(TEXTJOIN(\",\",TRUE,FILTER(Signatures!$C$2:$C,TRIM(Signatures!$B$2:$B)=TRIM($B" + row + ")," +
        "Signatures!$A$2:$A>=" + cur + ",Signatures!$A$2:$A<" + nxt + ")),\"\")");
    }
    grid.getRange(row, cols[0].col, 1, width).setFormulas([line]);
  });

  // ── 3. Signatures formulas and drop-down ──
  var lf = [];
  for (var i = 2; i <= PHX_ROWS + 1; i++) {
    lf.push([
      "=IF(B" + i + "=\"\",\"\",IFERROR(INDEX(" + G + "!$A$1:$A$" + lastScout + ",MATCH(TRIM(B" + i + "),ARRAYFORMULA(TRIM(" + G + "!$B$1:$B$" + lastScout + ")),0)),\"?\"))",
      "=IF(C" + i + "=\"\",\"\",LEN(C" + i + ")-LEN(SUBSTITUTE(C" + i + ",\",\",\"\"))+1)",
      "=IF(C" + i + "=\"\",\"\",PRODUCT(ARRAYFORMULA(IF((Multiplicateurs!$A$2:$A$100<>\"\")*((Multiplicateurs!$A$2:$A$100=D" + i + ")+(Multiplicateurs!$A$2:$A$100=\"Toutes\"))*(Multiplicateurs!$C$2:$C$100<=A" + i + ")*((Multiplicateurs!$D$2:$D$100=\"\")+(Multiplicateurs!$D$2:$D$100>=A" + i + ")),Multiplicateurs!$B$2:$B$100,1))))",
      "=IF(C" + i + "=\"\",\"\",E" + i + "*F" + i + ")"
    ]);
  }
  log.getRange(2, 4, PHX_ROWS, 4).setFormulas(lf).setFontColor("#666666");
  log.getRange(2, 2, PHX_ROWS, 1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInRange(grid.getRange(firstRow, 2, lastScout - firstRow + 1, 1), true)
      .setAllowInvalid(true).build());

  // ── 4. Site: Trophies from the multiplied points ──
  var site = ss.getSheetByName("Site");
  if (site) {
    var sv = site.getRange(1, 2, Math.min(site.getLastRow(), 30), 2).getValues();
    sv.forEach(function (v, idx) {
      var name = String(v[0]).trim();
      if (!/^(Grizzly|Condor|Espadon|Guepard)$/i.test(name)) return;
      site.getRange(idx + 1, 3).setFormula(
        "=100*LN(1+MIN(SUMIF(Signatures!$D:$D,\"" + name + "\",Signatures!$G:$G)/$C$2,1)*$C$2)/LN(1+$C$2)");
    });
  }

  // ── 5. Multiplicateurs: text dates → real dates ──
  var mult = ss.getSheetByName("Multiplicateurs");
  if (mult && mult.getLastRow() > 1) {
    var mr = mult.getRange(2, 3, mult.getLastRow() - 1, 2);
    var mv = mr.getValues().map(function (row) {
      return row.map(function (v) { return v instanceof Date ? iso(v) : String(v).trim(); });
    });
    mr.setNumberFormat("yyyy-mm-dd").setValues(mv); // text dates become real dates
  }

  // ── 6. Counts: COUNTA would count the grid's formula cells even when empty,
  // so count codes as "commas + 1" in non-empty cells only.
  function count(rng) { return "=SUMPRODUCT((LEN(" + rng + ")>0)*(LEN(" + rng + ")-LEN(SUBSTITUTE(" + rng + ",\",\",\"\"))+1))"; }
  var firstL = L(cols[0].col), lastL = L(cols[width - 1].col);
  scouts.forEach(function (row) { grid.getRange(row, 3).setFormula(count(firstL + row + ":" + lastL + row)); });
  famRows.forEach(function (fr, n) {
    var to = (n + 1 < famRows.length ? famRows[n + 1] : lastScout + 1) - 1;
    if (to <= fr) return;
    grid.getRange(fr, cols[0].col, 1, width).setFormulas([cols.map(function (o) {
      var cl = L(o.col); return count(cl + (fr + 1) + ":" + cl + to);
    })]);
    grid.getRange(fr, 3).setFormula("=SUM(C" + (fr + 1) + ":C" + to + ")");
  });

  // ── 7. Total row includes every family ──
  if (totalRow > 0) {
    var tot = [];
    for (var k2 = 0; k2 < width; k2++) {
      var cl = L(cols[k2].col);
      tot.push("=SUM(" + famRows.map(function (fr) { return cl + fr; }).join(",") + ")");
    }
    grid.getRange(totalRow, cols[0].col, 1, width).setFormulas([tot]);
  }

  SpreadsheetApp.flush();
  Logger.log("Terminé : " + moved.length + " cellules déplacées vers Signatures, " + scouts.length + " scouts, " + width + " colonnes.");
}
