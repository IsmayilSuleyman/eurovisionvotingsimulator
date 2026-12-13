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
  "AM-GR AZ-UA " +
  "IT-HR IS-SE BG-GR BG-MK AL-MK AL-ME ME-RS ME-HR MK-RS GE-AM TR-AZ TR-DE " +
  "TR-BA TR-GE HU-AT HU-SK HU-RO HU-RS HU-HR HU-SI SK-CZ SK-PL SK-AT SK-UA " +
  "BA-RS BA-HR BA-ME BA-SI BA-MK AD-ES AD-FR AD-PT MC-FR MC-IT MA-FR MA-ES " +
  "MA-BE MA-NL RU-BY RU-AM RU-AZ RU-LV RU-EE RU-MD RU-IL BY-UA BY-LT BY-PL"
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
  GB: 14, IE: 14, FR: 14, BE: 14, NL: 14, LU: 2, DE: 14, CH: 14, AT: 14, AU: 10,
  IT: 14, SM: 14, MT: 14, ES: 14, PT: 12, GR: 14, CY: 13, IL: 14,
  UA: 12, PL: 12, CZ: 10, SI: 14, HR: 12, RS: 14, AL: 14, RO: 11, MD: 13,
  GE: 14, AM: 12, AZ: 14,
  BG: 8, ME: 10, MK: 11, HU: 9, SK: 1, BA: 3, RU: 9, BY: 9, TR: 2, AD: 0, MA: 0, MC: 0,
};
// Long-absent broadcasters still get a small chance of a surprise return.
const SURPRISE_RETURN = 0.5 / 14;
// Barred by the EBU (Belarus's BTRC in 2021, Russia in 2022): they only
// compete if you pick them yourself, as an alternate history.
const EXCLUDED = ["RU", "BY"];
// These sat out 2025, the season before the game starts.
const SAT_OUT_2025 = ["RO", "MD", "BG", "MK", "HU", "SK", "BA", "RU", "BY", "TR", "AD", "MA", "MC"];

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
  career.hosted[career.style.host] = (career.hosted[career.style.host] || 0) + 1;
  applyTheme(career.style);

  // Who enters this year, based on how often each country took part recently.
  const before = new Set(career.lastParticipants);
  // Weak government backing makes a withdrawal more likely ("for financial reasons").
  const fundingFactor = (c) => (career.gov[c] < 0.3 ? 0.55 : career.gov[c] < 0.4 ? 0.85 : 1);
  const chance = (c) =>
    EXCLUDED.includes(c) ? 0 : Math.max(PARTICIPATION[c] / CONTESTS_COUNTED, SURPRISE_RETURN) * fundingFactor(c);
  const participants = CODES.filter(
    (c) => c === career.host || c === career.player || Math.random() < chance(c)
  );
  const entered = new Set(participants);
  const announcements = CODES.map((c) => ({
    code: c,
    status: entered.has(c)
      ? before.has(c) ? "confirmed" : "returns"
      : EXCLUDED.includes(c) ? "excluded" : before.has(c) ? "withdraws" : "absent",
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
      const score = tele
        ? quality[t] * (0.5 + Math.random()) + 0.5 * aff + teleBoost[t] + night * 1.2 + Math.random() * 0.4 * noise
        : quality[t] * (0.7 + Math.random() * 0.6) + 0.28 * aff + night + Math.random() * 0.22 * noise;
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
        EXCLUDED.includes(c.code) ? `<b class="excluded-tag">Excluded</b> &middot; ` : PARTICIPATION[c.code] <= 3 ? `<b class="rare-tag">Rarely enters</b> &middot; ` : ""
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
const ODDS_SHARPNESS = 7.5;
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
      const tags = [isNeighbour(p, c) ? "neighbour" : "", areRivals(p, c) ? "rival" : "", field().includes(c) ? "" : "not competing"]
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
        return `<tr class="${c === p ? "is-you" : ""}" title="${esc(career.govNote[c])}" data-country="${c}" tabindex="0">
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
        <td class="num dim">${EXCLUDED.includes(c) ? "Excluded" : `${PARTICIPATION[c]}/14`}</td>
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
    EXCLUDED.includes(c) ? "Excluded by the EBU" : "",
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
      ${st.recs.length ? `<ol class="cc-timeline">${st.recs.slice(-14).map(chip).join("")}</ol>` : `<p class="empty">No contests played yet. Real entries 2011–2025: ${EXCLUDED.includes(c) ? "excluded since" : `${PARTICIPATION[c]} of 14`}.</p>`}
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
  const label = { confirmed: "Confirmed", returns: "Returns", withdraws: "Withdraws", absent: "Not taking part", excluded: "Excluded" };
  $("lineupGrid").innerHTML = order
    .map(
      (a, i) => `<div class="tile ${a.status} ${a.code === p ? "is-you" : ""}" style="--d:${i * stepMs}ms" data-country="${a.code}" tabindex="0">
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
    if (a.status !== "confirmed" && a.status !== "returns") return;
    lineupTimers.push(setTimeout(() => (countEl.textContent = ++count), i * stepMs + 300 * (stepMs ? 1 : 0)));
  });

  const n = cur.participants.length;
  const out = order.filter((a) => a.status === "withdraws").map((a) => nameOf(a.code));
  const back = order.filter((a) => a.status === "returns").map((a) => nameOf(a.code));
  const parts = [`${n} countries will compete.`];
  if (out.length) parts.push(`Withdrawn: ${out.join(", ")}.`);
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

// The three biggest funding rises (dir 1) or cuts (dir -1) across Europe.
function fundingMovers(dir) {
  const list = CODES.filter((c) => c !== career.player && dir * career.govTrend[c] > 0.02)
    .sort((a, b) => dir * (career.govTrend[b] - career.govTrend[a]))
    .slice(0, 3);
  if (!list.length) return `<li class="empty">No big changes</li>`;
  return list
    .map((c) => `<li class="fund-item" data-country="${c}" tabindex="0">${flag(c)}<span><strong>${esc(nameOf(c))}</strong><small>${esc(career.govNote[c])}</small></span>${trendArrow(career.govTrend[c])}</li>`)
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
