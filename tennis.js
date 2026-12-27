'use strict';
/* Partie tennis, ATP et WTA.
   - data/tennis : archive libre jusqu'à Roland-Garros 2026 (voir data/tennis/LICENCE.txt).
   - circuit.js : les résultats depuis, demandés à ESPN par l'appareil. Scores complets, mais pas les aces ni les stats de service.
   - fichiers TennisMyLife : choisis par l'utilisateur, gardés uniquement dans son navigateur, jamais publiés. */
{
const SHARDS = 128;
const SOURCE = 'https://stats.tennismylife.org/tennis-match-database';
const FILES = 'https://stats.tennismylife.org/data/';
const ROUNDS = { ER: 9, R128: 10, R64: 11, R32: 12, R16: 13, RR: 14, QF: 15, SF: 16, BR: 17, F: 18 };
const ROUND_CODES = { R128: '1/64', R64: '1/32', R32: '1/16', R16: '1/8', QF: '1/4', SF: '1/2', RR: 'P', BR: '3e', ER: '1er' };
const ROUND_NAMES = { R128: '64es de finale', R64: '32es de finale', R32: '16es de finale', R16: '8es de finale', RR: 'poule', QF: 'quart de finale', SF: 'demi-finale', BR: '3e place', F: 'finale', ER: '1er tour' };
const SURFACES = { H: 'dur', C: 'terre battue', G: 'gazon', P: 'moquette', '?': 'surface inconnue' };
const SERVE = ['ace', 'df', 'svpt', 'in1', 'won1', 'won2', 'games', 'bpSaved', 'bpFaced'];
const CSV_SERVE = ['ace', 'df', 'svpt', '1stIn', '1stWon', '2ndWon', 'SvGms', 'bpSaved', 'bpFaced'];

/* ---------- Stats ---------- */
// get renvoie null quand la stat n'a pas été relevée : le match est alors écarté, pas compté comme raté.
const both = (a, b, fn) => (a == null || b == null ? null : fn(a, b));
const pct = (a, b) => (a == null || !b ? null : Math.round((a / b) * 100));
const STATS = {
  win: { chip: 'Victoire', one: 'victoire', many: 'victoires', fixed: 1, words: ['victoire', 'défaite'], title: 'Victoires', show: (v) => (v ? 'Victoire' : 'Défaite'), get: (g) => (g.win ? 1 : 0) },
  ace: { chip: 'Aces', one: 'ace', many: 'aces', def: 5, get: (g) => g.me.ace },
  df: { chip: 'Doubles fautes', one: 'double faute', many: 'doubles fautes', def: 3, get: (g) => g.me.df },
  gw: { chip: 'Jeux gagnés', one: 'jeu gagné', many: 'jeux gagnés', def: 12, get: (g) => g.gw },
  tg: { chip: 'Jeux dans le match', one: 'jeu dans le match', many: 'jeux dans le match', def: 22, get: (g) => both(g.gw, g.gl, (a, b) => a + b) },
  sw: { chip: 'Sets gagnés', one: 'set gagné', many: 'sets gagnés', def: 2, get: (g) => g.sw },
  bk: { chip: 'Breaks réussis', one: 'break réussi', many: 'breaks réussis', def: 3, get: (g) => both(g.him.bpFaced, g.him.bpSaved, (a, b) => a - b) },
  s1: { chip: '1er set gagné', one: '1er set gagné', many: '1er set gagné', fixed: 1, title: '1er set gagné', show: (v) => (v ? '1er set gagné' : '1er set perdu'), get: (g) => g.s1 },
  cl: { chip: 'Victoire sans perdre un set', one: 'victoire sans perdre un set', many: 'victoires sans perdre un set', fixed: 1, swing: true, title: 'Victoires sans perdre un set', show: (v) => (v ? 'Aucun set perdu' : 'Au moins un set perdu'), get: (g) => (g.sl == null || g.ret ? null : Number(g.win && g.sl === 0)) },
  gd: { chip: 'Jeux d\'avance', one: 'jeu d\'avance', many: 'jeux d\'avance', def: 4, swing: true, get: (g) => both(g.gw, g.gl, (a, b) => Math.max(0, a - b)) }, // swing : rien n'est sûr avant la fin, et un abandon annule le pari. 0 = derrière ou à égalité
  st: { chip: 'Sets dans le match', one: 'set dans le match', many: 'sets dans le match', def: 3, get: (g) => both(g.sw, g.sl, (a, b) => a + b) },
  tb: { chip: 'Tie-breaks joués', one: 'tie-break joué', many: 'tie-breaks joués', def: 1, get: (g) => g.tb },
  fs: { chip: '% 1res balles', one: '% de 1res balles', many: '% de 1res balles', def: 60, get: (g) => pct(g.me.in1, g.me.svpt) },
  fw: { chip: '% pts gagnés sur 1re', one: '% gagnés sur 1re balle', many: '% gagnés sur 1re balle', def: 70, get: (g) => pct(g.me.won1, g.me.in1) },
  sg: { chip: '% pts gagnés sur 2e', one: '% gagnés sur 2e balle', many: '% gagnés sur 2e balle', def: 50, get: (g) => both(g.me.svpt, g.me.in1, (a, b) => pct(g.me.won2, a - b)) },
  bl: { chip: 'Breaks concédés', one: 'break concédé', many: 'breaks concédés', def: 2, get: (g) => both(g.me.bpFaced, g.me.bpSaved, (a, b) => a - b) },
  bs: { chip: 'Balles de break sauvées', one: 'balle de break sauvée', many: 'balles de break sauvées', def: 3, get: (g) => g.me.bpSaved },
  oa: { chip: 'Aces de l\'adversaire', one: 'ace adverse', many: 'aces adverses', def: 5, get: (g) => g.him.ace },
  ta: { chip: 'Aces dans le match', one: 'ace dans le match', many: 'aces dans le match', def: 10, get: (g) => both(g.me.ace, g.him.ace, (a, b) => a + b) },
  min: { chip: 'Durée', one: 'minute', many: 'minutes', def: 90, get: (g) => g.min },
};

/* ---------- Score ---------- */
// « 6-4 3-6 7-6(5) » est écrit du côté du vainqueur : on le lit, puis on le retourne pour le perdant.
function readScore(score, win) {
  const none = { text: score || '', gw: null, gl: null, sw: null, sl: null, tb: null, s1: null, ret: false };
  const parts = (score || '').trim().split(/\s+/);
  const ret = /RET|DEF|ABD|ABN/i.test(score || '');
  const sets = parts.map((p) => /^(\[?)(\d{1,2})-(\d{1,2})(?:\((\d+)\))?\]?$/.exec(p)).filter(Boolean)
    .map((m) => ({ super: Boolean(m[1]), a: Number(m[win ? 2 : 3]), b: Number(m[win ? 3 : 2]), tie: m[4] }));
  if (!sets.length) return none;
  const done = (x, i) => !ret || i < sets.length - 1 || (Math.max(x.a, x.b) >= 6 && (Math.abs(x.a - x.b) >= 2 || Math.max(x.a, x.b) === 7));
  const sum = (fn) => sets.reduce((n, x, i) => n + fn(x, i), 0);
  return {
    text: sets.map((x) => (x.super ? `[${x.a}-${x.b}]` : `${x.a}-${x.b}${x.tie ? `(${x.tie})` : ''}`)).join(' ') + (ret ? ' ab.' : ''),
    gw: sum((x) => (x.super ? 0 : x.a)), gl: sum((x) => (x.super ? 0 : x.b)),
    sw: sum((x, i) => (done(x, i) && x.a > x.b ? 1 : 0)), sl: sum((x, i) => (done(x, i) && x.b > x.a ? 1 : 0)),
    tb: sum((x) => (!x.super && (x.tie !== undefined || (Math.max(x.a, x.b) === 7 && x.a + x.b === 13)) ? 1 : 0)), // « 7-6 » sans le détail en est un aussi
    s1: done(sets[0], 0) ? Number(sets[0].a > sets[0].b) : null, ret,
  };
}

const toDate = (n) => new Date(Date.UTC(Math.floor(n / 10000), (Math.floor(n / 100) % 100) - 1, n % 100));
const serve = (values) => Object.fromEntries(SERVE.map((k, i) => [k, values[i] ?? null]));
// Les fichiers écrivent « Davis Cup Finals F: RTF vs ITA » ou « Us Open ».
const cupName = (t) => (/^Davis Cup/i.test(t) ? 'Coupe Davis' : /^(BJK|Billie Jean King|Fed) Cup/i.test(t) ? 'BJK Cup' : t.replace(/^Us Open/, 'US Open'));
function makeGame({ season, day, exact, tourney, surface, comp, round, opp, oppName, oppRank, win, min, score, me, him }) {
  const r = readScore(score, win);
  return { season, date: toDate(day), exact, tourney: cupName(tourney), surface, comp, round, order: ROUNDS[round] || 0, opp: String(opp), oppName, oppRank: oppRank || null, win: Boolean(win), min: min || null, score: r.text, ...r, me: serve(me), him: serve(him) };
}

/* ---------- Archive publiée avec le site ---------- */
const once = new Map();
function local(path) {
  if (!once.has(path)) {
    const p = getJSON(`data/tennis/${path}`);
    p.catch(() => once.delete(path));
    once.set(path, p);
  }
  return once.get(path);
}
const nameKey = (s) => plain(s).replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

// « Soonwoo Kwon » et « Soon Woo Kwon » : mêmes lettres, découpage différent.
const letters = (key) => [...key.replace(/ /g, '')].sort().join('');

let people; // promesse d'une Map 'atp:207989' → fiche, avec ses résultats récents (.recent) et les numéros ESPN (.numbers)
function loadPeople() {
  if (!people) {
    const job = gather();
    people = job;
    job.catch(() => { if (people === job) people = null; });
  }
  return people;
}
async function gather() {
  const map = Object.assign(new Map(), { recent: new Map(), numbers: new Map(), find: {} });
  for (const tour of ['atp', 'wta']) {
    for (const [id, name, country, matches, last, best, hand, height, born] of await local(`index-${tour}.json`)) {
      map.set(`${tour}:${id}`, { id: `${tour}:${id}`, tour, name, country, matches, last, best, hand, height, born, key: nameKey(name) });
    }
  }
  for (const file of await imports()) {
    for (const p of file.people) {
      const old = map.get(p.id);
      if (old) old.last = Math.max(old.last, file.year);
      else map.set(p.id, { ...p, tour: file.tour, matches: 0, last: file.year, best: null, hand: null, height: null, born: null, key: nameKey(p.name) });
    }
  }
  for (const tour of ['atp', 'wta']) join(tour, map, await CIRCUIT.stored(tour));
  return map;
}

/* ---------- Résultats récents : chaque nom d'ESPN retrouve sa fiche ---------- */
// Prénoms écrits autrement chez ESPN, vérifiés un par un.
const ALIAS = { 'aleksandr shevchenko': 'alexander shevchenko', 'abdullah shelbayh': 'abedallah shelbayh', 'catherine mcnally': 'caty mcnally', 'anastasiia sobolieva': 'anastasiya soboleva', 'giorgia pedone': 'georgia pedone', 'gonzalez mell reasco': 'elizabeth gonzalez mell reasco', 'mimi xu': 'mingge xu' };
function join(tour, map, mine) {
  const { recent, numbers } = map; // 'atp:207989' : ses matchs depuis juin 2026 ; 'atp|3782' : 'atp:207989', et dans l'autre sens
  const find = finder(tour, map);
  map.find[tour] = find;
  for (const e of Object.values(mine.events)) {
    const year = new Date(e.to).getUTCFullYear();
    for (const m of e.m) {
      const ids = m.p.map(([number, name]) => {
        const seen = numbers.get(`${tour}|${number}`);
        if (seen) return seen;
        const key = nameKey(name), hit = find(key), id = hit?.id || `${tour}:x-${key.replace(/ /g, '-')}`;
        if (!map.has(id)) map.set(id, { id, tour, name, country: '', matches: 0, last: year, best: null, hand: null, height: null, born: null, key });
        numbers.set(`${tour}|${number}`, id);
        numbers.set(id, number);
        return id;
      });
      ids.forEach((id, i) => {
        const p = map.get(id);
        p.last = Math.max(p.last, year);
        p.matches += 1;
        if (!recent.has(id)) recent.set(id, []);
        recent.get(id).push({ e, m, i, foe: ids[1 - i] });
      });
    }
  }
}
// Même nom, mêmes lettres dans un autre découpage, ou un seul joueur récent dont le nom contient l'autre.
function finder(tour, map) {
  const byKey = new Map(), late = [];
  for (const p of map.values()) {
    if (p.tour !== tour) continue;
    for (const k of [p.key, letters(p.key)]) { const old = byKey.get(k); if (!old || p.last > old.last) byKey.set(k, p); }
    if (p.last >= 2023) late.push({ p, words: p.key.split(' ') });
  }
  return (name) => {
    const key = ALIAS[name] || name, words = key.split(' '), hit = byKey.get(key) || byKey.get(letters(key));
    if (hit || words.length < 2) return hit;
    const close = late.filter(({ words: w }) => w.length > 1 && (words.every((x) => w.includes(x)) || w.every((x) => words.includes(x))));
    return close.length === 1 ? close[0].p : null;
  };
}
// La fiche d'un joueur vu dans un classement ou un match d'ESPN ; null s'il n'est nulle part.
async function person(tour, number, name) {
  const all = await loadPeople();
  return all.get(all.numbers.get(`${tour}|${number}`)) || all.find[tour](nameKey(name)) || null;
}
// Demande les derniers résultats en arrière-plan ; l'écran se complète quand ils arrivent.
const asked = {};
function refill(tour) {
  const job = CIRCUIT.update(tour);
  if (asked[tour] === job) return;
  asked[tour] = job;
  job.then((changed) => { if (changed) { people = null; histories.clear(); COURT.forget(); renew(); } }, () => { /* hors ligne : l'archive suffit */ });
}

/* ---------- Fichiers importés, stockés sur l'appareil ---------- */
const db = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('pastille', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('tennis');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
async function inStore(mode, fn) {
  const base = await db();
  return new Promise((resolve, reject) => {
    const tx = base.transaction('tennis', mode);
    const req = fn(tx.objectStore('tennis'));
    tx.oncomplete = () => { base.close(); resolve(req.result); };
    tx.onerror = tx.onabort = () => { base.close(); reject(tx.error); };
  });
}
let imported;
const imports = async () => { if (!imported) imported = await inStore('readonly', (st) => st.getAll()).catch(() => []); return imported; };

function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map((x) => x.replace(/^﻿/, ''));
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((k, i) => [k, r[i]])));
}

