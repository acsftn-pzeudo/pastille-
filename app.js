'use strict';

/* ---------- Stats disponibles ---------- */
const tens = (g) => [g.pts, g.reb, g.ast, g.stl, g.blk].filter((v) => v >= 10).length;
// def = seuil proposé quand on choisit la stat ; fixed = seuil imposé (double-double, triple-double)
const STATS = {
  pts: { chip: 'Points', one: 'point', many: 'points', def: 10, get: (g) => g.pts },
  reb: { chip: 'Rebonds', one: 'rebond', many: 'rebonds', def: 5, get: (g) => g.reb },
  ast: { chip: 'Passes', one: 'passe', many: 'passes', def: 5, get: (g) => g.ast },
  tpm: { chip: '3 points', one: 'tir à 3 pts', many: 'tirs à 3 pts', def: 2, get: (g) => g.tpm },
  stl: { chip: 'Interceptions', one: 'interception', many: 'interceptions', def: 1, get: (g) => g.stl },
  blk: { chip: 'Contres', one: 'contre', many: 'contres', def: 1, get: (g) => g.blk },
  pra: { chip: 'Pts + Reb + Pas', one: 'pts+reb+pas', many: 'pts+reb+pas', def: 25, get: (g) => g.pts + g.reb + g.ast },
  pr: { chip: 'Pts + Reb', one: 'pts+reb', many: 'pts+reb', def: 20, get: (g) => g.pts + g.reb },
  pa: { chip: 'Pts + Pas', one: 'pts+pas', many: 'pts+pas', def: 20, get: (g) => g.pts + g.ast },
  ra: { chip: 'Reb + Pas', one: 'reb+pas', many: 'reb+pas', def: 10, get: (g) => g.reb + g.ast },
  sb: { chip: 'Int + Ctr', one: 'int+ctr', many: 'int+ctr', def: 2, get: (g) => g.stl + g.blk },
  dd: { chip: 'Double-double', one: 'catégorie à 10+', many: 'catégories à 10+', fixed: 2, get: tens },
  td: { chip: 'Triple-double', one: 'catégorie à 10+', many: 'catégories à 10+', fixed: 3, get: tens },
  fgm: { chip: 'Tirs réussis', one: 'tir réussi', many: 'tirs réussis', def: 5, get: (g) => g.fgm },
  fga: { chip: 'Tirs tentés', one: 'tir tenté', many: 'tirs tentés', def: 10, get: (g) => g.fga },
  tpa: { chip: '3 pts tentés', one: 'tir à 3 pts tenté', many: 'tirs à 3 pts tentés', def: 5, get: (g) => g.tpa },
  ftm: { chip: 'Lancers réussis', one: 'lancer réussi', many: 'lancers réussis', def: 3, get: (g) => g.ftm },
  to: { chip: 'Balles perdues', one: 'balle perdue', many: 'balles perdues', def: 3, get: (g) => g.to },
  pf: { chip: 'Fautes', one: 'faute', many: 'fautes', def: 3, get: (g) => g.pf },
  min: { chip: 'Minutes', one: 'minute', many: 'minutes', def: 30, get: (g) => g.min },
};

/* ---------- Comprendre « lebron 10 pts ou + » ---------- */
// L'ordre compte : les stats combinées et les tirs à 3 passent avant les points.
const ALIASES = [
  ['pra', 'pra|pts ?\\+ ?reb ?\\+ ?(?:pas|ast)'],
  ['pr', 'pts ?\\+ ?reb'], ['pa', 'pts ?\\+ ?(?:pas|ast)'], ['ra', 'reb ?\\+ ?(?:pas|ast)'],
  ['tpa', '(?:3|trois) ?(?:pts?|points?) tentes?'],
  ['tpm', '(?:paniers?|tirs?) (?:a )?(?:3|trois)(?: ?(?:pts?|points?))?|(?:3|trois) ?-?(?:pts?|points?|pm)|threes?'],
  ['fga', 'tirs? tentes?'], ['fgm', 'tirs? reussis?|tirs?|paniers?'], ['ftm', 'lancers?(?: francs?)?(?: reussis?)?|lf'],
  ['pts', 'points?|pts?'], ['reb', 'rebonds?|rebs?|rbds?'], ['ast', 'passes? decisives?|passes?|pas|assists?|ast|pd'],
  ['stl', 'interceptions?|inter|int|steals?|stl'], ['blk', 'contres?|ctr|blocks?|blk'],
  ['to', 'balles? perdues?|pertes?|turnovers?|to|bp'], ['pf', 'fautes?'], ['min', 'minutes?|mins?'],
].map(([key, src]) => [key, new RegExp(
  `(?:^|\\s)(plus de |moins de |au moins )?(\\d{1,3})\\s*(?:\\+|ou (?:\\+|plus))?\\s+(?:${src})(?![a-z0-9])(\\s*(?:ou\\s*)?(?:\\+|plus|moins|-)(?=\\s|$))?`)]);
