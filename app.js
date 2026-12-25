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

function parseQuery(raw) {
  const sport = SPORTS[S.sport];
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
const S = {
  sport: 'nba', player: null, data: null, seasons: [], recent: [], games: [], period: null, busy: false,
  bet: { ...SPORTS.nba.firstBet }, filters: {}, tab: 'games', showAll: false, career: null, error: null, token: 0,
};
const sport = () => SPORTS[S.sport];
const stats = () => sport().stats;
const stat = () => stats()[S.bet.stat];

const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};
const recentsKey = () => (S.sport === 'nba' ? 'recents' : `recents-${S.sport}`);

const has = (g) => stat().get(g) != null;
const passes = (g) => (S.bet.dir === 'over' ? stat().get(g) >= S.bet.n : stat().get(g) <= S.bet.n);
const active = (k) => S.filters[k] && S.filters[k] !== 'all';
const keep = (g) => sport().filters.every((f) => !active(f.key) || f.test(g, S.filters[f.key])) && (!active('opp') || S.filters.opp === g.opp);
const lastN = () => Number(/^last(\d+)$/.exec(S.period)?.[1] || 0);
const visible = () => (lastN() ? S.recent.filter((g) => keep(g) && has(g)).slice(-lastN()) : S.games.filter((g) => keep(g) && has(g)));
const missing = () => (lastN() ? 0 : S.games.filter((g) => keep(g) && !has(g)).length);

const units = (key, n) => (stats()[key].show ? stats()[key].show(n) : `${n} ${n > 1 ? stats()[key].many : stats()[key].one}`);
const betName = (b = S.bet) => (stats()[b.stat].fixed ? stats()[b.stat].chip : `${units(b.stat, b.n)} ou ${b.dir === 'over' ? '+' : 'moins'}`);
const periodName = () => (lastN() ? `${lastN()} derniers matchs` : S.period ? `saison ${sport().seasonName(Number(S.period))}` : '');

function writeHash() {
  const { stat: key, n, dir } = S.bet;
  const q = new URLSearchParams(S.sport === 'nba' ? {} : { s: S.sport });
  if (S.player) Object.entries({ j: S.player.id, stat: key, n, sens: dir, p: S.period || '' }).forEach(([k, v]) => q.set(k, v));
  try {
    history.replaceState(null, '', q.size || [...q].length ? `#${q}` : location.pathname);
  } catch { /* aperçu intégré : l'adresse n'est pas modifiable */ }
}

/* ---------- Chargement d'un joueur ---------- */
async function openPlayer(id, bet, period) {
  const token = ++S.token;
  if (bet) S.bet = bet;
  Object.assign(S, { player: { id }, data: null, seasons: [], recent: [], games: [], period: period || null, filters: {}, tab: 'games', showAll: false, career: null, error: null, busy: true });
  render();
  scrollTo(0, 0);
  try {
    const data = await sport().open(id);
    if (token !== S.token) return;
    const { player } = data;
    Object.assign(S, { player, data, seasons: data.seasons, recent: data.recent });
    if (player.photo?.then) {
      const later = player.photo;
      player.photo = null;
      later.then((src) => { if (src && S.player === player) { player.photo = src; main.querySelector('.band')?.prepend(photo(src)); } });
    }
    document.title = `${player.name} | Pastille`;
    const seen = store.get(recentsKey(), []).filter((p) => p.id !== id);
    store.set(recentsKey(), [{ id, name: player.name }, ...seen].slice(0, 8));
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

// Après un import de données : on recharge le joueur affiché, sans perdre les réglages.
function refresh() {
  if (S.player) openPlayer(S.player.id, null, S.period === String(S.seasons[0]) ? null : S.period); else render();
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

/* ---------- Construction du DOM ---------- */
function build(el, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((c) => c != null && c !== false));
  return el;
}
const h = (tag, props, ...kids) => build(document.createElement(tag), props, kids);
const s = (tag, props, ...kids) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), props, kids);
const $ = (id) => document.getElementById(id);
const main = $('main');
const photo = (src) => h('img', { alt: '', src, onerror: (e) => e.target.remove() });