const compOf = (level, name) => {
  if (/finals$/i.test(name) && level !== 'D') return 'F';
  if (level === 'G' || level === 'D' || level === 'F') return level;
  if (level === 'M' || level === '1000') return 'M';
  return level === 'O' || /olympic|united cup|laver/i.test(name) ? 'E' : 'T';
};

async function importFile(file) {
  const rows = parseCSV(await file.text());
  if (!rows.length || !('winner_name' in rows[0]) || !('w_ace' in rows[0])) throw new Error(`${file.name} n'est pas un fichier de matchs TennisMyLife`);
  const official = rows.filter((r) => ['G', 'M', 'F', 'D', 'A', 'O', '250', '500', '1000'].includes(r.tourney_level));
  if (official.length < rows.length / 2) throw new Error(`${file.name} n'est pas le circuit principal : prends le fichier ATP Tour ou WTA Tour`);
  // Seuls les hommes jouent en 5 sets : c'est plus sûr que le nom du fichier.
  const tour = /wta/i.test(file.name) || !(rows.some((r) => r.best_of === '5') || /^\d{4}\.csv|atp|ongoing_tourneys/i.test(file.name)) ? 'wta' : 'atp';
  const tally = new Map();
  official.forEach((r) => { const y = r.tourney_date.slice(0, 4); tally.set(y, (tally.get(y) || 0) + 1); });
  const year = Number([...tally].sort((a, b) => b[1] - a[1])[0][0]);

  imported = null;
  people = null;
  const all = await loadPeople();
  const known = [...all.values()].filter((p) => p.tour === tour);
  const byKey = new Map();
  known.forEach((p) => [p.key, letters(p.key)].forEach((k) => { const old = byKey.get(k); if (!old || p.last > old.last) byKey.set(k, p); }));
  const recent = known.filter((p) => p.last >= year - 3).map((p) => ({ p, words: p.key.split(' ') }));
  const ids = new Map(), extra = new Map();
  const identify = (id, name, country) => {
    if (ids.has(id)) return ids.get(id);
    const key = nameKey(name), words = key.split(' ');
    // Les numéros WTA sont les mêmes que dans l'archive ; un mot du nom en commun suffit à confirmer.
    const same = tour === 'wta' ? all.get(`wta:${id}`) : null;
    let hit = same && words.some((w) => same.key.split(' ').includes(w)) ? same : byKey.get(key) || byKey.get(letters(key));
    if (!hit && words.length > 1) {
      // « Daniel Merida » et « Daniel Merida Aguilar » : accepté s'il n'y a qu'un seul candidat du même pays.
      const close = recent.filter(({ p, words: w }) => w.length > 1 && p.country === country && (words.every((x) => w.includes(x)) || w.every((x) => words.includes(x))));
      if (close.length === 1) hit = close[0].p;
    }
    const pid = hit?.id || `${tour}:x-${key.replace(/ /g, '-')}`;
    ids.set(id, pid);
    extra.set(pid, { id: pid, name: hit?.name || name, country });
    return pid;
  };
  const days = new Map();
  official.forEach((r) => { if (!days.has(r.tourney_id)) days.set(r.tourney_id, new Set()); days.get(r.tourney_id).add(r.tourney_date); });
  const int = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));
  const matches = official.filter((r) => r.score && !/^\s*W\/?O/i.test(r.score) && /^\d{8}$/.test(r.tourney_date)).map((r) => ({
    w: identify(r.winner_id, r.winner_name, r.winner_ioc), l: identify(r.loser_id, r.loser_name, r.loser_ioc),
    wr: int(r.winner_rank), lr: int(r.loser_rank), day: Number(r.tourney_date), exact: days.get(r.tourney_id).size > 1,
    tourney: r.tourney_name, surface: r.surface === 'Carpet' ? 'P' : (r.surface || '?')[0], comp: compOf(r.tourney_level, r.tourney_name),
    round: r.round, score: r.score, min: int(r.minutes),
    ws: CSV_SERVE.map((k) => int(r[`w_${k}`])), ls: CSV_SERVE.map((k) => int(r[`l_${k}`])),
  }));
  if (!matches.length) throw new Error(`${file.name} ne contient aucun match joué`);
  const last = Math.max(...matches.map((m) => m.day));
  const kind = /ongoing/i.test(file.name) ? '-encours' : '';
  await inStore('readwrite', (st) => st.put({ tour, year, last, matches, people: [...extra.values()] }, `${tour}-${year}${kind}`));
  imported = null;
  people = null;
  return { tour, year, last, count: matches.length };
}

