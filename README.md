# Le Trône de Phoenixia

Leaderboard for the troop's 2026–2027 *cadre symbolique*: four families (patrols) compete for the throne of Phoenixia.
A plain static site (HTML, CSS and JS) with no build step and no server.

## Maintenance mode

In `config.js`, `MAINTENANCE: true` sends every visitor to `maintenance.html` ("Chers membres, le royaume est en cours de chargement, merci de patienter !"). Set it to `false` to show the real site. That is the only line to change.

## "Dernière modification" date

The line under the families shows when the scores last changed. A published sheet cannot say when it was edited, so the sheet stores the date itself: any row above the headers with a label like `Dernière mise à jour:` followed by a date (`2026-11-28 14:05`, or `28/11/2026 14:05`). The time is shown as written, with no time-zone conversion. If the sheet has no date, nothing is shown.

To stamp it automatically on every edit: in the sheet, **Extensions → Apps Script**, paste this and save. It writes the date into cells `B1:C1` of the published tab (here called `Site`):

```js
function onEdit(e) {
  var site = e.source.getSheetByName("Site");
  if (!site) return;
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm");
  site.getRange("B1").setValue("Dernière mise à jour:");
  site.getRange("C1").setNumberFormat("@").setValue(stamp); // "@" keeps it as plain text
}
```

Set the script's time zone under **Project Settings** so the time is right. Edits made by hand count; values changed only by a formula or an import do not.

## Updating the scores

**Option A: edit the JSON (the default).** Change the numbers in `data/patrols.json`, set `updated` to today's date, then commit.

**Option B: Google Sheets.** Make a sheet laid out like this:

| Famille   | townhall | trophies | esprit |
|-----------|----------|----------|--------|
| Grizzly | 12       | 8        | 20     |

Then go to File → Share → Publish to web, choose the tab, choose *CSV*, and paste the link into `SHEET_CSV_URL` in `config.js`.
The layout is forgiving: blank rows and columns are fine, and headers can use a criterion's id, label or one of its `aliases` (e.g. `TH`).
After that, edits in the sheet appear on the site within a few minutes (Google caches the published file).
If the sheet can't be reached, the site falls back to `data/patrols.json`.

## Signatures and Trophies multipliers (Google Sheets)

Signatures are logged in the **Signatures** tab, one row per scout per meeting:

| Date | Membre | Signatures | Famille | Nombre | Multiplicateur | Points | Note |
|---|---|---|---|---|---|---|---|
| 2026-12-05 | Peter Maalouf | SC8,9,B172.1 | *auto* | *auto* | *auto* | *auto* | |

You type **Date**, **Membre** (drop-down of the scouts), **Signatures** (the codes, as before) and an optional **Note**. The other columns are formulas:
- **Famille** comes from the scout's family in Trimestre 1;
- **Nombre** = number of codes (commas + 1);
- **Multiplicateur** = the multipliers running on that date for that family (see below), multiplied together;
- **Points** = Nombre × Multiplicateur.

**Trimestre 1** fills itself: each scout's cell for a meeting shows the codes logged between that column's date and the next one (dates in row 5; the date after the last column ends the trimester). So you still see at a glance who signs and who doesn't, and the counts work as before.

**Site** tab: Trophies = the family's *Points* (multipliers included) divided by its number of scouts, so patrol size doesn't matter. C5, dragged down to C8:
```
=SUMIF(Signatures!$D:$D,$B5,Signatures!$G:$G)/COUNTIFS('Trimestre 1'!$A:$A,$B5,'Trimestre 1'!$B:$B,"<>Patrouille*")
```
It is a plain number (no 0–100 scale): on the site the leading family's Trophies bar is full and the others are relative to it.

**Multiplicateurs** tab (typed by hand, real dates): `Famille | Facteur | Début | Fin | Note`. `Toutes` = every family; an empty end = no end; both dates included. A multiplier only counts for signatures logged with a date inside it. Don't delete a used row (that would change past points); to stop one early, change its end date.