const NICKNAMES = { wemby: 'wembanyama', sga: 'gilgeous-alexander', shai: 'gilgeous-alexander', kd: 'kevin durant', bron: 'lebron james', steph: 'stephen curry', greek: 'giannis' };

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").trim();

function parseQuery(raw) {
  // « 10pts » devient « 10 pts », sans toucher à « 3pts » quand il suit déjà un nombre (« 5 3pts »).
  const text = plain(raw).replace(/(^|\s)(\d{1,3})(\+?)(?=[a-z])/g, (all, pre, n, plus, at, whole) => (/\d\+?$/.test(whole.slice(0, at)) ? all : `${pre}${n}${plus} `));
  const clean = (s) => { const n = s.replace(/\s+/g, ' ').trim(); return NICKNAMES[n] || n; };
  const special = text.match(/(double|triple)[ -]?double|(?:^|\s)(dd|td)(?=\s|$)/);
  if (special) {
    const stat = special[1] === 'triple' || special[2] === 'td' ? 'td' : 'dd';
    return { name: clean(text.replace(special[0], ' ')), bet: { stat, n: STATS[stat].fixed, dir: 'over' } };
  }
  for (const [stat, re] of ALIASES) {
    const m = text.match(re);
    if (!m) continue;
    const under = m[1] === 'moins de ' || /moins|-/.test(m[3] || '');
    let n = Math.min(200, Number(m[2]));
    if (m[1] === 'plus de ') n += 1;
    if (m[1] === 'moins de ') n = Math.max(0, n - 1);
    return { name: clean(text.replace(m[0], ' ')), bet: { stat, n, dir: under ? 'under' : 'over' } };
  }
  return { name: clean(text), bet: null };
}

/* ---------- Données ESPN ---------- */
const API = 'https://site.web.api.espn.com/apis';
const ATHLETES = `${API}/common/v3/sports/basketball/nba/athletes`;

async function getJSON(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw Object.assign(new Error(`ESPN a répondu ${res.status}`), { status: res.status });
  return res.json();
}

async function searchPlayers(name, signal) {
  const q = encodeURIComponent(name);
  // La recherche générale connaît les retraités, la recherche NBA est plus complète pour les actifs.
  const [all, nba] = await Promise.allSettled([
    getJSON(`${API}/search/v2?query=${q}&limit=50&type=player`, signal),
    getJSON(`${API}/common/v3/search?query=${q}&limit=20&type=player&sport=basketball&league=nba`, signal),
  ]);
  if (all.status === 'rejected' && nba.status === 'rejected') throw all.reason;
  const found = new Map();
  for (const group of all.value?.results || []) {
    for (const c of group.contents || []) {
      const id = /~l:46~a:(\d+)/.exec(c.uid || '')?.[1];
      if (id) found.set(id, { id, name: c.displayName, team: c.subtitle || '' });
    }
  }
  for (const c of nba.value?.items || []) {
    if (!found.has(c.id)) found.set(c.id, { id: c.id, name: c.displayName, team: c.teamRelationships?.[0]?.displayName || '' });
  }
  return [...found.values()].slice(0, 10);
}

