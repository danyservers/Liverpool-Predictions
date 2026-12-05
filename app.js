/* ============================================================
   LFC Picks – real site (Firebase). Version 50.
   Screens are in startApp() below; this file adds the Firebase
   storage underneath. Data layout is unchanged from earlier
   versions: config/current, matches/{id}, matches/{id}/predictions/{dany|isa}.
   ============================================================ */
import { firebaseConfig, USER_PROFILES_BY_UID, DEFAULT_SEASON_ID } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getFirestore, doc, collection, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

// A brand-new league starts empty; teams and players are added in the app.
const defaultConfig = () => ({
  activeSeasonId: DEFAULT_SEASON_ID,
  seasons: [{ id: DEFAULT_SEASON_ID, name: DEFAULT_SEASON_ID }],
  players: [], otherPlayers: [], otherTeams: [], opponents: []
});

/* ============================================================
   LFC Picks – shared app screens.
   Used by BOTH the real site (Firebase backend) and the test copy
   (local backend). Never talks to storage directly: every change
   goes through the backend object B.
   ============================================================ */
function startApp(B) {
const S = B.S;
const TEST = !!B.test;
function defaultView() { try { return localStorage.getItem('lfcDefaultView') || 'lfc'; } catch (e) { return 'lfc'; } }
let tab = defaultView();
let drafts = {};
const rdrafts = {}, openCards = {}, showBet = {};
let otherFilter = 'all', mgrSearch = '', standView = 'table', standTab = 'current', standSeason = null, statsTab = 'high', picksReady = false, picksLoading = false;
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').trim().replace(/\s+/g, ' ');
const low = s => norm(s).toLowerCase();
const parse = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(norm).filter(Boolean);
const okScore = v => /^\d{1,2}$/.test(String(v ?? '').trim());
const cleanScore = v => String(Number(String(v).trim()));
const toNum = v => (v === '' || v == null) ? NaN : Number(v);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const NAMES = { dany: 'Dany', isa: 'Isa' };
const other = k => k === 'dany' ? 'isa' : 'dany';
const TIERS = [[1, 'Tier 1 - main scorer'], [2, 'Tier 2 - regular scorer'], [3, 'Tier 3 - occasional scorer'], [4, 'Tier 4 - rare scorer'], [5, 'Tier 5 - defender/very rare'], [8, 'Tier 6 - keeper/chaos pick']];
const ICON = {
  x: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px"><path d="M12 5v14M5 12h14"/></svg>',
  bin: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  lock: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;color:var(--mut)"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  eye: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px"><path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  dots: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px"><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>',
  chev: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;color:var(--mut)"><path d="M6 9l6 6 6-6"/></svg>'
};

/* ---------- theme (dark mode checkbox, remembered on this device) ---------- */
function storedTheme() { try { return localStorage.getItem('lfcTheme'); } catch (e) { return null; } }
function isDark() { const t = storedTheme(); return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; }
function applyTheme() {
  const t = storedTheme(), root = document.documentElement;
  if (t) root.setAttribute('data-app-theme', t); else root.removeAttribute('data-app-theme');
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.setAttribute('content', isDark() ? '#6B0F1F' : '#C8102E');
}
applyTheme();

/* ---------- drafts (unsaved bets survive a reload on this device) ---------- */
const draftKey = () => 'lfcDrafts:' + (S.me || 'x');
function loadDrafts() { try { drafts = JSON.parse(localStorage.getItem(draftKey()) || '{}'); } catch (e) { drafts = {}; } }
function pruneDrafts() {
  if (!S.ready || !S.matches.length) return;
  const open = new Set(S.matches.filter(m => !m.calculated).map(m => m.id)); let changed = false;
  Object.keys(drafts).forEach(k => { if (!open.has(k.split(':')[0])) { delete drafts[k]; changed = true; } });
  if (changed) saveDrafts();
}
function saveDrafts() { try { localStorage.setItem(draftKey(), JSON.stringify(drafts)); } catch (e) {} }
let draftsFor = null, draftsPruned = false;

/* ---------- scoring ---------- */
function findPlayer(name, type) {
  const k = low(name), list = type === 'other' ? (S.config.otherPlayers || []) : (S.config.players || []);
  return list.find(p => low(p.name) === k) || list.find(p => (p.aliases || []).some(a => low(a) === k));
}
const canon = (name, type) => { const p = findPlayer(name, type); return p ? 'id:' + p.id : 'n:' + low(name); };
function playerPts(name, type) { const p = findPlayer(name, type); return p ? Number(p.points) : (type === 'other' ? 1 : 2); }
function uniquePicks(sc, type) { const seen = new Set(); return parse(sc).slice(0, 3).filter(n => { const k = canon(n, type); if (seen.has(k)) return false; seen.add(k); return true; }); }
function isExact(p, m) { if (!p) return false; const v = [p.scoreHome, p.scoreAway, m.actualHome, m.actualAway].map(toNum); return v.every(Number.isFinite) && v[0] === v[2] && v[1] === v[3]; }
function scorePrediction(p, m) {
  if (!p) return { points: 0, breakdown: [], hits: [], exact: false };
  let points = 0; const breakdown = []; const exact = isExact(p, m);
  const bonus = bonusPts();
  if (exact) { points += bonus; breakdown.push(`Exact score +${bonus}`); }
  const goals = {}; parse(m.actualScorers).forEach(n => { const k = canon(n, m.gameType); goals[k] = (goals[k] || 0) + 1; });
  const hits = uniquePicks(p.scorers, m.gameType).map(pl => {
    const g = goals[canon(pl, m.gameType)] || 0, per = playerPts(pl, m.gameType), sp = per * g;
    if (g) { points += sp; breakdown.push(g > 1 ? `${pl} ${g} goals x ${per} = +${sp}` : `${pl} +${sp}`); }
    return { player: pl, goals: g, per, points: sp };
  });
  return { points, breakdown, hits, exact, bonus };
}
const lead = (a, b) => a === b ? 'Draw' : a > b ? 'Dany' : 'Isa';
function calcSummary(m) {
  const d = scorePrediction(S.preds[m.id]?.dany, m), i = scorePrediction(S.preds[m.id]?.isa, m);
  let sd = 0, si = 0, od = 0, oi = 0;
  S.matches.forEach(x => { if (!x.calculated || x.gameType !== m.gameType || x.id === m.id) return; od += x.summary?.danyPoints || 0; oi += x.summary?.isaPoints || 0; if (x.seasonId === m.seasonId) { sd += x.summary?.danyPoints || 0; si += x.summary?.isaPoints || 0; } });
  sd += d.points; si += i.points; od += d.points; oi += i.points;
  return { danyPoints: d.points, isaPoints: i.points, danyBreakdown: d.breakdown, isaBreakdown: i.breakdown, roundWinner: lead(d.points, i.points), seasonDany: sd, seasonIsa: si, seasonLeader: lead(sd, si), overallDany: od, overallIsa: oi, overallLeader: lead(od, oi) };
}
function totals(type, season) {
  return S.matches.reduce((a, m) => { if (!m.calculated || m.gameType !== type) return a; if (season && m.seasonId !== season) return a; a.dany += m.summary?.danyPoints || 0; a.isa += m.summary?.isaPoints || 0; a.played++; return a; }, { dany: 0, isa: 0, played: 0 });
}

/* ---------- display helpers ---------- */
function teams(m) {
  if (m.gameType === 'lfc') {
    const opp = { name: m.away || m.opponent, code: m.opponentCode || (m.away || '').slice(0, 3).toUpperCase() }, lfc = { name: 'Liverpool', code: 'LIV', lfc: true };
    return m.isAway ? [opp, lfc] : [lfc, opp];
  }
  return [{ name: m.home, code: m.homeCode || (m.home || '').slice(0, 3).toUpperCase() }, { name: m.away, code: m.opponentCode || (m.away || '').slice(0, 3).toUpperCase() }];
}
function resultScores(m) { return (m.gameType === 'lfc' && m.isAway) ? [m.actualAway, m.actualHome] : [m.actualHome, m.actualAway]; }
function fmtDate(s) { if (!s) return 'No date set'; const [y, mo, d] = s.split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const curSeason = () => standSeason && (S.config.seasons || []).some(s => s.id === standSeason) ? standSeason : S.config.activeSeasonId;
const seasonObj = id => (S.config.seasons || []).find(s => s.id === id) || {};
const bonusPts = () => { const n = Number(S.config.exactScorePoints); return Number.isFinite(n) && n >= 0 ? n : 5; };
const TROPHY = '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px;flex:none"><path fill="#D4A017" d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3zm0 4H6v1a2 2 0 0 0 1 1.7zm10 0v2.7A2 2 0 0 0 18 8V7z"/></svg>';
const seasonName = id => (S.config.seasons || []).find(s => s.id === id)?.name || id || '-';
const scoreLabels = m => m.gameType === 'lfc' ? ['LFC', m.opponentCode || 'OPP'] : [m.homeCode || 'HOME', m.opponentCode || 'AWAY'];
function fixtureHtml(m) { const [a, b] = teams(m); return `<span class="chip ${a.lfc ? 'lfc' : ''}">${esc(a.code)}</span><span class="grow">${esc(a.name)} <span class="mut" style="font-weight:500">vs</span> ${esc(b.name)}</span><span class="chip ${b.lfc ? 'lfc' : ''}">${esc(b.code)}</span>`; }
function scorersText(list) { const c = {}; const order = []; parse(list).forEach(n => { if (!c[n]) order.push(n); c[n] = (c[n] || 0) + 1; }); return order.map(n => c[n] > 1 ? `${n} ×${c[n]}` : n).join(', ') || 'No scorers'; }
let toastT, rendering = false, openedAt = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }
async function run(fn, okMsg) { try { await fn(); if (okMsg) toast(okMsg); return true; } catch (err) { console.error(err); toast(err.message || 'Something went wrong'); return false; } }

function renamed(list, id, v, keepAlias) {
  const it = list.find(x => x.id === id); if (!it || !v || v === it.name) return null;
  if (list.some(x => x.id !== id && low(x.name) === low(v))) { toast('That name already exists.'); return null; }
  if (keepAlias) it.aliases = [...new Set([...(it.aliases || []), it.name])].filter(a => low(a) !== low(v));
  it.name = v; return it;
}
/* ---------- dialogs ---------- */
function ask(msg, ok = 'OK', danger = false, input = null) {
  return new Promise(res => {
    const d = $('dlg');
    d.innerHTML = `<div style="font-size:16px;font-weight:600;white-space:pre-line">${esc(msg)}</div>${input !== null ? `<input class="fld" id="dlgIn" value="${esc(input)}">` : ''}<div class="row"><button class="btn grow" data-r="0">Cancel</button><button class="btn grow ${danger ? 'dark' : 'pri'}" data-r="1" style="${danger ? 'background:var(--redk);border-color:var(--redk);color:var(--card)' : ''}">${esc(ok)}</button></div>`;
    $('dlgOv').classList.add('on');
    const inp = $('dlgIn'); if (inp) { inp.focus(); inp.select(); }
    d.onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; $('dlgOv').classList.remove('on'); d.onclick = null; res(b.dataset.r === '1' ? (inp ? norm(inp.value) || null : true) : (inp ? null : false)); };
  });
}

/* ---------- header ---------- */
function meBtn() {
  if (!S.me) return '';
  return TEST ? `<button class="me" data-act="whoami" aria-label="Testing as ${NAMES[S.me]}. Tap to switch">${NAMES[S.me][0]}</button>`
    : `<button class="me" data-act="goMore" aria-label="Signed in as ${NAMES[S.me]}. Open Settings">${NAMES[S.me][0]}</button>`;
}
function renderHeader() {
  const h = $('hdr');
  if (tab === 'lfc') {
    const s = totals('lfc', S.config.activeSeasonId), o = totals('lfc');
    h.innerHTML = `<div class="hrow"><img class="crest" src="${B.crest}" alt=""><div class="grow"><div class="eb">Dany vs Isa</div><h1>Prediction League</h1><div class="tagline">Liverpool plays, do they win? And what about you?</div></div>${meBtn()}</div>
      <div class="strip"><div><small>Dany</small><div class="big">${s.dany}</div></div><div><div class="eb">Season ${esc(seasonName(S.config.activeSeasonId))}</div><div style="font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:4px">${seasonObj(S.config.activeSeasonId).closed ? `Winner: ${esc(seasonObj(S.config.activeSeasonId).winner)} ${TROPHY}` : `Leader: ${lead(s.dany, s.isa)}`}</div><div style="font-size:12px;opacity:.9">Overall ${o.dany} – ${o.isa}</div></div><div><small>Isa</small><div class="big">${s.isa}</div></div></div>`;
    return;
  }
  const standEb = { current: `Season ${esc(seasonName(curSeason()))} · Liverpool`, overall: 'All seasons · Liverpool + other matches', other: 'All seasons · Other matches' }[standTab];
  const t = { other: ['Other matches mini league', 'Norway, Spain &amp; more'], history: standView === 'history' ? ['Archive', 'History'] : standView === 'stats' ? [standEb, 'Stats'] : [standEb, 'Standings'], squad: ['Squad manager', 'Liverpool scoring tiers'], more: ['', 'Settings'] }[tab];
  h.innerHTML = `<div class="hrow"><div class="grow">${t[0] ? `<div class="eb">${t[0]}</div>` : ''}<h1>${t[1]}</h1></div>${meBtn()}</div>`;
}

