"use strict";

/* =============================================================
 * Douze Points — a Eurovision voting game
 *
 * Career loop (one season = one contest):
 *   campaign  -> spend 3 moves on song quality / goodwill
 *   show      -> jury votes (you hand out your own points),
 *                then the televote, revealed last place to first
 *   results   -> placings, supporters, relationship shifts
 *
 * Memory: aff[voter][target] is how much `voter` likes `target`.
 * Points given are remembered by the receiver (gratitude) and the
 * giver (habit), and drift back to the neighbour baseline by
 * DECAY each season, so favours count for a few years.
 * ============================================================= */

/* ---------------- world data ---------------- */

const COUNTRIES = [
  { code: "SE", name: "Sweden", region: "nordic" },
  { code: "NO", name: "Norway", region: "nordic" },
  { code: "FI", name: "Finland", region: "nordic" },
  { code: "EE", name: "Estonia", region: "nordic" },
  { code: "LT", name: "Lithuania", region: "nordic" },
  { code: "GB", name: "United Kingdom", region: "west" },
  { code: "IE", name: "Ireland", region: "west" },
  { code: "FR", name: "France", region: "west" },
  { code: "BE", name: "Belgium", region: "west" },
  { code: "NL", name: "Netherlands", region: "west" },
  { code: "DE", name: "Germany", region: "west" },
  { code: "CH", name: "Switzerland", region: "west" },
  { code: "AT", name: "Austria", region: "west" },
  { code: "AU", name: "Australia", region: "west" },
  { code: "IT", name: "Italy", region: "south" },
  { code: "ES", name: "Spain", region: "south" },
  { code: "PT", name: "Portugal", region: "south" },
  { code: "GR", name: "Greece", region: "south" },
  { code: "CY", name: "Cyprus", region: "south" },
  { code: "IL", name: "Israel", region: "south" },
  { code: "UA", name: "Ukraine", region: "east" },
  { code: "PL", name: "Poland", region: "east" },
  { code: "RS", name: "Serbia", region: "east" },
  { code: "HR", name: "Croatia", region: "east" },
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
  "SE-NO SE-FI NO-FI FI-EE EE-LT LT-PL PL-UA PL-DE DE-AT DE-CH DE-NL " +
  "DE-BE DE-FR FR-BE FR-CH FR-IT FR-ES ES-PT IT-CH IT-AT IT-HR AT-CH " +
  "AT-HR NL-BE GB-IE GB-AU GR-CY CY-IL RS-HR AM-FR AM-GR AZ-UA"
).split(" ");

const RIVALS = [["AM", "AZ"]]; // never exchange points

const POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1];

const TUNING = {
  neighbourBase: 0.6, // starting goodwill between neighbours
  decay: 0.6, // share of remembered goodwill kept each new season
  gratitude: 0.55, // receiver's goodwill gain per 12 jury points
  habit: 0.2, // giver's goodwill gain per 12 jury points
  teleGratitude: 0.22, // receiver's gain per 12 televote points
  affMin: -1,
  affMax: 2.5,
  moves: 3,
  studioGain: 0.13,
  studioMax: 2,
  charmGain: 0.55,
  tourGain: 0.25,
};

const SAVE_KEY = "douze-points-career-v1";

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
    return c && c.player && byCode[c.player] && c.aff ? c : null;
  } catch (e) {
    return null;
  }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
}

/* ---------------- state ---------------- */

let career = null; // { player, season, aff, history, wins, lastGave, current }
let show = null;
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
    current: null,
  };
}

function startSeason() {
  if (career.season > 0) decayAff();
  career.season += 1;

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
    moves: TUNING.moves,
    studio: 0,
    startAff,
    log: [],
  };
  saveCareer();
}

/* ---------------- vote generation ---------------- */