const cache = new Map();
function loadSeason(id, season) {
  const key = `${id}/${season || 'latest'}`;
  if (!cache.has(key)) {
    const p = getJSON(`${ATHLETES}/${id}/gamelog${season ? `?season=${season}` : ''}`).then(parseLog);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return cache.get(key);
}

// Sans saison précisée, ESPN répond 500 pour beaucoup d'anciens (Jordan, Shaq, Iverson).
// N'importe quelle saison jouée donne la liste complète : on en sonde quelques-unes.
async function loadLatest(id) {
  try {
    return await loadSeason(id);
  } catch (e) {
    if (!e.status) throw e;
    const years = Array.from({ length: 11 }, (_, i) => 2014 - 2 * i);
    const tries = await Promise.allSettled(years.map((y) => loadSeason(id, y)));
    const logs = tries.filter((x) => x.status === 'fulfilled').map((x) => x.value);
    if (!logs.length) throw e;
    const known = logs.find((l) => l.seasons.length);
    return known ? loadSeason(id, known.seasons[0]) : logs[0];
  }
}

function parseLog(data) {
  const filter = data.filters?.find((f) => f.name === 'season');
  const seasons = (filter?.options || []).map((o) => Number(o.value)).sort((a, b) => b - a);
  const season = Number(filter?.value) || null;
  const games = [];
  const col = Object.fromEntries((data.names || []).map((n, i) => [n, i]));
  for (const type of data.seasonTypes || []) {
    if (/preseason/i.test(type.displayName)) continue;
    const playoff = /postseason|play.?in/i.test(type.displayName);
    for (const cat of type.categories || []) {
      for (const row of cat.events || []) {
        const ev = data.events?.[row.eventId];
        if (!ev || /all-star/i.test(ev.eventNote || '')) continue;
        const num = (n) => Number.parseInt(row.stats[col[n]], 10) || 0;
        const pair = (n) => (row.stats[col[n]] || '0-0').split('-').map((v) => Number(v) || 0);
        if (row.stats.every((v) => !/[1-9]/.test(v))) continue; // pas entré en jeu
        const [fgm, fga] = pair('fieldGoalsMade-fieldGoalsAttempted');
        const [tpm, tpa] = pair('threePointFieldGoalsMade-threePointFieldGoalsAttempted');
        const [ftm, fta] = pair('freeThrowsMade-freeThrowsAttempted');
        const home = ev.atVs !== '@';
        games.push({
          id: row.eventId, date: new Date(ev.gameDate), season, playoff, home,
          opp: ev.opponent?.abbreviation || '?', oppName: ev.opponent?.displayName || ev.opponent?.abbreviation || '?',
          win: ev.gameResult === 'W',
          score: home ? `${ev.homeTeamScore}-${ev.awayTeamScore}` : `${ev.awayTeamScore}-${ev.homeTeamScore}`,
          min: num('minutes'), fgm, fga, tpm, tpa, ftm, fta, reb: num('totalRebounds'), ast: num('assists'),
          stl: num('steals'), blk: num('blocks'), pf: num('fouls'), to: num('turnovers'), pts: num('points'),
        });
      }
    }
  }
  games.sort((a, b) => a.date - b.date);
  return { season, seasons, games };
}

/* ---------- État ---------- */
const now = new Date();
const CURRENT = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
const freshFilters = () => ({ comp: 'all', venue: 'all', opp: 'all' });
const S = {
  player: null, seasons: [], recent: [], games: [], period: null, busy: false,
  bet: { stat: 'pts', n: 10, dir: 'over' }, filters: freshFilters(),
  tab: 'games', showAll: false, career: null, error: null, token: 0,
};

const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};

const passes = (g) => {
  const v = STATS[S.bet.stat].get(g);
  return S.bet.dir === 'over' ? v >= S.bet.n : v <= S.bet.n;
};
const keep = (g) => (S.filters.comp === 'all' || (S.filters.comp === 'po') === g.playoff)
  && (S.filters.venue === 'all' || (S.filters.venue === 'home') === g.home)
  && (S.filters.opp === 'all' || S.filters.opp === g.opp);
const visible = () => {
  const m = /^last(\d+)$/.exec(S.period);
  return m ? S.recent.filter(keep).slice(-Number(m[1])) : S.games.filter(keep);
};
const seasonName = (y) => `${y - 1}-${String(y).slice(-2)}`;
const day = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => d.toLocaleDateString('fr-FR', { timeZone: 'America/New_York', ...opts });
const dec = (v) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mean = (list, get) => (list.length ? list.reduce((sum, g) => sum + get(g), 0) / list.length : 0);
const units = (stat, n) => `${n} ${n > 1 ? STATS[stat].many : STATS[stat].one}`;
const betName = (b = S.bet) => (STATS[b.stat].fixed ? STATS[b.stat].chip : `${units(b.stat, b.n)} ou ${b.dir === 'over' ? '+' : 'moins'}`);
const periodName = () => (S.period?.startsWith('last') ? `${S.period.slice(4)} derniers matchs` : S.period ? `saison ${seasonName(Number(S.period))}` : '');

function writeHash() {
  const { stat, n, dir } = S.bet;
  try {
    history.replaceState(null, '', S.player ? `#${new URLSearchParams({ j: S.player.id, stat, n, sens: dir, p: S.period || '' })}` : location.pathname);
  } catch { /* aperçu intégré : l'adresse n'est pas modifiable */ }
}