**Badge on the site**: on the `Site` tab, F1 = `Multiplicateurs:` and G1 =
```
=IFERROR(TEXTJOIN("; ",TRUE,FILTER(Multiplicateurs!A2:A&" x"&Multiplicateurs!B2:B&" ("&TEXT(Multiplicateurs!C2:C,"yyyy-mm-dd")&" → "&IF(Multiplicateurs!D2:D="","…",TEXT(Multiplicateurs!D2:D,"yyyy-mm-dd"))&")",Multiplicateurs!A2:A<>"")),"")
```
The site shows a blinking `×2` next to Trophies while a family's multiplier runs (criterion with `"multiplied": true` in `data/patrols.json`).

**Duplicate codes**: two extra columns in Signatures flag a code logged twice for the same scout (on any date). Shorthand is expanded first: `SC8,9` = SC8, SC9; `B210.6,7` = B210.6, B210.7.
- I1 `Codes`, I2:
```
=MAP(C2:C2001,LAMBDA(raw,IF(raw="","",IFERROR(TEXTJOIN(",",TRUE,SCAN("",SPLIT(UPPER(SUBSTITUTE(raw," ","")),","),LAMBDA(prev,tok,IF(REGEXMATCH(TO_TEXT(tok),"^[A-Z]"),TO_TEXT(tok),IFERROR(REGEXEXTRACT(prev,"^(.*?)\d+$"),"")&TO_TEXT(tok))))),raw))))
```
- J1 `Doublon`, J2:
```
=MAP(B2:B2001,I2:I2001,LAMBDA(who,list,IF(list="","",IFERROR(TEXTJOIN(", ",TRUE,FILTER(SPLIT(list,","),MAP(SPLIT(list,","),LAMBDA(code,SUMPRODUCT((TRIM(B2:B2001)=TRIM(who))*(LEN(",,"&SUBSTITUTE(I2:I2001,",",",,")&",,")-LEN(SUBSTITUTE(",,"&SUBSTITUTE(I2:I2001,",",",,")&",,",","&code&",","")))/LEN(","&code&","))>1)))),""))))
```
- Format → Conditional formatting on `A2:J2001`, custom formula `=$J2<>""`, red fill: both rows of a duplicate turn red.

**One-time setup**: `sheet/setup-signatures.gs` sets all of this up in the Google Sheet (dates row, formulas, moving the codes already typed in Trimestre 1 into Signatures, Site formulas). In the sheet: Extensions → Apps Script → new file → paste → save → run `phxSetupSignatures`. It can be run again safely. Undo with File → Version history. After that, the script is not needed.

## Settings (in `data/patrols.json`)

- `throne`: the family sitting on the throne (e.g. `"Condor"`), or `null` to keep it empty. It is set by hand on purpose: the throne goes to the family that completes all its stats.
- `ranking`: `"total"` or `"average"` of the criteria that are not locked.
- `patrols[].color` and `patrols[].accent`: the family's two colours (hex). `color` is the main one (shield, bars, top of its flag); `accent` is the second (shield cross, bars, bottom of its flag). Avoid pure `#000`/`#fff`: a near-black like `#26262c` and an off-white like `#f2f1ec` keep outlines and bar dividers visible.
- `patrols[].image`: picture for each family's card (e.g. `images/phoenixia.jpg`). Square works best; it replaces the pixel knight on the family's card once the file exists.
- `criteria[].scale` (optional): `"log"` makes a bar rise quickly at first and slow down later, so the first points already show. Only the bar changes, never the points or the ranking.
- `criteria[].max` (optional): the score that fills a bar completely, e.g. `"max": 100`. Without it, the family with the best score in that criterion has a full bar and the others are relative to it.
- `criteria`: set `"locked": false` and give a new `label` to reveal criterion 4 or 5. Locked criteria never count toward the ranking.
- Family names in the sheet must match the names in `data/patrols.json`, because that is how each family keeps its picture.

## Running locally

`fetch()` doesn't work on `file://`, so serve the folder instead:

```bash
python3 -m http.server 8000
```

## Hosting

Any static host works. With GitHub Pages: Settings → Pages → deploy from branch, then add a `CNAME` file containing your domain and point the domain's DNS at GitHub.

## Design guidelines

UI follows the Vercel Web Interface Guidelines; the skill is vendored in `.claude/skills/web-design-guidelines`.

## Fonts

Text uses Pixelify Sans (Google Fonts) at normal weight. Digits use a small self-hosted subset of VT323 (`fonts/digits.woff2`, SIL Open Font License 1.1) because Pixelify Sans digits are easy to mix up (5/S, 2/Z, 6/8).
