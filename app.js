'use strict';
/* =========================================================================
   Darten – Darts-Zähler (301 / 501 / Cricket), Statistik und Training.
   Alle Daten liegen im localStorage des Geräts.
   ========================================================================= */

const STORE = 'darten-data-v1';
const CUR = 'darten-current-v1';
const CRICKET = [20, 19, 18, 17, 16, 15, 25];
const ATC_TARGETS = [...Array.from({ length: 20 }, (_, i) => String(i + 1)), 'Bull'];
const DBL_TARGETS = [...Array.from({ length: 20 }, (_, i) => 'D' + (i + 1)), 'Bull'];
const TRAININGS = {
  atc:   { name: 'Around the Clock', desc: '1 bis 20 und Bull der Reihe nach – so wenig Darts wie möglich.',
           unit: 'Darts', lowerIsBetter: true, fmt: v => Math.round(v) + ' Darts' },
  dbl:   { name: 'Doppel-Training', desc: 'Je 3 Darts auf D1 bis D20 und Bull – Trefferquote.',
           unit: '%', fmt: v => v.toFixed(1) + ' %' },
  score: { name: 'Scoring', desc: '10 Aufnahmen auf die 20 – 3-Dart-Durchschnitt.',
           unit: 'Ø', fmt: v => 'Ø ' + v.toFixed(1) }
};

/* ---------- Zustand ---------- */
let db = loadDb();
let view = { name: 'home' };
let game = null, undo = [];
let training = null, tUndo = [];
let mod = 1;                                   // 1 = Single, 2 = Double, 3 = Triple
let setup = { type: '501', doubleOut: true, players: [] };
let tSetup = { pid: null, mode: 'atc' };
try {
  const c = JSON.parse(localStorage.getItem(CUR));
  if (c) { game = c.game || null; undo = c.undo || []; training = c.training || null; tUndo = c.tUndo || []; }
} catch (e) { /* ignorieren */ }

function loadDb() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE));
    if (d && Array.isArray(d.players)) return Object.assign({ players: [], games: [], trainings: [] }, d);
  } catch (e) { /* ignorieren */ }
  return { players: [], games: [], trainings: [] };
}
const saveDb = () => localStorage.setItem(STORE, JSON.stringify(db));
const saveCur = () => localStorage.setItem(CUR, JSON.stringify({ game, undo: undo.slice(-40), training, tUndo: tUndo.slice(-40) }));

/* ---------- Helfer ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = a => a.reduce((x, y) => x + y, 0);
const f1 = v => (Math.round(v * 10) / 10).toFixed(1);
const fmtDate = ts => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
const fmtTime = ts => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
function pname(id, fallback) {
  const p = db.players.find(p => p.id === id);
  return p ? p.name : (fallback || 'Gelöschter Spieler');
}
const dartVal = d => d.s * d.m;
const dartLabel = d => d.s === 0 ? '0' : d.s === 25 ? (d.m === 2 ? 'Bull' : '25') : (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.s;
const gameTitle = g => g.type === 'cricket' ? 'Cricket' : g.type + (g.doubleOut ? ' Double-Out' : '');

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1700);
}
function vibrate(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* egal */ } }