/* ---------- match cards ---------- */
function getDraft(m) {
  const k = m.id + ':' + S.me;
  if (!drafts[k]) { const p = S.preds[m.id]?.[S.me]; drafts[k] = { scoreHome: p?.scoreHome ?? '', scoreAway: p?.scoreAway ?? '', scorers: [0, 1, 2].map(i => parse(p?.scorers)[i] || '') }; }
  return drafts[k];
}
function isDirty(m) { const d = getDraft(m), p = S.preds[m.id]?.[S.me]; if (!p) return d.scoreHome !== '' || d.scoreAway !== '' || d.scorers.some(Boolean); return false; }
function matchCard(m) {
  const mine = S.preds[m.id]?.[S.me] || null, ok = other(S.me), theirs = !!m.submitted?.[ok];
  const placed = !!mine || !!m.submitted?.[S.me];
  const d = getDraft(m), dirty = isDirty(m);
  const open = openCards[m.id + ':' + S.me] ?? !placed;
  const [l1, l2] = scoreLabels(m);
  const status = placed ? '<span class="tag ok">Bet placed</span>' : dirty ? '<span class="tag no">Unsaved changes</span>' : '<span class="tag no">Bet not placed</span>';
  const theirTag = `<span class="tag ${theirs ? 'ok' : 'no'}">${NAMES[ok]}: ${theirs ? 'Bet placed' : 'Bet not placed'}</span>`;
  const tags = `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none">${status}${theirTag}</div>`;
  const meta = `${fmtDate(m.date)}${m.gameType === 'lfc' ? (m.isAway ? ' · Away' : ' · Home') : ''}`;
  const [ta, tb] = teams(m);
  const head = `<div class="row" style="gap:0;border-bottom:1px solid var(--line)"><button class="fix grow" style="border-bottom:0;padding-right:6px" data-act="toggle" data-id="${m.id}" aria-expanded="${open}">${fixtureHtml(m)}${ICON.chev}</button><button class="btn ic ghost danger" style="margin-right:4px;flex:none" data-act="delOpen" data-id="${m.id}" aria-label="Delete ${esc(ta.name)} vs ${esc(tb.name)}">${ICON.bin}</button></div>`;
  if (!open) {
    const shown = !!showBet[m.id + ':' + S.me];
    const pick = placed ? '' : '<div class="sm" style="margin-top:2px">Tap to predict</div>';
    const betRow = mine ? `<div style="padding:0 14px 12px;margin-top:-4px" class="stack"><button class="btn ghost" style="min-height:36px;padding:0 10px;margin-left:-10px;font-size:13px;align-self:flex-start;color:var(--mut)" data-act="showBet" data-id="${m.id}" aria-expanded="${shown}">${shown ? ICON.eyeOff + 'Hide my bet' : ICON.eye + 'Show my bet'}</button>${shown ? `<div class="sm" style="background:var(--soft);border-radius:10px;padding:8px 12px">${esc(mine.scoreHome || '-')}–${esc(mine.scoreAway || '-')} · ${esc(parse(mine.scorers).join(', ') || 'no scorers')}</div>` : ''}</div>` : '';
    return `<article class="card" style="overflow:hidden">${head}<button class="pad row" style="width:100%;border:0;background:none;text-align:left;cursor:pointer" data-act="toggle" data-id="${m.id}" aria-label="Expand match"><div class="grow"><div class="xs mut">${meta}</div>${pick}</div>${tags}</button>${betRow}</article>`;
  }
  if (placed) return `<article class="card" style="overflow:hidden">${head}
    <div class="pad stack" style="gap:10px">
      <div class="row" style="align-items:flex-start"><span class="xs mut grow">${meta}</span>${tags}</div>
      ${theirs ? `<button class="btn pri wide" style="min-height:52px" data-act="result" data-id="${m.id}">Reveal bets</button>` : `<button class="btn pri wide" style="min-height:52px" disabled aria-disabled="true">Waiting for ${NAMES[ok]}'s bet</button>`}
    </div></article>`;
  const slots = d.scorers.map((n, i) => `<button class="slot ${n ? '' : 'empty'}" data-act="pickPred" data-id="${m.id}" data-i="${i}"><span>${n ? esc(n) : `Scorer ${i + 1} – choose`}</span>${n ? `<span class="pts">${playerPts(n, m.gameType)} pt</span>` : ''}</button>`).join('');
  return `<article class="card" style="overflow:hidden">${head}
    <div class="pad stack" style="gap:10px">
      <div class="row" style="align-items:flex-start"><span class="xs mut grow">${meta}</span>${tags}</div>
      <div class="sm" style="font-weight:700">Your prediction <span class="mut" style="font-weight:500">(${NAMES[S.me]})</span></div>
      <div class="scorebox"><label>${esc(l1)}<input class="num" inputmode="numeric" pattern="[0-9]*" type="number" min="0" data-f="scoreHome" data-id="${m.id}" value="${esc(d.scoreHome)}"></label><span class="dash">–</span><label>${esc(l2)}<input class="num" inputmode="numeric" pattern="[0-9]*" type="number" min="0" data-f="scoreAway" data-id="${m.id}" value="${esc(d.scoreAway)}"></label></div>
      <div class="stack" style="gap:6px">${slots}</div>
      <button class="btn pri wide" style="min-height:48px" data-act="savePred" data-id="${m.id}">Save my prediction</button>
      <div class="lock">${ICON.lock}<div class="grow"><strong>${NAMES[ok]}</strong> <span class="mut">· prediction hidden until reveal</span></div><span class="tag ${theirs ? 'ok' : 'no'}">${theirs ? 'Bet placed' : 'Bet not placed'}</span></div>
    </div></article>`;
}
function openList(type) {
  const list = S.matches.filter(m => m.gameType === type && !m.calculated && m.seasonId === S.config.activeSeasonId).sort((a, b) => (b.createdAt?.seconds ?? 9e12) - (a.createdAt?.seconds ?? 9e12));
  return list.length ? list.map(matchCard).join('') : `<div class="card empty-st">No open matches. Tap <strong>New match</strong> to create one.</div>`;
}

/* ---------- views ---------- */
function vLfc() {
  return `<h2 class="h2">Open matches</h2>${openList('lfc')}`;
}
function vOther() {
  const s = totals('other', S.config.activeSeasonId), o = totals('other');
  return `<div style="position:relative">${helpBtn('Other matches mini league. Numbers are Dany – Isa. Season and Leader are for the active season, Overall counts every season.', 'position:absolute;top:-10px;right:-8px')}<div class="tiles"><div class="tile"><div class="xs mut">Season</div><div class="big">${s.dany}–${s.isa}</div></div><div class="tile"><div class="xs mut">Overall</div><div class="big">${o.dany}–${o.isa}</div></div><div class="tile"><div class="xs mut">Leader</div><div class="big">${lead(s.dany, s.isa)}</div></div><div class="tile"><div class="xs mut">Played</div><div class="big">${s.played}</div></div></div></div>
  <h2 class="h2" style="margin-top:4px">Open matches</h2>${openList('other')}`;
}
function splitBreakdown(lines) {
  let fin = 0, sc = 0; const per = {};
  (lines || []).forEach(b => {
    const e = /^Exact score \+(\d+)/.exec(b); if (e) { fin += Number(e[1]); return; }
    const x = /^(.*?) (?:\d+ goals x \d+ = )?\+(\d+)$/.exec(b); if (x) { sc += Number(x[2]); per[x[1]] = (per[x[1]] || 0) + Number(x[2]); }
  });
  return { fin, sc, per };
}
function standFilter(m) {
  if (!m.calculated) return false;
  if (standTab === 'current') return m.gameType === 'lfc' && m.seasonId === curSeason();
  if (standTab === 'other') return m.gameType === 'other';
  return true;
}
function standings() {
  const rows = ['dany', 'isa'].map(k => ({ k, fin: 0, sc: 0, total: 0, per: {} }));
  let played = 0;
  S.matches.forEach(m => {
    if (!standFilter(m)) return; played++;
    rows.forEach(r => { const s = m.summary || {}; const b = splitBreakdown(s[r.k + 'Breakdown']); r.fin += b.fin; r.sc += b.sc; r.total += Number(s[r.k + 'Points'] || 0); for (const p in b.per) r.per[p] = (r.per[p] || 0) + b.per[p]; });
  });
  rows.forEach(r => { const best = Math.max(0, ...Object.values(r.per)); r.favPts = best; r.fav = best ? Object.keys(r.per).filter(p => r.per[p] === best).sort((a, b) => a.localeCompare(b)) : []; });
  return { rows: rows.sort((a, b) => b.total - a.total), played };
}
function helpBtn(text, extra = '') { return `<button class="help" data-act="help" data-help="${esc(text)}" aria-label="What does this mean?" style="${extra}">?</button>`; }
function vHistory() { return standView === 'history' ? vHistoryList() : standView === 'stats' ? vStats() : vStandings(); }
const PARTICLES = ['mac', 'mc', 'van', 'von', 'de', 'da', 'di', 'del', 'der', 'den', 'le', 'la', 'dos', 'das', 'ter', 'ten', 'st.'];
function lastName(full) {
  const w = norm(full).split(' '); if (w.length < 2) return w[0] || '';
  let i = w.length - 1; while (i > 1 && PARTICLES.includes(w[i - 1].toLowerCase())) i--;
  if (i === w.length - 1 && PARTICLES.includes(w[i - 1].toLowerCase())) i--;
  return w.slice(i).join(' ');
}
function fitFavs() {
  document.querySelectorAll('.favname').forEach(el => {
    let size = 14; el.style.fontSize = size + 'px';
    while (el.scrollWidth > el.clientWidth && size > 11) { size -= 0.5; el.style.fontSize = size + 'px'; }
  });
}
function vStandings() {
  const { rows, played } = standings();
  const th = 'style="padding:10px 6px;font-size:11px;font-weight:700;color:var(--mut);text-transform:uppercase;letter-spacing:.03em;text-align:right;vertical-align:bottom"';
  const td = 'style="padding:12px 6px;text-align:right;vertical-align:middle"';
  const thc = th.replace('text-align:right', 'text-align:center'), tdc = td.replace('text-align:right', 'text-align:center');
  const cs = curSeason(), firstLabel = cs === S.config.activeSeasonId ? 'This season' : esc(seasonName(cs));
  return `<div class="seg3" role="tablist"><span class="tabwrap ${standTab === 'current' ? 'sel' : ''}"><button role="tab" data-act="standTab" data-k="current" aria-selected="${standTab === 'current'}">${firstLabel}</button><button class="tabarrow" data-act="pickStandSeason" aria-label="Choose season" aria-haspopup="menu">${ICON.chev}</button></span>${[['overall', 'Overall'], ['other', 'Other matches']].map(([k, l]) => `<button role="tab" data-act="standTab" data-k="${k}" aria-selected="${standTab === k}">${l}</button>`).join('')}</div>
  <div class="card" style="overflow:hidden"><table style="width:100%;border-collapse:collapse;font-size:15px;table-layout:fixed"><colgroup><col style="width:72px"><col style="width:66px"><col style="width:56px"><col><col style="width:56px"></colgroup>
    <thead><tr style="border-bottom:1px solid var(--line)"><th ${th.replace('text-align:right', 'text-align:left')}>Nabbs</th><th ${thc}>Goals</th><th ${thc}>Result</th><th ${th.replace('text-align:right', 'text-align:left')}>Favorite player</th><th ${th}>Total</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr style="${i ? 'border-top:1px solid var(--line)' : ''}"><td style="padding:12px 6px 12px 12px;font-weight:700;white-space:nowrap"><span class="mut" style="font-weight:600;margin-right:6px">${i + 1}</span>${NAMES[r.k]}</td><td ${tdc}>+${r.sc}</td><td ${tdc}>+${r.fin}</td><td style="padding:12px 6px;line-height:1.3">${r.fav.length ? `<div class="favname" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600" title="${esc(r.fav.join(' & '))}">${r.fav.map(n => esc(lastName(n))).join(' &amp; ')}</div><div class="xs mut">+${r.favPts} pts</div>` : '<span class="mut">–</span>'}</td><td style="padding:12px 12px 12px 6px;text-align:right"><span class="big" style="font-size:28px">${r.total}</span></td></tr>`).join('')}</tbody></table></div>
  <div class="row" style="justify-content:flex-end;margin-top:-4px">${helpBtn(`${played} revealed match${played === 1 ? '' : 'es'} counted. Goals = points from correct goalscorer picks. Result = points from guessing the exact final score. Favorite player = the player who has earned each of you the most points.`)}</div>
`;
}
function seasonsSection() {
  const rows = (S.config.seasons || []).map(se => {
    const a = se.id === S.config.activeSeasonId, l = totals('lfc', se.id), o = totals('other', se.id);
    const tag = se.closed ? `<span class="tag" style="display:inline-flex;align-items:center;gap:4px;background:#FFF6D6;color:#7A5A00">${esc(se.winner || '-')} ${TROPHY}</span>` : a ? '<span class="tag ok">Active</span>' : '<span class="tag n">Open</span>';
    return `<div class="lrow" style="padding-left:0"><div class="grow"><div style="font-weight:600">${esc(se.name)}</div><div class="xs mut">LFC ${l.dany}–${l.isa} · Other ${o.dany}–${o.isa}</div></div>${tag}<button class="btn ic ghost" data-act="seasonMenu" data-sid="${esc(se.id)}" aria-label="Options for ${esc(se.name)}" aria-haspopup="menu">${ICON.dots}</button></div>`;
  }).join('');
  return `<div class="card" style="padding:0 6px 0 14px">${rows}</div><div style="position:sticky;bottom:0;display:flex;justify-content:flex-end;padding-top:12px"><button class="fabb pri" data-act="newSeason">${ICON.plus}Create</button></div>`;
}
function seasonWinner(id) { const t = totals('lfc', id); return { winner: lead(t.dany, t.isa), dany: t.dany, isa: t.isa }; }