/* ---------- Matchs d'un joueur ---------- */
const histories = new Map();
async function history(id) {
  if (!histories.has(id)) {
    const p = buildHistory(id);
    p.catch(() => histories.delete(id));
    histories.set(id, p);
  }
  return histories.get(id);
}

async function buildHistory(id) {
  const [tour, raw] = id.split(':');
  const games = [];
  const names = await loadPeople();
  for (const file of await imports()) {
    if (file.tour !== tour) continue;
    for (const m of file.matches) {
      if (m.w !== id && m.l !== id) continue;
      const win = m.w === id, opp = win ? m.l : m.w;
      games.push(makeGame({ ...m, season: file.year, opp, oppName: names.get(opp)?.name || opp, oppRank: win ? m.lr : m.wr, win, me: win ? m.ws : m.ls, him: win ? m.ls : m.ws }));
    }
  }
  // Un match présent dans les deux sources n'est gardé qu'une fois, dans sa version importée.
  // L'archive donne le début du tournoi, le fichier importé le jour du match : même adversaire, même issue, dates proches.
  const loaded = [...games];
  const already = (g) => loaded.some((x) => x.opp === g.opp && x.win === g.win && (x.date - g.date) / 864e5 >= -4 && (x.date - g.date) / 864e5 <= 20);
  if (/^\d+$/.test(raw)) {
    const box = await local(`${tour}/${Number(raw) % SHARDS}.json`);
    for (const [t, round, o, oppRank, win, , min, score, ...rest] of box.p[raw] || []) {
      const [tourney, season, day, surface, comp] = box.t[t];
      const [oid, oppName] = box.o[o];
      const g = makeGame({ season, day, exact: false, tourney, surface, comp, round, opp: `${tour}:${oid}`, oppName, oppRank, win, min, score, me: rest.slice(0, 9), him: rest.slice(9, 18) });
      if (!already(g)) games.push(g);
    }
  }
  // Depuis Roland-Garros : les résultats d'ESPN, sauf ceux qu'on a déjà.
  const mine = await CIRCUIT.stored(tour), before = [...games];
  for (const { e, m, i, foe } of names.recent.get(id) || []) {
    const win = m.win === i, rank = CIRCUIT.rankAt(mine, e, m.p[1 - i][0]);
    const g = makeGame({ season: new Date(e.to).getUTCFullYear(), day: Number(new Date(m.at).toISOString().slice(0, 10).replaceAll('-', '')), exact: true, tourney: e.name, surface: e.surface, comp: e.comp, round: m.r,
      opp: foe, oppName: names.get(foe)?.name || m.p[1 - i][1], oppRank: rank > 150 ? null : rank, win, score: CIRCUIT.scoreOf(m, m.win), me: [], him: [] });
    g.far = rank > 150;
    if (!before.some((x) => x.opp === g.opp && x.win === g.win && x.round === g.round && g.date - x.date > -3 * 864e5 && g.date - x.date < 17 * 864e5)) games.push(g);
  }
  return games.sort((a, b) => a.date - b.date || a.order - b.order);
}

