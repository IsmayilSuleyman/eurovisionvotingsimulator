"use strict";

/* =============================================================
 * Douze Points — a Eurovision voting game
 *
 * Career loop (one season = one contest):
 *   campaign    -> spend the delegation's budget on song, staging, PR, goodwill
 *   semi-finals -> everyone except the Big Five and the host is
 *                  drawn into two semis; the top 10 of each qualify
 *   final       -> 26 finalists; all 38 countries vote. Juries first
 *                  (you hand out your own points), then the televote,
 *                  revealed last place to first
 *   results     -> placings, supporters, relationship shifts
 *
 * Memory: aff[voter][target] is how much `voter` likes `target`.
 * Points given are remembered by the receiver (gratitude) and the
 * giver (habit), and drift back to the neighbour baseline each
 * season, so favours count for a few years.
 * ============================================================= */

/* ---------------- world data ---------------- */

const COUNTRIES = [
  { code: "SE", name: "Sweden", region: "nordic" },
  { code: "NO", name: "Norway", region: "nordic" },
  { code: "DK", name: "Denmark", region: "nordic" },
  { code: "FI", name: "Finland", region: "nordic" },
  { code: "IS", name: "Iceland", region: "nordic" },
  { code: "EE", name: "Estonia", region: "nordic" },
  { code: "LV", name: "Latvia", region: "nordic" },
  { code: "LT", name: "Lithuania", region: "nordic" },
  { code: "GB", name: "United Kingdom", region: "west" },
  { code: "IE", name: "Ireland", region: "west" },
  { code: "FR", name: "France", region: "west" },
  { code: "BE", name: "Belgium", region: "west" },
  { code: "NL", name: "Netherlands", region: "west" },
  { code: "LU", name: "Luxembourg", region: "west" },
  { code: "DE", name: "Germany", region: "west" },
  { code: "CH", name: "Switzerland", region: "west" },
  { code: "AT", name: "Austria", region: "west" },
  { code: "AU", name: "Australia", region: "west" },
  { code: "IT", name: "Italy", region: "south" },
  { code: "SM", name: "San Marino", region: "south" },
  { code: "MT", name: "Malta", region: "south" },
  { code: "ES", name: "Spain", region: "south" },
  { code: "PT", name: "Portugal", region: "south" },
  { code: "GR", name: "Greece", region: "south" },
  { code: "CY", name: "Cyprus", region: "south" },
  { code: "IL", name: "Israel", region: "south" },
  { code: "UA", name: "Ukraine", region: "east" },
  { code: "PL", name: "Poland", region: "east" },
  { code: "CZ", name: "Czechia", region: "east" },
  { code: "SI", name: "Slovenia", region: "east" },
  { code: "HR", name: "Croatia", region: "east" },
  { code: "RS", name: "Serbia", region: "east" },
  { code: "AL", name: "Albania", region: "east" },
  { code: "RO", name: "Romania", region: "east" },
  { code: "MD", name: "Moldova", region: "east" },
  { code: "GE", name: "Georgia", region: "east" },
  { code: "AM", name: "Armenia", region: "east" },
  { code: "AZ", name: "Azerbaijan", region: "east" },
];

const REGIONS = {
  nordic: "Nordic & Baltic",
  west: "Western Europe & Australia",
  south: "Mediterranean",
  east: "Central & Eastern Europe",
};

// Geographic neighbours, shared language or large diasporas.
const NEIGHBOUR_PAIRS = (
  "SE-NO SE-FI SE-DK NO-FI NO-DK NO-IS DK-IS DK-DE FI-EE EE-LV LV-LT EE-LT " +
  "LT-PL PL-UA PL-DE PL-CZ CZ-DE CZ-AT DE-AT DE-CH DE-NL DE-BE DE-FR DE-LU " +
  "FR-BE FR-CH FR-IT FR-ES FR-LU BE-NL BE-LU LU-PT ES-PT IT-CH IT-AT IT-SM " +
  "IT-MT IT-AL IT-SI IT-RO ES-RO AT-CH AT-SI AT-HR SI-HR SI-RS HR-RS GB-IE " +
  "GB-AU GB-MT MT-AU GR-CY CY-IL GR-AL AL-CH RO-MD MD-UA UA-GE GE-AZ AM-FR " +
  "AM-GR AZ-UA"
).split(" ");

const RIVALS = [["AM", "AZ"]]; // never exchange points

const BIG_FIVE = ["FR", "DE", "IT", "ES", "GB"];
const FINALISTS = 26;
const QUALIFIERS_PER_SEMI = 10;

const POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1];

const TUNING = {
  neighbourBase: 0.6, // starting goodwill between neighbours
  decay: 0.6, // share of remembered goodwill kept each new season
  gratitude: 0.55, // receiver's goodwill gain per 12 jury points
  habit: 0.2, // giver's goodwill gain per 12 jury points
  teleGratitude: 0.22, // receiver's gain per 12 televote points
  semiWeight: 0.5, // semi-final votes are remembered at half strength
  snub: 0.08, // goodwill lost towards a country that could have voted for you and gave nothing
  neighbourSnub: 0.2, // ...more when that country is a neighbour
  affMin: -1,
  affMax: 2.5,
  charmGain: 0.55,
  tourGain: 0.25,
};

const SAVE_KEY = "douze-points-career-v3";

/* ---------------- participation & hosting ---------------- */

// Contests entered out of the 14 held 2011–2025 (2020 was cancelled).
// Each season a country enters with probability entries / 14; the
// host and the player's own country always take part.
const CONTESTS_COUNTED = 14;
const PARTICIPATION = {
  SE: 14, NO: 14, DK: 14, FI: 14, IS: 14, EE: 14, LV: 14, LT: 14,
  GB: 14, IE: 14, FR: 14, BE: 14, NL: 14, LU: 2, DE: 14, CH: 14, AT: 14, AU: 10,
  IT: 14, SM: 14, MT: 14, ES: 14, PT: 12, GR: 14, CY: 13, IL: 14,
  UA: 12, PL: 12, CZ: 10, SI: 14, HR: 12, RS: 14, AL: 14, RO: 11, MD: 13,
  GE: 14, AM: 12, AZ: 14,
};
// Of our 38, these sat out 2025, the season before the game starts.
const SAT_OUT_2025 = ["RO", "MD"];

// Host cities, slogans and the host's national colour scheme.
// Real slogans from past contests are listed first where a country has one.
const HOSTING = {
  SE: { cities: ["Stockholm", "Malmö", "Gothenburg"], slogans: ["Come Together", "We Are One", "United by Music"], look: ["#3AA0FF", "#FECC00"] },
  NO: { cities: ["Oslo", "Bergen", "Trondheim"], slogans: ["Share the Moment", "Northern Lights, Open Hearts", "Where the Fjords Sing"], look: ["#FF4D6A", "#6E8BFF"] },
  DK: { cities: ["Copenhagen", "Herning", "Aarhus"], slogans: ["#JoinUs", "Light the Harbour", "Hygge on Stage"], look: ["#FF4D5E", "#F4F4F4"] },
  FI: { cities: ["Helsinki", "Tampere", "Turku"], slogans: ["True Fantasy", "Midnight Sun", "Sound of a Thousand Lakes"], look: ["#6EA8FF", "#E8F0FF"] },
  IS: { cities: ["Reykjavík", "Kópavogur"], slogans: ["Fire and Ice", "From the Edge of the World", "Northern Voices"], look: ["#4D8DFF", "#FF5A6E"] },
  EE: { cities: ["Tallinn", "Tartu"], slogans: ["A Modern Fairytale", "The Singing Revolution", "Digital Hearts"], look: ["#3FA3FF", "#E8F0FF"] },
  LV: { cities: ["Riga", "Liepāja"], slogans: ["Magical Rendezvous", "Amber Lights", "Bridge of Songs"], look: ["#E05666", "#F2E6E8"] },
  LT: { cities: ["Vilnius", "Kaunas"], slogans: ["Hearts in Harmony", "Born to Sing", "Vilnius Calling"], look: ["#FDB913", "#2BD48A"] },
  GB: { cities: ["Liverpool", "London", "Glasgow", "Manchester"], slogans: ["United by Music", "Bring the House Down", "Sound of Togetherness"], look: ["#5B7CFF", "#FF4D64"] },
  IE: { cities: ["Dublin", "Cork", "Belfast"], slogans: ["Ceol le Chéile: Music Together", "Seven Wins and Counting", "Where the Craic Is"], look: ["#2FD38A", "#FF9A4D"] },
  FR: { cities: ["Paris", "Nice", "Lyon", "Marseille"], slogans: ["Liberté, Musique, Diversité", "Bonjour l'Europe", "Vive la Chanson"], look: ["#5B7CFF", "#FF4D5E"] },
  BE: { cities: ["Brussels", "Antwerp", "Ghent"], slogans: ["Unity in Diversity", "Small Country, Big Voices", "Rhythm of the Heart"], look: ["#FDDA24", "#FF4D5E"] },
  NL: { cities: ["Rotterdam", "Amsterdam", "Utrecht"], slogans: ["Open Up", "Light the Lowlands", "Let's Go Dutch"], look: ["#FF8A1F", "#5B8CFF"] },
  LU: { cities: ["Luxembourg City", "Esch-sur-Alzette"], slogans: ["Back Where It Began", "Small Heart, Big Stage", "The Grand Duchy Sings"], look: ["#51ADDA", "#FF4D5E"] },
  DE: { cities: ["Berlin", "Düsseldorf", "Hamburg", "Cologne"], slogans: ["Feel Your Heart Beat!", "Together We Rock", "Sound of Unity"], look: ["#FFCE00", "#FF4040"] },
  CH: { cities: ["Basel", "Geneva", "Zürich", "Lugano"], slogans: ["United by Music", "Where It All Began", "Peak Performance"], look: ["#FF4D3D", "#F4F4F4"] },
  AT: { cities: ["Vienna", "Innsbruck", "Graz"], slogans: ["United by Music", "Building Bridges", "Waltz Into the Future"], look: ["#FF4D5E", "#FFD0D5"] },
  AU: { cities: ["Sydney", "Melbourne"], slogans: ["G'day Europe", "Down Under, Up Front", "Southern Cross Sound"], look: ["#FFCD00", "#00C47A"] },
  IT: { cities: ["Turin", "Milan", "Rome", "Sanremo"], slogans: ["The Sound of Beauty", "La Dolce Voce", "Bella Musica"], look: ["#2BD47A", "#FF4D5E"] },
  SM: { cities: ["San Marino", "Serravalle"], slogans: ["Small Wonder", "The Oldest Republic Sings", "Titano Tonight"], look: ["#6CC6F0", "#E2B53C"] },
  MT: { cities: ["Valletta", "Ta' Qali"], slogans: ["Finally, Malta!", "Island of Song", "Mediterranean Hearts"], look: ["#FF4D5E", "#E6E6E6"] },
  ES: { cities: ["Madrid", "Barcelona", "Benidorm", "Seville"], slogans: ["¡Viva la Música!", "Feel the Fiesta", "One Rhythm"], look: ["#FFC400", "#FF4040"] },
  PT: { cities: ["Lisbon", "Porto"], slogans: ["All Aboard!", "Saudade and Sunshine", "Atlantic Hearts"], look: ["#2BD47A", "#FF4040"] },
  GR: { cities: ["Athens", "Thessaloniki"], slogans: ["Feel the Rhythm!", "Myth and Melody", "Odyssey of Sound"], look: ["#4D8DFF", "#E8F0FF"] },
  CY: { cities: ["Limassol", "Nicosia"], slogans: ["Island of Love", "Sun, Sea and Song", "Aphrodite's Stage"], look: ["#FF9A2E", "#8FCB7A"] },
  IL: { cities: ["Tel Aviv", "Jerusalem"], slogans: ["Dare to Dream", "Light Up the Night", "One Stage, Many Voices"], look: ["#4D7DFF", "#BFD0FF"] },
  UA: { cities: ["Kyiv", "Lviv", "Odesa"], slogans: ["Celebrate Diversity", "Awakening", "Brave Together"], look: ["#3D8BFF", "#FFD700"] },
  PL: { cities: ["Warsaw", "Kraków", "Gdańsk"], slogans: ["Melody Without Borders", "Wake the Dragon", "Sounds of Solidarity"], look: ["#FF4D6A", "#F4F4F4"] },
  CZ: { cities: ["Prague", "Brno", "Ostrava"], slogans: ["Hundred Spires, One Song", "Golden Prague", "Play It Loud"], look: ["#4D7DFF", "#FF4D55"] },
  SI: { cities: ["Ljubljana", "Maribor"], slogans: ["I Feel sLOVEnia", "Green Heart of Europe", "Alpine Echo"], look: ["#4D9BFF", "#FF4D55"] },
  HR: { cities: ["Zagreb", "Split", "Rijeka"], slogans: ["Full of Life", "Adriatic Nights", "Hearts of Gold"], look: ["#FF4D4D", "#6E7BFF"] },
  RS: { cities: ["Belgrade", "Novi Sad"], slogans: ["Confluence of Sound", "Rhythm of the Danube", "A Prayer for Europe"], look: ["#FF5A60", "#5B7FFF"] },
  AL: { cities: ["Tirana", "Durrës"], slogans: ["Go Your Own Way", "Eagle's Song", "Land of Voices"], look: ["#FF4040", "#FFB0B0"] },
  RO: { cities: ["Bucharest", "Cluj-Napoca"], slogans: ["Carpathian Echoes", "Rhapsody Romania", "Feel the Spirit"], look: ["#FCD116", "#5B7FFF"] },
  MD: { cities: ["Chișinău"], slogans: ["Epic Sax Nation", "Heart of the Vineyard", "Wine and Wonder"], look: ["#FFD200", "#4D7DFF"] },
  GE: { cities: ["Tbilisi", "Batumi"], slogans: ["Where Polyphony Lives", "Supra of Song", "Mountain Voices"], look: ["#FF4D4D", "#F4F4F4"] },
  AM: { cities: ["Yerevan", "Gyumri"], slogans: ["Ancient Land, New Voices", "Ararat Rising", "Rhythm of the Highlands"], look: ["#F2A800", "#4D6DFF"] },
  AZ: { cities: ["Baku", "Ganja"], slogans: ["Light Your Fire!", "Land of Fire", "Bridge Between Worlds"], look: ["#2FCBFF", "#5BD14A"] },
};

