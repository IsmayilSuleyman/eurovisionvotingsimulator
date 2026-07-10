"use strict";

/* ============================================================
 * Eurovision Voting Simulator
 *
 * Phase 1 (jury):    every country's jury awards 1-8, 10 and 12
 *                    points; the low points land at once, the
 *                    douze points get their own announcement.
 * Phase 2 (televote): aggregated televote totals are revealed
 *                    country by country, from last place in the
 *                    jury standings up to first.
 * ============================================================ */

const COUNTRIES = [
  { code: "SE", name: "Sweden" },
  { code: "NO", name: "Norway" },
  { code: "FI", name: "Finland" },
  { code: "IT", name: "Italy" },
  { code: "ES", name: "Spain" },
  { code: "FR", name: "France" },
  { code: "DE", name: "Germany" },
  { code: "GB", name: "United Kingdom" },
  { code: "UA", name: "Ukraine" },
  { code: "PL", name: "Poland" },
  { code: "LT", name: "Lithuania" },
  { code: "EE", name: "Estonia" },
  { code: "NL", name: "Netherlands" },
  { code: "BE", name: "Belgium" },
  { code: "CH", name: "Switzerland" },
  { code: "AT", name: "Austria" },
  { code: "GR", name: "Greece" },
  { code: "CY", name: "Cyprus" },
  { code: "IL", name: "Israel" },
  { code: "AU", name: "Australia" },
  { code: "IE", name: "Ireland" },
  { code: "PT", name: "Portugal" },
  { code: "RS", name: "Serbia" },
  { code: "HR", name: "Croatia" },
  { code: "AM", name: "Armenia" },
  { code: "AZ", name: "Azerbaijan" },
];

// Loose "friendly voting" blocs: a small bonus when voter and
// entry share a bloc, a bigger one in the televote.
const BLOCS = {
  SE: "nordic", NO: "nordic", FI: "nordic",
  LT: "baltic", EE: "baltic",
  UA: "east", PL: "east",
  NL: "benelux", BE: "benelux",
  GR: "hellenic", CY: "hellenic",
  RS: "balkan", HR: "balkan",
  ES: "iberia", PT: "iberia",
};

// Pairs that never exchange points.
const RIVALS = [["AM", "AZ"]];

const JURY_POINTS = [12, 10, 8, 7, 6, 5, 4, 3, 2, 1];
const TWELVE_HOLD = 1.6; // extra dwell on douze-points steps, as a multiple of speed

/* ---------------- helpers ---------------- */

const flagEmoji = (code) =>
  [...code].map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join("");

const byCode = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const areRivals = (a, b) =>
  RIVALS.some(([x, y]) => (a === x && b === y) || (a === y && b === x));

const sameBloc = (a, b) => BLOCS[a] !== undefined && BLOCS[a] === BLOCS[b];

/* ---------------- vote generation ---------------- */

// Rank every other country for one voter and hand out 12,10,8...1.
function awardsFrom(voter, quality, blocBonus, noise) {
  const ranked = COUNTRIES
    .filter((c) => c.code !== voter && !areRivals(c.code, voter))
    .map((c) => ({
      code: c.code,
      score:
        quality[c.code] * (0.55 + Math.random() * 0.9) +
        (sameBloc(voter, c.code) ? blocBonus : 0) +
        Math.random() * noise,
    }))
    .sort((a, b) => b.score - a.score);

  return ranked
    .slice(0, JURY_POINTS.length)
    .map((e, i) => ({ code: e.code, points: JURY_POINTS[i] }));
}

function generateShow() {
  // Hidden song quality; the exponent skews the field so a few
  // entries clearly stand out, like a real contest year.
  const quality = {};
  for (const c of COUNTRIES) quality[c.code] = Math.pow(Math.random(), 1.4) + 0.15;

  const juryVotes = {};
  const televoteTotals = {};
  for (const c of COUNTRIES) televoteTotals[c.code] = 0;

  for (const voter of COUNTRIES) {
    juryVotes[voter.code] = awardsFrom(voter.code, quality, 0.15, 0.3);
    // Televote leans harder on blocs and is noisier than the juries.
    for (const award of awardsFrom(voter.code, quality, 0.35, 0.55)) {
      televoteTotals[award.code] += award.points;
    }
  }

  return { juryVotes, televoteTotals };
}

