'use strict';
/* Partie commune : recherche, réglages, récap, graphique, tableaux.
   Tout ce qui dépend du sport est dans nba.js et tennis.js (objet SPORTS). */

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").trim();
const dec = (v) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Moyenne affichable ; les matchs sans la stat (null) sont ignorés.
function average(list, get) {
  const values = list.map(get).filter((v) => v != null);
  return values.length ? dec(values.reduce((a, b) => a + b, 0) / values.length) : '–';
}

async function getJSON(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw Object.assign(new Error(`le serveur a répondu ${res.status}`), { status: res.status });
  return res.json();
}

/* ---------- Comprendre « lebron 10 pts ou + » ---------- */
for (const sport of Object.values(SPORTS)) {
  sport.patterns = sport.aliases.map(([key, src]) => [key, new RegExp(
    `(?:^|\\s)(plus de |moins de |au moins )?(\\d{1,3})\\s*(?:\\+|ou (?:\\+|plus))?\\s+(?:${src})(?![a-z0-9])(\\s*(?:ou\\s*)?(?:\\+|plus|moins|-)(?=\\s|$))?`)]);
}

function parseQuery(raw, key) {
  const sport = SPORTS[key];
  const clean = (s) => { const n = s.replace(/\s+/g, ' ').trim(); return sport.nicknames[n] || n; };
  const base = plain(raw);
  for (const [re, stat] of sport.special) {
    if (re.test(base)) return { name: clean(base.replace(re, ' ')), bet: { stat, n: sport.stats[stat].fixed, dir: 'over' } };
  }
  // « 10pts » devient « 10 pts », sans toucher à « 3pts » quand il suit déjà un nombre (« 5 3pts »).
  const text = base.replace(/(^|\s)(\d{1,3})(\+?)(?=[a-z%])(?!(?:ers?|res?|eres?)(?![a-z]))/g, (all, pre, n, plus, at, whole) => (/\d\+?$/.test(whole.slice(0, at)) ? all : `${pre}${n}${plus} `));
  for (const [stat, re] of sport.patterns) {
    const m = text.match(re);
    if (!m) continue;
    const under = m[1] === 'moins de ' || /moins|-/.test(m[3] || '');
    let n = Math.min(MAX_N, Number(m[2]));
    if (m[1] === 'plus de ') n += 1;
    if (m[1] === 'moins de ') n = Math.max(0, n - 1);
    return { name: clean(text.replace(m[0], ' ')), bet: { stat, n, dir: under ? 'under' : 'over' } };
  }
  return { name: clean(text), bet: null };
}

/* ---------- État ---------- */
const MAX_N = 400;
const TABS = { suivis: 'Suivis', nba: 'Basket', tennis: 'Tennis' };
const S = {
  root: 'nba', sport: 'nba', player: null, data: null, seasons: [], recent: [], games: [], period: null, busy: false,
  bet: { ...SPORTS.nba.firstBet }, filters: {}, tab: 'games', showAll: false, career: null, error: null, token: 0,
  editing: false, push: false, rootY: 0,
};
const sport = () => SPORTS[S.sport];
const stats = () => sport().stats;
const stat = () => stats()[S.bet.stat];

const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};
const recentsKey = (key) => (key === 'nba' ? 'recents' : `recents-${key}`);
const recentsOf = (key) => store.get(recentsKey(key), []).map((p) => ({ ...p, s: key }));
const photoOf = (p) => (typeof p.photo === 'string' ? p.photo : null);
function remember(player) {
  const { id, name, color, info } = player;
  const others = store.get(recentsKey(S.sport), []).filter((p) => p.id !== id);
  store.set(recentsKey(S.sport), [{ id, name, color, photo: photoOf(player), team: info.filter(Boolean).slice(0, 2).join(' · ') }, ...others].slice(0, 8));
}

/* ---------- Paris ---------- */
const measured = (key, bet) => (g) => SPORTS[key].stats[bet.stat].get(g) != null;
const passing = (key, bet) => (g) => (bet.dir === 'over' ? SPORTS[key].stats[bet.stat].get(g) >= bet.n : SPORTS[key].stats[bet.stat].get(g) <= bet.n);
const has = (g) => measured(S.sport, S.bet)(g);
const passes = (g) => passing(S.sport, S.bet)(g);

const active = (k) => S.filters[k] && S.filters[k] !== 'all';
const keep = (g) => sport().filters.every((f) => !active(f.key) || f.test(g, S.filters[f.key])) && (!active('opp') || S.filters.opp === g.opp);
const lastN = () => Number(/^last(\d+)$/.exec(S.period)?.[1] || 0);
const visible = () => (lastN() ? S.recent.filter((g) => keep(g) && has(g)).slice(-lastN()) : S.games.filter((g) => keep(g) && has(g)));
const missing = () => (lastN() ? 0 : S.games.filter((g) => keep(g) && !has(g)).length);

const units = (st, n) => (st.show ? st.show(n) : `${n} ${n > 1 ? st.many : st.one}`);
function betName(b = S.bet, key = S.sport) {
  const st = SPORTS[key].stats[b.stat];
  return st.fixed ? st.chip : `${units(st, b.n)} ou ${b.dir === 'over' ? '+' : 'moins'}`;
}
const oppName = (id) => [...S.games, ...S.recent].find((g) => g.opp === id)?.oppName || id;
const filterNames = () => [
  ...sport().filters.filter((f) => active(f.key)).map((f) => f.options.find(([v]) => v === S.filters[f.key])[1]),
  ...(active('opp') ? [`contre ${oppName(S.filters.opp)}`] : []),
];
const periodName = () => (lastN() ? `${lastN()} derniers matchs` : S.period ? `saison ${sport().seasonName(Number(S.period))}` : '');

// Série en cours, en partant du dernier match.
function streak(list, pass) {
  const good = list.length ? pass(list.at(-1)) : false;
  let run = 0;
  while (run < list.length && pass(list[list.length - 1 - run]) === good) run += 1;
  return { run, good };
}
const streakText = (st, { run, good }, more = '') => `${run}${more} ${(st.words || ['réussi', 'raté'])[good ? 0 : 1]}${run > 1 ? 's' : ''}`;

