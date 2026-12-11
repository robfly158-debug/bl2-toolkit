# BL2 Toolkit

A Borderlands 2 save/profile editor — one shared engine (`web/core.js`), three ways to run it:

- **Web** — static HTML/JS, no install, works in any modern browser. Deployed automatically to GitHub Pages (see the repo's "Deployments" / Pages settings for the live URL once the first `pages.yml` run finishes).
- **Windows** — the same web app wrapped in Electron, built as a portable `.exe` by GitHub Actions on every push (Actions tab → latest "Build Windows" run → Artifacts, or attach to a Release).
- **Android** — the same web app wrapped in Capacitor, built as an installable `.apk` by GitHub Actions on every push (Actions tab → latest "Build Android" run → Artifacts).

## Structure

- `web/` — the editor itself: `index.html`, `app.js`, `core.js`, `data.js`, `guns.js`, `builder.js`, `pnames.js`, `pako.min.js` (vendored zlib). Open `web/index.html` directly in a browser, or serve the folder — no build step needed.
- `windows/` — Electron wrapper (`main.js`, `package.json`) that loads `web/` in a native window.
- `android/` — Capacitor wrapper (`package.json`, `capacitor.config.json`) that loads `web/` in a native WebView.
- `tools/edit_save.js` — headless Node script that drives `web/core.js` directly (no browser needed) for scripted save/profile edits.
- `.github/workflows/` — CI: `build-windows.yml` and `build-android.yml` produce the `.exe`/`.apk`; `pages.yml` deploys `web/` to GitHub Pages.

## Building locally

```bash
# Windows (needs Node.js)
cd windows && npm install && npm run build   # outputs a portable .exe in windows/dist

# Android (needs Node.js + Android SDK/Gradle)
cd android && npm install && npx cap add android && npx cap sync android
cd android && ./gradlew assembleDebug         # outputs app/build/outputs/apk/debug/*.apk
```

Or just push to `main` — the included GitHub Actions workflows build both automatically and attach the artifacts to the run.

## Advanced: raw save-field browser

The Save tab's named fields (level, XP, currency, ammo, items...) are a
thin, verified view over specific protobuf field numbers. Real in-game
state nobody's modeled yet — challenges, missions, fast-travel unlocks,
echo logs, vehicle customization — lives in fields with no friendly name.
Rather than guess at those (and risk a bad write), the Save tab has a
"Show advanced: all raw save fields" panel that lists every field the
parser decoded, lets you edit it directly (varint / hex / text), expand
`bytes` fields into their own sub-message recursively, and add brand-new
fields by number. No community BL2 save tool exposes this.

## Missions, Challenges, and JSON import/export

The Save tab now also has:

- **Missions** — every mission record (per playthrough), with status and
  level editable directly. Field numbers are verified against
  [apocalyptech/borderlands2](https://github.com/apocalyptech/borderlands2);
  the status code's in-game meaning isn't independently re-verified, so it's
  shown as a plain number rather than a guessed label.
- **Challenges** — decodes the packed challenge-stats binary blob (field 15)
  using the exact layout documented in that project's `challenges.py`, and
  lets you edit each challenge's current progress. Challenges are listed by
  numeric ID (no name database is bundled yet).
- **JSON import/export** — exports the save using the same field names as
  apocalyptech's own `--output json`, so it's diffable/editable against that
  tool's output. Items/weapons/bank entries round-trip losslessly but as raw
  base64 rather than that project's decomposed item-part fields (which would
  require pulling in their `item_header_sizes`/`item_sizes` bit-layout
  tables) — edit individual items on the Guns tab instead.

## Infinite-ammo / Overpower / max-capacity quick edits

- **Overpower level selector + gun scaling** — the OP level (0–10) field sets
  the save's actual "unlocked OP level" marker (verified against
  apocalyptech's `_set_overpowered_level`: a sentinel all-zero item entry in
  field 53 whose field 2 encodes `-(4 | (op << 8))`). A separate "Scale all
  guns/items to OP level" button sets every item/weapon's level to character
  level + OP level (e.g. level 1 + OP 10 → items at level 11), matching
  apocalyptech's `_set_item_level`. UVHM must already be unlocked in-game for
  OP levels to take effect — this tool doesn't touch the separate "unlocks"
  bitmask, since its bit layout isn't verified here.
- **Ammo pools** — each pool has its current amount and its own stored
  max-capacity level (independent bookkeeping from the Black Market SDU
  purchase counts). "Max" buttons set amount to ~1.1e9, in the range real
  heavily-modded "infinite ammo" saves use. On PS4, editable ammo amounts and
  capacity levels are limited to 100,000,000 and 6, respectively, based on a
  decrypted PS4 save sample; these input limits do not change the "Max" buttons.
- **Black Market SDUs** (field 36, fully verified packed-varint structure) —
  editable with no artificial cap. Vanilla in-game cap is 6 per weapon type;
  setting higher is a known way to push max ammo far beyond normal. A
  "Max out storage" button sets backpack/bank to their maximum (39/24) using
  the verified SDU-to-size formula from apocalyptech's `_set_backpack`/
  `_set_bank`.
- **Item "Field2 (raw)"** — field 53's sub-field 2 was previously mislabeled
  "Qty". It is not a real item quantity (BL2 items aren't stackable); its
  only confirmed purpose is the OP-level marker described above. It's now
  labeled honestly and left as a raw, unclamped editable number for advanced
  use rather than offered as a fake "infinite stack" feature.

## Headless save/profile editing

```bash
node tools/edit_save.js detect <file>                       # identify save platform
node tools/edit_save.js save <platform> <in.sav> <out.sav>  # scripted edits (ammo etc.)
node tools/edit_save.js profile <in.bin> <out.bin>          # scripted edits (badass rank etc.)
```
