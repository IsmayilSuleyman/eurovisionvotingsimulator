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
  { code: "CA", name: "Canada", region: "west" },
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
  { code: "BG", name: "Bulgaria", region: "east" },
  { code: "ME", name: "Montenegro", region: "east" },
  { code: "MK", name: "North Macedonia", region: "east" },
  { code: "HU", name: "Hungary", region: "east" },
  { code: "SK", name: "Slovakia", region: "east" },
  { code: "BA", name: "Bosnia and Herzegovina", region: "east" },
  { code: "RU", name: "Russia", region: "east" },
  { code: "BY", name: "Belarus", region: "east" },
  { code: "TR", name: "Türkiye", region: "south" },
  { code: "AD", name: "Andorra", region: "south" },
  { code: "MA", name: "Morocco", region: "south" },
  { code: "MC", name: "Monaco", region: "west" },
];

const REGIONS = {
  nordic: "Nordic & Baltic",
  west: "Western Europe, Australia & Canada",
  south: "Mediterranean",
  east: "Central & Eastern Europe",
};

// Geographic neighbours, shared language or large diasporas.
const NEIGHBOUR_PAIRS = (
  "SE-NO SE-FI SE-DK NO-FI NO-DK NO-IS DK-IS DK-DE FI-EE EE-LV LV-LT EE-LT " +
  "LT-PL PL-UA PL-DE PL-CZ CZ-DE CZ-AT DE-AT DE-CH DE-NL DE-BE DE-FR DE-LU " +
  "FR-BE FR-CH FR-IT FR-ES FR-LU BE-NL BE-LU LU-PT ES-PT IT-CH IT-AT IT-SM " +
  "IT-MT IT-AL IT-SI IT-RO ES-RO AT-CH AT-SI AT-HR SI-HR SI-RS HR-RS GB-IE " +
  "GB-AU GB-MT MT-AU GB-CA FR-CA AU-CA GR-CY CY-IL GR-AL AL-CH RO-MD MD-UA UA-GE GE-AZ AM-FR " +
  "AM-GR AZ-UA " +
  "IT-HR IS-SE BG-GR BG-MK AL-MK AL-ME ME-RS ME-HR MK-RS GE-AM TR-AZ TR-DE " +
  "TR-BA TR-GE HU-AT HU-SK HU-RO HU-RS HU-HR HU-SI SK-CZ SK-PL SK-AT SK-UA " +
  "BA-RS BA-HR BA-ME BA-SI BA-MK AD-ES AD-FR AD-PT MC-FR MC-IT MA-FR MA-ES " +
  "MA-BE MA-NL RU-BY RU-AM RU-AZ RU-LV RU-EE RU-MD RU-IL BY-UA BY-LT BY-PL"
).split(" ");

// Rivals never exchange points while the rivalry lasts. It can thaw over
// the years (see career.thaw): slowly on its own, faster with charm offensives.
const RIVALS = [["AM", "AZ"]];
const THAW = { perSeason: 0.04, charm: 0.18, relapse: 0.12, relapseChance: 0.15 };

const BIG_FIVE = ["FR", "DE", "IT", "ES", "GB"];
const FINALISTS = 26;
const QUALIFIERS_PER_SEMI = 10;

const POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1];

const TUNING = {
  neighbourBase: 0.6, // starting goodwill between neighbours
  decay: 0.6, // share of remembered goodwill kept each new season
  hostTele: 0.35, // viewers rarely back the host: televote penalty for the host country
  hostJury: 0.08, // ...and juries are a touch cooler too
  winnerFatigue: 0.18, // televote penalty per win in the last three seasons ("someone else's turn")
  repeatBuy: 0.7, // each extra charm/tour in a season is worth this much of the one before
  budgetSoftCap: 1300, // budget above this only counts at half (money can't buy endless wins)
  grudgeDecay: 0.85, // grudges fade much more slowly than favours
  driftDecay: 0.45, // goodwill towards you fades faster from countries you neither voted for nor courted
  gratitude: 0.55, // receiver's goodwill gain per 12 jury points
  habit: 0.2, // giver's goodwill gain per 12 jury points
  teleGratitude: 0.22, // receiver's gain per 12 televote points
  semiWeight: 0.5, // semi-final votes are remembered at half strength
  snub: 0.08, // goodwill lost towards a country that could have voted for you and gave nothing
  neighbourSnub: 0.2, // ...more when that country is a neighbour
  affMin: -1,
  affMax: 2.5,
  oddsNoise: 0.42, // spread of the bookmakers' random misjudgement of each song
  oddsHype: 0.9, // how much bookmakers overrate PR hype (it's worth ~0.6 in real votes)
  voteNoise: 2.2, // per-voter randomness in every vote (semis and final)
  finalNoise: 1.4, // extra randomness on top of that in the Grand Final
  nightForm: 0.5, // spread of each act's live performance on the night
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
  GB: 14, IE: 14, FR: 14, BE: 14, NL: 14, LU: 2, DE: 14, CH: 14, AT: 14, AU: 10, CA: 0,
  IT: 14, SM: 14, MT: 14, ES: 14, PT: 12, GR: 14, CY: 13, IL: 14,
  UA: 12, PL: 12, CZ: 10, SI: 14, HR: 12, RS: 14, AL: 14, RO: 11, MD: 13,
  GE: 14, AM: 12, AZ: 14,
  BG: 8, ME: 10, MK: 11, HU: 9, SK: 1, BA: 3, RU: 9, BY: 9, TR: 2, AD: 0, MA: 0, MC: 0,
};
// Long-absent broadcasters still get a small chance of a surprise return.
const SURPRISE_RETURN = 0.5 / 14;
// Barred by the EBU (Belarus's BTRC in 2021, Russia in 2022): they only
// compete if you pick them yourself, as an alternate history.
// The ban is lifted in 2030: from then on they enter like anyone else.
const EXCLUDED = ["RU", "BY"];
const EXCLUSION_LIFTED = 2030;
const isExcluded = (c, year = (typeof career !== "undefined" && career?.style?.year) || FIRST_YEAR) =>
  EXCLUDED.indexOf(c) >= 0 && year < EXCLUSION_LIFTED;
// New EBU members and the year they first compete. CBC/Radio-Canada became a
// full member in 2026 and Canada debuts in 2027 (Burgas, Bulgaria).
const DEBUTS = { CA: 2027 };
const DEBUT_RATE = 13 / 14; // keen newcomers almost always enter
const seasonYear = () => (typeof career !== "undefined" && career?.style?.year) || FIRST_YEAR;
const notYetMember = (c, year = seasonYear()) => !!DEBUTS[c] && year < DEBUTS[c];
// These sat out 2025, the season before the game starts.
const SAT_OUT_2025 = ["RO", "MD", "BG", "MK", "HU", "SK", "BA", "RU", "BY", "TR", "AD", "MA", "MC", "CA"];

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
  CA: { cities: ["Toronto", "Montréal", "Vancouver"], slogans: ["Ensemble, Together", "True North, Big Stage", "From Sea to Sea"], look: ["#FF3B3B", "#F4F1EA"] },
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
  BG: { cities: ["Sofia", "Plovdiv"], slogans: ["Rose Valley Rhythm", "Balkan Heartbeat", "Voices of the Rhodopes"], look: ["#2BD48A", "#FF4D4D"] },
  ME: { cities: ["Podgorica", "Budva"], slogans: ["Wild Beauty", "Adriatic Dreams", "Mountain Echoes"], look: ["#E6BE53", "#FF4040"] },
  MK: { cities: ["Skopje", "Ohrid"], slogans: ["Lake of Lights", "Balkan Sunrise", "Rhythm of the Vardar"], look: ["#FFDA44", "#FF4040"] },
  HU: { cities: ["Budapest", "Debrecen"], slogans: ["Rhapsody on the Danube", "Pearl of the Danube", "Csárdás and Chorus"], look: ["#FF4D5E", "#4BD480"] },
  SK: { cities: ["Bratislava", "Košice"], slogans: ["Heart of Europe", "Tatra Echoes", "Small Country, Big Song"], look: ["#4D7DFF", "#FF4D55"] },
  BA: { cities: ["Sarajevo", "Mostar"], slogans: ["The Heart-Shaped Land", "Bridges of Sound", "Sevdah Nights"], look: ["#F6C500", "#4D6DFF"] },
  RU: { cities: ["Moscow", "Saint Petersburg"], slogans: ["White Nights", "Voices of the North", "Open Hearts"], look: ["#4D7DFF", "#FF4D4D"] },
  BY: { cities: ["Minsk"], slogans: ["Song of the Forest", "Crossroads of Europe", "Bright Fields"], look: ["#2BD47A", "#FF4D4D"] },
  TR: { cities: ["Istanbul", "Ankara", "Antalya"], slogans: ["Under the Same Sky", "Bridge of Continents", "Bosphorus Nights"], look: ["#FF4D4D", "#F4F4F4"] },
  AD: { cities: ["Andorra la Vella"], slogans: ["Peaks of Song", "Small Country, High Notes", "Pyrenean Lights"], look: ["#FFDA44", "#4D7DFF"] },
  MA: { cities: ["Rabat", "Casablanca", "Marrakesh"], slogans: ["Where Continents Meet", "Rhythm of the Atlas", "Desert Stars"], look: ["#FF4D4D", "#2BD47A"] },
  MC: { cities: ["Monte Carlo"], slogans: ["The Glamour Returns", "Riviera Nights", "Rocking the Rock"], look: ["#FF4D5E", "#F4F4F4"] },
};

// Looks a host can choose instead of its own flag colours.
const STAGE_LOOKS = [
  { name: "Neon night", colors: ["#FF3E9A", "#8B6CFF"] },
  { name: "Glacier", colors: ["#7FE3FF", "#B7C4FF"] },
  { name: "Sunset strip", colors: ["#FF8A3D", "#FF4F8B"] },
  { name: "Golden hour", colors: ["#FFC23D", "#FFE6A0"] },
];

// Each season a few random entries catch a break, and a few hit trouble.
const BOOST_UP = [
  "A viral TikTok hit before the season has even started",
  "Signed a chart-topping star",
  "A record national final audience",
  "A celebrated songwriting team joined the entry",
  "A breakthrough music video",
  "Fan polls put them top",
];
const BOOST_DOWN = [
  "The chosen artist pulled out",
  "A plagiarism row over the song",
  "The lead singer is fighting a throat infection",
  "A messy national final controversy",
  "Staging plans leaked and fell flat",
  "The broadcaster cut rehearsal time",
];

function rollBoosts(participants) {
  const pool = shuffle(participants);
  const ups = 2 + Math.floor(Math.random() * 3); // 2–4 each way
  const downs = 2 + Math.floor(Math.random() * 3);
  const upReasons = shuffle(BOOST_UP);
  const downReasons = shuffle(BOOST_DOWN);
  return [
    ...pool.slice(0, ups).map((c, i) => ({ c, dir: 1, amount: 0.12 + Math.random() * 0.16, reason: upReasons[i % upReasons.length] })),
    ...pool.slice(ups, ups + downs).map((c, i) => ({ c, dir: -1, amount: 0.12 + Math.random() * 0.16, reason: downReasons[i % downReasons.length] })),
  ];
}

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
  CA: { econ: 1400, gov: 0.75, why: "CBC/Radio-Canada joined the EBU as a full member in 2026 and is keen to make its 2027 debut count." },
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
  BG: { econ: 550, gov: 0.4, why: "BNT has dropped in and out, usually citing cost." },
  ME: { econ: 400, gov: 0.4, why: "RTCG's small budget has meant several withdrawals." },
  MK: { econ: 450, gov: 0.4, why: "MRT stepped back after 2022 over money." },
  HU: { econ: 800, gov: 0.2, why: "MTVA walked away in 2020 and has shown little interest since." },
  SK: { econ: 650, gov: 0.15, why: "RTVS left after 2012, saying it couldn't justify the cost." },
  BA: { econ: 400, gov: 0.2, why: "BHRT's money troubles have kept it away since 2016." },
  RU: { econ: 1600, gov: 0.5, why: "Its broadcasters once spent lavishly; the EBU has excluded Russia since 2022." },
  BY: { econ: 500, gov: 0.3, why: "BTRC was suspended from the EBU in 2021." },
  TR: { econ: 1200, gov: 0.1, why: "TRT walked away in 2013 over the voting rules." },
  AD: { econ: 250, gov: 0.15, why: "RTVA withdrew in 2010 for financial reasons." },
  MA: { econ: 600, gov: 0.05, why: "SNRT has entered only once, in 1980." },
  MC: { econ: 400, gov: 0.1, why: "TMC last entered in 2006; talk of a return comes up often." },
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
const rivalKey = (a, b) => [a, b].sort().join("-");
const isRivalPair = (a, b) => RIVALS.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
const rivalThaw = (a, b) => (typeof career !== "undefined" && career?.thaw?.[rivalKey(a, b)]) || 0;
const areRivals = (a, b) => isRivalPair(a, b) && rivalThaw(a, b) < 1;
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

const UNION_JACK =
  `<rect width="30" height="20" fill="#012169"/>` +
  `<path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/>` +
  `<path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.4"/>` +
  `<rect x="12" y="0" width="6" height="20" fill="#fff"/><rect x="0" y="7" width="30" height="6" fill="#fff"/>` +
  `<rect x="13" y="0" width="4" height="20" fill="#C8102E"/><rect x="0" y="8" width="30" height="4" fill="#C8102E"/>`;

const EAGLE_D =
  "M15 6.2 13.8 4.4 12.6 4.2 12.9 5.3 12 5.6 13.2 6.6 13.4 7.6 11.8 6.2 8.6 5.4 9.6 6.6 8.2 6.8 9.6 7.9 8.4 8.4 " +
  "10.2 9.2 9.4 10 11.4 10.2 12.8 11.2 13.2 12.8 12.2 15.4 14.2 14.2 15 15.8 15.8 14.2 17.8 15.4 16.8 12.8 17.2 11.2 " +
  "18.6 10.2 20.6 10 19.8 9.2 21.6 8.4 20.4 7.9 21.8 6.8 20.4 6.6 21.4 5.4 18.2 6.2 16.6 7.6 16.8 6.6 18 5.6 17.1 5.3 17.4 4.2 16.2 4.4Z";

const FLAG_ART = {
  SE: nordic("#006AA7", "#FECC00"),
  NO: nordic("#BA0C2F", "#FFFFFF", "#00205B"),
  FI: nordic("#FFFFFF", "#002F6C"),
  EE: stripes(["#0072CE", "#000000", "#FFFFFF"]),
  LT: stripes(["#FDB913", "#006A44", "#C1272D"]),
  GB: UNION_JACK,
  IE: stripes(["#169B62", "#FFFFFF", "#FF883E"], true),
  FR: stripes(["#002395", "#FFFFFF", "#ED2939"], true),
  BE: stripes(["#000000", "#FDDA24", "#EF3340"], true),
  NL: stripes(["#AE1C28", "#FFFFFF", "#21468B"]),
  DE: stripes(["#000000", "#DD0000", "#FFCE00"]),
  CH:
    `<rect width="30" height="20" fill="#DA291C"/>` +
    `<rect x="13" y="4" width="4" height="12" fill="#fff"/><rect x="9" y="8" width="12" height="4" fill="#fff"/>`,
  AT: stripes(["#ED2939", "#FFFFFF", "#ED2939"]),
  AU:
    `<rect width="30" height="20" fill="#012169"/>` +
    `<svg x="0" y="0" width="15" height="10" viewBox="0 0 30 20">${UNION_JACK}</svg>` +
    `<circle cx="7.5" cy="15" r="1.7" fill="#fff"/><circle cx="22.5" cy="4" r="0.9" fill="#fff"/>` +
    `<circle cx="26" cy="9" r="0.9" fill="#fff"/><circle cx="19.5" cy="9.5" r="0.9" fill="#fff"/>` +
    `<circle cx="22.5" cy="16" r="1" fill="#fff"/><circle cx="24" cy="12" r="0.5" fill="#fff"/>`,
  IT: stripes(["#009246", "#FFFFFF", "#CE2B37"], true),
  ES: stripes(["#AA151B", "#F1BF00", "#AA151B"], false, [1, 2, 1]),
  PT:
    `<rect width="12" height="20" fill="#046A38"/><rect x="12" width="18" height="20" fill="#DA291C"/>` +
    `<circle cx="12" cy="10" r="3.8" fill="none" stroke="#FFE900" stroke-width="1"/><path d="M8.2 10h7.6M12 6.2v7.6" stroke="#FFE900" stroke-width="0.5"/>` +
    `<path d="M10.2 7.8h3.6v3.2c0 1.1-.8 1.8-1.8 2.1-1-.3-1.8-1-1.8-2.1z" fill="#fff" stroke="#DA291C" stroke-width="0.5"/>` +
    `<path d="M11.3 9h1.4M11.3 10.3h1.4M11.3 11.5h1.4" stroke="#0D3E9C" stroke-width="0.6"/>`,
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
  RS: stripes(["#C6363C", "#0C4076", "#FFFFFF"]),
  HR:
    stripes(["#FF0000", "#FFFFFF", "#171796"]) +
    `<rect x="12" y="5.5" width="6" height="7.5" fill="#fff" stroke="#171796" stroke-width="0.4"/>` +
    [0, 1, 2]
      .flatMap((r) => [0, 1, 2].map((c) => ((r + c) % 2 ? "" : `<rect x="${12 + c * 2}" y="${5.5 + r * 2.5}" width="2" height="2.5" fill="#FF0000"/>`)))
      .join(""),
  AM: stripes(["#D90012", "#0033A0", "#F2A800"]),
  AZ:
    stripes(["#00B5E2", "#EF3340", "#509E2F"]) +
    `<circle cx="14.2" cy="10" r="2.6" fill="#fff"/><circle cx="15" cy="10" r="2.1" fill="#EF3340"/>` +
    `<rect x="16.9" y="9.1" width="1.8" height="1.8" fill="#fff"/><rect x="16.9" y="9.1" width="1.8" height="1.8" fill="#fff" transform="rotate(45 17.8 10)"/>`,
  LV: stripes(["#9E3039", "#FFFFFF", "#9E3039"], false, [2, 1, 2]),
  DK: nordic("#C8102E", "#FFFFFF"),
  IS: nordic("#02529C", "#FFFFFF", "#DC1E35"),
  LU: stripes(["#EF3340", "#FFFFFF", "#00A3E0"]),
  MT:
    stripes(["#FFFFFF", "#CF142B"], true) +
    `<path d="M3.2 2.2h1.6v1.4h1.4v1.6H4.8v1.4H3.2V5.2H1.8V3.6h1.4z" fill="#A7A9AC" stroke="#CF142B" stroke-width="0.3"/>`,
  SM:
    stripes(["#FFFFFF", "#5EB6E4"]) +
    `<rect x="13.4" y="4.8" width="3.2" height="1.3" fill="#D3AE3B"/>` +
    `<path d="M13 6.5h4v4c0 1.4-1 2.3-2 2.8-1-.5-2-1.4-2-2.8z" fill="#5EB6E4" stroke="#D3AE3B" stroke-width="0.5"/>` +
    `<path d="M13.8 9.5h2.4M14.2 8.2v1.3M15 7.8v1.7M15.8 8.2v1.3" stroke="#fff" stroke-width="0.5"/>`,
  GE:
    `<rect width="30" height="20" fill="#fff"/><rect x="13" width="4" height="20" fill="#FF0000"/><rect y="8" width="30" height="4" fill="#FF0000"/>` +
    [[6.5, 4], [23.5, 4], [6.5, 16], [23.5, 16]]
      .map(([x, y]) => `<rect x="${x - 0.6}" y="${y - 2}" width="1.2" height="4" fill="#FF0000"/><rect x="${x - 2}" y="${y - 0.6}" width="4" height="1.2" fill="#FF0000"/>`)
      .join(""),
  CZ:
    stripes(["#FFFFFF", "#D7141A"]) + `<path d="M0 0L15 10L0 20Z" fill="#11457E"/>`,
  SI:
    stripes(["#FFFFFF", "#005DA4", "#ED1C24"]) +
    `<path d="M6 3.5h5v4.5c0 2-1.3 3-2.5 3.6C7.3 11 6 10 6 8z" fill="#005DA4" stroke="#ED1C24" stroke-width="0.5"/>` +
    `<path d="M6.6 9l1.2-1.6.7.9.7-.9 1.2 1.6" stroke="#fff" stroke-width="0.6" fill="none"/>`,
  RO: stripes(["#002B7F", "#FCD116", "#CE1126"], true),
  MD:
    stripes(["#0046AE", "#FFD200", "#CC092F"], true) +
    `<path d="M12.6 7l1.2 1.2L15 6.8l1.2 1.4L17.4 7l-.4 2.4h-4z" fill="#8C5C2C"/>` +
    `<path d="M13.4 9.4h3.2v2.6c0 1-.8 1.6-1.6 1.9-.8-.3-1.6-.9-1.6-1.9z" fill="#CC092F" stroke="#8C5C2C" stroke-width="0.4"/>`,
  BG: stripes(["#FFFFFF", "#00966E", "#D62612"]),
  AL: `<rect width="30" height="20" fill="#E41E20"/><path d="${EAGLE_D}" fill="#000"/>`,
  ME:
    `<rect width="30" height="20" fill="#D3AE3B"/><rect x="1" y="1" width="28" height="18" fill="#C40308"/>` +
    `<path d="${EAGLE_D}" fill="#D3AE3B" transform="translate(15 10) scale(0.62) translate(-15 -10)"/>`,
  MK:
    `<rect width="30" height="20" fill="#D20000"/>` +
    `<path fill="#FFE600" d="M15 10L3.6 0H0V2.4ZM15 10L26.4 0H30V2.4ZM15 10L3.6 20H0V17.6ZM15 10L26.4 20H30V17.6ZM15 10L13.4 0H16.6ZM15 10L13.4 20H16.6ZM15 10L0 8.4V11.6ZM15 10L30 8.4V11.6Z"/>` +
    `<circle cx="15" cy="10" r="3.4" fill="#FFE600" stroke="#D20000" stroke-width="0.6"/>`,
};