function render() {
  hideTip();
  writeHash();
  document.querySelectorAll('[data-sport]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sport === S.sport)));
  $('foot').replaceChildren(...sport().footer.map((x) => (Array.isArray(x) ? h('a', { href: x[1], target: '_blank', rel: 'noopener' }, x[0]) : x)));
  $('q').placeholder = sport().placeholder;
  if (!S.player) { document.title = 'Pastille, stats NBA et tennis'; main.replaceChildren(homeView()); return; }
  if (!S.player.name) {
    main.replaceChildren(S.error ? errorView() : h('p', { class: 'empty' }, 'Chargement du joueur…'));
    return;
  }
  // On garde le focus et le défilement des rangées de réglages d'un rendu à l'autre.
  const focus = main.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const scrolls = [...main.querySelectorAll('.scrollx')].map((el) => el.scrollLeft);
  const list = visible();
  const nodes = [bandView()];
  if (!S.seasons.length && !S.busy) {
    nodes.push(h('section', { class: 'panel' }, S.error ? errorView() : sport().noData(S.player.name)));
  } else {
    nodes.push(controlsView());
    const body = [recapView(list), h('div', { class: 'chips', role: 'tablist' }, tabButton('games', 'Match par match'), tabButton('career', 'Toute la carrière'))];
    if (S.tab === 'career') body.push(careerView());
    else if (S.error) body.push(h('section', { class: 'panel' }, errorView()));
    else if (!list.length) body.push(h('section', { class: 'panel empty' }, S.busy ? 'Chargement des matchs…' : missing() ? 'Cette stat n\'a pas été relevée sur cette période.' : 'Aucun match avec ces réglages.', !S.busy && filtersOn() && h('button', { class: 'chip', onclick: resetFilters }, 'Enlever les filtres')));
    else body.push(chartView(list), tableView(list));
    if (S.busy) body.forEach((n) => n.classList.add('busy'));
    nodes.push(...body);
  }
  if (sport().playerExtra) nodes.push(sport().playerExtra());
  main.replaceChildren(...nodes);
  main.querySelectorAll('.scrollx').forEach((el, i) => {
    el.scrollLeft = scrolls[i] || 0;
    const on = el.querySelector('[aria-pressed="true"], select.on');
    if (!on) return;
    const a = on.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) el.scrollLeft += a.left - b.left - 40;
  });
  if (main.querySelector('.scroll')) drawChart(list);
  if (focus) main.querySelector(`[data-k="${focus}"]`)?.focus({ preventScroll: true });
}

function homeView() {
  const recents = store.get(recentsKey(), []);
  const [title, text] = sport().hero;
  return h('div', { class: 'hello' },
    h('div', null, h('h1', null, title), h('p', null, text)),
    h('div', null, h('h2', null, 'Essaie par exemple'),
      h('div', { class: 'row' }, sport().examples.map((t) => h('button', { class: 'chip', onclick: () => runExample(t) }, t)))),
    recents.length > 0 && h('div', null, h('h2', null, 'Derniers joueurs vus'),
      h('div', { class: 'row' }, recents.map((p) => h('button', { class: 'chip', onclick: () => openPlayer(p.id) }, p.name)))),
    sport().homeExtra?.());
}

async function runExample(text) {
  const token = ++S.token;
  const { name, bet } = parseQuery(text);
  main.replaceChildren(h('p', { class: 'empty' }, 'Recherche…'));
  try {
    const [first] = await sport().search(name);
    if (token !== S.token) return;
    if (first) openPlayer(first.id, bet); else render();
  } catch (e) {
    if (token === S.token) main.replaceChildren(errorView(e, () => runExample(text)));
  }
}

function errorView(e = S.error, retry = () => openPlayer(S.player.id, null, S.period)) {
  const why = navigator.onLine ? `Les données n'ont pas pu être chargées (${e.message}).` : 'Tu es hors ligne, et ces données ne sont pas encore enregistrées sur cet appareil.';
  return h('div', { class: 'empty' }, why, h('button', { class: 'chip', onclick: retry }, 'Réessayer'));
}

