# Douze Points: a Eurovision voting game

A dependency-free browser game built around the Eurovision Song Contest
scoreboard. Pick a country and play it season after season. Juries
remember who voted for them, neighbours stick together, and every twelve
you hand out is a favour someone may return next year.

## Playing

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

There's no build step. Your career saves automatically in the browser, so
you can close the tab and pick up where you left off.

### A season

1. **Campaign.** You get three moves:
   - **Studio session**: makes the song stronger (up to twice a season).
   - **Charm offensive**: a big goodwill boost with one country.
   - **Promo tour**: a smaller boost with every country in a region.
2. **Grand Final, jury vote.** All 26 juries award 1–8, 10 and 12 points.
   When your own jury is up, the show pauses and **you** pick where your
   points go. Reward allies so they return the favour, or keep points away
   from the countries you're racing.
3. **Televote.** Public points are revealed one country at a time, from
   last place after the juries up to first.
4. **Results.** Your placing, your biggest supporters, who warmed to you,
   and your career history.

You can also **just watch a show** without a country of your own.

### How the memory works

Every country keeps a goodwill score towards every other country:

| Source | Effect |
| --- | --- |
| Neighbours, shared language, diaspora | Start with goodwill (+6) |
| Receiving jury points | Big goodwill boost for whoever gave them |
| Giving jury points | Small boost for the receiver (voting habit) |
| Receiving televote points | Smaller boost for the giving country |
| Charm offensive / promo tour | Boosts towards you |
| A new season | Everything fades about 40% back towards the baseline |

Goodwill feeds into how juries (lightly) and televoters (heavily) rank
songs, so alliances you build carry over for a few seasons. Armenia and
Azerbaijan never exchange points.

## Controls during the show

| Control | Action |
| --- | --- |
| **Next** / <kbd>Space</kbd> | Advance one beat |
| **Autoplay** / <kbd>A</kbd> | Run the show by itself (it pauses for your jury) |
| **Speed** | Slow, Normal or Fast |

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Screens and overlays |
| `styles.css` | Visual design and animations |
| `app.js` | Game state, memory model, vote generation, scoreboard animation |
| `fonts/` | Big Shoulders Display and Instrument Sans (SIL Open Font License) |
| `tools/build_single_file.py` | Bundles everything into one self-contained HTML file |