// Flag artwork: country-flag-icons 1.5.13 (MIT, 3:2), inlined so nothing loads from outside.
// Each flag is drawn as its own image, so ids inside one flag never clash with another.
const FLAG_SVG = {
  CA: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"1200 0 7200 4800\"><path fill=\"#d52b1e\" d=\"m0 0h2400l99 99h4602l99-99h2400v4800h-2400l-99-99h-4602l-99 99H0z\"/><path fill=\"#fff\" d=\"m2400 0h4800v4800h-4800zm2490 4430-45-863a95 95 0 0 1 111-98l859 151-116-320a65 65 0 0 1 20-73l941-762-212-99a65 65 0 0 1-34-79l186-572-542 115a65 65 0 0 1-73-38l-105-247-423 454a65 65 0 0 1-111-57l204-1052-327 189a65 65 0 0 1-91-27l-332-652-332 652a65 65 0 0 1-91 27l-327-189 204 1052a65 65 0 0 1-111 57l-423-454-105 247a65 65 0 0 1-73 38l-542-115 186 572a65 65 0 0 1-34 79l-212 99 941 762a65 65 0 0 1 20 73l-116 320 859-151a95 95 0 0 1 111 98l-45 863z\"/></svg>",
  SE: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#0052B4\" d=\"M0 85.333h512V426.67H0z\"/><path fill=\"#FFDA44\" d=\"M192 85.33h-64v138.666H0v64h128v138.666h64V287.996h320v-64H192z\"/></svg>",
  NO: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#D80027\" d=\"M0 85.334h512v341.337H0z\"/><path fill=\"#FFF\" d=\"M512 295.883H202.195v130.783H122.435V295.883H0V216.111h122.435V85.329H202.195v130.782H512V277.329z\"/><path fill=\"#2E52B2\" d=\"M512 234.666v42.663H183.652v149.337h-42.674V277.329H0v-42.663h140.978V85.329h42.674v149.337z\"/></svg>",
  FI: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#2E52B2\" d=\"M513 129.3V212H203.7v130H121V212H0v-82.7h121V0h82.7v129.3z\"/></svg>",
  EE: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#111\" d=\"M0 0h513v342H0z\"/><path fill=\"#368FD8\" d=\"M0 0h513v114H0z\"/><path fill=\"#FFF\" d=\"M0 228h513v114H0z\"/></svg>",
  LT: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#6DA544\" d=\"M0 0h513v342H0z\"/><path fill=\"#FFDA44\" d=\"M0 0h513v114H0z\"/><path fill=\"#D80027\" d=\"M0 228h513v114H0z\"/></svg>",
  LV: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><g fill=\"#A2001D\"><path class=\"st1\" d=\"M0 0h513v127.6H0zM0 214.4h513V342H0z\"/></g></svg>",
  DK: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#c60c30\" d=\"M0 0h513v342H0z\"/><path fill=\"#FFF\" d=\"M190 0h-60v140H0v60h130v142h60V200h323v-60H190z\"/></svg>",
  IS: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#0052B4\" d=\"M0 0h513v342H0z\"/><path fill=\"#FFF\" d=\"M513 210.6H202.2v130.7H122.4V210.6H0V130.8h122.4V0H202.2v130.8H513v18.5l-1 42.7z\"/><path fill=\"#D80027\" d=\"M513 149.3V192H183.7v149.3H141V192H0v-42.7h141V0h42.7v149.3z\"/></svg>",
  GB: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><g fill=\"#FFF\"><path d=\"M0 0h513v341.3H0V0z\"/><path d=\"M311.7 230 513 341.3v-31.5L369.3 230h-57.6zM200.3 111.3 0 0v31.5l143.7 79.8h56.6z\"/></g><g fill=\"#0052B4\"><path d=\"M393.8 230 513 295.7V230H393.8zm-82.1 0L513 341.3v-31.5L369.3 230h-57.6zm146.9 111.3-147-81.7v81.7h147zM90.3 230 0 280.2V230h90.3zm110 14.2v97.2H25.5l174.8-97.2zM118.2 111.3 0 45.6v65.7h118.2zm82.1 0L0 0v31.5l143.7 79.8h56.6zM53.4 0l147 81.7V0h-147zM421.7 111.3 513 61.1v50.2h-91.3zm-110-14.2V0h174.9L311.7 97.1z\"/></g><g fill=\"#D80027\"><path d=\"M288 0h-64v138.7H0v64h224v138.7h64V202.7h224v-64H288V0z\"/><path d=\"M311.7 230 513 341.3v-31.5L369.3 230h-57.6zM143.7 230 0 309.9v31.5L200.3 230h-56.6zM200.3 111.3 0 0v31.5l143.7 79.8h56.6zM368.3 111.3 513 31.5V0L311.7 111.3h56.6z\"/></g></svg>",
  IE: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#169B62\" d=\"M0 0h171v342H0z\"/><path fill=\"#FF883E\" d=\"M342 0h171v342H342z\"/></svg>",
  FR: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#0052B4\" d=\"M0 0h171v342H0z\"/><path fill=\"#D80027\" d=\"M342 0h171v342H342z\"/></svg>",
  BE: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#fdda25\" d=\"M0 0h513v342H0z\"/><path d=\"M0 0h171v342H0z\"/><path fill=\"#ef3340\" d=\"M342 0h171v342H342z\"/></svg>",
  NL: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 114h513v114H0z\"/><path fill=\"#cd1f2a\" d=\"M0 0h513v114H0z\"/><path fill=\"#1d4185\" d=\"M0 228h513v114H0z\"/></svg>",
  DE: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#D80027\" d=\"M0 0h513v342H0z\"/><path d=\"M0 0h513v114H0z\"/><path fill=\"#FFDA44\" d=\"M0 228h513v114H0z\"/></svg>",
  CH: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 513 342\"><path fill=\"red\" d=\"M0 85.337h513v342H0z\"/><path fill=\"#FFF\" d=\"M356.174 222.609h-66.783v-66.783h-66.782v66.783h-66.783v66.782h66.783v66.783h66.782v-66.783h66.783z\"/></svg>",
  AT: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 114h513v114H0z\"/><path fill=\"#D80027\" d=\"M0 0h513v114H0zM0 228h513v114H0z\"/></svg>",
  AU: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#10338c\" d=\"M0 0h513v342H0z\"/><g fill=\"#FFF\"><path d=\"M222.2 170.7c.3-.3.5-.6.8-.9-.2.3-.5.6-.8.9zM188 212.6l11 22.9 24.7-5.7-11 22.8 19.9 15.8-24.8 5.6.1 25.4-19.9-15.9-19.8 15.9.1-25.4-24.8-5.6 19.9-15.8-11.1-22.8 24.8 5.7zM385.9 241.1l5.2 10.9 11.8-2.7-5.3 10.9 9.5 7.5-11.8 2.6v12.2l-9.4-7.6-9.5 7.6.1-12.2-11.8-2.6 9.5-7.5-5.3-10.9 11.8 2.7zM337.3 125.1l5.2 10.9 11.8-2.7-5.3 10.9 9.5 7.5-11.8 2.7v12.1l-9.4-7.6-9.5 7.6.1-12.1-11.9-2.7 9.5-7.5-5.3-10.9L332 136zM385.9 58.9l5.2 10.9 11.8-2.7-5.3 10.9 9.5 7.5-11.8 2.7v12.1l-9.4-7.6-9.5 7.6.1-12.1-11.8-2.7 9.5-7.5-5.3-10.9 11.8 2.7zM428.4 108.6l5.2 10.9 11.8-2.7-5.3 10.9 9.5 7.5-11.8 2.6V150l-9.4-7.6-9.5 7.6v-12.2l-11.8-2.6 9.5-7.5-5.3-10.9 11.8 2.7zM398 166.5l4.1 12.7h13.3l-10.8 7.8 4.2 12.7-10.8-7.9-10.8 7.9 4.1-12.7-10.7-7.8h13.3z\"/><path d=\"M254.8 0v30.6l-45.1 25.1h45.1V115h-59.1l59.1 32.8v22.9h-26.7l-73.5-40.9v40.9H99v-48.6l-87.4 48.6H-1.2v-30.6L44 115H-1.2V55.7h59.1L-1.2 22.8V0h26.7L99 40.8V0h55.6v48.6L242.1 0z\"/></g><path fill=\"#D80027\" d=\"M142.8 0h-32v69.3h-112v32h112v69.4h32v-69.4h112v-32h-112z\"/><path fill=\"#0052B4\" d=\"m154.6 115 100.2 55.7v-15.8L183 115z\"/><path fill=\"#FFF\" d=\"m154.6 115 100.2 55.7v-15.8L183 115z\"/><g fill=\"#D80027\"><path d=\"m154.6 115 100.2 55.7v-15.8L183 115zM70.7 115l-71.9 39.9v15.8L99 115z\"/></g><path fill=\"#0052B4\" d=\"M99 55.7-1.2 0v15.7l71.9 40z\"/><path fill=\"#FFF\" d=\"M99 55.7-1.2 0v15.7l71.9 40z\"/><g fill=\"#D80027\"><path d=\"M99 55.7-1.2 0v15.7l71.9 40zM183 55.7l71.8-40V0L154.6 55.7z\"/></g></svg>",
  LU: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#D80027\" d=\"M0 0h513v114H0z\"/><path fill=\"#338AF3\" d=\"M0 228h513v114H0z\"/></svg>",
  IT: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#009246\" d=\"M0 0h171v342H0z\"/><path fill=\"#CE2B37\" d=\"M342 0h171v342H342z\"/></svg>",
  ES: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 22.5 15\"><path fill=\"#FFF\" d=\"M0 0h22.5v15H0V0z\"/><path fill=\"#D03433\" d=\"M0 0h22.5v4H0V0zm0 11h22.5v4H0v-4z\"/><path fill=\"#FBCA46\" d=\"M0 4h22.5v7H0V4z\"/><path fill=\"#FFF\" d=\"M7.8 7h1v.5h-1V7z\"/><path fill=\"#A41517\" d=\"M7.2 8.5c0 .3.3.5.6.5s.6-.2.6-.5L8.5 7H7.1l.1 1.5zM6.6 7c0-.3.2-.5.4-.5h1.5c.3 0 .5.2.5.4V7l-.1 1.5c-.1.6-.5 1-1.1 1-.6 0-1-.4-1.1-1L6.6 7z\"/><path fill=\"#A41517\" d=\"M6.8 7.5h2V8h-.5l-.5 1-.5-1h-.5v-.5zM5.3 6h1v3.5h-1V6zm4 0h1v3.5h-1V6zm-2.5-.5c0-.3.2-.5.5-.5h1c.3 0 .5.2.5.5v.2c0 .2-.1.3-.3.3H7c-.1 0-.2-.1-.2-.2v-.3z\"/></svg>",
  PT: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#D80027\" d=\"M0 85.337h512v341.326H0z\"/><path fill=\"#046A38\" d=\"M196.641 85.337v341.326H0V85.337z\"/><circle fill=\"#FFDA44\" cx=\"196.641\" cy=\"256\" r=\"64\"/><path fill=\"#D80027\" d=\"M160.638 224v40.001c0 19.882 16.118 36 36 36s36-16.118 36-36V224h-72z\"/><path fill=\"#FFF\" d=\"M196.638 276c-6.617 0-12-5.383-12-12v-16h24.001v16c-.001 6.616-5.385 12-12.001 12z\"/></svg>",
  GR: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><g fill=\"#0d5eaf\"><path d=\"M0 0h513v38H0zM0 76h513v38H0zM0 152h513v38H0zM0 228h513v38H0zM0 304h513v38H0z\"/><path d=\"M0 0h190v190H0z\"/></g><g fill=\"#FFF\"><path d=\"M0 76h190v38H0z\"/><path d=\"M76 0h38v190H76z\"/></g></svg>",
  CY: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#DB7D00\" d=\"M141.7 154.7s.2 67.1 74.7 65.3l4.5 13.9h8.9s-7.4-41.1 60.1-41.5c0 0 0-27.6 27.6-27.6H359s-66-51.8 58.9-118l1.8-13.1s-129.9 71-198.9 57.2c0 0 10.7 42.5-10.8 42.5-10.8 0-9.7-8.1-32.3-8.1-18.7 0-17.3 19.7-26.3 19.5-8.9-.2-18.8-12.3-19.6-10.2-.7 2.1 9.9 20.1 9.9 20.1z\"/><g fill=\"#006651\"><path d=\"M237.2 308.1c6.9-5 13-6.6 22.4-8.3s19.4-4.4 24.6-5.8-17.7 6.6-23.5 8.3c-5.8 1.6-23.5 5.8-23.5 5.8zM275.1 293.4c-1.9-11.9 2.8-24.3 13.5-29.3 2.5 8.6-5.2 23.2-13.5 29.3zM293.3 287.2c-5.8-9.8 4-22.6 11.1-28.8 3.3 6-2.5 23.7-11.1 28.8zM310.2 279.6c-6.2-8.4 1.1-23.2 8.8-29 3.1 8.2.1 23.2-8.8 29zM327.1 269c-5.6-8-1.7-20.4 6.3-28.4 5.8 6.6.9 21-6.3 28.4zM340.6 258.3c-4.7-7.5 1.1-25.4 8.6-30.4 3.3 6.6.8 25.4-8.6 30.4zM351.4 255.5c-1.4-10.8 17.4-22.7 25.2-22.4-.9 8.9-8.9 18.6-25.2 22.4zM340.9 267.7c8.8-9.1 26-9.1 32.1-7.2-1.7 5.3-21.9 16.9-32.1 7.2z\"/><path d=\"M328.7 276.8c12.4-3.3 20.5-6.1 27.9 1.7-5.2 6.6-25.4 4.7-27.9-1.7zM311 284.8c11.9-6.4 26.3 3 28.5 8.6-13.3 5.5-28.7-7.2-28.5-8.6zM294.7 294c10.8-4.1 23.2 1.4 28.2 7.5-5.8 2.7-21 5.7-28.2-7.5zM279.8 298.7c12.4-1.4 24.4 8 27 13.4-15.9 1.5-22-3.2-27-13.4zM275.8 308.1c-6.9-5-13-6.6-22.4-8.3-9.4-1.7-19.4-4.4-24.6-5.8-5.3-1.4 17.7 6.6 23.5 8.3 5.8 1.6 23.5 5.8 23.5 5.8zM237.9 293.4c1.9-11.9-2.8-24.3-13.5-29.3-2.5 8.6 5.2 23.2 13.5 29.3zM219.7 287.2c5.8-9.8-4-22.6-11.1-28.8-3.3 6 2.5 23.7 11.1 28.8zM202.8 279.6c6.2-8.4-1.1-23.2-8.8-29-3.1 8.2-.1 23.2 8.8 29zM185.9 269c5.6-8 1.7-20.4-6.3-28.4-5.8 6.6-.9 21 6.3 28.4zM172.4 258.3c4.7-7.5-1.1-25.4-8.6-30.4-3.3 6.6-.8 25.4 8.6 30.4zM161.6 255.5c1.4-10.8-17.4-22.7-25.2-22.4.9 8.9 8.9 18.6 25.2 22.4zM172.1 267.7c-8.8-9.1-26-9.1-32.1-7.2 1.7 5.3 21.9 16.9 32.1 7.2z\"/><path d=\"M184.3 276.8c-12.4-3.3-20.5-6.1-27.9 1.7 5.2 6.6 25.4 4.7 27.9-1.7zM202 284.8c-11.9-6.4-26.3 3-28.5 8.6 13.3 5.5 28.7-7.2 28.5-8.6zM218.3 294c-10.8-4.1-23.2 1.4-28.2 7.5 5.8 2.7 21 5.7 28.2-7.5zM233.2 298.7c-12.4-1.4-24.4 8-27 13.4 15.9 1.5 22-3.2 27-13.4z\"/></g></svg>",
  IL: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><g fill=\"#2E52B2\"><path d=\"M340.6 122.4h-56.1l-28-48.6-28 48.6h-56.1l28 48.6-28 48.6h56.1l28 48.6 28-48.6h56.1l-28-48.6 28-48.6zM293.2 171 276 204.2h-38.9L219.8 171l17.2-33.2h38.9l17.3 33.2zm-36.7-71.8 11.9 23.3h-23.9l12-23.3zm-58.3 38.6h23.9l-10.8 21-13.1-21zm0 66.4 13-22.1 11.9 22.1h-24.9zm58.3 37.5-11.9-22.1h23.9l-12 22.1zm59.4-37.5h-25l11.9-22.1 13.1 22.1zm-26.1-66.4h26.1l-13 22.1-13.1-22.1zM0 21.3h512V64H0zM0 277.3h512V320H0z\"/></g></svg>",
  MT: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#C31B28\" d=\"M256 0h256.5v342H256z\"/><path fill=\"#ACABB1\" stroke=\"#C31B28\" stroke-width=\"2\" d=\"M101.2 68.2V33H66v35.2H30.8v35.2H66v35.2h35.2v-35.2h35.2V68.2z\"/></svg>",
  SM: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#338AF3\" d=\"M0 85.34h512v341.326H0z\"/><path fill=\"#FFF\" d=\"M512 85.334v166.69L0 256.175V85.334z\"/><path fill=\"#6DA544\" d=\"M323.744 203.099 256 270.843l-67.744-67.744a81.156 81.156 0 0 0-13.879 45.483v22.261c0 35.744 23.097 66.193 55.148 77.213-4.277 8.385-3.556 18.848 2.712 26.671l24.258-19.439 24.258 19.439c6.342-7.915 7.011-18.534 2.564-26.968 31.614-11.261 54.308-41.485 54.308-76.916v-22.261a81.174 81.174 0 0 0-13.881-45.483z\"/><path fill=\"#FFDA44\" d=\"M256 330.206c-32.732 0-59.362-26.63-59.362-59.362v-22.261c0-32.733 26.63-59.363 59.362-59.363s59.362 26.63 59.362 59.362v22.261c0 32.733-26.63 59.363-59.362 59.363z\"/><path fill=\"#338AF3\" d=\"M293.101 270.843v-22.261c0-20.458-16.643-37.101-37.101-37.101s-37.101 16.643-37.101 37.101v22.261L256 278.264l37.101-7.421z\"/><path fill=\"#6DA544\" d=\"M218.899 270.843c0 20.458 16.643 37.101 37.101 37.101s37.101-16.643 37.101-37.101h-74.202z\"/><path fill=\"#FFDA44\" d=\"M300.522 189.22c0-12.295-9.966-22.261-22.261-22.261a22.173 22.173 0 0 0-14.84 5.672v-13.093h7.421v-14.84h-7.421v-7.421h-14.84v7.421h-7.421v14.84h7.421v13.093a22.177 22.177 0 0 0-14.841-5.672c-12.295 0-22.261 9.966-22.261 22.261 0 6.591 2.867 12.512 7.421 16.589v13.093h74.203v-13.093c4.552-4.077 7.419-9.997 7.419-16.589z\"/></svg>",
  UA: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#FFD700\" d=\"M0 85.337h512v341.326H0z\"/><path fill=\"#0057B7\" d=\"M0 85.337h512V256H0z\"/></svg>",
  PL: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><g fill=\"#FFF\"><path d=\"M0 85.337h512v341.326H0z\"/><path d=\"M0 85.337h512V256H0z\"/></g><path fill=\"#D80027\" d=\"M0 256h512v170.663H0z\"/></svg>",
  RS: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#0052B4\" d=\"M0 85.331h512v341.337H0z\"/><path fill=\"#D80027\" d=\"M0 85.331h512v113.775H0z\"/><path fill=\"#FFF\" d=\"M0 312.882h512v113.775H0z\"/><path fill=\"#D80027\" d=\"M129.468 181.793v85.136c0 48.429 63.267 63.267 63.267 63.267S256 315.356 256 266.929v-85.136H129.468z\"/><g fill=\"#FFDA44\"><path d=\"M155.634 196.634h74.201v-29.681l-14.841 7.42-22.261-22.26-22.259 22.26-14.84-7.42zM241.16 278.782l-48.231-48.231-48.231 48.231 15.741 15.74 32.49-32.49 32.49 32.49z\"/></g><path fill=\"#FFF\" d=\"M241.16 233.734h-22.504a14.74 14.74 0 0 0 2.001-7.418c0-8.196-6.645-14.84-14.84-14.84-5.663 0-10.581 3.172-13.083 7.836-2.502-4.663-7.421-7.836-13.083-7.836-8.195 0-14.84 6.644-14.84 14.84 0 2.706.736 5.235 2.001 7.418h-22.114c0 8.196 7.139 14.84 15.334 14.84h-.494c0 8.196 6.644 14.84 14.84 14.84 0 7.257 5.211 13.286 12.094 14.576l-11.694 26.401a48.075 48.075 0 0 0 18.149 3.544 48.079 48.079 0 0 0 18.149-3.544l-11.694-26.401c6.883-1.29 12.094-7.319 12.094-14.576 8.196 0 14.84-6.644 14.84-14.84h-.494c8.199 0 15.338-6.644 15.338-14.84z\"/></svg>",
  HR: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#D80027\" d=\"M0 0h513v114H0z\"/><path fill=\"#0052B4\" d=\"M0 228h513v114H0z\"/><g fill=\"#338AF3\"><path d=\"M309.3 113.2v-44l17.5-14.4 17.7 14.4v44zM203.7 113.2v-44l-17.3-14.4-17.9 14.4v44zM238.9 113.2v-44l17.6-14.4 17.6 14.4v44z\"/></g><g fill=\"#0052B4\"><path d=\"M309.3 113.2h-35.2v-44l17.5-14.4 17.7 14.4zM238.9 113.2h-35.2v-44l17.5-14.4 17.7 14.4z\"/></g><path stroke=\"#D80027\" fill=\"#FFF\" d=\"M168.5 113.2v101.9c0 24.3 14.4 46.2 35.4 59.4 21.3 13.4 42.1 14.7 52.6 14.7s31.4-1.7 52.6-14.8c21-13 35.4-35.1 35.4-59.3V113.2h-176z\"/><g fill=\"#D80027\"><path d=\"M168.5 113.2h35.2v35.2h-35.2zM238.9 113.2h35.2v35.2h-35.2zM309.3 113.2h35.2v35.2h-35.2zM203.7 148.4h35.2v35.2h-35.2zM274.1 148.4h35.2v35.2h-35.2zM168.5 183.6h35.2v35.2h-35.2zM203.7 218.8h35.2V254h-35.2zM238.9 183.6h35.2v35.2h-35.2zM309.3 183.6h35.2v35.2h-35.2zM274.1 218.8h35.2V254h-35.2zM309.3 274.3c8.6-5.4 16.2-12.3 22-20.3h-22v20.3zM181.7 254c5.8 8 13.3 14.9 22 20.4V254h-22zM238.9 254v33.7c7.2 1.2 13.3 1.5 17.6 1.5 4.3 0 10.4-.3 17.6-1.6V254h-35.2z\"/></g></svg>",
  AM: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#0033A0\" d=\"M0 0h513v342H0z\"/><path fill=\"#D90012\" d=\"M0 0h513v114H0z\"/><path fill=\"#F2A800\" d=\"M0 228h513v114H0z\"/></svg>",
  AZ: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#ef3340\" d=\"M0 0h513v342H0z\"/><path fill=\"#00b5e2\" d=\"M0 0h513v114H0z\"/><path fill=\"#509e2f\" d=\"M0 228h513v114H0z\"/><g fill=\"#FFF\"><path d=\"M265.6 212.6c-23 0-41.6-18.6-41.6-41.6s18.6-41.6 41.6-41.6c7.2 0 13.9 1.8 19.8 5-9.2-9-21.9-14.6-35.8-14.6-28.3 0-51.2 22.9-51.2 51.2s22.9 51.2 51.2 51.2c13.9 0 26.6-5.6 35.8-14.6-5.9 3.2-12.6 5-19.8 5z\"/><path d=\"m297.6 142.2 5.5 15.5 14.9-7.1-7.1 14.9 15.5 5.5-15.5 5.5 7.1 14.9-14.9-7.1-5.5 15.5-5.5-15.5-14.9 7.1 7.1-14.9-15.5-5.5 15.5-5.5-7.1-14.9 14.9 7.1z\"/></g></svg>",
  GE: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 22.5 15\"><path fill=\"#FFF\" d=\"M0 0h22.5v15H0V0z\"/><path fill=\"#eb000e\" d=\"M9.75 6H0v3h9.75v6h3V9h9.75V6h-9.75V0h-3v6z\"/><path fill=\"#eb000e\" d=\"m17.3 2.7-.2-1.2h1l-.2 1.2 1.2-.2v1l-1.2-.2.2 1.2h-1l.2-1.2-1.2.2v-1l1.2.2zm-12.7 0-.2-1.2h1l-.2 1.2 1.2-.2v1l-1.2-.2.2 1.2h-1l.2-1.2-1.2.2v-1l1.2.2zm0 9-.2-1.2h1l-.2 1.2 1.2-.2v1l-1.2-.2.2 1.2h-1l.2-1.2-1.2.2v-1l1.2.2zm12.7 0-.2-1.2h1l-.2 1.2 1.2-.2v1l-1.2-.2.2 1.2h-1l.2-1.2-1.2.2v-1l1.2.2z\"/></svg>",
  CZ: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#11457e\" d=\"M0 0h513v342H0z\"/><path fill=\"#d7141a\" d=\"M513 171v171H0l215-171z\"/><path fill=\"#FFF\" d=\"M513 0v171H215.185L0 0z\"/></svg>",
  SI: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#FFF\" d=\"M0 85.337h512v341.326H0z\"/><path fill=\"#0052B4\" d=\"M0 199.112h512v113.775H0z\"/><path fill=\"#D80027\" d=\"M0 312.888h512v113.775H0z\"/><path fill=\"#FFF\" d=\"M233.606 196.639v14.837c0 34.081-44.522 44.522-44.522 44.522s-44.522-10.44-44.522-44.522v-14.837l-.145-44.188 89.043-.266.146 44.454z\"/><path fill=\"#0052B4\" d=\"M233.606 196.639v14.837c0 34.081-44.522 44.522-44.522 44.522s-44.522-10.44-44.522-44.522v-14.837l-.145-44.188 89.043-.266.146 44.454z\"/><path fill=\"#FFF\" d=\"M233.606 196.639v14.837c0 34.081-44.522 44.522-44.522 44.522s-44.522-10.44-44.522-44.522v-14.837l14.848 14.837 29.674-22.261 29.685 22.261 14.837-14.837z\"/></svg>",
  RO: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#FCD116\" d=\"M0 85.331h512v341.326H0z\"/><path fill=\"#002B7F\" d=\"M0 85.331h170.663v341.337H0z\"/><path fill=\"#CE1126\" d=\"M341.337 85.331H512v341.337H341.337z\"/></svg>",
  MD: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFD200\" d=\"M0 0h513v342H0z\"/><path fill=\"#CC092F\" d=\"M342 0h171v342H342z\"/><path fill=\"#0046AE\" d=\"M0 0h171v342H0z\"/><path fill=\"#AF7F59\" d=\"M206.2 129.1h33.2L256 79.3l16.6 49.8h33.2v99.6L256 262l-49.8-33.2v-99.7zm33.2 33.3v49.8h33.2v-49.8h-33.2z\"/></svg>",
  BG: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#00966e\" d=\"M0 0h513v342H0z\"/><path fill=\"#FFF\" d=\"M0 0h513v114H0z\"/><path fill=\"#d62612\" d=\"M0 228h513v114H0z\"/></svg>",
  AL: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 90 60\"><path fill=\"#ED2024\" d=\"M0 0h90v60H0z\"/><path fill=\"#212121\" d=\"M32.5 12.2v16l7.1 2.5-5 4.9 2.4 3 5.3-5.5 1.2 2.3-3 4.9 3.6 5.6-1.8 2.6 2.8 3.6 2.7-3.7-1.5-2.6 3-5.8-2.7-4.6 1.2-2.3 5.2 5.5 2.5-2.9-5.2-5.1 7.2-2.6V12.2l-5.2 1.9-.1 3.8-3.3.3v-2.6l1.7-2.3 5.6-2.2-2.3-.4 1.4-1.2.9.4-.8-1.4L54 9l-1-1.1L47.5 9l1.4 1.1-3.8 4.9-3.8-4.8 1.3-1.1-5-1.2L36.2 9l-1.5-.4-.8 1.4.9-.6 1.6 1.1-2.3.5 5.5 2 1.6 2.3v2.9l-3.3-.3v-3.6z\"/><g fill=\"#212121\"><path d=\"M26.2 25h6.4v2.5h-6.4zM26.2 20.9h6.4v2.7h-6.4zM26.2 16.7h6.4v2.6h-6.4zM26.2 12.7h6.4v2.5h-6.4z\"/></g><g fill=\"#212121\"><path d=\"M57.4 25h6.4v2.5h-6.4zM57.4 20.9h6.4v2.7h-6.4zM57.4 16.7h6.4v2.6h-6.4zM57.4 12.7h6.4v2.5h-6.4z\"/></g><path fill=\"#212121\" d=\"M53.4 36.1h6.4V38h-6.4zM30.2 36.1h6.4V38h-6.4z\"/></svg>",
  ME: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#E6BE53\" d=\"M0 0h513v342H0z\"/><path fill=\"#E01D24\" d=\"M20 20h473v302H20z\"/><path fill=\"#E6BE53\" d=\"M248.5 112.9c4.4 4.4 11.6 4.4 16 0l-4.7 4.7 22.7-22.7c4.9-4.5 12.1-5.6 18.2-2.8l2.1 1c5.7 2.9 6.7 8.7 2.3 13.1l4.7-4.7-22.8 22.8c-4.5 4.9-5.6 12.1-2.8 18.2l1 2.1c2.9 5.7 5.1 15.4 5.1 21.6v-11.3c0 6.2 4.4 9.1 10.2 6.2l2.1-1c5.7-2.9 6.7-8.7 2.3-13.1l4.7 4.7c-4.4-4.4-4.4-11.6 0-16l-4.7 4.7c5.2-5.5 9.6-11.6 13.1-18.2l1-2.1c2.9-5.7 6.3-15.1 7.9-21.2l5.8-23.3c1.5-6 5.9-6.8 9.6-1.8l20.2 26.9c3.8 5.1 6.9 14 6.9 20.6v22.4c0 6.3-2.2 15.8-5.1 21.7l-1 2.1c-3.5 6.6-7.9 12.7-13.1 18.2l-6.8 6.8c-5.4 5.2-11.5 9.6-18.2 13.1l-2.1 1c-5.7 2.9-15.5 5.1-21.6 5.1-6.2 0-6.9 2.2-1.1 5.1l2.1 1c5.7 2.9 13.8 8.7 18.2 13.1l-4.7-4.7c4.4 4.4 11.6 4.4 16 0l-4.7 4.7c4.4-4.4 11.6-4.4 16 0L339 226c4.6 4.9 5.7 12.1 2.9 18.2l-1 2.1c-2.9 5.7-10.4 10.2-16.4 10.2-7.5-.3-14.8-2-21.6-5.1l-2.1-1c-6.5-3.6-11.8-8.9-15.4-15.4l-1-2.1c-2.9-5.7-8.7-6.7-13.1-2.3l4.7-4.7c-4.4 4.7-5.2 11.8-1.8 17.3l10.3 15.4c3.4 5.1 2 12.1-3.1 15.5L266 284.4c-5.7 3.4-12.8 3.4-18.6 0L232 274.1c-5.1-3.4-6.5-10.3-3.1-15.5l10.3-15.4c3.4-5.5 2.6-12.6-1.8-17.3l4.7 4.7c-4.4-4.4-10.2-3.6-13.1 2.3l-1 2.1c-2.9 5.7-9.5 12.4-15.4 15.4l-2.1 1c-5.7 2.9-15.5 5.1-21.6 5.1-6.9-.3-13.1-4.2-16.4-10.2l-1-2.1c-2.8-6.1-1.6-13.3 2.9-18.2l-4.7 4.7c4.4-4.4 11.6-4.4 16 0L181 226c4.4 4.4 11.6 4.4 16 0l-4.7 4.7c5.5-5.2 11.6-9.6 18.2-13.1l2.1-1c5.7-2.9 5-5.1-1.1-5.1-7.5-.3-14.8-2-21.6-5.1l-2.1-1c-6.6-3.5-12.7-7.9-18.2-13.1l-6.8-6.8c-5.2-5.4-9.6-11.5-13.1-18.2l-1-2.1c-3.1-6.8-4.9-14.2-5.1-21.7V121c0-6.3 3.1-15.6 6.9-20.6l20.2-26.9c3.8-5.1 8.1-4.3 9.6 1.8l5.8 23.3c2 7.3 4.6 14.4 7.9 21.2l1 2.1c2.9 5.7 8.7 13.8 13.1 18.2l-4.7-4.7c4.4 4.4 4.4 11.6 0 16l4.7-4.7c-4.4 4.4-3.6 10.2 2.3 13.1l2.1 1c5.7 2.9 10.2 0 10.2-6.2v11.3c0-6.2 2.2-15.7 5.1-21.6l1-2.1c2.8-6.1 1.7-13.2-2.8-18.2l-22.7-22.7 4.7 4.7c-4.4-4.4-3.6-10.2 2.3-13.1l2.1-1c6.1-2.8 13.2-1.7 18.2 2.8l22.7 22.7-4.8-4.5zm-18-40.7c-4.4-4.4-3.2-9.5 2.8-11.5l12.4-4.2c6-2 15.5-2 21.5 0l12.4 4.2c6 2 7.2 7.1 2.8 11.5l-6.8 6.8c-5.3 4.7-12.1 7.5-19.2 7.9-6.2 0-14.8-3.5-19.2-7.9.1 0-6.7-6.8-6.7-6.8z\"/><path fill=\"#215F90\" d=\"M233.9 200.2c0 6.2 1.7 6.4 4.2.5 0 0 7.1-23.2 18.4-23.2 11.3 0 18.6 23.6 18.6 23.6 2.2 5.7 4 5.3 4-1.1v-11.2c0-18.7-10.1-33.9-22.6-33.9-12.5 0-22.6 15.2-22.6 33.9v11.4z\"/></svg>",
  MK: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#FFDA44\" d=\"M0 85.333h512V426.67H0z\"/><g fill=\"#D80027\"><path d=\"M383.875 426.662 256 252.286l26.827 174.376zM133.565 85.33 256 252.286 230.314 85.33zM229.171 426.662 256 252.286 128.124 426.662zM0 85.33V212.9l256 39.386L28.333 85.33zM0 426.662h18.212L256 252.286 0 291.67zM256 252.286 512 212.9V85.33h-28.331zM281.686 85.33 256 252.286 378.434 85.33zM512 426.662V291.671l-256-39.385 237.787 174.376z\"/><circle cx=\"256\" cy=\"252.29\" r=\"59.359\"/></g><circle fill=\"#FFDA44\" cx=\"256\" cy=\"252.29\" r=\"44.522\"/></svg>",
  TR: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#E30A17\" d=\"M0 0h513v342H0z\"/><path fill=\"#FFF\" d=\"M259.7 118.6c-13.1-9.5-29-14.6-45.3-14.5-40.8 0-73.8 30.8-73.8 68.9s33.1 68.9 73.8 68.9c17.1 0 32.9-5.4 45.3-14.5-30 38.6-85.7 45.6-124.3 15.5s-45.6-85.7-15.5-124.3 85.7-45.6 124.3-15.5c5.8 4.5 11 9.8 15.5 15.5zm39.9 65.8-18.1 21.9 1.2-28.4-26.4-10.4 27.3-7.6 1.8-28.3 15.6 23.7 27.5-7.1-17.5 22 15.3 23.9-26.7-9.7z\"/></svg>",
  HU: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFF\" d=\"M0 0h513v342H0z\"/><path fill=\"#CE2939\" d=\"M0 0h513v114H0z\"/><path fill=\"#477050\" d=\"M0 228h513v114H0z\"/></svg>",
  SK: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#FFF\" d=\"M0 85.337h512v341.326H0z\"/><path fill=\"#0052B4\" d=\"M0 196.641h512v118.717H0z\"/><path fill=\"#D80027\" d=\"M0 315.359h512v111.304H0z\"/><path fill=\"#FFF\" d=\"M129.468 181.799v85.136c0 48.429 63.267 63.267 63.267 63.267S256 315.362 256 266.935v-85.136H129.468z\"/><path fill=\"#D80027\" d=\"M146.126 184.294v81.941c0 5.472 1.215 10.64 3.623 15.485h85.97c2.408-4.844 3.623-10.012 3.623-15.485v-81.941h-93.216z\"/><path fill=\"#FFF\" d=\"M221.301 241.427h-21.425v-14.283h14.284v-14.283h-14.284v-14.284h-14.283v14.284h-14.282v14.283h14.282v14.283h-21.426v14.284h21.426v14.283h14.283v-14.283h21.425z\"/><path fill=\"#0052B4\" d=\"M169.232 301.658c9.204 5.783 18.66 9.143 23.502 10.636 4.842-1.494 14.298-4.852 23.502-10.636 9.282-5.833 15.79-12.506 19.484-19.939a24.878 24.878 0 0 0-14.418-4.583c-1.956 0-3.856.232-5.682.657-3.871-8.796-12.658-14.94-22.884-14.94-10.227 0-19.013 6.144-22.884 14.94a25.048 25.048 0 0 0-5.682-.657 24.88 24.88 0 0 0-14.418 4.583c3.691 7.433 10.198 14.106 19.48 19.939z\"/></svg>",
  BA: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#10338C\" d=\"M0 0h513.1v342H0z\"/><path fill=\"#F6C500\" d=\"M99.9 0h342v342\"/><g fill=\"#FFF\"><path d=\"M19.9 21.1 40.3 6.2 60.9 21 54 0H26.7z\"/><path d=\"M92.3 25.5 84.4 1.3l-7.8 24.2H51.3l20.5 14.8-7.8 24 20.4-14.8L105 64.3l-7.9-24 20.5-14.9z\"/><path d=\"m136.3 69.2-7.8-24-7.8 24H95.5l20.4 14.9-7.8 24 20.4-14.8 20.6 14.8-7.8-24 20.4-14.9z\"/><path d=\"m179.4 112.3-7.8-24.1-7.8 24.1h-25.3l20.5 14.9-7.8 24 20.4-14.8 20.6 14.8-7.9-24 20.5-15z\"/><path d=\"m222.5 155.3-7.8-24-7.8 24h-25.4l20.6 15-7.8 24 20.4-14.9 20.4 14.9-7.8-24 20.6-15z\"/><path d=\"m265.6 198.4-7.8-24-7.8 24h-25.4l20.6 14.9-7.8 24.1 20.4-14.9 20.4 14.9-7.8-24.2 20.5-14.8z\"/><path d=\"m308.7 241.5-7.9-24-7.8 24h-25.3l20.5 14.8-7.9 24.2 20.6-14.9 20.4 14.8-7.8-24.1 20.5-14.8z\"/><path d=\"m351.7 284.6-7.8-24.2-7.8 24.2h-25.3l20.4 14.8-7.8 24.1 20.5-14.9 20.5 14.9-7.8-24.1 20.4-14.8z\"/><path d=\"m387 303.5-7.9 24.1-25.3.1 19.8 14.3h26.6l19.9-14.4h-25.3z\"/></g></svg>",
  AD: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#FFDA44\" d=\"M0 0h513v342H0z\"/><path fill=\"#0052B4\" d=\"M0 0h171v342H0z\"/><path fill=\"#D80027\" d=\"M342 0h171v342H342zM198.9 113.6H256v64.8h-57.1z\"/><g stroke=\"#D80027\" stroke-width=\"7\"><path d=\"M267.6 113.6v64.7M284.2 113.6v64.7M300.8 113.6v64.7\"/></g><g stroke=\"#D80027\" stroke-width=\"5\"><path d=\"M247.4 178.4v64.7M234.1 178.4v64.7M220.8 178.5v53.9M207.1 178.5v47.1\"/></g><path fill=\"#FFDA44\" d=\"m199.9 146 27.6-32.4 28.5 32.3-28.1 32.4z\"/><path fill=\"#BC8B00\" d=\"M182.2 95.9v92.2c0 34.3 27.3 54.2 48.6 64.5-.8 1.4 25.1 8.3 25.1 8.3s25.9-6.9 25.1-8.3c21.4-10.3 48.6-30.1 48.6-64.5V95.9H182.2zm129.9 92.2c0 16.9-10 29.4-32.8 43.9-8.6 5.5-17.5 9-23.3 11-5.8-2-14.7-5.5-23.3-11-22.8-14.5-32.8-28-32.8-43.9v-74.5h112.2v74.5z\"/><path fill=\"#D80027\" d=\"M264.4 188.9h29.5v8.6h-29.5zM264.4 206.5h29.5v8.6h-29.5z\"/></svg>",
  MC: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#FFF\" d=\"M0 85.333h512v341.333H0z\"/><path fill=\"#CE1126\" d=\"M0 85.333h512V256H0z\"/></svg>",
  MA: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#C1272D\" d=\"M0 .3V342h513V.3z\"/><path fill=\"#006233\" d=\"M359.8 148.9h-73.3l-22.7-69.7-22.7 69.7h-73.3l59.3 43.1-22.7 69.7 59.3-43.1 59.3 43.1-22.5-69.7 59.3-43.1zm-116.1 37.7 7.7-23.6h24.8l7.7 23.6-20.1 14.6-20.1-14.6zm27.9-37.7H256l7.8-24 7.8 24zm24.3 29-4.8-14.9h25.3l-20.5 14.9zM236.6 163l-4.8 14.9-20.5-14.9h25.3zm-5.3 61.8 7.8-24 12.6 9.2-20.4 14.8zm44.5-14.9 12.6-9.2 7.8 24-20.4-14.8z\"/></svg>",
  RU: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 85.333 512 341.333\"><path fill=\"#0039A6\" d=\"M0 85.333h512V426.67H0z\"/><path fill=\"#FFF\" d=\"M0 85.333h512v113.775H0z\"/><path fill=\"#D52B1E\" d=\"M0 312.884h512v113.775H0z\"/></svg>",
  BY: "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 513 342\"><path fill=\"#007C30\" d=\"M0 0h513v342H0z\"/><path fill=\"#CE1720\" d=\"M0 230h513V0H0\"/><path fill=\"#FFF\" d=\"M100 230V0H0v342h513-413z\"/><g fill=\"#CE1720\"><path d=\"M28 159.6 8.6 128.2 28 97.4l19.3 30.8zM72.6 159.6l-19.3-31.4 19.3-30.8L92 128.2zM28 241.2 8.6 209.8 28 179l19.3 30.8zM72.6 241.2l-19.3-31.4L72.6 179 92 209.8z\"/></g><g fill=\"none\" stroke=\"#CE1720\" stroke-width=\"7\"><path d=\"m28 73.8-16.1-26L28 22.2l16 25.6zM72.6 73.8l-16-26 16-25.6 16.1 25.6zM28 318l-16.1-26.1L28 266.3l16 25.6zM72.6 318l-16-26.1 16-25.6 16.1 25.6z\"/></g></svg>",
};

const FLAG_URI = {};
const flagSrc = (code) =>
  FLAG_URI[code] || (FLAG_URI[code] = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(FLAG_SVG[code]));

const flag = (code, size = "") =>
  `<span class="flag ${size}" role="img" aria-label="${esc(nameOf(code))} flag">` +
  (FLAG_SVG[code]
    ? `<img src="${flagSrc(code)}" alt="" draggable="false" decoding="async">`
    : `<svg viewBox="0 0 30 20" preserveAspectRatio="none" aria-hidden="true">${FLAG_ART[code] || ""}</svg>`) +
  `</span>`;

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

// Memories fade back toward the neighbour baseline each season. Grudges
// linger longer than favours, and countries you ignored drift away from you.
function decayAff() {
  const p = career.player;
  const courted = new Set(career.current?.courted || []);
  for (const v of CODES)
    for (const t of CODES) {
      if (v === t) continue;
      const b = baseAff(v, t);
      const diff = career.aff[v][t] - b;
      let keep = diff < 0 ? TUNING.grudgeDecay : TUNING.decay;
      if (diff > 0 && t === p && !courted.has(v)) keep = TUNING.driftDecay;
      career.aff[v][t] = b + diff * keep;
    }
}

// Rivalries thaw a little each year, sometimes slip back, and end at 100%.
// Returns news lines for the line-up screen.
function thawRivalries() {
  if (!career.thaw) career.thaw = {};
  const news = [];
  for (const [a, b] of RIVALS) {
    const k = rivalKey(a, b);
    const before = career.thaw[k] || 0;
    if (before >= 1) continue;
    let t = before + THAW.perSeason;
    if (Math.random() < THAW.relapseChance) {
      t -= THAW.relapse;
      news.push(`Tensions between ${nameOf(a)} and ${nameOf(b)} flared up again.`);
    }
    career.thaw[k] = clamp(t, 0, 1);
    if (career.thaw[k] >= 1) endRivalry(a, b, news);
  }
  return news;
}

function endRivalry(a, b, news) {
  career.thaw[rivalKey(a, b)] = 1;
  // They can vote for each other now, but start out cool.
  career.aff[a][b] = Math.min(career.aff[a][b], -0.3);
  career.aff[b][a] = Math.min(career.aff[b][a], -0.3);
  news?.push(`${nameOf(a)} and ${nameOf(b)} have put the rivalry behind them and can now vote for each other.`);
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

// All-time points each country has received, by giver.
function recordReceived(juryVotes, teleVotes) {
  for (const votes of [juryVotes, teleVotes])
    for (const [v, awards] of Object.entries(votes))
      for (const a of awards) {
        const r = (career.received[a.code] = career.received[a.code] || {});
        r[v] = (r[v] || 0) + a.points;
      }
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
      c && c.player && byCode[c.player] && c.aff &&
      (c.style || c.nextStyle) && c.gov && (!c.current || (c.current.participants && c.current.budget));
    if (!valid) return null;
    // Saves from before the full country list: fill in the newcomers.
    for (const v of CODES) {
      c.aff[v] = c.aff[v] || {};
      for (const t of CODES) if (v !== t && typeof c.aff[v][t] !== "number") c.aff[v][t] = baseAff(v, t);
      if (typeof c.gov[v] !== "number") c.gov[v] = DELEGATIONS[v].gov;
      c.govTrend[v] = c.govTrend[v] || 0;
      c.govNote[v] = c.govNote[v] || DELEGATIONS[v].why;
      c.dnqStreak[v] = c.dnqStreak[v] || 0;
    }
    c.records = c.records || {};
    c.received = c.received || {};
    c.hosted = c.hosted || {};
    if (c.current && !c.current.boosts) c.current.boosts = [];
    // A season begun before the newcomers existed restarts cleanly.
    if (c.current && !CODES.every((k) => k in c.current.quality)) c.current = null;
    return c;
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
    records: {}, // code -> [{ season, year, kind, place, points, semi, semiPlace }]
    received: {}, // code -> { giver: all-time points received }
    hosted: {}, // code -> contests hosted in this career
    savings: Object.fromEntries(CODES.map((c) => [c, 0])), // code -> unspent money banked for next season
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
  let raw = DELEGATIONS[c].econ * (0.45 + 0.55 * career.gov[c]) * (0.6 + 0.8 * hype) * hosting;
  if (raw > TUNING.budgetSoftCap) raw = TUNING.budgetSoftCap + (raw - TUNING.budgetSoftCap) * 0.5;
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
      if (c === career.player) cur.courted.push(target);
      if (areRivals(target, c)) {
        if (!career.thaw) career.thaw = {};
        const k = rivalKey(target, c);
        career.thaw[k] = clamp((career.thaw[k] || 0) + THAW.charm, 0, 1);
        if (career.thaw[k] >= 1) {
          const news = [];
          endRivalry(target, c, news);
          return { message: news[0], bumped: [target] };
        }
        return { message: `Bridges are being built with ${nameOf(target)}: the rivalry is ${Math.round(career.thaw[k] * 100)}% of the way to thawing.`, bumped: [target] };
      }
      bumpAff(target, c, TUNING.charmGain * Math.pow(TUNING.repeatBuy, bought));
      return { message: `${nameOf(target)} loved the charm offensive.`, bumped: [target] };
    }
    case "tour": {
      const hit = field().filter((o) => byCode[o].region === target && o !== c);
      hit.forEach((o) => bumpAff(o, c, TUNING.tourGain * Math.pow(TUNING.repeatBuy, bought)));
      if (c === career.player) cur.courted.push(...hit);
      return { message: `The ${REGIONS[target]} tour played to ${hit.length} competing countries.`, bumped: hit };
    }
  }
  return null;
}

// Carried-over money can't pile up forever: at most one season's fresh funding.
const SAVINGS_CAP = 1;

// Each computer delegation decides how to treat its money this season.
// A big pot from last year gets spent; a weak song or a nervous government
// makes banking for next year more tempting.
function spendingPlan(c, base, carried) {
  if (carried > 0.25 * base) return "splash";
  const thrifty = career.gov[c] < 0.45;
  const weakSong = career.current.quality[c] < 0.45;
  const chance = 0.1 + (thrifty ? 0.15 : 0) + (weakSong ? 0.15 : 0);
  return Math.random() < chance ? "save" : "spend";
}