// Looks a host can choose instead of its own flag colours.
const STAGE_LOOKS = [
  { name: "Neon night", colors: ["#FF3E9A", "#8B6CFF"] },
  { name: "Glacier", colors: ["#7FE3FF", "#B7C4FF"] },
  { name: "Sunset strip", colors: ["#FF8A3D", "#FF4F8B"] },
  { name: "Golden hour", colors: ["#FFC23D", "#FFE6A0"] },
];

const FIRST_YEAR = 2026; // Season 1 = Vienna 2026, after Austria's 2025 win

/* ---------------- delegation money ---------------- */

// econ: the most (in €k) a fully backed, fully hyped delegation could
// get, set by the size and wealth of the broadcaster and country.
// gov: the government's/broadcaster's baseline appetite (0–1), and why.
// Each season appetite moves with results, hosting, thrift and politics,
// and drifts back toward this baseline over time.
const DELEGATIONS = {
  SE: { econ: 1600, gov: 0.85, why: "Melodifestivalen is a national institution, and SVT funds it accordingly." },
  NO: { econ: 1500, gov: 0.7, why: "Melodi Grand Prix is one of NRK's biggest nights; oil wealth helps." },
  DK: { econ: 1300, gov: 0.6, why: "DR backs it steadily, though patchy results limit enthusiasm." },
  FI: { econ: 1200, gov: 0.7, why: "UMK has become a hit, and recent near-wins keep YLE invested." },
  IS: { econ: 500, gov: 0.55, why: "RÚV is small, but Söngvakeppnin is a national event." },
  EE: { econ: 550, gov: 0.65, why: "Eesti Laul is a cultural fixture for ERR." },
  LV: { econ: 480, gov: 0.45, why: "LTV's budget is tight and finals have been rare." },
  LT: { econ: 550, gov: 0.55, why: "LRT keeps a loyal audience on a modest budget." },
  GB: { econ: 1500, gov: 0.6, why: "The BBC pays as a Big Five broadcaster but rarely chases results." },
  IE: { econ: 1000, gov: 0.45, why: "Seven wins, but a long slump has cooled RTÉ's enthusiasm." },
  FR: { econ: 1400, gov: 0.65, why: "France Télévisions treats it as cultural soft power." },
  BE: { econ: 1100, gov: 0.5, why: "VRT and RTBF take turns, so backing varies by year." },
  NL: { econ: 1300, gov: 0.6, why: "AVROTROS has invested heavily since the 2019 win." },
  LU: { econ: 700, gov: 0.5, why: "RTL is wealthy but cautious, having only just returned." },
  DE: { econ: 1500, gov: 0.55, why: "ARD pays big as a Big Five broadcaster; years of poor results keep it under pressure." },
  CH: { econ: 1400, gov: 0.6, why: "SRG SSR is wealthy, but the public is divided on the cost." },
  AT: { econ: 1200, gov: 0.6, why: "ORF is riding high after its 2025 win." },
  AU: { econ: 1400, gov: 0.85, why: "SBS sees it as a cultural bridge to Europe and a ratings win." },
  IT: { econ: 1500, gov: 0.8, why: "Sanremo makes picking the song a national event." },
  SM: { econ: 300, gov: 0.35, why: "SMRTV is one of Europe's smallest broadcasters." },
  MT: { econ: 450, gov: 0.7, why: "Eurovision is a national obsession, so Malta spends big for its size." },
  ES: { econ: 1400, gov: 0.65, why: "RTVE's Benidorm Fest revived interest after years of indifference." },
  PT: { econ: 900, gov: 0.5, why: "Festival da Canção is beloved, but RTP's budgets are lean." },
  GR: { econ: 900, gov: 0.6, why: "ERT backs it as a matter of national pride." },
  CY: { econ: 600, gov: 0.6, why: "CyBC spends big for its size, often hiring foreign songwriters." },
  IL: { econ: 1100, gov: 0.75, why: "KAN treats the contest as cultural diplomacy." },
  UA: { econ: 900, gov: 0.85, why: "Suspilne sees it as vital soft power at a critical time." },
  PL: { econ: 1100, gov: 0.5, why: "TVP's interest rises and falls with domestic politics." },
  CZ: { econ: 850, gov: 0.45, why: "ČT is still building a Eurovision habit." },
  SI: { econ: 600, gov: 0.45, why: "RTV SLO spends carefully and every entry is debated." },
  HR: { econ: 650, gov: 0.5, why: "Dora is popular, but HRT's funding is modest." },
  RS: { econ: 700, gov: 0.65, why: "RTS's national final is a big draw, and the 2007 win still matters." },
  AL: { econ: 500, gov: 0.55, why: "Festivali i Këngës is a national tradition on a small budget." },
  RO: { econ: 750, gov: 0.35, why: "TVR's money troubles have caused withdrawals before." },
  MD: { econ: 350, gov: 0.45, why: "TRM withdrew in 2025 citing costs." },
  GE: { econ: 500, gov: 0.55, why: "GPB backs it, but mixed results limit the money." },
  AM: { econ: 500, gov: 0.55, why: "AMPTV treats it as a showcase for Armenia abroad." },
  AZ: { econ: 1300, gov: 0.7, why: "İctimai has long spent heavily on Eurovision as a national showcase." },
};

// What a delegation can spend money on (costs in €k).
const ACTIONS = [
  { id: "studio", name: "Studio session", cost: 150, max: 2, copy: "Re-record and polish the song. Lifts it with juries and viewers alike." },
  { id: "staging", name: "Staging", cost: 260, max: 2, copy: "Creative director, LED floor, pyro. A big show can soar, or fall flat." },
  { id: "pr", name: "PR & social media", cost: 180, max: 3, copy: "Press, TikTok and fan sites. Builds televote hype for this year." },
  { id: "preparty", name: "Pre-party circuit", cost: 160, max: 1, copy: "Sing at the fan pre-parties in Amsterdam, London and Madrid. A little goodwill everywhere." },
  { id: "charm", name: "Charm offensive", cost: 120, max: Infinity, target: "country", copy: "Court one country's broadcaster and press. Big goodwill boost with them." },
  { id: "tour", name: "Promo tour", cost: 220, max: Infinity, target: "region", copy: "Tour a region. A smaller boost with every competing country in it." },
];
const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

const money = (k) => (k >= 1000 ? `€${(k / 1000).toFixed(2).replace(/\.?0+$/, "")}M` : `€${Math.round(k)}k`);

const lookOptions = (host) => [{ name: "National colours", colors: HOSTING[host].look }, ...STAGE_LOOKS];

/* ---------------- helpers ---------------- */

const $ = (id) => document.getElementById(id);
const byCode = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));
const CODES = COUNTRIES.map((c) => c.code);
const NEIGHBOURS = new Set(
  NEIGHBOUR_PAIRS.flatMap((p) => {
    const [a, b] = p.split("-");
    return [`${a}-${b}`, `${b}-${a}`];
  })
);

const isNeighbour = (a, b) => NEIGHBOURS.has(`${a}-${b}`);
const areRivals = (a, b) =>
  RIVALS.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const nameOf = (c) => byCode[c].name;
const neighbourCount = (c) => CODES.filter((o) => isNeighbour(c, o)).length;
const isBigFive = (c) => BIG_FIVE.includes(c);
const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

/* ---------------- flags (inline SVG, 30x20) ---------------- */
// Emoji flags don't render on Windows, so every flag is drawn.

function stripes(colors, vertical, weights) {
  const w = weights || colors.map(() => 1);
  const total = w.reduce((a, b) => a + b, 0);
  let pos = 0;
  return colors
    .map((c, i) => {
      const size = ((vertical ? 30 : 20) * w[i]) / total;
      const r = vertical
        ? `<rect x="${pos}" y="0" width="${size + 0.05}" height="20" fill="${c}"/>`
        : `<rect x="0" y="${pos}" width="30" height="${size + 0.05}" fill="${c}"/>`;
      pos += size;
      return r;
    })
    .join("");
}

function nordic(bg, cross, inner) {
  let s = `<rect width="30" height="20" fill="${bg}"/>`;
  if (inner) {
    s += `<rect x="8" y="0" width="6" height="20" fill="${cross}"/><rect x="0" y="7" width="30" height="6" fill="${cross}"/>`;
    s += `<rect x="9.5" y="0" width="3" height="20" fill="${inner}"/><rect x="0" y="8.5" width="30" height="3" fill="${inner}"/>`;
  } else {
    s += `<rect x="9" y="0" width="4" height="20" fill="${cross}"/><rect x="0" y="8" width="30" height="4" fill="${cross}"/>`;
  }
  return s;
}

const plus = (cx, cy, size, w, color) =>
  `<rect x="${cx - w / 2}" y="${cy - size / 2}" width="${w}" height="${size}" fill="${color}"/>` +
  `<rect x="${cx - size / 2}" y="${cy - w / 2}" width="${size}" height="${w}" fill="${color}"/>`;

const UNION_JACK =
  `<rect width="30" height="20" fill="#012169"/>` +
  `<path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/>` +
  `<path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.4"/>` +
  `<rect x="12" y="0" width="6" height="20" fill="#fff"/><rect x="0" y="7" width="30" height="6" fill="#fff"/>` +
  `<rect x="13" y="0" width="4" height="20" fill="#C8102E"/><rect x="0" y="8" width="30" height="4" fill="#C8102E"/>`;

