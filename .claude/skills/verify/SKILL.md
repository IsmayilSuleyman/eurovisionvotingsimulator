---
name: verify
description: Build/launch/drive recipe for verifying changes to the Eurovision Voting Simulator (static web app).
---

# Verifying the Eurovision Voting Simulator

Static site — no build step, no dependencies. Surface is the browser.

## Launch

```sh
python3 -m http.server 8765   # serve repo root
```

## Drive (headless Chromium via Playwright)

- Install `playwright` via npm in a scratch dir; on the remote runner launch with
  `chromium.launch({ executablePath: "/opt/pw-browsers/chromium" })` —
  do NOT run `playwright install`.
- Key elements: `#btnNext` (Start/Next), `#btnAuto`, `#btnReset`,
  `#speedSelect`, `#phasePill`, `#votingCard`, `.row` (26 of them),
  `#winnerOverlay`, `#btnAgain`.

## Flows worth driving

1. Full show: click `#btnNext` until disabled (1 Start + 26×2 jury beats +
   26 televote beats = 79 clicks); winner overlay appears ~900ms after the
   last beat.
2. Invariants at the end: sum of all `.row .total` must be **3016**
   (26 voters × 58 pts × 2 phases); rows sorted descending by column
   (sort rects by x then y).
3. Reset mid-show → all totals back to 0, pill "Ready".
4. Autoplay on Fast → totals accumulate without clicks.
5. 480px viewport → rows form a single column.

## Gotchas

- `#winnerOverlay` uses the `hidden` attribute; CSS must keep
  `.winner-overlay[hidden] { display: none; }` or the fixed overlay
  silently swallows every click on the page.
- Rows are absolutely positioned and moved via `transform`; wait ~600ms
  after a beat before asserting positions (CSS transition).