/* ---------------- state ---------------- */

const state = {
  phase: "idle", // idle | jury | tele | done
  juryVotes: null,
  televoteTotals: null,
  voterOrder: [],
  voterIndex: 0,
  subStep: 0, // 0 = low points, 1 = douze points
  teleOrder: [],
  teleIndex: 0,
  scores: {}, // code -> { jury, tele, total }
  auto: false,
  timer: null,
};

function resetState() {
  clearTimeout(state.timer);
  const { juryVotes, televoteTotals } = generateShow();
  Object.assign(state, {
    phase: "idle",
    juryVotes,
    televoteTotals,
    voterOrder: shuffle(COUNTRIES.map((c) => c.code)),
    voterIndex: 0,
    subStep: 0,
    teleOrder: [],
    teleIndex: 0,
    scores: Object.fromEntries(
      COUNTRIES.map((c) => [c.code, { jury: 0, tele: 0, total: 0 }])
    ),
    timer: null,
  });
}

function standings() {
  return COUNTRIES.map((c) => c.code).sort((a, b) => {
    const sa = state.scores[a];
    const sb = state.scores[b];
    return (
      sb.total - sa.total ||
      sb.tele - sa.tele ||
      byCode[a].name.localeCompare(byCode[b].name)
    );
  });
}

/* ---------------- DOM ---------------- */

const boardEl = document.getElementById("board");
const votingCard = document.getElementById("votingCard");
const phasePill = document.getElementById("phasePill");
const btnNext = document.getElementById("btnNext");
const btnAuto = document.getElementById("btnAuto");
const btnReset = document.getElementById("btnReset");
const speedSelect = document.getElementById("speedSelect");
const winnerOverlay = document.getElementById("winnerOverlay");

const rowEls = {};

function buildBoard() {
  boardEl.innerHTML = "";
  for (const c of COUNTRIES) {
    const row = document.createElement("div");
    row.className = "row";
    row.dataset.code = c.code;
    row.innerHTML = `
      <span class="rank"></span>
      <span class="flag">${flagEmoji(c.code)}</span>
      <span class="name">${c.name}</span>
      <span class="tele-done" title="Televote revealed">&#128250;</span>
      <span class="delta"></span>
      <span class="total">0</span>`;
    boardEl.appendChild(row);
    rowEls[c.code] = row;
  }
}

// Rows are absolutely positioned and moved with transforms so
// reordering animates via the CSS transition.
function layoutBoard() {
  const twoCols = window.innerWidth > 700;
  const perCol = twoCols ? Math.ceil(COUNTRIES.length / 2) : COUNTRIES.length;
  const styles = getComputedStyle(document.documentElement);
  const rowH = parseFloat(styles.getPropertyValue("--row-h"));
  const gap = parseFloat(styles.getPropertyValue("--row-gap"));
  const colW = boardEl.clientWidth / (twoCols ? 2 : 1);

  boardEl.style.height = `${perCol * (rowH + gap) - gap}px`;

  standings().forEach((code, i) => {
    const col = Math.floor(i / perCol);
    const rowIdx = i % perCol;
    const el = rowEls[code];
    el.style.width = `${colW - (twoCols ? 8 : 0)}px`;
    el.style.transform =
      `translate(${col * colW}px, ${rowIdx * (rowH + gap)}px)`;
    el.querySelector(".rank").textContent = i + 1;
    el.querySelector(".total").textContent = state.scores[code].total;
    el.classList.toggle("leader", i === 0 && state.scores[code].total > 0);
  });
}

function flashDelta(code, points, kind) {
  const el = rowEls[code].querySelector(".delta");
  el.textContent = `+${points}`;
  el.classList.toggle("tele-pts", kind === "tele");
  el.classList.remove("show");
  void el.offsetWidth; // restart the pop animation
  el.classList.add("show");
}

function clearRowHighlights() {
  for (const el of Object.values(rowEls)) {
    el.classList.remove("twelve", "tele-flash", "voting-now");
  }
}

