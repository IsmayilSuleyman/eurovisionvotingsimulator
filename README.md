# Douze Points: a Eurovision voting game

A dependency-free browser game built around the Eurovision Song Contest.
Pick one of 50 countries and run its delegation season after season. Get through
the semi-final, spend your budget wisely, and build alliances, because
every country remembers who voted for it and who didn't.

## Playing

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

There's no build step. Your career saves automatically in the browser.

## A season

1. **Pre-season standings.** An all-time table of every country: wins,
   top fives, finals reached, average place, points and last year's result.
   Click any country, here or anywhere in the game, for its stats card: record,
   results by year, all-time supporters, friends and grudges, and this
   season's odds, budget and government backing.
2. **Who's coming?** Broadcasters announce one by one whether they'll
   compete. Each country's chance of entering comes from how many of the
   14 contests held from 2011 to 2025 it entered (2020 was cancelled).
   Luxembourg, back since 2024, rarely appears, while Sweden always does.
   Long-absent countries (Andorra, Monaco, Morocco) get a small chance of a
   surprise return. Russia and Belarus are excluded, as the EBU barred them.
   Each season also shakes things up at random: 2–4 competing countries get
   a boost (a viral hit, a star signing) and 2–4 a setback (the artist pulls
   out, a plagiarism row), which changes song strength and the odds.
   Weak government backing makes a withdrawal more likely. The host and
   your own country always compete, so picking an excluded country plays
   out as alternate history.
3. **Campaign.** Spend your delegation's budget on studio sessions,
   staging (which can flop), PR & social media (televote hype), the
   pre-party circuit, charm offensives and promo tours. Rival delegations
   spend their own budgets too, and the table shows what they bought.
4. **Semi-finals.** The Big Five (France, Germany, Italy, Spain, UK) and
   the host go straight to the final. Everyone else is drawn into two
   semis, and the top 10 of each qualify. Qualifiers are revealed
   envelope by envelope with scores hidden, like the real show, and move
   up into their own row of ten slots while the rest wait below. **Your
   country may not qualify.**
5. **Grand Final.** Up to 26 finalists, and every competing country votes.
   When your jury comes up, you hand out the points yourself, even if
   you didn't qualify.
6. **Results.** Placing, supporters, goodwill shifts, next year's funding,
   and the alliances and grudges forming across Europe. If you won, you
   choose next year's host city, slogan and stage look.

## The systems

### Memory (every country, not just yours)

| What happened | Effect on goodwill |
| --- | --- |
| Neighbours, shared language, diaspora | Start friendly |
| A country gave you jury points | You like it more (gratitude) |
| You gave a country points | You keep liking it a bit more (habit) |
| A country gave you televote points | You like it a bit more |
| A country could have voted for you but gave nothing | You like it less; more if it's a neighbour |
| Semi-final votes | Remembered at half strength |
| A new season | Memories fade about 40% back toward the baseline |

### Budgets and government backing

Each season's budget = the country's economic ceiling × government
backing × hype (last result, popularity, this year's buzz), cut by 20%
for the host because the broadcaster is paying for the show.

Government backing starts from a baseline with a reason (for example,
Melodifestivalen makes Sweden's SVT a big spender, Moldova withdrew in
2025 citing cost, and Azerbaijan has long used the contest as a showcase).
After each contest it shifts:

- **Results:** a win or a top five boosts funding. Finishing near the
  bottom or missing the final cuts it, and repeated misses bring scrutiny.
- **Hosting:** prestige goes up, but the delegation's budget is squeezed.
- **Thrift:** coming in well under budget earns some trust.
- **Politics:** a new government can swing support either way.
- **Over time**, backing drifts back toward each country's baseline.

### Odds and upsets

The full betting market is on the campaign screen (and the top ten on the
line-up), with decimal odds and win chances for every competing country.
It updates as you spend, with arrows showing how far each country has moved.
The bookmakers' odds are deliberately a little unreliable: they misjudge
songs and overrate PR hype. Every voter is fairly random (more so in the
Grand Final), and in both the semis and the final each act has a live
performance on the night that can soar or fall flat for all voters at once.
Over long simulations the bookmakers' favourite wins about 40% of finals
and finishes top three about 70% of the time, and about one semi-final
qualifier in eight is a surprise.

### More realism

- **Canada** joins the EBU and debuts in 2027.
- **Russia and Belarus** are excluded until 2030, then enter like anyone else.
- **Rivalries can thaw.** Armenia and Azerbaijan slowly warm to each other over
  the years, and charm offensives speed it up. Once the rivalry ends they can
  vote for each other, starting out cool.
- **The host is rarely backed** by viewers, and countries that won recently
  face "someone else's turn" fatigue.
- **Money has limits.** Repeat charm offensives and tours in the same season
  are worth less each time, and very large budgets count at half above a cap.
- **Unspent money carries over** to next season, up to one season's funding.
  Rival delegations decide whether to save or to spend a big pot.
- **Goodwill fades unevenly.** Grudges fade more slowly than favours, and
  countries you neither vote for nor court drift away from you faster.
- **A map of Europe** on the campaign screen is coloured by goodwill, budget
  or government backing.

### Hosting

The winner hosts the next contest and picks a city, a slogan and a stage
look, which re-colours the game. Each country has its own cities and
slogans. Slogans first used at real contests are included (e.g. Sweden's
"Come Together", Austria's "Building Bridges", Azerbaijan's
"Light Your Fire!"); the rest are written for the game. Season 1 is
Vienna 2026 under the real "United by Music" slogan.

## Controls during the final

| Control | Action |
| --- | --- |
| **Next** / <kbd>Space</kbd> | Advance one beat |
| **Autoplay** / <kbd>A</kbd> | Run the show by itself (it pauses for your jury) |
| **Skip the juries** | Jump to the televote (it stops at your jury) |
| **Speed** | Slow, Normal or Fast |

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Screens and overlays |
| `styles.css` | Visual design and animations |
| `app.js` | Game data and logic: participation, budgets, memory, voting, scoreboard |
| `fonts/` | Big Shoulders Display and Instrument Sans (SIL Open Font License) |

Map outlines come from [Natural Earth](https://www.naturalearthdata.com/) 1:50m
(public domain), inlined in `app.js`.

Flag artwork comes from [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons)
1.5.13 (MIT) and is inlined in `app.js`, with hand-drawn SVG fallbacks.
| `tools/build_single_file.py` | Bundles everything into one self-contained HTML file |