// Computer-run delegations spend their own budgets.
function aiSpend(c) {
  const cur = career.current;
  const plan = cur.plan[c] || "spend";
  // Savers stop once they've used 35-60% of the money and bank the rest.
  const saveUpTo = plan === "save" ? cur.budget[c] * (0.35 + Math.random() * 0.25) : Infinity;
  const stop = plan === "splash" ? 0.02 : plan === "save" ? 0.1 : career.gov[c] < 0.45 ? 0.12 : 0.05;
  const weights = { studio: 3, staging: 2.5, pr: 2.5, preparty: 1, charm: 2, tour: 1.4 };
  for (let guard = 0; guard < 20; guard++) {
    if (cur.spent[c] >= saveUpTo || Math.random() < stop) break; // banks the rest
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
      // Unspent money carries over to next season, up to a cap.
      const unspent = cur.budget[c] - cur.spent[c];
      const banked = Math.min(unspent, Math.round(SAVINGS_CAP * (cur.base[c] ?? cur.budget[c])));
      career.savings[c] = (career.savings[c] || 0) + banked;
      if (banked >= 0.3 * cur.budget[c]) notes.push([0.03, `The delegation banked ${money(banked)} for next season.`]);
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
  const rivalNews = career.season > 0 ? thawRivalries() : [];
  career.season += 1;

  career.style = career.nextStyle || pickStyle(career.host, FIRST_YEAR + career.season - 1);
  career.nextStyle = null;
  career.usedSlogans[career.style.host] = [...(career.usedSlogans[career.style.host] || []), career.style.slogan];
  career.hosted[career.style.host] = (career.hosted[career.style.host] || 0) + 1;
  applyTheme(career.style);

  // Who enters this year, based on how often each country took part recently.
  const before = new Set(career.lastParticipants);
  // Weak government backing makes a withdrawal more likely ("for financial reasons").
  const fundingFactor = (c) => (career.gov[c] < 0.3 ? 0.55 : career.gov[c] < 0.4 ? 0.85 : 1);
  const chance = (c) =>
    isExcluded(c) || notYetMember(c)
      ? 0
      : DEBUTS[c] === seasonYear()
      ? 1 // the debut is confirmed
      : (DEBUTS[c] ? DEBUT_RATE : Math.max(PARTICIPATION[c] / CONTESTS_COUNTED, SURPRISE_RETURN)) * fundingFactor(c);
  const participants = CODES.filter(
    (c) => c === career.host || c === career.player || Math.random() < chance(c)
  );
  const entered = new Set(participants);
  const announcements = CODES.map((c) => ({
    code: c,
    status: entered.has(c)
      ? before.has(c) ? "confirmed" : DEBUTS[c] && !(career.records[c] || []).some((r) => r.kind !== "absent") ? "debut" : "returns"
      : isExcluded(c) ? "excluded" : notYetMember(c) ? "notyet" : before.has(c) ? "withdraws" : "absent",
  }));
  career.lastParticipants = participants;

  const quality = {};
  const buzz = {};
  for (const c of CODES) {
    quality[c] = Math.pow(Math.random(), 1.3) + 0.15;
    buzz[c] = (Math.random() - 0.5) * TUNING.oddsNoise; // bookmakers' misjudgement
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
    base: {}, // this season's fresh funding
    carried: {}, // savings brought in from last season
    plan: {}, // computer delegations: "save" (bank money for next year), "splash" (spend the pot) or "spend"
    spent: {},
    buys: {},
    teleBoost: {},
    startAff,
    courted: [], // countries the player voted for or courted this season
    // Wins in the last three seasons: voters get tired of the same country.
    fatigue: Object.fromEntries(
      CODES.map((c) => [c, (career.records[c] || []).filter((r) => r.kind === "win" && r.season > career.season - 4).length])
    ),
    rivalNews,
    log: [],
  };
  const cur = career.current;
  if (!career.savings) career.savings = {}; // older saves
  for (const c of CODES) {
    cur.hype[c] = hypeOf(c, buzz[c]);
    const on = participants.includes(c);
    cur.base[c] = on ? budgetOf(c, cur.hype[c]) : 0;
    // Savings stay in the bank in years a country sits out.
    cur.carried[c] = on ? career.savings[c] || 0 : 0;
    if (on) career.savings[c] = 0;
    cur.budget[c] = cur.base[c] + cur.carried[c];
    cur.plan[c] = on ? spendingPlan(c, cur.base[c], cur.carried[c]) : "spend";
    cur.spent[c] = 0;
    cur.buys[c] = {};
    cur.teleBoost[c] = 0;
  }
  // Random momentum shifts, before anyone spends a cent.
  cur.boosts = rollBoosts(participants);
  for (const b of cur.boosts) cur.quality[b.c] = Math.max(0.05, cur.quality[b.c] + b.dir * b.amount);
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

// How `voter` ranks the songs in `pool`. In the final, `noise` scales up
// each voter's randomness and `form` is each act's live performance on
// the night, which every voter sees (so it can genuinely upset the odds).
function rankedFor(voter, mode, pool, { noise = TUNING.voteNoise, form = null } = {}) {
  const { quality, teleBoost } = career.current;
  const tele = mode === "tele";
  return pool
    .filter((t) => t !== voter && !areRivals(voter, t))
    .map((t) => {
      const aff = career.aff[voter][t];
      const night = form ? form[t] : 0;
      const host = t === career.host;
      const tired = career.current.fatigue?.[t] || 0;
      const score = tele
        ? quality[t] * (0.5 + Math.random()) + 0.5 * aff + teleBoost[t] + night * 1.2 + Math.random() * 0.4 * noise -
          (host ? TUNING.hostTele : 0) - tired * TUNING.winnerFatigue
        : quality[t] * (0.7 + Math.random() * 0.6) + 0.28 * aff + night + Math.random() * 0.22 * noise -
          (host ? TUNING.hostJury : 0) - tired * TUNING.winnerFatigue * 0.4;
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
  const semiOpts = { noise: TUNING.voteNoise, form: nightForms(members) };
  const voters = [...members, ...guestVoters];
  const scores = Object.fromEntries(members.map((c) => [c, { jury: 0, tele: 0, total: 0 }]));
  const juryVotes = {};
  const teleVotes = {};
  for (const v of voters) {
    juryVotes[v] = toAwards(rankedFor(v, "jury", members, semiOpts));
    teleVotes[v] = toAwards(rankedFor(v, "tele", members, semiOpts));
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
    recordReceived(s.juryVotes, s.teleVotes);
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
  stopConfetti(); // celebrations belong to the screen they started on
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
      if (needsNewSeason) openPreseason(); else openCampaign();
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
      <small>${isBigFive(c.code) ? `<b class="big5">Big Five</b> &middot; ` : ""}${
        isExcluded(c.code) ? `<b class="excluded-tag">Excluded</b> &middot; ` : DEBUTS[c.code] ? `<b class="debut-tag">Debuts ${DEBUTS[c.code]}</b> &middot; ` : PARTICIPATION[c.code] <= 3 ? `<b class="rare-tag">Rarely enters</b> &middot; ` : ""
      }${n} ${n === 1 ? "neighbour" : "neighbours"}</small></span>`;
    btn.addEventListener("click", () => {
      clearSave();
      newCareer(c.code);
      startSeason();
      openPreseason();
    });
    grid.appendChild(btn);
  }
  setStatus(["New career"]);
  showScreen("select");
}

/* ---------------- campaign ---------------- */

// The betting market: what the bookmakers *think* each song is worth
// (they misjudge songs and overrate hype), turned into win chances and
// decimal odds with a bookmaker's margin.
const ODDS_SHARPNESS = 6.5;
const BOOKIE_MARGIN = 1.18;

function bookmakerMarket() {
  const { quality, buzz, teleBoost } = career.current;
  const rated = field().map((c) => ({ c, s: quality[c] + buzz[c] + teleBoost[c] * TUNING.oddsHype }));
  const top = Math.max(...rated.map((r) => r.s));
  const total = rated.reduce((sum, r) => sum + Math.exp(ODDS_SHARPNESS * (r.s - top)), 0);
  return rated
    .map((r) => {
      const chance = Math.exp(ODDS_SHARPNESS * (r.s - top)) / total;
      return { c: r.c, chance, dec: Math.max(1.2, 1 / (chance * BOOKIE_MARGIN)) };
    })
    .sort((a, b) => b.chance - a.chance);
}

function bookiesRank() {
  return bookmakerMarket().findIndex((m) => m.c === career.player) + 1;
}

function formatOdds(dec) {
  if (dec >= 100) return String(Math.min(1000, Math.round(dec / 50) * 50));
  if (dec >= 20) return String(Math.round(dec));
  if (dec >= 10) return (Math.round(dec * 2) / 2).toFixed(1);
  return dec.toFixed(2);
}

const chanceText = (p) => (p >= 0.095 ? `${Math.round(p * 100)}%` : p >= 0.005 ? `${(p * 100).toFixed(1)}%` : "<0.5%");

// The odds board. `limit` shows only the top of the market; rank moves
// are measured against the market when the campaign opened.
function renderOddsBoard(el, { limit = Infinity, showMoves = false } = {}) {
  const market = bookmakerMarket();
  const cur = career.current;
  if (showMoves && !cur.oddsOpen) cur.oddsOpen = Object.fromEntries(market.map((m, i) => [m.c, i + 1]));
  const autos = autoQualifiers();
  const rows = market.slice(0, limit).map((m, i) => {
    const rank = i + 1;
    const was = showMoves && cur.oddsOpen ? cur.oddsOpen[m.c] : rank;
    const move = was > rank ? `<span class="odds-move up">▲${was - rank}</span>` : was < rank ? `<span class="odds-move down">▼${rank - was}</span>` : "";
    return `<li class="odds-row ${m.c === career.player ? "is-you" : ""} ${i === 0 ? "fav" : ""}" data-country="${m.c}" tabindex="0">
      <span class="odds-rank">${rank}</span>
      ${flag(m.c)}
      <span class="odds-name">${esc(nameOf(m.c))}${autos.includes(m.c) ? `<small>in the final</small>` : ""}${move}</span>
      <span class="odds-chance">${chanceText(m.chance)}</span>
      <span class="odds-dec">${formatOdds(m.dec)}</span>
    </li>`;
  });
  el.innerHTML = rows.join("");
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

  $("budgetLeft").innerHTML = `<strong>${money(left)}</strong> left of ${money(cur.budget[p])}${
    cur.carried?.[p] ? ` <small>(${money(cur.carried[p])} carried over)</small>` : ""
  }`;
  $("budgetBar").style.width = `${cur.budget[p] ? (left / cur.budget[p]) * 100 : 0}%`;
  $("govNote").textContent = career.govNote[p];

  // Keep any chosen targets across re-renders.
  const prevCharm = $("actionList").querySelector("#sel-charm")?.value;
  const prevTour = $("actionList").querySelector("#sel-tour")?.value;
  const charmTargets = field().filter((c) => c !== p); // a rival can be charmed too: it thaws the rivalry
  // Default the charm target to someone just outside your inner circle.
  const defaultCharm = charmTargets.slice().sort((a, b) => career.aff[b][p] - career.aff[a][p])[5] || charmTargets[0];

  $("actionList").innerHTML = ACTIONS.map((a) => {
    const n = cur.buys[p][a.id] || 0;
    const maxed = n >= a.max;
    const afford = left >= a.cost;
    let select = "";
    if (a.target === "country")
    {
      const chosen = charmTargets.includes(prevCharm) ? prevCharm : defaultCharm;
      const sorted = charmTargets.slice().sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
      select = `<div class="charm-pick">
        <input type="hidden" id="sel-charm" value="${chosen}" />
        <button type="button" class="charm-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Country to charm">${charmBtnInner(chosen)}</button>
        <ul class="charm-list" role="listbox" aria-label="Country to charm" hidden>${sorted
          .map((c) => `<li role="option" tabindex="-1" data-code="${c}" aria-selected="${c === chosen}">${flag(c)}<span>${esc(nameOf(c))}</span></li>`)
          .join("")}</ul>
      </div>`;
    }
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
  renderEuropeMap();
  renderOddsBoard($("oddsList"), { showMoves: true });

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
      const tags = [isNeighbour(p, c) ? "neighbour" : "", areRivals(p, c) ? `rival, ${Math.round(rivalThaw(p, c) * 100)}% thawed` : "", field().includes(c) ? "" : "not competing"]
        .filter(Boolean)
        .join(", ");
      return `<li class="gw-row ${bumped.includes(c) ? "bumped" : ""} ${field().includes(c) ? "" : "absent"}" data-country="${c}" tabindex="0">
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
        const carried = cur.carried?.[c] || 0;
        const saving = c !== p && cur.plan?.[c] === "save";
        const spentOn = c === p ? buys || "Your call" : saving ? `${buys ? buys + "; " : ""}banking ${money(cur.budget[c] - cur.spent[c])} for next year` : buys || "Saving it";
        return `<tr class="${c === p ? "is-you" : ""}" title="${esc(career.govNote[c])}" data-country="${c}" tabindex="0">
          <td>${flag(c)}${esc(nameOf(c))}</td>
          <td class="num">${money(cur.budget[c])}${carried ? `<small class="carried">+${money(carried)} saved</small>` : ""}</td>
          <td>${govLabel(career.gov[c])} ${trendArrow(career.govTrend[c])}</td>
          <td class="spent">${spentOn}</td>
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

// Charm target picker: a dropdown with flags, sorted A–Z.
function charmBtnInner(c) {
  return `${flag(c)}<span>${esc(nameOf(c))}</span><span class="charm-caret" aria-hidden="true">▾</span>`;
}
function closeCharm(pick, focusBtn) {
  const list = pick.querySelector(".charm-list");
  if (list.hidden) return;
  list.hidden = true;
  pick.querySelector(".charm-btn").setAttribute("aria-expanded", "false");
  if (focusBtn) pick.querySelector(".charm-btn").focus();
}
$("actionList").addEventListener("click", (e) => {
  const pick = e.target.closest(".charm-pick");
  if (!pick) return;
  const btn = e.target.closest(".charm-btn");
  const opt = e.target.closest(".charm-list li[data-code]");
  const list = pick.querySelector(".charm-list");
  if (btn) {
    if (!list.hidden) return closeCharm(pick);
    list.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    const sel = list.querySelector('[aria-selected="true"]') || list.firstElementChild;
    sel?.scrollIntoView({ block: "nearest" });
    sel?.focus();
  } else if (opt) {
    const c = opt.dataset.code;
    pick.querySelector("#sel-charm").value = c;
    list.querySelectorAll("li").forEach((li) => li.setAttribute("aria-selected", String(li === opt)));
    pick.querySelector(".charm-btn").innerHTML = charmBtnInner(c);
    closeCharm(pick, true);
  }
});
$("actionList").addEventListener("keydown", (e) => {
  const opt = e.target.closest(".charm-list li");
  const pick = e.target.closest(".charm-pick");
  if (!pick) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return closeCharm(pick, true); }
  if (!opt) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    (e.key === "ArrowDown" ? opt.nextElementSibling : opt.previousElementSibling)?.focus();
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    opt.click();
  } else if (e.key === "Tab") {
    closeCharm(pick);
  }
});
document.addEventListener("click", (e) => {
  document.querySelectorAll(".charm-pick").forEach((pick) => {
    if (!pick.contains(e.target)) closeCharm(pick);
  });
});

$("toFinal").addEventListener("click", () => {
  startWeek();
  openSemi(0);
});

/* ---------------- country stats ---------------- */

const strengthPts = (q) => Math.round((q / 1.26) * 100); // song-strength points

function countryStats(c) {
  const recs = career.records[c] || [];
  const entered = recs.filter((r) => r.kind !== "absent");
  const finals = entered.filter((r) => r.place);
  const viaSemi = entered.filter((r) => r.semi);
  const places = finals.map((r) => r.place);
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    recs,
    entered: entered.length,
    finals: finals.length,
    wins: places.filter((x) => x === 1).length,
    top5: places.filter((x) => x <= 5).length,
    best: places.length ? Math.min(...places) : null,
    avgPlace: avg(places),
    avgPoints: avg(finals.map((r) => r.points)),
    totalPoints: finals.reduce((a, r) => a + r.points, 0),
    qualRate: viaSemi.length ? viaSemi.filter((r) => r.place).length / viaSemi.length : null,
    last: recs.at(-1) || null,
  };
}

function resultLabel(r) {
  if (!r) return "–";
  if (r.kind === "absent") return "Didn't enter";
  if (!r.place) return `Out in SF${r.semi}`;
  return `${r.place}${ordinal(r.place)}`;
}

/* ---------------- pre-season standings ---------------- */

function openPreseason() {
  const p = career.player;
  const year = career.style.year;
  const rows = CODES.map((c) => ({ c, st: countryStats(c) })).sort(
    (a, b) =>
      b.st.wins - a.st.wins ||
      b.st.top5 - a.st.top5 ||
      (a.st.avgPlace ?? 99) - (b.st.avgPlace ?? 99) ||
      b.st.finals - a.st.finals ||
      PARTICIPATION[b.c] - PARTICIPATION[a.c] ||
      nameOf(a.c).localeCompare(nameOf(b.c))
  );
  const played = career.season - 1;
  const lastWinner = CODES.find((c) => career.records[c]?.at(-1)?.place === 1);

  $("preEyebrow").textContent = `Before Eurovision ${year}`;
  $("preTitle").textContent = played ? "The story so far" : "Season one";
  $("preSub").textContent = played
    ? `All-time standings after ${played} ${played === 1 ? "contest" : "contests"}. ${lastWinner ? `Reigning champions: ${nameOf(lastWinner)}.` : ""} Click any country for its full record.`
    : "No contests played yet: the table fills in as the seasons go by. Real entries from 2011–2025 are shown for reference. Click any country for its details.";

  $("preTable").innerHTML = `
    <thead><tr>
      <th>#</th><th>Country</th><th class="num">Wins</th><th class="num">Top 5</th>
      <th class="num">Finals</th><th class="num">Avg place</th><th class="num">Points</th>
      <th>Last year</th><th class="num">Entries 2011–25</th>
    </tr></thead>
    <tbody>${rows
      .map(({ c, st }, i) => `<tr class="${c === p ? "is-you" : ""} ${c === lastWinner ? "champ" : ""}" data-country="${c}" tabindex="0">
        <td class="num rank">${i + 1}</td>
        <td>${flag(c)}${esc(nameOf(c))}${c === lastWinner ? ` ${CROWN_SVG.replace('class="crown"', 'class="crown inline"')}` : ""}</td>
        <td class="num big">${st.wins}</td>
        <td class="num">${st.top5}</td>
        <td class="num">${st.finals}/${st.entered}</td>
        <td class="num">${st.avgPlace ? st.avgPlace.toFixed(1) : "–"}</td>
        <td class="num">${st.totalPoints}</td>
        <td class="last">${resultLabel(st.last)}</td>
        <td class="num dim">${isExcluded(c) ? "Excluded" : DEBUTS[c] ? `New ${DEBUTS[c]}` : `${PARTICIPATION[c]}/14`}</td>
      </tr>`)
      .join("")}</tbody>`;
  setStatus([seasonLabel(), youChip(), { text: "Standings" }]);
  showScreen("preseason");
}

$("preGo").addEventListener("click", openLineup);

/* ---------------- seasonal boosts ---------------- */

function renderBoosts(el) {
  const boosts = career.current.boosts || [];
  const item = (b) => `<li class="boost ${b.dir > 0 ? "up" : "down"}" data-country="${b.c}" tabindex="0">
      ${flag(b.c)}
      <span><strong>${esc(nameOf(b.c))}</strong><small>${esc(b.reason)}</small></span>
      <span class="val ${b.dir > 0 ? "up" : "down"}">${b.dir > 0 ? "+" : "−"}${strengthPts(b.amount)}</span>
    </li>`;
  el.innerHTML = `
    <div><p class="stat-label">Boosts</p><ul class="res-list boost-list">${boosts.filter((b) => b.dir > 0).map(item).join("")}</ul></div>
    <div><p class="stat-label">Setbacks</p><ul class="res-list boost-list">${boosts.filter((b) => b.dir < 0).map(item).join("")}</ul></div>`;
}

/* ---------------- country card ---------------- */

function openCountryCard(c) {
  const st = countryStats(c);
  const cur = career.current;
  const competing = cur && cur.participants.includes(c);
  const market = competing ? bookmakerMarket() : [];
  const mi = market.findIndex((m) => m.c === c);
  const boost = (cur?.boosts || []).find((b) => b.c === c);
  const others = CODES.filter((o) => o !== c);
  const fans = others.slice().sort((a, b) => career.aff[b][c] - career.aff[a][c]).slice(0, 3);
  const cold = others
    .filter((o) => career.aff[o][c] < baseAff(o, c) - 0.05)
    .sort((a, b) => career.aff[a][c] - baseAff(a, c) - (career.aff[b][c] - baseAff(b, c)))
    .slice(0, 3);
  const supporters = Object.entries(career.received[c] || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const tags = [
    isBigFive(c) ? "Big Five" : "",
    c === career.host ? "This year's host" : "",
    isExcluded(c) ? `Excluded by the EBU until ${EXCLUSION_LIFTED}` : "",
    notYetMember(c) ? `Joins in ${DEBUTS[c]}` : "",
    c === career.player ? "Your country" : "",
  ].filter(Boolean);
  const tile = (label, value) => `<div class="cc-tile"><div class="stat-label">${label}</div><div class="stat-value">${value}</div></div>`;
  const chip = (r) => {
    const cls = r.kind === "absent" ? "absent" : !r.place ? "dnq" : r.place === 1 ? "win" : r.place <= 5 ? "top" : "";
    return `<li class="cc-chip ${cls}"><small>${r.year}</small><span>${r.kind === "absent" ? "–" : !r.place ? "SF" : r.place}</span></li>`;
  };
  const mini = (list, valFn) =>
    list.length
      ? `<ul class="res-list">${list.map((o) => `<li data-country="${o}" tabindex="0">${flag(o)}<span>${esc(nameOf(o))}</span><span class="val">${valFn(o)}</span></li>`).join("")}</ul>`
      : `<p class="empty">None yet</p>`;

  $("ccBody").innerHTML = `
    <div class="cc-head">
      ${flag(c, "flag-xl")}
      <div>
        <p class="eyebrow">${REGIONS[byCode[c].region]}</p>
        <h2 id="ccName">${esc(nameOf(c))}</h2>
        <p class="cc-tags">${tags.map((t) => `<span>${t}</span>`).join("")}</p>
      </div>
      <button class="btn btn-ghost cc-close" type="button" id="ccClose">Close</button>
    </div>

    <div class="cc-tiles">
      ${tile("Contests entered", `${st.entered}<small>/${career.records[c]?.length || 0}</small>`)}
      ${tile("Finals reached", st.finals)}
      ${tile("Qualifying rate", st.qualRate === null ? "–" : `${Math.round(st.qualRate * 100)}%`)}
      ${tile("Wins", st.wins)}
      ${tile("Best finish", st.best ? `${st.best}<small>${ordinal(st.best)}</small>` : "–")}
      ${tile("Average place", st.avgPlace ? st.avgPlace.toFixed(1) : "–")}
      ${tile("Average points", st.avgPoints ? Math.round(st.avgPoints) : "–")}
      ${tile("Hosted", career.hosted[c] || 0)}
    </div>

    <div class="cc-section">
      <p class="stat-label">Results by year</p>
      ${st.recs.length ? `<ol class="cc-timeline">${st.recs.slice(-14).map(chip).join("")}</ol>` : `<p class="empty">No contests played yet. ${DEBUTS[c] ? `New EBU member: debuts in ${DEBUTS[c]}` : `Real entries 2011–2025: ${isExcluded(c) ? "excluded since" : `${PARTICIPATION[c]} of 14`}`}.</p>`}
    </div>

    <div class="cc-cols">
      <div><p class="stat-label">Biggest supporters, all time</p>${supporters.length ? `<ul class="res-list">${supporters.map(([o, pts]) => `<li data-country="${o}" tabindex="0">${flag(o)}<span>${esc(nameOf(o))}</span><span class="val">${pts}</span></li>`).join("")}</ul>` : `<p class="empty">None yet</p>`}</div>
      <div><p class="stat-label">Warmest towards them now</p>${mini(fans, (o) => `${goodwill(career.aff[o][c]) > 0 ? "+" : ""}${goodwill(career.aff[o][c])}`)}</div>
      <div><p class="stat-label">Holding a grudge</p>${mini(cold, (o) => `${goodwill(career.aff[o][c] - baseAff(o, c))}`)}</div>
    </div>

    <div class="cc-section cc-now">
      <p class="stat-label">This season &middot; ${career.style.year}</p>
      ${
        competing
          ? `<p><strong>Competing.</strong> Bookmakers: ${mi + 1}${ordinal(mi + 1)} favourite at ${formatOdds(market[mi].dec)} (${chanceText(market[mi].chance)}).
             Budget ${money(cur.budget[c])}, government backing ${govLabel(career.gov[c]).toLowerCase()}.</p>`
          : `<p><strong>Not competing this year.</strong> Government backing ${govLabel(career.gov[c]).toLowerCase()}.</p>`
      }
      <p class="empty">${esc(career.govNote[c])}</p>
      ${boost ? `<p class="cc-boost ${boost.dir > 0 ? "up" : "down"}">${boost.dir > 0 ? "Boost" : "Setback"}: ${esc(boost.reason)} (${boost.dir > 0 ? "+" : "−"}${strengthPts(boost.amount)} song strength)</p>` : ""}
    </div>`;
  $("countryCard").hidden = false;
  $("ccClose").addEventListener("click", closeCountryCard);
  $("ccClose").focus();
}

function closeCountryCard() {
  $("countryCard").hidden = true;
}

$("countryCard").addEventListener("click", (e) => {
  if (e.target === $("countryCard")) closeCountryCard();
});

// Any country mention with data-country opens its card (not inside the vote picker).
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-country]");
  if (!el || el.closest("#picker")) return;
  if (el.closest("#countryCard") && el.closest("#ccBody") === null) return;
  openCountryCard(el.dataset.country);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("countryCard").hidden) return closeCountryCard();
  const el = e.target.closest && e.target.closest("[data-country]");
  if (el && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    e.stopPropagation();
    openCountryCard(el.dataset.country);
  }
}, true);


/* ---------------- map of Europe ---------------- */

// Country outlines: Natural Earth 1:50m, Lambert azimuthal equal-area projection,
// UN-recognised borders (Crimea with Ukraine, the whole island with Cyprus).
// Microstates get a dot; Australia and Canada sit in insets.
const EUROPE_MAP = {"ca":"M18.6,72.4L18.5,72.3L16.8,69L16.3,67.6L14.3,65.5L14.6,63.3L15.5,62.2L14.4,60.4L15.1,58.7L14.5,56.4L15.1,55.4L16.3,54.8L17,53.5L15.9,51.2L16.3,48.3L16.5,46.5L16.2,45L16.1,43.8L16.3,42.5L14.9,42.4L13.2,42.7L13.3,40.9L13.3,39.6L12.9,38.4L12.1,37.7L20.5,27.8L26,21.4L26.8,22.8L27.1,24.4L27.7,25.1L28.8,24.7L30,24.7L30.8,25.6L32.4,25.4L33.8,25.6L33.8,26.7L34.5,26.5L35.2,25.6L35.6,26.1L35.8,28.5L37.4,27.6L36.8,29.2L37.8,29.3L38.4,28.8L39.2,29.3L40,30.7L41.4,32.1L42.4,32.8L43.2,32.9L43.9,34.4L42.5,35.1L43.8,36L46.1,36.4L46.9,36.1L47.6,37.7L48.7,36.7L48,35.6L48.7,34.9L49.7,35L50.4,34.9L51,35.5L51.7,36.9L52.7,36.8L54.1,38L55.4,37.7L56.7,37.8L56.6,36.4L57.4,36.1L58.7,36.8L58.7,39L59.2,37.2L59.9,37.2L60.2,34.9L59.3,33.5L58.4,32.6L58.5,30.1L59.4,28.4L60.3,28.8L61.1,29.7L62.3,32.3L61.6,33.4L63.1,33.8L63.3,36.1L64.3,34.2L65.4,35.6L65.4,37.3L66.4,38.7L67.1,36.9L67.4,34.9L67,32.4L68.1,32.4L69.3,32.5L70.6,33.4L71,34.5L70.6,35.8L71.5,36.8L71.6,37.9L70.2,39.9L69.1,40.5L68,39.9L67.9,41.1L67.3,43.1L67.2,44.2L66.2,45.8L64.8,46.1L64.1,47.2L64.2,48.7L63,49L61.8,50.9L60.7,53.5L60.3,55.4L60.3,58L62.1,58.3L62.7,60.4L63.4,62.2L65.1,61.6L67.5,62.3L68.9,63.1L69.9,64L71.6,64.4L73.1,65.1L75.3,64.9L76.7,64.8L76.9,66.8L77.8,69L79.4,71.3L82,72.9L82.9,71.9L83,69.4L81.3,66.1L80.1,65.1L81.9,63.5L82.8,61.6L83,59.8L82.5,58.4L81.1,56.8L79.2,55.5L79.9,52.8L78.8,51L77.5,47.7L78,47L79.9,47L81,46.9L81.7,46L82.9,46.4L84.6,47.2L85.2,47.8L87.1,47.2L87.8,49L89.4,51.5L90.5,51.4L91.8,52.2L92.8,50.3L92.7,47.6L92.8,46.3L94.6,47.6L97.4,49.4L100,51.1L100.3,52.6L102.4,52.8L104.1,53.3L106.2,52.6L107.3,52.7L108.8,54L109.9,53.7L110.9,54L112.5,56.1L112.1,57.4L111.8,58.7L110.3,60.7L109.7,63.3L107.8,65L104.8,66.1L102.8,67.2L101.5,68L101.1,70.1L99.8,71.9L99,75.6L98.1,78.4L99.2,77.5L100.3,73.6L102.4,70.4L104.3,69.2L106.1,69.5L105.5,71.6L107.2,73.7L108.5,75L111,75L113.2,73.3L113.2,70.2L114.2,71.6L115.5,71.7L114.6,74.1L112.1,77.3L111.1,78.9L110.2,81.4L108.9,81.8L108,80L109.6,76.9L107.3,78.2L105.8,79.3L104.2,78.6L102.8,75.7L101.9,75.4L101,76.2L100.3,75.8L99.9,78L100.2,79.8L100.1,81.1L99.5,81.7L99.1,82L99.2,82.6L96.3,83.7L93.8,84.6L93.3,85.3L92.1,87.5L91.9,87.7L91.7,88.8L90.2,89.3L88.5,89.7L87.9,90.3L88.2,90.7L88.6,91.4L88.6,91.6L86.7,93.4L85,94.2L83.2,95.9L82.8,96L82.1,95.8L81.8,95.5L81.8,95.2L82,94.3L82.6,92.8L82.8,91.3L82,89.3L81.2,87.3L79.2,86.6L79.4,86.1L79.1,85.9L78.6,85.9L78.2,85.6L78,85.1L77.8,85.4L77.3,85.4L77.4,85.2L77,85L76.7,84.4L75.3,83.9L73.9,83.3L72.3,82.6L70.7,82L69.4,82.8L68.9,82.9L66.9,82.4L65.6,82.8L64.1,82.2L62.5,81.9L61.4,81.8L60.9,81.4L60.6,80.1L60.1,80.1L60.1,81L56.9,81L51.6,80.8L46.4,80.2L41.8,79.6L37.3,78.7L32.9,77.6L28.4,76.2L27,75.7L22.7,74.1ZM71.4,48.8L71.9,47.7L73.3,47.4L73.4,47.8L72.4,49.3L71.7,49.4ZM69.7,25L68.7,24L68.5,23.2L68.8,22.9L70.3,22.8L71.8,23.7L72,24.3L71.3,24.4L70.6,24.6L70,25.1ZM75.3,48.8L75.6,48.1L76,48L76.4,48.4L76.3,49.6L75.8,49.6L75.3,49ZM60.2,21.3L59.9,22.2L59,22.1L58.3,21.5L58.6,20.4L59.4,19.8L60,20.6ZM59.9,15.4L59.7,15.5L58.7,15.3L58.6,14.7L59.6,14.7L59.9,15.1ZM58.4,12.5L59,13.3L58.9,14.1L58.1,14.6L57.7,14.1L57.6,13.2L57.6,12.2L58.2,12.3ZM63.7,22.4L62.6,22.2L61,21.6L60.7,20.3L60.6,19.2L60,18.2L58.8,17.9L58.2,17.2L58.4,16.2L59.5,16.4L60.1,17.1L61.1,17.1L61.7,17.8L61.6,18.7L62.3,19.2L62.7,19.7L63.5,19.7L64.4,19.8L65.2,19.1L66.3,18.7L67.3,18.6L68.1,19.3L68.5,20.2L68.2,20.9L67.5,21.6L66.6,21.5L64.9,22.2ZM51.4,13L52,13.5L51.7,14.2L50.6,14.6L50.1,13.7L50.7,13.1ZM51.9,11.6L52.4,12.2L51.8,12.5L51,12.3L51.1,12L51.7,11.4ZM113.7,57.6L114,59.2L114.3,61.4L114.7,60.2L115.8,60L115.8,61L117.3,60.7L117.5,59.8L119.2,59.5L119.9,61.1L120.5,60.1L121.4,61L122.7,61.8L123.5,63.9L123,64.4L121.8,64.7L120.9,63L120.4,63L120.2,65.7L119.3,66.2L119.6,64.7L118,65.1L116.7,66.2L114.1,67.9L113.5,67.4L113.9,66.2L112.9,66L113.3,64.1L112.4,60.2L112.4,58.6L113,57.2L113.6,56.9ZM70.3,42.9L71.5,43.4L72.8,43.9L73.1,44.9L73.8,44.6L74.6,45.1L73.9,46.1L72.3,45.9L71.5,45L70.8,46.4L69.5,47.8L69,46.5L67.7,46.9L68.4,45.7L68.2,43.9L68.2,41.8L68.9,41.9L69.3,42.8L69.7,42.4ZM70.7,25.8L71,24.7L72.9,25.4L74.1,26.1L74.6,27L75.7,26.1L76.9,27.1L78.9,27.2L79.9,27.8L81.6,29.4L80.6,31L83.1,31.5L84.5,31.3L86.6,32.5L87.9,32L88.5,33.5L88.4,36.6L86.9,36.3L84.6,35L83.6,35.8L84.1,37L85.6,37.8L87.2,38.1L87.8,38.5L89.5,40.2L89.9,41.8L88.5,41.8L85.4,41.3L87.5,42.5L89.1,43.2L89.6,43.9L86.6,44.3L84,44L82.5,43.4L82.5,42.7L80.7,42.1L79,41.6L79.2,42.2L76.6,43.4L75.6,42.9L75.8,41.1L77.5,40.5L79.2,39.6L78.7,39L78.6,37.8L78.9,35.3L78.3,34.4L77.7,33.8L76.1,33.2L74.3,33L74.6,32.3L73.4,31.2L72.7,31.3L71.9,30.7L71.6,31.4L70.3,32.1L67.4,32.1L65.7,31.7L64.4,31.6L63.7,30.8L64.3,29.7L63.3,29.8L62.8,27.5L63.2,25.4L63.7,24.4L65.3,23.5L65.1,25.1L65.8,26.4L66.1,24.5L67.6,23.2L69.2,25.3L69.5,26.8ZM59.7,23.3L61.1,23.3L62.3,23.8L61.5,25.9L60.7,26.4L60,28.2L59.2,28.1L58.8,26.1L58.8,24.9L59.1,23.9ZM44.2,15.6L45.7,14.3L47.3,13.3L48,13.6L48.8,13.5L48.1,15.2L47.5,15.8L47,15.8L45.6,16.3L44.7,16.3ZM11.7,55.3L12.9,55.9L11.2,57.9L11.2,60.1L10.7,59.8L10.6,58.4L10.7,57.3L10.5,56.3L10.9,55.3L11.3,54.7ZM54.6,10.9L55.4,11.3L56.6,12.3L56.8,13.4L57,14.4L56.2,14.1L55.5,13.3L54.4,13.1L55,12.4L54.5,11.8ZM17.2,73.1L16.4,73L14.5,70.9L14.5,70L13.7,68.6L13.7,67.9L12.6,66.8L12.7,65.4L13.1,65L14.2,66.2L14.8,66.9L16,67.8L16.1,68.7L16.2,70.1L17.2,71.6ZM43.3,19.4L44,20.2L45.4,20.9L45.8,21.7L46.2,22.9L45.2,23.2L43.1,24.1L41.7,25.3L41.3,26.2L39.1,26.5L39.1,25.4L38.2,23.6L38.9,22.9L40,21.6L41.2,20.4L41.3,18.9ZM52.1,18.7L52.6,18.4L53.2,18.6L53.1,19.7L52.6,20.8L50.5,20.8L48.8,21.4L47.9,21.2L48,20.4L49.5,19.8L46.8,19.3L46.1,18.6L47.6,16.7L48.3,16.2L49.6,17.4L50.2,19L51.2,19.4L50.9,17.1L51.6,16.3L52,16.7L52,17.8ZM51.7,25.2L52.4,26.2L52.5,28.5L52.5,30.1L53.6,31.4L54.9,32.6L54.7,33.6L53.4,33.7L53.8,34.6L53.5,35.4L52,34.9L50.7,34.1L49.8,34L48.1,34.5L46,34.4L44.5,34.2L44.4,33.1L43.5,32.1L42.7,32.2L42.4,30.1L42.9,30.1L44.2,30.1L45.2,30.5L46.3,30.4L45,29.4L43.4,29.1L42.4,28.7L42.3,27.8L44.2,27.5L43.1,27.2L42.2,26.2L43.3,24.8L44.1,24.1L46.3,23.3L46.8,23.9L46.1,24.9L47.8,24.6L48.4,26L49.4,25L49.9,25.9L50,28.2L50.6,27.3L50.5,24.9L51.2,24.7ZM55.7,26.5L55.1,24.9L56,23.9L56.7,24.4L57.9,24.2L58,24.8L57.4,25.9L58.4,26.9L58.3,29L57,29.9L56.3,29.6L55.9,28.7L54.3,26.8L54.4,26.1ZM51.9,24L52.8,24L53.2,24.6L52.4,26L51.6,24.3ZM57.4,17.3L57.8,18.4L57.8,19.6L57.5,21.3L56.5,21.5L55.9,21.1L56,19.7L55,19.8L55.2,18L55.7,18.1L56.6,17.4L57.4,17.6ZM58.8,8.1L59,7.3L59.4,7.1L59.3,6.6L60.1,6.4L60.7,7.7L61.4,8.2L62.1,8.5L62.6,10.1L63.3,10.7L62.8,11.5L62.1,13.4L61.3,13.7L60.3,13.4L59.7,12.5L59.7,11.6L60,11L59.2,11L58.8,10.2L58.5,9.1ZM60.3,4.9L60.8,4.4L61.2,4.3L61.8,3.8L62.1,2.8L62.5,2.9L63,3.5L62.9,2.1L63.2,1.6L63.7,1.2L64.5,0.9L64.8,1.1L65.4,0.4L66.1,0.3L66.7,0.2L67.5,0L68.2,0L69.1,0.3L69.4,0.9L69.2,2.2L68.7,3L68.6,3.7L69.3,3.3L69.2,5L68.9,5.9L69,8L68.4,8.7L68.3,9.2L67.1,9.9L67.8,10L67.6,10.5L68.3,11.5L68.2,12.4L67.6,13.2L67.7,14.2L67.1,15.1L67.4,15.6L68.2,15.2L68.4,15.8L67.3,17.5L65.8,17.2L64.2,17.8L63.4,17.7L62.3,17.7L62.2,16.6L63.1,15.9L62.6,14.3L62.9,14.1L64.4,14.9L63.4,13.5L62.6,13.2L62.9,12.2L63.6,11.5L63.6,10.7L62.8,9.8L62.5,8.6L63.6,8.6L63.9,8.8L64.4,7.8L63.5,7.7L62.1,8.1L61.3,7.3L60.9,6.4L60.4,5.7ZM76.6,35.7L76.3,36.5L75.4,36.9L74.9,35.9L74.8,34.6L75.5,34.1L76.3,34.5L76.6,35.4ZM58.6,34L59.1,34.9L58.6,35.7L57.5,35L56.8,35.2L55.7,34.1L56.5,33.4L57.1,32.5L57.9,33.1L58.3,33.6ZM104.4,67.5L104.7,67L106.7,66.6L108.6,66.7L108.8,67L108.2,67.4L106.1,67.8ZM108.3,73L109.3,73.7L110.5,73.4L111.8,72.6L111.6,73.8L111.1,74.3L108.8,74.4L108.1,73.9Z","w":1000,"h":800,"c":{"GB":"M244.2,368.1L243.2,368.7L240.3,368.8L236,370.7L232.9,369.5L231.2,366.6L229.4,364.9L225.9,364.6L228,363.3L226,362.4L225,361L222.5,360.4L218.5,361.5L216.4,359.4L216.3,356.2L215.7,355.7L218.2,354.1L220.8,353.8L227.2,352.4L230.5,350.7L233.4,347.2L232.6,345.6L233.5,344L233.2,341.6L233.8,339.8L230.9,339.4L226.8,340.2L227.7,338.7L230.9,337.1L232.2,335.6L235.2,334.1L238.9,333.4L240.7,334L244.5,333.9L246.6,336.2L246.5,333.5L247.8,333.1L248.8,335.8L250.7,336.2L249.1,335L248.1,331.5L248.6,330.2L250.7,327.8L249.7,326.7L250.4,324.3L252,323.6L253.4,320.4L253.3,319.6L249.9,319.7L248.6,317.4L247.1,312.3L247.3,310.4L249.6,306.8L252.4,304.9L255.1,304.6L250.9,303.4L246.7,304.2L244.4,305.4L242.5,304.9L241,303.4L238.3,304.3L235.6,301.7L233.8,304.4L232.2,300.6L232.5,298.1L233.8,298.4L235.5,295.7L240.3,289.9L240.4,288L239.1,285.7L240.2,282.5L241.2,281.4L243.5,282.1L241.4,279.2L242.4,277.4L240.5,279.4L238.5,279.7L236.6,281.2L237,279L238.4,277.1L240.8,275.4L237.1,277.3L235.3,278.7L234.8,281.9L230.6,289.5L229.3,290.4L228.4,288.8L231.1,283.9L233.3,282L232.2,281.4L233.6,277L235.4,273.6L238.3,269.1L241.6,265.1L235.7,268L233.7,266.8L233.3,264.2L231.9,263.2L234.8,262.8L236.7,261.8L235.6,260.5L237.2,259.8L239.4,257.6L240.4,255.3L240,253.1L238.9,251.9L239.9,249.8L241.9,249.4L241.1,248.7L240.9,246.7L243.4,243.1L247.8,244.4L246.4,240.7L248,237.3L251.3,237.7L251,236L252.1,232.8L253.9,231.9L255.5,233.9L257.9,233.4L258.2,234.6L260.8,234.4L268.2,235.1L270.2,234.9L272.1,235.7L270.7,239.3L269.1,241.2L266.8,242.2L262.3,244.8L259.7,246L258.7,247.9L260.3,249L257.4,251L256.4,252.7L259.1,253L264.3,252.1L267.3,253.6L269.6,253.8L275.7,255.5L277.4,255.5L279.1,257.6L279.5,260L276,263.9L274.6,266.7L271.8,270.7L269.5,272.8L267.1,275.6L264.8,276.6L261.9,276.6L259.9,277.4L263.3,277.9L265.4,280L263.6,281.9L261.4,281.5L258.8,283.1L256.7,283.6L253.4,282.1L254,283.2L259.6,285.9L262.1,285L264.5,285.6L268.7,289L271,294.1L272.5,296.5L272.6,297.9L272.6,307.2L273,312.3L274,314.8L278.6,318.8L281.1,323.7L283.6,327.4L281.9,328.9L282.3,332.1L283.9,337.4L281.9,336.4L280,334.2L277.5,334.5L279.6,335L283.5,340.1L284.6,342.9L284.9,346.4L284,347.8L280.5,350.6L282.8,352.9L284,352.8L286.5,350.6L288.2,350.7L292.1,351.7L295.6,353.6L298.3,356.8L298.7,358.4L298.4,362.4L295,369.3L291.7,371.2L290.8,370.8L290.9,373.3L288.6,374.1L287,373.3L284.4,374.4L286,375.4L285.5,377.7L281.8,378L282.4,380.7L284.7,381.7L289.1,382.2L290.9,382.7L290.1,386.1L285.5,387.9L284.1,390L281.9,389.5L275.7,391.4L274.5,391.5L269.9,389.5L266.9,389L262.8,389.1L255.8,385L256.5,386.7L254,387.6L249.8,387.3L247.8,386.7L248.2,388.7L247.3,388.9L243.7,387.4L241.3,387.3L239,385L236.4,384.2L231.2,384.6L229.9,385.9L227.7,389.9L226.2,391.1L224.8,391L221,386.8L214,387L209.5,388.9L208.2,390.5L206.8,390.5L204.8,388.2L202.3,388.6L202.3,387L203.6,386.1L206.6,385.9L209.5,384.1L211.7,382.3L218.1,378.4L219.7,374.8L222.6,374.6L224.6,371.9L228.8,372.1L231.5,372.8L234.1,374.1L236.9,374.6L238.2,374L240.8,371.6L245.1,368.5L247.5,366.5ZM234.8,332L236.3,332.7L235.7,333.4L231.9,335L230.5,332.1L231,329.7L233.9,329.8ZM279.8,225.7L278.7,225.5L279.5,224.6L281.4,224.8ZM299.7,205L298.9,203L300.1,201L300.2,202.3ZM297.3,204L298.2,206.6L299.3,206.2L296,214.1L294.5,216.4L294.1,215.6L295.8,212L295.6,210.5L294.1,210.4L294,209.3L292.9,208L295.8,207.7L295.7,205L294.8,204.5L296.6,202.6L297.7,202.7ZM303.4,199.9L302.4,202.2L301.6,202L301.9,199.9ZM271.8,232.5L270.7,232.4L270,230.3L271.3,230.2ZM273.8,234L273.2,232.2L274.6,232.5ZM274,228.3L276.4,230.4L275.2,231.4L274.2,230.2L272.4,230.1L272.1,228.4L271.1,228.8L272,225.9L273.5,226.1L274.4,227ZM277.8,226.2L276.9,226.4L276.9,224.7L275.6,223.5L276.3,222.6ZM226.3,264.2L227.2,262.9L228,263.1ZM235.6,289.7L233.4,288.4L233.5,285.7L234.7,284.2L236.2,285.5L236.3,287.4ZM233.4,271.1L229.1,271L227.7,270.5L229.3,269.7L230.5,267.4L229.2,265.7L229.7,264.7L231.8,264.6L232.7,267.1L234.4,268.5ZM227.6,277.7L227.2,281.8L226.5,282.9L224,283.2L224.7,282.1L224.6,280L222.6,280.7L223.8,278.6ZM228.6,280.4L227.7,279.5L228.4,278.1L230,277.6L230.2,276.2L232.7,275.5ZM240.4,232.6L238.2,235.4L235.4,236.5L236.8,237.3L236.3,238.2L233.1,239.5L229.5,241.7L228.7,240.1L231.5,238.8L230,236.7L231,236L230.2,234.9L230.8,233.3L231.8,232.7L232.7,233.9L234.4,234.1L234.2,232.3L240.8,229.9ZM231.7,258.2L230.5,256.7L231.8,256.4ZM236.1,248.6L235.1,252.1L237.4,253.8L239.2,254.2L239.3,255.1L235.5,257.6L234.9,257.3L235.5,254.5L232.6,253.7L232.2,251L230.1,249.6L229.7,247.9L231.5,247.5L231.8,246.1L234.4,246.1L234.9,244.9L235.9,245.6ZM226.7,242.2L227.5,243.5L226.1,245L224.7,244.6L223.2,242.7L223.6,242.1ZM223,252.5L221.7,251.8L221.9,249.8L222.9,247.1L224.3,247.7ZM216.6,311.6L214.5,311.6L211.8,310.8L212.4,308.9L211.3,307.9L210.5,304.1L209.5,303.1L207.3,304.6L207.4,305.8L204.6,307.4L202.1,306.1L199.8,304L199.9,302.6L198.2,299.4L199.6,297.9L202.6,297.6L203.3,297L202.1,295.6L202.6,294.7L203.9,295.2L206.2,294.8L207.9,293.1L209.6,290.5L211.6,289.9L212.6,291.1L215,289.1L217.6,289.7L220.2,289.5L223.7,291L224.3,292.6L224.2,294.9L224.8,297.4L225.9,299.7L225.6,300.8L223.4,301.6L223.2,302.4L224.9,302.3L226.5,302.9L226.8,306.3L226.4,307.3L224.9,304.8L224.2,307.9L225.2,308.4L224.2,310.1L221.6,310.1L219.6,312.5L218.6,313ZM259.2,389.8L257.2,391.2L255.9,391.1L253.8,389.1L253.8,388.4L256.6,387.6Z","UA":"M698.9,462.5L697,463.8L693.5,462.3L690.4,464.2L688.5,464.5L684.6,466.5L678.1,464.6L675.4,464.9L674.6,464.3L677.1,462.8L677.1,461.5L673.1,461.7L670.7,460.6L678.3,459.7L681.4,459.6L683.5,456.2L680.9,457.9L677.8,458L675.4,456.4L673.7,451.4L671.6,448.5L670.4,447.7L673.6,452.5L674.3,457.8L673.2,458.5L669.9,458.7L669.8,456.4L668.4,459.7L665.1,460.6L661,463L660.8,466.7L659.2,472.2L656.3,477.6L651.6,481.3L649.8,481.2L649,482.8L651.9,488.9L651.9,490.5L649.7,488.8L647.4,488.3L645,489.2L641.1,492.2L639.5,492.1L639.6,493.6L635.3,493.3L633.3,492.6L631.5,490.9L632.6,489.8L635.1,489L634.5,486.1L636.9,482L636.7,480.4L639,477.7L639.3,475.1L638.1,473.2L637.4,470.7L639.8,468.1L640.6,468.4L641.1,470.8L642.1,468.9L644.1,468.7L646.4,469.3L647.4,468.1L649.5,469.6L652.4,468.4L652.9,467.4L649.8,465.8L649.3,462.3L648.1,460.4L643.6,458.7L642.2,455.8L642.3,453.5L636.5,450.6L635.7,449.3L636.1,445.2L635.3,442.4L633.7,441L632.4,442.1L630.8,441.2L629.1,439.1L626,439.1L625.3,440.4L623.4,439.4L622.6,438L620,438.2L616.1,435.8L612.5,435.3L610.9,436.8L610,436.6L608.9,438.1L604,438.6L601.6,441.5L597.8,443.3L597.7,445L596.7,447.6L588,450.6L584.5,452.8L583.5,454.5L581.3,455.3L576.7,451.9L575.5,451.7L571.7,453.1L564.5,452.3L561.7,452.8L558,451.4L557.1,453.1L555,454.5L553.2,451.5L550.8,451.3L549.9,450.1L547.6,449.3L546.1,446.6L544.5,446.8L544.3,443.7L546,441.2L546.8,437.5L548.2,433.5L551.7,434.1L552.1,432.9L550.1,431.4L550.1,429L548.6,424.4L552.5,417L556.4,411.1L559.6,406.8L562.7,405.7L563.8,403.2L563.6,401.6L561.8,398.6L563.1,397.2L561.5,395.6L559.5,392.3L556.7,389.1L556.6,387.4L555.4,385.2L555.2,383.4L556.3,382.7L559.4,383.4L561.2,381.6L563.5,377.3L569.3,375.8L573.8,374.4L581.6,373.6L588.1,374.4L591.9,374.6L596.3,374.2L598.3,376.5L602.2,376L603.4,376.4L604.3,378L605.3,375.6L607.1,375.9L609,374.6L614.1,374.8L615,376.4L616,376.6L617,374.3L619.1,372.2L620.1,372.1L623.4,376L625.7,374.5L632.5,372.1L634.6,373.2L635.2,374.6L637.9,375.1L638.5,373.2L636.4,368.9L637,364.5L639.5,359.3L640.5,358.4L642.2,358.5L643.5,357.1L648.2,356L650.9,356.5L652.5,355.9L654.1,354.3L654.2,351.1L655.7,350L659.3,350.1L660.4,349.8L662.7,347.4L669.3,345.6L671.9,346.7L673.5,348.2L675.5,351.1L679.8,353.9L679.9,355.2L677.1,356.7L678.8,358.8L679.5,361.2L680.9,363L680.7,364.4L683.7,363.7L686.6,364.1L690.5,362.3L692.4,364.6L694.2,364.4L696.4,368.7L697.4,369.8L697.5,372.2L698.1,373.4L702.3,376.1L704.3,373.6L707.1,373.3L710,375L712.2,374.3L714,375.1L715.2,373.1L719.1,370.6L721.2,368.5L722.2,368.4L724.7,369.9L727.2,372.8L732.3,374.9L733.5,373.8L734,371.6L736.7,372.5L739.1,371.9L743,373.1L745.8,371.5L748,373L749.9,372.6L754.7,374L757.4,372.5L758.5,373.2L758.8,375.4L760,376.2L760.6,378.5L759.2,382.8L757.2,384.7L758.6,386.2L761.8,386.3L762,387.1L759.8,387.9L759.2,389.6L759.4,392.5L762,392.6L763.8,395.7L764,397.1L765.2,397L765,403.4L765.3,405.8L761.2,407.5L755.2,409.2L754.4,409.9L753.9,412.6L751.9,415.1L750.3,416L749.6,417.3L750.2,422.4L751.2,422.5L750.9,424.7L751.5,426.2L746.7,427.7L743.4,429.3L741.8,433L740.3,433.5L737.2,436.4L736.1,439L734.6,438.5L731.5,440.1L730,442L726.8,442.9L724.5,444.4L720.5,450.6L719.6,454.4L718.4,456.3L717,457.2L719.4,452.9L719.1,451.2L718,450.1L716.8,454L714.5,456.2L715.6,459.9L718.7,464.1L723.6,468.5L725.5,469.8L728.1,469.8L731.2,467.1L733.6,466.9L734.2,465.7L736.7,464.3L740.7,464.3L740,467.8L740.2,471.1L738.3,472.5L733.7,474.3L732,473.5L729.3,473.3L728.1,474.1L727.2,476.8L725,479.1L724.6,481.1L721.9,481.5L719.8,482.4L717,484.9L715.4,489.1L713.3,492L711.3,493.2L707.7,493.3L704.4,491.8L704.8,489.1L704.8,484.6L703.2,481.3L700.6,480.2L697.9,480.7L693.7,478.8L691.8,479.1L689.8,480.2L688.1,479.1L691.4,474.5L694.8,470.5L696.5,469.7L698.5,467.7L700.5,465ZM678.1,465.8L680.1,466.3L674,466.6L672.1,466.2L670.9,464.2L673,465.7Z","TR":"M616.9,597L613.6,598.2L612.6,597.8L613.4,596.4L615.9,595.3ZM828.4,512.6L833.1,512.5L834.1,510.8L838,509.4L841.7,508.9L842.2,506.2L845.1,504.9L852,507.8L853.1,509.2L855.2,508.5L856.8,509.6L860.6,511.7L863.2,515L863.4,517.9L862.8,520.1L866.8,525.1L866.5,526L871.8,526.1L875.5,524L880.2,525.2L884.2,527.2L885.3,527.9L881.4,527.1L880.3,529.8L881.1,534.5L876.4,537.5L878.2,540L880.1,540.8L880.6,543.7L883.4,545.8L884.2,548.3L887.2,553.8L888.9,553.5L889.2,557.8L888.9,562.9L890.9,562.8L894.8,563.8L897.1,569.2L901.2,570.5L901.8,573.4L899.3,573.7L896.1,579.3L894.5,578.4L893.5,575.6L892.3,574.5L890,574.8L888.1,577.5L883.5,579L876.7,579.2L874.8,580.9L872.2,581L869.2,587.2L867.9,588.1L865.6,585.6L864.1,585.9L863.1,588L860.9,589.9L856,593.2L852.5,594.9L847.9,595.8L844.3,597.4L841.2,600.4L835.9,606L831.6,609.3L827.1,612L818.4,614.8L817.2,614.8L812.8,613.3L808.9,613.8L805.3,617.1L799.2,622.2L793.7,623.7L791.3,622.4L786.9,622.9L786.5,625L786.8,629.8L789.4,633.4L787.1,634.4L785.8,635.8L786.2,639L784.3,640.9L784.1,643L779.8,642.7L780.4,640.9L776.7,635.8L777.3,633.6L780.7,627.6L779.8,624.9L777.4,623.6L772.5,628.7L771.3,631.6L769.2,632.7L765.7,632.5L759.5,631L756.5,632.1L752.8,636.7L749.8,642.7L745.5,647L736.9,650.8L734.3,651.6L732.5,653.2L728.3,653L725.6,652.1L720.8,648L718.8,646.8L714.9,646.2L707.7,644.2L701.5,644.7L696.8,645.4L696.1,646.9L696.7,652.1L696.4,656.4L695.1,658L692.5,657.3L690.5,658.8L684.8,661.9L679.2,661L675.6,659L673.1,653.8L671,654.6L668.2,654.6L664.3,653.4L661.5,653.7L660.3,656.4L657.7,657.9L658.4,655.5L654.1,656.6L652.1,658.1L648.9,658L651.4,656.1L655.9,654.8L659.9,649.8L651.2,651.9L646.3,652.5L645.1,653.6L644.7,651.6L648.7,649.3L648.3,647.7L645.8,646.4L643.3,645.9L642.8,644L640.3,640.6L642.4,639.5L642.4,636.5L641.8,634.7L637.2,633.9L632.9,632L631.5,633.2L626.8,631.5L628.4,628L627.1,624.7L629.1,624.2L630.4,625.4L630.9,628L632.4,629.4L632.5,628L635.1,628.2L638.5,626.8L639,626L636.4,626.5L634.1,624.8L632.6,622.1L634.6,620.5L635.8,618.1L633.5,617.8L632.4,616.3L632.8,614.2L629.7,611.3L632.5,606.5L631.1,605.8L626.2,607.5L624.3,608.5L620.9,609.4L620.4,607.5L621,605.7L620.3,601.6L620.4,599.3L622.3,598.4L624.1,594.7L627.3,590.2L631.3,589.6L632.7,588.3L635,587.8L636,589.2L638.3,589.9L641.9,589L643.4,587.7L641.4,586.1L641.9,585.5L645.1,585.3L644.6,587.5L649.7,586.1L654.7,585.6L660.1,584.3L660.6,583.5L656.4,582.2L658.5,579.9L666.1,576.8L670.9,575.3L670.1,575L663.7,575.4L662.1,575L658.5,572.6L658.6,569.2L659.2,568.3L661.6,567.6L670.4,567.3L676.2,565.1L683.2,565.7L689.4,563.8L690.5,562.6L691.4,559.2L699.1,552L701.6,548.6L704.5,546.3L709.7,543.3L713.9,540L715.2,539.4L726.6,537.4L734.3,535.3L737.3,532.3L739.5,532.4L739.8,535.1L742.9,537.4L747,538.1L751.6,535.1L753.6,535.1L756.6,539.3L758.5,540.6L762,541L763.4,538.7L765.2,538L768.6,538.6L770.1,540L775.5,539.7L780.3,538.8L782.7,539.6L789.6,538.8L791.9,537.8L795.5,534.9L802.8,530.6L808.7,530.9L811.4,530.1L813.3,530.1L815.1,529.1L819.9,524.3L821.2,522.1L822.9,521L827.7,514.8ZM640.6,557.3L640.6,559.5L641.9,561.7L644.6,564.6L647,565.9L656.2,568.3L657.9,568.4L657.2,572.8L654.8,574L647.6,573.5L645.8,573.6L642.5,576L639.9,576L636.5,577.4L636,580.1L634,583.5L630.2,586.5L627.5,588.3L623.8,593.5L622.2,596.5L620.5,597.7L621,595.1L620.5,593L623,590.1L626.7,587.5L627.4,585.8L621.3,587.2L617.6,587.7L616.3,585.7L617.2,585.1L619.9,580.7L619,575.3L622.7,571.5L621.5,567.9L617.5,566.3L617.8,564.6L619.9,563.8L620.5,561.3L624.6,559.7L626.3,558.1L630.1,557.1L634,559.4L638.7,557.3Z","CH":"M382.9,467.7L384.2,468.9L382.7,472.6L382,476.5L383.2,476.7L386.6,477.8L386.9,479.2L388.4,480.3L390.8,480.9L393.1,478.6L394,479.1L394.4,481L393.5,484.8L393.8,487L391.8,486.6L390.8,485.5L389.3,485.8L388.6,488L389.8,492.5L388.4,492.7L387.1,490.3L383.1,491.3L381.6,491L380.5,487.6L378.3,487.6L377.9,491.2L374.6,495.5L374.7,498.9L373.4,499.7L371.3,496.3L371.9,494.8L369.6,494L367.4,491.2L367.4,488.2L366.5,487.3L362.4,490.6L362.8,492.5L360.9,495.2L358,496.7L354.8,495.4L351.8,496.4L349.2,496.8L347.8,495.7L347,493.9L344.9,490.9L345.7,488.8L345.2,486L340.8,485.3L337.9,487.2L338.5,488.5L335.8,490.3L334.3,490L334.4,488.8L336.2,487.8L336.7,485.9L336,484.9L337.7,481.5L341.2,479.1L342.2,475.5L344.5,474.6L349.9,469L348.8,467.5L350.9,465.9L352.7,467.1L355.6,467L356.7,465.3L358.4,464.6L359.4,465.1L364.5,465.4L365.9,464.9L368.7,465.5L370.6,464.9L368.7,463.6L370.1,462.2L371.5,462.3L374.8,464.6L378.7,464.6Z","SE":"M492.9,269.6L491.7,271.5L490.5,272.3L490.5,276.5L491.8,278.1L490.6,278.9L489.9,281.2L488.3,282.2L486.8,284.4L486.5,286.5L484.5,287.7L485.8,284.5L483.7,281L484.1,279.7L483.6,275.6L486.2,271.6L487.5,270.1L489.3,269.3L490.2,269.8L491.1,268.2ZM468,300.6L467,301.6L466.6,300.3L466.5,295.3L468.6,289.3L469.6,288.8L472.4,280.2L473.4,280.6L471.2,287.2L470.9,289.9L470.2,290.7ZM415.2,247.9L415.9,250.4L417.6,250.2L418.4,248.4L419.4,243.2L418.4,237.4L420,235.4L421,232.3L423.3,231.4L424.6,230.4L426.5,227.8L426.8,223.9L427.6,221.2L427.3,219.4L425.2,212.7L425.1,210.6L426.7,209.8L428.7,209.8L430.1,206.4L430.7,204L428.1,200.3L424.2,196.8L425.6,188.3L425.8,186L424.3,180.1L424.6,177.6L424.4,173.8L425.4,172.3L423.7,166.7L425.6,162.9L425.3,160.9L426.5,159.5L429.7,154.4L432.5,152.4L435.1,151.9L440.7,153.1L442.2,150.1L442,146L441.7,144.5L438.1,142.3L441.9,135.3L444.9,128.5L445.4,122L446,118.2L445.3,112.7L449.1,112L451.7,110.3L452.6,109.3L452,105.8L453,104.6L455.4,100.4L458,96.4L459.2,94.8L459.3,92.9L458.7,91.1L456.8,87.8L457.3,86.3L459.2,85.3L460.1,83.9L461.3,78.7L464,76.1L465.1,74.6L469.5,77L471.1,72.4L470.5,67.3L470.6,66.2L472.1,65.5L474.9,66.5L476.9,66.4L483,68.5L483.7,68.5L485.4,66.1L483.3,65L484.5,63.6L485.4,60.8L485.3,58L483.5,55.8L487,55.2L489,56.1L489.3,57.5L491.3,58.8L493.2,60.6L497.7,63.9L503.6,65.7L506.2,67.9L507.1,70.1L508.1,70.1L509.5,72.1L510.9,73.1L510.2,74.7L510.7,78.1L511.2,79.6L511.1,82.8L513.2,83L513.8,84.8L513.1,86L513,87.6L513.8,89.8L516.3,93.1L516.9,94.3L516.5,96.4L516.7,98.8L515.7,100.8L515.8,102.8L516.9,106.2L518.2,106.9L519.8,109.7L521.2,113.1L519.2,113.8L517.5,113.2L516.8,113.7L513.9,114.5L513.1,115.5L511.6,114.8L510,113.3L508.5,115L507.8,114L507.1,114.3L506.6,116.5L506.8,119L505.4,118.9L506.1,120L504.3,120.5L504.7,121.7L504.2,122.6L501.8,123.2L501.5,124.2L502.4,125.2L502.1,126.1L501,125.7L502.4,127.9L501.5,130.8L499.9,133.6L499.6,134.9L500.9,136.4L502.3,139.8L503.5,141.2L503.2,142.8L500,147.1L498.4,153.1L496,155.2L494.1,157.5L491.7,158.7L490.3,161.6L488.3,160.9L488.4,162.6L487.1,161.6L486.3,164.2L484.7,166.4L482.8,166.2L483.2,167.1L481.1,167.8L480.6,170L478.8,171.4L480.4,171.5L480.2,173.3L478.4,174.3L477.8,175.4L477,174.6L475.3,174.8L476.1,176.9L475.6,178.1L476.8,179.1L475.1,181.1L472.8,182.2L471.4,181.2L471.1,182.7L471.7,184.5L473.7,186.3L472.6,187.7L471.7,193.5L472.7,196.9L470.2,196.3L470.4,197.5L469.7,199.1L470,202.8L470.6,204.1L471,211L471.8,213.7L471.6,215.8L472.7,216.9L474.6,216.8L475.7,218.8L478.4,217.6L479,219.1L481.5,221.8L482.9,222.2L484.5,223.7L484.4,225.6L486.9,226.9L488.6,229.4L489.3,231.5L489.2,232.9L486.9,235L485.6,236.8L482.3,239.8L479.9,241.1L481.6,241.9L482.9,240.8L485.2,239.9L486.3,241.4L484.4,242.2L484.1,244.4L483.3,245.7L481.5,246.7L479,248.9L475.4,251L474.4,252.5L470.8,255.1L464.2,255.2L463.2,255.8L469,256.5L470.4,258.3L467.7,259.5L469.1,263.6L468.4,264.7L468.5,269.4L467.6,269.5L467.2,271.4L467.6,274.7L468.4,277.4L468.2,278.7L466.7,282L467.4,285.7L465.8,292.7L463.8,296.7L462.3,302.1L460.6,304L458.4,302.9L455.2,303.6L452.2,303.3L449.4,303.5L448.7,304.1L449.1,306L447,305.7L445.3,307.1L443.3,309.9L443.2,311.9L444.7,315.7L442.9,318.3L438.9,317.7L433.6,319.2L428.9,317.9L429.5,316.5L429.9,312.5L429.6,310.3L428.5,308.8L425.9,303.9L425.1,300.9L427.2,302L428.2,301.5L426.7,298.1L428.9,297.9L429.5,296.7L429.2,294.7L427.5,293.8L426,290.7L424.4,289.1L421.8,282.9L420.9,278.6L419.9,279L419.2,274.1L417.7,273.3L417.6,268.4L416.1,267.9L415.1,265.6L415.1,261.3L413.3,260.7L413.6,258.6L413.2,251.1L412.7,248.8L413.3,247.1ZM493.6,267.9L493.6,269.1L492.5,268.2L493.3,266.8L495.3,267ZM485.9,238.6L486.1,237.2L486.8,237.5Z","ES":"M254.6,623.7L251.8,623.3L252.5,621.5ZM280.5,606.1L281.8,606.9L284.9,607.3L284.9,608.5L281,613.9L278.2,615.2L274,612.5L273.9,610.5L272.4,609.4L270.2,610.6L268.8,609.2L268.7,607.8L275.4,604.1L277.2,603.3L281.1,602.7L281.5,604.3ZM297.5,607.4L297.2,607.6L291.2,604L291.5,602.4L294.6,602.5L296.9,603.7L298,606.4ZM253.1,618.7L252.4,619.8L249.8,618.4L252.1,615.4L255.4,615.1L256.1,616.9ZM221.8,525.1L222.1,526.8L226.5,529.4L224.9,532.4L227.5,533.2L231.9,536.3L234.3,536.9L236.2,540.1L240.3,540.3L243.4,543.6L246.9,543.6L247.5,544.3L252.8,545.3L254.2,542.5L262.7,547.1L263.6,549.1L263.2,551.6L263.9,552.2L267.2,551.4L270.1,553.4L271.3,555L273.9,554.1L280,556.7L280.4,555.7L284.8,554.9L288.1,556.1L289.1,559L287,559.3L286.6,561.1L287.6,562.8L287.4,565.4L283.5,568.3L272.8,572.5L269,575.4L261.4,575.9L253.4,577.1L248.1,580.8L250.3,583.2L246.7,584.7L245.7,584.5L241.5,589.5L233.7,596.6L228.9,602.7L228.5,604.6L229.2,611.6L231.1,615.3L233.7,617.1L234.2,618.5L229.9,621.1L224.6,622.9L222.1,624.8L221.3,626.8L219.7,627.5L218.6,630.4L215.9,634.2L215.6,635.3L216.8,637.1L215.2,637.8L207.5,636.6L202.2,638.9L199.3,641.3L196.2,646.2L193,648.9L191.7,649.2L190.2,647.4L185.7,646.7L182.5,647.8L180.9,646.9L175.5,645.4L172.7,645.7L167,643.4L158.7,642.1L153.2,644.9L149.3,644L145.4,644.6L142.2,647.4L141.3,649.2L140.1,648.6L139.5,650L136.9,650.2L134.4,648.3L132.5,645.9L131.3,645.5L130,642.3L129.4,638.3L129.7,637L128.1,635.7L128.1,633.9L131.2,631.4L128.8,632.1L127.9,629.4L123.2,623.3L123.9,621.8L121.9,622.9L119,621.8L115.4,621.4L115.9,613.4L117.5,611.1L122.6,607L125.2,606.9L126.8,604.6L124.6,604.1L122.5,598L124.6,593.4L128.9,590.8L130.3,588.2L128.1,586.1L127.2,581.7L127.4,579.3L126.2,577.5L125.5,574.8L126.8,574.8L131.5,576.1L132.9,575.9L135.7,572.2L136.3,570.7L135,568L135.6,566.8L139.1,565.1L138.9,563.7L140.5,559.3L141,555L140.6,552.3L143.2,551L144.9,549.4L149.7,547.5L153.1,545.3L153,543.9L151.2,542.2L149.2,541.4L150,537.6L149.4,536.1L146.6,534.9L143.9,534.3L142.4,533.3L141.1,534.6L138.1,535L134.5,532.8L131.3,532L128.6,532.5L127.2,530.5L129.1,528.6L128.6,526.1L123.9,525.9L119.9,527.3L118.6,526.7L119.3,523.8L122.9,521.5L121.3,520.8L123.1,518.8L122.3,517.3L123.2,514.2L120.5,514.5L120.3,512.8L122.5,510.8L121.1,510L119.4,506.2L121.2,502.8L126.2,501.1L128.8,502.3L130.6,502.5L135,501.8L135.6,499.1L139.6,498.1L141.7,498.4L144,498L146.5,499.2L148.9,502.9L151.4,504.4L153.7,504.4L159.4,506.2L164.7,507.4L168.1,507.3L170.2,509.1L174.8,510.9L177.3,512.7L184.8,516.3L187.7,517L193.7,516.9L195.2,517.7L197.7,517.4L199.9,519.3L204.7,522L207.3,521L210.8,522.6L214.1,525L218.9,525.7Z","SK":"M548.2,433.5L546.8,437.5L546,441.2L544.3,443.7L544.5,446.8L540,448.6L537.1,445.9L535.6,444.9L530.8,446.3L528.2,445.8L523.5,446.6L521.9,451.2L516.6,454.8L513,453.3L511.1,455.6L508.6,456.5L504.1,457.2L502.6,458.3L502,462.4L494.6,463.4L489.6,463.5L487.9,462.8L483.7,459.5L481.5,459.3L479.1,455.8L477.6,452.2L478.5,448.1L479.8,444.5L481.3,442.9L485.1,443.4L488.5,442.1L490.7,439.6L492.4,438.4L493.2,434.7L495.6,433L498.3,429.9L501.3,429.3L502.6,429.5L503.1,431.4L505.4,431.2L506.5,429L508.7,427.1L511.3,430.6L513.2,431.1L513.2,434.4L515.2,433.9L517,434.5L518.1,431.8L520.5,430.3L523.6,429.9L526,430.9L527.9,430.9L529.4,428.8L531.1,428.4L536.3,428.2L539.6,429.2L541.5,431.6Z","SI":"M474.3,488.6L471.7,488L470.6,489L470.9,490.8L468.4,491.2L467.6,492.5L462.8,494.6L462.3,496.4L463.2,497.5L463.4,500.3L462.8,501.6L458.2,503.7L459.2,505.3L458.4,506L459.1,508.8L456,509.1L453.9,508.2L452.5,508.9L450.9,508.1L448.2,505.5L446,508.6L442.2,508.7L440.9,508.1L439.4,509.7L435.8,508.7L435.3,508L437.3,506.6L439.3,506.1L437.3,503.3L435.3,501.9L435.8,499.4L434.4,499.2L434.2,497.9L436.1,495.3L432.8,493.7L434.1,491.6L436.8,489.8L437,488.7L442.3,489.9L447.7,490.7L451.1,489.1L452.1,487.5L454.2,486.6L457.1,486.2L460,486.4L462.5,485.1L464.3,484.8L466.8,485.4L467,483L468.5,481.7L471,481.8L472.5,486Z","RS":"M560.8,525.5L559.8,526.5L559.7,528.8L557.3,530.4L556.9,533.2L557.6,536.1L560.4,540.7L563.5,542.3L565,544L566.8,545.1L566.5,546.9L563.6,551.3L560.4,552.5L560.4,556.6L562,560L560.8,562.3L559.7,562.8L558.1,562.1L555.6,563.4L553.4,563.3L551.2,564.6L548.7,565.2L548,563.7L549.1,562.5L550.7,556.9L545.4,555.8L545.5,554.3L543,553L540.2,549.8L537.1,548.5L535.8,547L533.7,548.7L534.6,550.1L534.2,551.4L532.2,553.2L532.3,555L530.6,555.7L530.4,554.5L524.5,551.3L522.2,551L518.9,549.3L516.8,546.9L513.9,545.1L513.5,543.5L514.3,542.4L517,542.7L517.4,539.9L513.6,535.2L514.4,534.6L517.8,534.4L518.2,533.3L514.6,530.1L511.9,528.8L511.4,527.7L511.6,524.5L513.3,521.1L513.9,517.5L512.3,517L509.2,518.1L510.4,516L509.7,512.9L510.6,511.7L514,511.9L513.1,510.2L509.8,509.1L508.6,508L509.1,505.5L507.1,504.2L507.5,503.1L505.8,499.7L506.6,497.8L508.9,496.1L510.6,496.6L512.9,495.1L514.6,493L523,492.6L524.1,493.1L525.9,495.5L529,497.3L531,499.7L531.8,499.4L532.2,504.4L535.9,507.3L538.8,508.5L541.6,509.2L542.5,510.4L541,513.1L543.5,514.3L541.2,515.6L545.2,518.1L549,518.5L550.8,519.3L551.8,520.7L553.2,520.1L555,517.7L557,516.9L560.2,518.5L560,519.5L558.1,520L557.5,522.1Z","SM":"M420,538.7L418.8,538.1L420.3,537.1Z","RU":"M1000,91L994,87.9L990.9,86L987.2,85L985.7,87.3L985.9,89.1L985.2,91.4L983.3,92.4L980.1,92.8L977.6,94L973.4,97.5L972.6,100.7L972.7,103.6L970.9,106.7L972.7,108L972.7,110.6L971.1,112.7L971,114.8L968.3,118.8L967.7,120.6L962.6,129L960.6,131.1L959.8,130.9L959.2,133.5L957.3,135.2L956.8,138.5L958.2,141.4L957.9,142.3L955.9,142.6L954.3,145.4L952.4,146.3L950.7,148.7L950.2,151.4L948.1,153.8L946.4,157L944.7,158.8L944.6,160.6L941.4,164.3L941,166.1L937.2,169.6L937,171.2L930.7,173.8L930.1,176.5L932.4,180L932.8,183L936,182.2L936.9,180.5L938.8,180.6L938.4,182.6L937.1,184L937.8,186.1L938.7,186.7L941.3,185.7L943.4,184.3L945,184.4L947.9,183.6L949.8,184.7L949.5,186.5L943.9,189.8L941.1,192.7L941.7,198L942.2,199.3L943.9,200.6L947.4,202.3L948.4,204.4L947.5,208.4L945.6,210.5L945,213.5L944.1,215.4L945.1,216.8L947.7,216.2L949.4,216.3L951.5,217.7L957.4,215.8L958.3,216.2L962.1,214.5L965.2,214.9L966.6,216.2L967.1,218.2L969.2,223.5L968.7,226L967,229.4L964.5,232.2L960.8,234.1L957.7,233.3L956.6,234L957.7,239.5L956,243.1L955,241.6L953.9,241.5L947.7,244.4L941.4,242.3L938.5,242.2L933.3,245.3L933.3,249.4L931.7,251.4L927.5,250.8L925.6,251.5L924.3,252.9L922.7,255.5L921.1,255.8L919.5,261L920,263.8L918.7,267.3L916.2,269L911.2,269L908.1,268.1L904,267.8L903,268.1L902.7,269.9L904,270.6L906.7,273.9L907.2,276.1L905.6,276.4L903.1,273.4L900.5,272L896,270.3L891.1,270.2L888,268.7L885.2,268.6L881.1,271.5L880,271.5L877.6,273.3L876.6,273.2L873.3,271.4L871.9,271.6L870.1,273.5L867.9,279.1L865.3,280.8L863.4,279.2L861.8,279L857.3,279.7L857.4,280.9L856.6,285.1L855.8,290.4L853.4,293.8L852.9,295.6L849.9,298.3L849.7,299.7L850.2,303.3L847,310.6L844.9,311.4L845.9,312.3L848,315.5L852.5,320.6L852.4,322.6L849.7,326.1L846.6,325.5L839.5,321.5L837.2,320.6L834.8,321.3L834,324.5L835.4,328.5L835.4,329.7L833.8,333.7L834,337.1L835.8,343.3L839.5,345.1L840.3,346.9L839.6,350.1L839.3,353.8L840.1,358.4L842,361L846.9,361.3L849.5,363.4L850.7,366.8L853.2,368.9L854.7,369.3L856.3,367.1L863.9,364.5L872.6,369.3L881.9,376.4L882.2,377.3L880.3,378.7L877.4,379.2L877.2,380.5L879.6,382.2L888.8,382.4L888,384L888.3,385.9L885.9,389.1L884.5,390.1L886.7,392.6L886.2,393.6L883.5,394L882.1,398.2L878,402.7L876.3,403.1L876.3,405.3L873.5,404.6L874.9,405.6L875.6,408.5L875,409.5L875.7,411.9L875.8,422.1L874.4,421.6L874.6,423.5L873.1,426.9L873.4,428.9L874.9,431.1L878.8,430.9L882.6,432.3L885.7,435.1L888.3,438.5L890.4,442.2L889.5,436.7L890.1,435.2L891.4,442.7L893.7,447.9L894.6,451.4L897.7,452.7L899.4,453.9L900.7,456.1L902.4,456.6L907.7,459.6L910.9,461.8L914.7,464.8L918,465.5L917.6,470.9L916.9,472.5L914.4,475.6L913.8,481.2L909.4,483.1L905.3,483.2L903.5,481L900,479.9L895,477.5L892.8,478.8L891.8,477.8L890.3,478.1L886.7,477.6L883.1,478.4L877.8,477.2L876.9,471.9L874.4,471.7L871.6,473.1L869,471.8L863.9,471.8L863.6,474.9L861.2,473.5L859.3,474L857.3,475.8L853.5,480.4L850.3,480.7L850,478.1L846.4,477.5L843.3,477.8L839.4,477.5L837.4,476.2L833.9,476L831.5,477.3L829.1,476.8L827.3,477.5L824.6,479.3L818.4,481.2L814.7,480.3L810.9,480.9L804.2,480.2L802.7,481.2L797.5,482L796.8,482.6L796.2,485.5L794.5,485L788.3,482.1L784.9,479.8L774.6,475.5L768.9,475.7L766.9,475.4L761,471.7L759.4,473.1L757.6,473.4L755.1,472.9L751.1,469.5L747.3,468.7L743.2,468.9L742.4,467.9L746,464.7L742.7,464.1L744.3,462.5L748,463.8L750,463L754.5,460.1L754.2,457.9L753.3,458L753.2,454.9L754.5,451.5L754.5,447.4L755.2,446.2L756.7,448L757.1,444.6L761,443.4L757.9,441.3L754,439.6L751.9,440L748.7,436.4L751.3,435.9L754.1,433.3L757.6,432.8L756,430.3L759.8,427.1L763.1,423.5L764.8,422.4L764.6,421.2L762.4,418.7L760.3,419.4L759.8,421.5L755.3,423.6L757.2,420.7L755.1,421.9L754.4,423.5L751.5,426.2L750.9,424.7L751.2,422.5L750.2,422.4L749.6,417.3L750.3,416L751.9,415.1L753.9,412.6L754.4,409.9L755.2,409.2L761.2,407.5L765.3,405.8L765,403.4L765.2,397L764,397.1L763.8,395.7L762,392.6L759.4,392.5L759.2,389.6L759.8,387.9L762,387.1L761.8,386.3L758.6,386.2L757.2,384.7L759.2,382.8L760.6,378.5L760,376.2L758.8,375.4L758.5,373.2L757.4,372.5L754.7,374L749.9,372.6L748,373L745.8,371.5L743,373.1L739.1,371.9L736.7,372.5L734,371.6L733.5,373.8L732.3,374.9L727.2,372.8L724.7,369.9L722.2,368.4L721.2,368.5L719.1,370.6L715.2,373.1L714,375.1L712.2,374.3L710,375L707.1,373.3L704.3,373.6L702.3,376.1L698.1,373.4L697.5,372.2L697.4,369.8L696.4,368.7L694.2,364.4L692.4,364.6L690.5,362.3L686.6,364.1L683.7,363.7L680.7,364.4L680.9,363L679.5,361.2L678.8,358.8L677.1,356.7L679.9,355.2L679.8,353.9L675.5,351.1L673.5,348.2L671.9,346.7L669.3,345.6L662.7,347.4L660.4,349.8L659.3,350.1L655.7,350L654.2,351.1L654.1,354.3L652.5,355.9L650.9,356.5L648.2,356L646.2,353.3L645.1,352.6L644.2,348.5L643.1,346.7L642.4,343.6L638.3,340.3L639.3,336.5L642.9,335.8L644.5,337L647.8,336.4L650.4,333.4L650.6,332.1L652.8,330.2L652.1,328.2L649.2,327L648.2,324.3L645.1,323.4L640.1,324.1L640.1,320.3L639.3,319.4L634.5,317.8L630.9,313.6L629.5,313.1L629.8,310.7L629.3,310.1L625.2,308.4L624.9,305.8L625.9,302.9L625.3,301.4L623.1,299.1L623.5,296.6L622.8,293.4L619.4,292.3L617,290.5L614.5,289.9L611.3,290.6L609,292.6L607.3,294.7L605.5,293.1L605.1,290.2L601.7,289.3L598.3,291.3L595.9,289.1L593.1,290.4L591.4,289L591.5,286.7L589.4,281.5L588.1,280.7L585,276.1L583.4,276.8L583.6,271.1L583.9,268.8L583.3,267.6L580.2,266L579.6,264.6L577.9,264.5L577.9,261.8L578.8,259L580.8,257.8L576.5,250.2L576.3,247L574.2,241.6L574.1,239.5L576.2,234.9L576.7,230.4L578.7,228.1L577,226.3L577.2,224.9L576,221.8L576.9,220.4L579.2,221.8L579.8,220.8L580.3,218.5L582.6,218.8L584.4,218L585.6,214.4L590.6,214.1L595.3,214.7L595.3,213L593.2,212.2L591.8,210.6L590,209.5L586.9,210.6L584,211L581,208.8L579.3,208.4L577.2,205.6L578.6,206.2L578.3,203.9L576.8,202.9L574.2,205.6L570.8,206.9L574.9,199L576.8,196.6L577.3,195.3L580.9,190L582.4,186.6L583.7,184.3L587.2,175.2L588.7,171.7L591,167.2L592.8,161.9L593.3,155.5L592.8,154.3L590.7,152.6L588.7,150.3L586.6,149L580.9,146.4L577,143.6L576.3,142.7L577.7,141.2L579.1,136.6L578.3,133.2L576.9,131.9L574.3,130.9L572.4,127.6L573,125.7L572.1,123.6L569.6,123.4L568.7,122.8L567.4,120.7L567.2,119.3L568.4,117.7L567.9,115.9L566.4,115.9L566.6,113.6L566,111L566.3,109.1L565.2,108.2L567.9,106.5L567.3,104.6L564.5,99.3L561.8,96.2L559.1,91.8L554.9,86.6L554.3,84.3L556.2,76.9L557.8,72.2L557.4,69.5L556,68.6L553,65.8L551.1,63.6L545.9,62.3L543.1,57.1L542.9,56.1L543.8,51.4L543,49.7L541.3,49.9L540.9,49.4L544.1,46.4L545.4,44.7L545.7,40.7L549.2,38L549.8,36.4L549.6,33.2L552.6,34.4L554.2,33.9L554.3,32.6L553,29.4L554.2,29.3L557.3,30.1L558.5,29.2L558.8,27.2L560.2,26.5L559.3,24.4L562.3,25.2L563.8,26L566.5,26.4L567.1,26.8L567.6,28.5L566.2,29.4L562,29.2L561.7,30.1L563.7,31.1L564.4,32.4L566.1,31.7L568.8,31.8L569,33.3L571.2,31.1L572.1,32.2L572.5,36.5L571.8,38.4L573.4,36.7L573.9,33L577.5,31.9L582.1,32.1L584.1,31.4L584.6,30.4L588.8,30.7L595,32.4L604.5,35.4L610.6,38.8L611.5,39.7L613.3,39.7L614.4,39.2L621.2,41.8L623,41.3L621.7,39.7L623.1,40.2L624.7,41.5L626.5,42.4L628.5,43.8L629.8,44.2L633.3,44.3L636.1,48.8L637.1,49.6L638,51.7L640,52L640.7,53.6L641.8,57.4L642,59.2L640.3,67.9L638.5,71.7L633.9,77L629.8,79.8L627.9,80.6L624.1,81.4L621.9,81.5L618.8,80.6L614.5,80.8L611.5,81.6L604.6,82L603.3,81.7L598.3,79.7L596.1,81.6L595.1,80.6L595.3,79.8L592.7,79.5L590.9,80L588.3,79.2L587.6,79.8L584.7,79.1L583.3,78.2L581.5,76.5L581.7,75.1L577.5,74.9L573.8,75.8L576.3,76.1L579.1,77.5L579.3,79.1L581.4,80.3L583.9,82.1L585.8,82L587,84.7L590.7,85.3L590.6,86.5L589.2,88.1L590.7,87.8L595.4,88.3L598.1,89.4L601.3,92L602.6,93.4L603.1,95.1L603.5,100.2L602.6,102.8L605.9,106.3L608.1,109.3L609.4,112.6L610.6,113.2L610.2,114.3L611.2,116.9L613.2,118.7L615.7,119.5L617,119.4L618.4,118.3L619.9,118.7L623.6,120.5L626.5,123.2L632,123.3L636.4,123.7L637.4,121.7L639.6,119.8L639.9,118.1L637.9,115.1L636.9,113.2L634.7,112.4L632.5,113.7L630.3,113.7L628.6,112.6L625.2,109.8L623.7,109L622.3,107.5L621.7,105.8L622.7,105.6L623.4,104.3L622.9,100.7L624.7,99.6L628.2,100.2L633.5,103L634.4,103.1L636.7,102.2L638.1,103L642.6,102.9L647.6,104L649,103.3L648.8,101L649.8,98.9L652.7,97.6L649.8,94.2L648.2,93.5L643.5,89.4L642.4,87.8L641.8,85L644.3,80.7L645.3,75.9L647.6,73.8L649.6,70.7L650.7,67.4L651.1,62.9L651.6,61.6L653.5,61.5L655.1,62.1L659.5,60.2L662.6,60.8L663.9,61.7L664.2,64.3L665.3,63L666.1,62.9L669.1,64.4L668.5,62.5L667.1,60.5L666.4,57.1L665.9,51.7L664.5,49.7L662.4,46.3L660.8,45L658.7,44.5L657,44.8L656,43.9L654.9,40.5L654,36L652.3,29.8L650.9,27L649,24.3L641.7,21.7L640.7,20.8L641.5,20.3L646.3,20.8L647.1,20.6L652.5,17.2L655.5,16.3L658.4,16.3L661.9,18.6L668.3,22.3L669.5,24.3L666.5,26.6L662.9,29.7L661.7,36.4L662.8,38.6L664.7,39.1L668.4,39.3L671.5,42.1L674.3,43.6L676.5,42.7L678.2,42.7L683.6,37L684.1,35.7L683.8,34.3L681.9,30.3L681,26.8L679.6,24.7L681.4,22.2L683.3,20.1L684.6,19.7L684.4,18.7L681.8,17L681.9,16.5L683.6,16.4L684.7,15.5L687.4,9.4L688.1,6.5L689.9,1.5L691.2,0.4L691.4,0L1000,0ZM614.6,103.3L615.6,105.1L615.7,107.1L612.7,104.5L613.9,103.2ZM653.5,56.8L651.6,57L651.1,56.1L652.3,55.7ZM881.2,404.9L879.9,404L879.5,402.3ZM675.7,0L675.5,0.4L672.9,2.9L670.8,2.5L668.7,0.6L668.2,0L675.7,0ZM517,316.8L513.6,322.9L517,324L520.2,323.2L520.1,316.8L521.7,316.4L523.7,317.8L527.4,319.2L529.6,319.7L535,319.1L535.9,320.7L538.4,323L537.6,327.1L537.6,329.8L538.9,332.3L532.2,333L510.3,334L503.5,333.8L505.1,332.1L506.8,327.9L506.9,324.7L508.3,323.8L511.5,323.7L512.8,322.7L516.4,316.7Z","RO":"M631.5,490.9L633.3,492.6L635.3,493.3L639.6,493.6L639.5,492.1L641.1,492.2L645,489.2L647.4,488.3L649.7,488.8L651.9,490.5L652.1,496L651.6,498.8L645.1,501.8L644.5,498.7L644.9,497.6L643.4,497.6L642.4,499.2L643.3,501.2L642.6,503.1L642.6,506.1L643.4,507.1L641.3,511.6L642.6,517.5L642.5,522.2L639.6,522.8L634.9,522.2L632.1,519.5L630.3,520.4L629.2,519.8L625.8,520L620.7,518L617.5,519L612.9,521L609.4,523.1L605.9,526.3L604.6,528.6L600.5,531.1L595.8,531.5L585.5,530.9L582.8,531.9L578.9,532L573,531.4L568.7,531.6L564.6,532.8L563.7,530.8L565.6,528.6L564.3,527.2L560.8,525.5L557.5,522.1L558.1,520L560,519.5L560.2,518.5L557,516.9L555,517.7L553.2,520.1L551.8,520.7L550.8,519.3L549,518.5L545.2,518.1L541.2,515.6L543.5,514.3L541,513.1L542.5,510.4L541.6,509.2L538.8,508.5L535.9,507.3L532.2,504.4L531.8,499.4L531,499.7L529,497.3L525.9,495.5L524.1,493.1L527.6,491.7L529,492.2L531.8,489.5L534.5,489.6L537.2,486.1L536.9,484.7L537.6,482.3L539.7,480.2L539.5,478.6L541.2,475L541.2,473.5L542.6,471.5L543.4,468.2L544.8,466.3L544.6,464.2L546,462.8L547.9,459.5L552.8,457.6L555,454.5L557.1,453.1L558,451.4L561.7,452.8L564.5,452.3L571.7,453.1L575.5,451.7L576.7,451.9L581.3,455.3L583.5,454.5L584.5,452.8L588,450.6L596.7,447.6L597.7,445L597.8,443.3L601.6,441.5L603.7,441.2L606.5,442.7L609.3,446L612.7,451.7L614.4,453L617.2,456.7L619.6,458.5L621.1,460.4L624.3,462.4L627.7,468.4L628.4,472L627.9,478.2L628.2,481.3L630.2,487.4L629.2,488.5Z","PT":"M119.9,527.3L123.9,525.9L128.6,526.1L129.1,528.6L127.2,530.5L128.6,532.5L131.3,532L134.5,532.8L138.1,535L141.1,534.6L142.4,533.3L143.9,534.3L146.6,534.9L149.4,536.1L150,537.6L149.2,541.4L151.2,542.2L153,543.9L153.1,545.3L149.7,547.5L144.9,549.4L143.2,551L140.6,552.3L141,555L140.5,559.3L138.9,563.7L139.1,565.1L135.6,566.8L135,568L136.3,570.7L135.7,572.2L132.9,575.9L131.5,576.1L126.8,574.8L125.5,574.8L126.2,577.5L127.4,579.3L127.2,581.7L128.1,586.1L130.3,588.2L128.9,590.8L124.6,593.4L122.5,598L124.6,604.1L126.8,604.6L125.2,606.9L122.6,607L117.5,611.1L115.9,613.4L115.4,621.4L114.1,621.2L108.3,622.8L106.7,622.3L104.2,620.1L97.6,617.2L95.3,617.4L91.3,617L96,610.5L97.8,605L97.7,600.5L100,596.6L100.5,594.5L100.2,591.5L103.2,592.8L101.7,590.5L95.4,589.9L96,585.9L98.5,585.9L100.7,584.4L100.8,582.5L102.1,580.6L98.1,584.8L94.7,584.6L93.2,583.5L93.8,581.2L96,576.7L97.7,574.5L97.8,572.7L100,571.7L102.1,570L109.5,560.8L109.1,559.4L112.9,552L114.9,549.6L116.8,544.7L117,539.6L117.9,532.5L118,528.9Z","PL":"M555.4,385.2L556.6,387.4L556.7,389.1L559.5,392.3L561.5,395.6L563.1,397.2L561.8,398.6L563.6,401.6L563.8,403.2L562.7,405.7L559.6,406.8L556.4,411.1L552.5,417L548.6,424.4L550.1,429L550.1,431.4L552.1,432.9L551.7,434.1L548.2,433.5L541.5,431.6L539.6,429.2L536.3,428.2L531.1,428.4L529.4,428.8L527.9,430.9L526,430.9L523.6,429.9L520.5,430.3L518.1,431.8L517,434.5L515.2,433.9L513.2,434.4L513.2,431.1L511.3,430.6L508.7,427.1L506.5,429L505.4,431.2L503.1,431.4L502.6,429.5L501.3,429.3L500.8,427.4L498,424.8L497.5,422.5L494.2,422L490.7,419.9L488.9,421.2L485.2,417.8L486.6,417L486.7,415L482.9,416.1L479.6,413.8L476.2,413L477.7,416.6L474,419.4L473,419L469.6,414.4L468,413.4L469.8,411.8L470.5,410.4L468.8,408.9L465.5,409.8L464.7,408.7L462,407.4L457.5,406.2L456.2,403.4L453,402.3L452.9,404.8L450.8,405.4L452.6,400.8L453.2,397.8L451.9,393.8L449.7,392.6L449.8,390.6L448.1,386.7L449,385.3L449.9,381.9L449.3,379.5L447.5,376.6L448.2,373.3L447,371.1L444,368.5L442.5,366.6L442.6,365.6L445.3,362.3L445.8,358.8L444.4,353.6L443.9,350.3L447.6,352L447.3,348.4L443.4,347.6L443.4,346L445.4,346.5L449.1,344.7L455.5,342.3L462.3,339.9L465.5,339.1L469.5,333.9L473.1,333L477.2,330.2L483.5,328.3L488.8,327.6L493.8,330.2L494.4,331.2L490.9,329.3L490.2,329.3L492.2,333.6L493.1,335.1L496.7,336.4L501.4,335.4L503.5,333.8L510.3,334L532.2,333L538.9,332.3L539.4,331.4L541.7,332.1L546,334.4L547.5,336.6L547.9,339.2L550.1,345.5L553.1,351.5L554.8,356L555.9,360.8L555.3,363L550.6,366.5L548.7,370.2L548.8,371.7L552.1,373L554.7,375.2L554.6,378.3L554.9,379.6L554.3,381.6L554.4,383.4Z","NO":"M487,55.2L483.5,55.8L485.3,58L485.4,60.8L484.5,63.6L483.3,65L485.4,66.1L483.7,68.5L483,68.5L476.9,66.4L474.9,66.5L472.1,65.5L470.6,66.2L470.5,67.3L471.1,72.4L469.5,77L465.1,74.6L464,76.1L461.3,78.7L460.1,83.9L459.2,85.3L457.3,86.3L456.8,87.8L458.7,91.1L459.3,92.9L459.2,94.8L458,96.4L455.4,100.4L453,104.6L452,105.8L452.6,109.3L451.7,110.3L449.1,112L445.3,112.7L446,118.2L445.4,122L444.9,128.5L441.9,135.3L438.1,142.3L441.7,144.5L442,146L442.2,150.1L440.7,153.1L435.1,151.9L432.5,152.4L429.7,154.4L426.5,159.5L425.3,160.9L425.6,162.9L423.7,166.7L425.4,172.3L424.4,173.8L424.6,177.6L424.3,180.1L425.8,186L425.6,188.3L424.2,196.8L428.1,200.3L430.7,204L430.1,206.4L428.7,209.8L426.7,209.8L425.1,210.6L425.2,212.7L427.3,219.4L427.6,221.2L426.8,223.9L426.5,227.8L424.6,230.4L423.3,231.4L421,232.3L420,235.4L418.4,237.4L419.4,243.2L418.4,248.4L417.6,250.2L415.9,250.4L415.2,247.9L415,246.6L409.8,244.9L408.1,240.9L408,233.7L407.4,234.9L407.6,237L405.9,238.3L406.3,241L405.9,242.9L403.2,247.9L402.2,247.5L399.8,248.7L399.5,247.4L397.9,245.5L397.1,245.6L398.4,247.6L397.5,248.8L394.4,250.3L395.1,251.3L392.8,253.7L390.2,255.6L385.7,260.4L381.9,263.1L380.6,262.9L378.8,264.1L374.5,264.8L371.9,264.1L369.9,264.3L368.9,263.4L369.2,262L368.1,261.6L367.2,263.2L365.5,262L367.2,260.2L366.9,259.4L364.2,259L361,256.6L360.4,255.4L357.9,253.4L356.9,251.4L356.5,249.3L357.5,244.6L358.1,244L360.4,245.3L362.6,247.2L365.5,245L365.1,244.7L362.8,245.7L360.9,243.4L362,241.1L362.1,238.9L366,235.3L365.8,234.8L361.2,237.8L358.3,238.6L356,240.7L354.2,240.6L353.9,239.3L355,235.1L356.7,231.6L358.5,230.5L361.2,231.8L362.3,230.5L363.5,230.4L365.8,229L362.1,229.3L361.3,227.9L364.2,225L365.5,223.2L366,221.3L368.3,219.2L370,218.4L370.4,219.3L369.5,223.2L371.3,219.3L372.6,217.8L374.7,216.8L372.9,216.9L368.4,218L366.4,219.2L363.6,222.6L363.2,224.1L361.3,225.1L358.9,228.4L356.1,230.6L354.8,230.9L355.3,227.8L356.7,225.1L356.8,223L359.5,223.7L361.5,222.9L361.3,222.3L359,222L357.9,220.9L357.1,218.8L357,216.1L357.5,215.4L361.3,213.2L361.9,211.9L360.4,213.2L358.4,213.9L356.9,211.1L356.9,208.1L357.4,204.7L358.3,204.2L360,204.9L362,205L366.6,204.3L370.5,205.4L372.4,204.6L374,204.6L375.6,206.5L376.4,208.3L376.3,205.9L381.1,204.6L381.8,204.1L379.9,203.7L379.5,202.1L380.8,200L379.5,200.8L378.7,204.4L375.5,204.4L373,203.3L372.7,201.6L371.4,204.1L370.3,204.4L367.6,203.5L363.5,203.4L361.6,204L360.5,203.8L358.7,202L358,200.7L358.3,197.2L361.5,196.6L360.1,195.3L359.7,193.8L358.4,191.9L358.5,190L359.4,188.3L360.6,188.7L363.7,188.9L368.4,191.6L372.6,191.7L375.1,190.7L374.7,190.3L372,190.8L369.6,190.5L363.9,188L361.1,187.4L360.7,186L361.5,183.6L362.4,183.1L363.4,184L365.4,181.1L367.2,180L368.9,179.5L370.3,181L374.9,180.4L376,179.3L370.9,179.9L370.9,179.2L372.5,176.7L376.8,176.1L381.5,177.3L383.2,178.6L385.1,177.9L383.6,177.3L383.9,176.2L386.3,175.4L388.9,175.5L388.5,174.7L382.8,175.3L381.4,174.4L377.3,174.9L377.4,173.3L379.8,170.3L383.2,169.4L385,168L387.5,168L389.6,168.6L390.3,170.5L393.7,173.7L393.6,173L390.2,167.3L391.4,165L394.1,164.7L394.4,162.6L392.6,162.1L392.9,160.4L394.5,159.2L396.9,158.5L399.3,159.7L398.6,161.5L399.3,162.3L400.8,160.3L404.1,159.4L406,162.3L406.3,163.9L409.5,162.7L411.6,163.2L413.1,163L412.4,161.2L412.9,159.9L415,158.6L416.4,158.3L418.6,156.7L418.1,155.3L417,154.8L419.5,152.9L418.2,152L414.8,154.3L415.9,155.8L414.9,157.2L409.6,160.8L407.1,161.8L405.9,161.5L404.8,158L403.3,158.4L403.6,156.1L405.9,153.9L407.3,150.8L409.4,149.1L412.4,144.7L414.7,143.4L415.6,141.8L418.1,140L420.6,138.8L421,137.4L418.7,138.5L419.3,135.7L420.5,134.4L426.1,130.7L427.2,132.5L428.9,132.3L430.8,130.1L432.3,127.8L428.9,130.5L427.7,130.5L427.5,129.5L425.9,128.8L425.9,127.2L427.8,122.1L430.1,118.8L430.6,117L431.7,116L433.4,116L433,114.8L431.5,113.2L436.2,111.7L438.5,111.8L441.3,109.6L440.8,109.1L435.9,110.7L434.1,110.8L433.8,107L434.1,104.9L434.8,105L434.9,103L435.7,101.8L436.8,101.6L438.1,100.1L440.7,100.1L438.8,99L438.4,97.9L440.1,96.8L441.8,93.9L443.6,93.1L444.6,93.5L446.8,92.4L451.7,92.2L451.8,91.4L447.2,91L444.6,91.3L444.4,90.5L446.6,86.7L448.1,85.2L449.3,85.5L450.6,86.9L451.9,87.5L452.9,89.4L452.7,87.6L453.5,86.1L452,86.2L451,85.7L450,83.6L450.9,82.1L450.6,81.5L448.7,83.1L446.8,83.3L446.9,80.7L448.7,77.9L450.3,77.8L451.2,78.6L452.8,78L452.7,77.2L450.9,77L450.5,75.7L453,73.9L454.4,73.5L455.5,72.6L455.9,73.1L456.4,76.4L457.5,79L457.9,79.1L457.4,76.8L458.3,75.1L457.3,74.1L456.6,71.5L458.1,69.5L459.7,69.1L461.5,70L463.1,69.6L466.3,68.4L465.4,67.4L463.8,67.9L459.4,67.9L458.9,66.7L459.8,64.9L461.4,63.7L463.1,63.4L464.8,61.3L465.4,59.8L465.7,57.5L466.7,55.5L469.4,54.3L469,51.1L469.6,49L470.2,48.2L471.7,50.2L472.9,50.9L474.7,50.6L472.6,48.8L472.8,47.2L474.2,47L474.9,46.3L475,44.3L475.9,42.6L479.1,41.3L479.4,41.7L479.5,48.5L480,46.9L480.5,42.7L481.5,39.6L483.1,38.2L483.7,39.7L483.6,46L482.4,49.6L483.4,49.2L485,45.8L486.7,46L485.3,44L484.8,39.9L485.2,38.6L487.5,38.4L488.8,38.8L489.1,36.5L490.3,36.2L491.5,37.5L494.1,39.6L494.3,39.2L493.4,36L492.6,35L491.3,34.5L489.7,33.2L489.3,32.1L490.4,31.5L492.1,31.9L493.3,30.5L494.8,30.1L495.5,30.8L496,29.3L497.6,28.4L499.4,29.5L500.7,33.3L502.4,35.1L503.2,34.5L502.3,33L502.5,30.2L503.8,27.1L505.1,25.4L506,25.1L507,21.6L507.7,20.7L506.6,19.6L506.3,18.6L508.3,14.9L508.9,14.7L510.9,15.9L512.6,17.2L513.4,15.8L515.7,16.5L515.4,18L513.7,22.7L513.5,23.9L513.7,27.1L513,29.2L513.7,31.2L514.7,30.5L515.7,28.4L515.7,26.4L517.9,20.5L518.9,17.3L520.1,14.6L521,13.9L521.8,15.4L521.8,17.6L521.4,19L522.1,19.5L522.6,23.8L524.7,21.4L525,16.9L525.6,15.6L527,14.9L524.9,13.7L524.5,13L526.2,9.9L527.6,10.3L529.7,10.1L531.6,11.1L532,13L531.6,14.5L530,16.4L530.5,17.3L531.7,16.3L532.2,16.9L532.2,18.7L533.2,24.1L533.5,24.8L533.4,21L534,19.8L533.7,17.5L533.9,14.7L534.8,12.5L536.5,12.2L538.9,14.1L540.6,14.3L541.8,15.2L543.2,13.7L544.7,14.9L544.9,16.4L547.4,16.2L550.2,17.9L550.9,20.2L548.3,22.4L547.4,24.1L545.3,25.1L537.8,25.9L538.2,26.8L543.8,27.8L544.3,28.3L545,31.4L546.3,32.1L548.5,31.2L548.2,29.4L549.4,29.3L550.4,31.2L550.4,29.8L553,29.4L554.3,32.6L554.2,33.9L552.6,34.4L549.6,33.2L549.8,36.4L549.2,38L545.7,40.7L545.4,44.7L544.1,46.4L542.7,44.8L542.6,43.7L544.2,39.1L544.5,37.5L542.3,34.1L539.8,33.5L536.8,32.4L533.8,30.1L532.4,28.6L530.5,29.4L528.5,32.2L528,32.6L525.4,32.5L524.1,33.1L523.2,35.9L521.7,38.6L521.7,44.2L521.5,46.8L522.4,51.4L521.5,53.5L520.1,54.2L519.2,56.2L519,58.7L518.2,59.7L516.3,58.9L513.5,58.2L510.9,56.9L509.9,56.9L509.2,58.8L506.7,60.3L505.4,60.6L504.8,60.1L500.1,59.8L499,57.4L493.3,50.1L490.9,50.3L489.6,52.1L490.3,54L490,54.8L488.7,54.4L487.3,54.6ZM357,203.8L355.6,203.6L356.1,201.9L356.9,201.5ZM356.2,218.7L356,220.9L355.1,220.7L354.8,219.2L355,216.5L355.7,215.8ZM547,30.6L545.9,31.4L545.7,28.8L547.4,29.7ZM424.8,122.1L423.3,122.5L423.5,121L425.1,121.1ZM393.7,157.9L392.2,157.4L395.9,156L396.7,156.1L396.5,157.4ZM390,163.9L388.2,163.5L387.6,162.2L390,161.4L390.5,162.2ZM501.2,19.5L501,20.7L499.5,24L498.1,25.2L496.9,25L496.4,25.9L495.1,26.1L493.8,25.3L492.4,23.7L494.7,23.4L495,22.5L496,22.5L497.7,21.6L498.5,21.9L499.7,19.7L500.8,19.1ZM513.6,11.3L515.9,11.6L517.5,13.4L515.3,14.6L514.2,14.7L513.3,13.7L512.2,13.6ZM503.1,24.3L503.5,25.9L503.1,27.1L500.9,29.8L500.2,28L499.1,28L499.1,26.9L500.2,25.4L500.9,25.5L502.4,23.1ZM505.6,23.6L504.5,24.6L503.3,23.4L503,21L503.5,20.5L505.7,22ZM440.1,72.1L441.6,72.3L441.2,73.6L440.2,73.9L439.4,75.1L438,75.4L436.6,76.7L435.4,77.2L435.2,75.5L436,74.1L436.9,74L437.7,72.4ZM433.5,79.5L432.4,80.5L433.4,76.8L434.7,76.1L434.5,77.9ZM449.4,59.1L450.8,62.2L450.5,64.3L449.7,65.3L447.3,65.5L446.3,64.2L444.7,65.1L443.6,63.6L444.9,61.6L446.6,62.1L447.1,59.7L448.3,60.1L448.2,58.1ZM478.9,33.4L479.9,33.6L481.3,35.4L480.8,36L479.3,36.1L477.8,32.6ZM485.8,35.2L485,35.9L483.8,35.7L483.3,34.2L484.7,32.6L485.9,33ZM475.8,36.6L476.5,37.5L477.5,36.8L478.2,38.2L477.3,39.5L476.7,41.2L475.4,41.5L473.5,44.8L473.4,46L470,47L469,46.7L468.6,45.4L469.6,45.2L470.2,42.6L472.4,42.2L472.3,40.2L474,37.1L474.5,37.2L474.4,34.8L475.2,33.1ZM429.2,117L428.6,116.3L429.6,115.1L431.4,115.3ZM428.6,114.3L427.9,114.4L429,111.6L430.2,111.7L429.8,113.8ZM418.3,136.4L415,136.7L414.3,136.2L414.9,135.2L416.7,134.2L417.6,134.3ZM464.7,46.2L465.6,47.2L466.7,46.7L468.3,47.7L468.9,49.8L468,51.1L468.3,53.6L465.6,54.5L465.1,53.8L463,57.1L461.6,56.4L460.5,56.4L461.6,55.1L461.6,50.8L462.1,50.1L464,50.3L464,49.2L463,48.5L464.5,47.5ZM453.5,66.3L454.5,64.6L455.5,64L456.1,60.9L457.3,60.2L458.4,61.5L459,63.2L458.8,64.8L456.6,66.7L454.7,69.6L453.6,69.2L453.1,70.2L451.3,71.1L450.6,69.9L448.5,71.7L447.7,71.3L445.5,73.4L442.9,73.5L442.9,72.3L445.2,69.5L448.8,68.7L451,65.3L451.5,61.7L452,60.4L451.1,59.5L451.3,57.2L453,54.8L454,52.7L455.1,52.2L455.6,53.8L454.8,55.8L453.6,57.5L454.3,59.7L454.6,63Z","NL":"M343.9,402.2L340.4,401.3L339.8,399.9L341.2,398.4L342.7,394.8L340.2,393.1L338.9,391.2L336.9,391.5L334.5,389.5L334,387.1L331.7,388.1L330.8,386.3L329.2,387.4L327.7,386.2L326.2,386.9L326.3,388.1L324.2,387.4L321.8,386L319.5,386.3L316.9,385.1L315.5,383.2L316.8,382.4L320.7,383.3L323.4,386L325,385.9L322.2,383.1L324.3,383.1L322.1,378.9L324.1,375.6L325.8,374.6L329.6,370.2L330.9,367.8L333.1,361L334.5,358.6L335.8,359.4L337.9,358.7L341.6,356.5L344,353.5L348.1,351.8L350.3,351.5L359,351.7L360.5,354.1L363,355.2L362.4,360.6L361.3,362.7L359.7,367.4L356.6,367.1L355.8,369L356.3,370.3L358.8,371L359.5,372.3L358.5,375.6L355.3,377.7L356,379.7L355.2,380.9L350.4,382.1L348.3,380.8L345.6,382L345.5,382.8L347.8,388.3L347.7,389.8L345.9,393.2L346.4,394.8L343.9,396.5L343.2,397.6L344.9,399.3ZM324.2,387.4L323.4,388.9L319.9,390.3L316.3,388.3L314.9,388.9L313.9,387.8L313.8,386.1L316.8,386.1L320.1,387.5L321.7,386.9L322.8,387.8ZM339.3,352.1L337,353.2L338.3,352ZM341.9,350.9L340.4,350.6L344.9,350.3ZM336.1,356.3L334.8,357.5L334.5,355.7L336.4,354.2ZM321.9,380.3L323.1,382.2L321.6,382.4L318.9,380Z","MA":"M43.8,800L37.5,798.1L32.6,800L28.4,800L28.4,800L28.2,800L26.3,798.2L22.4,797.9L18.1,793.9L14.8,792.3L12,791.5L3.6,791.3L4.2,794.2L3.3,796.2L0.5,797.5L0,797.9L0,765.2L0,765.2L7.9,764.3L10.2,763.7L13.1,761.8L17.5,759.5L25.3,757.6L28.9,756.3L35.1,752L39.4,748.2L42.7,745.9L47.1,741.4L49,737.1L48.9,735.2L46.7,729.1L48,727L51.2,716.5L54.6,711.9L61.6,706.6L63.3,704.1L65.5,698.1L73.6,693.7L78.6,689.9L84,687.9L96.7,686.3L104,684.6L108.4,683.1L111.4,680.7L120.4,670.5L130.4,655.3L131.3,653.4L136.1,653.9L139.9,652.9L141.6,653.9L140.5,654.5L140,656.6L140.8,659.3L142.4,662.6L145.8,667.2L148.7,669.3L153.1,671.3L158.7,671.1L161.7,671.8L163.3,671.5L164.7,672.8L167.7,673.8L170.7,673.9L174.9,671.6L174.8,673.4L175.9,677.3L182.3,678.8L185.4,679.9L185.4,679.9L186.3,682.7L190.8,687.9L189.5,690.4L190.8,693.4L189.6,695.1L190.2,698.9L188.8,707.5L189.4,710.6L187.9,715.1L189.1,720.1L189.1,723.9L191.1,727.7L194.5,731.3L195,733L191.7,734.9L191.3,739.2L190.4,739.4L171.6,734.7L164.7,734.3L163.5,734.6L161.4,738.2L154.1,739.1L149.9,738.2L147.8,738.5L147,741.2L147.2,744.2L146,747.1L148.9,750.3L147.1,752.3L142.4,751.8L136.2,754.5L128.2,755.4L124.7,756.2L120.2,760.9L114.9,763.7L109.2,763.9L101.8,763.1L97.2,761.9L96.2,764.6L93.9,765.7L86.7,762.6L84.2,762.9L79.3,765.1L75.9,765L69.8,767.5L64.8,769.1L59,771.5L57.1,771.9L56.3,773.6L52.1,791.3L49.9,790.7L49.7,794.5L48.8,796.2L48.9,799.6L48.5,800L43.8,800Z","ME":"M513.5,543.5L513.9,545.1L516.8,546.9L518.9,549.3L522.2,551L524.5,551.3L530.4,554.5L530.6,555.7L528.5,557.3L526.3,557.9L527.3,559.8L527,561.4L523.2,563.1L522.4,560.6L521.1,560.3L517.9,566.1L516.4,569.4L517.7,571.3L517.6,575.1L515.3,573.8L514.3,571.7L510.8,568.3L506.9,566.1L507.1,564.8L505.2,565.1L504,562.8L505.3,560.5L504.1,558.6L503.6,555L506.1,553.7L506.6,549.7L508.9,547.4L511.5,548.2L511.5,547L510,544.4L510.4,543.5Z","MD":"M601.6,441.5L604,438.6L608.9,438.1L610,436.6L610.9,436.8L612.5,435.3L616.1,435.8L620,438.2L622.6,438L623.4,439.4L625.3,440.4L626,439.1L629.1,439.1L630.8,441.2L632.4,442.1L633.7,441L635.3,442.4L636.1,445.2L635.7,449.3L636.5,450.6L642.3,453.5L642.2,455.8L643.6,458.7L648.1,460.4L649.3,462.3L649.8,465.8L652.9,467.4L652.4,468.4L649.5,469.6L647.4,468.1L646.4,469.3L644.1,468.7L642.1,468.9L641.1,470.8L640.6,468.4L639.8,468.1L637.4,470.7L638.1,473.2L639.3,475.1L639,477.7L636.7,480.4L636.9,482L634.5,486.1L635.1,489L632.6,489.8L631.5,490.9L629.2,488.5L630.2,487.4L628.2,481.3L627.9,478.2L628.4,472L627.7,468.4L624.3,462.4L621.1,460.4L619.6,458.5L617.2,456.7L614.4,453L612.7,451.7L609.3,446L606.5,442.7L603.7,441.2Z","MC":"M349.9,537.9L349,538.1Z","MT":"M449.9,692.6L447.9,693.2L446.5,692.3L446.5,690.3L448.1,690.7Z","MK":"M548.7,565.2L551.2,564.6L553.4,563.3L555.6,563.4L558.1,562.1L559.7,562.8L562.2,565.3L567.3,568.1L569.3,572L570.3,573L569.8,575.2L569.8,580.4L567.6,581.2L567.4,583.8L564.2,585.3L560.4,585L556.1,586.4L554.2,589.6L551.4,591.4L548.8,591L547.7,591.8L542.5,592.7L541.1,591.5L539.2,591.9L537.7,589L536.4,587.9L535,585.2L534,580.5L534.9,579.4L534.5,576.9L535.2,573.7L537,573.9L537.7,572.9L537.9,569.6L541.7,567.3L542.9,567.2L545.1,568.4L546.3,566Z","LU":"M344.1,414.4L344.1,417.2L346.1,420.1L348,421L347.8,422.8L346.7,423.8L345.6,427.4L344.4,426.5L340.8,426.9L338.9,425.1L340.2,423.1L338.7,419.8L339.1,417.7L341,414.8L342.5,413.3Z","LT":"M517,316.8L516.4,316.7L517.4,314.4L518.1,310.2L518.2,312.7ZM538.9,332.3L537.6,329.8L537.6,327.1L538.4,323L535.9,320.7L535,319.1L529.6,319.7L527.4,319.2L523.7,317.8L521.7,316.4L520.1,316.8L519.6,315.3L519.7,313.2L517.1,306.5L516.5,301.6L519.1,299.1L522.4,296.3L526.8,294L532.2,294L535.2,293.2L537.1,294.4L538.6,293.4L545.2,293.2L548.7,294L552.9,292.8L554.4,290.9L556.5,290.2L558.8,293.7L564.5,294.2L569.5,297L573.1,300.1L576.7,301.1L576.8,303.5L576.4,307.5L579.8,307.9L578.6,311.3L575.3,311.7L574.4,314.5L571.3,316.7L570.5,320.7L571,323.6L569.7,328.4L571.6,328.8L572.5,331.3L570.6,332L568.9,329.3L566,331.3L564.8,333L562.4,333.7L562.1,336.5L560.5,336.7L557.4,338.8L555.8,337.9L550.8,339.4L547.9,339.2L547.5,336.6L546,334.4L541.7,332.1L539.4,331.4Z","LV":"M576.7,301.1L573.1,300.1L569.5,297L564.5,294.2L558.8,293.7L556.5,290.2L554.4,290.9L552.9,292.8L548.7,294L545.2,293.2L538.6,293.4L537.1,294.4L535.2,293.2L532.2,294L526.8,294L522.4,296.3L519.1,299.1L516.5,301.6L515.8,298L515.2,290.8L515.3,287.2L517.8,283.2L518.3,277.3L520.5,272.2L522.7,271.5L528.6,268.3L529.9,270.6L534.4,274L535.6,275.2L537.7,279.5L541.8,281.2L544.6,280.1L547.7,276.5L548.6,273.4L547.2,267.4L546.2,264.8L546.2,263.1L553.6,258.3L554.9,259.3L555.3,258.3L561,260.9L563.1,261.1L563.7,262L567,265L569.6,265.9L573.7,263.7L576.2,264.6L577.9,264.5L579.6,264.6L580.2,266L583.3,267.6L583.9,268.8L583.6,271.1L583.4,276.8L585,276.1L588.1,280.7L589.4,281.5L591.5,286.7L591.4,289L589,290.8L587,294.4L586.7,296.7L581,297.1L580,297.7L579,299.9Z","IT":"M347.8,495.7L349.2,496.8L351.8,496.4L354.8,495.4L358,496.7L360.9,495.2L362.8,492.5L362.4,490.6L366.5,487.3L367.4,488.2L367.4,491.2L369.6,494L371.9,494.8L371.3,496.3L373.4,499.7L374.7,498.9L374.6,495.5L377.9,491.2L378.3,487.6L380.5,487.6L381.6,491L383.1,491.3L387.1,490.3L388.4,492.7L389.8,492.5L388.6,488L389.3,485.8L390.8,485.5L391.8,486.6L393.8,487L393.5,484.8L394.4,481L397.5,481.5L398.4,482.6L400.6,483.1L401.9,482.6L403.4,480L404.9,479.3L408.6,479L411.8,479.4L417.1,477.6L416.8,480.5L419.8,485L430,487.7L434.3,488L437,488.7L436.8,489.8L434.1,491.6L432.8,493.7L436.1,495.3L434.2,497.9L434.4,499.2L435.8,499.4L435.3,501.9L437.3,503.3L439.3,506.1L437.3,506.6L438.1,505.8L436,503.1L433.8,504.3L430.4,503L428,505.6L420.7,508.8L420.7,507.2L417.7,509.1L416.9,513L417.8,513.6L419.2,516.9L420.9,518.3L420.1,520.6L419,521.5L417.5,520.8L417.1,522.9L417.7,528.5L418.9,532.5L422.9,537L425.9,538.4L431.2,543L434.2,544.5L436.7,548.7L438.3,552.8L439.9,559L441.1,562.2L443.6,565.7L448.8,570.6L453.4,574.3L457.8,576.5L461.2,576.8L469.2,576.2L472.1,576.9L472,579.5L468.6,582.3L468.4,584.3L470.1,585.8L478,589.4L486.1,592.4L488.7,593.9L491.7,596.4L498.9,599.6L500.1,601.2L504.7,604.7L506.7,607.5L507.2,609.7L505.4,615.2L503.5,614.7L501.4,613.2L497.9,606.8L492.2,606.4L488.9,604.9L487.7,603L485.5,602.9L484,604L480.4,610.3L478.5,615.7L478.5,617.8L479.7,619.8L483.1,620.9L485.7,622.6L487.5,624.5L487.8,629.1L488.7,631.7L487.6,633.3L485.4,633L482.5,634.1L480.4,635.8L479.6,637.5L480,641.7L479.6,643.3L475.7,646.5L472.4,652.5L467.3,652.6L466.1,650.8L466,648.2L466.9,646.5L468.7,645.6L469.8,642.2L469.4,639.7L470.8,637.8L474.2,636.8L474.2,633.3L472.7,631.8L471.2,625.5L468.6,620.4L466.1,613.5L464.5,612.3L460.1,612.1L455,608.9L455.5,606.3L454.3,602.9L452.2,600.8L446,602.1L447.7,599.6L445.5,598.1L442.5,597.8L441.7,597L439,592L437.1,590L434.6,590L430.1,588.9L427.8,589.7L424.4,586.5L421.2,585.3L415.2,578.6L413.4,576.1L409.6,573.3L407.3,569.3L405.4,567.8L402.5,566.6L400.3,567.1L400.8,564.4L397.7,560.3L395.8,559L394.6,556.4L391.9,555.7L392.3,552.4L391.3,547.9L389.6,545.1L388.9,538.6L388.2,536.7L386.3,535.2L382,533.4L376.2,528.9L374.9,528.7L371.3,526.9L369.1,526.5L366.1,527.7L362.2,531.4L359,535.3L357.9,536.1L354,537.2L350.6,537.6L350.6,535.7L353.7,531.8L353.3,530.2L349.5,530.5L346.6,528.9L343.4,526L342.9,522.6L344.8,519.5L345.8,518.9L345.5,516.7L342.2,514.6L341.1,510.7L344,510.6L347.4,508.9L348.7,506L347,503.9L345.5,500.5L344.5,499.6L344.7,497.6ZM420,538.7L420.3,537.1L418.8,538.1ZM390.1,557.7L390.3,560.5L389.2,559.5L386.3,559.7L386.3,558.4L389.6,558.4ZM410.8,675.1L409,674.6L409.2,673.4ZM465,647.3L463.5,650.4L459.9,655.7L457.9,662L458.2,664.3L460,666L459.1,666.7L460.9,668.8L461,670.4L458.7,672.7L458.3,676.6L454.8,676L453.1,676.3L448.8,674.6L446.7,671.3L443.2,668.8L439.5,668.9L431.2,664.1L428.3,661.6L424.5,659.8L421,659.8L418.4,657.8L417.1,655L418.9,650.6L421.8,648.1L424.3,651L426.5,650.1L428.2,648.1L431.1,648.3L436.2,651.8L437.8,652.1L441.8,651L445.4,651.4L448.7,650.9L452.2,648.8L453.9,648.4L458,648.7L460.5,647.2L461.4,647.5L463.8,646L465.8,646.4ZM377.3,594.9L378,596.2L379.4,601.3L379.1,603.4L376.8,606.6L377.5,610L375.6,624L374.6,627.6L373.4,628L370.1,626.3L368.4,626.6L367.1,625.7L366.3,629.4L364.1,631.8L360.6,631.3L359.8,630.5L357.5,625.7L357.6,620.4L358.4,618.9L359,615.4L360,615.8L360.2,613.8L358.2,612.1L358.4,609.8L359.4,608.1L359.7,605L358.8,603.8L358.2,601L356,597.9L356,595.6L356.9,592.9L358,594.1L361.9,594.5L365.6,592.9L368.4,590L370,589.5L371.9,587.4L372.6,588.5L375,589.6L377.3,592.5L376.2,593.9ZM358.2,628.4L357.2,630.2L356.6,627.3Z","IL":"M791,688.8L791.2,691.8L792.9,694.1L792.6,695.1L793.9,697.5L792.9,702L790,704.7L790.7,709.4L787.7,708.3L784.5,708.4L782.8,710.3L782.3,716.4L784,720.8L783.7,722.3L785.3,721.9L788.1,722.9L784.7,726.7L784.3,730.9L785.1,731.6L788.1,730.4L793.2,726.8L793.5,731.6L794.5,733.2L793.2,742.6L792.8,747.7L793.9,752.9L793.5,756.2L793.6,764.5L792.8,766.2L785.9,754.1L782.7,750L781.5,747.4L775,737.1L776.4,735.1L776.1,733.8L778.2,730L777.2,729.1L779.1,722.5L779.8,716.4L779.9,708.1L780.8,700.9L780.8,698.6L785.5,697.4L786.6,696.2L786.6,693.6L789.4,691.2Z","IE":"M175.7,302.1L174.8,300.9L172.8,299.8L173.9,299.4L175.8,300.3ZM211.6,289.9L209.6,290.5L207.9,293.1L206.2,294.8L203.9,295.2L202.6,294.7L202.1,295.6L203.3,297L202.6,297.6L199.6,297.9L198.2,299.4L199.9,302.6L199.8,304L202.1,306.1L204.6,307.4L207.4,305.8L207.3,304.6L209.5,303.1L210.5,304.1L211.3,307.9L212.4,308.9L211.8,310.8L214.5,311.6L216.6,311.6L216.9,313.2L214.7,313.1L214.5,320L214.7,321.4L213.3,326.5L213.2,330.7L212.5,333.8L210.7,335.7L208.4,340.3L206.2,342.5L204.5,343.2L205.6,345.5L202.6,345.8L200.2,344.6L198.8,345.2L198.4,343.3L197.5,344.7L191.3,344.2L189,345.9L186.9,345.9L185.1,347L182.7,347.3L181.5,345.3L180.6,345.9L180,347.9L176.8,348.7L175,348.4L173.8,349.1L167.9,348.9L166.2,347.7L162.8,347.6L161.7,347.1L163.9,345.3L166.1,344.9L165.8,344.3L159.3,343.8L160.2,343L164.8,341.1L166.8,340.8L160.7,340.8L158.1,339.3L158.1,337.9L161.6,336L164.2,335.7L164.5,334.6L159.6,333L160.5,331.8L163.4,331.3L165.3,332.9L167.2,333.2L166.7,329.9L170.6,328.3L177.4,329.1L180.7,329L178.9,326.9L176.1,328.4L173.6,327.9L172,326.6L169.3,327.2L167.6,326.8L173.3,324.5L175.3,322.8L174.9,321.6L177.6,319.4L181.3,319.4L182.3,318.8L180.3,317.2L176.6,316.3L175.7,314.2L173.3,313.4L174.1,312.2L171,310.8L171.9,309.7L171.6,308.1L176.2,308.6L174.5,307L175.1,305.7L179,305.5L179.5,304.1L177.7,303.3L175.8,303.2L177.9,299.2L176.9,299.2L177.2,297L175.8,297.2L176.8,295.4L179.3,296.1L180.6,295.9L184.9,297.4L186.1,299.6L188.1,298.7L192.7,301.1L192.4,298.9L193.5,298.1L197.6,297.3L199.4,295.2L195.8,294.7L193,292.3L194.7,291.2L198.3,289.8L198.9,287.3L200.9,285.4L204,285.4L206.6,286.4L206.8,285.2L208.2,285.8L208.2,288.2L206.3,290.7L208.6,289.9L208.9,287L210.2,285.6L211.9,285.8L211.6,284.5L212.8,285L215.1,288Z","IS":"M218.7,62.4L219.5,62.9L221.8,62.7L224.8,62L226.6,62.9L223.6,63.5L220.8,65.6L221,67.1L222.6,67.8L222.9,68.7L221.9,70.9L219.9,72.5L220.2,73.2L223.1,73.8L222.8,75.8L220.8,77.3L223.5,77L225,78.2L225.4,80.2L226.5,80.9L225.2,82.9L223.8,83.2L224.4,84.8L222.9,86.2L223.8,87.7L222.8,89.5L220.5,89.4L219.5,91.7L218.1,92.8L216.2,93.4L214.6,92.1L214.1,93.3L213.1,93.7L213,94.8L211.8,96.2L210,97L206.1,97.8L204.3,97L202.2,96.8L196.7,97.4L191.9,99.4L190.2,99.6L181.6,98L180,97.9L178.5,98.9L178.4,99.8L176,100.6L175.3,99.5L174.7,100.5L170.9,99.9L166.7,97L163.7,93.3L160.7,91.3L159.9,87.8L161.6,86.2L159.6,86.6L159.2,85.1L158.2,84.3L156.8,80.6L154.6,81L147.8,77.4L145.6,76.4L147,72.9L147.9,72L148.3,74.4L152.4,74.9L155.3,73.7L158,71.9L159.7,72.3L158.6,71.2L155.6,71.3L154.9,70.9L156.8,70.2L156.6,68.8L157.7,68L161.3,67.6L161,66.9L158.3,67.3L156.8,67.1L156.2,64.6L157.7,63.6L157,61.2L155.1,60.3L151.2,57.1L148.2,56.7L146.8,56L147,53.6L148.8,53.3L149.8,54.2L152.9,55L154.1,54.8L154.3,55.8L156.9,56L159.3,57.1L163.5,59.4L164.8,58.8L165.8,57.5L163.3,57.5L161.2,55.5L161.4,54.1L164.8,53.5L167,53.5L168,53L167.3,51.6L165.2,50.5L165.2,49.3L163.8,47.8L162.5,47.4L162.2,46.5L160.3,46.4L156.4,45.5L153.8,45.2L152.5,42.6L151.1,41.4L152.9,40.2L154.2,40.9L155.4,43.3L155.3,41.4L156,40.1L156.2,38.6L157.6,39.3L158.6,42L161.5,42.2L159.1,39.9L159,38.3L160,38.1L161.3,39.1L161,36.2L162,35.1L163.5,37.1L163.2,35.3L164.4,34.4L165.5,34.7L166.5,37.6L165.7,39.4L167.1,40.3L168.3,39.7L168.5,40.7L167.2,42.9L168.7,43L170.4,40.3L168.9,37.5L168.6,35.9L169.6,35.7L172,37L171.7,34.9L168.9,33.2L171.4,32.4L174.3,34.4L174.7,37.5L175.5,39.1L176,43.2L176.8,45.1L175.5,45.6L176,48L174.1,49.9L173.1,50.3L172.1,49.1L172.6,52.7L171,54.4L171.9,55.8L171,58.8L173.2,56.4L175.3,54.5L177.6,53.8L178.2,54.2L178.1,55.8L178.7,56.3L180.8,54.2L183.9,49L185.6,48.4L186.3,49.9L186.2,52.5L186.6,56.1L188,56.1L189.5,53.1L190.9,51.8L192.4,52.2L195.1,51.8L195.9,52.5L196.2,57L196.7,59L196.1,62L197.4,60.6L198.4,55.4L199.1,54.3L201.6,55.9L202.4,60.3L203.3,59.9L207.4,57.5L208.8,59.9L211.9,59.9L213,58.7L213.7,55.4L214.4,55L216.4,55L218.1,56.1L218.7,59.6L218.1,60.9Z","HU":"M544.5,446.8L546.1,446.6L547.6,449.3L549.9,450.1L550.8,451.3L553.2,451.5L555,454.5L552.8,457.6L547.9,459.5L546,462.8L544.6,464.2L544.8,466.3L543.4,468.2L542.6,471.5L541.2,473.5L541.2,475L539.5,478.6L539.7,480.2L537.6,482.3L536.9,484.7L537.2,486.1L534.5,489.6L531.8,489.5L529,492.2L527.6,491.7L524.1,493.1L523,492.6L514.6,493L512.9,495.1L510.6,496.6L508.9,496.1L506.6,497.8L503.4,498.5L502.2,500.4L500.5,501.4L494.2,501.7L492.1,501.4L489.3,499.2L486.6,498.6L484.3,496.3L480.1,493.1L477.5,490L474.3,488.6L472.5,486L471,481.8L468.5,481.7L470.6,479.6L473.2,478.9L473.6,476.6L472.6,474.7L473.1,473.7L472.8,471.3L475.1,470.3L475.7,468.6L475.2,467.2L472.5,466.4L474,464.6L476.6,465.7L480.7,465.1L480.1,462.6L481.5,459.3L483.7,459.5L487.9,462.8L489.6,463.5L494.6,463.4L502,462.4L502.6,458.3L504.1,457.2L508.6,456.5L511.1,455.6L513,453.3L516.6,454.8L521.9,451.2L523.5,446.6L528.2,445.8L530.8,446.3L535.6,444.9L537.1,445.9L540,448.6Z","GR":"M655.5,659.9L654.3,659.1L655.3,658.2ZM541.1,640.1L541.5,642.3L544.2,644.5L543.8,645.9L541.4,645.1L540.2,645.5L539,643.2L537.5,644.3L538.5,640.9L539.8,641.2L540.2,638.4ZM546.2,650.7L546.7,652.1L545.3,653.5L542,650.2L543,648.7L544.2,650ZM541.9,635.7L540,636.4L540.8,631.8L542.1,632.1ZM543.5,640.9L542.7,641.2L541.2,638.2L542.4,638.7ZM531.6,620.8L532,621.8L528.7,620.5L527.4,618.2L524.8,615.7L525.7,614.3L527.5,613.7L529.1,615L527.8,616.6L529.8,620.2ZM582.2,624.7L583.2,626.7L589.7,629L593,628.9L595.1,631.8L594.8,632.6L596.7,637.1L598.1,638L601.2,637.8L601.7,640.2L600.7,641.3L598.4,640.7L596,639.1L595.4,637.5L592.7,634.3L588.5,634.7L586.8,634.1L586.1,632.1L580,628L576.6,627.1L574.2,627.4L578.1,624.4L580.5,623.5ZM587.3,621.1L585.6,621.7L584.3,619.7ZM601.3,625.1L597.9,624L598,622.2ZM598.3,590.6L596.6,591.5L594.5,590.5L595.7,587.5L597.1,587.5L598.3,588.9ZM586.4,644.1L584.4,644.2L585.3,643ZM582.3,677.9L580.6,678.4L579.8,675.7L580.4,674.4L582.9,676.8ZM648.2,682.2L647.8,683.4L646.2,680L647.9,675.4L647.4,679.2L649,681.8ZM641.5,654.5L640,655L639.2,652.4L641.7,653.6ZM641.1,659.1L642.5,656.6L645.4,654.9L646.8,655.3L644,657.6ZM619,658L617.7,658.9L615.9,656.5L618.1,653.7L619.2,654.4ZM614.6,656.7L613.6,658.3L612.1,657.7L612.6,656.3L614.4,655.4ZM619.5,669L617.9,669.9L618.1,667.6ZM617.2,663.9L615.1,662.6L615.6,661.9L617.5,663.1ZM636.1,638.9L639.4,639.1L639.9,640.2L636.9,642L634.9,641.2L632.7,641.2L633.4,640ZM624.9,646.2L625.5,644.1L629.4,642.7L627.5,645.1ZM624.3,660.6L623.8,660L626,657.5ZM634,663L632.3,664.7L631.1,663.3L632.5,662.2ZM599.4,649.1L598.5,650.2L598.6,647.3L599.9,647.6ZM601.1,653.3L600.3,654L600,652L600.8,650.8L601.7,652ZM604,664.1L604.2,665.6L601.1,666.6L601.3,664.8L602.4,665.3ZM608.6,644.2L608.3,645.6L604.1,642.2L603.7,641.1L605,640.3L606.2,641.7L607.7,641.6ZM613,646.7L611.6,648L608.9,645.8ZM624,633L622.7,634.4L620.6,632.6L622.1,630.7L619.6,628.1L619.3,626.9L621.7,626L624.1,626.8L624.7,631.3ZM625.6,611.3L625.5,612.4L627.8,614L629,616.5L626.3,618L622.8,617.6L621.9,616.7L624,614.1L622.6,614.4L621.3,616.5L618.7,616.1L617.6,615.1L618.4,613.2L620.1,613L621.9,611L624.5,610.4ZM612,592.2L610.4,592.9L608.4,591.7L610.1,590.8ZM609.6,601.2L608.8,604.6L604.4,604.5L604,601.7L606.5,601.2L607.4,602L609.6,600.2ZM615.7,649.8L614.2,650.1L614.6,648.2L616.4,648.7ZM603,657.3L601.5,657.4L602.9,656ZM657.2,671.7L655.1,671.5L655.4,669.3L654.5,667.5L657,663.6L661.6,661.1L660.9,665.5L660,667.2L660.5,668.4L658.7,669.1ZM596.2,688.8L599,688.4L600.9,687L601.6,688L600.2,689L602.6,689.2L603.7,691.1L605.8,690.7L610,689L614.5,688.7L616.2,689.6L622.1,689.5L626,688.1L626.7,692L628.2,692L630.9,689.9L633.1,689.6L634.7,687.5L634.8,692.6L633.6,693.3L628.3,694L618.7,696.7L612.4,698.1L611.5,697.9L610.6,695.4L606.6,694.6L597.3,694.1L593.5,694.9L592.1,693.9L591.6,691.6L592.3,688.7L593.4,689.5L594.1,686.7ZM617.5,566.3L621.5,567.9L622.7,571.5L619,575.3L619.9,580.7L617.2,585.1L616.3,585.7L613.3,583.9L604.3,583.6L602.1,582.7L597.9,586L596.3,586L593.2,584.9L591.9,585.8L590.1,588.5L588,589.9L583.3,590.1L583.2,591.5L585.5,593.7L585.6,596.2L588,596L590.8,597.2L593.1,600.4L590.2,598.2L585.1,597.2L583.7,598.9L587.8,601.7L588.4,603.4L587.8,604.6L586,603.7L583.1,600.2L579.5,599.9L579,600.8L580.5,603.4L583.8,605.3L583.2,606L579.6,605.2L578.4,603.4L577.9,601L571.5,598.3L570.6,596.6L571.5,594.6L569.9,595L567.4,596.9L567.8,599.3L567.3,604.2L567.8,605.7L571.8,609.8L573.4,612.9L576.4,615.2L579.6,618.7L580.4,620.8L578.9,622.3L577.4,621.9L577.7,619.5L575.1,618.4L573,620.1L575.3,624.2L576.8,623.9L573.2,626.9L570.1,627.5L572.9,628.9L576.7,629.6L578.6,630.7L580.4,630.7L582.4,633L585.5,633.3L587.5,635.7L591.9,636.7L593.1,639.1L594.5,647.2L593.3,648L591.7,646.2L586.7,642.4L580.9,644.1L578.7,645.9L580.6,647.3L581.7,650.5L584,650.7L586.5,653.4L581.7,656L580.5,654.1L575.3,652L574.7,652.9L575.5,655.6L577.1,657.4L579.8,662.4L581.5,666.8L581.3,669.3L583.5,672.8L580.6,671.6L578,668.9L576.9,667.1L574.3,667.5L572.9,671.8L573.1,674.1L571.2,673L570.9,669.4L568.3,666.2L567.2,665.9L565.7,663.7L563.9,664.6L563.4,669.5L560.8,667.4L558,663.5L557.8,661.2L559.3,659L558.9,657.5L557,654.8L553.1,652.7L552.4,650.8L549.9,649.5L549.9,648.2L552.2,645.9L553.4,642.6L557.3,642.6L559.5,639.4L561.5,639.4L566.1,641.4L571,642.3L574.9,644.4L576.8,644.6L576.2,642.9L579.6,642.1L579.8,640.1L576.5,640L571,637.9L568.3,636.3L567.9,637.4L565.6,638.3L561.5,637.6L559.2,638.7L554.2,640.1L551.8,637.1L551.6,639.4L549.8,640L548.7,639.4L546.5,634.4L544.5,632.3L543,631.8L542.8,629.5L544.5,629.1L547.3,629.9L548.4,629.1L547.8,627.1L544.8,627.3L542.7,628L539.4,625.6L537.7,623.7L535.1,622.6L533.1,618.5L530.1,615.6L533.2,616.5L534.5,613.6L535.6,613.4L534.3,610.1L536.3,608.3L539.2,607L539.8,603.6L540.9,600.6L542.9,599.5L543.8,596.9L542.5,594.1L542.5,592.7L547.7,591.8L548.8,591L551.4,591.4L554.2,589.6L556.1,586.4L560.4,585L564.2,585.3L567.4,583.8L567.6,581.2L569.8,580.4L573.3,580.3L574.4,578.9L580.1,578.2L583.4,576.4L585.5,575.9L585.8,574.7L590.5,574.1L592.3,573.3L593.2,574.9L596.4,576.6L597.4,575.7L601.7,576.6L603.6,577.7L607.3,576L611,574.9L613,574.9L615.8,573L615.6,570.4L614,567.7L615.7,566Z","DE":"M382.9,467.7L378.7,464.6L374.8,464.6L371.5,462.3L370.1,462.2L368.7,463.6L370.6,464.9L368.7,465.5L365.9,464.9L364.5,465.4L359.4,465.1L358.4,464.6L357.4,462.9L358.6,458.6L358.7,455.5L360.6,451.5L362.9,444.8L367.1,440.4L367.1,438.7L365.5,437.8L360.7,436.4L358.8,434.5L355.6,435L353.4,434.6L351.9,432.8L349.9,433.5L347,427.8L345.6,427.4L346.7,423.8L347.8,422.8L348,421L346.1,420.1L344.1,417.2L344.1,414.4L345.1,412.3L347.5,410.9L347.5,408.3L345.6,406.3L346.5,405.4L343.9,402.2L344.9,399.3L343.2,397.6L343.9,396.5L346.4,394.8L345.9,393.2L347.7,389.8L347.8,388.3L345.5,382.8L345.6,382L348.3,380.8L350.4,382.1L355.2,380.9L356,379.7L355.3,377.7L358.5,375.6L359.5,372.3L358.8,371L356.3,370.3L355.8,369L356.6,367.1L359.7,367.4L361.3,362.7L362.4,360.6L363,355.2L361.6,353.3L362.5,349.9L364.7,347.7L368.7,347.7L372.9,348.2L374.5,351.2L373.7,352.6L375.3,353.1L376.5,350.1L378.2,352L378.7,351.3L378.5,349L378.9,347L380.1,345.2L383.2,346.2L386.7,346L388,347L390.7,351.2L391.2,351.3L387.9,346.1L384.2,344.5L383.5,343L383.9,338.1L382.5,337L381,337.2L381.2,335.2L384.7,334.1L384.9,332.8L382.2,327.7L382.2,325.6L384.8,325.9L389.4,327.9L392.6,327.2L393.9,327.8L395.5,328.8L396.8,330.9L396.8,332.7L394.9,334.7L398,334.5L398.7,336.1L400.3,335.6L404.4,338.2L407.6,337.1L408.1,339L407.4,340.9L405.1,342.8L406.2,344.4L408.3,344.2L411.6,345.6L415.1,342.5L416.2,341.9L419.8,341.6L425.1,335.9L430.2,337.1L431.5,339.6L434.8,342.3L437.9,342.1L439,344.7L439.5,347.9L441.3,349.5L443.9,350.3L444.4,353.6L445.8,358.8L445.3,362.3L442.6,365.6L442.5,366.6L444,368.5L447,371.1L448.2,373.3L447.5,376.6L449.3,379.5L449.9,381.9L449,385.3L448.1,386.7L449.8,390.6L449.7,392.6L451.9,393.8L453.2,397.8L452.6,400.8L450.8,405.4L449.8,406.2L448.5,405.5L448.6,404.3L447.1,402.5L444.9,402L444.1,402.7L445.5,404.6L443.4,405.4L439.8,407.3L435.3,408.6L434.6,410L431.7,410.8L431,412.1L429,412.4L428.1,414L425.9,413.5L422.1,415L419.8,418.2L418.1,415.6L417.6,416.5L418.9,419.8L422,422.6L422.6,423.7L421,426.7L422.4,428.6L423.9,432.1L426.2,434.7L427.4,434.7L430.2,438L432.7,439.9L434,441.9L435.3,441.9L438.7,445.6L438.3,449L436.9,450.3L434.5,449.1L433.5,452.7L432.3,453.9L429.3,455L425.8,457.1L425.1,458.7L427.5,462.3L426.7,465.6L428.8,466.9L428.2,470.2L425.2,468.6L425.1,467.1L424,466.5L421.4,467.1L417.9,465.5L417.5,467.3L411.4,467.9L407.1,469.6L405.9,470.7L401.7,471.1L400.4,468.7L397.7,468L394.7,468L394.2,470.4L393,472.3L391.2,472.9L391.6,471.3L389.9,470.6L389.5,469.1L385.9,466.9L384.6,467.8ZM437.8,337.7L437.7,339.7L436.5,338.6L435.2,338.6L433.9,340.3L431.9,338.8L431.6,337.4L431.8,334.6L432.6,332.8L434.6,331.6L435.3,333.2L437.3,334.8L436.3,336.2ZM443.4,346L443.4,347.6L440.2,347.4L440.1,345.1L439,343.9L439.1,342.6ZM410.7,336.5L408.9,336.5L407.6,335.4L408.5,334.2L410.2,334.9ZM378,327.5L378.1,325.1L379.5,322.4L379,325.4L381.7,325.8L381.4,326.2L378.5,326.3ZM381,329.1L379.5,329.4L380.2,328.1Z","GE":"M856.8,509.6L855.2,508.5L853.1,509.2L852,507.8L845.1,504.9L842.2,506.2L841.7,508.9L838,509.4L834.1,510.8L833.1,512.5L828.4,512.6L829.7,508.2L829.8,505.8L828.8,503L826.4,500.3L820.8,491.9L819.4,490.8L815,490.7L813.4,489.1L809.7,487.8L805.2,488.3L796.2,485.5L796.8,482.6L797.5,482L802.7,481.2L804.2,480.2L810.9,480.9L814.7,480.3L818.4,481.2L824.6,479.3L827.3,477.5L829.1,476.8L831.5,477.3L833.9,476L837.4,476.2L839.4,477.5L843.3,477.8L846.4,477.5L850,478.1L850.3,480.7L853.5,480.4L857.3,475.8L859.3,474L861.2,473.5L863.6,474.9L863.9,471.8L869,471.8L871.6,473.1L874.4,471.7L876.9,471.9L877.8,477.2L883.1,478.4L886.7,477.6L890.3,478.1L889.6,481.2L888.5,482.2L889.2,484.3L891.5,485.7L896.8,486.7L898,487.4L898.3,489.9L896.8,492.5L892.1,492L890.5,493.4L887,493.8L885.1,492.3L878.6,492.9L876.1,497.3L873.9,499L874.6,499.7L869.9,502.2L866.5,503.2L861.3,507.2Z","FR":"M377.2,558L376.6,560.8L377.5,562.9L377.5,570.4L375.1,574.7L374.8,578.5L372.4,583.5L371.4,584.9L367.3,582.1L366.2,580.7L367.4,578.6L365.1,577.2L365.6,574.2L363.9,573.9L365.2,570.9L363.5,568.4L365.1,567.2L363.7,565.7L366,562.2L367.5,561.2L370.8,560.4L372.2,559.1L374.3,560L375.1,558.6L375.2,555.2L375.7,553.9L377.1,554.6ZM358.4,464.6L356.7,465.3L355.6,467L352.7,467.1L350.9,465.9L348.8,467.5L349.9,469L344.5,474.6L342.2,475.5L341.2,479.1L337.7,481.5L336,484.9L336.7,485.9L336.2,487.8L334.4,488.8L334.3,490L335.8,490.3L338.5,488.5L337.9,487.2L340.8,485.3L345.2,486L345.7,488.8L344.9,490.9L347,493.9L347.8,495.7L344.7,497.6L344.5,499.6L345.5,500.5L347,503.9L348.7,506L347.4,508.9L344,510.6L341.1,510.7L342.2,514.6L345.5,516.7L345.8,518.9L344.8,519.5L342.9,522.6L343.4,526L346.6,528.9L349.5,530.5L353.3,530.2L353.7,531.8L350.6,535.7L350.6,537.6L349.9,537.9L349,538.1L346.1,539.3L341.4,543.1L339.2,544.1L338.2,546.2L335.7,547.7L333,548L330.3,549L329.2,548.3L326,548L324.3,546.3L320.7,544.9L319.7,542.6L316.3,541.8L316.3,540.2L312.4,541L310.2,540.6L304,537.6L302.7,535.6L300.7,535.9L298.7,537.6L290.7,541.7L287.1,546.6L286.8,552.8L288.1,556.1L284.8,554.9L280.4,555.7L280,556.7L273.9,554.1L271.3,555L270.1,553.4L267.2,551.4L267.5,549.5L264.8,548.3L263.6,549.1L262.7,547.1L254.2,542.5L252.8,545.3L247.5,544.3L246.9,543.6L243.4,543.6L240.3,540.3L236.2,540.1L234.3,536.9L231.9,536.3L227.5,533.2L224.9,532.4L226.5,529.4L222.1,526.8L221.8,525.1L224.1,525.1L226.6,523.1L230.2,514.9L233.6,505L234.9,503.3L236.3,503L235.5,501.4L234,503L236.5,493.8L239.3,487.1L242.1,490.6L242.7,492.1L242.9,496.5L243.5,496.6L243.4,490.8L242,487.5L238.8,484L238.5,482.3L240.8,483.3L240.5,479.6L241.4,472.2L238.4,470.8L233.9,466.6L232.8,463L231.5,460.3L231.6,458.1L233,456.1L231.2,453.3L232.7,451.6L235.1,452.2L237.2,453.5L234.6,451.1L229.7,450.6L227.9,449.6L227.9,448.2L229.5,446.8L228.2,445.4L225.4,445L226.2,443.4L223.3,442.8L221.3,440.5L217.8,439.3L217.2,438.3L212.6,435.5L210.6,434.8L207.5,434.5L206.7,431.4L203.9,429.3L204.7,428.5L208,428.5L208.8,427.9L206.8,426.2L206.3,424.9L210.5,425.7L210,424.7L207.4,423.5L204.9,423.1L204.8,421.3L205.7,419.8L208.4,418.9L214.6,418.7L218.9,419.7L222.3,418.5L225.4,418.7L227.9,420.3L230.7,426L234.2,424.6L238.7,425.7L239.4,427.1L241.1,425.2L241.8,426.6L247.4,427.4L246.3,426.3L245.7,424.1L247.1,416.5L246.2,414.1L245.1,408.4L245.7,406.7L248.8,407.7L251.7,407.6L252.9,408.4L252.5,411.9L253.2,414.2L255.4,414.5L257.7,415.7L260.6,416.4L264.8,418.3L268.8,417.1L272.4,416.8L269.1,415L269.1,414L270.5,411.5L276.3,409.5L280.2,409.2L284.4,408.3L286.6,406.9L289.4,404.2L289.1,403.3L290.8,394.9L292.4,392.3L295.6,390.8L302.2,390.4L303.2,390L303.7,392.8L303.3,393.6L304.1,395.7L305.8,397.9L309.3,397.1L310.5,399.5L310.6,402.1L314.6,404.1L314.8,406.7L315.8,406.5L319.3,407.4L320.7,409.1L320,411L320.5,412L319.6,414L322.3,415.1L326,414.5L326.8,412.8L328.8,412.3L327.5,415.5L328.1,418.9L329.7,419.3L332.9,421.7L335.3,425.2L338.9,425.1L340.8,426.9L344.4,426.5L345.6,427.4L347,427.8L349.9,433.5L351.9,432.8L353.4,434.6L355.6,435L358.8,434.5L360.7,436.4L365.5,437.8L367.1,438.7L367.1,440.4L362.9,444.8L360.6,451.5L358.7,455.5L358.6,458.6L357.4,462.9ZM239.4,479.8L238.6,481.4L237.2,478.1L237.3,476.5Z","FI":"M521.2,113.1L519.8,109.7L518.2,106.9L516.9,106.2L515.8,102.8L515.7,100.8L516.7,98.8L516.5,96.4L516.9,94.3L516.3,93.1L513.8,89.8L513,87.6L513.1,86L513.8,84.8L513.2,83L511.1,82.8L511.2,79.6L510.7,78.1L510.2,74.7L510.9,73.1L509.5,72.1L508.1,70.1L507.1,70.1L506.2,67.9L503.6,65.7L497.7,63.9L493.2,60.6L491.3,58.8L489.3,57.5L489,56.1L487,55.2L487.3,54.6L488.7,54.4L490,54.8L490.3,54L489.6,52.1L490.9,50.3L493.3,50.1L499,57.4L500.1,59.8L504.8,60.1L505.4,60.6L506.7,60.3L509.2,58.8L509.9,56.9L510.9,56.9L513.5,58.2L516.3,58.9L518.2,59.7L519,58.7L519.2,56.2L520.1,54.2L521.5,53.5L522.4,51.4L521.5,46.8L521.7,44.2L521.7,38.6L523.2,35.9L524.1,33.1L525.4,32.5L528,32.6L528.5,32.2L530.5,29.4L532.4,28.6L533.8,30.1L536.8,32.4L539.8,33.5L542.3,34.1L544.5,37.5L544.2,39.1L542.6,43.7L542.7,44.8L544.1,46.4L540.9,49.4L541.3,49.9L543,49.7L543.8,51.4L542.9,56.1L543.1,57.1L545.9,62.3L551.1,63.6L553,65.8L556,68.6L557.4,69.5L557.8,72.2L556.2,76.9L554.3,84.3L554.9,86.6L559.1,91.8L561.8,96.2L564.5,99.3L567.3,104.6L567.9,106.5L565.2,108.2L566.3,109.1L566,111L566.6,113.6L566.4,115.9L567.9,115.9L568.4,117.7L567.2,119.3L567.4,120.7L568.7,122.8L569.6,123.4L572.1,123.6L573,125.7L572.4,127.6L574.3,130.9L576.9,131.9L578.3,133.2L579.1,136.6L577.7,141.2L576.3,142.7L577,143.6L580.9,146.4L586.6,149L588.7,150.3L590.7,152.6L592.8,154.3L593.3,155.5L592.8,161.9L591,167.2L588.7,171.7L587.2,175.2L583.7,184.3L582.4,186.6L580.9,190L577.3,195.3L576.8,196.6L574.9,199L570.8,206.9L567.9,208.9L565.6,207.9L564.1,208.5L563.2,209.7L561.1,210.4L559.5,211.5L559.1,210.4L559.5,207.9L559.1,207.4L558.5,210.6L558,211.5L556.4,212.2L553.9,211.3L555,213.1L552.7,215.5L551.5,214.4L549.9,216.1L548.2,216.6L547.3,217.8L542.3,220.1L541.1,222.1L540,221.9L534.4,224.2L531.8,224.1L529.5,227.2L527.5,227.8L529.3,224.7L529.2,223.8L527.1,222.6L525.6,220.5L525.2,223.2L523.9,224.3L522.2,224.5L521.8,221.2L522.7,221.1L522.1,219.7L522.5,217.7L519.4,217.7L516.1,216.1L515.3,216.1L514.6,214.5L513,215.9L511.2,214.8L509.7,207.8L509.7,206.1L510.4,203.8L510.4,201.7L509.7,196.6L510.6,195.7L507.9,189.8L506.6,188.5L507,183.9L506.5,181.7L504.9,180.5L503.9,176.5L504.4,173.3L506.3,170L506.3,168.4L507.8,168.1L506.5,165.1L508.6,164.2L509.5,164.6L511.4,163.7L512.9,162.3L512,160L512.9,159.8L514.1,157L513.9,155.7L515.7,154.7L517.6,151.9L519.3,150.2L521,147.3L521.9,147.1L522.1,145.2L523.9,142.3L524.4,140L526.1,137.3L527.5,131.5L530.4,129.5L533.2,129.5L532.4,127.8L533.4,126.6L532.8,124.9L532,124.2L531.6,117.7L530.6,116.6L527,115L525.7,115L524.7,113.5L524.7,111.5L523.2,113.2ZM517,219.2L515.3,218.5L515.2,216.8ZM503.6,164.7L505.4,164.4L504.1,166.4L502.4,164.1ZM518.6,218.4L520.4,218.4L521.1,219.3L520.2,220.1L520.9,222L519.9,222.2L517.9,220.1ZM511.5,216.1L511.4,217L510.1,217.2L509.1,214.9ZM515.9,223.1L514.7,223.7L514.7,222.6L516.1,221.9ZM514,223.9L512.7,223.7L514,222.8ZM529.3,127.6L528.1,128.4L527.1,128.1L526.9,126.9L528.4,125.9L530,126.2Z","EE":"M577.9,264.5L576.2,264.6L573.7,263.7L569.6,265.9L567,265L563.7,262L563.1,261.1L561,260.9L555.3,258.3L554.9,259.3L553.6,258.3L546.2,263.1L546.9,258.5L546.8,253.6L544.9,253.4L544.1,255.3L543,255.9L539.2,254.6L538.1,252L536.6,250.8L535.9,248.2L537.2,246.6L535.8,246.9L534.4,244.4L535,242.8L534.3,239.1L536.9,237.2L539.7,236.5L539.2,235L540.4,234.8L542.1,232.6L544.1,232.7L546.7,231L552.2,230.1L552.8,229.3L552.4,227.8L555.2,227.4L561.8,227.8L563.4,227.5L567.1,228.9L570.6,228.2L576.1,227.9L577,226.3L578.7,228.1L576.7,230.4L576.2,234.9L574.1,239.5L574.2,241.6L576.3,247L576.5,250.2L580.8,257.8L578.8,259L577.9,261.8ZM527.1,251.1L530.6,251L534.2,252.9L534.6,253.5L532.7,254L529.2,258.4L525.6,259.1L524.7,260.4L524,264.2L522.5,265L522.2,263.8L523.9,260.5L520.6,258.8L521.3,256.4L519.9,254.4L522.1,254.5L523.9,253.7L524.3,252.3ZM529.6,246.9L528.9,247.9L528.1,247.2L527.3,249.4L526.2,249.9L524.5,246.8L522,246.4L520.8,245.7L524.7,244.6L525.7,242.4L526.8,242.4L527.2,243.5L529.1,243.7L530.5,246.6ZM534.5,251.6L533.7,251.9L531.6,250.8L532.4,249.4L534.1,249.7Z","DK":"M425.6,310.6L425.5,312.6L424.8,313.5L422.8,314.4L421.6,316.7L423.4,318.3L423.7,320.2L422.6,321.1L420.1,322L419.4,329.1L417.3,329.9L416.1,327.1L415.3,321.9L411.3,321.4L410.1,319L410.4,316.3L409.8,313.7L408.6,312.8L408.3,311.3L412.1,310.9L413.7,308.5L413.8,307.3L415.5,307.1L416.2,308L416,311.5L417.4,312.1L418.8,308.3L418.1,307L421.9,304.2L423.1,304.1L425.8,305.3L425.1,308.1ZM393.9,327.8L392.6,327.2L389.4,327.9L384.8,325.9L382.2,325.6L382,322.8L381.5,321.1L382.6,320.7L382.4,315.6L377.4,311.8L378.7,304.5L378.1,301.4L379.3,292.5L380.6,292.4L383.4,293.7L384.5,295.1L385.4,292.6L387.1,290.6L389.1,289.6L390.4,291.5L391.4,285.6L389.9,284.9L388.6,285.3L385.9,290.8L384.1,290.9L382.6,291.7L380.7,289.8L381,287.9L382.7,285.5L384.9,283.2L386.9,283.4L388.4,282.7L392,283.1L394.8,281.6L397.8,277L399.4,275.2L402.5,274.6L405.4,272.5L406.2,272.5L404.8,274.2L404.4,275.8L405.2,278L404.9,281.9L402.2,286.5L401.7,293.7L403.8,295.8L407.6,295.9L408.4,297.5L407.5,300.3L406.4,301.2L404,301.9L402.9,300.4L401.7,301.6L399.9,308.2L398.1,307.9L396.9,308.4L398,310.1L396.6,311L393.1,314.9L393.6,319.3L391,323.6L393.1,324L394,325.1ZM404.6,313.3L406.3,318.9L405.7,322.5L403.9,324L401.9,324L397,321.5L395.8,317.7L396,314.7L400.7,313.1L403.1,314.2ZM411.8,327.4L413.8,328.7L416,329.2L416.2,331.6L412.7,332.5L408.2,329.6L408.5,326.4L410.8,326.2ZM404.8,329.8L403.7,327.9L406.4,324.1L407.3,322.1L407.1,324ZM425,326.4L422.9,326.4L420.9,327.7L420.8,326.1L422.4,324.9ZM426.5,314.3L425.3,315L424.9,313.9L425.8,312.7ZM402.1,327.9L400.6,327.6L399.8,325.8ZM397.5,326.9L394.7,326.3L394.5,323.4L396.9,324.9ZM404.4,310L403.5,309.9L403.9,305.9L405,308.2ZM410.4,282L408.5,281.7L409.2,280.9L411.7,280.7ZM453,325.4L450.8,325.2L448.5,323.9L449.4,320.1L453.5,323Z","CZ":"M501.3,429.3L498.3,429.9L495.6,433L493.2,434.7L492.4,438.4L490.7,439.6L488.5,442.1L485.1,443.4L481.3,442.9L479.8,444.5L478.5,448.1L477.6,446.1L472.4,444.4L471,445.7L467.1,445.5L464.1,443.5L462.5,443.6L457.5,441.5L455.7,442.1L454.5,441.1L453.3,441.4L452.7,445.4L451.4,445.4L450,447.4L449.8,448.8L447.2,448.3L445.7,449.3L441.6,448.8L440.9,447L438.7,445.6L435.3,441.9L434,441.9L432.7,439.9L430.2,438L427.4,434.7L426.2,434.7L423.9,432.1L422.4,428.6L421,426.7L422.6,423.7L422,422.6L418.9,419.8L417.6,416.5L418.1,415.6L419.8,418.2L422.1,415L425.9,413.5L428.1,414L429,412.4L431,412.1L431.7,410.8L434.6,410L435.3,408.6L439.8,407.3L443.4,405.4L445.5,404.6L444.1,402.7L444.9,402L447.1,402.5L448.6,404.3L448.5,405.5L449.8,406.2L450.8,405.4L452.9,404.8L453,402.3L456.2,403.4L457.5,406.2L462,407.4L464.7,408.7L465.5,409.8L468.8,408.9L470.5,410.4L469.8,411.8L468,413.4L469.6,414.4L473,419L474,419.4L477.7,416.6L476.2,413L479.6,413.8L482.9,416.1L486.7,415L486.6,417L485.2,417.8L488.9,421.2L490.7,419.9L494.2,422L497.5,422.5L498,424.8L500.8,427.4Z","CY":"M755,666.6L756.1,667.8L750.7,669.5L748.6,673.3L745.6,675.9L742.9,677L740.7,679.9L739.2,678.6L736.6,679.5L732.5,678.9L729.6,675.3L728.8,672.9L730.3,673.2L732.5,670.6L734.8,669.7L737.3,668.9L737.4,664.7L740.3,664.6L745.6,663.7L747.8,662.8L754.2,658.7L755.8,656.8L760.8,653.2L759.7,654.8L753.1,662.6L753,664.4Z","HR":"M435.3,508L435.8,508.7L439.4,509.7L440.9,508.1L442.2,508.7L446,508.6L448.2,505.5L450.9,508.1L452.5,508.9L453.9,508.2L456,509.1L459.1,508.8L458.4,506L459.2,505.3L458.2,503.7L462.8,501.6L463.4,500.3L463.2,497.5L462.3,496.4L462.8,494.6L467.6,492.5L468.4,491.2L470.9,490.8L470.6,489L471.7,488L474.3,488.6L477.5,490L480.1,493.1L484.3,496.3L486.6,498.6L489.3,499.2L492.1,501.4L494.2,501.7L500.5,501.4L502.2,500.4L503.4,498.5L506.6,497.8L505.8,499.7L507.5,503.1L507.1,504.2L509.1,505.5L508.6,508L509.8,509.1L513.1,510.2L514,511.9L510.6,511.7L509.7,512.9L510.4,516L509.2,518.1L506.9,518L505.5,515.3L504.4,514.4L502,514.4L499.2,513.6L495.2,513.7L492.8,515.1L491,513.6L489.1,514.4L486.1,513.7L483.4,513.7L480.5,511.8L478.9,513.4L475.3,513.2L472.2,517.2L470.3,516.1L468.5,513.9L466.6,513.4L465.3,514.2L464.8,522.1L466.8,523.7L470.3,527.6L471.5,532.5L472.8,534.2L476.9,538.1L478.7,540.6L484.1,545.4L486.8,546.7L487.2,549.4L488.8,551.3L492,554.2L491.6,556.2L487.8,553L485,551.2L481.7,547.9L477.4,546.7L474.4,545.3L470.8,546.1L468.7,545.9L468.1,543.3L461.8,538.6L457.4,533.6L456.5,532L458.7,531.4L461.3,531.6L458.5,529.6L454.5,525.4L453.3,523.4L453.3,518.4L452.6,516.3L448.4,512.1L445.2,511.4L444.2,514.8L440.6,521L439.1,521L436,515.8L434.5,508.6ZM478.4,555.6L481,556.1L484.6,556L486,556.9L483,556.7L479.6,557.2ZM485.9,552.8L478.7,553.2L474.4,551.6L478.3,551.5L478.9,552.2ZM480.1,550.3L475.9,550.2L475.3,548.2L480.7,548.7L481.5,549.4ZM452,518.3L450.4,518.7L449.4,517.4L447,516L448.8,513.5ZM452.4,522.5L452.7,523.3L450.3,522.2L451.3,520.8ZM457.4,530.5L457,531L453.6,527.7L451.1,523.6L453.3,525.3L458.1,530.2ZM457.5,538.4L456.8,538.7L453.3,534.6L454.2,534.7ZM447.7,524.4L446.8,524.2L445.1,519L445.6,517.5L444.9,515.1L445.9,514.7L446.4,517.3L447.4,518.4L447.2,520.4ZM492.1,559.4L494,560.6L488.3,559.2ZM504,562.8L505.2,565.1L500,561.6L495.1,558.7L491.6,558.1L486.9,555.8L483.9,555L486.4,554.7L493.6,557.8L492.8,556.9L494.6,556.7L495.2,557.8L502,562.1Z","BG":"M640.6,557.3L638.7,557.3L634,559.4L630.1,557.1L626.3,558.1L624.6,559.7L620.5,561.3L619.9,563.8L617.8,564.6L617.5,566.3L615.7,566L614,567.7L615.6,570.4L615.8,573L613,574.9L611,574.9L607.3,576L603.6,577.7L601.7,576.6L597.4,575.7L596.4,576.6L593.2,574.9L592.3,573.3L590.5,574.1L585.8,574.7L585.5,575.9L583.4,576.4L580.1,578.2L574.4,578.9L573.3,580.3L569.8,580.4L569.8,575.2L570.3,573L569.3,572L567.3,568.1L562.2,565.3L559.7,562.8L560.8,562.3L562,560L560.4,556.6L560.4,552.5L563.6,551.3L566.5,546.9L566.8,545.1L565,544L563.5,542.3L560.4,540.7L557.6,536.1L556.9,533.2L557.3,530.4L559.7,528.8L559.8,526.5L560.8,525.5L564.3,527.2L565.6,528.6L563.7,530.8L564.6,532.8L568.7,531.6L573,531.4L578.9,532L582.8,531.9L585.5,530.9L595.8,531.5L600.5,531.1L604.6,528.6L605.9,526.3L609.4,523.1L612.9,521L617.5,519L620.7,518L625.8,520L629.2,519.8L630.3,520.4L632.1,519.5L634.9,522.2L639.6,522.8L642.5,522.2L643,526.9L642.1,529.3L640,528.9L637.5,530L635.4,534.5L635.5,537.7L636.3,542.9L634.6,544L631.6,549.2L635.1,550.9L639.9,555.9Z","BA":"M513.5,543.5L510.4,543.5L510,544.4L511.5,547L511.5,548.2L508.9,547.4L506.6,549.7L506.1,553.7L503.6,555L504.1,558.6L505.3,560.5L504,562.8L502,562.1L495.2,557.8L494.6,556.7L492.8,556.9L491.6,556.2L492,554.2L488.8,551.3L487.2,549.4L486.8,546.7L484.1,545.4L478.7,540.6L476.9,538.1L472.8,534.2L471.5,532.5L470.3,527.6L466.8,523.7L464.8,522.1L465.3,514.2L466.6,513.4L468.5,513.9L470.3,516.1L472.2,517.2L475.3,513.2L478.9,513.4L480.5,511.8L483.4,513.7L486.1,513.7L489.1,514.4L491,513.6L492.8,515.1L495.2,513.7L499.2,513.6L502,514.4L504.4,514.4L505.5,515.3L506.9,518L509.2,518.1L512.3,517L513.9,517.5L513.3,521.1L511.6,524.5L511.4,527.7L511.9,528.8L514.6,530.1L518.2,533.3L517.8,534.4L514.4,534.6L513.6,535.2L517.4,539.9L517,542.7L514.3,542.4Z","BE":"M324.2,387.4L326.3,388.1L326.2,386.9L327.7,386.2L329.2,387.4L330.8,386.3L331.7,388.1L334,387.1L334.5,389.5L336.9,391.5L338.9,391.2L340.2,393.1L342.7,394.8L341.2,398.4L339.8,399.9L340.4,401.3L343.9,402.2L346.5,405.4L345.6,406.3L347.5,408.3L347.5,410.9L345.1,412.3L344.1,414.4L342.5,413.3L341,414.8L339.1,417.7L338.7,419.8L340.2,423.1L338.9,425.1L335.3,425.2L332.9,421.7L329.7,419.3L328.1,418.9L327.5,415.5L328.8,412.3L326.8,412.8L326,414.5L322.3,415.1L319.6,414L320.5,412L320,411L320.7,409.1L319.3,407.4L315.8,406.5L314.8,406.7L314.6,404.1L310.6,402.1L310.5,399.5L309.3,397.1L305.8,397.9L304.1,395.7L303.3,393.6L303.7,392.8L303.2,390L308.9,387.6L313.8,386.1L313.9,387.8L314.9,388.9L316.3,388.3L319.9,390.3L323.4,388.9Z","BY":"M648.2,356L643.5,357.1L642.2,358.5L640.5,358.4L639.5,359.3L637,364.5L636.4,368.9L638.5,373.2L637.9,375.1L635.2,374.6L634.6,373.2L632.5,372.1L625.7,374.5L623.4,376L620.1,372.1L619.1,372.2L617,374.3L616,376.6L615,376.4L614.1,374.8L609,374.6L607.1,375.9L605.3,375.6L604.3,378L603.4,376.4L602.2,376L598.3,376.5L596.3,374.2L591.9,374.6L588.1,374.4L581.6,373.6L573.8,374.4L569.3,375.8L563.5,377.3L561.2,381.6L559.4,383.4L556.3,382.7L555.2,383.4L555.4,385.2L554.4,383.4L554.3,381.6L554.9,379.6L554.6,378.3L554.7,375.2L552.1,373L548.8,371.7L548.7,370.2L550.6,366.5L555.3,363L555.9,360.8L554.8,356L553.1,351.5L550.1,345.5L547.9,339.2L550.8,339.4L555.8,337.9L557.4,338.8L560.5,336.7L562.1,336.5L562.4,333.7L564.8,333L566,331.3L568.9,329.3L570.6,332L572.5,331.3L571.6,328.8L569.7,328.4L571,323.6L570.5,320.7L571.3,316.7L574.4,314.5L575.3,311.7L578.6,311.3L579.8,307.9L576.4,307.5L576.8,303.5L576.7,301.1L579,299.9L580,297.7L581,297.1L586.7,296.7L587,294.4L589,290.8L591.4,289L593.1,290.4L595.9,289.1L598.3,291.3L601.7,289.3L605.1,290.2L605.5,293.1L607.3,294.7L609,292.6L611.3,290.6L614.5,289.9L617,290.5L619.4,292.3L622.8,293.4L623.5,296.6L623.1,299.1L625.3,301.4L625.9,302.9L624.9,305.8L625.2,308.4L629.3,310.1L629.8,310.7L629.5,313.1L630.9,313.6L634.5,317.8L639.3,319.4L640.1,320.3L640.1,324.1L645.1,323.4L648.2,324.3L649.2,327L652.1,328.2L652.8,330.2L650.6,332.1L650.4,333.4L647.8,336.4L644.5,337L642.9,335.8L639.3,336.5L638.3,340.3L642.4,343.6L643.1,346.7L644.2,348.5L645.1,352.6L646.2,353.3Z","AZ":"M885.3,527.9L884.2,527.2L887.3,524.6L889.7,525.8L890.6,527.2L891.6,526.3L895,526.9L898.5,523.8L899.6,524.9L900,527L903.8,528.1L903.9,529.5L908.3,533.8L900.3,535.5L898.8,535.5L894.4,533.5L893.4,533.5ZM948.6,523.7L945.1,526.1L941.5,524.1L938.9,524.2L937.6,523.1L934.4,522.6L933.9,520.4L936.1,518.3L935.6,516L933.1,515.7L932.1,513.1L933.9,510.4L927.4,507.4L924.8,509.5L919.3,518.8L917.9,522.9L916.3,524.3L914,530.6L913.1,531L912,528.1L910,526.1L912.1,524.7L908.2,523.2L908.8,520.9L908.3,519.4L905.7,519.3L904.3,520.5L896.7,517.9L893.2,517.5L893.6,516.5L896.7,515.1L896.9,511.5L896.4,510.5L889.9,509.6L885.8,506.8L885.6,505.5L887.2,502.7L887.1,501.8L883,500.3L881.7,500.8L878.4,500.3L879.8,499.2L876.1,497.3L878.6,492.9L885.1,492.3L887,493.8L890.5,493.4L892.1,492L896.8,492.5L898.3,489.9L898,487.4L896.8,486.7L891.5,485.7L889.2,484.3L888.5,482.2L889.6,481.2L890.3,478.1L891.8,477.8L892.8,478.8L895,477.5L900,479.9L903.5,481L905.3,483.2L909.4,483.1L913.8,481.2L914.4,475.6L916.9,472.5L917.6,470.9L918,465.5L922.9,467.6L929.1,471.6L932.8,475.6L939.5,478.8L943.4,479.7L946.3,478.4L949.3,478.3L951.6,479.1L953.5,481L950.3,481.8L947.5,483.4L944.8,486.3L943.7,488.1L943.6,490.5L944.8,495.2L945.5,499.9L948,504.3L947.3,506L948.1,510.2L947.6,512L946.8,510.6L945.1,510.4L944.9,511.8L945.4,517.1Z","AT":"M382.7,472.6L384.2,468.9L382.9,467.7L384.6,467.8L385.9,466.9L389.5,469.1L389.9,470.6L391.6,471.3L391.2,472.9L393,472.3L394.2,470.4L394.7,468L397.7,468L400.4,468.7L401.7,471.1L405.9,470.7L407.1,469.6L411.4,467.9L417.5,467.3L417.9,465.5L421.4,467.1L424,466.5L425.1,467.1L425.2,468.6L428.2,470.2L428.8,466.9L426.7,465.6L427.5,462.3L425.1,458.7L425.8,457.1L429.3,455L432.3,453.9L433.5,452.7L434.5,449.1L436.9,450.3L438.3,449L438.7,445.6L440.9,447L441.6,448.8L445.7,449.3L447.2,448.3L449.8,448.8L450,447.4L451.4,445.4L452.7,445.4L453.3,441.4L454.5,441.1L455.7,442.1L457.5,441.5L462.5,443.6L464.1,443.5L467.1,445.5L471,445.7L472.4,444.4L477.6,446.1L478.5,448.1L477.6,452.2L479.1,455.8L481.5,459.3L480.1,462.6L480.7,465.1L476.6,465.7L474,464.6L472.5,466.4L475.2,467.2L475.7,468.6L475.1,470.3L472.8,471.3L473.1,473.7L472.6,474.7L473.6,476.6L473.2,478.9L470.6,479.6L468.5,481.7L467,483L466.8,485.4L464.3,484.8L462.5,485.1L460,486.4L457.1,486.2L454.2,486.6L452.1,487.5L451.1,489.1L447.7,490.7L442.3,489.9L437,488.7L434.3,488L430,487.7L419.8,485L416.8,480.5L417.1,477.6L411.8,479.4L408.6,479L404.9,479.3L403.4,480L401.9,482.6L400.6,483.1L398.4,482.6L397.5,481.5L394.4,481L394,479.1L393.1,478.6L390.8,480.9L388.4,480.3L386.9,479.2L386.6,477.8L383.2,476.7L383.6,475.8Z","AM":"M884.2,527.2L880.2,525.2L875.5,524L871.8,526.1L866.5,526L866.8,525.1L862.8,520.1L863.4,517.9L863.2,515L860.6,511.7L856.8,509.6L861.3,507.2L866.5,503.2L869.9,502.2L874.6,499.7L873.9,499L876.1,497.3L879.8,499.2L878.4,500.3L881.7,500.8L883,500.3L887.1,501.8L887.2,502.7L885.6,505.5L885.8,506.8L889.9,509.6L896.4,510.5L896.9,511.5L896.7,515.1L893.6,516.5L893.2,517.5L896.7,517.9L904.3,520.5L905.7,519.3L908.3,519.4L908.8,520.9L908.2,523.2L912.1,524.7L910,526.1L912,528.1L913.1,531L910.8,532L908.3,533.8L903.9,529.5L903.8,528.1L900,527L899.6,524.9L898.5,523.8L895,526.9L891.6,526.3L890.6,527.2L889.7,525.8L887.3,524.6Z","AD":"M267.2,551.4L263.9,552.2L263.2,551.6L263.6,549.1L264.8,548.3L267.5,549.5Z","AL":"M517.6,575.1L517.7,571.3L516.4,569.4L517.9,566.1L521.1,560.3L522.4,560.6L523.2,563.1L527,561.4L529.8,565.2L533.5,567.1L535.1,571L535.2,573.7L534.5,576.9L534.9,579.4L534,580.5L535,585.2L536.4,587.9L537.7,589L539.2,591.9L541.1,591.5L542.5,592.7L542.5,594.1L543.8,596.9L542.9,599.5L540.9,600.6L539.8,603.6L539.2,607L536.3,608.3L534.3,610.1L535.6,613.4L534.5,613.6L533.2,616.5L530.1,615.6L529.9,613.9L527.5,609.4L521.8,606.7L519.2,603.1L521,603.6L520.8,601.7L519.1,598.2L520.5,592.9L520.5,587.1L519.7,583.5L520.3,580.8L521.3,579.3L521.2,576.4L519.5,575.3Z"},"other":"M0,797.9L0.5,797.5L3.3,796.2L4.2,794.2L3.6,791.3L12,791.5L14.8,792.3L18.1,793.9L22.4,797.9L26.3,798.2L28.2,800L28.4,800L0,800ZM32.6,800L37.5,798.1L43.8,800L32.6,800ZM48.5,800L48.9,799.6L48.8,796.2L49.7,794.5L49.9,790.7L52.1,791.3L56.3,773.6L57.1,771.9L59,771.5L64.8,769.1L69.8,767.5L75.9,765L79.3,765.1L84.2,762.9L86.7,762.6L93.9,765.7L96.2,764.6L97.2,761.9L101.8,763.1L109.2,763.9L114.9,763.7L120.2,760.9L124.7,756.2L128.2,755.4L136.2,754.5L142.4,751.8L147.1,752.3L148.9,750.3L146,747.1L147.2,744.2L147,741.2L147.8,738.5L149.9,738.2L154.1,739.1L161.4,738.2L163.5,734.6L164.7,734.3L171.6,734.7L190.4,739.4L191.3,739.2L191.7,734.9L195,733L194.5,731.3L191.1,727.7L189.1,723.9L189.1,720.1L187.9,715.1L189.4,710.6L188.8,707.5L190.2,698.9L189.6,695.1L190.8,693.4L189.5,690.4L190.8,687.9L186.3,682.7L185.4,679.9L190.1,681.1L194.2,680.2L200,677.8L204.5,674.6L207.5,673.4L215.7,671.3L219.2,672.7L221.4,672.9L223.1,671.9L225.2,669.1L231.4,666.4L235.9,665.4L238.9,664.2L243.5,663.5L254.6,664.4L260.4,664.5L264.2,665.3L268.5,663.2L270.5,662.6L278.9,663.6L283.1,662.3L298.2,664.2L301.6,666.3L304.5,669.1L305.9,669.9L308,669.6L312.9,667.7L318.2,667L321.2,665.9L322.6,664L325.1,663.5L326.3,665.2L331.6,667.3L336.5,666.8L336.2,664.4L339.6,665.4L342.2,666.7L344.9,669.2L346.7,669.8L350.1,669.1L357.1,669L361,668.2L366.1,664.7L374.7,662.5L376.9,663.2L376,665L376.6,666.5L377.5,664.3L380.7,664.5L382.4,665.4L382.1,668.7L384.2,672L383.5,673.6L385.3,674.6L387.9,671.9L390.9,671.1L393.9,668.8L395.5,668.6L396.5,672.4L393.9,674.8L391.1,679.4L388.7,680.7L386.7,682.5L385.9,685.3L386.2,688L387.4,690.8L393.8,695.9L394.2,701.6L395.3,703.5L391.1,710.1L388.1,713.8L385.6,716.3L380.1,719.8L377.8,722.2L377.4,725.2L379,729.2L381.2,731.6L383.6,733L387.8,732.6L387.8,735.9L390.7,735.7L391.7,734L393.8,735.3L394.7,739L396.6,740.6L395.5,741.3L400.3,742.7L402.8,744L405.3,744.5L412.9,749.2L420.6,750.4L426.9,748.7L429.3,748.4L435.3,750.6L438.3,750.8L444.9,752.9L449.5,756.1L460.4,758.2L461.9,759.7L463.5,762.5L463.6,766.1L465.9,772L469.4,776.3L471.5,777.5L476.4,779.2L481.9,779.7L487.5,779.8L497,781.9L505.2,784.5L507.2,785.8L511.3,787L519.7,793.3L524.4,795.4L527.5,795.7L530.3,795.1L535.2,792.4L537.2,790.8L541.9,784.5L543.8,779.1L542.8,775L540,770.4L539.2,765.5L539.7,762L541.9,757.6L545.7,753.3L549.6,750.1L556.5,745.8L562.4,744.8L565.6,741.9L569,742.1L574.6,741.3L577.2,741.8L580.3,743.1L584.1,743.7L589.8,745.3L590.8,748.5L590.7,750.7L593.8,752.6L602.3,752.6L608,754.7L613.8,754.2L617.1,753.4L620.3,753.5L623,755.1L625.6,759.1L627.1,761.2L629.7,761.2L637.8,757.9L647.4,758.5L652.6,758.4L660.7,758.9L665.9,761.1L670.7,760.6L673.3,762L682.4,761.2L687.5,762.3L690.5,763.4L693.6,763.2L697.8,760.6L700.2,758.5L705,753.3L706.8,752.2L709.7,751.7L711.9,747.4L714.6,746.6L720,743.6L719.5,744.5L714.7,747.6L717,747.4L721.7,745.2L722,742.6L724.3,742.2L730.1,743.4L731.5,743.1L735.7,740.4L740.5,743.2L739.5,743.4L736,741.5L734.8,745.5L738.9,746L740.9,748L742.5,747.1L743.4,745.3L741.9,743.8L743.8,744.1L749.1,746.5L753.7,744.5L757.2,742.5L758.6,743.8L761.3,742.2L766,741L769.6,739.1L773.8,735.2L777.2,729.1L778.2,730L776.1,733.8L776.4,735.1L775,737.1L781.5,747.4L782.7,750L785.9,754.1L792.8,766.2L790.9,770.8L791,780.8L789.8,789L790.4,795.5L788.7,800L784.2,800L784.2,800L779.6,797.7L776,794.5L772.5,792.8L769,790.2L767.5,786.5L764.3,781.6L760.1,778.5L756.8,774.7L754.5,769.9L752.5,767L751.2,768.2L751.7,769.5L750.4,774.1L751.4,775.8L754.7,777.9L756.7,781.3L757.2,784.9L760.5,788.1L763.2,791.7L765.7,793.5L769.6,797.1L774.4,800L48.5,800ZM1000,475.7L999.3,475.9L997.7,478.5L995.8,475.9L995.7,472L998.3,472.1L1000,470.9L1000,475.7ZM1000,469.9L998.2,469.2L997.2,467.9L996.2,464.9L994.7,464.6L989.2,467.3L988.8,469.2L986.4,467.5L984.2,465L982.5,462L981.4,456.2L979.4,449.4L983.8,451.6L986.5,451L988.4,448.8L989.7,448.3L992.9,449.8L994.3,449.3L997.7,445.6L1000,444.8L1000,469.9ZM1000,444.5L998.2,442.7L998.5,441.7L1000,441.3L1000,444.5ZM1000,435.4L998.2,434.5L992.9,433.9L989.2,432.7L984.3,427.7L980.9,424.7L977.8,425.5L974.3,429L972.7,429.6L971.4,433.1L971.8,438.8L973.2,439.3L975.3,445L976.9,447.1L971,443.4L967.3,439.9L964.1,434.6L963.1,427.8L962.2,425.5L959.8,422.2L957.3,422.3L955.6,423.8L953.9,423.2L951.4,425.1L949.4,424.9L946,422.5L944.5,422.2L940.5,424.1L937.9,418.7L934.5,416.9L929.4,412.9L926,409.5L923.7,409.2L918.9,410.5L917.3,409.6L916.3,406.3L917.3,404.8L922.6,401.8L925.7,402.2L927.4,401.9L929.4,399.8L931.5,398.9L929.5,398.4L927.9,398.9L923.3,397.3L921.6,394.5L922.8,390.7L922.3,388.5L922.6,385.5L924.2,384.9L925.9,382.6L929.6,380.7L935,377.3L940.1,376L943.3,373.8L941.3,373.3L937.6,373.5L936.2,372.6L935.6,368.3L935.5,364L934.5,359.6L930.5,353.9L930.4,351.2L927.5,348.7L924.8,348L922.2,349.6L919.7,350.3L919,352.9L916.7,355.5L915.3,354.9L912,356.1L910.2,355.3L904.1,356.8L901.8,359.6L899.4,364.5L897.6,365.5L897.1,367.7L895,372.4L892.8,375L888.5,378.5L889.6,380.3L888.5,380.3L888.8,382.4L879.6,382.2L877.2,380.5L877.4,379.2L880.3,378.7L882.2,377.3L881.9,376.4L872.6,369.3L863.9,364.5L856.3,367.1L854.7,369.3L853.2,368.9L850.7,366.8L849.5,363.4L846.9,361.3L842,361L840.1,358.4L839.3,353.8L839.6,350.1L840.3,346.9L839.5,345.1L835.8,343.3L834,337.1L833.8,333.7L835.4,329.7L835.4,328.5L834,324.5L834.8,321.3L837.2,320.6L839.5,321.5L846.6,325.5L849.7,326.1L852.4,322.6L852.5,320.6L848,315.5L845.9,312.3L844.9,311.4L847,310.6L850.2,303.3L849.7,299.7L849.9,298.3L852.9,295.6L853.4,293.8L855.8,290.4L856.6,285.1L857.4,280.9L857.3,279.7L861.8,279L863.4,279.2L865.3,280.8L867.9,279.1L870.1,273.5L871.9,271.6L873.3,271.4L876.6,273.2L877.6,273.3L880,271.5L881.1,271.5L885.2,268.6L888,268.7L891.1,270.2L896,270.3L900.5,272L903.1,273.4L905.6,276.4L907.2,276.1L906.7,273.9L904,270.6L902.7,269.9L903,268.1L904,267.8L908.1,268.1L911.2,269L916.2,269L918.7,267.3L920,263.8L919.5,261L921.1,255.8L922.7,255.5L924.3,252.9L925.6,251.5L927.5,250.8L931.7,251.4L933.3,249.4L933.3,245.3L938.5,242.2L941.4,242.3L947.7,244.4L953.9,241.5L955,241.6L956,243.1L957.7,239.5L956.6,234L957.7,233.3L960.8,234.1L964.5,232.2L967,229.4L968.7,226L969.2,223.5L967.1,218.2L966.6,216.2L965.2,214.9L962.1,214.5L958.3,216.2L957.4,215.8L951.5,217.7L949.4,216.3L947.7,216.2L945.1,216.8L944.1,215.4L945,213.5L945.6,210.5L947.5,208.4L948.4,204.4L947.4,202.3L943.9,200.6L942.2,199.3L941.7,198L941.1,192.7L943.9,189.8L949.5,186.5L949.8,184.7L947.9,183.6L945,184.4L943.4,184.3L941.3,185.7L938.7,186.7L937.8,186.1L937.1,184L938.4,182.6L938.8,180.6L936.9,180.5L936,182.2L932.8,183L932.4,180L930.1,176.5L930.7,173.8L937,171.2L937.2,169.6L941,166.1L941.4,164.3L944.6,160.6L944.7,158.8L946.4,157L948.1,153.8L950.2,151.4L950.7,148.7L952.4,146.3L954.3,145.4L955.9,142.6L957.9,142.3L958.2,141.4L956.8,138.5L957.3,135.2L959.2,133.5L959.8,130.9L960.6,131.1L962.6,129L967.7,120.6L968.3,118.8L971,114.8L971.1,112.7L972.7,110.6L972.7,108L970.9,106.7L972.7,103.6L972.6,100.7L973.4,97.5L977.6,94L980.1,92.8L983.3,92.4L985.2,91.4L985.9,89.1L985.7,87.3L987.2,85L990.9,86L994,87.9L1000,91L1000,435.4ZM1000,678L999.2,678.1L997.1,680.3L998.5,682.7L1000,684.1L1000,686.8L1000,686.8L999.4,686.9L997,692.2L999.2,692.2L1000,691.9L1000,800L811.8,800L808.6,796L803.3,791.6L801.4,791.1L795.3,791.9L793.9,793.6L793.5,792.1L794.7,784.7L794.2,780.7L794.1,768.3L793.6,764.5L793.5,756.2L793.9,752.9L792.8,747.7L793.2,742.6L794.5,733.2L793.5,731.6L793.2,726.8L788.1,730.4L785.1,731.6L784.3,730.9L784.7,726.7L788.1,722.9L785.3,721.9L783.7,722.3L784,720.8L782.3,716.4L782.8,710.3L784.5,708.4L787.7,708.3L790.7,709.4L790.7,709.4L790,704.7L792.9,702L793.9,697.5L792.6,695.1L792.9,694.1L791.2,691.8L791,688.8L789.4,691.2L786.6,693.6L786.6,696.2L785.5,697.4L780.8,698.6L781.6,692.3L782.4,689.8L783.5,682.1L784.3,678.8L783.9,674.6L785.4,670.4L787.5,667.6L787.1,666.1L784.9,662.3L783.8,658.5L783.9,655.3L782.3,651.8L779.5,649.6L779.3,644.2L779.8,642.7L784.1,643L784.3,640.9L786.2,639L785.8,635.8L787.1,634.4L789.4,633.4L786.8,629.8L786.5,625L786.9,622.9L791.3,622.4L793.7,623.7L799.2,622.2L805.3,617.1L808.9,613.8L812.8,613.3L817.2,614.8L818.4,614.8L827.1,612L831.6,609.3L835.9,606L841.2,600.4L844.3,597.4L847.9,595.8L852.5,594.9L856,593.2L860.9,589.9L863.1,588L864.1,585.9L865.6,585.6L867.9,588.1L869.2,587.2L872.2,581L874.8,580.9L876.7,579.2L883.5,579L888.1,577.5L890,574.8L892.3,574.5L893.5,575.6L894.5,578.4L896.1,579.3L899.3,573.7L901.8,573.4L901.2,570.5L897.1,569.2L894.8,563.8L890.9,562.8L888.9,562.9L889.2,557.8L888.9,553.5L887.2,553.8L884.2,548.3L883.4,545.8L880.6,543.7L880.1,540.8L878.2,540L876.4,537.5L881.1,534.5L880.3,529.8L881.4,527.1L885.3,527.9L893.4,533.5L894.4,533.5L898.8,535.5L900.3,535.5L908.3,533.8L910.8,532L913.1,531L914,530.6L916.3,524.3L917.9,522.9L919.3,518.8L924.8,509.5L927.4,507.4L933.9,510.4L932.1,513.1L933.1,515.7L935.6,516L936.1,518.3L933.9,520.4L934.4,522.6L937.6,523.1L938.9,524.2L941.5,524.1L945.1,526.1L948.6,523.7L951.3,528.7L954.1,532.8L957.4,535.9L959.2,536.4L964,536.2L967.6,534.7L973.6,533.1L975.3,533.7L978.4,536.2L982.1,537.1L989.1,537.8L992.2,537.6L1000,535.6L1000,678ZM241.9,414.8L241.7,415.8L238.9,415.2L239.5,413.6ZM236.9,408.5L236.2,409.6L235.2,408.6ZM236.6,315.2L233.8,317L232,316.2L233.7,313.7L236.5,311.4L238,311.4L237.8,313.9ZM1000,486.1L999.5,485.7L998.4,483.2L1000,485.3L1000,486.1ZM397.6,712.8L395,714L397.2,711.5ZM391.8,732.2L390.1,732.7L388,731.7L388.5,728.9L391.3,728.9L393.1,731ZM383.2,476.7L382,476.5L382.7,472.6L383.6,475.8ZM1000,682.9L999.9,682.8L1000,681.6L1000,682.9ZM530.6,555.7L532.3,555L532.2,553.2L534.2,551.4L534.6,550.1L533.7,548.7L535.8,547L537.1,548.5L540.2,549.8L543,553L545.5,554.3L545.4,555.8L550.7,556.9L549.1,562.5L548,563.7L548.7,565.2L546.3,566L545.1,568.4L542.9,567.2L541.7,567.3L537.9,569.6L537.7,572.9L537,573.9L535.2,573.7L535.1,571L533.5,567.1L529.8,565.2L527,561.4L527.3,559.8L526.3,557.9L528.5,557.3ZM912.6,402.2L911.8,403.2L909.7,402L909.1,400L909.8,398.8L910.1,401.5ZM913.1,399.4L912,398.9L912.6,397.2ZM936.6,376L934.6,375.8L935.4,374.3ZM498,220.8L498.9,220.7L500.7,222.3L500.2,223.7L498.8,224L498.8,225.7L496.1,225.8L495.2,223.3L496.1,222.2L496.9,223.4L497,221.8L496.1,220.9L496.9,219.8ZM495.2,224.2L494,225.1L494,223.2ZM504.5,226.2L503.7,226.8L502.7,226ZM256.3,168L255.7,168.5L254.7,166.8L254.6,165.6L256.3,166.9ZM253.5,174.4L252.4,172.3L252.6,170.3L253.7,171.7ZM253.5,160.4L254.1,161.9L252.3,161.9L251.4,161L251.5,159.7ZM258.8,160.2L257.7,162.6L256.6,161.4L256.2,162.1L256.5,164.4L255.7,164.3L254.7,161.7L254.5,157.8L256.5,157.8ZM260.8,160.2L260,161.5L259.3,160.5L260.2,158.1Z","dots":{"AD":[264.6,550.9],"SM":[419.7,538],"MC":[349.6,538],"MT":[447.9,691.7],"LU":[343.6,420.5]},"au":"M106.4,98.9L108.1,99.2L108.3,103.8L107.3,105.1L107,108.3L106,107.2L104,110L103.4,109.8L101.6,109.7L99.8,106.3L99.4,103.7L97.7,100.3L97.8,98.5L99.7,98.8L102.5,100.2L104.1,99.6ZM43.8,67.8L40.7,69.6L38.2,70.4L37.6,72.2L36.5,73.6L34.1,73.7L32.3,74L29.7,73.4L27.6,73.7L25.6,73.9L23.9,75.8L23,75.6L21.6,76.6L20.2,77.7L18.1,77.6L16.1,77.6L13,75.3L11.5,74.7L11.5,72.7L13,72.2L13.5,71.4L13.4,70.1L13.7,67.7L13.4,65.7L11.9,62.3L11.4,60.4L11.5,58.5L10.3,56.3L10.3,55.3L9,54L8.6,51.4L7,48.9L6.6,47.5L7.8,48.9L6.9,45.9L8.3,46.8L9.2,48.1L9.1,46.4L7.7,43.9L7.4,42.9L6.7,41.9L7,40.1L7.6,39.3L8,37.7L7.7,35.9L8.9,33.6L9.1,36L10.4,33.8L12.7,32.8L14.1,31.5L16.4,30.3L17.7,30.1L18.5,30.5L20.8,29.3L22.5,29L23,28.3L23.7,28L25.3,28.1L28.4,27.2L30,25.8L30.7,24.2L32.4,22.6L32.6,21.4L32.6,19.7L34.7,17.2L35.9,19.8L37.1,19.2L36.1,17.7L37,16.3L38.3,16.9L38.6,14.6L40.2,13.1L40.9,12L42.4,11.4L42.4,10.6L43.7,11L43.8,10.2L45,9.8L46.4,9.4L48.6,10.7L50.2,12.5L52,12.5L53.9,12.8L53.2,11.2L54.6,8.8L56,8L55.5,7.2L56.8,5.5L58.5,4.5L60,4.8L62.5,4.3L62.4,2.8L60.3,1.8L61.8,1.4L63.7,2.1L65.3,3.3L67.7,4.1L68.6,3.8L70.4,4.7L72.1,3.8L73.2,4.1L73.8,3.5L75.2,5L74.4,6.6L73.3,7.8L72.3,7.9L72.6,9.1L71.8,10.6L70.7,12.1L70.9,12.9L73.3,14.6L75.5,15.5L77,16.6L79.1,18.4L79.9,18.4L81.4,19.1L81.9,20.1L84.6,21.1L86.6,20.1L87.1,18.4L87.7,17.1L88.1,15.4L89,13L88.6,11.6L88.8,10.7L88.4,9L88.8,6.8L89.4,6.2L88.9,5.2L89.6,3.6L90.2,2L90.2,1.1L91.3,0L92.1,1.4L92.3,3.3L93.1,3.7L93.2,4.9L94.2,6.4L94.5,8.1L94.4,9.2L95.4,11.6L97.3,10.4L98.2,11.7L99.6,12.9L99.3,14.2L100,16.8L100.4,18.3L101.1,18.7L101.9,21.3L101.6,22.9L102.6,24.9L105.7,26.5L107.8,28L109.7,29.4L109.3,30.1L111,32.1L112.1,35.5L113.3,34.8L114.5,36.1L115.2,35.6L115.7,39L117.8,40.9L119.1,42.1L121.4,44.7L122.2,47.3L122.3,49.2L122.1,51.2L123.4,54L123.3,56.9L122.8,58.5L122,61.4L122,63.4L121.5,65.8L120.2,68.9L118,70.6L117,73.3L116,75.1L115.1,78.1L114,79.9L113.3,82.6L112.9,85.1L113.1,86.2L111.4,87.5L108.1,87.6L105.5,89.2L104.1,90.6L102.4,92.2L100,90.5L98.2,89.9L98.6,88L97.1,88.7L94.5,91.3L92,90.3L90.3,89.7L88.7,89.5L85.9,88.4L84,86.2L83.5,83.4L82.8,81.6L81.4,80.1L78.6,79.7L79.5,77.9L78.8,75.3L77.4,77.8L74.8,78.4L76.3,76.5L76.8,74.4L77.9,72.7L77.7,70.1L75.3,73.1L73.5,74.3L72.4,77.1L70.1,75.7L70.2,73.8L68.4,71.3L66.8,70L67.4,69.2L63.7,67.1L61.6,67L58.8,65.3L53.6,65.6L49.9,66.9L46.5,68Z"};

let mapMode = "goodwill";

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function mixHex(a, b, t) {
  const x = hexRgb(a), y = hexRgb(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * clamp(t, 0, 1)).toString(16).padStart(2, "0")).join("");
}

// Colour schemes: diverging red-grey-green for goodwill, gold for money, cyan for backing.
const MAP_SCHEMES = {
  goodwill: {
    note: "How much each country likes you. Grudges show red, friends green.",
    stops: ["#ff6b5e", "#3b4078", "#4be08a"],
    value: (c) => career.aff[c][career.player],
    scale: (v) => (v < 0 ? 0.5 + 0.5 * clamp(v / 1, -1, 0) : 0.5 + 0.5 * clamp(v / 1.5, 0, 1)),
    label: (v) => `${goodwill(v) > 0 ? "+" : ""}${goodwill(v)} goodwill`,
    ends: ["Grudge", "Neutral", "Friend"],
  },
  budget: {
    note: "This season's campaign budgets, including money carried over.",
    stops: ["#2c3166", "#8a6a2a", "#ffc23d"],
    value: (c) => career.current.budget[c],
    scale: (v, max) => (max ? clamp(v / max, 0, 1) : 0),
    label: (v) => money(v),
    ends: ["Small", "", "Biggest"],
  },
  backing: {
    note: "How keen each government is to fund its delegation.",
    stops: ["#2c3166", "#1f7f99", "#39dcf5"],
    value: (c) => career.gov[c],
    scale: (v) => clamp((v - 0.1) / 0.9, 0, 1),
    label: (v) => `${govLabel(v)} backing`,
    ends: ["Very low", "", "Very high"],
  },
};

function rampColor(stops, t) {
  return t <= 0.5 ? mixHex(stops[0], stops[1], t * 2) : mixHex(stops[1], stops[2], (t - 0.5) * 2);
}

function buildEuropeMap() {
  const el = $("europeMap");
  if (!el || el.firstChild) return;
  const m = EUROPE_MAP;
  const shapes = Object.entries(m.c)
    .map(([c, d]) => `<path class="ctry" data-country="${c}" d="${d}"><title></title></path>`)
    .join("");
  const dots = Object.entries(m.dots)
    .map(([c, [x, y]]) => `<circle class="ctry" data-country="${c}" cx="${x}" cy="${y}" r="5"><title></title></circle>`)
    .join("");
  el.innerHTML = `<svg viewBox="0 0 ${m.w} ${m.h}" role="img" aria-label="Map of Europe coloured by country">
    <defs><pattern id="mapOut" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="7" height="7" fill="#1c2045"/><line x1="0" y1="0" x2="0" y2="7" stroke="#2f3468" stroke-width="3"/></pattern></defs>
    <path class="land-other" d="${m.other}"/>${shapes}${dots}
    <g transform="translate(18,190)"><rect class="inset-box" x="-8" y="-24" width="150" height="142" rx="4"/>
      <text class="inset-label" x="0" y="-8">Australia</text>
      <path class="ctry" data-country="AU" d="${m.au}"><title></title></path></g>
    <g transform="translate(18,372)"><rect class="inset-box" x="-8" y="-24" width="150" height="130" rx="4"/>
      <text class="inset-label" x="0" y="-8">Canada</text>
      <path class="ctry" data-country="CA" d="${m.ca}"><title></title></path></g>
  </svg>`;
}

function renderEuropeMap() {
  if (!career?.current || !$("europeMap")) return;
  buildEuropeMap();
  const p = career.player;
  if (mapMode === "goodwill" && !p) mapMode = "budget";
  const sch = MAP_SCHEMES[mapMode];
  const inField = new Set(field());
  const max = Math.max(0, ...field().filter((c) => c !== p).map((c) => career.current.budget[c] || 0));
  document.querySelectorAll(".map-modes button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.mode === mapMode));
    if (b.dataset.mode === "goodwill") b.hidden = !p;
  });
  $("mapNote").textContent = sch.note;
  $("europeMap").querySelectorAll(".ctry").forEach((el) => {
    const c = el.dataset.country;
    const you = c === p;
    const competing = inField.has(c);
    // Goodwill is about every country (absent ones still remember); money only exists for competitors.
    const show = !you && (mapMode === "goodwill" || competing);
    const v = show ? sch.value(c) : null;
    el.classList.toggle("is-you", you);
    el.classList.toggle("is-rival", !!p && areRivals(c, p));
    el.classList.toggle("out", !you && !show);
    el.style.fill = you ? "#ff3e9a" : show ? rampColor(sch.stops, sch.scale(v, max)) : "";
    el.style.opacity = mapMode === "goodwill" && !competing && !you ? 0.6 : "";
    el.querySelector("title").textContent =
      `${nameOf(c)}: ${you ? "you" : show ? sch.label(v) : "not competing"}${!competing && !you && mapMode === "goodwill" ? " (not competing)" : ""}`;
  });
  const grad = `linear-gradient(90deg, ${sch.stops.join(", ")})`;
  $("mapLegend").innerHTML = `<span>${sch.ends[0]}</span><span class="ramp" style="background:${grad}"></span><span>${sch.ends[2]}</span>
    ${p ? `<span class="key"><span class="sw" style="background:#ff3e9a"></span>You</span>` : ""}
    <span class="key"><span class="sw" style="background:repeating-linear-gradient(45deg,#1c2045 0 3px,#2f3468 3px 6px)"></span>Not competing</span>
    ${p && RIVALS.some(([a, b]) => (a === p || b === p) && areRivals(a, b)) ? `<span class="key"><span class="sw" style="border:1px dashed #ff6b5e"></span>Rival</span>` : ""}`;
}

document.addEventListener("click", (e) => {
  const b = e.target.closest(".map-modes button[data-mode]");
  if (!b) return;
  mapMode = b.dataset.mode;
  renderEuropeMap();
});

/* ---------------- spectate ---------------- */

function startSpectate() {
  newCareer(null);
  startSeason();
  openPreseason();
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
  const label = { confirmed: "Confirmed", returns: "Returns", debut: "Debut!", withdraws: "Withdraws", absent: "Not taking part", excluded: "Excluded", notyet: "Joins in 2027" };
  // Tiles sit grouped by status and alphabetically; only the flip order is random.
  const flipAt = Object.fromEntries(order.map((a, i) => [a.code, i]));
  const groupOf = { confirmed: 0, returns: 1, debut: 2, withdraws: 3, excluded: 4, absent: 5, notyet: 6 };
  const laid = cur.announcements
    .slice()
    .sort((x, y) => (groupOf[x.status] ?? 9) - (groupOf[y.status] ?? 9) || nameOf(x.code).localeCompare(nameOf(y.code)));
  $("lineupGrid").innerHTML = laid
    .map(
      (a) => `<div class="tile ${a.status} ${a.code === p ? "is-you" : ""}" style="--d:${flipAt[a.code] * stepMs}ms" data-country="${a.code}" tabindex="0">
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
    if (a.status !== "confirmed" && a.status !== "returns" && a.status !== "debut") return;
    lineupTimers.push(setTimeout(() => (countEl.textContent = ++count), i * stepMs + 300 * (stepMs ? 1 : 0)));
  });

  const n = cur.participants.length;
  const out = order.filter((a) => a.status === "withdraws").map((a) => nameOf(a.code));
  const back = order.filter((a) => a.status === "returns").map((a) => nameOf(a.code));
  const debut = order.filter((a) => a.status === "debut").map((a) => nameOf(a.code));
  const parts = [`${n} countries will compete.`];
  if (out.length) parts.push(`Withdrawn: ${out.join(", ")}.`);
  if (back.length) parts.push(`Returning: ${back.join(", ")}.`);
  if (debut.length) parts.push(`Debuting: ${debut.join(", ")}!`);
  const rich = cur.participants.slice().sort((a, b) => cur.budget[b] - cur.budget[a]).slice(0, 3);
  parts.push(`Biggest budgets: ${rich.map((c) => `${nameOf(c)} (${money(cur.budget[c])})`).join(", ")}.`);
  if (p) parts.push(`Your broadcaster confirms ${nameOf(p)}.`);
  parts.push(...(cur.rivalNews || []));
  lineupTimers.push(setTimeout(() => ($("lineupNote").textContent = parts.join(" ")), order.length * stepMs + 300));
  $("lineupNote").textContent = "";

  const rel = relationSummary(cur.participants);
  $("lineupMemory").innerHTML =
    rel.friends.length || rel.feuds.length
      ? `<div><p class="stat-label">Strongest alliances</p><ul class="res-list rel-list">${relationList(rel.friends, "up") || `<li class="empty">None yet</li>`}</ul></div>
         <div><p class="stat-label">Deepest grudges</p><ul class="res-list rel-list">${relationList(rel.feuds, "down") || `<li class="empty">None yet</li>`}</ul></div>`
      : `<p class="empty">Every country remembers who voted for it and who left it out. Alliances and grudges show up here once the votes start.</p>`;

  renderOddsBoard($("lineupOdds"), { limit: 10 });
  renderBoosts($("lineupBoosts"));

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

  // Qualifiers move up into their own row of slots, in the order their
  // envelopes were opened; everyone else waits below in running order.
  const card = (c) => {
    const q = revealedSet.has(c);
    const out = done && !q;
    const classes = ["semi-card", q ? "qualified" : "", out ? "out" : "", c === p ? "is-you" : "", c === justRevealed ? "just" : ""]
      .filter(Boolean)
      .join(" ");
    const sc = s.scores[c];
    return `<div class="${classes}" data-country="${c}" tabindex="0">
      ${flag(c, "flag-lg")}
      <div class="semi-name">
        <strong>${esc(nameOf(c))}</strong>
        ${c === p ? `<span class="you-tag">You</span>` : ""}
        ${s.showScores ? `<small>${placeOf[c]}${ordinal(placeOf[c])} &middot; ${sc.total} pts <span class="j">${sc.jury}</span> + <span class="t">${sc.tele}</span></small>` : ""}
      </div>
      <span class="semi-stamp">${q ? "Through" : out ? "Out" : ""}</span>
    </div>`;
  };
  // Once every envelope is open, both groups are listed alphabetically.
  const byName = (x, y) => nameOf(x).localeCompare(nameOf(y));
  const through = s.revealOrder.slice(0, s.revealed);
  if (done) through.sort(byName);
  const slots = Array.from({ length: s.q }, (_, i) =>
    through[i] ? card(through[i]) : `<div class="semi-slot" aria-hidden="true"><span>${i + 1}</span></div>`
  ).join("");
  const waiting = s.members.filter((c) => !revealedSet.has(c));
  if (done) waiting.sort(byName);
  $("semiGrid").innerHTML = `
    <section class="semi-section semi-through">
      <h3 class="semi-section-title">Through to the Grand Final <span>${s.revealed} / ${s.q}</span></h3>
      <div class="semi-row">${slots}</div>
    </section>
    <section class="semi-section semi-waiting ${done ? "is-out" : ""}">
      <h3 class="semi-section-title">${done ? "Out of the contest" : "Still waiting for an envelope"} <span>${waiting.length}</span></h3>
      <div class="semi-row">${waiting.map(card).join("")}</div>
    </section>`;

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

let semiFlight = null;
function endSemiFlight() {
  if (semiFlight) semiFlight.finish();
}

// The qualifier's card rises to the middle of the screen, shines and
// turns, then lands in its Grand Final slot.
function flySemiCard(code, from, onLand) {
  const target = $("semiGrid").querySelector(`.semi-through .semi-card[data-country="${code}"]`);
  if (!target || !from || !from.width || reducedMotion()) return onLand?.();
  const to = target.getBoundingClientRect();
  const w = to.width;
  const h = to.height;
  const clone = target.cloneNode(true);
  clone.classList.remove("just");
  clone.classList.add("semi-fly");
  clone.removeAttribute("data-country");
  clone.removeAttribute("tabindex");
  clone.style.width = `${w}px`;
  clone.style.height = `${h}px`;
  const dim = document.createElement("div");
  dim.className = "semi-dim";
  $("flyLayer").append(dim, clone);
  target.style.visibility = "hidden";

  const S = Math.max(1, Math.min(2.2, (innerWidth * 0.86) / w));
  const cx = innerWidth / 2 - w / 2;
  const cy = innerHeight / 2 - h / 2;
  const x0 = from.left + from.width / 2 - w / 2;
  const y0 = from.top + from.height / 2 - h / 2;
  const s0 = from.width / w;
  const T = (x, y, s, r) => `translate(${x}px, ${y}px) perspective(900px) rotateY(${r}deg) scale(${s})`;
  const dur = 2400;
  const anims = [
    clone.animate(
      [
        { transform: T(x0, y0, s0, 0), offset: 0, easing: "cubic-bezier(.2,.9,.25,1)" },
        { transform: T(cx, cy, S, -18), offset: 0.26, easing: "ease-in-out" },
        { transform: T(cx, cy, S, 14), offset: 0.4, easing: "ease-in-out" },
        { transform: T(cx, cy, S, -6), offset: 0.52, easing: "ease-in-out" },
        { transform: T(cx, cy, S, 0), offset: 0.64, easing: "cubic-bezier(.55,0,.3,1)" },
        { transform: T(to.left, to.top, 1, 0), offset: 1 },
      ],
      { duration: dur, fill: "forwards" }
    ),
    dim.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.64 }, { opacity: 0 }],
      { duration: dur, fill: "forwards" }
    ),
  ];
  const flight = {
    done: false,
    finish() {
      if (flight.done) return;
      flight.done = true;
      anims.forEach((a) => a.cancel());
      clone.remove();
      dim.remove();
      target.style.visibility = "";
      restartAnim(target, "just");
      if (semiFlight === flight) semiFlight = null;
      onLand?.();
    },
  };
  anims[0].onfinish = flight.finish;
  semiFlight = flight;
}

function revealNext() {
  endSemiFlight();
  const s = week.semis[week.current];
  if (s.revealed >= s.q) return false;
  const code = s.revealOrder[s.revealed];
  const from = $("semiGrid").querySelector(`.semi-waiting .semi-card[data-country="${code}"]`)?.getBoundingClientRect();
  s.revealed += 1;
  renderSemi(code);
  const p = career.player;
  const cheer = s.revealed === s.q && p && s.members.includes(p) && s.qualifiers.includes(p);
  flySemiCard(code, from, cheer ? () => confetti(120) : null);
  return true;
}

$("semiNext").addEventListener("click", () => {
  endSemiFlight();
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
  endSemiFlight();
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
    row.dataset.country = c;
    row.tabIndex = 0;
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
    <div class="twelve-line" id="twelveLine">
      <span class="big12">12</span>
      <span class="twelve-wait">And the twelve points go to&hellip;</span>
    </div>
    <ul class="award-list">
      ${low
        .map(
          (a) => `<li data-pts="${a.points}"><span class="pts">${a.points}</span>${flag(a.code)}<span>${esc(nameOf(a.code))}</span></li>`
        )
        .join("")}
    </ul>`;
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

// Each finalist's live show on the night: some soar, some fall flat.
function nightForms(acts) {
  return Object.fromEntries(acts.map((c) => [c, (Math.random() - 0.5) * TUNING.nightForm]));
}

const finalOptions = (finalists) => ({ noise: TUNING.voteNoise * TUNING.finalNoise, form: nightForms(finalists) });

function startShow() {
  const finalists = week.finalists;
  const finalOpts = finalOptions(finalists);
  const juryVotes = {};
  const teleVotes = {};
  const teleTotals = Object.fromEntries(finalists.map((c) => [c, 0]));
  for (const v of field()) {
    if (v !== career.player) juryVotes[v] = toAwards(rankedFor(v, "jury", finalists, finalOpts));
    teleVotes[v] = toAwards(rankedFor(v, "tele", finalists, finalOpts));
    for (const a of teleVotes[v]) teleTotals[a.code] += a.points;
  }
  show = {
    phase: "idle", // idle | jury | tele | done
    finalists,
    finalOpts,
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
  $("btnSkip").textContent = "Skip the juries";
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
      $("btnSkip").textContent = "Skip the televote";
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
      $("btnSkip").disabled = true;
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

// Reveal the whole remaining televote at once and go straight to the winner.
function skipVotes() {
  if (!show || show.waitingForPlayer || show.phase === "done") return;
  if (show.phase !== "tele") return skipJuries();
  stopAuto();
  while (show.phase === "tele") step();
  flush();
}

function finishShow() {
  updateShowStatus();
  rememberFinal();
  setTimeout(showWinner, reducedMotion() ? 200 : 1300);
}

function rememberFinal() {
  const p = career.player;
  const gaveFinal = rememberAwards(show.juryVotes, show.teleVotes, 1, p, show.finalists);
  recordReceived(show.juryVotes, show.teleVotes);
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
  for (const c of CODES) {
    const semi = week.semis.find((x) => x.members.includes(c));
    const o = outcomes[c];
    (career.records[c] = career.records[c] || []).push({
      season: career.season,
      year: career.style.year,
      kind: o.kind,
      place: o.place || null,
      points: o.place ? show.scores[c].total : null,
      semi: semi ? semi.index + 1 : null,
      semiPlace: semi ? semi.ranking.indexOf(c) + 1 : null,
    });
  }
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
$("btnSkip").addEventListener("click", skipVotes);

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
  picks = Object.fromEntries(toAwards(rankedFor(career.player, "jury", show.finalists, show.finalOpts)).map((a) => [a.code, a.points]));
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
  career.current.courted?.push(...Object.keys(picks));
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
    openPreseason();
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

// Funding change this season as a percentage, next to the existing arrow.
function fundPct(c) {
  const a = show.govBefore?.[c];
  const b = career.gov[c];
  const arrow = trendArrow(career.govTrend[c]);
  if (typeof a !== "number" || typeof b !== "number" || !a) return arrow;
  const pct = Math.round(((b - a) / Math.abs(a)) * 100);
  const cls = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  return `<span class="fund-pct ${cls}">${arrow} ${pct > 0 ? "+" : pct < 0 ? "−" : "±"}${Math.abs(pct)}%</span>`;
}

// The three biggest funding rises (dir 1) or cuts (dir -1) across Europe.
function fundingMovers(dir) {
  const list = CODES.filter((c) => c !== career.player && dir * career.govTrend[c] > 0.02)
    .sort((a, b) => dir * (career.govTrend[b] - career.govTrend[a]))
    .slice(0, 3);
  if (!list.length) return `<li class="empty">No big changes</li>`;
  return list
    .map((c) => `<li class="fund-item" data-country="${c}" tabindex="0">${flag(c)}<span><strong>${esc(nameOf(c))}</strong><small>${esc(career.govNote[c])}</small></span>${fundPct(c)}</li>`)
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
    const form = show.finalOpts.form[p];
    if (form > 0.08) heroLine += " Your live performance on the night was a standout.";
    else if (form < -0.08) heroLine += " The live show on the night didn't go to plan.";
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
              .map(([c, pts]) => `<li data-country="${c}" tabindex="0">${flag(c)}<span>${esc(nameOf(c))}</span><span class="val">${pts}</span></li>`)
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
                  `<li data-country="${c}" tabindex="0">${flag(c)}<span>${esc(nameOf(c))}</span><span class="val ${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : "−"}${Math.abs(goodwill(d))}</span></li>`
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
      <p class="fund-line">${flag(p)} <strong>${govLabel(show.govBefore[p])} → ${govLabel(career.gov[p])}</strong> ${fundPct(p)}</p>
      <p class="empty">${esc(career.govNote[p])}</p>
      ${career.savings?.[p] ? `<p class="empty">Carried over to next season: <strong>${money(career.savings[p])}</strong>.</p>` : ""}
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
    openPreseason();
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
  closeCountryCard();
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
  if (!$("picker").hidden || !$("winner").hidden || !$("countryCard").hidden) return;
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