function rankedFor(voter, mode) {
  const { quality } = career.current;
  const tele = mode === "tele";
  return CODES.filter((t) => t !== voter && !areRivals(voter, t))
    .map((t) => {
      const aff = career.aff[voter][t];
      const score = tele
        ? quality[t] * (0.5 + Math.random()) + 0.5 * aff + Math.random() * 0.4
        : quality[t] * (0.7 + Math.random() * 0.6) + 0.28 * aff + Math.random() * 0.22;
      return { code: t, score };
    })
    .sort((a, b) => b.score - a.score);
}

const toAwards = (ranked) =>
  ranked.slice(0, POINTS.length).map((e, i) => ({ code: e.code, points: POINTS[i] }));

function newShow() {
  const juryVotes = {};
  const teleVotes = {};
  const teleTotals = Object.fromEntries(CODES.map((c) => [c, 0]));
  for (const v of CODES) {
    if (v !== career.player) juryVotes[v] = toAwards(rankedFor(v, "jury"));
    teleVotes[v] = toAwards(rankedFor(v, "tele"));
    for (const a of teleVotes[v]) teleTotals[a.code] += a.points;
  }
  show = {
    phase: "idle", // idle | jury | tele | done
    juryVotes,
    teleVotes,
    teleTotals,
    voterOrder: shuffle(CODES),
    voterIndex: 0,
    subStep: 0,
    teleOrder: null,
    teleIndex: 0,
    scores: Object.fromEntries(CODES.map((c) => [c, { jury: 0, tele: 0, total: 0 }])),
    shown: Object.fromEntries(CODES.map((c) => [c, 0])), // displayed (tweened) totals
    waitingForPlayer: false,
  };
}