const FLAG_ART = {
  SE: nordic("#006AA7", "#FECC00"),
  NO: nordic("#BA0C2F", "#FFFFFF", "#00205B"),
  DK: nordic("#C8102E", "#FFFFFF"),
  FI: nordic("#FFFFFF", "#002F6C"),
  IS: nordic("#02529C", "#FFFFFF", "#DC1E35"),
  EE: stripes(["#0072CE", "#000000", "#FFFFFF"]),
  LV: stripes(["#9E3039", "#FFFFFF", "#9E3039"], false, [2, 1, 2]),
  LT: stripes(["#FDB913", "#006A44", "#C1272D"]),
  GB: UNION_JACK,
  IE: stripes(["#169B62", "#FFFFFF", "#FF883E"], true),
  FR: stripes(["#002395", "#FFFFFF", "#ED2939"], true),
  BE: stripes(["#000000", "#FDDA24", "#EF3340"], true),
  NL: stripes(["#AE1C28", "#FFFFFF", "#21468B"]),
  LU: stripes(["#EA141D", "#FFFFFF", "#51ADDA"]),
  DE: stripes(["#000000", "#DD0000", "#FFCE00"]),
  CH: `<rect width="30" height="20" fill="#DA291C"/>` + plus(15, 10, 12, 4, "#fff"),
  AT: stripes(["#ED2939", "#FFFFFF", "#ED2939"]),
  AU:
    `<rect width="30" height="20" fill="#012169"/>` +
    `<svg x="0" y="0" width="15" height="10" viewBox="0 0 30 20">${UNION_JACK}</svg>` +
    `<circle cx="7.5" cy="15" r="1.7" fill="#fff"/><circle cx="22.5" cy="4" r="0.9" fill="#fff"/>` +
    `<circle cx="26" cy="9" r="0.9" fill="#fff"/><circle cx="19.5" cy="9.5" r="0.9" fill="#fff"/>` +
    `<circle cx="22.5" cy="16" r="1" fill="#fff"/><circle cx="24" cy="12" r="0.5" fill="#fff"/>`,
  IT: stripes(["#009246", "#FFFFFF", "#CE2B37"], true),
  SM:
    stripes(["#FFFFFF", "#5EB6E4"]) +
    `<circle cx="15" cy="10" r="2.6" fill="#E2B53C" stroke="#FFFFFF" stroke-width="0.6"/>`,
  MT:
    stripes(["#FFFFFF", "#CF142B"], true) +
    `<rect x="2.2" y="2.2" width="3.4" height="3.4" fill="#C9C9C9" stroke="#CF142B" stroke-width="0.4"/>`,
  ES: stripes(["#AA151B", "#F1BF00", "#AA151B"], false, [1, 2, 1]),
  PT:
    `<rect width="12" height="20" fill="#006600"/><rect x="12" width="18" height="20" fill="#FF0000"/>` +
    `<circle cx="12" cy="10" r="3.6" fill="#FFE900"/><rect x="10.6" y="8.3" width="2.8" height="3.4" rx="0.6" fill="#FF0000" stroke="#fff" stroke-width="0.5"/>`,
  GR:
    Array.from({ length: 9 }, (_, i) =>
      `<rect x="0" y="${(i * 20) / 9}" width="30" height="${20 / 9 + 0.05}" fill="${i % 2 ? "#FFFFFF" : "#0D5EAF"}"/>`
    ).join("") +
    `<rect width="11.11" height="11.11" fill="#0D5EAF"/>` +
    `<rect x="4.44" width="2.22" height="11.11" fill="#fff"/><rect y="4.44" width="11.11" height="2.22" fill="#fff"/>`,
  CY:
    `<rect width="30" height="20" fill="#FFFFFF"/>` +
    `<ellipse cx="15" cy="8.6" rx="6.2" ry="2.5" transform="rotate(-10 15 8.6)" fill="#D57800"/>` +
    `<path d="M9.5 13.5Q15 17.2 20.5 13.5" stroke="#4E5B31" stroke-width="1.2" fill="none"/>`,
  IL:
    `<rect width="30" height="20" fill="#FFFFFF"/>` +
    `<rect y="2" width="30" height="3" fill="#0038B8"/><rect y="15" width="30" height="3" fill="#0038B8"/>` +
    `<path d="M15 6.4L18.2 12H11.8Z M15 13.6L11.8 8H18.2Z" stroke="#0038B8" stroke-width="0.8" fill="none"/>`,
  UA: stripes(["#0057B7", "#FFD700"]),
  PL: stripes(["#FFFFFF", "#DC143C"]),
  CZ: stripes(["#FFFFFF", "#D7141A"]) + `<path d="M0 0L15 10L0 20Z" fill="#11457E"/>`,
  SI:
    stripes(["#FFFFFF", "#005DA4", "#ED1C24"]) +
    `<path d="M6.5 3.6H11.5V8.2Q11.5 10.6 9 11.6Q6.5 10.6 6.5 8.2Z" fill="#005DA4" stroke="#ED1C24" stroke-width="0.5"/>` +
    `<path d="M7.2 9L8.3 7.4L9 8.4L9.7 7.4L10.8 9Z" fill="#fff"/>`,
  HR:
    stripes(["#FF0000", "#FFFFFF", "#171796"]) +
    `<rect x="12" y="5.5" width="6" height="7.5" fill="#fff" stroke="#171796" stroke-width="0.4"/>` +
    [0, 1, 2]
      .flatMap((r) => [0, 1, 2].map((c) => ((r + c) % 2 ? "" : `<rect x="${12 + c * 2}" y="${5.5 + r * 2.5}" width="2" height="2.5" fill="#FF0000"/>`)))
      .join(""),
  RS: stripes(["#C6363C", "#0C4076", "#FFFFFF"]),
  AL:
    `<rect width="30" height="20" fill="#E41E20"/>` +
    `<path d="M15 4.2L17 6.4L20.5 5.6L18.6 8.6L19.6 11.2L17 11L15.8 14.8L15 16L14.2 14.8L13 11L10.4 11.2L11.4 8.6L9.5 5.6L13 6.4Z" fill="#000"/>`,
  RO: stripes(["#002B7F", "#FCD116", "#CE1126"], true),
  MD:
    stripes(["#0046AE", "#FFD200", "#CC092F"], true) +
    `<ellipse cx="15" cy="10" rx="2.2" ry="3.2" fill="#B07E2B"/>`,
  GE:
    `<rect width="30" height="20" fill="#FFFFFF"/>` +
    plus(15, 10, 30, 3.2, "#FF0000") + // overflow is clipped by the SVG
    plus(7, 4.6, 3.4, 1.1, "#FF0000") + plus(23, 4.6, 3.4, 1.1, "#FF0000") +
    plus(7, 15.4, 3.4, 1.1, "#FF0000") + plus(23, 15.4, 3.4, 1.1, "#FF0000"),
  AM: stripes(["#D90012", "#0033A0", "#F2A800"]),
  AZ:
    stripes(["#00B5E2", "#EF3340", "#509E2F"]) +
    `<circle cx="14.2" cy="10" r="2.6" fill="#fff"/><circle cx="15" cy="10" r="2.1" fill="#EF3340"/>` +
    `<circle cx="17.6" cy="10" r="0.8" fill="#fff"/>`,
};

const flag = (code, size = "") =>
  `<span class="flag ${size}" role="img" aria-label="${esc(nameOf(code))} flag">` +
  `<svg viewBox="0 0 30 20" preserveAspectRatio="none" aria-hidden="true">${FLAG_ART[code]}</svg></span>`;

const CROWN_SVG =
  `<svg class="crown" viewBox="0 0 18 14" aria-hidden="true"><path fill="currentColor" d="M1 4l4 3 4-6 4 6 4-3-1.6 9H2.6z"/></svg>`;

/* ---------------- goodwill memory ---------------- */

const baseAff = (v, t) => (isNeighbour(v, t) ? TUNING.neighbourBase : 0);

function freshAff() {
  const aff = {};
  for (const v of CODES) {
    aff[v] = {};
    for (const t of CODES) if (v !== t) aff[v][t] = baseAff(v, t);
  }
  return aff;
}

function bumpAff(v, t, delta) {
  career.aff[v][t] = clamp(career.aff[v][t] + delta, TUNING.affMin, TUNING.affMax);
}

// Memories fade back toward the neighbour baseline each season.
function decayAff() {
  for (const v of CODES)
    for (const t of CODES) {
      if (v === t) continue;
      const b = baseAff(v, t);
      career.aff[v][t] = b + (career.aff[v][t] - b) * TUNING.decay;
    }
}

const goodwill = (aff) => Math.round(aff * 10);

// Write a set of votes into long-term goodwill for EVERY country.
// Each entry in `pool` remembers who voted for it (gratitude) and who
// could have but gave it nothing at all (a snub). Returns the points
// each country gave `who` (for the player's supporters list).
function rememberAwards(juryVotes, teleVotes, weight, who, pool) {
  const voters = new Set([...Object.keys(juryVotes), ...Object.keys(teleVotes)]);
  for (const v of voters) {
    const backed = new Set([...(juryVotes[v] || []), ...(teleVotes[v] || [])].map((a) => a.code));
    for (const t of pool) {
      if (t === v || areRivals(t, v) || backed.has(t)) continue;
      bumpAff(t, v, -weight * (isNeighbour(t, v) ? TUNING.neighbourSnub : TUNING.snub));
    }
  }

  const gave = {};
  for (const [v, awards] of Object.entries(juryVotes)) {
    for (const a of awards) {
      bumpAff(a.code, v, (weight * TUNING.gratitude * a.points) / 12);
      bumpAff(v, a.code, (weight * TUNING.habit * a.points) / 12);
      if (a.code === who) gave[v] = (gave[v] || 0) + a.points;
    }
  }
  for (const [v, awards] of Object.entries(teleVotes)) {
    for (const a of awards) {
      bumpAff(a.code, v, (weight * TUNING.teleGratitude * a.points) / 12);
      if (a.code === who) gave[v] = (gave[v] || 0) + a.points;
    }
  }
  return gave;
}

// Strongest and weakest pairings among `codes`, measured against the
// neighbour baseline so it reflects what has been remembered from voting.
function relationSummary(codes, n = 3) {
  const pairs = [];
  for (let i = 0; i < codes.length; i++)
    for (let j = i + 1; j < codes.length; j++) {
      const a = codes[i];
      const b = codes[j];
      if (areRivals(a, b)) continue;
      const v = (career.aff[a][b] - baseAff(a, b) + career.aff[b][a] - baseAff(b, a)) / 2;
      pairs.push({ a, b, v });
    }
  pairs.sort((x, y) => y.v - x.v);
  return {
    friends: pairs.slice(0, n).filter((p) => p.v > 0.08),
    feuds: pairs.slice(-n).reverse().filter((p) => p.v < -0.08),
  };
}

function relationList(list, cls) {
  return list
    .map(
      ({ a, b, v }) => `<li><span class="pair">${flag(a)}${flag(b)}</span><span>${esc(nameOf(a))} &amp; ${esc(nameOf(b))}</span>
        <span class="val ${cls}">${v > 0 ? "+" : "−"}${Math.abs(goodwill(v))}</span></li>`
    )
    .join("");
}

function mergeGave(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] || 0) + v;
  return out;
}

/* ---------------- persistence (best effort) ---------------- */

function saveCareer() {
  if (!career || !career.player) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(career));
  } catch (e) { /* storage unavailable: play continues unsaved */ }
}

function loadCareer() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    const valid =
      c && c.player && byCode[c.player] && c.aff && CODES.every((k) => c.aff[k]) &&
      (c.style || c.nextStyle) && c.gov && (!c.current || (c.current.participants && c.current.budget));
    return valid ? c : null;
  } catch (e) {
    return null;
  }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
}

/* ---------------- state ---------------- */

let career = null; // { player, season, aff, history, wins, lastGave, host, current }
let week = null; // this season's semis: { semis: [...], autos, finalists, gave }
let show = null; // the Grand Final in progress
let auto = false;
let autoTimer = null;

function newCareer(player) {
  career = {
    player,
    season: 0,
    aff: freshAff(),
    history: [],
    wins: 0,
    lastGave: {}, // code -> points that country gave the player last season
    host: "AT", // Austria won 2025, so Vienna hosts season 1
    // The real 2026 contest: Vienna, under the permanent "United by Music" slogan.
    nextStyle: { host: "AT", year: FIRST_YEAR, city: "Vienna", slogan: "United by Music", look: lookOptions("AT")[0] },
    style: null,
    usedSlogans: {},
    lastParticipants: CODES.filter((c) => !SAT_OUT_2025.includes(c)),
    gov: Object.fromEntries(CODES.map((c) => [c, DELEGATIONS[c].gov])),
    govTrend: Object.fromEntries(CODES.map((c) => [c, 0])),
    govNote: Object.fromEntries(CODES.map((c) => [c, DELEGATIONS[c].why])),
    outcomes: {}, // code -> { kind, place } from last season
    dnqStreak: Object.fromEntries(CODES.map((c) => [c, 0])),
    current: null,
  };
}

/* ---------------- funding ---------------- */

const OUTCOME_HYPE = { win: 1, top5: 0.85, top10: 0.65, final: 0.45, bottom: 0.3, dnq: 0.15, absent: 0.25 };

// Hype: last year's result, how much Europe likes you, and this year's buzz.
function hypeOf(c, buzz) {
  const last = career.outcomes[c] ? OUTCOME_HYPE[career.outcomes[c].kind] : 0.45;
  const others = CODES.filter((o) => o !== c);
  const avgAff = others.reduce((s, o) => s + career.aff[o][c], 0) / others.length;
  const popularity = clamp((avgAff + 0.2) / 1.0, 0, 1);
  return clamp(0.5 * last + 0.3 * popularity + 0.2 * (0.5 + buzz * 3), 0, 1);
}

function budgetOf(c, hype) {
  const hosting = c === career.host ? 0.8 : 1; // the broadcaster's money goes into the show
  const raw = DELEGATIONS[c].econ * (0.45 + 0.55 * career.gov[c]) * (0.6 + 0.8 * hype) * hosting;
  return Math.round(raw / 10) * 10;
}

// Spend money on one action for country `c`. Returns a message.
function buy(c, id, target) {
  const cur = career.current;
  const a = ACTION_BY_ID[id];
  const bought = cur.buys[c][id] || 0;
  if (bought >= a.max || cur.budget[c] - cur.spent[c] < a.cost) return null;
  cur.spent[c] += a.cost;
  cur.buys[c][id] = bought + 1;
  const name = nameOf(c);
  switch (id) {
    case "studio": {
      cur.quality[c] += 0.08 * (0.6 + Math.random() * 0.8);
      return { message: "Back from the studio: the song sounds bigger." };
    }
    case "staging": {
      const roll = Math.random();
      cur.quality[c] += 0.1 * (0.2 + roll * 1.4);
      return { message: roll < 0.3 ? "The new staging didn't quite land in rehearsals." : roll > 0.75 ? "The staging is the talk of the press centre!" : "The new staging looks solid." };
    }
    case "pr": {
      cur.teleBoost[c] += 0.07;
      return { message: `${name} is trending: the televote hype is building.` };
    }
    case "preparty": {
      const hit = field().filter((o) => o !== c);
      hit.forEach((o) => bumpAff(o, c, 0.1));
      return { message: "The pre-party crowds loved it.", bumped: hit };
    }
    case "charm": {
      bumpAff(target, c, TUNING.charmGain);
      return { message: `${nameOf(target)} loved the charm offensive.`, bumped: [target] };
    }
    case "tour": {
      const hit = field().filter((o) => byCode[o].region === target && o !== c);
      hit.forEach((o) => bumpAff(o, c, TUNING.tourGain));
      return { message: `The ${REGIONS[target]} tour played to ${hit.length} competing countries.`, bumped: hit };
    }
  }
  return null;
}