/* ---------- Chargement d'un joueur ---------- */
async function openPlayer(id, bet, period) {
  const token = ++S.token;
  if (bet) S.bet = bet;
  Object.assign(S, { player: { id }, seasons: [], recent: [], games: [], period: period || null, filters: freshFilters(), tab: 'games', showAll: false, career: null, error: null, busy: true });
  render();
  scrollTo(0, 0);
  try {
    const [info, latest] = await Promise.all([getJSON(`${ATHLETES}/${id}`), loadLatest(id)]);
    if (token !== S.token) return;
    const a = info.athlete;
    S.player = {
      id, name: a.displayName, team: a.team?.displayName || '', active: a.active !== false,
      color: /^[0-9a-f]{6}$/i.test(a.team?.color || '') ? a.team.color : '2a313c',
      jersey: a.displayJersey || '', pos: a.position?.abbreviation || '',
    };
    document.title = `${a.displayName} | Pastille`;
    const seen = store.get('recents', []).filter((p) => p.id !== id);
    store.set('recents', [{ id, name: a.displayName }, ...seen].slice(0, 8));

    S.seasons = latest.seasons;
    const before = latest.seasons.find((y) => y < latest.season);
    const previous = before ? await loadSeason(id, before) : null;
    if (token !== S.token) return;
    S.recent = [...(previous?.games || []), ...latest.games];
    const wanted = /^last(10|20)$/.test(period || '') || S.seasons.includes(Number(period)) ? period : null;
    // Par défaut : la saison dernière, sinon la plus récente disponible.
    await setPeriod(wanted || String(S.seasons.includes(CURRENT - 1) ? CURRENT - 1 : S.seasons[0] || ''), token);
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
      const log = await loadSeason(S.player.id, Number(period));
      if (token !== S.token) return;
      S.games = log.games;
    } catch (e) {
      if (token !== S.token) return;
      S.games = [];
      S.error = e;
    }
  }
  S.busy = false;
  render();
}