/* ---------- stats ---------- */
function stats() {
  const list = S.matches.filter(standFilter).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.revealedAt?.seconds || 0) - (b.revealedAt?.seconds || 0));
  const out = {};
  ['dany', 'isa'].forEach(k => {
    let best = null, run = 0, longest = 0, exacts = 0, wins = 0;
    list.forEach(m => {
      const s = m.summary || {}, pts = Number(s[k + 'Points'] || 0);
      if (!best || pts > best.pts) best = { pts, m };
      run = pts > 0 ? run + 1 : 0; longest = Math.max(longest, run);
      if ((s[k + 'Breakdown'] || []).some(x => /^Exact score/.test(x))) exacts++;
      if (s.roundWinner === NAMES[k]) wins++;
    });
    out[k] = { best, longest, current: run, exacts, wins };
  });
  return { out, played: list.length };
}
function vStats() {
  const back = `<button class="btn ghost" style="align-self:flex-start;margin-left:-10px" data-act="backStand"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px"><path d="M15 6l-6 6 6 6"/></svg>Standings</button>`;
  const tabs = `<div class="seg"><button data-act="statsTab" data-k="high" aria-pressed="${statsTab === 'high'}">Highscores</button><button data-act="statsTab" data-k="picks" aria-pressed="${statsTab === 'picks'}">Picks</button></div>`;
  return `<div class="row" style="justify-content:space-between;gap:12px">${back}<div style="flex:1;max-width:250px">${tabs}</div></div>` + (statsTab === 'high' ? vHighscores(true) : vPicks());
}
async function ensurePicks() {
  if (picksReady || picksLoading) return; picksLoading = true;
  try { await B.loadPredictionsMany(S.matches.filter(m => m.calculated).map(m => m.id)); picksReady = true; } catch (e) { console.warn(e); toast('Could not load all picks'); }
  picksLoading = false; render();
}
function pickStats() {
  const list = S.matches.filter(standFilter), per = { dany: {}, isa: {} }, both = {};
  list.forEach(m => {
    const s = m.summary || {};
    ['dany', 'isa'].forEach(k => {
      const p = S.preds[m.id]?.[k]; if (!p) return;
      const pts = splitBreakdown(s[k + 'Breakdown']).per;
      uniquePicks(p.scorers, m.gameType).forEach(n => {
        const key = canon(n, m.gameType), name = findPlayer(n, m.gameType)?.name || n;
        const e = per[k][key] || (per[k][key] = { name, picks: 0, pts: 0 }); e.picks++; e.pts += pts[n] || 0;
        const t = both[key] || (both[key] = { name, picks: 0, pts: 0, dany: 0, isa: 0 }); t.picks++; t[k]++; t.pts += pts[n] || 0;
      });
    });
  });
  return { per, both, played: list.length };
}
function bestOf(obj, better) {   // all entries that tie for the best value
  const arr = Object.values(obj); if (!arr.length) return [];
  let best = [arr[0]];
  arr.slice(1).forEach(x => { const c = better(x, best[0]); if (c > 0) best = [x]; else if (c === 0) best.push(x); });
  return best.sort((a, b) => a.name.localeCompare(b.name));
}
function namesEl(g, max = 19) {   // every tied name is shown; fitPickNames() shrinks the font until all fit
  const n = g.map(x => esc(lastName(x.name)).replace(/ /g, '&nbsp;'));
  const txt = !n.length ? '–' : n.length === 2 ? `${n[0]} &amp; ${n[1]}` : n.join(', ');
  return `<div class="stnames"><div class="stnin" data-max="${max}"><span>${txt}</span></div></div>`;
}
function fitPickNames() {
  document.querySelectorAll('.stnin').forEach(box => {
    const sp = box.firstElementChild; let f = +box.dataset.max;
    sp.style.fontSize = f + 'px';
    while (f > 8 && (sp.offsetHeight > box.clientHeight || sp.scrollWidth > box.clientWidth)) { f -= 0.5; sp.style.fontSize = f + 'px'; }
  });
}
function vPicks() {
  if (!picksReady) { ensurePicks(); return '<div class="card empty-st">Loading picks…</div>'; }
  const { per, both, played } = pickStats();
  if (!played) return '<div class="card empty-st">No revealed matches here yet.</div>';
  const times = n => `${n} time${n === 1 ? '' : 's'}`;
  const box = (title, pickFn, detail) => {
    const half = k => { const g = pickFn(per[k]); return `<div class="sthalf"><div class="xs mut" style="font-weight:600">${NAMES[k]}</div>${namesEl(g)}<div class="xs mut stdet">${g.length ? detail(g[0], g) : '&nbsp;'}</div></div>`; };
    return `<section class="card stbox"><h2 class="sttitle">${title}</h2><div class="stgrid pk">${half('dany')}<div class="stdiv"></div>${half('isa')}</div></section>`;
  };
  const most = o => bestOf(o, (a, b) => a.picks - b.picks);
  const one = (title, sub, g, detail) => `<section class="card stbox"><h2 class="sttitle">${title}</h2>${sub ? `<div class="xs mut" style="text-align:center;font-style:italic">${sub}</div>` : ''}<div class="sthalf" style="flex:1">${namesEl(g, 24)}<div class="xs mut stdet">${g.length ? detail(g[0]) : '&nbsp;'}</div></div></section>`;
  const tot = bestOf(both, (a, b) => a.picks - b.picks);
  const bestPop = bestOf(both, (a, b) => (a.picks + a.pts) - (b.picks + b.pts));    // most picks + most points together
  const worstPop = bestOf(both, (a, b) => (a.picks - a.pts) - (b.picks - b.pts));   // most picks + fewest points together
  const pp = e => `${e.picks} pick${e.picks === 1 ? '' : 's'} · ${e.pts} pts`;
  return `<div class="stwrap">
    ${one('Most picked by both of us', '', tot, e => `${times(e.picks)} · Dany ${e.dany} · Isa ${e.isa}`)}
    ${box('Most picked player each', most, e => times(e.picks))}
    ${one('Best popular pick', '', bestPop, pp)}
    ${one('Worst popular pick', '', worstPop, pp)}
  </div>
  <div class="row" style="justify-content:space-between"><span class="note">${played} revealed match${played === 1 ? '' : 'es'} counted</span>${helpBtn('Most picked by both = how many times a player has been picked as a goalscorer, both of you added together. Most picked player each = the player each of you has picked most. Best popular pick = the player with the most picks and most points together (times picked + points, both of you added). Worst popular pick = the player with the most picks and fewest points together (times picked − points). If players are tied, all are shown. Follows the tab you picked in Standings.')}</div>`;
}
function vHighscores(inTabs) {
  const { out, played } = stats();
  const back = inTabs ? '' : `<button class="btn ghost" style="align-self:flex-start;margin-left:-10px" data-act="backStand"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px"><path d="M15 6l-6 6 6 6"/></svg>Standings</button>`;
  if (!played) return back + '<div class="card empty-st">No revealed matches here yet.</div>';
  const short = m => { const [a, b] = teams(m), [x, y] = resultScores(m); return `${esc(a.code)} ${esc(x)}–${esc(y)} ${esc(b.code)} · ${fmtDate(m.date).replace(/^\w+ /, '')}`; };
  const box = (title, val, detail) => {
    const v = { dany: val('dany'), isa: val('isa') }, lead = v.dany === v.isa ? null : v.dany > v.isa ? 'dany' : 'isa';
    const half = k => `<div class="sthalf"><div class="xs mut" style="font-weight:600">${NAMES[k]}</div><div class="big stnum" style="${lead === k ? 'color:var(--redk)' : ''}">${v[k]}${lead === k ? `<span class="sttro">${TROPHY}</span>` : ''}</div><div class="xs mut stdet">${detail ? detail(k) : '&nbsp;'}</div></div>`;
    return `<section class="card stbox"><h2 class="sttitle">${title}</h2><div class="stgrid">${half('dany')}<div class="stdiv"></div>${half('isa')}</div></section>`;
  };
  return back + `<div class="stwrap">
    ${box('Highest point match', k => out[k].best?.pts || 0, k => out[k].best?.pts ? short(out[k].best.m) : 'No points yet')}
    ${box('Longest point streak', k => out[k].longest, k => `Current streak ${out[k].current}`)}
    ${box('Exact scores', k => out[k].exacts)}
    ${box('Round wins', k => out[k].wins)}
  </div>
  <div class="row" style="justify-content:space-between"><span class="note">${played} revealed match${played === 1 ? '' : 'es'} counted</span>${helpBtn('Highest point match = most points in one match. Longest point streak = most matches in a row where you scored points. Stats follow the tab you picked in Standings (a season, Overall or Other matches).')}</div>`;
}
function vHistoryList() {
  const list = S.matches.filter(m => m.calculated).sort((a, b) => (b.revealedAt?.seconds ?? 9e12) - (a.revealedAt?.seconds ?? 9e12));
  const back = `<button class="btn ghost" style="align-self:flex-start;margin-left:-10px" data-act="backStand"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px"><path d="M15 6l-6 6 6 6"/></svg>Standings</button>`;
  if (!list.length) return back + `<div class="card empty-st">Revealed matches will appear here.</div>`;
  return back + `<div class="card" style="overflow:hidden">${list.map(m => { const [a, b] = teams(m), [x, y] = resultScores(m); return `<button class="lrow" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;text-align:left;cursor:pointer;padding:8px 10px 8px 14px;gap:10px" data-act="check" data-id="${m.id}"><span class="xs mut" style="width:78px;flex:none;white-space:nowrap">${fmtDate(m.date)}</span><span class="grow sm" style="font-weight:600">${esc(a.name)} – ${esc(b.name)}</span><span class="big" style="font-size:22px;white-space:nowrap">${esc(x)}–${esc(y)}</span>${ICON.chev.replace('M6 9l6 6 6-6', 'M9 6l6 6-6 6')}</button>`; }).join('')}</div>`;
}
function tierOpts(v) { return TIERS.map(([p]) => `<option value="${p}" ${Number(v) === p ? 'selected' : ''}>${p} pt${p > 1 ? 's' : ''}</option>`).join(''); }
function vSquad() {
  const ps = [...(S.config.players || [])];
  const groups = TIERS.map(([p, l]) => {
    const rows = ps.filter(x => Number(x.points) === p).sort((a, b) => a.name.localeCompare(b.name));
    if (!rows.length) return '';
    return `<div class="grp">${l} · ${p} pt${p > 1 ? 's' : ''}</div><div class="card" style="overflow:hidden">${rows.map(x => `<div class="lrow"><span class="grow" style="font-size:15px">${esc(x.name)}</span><select class="sel" data-chg="tier" data-pid="${x.id}" aria-label="Tier for ${esc(x.name)}">${tierOpts(x.points)}</select><button class="btn ic ghost" data-act="playerMenu" data-pid="${x.id}" aria-label="Options for ${esc(x.name)}" aria-haspopup="menu">${ICON.dots}</button></div>`).join('')}</div>`;
  }).join('');
  return `<div class="row" style="justify-content:flex-end;margin:-6px -6px -10px 0">${helpBtn('Points per goal: if a player you picked scores twice, you get his tier points twice. Other matches use the tiers set under Other → Players.')}</div>${groups || '<div class="card empty-st">No players yet.</div>'}`;
}
function vMore() {
  const account = TEST
    ? `<div class="xs mut">Testing as (on the real site this is who signs in)</div><div class="seg"><button data-act="setMe" data-who="dany" aria-pressed="${S.me === 'dany'}">Dany</button><button data-act="setMe" data-who="isa" aria-pressed="${S.me === 'isa'}">Isa</button></div>`
    : `<div class="row"><div class="me" style="background:var(--red);border-color:var(--red);display:grid;place-items:center">${NAMES[S.me]?.[0] || '?'}</div><div class="grow"><div style="font-weight:600">Signed in as ${NAMES[S.me] || '-'}</div><div class="xs" style="color:var(--ok);font-weight:600">${esc(B.status || 'Live cloud sync')}</div></div></div>`;
  const views = [['lfc', 'Matches'], ['squad', 'Squad'], ['history', 'Standings'], ['other', 'Other'], ['more', 'Settings']];
  return `<section class="card pad stack"><h2 class="h2" style="font-size:16px">Appearance</h2><label class="row" style="min-height:44px;cursor:pointer"><span class="grow" style="font-weight:600">Dark mode</span><input type="checkbox" class="cbx" data-chg="dark" ${isDark() ? 'checked' : ''}></label>
    <label class="row" style="min-height:44px"><span class="grow" style="font-weight:600">Default view</span><select class="sel" data-chg="defview" style="min-width:130px">${views.map(([k, l]) => `<option value="${k}" ${defaultView() === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></section>
  <section class="card pad stack"><div class="row"><h2 class="h2 grow" style="font-size:16px">Scoring</h2>${helpBtn('Points for guessing the exact final score. Shared by both of you and used for new reveals. Matches already revealed keep the points they got.', 'margin:-8px -8px -8px 0')}</div><form class="row" data-form="bonus"><span class="grow" style="font-weight:600">Exact score points</span><input class="fld" name="bonus" type="number" inputmode="numeric" min="0" max="50" value="${bonusPts()}" style="width:76px;text-align:center"><button class="btn pri" type="submit">Save</button></form></section>
  <section class="card pad stack"><div class="row"><h2 class="h2 grow" style="font-size:16px">Backup</h2>${helpBtn('Export saves a full copy of matches, predictions, players, teams and seasons as a file. Import replaces everything with a backup file.', 'margin:-8px -8px -8px 0')}</div><div class="row"><button class="btn grow" data-act="export">Export backup</button><label class="btn grow" style="cursor:pointer">Import backup<input type="file" accept="application/json,.json" data-chg="import" style="display:none"></label></div></section>
  <section class="card pad stack"><h2 class="h2" style="font-size:16px">Account</h2>${account}<button class="btn wide danger" data-act="signOut">Sign out</button></section>
  ${TEST ? `<section class="card pad stack" style="border-style:dashed"><h2 class="h2" style="font-size:16px">Test copy</h2><p class="note" style="margin:0">Nothing here touches the real site or Firebase. Changes stay in this browser only.</p><button class="btn wide" data-act="reset">Reset to my backup (27–20)</button></section>` : ''}`;
}
const isTyping = () => { const a = document.activeElement; return !!(a && $('phone').contains(a) && !a.closest('#dlg') && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'file', 'button', 'submit'].includes(a.type)))); };
let pendingRender = false;
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !isTyping()) { pendingRender = false; render(); } }, 0));
/* One-time data fix (runs once, then marks itself done in the config):
   removes the duplicate Erling Haaland / Leo Østigård entries created by the old
   "built-in players come back" glitch, and fills in two missing countries. */
let fixesChecked = false;
function oneTimeFixes() {
  if (fixesChecked || !S.ready || !S.signedIn) return; fixesChecked = true;
  if (S.config.dataFix1) return;
  const list = (S.config.otherPlayers || []).map(p => ({ ...p })); let changed = false;
  const merge = (extra, keep) => {
    const e = list.find(p => p.name === extra && !p.country), k = list.find(p => p.name === keep);
    if (e && k) { k.aliases = [...new Set([...(k.aliases || []), extra])]; list.splice(list.indexOf(e), 1); changed = true; }
  };
  merge('Erling Haaland', 'Erling Braut Haaland'); merge('Leo Østigård', 'Leo Skiri Østigård');
  ['Álvaro Morata', 'Dani Carvajal'].forEach(n => { const p = list.find(x => x.name === n); if (p && !p.country) { p.country = 'Spain'; changed = true; } });
  B.saveConfig(changed ? { otherPlayers: list, dataFix1: true } : { dataFix1: true }).then(() => changed && render()).catch(e => console.warn('Data fix skipped', e));
}
function render() {
  if (isTyping() && S.signedIn && S.ready) { pendingRender = true; return; }
  pendingRender = false;
  if (draftsFor !== S.me) { draftsFor = S.me; loadDrafts(); draftsPruned = false; }
  if (!draftsPruned && S.ready && S.matches.length) { pruneDrafts(); draftsPruned = true; }
  $('signin').classList.toggle('on', !S.signedIn);
  renderSignin();
  if (!S.signedIn) return;
  renderHeader();
  const main = $('main');
  if (!S.ready) { main.innerHTML = B.loadError ? `<div class="card empty-st stack" style="align-items:center"><strong style="color:var(--ink)">Couldn't load your league</strong><span>${esc(B.loadError)}</span><button class="btn pri" data-act="retryLoad">Try again</button></div>` : '<div class="card empty-st">Loading your league…</div>'; }
  else { const v = { lfc: vLfc, other: vOther, history: vHistory, squad: vSquad, more: vMore }[tab](); const y = main.scrollTop; rendering = true; main.innerHTML = v; main.scrollTop = y; setTimeout(() => { rendering = false; }, 50); reanchorMenu(); }
  renderFab();
  oneTimeFixes();
  if (tab === 'history') { fitFavs(); fitPickNames(); }
  setTimeout(checkNewReveals, 0);
  document.querySelectorAll('#nav button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (stack.length) redrawSheet();
}
function renderFab() {
  const f = $('fab'); let h = '';
  if (S.ready && (tab === 'lfc' || tab === 'other')) h = `<button class="fabb pri" data-act="newMatch" data-type="${tab}">${ICON.plus}New match</button>`;
  else if (S.ready && tab === 'squad') h = `<button class="fabb pri" data-act="addPlayerSheet">${ICON.plus}Add player</button>`;
  else if (S.ready && tab === 'history' && standView === 'table') h = `<button class="fabb" data-act="seasons">Seasons</button><span class="sp"></span><button class="fabb" data-act="openStats">Stats</button><span class="sp"></span><button class="fabb pri" data-act="openHistory">History</button>`;
  f.innerHTML = h; $('main').classList.toggle('has-fab', !!h);
}
function renderSignin() {
  const w = $('loginWho'); if (w) w.hidden = !TEST;
  const st = $('loginStatus'); if (st) st.textContent = B.authMessage || (TEST ? 'Test copy' : 'Not connected');
  const note = $('loginNote'); if (note) note.textContent = TEST ? 'Test copy: any email and password works. Pick who you test as.' : 'Private cloud save. This screen disappears after you sign in.';
}

/* ---------- sheets ---------- */
const stack = [];
function pushSheet(fn) { stack.push(fn); drawSheet(); }
function popSheet() { stack.pop(); drawSheet(); }
function closeSheets() { stack.length = 0; drawSheet(); }
function drawSheet() {
  const ov = $('sheetOv'); if (!stack.length) { ov.classList.remove('on'); return; }
  const r = stack[stack.length - 1]();
  $('sheet').innerHTML = `<div class="sh-h"><div class="grab"></div><div class="row"><div class="grow">${r.eb ? `<div class="eb mut">${r.eb}</div>` : ''}<h2>${r.title}</h2></div><button class="x" data-act="closeSheet" aria-label="Close">${ICON.x}</button></div></div><div class="sh-b" id="shb">${r.body}</div>`;
  $('sheet').classList.toggle('tall', !!r.tall);
  ov.classList.add('on'); r.after && r.after();
}
function redrawSheet() {
  const a = document.activeElement, keep = a && a.id && $('sheet').contains(a) ? [a.id, a.selectionStart] : null;
  const b = $('shb'), y = b ? b.scrollTop : 0; drawSheet(); const n = $('shb'); if (n) n.scrollTop = y;
  if (keep) { const el = $(keep[0]); if (el) { el.focus(); try { el.setSelectionRange(keep[1], keep[1]); } catch (e) {} } }
}

/* picker */
function picker({ title, items, current, allowCustom = true, onPick }) {
  let q = '';
  pushSheet(() => {
    return { title, tall: true, body: `<input class="fld" id="pq" placeholder="Search" value="${esc(q)}" autocomplete="off"><div class="plist" id="plist">${listHtml()}</div>`,
      after: () => { const i = $('pq'); i.oninput = () => { q = i.value; $('plist').innerHTML = listHtml(); }; $('plist').onclick = e => { const b = e.target.closest('[data-pick]'); if (!b) return; popSheet(); onPick(b.dataset.pick); }; } };
  });
  function listHtml() {
    const ql = q.toLowerCase();
    const list = items.filter(it => !ql || it.name.toLowerCase().includes(ql) || (it.code || '').toLowerCase().includes(ql));
    const exact = items.some(it => it.name.toLowerCase() === ql);
    const custom = allowCustom && q && !exact ? `<button class="pitem" data-pick="${esc(norm(q))}"><strong>Use “${esc(norm(q))}”</strong></button>` : '';
    const clear = current ? `<button class="pitem" data-pick=""><span style="color:var(--redk);font-weight:600">Clear (${esc(current)})</span></button>` : '';
    return clear + custom + (list.map(it => `<button class="pitem ${low(it.name) === low(current) ? 'cur' : ''}" data-pick="${esc(it.name)}">${it.lead || ''}<span class="grow">${esc(it.name)}</span><span class="xs mut">${esc(it.sub || '')}</span></button>`).join('') || (custom ? '' : '<div class="empty-st">No match</div>'));
  }
}
function playerItems(m) {
  const list = m.gameType === 'other' ? (S.config.otherPlayers || []) : (S.config.players || []);
  return [...list].sort((a, b) => a.name.localeCompare(b.name)).map(p => ({ name: p.name, sub: m.gameType === 'other' ? `${p.country || '?'} · ${p.points} pt` : `${p.points} pt` }));
}

/* new match */
function newMatchSheet(type) {
  const st = { type, opp: '', home: '', away: '', isAway: false, date: today() };
  const teamBtn = (k, label) => { const t = st[k]; const team = (S.config.otherTeams || []).find(x => x.name === t); return `<button class="slot ${t ? '' : 'empty'}" data-act="nmPick" data-k="${k}"><span>${t ? `${team?.flag || ''} ${esc(t)}` : label}</span>${ICON.chev}</button>`; };
  pushSheet(() => ({
    eb: type === 'lfc' ? 'Liverpool fixture' : 'Separate scoreboard', title: 'New match',
    body: type === 'lfc'
      ? `<div class="stack" style="gap:6px"><div class="sm" style="font-weight:600">Opponent</div>${(() => { const o = (S.config.opponents || []).find(x => x.name === st.opp); return `<button class="slot ${st.opp ? '' : 'empty'}" data-act="nmPick" data-k="opp"><span>${st.opp ? `<span class="chip">${esc(o?.code || st.opp.slice(0, 3).toUpperCase())}</span> ${esc(st.opp)}` : 'Search or choose opponent'}</span>${ICON.chev}</button>`; })()}</div>
         <div class="row" style="align-items:flex-end"><div class="grow stack" style="gap:6px"><div class="sm" style="font-weight:600">Venue</div><div class="seg"><button data-act="nmVenue" data-v="0" aria-pressed="${!st.isAway}">Home</button><button data-act="nmVenue" data-v="1" aria-pressed="${st.isAway}">Away</button></div></div><label class="grow stack sm" style="gap:6px;font-weight:600">Match date<input class="fld" type="date" id="nmDate" value="${st.date}" style="height:48px"></label></div>
         <button class="btn pri wide" style="min-height:52px" data-act="nmCreate">Create match</button>
         <button class="btn wide" data-act="mgrOpp">Manage opponents (${(S.config.opponents || []).length} saved)</button>`
      : `<div class="stack" style="gap:6px"><div class="sm" style="font-weight:600">Home team</div>${teamBtn('home', 'Search or choose home team')}</div><div class="stack" style="gap:6px"><div class="sm" style="font-weight:600">Away team</div>${teamBtn('away', 'Search or choose away team')}</div>
         <label class="stack sm" style="gap:6px;font-weight:600">Match date<input class="fld" type="date" id="nmDate" value="${st.date}" style="height:48px"></label>
         <button class="btn pri wide" style="min-height:52px" data-act="nmCreate">Create match</button>
         <div class="row"><button class="btn grow" data-act="mgrTeams">Manage teams</button><button class="btn grow" data-act="mgrOtherPlayers">Manage players</button></div>`,
    after: () => { const d = $('nmDate'); d.onchange = () => st.date = d.value; $('shb').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return; e.stopPropagation();
      const a = b.dataset.act;
      if (a === 'nmVenue') { st.isAway = b.dataset.v === '1'; redrawSheet(); }
      else if (a === 'nmPick') {
        const k = b.dataset.k;
        if (k === 'opp') picker({ title: 'Choose opponent', current: st.opp, items: [...(S.config.opponents || [])].sort((x, y) => x.name.localeCompare(y.name)).map(o => ({ name: o.name, code: o.code, lead: `<span class="chip">${esc(o.code)}</span>` })), onPick: v => { st.opp = v; redrawSheet(); } });
        else picker({ title: k === 'home' ? 'Home team' : 'Away team', current: st[k], items: [...(S.config.otherTeams || [])].sort((x, y) => x.name.localeCompare(y.name)).map(t => ({ name: t.name, code: t.code, lead: `<span style="width:22px">${t.flag || ''}</span>`, sub: t.code })), onPick: v => { st[k] = v; redrawSheet(); } });
      }
      else if (a === 'nmCreate') createMatch(st);
      else if (a === 'mgrOpp') mgrOpp();
      else if (a === 'mgrTeams') mgrTeams();
      else if (a === 'mgrOtherPlayers') mgrOtherPlayers();
    }; }
  }));
}
async function createMatch(st) {
  let data;
  if (st.type === 'lfc') {
    const name = norm(st.opp); if (!name) return toast('Choose an opponent first.');
    const o = (S.config.opponents || []).find(x => x.name === name);
    data = { gameType: 'lfc', home: 'Liverpool', away: name, opponent: name, opponentCode: o?.code || name.slice(0, 3).toUpperCase(), isAway: !!st.isAway };
  } else {
    const h = norm(st.home), a = norm(st.away); if (!h || !a) return toast('Both teams are required.');
    if (low(h) === low(a)) return toast('Pick two different teams.');
    const ht = (S.config.otherTeams || []).find(t => t.name === h), at = (S.config.otherTeams || []).find(t => t.name === a);
    data = { gameType: 'other', home: h, away: a, homeCode: ht?.code || h.slice(0, 3).toUpperCase(), opponent: a, opponentCode: at?.code || a.slice(0, 3).toUpperCase() };
  }
  data.date = st.date || today();
  if (await run(() => B.createMatch(data), 'Match created')) { closeSheets(); tab = st.type === 'lfc' ? 'lfc' : 'other'; render(); }
}

/* managers */
function listMgr({ title, key, eb, addFields, row, filterFn }) {
  const rowsHtml = () => [...(S.config[key] || [])].filter(it => (!mgrSearch || it.name.toLowerCase().includes(mgrSearch.toLowerCase())) && (!filterFn || filterFn(it))).sort((a, b) => a.name.localeCompare(b.name)).map(row).join('') || '<div class="empty-st">Nothing here yet.</div>';
  pushSheet(() => {
    return { eb, title, body: `<form class="stack" data-mform="1">${addFields()}</form>${key === 'otherPlayers' ? `<div class="filt">${['all', 'Norway', 'Spain', 'Other'].map(c => `<button data-flt="${c}" aria-pressed="${otherFilter === c}">${c === 'all' ? 'All' : c}</button>`).join('')}</div>` : ''}<input class="fld" id="mq" placeholder="Search ${(S.config[key] || []).length} saved" value="${esc(mgrSearch)}"><div class="card" style="overflow:hidden" id="mlist">${rowsHtml()}</div>`,
      after: () => {
        const q = $('mq'); q.oninput = () => { mgrSearch = q.value; $('mlist').innerHTML = rowsHtml(); };
        const f = document.querySelector('[data-mform]'); f.onsubmit = async e => {
          e.preventDefault(); const fd = new FormData(f); const name = norm(fd.get('name')); if (!name) return;
          if ((S.config[key] || []).some(x => low(x.name) === low(name))) return toast('Already saved');
          const it = { id: uid(), name }; if (fd.get('code') !== null) it.code = norm(fd.get('code') || name.slice(0, 3)).toUpperCase(); if (fd.get('tier') !== null) it.points = Number(fd.get('tier')); if (fd.get('country') !== null) it.country = fd.get('country');
          const next = [...(S.config[key] || []), it];
          if (await run(() => B.saveConfig({ [key]: next }), `${name} added`)) { mgrSearch = ''; redrawSheet(); }
        };
        const b = $('shb');
        b.onclick = async e => {
          const fl = e.target.closest('[data-flt]'); if (fl) { otherFilter = fl.dataset.flt; redrawSheet(); return; }
          const t = e.target.closest('[data-mact=menu]'); if (!t) return;
          const iid = t.dataset.iid;
          showMenu(t, [
            { label: 'Edit', fn: async () => {
              const list = (S.config[key] || []).map(x => ({ ...x })); const it = list.find(x => x.id === iid); if (!it) return;
              const v = await ask(`Edit ${it.name}`, 'Save', false, it.name); if (!v) return;
              if (v !== it.name && !renamed(list, iid, v, key === 'otherPlayers')) return;
              if (key !== 'otherPlayers') { const c = await ask('Badge code', 'Save', false, it.code || v.slice(0, 3).toUpperCase()); if (c) it.code = c.toUpperCase(); }
              await run(() => B.saveConfig({ [key]: list })); redrawSheet(); render(); } },
            { label: 'Delete', danger: true, fn: async () => {
              const it = (S.config[key] || []).find(x => x.id === iid); if (!it) return;
              if (!await ask(`Delete ${it.name}?`, 'Delete', true)) return;
              await run(() => B.saveConfig({ [key]: (S.config[key] || []).filter(x => x.id !== iid) })); redrawSheet(); render(); } }
          ]);
        };
        b.onchange = e => { const s = e.target.closest('[data-mchg]'); if (!s) return; const list = (S.config[key] || []).map(x => ({ ...x })); const it = list.find(x => x.id === s.dataset.iid); if (!it) return; if (s.dataset.mchg === 'tier') it.points = Number(s.value); else it.country = s.value; run(() => B.saveConfig({ [key]: list })); };
      } };
  });
}
const actBtns = it => `<button type="button" class="btn ic ghost" data-mact="menu" data-iid="${it.id}" aria-label="Options for ${esc(it.name)}" aria-haspopup="menu">${ICON.dots}</button>`;
function mgrOpp() { mgrSearch = ''; listMgr({ eb: 'Liverpool fixtures', title: 'Manage opponents', key: 'opponents', addFields: () => `<div class="row"><input class="fld grow" name="name" placeholder="Add opponent, e.g. Benfica"><input class="fld" name="code" placeholder="BEN" maxlength="5" style="width:72px"><button class="btn ic dark" type="submit" aria-label="Add opponent">${ICON.plus}</button></div>`, row: it => `<div class="lrow"><span class="chip">${esc(it.code)}</span><span class="grow">${esc(it.name)}</span>${actBtns(it)}</div>` }); }
function mgrTeams() { mgrSearch = ''; listMgr({ eb: 'Other matches', title: 'Manage teams', key: 'otherTeams', addFields: () => `<div class="row"><input class="fld grow" name="name" placeholder="Add team, e.g. Denmark"><input class="fld" name="code" placeholder="DEN" maxlength="5" style="width:72px"><button class="btn ic dark" type="submit" aria-label="Add team">${ICON.plus}</button></div>`, row: it => `<div class="lrow"><span style="width:22px">${it.flag || ''}</span><span class="grow">${esc(it.name)} <span class="xs mut">${esc(it.code || '')}</span></span>${actBtns(it)}</div>` }); }
function mgrOtherPlayers() {
  mgrSearch = '';
  const cs = c => ['Norway', 'Spain', 'Other'].map(x => `<option ${((c || 'Other') === x) ? 'selected' : ''}>${x}</option>`).join('');
  listMgr({ eb: 'Other matches only', title: 'Manage players', key: 'otherPlayers', filterFn: it => otherFilter === 'all' || (it.country || 'Other') === otherFilter,
    addFields: () => `<input class="fld" name="name" placeholder="Player name"><div class="row"><select class="fld" name="country" style="width:110px">${cs('Norway')}</select><select class="fld grow" name="tier">${TIERS.map(([p, l]) => `<option value="${p}">${l}: ${p}</option>`).join('')}</select></div><button class="btn pri" type="submit">Add player</button>`,
    row: it => `<div class="lrow" style="flex-wrap:wrap;padding-top:8px"><span style="flex-basis:100%;font-weight:600">${esc(it.name)}</span><select class="sel" data-mchg="country" data-iid="${it.id}" aria-label="Country">${cs(it.country)}</select><select class="sel" data-mchg="tier" data-iid="${it.id}" aria-label="Tier">${tierOpts(it.points)}</select>${actBtns(it)}</div>` });
}

/* enter result */
function getRD(m) { if (!rdrafts[m.id]) { const sc = parse(m.actualScorers); rdrafts[m.id] = { h: m.actualHome ?? '', a: m.actualAway ?? '', sc: [...sc], slots: Math.min(10, Math.max(5, sc.length)) }; } return rdrafts[m.id]; }
function resultSheet(id) {
  pushSheet(() => {
    const m = S.matches.find(x => x.id === id); if (!m) return { title: 'Match removed', body: '<div class="empty-st">This match no longer exists.</div>' };
    const r = getRD(m), [l1, l2] = scoreLabels(m), [a, b] = teams(m);
    const slots = Array.from({ length: r.slots }, (_, i) => { const n = r.sc[i] || ''; return `<button class="slot ${n ? '' : 'empty'}" data-ract="pick" data-i="${i}"><span>${n ? esc(n) : `Scorer ${i + 1}`}</span></button>`; }).join('');
    const both = m.submitted?.dany && m.submitted?.isa;
    return { eb: `${esc(a.name)} vs ${esc(b.name)} · ${fmtDate(m.date)}`, title: 'Actual result', body: `
      <div class="scorebox"><label>${esc(l1)}<input class="num" type="number" inputmode="numeric" pattern="[0-9]*" min="0" id="rh" value="${esc(r.h)}"></label><span class="dash">–</span><label>${esc(l2)}<input class="num" type="number" inputmode="numeric" pattern="[0-9]*" min="0" id="ra" value="${esc(r.a)}"></label></div>
      <div class="row"><span class="sm grow" style="font-weight:700">Goalscorers</span><span class="xs mut">Same player twice = 2 goals</span></div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${slots}${r.slots < 10 ? `<button class="slot" style="border-style:dashed;justify-content:center;font-weight:600" data-ract="add">+ Add scorer (${r.slots}/10)</button>` : ''}</div>
      <div class="lock">${both ? 'Both bets are in.' : `Waiting for ${!m.submitted?.dany && !m.submitted?.isa ? 'both bets' : NAMES[m.submitted?.dany ? 'isa' : 'dany'] + "'s bet"}. Reveal unlocks when both have bet.`}</div>
      <button class="btn pri wide" style="min-height:54px" data-ract="reveal" ${both ? '' : 'disabled'}>Reveal predictions</button>
      <button class="btn ghost danger wide" data-ract="del">Delete match</button>`,
      after: () => {
        $('rh').oninput = e => r.h = e.target.value; $('ra').oninput = e => r.a = e.target.value;
        $('shb').onclick = async e => {
          const t = e.target.closest('[data-ract]'); if (!t) return; const act = t.dataset.ract;
          if (act === 'add') { r.slots = Math.min(10, r.slots + 1); redrawSheet(); }
          if (act === 'pick') { const i = Number(t.dataset.i); picker({ title: `Scorer ${i + 1}`, current: r.sc[i] || '', items: playerItems(m), onPick: v => { r.sc[i] = v; redrawSheet(); } }); }
          if (act === 'del') { if (!await ask('Delete this match?', 'Delete', true)) return; if (await run(() => B.deleteMatch(id), 'Match deleted')) { forget(id); closeSheets(); render(); } }
          if (act === 'reveal') reveal(m, r, t);
        };
      } };
  });
}
async function reveal(m, r, btn) {
  if (String(r.h).trim() === '' || String(r.a).trim() === '') return toast('Please enter the end result.');
  if (!okScore(r.h) || !okScore(r.a)) return toast('Scores must be whole numbers, like 2 or 0.');
  if (!m.submitted?.dany || !m.submitted?.isa) return toast('Both bets must be placed before revealing.');
  btn.disabled = true; btn.textContent = 'Revealing…'; markSeen(m.id);
  let done = null;
  const ok = await run(async () => { done = await B.reveal(m.id, { actualHome: cleanScore(r.h), actualAway: cleanScore(r.a), actualScorers: r.sc.map(norm).filter(Boolean).slice(0, 10) }, calcSummary); });
  if (!ok) { btn.disabled = false; btn.textContent = 'Reveal predictions'; return; }
  delete rdrafts[m.id]; closeSheets(); render(); showSummary(done || m, false);
}
function seenKey() { return 'lfcSeen:' + S.me; }
function getSeen() { try { const v = localStorage.getItem(seenKey()); return v ? JSON.parse(v) : null; } catch (e) { return []; } }
function setSeen(list) { try { localStorage.setItem(seenKey(), JSON.stringify(list.slice(-400))); } catch (e) {} }
function markSeen(id) { const l = getSeen() || []; if (!l.includes(id)) { l.push(id); setSeen(l); } }
let checkingReveals = false;
async function checkNewReveals() {
  if (!S.ready || !S.signedIn || !S.me || checkingReveals) return;
  const done = S.matches.filter(m => m.calculated);
  const seen = getSeen();
  if (seen === null) { setSeen(done.map(m => m.id)); return; }          // first run on this phone: start fresh
  const fresh = done.filter(m => !seen.includes(m.id)); if (!fresh.length) return;
  fresh.forEach(m => seen.push(m.id)); setSeen(seen);
  if ($('sum').classList.contains('on')) return;
  const m = fresh.sort((a, b) => (b.revealedAt?.seconds ?? 9e12) - (a.revealedAt?.seconds ?? 9e12))[0];
  checkingReveals = true;
  try { await B.loadPredictions(m.id); } catch (e) {}
  checkingReveals = false;
  showSummary(S.matches.find(x => x.id === m.id) || m, false, true);
}
function forget(id) { delete rdrafts[id]; Object.keys(drafts).forEach(k => { if (k.startsWith(id + ':')) delete drafts[k]; }); saveDrafts(); }

/* summary */
function predCard(key, m, sc, win) {
  const p = S.preds[m.id]?.[key];
  if (!p) return `<article class="card pad"><div class="row"><strong class="grow" style="font-size:16px">${NAMES[key]}</strong><span class="big" style="font-size:30px">+0</span></div><div class="sm mut">No prediction saved.</div></article>`;
  const [l1, l2] = scoreLabels(m);
  const hits = sc.hits.map(h => h.goals ? `<div class="hit y"><span><strong>${esc(h.player)}</strong> · ${h.goals} goal${h.goals > 1 ? 's' : ''} × ${h.per}</span><strong>+${h.points}</strong></div>` : `<div class="hit n"><span>${esc(h.player)} · no goal</span><span>0</span></div>`).join('') || '<div class="hit n">No scorers picked</div>';
  return `<article class="card pad stack pcard ${win ? 'win' : ''}" style="gap:10px"><div class="row"><div class="grow" style="font-size:16px;font-weight:700">${NAMES[key]} ${win ? '<span class="xs" style="color:var(--redk);font-weight:700;margin-left:4px">ROUND WINNER</span>' : ''}</div><div class="big" style="font-size:32px;${win ? 'color:var(--redk)' : ''}">+${sc.points}</div></div>
    <div class="sm mut">Predicted <strong style="color:var(--ink)">${esc(l1)} ${esc(p.scoreHome || '-')} – ${esc(p.scoreAway || '-')} ${esc(l2)}</strong> · ${sc.exact ? `<span style="color:var(--ok);font-weight:700">exact score +${sc.bonus}</span>` : 'no exact score'}</div><div class="stack" style="gap:6px">${sc.exact ? `<div class="hit y"><span><strong>Final score</strong> · ${esc(p.scoreHome)}–${esc(p.scoreAway)}</span><strong>+${sc.bonus}</strong></div>` : ''}${hits}</div></article>`;
}
function showSummary(m, fromHistory, byOther = false) {
  const d = scorePrediction(S.preds[m.id]?.dany, m), i = scorePrediction(S.preds[m.id]?.isa, m);
  const [a, b] = teams(m), [x, y] = resultScores(m), s = m.summary || {};
  const differs = fromHistory && (Number(s.danyPoints || 0) !== d.points || Number(s.isaPoints || 0) !== i.points);
  $('sum').innerHTML = `<div class="sumh"><div class="row"><div class="grow"><div class="eb">${fromHistory ? 'Revealed predictions' : byOther ? (m.revealedBy === S.me ? 'You revealed this on another device' : m.revealedBy ? `New reveal from ${NAMES[m.revealedBy]}` : 'New reveal') : 'Reveal complete'}</div><h2 style="margin:0;font-size:20px">Round summary</h2></div><button class="x" data-act="closeSum" aria-label="Close" style="background:rgba(255,255,255,.15);color:#fff">${ICON.x}</button></div>
    <div class="row" style="justify-content:center;gap:12px"><strong style="text-align:right" class="grow">${esc(a.name)}</strong><span class="big" style="font-size:42px">${esc(x)} – ${esc(y)}</span><strong class="grow">${esc(b.name)}</strong></div><div style="font-size:13px;text-align:center;opacity:.9">${esc(scorersText(m.actualScorers))}</div></div>
    <main style="padding-bottom:calc(var(--sb) + 16px)">${differs ? `<div class="lock" style="background:var(--redbg)">Saved under the old rules: Dany +${s.danyPoints || 0}, Isa +${s.isaPoints || 0}. The scoreboard keeps the saved points. Use Reopen to fix to recalculate.</div>` : ''}
    ${predCard('dany', m, d, d.points > i.points)}${predCard('isa', m, i, i.points > d.points)}
    <div class="card pad sm" style="text-align:center">${d.points === i.points ? 'Round drawn · ' : ''}Season leader: <strong>${esc(s.seasonLeader || '-')}</strong> (${s.seasonDany ?? '-'}–${s.seasonIsa ?? '-'}) · Overall: <strong>${esc(s.overallLeader || '-')}</strong></div>
    ${fromHistory ? `<div class="row"><button class="btn grow" data-act="reopen" data-id="${m.id}">Reopen to fix</button><button class="btn grow danger" data-act="delHist" data-id="${m.id}">${ICON.bin}Delete</button></div>` : ''}
    <button class="btn wide dark" data-act="closeSum">Done</button></main>`;
  $('sum').classList.add('on');
  if (d.exact || i.exact) confetti();
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ph = $('phone'), c = document.createElement('canvas'), W = ph.offsetWidth, H = ph.offsetHeight, dpr = Math.min(2, devicePixelRatio || 1);
  c.width = W * dpr; c.height = H * dpr; c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:60';
  ph.appendChild(c); const g = c.getContext('2d'); g.scale(dpr, dpr);
  const cols = ['#C8102E', '#A50D25', '#E31B3B', '#7A0E20', '#FFFFFF', '#F4F4F4', '#FF5A6E'];
  // burst: fast outward speeds that air drag slows quickly, then a gentle fall with sway
  const ps = Array.from({ length: 170 }, () => { const a = Math.random() * Math.PI * 2, sp = 6 + Math.random() * 16; return { x: W / 2, y: H * .32, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 5, w: 6 + Math.random() * 6, h: 9 + Math.random() * 8, r: Math.random() * 6, vr: (Math.random() - .5) * .25, c: cols[Math.floor(Math.random() * cols.length)], fall: 2.6 + Math.random() * 1.2, ph: Math.random() * 6.3, sw: .6 + Math.random() * 1.1 }; });
  const t0 = performance.now(); let last = t0;
  (function step(t) {
    const dt = Math.min(2.5, (t - last) / 16.67); last = t; const age = (t - t0) / 1000;
    g.clearRect(0, 0, W, H); let alive = 0;
    ps.forEach(p => {
      const drag = Math.pow(.9, dt);
      p.vx *= drag; p.vy = p.vy * drag + .16 * dt;
      if (p.vy > p.fall) p.vy = p.fall;                       // slow terminal fall
      p.x += (p.vx + Math.sin(age * 2.4 + p.ph) * p.sw * Math.min(1, age)) * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      if (p.y < H + 30) alive++;
      const flip = Math.abs(Math.cos(age * 5 + p.ph));      // paper flutter
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.strokeStyle = 'rgba(0,0,0,.12)';
      g.fillRect(-p.w / 2, -p.h * flip / 2, p.w, p.h * flip); g.strokeRect(-p.w / 2, -p.h * flip / 2, p.w, p.h * flip); g.restore();
    });
    if (alive && age < 5.6) requestAnimationFrame(step); else c.remove();
  })(t0);
}

/* ---------- events ---------- */
$('phone').addEventListener('click', async e => {
  const nb = e.target.closest('#nav button'); if (nb) { tab = nb.dataset.tab; standView = 'table'; $('main').scrollTop = 0; render(); return; }
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, id = t.dataset.id, m = id && S.matches.find(x => x.id === id);
  switch (a) {
    case 'help': { e.stopPropagation(); showTip(t); return; }
    case 'closeSheet': popSheet(); break;
    case 'closeSum': $('sum').classList.remove('on'); break;
    case 'whoami': await B.setMe(other(S.me)); render(); toast(`Now testing as ${NAMES[S.me]}`); break;
    case 'setMe': await B.setMe(t.dataset.who); render(); break;
    case 'goMore': tab = 'more'; render(); break;
    case 'toggle': { const k = id + ':' + S.me; const placed = !!S.preds[id]?.[S.me] || !!m?.submitted?.[S.me]; openCards[k] = !(openCards[k] ?? !placed); render(); break; }
    case 'newMatch': if (seasonObj(S.config.activeSeasonId).closed) return toast('This season is closed. Create or activate a season under Standings → Seasons.'); newMatchSheet(t.dataset.type); break;
    case 'pickPred': { if (S.preds[id]?.[S.me]) return toast('Your bet is locked in.'); const d = getDraft(m), i = Number(t.dataset.i); picker({ title: `Scorer ${i + 1}`, current: d.scorers[i], items: playerItems(m), onPick: v => { d.scorers[i] = v; saveDrafts(); render(); } }); break; }
    case 'savePred': {
      if (S.preds[id]?.[S.me]) return toast('Your bet is locked in.');
      const d = getDraft(m), sc = d.scorers.map(norm).filter(Boolean);
      if (new Set(sc.map(low)).size !== sc.length) return toast('You picked the same player twice. Choose 3 different goalscorers.');
      if (String(d.scoreHome).trim() === '' || String(d.scoreAway).trim() === '' || sc.length < 3) return toast('Fill in the score and all 3 goalscorers before placing your bet.');
      if (!okScore(d.scoreHome) || !okScore(d.scoreAway)) return toast('Scores must be whole numbers, like 2 or 0.');
      t.disabled = true; t.textContent = 'Saving…';
      if (await run(() => B.savePrediction(id, { scoreHome: cleanScore(d.scoreHome), scoreAway: cleanScore(d.scoreAway), scorers: sc.slice(0, 3) }), 'Bet placed')) { delete drafts[id + ':' + S.me]; saveDrafts(); openCards[id + ':' + S.me] = false; }
      render(); break;
    }
    case 'result': resultSheet(id); break;
    case 'retryLoad': t.disabled = true; t.textContent = 'Loading…'; await B.retry(); render(); break;
    case 'openHistory': standView = 'history'; $('main').scrollTop = 0; render(); break;
    case 'openStats': standView = 'stats'; $('main').scrollTop = 0; render(); break;
    case 'statsTab': statsTab = t.dataset.k; render(); break;
    case 'pickStandSeason': {
      e.stopPropagation();
      showMenu(t, (S.config.seasons || []).map(se => ({ label: (se.id === curSeason() && standTab === 'current' ? '✓ ' : '') + se.name + (se.id === S.config.activeSeasonId ? ' (active)' : ''), fn: () => { standSeason = se.id; standTab = 'current'; render(); } })));
      return;
    }
    case 'seasonMenu': {
      e.stopPropagation(); const sid = t.dataset.sid, se = seasonObj(sid), active = sid === S.config.activeSeasonId;
      const items = [];
      if (active && !se.closed) items.push({ label: 'Close season', fn: async () => {
        const w = seasonWinner(sid);
        const openN = S.matches.filter(x => x.seasonId === sid && !x.calculated).length;
        if (!await ask(`Close season ${se.name}?\n\nWinner: ${w.winner} (Dany ${w.dany} – ${w.isa} Isa)${openN ? `\n\nNote: ${openN} open match${openN === 1 ? ' has' : 'es have'} not been revealed yet. Reveal or delete ${openN === 1 ? 'it' : 'them'} first if they should count.` : ''}`, 'Close season')) return;
        await run(() => B.saveConfig({ seasons: S.config.seasons.map(x => x.id === sid ? { ...x, closed: true, winner: w.winner, final: { dany: w.dany, isa: w.isa } } : x) }), `Season closed · ${w.winner === 'Draw' ? 'it is a draw' : w.winner + ' wins'}`); render(); } });
      else items.push({ label: 'Activate', fn: async () => {
        await run(() => B.saveConfig({ seasons: S.config.seasons.map(x => x.id === sid ? (({ winner, final, ...rest }) => ({ ...rest, closed: false }))(x) : x), activeSeasonId: sid }), `${se.name} is active`); render(); } });
      items.push({ label: 'Delete', danger: true, fn: async () => {
        const used = S.matches.filter(x => x.seasonId === sid).length;
        if (S.config.seasons.length < 2) return toast('You need at least one season. Create another first.');
        if (!await ask(`Delete season "${se.name}"?${used ? `\n\nIt has ${used} match event(s). The matches stay in history, but the season option is removed.` : ''}`, 'Delete', true)) return;
        const rest = S.config.seasons.filter(x => x.id !== sid);
        await run(() => B.saveConfig({ seasons: rest, activeSeasonId: active ? rest[0].id : S.config.activeSeasonId })); if (standSeason === sid) standSeason = null; render(); } });
      showMenu(t, items); return;
    }
    case 'newSeason': pushSheet(() => ({ title: 'New season', body: `<form class="stack" data-form="addSeason"><label class="stack sm" style="gap:6px;font-weight:600">Season name<input class="fld" name="name" placeholder="e.g. 2027/28" required autocomplete="off"></label><p class="note" style="margin:0">The new season becomes the active one.</p><button class="btn pri wide" style="min-height:52px" type="submit">Create season</button></form>`, after: () => { const i = document.querySelector('#shb [name=name]'); if (i) i.focus(); } })); break;
    case 'backStand': standView = 'table'; $('main').scrollTop = 0; render(); break;
    case 'standTab': standTab = t.dataset.k; render(); break;
    case 'addPlayerSheet': pushSheet(() => ({ eb: 'Liverpool squad', title: 'Add player', body: `<form class="stack" data-form="addPlayer"><label class="stack sm" style="gap:6px;font-weight:600">Player name<input class="fld" name="name" placeholder="e.g. Mohamed Salah" required autocomplete="off"></label><label class="stack sm" style="gap:6px;font-weight:600">Scoring tier<select class="fld" name="tier">${TIERS.map(([p, l]) => `<option value="${p}">${l}: ${p} pt${p > 1 ? 's' : ''}</option>`).join('')}</select></label><button class="btn pri wide" style="min-height:52px" type="submit">Add player</button></form>`, after: () => { const i = document.querySelector('#shb [name=name]'); if (i) i.focus(); } })); break;
    case 'seasons': pushSheet(() => ({ title: 'Seasons', body: seasonsSection() })); break;
    case 'showBet': { const k = id + ':' + S.me; showBet[k] = !showBet[k]; render(); break; }
    case 'delOpen': { const [ta, tb] = teams(m); if (!await ask(`Delete ${ta.name} vs ${tb.name}?\n\nBoth predictions for this match are removed too. You can then create it again with the right info.`, 'Delete', true)) return; if (await run(() => B.deleteMatch(id), 'Match deleted')) { forget(id); render(); } break; }
    case 'check': await run(() => B.loadPredictions(id)); showSummary(S.matches.find(x => x.id === id) || m, true); break;
    case 'reopen': {
      if (!await ask('Reopen this match? It goes back to open matches so you can fix the result. Its points leave the scoreboard until you reveal again.', 'Reopen')) return;
      $('sum').classList.remove('on');
      if (await run(() => B.updateMatch(id, { revealed: false, calculated: false, summary: null }), m.seasonId !== S.config.activeSeasonId ? 'Reopened. It shows when its season is active.' : 'Match reopened')) { delete rdrafts[id]; tab = m.gameType === 'lfc' ? 'lfc' : 'other'; openCards[id + ':' + S.me] = true; render(); }
      break;
    }
    case 'delHist': if (!await ask('Delete this completed match? Scores update automatically.', 'Delete', true)) return; $('sum').classList.remove('on'); if (await run(() => B.deleteMatch(id), 'Match deleted')) { forget(id); render(); } break;
    case 'playerMenu': {
      e.stopPropagation(); const pid = t.dataset.pid;
      showMenu(t, [
        { label: 'Edit', fn: async () => { const list = S.config.players.map(x => ({ ...x })); const p = list.find(x => x.id === pid); if (!p) return; const v = await ask(`Edit ${p.name}`, 'Save', false, p.name); if (renamed(list, pid, v, true)) { await run(() => B.saveConfig({ players: list })); render(); } } },
        { label: 'Delete', danger: true, fn: async () => { const p = S.config.players.find(x => x.id === pid); if (!p) return; if (!await ask(`Delete ${p.name}?`, 'Delete', true)) return; await run(() => B.saveConfig({ players: S.config.players.filter(x => x.id !== pid) })); render(); } }
      ]);
      return;
    }
    case 'export': if (B.canDownload) { await run(() => B.exportBackup(), 'Backup exported'); } else exportSheet(); break;
    case 'signOut': if (!await ask('Sign out?', 'Sign out')) return; await run(() => B.signOut()); closeSheets(); $('sum').classList.remove('on'); tab = defaultView(); standView = 'table'; render(); break;
    case 'reset': if (!await ask('Reset the test copy back to your backup? Everything you tried here is wiped.', 'Reset', true)) return; await B.reset(); drafts = {}; saveDrafts(); for (const k in rdrafts) delete rdrafts[k]; tab = defaultView(); render(); toast('Back to your backup: 27–20'); break;
  }
});
$('phone').addEventListener('input', e => { const f = e.target.dataset.f; if (!f) return; const m = S.matches.find(x => x.id === e.target.dataset.id); if (!m) return; getDraft(m)[f] = e.target.value; saveDrafts(); });
$('phone').addEventListener('change', e => {
  const c = e.target.dataset.chg; if (!c) return;
  if (c === 'tier') { const list = S.config.players.map(x => ({ ...x })); const p = list.find(x => x.id === e.target.dataset.pid); p.points = Number(e.target.value); run(() => B.saveConfig({ players: list })).then(render); }
  if (c === 'import') { importFile(e.target.files[0]); e.target.value = ''; }
  if (c === 'defview') { try { localStorage.setItem('lfcDefaultView', e.target.value); } catch (err) {} toast('Default view saved'); }
  if (c === 'dark') { try { localStorage.setItem('lfcTheme', e.target.checked ? 'dark' : 'light'); } catch (err) {} applyTheme(); }
});
$('phone').addEventListener('submit', async e => {
  const f = e.target.dataset.form; if (!f) return; e.preventDefault(); if (document.activeElement && e.target.contains(document.activeElement)) document.activeElement.blur(); const fd = new FormData(e.target), name = norm(fd.get('name')); if (!name && f !== 'bonus') return;
  if (f === 'addPlayer') { if (S.config.players.some(p => low(p.name) === low(name))) return toast('Already in the squad'); if (await run(() => B.saveConfig({ players: [...S.config.players, { id: uid(), name, points: Number(fd.get('tier')) }] }), `${name} added`)) closeSheets(); render(); }
  if (f === 'addSeason') { const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''); if (!id) return toast('Use letters or numbers in the season name, e.g. 2027/28.'); if (S.config.seasons.some(s => s.id === id)) return toast('That season already exists.'); if (await run(() => B.saveConfig({ seasons: [...S.config.seasons, { id, name }], activeSeasonId: id }), `Season ${name} created`)) { standSeason = null; popSheet(); } render(); }
  if (f === 'bonus') { const v = Number(fd.get('bonus')); if (!Number.isInteger(v) || v < 0 || v > 50) return toast('Use a whole number from 0 to 50.'); await run(() => B.saveConfig({ exactScorePoints: v }), `Exact score now gives +${v}`); render(); }
});
const lw = $('loginWho');
if (lw) lw.addEventListener('click', e => { const b = e.target.closest('[data-who]'); if (!b) return; B.setMe(b.dataset.who); lw.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, btn = f.querySelector('button[type=submit]');
  btn.disabled = true; btn.textContent = 'Signing in…';
  await run(() => B.signIn(f.email.value.trim(), f.password.value));
  btn.disabled = false; btn.textContent = 'Sign in'; f.password.value = ''; render();
});