/* ---------- Photo : ESPN, si le joueur y est ---------- */
// Les joueurs de tennis qu'ESPN trouve pour ce texte : nom → photo.
async function photosFor(text, signal) {
  const data = await getJSON(`https://site.web.api.espn.com/apis/search/v2?query=${encodeURIComponent(text)}&limit=30&type=player`, signal);
  return new Map((data.results || []).flatMap((r) => r.contents || []).map((c) => [nameKey(c.displayName || ''), /^s:850~.*~?a:(\d+)/.exec(c.uid || '')?.[1]]).filter(([, id]) => id).map(([k, id]) => [k, CIRCUIT.head(id)]));
}
const findPhoto = (name) => photosFor(name).then((all) => all.get(nameKey(name)) || null, () => null);

/* ---------- Mise à jour des données ---------- */
const dayText = (n) => dateText(toDate(n), { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
let feedback = '';
// Les scores arrivent tout seuls ; ici, jusqu'où vont les aces et le service.
function status() {
  const el = h('small', null, 'Vérification…');
  const short = (n) => dateText(toDate(n), { timeZone: 'UTC', day: 'numeric', month: 'short' });
  imports().then((files) => {
    const last = (tour) => Math.max(0, ...files.filter((f) => f.tour === tour).map((f) => f.last));
    el.textContent = last('atp') || last('wta')
      ? ['atp', 'wta'].map((t) => `${t.toUpperCase()} : jusqu'au ${last(t) ? short(last(t)) : '7 juin'}`).join(' · ')
      : 'Relevés jusqu\'à Roland-Garros 2026';
  });
  return el;
}

function updateView() {
  const today = new Date(), now = today.getFullYear();
  const years = today.getMonth() < 3 ? [now - 1, now] : [now]; // en début d'année, la saison passée sert encore
  const link = (name, label) => h('a', { class: 'soft', href: FILES + name, target: '_blank', rel: 'noopener' }, label);
  const note = h('p', { class: 'note', role: 'status' }, feedback);
  const pick = h('input', { type: 'file', id: 'csv', class: 'file', multiple: true, accept: '.csv,text/csv,text/plain', onchange: async (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    note.textContent = 'Lecture des fichiers…';
    const lines = [];
    for (const file of files) {
      try {
        const r = await importFile(file);
        lines.push(`${r.tour.toUpperCase()} ${r.year} : ${r.count} matchs chargés, jusqu'au ${dayText(r.last)}.`);
      } catch (err) { lines.push(`${err.message}.`); }
    }
    histories.clear();
    feedback = lines.join(' ');
    refresh();
  } });
  return [
    h('p', { class: 'note' }, 'Les scores et les classements se mettent à jour tout seuls. Ces fichiers ajoutent les aces, les breaks et le service des derniers mois.'),
    h('ol', { class: 'steps' },
      h('li', { class: 'card' }, h('b', null, '1. Télécharge les fichiers'), h('div', { class: 'two' }, years.flatMap((y) => [link(`${y}.csv`, `ATP ${y}`), link(`${y}_wta.csv`, `WTA ${y}`)]))),
      h('li', { class: 'card' }, h('b', null, '2. Reviens ici et choisis-les'), pick, h('label', { class: 'primary', for: 'csv' }, 'Choisir les fichiers'), note)),
    h('p', { class: 'note' }, 'Fichiers de ', h('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, 'TennisMyLife'), ', gardés uniquement sur cet appareil. Évite la navigation privée, elle les efface.'),
  ];
}

/* ---------- Accueil : voir court.js. Sans le classement de la semaine, celui de la fin de l'archive ---------- */
function oldRanks() {
  const { value, error } = live('tennis-top', 1e9, () => local('top.json')), tour = COURT.tour(), list = value?.[tour];
  if (error && !value) return null;
  return h('section', { 'data-k': 'rang' }, h('h2', null, `Classement à Roland-Garros ${list?.year || 2026}`), !list ? skeletonList(5) : h('div', { class: 'list ranks' }, list.rows.map((row) => {
    const [, rank,,, won, lost] = row, p = ranked(tour, row);
    return h('button', { type: 'button', class: 'item', 'data-k': p.id, onclick: () => go(p) }, h('b', { class: 'rank num' }, String(rank)), avatar(p), h('span', { class: 'txt' }, h('b', null, p.name), h('small', null, `${won} V, ${lost} D`)), chevron());
  })));
}
const tennisHome = () => { refill(COURT.tour()); return COURT.home(oldRanks); };
const go = (p) => visit('tennis', p, { stat: 'win', n: 1, dir: 'over' });
const ranked = (tour, [id,, name, country,,,, src]) => ({ id: `${tour}:${id}`, name, color: tourColor(tour), photo: src, team: `${tour.toUpperCase()} · ${country}` });
const surfaceBadge = (g) => h('span', { class: `crest court s-${g.surface === '?' ? 'x' : g.surface}`, title: SURFACES[g.surface] || '' }, ROUND_CODES[g.round] || g.round);

const tourColor = (tour) => (tour === 'atp' ? '12406b' : '5a2a78');

/* ---------- Le sport, tel qu'app.js l'utilise ---------- */
const when = (g) => dateText(g.date, g.exact ? { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' } : { timeZone: 'UTC', month: 'short', year: 'numeric' });
const record = (list) => { const w = list.filter((g) => g.win).length; return `${w}-${list.length - w}`; };
const mean1 = (k) => (list) => average(list, STATS[k].get);
const show = (v) => (v == null ? '–' : v);

SPORTS.tennis = {
  label: 'Tennis',
  stats: STATS,
  main: ['win', 'ace', 'df', 'gw', 'tg', 'sw', 'bk', 's1', 'cl', 'gd'],
  firstBet: { stat: 'win', n: 1, dir: 'over' },
  aliases: [
    ['gd', 'jeux? d\'avance|handicaps?(?: jeux?)?'], ['fs', '(?:% ?)?(?:de )?(?:1(?:er|re|ere)s?|premieres?) balles?'],
    ['oa', 'aces? (?:adverses?|de l\'adversaire)'], ['ta', 'aces? (?:dans le match|au total|total)'], ['ace', 'aces?'],
    ['df', 'doubles? fautes?|df'], ['tg', 'jeux (?:dans le match|au total|total|joues)'], ['gw', 'jeux? gagnes?|jeux?'],
    ['st', 'sets? (?:dans le match|au total|total|joues)'], ['sw', 'sets? gagnes?|sets?'], ['tb', 'tie ?-?breaks?(?: joues?)?'],
    ['bl', 'breaks? concedes?'], ['bk', 'breaks?(?: reussis?)?'], ['bs', 'balles? de break(?: sauvees?)?'], ['min', 'minutes?|mins?'],
  ],
  special: [[/(?:^|\s)(?:victoires? |gagne )?sans (?:perdre (?:un|de) set|set perdu)(?=\s|$)/, 'cl'], [/(?:^|\s)(?:1er|premier) set(?: gagne)?(?=\s|$)/, 's1'], [/(?:^|\s)(?:victoires?|gagne)(?=\s|$)/, 'win']],
  nicknames: { nole: 'djokovic', rafa: 'nadal', carlitos: 'alcaraz' },
  title: 'Tennis',
  placeholder: 'Joueur, ou « Sinner 10 aces »',
  examples: ['Sinner 8 aces', 'Swiatek victoire', 'Sabalenka 3 breaks'],
  footer: ['Archive : ', ['Jeff Sackmann / Tennis Abstract', 'https://www.tennisabstract.com/'], ' via ', ['OpenTennisData', 'https://github.com/OpenTennisData/opentennisdata'], ', licence ', ['CC BY-NC-SA 4.0', 'https://creativecommons.org/licenses/by-nc-sa/4.0/'], ', données adaptées. Tableaux principaux en simple, forfaits exclus. Stats de service depuis 1991 (ATP) et surtout depuis 2016 (WTA).'],
  noData: (name) => `Aucun match trouvé pour ${name}.`,
  home: tennisHome,
  get desk() { return COURT.desk; },
  person,
  history,
  people: loadPeople,
  early: 216e5, // l'heure annoncée est approximative : un match peut commencer plus tôt
  ...Object.fromEntries(['peek', 'watch', 'started', 'shared', 'blind', 'chanceNow', 'refresh', 'joint', 'face', 'tonight', 'next', 'offer'].map((k) => [k, (...a) => COURT.inBet[k](...a)])), // voir court.js
  stars: () => live('tennis-tetes', 216e5, async () => {
    const bet = { stat: 'win', n: 1, dir: 'over' };
    const best = async (tour) => (await Promise.all((await CIRCUIT.ranks(tour)).rows.slice(0, 5).map(async (x) => ({ x, p: await person(tour, x.e, x.name) })))).filter(({ p }) => p)
      .map(({ x, p }) => ({ id: p.id, name: p.name, color: tourColor(tour), photo: CIRCUIT.head(x.e), team: tour.toUpperCase(), bet }));
    try { return (await Promise.all(['atp', 'wta'].map(best))).flat(); }
    catch { const top = await local('top.json'); return ['atp', 'wta'].flatMap((t) => top[t].rows.slice(0, 5).map((row) => ({ ...ranked(t, row), bet }))); }
  }).value,
  starsTitle: 'Les mieux classés',
  recentsAt: 5, // après les matchs et les paris du jour
  badge: surfaceBadge,
  update: { title: 'Résultats tennis', status, view: updateView, open: () => { feedback = ''; } },

  async search(name, signal) {
    const words = nameKey(name).split(' ').filter(Boolean);
    if (!words.length) return [];
    const now = new Date().getFullYear();
    const score = (p) => p.matches + (p.last >= now - 1 ? 1500 : 0) + (p.best && p.best <= 10 ? 400 : 0) + (words.every((w) => p.key.split(' ').includes(w)) ? 800 : 0);
    const all = await loadPeople(), list = [...all.values()]
      .filter((p) => { const parts = p.key.split(' '); return words.every((w) => parts.some((x) => x.startsWith(w))); })
      .sort((a, b) => score(b) - score(a)).slice(0, 10);
    const more = list.every((p) => all.numbers.has(p.id)) ? null : await Promise.race([photosFor(name, signal).catch(() => null), new Promise((r) => { setTimeout(r, 900); })]); // sans numéro connu : une seule demande, et on n'attend pas longtemps
    return list.map((p) => ({ id: p.id, name: p.name, color: tourColor(p.tour), photo: all.numbers.has(p.id) ? CIRCUIT.head(all.numbers.get(p.id)) : more?.get(p.key) || null, team: [p.tour.toUpperCase(), p.country, p.last < now - 1 && `jusqu'en ${p.last}`].filter(Boolean).join(' · ') }));
  },
  games: async (id, y) => (await history(id)).filter((g) => g.season === y),
  // Sous les graphiques d'un joueur : le comparer à un autre.
  extra: (p) => h('div', { class: 'list' }, h('button', { type: 'button', class: 'item', 'data-k': 'to-duel', async onclick() {
    const { numbers } = await loadPeople(), tour = p.id.slice(0, 3), number = numbers.get(p.id) || `x-${p.id}`;
    if (!numbers.has(`${tour}|${number}`)) numbers.set(`${tour}|${number}`, p.id);
    COURT.openDuel(tour, [number, p.name]);
  } }, h('span', { class: 'glyph' }, icon('tennis')), h('span', { class: 'txt' }, h('b', null, 'Comparer avec un autre joueur'), h('small', null, 'Qui gagnerait, sur quelle surface')), chevron())),

  async open(id) {
    const all = await loadPeople(), p = all.get(id);
    if (!p) throw new Error('joueur introuvable');
    refill(p.tour);
    const [games, now] = await Promise.all([history(id), Promise.race([CIRCUIT.ranks(p.tour).then((r) => r.rows.find((x) => x.e === all.numbers.get(id))?.rank, () => 0), new Promise((r) => { setTimeout(r, 900); })])]);
    const seasons = [...new Set(games.map((g) => g.season))].sort((a, b) => b - a);
    const hand = { R: p.tour === 'atp' ? 'droitier' : 'droitière', L: p.tour === 'atp' ? 'gaucher' : 'gauchère' }[p.hand];
    return {
      player: {
        id, name: p.name, active: p.last >= new Date().getFullYear() - 1, color: tourColor(p.tour),
        photo: all.numbers.has(id) ? CIRCUIT.head(all.numbers.get(id)) : findPhoto(p.name),
        info: [p.tour.toUpperCase(), p.country, now && `${now === 1 ? (p.tour === 'atp' ? '1er' : '1re') : `${now}e`} mondial${p.tour === 'atp' ? '' : 'e'}`, p.best && !(now && now <= p.best) && `meilleur classement ${p.best}`, hand, p.height && `${p.height} cm`],
      },
      seasons, recent: games, partial: false,
      crowded: games.filter((g) => g.season === seasons[0]).length < 10,
    };
  },

  // La saison la plus récente, sauf si elle vient à peine de commencer.
  defaultSeason: (seasons, data) => (data.crowded && seasons[1] ? seasons[1] : seasons[0]),
  quickSeasons: (seasons) => seasons.slice(0, 2),
  seasonName: String,

  filters: [
    { key: 'surface', label: 'Surface', options: [['all', 'Toutes surfaces'], ['H', 'Dur'], ['C', 'Terre battue'], ['G', 'Gazon'], ['P', 'Moquette']], test: (g, v) => g.surface === v },
    { key: 'comp', label: 'Tournoi', options: [['all', 'Tous les tournois'], ['G', 'Grand Chelem'], ['M', 'Masters / WTA 1000'], ['F', 'Finales de fin d\'année'], ['T', 'Autre tournoi'], ['D', 'Coupe Davis / BJK Cup'], ['E', 'JO et équipes']], test: (g, v) => g.comp === v },
    { key: 'rank', label: 'Classement adverse', options: [['all', 'Tous classements'], ['10', 'Contre le top 10'], ['20', 'Contre le top 20'], ['50', 'Contre le top 50'], ['51', 'Contre 51e et au-delà']], test: (g, v) => (v === '51' ? g.far || g.oppRank > 50 : g.oppRank != null && g.oppRank <= Number(v)) }, // far : au-delà du 150e
    { key: 'res', label: 'Résultat', options: [['all', 'Victoires + défaites'], ['w', 'Victoire'], ['l', 'Défaite']], test: (g, v) => (v === 'w') === g.win },
  ],
  month: (g) => dateText(g.date, { timeZone: 'UTC', month: 'short' }),
  axisLabel: (g) => plain(g.oppName).split(/[ -]/).at(-1).slice(0, 3).toUpperCase(),
  lastText: (g) => `à ${g.tourney}, ${when(g)}`,
  tip: (g) => [`contre ${g.oppName}${g.oppRank ? ` (${g.oppRank}e)` : ''}`, `${g.win ? 'victoire' : 'défaite'} ${g.score}`, `${g.tourney}, ${ROUND_NAMES[g.round] || g.round}`, `${SURFACES[g.surface] || ''}, ${when(g)}`],
  row: (g) => [`${g.oppName}${g.oppRank ? ` (${g.oppRank})` : ''}`, bits([`${g.win ? 'V' : 'D'} ${g.score}`, g.tourney, g.exact && Date.now() - g.date < 2e10 ? dateText(g.date, { timeZone: 'UTC', day: 'numeric', month: 'short' }) : when(g)])],
  headline: [['Bilan', record], ['Aces', mean1('ace')], ['Doubles f.', mean1('df')], ['% 1res b.', mean1('fs')]],
  columns: [
    ['Date', when, true], ['Tournoi', (g) => `${g.tourney}, ${g.round}`, true], ['Adversaire', (g) => `${g.oppName}${g.oppRank ? ` (${g.oppRank})` : ''}`, true],
    ['Score', (g) => `${g.win ? 'V' : 'D'} ${g.score}`, true], ['Surface', (g) => SURFACES[g.surface] || '–', 'détail'],
    ['Aces', (g) => show(g.me.ace)], ['DF', (g) => show(g.me.df)], ['% 1re', (g) => show(STATS.fs.get(g))], ['Breaks', (g) => show(STATS.bk.get(g))], ['Jeux', (g) => show(STATS.tg.get(g))], ['Min', (g) => show(g.min)],
  ],
  career: [['V-D', record], ['Aces', mean1('ace')], ['DF', mean1('df')], ['% 1re', mean1('fs')], ['Breaks', mean1('bk')], ['Jeux', mean1('tg')], ['Min', mean1('min')]],
};
}