/* ---------------- side panel rendering ---------------- */

function renderJuryCard(voterCode, revealTwelve) {
  const awards = state.juryVotes[voterCode];
  const low = awards.filter((a) => a.points !== 12);
  const twelve = awards.find((a) => a.points === 12);

  const lowItems = low
    .slice()
    .sort((a, b) => a.points - b.points)
    .map(
      (a) => `<li><span class="pts">${a.points}</span>
        ${flagEmoji(a.code)} ${byCode[a.code].name}</li>`
    )
    .join("");

  const twelveItem = revealTwelve
    ? `<li class="twelve-line"><span class="pts">12</span>
        ${flagEmoji(twelve.code)} <strong>${byCode[twelve.code].name}</strong></li>`
    : `<li class="twelve-line"><span class="pts">12</span>
        And the twelve points go to&hellip;</li>`;

  votingCard.innerHTML = `
    <div class="voter-head">
      <span class="flag">${flagEmoji(voterCode)}</span>
      <span class="who">
        <small>Jury ${state.voterIndex + 1} / ${COUNTRIES.length}</small>
        <strong>${byCode[voterCode].name}</strong>
      </span>
    </div>
    <ul class="award-list">${lowItems}${twelveItem}</ul>`;
}

function renderTeleCard(code, points) {
  votingCard.innerHTML = `
    <div class="voter-head">
      <span class="who">
        <small>Televote ${state.teleIndex} / ${COUNTRIES.length}</small>
        <strong>The public has voted&hellip;</strong>
      </span>
    </div>
    <div class="tele-announce">
      <div class="flag">${flagEmoji(code)}</div>
      <strong>${byCode[code].name}</strong>
      <div class="tele-num">+${points}</div>
      <p>televote points</p>
    </div>`;
}

function renderDoneCard(winnerCode) {
  votingCard.innerHTML = `
    <div class="tele-announce">
      <div class="flag">${flagEmoji(winnerCode)}</div>
      <strong>${byCode[winnerCode].name} wins!</strong>
      <div class="tele-num">${state.scores[winnerCode].total}</div>
      <p>points &middot; jury ${state.scores[winnerCode].jury}
         + televote ${state.scores[winnerCode].tele}</p>
    </div>`;
}

function setPhasePill() {
  const labels = {
    idle: ["Ready", ""],
    jury: ["Jury voting", "jury"],
    tele: ["Televote", "tele"],
    done: ["Final result", "done"],
  };
  const [text, cls] = labels[state.phase];
  phasePill.textContent = text;
  phasePill.className = `phase-pill ${cls}`;
}

/* ---------------- winner ---------------- */

function showWinner() {
  const winner = standings()[0];
  document.getElementById("winnerFlag").textContent = flagEmoji(winner);
  document.getElementById("winnerName").textContent = byCode[winner].name;
  document.getElementById("winnerPoints").textContent = state.scores[winner].total;
  winnerOverlay.hidden = false;
  renderDoneCard(winner);
  dropConfetti();
}

function dropConfetti() {
  const colors = ["#ff2d78", "#7c4dff", "#ffd166", "#4dd6ff", "#7bffb0"];
  for (let i = 0; i < 90; i++) {
    const bit = document.createElement("div");
    bit.className = "confetti";
    bit.style.left = `${Math.random() * 100}vw`;
    bit.style.background = colors[i % colors.length];
    bit.style.animationDuration = `${2.4 + Math.random() * 2.4}s`;
    bit.style.animationDelay = `${Math.random() * 1.6}s`;
    bit.style.transform = `rotate(${Math.random() * 360}deg)`;
    document.body.appendChild(bit);
    setTimeout(() => bit.remove(), 7000);
  }
}

/* ---------------- stepping through the show ---------------- */