function bandView() {
  const p = S.player;
  const all = (lastN() ? visible() : S.games.filter(keep));
  const [r, g, b] = [0, 2, 4].map((i) => (Number.parseInt(p.color.slice(i, i + 2), 16) / 255) ** 2.2);
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
  return h('section', { class: 'band', style: `--team:#${p.color};--on-team:${light ? '#11151c' : '#fff'}` },
    p.photo && photo(p.photo),
    h('div', { class: 'who' }, h('h1', null, p.name), h('div', null, p.info.filter(Boolean).join(' · '))),
    all.length > 0 && h('dl', { 'aria-label': 'Moyennes sur la période' }, sport().headline.map(([t, fn]) => h('div', null, h('dt', null, t), h('dd', null, fn(all))))));
}

const update = (fn) => () => { fn(); render(); };
const filtersOn = () => Object.keys(S.filters).some(active);
const resetFilters = update(() => { S.filters = {}; });
const chip = (key, label, on, onclick) => h('button', { class: 'chip', type: 'button', 'data-k': key, 'aria-pressed': String(on), onclick }, label);
const tabButton = (key, label) => h('button', { class: 'chip', type: 'button', role: 'tab', 'data-k': `tab-${key}`, 'aria-selected': String(S.tab === key), onclick: () => { S.tab = key; if (key === 'career') loadCareer(); render(); } }, label);
const setN = (v) => { S.bet = { ...S.bet, n: Math.min(MAX_N, Math.max(0, Math.round(Number(v)) || 0)) }; render(); };
function setStat(k) {
  if (k !== S.bet.stat) S.bet = { stat: k, n: stats()[k].fixed ?? stats()[k].def, dir: stats()[k].fixed ? 'over' : S.bet.dir };
  render();
}