function exportSheet() {
  const txt = JSON.stringify(B.backupObject(), null, 2);
  pushSheet(() => ({ eb: 'Backup', title: 'Export backup', body: `<p class="sm mut" style="margin:0">On the real site this button downloads the .json file. This test window can't save files, so here you can copy the backup instead.</p><button class="btn pri wide" id="cpy">Copy backup text</button><textarea class="fld" style="height:160px;padding:10px;font-size:12px;font-family:ui-monospace,monospace" readonly>${esc(txt.slice(0, 4000))}${txt.length > 4000 ? '\n…' : ''}</textarea>`,
    after: () => { $('cpy').onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Backup copied'); } catch (e) { toast('Copy was blocked here'); } }; } }));
}
async function importFile(file) {
  if (!file) return;
  let b;
  try { b = JSON.parse(await file.text()); } catch (e) { return toast('That file is not valid JSON.'); }
  if (!b || !b.configState || !Array.isArray(b.matches)) return toast('This does not look like a Prediction League backup.');
  if (!await ask('Import backup? This replaces config, matches, predictions and history with the backup file.', 'Import', true)) return;
  { const l = getSeen() || []; b.matches.forEach(m => { if (m.calculated && !l.includes(m.id)) l.push(m.id); }); setSeen(l); }   // no reveal pop-ups for restored matches
  toast('Importing…');
  await run(() => B.importBackup(b), 'Backup imported'); render();
}

/* ---------- help popover ---------- */
function showTip(btn) {
  const tip = $('tip'), ph = $('phone');
  if (tip.classList.contains('on') && tip.dataset.for === btn.dataset.help) { hideTip(); return; }
  const scale = ph.getBoundingClientRect().width / ph.offsetWidth || 1;
  const pr = ph.getBoundingClientRect(), br = btn.getBoundingClientRect();
  tip.textContent = btn.dataset.help; tip.dataset.for = btn.dataset.help; tip.classList.add('on'); openedAt = Date.now();
  const top = (br.bottom - pr.top) / scale + 6;
  const right = Math.max(12, (pr.right - br.right) / scale - 4);
  tip.style.top = top + 'px'; tip.style.right = right + 'px';
  const room = ph.offsetHeight - top - 90;
  if (tip.offsetHeight > room) tip.style.top = Math.max(12, (br.top - pr.top) / scale - tip.offsetHeight - 6) + 'px';
}
function showMenu(btn, items) {
  hideTip();
  const m = $('menu'), ph = $('phone');
  if (m.classList.contains('on') && m._btn === btn) { hideMenu(); return; }
  const scale = ph.getBoundingClientRect().width / ph.offsetWidth || 1;
  const pr = ph.getBoundingClientRect(), br = btn.getBoundingClientRect();
  m.innerHTML = items.map((it, i) => `<button role="menuitem" data-mi="${i}" class="${it.danger ? 'danger' : ''}">${esc(it.label)}</button>`).join('');
  m._btn = btn; m.classList.add('on'); openedAt = Date.now();
  let top = (br.bottom - pr.top) / scale + 4;
  if (top + m.offsetHeight > ph.offsetHeight - 80) top = (br.top - pr.top) / scale - m.offsetHeight - 4;
  let right = Math.max(12, (pr.right - br.right) / scale);
  if (ph.offsetWidth - right - m.offsetWidth < 12) right = Math.max(12, ph.offsetWidth - m.offsetWidth - 12);
  m.style.top = top + 'px'; m.style.right = right + 'px';
  m.onclick = e => { const b = e.target.closest('[data-mi]'); if (!b) return; hideMenu(); items[Number(b.dataset.mi)].fn(); };
  m.querySelector('button').focus();
}
function reanchorMenu() {
  const m = $('menu'); if (!m || !m.classList.contains('on') || !m._btn || document.body.contains(m._btn)) return;
  const old = m._btn, sel = ['data-act', 'data-pid', 'data-sid', 'data-mact', 'data-iid'].filter(k => old.hasAttribute(k)).map(k => `[${k}="${CSS.escape(old.getAttribute(k))}"]`).join('');
  const nb = sel && document.querySelector(sel); if (nb) m._btn = nb; else hideMenu();
}
function hideMenu() { const m = $('menu'); m.classList.remove('on'); m._btn = null; }
function hideTip() { const t = $('tip'); t.classList.remove('on'); delete t.dataset.for; }
document.addEventListener('click', e => { if (!e.target.closest('[data-act=help]') && !e.target.closest('#tip')) hideTip(); const mb = $('menu')._btn; if (!e.target.closest('#menu') && !(mb && mb.contains(e.target))) hideMenu(); }, true);
$('main').addEventListener('scroll', () => { if (rendering || Date.now() - openedAt < 400) return; hideTip(); hideMenu(); }, { passive: true });
document.addEventListener('scroll', e => { if (e.target.id === 'shb' && Date.now() - openedAt >= 400) hideMenu(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { hideMenu(); hideTip(); } });

/* ---------- layout ---------- */
function fit() {
  if (!B.frame) {
    document.body.classList.add('full');
    return;
  }
  const full = innerWidth <= 500;
  document.body.classList.toggle('full', full);
  $('phone').style.transform = full ? '' : `scale(${Math.min(1, (innerHeight - 40) / 896, (innerWidth - 40) / 414)})`;
}
addEventListener('resize', () => { fit(); fitPickNames(); }); fit();
if (TEST) ['dany', 'isa'].forEach(k => { try { if (!localStorage.getItem('lfcSeen:' + k)) localStorage.setItem('lfcSeen:' + k, JSON.stringify(S.matches.filter(m => m.calculated).map(m => m.id))); } catch (e) {} });
B.onChange = render;
render();
}


/* ---------------- Firebase backend ---------------- */
const S = { config: defaultConfig(), matches: [], preds: {}, me: null, signedIn: false, ready: false };
let app, auth, db, profile = null;
let unsubConfig = null, unsubMatches = null;
const fullyLoaded = new Set();   // revealed matches whose both bets are loaded
const betSubs = new Map();   // matchId -> unsubscribe, for YOUR bet on each open match
const configRef = () => doc(db, "config", "current");
const changed = () => B.onChange && B.onChange();

function stopListeners() {
  if (unsubConfig) unsubConfig(); if (unsubMatches) unsubMatches();
  betSubs.forEach(u => u()); betSubs.clear(); unsubConfig = unsubMatches = null;
}
// Only your own bet on each OPEN match is watched live. Both bets of a revealed
// match are fetched once, when they are shown (history details, reveal pop-up).
function syncBetListeners() {
  const open = new Set(S.matches.filter(m => !m.calculated).map(m => m.id));
  betSubs.forEach((u, id) => { if (!open.has(id)) { u(); betSubs.delete(id); } });
  open.forEach(id => {
    if (betSubs.has(id)) return;
    betSubs.set(id, onSnapshot(doc(db, "matches", id, "predictions", S.me), snap => {
      S.preds[id] = S.preds[id] || {};
      S.preds[id][S.me] = snap.exists() ? { id: snap.id, ...snap.data() } : null;
      changed();
    }, err => console.warn("Bet listener", id, err.code)));
  });
}
function loadFailed(err) {
  console.error(err);
  if (S.ready) return;
  B.loadError = err && (err.code === 'unavailable' || !navigator.onLine) ? 'No connection right now. Check your signal and try again.'
    : err && err.code === 'permission-denied' ? 'Firebase refused access for this account.' : 'Something went wrong while loading.';
  changed();
}
async function startCloud() {
  B.loadError = '';
  const snap = await getDoc(configRef());
  if (!snap.exists()) await setDoc(configRef(), { ...defaultConfig(), updatedAt: serverTimestamp() });
  unsubConfig = onSnapshot(configRef(), s => {
    if (!s.exists()) return;
    S.config = { ...defaultConfig(), ...s.data() };
    S.ready = true; B.loadError = ''; changed();
  }, loadFailed);
  unsubMatches = onSnapshot(collection(db, "matches"), s => {
    S.matches = s.docs.map(d => ({ id: d.id, ...d.data() }));
    syncBetListeners(); changed();
  }, loadFailed);
}
async function fetchPredictions(matchId) {
  const snap = await getDocs(collection(db, "matches", matchId, "predictions"));
  S.preds[matchId] = {};
  snap.docs.forEach(d => { S.preds[matchId][d.id] = { id: d.id, ...d.data() }; });
}

const B = {
  S, test: false, frame: false, canDownload: true, crest: "liverpool-logo.svg", status: "Live cloud sync", authMessage: "", loadError: "",
  async setMe() {},
  async signIn(email, password) {
    if (!auth) throw new Error("Firebase config needed (firebase-config.js).");
    B.authMessage = "Signing in…"; changed();
    try { await signInWithEmailAndPassword(auth, email, password); }
    catch (e) { B.authMessage = "Sign-in failed"; throw new Error("Sign-in failed. Check email and password."); }
  },
  async signOut() { await signOut(auth); },
  async saveConfig(patch) {
    Object.assign(S.config, patch);
    await setDoc(configRef(), { ...S.config, ...patch, updatedAt: serverTimestamp() }, { merge: true });
  },
  async createMatch(data) {
    if (data.gameType === "lfc" && !data.opponent) throw new Error("Opponent is missing.");
    await addDoc(collection(db, "matches"), {
      ...data, seasonId: S.config.activeSeasonId, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      revealed: false, calculated: false, submitted: {}, actualHome: "", actualAway: "", actualScorers: []
    });
  },
  async savePrediction(matchId, d) {
    const match = S.matches.find(m => m.id === matchId);
    if (!match) throw new Error("Match was not found.");
    if (match.revealed) throw new Error("This match has already been revealed, so predictions are locked.");
    if (S.preds[matchId]?.[S.me] || match.submitted?.[S.me]) throw new Error("Your bet is locked in.");
    await setDoc(doc(db, "matches", matchId, "predictions", profile.key), {
      ownerKey: profile.key, ownerName: profile.name, scoreHome: d.scoreHome, scoreAway: d.scoreAway, scorers: d.scorers, submittedAt: serverTimestamp()
    }, { merge: true });
    await updateDoc(doc(db, "matches", matchId), { [`submitted.${profile.key}`]: true, updatedAt: serverTimestamp() });
  },
  async deleteMatch(matchId) {
    // Delete both bets by name: the rules don't allow listing them before a reveal.
    await Promise.all(["dany", "isa"].map(k => deleteDoc(doc(db, "matches", matchId, "predictions", k)).catch(e => console.warn("Could not delete bet", k, e.code))));
    await deleteDoc(doc(db, "matches", matchId));
  },
  async updateMatch(matchId, patch) { await updateDoc(doc(db, "matches", matchId), { ...patch, updatedAt: serverTimestamp() }); },
  async loadPredictions(matchId) { const m = S.matches.find(x => x.id === matchId); if (m?.revealed) await fetchPredictions(matchId); },
  async loadPredictionsMany(ids) {   // both bets of revealed matches, fetched once per session (for Stats → Picks)
    const todo = ids.filter(id => !fullyLoaded.has(id) && S.matches.find(x => x.id === id)?.revealed);
    for (let i = 0; i < todo.length; i += 8) await Promise.all(todo.slice(i, i + 8).map(id => fetchPredictions(id).then(() => fullyLoaded.add(id))));
  },
  async reveal(matchId, actual, calcSummary) {
    const match = S.matches.find(m => m.id === matchId); if (!match) throw new Error("Match was not found.");
    const ref = doc(db, "matches", matchId);
    // 1) reveal first so the rules allow reading both bets, 2) read both bets, 3) score and save.
    await updateDoc(ref, { ...actual, revealed: true, revealedBy: S.me, revealedAt: serverTimestamp() });
    await fetchPredictions(matchId);
    const updated = { ...match, ...actual, revealed: true, revealedBy: S.me };
    const summary = calcSummary(updated);
    await updateDoc(ref, { calculated: true, summary, updatedAt: serverTimestamp() });
    const done = { ...updated, calculated: true, summary, revealedAt: { seconds: Math.floor(Date.now() / 1000) } };
    const i = S.matches.findIndex(m => m.id === matchId); if (i !== -1) S.matches[i] = done;
    return done;
  },
  async exportBackup() {
    const all = [], preds = {};
    (await getDocs(collection(db, "matches"))).docs.forEach(d => all.push({ id: d.id, ...d.data() }));
    for (const m of all) {
      preds[m.id] = {};
      if (m.revealed) (await getDocs(collection(db, "matches", m.id, "predictions"))).docs.forEach(p => { preds[m.id][p.id] = { id: p.id, ...p.data() }; });
      else { const own = await getDoc(doc(db, "matches", m.id, "predictions", S.me)); if (own.exists()) preds[m.id][S.me] = { id: own.id, ...own.data() }; }
    }
    const blob = new Blob([JSON.stringify({ version: 20, exportedAt: new Date().toISOString(), configState: S.config, matches: all, predictionsByMatch: preds }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = `prediction-league-full-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  async importBackup(backup) {
    // 1) write the backup's matches and bets (matches with the same id are replaced)
    const keep = new Set();
    for (const m of backup.matches) {
      const { id, ...data } = m; if (!id) continue; keep.add(id);
      await setDoc(doc(db, "matches", id), { ...data, restoredAt: serverTimestamp() }, { merge: false });
      for (const [pid, pdata] of Object.entries(backup.predictionsByMatch?.[id] || {})) {
        if (pid !== "dany" && pid !== "isa") continue;
        const { id: _ignored, ...clean } = pdata || {};
        await setDoc(doc(db, "matches", id, "predictions", pid), clean, { merge: false });
      }
    }
    // 2) remove matches that are not in the backup
    for (const cur of (await getDocs(collection(db, "matches"))).docs) if (!keep.has(cur.id)) await B.deleteMatch(cur.id);
    // 3) settings last
    await setDoc(configRef(), { ...backup.configState, updatedAt: serverTimestamp() }, { merge: false });
  },
  async retry() { stopListeners(); B.loadError = ''; changed(); try { await startCloud(); } catch (e) { loadFailed(e); } },
  async reset() {}
};

function boot() {
  startApp(B);
  if (!(firebaseConfig && firebaseConfig.apiKey && !firebaseConfig.apiKey.includes("PASTE_"))) { B.authMessage = "Firebase config needed"; changed(); return; }
  app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, async user => {
    stopListeners(); B.loadError = "";
    S.matches = []; S.preds = {}; S.ready = false;
    if (!user) { profile = null; S.me = null; S.signedIn = false; B.authMessage = "Signed out"; changed(); return; }
    profile = USER_PROFILES_BY_UID[user.uid];
    if (!profile) { S.signedIn = false; B.authMessage = "Not allowed"; changed(); alert("This Firebase user UID is not listed in USER_PROFILES_BY_UID inside firebase-config.js."); return; }
    S.me = profile.key; S.signedIn = true; B.authMessage = ""; changed();
    try { await startCloud(); } catch (e) { loadFailed(e); }
  });
}

// Clear any old cached service worker (kept from earlier versions).
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      if (window.caches) { const keys = await caches.keys(); await Promise.all(keys.map(k => caches.delete(k))); }
    } catch (e) { console.warn("Could not clear old service worker cache:", e); }
  });
}

boot();