async function loadCareer() {
  if (S.career) return;
  const { id } = S.player;
  const career = { rows: new Map(), failed: 0, total: S.seasons.length };
  S.career = career;
  const queue = [...S.seasons];
  const worker = async () => {
    while (queue.length && S.career === career) {
      const y = queue.shift();
      try { career.rows.set(y, (await loadSeason(id, y)).games); } catch { career.failed += 1; }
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
const headshot = (id, cls) => h('img', { class: cls, alt: '', src: `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`, onerror: (e) => { if (cls) e.target.style.visibility = 'hidden'; else e.target.remove(); } });

function render() {
  hideTip();
  writeHash();
  if (!S.player) { document.title = 'Pastille, stats NBA'; main.replaceChildren(homeView()); return; }
  if (!S.player.name) {
    main.replaceChildren(S.error ? errorView() : h('p', { class: 'empty' }, 'Chargement du joueur…'));
    return;
  }
  // On garde le focus et le défilement des rangées de réglages d'un rendu à l'autre.
  const focus = main.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const scrolls = [...main.querySelectorAll('.scrollx')].map((el) => el.scrollLeft);
  const list = visible();
  const nodes = [bandView(list)];
  if (!S.seasons.length && !S.busy) {
    nodes.push(h('section', { class: 'panel' }, S.error ? errorView()
      : `Pas de matchs détaillés pour ${S.player.name}. ESPN fournit le match par match à partir de la saison 1993-94.`));
  } else {
    nodes.push(controlsView());
    const body = [recapView(list), h('div', { class: 'chips', role: 'tablist' }, tabButton('games', 'Match par match'), tabButton('career', 'Toute la carrière'))];
    if (S.tab === 'career') body.push(careerView());
    else if (S.error) body.push(h('section', { class: 'panel' }, errorView()));
    else if (!list.length) body.push(h('section', { class: 'panel empty' }, S.busy ? 'Chargement des matchs…' : 'Aucun match avec ces réglages.', !S.busy && filtersOn() && h('button', { class: 'chip', onclick: resetFilters }, 'Enlever les filtres')));
    else body.push(chartView(list), tableView(list));
    if (S.busy) body.forEach((n) => n.classList.add('busy'));
    nodes.push(...body);
  }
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
  const recents = store.get('recents', []);
  return h('div', { class: 'hello' },
    h('div', null,
      h('h1', null, 'Est-ce que ça passe, match après match ?'),
      h('p', null, 'Cherche un joueur NBA et une stat. Chaque match devient une pastille : verte si le seuil est atteint, rouge sinon.')),
    h('div', null, h('h2', null, 'Essaie par exemple'),
      h('div', { class: 'row' }, ['LeBron James 20 pts', 'Wembanyama 3 contres', 'Stephen Curry 5 tirs à 3', 'Jokic triple-double'].map((t) => h('button', { class: 'chip', onclick: () => runExample(t) }, t)))),
    recents.length > 0 && h('div', null, h('h2', null, 'Derniers joueurs vus'),
      h('div', { class: 'row' }, recents.map((p) => h('button', { class: 'chip', onclick: () => openPlayer(p.id) }, p.name)))));
}

async function runExample(text) {
  const token = ++S.token;
  const { name, bet } = parseQuery(text);
  main.replaceChildren(h('p', { class: 'empty' }, 'Recherche…'));
  try {
    const [first] = await searchPlayers(name);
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

function bandView(list) {
  const p = S.player;
  const [r, g, b] = [0, 2, 4].map((i) => (Number.parseInt(p.color.slice(i, i + 2), 16) / 255) ** 2.2);
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
  const avg = [['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes'], ['min', 'Minutes']];
  return h('section', { class: 'band', style: `--team:#${p.color};--on-team:${light ? '#11151c' : '#fff'}` },
    headshot(p.id),
    h('div', { class: 'who' }, h('h1', null, p.name), h('div', null, [p.team, p.jersey, p.pos, !p.active && 'plus en activité'].filter(Boolean).join(' · '))),
    list.length > 0 && h('dl', { 'aria-label': 'Moyennes sur la période' }, avg.map(([k, t]) => h('div', null, h('dt', null, t), h('dd', null, dec(mean(list, STATS[k].get)))))));
}

const update = (fn) => () => { fn(); render(); };
const filtersOn = () => Object.values(S.filters).some((v) => v !== 'all');
const resetFilters = update(() => { S.filters = freshFilters(); });
const chip = (key, label, on, onclick) => h('button', { class: 'chip', type: 'button', 'data-k': key, 'aria-pressed': String(on), onclick }, label);
const tabButton = (key, label) => h('button', { class: 'chip', type: 'button', role: 'tab', 'data-k': `tab-${key}`, 'aria-selected': String(S.tab === key), onclick: () => { S.tab = key; if (key === 'career') loadCareer(); render(); } }, label);
const setN = (v) => { S.bet = { ...S.bet, n: Math.min(200, Math.max(0, Math.round(Number(v)) || 0)) }; render(); };

const MAIN_STATS = ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'pra', 'dd'];
function setStat(k) {
  if (k !== S.bet.stat) S.bet = { stat: k, n: STATS[k].fixed ?? STATS[k].def, dir: STATS[k].fixed ? 'over' : S.bet.dir };
  render();
}

function controlsView() {
  const { stat, n, dir } = S.bet;
  const fixed = STATS[stat].fixed;
  const quick = S.seasons.filter((y) => y >= CURRENT - 1).sort((a, b) => a - b);
  if (!quick.length) quick.push(...S.seasons.slice(0, 1));
  const others = S.seasons.filter((y) => !quick.includes(y));
  const select = (key, label, value, options, onchange) => h('select', { 'data-k': key, 'aria-label': label, class: value && value !== 'all' ? 'on' : null, onchange: (e) => onchange(e.target.value) },
    options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
  const setFilter = (k) => (v) => { S.filters = { ...S.filters, [k]: v }; S.showAll = false; render(); };
  const teams = new Map([...S.recent, ...S.games].map((g) => [g.opp, g.oppName]));
  if (S.filters.opp !== 'all' && !teams.has(S.filters.opp)) teams.set(S.filters.opp, S.filters.opp);

  return h('section', { class: 'panel', 'aria-label': 'Réglages' },
    h('div', { class: 'chips scrollx', role: 'group', 'aria-label': 'Stat' },
      MAIN_STATS.map((k) => chip(`stat-${k}`, STATS[k].chip, k === stat, () => setStat(k))),
      select('stat-more', 'Autre stat', MAIN_STATS.includes(stat) ? '' : stat, [['', 'Autre stat'], ...Object.keys(STATS).filter((k) => !MAIN_STATS.includes(k)).map((k) => [k, STATS[k].chip])], (k) => k && setStat(k))),
    h('div', { class: 'set' },
      !fixed && h('div', { class: 'stepper' },
        h('button', { type: 'button', 'data-k': 'minus', 'aria-label': 'Baisser le seuil', onclick: () => setN(n - 1) }, '−'),
        h('input', { type: 'number', min: 0, max: 200, inputmode: 'numeric', 'data-k': 'n', 'aria-label': 'Seuil', value: n, onfocus: (e) => e.target.select(), onchange: (e) => setN(e.target.value) }),
        h('button', { type: 'button', 'data-k': 'plus', 'aria-label': 'Monter le seuil', onclick: () => setN(n + 1) }, '+')),
      !fixed && h('div', { class: 'chips', role: 'group', 'aria-label': 'Sens' },
        chip('over', 'ou plus', dir === 'over', update(() => { S.bet = { ...S.bet, dir: 'over' }; })),
        chip('under', 'ou moins', dir === 'under', update(() => { S.bet = { ...S.bet, dir: 'under' }; }))),
      h('div', { class: 'chips scrollx', role: 'group', 'aria-label': 'Période' },
        quick.map((y) => chip(`p-${y}`, y === CURRENT ? `${seasonName(y)} (en cours)` : seasonName(y), S.period === String(y), () => setPeriod(String(y)))),
        [10, 20].map((k) => chip(`p-last${k}`, `${k} derniers`, S.period === `last${k}`, () => setPeriod(`last${k}`))),
        others.length > 0 && select('season', 'Autre saison', others.includes(Number(S.period)) ? S.period : '', [['', 'Autre saison'], ...others.map((y) => [String(y), seasonName(y)])], (v) => v && setPeriod(v)))),
    h('div', { class: 'set filters scrollx' },
      select('comp', 'Compétition', S.filters.comp, [['all', 'Saison + playoffs'], ['reg', 'Saison régulière'], ['po', 'Playoffs et play-in']], setFilter('comp')),
      select('venue', 'Lieu', S.filters.venue, [['all', 'Domicile + extérieur'], ['home', 'Domicile'], ['away', 'Extérieur']], setFilter('venue')),
      select('opp', 'Adversaire', S.filters.opp, [['all', 'Tous les adversaires'], ...[...teams].sort((a, b) => a[1].localeCompare(b[1]))], setFilter('opp')),
      filtersOn() && h('button', { class: 'link', type: 'button', onclick: resetFilters }, 'Enlever les filtres')));
}

function recapView(list) {
  const hits = list.filter(passes).length;
  // Série en cours : toujours depuis le tout dernier match joué, quelle que soit la période affichée.
  const recent = S.recent.filter(keep);
  const last = recent.at(-1);
  const good = last ? passes(last) : false;
  let run = 0;
  while (run < recent.length && passes(recent[recent.length - 1 - run]) === good) run += 1;
  let best = 0, cur = 0;
  for (const g of list) { cur = passes(g) ? cur + 1 : 0; best = Math.max(best, cur); }
  const values = list.map(STATS[S.bet.stat].get);
  const word = `${good ? 'réussi' : 'raté'}${run > 1 ? 's' : ''}`;
  const more = run === recent.length && S.seasons.length > 2 ? '+' : ''; // la série remonte peut-être avant les deux saisons chargées
  const tile = (k, v, sub, cls) => h('div', null, h('div', { class: 'k' }, k), h('div', { class: `v ${cls || ''}` }, v), h('div', { class: 's' }, sub));
  return h('section', { class: 'panel recap', 'aria-live': 'polite' },
    h('div', { class: 'big' }, h('div', { class: 'k' }, `${betName()}, ${periodName()}`),
      h('div', { class: 'v' }, `${hits}/${list.length}`, list.length > 0 && h('small', null, `${Math.round((hits / list.length) * 100)} %`))),
    tile(S.player.active ? 'Série en cours' : 'Dernière série', last ? `${run}${more} ${word}` : '–', last ? `jusqu'au ${day(last.date)}` : 'aucun match récent', last && (good ? 'good' : 'bad')),
    tile('Meilleure série', String(best), 'd\'affilée sur la période'),
    tile(STATS[S.bet.stat].fixed ? 'Catégories à 10+, moyenne' : 'Moyenne', list.length ? dec(mean(list, STATS[S.bet.stat].get)) : '–', list.length ? `min ${Math.min(...values)}, max ${Math.max(...values)}` : ''));
}

/* ---------- Graphique ---------- */
function chartView(list) {
  const hits = list.filter(passes).length;
  return h('section', { class: 'panel' },
    h('div', { class: 'head' }, h('h2', null, `${STATS[S.bet.stat].fixed ? 'Catégories à 10 ou +' : STATS[S.bet.stat].chip}, match par match`),
      h('div', { class: 'legend' }, h('span', null, h('i', { class: 'dot ok' }), `Passé (${hits})`), h('span', null, h('i', { class: 'dot ko' }), `Raté (${list.length - hits})`))),
    h('div', { class: 'plot' }, s('svg', { class: 'yaxis', 'aria-hidden': 'true' }), h('div', { class: 'scroll' })));
}

function drawChart(list) {
  const box = main.querySelector('.scroll');
  const axis = main.querySelector('.yaxis');
  const { stat, n, dir } = S.bet;
  const get = STATS[stat].get;
  const H = 300, top = 14, bottom = 268, axisW = 36;
  const avail = box.parentElement.clientWidth - axisW;
  const step = Math.min(90, Math.max(avail > 700 ? 10 : 14, avail / list.length)); // au doigt, il faut des pastilles plus espacées
  const radius = Math.min(6.5, step * 0.46);
  const W = Math.max(avail, step * list.length);
  // La ligne passe entre deux valeurs : une pastille n'est jamais dessus.
  const limit = dir === 'over' ? n - 0.5 : n + 0.5;
  const peak = Math.max(...list.map(get), n + 1, 3);
  const tick = [1, 2, 5, 10, 20, 50].find((t) => peak / t <= 5) || 100;
  const max = Math.ceil(peak / tick) * tick;
  const y = (v) => bottom - ((v + 0.5) / (max + 1)) * (bottom - top);
  const x = (i) => step * (i + 0.5);

  const svg = s('svg', { width: W, height: H, tabindex: 0, role: 'img', 'aria-label': `${betName()} : ${list.filter(passes).length} matchs réussis sur ${list.length}. Flèches gauche et droite pour parcourir, détail dans le tableau.` });
  const band = s('rect', { class: 'hover', y: top, width: step, height: bottom - top, rx: 4, visibility: 'hidden' });
  svg.append(band);
  axis.setAttribute('width', axisW);
  axis.setAttribute('height', H);
  axis.replaceChildren();
  for (let v = 0; v <= max; v += tick) {
    svg.append(s('line', { class: 'grid', x1: 0, x2: W, y1: y(v), y2: y(v) }));
    if (Math.abs(y(v) - y(limit)) > 14) axis.append(s('text', { x: axisW - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(v)));
  }
  axis.append(s('text', { class: 'th', x: axisW - 6, y: y(limit) + 4, 'text-anchor': 'end' }, `${n}${dir === 'over' ? '+' : '−'}`));

  let month = '', labelX = -99;
  list.forEach((g, i) => {
    const m = day(g.date, { month: 'short' });
    if (step >= 34) svg.append(s('text', { x: x(i), y: H - 12, 'text-anchor': 'middle' }, g.opp));
    else if (m !== month) {
      if (x(i) - labelX > 38) { svg.append(s('text', { x: x(i) - 5, y: H - 12 }, m)); labelX = x(i); }
      month = m;
    }
    svg.append(s('line', { class: `stem ${passes(g) ? 'ok' : 'ko'}-s`, x1: x(i), x2: x(i), y1: y(limit), y2: y(get(g)) }));
  });
  svg.append(s('line', { class: 'limit', x1: 0, x2: W, y1: y(limit), y2: y(limit) }));
  list.forEach((g, i) => svg.append(s('circle', { class: `pt ${passes(g) ? 'ok' : 'ko'}-f`, cx: x(i), cy: y(get(g)), r: radius })));

  let active = -1;
  const show = (i) => {
    active = Math.max(0, Math.min(list.length - 1, i));
    const g = list[active], ok = passes(g);
    band.setAttribute('x', x(active) - step / 2);
    band.setAttribute('visibility', 'visible');
    const r = svg.getBoundingClientRect();
    showTip(r.left + x(active), r.top + y(get(g)),
      h('b', null, units(stat, get(g))), h('div', { class: ok ? 'good' : 'bad' }, ok ? '✓ Passé' : '✗ Raté'),
      h('div', null, `${g.home ? 'contre' : 'chez'} ${g.oppName}`), h('div', null, `${day(g.date)}, ${g.win ? 'victoire' : 'défaite'} ${g.score}`), h('div', null, `${g.min} min${g.playoff ? ', playoffs' : ''}`));
  };
  const clear = () => { active = -1; band.setAttribute('visibility', 'hidden'); hideTip(); };
  const at = (e) => show(Math.floor((e.clientX - svg.getBoundingClientRect().left) / step));
  svg.addEventListener('pointermove', at);
  svg.addEventListener('pointerdown', at);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
  svg.addEventListener('blur', clear);
  svg.addEventListener('keydown', (e) => {
    const next = { ArrowLeft: active < 0 ? list.length - 1 : active - 1, ArrowRight: active + 1, Home: 0, End: list.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const px = x(Math.max(0, Math.min(list.length - 1, next)));
    if (px < box.scrollLeft + step || px > box.scrollLeft + box.clientWidth - step) box.scrollLeft = px - box.clientWidth / 2;
    show(next);
  });
  box.addEventListener('scroll', () => { if (active >= 0 && document.activeElement !== svg) clear(); });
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
  const get = STATS[S.bet.stat].get;
  const rows = [...list].reverse();
  const shown = S.showAll ? rows : rows.slice(0, 15);
  return h('section', { class: 'panel' },
    h('div', { class: 'head' }, h('h2', null, 'Tous les matchs')),
    h('div', { class: 'tablebox' }, h('table', null,
      h('thead', null, h('tr', null, th('Résultat', true), th(STATS[S.bet.stat].chip), th('Date', true), th('Adversaire', true), th('Score', true), ...['Min', 'Pts', 'Reb', 'Pas', '3 pts', 'Int', 'Ctr', 'BP', 'Tirs', 'LF'].map((t) => th(t)))),
      h('tbody', null, shown.map((g) => {
        const ok = passes(g);
        return h('tr', null,
          h('td', { class: 'l' }, h('span', { class: `mark ${ok ? 'ok' : 'ko'}`, role: 'img', 'aria-label': ok ? 'Passé' : 'Raté' }, ok ? '✓' : '✗')),
          h('td', { class: 'main' }, String(get(g))),
          h('td', { class: 'l' }, day(g.date)), h('td', { class: 'l', title: g.oppName }, `${g.home ? 'vs' : '@'} ${g.opp}`), h('td', { class: 'l' }, `${g.win ? 'V' : 'D'} ${g.score}`),
          ...[g.min, g.pts, g.reb, g.ast, `${g.tpm}/${g.tpa}`, g.stl, g.blk, g.to, `${g.fgm}/${g.fga}`, `${g.ftm}/${g.fta}`].map((v) => h('td', null, String(v))));
      })))),
    rows.length > shown.length && h('button', { class: 'chip more', onclick: update(() => { S.showAll = true; }) }, `Afficher les ${rows.length} matchs`));
}

function careerView() {
  const c = S.career;
  const done = c.rows.size + c.failed;
  const cols = [['pts', 'Pts'], ['reb', 'Reb'], ['ast', 'Pas'], ['tpm', '3 pts'], ['stl', 'Int'], ['blk', 'Ctr'], ['min', 'Min']];
  const line = (label, games) => {
    const hits = games.filter(passes).length;
    const pct = Math.round((hits / games.length) * 100);
    return h('tr', null, h('td', { class: 'l' }, label), h('td', null, String(games.length)),
      h('td', { class: 'main' }, `${hits}/${games.length}`),
      h('td', { class: 'l' }, h('span', { class: 'meter', 'aria-hidden': 'true', style: 'margin:0 10px 0 0' }, h('i', { style: `width:${pct}%` })), `${pct} %`),
      cols.map(([k]) => h('td', null, dec(mean(games, STATS[k].get)))));
  };
  const seasons = S.seasons.filter((y) => c.rows.has(y)).map((y) => [y, c.rows.get(y).filter(keep)]).filter(([, g]) => g.length);
  return h('section', { class: 'panel' },
    h('div', { class: 'head' }, h('h2', null, `${betName()}, saison par saison`), done < c.total && h('span', { class: 'legend' }, `Chargement ${done}/${c.total}`)),
    c.failed > 0 && done === c.total && h('div', { class: 'empty' }, `${c.failed} saison(s) n'ont pas pu être chargées, le total est incomplet.`, h('button', { class: 'chip', onclick: () => { S.career = null; loadCareer(); render(); } }, 'Réessayer')),
    h('div', { class: 'tablebox' }, h('table', null,
      h('thead', null, h('tr', null, th('Saison', true), th('Matchs'), th('Réussis'), th('Taux', true), ...cols.map(([, t]) => th(t)))),
      h('tbody', null,
        seasons.map(([y, games]) => line(h('button', { class: 'link', title: 'Voir cette saison match par match', onclick: () => { S.tab = 'games'; setPeriod(String(y)); } }, seasonName(y)), games)),
        done === c.total && seasons.length > 1 && line(h('strong', null, 'Total'), seasons.flatMap(([, g]) => g))))));
}

/* ---------- Barre de recherche ---------- */
const input = $('q'), results = $('results');
let options = [], picked = 0, timer, abort;

function closeResults() { results.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
function openResults(...items) { results.replaceChildren(...items); results.hidden = false; input.setAttribute('aria-expanded', 'true'); }
function choose(i) {
  const o = options[i];
  if (!o) return;
  clearTimeout(timer);
  abort?.abort();
  input.value = '';
  options = [];
  closeResults();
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
    o.id && headshot(o.id, 'face'), h('div', null, o.title, h('small', null, o.sub)))));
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
      const players = await searchPlayers(name, signal);
      if (signal.aborted) return;
      if (!players.length) message(`Aucun joueur NBA trouvé pour « ${name} »`);
      else listOptions(players.map((p) => ({ id: p.id, title: p.name, sub: [p.team, bet && betName(bet)].filter(Boolean).join(' · '), run: () => openPlayer(p.id, bet) })));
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

$('home').addEventListener('click', (e) => { e.preventDefault(); S.token += 1; S.player = null; S.error = null; render(); });

/* ---------- Démarrage ---------- */
function fromHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  const id = q.get('j');
  if (!/^\d+$/.test(id || '')) { S.token += 1; S.player = null; render(); return; }
  const stat = Object.hasOwn(STATS, q.get('stat')) ? q.get('stat') : 'pts';
  const raw = Number(q.get('n') || NaN);
  const n = STATS[stat].fixed ?? (Number.isInteger(raw) && raw >= 0 && raw <= 200 ? raw : STATS[stat].def);
  openPlayer(id, { stat, n, dir: q.get('sens') === 'under' && !STATS[stat].fixed ? 'under' : 'over' }, q.get('p'));
}
addEventListener('hashchange', fromHash);
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; hideTip(); if (main.querySelector('.scroll')) drawChart(visible()); } });
addEventListener('scroll', hideTip, { passive: true });
fromHash();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');