function controlsView() {
  const { stat: key, n, dir } = S.bet;
  const { fixed } = stat();
  const { main: first, seasonLabel, seasonName } = sport();
  const quick = sport().quickSeasons(S.seasons);
  const others = S.seasons.filter((y) => !quick.includes(y));
  const select = (k, label, value, options, onchange) => h('select', { 'data-k': k, 'aria-label': label, class: value && value !== 'all' ? 'on' : null, onchange: (e) => onchange(e.target.value) },
    options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
  const setFilter = (k) => (v) => { S.filters = { ...S.filters, [k]: v }; S.showAll = false; render(); };
  const teams = new Map((lastN() || S.sport === 'nba' ? [...S.recent, ...S.games] : S.games).map((g) => [g.opp, g.oppName]));
  if (active('opp') && !teams.has(S.filters.opp)) teams.set(S.filters.opp, S.recent.find((g) => g.opp === S.filters.opp)?.oppName || S.filters.opp);

  return h('section', { class: 'panel', 'aria-label': 'Réglages' },
    h('div', { class: 'chips scrollx', role: 'group', 'aria-label': 'Stat' },
      first.map((k) => chip(`stat-${k}`, stats()[k].chip, k === key, () => setStat(k))),
      select('stat-more', 'Autre stat', first.includes(key) ? '' : key, [['', 'Autre stat'], ...Object.keys(stats()).filter((k) => !first.includes(k)).map((k) => [k, stats()[k].chip])], (k) => k && setStat(k))),
    h('div', { class: 'set' },
      !fixed && h('div', { class: 'stepper' },
        h('button', { type: 'button', 'data-k': 'minus', 'aria-label': 'Baisser le seuil', onclick: () => setN(n - 1) }, '−'),
        h('input', { type: 'number', min: 0, max: MAX_N, inputmode: 'numeric', 'data-k': 'n', 'aria-label': 'Seuil', value: n, onfocus: (e) => e.target.select(), onchange: (e) => setN(e.target.value) }),
        h('button', { type: 'button', 'data-k': 'plus', 'aria-label': 'Monter le seuil', onclick: () => setN(n + 1) }, '+')),
      !fixed && h('div', { class: 'chips', role: 'group', 'aria-label': 'Sens' },
        chip('over', 'ou plus', dir === 'over', update(() => { S.bet = { ...S.bet, dir: 'over' }; })),
        chip('under', 'ou moins', dir === 'under', update(() => { S.bet = { ...S.bet, dir: 'under' }; }))),
      h('div', { class: 'chips scrollx', role: 'group', 'aria-label': 'Période' },
        quick.map((y) => chip(`p-${y}`, seasonLabel(y), S.period === String(y), () => setPeriod(String(y)))),
        [10, 20].map((k) => chip(`p-last${k}`, `${k} derniers`, S.period === `last${k}`, () => setPeriod(`last${k}`))),
        others.length > 0 && select('season', 'Autre saison', others.includes(Number(S.period)) ? S.period : '', [['', 'Autre saison'], ...others.map((y) => [String(y), seasonName(y)])], (v) => v && setPeriod(v)))),
    h('div', { class: 'set filters scrollx' },
      sport().filters.map((f) => select(f.key, f.label, S.filters[f.key] || 'all', f.options, setFilter(f.key))),
      select('opp', 'Adversaire', S.filters.opp || 'all', [['all', 'Tous les adversaires'], ...[...teams].sort((a, b) => a[1].localeCompare(b[1]))], setFilter('opp')),
      filtersOn() && h('button', { class: 'link', type: 'button', onclick: resetFilters }, 'Enlever les filtres')));
}

function recapView(list) {
  const hits = list.filter(passes).length;
  // Série en cours : toujours depuis le tout dernier match joué, quelle que soit la période affichée.
  const recent = S.recent.filter((g) => keep(g) && has(g));
  const last = recent.at(-1);
  const good = last ? passes(last) : false;
  let run = 0;
  while (run < recent.length && passes(recent[recent.length - 1 - run]) === good) run += 1;
  let best = 0, cur = 0;
  for (const g of list) { cur = passes(g) ? cur + 1 : 0; best = Math.max(best, cur); }
  const values = list.map(stat().get);
  const word = `${(stat().words || ['réussi', 'raté'])[good ? 0 : 1]}${run > 1 ? 's' : ''}`;
  const more = run === recent.length && S.data?.partial ? '+' : '';
  const tile = (k, v, sub, cls) => h('div', null, h('div', { class: 'k' }, k), h('div', { class: `v ${cls || ''}` }, v), h('div', { class: 's' }, sub));
  return h('section', { class: 'panel recap', 'aria-live': 'polite' },
    h('div', { class: 'big' }, h('div', { class: 'k' }, `${betName()}, ${periodName()}`),
      h('div', { class: 'v' }, `${hits}/${list.length}`, list.length > 0 && h('small', null, `${Math.round((hits / list.length) * 100)} %`))),
    tile(S.player.active ? 'Série en cours' : 'Dernière série', last ? `${run}${more} ${word}` : '–', last ? sport().lastText(last) : 'aucun match récent', last && (good ? 'good' : 'bad')),
    tile('Meilleure série', String(best), 'd\'affilée sur la période'),
    stat().show ? tile('Ratés', String(list.length - hits), 'sur la période')
      : tile(stat().title ? `${stat().title}, moyenne` : 'Moyenne', average(list, stat().get), list.length ? `min ${Math.min(...values)}, max ${Math.max(...values)}` : ''));
}

/* ---------- Graphique ---------- */
function chartView(list) {
  const hits = list.filter(passes).length;
  const none = missing();
  return h('section', { class: 'panel' },
    h('div', { class: 'head' }, h('h2', null, `${stat().title || stat().chip}, match par match`),
      h('div', { class: 'legend' }, h('span', null, h('i', { class: 'dot ok' }), `Passé (${hits})`), h('span', null, h('i', { class: 'dot ko' }), `Raté (${list.length - hits})`))),
    h('div', { class: 'plot' }, s('svg', { class: 'yaxis', 'aria-hidden': 'true' }), h('div', { class: 'scroll' })),
    none > 0 && h('p', { class: 'note' }, `${none} match${none > 1 ? 's' : ''} sans cette stat, non compté${none > 1 ? 's' : ''}.`));
}

function drawChart(list) {
  const box = main.querySelector('.scroll');
  const axis = main.querySelector('.yaxis');
  const { stat: key, n, dir } = S.bet;
  const { get, show: showValue } = stats()[key];
  const H = showValue ? 170 : 300, top = 14, bottom = H - 32, axisW = 36;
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
      h('b', null, units(key, get(g))), h('div', { class: ok ? 'good' : 'bad' }, ok ? '✓ Passé' : '✗ Raté'),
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

/* ---------- Tableaux ---------- */
const th = (t, left) => h('th', { scope: 'col', class: left ? 'l' : null }, t);

function tableView(list) {
  const rows = [...list].reverse();
  const shown = S.showAll ? rows : rows.slice(0, 15);
  const { columns } = sport();
  return h('section', { class: 'panel' },
    h('div', { class: 'head' }, h('h2', null, 'Tous les matchs')),
    h('div', { class: 'tablebox' }, h('table', null,
      h('thead', null, h('tr', null, th('Résultat', true), !stat().show && th(stat().chip), columns.map(([t, , left]) => th(t, left)))),
      h('tbody', null, shown.map((g) => {
        const ok = passes(g);
        return h('tr', null,
          h('td', { class: 'l' }, h('span', { class: `mark ${ok ? 'ok' : 'ko'}`, role: 'img', 'aria-label': ok ? 'Passé' : 'Raté' }, ok ? '✓' : '✗')),
          !stat().show && h('td', { class: 'main' }, String(stat().get(g))),
          columns.map(([, fn, left]) => h('td', { class: left ? 'l' : null }, String(fn(g)))));
      })))),
    rows.length > shown.length && h('button', { class: 'chip more', onclick: update(() => { S.showAll = true; }) }, `Afficher les ${rows.length} matchs`));
}

function careerView() {
  const c = S.career;
  const done = c.rows.size + c.failed;
  const cols = sport().career;
  const line = (label, games) => {
    const usable = games.filter(has);
    const hits = usable.filter(passes).length;
    const rate = usable.length ? Math.round((hits / usable.length) * 100) : 0;
    return h('tr', null, h('td', { class: 'l' }, label), h('td', null, String(games.length)),
      h('td', { class: 'main' }, usable.length ? `${hits}/${usable.length}` : '–'),
      h('td', { class: 'l' }, usable.length > 0 && [h('span', { class: 'meter', 'aria-hidden': 'true', style: 'margin:0 10px 0 0' }, h('i', { style: `width:${rate}%` })), `${rate} %`]),
      cols.map(([, fn]) => h('td', null, fn(games))));
  };
  const seasons = S.seasons.filter((y) => c.rows.has(y)).map((y) => [y, c.rows.get(y).filter(keep)]).filter(([, g]) => g.length);
  return h('section', { class: 'panel' },
    h('div', { class: 'head' }, h('h2', null, `${betName()}, saison par saison`), done < c.total && h('span', { class: 'legend' }, `Chargement ${done}/${c.total}`)),
    c.failed > 0 && done === c.total && h('div', { class: 'empty' }, `${c.failed} saison(s) n'ont pas pu être chargées, le total est incomplet.`, h('button', { class: 'chip', onclick: () => { S.career = null; loadCareer(); render(); } }, 'Réessayer')),
    h('div', { class: 'tablebox' }, h('table', null,
      h('thead', null, h('tr', null, th('Saison', true), th('Matchs'), th('Réussis'), th('Taux', true), cols.map(([t]) => th(t)))),
      h('tbody', null,
        seasons.map(([y, games]) => line(h('button', { class: 'link', title: 'Voir cette saison match par match', onclick: () => { S.tab = 'games'; setPeriod(String(y)); } }, sport().seasonName(y)), games)),
        done === c.total && seasons.length > 1 && line(h('strong', null, 'Total'), seasons.flatMap(([, g]) => g))))));
}

/* ---------- Barre de recherche ---------- */
const input = $('q'), results = $('results');
let options = [], picked = 0, timer, abort;

function closeResults() { results.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
function openResults(...items) { results.replaceChildren(...items); results.hidden = false; input.setAttribute('aria-expanded', 'true'); }
function clearSearch() {
  clearTimeout(timer);
  abort?.abort();
  input.value = '';
  options = [];
  closeResults();
}
function choose(i) {
  const o = options[i];
  if (!o) return;
  clearSearch();
  input.blur();
  o.run();
}
function highlight(i) {
  picked = (i + options.length) % options.length;
  [...results.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === picked)));
  results.children[picked]?.scrollIntoView({ block: 'nearest' });
  input.setAttribute('aria-activedescendant', `opt-${picked}`);
}
function listOptions(list) {
  options = list;
  openResults(...list.map((o, i) => h('li', { id: `opt-${i}`, role: 'option', onpointerdown: (e) => e.preventDefault(), onclick: () => choose(i), onpointermove: () => picked !== i && highlight(i) },
    o.photo && h('img', { class: 'face', alt: '', src: o.photo, onerror: (e) => { e.target.style.visibility = 'hidden'; } }), h('div', null, o.title, h('small', null, o.sub)))));
  highlight(0);
}
const message = (t) => { options = []; openResults(h('li', { class: 'msg' }, t)); };

input.addEventListener('input', () => {
  clearTimeout(timer);
  abort?.abort();
  options = [];
  const { name, bet } = parseQuery(input.value);
  if (!name && bet && S.player?.name) {
    listOptions([{ title: betName(bet), sub: `Appliquer à ${S.player.name}`, run: () => { S.bet = bet; render(); } }]);
    return;
  }
  if (name.length < 2) { if (bet) message('Ajoute le nom d\'un joueur'); else closeResults(); return; }
  timer = setTimeout(async () => {
    abort = new AbortController();
    const { signal } = abort;
    try {
      const players = await sport().search(name, signal);
      if (signal.aborted) return;
      if (!players.length) message(`Aucun joueur trouvé pour « ${name} » en ${sport().label}`);
      else listOptions(players.map((p) => ({ photo: p.photo, title: p.name, sub: [p.team, bet && betName(bet)].filter(Boolean).join(' · '), run: () => openPlayer(p.id, bet) })));
    } catch {
      if (!signal.aborted) message(navigator.onLine ? 'La recherche a échoué, réessaie.' : 'Tu es hors ligne.');
    }
  }, 220);
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeResults();
  if (!options.length) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); highlight(picked + 1); }
  if (e.key === 'ArrowUp') { e.preventDefault(); highlight(picked - 1); }
  if (e.key === 'Enter') { e.preventDefault(); choose(picked); }
});
input.addEventListener('blur', closeResults);
input.addEventListener('focus', () => { if (options.length) { results.hidden = false; input.setAttribute('aria-expanded', 'true'); } });