// Computer-run delegations spend their own budgets.
function aiSpend(c) {
  const cur = career.current;
  const thrifty = career.gov[c] < 0.45; // nervous paymasters: keep some back
  const weights = { studio: 3, staging: 2.5, pr: 2.5, preparty: 1, charm: 2, tour: 1.4 };
  for (let guard = 0; guard < 20; guard++) {
    if (Math.random() < (thrifty ? 0.18 : 0.07)) break; // saves the rest
    const left = cur.budget[c] - cur.spent[c];
    const options = ACTIONS.filter((a) => a.cost <= left && (cur.buys[c][a.id] || 0) < a.max);
    if (!options.length) break;
    let r = Math.random() * options.reduce((s, a) => s + weights[a.id], 0);
    const pick = options.find((a) => (r -= weights[a.id]) < 0) || options[0];
    let target;
    if (pick.id === "charm") {
      // Court someone already halfway friendly: the likeliest to pay back.
      const cands = field().filter((o) => o !== c && !areRivals(o, c)).sort((x, y) => career.aff[y][c] - career.aff[x][c]);
      target = cands[Math.min(cands.length - 1, 2 + Math.floor(Math.random() * 6))];
    }
    if (pick.id === "tour") target = Math.random() < 0.6 ? byCode[c].region : Object.keys(REGIONS)[Math.floor(Math.random() * 4)];
    buy(c, pick.id, target);
  }
}

// After the contest every government reassesses its delegation.
function reviewFunding(outcomes) {
  for (const c of CODES) {
    const base = DELEGATIONS[c].gov;
    const o = outcomes[c];
    const notes = [];
    let d = 0;
    const effect = { win: 0.15, top5: 0.08, top10: 0.04, final: 0, bottom: -0.04, dnq: -0.06, absent: 0 }[o.kind];
    d += effect;
    if (o.kind === "win") notes.push([0.15, "Winning made it a national triumph, and ministers want more of it."]);
    if (o.kind === "top5") notes.push([0.08, "A top-five finish was great publicity, so funding is up."]);
    if (o.kind === "top10") notes.push([0.04, "A solid top-ten result keeps the money flowing."]);
    if (o.kind === "bottom") notes.push([0.04, "Finishing near the bottom raised questions about value for money."]);
    if (o.kind === "dnq") {
      career.dnqStreak[c] += 1;
      if (career.dnqStreak[c] >= 2) {
        d -= 0.05;
        notes.push([0.11, `After missing the final ${career.dnqStreak[c]} years running, the budget is under scrutiny.`]);
      } else notes.push([0.06, "Missing the final disappointed the broadcaster's board."]);
    } else if (o.kind !== "absent") career.dnqStreak[c] = 0;

    const cur = career.current;
    if (o.kind !== "absent" && cur.budget[c]) {
      const unspent = 1 - cur.spent[c] / cur.budget[c];
      d += 0.08 * Math.max(0, unspent - 0.3); // only real thrift is noticed
      if (unspent > 0.35) notes.push([0.03, "The delegation came in under budget, which ministers liked."]);
    }
    if (c === career.host) {
      d += 0.05;
      notes.push([0.2, "Hosting next year brings prestige, but much of the broadcaster's money goes into the show."]);
    }
    if (Math.random() < 0.22) {
      const swing = (Math.random() < 0.5 ? -1 : 1) * (0.06 + Math.random() * 0.1);
      d += swing;
      notes.push([Math.abs(swing) + 0.02, swing > 0 ? "A new government sees the contest as good for the country's image." : "A new government wants to cut spending on entertainment."]);
    }
    d += (base - career.gov[c]) * 0.2; // memories of good and bad years fade
    career.gov[c] = clamp(career.gov[c] + d, 0.1, 1);
    career.govTrend[c] = d;
    notes.sort((x, y) => y[0] - x[0]);
    career.govNote[c] = notes.length ? notes[0][1] : DELEGATIONS[c].why;
  }
}

const govLabel = (g) => (g >= 0.8 ? "Very high" : g >= 0.62 ? "High" : g >= 0.45 ? "Moderate" : g >= 0.3 ? "Low" : "Very low");
const trendArrow = (d) => (d > 0.02 ? `<span class="up">▲</span>` : d < -0.02 ? `<span class="down">▼</span>` : `<span class="flat">–</span>`);

// The host's pick of city, slogan and look for its contest.
function pickStyle(host, year) {
  const h = HOSTING[host];
  const used = career.usedSlogans[host] || [];
  const fresh = h.slogans.filter((s) => !used.includes(s));
  const pool = fresh.length ? fresh : h.slogans;
  const looks = lookOptions(host);
  return {
    host,
    year,
    city: h.cities[Math.floor(Math.random() * h.cities.length)],
    slogan: pool[Math.floor(Math.random() * pool.length)],
    look: Math.random() < 0.6 ? looks[0] : looks[1 + Math.floor(Math.random() * STAGE_LOOKS.length)],
  };
}

function applyTheme(style) {
  const root = document.documentElement.style;
  if (!style) {
    root.removeProperty("--host-a");
    root.removeProperty("--host-b");
    return;
  }
  root.setProperty("--host-a", style.look.colors[0]);
  root.setProperty("--host-b", style.look.colors[1]);
}

const field = () => career.current.participants;
const seasonLabel = () => `${career.style.year} &middot; ${esc(career.style.city)}`;

function startSeason() {
  if (career.season > 0) decayAff();
  career.season += 1;

  career.style = career.nextStyle || pickStyle(career.host, FIRST_YEAR + career.season - 1);
  career.nextStyle = null;
  career.usedSlogans[career.style.host] = [...(career.usedSlogans[career.style.host] || []), career.style.slogan];
  applyTheme(career.style);

  // Who enters this year, based on how often each country took part recently.
  const before = new Set(career.lastParticipants);
  // Weak government backing makes a withdrawal more likely ("for financial reasons").
  const fundingFactor = (c) => (career.gov[c] < 0.3 ? 0.55 : career.gov[c] < 0.4 ? 0.85 : 1);
  const participants = CODES.filter(
    (c) =>
      c === career.host || c === career.player ||
      Math.random() < (PARTICIPATION[c] / CONTESTS_COUNTED) * fundingFactor(c)
  );
  const entered = new Set(participants);
  const announcements = CODES.map((c) => ({
    code: c,
    status: !entered.has(c) ? "withdraws" : before.has(c) ? "confirmed" : "returns",
  }));
  career.lastParticipants = participants;

  const quality = {};
  const buzz = {};
  for (const c of CODES) {
    quality[c] = Math.pow(Math.random(), 1.3) + 0.15;
    buzz[c] = (Math.random() - 0.5) * 0.3; // bookmakers' noise
  }

  const startAff = {};
  if (career.player) for (const c of CODES) if (c !== career.player) startAff[c] = career.aff[c][career.player];

  career.current = {
    quality,
    buzz,
    participants,
    announcements,
    hype: {},
    budget: {},
    spent: {},
    buys: {},
    teleBoost: {},
    startAff,
    log: [],
  };
  const cur = career.current;
  for (const c of CODES) {
    cur.hype[c] = hypeOf(c, buzz[c]);
    cur.budget[c] = participants.includes(c) ? budgetOf(c, cur.hype[c]) : 0;
    cur.spent[c] = 0;
    cur.buys[c] = {};
    cur.teleBoost[c] = 0;
  }
  // Rival delegations spend first; you plan your campaign knowing the odds.
  for (const c of participants) if (c !== career.player) aiSpend(c);
  week = null;
  show = null;
  saveCareer();
}

const autoQualifiers = () => [...new Set([...BIG_FIVE.filter((c) => field().includes(c)), career.host])];
const routeOf = (c) =>
  isBigFive(c) ? "Big Five" : c === career.host ? "Host" : "Semi-final";

/* ---------------- vote generation ---------------- */

function rankedFor(voter, mode, pool) {
  const { quality, teleBoost } = career.current;
  const tele = mode === "tele";
  return pool
    .filter((t) => t !== voter && !areRivals(voter, t))
    .map((t) => {
      const aff = career.aff[voter][t];
      const score = tele
        ? quality[t] * (0.5 + Math.random()) + 0.5 * aff + teleBoost[t] + Math.random() * 0.4
        : quality[t] * (0.7 + Math.random() * 0.6) + 0.28 * aff + Math.random() * 0.22;
      return { code: t, score };
    })
    .sort((a, b) => b.score - a.score);
}

const toAwards = (ranked) =>
  ranked.slice(0, POINTS.length).map((e, i) => ({ code: e.code, points: POINTS[i] }));

function sortByScore(codes, scores) {
  return codes.slice().sort((a, b) => {
    const sa = scores[a];
    const sb = scores[b];
    return sb.total - sa.total || sb.tele - sa.tele || nameOf(a).localeCompare(nameOf(b));
  });
}

/* ---------------- semi-finals ---------------- */

function runSemi(index, members, guestVoters) {
  const voters = [...members, ...guestVoters];
  const scores = Object.fromEntries(members.map((c) => [c, { jury: 0, tele: 0, total: 0 }]));
  const juryVotes = {};
  const teleVotes = {};
  for (const v of voters) {
    juryVotes[v] = toAwards(rankedFor(v, "jury", members));
    teleVotes[v] = toAwards(rankedFor(v, "tele", members));
    for (const a of juryVotes[v]) { scores[a.code].jury += a.points; scores[a.code].total += a.points; }
    for (const a of teleVotes[v]) { scores[a.code].tele += a.points; scores[a.code].total += a.points; }
  }
  const ranking = sortByScore(members, scores);
  // With heavy withdrawals a semi could be tiny; someone always goes out.
  const q = Math.min(QUALIFIERS_PER_SEMI, members.length - 1);
  const qualifiers = ranking.slice(0, q);
  return {
    index,
    q,
    members,
    guestVoters,
    scores,
    ranking,
    qualifiers,
    revealOrder: shuffle(qualifiers), // envelopes come out in random order
    revealed: 0,
    showScores: false,
    juryVotes,
    teleVotes,
  };
}

function startWeek() {
  const autos = autoQualifiers();
  const pool = shuffle(field().filter((c) => !autos.includes(c)));
  const half = Math.ceil(pool.length / 2);
  const draws = [pool.slice(0, half), pool.slice(half)];
  // Each auto-qualifier votes in one of the semis, alternating.
  const guests = [[], []];
  shuffle(autos).forEach((c, i) => guests[i % 2].push(c));

  week = { autos, semis: draws.map((m, i) => runSemi(i, m, guests[i])), current: 0, gave: {} };
  week.finalists = [...autos, ...week.semis.flatMap((s) => s.qualifiers)];

  // Semi votes are remembered too, at half strength.
  for (const s of week.semis) {
    const gave = rememberAwards(s.juryVotes, s.teleVotes, TUNING.semiWeight, career.player, s.members);
    week.gave = mergeGave(week.gave, gave);
  }
}

function playerSemi() {
  return week.semis.find((s) => s.members.includes(career.player)) || null;
}

/* ---------------- screens ---------------- */

function showScreen(name) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === `screen-${name}`));
  window.scrollTo(0, 0);
  if (name !== "show") stopAuto();
  if (name === "show") requestAnimationFrame(() => layoutBoard(true));
}

function setStatus(parts) {
  $("statusLine").innerHTML = parts
    .filter(Boolean)
    .map((p) => (typeof p === "string" ? `<span>${p}</span>` : `<span class="status-chip ${p.cls || ""}">${p.text}</span>`))
    .join("");
}

const youChip = () => (career.player ? { text: nameOf(career.player), cls: "you" } : "Spectating");

/* ---------------- title ---------------- */

function renderTitle() {
  const saved = loadCareer();
  applyTheme(saved && saved.style);
  const actions = $("titleActions");
  actions.innerHTML = "";
  if (saved) {
    const needsNewSeason = !saved.current || saved.current.finished;
    const btn = document.createElement("button");
    btn.className = "btn btn-primary";
    btn.type = "button";
    btn.innerHTML = `Continue as ${esc(nameOf(saved.player))} &middot; Season ${saved.season + (needsNewSeason ? 1 : 0)}`;
    btn.addEventListener("click", () => {
      career = saved;
      if (needsNewSeason) startSeason();
      if (needsNewSeason) openLineup(); else openCampaign();
    });
    actions.appendChild(btn);
  }
  const fresh = document.createElement("button");
  fresh.className = saved ? "btn" : "btn btn-primary";
  fresh.type = "button";
  fresh.textContent = saved ? "New career" : "Start a career";
  fresh.addEventListener("click", openSelect);
  actions.appendChild(fresh);

  const watch = document.createElement("button");
  watch.className = "btn btn-ghost";
  watch.type = "button";
  watch.textContent = "Just watch a contest";
  watch.addEventListener("click", startSpectate);
  actions.appendChild(watch);

  setStatus([]);
  showScreen("title");
}