/* ---------- Adresse et navigation ---------- */
function writeHash() {
  const q = new URLSearchParams({ s: S.player ? S.sport : S.root });
  if (S.player) Object.entries({ j: S.player.id, stat: S.bet.stat, n: S.bet.n, sens: S.bet.dir, p: S.period || '' }).forEach(([k, v]) => q.set(k, v));
  try {
    if (S.push) history.pushState({ from: S.root }, '', `#${q}`);
    else history.replaceState(history.state, '', `#${q}`);
  } catch { /* aperçu intégré : l'adresse n'est pas modifiable */ }
  S.push = false;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
function goTab(root) {
  closeDialogs();
  const same = S.root === root && !S.player;
  Object.assign(S, { root, token: S.token + 1, player: null, error: null, busy: false, editing: false });
  if (root !== 'suivis') setSport(root);
  store.set('tab', root);
  render();
  scrollTo({ top: 0, behavior: same && !calm.matches ? 'smooth' : 'instant' });
}
function setSport(key) {
  if (key === S.sport) return;
  S.sport = key;
  S.bet = { ...sport().firstBet };
}
// Ouvre un joueur depuis l'interface : le bouton retour ramène à l'écran d'avant.
function visit(key, p, bet) {
  closeDialogs();
  S.editing = false;
  if (!S.player) { S.rootY = scrollY; S.push = true; }
  setSport(key);
  openPlayer(p.id, bet && { stat: bet.stat, n: bet.n, dir: bet.dir }, null, p);
}
function goBack() {
  if (history.state?.from) history.back(); else goTab(S.root);
}

/* ---------- Chargement d'un joueur ---------- */
async function openPlayer(id, bet, period, hint) {
  const token = ++S.token;
  if (bet) S.bet = bet;
  Object.assign(S, { player: { id, hint }, data: null, seasons: [], recent: [], games: [], period: period || null, filters: {}, tab: 'games', showAll: false, career: null, error: null, busy: true });
  render();
  scrollTo({ top: 0, behavior: 'instant' });
  try {
    const data = await sport().open(id);
    if (token !== S.token) return;
    const { player } = data;
    Object.assign(S, { player, data, seasons: data.seasons, recent: data.recent });
    if (player.photo?.then) {
      const later = player.photo, key = S.sport;
      player.photo = hint?.photo || null;
      later.then((src) => {
        if (!src || S.player !== player || player.photo === src) return;
        player.photo = src;
        main.querySelector('.who .ava')?.append(photo(src));
        remember(player);
        store.set('suivis', follows().map((f) => (f.s === key && f.id === id ? { ...f, photo: src } : f)));
      });
    }
    remember(player);
    const wanted = /^last(10|20)$/.test(period || '') || S.seasons.includes(Number(period)) ? period : null;
    await setPeriod(wanted || String(S.seasons.length ? sport().defaultSeason(S.seasons, data) : ''), token);
  } catch (e) {
    if (token !== S.token) return;
    S.busy = false;
    S.error = e;
    render();
  }
}

async function setPeriod(period, token = ++S.token) {
  S.period = period;
  S.showAll = false;
  S.error = null;
  if (/^\d+$/.test(period)) {
    S.busy = true;
    render();
    try {
      const games = await sport().games(S.player.id, Number(period));
      if (token !== S.token) return;
      S.games = games;
    } catch (e) {
      if (token !== S.token) return;
      S.games = [];
      S.error = e;
    }
  }
  S.busy = false;
  render();
}

// Après un import de données : on recharge ce qui est affiché, sans perdre les réglages.
function refresh() {
  forms.clear();
  if (S.player) openPlayer(S.player.id, null, S.period === String(S.seasons[0]) ? null : S.period, S.player); else render();
}

async function loadCareer() {
  if (S.career) return;
  const { id } = S.player;
  const { games } = sport();
  const career = { rows: new Map(), failed: 0, total: S.seasons.length };
  S.career = career;
  const queue = [...S.seasons];
  const worker = async () => {
    while (queue.length && S.career === career) {
      const y = queue.shift();
      try { career.rows.set(y, await games(id, y)); } catch { career.failed += 1; }
      if (S.career === career && S.tab === 'career') render();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

/* ---------- Suivis ---------- */
const follows = () => store.get('suivis', []).filter((f) => SPORTS[f.s]?.stats[f.stat]);
const sameBet = (a, b) => a.s === b.s && a.id === b.id && a.stat === b.stat && a.n === b.n && a.dir === b.dir;
const followKey = (f) => `${f.s}|${f.id}`;
const currentFollow = () => ({ s: S.sport, id: S.player.id, name: S.player.name, color: S.player.color, photo: photoOf(S.player), ...S.bet });
const forms = new Map(); // derniers matchs des joueurs suivis

function toggleFollow() {
  const f = currentFollow(), list = follows();
  const known = list.some((x) => sameBet(x, f));
  store.set('suivis', known ? list.filter((x) => !sameBet(x, f)) : [f, ...list]);
  render();
}

let loadingForms = false;
async function loadForms() {
  if (loadingForms) return;
  loadingForms = true;
  const next = () => (S.player || S.root !== 'suivis' ? null : follows().find((f) => !forms.has(followKey(f))));
  const worker = async () => {
    for (let f = next(); f; f = next()) {
      const key = followKey(f);
      forms.set(key, null);
      try { forms.set(key, (await SPORTS[f.s].open(f.id)).recent); } catch { forms.set(key, 'erreur'); }
      if (S.root === 'suivis' && !S.player) render();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  loadingForms = false;
}

/* ---------- Construction du DOM ---------- */
function build(el, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(2).filter((c) => c != null && c !== false));
  return el;
}
const h = (tag, props, ...kids) => build(document.createElement(tag), props, kids);
const s = (tag, props, ...kids) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), props, kids);
const $ = (id) => document.getElementById(id);
const main = $('main');
const icon = (name, cls = '') => s('svg', { class: `i ${cls}`, 'aria-hidden': 'true' }, s('use', { href: `#i-${name}` }));
const photo = (src) => h('img', { alt: '', src, onerror: (e) => e.target.remove() });
function avatar(p) {
  const color = /^[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '4a5160';
  const [r, g, b] = [0, 2, 4].map((i) => (Number.parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2);
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
  const words = (p.name || '').split(/[ -]/).filter(Boolean);
  return h('span', { class: 'ava', 'aria-hidden': 'true', style: `--c:#${color};--on:${light ? '#111114' : '#fff'}` },
    words.length > 0 && words[0][0] + (words.length > 1 ? words.at(-1)[0] : ''), photoOf(p) && photo(p.photo));
}
const update = (fn) => () => { fn(); render(); };
const chevron = () => icon('next', 'go');
const seg = (label, options, value, onpick, cls = '') => h('div', { class: `seg ${cls}`, role: 'group', 'aria-label': label },
  options.map(([v, t]) => h('button', { type: 'button', 'data-k': `${label}-${v}`, 'aria-pressed': String(v === value), onclick: () => onpick(v) }, t)));
const track = (rate) => h('span', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: `width:${rate}%` }));

// Remplace le contenu en gardant le focus et le défilement des rangées.
function swap(root, nodes) {
  const focus = root.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const scrolls = [...root.querySelectorAll('.scrollx')].map((el) => el.scrollLeft);
  root.replaceChildren(...nodes);
  root.querySelectorAll('.scrollx').forEach((el, i) => {
    el.scrollLeft = scrolls[i] || 0;
    const on = el.querySelector('[aria-pressed="true"]');
    if (!on) return;
    const a = on.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) el.scrollLeft += a.left - b.left - 40;
  });
  if (focus) root.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

const wide = matchMedia('(min-width: 700px)');

function render() {
  hideTip();
  writeHash();
  const p = S.player;
  const name = p?.name || p?.hint?.name || '';
  document.querySelectorAll('[data-tab]').forEach((b) => { if (b.dataset.tab === S.root) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  document.body.classList.toggle('playing', Boolean(p));
  $('back').hidden = !p;
  $('back').lastElementChild.textContent = TABS[S.root];
  $('title').replaceChildren(h('span', null, name));
  document.title = name ? `${name} | CoteCote` : 'CoteCote';
  const credits = !p && S.root === 'suivis' ? [] : sport().footer;
  $('foot').replaceChildren(...credits.map((x) => (Array.isArray(x) ? h('a', { href: x[1], target: '_blank', rel: 'noopener' }, x[0]) : x)));
  swap(main, [p ? playerView() : S.root === 'suivis' ? followsView() : homeView()]);
  if (main.querySelector('.scroll')) drawChart(visible());
  if (sheetView) swap($('sheet-body'), sheetView());
}

/* ---------- Écrans d'accueil ---------- */
function playerRow(p) {
  return h('button', { type: 'button', class: 'item', onclick: () => visit(p.s, p) }, avatar(p),
    h('span', { class: 'txt' }, h('b', null, p.name), p.team && h('small', null, p.team)), chevron());
}

function homeView() {
  const recents = recentsOf(S.sport);
  const up = sport().update;
  return h('div', { class: 'page' },
    h('div', null,
      h('div', { class: 'pagehead' }, h('h1', { class: 'large' }, sport().title)),
      h('button', { type: 'button', class: 'field', onclick: openFinder }, icon('find'), sport().placeholder)),
    recents.length > 0 && h('section', null, h('h2', null, 'Vus récemment'), h('div', { class: 'list' }, recents.map(playerRow))),
    h('section', null, h('h2', null, 'Essaie par exemple'),
      h('div', { class: 'ideas' }, sport().examples.map((t) => h('button', { type: 'button', class: 'pill', onclick: () => runExample(t) }, t)))),
    up && h('section', null, h('h2', null, 'Données'),
      h('div', { class: 'list' }, h('button', { type: 'button', class: 'item', onclick: () => { up.open(); openSheet(up.title, up.view); } }, icon('sync'),
        h('span', { class: 'txt' }, h('b', null, 'Mettre à jour les résultats'), up.status()), chevron()))));
}

function followsView() {
  const list = follows();
  if (!list.length) {
    return h('div', { class: 'page' }, h('div', null, h('div', { class: 'pagehead' }, h('h1', { class: 'large' }, 'Suivis')),
      h('div', { class: 'card empty' }, h('b', null, 'Garde tes paris sous la main'), 'Ouvre un joueur, règle la stat et le seuil, puis touche Suivre. Ses 10 derniers matchs s\'afficheront ici.',
        h('button', { type: 'button', class: 'primary', onclick: openFinder }, 'Chercher un joueur'))));
  }
  queueMicrotask(loadForms);
  return h('div', { class: 'page wide' },
    h('div', null,
      h('div', { class: 'pagehead' }, h('h1', { class: 'large' }, 'Suivis'),
        h('button', { type: 'button', class: 'link', 'data-k': 'edit', onclick: update(() => { S.editing = !S.editing; }) }, S.editing ? 'OK' : 'Modifier')),
      h('div', { class: 'follows' }, list.map(followCard))),
    h('p', { class: 'note' }, 'Sur les 10 derniers matchs. Le plus récent est à droite.'));
}

function unfollow(f) {
  store.set('suivis', follows().filter((x) => !sameBet(x, f)));
  if (!follows().length) S.editing = false;
  render();
}

function followCard(f) {
  const recent = forms.get(followKey(f));
  const st = SPORTS[f.s].stats[f.stat];
  let value = '', foot = 'Chargement…';
  if (recent === 'erreur') foot = 'Chargement impossible, touche pour réessayer';
  else if (recent) {
    const pass = passing(f.s, f);
    const all = recent.filter(measured(f.s, f));
    const ten = all.slice(-10);
    const run = streak(all, pass);
    value = `${ten.filter(pass).length}/${ten.length}`;
    foot = ten.length ? [ten.map((g) => h('i', { class: `dot ${pass(g) ? 'ok' : 'ko'}` })), h('span', { class: run.good ? 'good' : 'bad' }, streakText(st, run))] : 'Aucun match avec cette stat';
  }
  return h('div', { class: 'follow' },
    S.editing && h('button', { type: 'button', class: 'remove', 'aria-label': `Ne plus suivre ${f.name}, ${betName(f, f.s)}`, onclick: () => unfollow(f) }, icon('minus')),
    h('button', { type: 'button', class: 'card', onclick: () => { if (recent === 'erreur') forms.delete(followKey(f)); visit(f.s, f, f); } },
      h('span', { class: 'f-top' }, avatar(f), h('span', { class: 'txt' }, h('b', null, f.name), h('small', null, betName(f, f.s))), h('span', { class: 'val' }, value)),
      h('span', { class: 'f-dots' }, foot)));
}

async function runExample(text) {
  const token = ++S.token;
  const key = S.sport;
  const { name, bet } = parseQuery(text, key);
  main.firstElementChild.classList.add('busy');
  try {
    const [first] = await SPORTS[key].search(name);
    if (token !== S.token) return;
    if (first) visit(key, first, bet); else render();
  } catch (e) {
    if (token === S.token) main.replaceChildren(h('div', { class: 'card' }, errorView(e, () => { render(); runExample(text); })));
  }
}

function errorView(e = S.error, retry = () => openPlayer(S.player.id, null, S.period, S.player.hint || S.player)) {
  const why = navigator.onLine ? `Les données n'ont pas pu être chargées (${e.message}).` : 'Tu es hors ligne, et ces données ne sont pas encore enregistrées sur cet appareil.';
  return h('div', { class: 'empty' }, why, h('button', { type: 'button', class: 'primary', onclick: retry }, 'Réessayer'));
}

/* ---------- Fiche joueur ---------- */
function playerView() {
  const p = S.player;
  const shown = p.name ? p : p.hint || {};
  const who = h('div', { class: 'who' }, avatar(shown), h('div', null, h('h1', null, shown.name || 'Chargement…'), h('p', null, p.info ? p.info.filter(Boolean).join(' · ') : shown.team || '')));
  const ghost = (px) => h('div', { class: 'ghost', style: `height:${px}px` });
  const page = (side, body) => h('div', { class: 'player' }, h('div', { class: 'side' }, who, side), h('div', { class: 'body' }, body));
  if (!p.name) return S.error ? page([], h('div', { class: 'card' }, errorView())) : page([ghost(264), ghost(230)], ghost(330));
  if (!S.seasons.length && !S.busy) return page([], h('div', { class: 'card' }, S.error ? errorView() : h('p', { class: 'empty' }, sport().noData(p.name))));

  const list = visible();
  const body = [];
  if (S.error) body.push(h('div', { class: 'card' }, errorView()));
  else if (list.length) body.push(chartView(list), meansView());
  else if (S.busy) body.push(ghost(330));
  else {
    body.push(h('div', { class: 'card empty' }, missing() ? 'Cette stat n\'a pas été relevée sur cette période.' : 'Aucun match avec ces réglages.',
      filtersOn() > 0 && h('button', { type: 'button', class: 'primary', onclick: resetFilters }, 'Enlever les filtres')));
  }
  body.push(seg('Affichage', [['games', 'Matchs'], ['career', 'Carrière']], S.tab, (v) => { S.tab = v; if (v === 'career') loadCareer(); render(); }));
  if (S.tab === 'career') body.push(careerView());
  else if (list.length && !S.error) body.push(matchesView(list));
  const result = resultView(list);
  if (S.busy) [result, ...body].forEach((n) => n.classList.add('busy'));
  return page([controlsView(), result], body);
}

const filtersOn = () => Object.keys(S.filters).filter(active).length;
const resetFilters = update(() => { S.filters = {}; });
const setN = (v) => { S.bet = { ...S.bet, n: Math.min(MAX_N, Math.max(0, Math.round(Number(v)) || 0)) }; render(); };
function setStat(k) {
  if (k !== S.bet.stat) S.bet = { stat: k, n: stats()[k].fixed ?? stats()[k].def, dir: stats()[k].fixed ? 'over' : S.bet.dir };
  render();
}

function controlsView() {
  const { stat: key, n, dir } = S.bet;
  const first = sport().main.includes(key) ? sport().main : [key, ...sport().main];
  const quick = sport().quickSeasons(S.seasons);
  const others = S.seasons.filter((y) => !quick.includes(y));
  const old = others.includes(Number(S.period));
  const count = filtersOn();
  return h('section', { class: 'card controls', 'aria-label': 'Réglages du pari' },
    h('div', { class: 'line' }, h('h2', null, 'Stat'), h('button', { type: 'button', class: 'link', 'data-k': 'all-stats', 'aria-label': 'Toutes les stats', onclick: () => openSheet('Toutes les stats', statsSheet) }, 'Toutes')),
    h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Stat' }, first.map((k) => h('button', { type: 'button', class: 'chip', 'data-k': `stat-${k}`, 'aria-pressed': String(k === key), onclick: () => setStat(k) }, stats()[k].chip))),
    !stat().fixed && h('div', { class: 'bet' },
      h('div', { class: 'stepper' },
        h('button', { type: 'button', 'data-k': 'minus', 'aria-label': 'Baisser le seuil', onclick: () => setN(n - 1) }, icon('minus')),
        h('input', { class: 'num', type: 'number', min: 0, max: MAX_N, inputmode: 'numeric', 'data-k': 'n', 'aria-label': 'Seuil', value: n, onfocus: (e) => e.target.select(), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, onchange: (e) => setN(e.target.value) }),
        h('button', { type: 'button', 'data-k': 'plus', 'aria-label': 'Monter le seuil', onclick: () => setN(n + 1) }, icon('plus'))),
      seg('Sens', [['over', 'ou plus'], ['under', 'ou moins']], dir, (v) => { S.bet = { ...S.bet, dir: v }; render(); })),
    seg('Période', [...quick.map((y) => [String(y), sport().seasonName(y)]), ['last10', '10 derniers'], ['last20', '20 derniers']], S.period, (v) => setPeriod(v), 'periods'),
    h('div', { class: others.length ? 'two' : '' },
      others.length > 0 && h('select', { class: `soft ${old ? 'on' : ''}`, 'data-k': 'season', 'aria-label': 'Autre saison', onchange: (e) => e.target.value && setPeriod(e.target.value) },
        h('option', { value: '', selected: !old }, 'Autre saison'), others.map((y) => h('option', { value: String(y), selected: S.period === String(y) }, sport().seasonName(y)))),
      h('button', { type: 'button', class: `soft ${count ? 'on' : ''}`, 'data-k': 'filters', onclick: () => openSheet('Filtres', filtersSheet) }, icon('tune'), count ? `Filtres (${count})` : 'Filtres')));
}

const statsSheet = () => [h('div', { class: 'choices' }, Object.entries(stats()).map(([k, st]) => h('button', { type: 'button', 'data-k': `all-${k}`, 'aria-pressed': String(k === S.bet.stat), onclick: () => { closeDialogs(); setStat(k); } }, st.chip)))];

function filtersSheet() {
  const row = (k, label, options) => h('label', { class: 'item' }, h('span', null, label),
    h('select', { 'data-k': `f-${k}`, class: active(k) ? 'on' : null, onchange: (e) => { S.filters = { ...S.filters, [k]: e.target.value }; S.showAll = false; render(); } },
      options.map(([v, t]) => h('option', { value: v, selected: v === (S.filters[k] || 'all') }, t))));
  const teams = new Map((lastN() || S.sport === 'nba' ? [...S.recent, ...S.games] : S.games).map((g) => [g.opp, g.oppName]));
  if (active('opp')) teams.set(S.filters.opp, oppName(S.filters.opp));
  const n = visible().length;
  return [
    h('div', { class: 'list' }, sport().filters.map((f) => row(f.key, f.label, f.options)),
      row('opp', 'Adversaire', [['all', 'Tous'], ...[...teams].sort((a, b) => a[1].localeCompare(b[1]))])),
    h('button', { type: 'button', class: 'primary', onclick: closeDialogs }, n > 1 ? `Voir les ${n} matchs` : n ? 'Voir le match' : 'Aucun match'),
    ...(filtersOn() ? [h('button', { type: 'button', class: 'link', onclick: resetFilters }, 'Enlever les filtres')] : []),
  ];
}

function resultView(list) {
  const st = stat();
  const hits = list.filter(passes).length;
  const rate = list.length ? Math.round((hits / list.length) * 100) : 0;
  // Série en cours : toujours depuis le tout dernier match joué, quelle que soit la période affichée.
  const recent = S.recent.filter((g) => keep(g) && has(g));
  const run = streak(recent, passes);
  let best = 0, cur = 0;
  for (const g of list) { cur = passes(g) ? cur + 1 : 0; best = Math.max(best, cur); }
  const values = list.map(st.get);
  const on = follows().some((f) => sameBet(f, currentFollow()));
  const fact = (k, v, cls = '') => h('div', null, h('dt', null, k), h('dd', { class: `num ${cls}` }, v));
  return h('section', { class: 'card result', 'aria-label': 'Résultat' },
    h('div', { class: 'line' }, h('div', { class: 'label' }, [betName(), periodName(), ...filterNames()].join(', ')),
      h('button', { type: 'button', class: 'star', 'data-k': 'follow', 'aria-pressed': String(on), onclick: toggleFollow }, icon('star'), on ? 'Suivi' : 'Suivre')),
    h('div', { class: 'big', role: 'status' }, h('span', null, `${hits}/${list.length}`), list.length > 0 && h('small', null, `${rate} %`)),
    track(rate),
    h('dl', { class: 'facts' },
      fact(S.player.active ? 'Série en cours' : 'Dernière série', recent.length ? streakText(st, run, run.run === recent.length && S.data?.partial ? '+' : '') : '–', recent.length ? (run.good ? 'good' : 'bad') : ''),
      fact('Meilleure', String(best)),
      st.show ? fact(st.words ? 'Défaites' : 'Ratés', String(list.length - hits)) : fact('Moyenne', average(list, st.get))),
    h('p', { class: 'note' }, [recent.length > 0 && `Dernier match compté ${sport().lastText(recent.at(-1))}.`, !st.show && list.length > 0 && `Entre ${Math.min(...values)} et ${Math.max(...values)} sur la période.`].filter(Boolean).join(' ')));
}

function meansView() {
  const all = lastN() ? visible() : S.games.filter(keep);
  return h('section', { class: 'card' }, h('dl', { class: 'means', 'aria-label': 'Moyennes sur la période' },
    sport().headline.map(([t, fn]) => h('div', null, h('dt', null, t), h('dd', { class: 'num' }, fn(all))))));
}

/* ---------- Graphique ---------- */
function chartView(list) {
  const hits = list.filter(passes).length;
  const none = missing();
  return h('section', { class: 'card chart' },
    h('div', { class: 'line' }, h('h2', null, stat().title || stat().chip),
      h('div', { class: 'legend' }, h('span', null, h('i', { class: 'dot ok' }), `Passé (${hits})`), h('span', null, h('i', { class: 'dot ko' }), `Raté (${list.length - hits})`))),
    h('div', { class: 'plot' }, s('svg', { class: 'yaxis', 'aria-hidden': 'true' }), h('div', { class: 'scroll' })),
    none > 0 && h('p', { class: 'note' }, `${none} match${none > 1 ? 's' : ''} sans cette stat, non compté${none > 1 ? 's' : ''}.`));
}

function drawChart(list) {
  const box = main.querySelector('.scroll');
  const axis = main.querySelector('.yaxis');
  const { n, dir } = S.bet;
  const { get, show: showValue } = stat();
  const H = showValue ? 160 : wide.matches ? 320 : 250, top = 14, bottom = H - 32, axisW = 36;
  const avail = box.parentElement.clientWidth - axisW;
  const step = Math.min(90, Math.max(avail > 700 ? 10 : 14, avail / list.length)); // au doigt, il faut des pastilles plus espacées
  const radius = Math.min(6.5, step * 0.46);
  const W = Math.max(avail, step * list.length);
  // La ligne passe entre deux valeurs : une pastille n'est jamais dessus.
  const limit = dir === 'over' ? n - 0.5 : n + 0.5;
  const values = list.map(get);
  // Les grandes valeurs (pourcentages, minutes) ne partent pas de zéro, pour rester lisibles.
  const low = Math.min(...values, n);
  const peak = showValue ? 1 : Math.max(...values, n + 1, 3);
  const span = low > 25 ? peak - low + 5 : peak;
  const tick = [1, 2, 5, 10, 20, 50].find((t) => span / t <= 5) || 100;
  const min = low > 25 ? Math.max(0, Math.floor((low - 2) / tick) * tick) : 0;
  const max = Math.ceil(peak / tick) * tick;
  const y = (v) => bottom - ((v - min + 0.5) / (max - min + 1)) * (bottom - top);
  const x = (i) => step * (i + 0.5);

  const svg = s('svg', { width: W, height: H, tabindex: 0, role: 'img', 'aria-label': `${betName()} : ${list.filter(passes).length} matchs réussis sur ${list.length}. Flèches gauche et droite pour parcourir, détail dans le tableau.` });
  const band = s('rect', { class: 'hover', y: top, width: step, height: bottom - top, rx: 4, visibility: 'hidden' });
  svg.append(band);
  axis.setAttribute('width', axisW);
  axis.setAttribute('height', H);
  axis.replaceChildren();
  if (!showValue) {
    for (let v = min; v <= max; v += tick) {
      svg.append(s('line', { class: 'grid', x1: 0, x2: W, y1: y(v), y2: y(v) }));
      if (Math.abs(y(v) - y(limit)) > 14) axis.append(s('text', { x: axisW - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(v)));
    }
    axis.append(s('text', { class: 'th', x: axisW - 6, y: y(limit) + 4, 'text-anchor': 'end' }, `${n}${dir === 'over' ? '+' : '−'}`));
  } else {
    [['✓', 1], ['✗', 0]].forEach(([t, v]) => axis.append(s('text', { class: 'th', x: axisW - 10, y: y(v) + 5, 'text-anchor': 'end' }, t)));
  }

  let month = '', labelX = -99;
  list.forEach((g, i) => {
    const m = sport().month(g);
    if (step >= 34) svg.append(s('text', { x: x(i), y: H - 12, 'text-anchor': 'middle' }, sport().axisLabel(g)));
    else if (m !== month) {
      if (x(i) - labelX > 38 && W - x(i) > 24) { svg.append(s('text', { x: x(i) - 5, y: H - 12 }, m)); labelX = x(i); }
      month = m;
    }
    svg.append(s('line', { class: `stem ${passes(g) ? 'ok' : 'ko'}-s`, x1: x(i), x2: x(i), y1: y(limit), y2: y(get(g)) }));
  });
  svg.append(s('line', { class: 'limit', x1: 0, x2: W, y1: y(limit), y2: y(limit) }));
  list.forEach((g, i) => svg.append(s('circle', { class: `pt ${passes(g) ? 'ok' : 'ko'}-f`, cx: x(i), cy: y(get(g)), r: radius })));

  let at = -1;
  const show = (i) => {
    at = Math.max(0, Math.min(list.length - 1, i));
    const g = list[at], ok = passes(g);
    band.setAttribute('x', x(at) - step / 2);
    band.setAttribute('visibility', 'visible');
    const r = svg.getBoundingClientRect();
    showTip(r.left + x(at), r.top + y(get(g)),
      h('b', null, units(stat(), get(g))), h('div', { class: ok ? 'good' : 'bad' }, ok ? '✓ Passé' : '✗ Raté'),
      ...sport().tip(g).map((t) => h('div', null, t)));
  };
  const clear = () => { at = -1; band.setAttribute('visibility', 'hidden'); hideTip(); };
  const point = (e) => show(Math.floor((e.clientX - svg.getBoundingClientRect().left) / step));
  svg.addEventListener('pointermove', point);
  svg.addEventListener('pointerdown', point);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
  svg.addEventListener('blur', clear);
  svg.addEventListener('keydown', (e) => {
    const next = { ArrowLeft: at < 0 ? list.length - 1 : at - 1, ArrowRight: at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const px = x(Math.max(0, Math.min(list.length - 1, next)));
    if (px < box.scrollLeft + step || px > box.scrollLeft + box.clientWidth - step) box.scrollLeft = px - box.clientWidth / 2;
    show(next);
  });
  box.addEventListener('scroll', () => { if (at >= 0 && document.activeElement !== svg) clear(); });
  box.replaceChildren(svg);
  box.scrollLeft = W; // les matchs les plus récents d'abord
}

function showTip(px, py, ...kids) {
  const tip = $('tip');
  tip.replaceChildren(...kids);
  tip.hidden = false;
  const { width, height } = tip.getBoundingClientRect();
  const left = px + width + 24 > innerWidth ? px - width - 14 : px + 14;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, left))}px`;
  tip.style.top = `${Math.max(72, Math.min(innerHeight - height - 8, py - height / 2))}px`;
}
function hideTip() { $('tip').hidden = true; }

/* ---------- Matchs et carrière ---------- */
const mark = (ok) => h('span', { class: `mark ${ok ? 'ok' : 'ko'}`, role: 'img', 'aria-label': ok ? 'Passé' : 'Raté' }, ok ? '✓' : '✗');
const th = (t, left) => h('th', { scope: 'col', class: left ? 'l' : null }, t);

function matchesView(list) {
  const rows = [...list].reverse();
  const shown = S.showAll ? rows : rows.slice(0, 15);
  const { columns, row } = sport();
  const { get, show, chip } = stat();
  const asRow = (g) => h('tr', null, h('td', { class: 'l' }, mark(passes(g))), !show && h('td', { class: 'main' }, String(get(g))),
    columns.map(([, fn, left]) => h('td', { class: left ? 'l' : null }, String(fn(g)))));
  // Sur téléphone, toucher un match déplie toutes ses stats.
  const asItem = (g) => {
    const [title, sub] = row(g);
    return h('details', { class: 'match' },
      h('summary', { class: 'item' }, mark(passes(g)), h('span', { class: 'txt' }, h('b', null, title), h('small', null, sub)), !show && h('span', { class: 'val' }, String(get(g)))),
      h('dl', null, columns.filter(([, , left]) => left !== true).map(([t, fn]) => h('div', null, h('dt', null, t), h('dd', null, String(fn(g)))))));
  };
  return h('section', { class: 'body', 'aria-label': 'Tous les matchs' },
    wide.matches
      ? h('div', { class: 'tablebox' }, h('table', null, h('thead', null, h('tr', null, th('', true), !show && th(chip), columns.map(([t, , left]) => th(t, left)))), h('tbody', null, shown.map(asRow))))
      : h('div', { class: 'list' }, shown.map(asItem)),
    rows.length > shown.length && h('button', { type: 'button', class: 'more', onclick: update(() => { S.showAll = true; }) }, `Afficher les ${rows.length} matchs`));
}

function careerView() {
  const c = S.career;
  const done = c.rows.size + c.failed;
  const cols = sport().career;
  const count = (games) => {
    const usable = games.filter(has);
    const hits = usable.filter(passes).length;
    return { games, n: usable.length, hits, rate: usable.length ? Math.round((hits / usable.length) * 100) : 0 };
  };
  const seasons = S.seasons.filter((y) => c.rows.has(y)).map((y) => ({ y, ...count(c.rows.get(y).filter(keep)) })).filter((x) => x.games.length);
  const total = done === c.total && seasons.length > 1 && count(seasons.flatMap((x) => x.games));
  const open = (y) => () => { S.tab = 'games'; setPeriod(String(y)); scrollTo({ top: 0, behavior: 'instant' }); };
  const score = (x) => (x.n ? `${x.hits}/${x.n}` : '–');
  const line = (x) => h('tr', null, h('td', { class: 'l' }, x.y ? h('button', { type: 'button', class: 'link', onclick: open(x.y) }, sport().seasonName(x.y)) : h('b', null, 'Total')),
    h('td', null, String(x.games.length)), h('td', { class: 'main' }, score(x)), h('td', { class: 'l' }, x.n > 0 && [track(x.rate), `${x.rate} %`]), cols.map(([, fn]) => h('td', null, fn(x.games))));
  const item = (x) => h(x.y ? 'button' : 'div', { class: `item season ${x.y ? '' : 'total'}`, type: x.y ? 'button' : null, onclick: x.y ? open(x.y) : () => {} },
    h('b', null, x.y ? sport().seasonName(x.y) : 'Total'), track(x.rate), h('span', { class: 'rate' }, x.n ? `${x.rate} %` : ''), h('span', { class: 'val' }, score(x)));
  return h('section', { class: 'body', 'aria-label': 'Saison par saison' },
    c.failed > 0 && done === c.total && h('div', { class: 'card empty' }, `${c.failed} saison(s) n'ont pas pu être chargées, le total est incomplet.`, h('button', { type: 'button', class: 'primary', onclick: () => { S.career = null; loadCareer(); render(); } }, 'Réessayer')),
    done < c.total && h('p', { class: 'note', role: 'status' }, `Chargement ${done}/${c.total}`),
    seasons.length > 0 && (wide.matches
      ? h('div', { class: 'tablebox' }, h('table', null, h('thead', null, h('tr', null, th('Saison', true), th('Matchs'), th('Réussis'), th('Taux', true), cols.map(([t]) => th(t)))), h('tbody', null, total && line(total), seasons.map(line))))
      : h('div', { class: 'list' }, total && item(total), seasons.map(item))));
}

/* ---------- Feuille du bas ---------- */
const sheet = $('sheet'), finder = $('finder'), grab = $('grab');
let sheetView = null;
function openSheet(title, view) {
  sheetView = view;
  $('sheet-title').textContent = title;
  $('sheet-body').replaceChildren(...view());
  sheet.style.transform = '';
  sheet.showModal();
  $('sheet-body').scrollTop = 0;
}
function closeDialogs() { [sheet, finder].forEach((d) => d.open && d.close()); }
sheet.addEventListener('close', () => { sheetView = null; });
[sheet, finder].forEach((d) => d.addEventListener('click', (e) => {
  if (e.target !== d) return; // clic sur le fond
  const r = d.getBoundingClientRect();
  if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
}));
$('sheet-ok').addEventListener('click', closeDialogs);
// Glisser vers le bas pour fermer.
let from = null;
grab.addEventListener('pointerdown', (e) => { if (!wide.matches && !e.target.closest('button')) { from = e.clientY; grab.setPointerCapture(e.pointerId); } });
grab.addEventListener('pointermove', (e) => { if (from != null) sheet.style.transform = `translateY(${Math.max(0, e.clientY - from)}px)`; });
['pointerup', 'pointercancel'].forEach((t) => grab.addEventListener(t, (e) => {
  if (from == null) return;
  if (t === 'pointerup' && e.clientY - from > 90) sheet.close();
  from = null;
  sheet.style.transform = '';
}));

/* ---------- Recherche, dans les deux sports à la fois ---------- */
const input = $('q'), results = $('results');
let options = [], picked = -1, timer, abort;

function openFinder() {
  input.value = '';
  showRecents();
  finder.showModal();
  input.focus();
}
finder.addEventListener('close', () => { clearTimeout(timer); abort?.abort(); });
$('cancel').addEventListener('click', closeDialogs);

function highlight(i) {
  if (!options.length) return;
  picked = (i + options.length) % options.length;
  results.querySelectorAll('[role="option"]').forEach((el, k) => {
    el.setAttribute('aria-selected', String(k === picked));
    if (k === picked) el.scrollIntoView({ block: 'nearest' });
  });
  input.setAttribute('aria-activedescendant', `opt-${picked}`);
}
// groups : [titre, options] ; une option = { p (joueur), title, sub, run }
function listOptions(groups, note) {
  options = groups.flatMap(([, list]) => list);
  picked = -1;
  input.removeAttribute('aria-activedescendant');
  let i = 0;
  const option = (o) => h('div', { class: 'item', id: `opt-${i++}`, role: 'option', 'aria-selected': 'false', onclick: () => o.run() },
    o.p && avatar(o.p), h('span', { class: 'txt' }, h('b', null, o.title), o.sub && h('small', null, o.sub)), chevron());
  const nodes = groups.filter(([, list]) => list.length).flatMap(([title, list]) => [
    ...(title ? [h('h3', { role: 'presentation' }, title)] : []),
    h('div', { class: 'list', role: 'group', 'aria-label': title || 'Résultats' }, list.map(option)),
  ]);
  if (note) nodes.push(h('p', { class: 'empty', role: 'status' }, note));
  results.replaceChildren(...nodes);
}
const sportsFirst = () => [S.sport, ...Object.keys(SPORTS).filter((k) => k !== S.sport)];
function showRecents() {
  const groups = sportsFirst().map((key) => [`${TABS[key]}, vus récemment`, recentsOf(key).slice(0, 5).map((p) => ({ p, title: p.name, sub: p.team, run: () => visit(key, p) }))]);
  listOptions(groups, groups.some(([, l]) => l.length) ? '' : 'Tape un nom, avec une stat si tu veux : « LeBron 25 pts », « Sinner 8 aces ».');
}

async function lookup(keys, parsed) {
  abort = new AbortController();
  const { signal } = abort;
  const found = new Map(), failed = [];
  const paint = () => {
    if (signal.aborted) return;
    const groups = keys.filter((key) => found.has(key)).map((key) => [TABS[key], found.get(key).slice(0, keys.length > 1 ? 5 : 10).map((p) => ({
      p, title: p.name, sub: [p.team, parsed[key].bet && betName(parsed[key].bet, key)].filter(Boolean).join(' · '), run: () => visit(key, p, parsed[key].bet),
    }))]);
    let note = '';
    if (!groups.some(([, l]) => l.length)) {
      if (found.size + failed.length < keys.length) note = 'Recherche…';
      else if (failed.length) note = navigator.onLine ? 'La recherche a échoué, réessaie.' : 'Tu es hors ligne.';
      else note = `Aucun joueur trouvé pour « ${parsed[keys[0]].name} ».`;
    }
    listOptions(groups, note);
  };
  paint();
  await Promise.all(keys.map(async (key) => {
    try { found.set(key, await SPORTS[key].search(parsed[key].name, signal)); } catch { failed.push(key); }
    paint();
  }));
}

input.addEventListener('input', () => {
  clearTimeout(timer);
  abort?.abort();
  const raw = input.value;
  if (!raw.trim()) { showRecents(); return; }
  const parsed = Object.fromEntries(Object.keys(SPORTS).map((key) => [key, parseQuery(raw, key)]));
  const here = parsed[S.sport];
  if (!here.name && here.bet && S.player?.name) {
    listOptions([['', [{ title: betName(here.bet), sub: `Appliquer à ${S.player.name}`, run: () => { closeDialogs(); S.bet = here.bet; render(); } }]]]);
    return;
  }
  // Une stat reconnue dans un seul sport désigne ce sport.
  const withBet = Object.keys(SPORTS).filter((key) => parsed[key].bet);
  const keys = sportsFirst().filter((key) => (!withBet.length || withBet.includes(key)) && parsed[key].name.length >= 2);
  if (!keys.length) { listOptions([], withBet.length ? 'Ajoute le nom d\'un joueur.' : ''); return; }
  timer = setTimeout(() => lookup(keys, parsed), 200);
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); highlight(picked + 1); }
  if (e.key === 'ArrowUp') { e.preventDefault(); highlight(picked < 0 ? -1 : picked - 1); }
  if (e.key === 'Enter') { e.preventDefault(); options[Math.max(0, picked)]?.run(); }
});

/* ---------- Démarrage ---------- */
$('back').addEventListener('click', goBack);
$('home').addEventListener('click', (e) => { e.preventDefault(); goTab(follows().length ? 'suivis' : S.sport); });
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => goTab(b.dataset.tab)));
document.querySelectorAll('[data-find]').forEach((b) => b.addEventListener('click', openFinder));
addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]') || /INPUT|SELECT/.test(document.activeElement.tagName)) return;
  e.preventDefault();
  openFinder();
});