function addPlayer(name) {
  name = name.trim();
  if (!name) return null;
  if (db.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { toast('Name gibt es schon'); return null; }
  const p = { id: uid(), name, created: Date.now() };
  db.players.push(p); saveDb();
  return p;
}

/* ---------- Checkout-Vorschläge (Double-Out) ---------- */
const DBL_PREF = [20, 16, 8, 18, 12, 10, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
const SEGS = (() => {
  const a = [];
  for (let n = 20; n >= 1; n--) a.push({ v: 3 * n, l: 'T' + n });
  a.push({ v: 25, l: '25' }, { v: 50, l: 'Bull' });
  for (let n = 20; n >= 1; n--) a.push({ v: n, l: String(n) });
  for (let n = 20; n >= 1; n--) a.push({ v: 2 * n, l: 'D' + n });
  return a;
})();
function finishDouble(v) {
  if (v === 50) return { l: 'Bull', r: 9 };
  if (v >= 2 && v <= 40 && v % 2 === 0) return { l: 'D' + v / 2, r: DBL_PREF.indexOf(v / 2) };
  return null;
}
function checkout(score, darts) {
  if (score < 2 || score > 170 || darts < 1) return null;
  const one = finishDouble(score);
  if (one) return one.l;
  if (darts < 2) return null;
  let best = null;
  SEGS.forEach((a, i) => {
    const f = finishDouble(score - a.v);
    if (f) { const sc = f.r * 1000 + i; if (!best || sc < best.sc) best = { sc, l: a.l + ' · ' + f.l }; }
  });
  if (best || darts < 3) return best ? best.l : null;
  SEGS.forEach((a, i) => SEGS.forEach((b, j) => {
    const f = finishDouble(score - a.v - b.v);
    if (f) { const sc = f.r * 100000 + i * 100 + j; if (!best || sc < best.sc) best = { sc, l: a.l + ' · ' + b.l + ' · ' + f.l }; }
  }));
  return best ? best.l : null;
}

/* ---------- Spiel-Logik ---------- */
function newGame(type, doubleOut, pids) {
  return {
    id: uid(), type, doubleOut: type !== 'cricket' && doubleOut, start: Date.now(),
    cur: 0, round: 1, turn: [], finished: false, winner: null,
    p: pids.map(pid => type === 'cricket'
      ? { pid, marks: { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 }, points: 0, darts: 0, markCount: 0, turns: [] }
      : { pid, score: +type, turnStart: +type, darts: 0, turns: [] })
  };
}
function pushUndo() { undo.push(JSON.stringify(game)); if (undo.length > 60) undo.shift(); }

function endTurn() {
  const g = game;
  g.turn = [];
  g.cur = (g.cur + 1) % g.p.length;
  if (g.cur === 0) g.round++;
  const P = g.p[g.cur];
  if (g.type !== 'cricket') P.turnStart = P.score;
}

function dartX01(seg, m) {
  const g = game, P = g.p[g.cur];
  const d = { s: seg, m };
  g.turn.push(d); P.darts++;
  const ns = P.score - dartVal(d);
  if (ns < 0 || (g.doubleOut && ns === 1) || (ns === 0 && g.doubleOut && m !== 2)) {
    P.turns.push({ d: g.turn, pts: 0, bust: true });
    P.score = P.turnStart;
    endTurn();
    toast('Überworfen!'); vibrate([60, 40, 60]);
  } else if (ns === 0) {
    P.score = 0;
    P.turns.push({ d: g.turn, pts: P.turnStart });
    g.turn = [];
    finishGame(P.pid);
  } else {
    P.score = ns;
    if (g.turn.length === 3) { P.turns.push({ d: g.turn, pts: P.turnStart - ns }); endTurn(); }
  }
}

function dartCricket(seg, m) {
  const g = game, P = g.p[g.cur];
  g.turn.push({ s: seg, m }); P.darts++;
  if (CRICKET.includes(seg)) {
    const prev = P.marks[seg];
    P.marks[seg] += m; P.markCount += m;
    const extra = prev >= 3 ? m : Math.max(0, prev + m - 3);
    if (extra > 0 && g.p.some(o => o !== P && o.marks[seg] < 3)) P.points += extra * seg;
  }
  const allClosed = CRICKET.every(t => P.marks[t] >= 3);
  if (allClosed && g.p.every(o => o === P || P.points >= o.points)) {
    P.turns.push({ d: g.turn }); g.turn = [];
    finishGame(P.pid);
  } else if (g.turn.length === 3) {
    P.turns.push({ d: g.turn }); endTurn();
  }
}

function throwDart(seg, m) {
  if (!game || game.finished) return;
  if (seg === 0) m = 1;
  if (seg === 25 && m === 3) return;
  pushUndo();
  (game.type === 'cricket' ? dartCricket : dartX01)(seg, m);
  mod = 1;
  saveCur(); render();
}

function restMiss() {
  if (!game || game.finished) return;
  pushUndo();
  const startCur = game.cur;
  const fn = game.type === 'cricket' ? dartCricket : dartX01;
  while (!game.finished && game.cur === startCur) fn(0, 1);
  mod = 1; saveCur(); render();
}

function resultOf(g, P) {
  if (g.type === 'cricket') {
    return { pid: P.pid, name: pname(P.pid), darts: P.darts, marks: P.markCount,
      mpr: P.darts ? P.markCount / P.darts * 3 : 0, points: P.points,
      closed: CRICKET.filter(t => P.marks[t] >= 3).length };
  }
  const pts = +g.type - P.score;
  const tp = P.turns.map(t => t.pts);
  const first = P.turns.slice(0, 3);
  const firstDarts = sum(first.map(t => t.d.length));
  return {
    pid: P.pid, name: pname(P.pid), darts: P.darts, points: pts, rest: P.score,
    avg: P.darts ? pts / P.darts * 3 : 0,
    first9: firstDarts ? sum(first.map(t => t.pts)) / firstDarts * 3 : 0,
    best: tp.length ? Math.max(...tp) : 0,
    c100: tp.filter(x => x >= 100 && x < 140).length,
    c140: tp.filter(x => x >= 140 && x < 180).length,
    c180: tp.filter(x => x === 180).length,
    checkout: P.score === 0 && P.turns.length ? P.turns[P.turns.length - 1].pts : 0
  };
}

function finishGame(pid) {
  const g = game;
  g.finished = true; g.winner = pid; g.end = Date.now();
  db.games.push({
    id: g.id, type: g.type, date: g.start, end: g.end, doubleOut: g.doubleOut, winner: pid,
    players: g.p.map(P => P.pid), results: g.p.map(P => resultOf(g, P))
  });
  saveDb();
  vibrate(200);
}

function doUndo() {
  if (!undo.length) { toast('Nichts zum Zurücknehmen'); return; }
  if (game && game.finished) { db.games = db.games.filter(x => x.id !== game.id); saveDb(); }
  game = JSON.parse(undo.pop());
  mod = 1; saveCur(); render();
}

/* ---------- Training-Logik ---------- */
function startTraining() {
  const { pid, mode } = tSetup;
  training = { id: uid(), pid, mode, start: Date.now(), darts: 0, done: false };
  if (mode === 'atc') Object.assign(training, { idx: 0 });
  if (mode === 'dbl') Object.assign(training, { idx: 0, k: 0, hits: Array(21).fill(0) });
  if (mode === 'score') Object.assign(training, { turns: [], input: '' });
  tUndo = []; saveCur();
  go('training');
}
function tPush() { tUndo.push(JSON.stringify(training)); if (tUndo.length > 80) tUndo.shift(); }
function tHit(hit) {
  const t = training; if (!t || t.done) return;
  tPush(); t.darts++;
  if (t.mode === 'atc') {
    if (hit) { t.idx++; if (t.idx >= ATC_TARGETS.length) t.done = true; }
  } else if (t.mode === 'dbl') {
    if (hit) t.hits[t.idx]++;
    t.k++;
    if (t.k === 3) { t.k = 0; t.idx++; if (t.idx >= DBL_TARGETS.length) t.done = true; }
  }
  vibrate(hit ? 30 : 10);
  saveCur(); render();
}
const IMPOSSIBLE = [163, 166, 169, 172, 173, 175, 176, 178, 179];
function tScore(v) {
  const t = training; if (!t || t.done) return;
  if (isNaN(v) || v < 0 || v > 180 || IMPOSSIBLE.includes(v)) { toast('Ungültige Punktzahl'); return; }
  tPush();
  t.turns.push(v); t.darts += 3; t.input = '';
  if (t.turns.length >= 10) t.done = true;
  saveCur(); render();
}
function tResult(t) {
  if (t.mode === 'atc') return t.darts;
  if (t.mode === 'dbl') return sum(t.hits) / (DBL_TARGETS.length * 3) * 100;
  return t.turns.length ? sum(t.turns) / t.turns.length : 0;
}
function saveTraining() {
  const t = training;
  const note = (document.getElementById('tnote') || {}).value || '';
  const details = t.mode === 'dbl' ? { hits: t.hits } : t.mode === 'score' ? { turns: t.turns } : {};
  db.trainings.push({ id: t.id, pid: t.pid, mode: t.mode, date: t.start, darts: t.darts, result: tResult(t), details, note: note.trim() });
  saveDb();
  training = null; tUndo = []; saveCur();
  toast('Training gespeichert');
  go('thist', { pid: t.pid });
}

/* ---------- Diagramm ---------- */
function chart(vals, fmt = f1) {
  if (vals.length < 2) return '<p class="muted small">Der Verlauf erscheint ab 2 Einträgen.</p>';
  const W = 320, H = 130, L = 40, R = 10, T = 12, B = 14;
  let mn = Math.min(...vals), mx = Math.max(...vals);
  if (mn === mx) { mn -= 1; mx += 1; }
  const x = i => L + i * (W - L - R) / (vals.length - 1);
  const y = v => T + (mx - v) / (mx - mn) * (H - T - B);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    <line class="gl" x1="${L}" x2="${W - R}" y1="${y(mx)}" y2="${y(mx)}"/>
    <line class="gl" x1="${L}" x2="${W - R}" y1="${y(mn)}" y2="${y(mn)}"/>
    <text x="2" y="${y(mx) + 4}">${fmt(mx)}</text><text x="2" y="${y(mn) + 4}">${fmt(mn)}</text>
    <polyline points="${pts}" fill="none" stroke="#e63946" stroke-width="2.5" stroke-linejoin="round"/>
    ${vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.2" fill="#e63946"/>`).join('')}
  </svg>`;
}
const stat = (val, label) => `<div class="stat"><b>${val}</b><span>${label}</span></div>`;

/* ---------- Navigation ---------- */
function go(name, params = {}) {
  view = Object.assign({ name }, params);
  history.pushState(view, '');
  mod = 1;
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', e => { view = e.state || { name: 'home' }; mod = 1; render(); });
history.replaceState(view, '');

const head = (title, right = '') =>
  `<header class="top"><button class="icon" data-a="back" aria-label="Zurück">‹</button><h1>${title}</h1>${right}</header>`;

/* ---------- Ansichten ---------- */
const views = {};

views.home = () => `
  <header class="top"><h1>🎯 Darten</h1></header>
  <main class="stack">
    ${game && !game.finished ? `<button class="btn big accent" data-a="nav" data-v="game">▶ Spiel fortsetzen
      <small>${gameTitle(game)} · ${game.p.map(P => esc(pname(P.pid))).join(', ')}</small></button>` : ''}
    ${training ? `<button class="btn big accent" data-a="nav" data-v="training">▶ Training fortsetzen
      <small>${TRAININGS[training.mode].name} · ${esc(pname(training.pid))}</small></button>` : ''}
    <button class="btn big" data-a="nav" data-v="setup">Neues Spiel<small>301 · 501 · Cricket · 1–4 Spieler</small></button>
    <button class="btn big" data-a="nav" data-v="tsetup">Training<small>Üben und Fortschritt dokumentieren</small></button>
    <button class="btn big" data-a="nav" data-v="players">Spieler &amp; Statistik<small>Historie und Auswertung</small></button>
    <button class="btn" data-a="nav" data-v="data">Daten sichern / wiederherstellen</button>
  </main>`;

function playerChips(selected, action, numbered) {
  if (!db.players.length) return '<p class="muted">Noch keine Spieler – lege unten einen an.</p>';
  return `<div class="chips">${db.players.map(p => {
    const i = selected.indexOf(p.id);
    return `<button class="chip ${i >= 0 ? 'on' : ''}" data-a="${action}" data-v="${p.id}">${numbered && i >= 0 ? `<b>${i + 1}</b>` : ''}${esc(p.name)}</button>`;
  }).join('')}</div>`;
}
const addForm = ctx => `<form class="add" data-f="addplayer" data-ctx="${ctx}">
  <input type="text" name="n" placeholder="Neuer Spieler" maxlength="20" autocomplete="off">
  <button class="btn inline green">+ Anlegen</button></form>`;

views.setup = () => `
  ${head('Neues Spiel')}
  <section class="card"><h3>Spiel</h3>
    <div class="seg">${['301', '501', 'cricket'].map(t =>
      `<button data-a="stype" data-v="${t}" class="${setup.type === t ? 'on' : ''}">${t === 'cricket' ? 'Cricket' : t}</button>`).join('')}</div>
    ${setup.type !== 'cricket' ? `<label class="check"><input type="checkbox" data-c="sdo" ${setup.doubleOut ? 'checked' : ''}> Double-Out (mit einem Doppel beenden)</label>` : ''}
  </section>
  <section class="card"><h3>Spieler (${setup.players.length}/4)</h3>
    <p class="muted small">Die Reihenfolge beim Antippen ist die Wurfreihenfolge.</p>
    ${playerChips(setup.players, 'spl', true)}
    ${addForm('setup')}
  </section>
  <button class="btn big accent center" data-a="start" ${setup.players.length ? '' : 'disabled'}>Spiel starten</button>`;

function x01View(g) {
  const P = g.p[g.cur];
  const turnSum = sum(g.turn.map(dartVal));
  const co = !g.finished && g.doubleOut ? checkout(P.score, 3 - g.turn.length) : null;
  return `
  ${head(gameTitle(g), '<button class="icon" data-a="abort">Ende</button>')}
  <div class="players n${g.p.length}">${g.p.map((Q, i) => {
    const pts = +g.type - Q.score;
    const last = Q.turns.length ? Q.turns[Q.turns.length - 1] : null;
    return `<div class="pcard ${i === g.cur && !g.finished ? 'active' : ''}">
      <div class="pn">${g.winner === Q.pid ? '🏆 ' : ''}${esc(pname(Q.pid))}</div>
      <div class="score">${Q.score}</div>
      <div class="meta">Ø ${Q.darts ? f1(pts / Q.darts * 3) : '–'} · Letzte ${last ? (last.bust ? 'Bust' : last.pts) : '–'}</div></div>`;
  }).join('')}</div>
  ${g.finished ? finishedView(g) : `
  <div class="turnbar"><span>Runde ${g.round}</span>
    <span class="darts">${[0, 1, 2].map(i => `<i>${g.turn[i] ? dartLabel(g.turn[i]) : '–'}</i>`).join('')}</span>
    <span class="sum">${turnSum}</span></div>
  <div class="co">${co ? '🎯 ' + co : ''}</div>
  ${keypad(false)}`}`;
}

function markSym(n) { return n <= 0 ? '' : n === 1 ? '/' : n === 2 ? '✕' : '⊗'; }
function cricketView(g) {
  return `
  ${head('Cricket', '<button class="icon" data-a="abort">Ende</button>')}
  <table class="cboard"><thead><tr><th></th>${g.p.map((Q, i) =>
    `<th class="${i === g.cur && !g.finished ? 'cur' : ''}">${g.winner === Q.pid ? '🏆 ' : ''}${esc(pname(Q.pid))}<span class="pts">${Q.points}</span></th>`).join('')}</tr></thead>
  <tbody>${CRICKET.map(t => `<tr class="${g.p.every(Q => Q.marks[t] >= 3) ? 'dead' : ''}"><th>${t === 25 ? 'Bull' : t}</th>${g.p.map((Q, i) =>
    `<td class="mk ${i === g.cur && !g.finished ? 'cur' : ''}">${markSym(Q.marks[t])}</td>`).join('')}</tr>`).join('')}
  <tr><th class="small">MPR</th>${g.p.map((Q, i) => `<td class="small ${i === g.cur && !g.finished ? 'cur' : ''}">${Q.darts ? f1(Q.markCount / Q.darts * 3) : '–'}</td>`).join('')}</tr>
  </tbody></table>
  ${g.finished ? finishedView(g) : `
  <div class="turnbar"><span>Runde ${g.round}</span>
    <span class="darts">${[0, 1, 2].map(i => `<i>${g.turn[i] ? dartLabel(g.turn[i]) : '–'}</i>`).join('')}</span><span></span></div>
  ${keypad(true)}`}`;
}

function keypad(cricket) {
  const pre = mod === 2 ? 'D' : mod === 3 ? 'T' : '';
  const nums = cricket ? [20, 19, 18, 17, 16, 15] : Array.from({ length: 20 }, (_, i) => i + 1);
  return `
  <div class="mods">
    <button data-a="mod" data-v="2" class="${mod === 2 ? 'on' : ''}">Double</button>
    <button data-a="mod" data-v="3" class="${mod === 3 ? 'on' : ''}">Triple</button>
    <button data-a="undo" class="undo">↶ Zurück</button>
  </div>
  <div class="pad ${cricket ? 'c4' : ''}">
    ${nums.map(n => `<button data-a="dart" data-v="${n}">${pre}${n}</button>`).join('')}
    <button data-a="dart" data-v="25" ${mod === 3 ? 'disabled' : ''}>${mod === 2 ? 'Bull' : '25'}</button>
    <button data-a="dart" data-v="0" class="miss">0</button>
    <button data-a="restmiss" class="miss ${cricket ? 'w4' : 'w3'}">Rest daneben</button>
  </div>`;
}

function finishedView(g) {
  const rec = db.games.find(x => x.id === g.id);
  const rs = rec ? rec.results : [];
  const table = g.type === 'cricket'
    ? `<table class="res"><tr><th>Spieler</th><th>Punkte</th><th>MPR</th><th>Darts</th></tr>
       ${rs.map(r => `<tr><td>${esc(r.name)}</td><td>${r.points}</td><td>${f1(r.mpr)}</td><td>${r.darts}</td></tr>`).join('')}</table>`
    : `<table class="res"><tr><th>Spieler</th><th>Ø</th><th>Beste</th><th>Darts</th><th>Rest</th></tr>
       ${rs.map(r => `<tr><td>${esc(r.name)}</td><td>${f1(r.avg)}</td><td>${r.best}</td><td>${r.darts}</td><td>${r.rest}</td></tr>`).join('')}</table>`;
  return `<section class="card" style="margin-top:12px">
    <h2>🏆 ${esc(pname(g.winner))} ${g.p.length > 1 ? 'gewinnt!' : 'ist fertig!'}</h2>
    ${table}
    ${g.type !== 'cricket' && rs.find(r => r.pid === g.winner) ? `<p class="muted small">Finish: ${rs.find(r => r.pid === g.winner).checkout} · ${rs.find(r => r.pid === g.winner).darts} Darts</p>` : ''}
    <div class="stack" style="margin-top:12px">
      <button class="btn accent center" data-a="rematch">Revanche</button>
      <div class="row2"><button class="btn center ghost" data-a="undo">↶ Letzter Wurf</button>
      <button class="btn center" data-a="closegame">Fertig</button></div>
    </div></section>`;
}

views.game = () => {
  if (!game) return views.home();
  return game.type === 'cricket' ? cricketView(game) : x01View(game);
};

/* --- Spieler & Statistik --- */
function gamesOf(id) { return db.games.filter(g => g.players.includes(id)).sort((a, b) => b.date - a.date); }
const resOf = (g, id) => g.results.find(r => r.pid === id);

views.players = () => `
  ${head('Spieler & Statistik')}
  <section class="card"><h3>Spieler</h3>
    ${db.players.length ? `<div class="list">${db.players.map(p => {
      const gs = gamesOf(p.id), x = gs.filter(g => g.type !== 'cricket');
      const multi = gs.filter(g => g.players.length > 1);
      const pts = sum(x.map(g => resOf(g, p.id).points)), darts = sum(x.map(g => resOf(g, p.id).darts));
      return `<button class="item" data-a="player" data-v="${p.id}"><span><b>${esc(p.name)}</b><br>
        <span class="muted small">${gs.length} Spiele · ${multi.filter(g => g.winner === p.id).length}/${multi.length} Siege · Ø ${darts ? f1(pts / darts * 3) : '–'}</span></span><span>›</span></button>`;
    }).join('')}</div>` : '<p class="muted">Noch keine Spieler angelegt.</p>'}
    ${addForm('players')}
  </section>`;

views.player = () => {
  const p = db.players.find(p => p.id === view.pid);
  if (!p) return views.players();
  const id = p.id, gs = gamesOf(id);
  const x = gs.filter(g => g.type !== 'cricket'), c = gs.filter(g => g.type === 'cricket');
  const multi = gs.filter(g => g.players.length > 1), wins = multi.filter(g => g.winner === id).length;
  const xr = x.map(g => resOf(g, id)), cr = c.map(g => resOf(g, id));
  const totalAvg = sum(xr.map(r => r.darts)) ? sum(xr.map(r => r.points)) / sum(xr.map(r => r.darts)) * 3 : 0;
  const finished = x.filter(g => resOf(g, id).rest === 0).map(g => resOf(g, id));
  const ts = db.trainings.filter(t => t.pid === id);

  return `
  ${head(esc(p.name), '<button class="icon" data-a="rename">✎</button>')}
  <section class="card"><h3>Übersicht</h3><div class="stats">
    ${stat(gs.length, 'Spiele')}${stat(multi.length ? wins + '/' + multi.length : '–', 'Siege')}
    ${stat(multi.length ? Math.round(wins / multi.length * 100) + ' %' : '–', 'Siegquote')}
  </div></section>

  <section class="card"><h3>301 / 501</h3>${xr.length ? `<div class="stats">
    ${stat(f1(totalAvg), 'Ø 3 Darts')}${stat(f1(Math.max(...xr.map(r => r.avg))), 'Bester Ø')}
    ${stat(f1(sum(xr.map(r => r.first9)) / xr.length), 'Ø erste 9')}
    ${stat(Math.max(...xr.map(r => r.best)), 'Höchste Aufn.')}${stat(Math.max(0, ...xr.map(r => r.checkout)) || '–', 'Höchstes Finish')}
    ${stat(finished.length ? f1(sum(finished.map(r => r.darts)) / finished.length) : '–', 'Ø Darts/Leg')}
    ${stat(sum(xr.map(r => r.c180)), '180er')}${stat(sum(xr.map(r => r.c140)), '140+')}${stat(sum(xr.map(r => r.c100)), '100+')}
    </div><p class="muted small" style="margin-top:10px">Verlauf 3-Dart-Durchschnitt</p>${chart(xr.slice(0, 30).reverse().map(r => r.avg))}`
    : '<p class="muted">Noch keine Spiele.</p>'}</section>

  <section class="card"><h3>Cricket</h3>${cr.length ? `<div class="stats">
    ${stat(cr.length, 'Spiele')}${stat(f1(sum(cr.map(r => r.marks)) / sum(cr.map(r => r.darts)) * 3), 'Ø MPR')}
    ${stat(f1(Math.max(...cr.map(r => r.mpr))), 'Bestes MPR')}
    </div><p class="muted small" style="margin-top:10px">Verlauf Marks pro Runde</p>${chart(cr.slice(0, 30).reverse().map(r => r.mpr))}`
    : '<p class="muted">Noch keine Spiele.</p>'}</section>

  <section class="card"><h3>Training</h3>
    ${ts.length ? `<div class="list">${Object.keys(TRAININGS).filter(m => ts.some(t => t.mode === m)).map(m => {
      const tm = ts.filter(t => t.mode === m), M = TRAININGS[m];
      const best = M.lowerIsBetter ? Math.min(...tm.map(t => t.result)) : Math.max(...tm.map(t => t.result));
      return `<div class="item"><span>${M.name}<br><span class="muted small">${tm.length}× · Bestwert ${M.fmt(best)}</span></span></div>`;
    }).join('')}</div>` : '<p class="muted">Noch kein Training.</p>'}
    <button class="btn center" style="margin-top:10px" data-a="thist" data-v="${id}">Trainings-Historie</button>
  </section>

  <section class="card"><h3>Letzte Spiele</h3>
    ${gs.length ? `<div class="list">${gs.slice(0, 30).map(g => {
      const r = resOf(g, id);
      const others = g.results.filter(o => o.pid !== id).map(o => esc(pname(o.pid, o.name))).join(', ');
      const info = g.type === 'cricket' ? `MPR ${f1(r.mpr)} · ${r.points} Pkt` : `Ø ${f1(r.avg)}${r.rest === 0 ? ' · Finish ' + r.checkout : ' · Rest ' + r.rest}`;
      const tag = g.players.length === 1 ? '<span class="tag">Solo</span>' : g.winner === id ? '<span class="tag win">Sieg</span>' : '<span class="tag">Niederlage</span>';
      return `<div class="item"><span><b>${gameTitle(g)}</b> <span class="muted small">${fmtDate(g.date)} ${fmtTime(g.date)}</span><br>
        <span class="small">${info}</span>${others ? `<br><span class="muted small">gegen ${others}</span>` : ''}</span>
        <span>${tag}<button class="x" data-a="delgame" data-v="${g.id}" aria-label="Spiel löschen">🗑</button></span></div>`;
    }).join('')}</div>` : '<p class="muted">Noch keine Spiele.</p>'}
  </section>
  <button class="btn danger center" data-a="delplayer" data-v="${id}">Spieler löschen</button>`;
};

/* --- Training --- */
views.tsetup = () => {
  if (!tSetup.pid && db.players.length) tSetup.pid = db.players[0].id;
  return `
  ${head('Training')}
  <section class="card"><h3>Wer trainiert?</h3>
    ${playerChips(tSetup.pid ? [tSetup.pid] : [], 'tpl', false)}
    ${addForm('tsetup')}
  </section>
  <section class="card"><h3>Übung</h3><div class="modes">
    ${Object.entries(TRAININGS).map(([k, M]) => `<button class="mode ${tSetup.mode === k ? 'on' : ''}" data-a="tmode" data-v="${k}"><b>${M.name}</b><span>${M.desc}</span></button>`).join('')}
  </div></section>
  <div class="stack">
    <button class="btn big accent center" data-a="tstart" ${tSetup.pid ? '' : 'disabled'}>Training starten</button>
    ${tSetup.pid ? `<button class="btn center" data-a="thist" data-v="${tSetup.pid}">Trainings-Historie ansehen</button>` : ''}
  </div>`;
};

views.training = () => {
  const t = training;
  if (!t) return views.tsetup();
  const M = TRAININGS[t.mode];
  const top = head(M.name, '<button class="icon" data-a="tabort">Ende</button>') +
    `<p class="muted" style="margin-top:0">${esc(pname(t.pid))}</p>`;
  if (t.done) {
    let extra = '';
    if (t.mode === 'atc') extra = `${stat(t.darts, 'Darts')}${stat(f1(ATC_TARGETS.length / t.darts * 100) + ' %', 'Trefferquote')}${stat(Math.round((Date.now() - t.start) / 60000) + ' min', 'Dauer')}`;
    if (t.mode === 'dbl') extra = `${stat(sum(t.hits) + '/63', 'Treffer')}${stat(f1(tResult(t)) + ' %', 'Quote')}${stat(DBL_TARGETS[t.hits.indexOf(Math.max(...t.hits))], 'Bestes Doppel')}`;
    if (t.mode === 'score') extra = `${stat(f1(tResult(t)), 'Ø 3 Darts')}${stat(sum(t.turns), 'Gesamt')}${stat(Math.max(...t.turns), 'Beste Aufn.')}`;
    return `${top}<section class="card"><h2>Geschafft! 💪</h2><div class="stats">${extra}</div>
      <p style="margin-top:14px">Notiz (optional)</p><textarea id="tnote" placeholder="z. B. Form, Board, Gefühl …"></textarea></section>
      <div class="stack"><button class="btn big green center" data-a="tsave">Speichern</button>
      <div class="row2"><button class="btn ghost center" data-a="tundo">↶ Zurück</button><button class="btn danger center" data-a="tdiscard">Verwerfen</button></div></div>`;
  }
  if (t.mode === 'atc') {
    return `${top}<div class="progress"><div style="width:${t.idx / ATC_TARGETS.length * 100}%"></div></div>
      <p class="muted center" style="text-align:center">Ziel ${t.idx + 1} von ${ATC_TARGETS.length} · ${t.darts} Darts</p>
      <div class="target">${ATC_TARGETS[t.idx]}</div>
      <div class="hitmiss"><button class="hit" data-a="thit" data-v="1">Treffer</button><button class="no" data-a="thit" data-v="0">Daneben</button></div>
      <button class="btn ghost center" style="margin-top:10px" data-a="tundo">↶ Zurück</button>`;
  }
  if (t.mode === 'dbl') {
    const hits = sum(t.hits);
    return `${top}<div class="progress"><div style="width:${t.idx / DBL_TARGETS.length * 100}%"></div></div>
      <p class="muted" style="text-align:center">Dart ${t.k + 1} von 3 · Treffer ${hits}/${t.darts} ${t.darts ? '(' + f1(hits / t.darts * 100) + ' %)' : ''}</p>
      <div class="target">${DBL_TARGETS[t.idx]}</div>
      <p style="text-align:center" class="muted">Auf dieses Doppel bisher: ${t.hits[t.idx]} Treffer</p>
      <div class="hitmiss"><button class="hit" data-a="thit" data-v="1">Treffer</button><button class="no" data-a="thit" data-v="0">Daneben</button></div>
      <button class="btn ghost center" style="margin-top:10px" data-a="tundo">↶ Zurück</button>`;
  }
  // Scoring
  const quick = [26, 41, 45, 60, 81, 85, 100, 140];
  return `${top}<p class="muted" style="text-align:center">Aufnahme ${t.turns.length + 1} von 10 · Ø ${t.turns.length ? f1(tResult(t)) : '–'}</p>
    <div class="turnlist">${t.turns.map(v => `<span>${v}</span>`).join('')}</div>
    <div class="entry">${t.input || '<span class="muted">0</span>'}</div>
    <div class="pad c4" style="margin-bottom:8px">${quick.map(q => `<button data-a="tquick" data-v="${q}">${q}</button>`).join('')}</div>
    <div class="pad" style="grid-template-columns:repeat(3,1fr)">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-a="tdig" data-v="${n}">${n}</button>`).join('')}
      <button data-a="tdel" class="miss">⌫</button><button data-a="tdig" data-v="0">0</button><button data-a="tok" class="ok">OK</button>
    </div>
    <button class="btn ghost center" style="margin-top:10px" data-a="tundo">↶ Letzte Aufnahme zurück</button>`;
};

views.thist = () => {
  const pid = view.pid || tSetup.pid;
  const ts = db.trainings.filter(t => t.pid === pid).sort((a, b) => b.date - a.date);
  const sections = Object.entries(TRAININGS).map(([k, M]) => {
    const tm = ts.filter(t => t.mode === k);
    if (!tm.length) return '';
    const vals = tm.map(t => t.result);
    const best = M.lowerIsBetter ? Math.min(...vals) : Math.max(...vals);
    const last5 = vals.slice(0, 5);
    let dblInfo = '';
    if (k === 'dbl') {
      const tot = Array(21).fill(0);
      tm.forEach(t => (t.details.hits || []).forEach((h, i) => tot[i] += h));
      const rate = tot.map((h, i) => ({ l: DBL_TARGETS[i], r: h / (tm.length * 3) * 100 })).sort((a, b) => b.r - a.r);
      dblInfo = `<p class="small"><b>Stärkste Doppel:</b> ${rate.slice(0, 3).map(d => `${d.l} (${Math.round(d.r)} %)`).join(', ')}<br>
        <b>Schwächste Doppel:</b> ${rate.slice(-3).reverse().map(d => `${d.l} (${Math.round(d.r)} %)`).join(', ')}</p>`;
    }
    return `<section class="card"><h3>${M.name}</h3><div class="stats">
      ${stat(tm.length, 'Einheiten')}${stat(M.fmt(best).replace('Ø ', ''), 'Bestwert')}${stat(M.fmt(sum(last5) / last5.length).replace('Ø ', ''), 'Ø letzte 5')}
      </div>${chart(vals.slice(0, 30).reverse(), k === 'atc' ? v => Math.round(v) : f1)}${dblInfo}
      <div class="list">${tm.slice(0, 20).map(t => `<div class="item"><span>${fmtDate(t.date)} ${fmtTime(t.date)} · <b>${M.fmt(t.result)}</b>
        ${t.note ? `<br><span class="muted small">${esc(t.note)}</span>` : ''}</span>
        <button class="x" data-a="deltrain" data-v="${t.id}" aria-label="Löschen">🗑</button></div>`).join('')}</div></section>`;
  }).join('');
  return `${head('Trainings-Historie')}
    <section class="card">${playerChips(pid ? [pid] : [], 'thpl', false)}</section>
    ${sections || '<p class="muted">Für diesen Spieler gibt es noch kein gespeichertes Training.</p>'}`;
};

views.data = () => `
  ${head('Daten')}
  <section class="card"><h3>Gespeichert</h3>
    <p>${db.players.length} Spieler · ${db.games.length} Spiele · ${db.trainings.length} Trainings</p>
    <p class="muted small">Alle Daten liegen nur auf diesem Gerät. Sichere sie ab und zu als Datei,
      z. B. bevor du den Browser-Speicher löschst oder das Handy wechselst.</p></section>
  <div class="stack">
    <button class="btn center" data-a="export">Daten exportieren (Datei)</button>
    <label class="btn center">Daten importieren<input type="file" accept=".json,application/json" data-c="import" hidden></label>
  </div>`;

/* ---------- Rendern ---------- */
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* nicht unterstützt */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });

function render() {
  const fn = views[view.name] || views.home;
  document.getElementById('app').innerHTML = fn();
  keepAwake(view.name === 'game' || view.name === 'training');
}

/* ---------- Aktionen ---------- */
const actions = {
  back: () => history.back(),
  nav: v => go(v),
  stype: v => { setup.type = v; render(); },
  spl: v => {
    const i = setup.players.indexOf(v);
    if (i >= 0) setup.players.splice(i, 1);
    else if (setup.players.length < 4) setup.players.push(v);
    else toast('Maximal 4 Spieler');
    render();
  },
  start: () => {
    if (game && !game.finished && !confirm('Das laufende Spiel wird verworfen. Fortfahren?')) return;
    game = newGame(setup.type, setup.doubleOut, setup.players.slice());
    undo = []; saveCur();
    go('game');
  },
  mod: v => { mod = mod === +v ? 1 : +v; render(); },
  dart: v => throwDart(+v, mod),
  restmiss: () => restMiss(),
  undo: () => doUndo(),
  abort: () => {
    if (game.finished) { actions.closegame(); return; }
    if (!confirm('Spiel abbrechen? Es wird nicht gespeichert.')) return;
    game = null; undo = []; saveCur(); go('home');
  },
  rematch: () => {
    const pids = game.p.map(P => P.pid);
    pids.push(pids.shift());           // Anwurf wechselt
    game = newGame(game.type, game.doubleOut, pids);
    undo = []; saveCur(); render();
  },
  closegame: () => { game = null; undo = []; saveCur(); go('home'); },

  player: v => go('player', { pid: v }),
  rename: () => {
    const p = db.players.find(p => p.id === view.pid);
    const n = prompt('Neuer Name', p.name);
    if (n && n.trim() && n.trim() !== p.name) {
      if (db.players.some(o => o !== p && o.name.toLowerCase() === n.trim().toLowerCase())) { toast('Name gibt es schon'); return; }
      p.name = n.trim().slice(0, 20); saveDb(); render();
    }
  },
  delplayer: v => {
    if (!confirm('Spieler löschen? Seine Trainings werden gelöscht, gespeicherte Spiele bleiben erhalten.')) return;
    db.players = db.players.filter(p => p.id !== v);
    db.trainings = db.trainings.filter(t => t.pid !== v);
    setup.players = setup.players.filter(id => id !== v);
    if (tSetup.pid === v) tSetup.pid = null;
    saveDb(); history.back();
  },
  delgame: v => {
    if (!confirm('Dieses Spiel aus der Historie löschen?')) return;
    db.games = db.games.filter(g => g.id !== v); saveDb(); render();
  },

  tpl: v => { tSetup.pid = v; render(); },
  thpl: v => { view.pid = v; history.replaceState(view, ''); render(); },
  tmode: v => { tSetup.mode = v; render(); },
  tstart: () => {
    if (training && !confirm('Das laufende Training wird verworfen. Fortfahren?')) return;
    startTraining();
  },
  thit: v => tHit(v === '1'),
  tdig: v => { if (training.input.length < 3) { training.input += v; training.input = String(+training.input); saveCur(); render(); } },
  tdel: () => { training.input = training.input.slice(0, -1); saveCur(); render(); },
  tok: () => tScore(+(training.input || 0)),
  tquick: v => tScore(+v),
  tundo: () => {
    if (!tUndo.length) { toast('Nichts zum Zurücknehmen'); return; }
    training = JSON.parse(tUndo.pop()); saveCur(); render();
  },
  tsave: () => saveTraining(),
  tdiscard: () => { if (confirm('Training verwerfen?')) { training = null; tUndo = []; saveCur(); go('home'); } },
  tabort: () => {
    if (training.done) { actions.tdiscard(); return; }
    if (!confirm('Training abbrechen? Es wird nicht gespeichert.')) return;
    training = null; tUndo = []; saveCur(); go('home');
  },
  thist: v => go('thist', { pid: v }),
  deltrain: v => {
    if (!confirm('Diesen Trainingseintrag löschen?')) return;
    db.trainings = db.trainings.filter(t => t.id !== v); saveDb(); render();
  },

  export: () => {
    const blob = new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `darten-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.a];
  if (fn) fn(el.dataset.v, el);
});

document.addEventListener('change', e => {
  const c = e.target.dataset.c;
  if (c === 'sdo') setup.doubleOut = e.target.checked;
  if (c === 'import' && e.target.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!Array.isArray(d.players) || !Array.isArray(d.games)) throw new Error('Format');
        if (!confirm(`Backup mit ${d.players.length} Spielern und ${d.games.length} Spielen laden? Die aktuellen Daten werden ersetzt.`)) return;
        db = Object.assign({ players: [], games: [], trainings: [] }, d);
        saveDb(); toast('Daten importiert'); render();
      } catch (err) { alert('Die Datei ist kein gültiges Darten-Backup.'); }
    };
    r.readAsText(e.target.files[0]);
  }
});

document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.f !== 'addplayer') return;
  const p = addPlayer(f.elements.n.value);
  if (!p) return;
  const ctx = f.dataset.ctx;
  if (ctx === 'setup' && setup.players.length < 4) setup.players.push(p.id);
  if (ctx === 'tsetup') tSetup.pid = p.id;
  render();
});

/* ---------- Start ---------- */
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