// Advances the show by one beat. Returns a dwell multiplier so
// autoplay can linger on dramatic moments.
function step() {
  clearRowHighlights();

  if (state.phase === "idle") {
    state.phase = "jury";
    btnNext.textContent = "Next";
  }

  if (state.phase === "jury") {
    const voter = state.voterOrder[state.voterIndex];
    const awards = state.juryVotes[voter];
    rowEls[voter].classList.add("voting-now");

    if (state.subStep === 0) {
      for (const a of awards) {
        if (a.points === 12) continue;
        state.scores[a.code].jury += a.points;
        state.scores[a.code].total += a.points;
        flashDelta(a.code, a.points, "jury");
      }
      renderJuryCard(voter, false);
      state.subStep = 1;
      layoutBoard();
      setPhasePill();
      return 1;
    }

    const twelve = awards.find((a) => a.points === 12);
    state.scores[twelve.code].jury += 12;
    state.scores[twelve.code].total += 12;
    flashDelta(twelve.code, 12, "jury");
    rowEls[twelve.code].classList.add("twelve");
    renderJuryCard(voter, true);

    state.subStep = 0;
    state.voterIndex++;
    if (state.voterIndex >= state.voterOrder.length) {
      state.phase = "tele";
      // Televote is revealed from last place in the jury vote upward.
      state.teleOrder = standings().reverse();
      state.teleIndex = 0;
    }
    layoutBoard();
    setPhasePill();
    return TWELVE_HOLD;
  }

  if (state.phase === "tele") {
    const code = state.teleOrder[state.teleIndex];
    const points = state.televoteTotals[code];
    state.scores[code].tele += points;
    state.scores[code].total += points;
    state.teleIndex++;

    flashDelta(code, points, "tele");
    rowEls[code].classList.add("tele-flash", "revealed");
    renderTeleCard(code, points);

    if (state.teleIndex >= state.teleOrder.length) {
      state.phase = "done";
      layoutBoard();
      setPhasePill();
      stopAuto();
      btnNext.disabled = true;
      setTimeout(showWinner, 900);
      return 1;
    }
    layoutBoard();
    setPhasePill();
    return state.teleIndex > state.teleOrder.length - 4 ? TWELVE_HOLD : 1;
  }

  return 1;
}

/* ---------------- autoplay & controls ---------------- */

function scheduleAuto(dwell) {
  clearTimeout(state.timer);
  if (!state.auto || state.phase === "done") return;
  state.timer = setTimeout(() => {
    const d = step();
    scheduleAuto(d);
  }, Number(speedSelect.value) * dwell);
}

function stopAuto() {
  state.auto = false;
  clearTimeout(state.timer);
  btnAuto.textContent = "Autoplay: off";
  btnAuto.setAttribute("aria-pressed", "false");
}

function startAuto() {
  if (state.phase === "done") return;
  state.auto = true;
  btnAuto.textContent = "Autoplay: on";
  btnAuto.setAttribute("aria-pressed", "true");
  scheduleAuto(0.01); // first beat almost immediately
}

function onNext() {
  if (state.phase === "done") return;
  stopAuto();
  step();
}

function onReset() {
  stopAuto();
  winnerOverlay.hidden = true;
  resetState();
  clearRowHighlights();
  for (const el of Object.values(rowEls)) el.classList.remove("revealed");
  btnNext.disabled = false;
  btnNext.textContent = "Start";
  votingCard.innerHTML = `
    <p class="voting-idle">
      Press <strong>Start</strong> to open the voting.<br />
      Each country's jury awards 1&#8211;8, 10 and the famous
      <em>douze points</em>. Then the televote is revealed from
      last place to first&hellip;
    </p>`;
  layoutBoard();
  setPhasePill();
}

btnNext.addEventListener("click", onNext);
btnReset.addEventListener("click", onReset);
btnAuto.addEventListener("click", () => (state.auto ? stopAuto() : startAuto()));
document.getElementById("btnAgain").addEventListener("click", onReset);

document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "SELECT") return;
  if (e.code === "Space" || e.code === "Enter") {
    e.preventDefault();
    onNext();
  } else if (e.key === "a" || e.key === "A") {
    state.auto ? stopAuto() : startAuto();
  } else if (e.key === "r" || e.key === "R") {
    onReset();
  }
});

window.addEventListener("resize", layoutBoard);

/* ---------------- boot ---------------- */

buildBoard();
resetState();
layoutBoard();
setPhasePill();