/* ---------------- country select ---------------- */

function openSelect() {
  const grid = $("countryGrid");
  grid.innerHTML = "";
  for (const c of COUNTRIES) {
    const n = neighbourCount(c.code);
    const btn = document.createElement("button");
    btn.className = "country-btn";
    btn.type = "button";
    btn.innerHTML = `${flag(c.code, "flag-lg")}<span><strong>${esc(c.name)}</strong>
      <small>${isBigFive(c.code) ? `<b class="big5">Big Five</b> &middot; ` : ""}${n} ${n === 1 ? "neighbour" : "neighbours"}</small></span>`;
    btn.addEventListener("click", () => {
      clearSave();
      newCareer(c.code);
      startSeason();
      openLineup();
    });
    grid.appendChild(btn);
  }
  setStatus(["New career"]);
  showScreen("select");
}

/* ---------------- campaign ---------------- */

function bookiesRank() {
  const { quality, buzz } = career.current;
  const { teleBoost } = career.current;
  const odds = (c) => quality[c] + buzz[c] + teleBoost[c] * 0.6;
  const order = field().slice().sort((a, b) => odds(b) - odds(a));
  return order.indexOf(career.player) + 1;
}

function openCampaign() {
  applyTheme(career.style);
  $("campaignLog").textContent = career.current.log.at(-1) || "";
  $("toFinal").textContent = routeOf(career.player) === "Semi-final" ? "Go to the semi-finals" : "Go to Eurovision week";
  renderCampaign();
  showScreen("campaign");
}

function renderCampaign(bumped = []) {
  const p = career.player;
  const cur = career.current;
  const strength = clamp((cur.quality[p] - 0.15) / 1.26, 0, 1);
  const rank = bookiesRank();
  const route = routeOf(p);
  const finals = career.history.filter((h) => h.qualified).length;
  const left = cur.budget[p] - cur.spent[p];

  $("entryCard").innerHTML = `
    ${flag(p, "flag-xl")}
    <div>
      <p class="eyebrow">Season ${career.season} &middot; your entry</p>
      <h2>${esc(nameOf(p))}</h2>
      <div class="entry-stats">
        <div>
          <div class="stat-label">Song strength</div>
          <div class="stat-value">${Math.round(strength * 100)}</div>
          <div class="meter"><span style="width:${strength * 100}%"></span></div>
        </div>
        <div>
          <div class="stat-label">Bookmakers' odds</div>
          <div class="stat-value">${rank}<small>${ordinal(rank)}</small> of ${field().length}</div>
        </div>
        <div>
          <div class="stat-label">Hype</div>
          <div class="stat-value">${Math.round(cur.hype[p] * 100)}</div>
          <div class="meter meter-hype"><span style="width:${cur.hype[p] * 100}%"></span></div>
        </div>
        <div>
          <div class="stat-label">Government backing</div>
          <div class="stat-value">${govLabel(career.gov[p])} ${trendArrow(career.govTrend[p])}</div>
        </div>
        <div>
          <div class="stat-label">Route to the final</div>
          <div class="stat-value ${route === "Semi-final" ? "" : "route-safe"}">${
            route === "Semi-final" ? "Must qualify" : `${route} &middot; straight in`
          }</div>
        </div>
        <div>
          <div class="stat-label">Finals &middot; wins &middot; best</div>
          <div class="stat-value">${finals}/${career.history.length} &middot; ${career.wins} &middot; ${bestFinish()}</div>
        </div>
      </div>
    </div>`;

  $("budgetLeft").innerHTML = `<strong>${money(left)}</strong> left of ${money(cur.budget[p])}`;
  $("budgetBar").style.width = `${cur.budget[p] ? (left / cur.budget[p]) * 100 : 0}%`;
  $("govNote").textContent = career.govNote[p];

  // Keep any chosen targets across re-renders.
  const prevCharm = $("actionList").querySelector("#sel-charm")?.value;
  const prevTour = $("actionList").querySelector("#sel-tour")?.value;
  const charmTargets = field().filter((c) => c !== p && !areRivals(c, p));
  // Default the charm target to someone just outside your inner circle.
  const defaultCharm = charmTargets.slice().sort((a, b) => career.aff[b][p] - career.aff[a][p])[5] || charmTargets[0];

  $("actionList").innerHTML = ACTIONS.map((a) => {
    const n = cur.buys[p][a.id] || 0;
    const maxed = n >= a.max;
    const afford = left >= a.cost;
    let select = "";
    if (a.target === "country")
      select = `<select id="sel-charm" aria-label="Country to charm">${charmTargets
        .map((c) => `<option value="${c}" ${c === (prevCharm || defaultCharm) ? "selected" : ""}>${esc(nameOf(c))}</option>`)
        .join("")}</select>`;
    if (a.target === "region")
      select = `<select id="sel-tour" aria-label="Region to tour">${Object.entries(REGIONS)
        .map(([k, v]) => `<option value="${k}" ${k === prevTour ? "selected" : ""}>${esc(v)}</option>`)
        .join("")}</select>`;
    const count = a.max === Infinity ? (n ? `${n} bought` : "") : `${n} / ${a.max}`;
    return `<div class="action">
      <div class="action-copy">
        <h4>${a.name} <span class="action-count">${count}</span></h4>
        <p>${a.copy}</p>
        ${select}
      </div>
      <button class="btn btn-buy" type="button" data-action="${a.id}" ${maxed || !afford ? "disabled" : ""}>
        ${maxed ? "Done" : `Buy &middot; ${money(a.cost)}`}
      </button>
    </div>`;
  }).join("");

  renderBudgetTable();

  const list = CODES.filter((c) => c !== p)
    .map((c) => ({ c, aff: career.aff[c][p] }))
    .sort((a, b) => b.aff - a.aff);
  // Bars use a tighter display range than the model's limits so that
  // everyday differences (a few points of goodwill) are visible.
  const lo = -1;
  const hi = 1.5;
  const span = hi - lo;
  const zero = (-lo / span) * 100;
  $("goodwillList").innerHTML = list
    .map(({ c, aff }) => {
      const pos = ((clamp(aff, lo, hi) - lo) / span) * 100;
      const l = Math.min(zero, pos);
      const width = Math.abs(pos - zero);
      const tags = [isNeighbour(p, c) ? "neighbour" : "", areRivals(p, c) ? "rival" : "", field().includes(c) ? "" : "not competing"]
        .filter(Boolean)
        .join(", ");
      return `<li class="gw-row ${bumped.includes(c) ? "bumped" : ""} ${field().includes(c) ? "" : "absent"}">
        ${flag(c)}
        <span class="gw-name">${esc(nameOf(c))}${tags ? `<small>${tags}</small>` : ""}</span>
        <span class="gw-bar"><span class="${aff >= 0 ? "pos" : "neg"}" style="left:${l}%;width:${width}%"></span></span>
        <span class="gw-num">${goodwill(aff) > 0 ? "+" : ""}${goodwill(aff)}</span>
      </li>`;
    })
    .join("");

  setStatus([seasonLabel(), youChip(), { text: "Campaign" }]);
}

function bestFinish() {
  const finals = career.history.filter((h) => h.qualified);
  if (!finals.length) return "–";
  const best = Math.min(...finals.map((h) => h.place));
  return `${best}${ordinal(best)}`;
}

// Every delegation's money this season: budget, backing and what it bought.
function renderBudgetTable() {
  const cur = career.current;
  const p = career.player;
  const rows = field().slice().sort((a, b) => cur.budget[b] - cur.budget[a]);
  const short = { studio: "Studio", staging: "Staging", pr: "PR", preparty: "Pre-parties", charm: "Charm", tour: "Tour" };
  $("budgetTable").innerHTML = `
    <thead><tr><th>Delegation</th><th>Budget</th><th>Backing</th><th>Spent on</th></tr></thead>
    <tbody>${rows
      .map((c) => {
        const buys = Object.entries(cur.buys[c]).map(([id, n]) => `${short[id]}${n > 1 ? ` ×${n}` : ""}`).join(", ");
        return `<tr class="${c === p ? "is-you" : ""}" title="${esc(career.govNote[c])}">
          <td>${flag(c)}${esc(nameOf(c))}</td>
          <td class="num">${money(cur.budget[c])}</td>
          <td>${govLabel(career.gov[c])} ${trendArrow(career.govTrend[c])}</td>
          <td class="spent">${c === p ? (buys || "Your call") : buys || "Saving it"}</td>
        </tr>`;
      })
      .join("")}</tbody>`;
}

$("actionList").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn || btn.disabled) return;
  const id = btn.dataset.action;
  const target = id === "charm" ? $("sel-charm").value : id === "tour" ? $("sel-tour").value : undefined;
  const res = buy(career.player, id, target);
  if (!res) return;
  career.current.log.push(res.message);
  $("campaignLog").textContent = res.message;
  saveCareer();
  renderCampaign(res.bumped || []);
  $("actionList").querySelector(`[data-action="${id}"]:not(:disabled)`)?.focus();
});

$("toFinal").addEventListener("click", () => {
  startWeek();
  openSemi(0);
});

/* ---------------- spectate ---------------- */

function startSpectate() {
  newCareer(null);
  startSeason();
  openLineup();
}

/* ---------------- participation announcements ---------------- */

let lineupTimers = [];

function clearLineupTimers() {
  lineupTimers.forEach(clearTimeout);
  lineupTimers = [];
}

function openLineup() {
  clearLineupTimers();
  const st = career.style;
  const cur = career.current;
  const p = career.player;
  $("lineupEyebrow").textContent = `Eurovision Song Contest ${st.year}`;
  $("lineupCity").textContent = st.city;
  $("lineupSlogan").textContent = `“${st.slogan}”`;
  $("lineupHostBy").innerHTML = `${flag(st.host)}<span>Hosted by ${esc(nameOf(st.host))} &middot; ${esc(st.look.name)}</span>`;

  // Broadcasters confirm in random order; tiles flip one after another.
  const order = shuffle(cur.announcements);
  const stepMs = reducedMotion() ? 0 : 70;
  const label = { confirmed: "Confirmed", returns: "Returns", withdraws: "Withdraws" };
  $("lineupGrid").innerHTML = order
    .map(
      (a, i) => `<div class="tile ${a.status} ${a.code === p ? "is-you" : ""}" style="--d:${i * stepMs}ms">
        <div class="tile-inner">
          <div class="tile-face tile-back" aria-hidden="true">?</div>
          <div class="tile-face tile-front">
            ${flag(a.code)}
            <span><strong>${esc(nameOf(a.code))}</strong><small>${label[a.status]}</small></span>
          </div>
        </div>
      </div>`
    )
    .join("");

  // Count confirmed entries as each tile lands.
  let count = 0;
  const countEl = $("lineupCount");
  countEl.textContent = "0";
  order.forEach((a, i) => {
    if (a.status === "withdraws") return;
    lineupTimers.push(setTimeout(() => (countEl.textContent = ++count), i * stepMs + 300 * (stepMs ? 1 : 0)));
  });

  const n = cur.participants.length;
  const out = order.filter((a) => a.status === "withdraws").map((a) => nameOf(a.code));
  const back = order.filter((a) => a.status === "returns").map((a) => nameOf(a.code));
  const parts = [`${n} countries will compete.`];
  if (out.length) parts.push(`Not taking part: ${out.join(", ")}.`);
  if (back.length) parts.push(`Returning: ${back.join(", ")}.`);
  const rich = cur.participants.slice().sort((a, b) => cur.budget[b] - cur.budget[a]).slice(0, 3);
  parts.push(`Biggest budgets: ${rich.map((c) => `${nameOf(c)} (${money(cur.budget[c])})`).join(", ")}.`);
  if (p) parts.push(`Your broadcaster confirms ${nameOf(p)}.`);
  lineupTimers.push(setTimeout(() => ($("lineupNote").textContent = parts.join(" ")), order.length * stepMs + 300));
  $("lineupNote").textContent = "";

  const rel = relationSummary(cur.participants);
  $("lineupMemory").innerHTML =
    rel.friends.length || rel.feuds.length
      ? `<div><p class="stat-label">Strongest alliances</p><ul class="res-list rel-list">${relationList(rel.friends, "up") || `<li class="empty">None yet</li>`}</ul></div>
         <div><p class="stat-label">Deepest grudges</p><ul class="res-list rel-list">${relationList(rel.feuds, "down") || `<li class="empty">None yet</li>`}</ul></div>`
      : `<p class="empty">Every country remembers who voted for it and who left it out. Alliances and grudges show up here once the votes start.</p>`;

  $("lineupGo").textContent = p ? "Start the campaign" : "Go to the semi-finals";
  setStatus([seasonLabel(), youChip(), { text: "Line-up" }]);
  showScreen("lineup");
}