function fromHash() {
  closeDialogs();
  const q = new URLSearchParams(location.hash.slice(1));
  const id = q.get('j');
  const asked = q.get('s') || (id ? 'nba' : store.get('tab', follows().length ? 'suivis' : store.get('sport', 'nba')));
  if (!/^((atp|wta):[a-z0-9-]+|\d+)$/.test(id || '') || !Object.hasOwn(SPORTS, asked)) {
    Object.assign(S, { root: Object.hasOwn(TABS, asked) ? asked : 'nba', token: S.token + 1, player: null, error: null, busy: false });
    if (S.root !== 'suivis') setSport(S.root);
    render();
    scrollTo({ top: S.rootY, behavior: 'instant' });
    return;
  }
  setSport(asked);
  S.root = Object.hasOwn(TABS, history.state?.from || '') ? history.state.from : asked;
  const chosen = Object.hasOwn(stats(), q.get('stat')) ? q.get('stat') : sport().firstBet.stat;
  const raw = Number(q.get('n') || NaN);
  const n = stats()[chosen].fixed ?? (Number.isInteger(raw) && raw >= 0 && raw <= MAX_N ? raw : stats()[chosen].def);
  openPlayer(id, { stat: chosen, n, dir: q.get('sens') === 'under' && !stats()[chosen].fixed ? 'under' : 'over' }, q.get('p'), recentsOf(asked).find((p) => p.id === id));
}
history.scrollRestoration = 'manual';
addEventListener('popstate', fromHash);
wide.addEventListener('change', () => S.player && render());
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; hideTip(); if (main.querySelector('.scroll')) drawChart(visible()); } });
addEventListener('scroll', () => { hideTip(); document.body.classList.toggle('scrolled', scrollY > 72); }, { passive: true });
fromHash();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { /* le site marche aussi sans mode hors ligne */ });
