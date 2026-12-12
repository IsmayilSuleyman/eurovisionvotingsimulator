---
name: verify
description: Build/launch/drive recipe for verifying changes to Douze Points (static Eurovision voting game).
---

# Verifying Douze Points

Static site with no dependencies. You verify it in the browser.

## Launch

```sh
python3 -m http.server 8765   # serve repo root
```

## Drive (headless Chromium via Playwright)

- Install `playwright` via npm in a scratch dir. On the remote runner, launch with
  `chromium.launch({ executablePath: "/opt/pw-browsers/chromium" })`.
  Do NOT run `playwright install`.
- Clear `localStorage` first (`page.evaluate(() => localStorage.clear())` + reload).
  The career save otherwise changes which title buttons exist.
- Flow: title "Start a career" → `.country-btn` → pre-season standings (`#preTable`, `#preGo`)
  → line-up announcements (`#lineupBoosts` shake-up)
  (`#screen-lineup`, `.tile`, `#lineupCount`, `#lineupGo`; tiles flip over ~3s)
  → campaign (`#actionList [data-action]` buy buttons, `#sel-charm`, `#sel-tour`,
  `#budgetTable`) → `#toFinal` → semi 1 & 2 (`#semiNext`, `#semiAll`, `#semiScores`,
  `.semi-card.qualified/.out`) → final (`#btnNext`, `#btnAuto`, `#btnSkip`,
  `#speedSelect`) → picker on your jury's turn (`#picker`, `.pick`, `#pickAuto`,
  `#pickGo`) → `#winner` → `#winnerGo` → results (`#hostPick` if you won,
  `#resNext` starts the next season at the line-up).
- Game state is reachable from `page.evaluate` (`career`, `week`, `show` are
  top-level `let`s), e.g. force a win by raising `career.current.quality[career.player]`.
- "Just watch a contest" = spectate mode (no campaign, no picker, no save).

## Invariants worth checking

- At the end of a show, the sum of all `.row .score` = voters × 116
  (voters × 58 pts × 2 phases; voters = `show.voterOrder.length`, i.e. this season's participants).
- Rows are sorted descending (sort rects by x, then y).
- Season 2 picker shows `.pick small.owed` ("Gave you N last season").
- Reload mid-campaign → "Continue" keeps the money already spent.
- At 400px wide the board is one column with no horizontal scroll.

## Gotchas

- Anything with `data-country` opens the stats card (`#countryCard`, `#ccClose`, Esc).
  The card covers the page, so close it before clicking other controls.

- Overlays use the `hidden` attribute. CSS must keep `.overlay[hidden] { display: none; }`,
  or a fixed overlay swallows every click.
- Rows move via `transform` transitions (~0.75s). Wait before asserting positions.
- The first picker card is focused on open, so a Space press picks it
  (native button behaviour, not a bug).
- `tools/build_single_file.py <out.html>` makes the single-file artifact build.