$("lineupGo").addEventListener("click", () => {
  clearLineupTimers();
  if (career.player) openCampaign();
  else {
    startWeek();
    openSemi(0);
  }
});

/* ---------------- semi-final screen ---------------- */

function openSemi(i) {
  week.current = i;
  renderSemi();
  showScreen("semi");
  $("semiNext").focus();
}

function renderSemi(justRevealed = null) {
  const s = week.semis[week.current];
  const p = career.player;
  const revealedSet = new Set(s.revealOrder.slice(0, s.revealed));
  const done = s.revealed >= s.q;
  const placeOf = Object.fromEntries(s.ranking.map((c, i) => [c, i + 1]));

  $("semiEyebrow").textContent = `${career.style.year} · ${career.style.city} · Semi-final ${s.index + 1} of 2`;
  $("semiTitle").textContent = done ? "The ten qualifiers" : "Who goes through?";
  $("semiCount").innerHTML = `<span>${s.revealed}</span><small>/ ${s.q}</small>`;

  const inThisSemi = p && s.members.includes(p);
  let sub = `${s.members.length} countries, ${s.q} places in the final. Envelopes come out in random order.`;
  if (inThisSemi && done) {
    sub = revealedSet.has(p)
      ? `${nameOf(p)} is through to the Grand Final!`
      : `${nameOf(p)} is out. You still vote in the final, and every country there will remember your points.`;
  } else if (p && !inThisSemi && !playerSemi()) {
    sub += ` ${nameOf(p)} is already in the final (${routeOf(p)}).`;
  } else if (p && !inThisSemi) {
    sub += ` ${nameOf(p)} competes in the other semi.`;
  }
  $("semiSub").textContent = sub;
  $("semiSub").className = `semi-sub ${inThisSemi && done ? (revealedSet.has(p) ? "good" : "bad") : ""}`;

  // Cards: show in running order (the draw), like the broadcast's recap.
  $("semiGrid").innerHTML = s.members
    .map((c) => {
      const q = revealedSet.has(c);
      const out = done && !q;
      const classes = ["semi-card", q ? "qualified" : "", out ? "out" : "", c === p ? "is-you" : "", c === justRevealed ? "just" : ""]
        .filter(Boolean)
        .join(" ");
      const sc = s.scores[c];
      return `<div class="${classes}">
        ${flag(c, "flag-lg")}
        <div class="semi-name">
          <strong>${esc(nameOf(c))}</strong>
          ${c === p ? `<span class="you-tag">You</span>` : ""}
          ${s.showScores ? `<small>${placeOf[c]}${ordinal(placeOf[c])} &middot; ${sc.total} pts <span class="j">${sc.jury}</span> + <span class="t">${sc.tele}</span></small>` : ""}
        </div>
        <span class="semi-stamp">${q ? "Through" : out ? "Out" : ""}</span>
      </div>`;
    })
    .join("");

  $("semiAutos").innerHTML = `<span class="stat-label">Already in the final</span>` +
    week.autos
      .map((c) => `<span class="auto-chip ${c === p ? "is-you" : ""}">${flag(c)} ${esc(nameOf(c))}<small>${c === career.host ? "Host" : "Big Five"}</small></span>`)
      .join("");

  $("semiNext").textContent = done
    ? s.index === 0 ? "On to semi-final 2" : "On to the Grand Final"
    : s.revealed === 0 ? "Open the first envelope" : "Open the next envelope";
  $("semiAll").hidden = done;
  $("semiScores").hidden = !done;
  $("semiScores").textContent = s.showScores ? "Hide the scores" : "Show the scores";

  setStatus([seasonLabel(), youChip(), { text: `Semi-final ${s.index + 1}`, cls: "tele" }]);
}

function revealNext() {
  const s = week.semis[week.current];
  if (s.revealed >= s.q) return false;
  s.revealed += 1;
  renderSemi(s.revealOrder[s.revealed - 1]);
  if (s.revealed === s.q && career.player && s.members.includes(career.player)) {
    if (s.qualifiers.includes(career.player)) confetti(120);
  }
  return true;
}

$("semiNext").addEventListener("click", () => {
  const s = week.semis[week.current];
  if (revealNext()) return;
  if (s.index === 0) openSemi(1);
  else startShow();
});

$("semiAll").addEventListener("click", () => {
  const s = week.semis[week.current];
  s.revealed = s.q - 1;
  revealNext();
});

$("semiScores").addEventListener("click", () => {
  const s = week.semis[week.current];
  s.showScores = !s.showScores;
  renderSemi();
});

/* ---------------- board ---------------- */

let rowEls = {};

function buildBoard(codes) {
  const board = $("board");
  board.innerHTML = "";
  rowEls = {};
  for (const c of codes) {
    const row = document.createElement("div");
    row.className = "row" + (c === career.player ? " is-you" : "");
    row.innerHTML = `
      <span class="rank"><span class="rank-num"></span>${CROWN_SVG}</span>
      ${flag(c)}
      <span class="name"><span class="name-text">${esc(nameOf(c))}</span>${c === career.player ? `<span class="you-tag">You</span>` : ""}</span>
      <span class="move"></span>
      <span class="recv"></span>
      <span class="score">0</span>`;
    board.appendChild(row);
    rowEls[c] = row;
  }
}

function standings() {
  return sortByScore(show.finalists, show.scores);
}

function currentRanks() {
  return Object.fromEntries(standings().map((c, i) => [c, i]));
}

function layoutBoard(stagger = false) {
  if (!show) return;
  const board = $("board");
  const width = board.clientWidth;
  if (!width) return;
  const twoCols = width > 620;
  const perCol = twoCols ? Math.ceil(show.finalists.length / 2) : show.finalists.length;
  const css = getComputedStyle(document.documentElement);
  const rowH = parseFloat(css.getPropertyValue("--row-h"));
  const gap = parseFloat(css.getPropertyValue("--row-gap"));
  const colGap = 10;
  const colW = twoCols ? (width - colGap) / 2 : width;

  board.style.height = `${perCol * (rowH + gap) - gap}px`;
  standings().forEach((code, i) => {
    const col = Math.floor(i / perCol);
    const r = i % perCol;
    const el = rowEls[code];
    el.style.width = `${colW}px`;
    el.style.transitionDelay = stagger && !reducedMotion() ? `${i * 22}ms` : "0ms";
    el.style.transform = `translate(${col * (colW + colGap)}px, ${r * (rowH + gap)}px)`;
    el.querySelector(".rank-num").textContent = i + 1;
    el.classList.toggle("leader", i === 0 && show.scores[code].total > 0);
  });
}

/* Count-up tweening of the score blocks */
const tweens = new Map();
let tweenRaf = null;

function tweenScore(code) {
  const el = rowEls[code].querySelector(".score");
  const to = show.scores[code].total;
  if (reducedMotion()) {
    show.shown[code] = to;
    el.textContent = to;
    return;
  }
  tweens.set(code, { from: show.shown[code], to, start: performance.now(), dur: 650 });
  if (!tweenRaf) tweenRaf = requestAnimationFrame(tickTweens);
}

function tickTweens(now) {
  for (const [code, t] of tweens) {
    const k = Math.min(1, (now - t.start) / t.dur);
    const eased = 1 - Math.pow(1 - k, 3);
    const v = Math.round(t.from + (t.to - t.from) * eased);
    show.shown[code] = v;
    rowEls[code].querySelector(".score").textContent = v;
    if (k >= 1) tweens.delete(code);
  }
  tweenRaf = tweens.size ? requestAnimationFrame(tickTweens) : null;
}

function finishTweens() {
  for (const [code, t] of tweens) {
    show.shown[code] = t.to;
    rowEls[code].querySelector(".score").textContent = t.to;
  }
  tweens.clear();
}

function restartAnim(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth; // reflow so the animation replays
  el.classList.add(cls);
}

// Land `points` on `code`, re-sort, and animate the consequences.
function award(code, points, kind) {
  const before = currentRanks();
  const s = show.scores[code];
  s[kind] += points;
  s.total += points;

  layoutBoard();
  tweenScore(code);

  const row = rowEls[code];
  const recv = row.querySelector(".recv");
  recv.textContent = points;
  recv.className = `recv ${kind === "tele" ? "tele" : ""}`;
  restartAnim(recv, "show");

  const climbed = before[code] - currentRanks()[code];
  if (climbed > 0) {
    const mv = row.querySelector(".move");
    mv.textContent = `▲${climbed}`;
    restartAnim(mv, "show");
    row.classList.add("climb");
    setTimeout(() => row.classList.remove("climb"), 800);
  }
}

function clearRoundMarks() {
  for (const row of Object.values(rowEls)) {
    row.classList.remove("voting-now", "got-twelve", "tele-live");
    row.querySelector(".recv").className = "recv";
  }
}

/* ---------------- sequencing ---------------- */
// Every timed effect in a beat is scheduled here so a fast "Next"
// can flush the remainder instantly instead of overlapping beats.

let pending = [];

function later(fn, delay) {
  const entry = { fn, done: false };
  entry.timer = setTimeout(() => {
    if (entry.done) return;
    entry.done = true;
    fn();
  }, delay);
  pending.push(entry);
}

function flush() {
  const list = pending;
  pending = [];
  for (const e of list) {
    if (e.done) continue;
    clearTimeout(e.timer);
    e.done = true;
    e.fn();
  }
  finishTweens();
  $("flyLayer").innerHTML = "";
}

const speed = () => Number($("speedSelect").value);
const gapMs = (ms) => (reducedMotion() ? 0 : ms * speed());

/* ---------------- voting card ---------------- */

function renderIdleCard() {
  const you = career.player;
  const youIn = you && show.finalists.includes(you);
  $("votingCard").innerHTML = `
    <div class="card-idle">
      <p class="eyebrow">Grand Final &middot; ${seasonLabel()}</p>
      <h3>The lines are closed</h3>
      <p class="card-slogan">&ldquo;${esc(career.style.slogan)}&rdquo;</p>
      <p>${show.finalists.length} finalists. All ${field().length} competing countries' juries award 1&ndash;8, 10 and
      twelve points, then the televote is revealed from last place to first.</p>
      ${you ? `<p>${youIn ? "" : `${esc(nameOf(you))} didn't make it, but `}when ${esc(nameOf(you))}'s jury comes up, you choose where the points go.</p>` : ""}
    </div>`;
}

function renderJuryCard(voter, awards) {
  const low = awards.filter((a) => a.points !== 12).sort((a, b) => a.points - b.points);
  const notInFinal = !show.finalists.includes(voter);
  $("votingCard").innerHTML = `
    <div class="voter-head">
      ${flag(voter, "flag-lg")}
      <span class="who">
        <small>Jury ${show.voterIndex + 1} of ${show.voterOrder.length}${voter === career.player ? " &middot; yours" : notInFinal ? " &middot; not in the final" : ""}</small>
        <strong>${esc(nameOf(voter))}</strong>
      </span>
    </div>
    <ul class="award-list">
      ${low
        .map(
          (a) => `<li data-pts="${a.points}"><span class="pts">${a.points}</span>${flag(a.code)}<span>${esc(nameOf(a.code))}</span></li>`
        )
        .join("")}
    </ul>
    <div class="twelve-line" id="twelveLine">
      <span class="big12">12</span>
      <span class="twelve-wait">And the twelve points go to&hellip;</span>
    </div>`;
}

function revealCardItem(points) {
  $("votingCard").querySelector(`li[data-pts="${points}"]`)?.classList.add("in");
}

function revealTwelve(code) {
  const line = $("twelveLine");
  line.innerHTML = `<span class="big12">12</span>${flag(code, "flag-lg")}<span class="twelve-who">${esc(nameOf(code))}</span>`;
  restartAnim(line, "revealed");
}

function renderTeleCard(code, revealed) {
  const pts = show.teleTotals[code];
  $("votingCard").innerHTML = `
    <div class="tele-card">
      <p class="eyebrow">Televote &middot; ${show.teleIndex} of ${show.finalists.length}</p>
      ${flag(code, "flag-xl")}
      <div class="tele-name">${esc(nameOf(code))}</div>
      <div class="tele-num ${revealed ? "" : "waiting"}">${revealed ? `+${pts}` : "&middot;&middot;&middot;"}</div>
      <p>points from the public</p>
    </div>`;
}

/* The douze-points chip flies from the card to the row */
function flyTwelve(code, duration) {
  if (reducedMotion() || duration === 0) return;
  const from = $("twelveLine")?.querySelector(".big12")?.getBoundingClientRect();
  const to = rowEls[code].querySelector(".score").getBoundingClientRect();
  if (!from || !to.width) return;
  const chip = document.createElement("div");
  chip.className = "fly";
  chip.textContent = "12";
  $("flyLayer").appendChild(chip);
  const cw = chip.offsetWidth;
  const ch = chip.offsetHeight;
  const x0 = from.left + from.width / 2 - cw / 2;
  const y0 = from.top + from.height / 2 - ch / 2;
  const x1 = to.left + to.width / 2 - cw / 2;
  const y1 = to.top + to.height / 2 - ch / 2;
  const lift = Math.min(160, Math.abs(x1 - x0) * 0.25 + 60);
  chip.animate(
    [
      { transform: `translate(${x0}px, ${y0}px) scale(0.6)`, opacity: 0 },
      { transform: `translate(${x0}px, ${y0}px) scale(1.25)`, opacity: 1, offset: 0.18 },
      { transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - lift}px) scale(1.1)`, offset: 0.6 },
      { transform: `translate(${x1}px, ${y1}px) scale(0.85)`, opacity: 1 },
    ],
    { duration, easing: "cubic-bezier(.45,0,.3,1)", fill: "forwards" }
  ).onfinish = () => chip.remove();
}

