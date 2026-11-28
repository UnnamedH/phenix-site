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