/* ---------- Navigation ---------- */
function goHome(key = S.sport) {
  clearSearch();
  if (key !== S.sport) S.bet = { ...SPORTS[key].firstBet };
  Object.assign(S, { sport: key, token: S.token + 1, player: null, error: null, busy: false });
  store.set('sport', key);
  render();
}
$('home').addEventListener('click', (e) => { e.preventDefault(); goHome(); });
document.querySelectorAll('[data-sport]').forEach((b) => b.addEventListener('click', () => goHome(b.dataset.sport)));

function fromHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  const id = q.get('j');
  const asked = q.get('s') || (id ? 'nba' : store.get('sport', 'nba'));
  const key = Object.hasOwn(SPORTS, asked) ? asked : 'nba';
  if (key !== S.sport) { S.sport = key; S.bet = { ...sport().firstBet }; }
  if (!/^((atp|wta):[a-z0-9-]+|\d+)$/.test(id || '')) { S.token += 1; S.player = null; render(); return; }
  const chosen = Object.hasOwn(stats(), q.get('stat')) ? q.get('stat') : sport().firstBet.stat;
  const raw = Number(q.get('n') || NaN);
  const n = stats()[chosen].fixed ?? (Number.isInteger(raw) && raw >= 0 && raw <= MAX_N ? raw : stats()[chosen].def);
  openPlayer(id, { stat: chosen, n, dir: q.get('sens') === 'under' && !stats()[chosen].fixed ? 'under' : 'over' }, q.get('p'));
}
addEventListener('hashchange', fromHash);
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; hideTip(); if (main.querySelector('.scroll')) drawChart(visible()); } });
addEventListener('scroll', hideTip, { passive: true });
fromHash();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { /* le site marche aussi sans mode hors ligne */ });