/* ---------------- the final ---------------- */

function startShow() {
  const finalists = week.finalists;
  const juryVotes = {};
  const teleVotes = {};
  const teleTotals = Object.fromEntries(finalists.map((c) => [c, 0]));
  for (const v of field()) {
    if (v !== career.player) juryVotes[v] = toAwards(rankedFor(v, "jury", finalists));
    teleVotes[v] = toAwards(rankedFor(v, "tele", finalists));
    for (const a of teleVotes[v]) teleTotals[a.code] += a.points;
  }
  show = {
    phase: "idle", // idle | jury | tele | done
    finalists,
    juryVotes,
    teleVotes,
    teleTotals,
    voterOrder: shuffle(field()), // every competing country votes
    voterIndex: 0,
    subStep: 0,
    teleOrder: null,
    teleIndex: 0,
    scores: Object.fromEntries(finalists.map((c) => [c, { jury: 0, tele: 0, total: 0 }])),
    shown: Object.fromEntries(finalists.map((c) => [c, 0])),
    waitingForPlayer: false,
  };
  career.current.inShow = true;
  buildBoard(finalists);
  renderIdleCard();
  $("btnNext").disabled = false;
  $("btnNext").textContent = "Start the vote";
  $("btnSkip").disabled = false;
  updateShowStatus();
  showScreen("show");
}

function updateShowStatus() {
  const phase = {
    idle: { text: "Grand Final" },
    jury: { text: "Jury vote", cls: "jury" },
    tele: { text: "Televote", cls: "tele" },
    done: { text: "Final result" },
  }[show.phase];
  setStatus([seasonLabel(), youChip(), phase]);
}

// One beat of the show. Returns how long autoplay should dwell (ms),
// or null when the show is waiting on the player.
function step() {
  flush();
  clearRoundMarks();

  if (show.phase === "idle") {
    show.phase = "jury";
    $("btnNext").textContent = "Next";
  }

  if (show.phase === "jury") {
    const voter = show.voterOrder[show.voterIndex];

    if (show.subStep === 0) {
      if (voter === career.player && !show.juryVotes[voter]) {
        openPicker();
        updateShowStatus();
        return null;
      }
      const awards = show.juryVotes[voter];
      rowEls[voter]?.classList.add("voting-now");
      renderJuryCard(voter, awards);
      const low = awards.filter((a) => a.points !== 12).sort((a, b) => a.points - b.points);
      const g = gapMs(140);
      low.forEach((a, i) =>
        later(() => {
          award(a.code, a.points, "jury");
          revealCardItem(a.points);
        }, 120 + i * g)
      );
      show.subStep = 1;
      updateShowStatus();
      return 1700 * speed() + low.length * g;
    }

    // douze points
    const awards = show.juryVotes[voter];
    const twelve = awards.find((a) => a.points === 12);
    rowEls[voter]?.classList.add("voting-now");
    renderJuryCard(voter, awards);
    $("votingCard").querySelectorAll(".award-list li").forEach((li) => li.classList.add("in"));
    revealTwelve(twelve.code);
    const flight = reducedMotion() ? 0 : Math.max(450, 800 * speed());
    flyTwelve(twelve.code, flight);
    later(() => {
      award(twelve.code, 12, "jury");
      restartAnim(rowEls[twelve.code], "got-twelve");
    }, flight);

    show.subStep = 0;
    show.voterIndex += 1;
    if (show.voterIndex >= show.voterOrder.length) {
      show.phase = "tele";
      $("btnSkip").disabled = true;
    }
    updateShowStatus();
    return flight + 2000 * speed();
  }

  if (show.phase === "tele") {
    if (!show.teleOrder) {
      // Revealed from last place after the juries, up to the leader.
      show.teleOrder = standings().reverse();
      show.finalists.forEach((c) => rowEls[c].classList.add("tele-pending"));
    }
    const code = show.teleOrder[show.teleIndex];
    show.teleIndex += 1;
    const last = show.teleIndex >= show.teleOrder.length;
    const finalStretch = show.teleIndex > show.teleOrder.length - 4;

    rowEls[code].classList.add("tele-live");
    renderTeleCard(code, false);
    const suspense = gapMs(finalStretch ? 1100 : 550);
    later(() => {
      rowEls[code].classList.remove("tele-pending");
      rowEls[code].classList.add("tele-done");
      renderTeleCard(code, true);
      award(code, show.teleTotals[code], "tele");
      if (last) finishShow();
    }, suspense);

    if (last) {
      show.phase = "done";
      $("btnNext").disabled = true;
      stopAuto();
    }
    updateShowStatus();
    return suspense + (finalStretch ? 2600 : 1500) * speed();
  }

  return 1000;
}

// Run the remaining jury beats instantly (stops at your own jury).
function skipJuries() {
  if (!show || show.waitingForPlayer) return;
  const wasAuto = auto;
  stopAuto();
  if (show.phase === "idle") step();
  while (show.phase === "jury" && !show.waitingForPlayer) step();
  flush();
  if (wasAuto && !show.waitingForPlayer) startAuto();
}

function finishShow() {
  updateShowStatus();
  rememberFinal();
  setTimeout(showWinner, reducedMotion() ? 200 : 1300);
}

function rememberFinal() {
  const p = career.player;
  const gaveFinal = rememberAwards(show.juryVotes, show.teleVotes, 1, p, show.finalists);
  const gaveYou = mergeGave(week.gave, gaveFinal);
  const final = standings();
  const winner = final[0];
  show.final = final;
  show.gaveYou = gaveYou;

  if (p) {
    const semi = playerSemi();
    const qualified = show.finalists.includes(p);
    const place = qualified ? final.indexOf(p) + 1 : null;
    const semiPlace = semi ? semi.ranking.indexOf(p) + 1 : null;
    if (place === 1) career.wins += 1;
    career.history.push({
      season: career.season,
      route: routeOf(p),
      qualified,
      semi: semi ? semi.index + 1 : null,
      semiPlace,
      semiPoints: semi ? semi.scores[p] : null,
      place,
      points: qualified ? show.scores[p].total : null,
      jury: qualified ? show.scores[p].jury : null,
      tele: qualified ? show.scores[p].tele : null,
      winner,
      winnerPoints: show.scores[winner].total,
    });
    career.lastGave = gaveYou;
  }
  career.host = winner; // the winner hosts next year...
  career.nextStyle = pickStyle(winner, career.style.year + 1); // ...and picks its look (you can change yours)

  // Every country's result this year, which drives hype and funding.
  const outcomes = {};
  const n = final.length;
  for (const c of CODES) {
    if (!field().includes(c)) outcomes[c] = { kind: "absent" };
    else if (!show.finalists.includes(c)) outcomes[c] = { kind: "dnq" };
    else {
      const place = final.indexOf(c) + 1;
      const kind = place === 1 ? "win" : place <= 5 ? "top5" : place <= 10 ? "top10" : place > n - 5 ? "bottom" : "final";
      outcomes[c] = { kind, place };
    }
  }
  career.outcomes = outcomes;
  const govBefore = { ...career.gov };
  reviewFunding(outcomes);
  show.govBefore = govBefore;
  career.current = Object.assign(career.current, { inShow: false, finished: true });
  saveCareer();
}

/* ---------------- autoplay ---------------- */

function scheduleAuto(dwell) {
  clearTimeout(autoTimer);
  if (!auto || !show || show.phase === "done" || show.waitingForPlayer) return;
  autoTimer = setTimeout(() => {
    const d = step();
    if (d !== null) scheduleAuto(d);
  }, dwell);
}

function startAuto() {
  if (!show || show.phase === "done") return;
  auto = true;
  $("btnAuto").setAttribute("aria-pressed", "true");
  $("btnAuto").textContent = "Autoplay on";
  scheduleAuto(60);
}

function stopAuto() {
  auto = false;
  clearTimeout(autoTimer);
  $("btnAuto").setAttribute("aria-pressed", "false");
  $("btnAuto").textContent = "Autoplay";
}

function onNext() {
  if (!show || show.phase === "done" || show.waitingForPlayer) return;
  const wasAuto = auto;
  clearTimeout(autoTimer);
  const d = step();
  if (wasAuto && d !== null) scheduleAuto(d);
}

$("btnNext").addEventListener("click", onNext);
$("btnAuto").addEventListener("click", () => (auto ? stopAuto() : startAuto()));
$("btnSkip").addEventListener("click", skipJuries);

/* ---------------- strategic vote picker ---------------- */

let picks = {}; // code -> points

function openPicker() {
  show.waitingForPlayer = true;
  clearTimeout(autoTimer);
  picks = {};
  renderPicker();
  $("picker").hidden = false;
  $("pickGrid").querySelector("button")?.focus();
}

function nextPointValue() {
  const used = new Set(Object.values(picks));
  return POINTS.find((p) => !used.has(p));
}

function renderPicker() {
  const p = career.player;
  const ranks = currentRanks();
  const next = nextPointValue();
  const used = new Set(Object.values(picks));
  $("pointLadder").innerHTML = POINTS.map(
    (v) => `<span class="${used.has(v) ? "used" : v === next ? "next" : ""}">${v}</span>`
  ).join("");

  const eligible = show.finalists.filter((c) => c !== p && !areRivals(c, p)).sort((a, b) => ranks[a] - ranks[b]);
  $("pickGrid").innerHTML = eligible
    .map((c) => {
      const s = show.scores[c];
      const owed = career.lastGave[c];
      const r = ranks[c] + 1;
      return `<button type="button" class="pick ${picks[c] ? "assigned" : ""}" data-code="${c}"
          aria-pressed="${picks[c] ? "true" : "false"}">
        ${flag(c)}
        <span>
          <strong>${esc(nameOf(c))}</strong>
          <small>${r}${ordinal(r)} &middot; ${s.total} pts</small>
          ${owed ? `<small class="owed">Gave you ${owed} last season</small>` : ""}
        </span>
        <span class="pick-pts">${picks[c] || ""}</span>
      </button>`;
    })
    .join("");
  $("pickGo").disabled = Object.keys(picks).length !== POINTS.length;
}

$("pickGrid").addEventListener("click", (e) => {
  const btn = e.target.closest(".pick");
  if (!btn) return;
  const c = btn.dataset.code;
  if (picks[c]) delete picks[c];
  else {
    const v = nextPointValue();
    if (v === undefined) return;
    picks[c] = v;
  }
  renderPicker();
  $("pickGrid").querySelector(`[data-code="${c}"]`)?.focus();
});

$("pickAuto").addEventListener("click", () => {
  picks = Object.fromEntries(toAwards(rankedFor(career.player, "jury", show.finalists)).map((a) => [a.code, a.points]));
  renderPicker();
});

$("pickClear").addEventListener("click", () => {
  picks = {};
  renderPicker();
});

$("pickGo").addEventListener("click", () => {
  show.juryVotes[career.player] = Object.entries(picks)
    .map(([code, points]) => ({ code, points }))
    .sort((a, b) => b.points - a.points);
  $("picker").hidden = true;
  show.waitingForPlayer = false;
  const d = step();
  if (auto && d !== null) scheduleAuto(d);
});

/* ---------------- winner & confetti ---------------- */

function showWinner() {
  const final = show.final;
  const w = final[0];
  const p = career.player;
  $("winnerFlag").innerHTML = flag(w, "flag-xl");
  $("winnerName").textContent = nameOf(w);
  $("winnerPoints").textContent = show.scores[w].total;
  const ns = career.nextStyle;
  const nextLine = `${esc(nameOf(w))} hosts ${ns.year} in ${esc(ns.city)}: <em>&ldquo;${esc(ns.slogan)}&rdquo;</em>`;
  if (p) {
    const h = career.history.at(-1);
    $("winnerEyebrow").textContent = h.place === 1 ? "You won Eurovision" : `${career.style.year} winner`;
    $("winnerYou").innerHTML =
      h.place === 1
        ? `<strong>${esc(nameOf(p))}</strong> hosts ${ns.year}. Choose your city, slogan and look on the next screen.`
        : (h.qualified
            ? `<strong>${esc(nameOf(p))}</strong> finished ${h.place}${ordinal(h.place)} with ${h.points} points.`
            : `<strong>${esc(nameOf(p))}</strong> went out in semi-final ${h.semi}.`) + `<br />${nextLine}`;
    $("winnerGo").textContent = "See the season results";
  } else {
    $("winnerEyebrow").textContent = "Winner";
    $("winnerYou").innerHTML = nextLine;
    $("winnerGo").textContent = `Watch Eurovision ${ns.year}`;
  }
  $("winner").hidden = false;
  $("winnerGo").focus();
  confetti(p && w === p ? 260 : 160);
}

