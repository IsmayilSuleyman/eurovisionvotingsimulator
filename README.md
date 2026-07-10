# Eurovision Voting Simulator 🎤

A dependency-free, single-page simulation of the Eurovision Song Contest
voting sequence, complete with an animated scoreboard.

## How it works

The show follows the modern two-phase Eurovision format:

1. **Jury voting** — each of the 26 participating countries awards
   1–8, 10 and 12 points to its ten favourite entries. The low points
   land on the board at once; the *douze points* get their own dramatic
   announcement.
2. **Televote** — aggregated public votes are revealed country by
   country, starting from the country in last place after the jury vote
   and working up to first, so the winner stays unknown until the very end.

Votes are generated fresh on every run from a hidden per-song "quality"
score, plus a dash of realism:

- **Friendly voting blocs** (Nordics, Baltics, Balkans, Greece–Cyprus,
  Iberia, Benelux, …) get a small jury bonus and a bigger televote bonus.
- **Rivals** (Armenia ↔ Azerbaijan) never exchange points.
- Juries are more orderly; the televote is noisier and more bloc-driven —
  so jury leaders can still be overtaken in the final reveal.

## Running it

No build step and no dependencies — just open the page:

```sh
open index.html          # macOS
xdg-open index.html      # Linux
```

or serve it locally:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Controls

| Control | Action |
| --- | --- |
| **Start / Next** (or <kbd>Space</kbd>) | Advance the show one beat |
| **Autoplay** (or <kbd>A</kbd>) | Let the show run itself |
| **Speed** | Slow / Normal / Fast autoplay pacing |
| **Reset** (or <kbd>R</kbd>) | New show with freshly generated votes |

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Scoreboard styling and animations |
| `app.js` | Vote generation, show state machine, board layout |