function standings() {
  return CODES.slice().sort((a, b) => {
    const sa = show.scores[a];
    const sb = show.scores[b];
    return sb.total - sa.total || sb.tele - sa.tele || nameOf(a).localeCompare(nameOf(b));
  });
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

/* ---------------- title ---------------- */

function renderTitle() {
  const saved = loadCareer();
  const actions = $("titleActions");
  actions.innerHTML = "";
  if (saved) {
    const btn = document.createElement("button");
    btn.className = "btn btn-primary";
    btn.type = "button";
    const needsNewSeason = !saved.current || saved.current.finished;
    btn.innerHTML = `Continue as ${esc(nameOf(saved.player))} &middot; Season ${saved.season + (needsNewSeason ? 1 : 0)}`;
    btn.addEventListener("click", () => {
      career = saved;
      if (needsNewSeason) startSeason();
      openCampaign();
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
  watch.textContent = "Just watch a show";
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
      <small>${n} ${n === 1 ? "neighbour" : "neighbours"} &middot; ${REGIONS[c.region]}</small></span>`;
    btn.addEventListener("click", () => {
      clearSave();
      newCareer(c.code);
      startSeason();
      openCampaign();
    });
    grid.appendChild(btn);
  }
  setStatus(["New career"]);
  showScreen("select");
}

/* ---------------- campaign ---------------- */

function bookiesRank() {
  const { quality, buzz } = career.current;
  const order = CODES.slice().sort((a, b) => quality[b] + buzz[b] - (quality[a] + buzz[a]));
  return order.indexOf(career.player) + 1;
}

function openCampaign() {
  const p = career.player;
  const charm = $("charmSelect");
  charm.innerHTML = CODES.filter((c) => c !== p && !areRivals(c, p))
    .map((c) => `<option value="${c}">${esc(nameOf(c))}</option>`)
    .join("");
  $("tourSelect").innerHTML = Object.entries(REGIONS)
    .map(([k, v]) => `<option value="${k}">${esc(v)}</option>`)
    .join("");
  // Default the charm target to someone just outside your inner circle.
  const target = CODES.filter((c) => c !== p && !areRivals(c, p)).sort(
    (a, b) => career.aff[b][p] - career.aff[a][p]
  )[5];
  if (target) charm.value = target;
  $("campaignLog").textContent = career.current.log.at(-1) || "";
  renderCampaign();
  showScreen("campaign");
}

function renderCampaign(bumped = []) {
  const p = career.player;
  const cur = career.current;
  const strength = clamp((cur.quality[p] - 0.15) / 1.26, 0, 1);
  const rank = bookiesRank();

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
          <div class="stat-value">${rank}<small>${ordinal(rank)}</small> favourite</div>
        </div>
        <div>
          <div class="stat-label">Contests won</div>
          <div class="stat-value">${career.wins}</div>
        </div>
        <div>
          <div class="stat-label">Best finish</div>
          <div class="stat-value">${bestFinish()}</div>
        </div>
      </div>
    </div>`;

  $("tokens").innerHTML = Array.from(
    { length: TUNING.moves },
    (_, i) => `<span class="token ${i < TUNING.moves - cur.moves ? "spent" : ""}"></span>`
  ).join("");

  $("actStudio").disabled = cur.moves === 0 || cur.studio >= TUNING.studioMax;
  $("actStudio").textContent = cur.studio >= TUNING.studioMax ? "Maxed out" : "Record";
  $("actCharm").disabled = cur.moves === 0;
  $("actTour").disabled = cur.moves === 0;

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
      const left = Math.min(zero, pos);
      const width = Math.abs(pos - zero);
      const tags = [isNeighbour(p, c) ? "neighbour" : "", areRivals(p, c) ? "rival" : ""].filter(Boolean).join(", ");
      return `<li class="gw-row ${bumped.includes(c) ? "bumped" : ""}">
        ${flag(c)}
        <span class="gw-name">${esc(nameOf(c))}${tags ? `<small>${tags}</small>` : ""}</span>
        <span class="gw-bar"><span class="${aff >= 0 ? "pos" : "neg"}" style="left:${left}%;width:${width}%"></span></span>
        <span class="gw-num">${goodwill(aff) > 0 ? "+" : ""}${goodwill(aff)}</span>
      </li>`;
    })
    .join("");

  setStatus([`Season ${career.season}`, { text: nameOf(p), cls: "you" }, { text: "Campaign" }]);
}

function bestFinish() {
  if (!career.history.length) return "–";
  const best = Math.min(...career.history.map((h) => h.place));
  return `${best}${ordinal(best)}`;
}

function campaignMove(fn) {
  const cur = career.current;
  if (cur.moves <= 0) return;
  const { message, bumped } = fn();
  cur.moves -= 1;
  cur.log.push(message);
  $("campaignLog").textContent = message;
  saveCareer();
  renderCampaign(bumped || []);
}

$("actStudio").addEventListener("click", () =>
  campaignMove(() => {
    const cur = career.current;
    cur.quality[career.player] += TUNING.studioGain;
    cur.studio += 1;
    return { message: "Back from the studio: the song sounds bigger." };
  })
);

$("actCharm").addEventListener("click", () =>
  campaignMove(() => {
    const c = $("charmSelect").value;
    bumpAff(c, career.player, TUNING.charmGain);
    return { message: `${nameOf(c)} loved the charm offensive.`, bumped: [c] };
  })
);

$("actTour").addEventListener("click", () =>
  campaignMove(() => {
    const r = $("tourSelect").value;
    const hit = CODES.filter((c) => byCode[c].region === r && c !== career.player);
    hit.forEach((c) => bumpAff(c, career.player, TUNING.tourGain));
    return { message: `The ${REGIONS[r]} tour played to ${hit.length} countries.`, bumped: hit };
  })
);

$("toFinal").addEventListener("click", () => startShow());

/* ---------------- spectate ---------------- */

function startSpectate() {
  newCareer(null);
  startSeason();
  startShow();
}

/* ---------------- board ---------------- */

const rowEls = {};

function buildBoard() {
  const board = $("board");
  board.innerHTML = "";
  for (const c of CODES) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `
      <span class="rank"><span class="rank-num"></span>${CROWN_SVG}</span>
      ${flag(c)}
      <span class="name"><span class="name-text">${esc(nameOf(c))}</span></span>
      <span class="move"></span>
      <span class="recv"></span>
      <span class="score">0</span>`;
    board.appendChild(row);
    rowEls[c] = row;
  }
}

function prepareBoard() {
  for (const c of CODES) {
    const row = rowEls[c];
    row.className = "row" + (c === career.player ? " is-you" : "");
    const name = row.querySelector(".name");
    name.querySelector(".you-tag")?.remove();
    if (c === career.player) name.insertAdjacentHTML("beforeend", `<span class="you-tag">You</span>`);
    row.querySelector(".score").textContent = "0";
    row.querySelector(".recv").className = "recv";
  }
  layoutBoard();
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
  const perCol = twoCols ? Math.ceil(CODES.length / 2) : CODES.length;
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
  for (const c of CODES) {
    const row = rowEls[c];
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
  $("votingCard").innerHTML = `
    <div class="card-idle">
      <p class="eyebrow">Grand Final &middot; Season ${career.season}</p>
      <h3>The lines are closed</h3>
      <p>${CODES.length} juries award 1&ndash;8, 10 and twelve points, then the
      televote is revealed from last place to first.</p>
      ${you ? `<p>When ${esc(nameOf(you))}'s jury comes up, you choose where your points go.</p>` : ""}
    </div>`;
}

function renderJuryCard(voter, awards) {
  const low = awards.filter((a) => a.points !== 12).sort((a, b) => a.points - b.points);
  $("votingCard").innerHTML = `
    <div class="voter-head">
      ${flag(voter, "flag-lg")}
      <span class="who">
        <small>Jury ${show.voterIndex + 1} of ${CODES.length}${voter === career.player ? " &middot; yours" : ""}</small>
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
      <p class="eyebrow">Televote &middot; ${show.teleIndex} of ${CODES.length}</p>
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

/* ---------------- the show ---------------- */

function startShow() {
  newShow();
  career.current.inShow = true;
  prepareBoard();
  renderIdleCard();
  $("btnNext").disabled = false;
  $("btnNext").textContent = "Start the vote";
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
  setStatus([
    `Season ${career.season}`,
    career.player ? { text: nameOf(career.player), cls: "you" } : "Spectating",
    phase,
  ]);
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
      rowEls[voter].classList.add("voting-now");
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
    rowEls[voter].classList.add("voting-now");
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
    if (show.voterIndex >= show.voterOrder.length) show.phase = "tele";
    updateShowStatus();
    return flight + 2000 * speed();
  }

  if (show.phase === "tele") {
    if (!show.teleOrder) {
      // Revealed from last place after the juries, up to the leader.
      show.teleOrder = standings().reverse();
      CODES.forEach((c) => rowEls[c].classList.add("tele-pending"));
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

function finishShow() {
  updateShowStatus();
  rememberVotes();
  setTimeout(showWinner, reducedMotion() ? 200 : 1300);
}

// Write this show's votes into long-term goodwill.
function rememberVotes() {
  const p = career.player;
  const gaveYou = {};
  for (const v of CODES) {
    for (const a of show.juryVotes[v]) {
      bumpAff(a.code, v, (TUNING.gratitude * a.points) / 12);
      bumpAff(v, a.code, (TUNING.habit * a.points) / 12);
      if (a.code === p) gaveYou[v] = (gaveYou[v] || 0) + a.points;
    }
    for (const a of show.teleVotes[v]) {
      bumpAff(a.code, v, (TUNING.teleGratitude * a.points) / 12);
      if (a.code === p) gaveYou[v] = (gaveYou[v] || 0) + a.points;
    }
  }

  const final = standings();
  const winner = final[0];
  show.final = final;
  show.gaveYou = gaveYou;

  if (p) {
    const place = final.indexOf(p) + 1;
    if (place === 1) career.wins += 1;
    career.history.push({
      season: career.season,
      place,
      points: show.scores[p].total,
      jury: show.scores[p].jury,
      tele: show.scores[p].tele,
      winner,
      winnerPoints: show.scores[winner].total,
    });
    career.lastGave = gaveYou;
    career.endAff = Object.fromEntries(CODES.filter((c) => c !== p).map((c) => [c, career.aff[c][p]]));
    career.lastShow = { final, scores: show.scores, gaveYou };
  }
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

  const eligible = CODES.filter((c) => c !== p && !areRivals(c, p)).sort((a, b) => ranks[a] - ranks[b]);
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
  picks = Object.fromEntries(toAwards(rankedFor(career.player, "jury")).map((a) => [a.code, a.points]));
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
  if (p) {
    const place = final.indexOf(p) + 1;
    $("winnerEyebrow").textContent = place === 1 ? "You won Eurovision" : `Season ${career.season} winner`;
    $("winnerYou").innerHTML =
      place === 1
        ? `<strong>${esc(nameOf(p))}</strong> hosts next year.`
        : `<strong>${esc(nameOf(p))}</strong> finished ${place}${ordinal(place)} with ${show.scores[p].total} points.`;
    $("winnerGo").textContent = "See the season results";
  } else {
    $("winnerEyebrow").textContent = "Winner";
    $("winnerYou").textContent = "Countries will remember tonight's votes in the next show.";
    $("winnerGo").textContent = "Watch the next show";
  }
  $("winner").hidden = false;
  $("winnerGo").focus();
  confetti(p && final[0] === p ? 260 : 160);
}

$("winnerGo").addEventListener("click", () => {
  $("winner").hidden = true;
  stopConfetti();
  if (career.player) openResults();
  else {
    startSeason();
    startShow();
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
  const warmer = shifts.slice(0, 5);

  // Who did you help? Your jury's 12 and 10 are owed back next year.
  const yourVotes = (show.juryVotes[p] || []).slice(0, 3);

  $("results").innerHTML = `
    <div class="res-hero">
      <div class="res-place ${won ? "won" : ""}">${h.place}<sup>${ordinal(h.place)}</sup></div>
      <div>
        <p class="eyebrow">Season ${career.season} &middot; ${esc(nameOf(p))}</p>
        <h2>${won ? "Champions of Europe" : h.place <= 5 ? "A top-five finish" : h.place <= 13 ? "Left side of the board" : "A tough night"}</h2>
        <p>${won ? "You won the contest." : `${esc(nameOf(h.winner))} won with ${h.winnerPoints} points.`}</p>
        <div class="res-split">
          <div><div class="stat-label">Total</div><div class="stat-value">${h.points}</div></div>
          <div><div class="stat-label">Jury</div><div class="stat-value jury">${h.jury}</div></div>
          <div><div class="stat-label">Televote</div><div class="stat-value tele">${h.tele}</div></div>
        </div>
      </div>
    </div>

    <div class="res-box">
      <h3>Your biggest supporters</h3>
      ${
        gave.length
          ? `<ul class="res-list">${gave
              .map(([c, pts]) => `<li>${flag(c)}<span>${esc(nameOf(c))}</span><span class="val">${pts}</span></li>`)
              .join("")}</ul>`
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
    </div>

    <div class="res-box history-wrap">
      <h3>Career</h3>
      <table class="history">
        <thead><tr><th>Season</th><th>Place</th><th>Points</th><th>Winner</th></tr></thead>
        <tbody>${career.history
          .slice()
          .reverse()
          .map(
            (r) => `<tr class="${r.place === 1 ? "win" : ""}">
              <td>${r.season}</td>
              <td class="place-cell">${r.place}${ordinal(r.place)}</td>
              <td>${r.points}</td>
              <td>${flag(r.winner)}${esc(nameOf(r.winner))} &middot; ${r.winnerPoints}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </div>

    <div class="res-actions">
      <button class="btn btn-ghost" type="button" id="resQuit">Back to title</button>
      <button class="btn btn-primary" type="button" id="resNext">Start season ${career.season + 1}</button>
    </div>`;

  $("resNext").addEventListener("click", () => {
    startSeason();
    openCampaign();
  });
  $("resQuit").addEventListener("click", renderTitle);

  setStatus([`Season ${career.season}`, { text: nameOf(p), cls: "you" }, { text: "Results" }]);
  showScreen("results");
  if (won) confetti(200);
}

/* ---------------- global wiring ---------------- */

$("homeBtn").addEventListener("click", () => {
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

buildBoard();
renderTitle();