$("winnerGo").addEventListener("click", () => {
  $("winner").hidden = true;
  stopConfetti();
  if (career.player) openResults();
  else {
    startSeason();
    openLineup();
  }
});

let confettiRun = 0;

function stopConfetti() {
  confettiRun += 1;
  const canvas = $("confetti");
  canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
}

function confetti(count) {
  if (reducedMotion()) return;
  const run = ++confettiRun;
  const canvas = $("confetti");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const colors = ["#FFC23D", "#39DCF5", "#FF3E9A", "#ECEEFF"];
  const bits = Array.from({ length: count }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200,
    y: innerHeight * 0.45,
    vx: (Math.random() - 0.5) * 16,
    vy: -Math.random() * 15 - 5,
    w: 5 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.35,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  function frame(now) {
    if (run !== confettiRun) return; // superseded or stopped
    const t = now - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      b.vy += 0.32;
      b.vx *= 0.99;
      b.x += b.vx;
      b.y += b.vy;
      b.rot += b.vr;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.globalAlpha = Math.max(0, 1 - t / 4200);
      ctx.fillStyle = b.color;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.rot * 1.7)));
      ctx.restore();
    }
    if (t < 4200) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  }
  requestAnimationFrame(frame);
}

/* ---------------- results ---------------- */

// The three biggest funding rises (dir 1) or cuts (dir -1) across Europe.
function fundingMovers(dir) {
  const list = CODES.filter((c) => c !== career.player && dir * career.govTrend[c] > 0.02)
    .sort((a, b) => dir * (career.govTrend[b] - career.govTrend[a]))
    .slice(0, 3);
  if (!list.length) return `<li class="empty">No big changes</li>`;
  return list
    .map((c) => `<li class="fund-item">${flag(c)}<span><strong>${esc(nameOf(c))}</strong><small>${esc(career.govNote[c])}</small></span>${trendArrow(career.govTrend[c])}</li>`)
    .join("");
}

function semiCell(h) {
  if (!h.semi) return h.route === "Host" ? "Host" : "Big Five";
  return `SF${h.semi} &middot; ${h.semiPlace}${ordinal(h.semiPlace)}`;
}

function openResults() {
  const p = career.player;
  const h = career.history.at(-1);
  const won = h.place === 1;
  const gave = Object.entries(show.gaveYou)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const shifts = CODES.filter((c) => c !== p)
    .map((c) => ({ c, d: career.aff[c][p] - (career.current.startAff[c] ?? 0) }))
    .filter((x) => Math.abs(x.d) >= 0.05)
    .sort((a, b) => b.d - a.d);
  const warmer = shifts.filter((x) => x.d > 0).slice(0, 5);
  const cooler = shifts.filter((x) => x.d < 0).slice(-3).reverse();
  const yourVotes = (show.juryVotes[p] || []).slice(0, 3);

  let heroPlace;
  let heroTitle;
  let heroLine;
  let split;
  if (h.qualified) {
    heroPlace = `<div class="res-place ${won ? "won" : ""}">${h.place}<sup>${ordinal(h.place)}</sup></div>`;
    heroTitle = won ? "Champions of Europe" : h.place <= 5 ? "A top-five finish" : h.place <= 13 ? "Left side of the board" : "A tough night";
    heroLine = won
      ? "You won the contest and host next year."
      : `${esc(nameOf(h.winner))} won with ${h.winnerPoints} points.`;
    if (h.semi) heroLine += ` You qualified ${h.semiPlace}${ordinal(h.semiPlace)} in semi-final ${h.semi}.`;
    split = [["Total", h.points, ""], ["Jury", h.jury, "jury"], ["Televote", h.tele, "tele"]];
  } else {
    const semi = playerSemi();
    const tenth = semi.scores[semi.ranking[semi.q - 1]].total;
    const short = tenth - h.semiPoints.total;
    heroPlace = `<div class="res-place out">${h.semiPlace}<sup>${ordinal(h.semiPlace)}</sup><span class="res-place-label">in SF${h.semi}</span></div>`;
    heroTitle = "Out in the semi-final";
    heroLine = `The top ${semi.q} qualify. You were ${short} ${short === 1 ? "point" : "points"} short of ${semi.q}${ordinal(semi.q)} place. ${esc(nameOf(h.winner))} went on to win the final.`;
    split = [["Semi total", h.semiPoints.total, ""], ["Jury", h.semiPoints.jury, "jury"], ["Televote", h.semiPoints.tele, "tele"]];
  }

  $("results").innerHTML = `
    <div class="res-hero">
      ${heroPlace}
      <div>
        <p class="eyebrow">Season ${career.season} &middot; ${esc(nameOf(p))}</p>
        <h2>${heroTitle}</h2>
        <p>${heroLine}</p>
        <div class="res-split">
          ${split.map(([l, v, cls]) => `<div><div class="stat-label">${l}</div><div class="stat-value ${cls}">${v}</div></div>`).join("")}
        </div>
      </div>
    </div>

    <div class="res-box">
      <h3>Your biggest supporters</h3>
      ${
        gave.length
          ? `<ul class="res-list">${gave
              .map(([c, pts]) => `<li>${flag(c)}<span>${esc(nameOf(c))}</span><span class="val">${pts}</span></li>`)
              .join("")}</ul>
             <p class="empty" style="margin-top:10px">Semi-final and final points combined.</p>`
          : `<p class="empty">Nobody gave you points this time. A promo tour next season could help.</p>`
      }
    </div>

    <div class="res-box">
      <h3>Who warmed to you</h3>
      ${
        warmer.length
          ? `<ul class="res-list">${warmer
              .map(
                ({ c, d }) =>
                  `<li>${flag(c)}<span>${esc(nameOf(c))}</span><span class="val ${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : "−"}${Math.abs(goodwill(d))}</span></li>`
              )
              .join("")}</ul>
             <p class="empty" style="margin-top:10px">${
               yourVotes.length
                 ? `Your top marks went to ${yourVotes.map((a) => esc(nameOf(a.code))).join(", ")}. They'll remember.`
                 : ""
             }</p>`
          : `<p class="empty">No big changes in goodwill this season.</p>`
      }
      ${
        cooler.length
          ? `<p class="stat-label" style="margin-top:14px">Cooled on you</p>
             <p class="empty">${cooler
               .map(({ c, d }) => `${esc(nameOf(c))} (−${Math.abs(goodwill(d)) || 1})`)
               .join(", ")}: they competed and got nothing from you.</p>`
          : ""
      }
    </div>

    <div class="res-box fund-box">
      <h3>Next year's funding</h3>
      <p class="fund-line">${flag(p)} <strong>${govLabel(show.govBefore[p])} → ${govLabel(career.gov[p])}</strong> ${trendArrow(career.govTrend[p])}</p>
      <p class="empty">${esc(career.govNote[p])}</p>
      <div class="rel-cols">
        <div><p class="stat-label">Funding up</p><ul class="res-list fund-list">${fundingMovers(1)}</ul></div>
        <div><p class="stat-label">Funding down</p><ul class="res-list fund-list">${fundingMovers(-1)}</ul></div>
      </div>
    </div>

    <div class="res-box rel-box">
      <h3>Across Europe</h3>
      <p class="empty">Every country remembers who voted for it and who left it out.</p>
      <div class="rel-cols">
        <div><p class="stat-label">Strongest alliances</p><ul class="res-list rel-list">${relationList(relationSummary(field()).friends, "up") || `<li class="empty">None yet</li>`}</ul></div>
        <div><p class="stat-label">Deepest grudges</p><ul class="res-list rel-list">${relationList(relationSummary(field()).feuds, "down") || `<li class="empty">None yet</li>`}</ul></div>
      </div>
    </div>

    <div class="res-box history-wrap">
      <h3>Career</h3>
      <table class="history">
        <thead><tr><th>Season</th><th>Semi-final</th><th>Final</th><th>Points</th><th>Winner</th></tr></thead>
        <tbody>${career.history
          .slice()
          .reverse()
          .map(
            (r) => `<tr class="${r.place === 1 ? "win" : ""} ${r.qualified ? "" : "dnq"}">
              <td>${r.season}</td>
              <td>${semiCell(r)}</td>
              <td class="place-cell">${r.qualified ? `${r.place}${ordinal(r.place)}` : "Did not qualify"}</td>
              <td>${r.qualified ? r.points : "–"}</td>
              <td>${flag(r.winner)}${esc(nameOf(r.winner))} &middot; ${r.winnerPoints}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </div>

    ${won ? `<div class="res-box host-pick" id="hostPick"></div>` : `
    <div class="res-box next-host">
      <p class="stat-label">Next year</p>
      <p>${flag(career.host)} <strong>${esc(career.nextStyle.city)}, ${esc(nameOf(career.host))}</strong>
        &middot; &ldquo;${esc(career.nextStyle.slogan)}&rdquo; &middot; ${esc(career.nextStyle.look.name)}</p>
    </div>`}

    <div class="res-actions">
      <button class="btn btn-ghost" type="button" id="resQuit">Back to title</button>
      <button class="btn btn-primary" type="button" id="resNext">Start season ${career.season + 1}</button>
    </div>`;

  $("resNext").addEventListener("click", () => {
    startSeason();
    openLineup();
  });
  $("resQuit").addEventListener("click", renderTitle);
  if (won) renderHostPick();

  setStatus([seasonLabel(), youChip(), { text: "Results" }]);
  showScreen("results");
  if (won) confetti(200);
}

// You won: choose next year's city, slogan and stage look.
function renderHostPick() {
  const ns = career.nextStyle;
  const h = HOSTING[career.player];
  const used = career.usedSlogans[career.player] || [];
  const opt = (kind, value, label, pressed, extra = "") =>
    `<button type="button" class="hp-opt ${kind === "look" ? "hp-look" : ""}" data-kind="${kind}" data-value="${esc(value)}"
       aria-pressed="${pressed}">${extra}${label}</button>`;
  const looks = lookOptions(career.player);

  $("hostPick").innerHTML = `
    <h3>You're hosting Eurovision ${ns.year}</h3>
    <p class="empty">The winner sets the stage. Your pick goes live when the next season starts.</p>
    <div class="hp-group">
      <span class="stat-label">Host city</span>
      <div class="hp-options">${h.cities.map((c) => opt("city", c, esc(c), c === ns.city)).join("")}</div>
    </div>
    <div class="hp-group">
      <span class="stat-label">Slogan</span>
      <div class="hp-options">${h.slogans
        .map((s) => opt("slogan", s, `&ldquo;${esc(s)}&rdquo;${used.includes(s) ? ` <small>used before</small>` : ""}`, s === ns.slogan))
        .join("")}</div>
    </div>
    <div class="hp-group">
      <span class="stat-label">Stage look</span>
      <div class="hp-options">${looks
        .map((l, i) =>
          opt("look", String(i), esc(l.name), l.name === ns.look.name,
            `<span class="hp-swatch" style="background:linear-gradient(90deg, ${l.colors[0]} 50%, ${l.colors[1]} 50%)"></span>`)
        )
        .join("")}</div>
    </div>`;

  $("hostPick").onclick = (e) => {
    const b = e.target.closest(".hp-opt");
    if (!b) return;
    const { kind, value } = b.dataset;
    if (kind === "city") ns.city = value;
    if (kind === "slogan") ns.slogan = value;
    if (kind === "look") {
      ns.look = looks[Number(value)];
      applyTheme(ns); // preview next year's look right away
    }
    saveCareer();
    renderHostPick();
    $("hostPick").querySelector(`.hp-opt[data-kind="${kind}"][aria-pressed="true"]`)?.focus();
  };
}

/* ---------------- global wiring ---------------- */

$("homeBtn").addEventListener("click", () => {
  clearLineupTimers();
  flush();
  stopAuto();
  $("picker").hidden = true;
  $("winner").hidden = true;
  stopConfetti();
  if (show) show.waitingForPlayer = false;
  renderTitle();
});

document.addEventListener("keydown", (e) => {
  if (!$("screen-show").classList.contains("active")) return;
  if (!$("picker").hidden || !$("winner").hidden) return;
  // A focused button already activates on Space; don't double-step.
  if (["SELECT", "INPUT", "TEXTAREA", "BUTTON"].includes(e.target.tagName)) return;
  if (e.code === "Space") {
    e.preventDefault();
    onNext();
  } else if (e.key === "a" || e.key === "A") {
    auto ? stopAuto() : startAuto();
  }
});

let resizeRaf = null;
window.addEventListener("resize", () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => layoutBoard());
});

/* ---------------- boot ---------------- */

renderTitle();
