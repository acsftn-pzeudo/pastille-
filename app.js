'use strict';
/* Partie commune : recherche, réglages, récap, graphique, tableaux.
   Tout ce qui dépend du sport est dans l'objet SPORTS : ligue.js (nba.js, nhl.js, foot.js) et tennis.js. */

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").trim();
const dec = (v) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Moyenne affichable ; les matchs sans la stat (null) sont ignorés.
const percent = (v) => `${Math.min(99, Math.max(1, Math.round(v * 100)))} %`;
const cote = (c) => (1 / c).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // cote juste d'une chance
function average(list, get) {
  const values = list.map(get).filter((v) => v != null);
  return values.length ? dec(values.reduce((a, b) => a + b, 0) / values.length) : '–';
}

async function getJSON(url, signal) {
  let res;
  // ESPN garde parfois une copie que les navigateurs refusent : la même adresse, à peine différente, en donne une bonne.
  const again = (e) => { if (e.name === 'AbortError' || !navigator.onLine || !url.includes('espn.com')) throw e; return fetch(`${url}${url.includes('?') ? '&' : '?'}cc=1`, { signal }); };
  try { res = await fetch(url, { signal }).catch(again); } catch (e) { if (e.name !== 'AbortError') network(false); throw e; }
  network(true);
  if (!res.ok) throw Object.assign(new Error(`le serveur a répondu ${res.status}`), { status: res.status });
  return res.json();
}

// Les analyses demandent beaucoup de petites fiches : douze à la fois, tous sports confondus. Ce que tu ouvres toi-même n'attend pas.
const lanes = { free: 12, wait: [] };
async function pooled(url) {
  if (lanes.free) lanes.free -= 1; else await new Promise((go) => { lanes.wait.push(go); });
  try { return await getJSON(url); } finally { const next = lanes.wait.shift(); if (next) next(); else lanes.free += 1; }
}

// Réseau perdu : on le dit, et on garde les dernières infos connues. Au retour, ce qui avait échoué est relancé.
const net = { lost: false, miss: 0, since: 0 };
function network(ok) {
  net.miss = ok ? 0 : net.miss + 1;
  const lost = !ok && (!navigator.onLine || net.miss > 2);
  if (lost === net.lost) return;
  net.lost = lost;
  $('net').hidden = !lost;
  if (lost) { net.since = Date.now(); return; }
  stock.forEach((box) => { if (box.error || box.at > net.since - 3e4) box.at = 0; });
  redraw();
}
addEventListener('offline', () => network(false));
addEventListener('online', () => network(true));

/* ---------- Comprendre « lebron 10 pts ou + » ---------- */
for (const sport of Object.values(SPORTS)) {
  const more = '(plus de |moins de |au moins )?(\\d{1,3})', end = '(\\s*(?:ou\\s*)?(?:\\+|plus|moins|-)(?=\\s|$))?';
  sport.patterns = sport.aliases.map(([key, src]) => [key, new RegExp(`(?:^|\\s)${more}\\s*(?:\\+|ou (?:\\+|plus))?\\s+(?:${src})(?![a-z0-9])${end}`)]);
  // Dans l'autre sens (« aces 10 »), puis la stat seule (« mcdavid buts ») : le seuil se règle alors sur le joueur.
  sport.loose = sport.aliases.map(([key, src]) => [key, new RegExp(`(?:^|\\s)(?:${src})\\s+${more}${end}(?=\\s|$)`), new RegExp(`(?:^|\\s)(${src})(?=\\s|$)`)]);
}

function parseQuery(raw, key) {
  const sport = SPORTS[key];
  const clean = (s) => { const n = s.replace(/\s+/g, ' ').trim(); return sport.nicknames[n] || n; };
  const base = plain(raw);
  for (const [re, stat, n = sport.stats[stat].fixed] of sport.special) {
    if (re.test(base)) return { name: clean(base.replace(re, ' ')), bet: { stat, n, dir: 'over' } };
  }
  // « 10pts » devient « 10 pts », sans toucher à « 3pts » quand il suit déjà un nombre (« 5 3pts »).
  const text = base.replace(/(^|\s)(\d{1,3})(\+?)(?=[a-z%])(?!(?:ers?|res?|eres?)(?![a-z]))/g, (all, pre, n, plus, at, whole) => (/\d\+?$/.test(whole.slice(0, at)) ? all : `${pre}${n}${plus} `));
  const read = (stat, m) => {
    const under = m[1] === 'moins de ' || /moins|-/.test(m[3] || '');
    let n = Math.min(MAX_N, Number(m[2]));
    if (m[1] === 'plus de ') n += 1;
    if (m[1] === 'moins de ') n = Math.max(0, n - 1);
    const bet = { stat, n, dir: under ? 'under' : 'over' };
    return { name: clean(text.replace(m[0], ' ')), bet: sport.mend?.(bet) || bet };
  };
  for (const [stat, re] of sport.patterns) { const m = text.match(re); if (m) return read(stat, m); }
  for (const [stat, re] of sport.loose) { const m = text.match(re); if (m) return read(stat, m); }
  for (const [stat, , re] of sport.loose) {
    const m = text.match(re), name = m && clean(text.replace(m[0], ' '));
    if (name?.length > 1 && m[1].length > 2 && !/^(mins?|pas|inter|int)$/.test(m[1])) return { name, bet: { stat, n: sport.stats[stat].def, dir: 'over', auto: true } };
  }
  return { name: clean(text), bet: null };
}

/* ---------- État ---------- */
const MAX_N = 400;
const TABS = { accueil: 'Accueil', suivis: 'Suivis', nba: 'Basket', nhl: 'Hockey', foot: 'Foot', tennis: 'Tennis', paris: 'Paris' };
const S = {
  root: 'accueil', sport: 'nba', player: null, data: null, seasons: [], recent: [], games: [], period: null, busy: false,
  bet: { ...SPORTS.nba.firstBet }, filters: {}, tab: 'games', showAll: false, career: null, error: null, token: 0, split: null, mates: null,
  editing: false, push: false, rootY: 0, again: null,
};
// Au hockey, un gardien n'a pas les stats d'un joueur de champ : kinds donne la version du sport qui lui convient.
const sport = () => SPORTS[S.sport].kinds?.[S.player?.kind] || SPORTS[S.sport];
const stats = () => sport().stats;
const stat = () => stats()[S.bet.stat];

const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }, // faux : stockage plein ou indisponible
};
// Les grosses données (matchs des joueurs, classements) restent sur l'appareil : l'appli se rouvre sans tout retélécharger.
// Tout est effacé d'un coup deux fois par mois, pour ne jamais grossir sans fin.
const disk = {
  open() {
    this.box ||= (async () => {
      if (navigator.onLine && Date.now() - store.get('disque', 0) > 1296e6) { await caches.delete('cotecote-donnees'); store.set('disque', Date.now()); }
      return caches.open('cotecote-donnees');
    })();
    return this.box;
  },
  async get(key) { try { const hit = await (await this.open()).match(`/${key}`); return hit ? await hit.json() : null; } catch { return null; } }, // { at, v }
  async set(key, v) { try { await (await this.open()).put(`/${key}`, new Response(JSON.stringify({ at: Date.now(), v }))); } catch { /* plein ou interdit : on s'en passe */ } },
  // La copie si elle a moins de ttl, sinon le réseau ; sans réseau, la copie même vieille.
  async use(key, ttl, load) {
    const old = await this.get(key);
    if (old && Date.now() - old.at < ttl) return old.v;
    try { const v = await load(); this.set(key, v); return v; } catch (e) { if (old && !e.status) return old.v; throw e; }
  },
  // Le réseau d'abord ; s'il est coupé, la dernière copie connue.
  async last(key, load) {
    try { const v = await load(); this.set(key, v); return v; } catch (e) { const old = !e.status && await this.get(key); if (old) return old.v; throw e; }
  },
};
const recentsKey = (key) => (key === 'nba' ? 'recents' : `recents-${key}`);
const recentsOf = (key) => store.get(recentsKey(key), []).map((p) => ({ ...p, s: key }));
const photoOf = (p) => (typeof p.photo === 'string' ? p.photo : (p.s && SPORTS[p.s]?.face?.(p.id)) || null);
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
const keep = (g, skip) => sport().filters.every((f) => f.key === skip || !active(f.key) || f.test(g, S.filters[f.key])) && (skip === 'opp' || !active('opp') || S.filters.opp === g.opp)
  && (skip === 'mate' || !active('mate') || Boolean(mate(S.filters.mate)?.off.includes(g.id)));
const mate = (id) => S.mates?.list?.find((x) => x.id === id);
const lastN = () => Number(/^last(\d+)$/.exec(S.period)?.[1] || 0);
const visible = () => (lastN() ? S.recent.filter((g) => keep(g) && has(g)).slice(-lastN()) : S.games.filter((g) => keep(g) && has(g)));
const missing = () => (lastN() ? 0 : S.games.filter((g) => keep(g) && !has(g)).length);

const units = (st, n) => (st.show ? st.show(n) : `${n} ${n > 1 ? st.many : st.one}`);
// Sans seuil demandé, le plus haut palier que le joueur passe au moins 6 fois sur 10 sur ses 20 derniers matchs.
function rungs(values, always) {
  const low = Math.min(...values), high = Math.max(...values), marks = new Set(always);
  const step = high - low <= 14 ? 1 : [2, 5, 10, 20, 50].find((t) => (high - low) / t <= 9) || 100;
  for (let v = Math.max(1, Math.ceil(low / step) * step); v <= high; v += step) marks.add(v);
  return [...marks].sort((a, b) => a - b);
}
function fit() {
  const { stat: key, dir, auto } = S.bet, st = stats()[key], values = S.recent.map(st.get).filter((v) => v != null).slice(-20);
  if (!auto) return;
  S.bet = { stat: key, n: S.bet.n, dir };
  if (st.fixed || values.length < 5) return;
  const marks = rungs(values, []), fits = (v) => values.filter((x) => (dir === 'over' ? x >= v : x <= v)).length >= 0.6 * values.length;
  S.bet.n = (dir === 'over' ? marks.findLast(fits) ?? marks[0] : marks.find(fits) ?? marks.at(-1)) ?? S.bet.n;
}
function betName(b = S.bet, key = S.sport) {
  if (b.auto) return SPORTS[key].stats[b.stat].chip;
  const st = SPORTS[key].stats[b.stat];
  return st.fixed ? st.chip : `${units(st, b.n)} ou ${b.dir === 'over' ? '+' : 'moins'}`;
}
const oppName = (id) => [...S.games, ...S.recent].find((g) => g.opp === id)?.oppName || id;
const filterNames = () => [
  ...sport().filters.filter((f) => active(f.key)).map((f) => f.options.find(([v]) => v === S.filters[f.key])[1]),
  ...(active('opp') ? [`contre ${oppName(S.filters.opp)}`] : []),
  ...(active('mate') ? [`sans ${mate(S.filters.mate)?.name}`] : []),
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
// Safari refuse au-delà de 100 changements d'adresse en 30 s : on n'écrit que si elle change, et une seule fois quand un réglage défile.
let late = null, lateAt = 0;
function flushHash() {
  clearTimeout(lateAt);
  if (late) { try { history.replaceState(history.state, '', late); } catch { /* aperçu intégré : l'adresse n'est pas modifiable */ } }
  late = null;
}
function writeHash() {
  const q = new URLSearchParams({ s: S.player ? S.sport : S.root });
  if (S.player) Object.entries({ j: S.player.id, stat: S.bet.stat, n: S.bet.n, sens: S.bet.dir, p: S.period || '' }).forEach(([k, v]) => q.set(k, v));
  if (S.push) {
    S.push = false;
    flushHash();
    try { history.pushState({ from: S.root }, '', `#${q}`); } catch { /* idem */ }
    return;
  }
  clearTimeout(lateAt);
  late = location.hash === `#${q}` ? null : `#${q}`;
  if (late) lateAt = setTimeout(flushHash, 200);
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
function goTab(root) {
  queued?.();
  if (S.root === root && !S.player) { closeDialogs(); scrollTo({ top: 0, behavior: calm.matches ? 'instant' : 'smooth' }); return; }
  move('tab', () => {
    closeDialogs();
    Object.assign(S, { root, token: S.token + 1, player: null, error: null, busy: false, editing: false, again: null });
    if (SPORTS[root]) setSport(root);
    render();
    scrollTo({ top: 0, behavior: 'instant' });
  });
}
function setSport(key) {
  if (key === S.sport) return;
  S.sport = key;
  S.bet = { ...SPORTS[key].firstBet };
}
// Ouvre un joueur depuis l'interface : le bouton retour ramène à l'écran d'avant.
function visit(key, p, bet, period = null) {
  queued?.();
  const first = !S.player;
  if (first) S.rootY = scrollY;
  move('push', () => {
    closeDialogs();
    S.editing = false;
    if (first) S.push = true;
    setSport(key);
    openPlayer(p.id, bet ? { stat: bet.stat, n: bet.n, dir: bet.dir, auto: bet.auto } : { ...S.bet, auto: true }, period, p);
  });
}
let backAt = 0; // deux touches rapides ne reviennent qu'une fois, sinon la deuxième sort du site
function goBack() {
  if (Date.now() - backAt < 700) return;
  if (!history.state?.from) { goTab(S.root); return; }
  backAt = Date.now();
  history.back();
}

/* ---------- Chargement d'un joueur ---------- */
async function openPlayer(id, bet, period, hint) {
  const token = ++S.token;
  if (bet) S.bet = bet;
  Object.assign(S, { player: { id, hint }, data: null, seasons: [], recent: [], games: [], period: period || null, filters: {}, tab: 'games', showAll: false, career: null, error: null, busy: true, mates: null });
  render();
  scrollTo({ top: 0, behavior: 'instant' });
  try {
    const data = await sport().open(id);
    if (token !== S.token) return;
    const { player } = data;
    Object.assign(S, { player, data, seasons: data.seasons, recent: data.recent, at: Date.now() });
    if (!Object.hasOwn(stats(), S.bet.stat)) S.bet = { ...sport().firstBet, auto: true };
    fit();
    if (player.photo?.then) {
      const later = player.photo, key = S.sport;
      player.photo = hint?.photo || null;
      later.then((src) => {
        if (!src || S.player !== player || player.photo === src) return;
        player.photo = src;
        main.querySelector('.h-face')?.replaceChildren(photo(src, true));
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
  if (active('mate')) { await loadMates(); if (token !== S.token) return; }
  S.busy = false;
  render();
}

// Les matchs manqués par ses coéquipiers, sur la période affichée. Chargé seulement quand on le demande.
async function loadMates() {
  const games = lastN() ? S.recent : S.games, name = `${S.sport}|${S.player.id}|${lastN() ? 'last' : S.period}|${games.length}`;
  if (S.mates?.name === name && !S.mates.error) return;
  const mine = S.mates = { name, list: active('mate') ? S.mates?.list : null };
  try { mine.list = await sport().mates(S.player, games); } catch (e) { mine.error = e; }
  if (active('mate') && !mate(S.filters.mate)) S.filters = { ...S.filters, mate: 'all' }; // toujours présent sur cette période
  if (S.mates === mine && !S.busy) render();
}

// Après un import de données : on recharge ce qui est affiché, sans perdre les réglages.
function refresh() {
  forms.clear();
  if (S.player) openPlayer(S.player.id, null, S.period === String(S.seasons[0]) ? null : S.period, S.player); else render();
}

// De nouveaux résultats sont arrivés en arrière-plan : l'écran se complète, sans rien perdre des réglages.
async function renew(soft = false) { // soft : simple relecture, il n'y a peut-être rien de neuf
  tried.clear();
  const p = S.player;
  if (!p?.name) { if (!p) redraw(); return; }
  const usual = () => String(sport().defaultSeason(S.seasons, S.data)), same = S.period === usual();
  try {
    const data = await sport().open(p.id);
    if (S.player !== p) return;
    const still = soft && data.recent.length === S.recent.length && Number(data.recent.at(-1)?.date) === Number(S.recent.at(-1)?.date);
    if (soft) delete data.player.photo; // déjà affichée
    Object.assign(p, data.player);
    Object.assign(S, { data, seasons: data.seasons, recent: data.recent, at: Date.now() });
    if (same) S.period = usual();
    const { period } = S;
    if (/^\d+$/.test(period)) { const games = await sport().games(p.id, Number(period)); if (S.player !== p || S.period !== period) return; S.games = games; }
    if (!still) S.career = null;
    if (S.tab === 'career') loadCareer();
    render();
  } catch { /* l'écran d'avant reste bon */ }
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
      try { career.rows.set(y, await games(id, y, true)); } catch { career.failed += 1; }
      if (S.career === career && S.tab === 'career') render();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

/* ---------- Suivis ---------- */
const follows = () => store.get('suivis', []).filter((f) => SPORTS[f.s]?.stats[f.stat]);
const sameBet = (a, b) => a.s === b.s && a.id === b.id && a.stat === b.stat && a.n === b.n && a.dir === b.dir;
// Les équipes suivies sont gardées à part : pas de stat ni de seuil.
const myTeams = () => store.get('equipes', []).filter((t) => t && SPORTS[t.s]?.teamCard);
const sameTeam = (a, b) => a.s === b.s && a.id === b.id;
const following = () => follows().length + myTeams().length;
function toggleTeam(t) {
  const before = myTeams(), known = before.some((x) => sameTeam(x, t));
  store.set('equipes', known ? before.filter((x) => !sameTeam(x, t)) : [t, ...before]);
  if (!following()) S.editing = false;
  redraw();
  if (known) toast('Retiré des Suivis', 'Annuler', () => { store.set('equipes', before); redraw(); });
  else toast('Ajouté aux Suivis', 'Voir', () => { closeDialogs(); goTab('suivis'); });
}
const followKey = (f) => `${f.s}|${f.id}`;
const currentFollow = () => ({ s: S.sport, id: S.player.id, name: S.player.name, color: S.player.color, photo: photoOf(S.player), ...S.bet });
const forms = new Map(), tried = new Map(); // derniers matchs des joueurs suivis, et l'heure du dernier essai

function toggleFollow() {
  const f = currentFollow(), before = follows();
  const known = before.some((x) => sameBet(x, f));
  store.set('suivis', known ? before.filter((x) => !sameBet(x, f)) : [f, ...before]);
  render();
  if (known) toast('Retiré des Suivis', 'Annuler', () => { store.set('suivis', before); render(); });
  else { main.querySelector('.star[data-k="follow"]')?.classList.add('pop'); toast('Ajouté aux Suivis', 'Voir', () => goTab('suivis')); }
}

let loadingForms = false;
async function loadForms() {
  if (loadingForms) return;
  loadingForms = true;
  // Relu après 20 minutes : l'appli peut rester ouverte toute la nuit, et les matchs de la nuit doivent être là le matin.
  const due = (f) => { const x = forms.get(followKey(f)); return x === undefined || (x !== null && Date.now() - (tried.get(followKey(f)) || 0) > (x === 'erreur' ? 3e4 : 12e5)); };
  const here = () => !S.player && ['suivis', 'accueil'].includes(S.root);
  const next = () => (!here() ? null : follows().find(due));
  const worker = async () => {
    for (let f = next(); f; f = next()) {
      const key = followKey(f), old = forms.get(key);
      tried.set(key, Date.now());
      if (!old) forms.set(key, null);
      try { const { recent, player } = await SPORTS[f.s].open(f.id); forms.set(key, { recent, player }); } catch { if (!old) forms.set(key, 'erreur'); }
      if (here()) render();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  loadingForms = false;
}

/* ---------- Construction du DOM ---------- */
function build(el, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) { el[k] = v; (el.does ||= []).push(k); }
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(2).filter((c) => c != null && c !== false).map((c) => (typeof c === 'string' ? c.replace(/ (?=[:;?!%€»])/g, '\u00a0').replace(/« /g, '«\u00a0') : c))); // jamais de « : » ou de « % » seul en début de ligne
  return el;
}
const h = (tag, props, ...kids) => build(document.createElement(tag), props, kids);
const s = (tag, props, ...kids) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), props, kids);
const $ = (id) => document.getElementById(id);
const main = $('main');
const icon = (name, cls = '') => s('svg', { class: `i ${cls}`, 'aria-hidden': 'true' }, s('use', { href: `#i-${name}` }));
// Infos séparées par des points : chaque info passe à la ligne d'un bloc, sans point oublié au bout.
// Les 10 derniers matchs d'un pari : « 1101011111 », le plus récent à droite.
const dots = (ten) => h('span', { class: 'dots' }, h('span', { 'aria-hidden': 'true' }, [...ten].map((x) => h('i', { class: x === '1' ? 'ok' : 'ko' }))), `${[...ten].filter((x) => x === '1').length}/${ten.length}`);
const bits = (list) => h('span', { class: 'bits' }, list.filter(Boolean).map((x) => h('span', null, x)));
// Une photo n'est demandée que lorsqu'on s'en approche : l'accueil en compte des dizaines, presque toutes hors écran.
// Photo prise de loin, en pied ou en largeur, et pas déjà recadrée : dans une pastille, on rapproche le visage.
const far = (img) => { const r = img.naturalHeight / img.naturalWidth; return img.className === 'real' && !/crop/i.test(img.src) && (r >= 1.3 || r <= 0.75); };
const photo = (src, now) => h('img', { alt: '', loading: now ? null : 'lazy', src, decoding: 'async', onload: (e) => { e.target.dataset.in = far(e.target) ? 'far' : ''; }, onerror: (e) => e.target.remove() }); // data-in : arrivée, elle peut couvrir les initiales
const small = (src) => src.replace('w=350&h=254', 'w=160&h=116').replace(/^(https:\/\/a\.espncdn\.com)(\/i\/headshots\/tennis\/.+\.png)$/, '$1/combiner/i?img=$2&w=160&h=116'); // cinq fois plus léger, bien assez pour une pastille
/* ---------- Photos des joueurs de foot ---------- */
// ESPN n'en donne pas : elles viennent de Wikimedia Commons, trouvées par Wikidata. Un joueur est reconnu à son numéro ESPN,
// sinon à son nom et à sa date de naissance ensemble (sur 197 joueurs, 70 fois sur 70 la même personne). Au moindre doute, pas de photo.
const FACES = (() => {
  const known = new Map(), waiting = new Map(), born = new Map(); // known : numéro → [fichier, ou 0 s'il n'y a pas de photo, date]
  let timer, rest = 0;
  const ready = disk.get('foot-visages').then((x) => (x?.v || []).forEach(([id, v]) => known.set(id, v)));
  const file = (id) => { const x = known.get(id); return x && Date.now() - x[1] < (x[0] ? 60 : 14) * 864e5 ? x[0] : undefined; }; // undefined : à chercher
  const link = (name, w) => `https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/${encodeURIComponent(name)}&width=${w}`;
  const nameOf = (url) => (url ? decodeURIComponent(url.split('FilePath/')[1] || '') || 0 : 0);
  async function ask(query) {
    const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { Accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query }) });
    if (!res.ok) throw new Error(`Wikidata ${res.status}`);
    return (await res.json()).results.bindings;
  }
  function settle(id, name) {
    known.set(id, [name, Date.now()]);
    waiting.get(id)?.imgs.forEach(({ img, w }) => { if (name) img.src = link(name, w); else img.remove(); });
    waiting.delete(id);
    if (name && S.sport === 'foot' && S.player?.id === id) render(); // le crédit de la photo, en bas de la fiche
  }
  async function birth(id) {
    if (!born.has(id)) born.set(id, ((await getJSON(`https://sports.core.api.espn.com/v2/sports/soccer/athletes/${id}`)).dateOfBirth || '').slice(0, 10));
    return born.get(id);
  }
  async function flush() {
    await ready;
    for (const id of [...waiting.keys()]) if (file(id) !== undefined) settle(id, file(id));
    const batch = [...waiting].filter(([, x]) => !x.busy).slice(0, 60);
    if (!batch.length) return;
    batch.forEach(([, x]) => { x.busy = true; });
    try {
      for (const x of await ask(`SELECT ?id ?img WHERE { VALUES ?id { ${batch.map(([id]) => `"${id}"`).join(' ')} } ?p wdt:P3681 ?id. OPTIONAL { ?p wdt:P18 ?img } }`)) if (waiting.has(x.id.value)) settle(x.id.value, nameOf(x.img?.value));
      const left = batch.filter(([id]) => waiting.has(id)).map(([id, x]) => [id, x.name.replace(/["\\\n]/g, '')]);
      if (left.length) {
        const found = await ask(`SELECT ?n ?b ?img WHERE { VALUES ?n { ${[...new Set(left.map(([, n]) => n))].flatMap((n) => ['fr', 'en', 'mul', 'es', 'de', 'pt'].map((l) => `"${n}"@${l}`)).join(' ')} } ?p rdfs:label|skos:altLabel ?n. ?p wdt:P106 wd:Q937857; wdt:P569 ?b; wdt:P18 ?img. }`);
        let asked = 0;
        for (const [id, n] of left) {
          const same = found.filter((x) => x.n.value === n);
          if (!same.length) { settle(id, 0); continue; }
          if (!born.has(id) && (asked += 1) > 12) { waiting.delete(id); continue; } // la suite à la prochaine occasion : pas de rafale
          const date = await birth(id).catch(() => null);
          if (date === null) waiting.delete(id); else settle(id, nameOf(date && same.find((x) => x.b.value.slice(0, 10) === date)?.img.value));
        }
      }
      disk.set('foot-visages', [...known].slice(-4000));
    } catch { rest = Date.now() + 6e4; batch.forEach(([id]) => waiting.delete(id)); } // refusé ou hors ligne : les initiales restent
    if (waiting.size) timer = setTimeout(flush, 400);
  }
  return {
    // L'image tout de suite si elle est connue ; sinon elle se remplit dès que la photo est trouvée.
    img(id, name, w, now) {
      const f = file(id);
      if (f === 0) return null;
      const img = photo(f ? link(f, w) : '', now);
      img.className = 'real';
      if (!f && Date.now() > rest) {
        img.removeAttribute('src');
        const x = waiting.get(id) || waiting.set(id, { name: name || '', imgs: [] }).get(id);
        x.imgs.push({ img, w });
        clearTimeout(timer);
        timer = setTimeout(flush, 120);
      }
      return img;
    },
    page: (id) => (file(id) ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file(id).replace(/ /g, '_'))}` : null),
    born: (id, date) => { if (date) born.set(id, date.slice(0, 10)); },
  };
})();
// La photo d'un joueur. « foot:123 » désigne un joueur de foot, sa photo est à trouver.
function portrait(p, big, now) {
  const src = photoOf(p);
  if (src?.startsWith('foot:')) return FACES.img(src.slice(5), p.name, big ? 500 : 250, now);
  return src && photo(big ? src : small(src), now);
}
function avatar(p) {
  const color = /^[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '4a5160';
  const [r, g, b] = [0, 2, 4].map((i) => { const v = Number.parseInt(color.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179; // à ce seuil, noir ou blanc, les initiales gardent toujours un contraste de 4,5
  const words = (p.name || '').split(/[ -]/).filter(Boolean);
  return h('span', { class: 'ava', 'aria-hidden': 'true', style: `--c:#${color};--on:${light ? '#000' : '#fff'}` },
    words.length > 0 && words[0][0] + (words.length > 1 ? words.at(-1)[0] : ''), portrait(p));
}
const update = (fn) => () => { fn(); render(); };
const chevron = () => icon('next', 'go');
const seg = (label, options, value, onpick, cls = '') => h('div', { class: `seg ${cls}`, role: 'group', 'aria-label': label, 'data-k': `seg-${label}`, style: `--n:${options.length};--i:${options.findIndex(([v]) => v === value)}` },
  h('i', { class: 'thumb' }), options.map(([v, t]) => h('button', { type: 'button', 'data-k': `${label}-${v}`, 'aria-pressed': String(v === value), onclick: () => onpick(v) }, t)));
// Une explication : la première phrase reste visible, la suite s'ouvre au toucher. Ce qui compte vient donc en premier.
function explain(text) {
  const at = text.search(/[.!?] (?=[A-ZÀ-Ý«+−])/) + 1, more = at && text.slice(at + 1);
  if (!more || more.length < 45) return h('p', { class: 'note' }, text);
  return h('details', { class: 'tell' }, h('summary', { class: 'note' }, `${text.slice(0, at)} `, h('span', null, 'En savoir plus')), h('p', { class: 'note' }, more));
}
const track = (rate) => h('span', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: `width:${rate}%` }));

// Met l'écran à jour sans le reconstruire : seul ce qui change est touché. Les photos ne clignotent pas,
// le défilement et le focus restent en place, et les réglages glissent au lieu de sauter.
// data-solid : bloc remplacé en entier, parce que son code garde une référence vers ses propres éléments.
const sign = (n) => (n.nodeType === 3 ? '#' : `${n.nodeName}|${n.dataset?.k || n.dataset?.rail || ''}|${(n.getAttribute('class') || '').split(' ')[0]}|${n.id}`);
function morph(a, b) {
  if (a.nodeType === 3) { if (a.data !== b.data) { a.data = b.data; roll(a.parentElement); } return; }
  for (const { name } of [...a.attributes]) if (name !== 'open' && name !== 'data-in' && !b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const k of new Set([...(a.does || []), ...(b.does || [])])) a[k] = b[k];
  a.does = b.does;
  merge(a, [...b.childNodes]);
  if (/^(INPUT|SELECT)$/.test(a.nodeName) && a.value !== b.value && !(a.type === 'text' && a === document.activeElement)) a.value = b.value;
}
// Un chiffre du direct qui change se remarque : il arrive par le bas, ou la pastille bat une fois.
function roll(el) {
  if (el?.dataset.roll === undefined || calm.matches || document.hidden) return;
  el.animate(el.dataset.roll === 'pop' ? { transform: ['scale(1.35)', 'none'] } : { transform: ['translateY(60%)', 'none'], opacity: [0, 1] }, { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}
function merge(root, nodes) {
  const old = [...root.childNodes], keys = old.map(sign);
  const pairs = nodes.map((n) => {
    const i = keys.indexOf(sign(n));
    if (i < 0) return null;
    keys[i] = null;
    return old[i];
  });
  old.forEach((o, i) => { if (keys[i] !== null) o.remove(); });
  let at = root.firstChild;
  nodes.forEach((n, i) => {
    const o = pairs[i];
    if (!o) { root.insertBefore(n, at); return; }
    if (o === at) at = o.nextSibling; else root.insertBefore(o, at);
    if (n.dataset?.solid !== undefined) o.replaceWith(n); else morph(o, n);
  });
}
function swap(root, nodes) {
  merge(root, nodes.filter((n) => n != null && n !== false));
  // Le choix en cours d'une rangée reste visible, sans gêner celui qui la fait défiler.
  root.querySelectorAll('.scrollx').forEach((el) => {
    const on = el.querySelector('[aria-pressed="true"]');
    if (!on || el.shown === on.dataset.k) return;
    const a = on.getBoundingClientRect(), b = el.getBoundingClientRect(), first = el.shown === undefined;
    el.shown = on.dataset.k;
    if (a.left < b.left || a.right > b.right) el.scrollBy({ left: a.left - b.left - 40, behavior: first || calm.matches ? 'instant' : 'smooth' });
  });
}

const wide = matchMedia('(min-width: 700px)');

/* ---------- Couleurs, dates, données en direct ---------- */
const darkMode = matchMedia('(prefers-color-scheme: dark)');
const channels = (hex) => [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
function luminance(hex) {
  const [r, g, b] = channels(hex).map((v) => (v / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// Couleur d'équipe ajustée pour qu'un texte blanc reste toujours lisible dessus.
function deep(hex) {
  let c = channels(/^[0-9a-f]{6}$/i.test(hex || '') ? hex : '2a313c');
  const text = () => c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  while (luminance(text()) > 0.13) c = c.map((v) => v * 0.93);
  if (luminance(text()) < 0.012) c = c.map((v) => v * 0.8 + 36);
  return `#${text()}`;
}
const hour = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dateText = (d, how) => d.toLocaleDateString('fr-FR', how).replace(/(^| )1(?= \D|$)/, '$&er'); // « 1er janvier »
function dayWord(d) {
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const gap = Math.round((start(d) - start(new Date())) / 864e5), at = d.getHours();
  if (gap === 0) return at < 6 ? 'Cette nuit' : at >= 18 ? 'Ce soir' : 'Aujourd\'hui';
  if (gap === 1) return at >= 6 ? 'Demain' : new Date().getHours() < 6 ? 'La nuit prochaine' : 'Cette nuit'; // à 2 h du matin, « cette nuit » est déjà là
  const text = dateText(d, { weekday: 'long', day: 'numeric', month: 'short' });
  return text[0].toUpperCase() + text.slice(1);
}

// Donnée chargée en arrière-plan : on affiche ce qu'on a, puis l'écran se complète tout seul.
const stock = new Map();
function live(key, ttl, load) {
  if (!stock.has(key)) stock.set(key, { at: 0 });
  const box = stock.get(key);
  if (!box.busy && Date.now() - box.at > ttl) {
    box.busy = true;
    const old = JSON.stringify([box.value, Boolean(box.error)]);
    load().then((v) => { box.value = v; box.error = null; }, (e) => { box.error = e; }).then(() => {
      box.busy = false;
      box.miss = box.error ? (box.miss || 0) + 1 : 0;
      box.at = box.error ? Date.now() - ttl + Math.min(ttl, 2e4 * 2 ** Math.min(box.miss - 1, 4)) : Date.now(); // après un échec, on réessaie plus tôt, mais de moins en moins souvent : insister ferait durer un refus
      if (JSON.stringify([box.value, Boolean(box.error)]) !== old) redraw();
    });
  }
  return box;
}
function redraw() {
  PARIS.refresh();
  if (finder.open && !input.value && starsShown !== starCount()) showRecents();
  if (!S.player) { render(); return; }
  const next = S.player.name && nextView();
  const slot = main.querySelector('.hero .slot'), deals = main.querySelector('.offer-slot');
  if (slot) swap(slot, [next]);
  const deal = S.player.name && PARIS.offer();
  if (deals) swap(deals, [deal]);
  paintSheet();
  PARIS.paintBar();
}
// Glisser une carte vers la gauche découvre le bouton pour la retirer (écran tactile seulement).
const swipe = (key, card, label, run) => h('div', { class: 'swipe', 'data-k': key }, card, h('button', { type: 'button', class: 'wipe', 'aria-label': label, onclick: run }, icon('trash')));
// La feuille ouverte se met à jour, sauf pendant que tu écris dedans.
function paintSheet() {
  if (!sheetView || !sheet.open || document.activeElement?.matches('#sheet-body input[type="text"]')) return;
  swap($('sheet-body'), sheetView());
}

/* ---------- Pièces communes ---------- */
const personRow = (p, sub, onclick, extra) => h('button', { type: 'button', class: 'item', onclick }, avatar(p), h('span', { class: 'txt' }, h('b', null, p.name), sub && h('small', null, sub)), extra, chevron());
const skeletonList = (n) => h('div', { class: 'list', 'aria-label': 'Chargement' }, Array.from({ length: n }, () => h('div', { class: 'item' }, h('i', { class: 'ghost g-dot' }), h('i', { class: 'ghost g-bar' }))));
const tile = (p, value, unit, onclick, sup) => h('button', { type: 'button', class: 'tile', style: `--team:${deep(p.color)}`, onclick },
  h('span', { class: 't-num num' }, value, sup && h('sup', null, sup)), h('small', null, unit), h('b', null, p.name),
  h('span', { class: 't-none', 'aria-hidden': 'true' }, p.name.split(' ').map((w) => w[0]).slice(0, 2).join('')), portrait(p, true));
const beadText = (g, st, ok) => (st.fixed ? (ok ? '✓' : '✗') : String(st.get(g)));
// Le match qui vient de se jouer (moins de 20 h) : au réveil, on voit tout de suite qui a joué et ce que ça a donné.
const isFresh = (d) => Date.now() - d < 72e6;
const pastWord = (d, now = new Date()) => (d.getDate() !== now.getDate() ? (d.getHours() >= 18 ? 'Hier soir' : 'Hier') : d.getHours() < 8 && now.getHours() >= 6 ? 'La nuit dernière' : dayWord(d)); // « cette nuit » reste pour celle qui vient
const freshLine = (d, foe, cls, text) => h('span', { class: 'f-last' }, h('span', null, `${pastWord(d)} ${foe}`), h('b', { class: `num ${cls}` }, text));
const beads = (list, pass, st) => h('span', { class: 'beads num', role: 'img', 'aria-label': `Du plus ancien au plus récent : ${list.map((g) => (st.fixed ? (pass(g) ? 'passé' : 'raté') : st.get(g))).join(', ')}` },
  list.map((g) => h('i', { class: `bead ${pass(g) ? 'ok' : 'ko'}` }, beadText(g, st, pass(g)))));

// La semaine, comme dans un calendrier : deux jours en arrière, quatre en avant.
const DAYS = [-2, -1, 0, 1, 2, 3, 4];
const dayStrip = (shown, dateOf, pick) => h('div', { class: 'seg week', role: 'group', 'aria-label': 'Jour', 'data-k': 'week', style: `--n:${DAYS.length};--i:${DAYS.indexOf(shown)}` }, h('i', { class: 'thumb' }), DAYS.map((off) => {
  const d = dateOf(off);
  return h('button', { type: 'button', class: off ? null : 'today', 'data-k': `day${off}`, 'aria-pressed': String(off === shown), 'aria-label': dateText(d, { weekday: 'long', day: 'numeric', month: 'long' }), onclick: pick(off) },
    h('small', null, dateText(d, { weekday: 'short' }).slice(0, 3)), h('b', { class: 'num' }, String(d.getDate())));
}));

let toastTimer;
function toast(text, action, run) {
  const box = $('toast');
  ([sheet, finder].find((d) => d.open) || document.body).append(box); // une feuille ouverte couvre tout : le message se pose dessus
  box.replaceChildren(h('span', null, text), ...(action ? [h('button', { type: 'button', onclick: () => { box.hidden = true; run(); } }, action)] : []));
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, action ? 5000 : 2600);
}

// Glissement entre écrans, comme une appli ; changement direct si le navigateur ne sait pas faire.
// queued : le changement qui attend l'animation. Un geste suivant, ou une animation qui cale, le fait passer tout de suite.
let queued = null, moving = null;
function move(kind, fn) {
  queued?.();
  if (!document.startViewTransition || calm.matches || document.hidden) { fn(); return; }
  document.documentElement.dataset.nav = wide.matches ? 'tab' : kind;
  const go = () => { if (queued === go) { queued = null; fn(); } };
  queued = go;
  const change = moving = document.startViewTransition(go);
  setTimeout(() => { if (queued === go) { change.skipTransition(); go(); } }, 250);
  change.ready.catch(() => { /* transition sautée : l'écran est quand même à jour */ });
  change.finished.catch(() => {}).then(() => { if (moving === change) delete document.documentElement.dataset.nav; });
}

function render() {
  hideTip();
  writeHash();
  const p = S.player;
  const name = p?.name || p?.hint?.name || '';
  const bar = SPORTS[S.root] ? 'sports' : S.root; // en bas de l'écran, les quatre sports partagent un onglet
  document.querySelectorAll('[data-tab]').forEach((b) => { if ([S.root, bar].includes(b.dataset.tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  document.querySelector('.tabs').style.setProperty('--i', ['accueil', 'sports', 'suivis', 'paris'].indexOf(bar));
  document.body.classList.toggle('playing', Boolean(p));
  document.body.classList.toggle('hot', PARIS.hot() > 0);
  $('back').hidden = !p;
  $('back').lastElementChild.textContent = TABS[S.root];
  document.title = name ? `${name} | CoteCote` : 'CoteCote';
  const credits = p || SPORTS[S.root] ? [...sport().footer] : S.root === 'accueil' ? ['Données ESPN. Tennis : ', ...SPORTS.tennis.footer.slice(1, 6), ', données adaptées. Photos de foot : Wikimedia Commons.'] : [], source = p && S.sport === 'foot' && FACES.page(p.id);
  if (source) credits.push(['Photo : auteur et licence', source]);
  $('foot').replaceChildren(...credits.map((x) => (Array.isArray(x) ? h('a', { href: x[1], target: '_blank', rel: 'noopener' }, x[0]) : x)));
  const page = p ? playerView() : S.root === 'accueil' ? HOME.page() : S.root === 'suivis' ? followsView() : S.root === 'paris' ? PARIS.view() : homeView();
  page.dataset.k = p ? `${S.sport}-${p.id}` : S.root; // un autre écran repart de zéro, le même se met à jour
  swap(main, [page]);
  setTitle();
  setSky();
  if (main.querySelector('.scroll')) drawChart(visible());
  if (p) animateResult(); else shownScore = null;
  paintSheet();
  PARIS.paintBar();
}
function setTitle() {
  const p = S.player, list = p?.name ? visible() : [];
  $('title').replaceChildren(h('span', null, p ? p.name || p.hint?.name || '' : $('main').querySelector('h1')?.textContent || ''), ...(list.length ? [h('small', null, `${list.filter(passes).length}/${list.length} · ${betName()}`)] : []));
}
// Le haut de l'écran prend la couleur du joueur, sur téléphone.
function setSky() {
  const p = S.player;
  const color = p && !wide.matches ? deep((p.name ? p : p.hint)?.color) : '';
  document.documentElement.style.setProperty('--sky', color || 'var(--plane)');
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.dataset.base ||= m.content; m.content = color || m.dataset.base; });
}

/* ---------- Nouveautés ----------
   Une carte sur l'accueil après une mise à jour, qui disparaît une fois ouverte. NEWS_AT : à augmenter quand la liste change. */
const NEWS_AT = 6, FRESH = 4; // FRESH : combien d'entrées, en tête de liste, sont vraiment récentes
const NEWS = [
  ['accueil', 'Un vrai accueil', 'Tous les sports sur un écran : les matchs à l\'affiche, le direct, les meilleurs paris du jour et tes gains. « Tout voir » trie les paris par chance, par forme ou par heure.'],
  ['nba', 'Un seul onglet Matchs', 'Basket, hockey, foot et tennis se choisissent en haut de l\'écran, avec le nombre de matchs du jour.'],
  ['accueil', 'Vérifier une cote', 'En bas de l\'accueil : entre les cotes d\'un pari, et vois la marge que garde ton bookmaker.'],
  ['foot', 'Tous les championnats', 'En haut de l\'onglet Foot : Ligue 1, Premier League, Liga, Bundesliga, Serie A et plus de 70 autres compétitions. Chacune a ses prochains matchs, ses résultats, son classement et ses buteurs, même pendant une pause.'],
  ['foot', 'Le football arrive', 'Ligue 1, Premier League, Liga, Serie A, Bundesliga, coupes d\'Europe, équipes nationales et plus : les matchs du jour, le direct et les classements.'],
  ['foot', 'Analyse d\'un match de foot', 'Victoire, nul, double chance, handicap, nombre de buts, les deux équipes marquent, score exact et corners. Avec la composition probable, puis l\'officielle une heure avant.'],
  ['foot', 'Joueurs de foot', 'Buts, passes décisives, tirs, tirs cadrés, fautes, tacles, cartons : match par match en pastilles. Essaie « Mbappé 2 tirs cadrés » dans la recherche.'],
  ['paris', 'Le foot dans ton ticket', 'Tes paris se suivent en direct et se règlent à la fin des 90 minutes, comme chez les bookmakers. Un combiné sur le même match tient compte des liens : un buteur et la victoire de son équipe vont souvent ensemble.'],
  ['nba', 'Pourquoi cette chance ?', 'Fiche d\'un joueur NBA ou NHL, sous la chance du soir : ce que le site attend de lui, et les raisons qui pèsent le plus.'],
  ['paris', 'Ticket plus pratique', 'Retirer un pari ou vider le ticket peut s\'annuler, et le pari le plus risqué d\'un combiné est indiqué.'],
  ['nba', 'Mi-temps, quart et tiers', 'Total, vainqueur et handicap se choisissent aussi sur la 1re mi-temps, le 1er quart-temps ou le 1er tiers-temps, avant et pendant le match. Et « mène à la mi-temps et gagne » se combine dans le ticket.'],
  ['tennis', 'Handicap en jeux', 'Fiche d\'un match de tennis : la chance à chaque handicap, et la victoire sans perdre un set. Ces deux stats ont aussi leurs pastilles chez chaque joueur.'],
  ['nhl', 'Hockey sur 60 minutes', 'Victoire, nul ou défaite à la fin du troisième tiers : le 1 N 2 des bookmakers français. Le nombre de buts se compte avec ou sans la prolongation, au choix, et les tirs au but se suivent un par un.'],
  ['nba', 'Vainqueur et handicap', 'Ouvre un match NBA ou NHL : qui va gagner, et de combien.'],
  ['nba', 'Chances en direct', 'Pendant un match NBA ou NHL : total et handicap recalculés, avec la cote juste. Touche un palier pour enregistrer un pari pris en direct.'],
  ['nba', 'Seuil à la taille du joueur', 'Un joueur s\'ouvre sur le palier qu\'il passe souvent. Dans la recherche, essaie « McDavid tirs » ou « Curry 3pts ».'],
  ['nba', 'Contre les meilleures défenses', 'Fiche d\'un joueur NBA ou NHL, dans Comparer : ses stats contre les 10 meilleures défenses, les moyennes et les 10 moins bonnes. Pour un gardien, contre les attaques.'],
  ['nba', 'Qui passe sa ligne ?', 'Le jour d\'un match NBA ou NHL, dans l\'analyse : la ligne du bookmaker pour chaque joueur, et ses 10 derniers matchs en pastilles.'],
  ['nba', 'Suivre une équipe', 'Sur la fiche d\'une équipe NBA ou NHL, touche Suivre : ses résultats et son prochain match arrivent dans tes Suivis.'],
  ['nba', 'Duel de joueurs', 'Dans l\'analyse d\'un match NBA ou NHL : choisis deux joueurs, et vois lequel a le plus de chances d\'en faire plus.'],
  ['nba', 'Sans un coéquipier', 'Sur la fiche d\'un joueur NBA ou NHL, dans Comparer : ses stats quand une star de son équipe est absente.'],
  ['nba', 'Combiné du match', 'Dans l\'analyse d\'un match NBA ou NHL : choisis la cote que tu vises.'],
  ['paris', 'Partager un pari', 'Depuis ton ticket ou un pari enregistré : le lien rouvre le même ticket.'],
  ['nba', 'En hausse ce soir', 'Les joueurs attendus loin de leur moyenne, et pourquoi.'],
  ['nba', 'Lignes des bookmakers', 'En NBA et en NHL, elles rendent les prévisions plus justes. Tu les vois sur la fiche du joueur.'],
  ['nba', 'Double-double', 'La chance du soir sur la fiche du joueur, et une liste dans les meilleurs paris.'],
  ['nhl', 'En pleine série', 'Les joueurs du soir qui enchaînent, en NBA et en NHL.'],
  ['nba', 'Idée de combiné', 'Sous les meilleurs paris du jour : choisis la cote que tu vises.'],
  ['tennis', 'Duel imaginaire', 'Compare deux joueurs sur la surface de ton choix.'],
  ['nhl', 'Équipes et classements', 'Touche une équipe pour voir ses résultats et ses joueurs.'],
  ['paris', 'Sauvegarde complète', 'En bas de Mes paris : tes paris et tes suivis dans un petit fichier.'],
  ['paris', 'Où tu gagnes, où tu perds', 'Par sport, par type et par cote, dès 8 paris terminés.'],
];
try { if (!localStorage.length) store.set('nouveautes', NEWS_AT); } catch { /* stockage interdit */ } // première visite : tout est nouveau, rien à annoncer
const newsRow = (glyph, title, text, run, key) => h('button', { type: 'button', class: 'item', 'data-k': key, onclick: run }, h('span', { class: 'glyph', 'aria-hidden': 'true' }, icon(glyph)), h('span', { class: 'txt' }, h('b', null, title), h('small', null, text)), chevron());
const newsCard = () => store.get('nouveautes', 0) < NEWS_AT && h('div', { class: 'list news', 'data-k': 'news' }, newsRow('star', 'Nouveautés', `${FRESH} ajouts à découvrir`, openNews, 'news-open'));
function openNews() {
  store.set('nouveautes', NEWS_AT);
  render();
  const list = (some) => h('div', { class: 'list news' }, some.map(([root, title, text]) => newsRow({ paris: 'ticket', accueil: 'house' }[root] || root, title, text, () => { closeDialogs(); if (S.root !== root) goTab(root); }, `news-${title}`)));
  openSheet('Nouveautés', () => [list(NEWS.slice(0, FRESH)), h('section', null, h('h2', null, 'Un peu avant'), list(NEWS.slice(FRESH)))]);
}

/* ---------- Écrans d'accueil ---------- */
const tail = (name) => name.split(' ').slice(1).join(' ') || name;
function homeView() {
  const recents = recentsOf(S.sport);
  const up = sport().update;
  const parts = [].concat(sport().home());
  parts.splice(sport().recentsAt || 0, 0, recents.length > 0 && h('section', { 'data-k': 'recents' }, h('h2', null, 'Vus récemment'), h('div', { class: 'scrollx heads', 'data-rail': 'recents' },
    recents.map((p) => h('button', { type: 'button', class: 'head', 'data-k': `head-${p.id}`, 'aria-label': p.name, onclick: () => visit(p.s, p) }, avatar(p), h('span', null, tail(p.name)))))));
  return h('div', { class: 'page wide' },
    h('div', null,
      h('div', { class: 'pagehead' }, h('div', null, h('p', { class: 'over' }, sport().nightName?.() || dateText(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', { class: 'large' }, sport().title))),
      HOME.sports()),
    newsCard(),
    PARIS.ended(),
    parts,
    up && h('section', null, h('h2', null, 'Données'),
      h('div', { class: 'list' }, h('button', { type: 'button', class: 'item', onclick: () => { up.open(); openSheet(up.title, up.view); } }, h('span', { class: 'glyph' }, icon('sync')),
        h('span', { class: 'txt' }, h('b', null, 'Ajouter les aces et le service'), up.status()), chevron()))));
}

function followsView() {
  const list = follows(), squads = myTeams();
  const head = (extra) => h('div', { class: 'pagehead' }, h('h1', { class: 'large' }, 'Suivis'), extra);
  if (!list.length && !squads.length) {
    const sample = [28, 31, 17, 25, 22, 19, 33, 27, 24, 30].map((v) => h('i', { class: `bead ${v >= 20 ? 'ok' : 'ko'}` }, String(v)));
    return h('div', { class: 'page' }, h('div', null, head()), PARIS.ended(), PARIS.now(), h('div', null,
      h('div', { class: 'card empty' }, h('span', { class: 'beads num', 'aria-hidden': 'true' }, sample), h('b', null, 'Garde tes paris sous la main'), 'Ouvre un joueur, règle la stat et le seuil, puis touche Suivre. Ses 10 derniers matchs s\'afficheront ici. Une équipe se suit aussi, depuis sa fiche.',
        h('button', { type: 'button', class: 'primary', onclick: openFinder }, 'Chercher un joueur'))));
  }
  queueMicrotask(loadForms);
  const tonight = (f) => SPORTS[f.s].tonight?.(forms.get(followKey(f))?.player);
  const soon = list.filter(tonight), rest = list.filter((f) => !tonight(f));
  const block = (title, some) => some.length > 0 && h('section', null, title && h('h2', null, title), h('div', { class: 'follows' }, some.map((f) => followCard(f, tonight(f)))));
  return h('div', { class: 'page wide' },
    h('div', null, head(h('button', { type: 'button', class: 'link', 'data-k': 'edit', onclick: update(() => { S.editing = !S.editing; }) }, S.editing ? 'OK' : 'Modifier')),
      !soon.length && block('', rest)),
    PARIS.ended(),
    PARIS.now(),
    soon.length > 0 && block('Jouent aujourd\'hui', soon),
    soon.length > 0 && block('Les autres', rest),
    squads.length > 0 && h('section', { 'data-k': 'squads' }, list.length > 0 && h('h2', null, 'Équipes'), h('div', { class: 'follows' }, squads.map((t) => removable(`ft-${t.s}-${t.id}`, SPORTS[t.s].teamCard(t), `Ne plus suivre : ${t.name}`, () => toggleTeam(t))))),
    h('div', { class: 'stack tight' }, h('p', { class: 'note' }, 'Les 10 derniers matchs, le plus récent à droite.'), PARIS.safe()));
}

function unfollow(f) {
  const before = follows();
  store.set('suivis', before.filter((x) => !sameBet(x, f)));
  if (!following()) S.editing = false;
  render();
  toast('Retiré des Suivis', 'Annuler', () => { store.set('suivis', before); render(); });
}

function followCard(f, tonight, plain = false) { // plain : sans le geste pour retirer, là où les cartes défilent de côté
  const form = forms.get(followKey(f));
  const st = SPORTS[f.s].stats[f.stat];
  let value = '', run = null, last = null, middle = h('span', { class: 'beads' }, Array.from({ length: 10 }, () => h('i', { class: 'bead wait' })));
  if (form === 'erreur') middle = h('span', { class: 'note' }, 'Chargement impossible, touche pour réessayer');
  else if (form) {
    const pass = passing(f.s, f);
    const all = form.recent.filter(measured(f.s, f));
    const ten = all.slice(-10);
    run = ten.length ? streak(all, pass) : null;
    const g = SPORTS[f.s].timed && !tonight?.onair && all.at(-1);
    if (g && g === form.recent.at(-1) && isFresh(g.date)) last = freshLine(g.date, `${g.home ? 'vs' : '@'} ${g.oppName}`, pass(g) ? 'good' : 'bad', units(st, st.get(g)));
    value = `${ten.filter(pass).length}/${ten.length}`;
    middle = ten.length ? beads(ten, pass, st) : h('span', { class: 'note' }, 'Aucun match avec cette stat');
  }
  const step = tonight?.onair && SPORTS[f.s].watch(tonight.gid, 45e3) && PARIS.progress(f, tonight.gid);
  const deal = tonight && !tonight.onair && SPORTS[f.s].offer?.(form.player, f), hope = deal && (deal.gone || (deal.leg.p != null && `${percent(deal.leg.p)} de chance`)); // la chance du pari suivi, pour le match du jour
  const label = `Ne plus suivre ${f.name}, ${betName(f, f.s)}`, key = `f-${followKey(f)}-${f.stat}-${f.n}-${f.dir}`;
  const card = h('button', { type: 'button', class: 'card f-card', 'data-k': plain ? key : null, onclick: () => { if (form === 'erreur') forms.delete(followKey(f)); visit(f.s, f, f); } },
      h('span', { class: 'f-top' }, avatar(f), h('span', { class: 'txt' }, h('b', null, f.name), h('small', null, betName(f, f.s))), h('span', { class: 'val' }, value)),
      step,
      last,
      middle,
      (run || tonight) && h('span', { class: 'f-foot' }, run && h('span', { class: run.good ? 'good' : 'bad' }, `Série : ${streakText(st, run)}`),
        tonight && h('span', { class: tonight.onair && !step ? 'onair' : null }, step ? tonight.text : tonight.onair ? `En direct ${tonight.text}` : `${hour(tonight.date)} ${tonight.text}`)),
      hope && h('span', { class: 'f-hope' }, deal.gone ? h('b', { class: 'bad' }, hope) : [h('span', null, 'Ce match'), h('b', { class: 'num' }, hope)]));
  return plain ? card : removable(key, card, label, () => unfollow(f));
}
const removable = (key, card, label, drop) => (S.editing ? h('div', { class: 'follow', 'data-k': `${key}-edit` }, h('button', { type: 'button', class: 'remove', 'aria-label': label, onclick: drop }, icon('minus')), card) : swipe(key, card, label, drop));

function errorView(e = S.error, retry = () => openPlayer(S.player.id, null, S.period, S.player.hint || S.player)) {
  const why = navigator.onLine && !net.lost ? `Les données n'ont pas pu être chargées${e.status ? ` (${e.message})` : ', la connexion a été coupée'}.` : 'Pas de connexion, et ces données ne sont pas encore enregistrées sur cet appareil.';
  return h('div', { class: 'empty' }, why, h('button', { type: 'button', class: 'primary', onclick: retry }, 'Réessayer'));
}

/* ---------- Fiche joueur ---------- */
function heroView() {
  const p = S.player;
  const shown = p.name ? p : p.hint || {};
  const words = (shown.name || '').split(' ');
  const last = words.length > 1 ? words.slice(1).join(' ') : words[0];
  const long = Math.max(...last.split(/[ -]/).map((w) => w.length));
  const info = p.info ? p.info.filter(Boolean).join(' · ') : shown.team || '';
  return h('header', { class: 'hero', style: `--team:${deep(shown.color)}` },
    p.crest && h('img', { class: 'h-crest', alt: '', src: p.crest, onerror: (e) => e.target.remove() }),
    h('div', { class: 'h-face' }, portrait(shown, true, true)),
    h('div', { class: 'h-text' },
      h('h1', { class: long > 11 ? 'xs' : long > 8 ? 's' : null }, words.length > 1 && h('span', null, words[0]), last),
      h('p', null, p.team && p.info?.[0] && sport().team ? bits([h('button', { type: 'button', class: 'h-team', onclick: () => sport().team(p.team) }, p.info[0]), ...p.info.slice(1)]) : info), p.out && h('span', { class: 'tag' }, p.out)),
    h('div', { class: 'slot' }, p.name ? nextView() : !S.error && sport().next && h('div', { class: 'next wait' })));
}

// Prochain match, avec le bilan du pari contre cet adversaire.
function nextView() {
  const nx = sport().next?.(S.player);
  if (nx === undefined && sport().next) return h('div', { class: 'next wait' }); // place réservée : rien ne bouge à l'arrivée
  if (!nx) return null;
  const date = new Date(nx.date);
  const met = S.recent.filter((g) => g.opp === nx.opp && has(g));
  const here = lastN() > 0 || S.games.some((g) => g.opp === nx.opp);
  const on = S.filters.opp === nx.opp;
  const level = sport().foe?.(nx.opp), what = level && sport().filters.find((f) => f.key === 'def').label.split(' ')[0].toLowerCase(); // défense, ou attaque pour un gardien
  return h(here ? 'button' : 'div', { type: here ? 'button' : null, class: 'next', 'data-k': 'next', 'aria-pressed': here ? String(on) : null, onclick: () => { if (here) { S.filters = { ...S.filters, opp: on ? 'all' : nx.opp }; render(); } } },
    nx.badge || sport().badge(nx, true), h('span', { class: 'txt' }, h('b', null, `${nx.home ? 'vs' : '@'} ${nx.short}`), h('small', { class: nx.onair ? 'onair num' : null }, nx.onair ? nx.score || 'En direct' : bits([`${dayWord(date)} ${hour(date)}`, level === 'top' ? `grosse ${what}` : level === 'low' && `${what} faible`]))),
    met.length > 0 && h('span', { class: 'n-met' }, h('b', { class: 'num' }, `${met.filter(passes).length}/${met.length}`), h('small', null, nx.them || 'contre eux')));
}

const sideNodes = (list) => [controlsView(list), resultView(list)]; // on règle en haut, le résultat change juste dessous

function playerView() {
  const p = S.player;
  const ghost = (px) => h('div', { class: 'ghost', style: `height:${px}px` });
  const page = (side, body) => h('div', { class: 'player' }, heroView(), h('div', { class: 'side' }, side), h('div', { class: 'body' }, body));
  if (!p.name) return S.error ? page([h('div', { class: 'card' }, errorView())], []) : page([ghost(206), ghost(420)], [ghost(330)]);
  if (!S.seasons.length && !S.busy) return page([h('div', { class: 'card' }, S.error ? errorView() : h('p', { class: 'empty' }, sport().noData(p.name)))], []);

  const list = visible();
  const body = [];
  if (S.error) body.push(h('div', { class: 'card' }, errorView()));
  else if (list.length) body.push(chartView(list), splitsView(), meansView());
  else if (S.busy) body.push(ghost(330));
  else {
    body.push(h('div', { class: 'card empty' }, missing() ? 'Cette stat n\'a pas été relevée sur cette période.' : 'Aucun match avec ces réglages.',
      filtersOn() > 0 && h('button', { type: 'button', class: 'primary', onclick: resetFilters }, 'Enlever les filtres')));
  }
  if (sport().extra && p.active) body.push(sport().extra(p));
  body.push(seg('Affichage', [['games', 'Matchs'], ['career', 'Carrière']], S.tab, (v) => { S.tab = v; if (v === 'career') loadCareer(); render(); }, 'plain'));
  if (S.tab === 'career') body.push(careerView());
  else if (list.length && !S.error) body.push(matchesView(list));
  const side = sideNodes(list);
  if (S.busy) [side[1], ...body].forEach((n) => n && n.classList.add('busy'));
  return page(side, body);
}

const filtersOn = () => Object.keys(S.filters).filter(active).length;
const resetFilters = update(() => { S.filters = {}; });
const setN = (v) => { S.bet = { ...S.bet, n: Math.min(MAX_N, Math.max(0, Math.round(Number(v)) || 0)) }; render(); };
function setStat(k) {
  if (k !== S.bet.stat) { S.bet = { stat: k, n: stats()[k].fixed ?? stats()[k].def, dir: stats()[k].fixed ? 'over' : S.bet.dir, auto: true }; fit(); }
  render();
}

function controlsView(list) {
  const { stat: key, n, dir } = S.bet;
  const first = sport().main.includes(key) ? sport().main : [key, ...sport().main];
  return h('section', { class: 'card controls', 'aria-label': 'Réglages du pari' },
    h('div', { class: 'stat-row' }, h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Stat', 'data-rail': 'stats' }, first.map((k) => h('button', { type: 'button', class: 'chip', 'data-k': `stat-${k}`, 'aria-pressed': String(k === key), onclick: () => setStat(k) }, stats()[k].chip))),
      h('button', { type: 'button', class: 'star only', 'data-k': 'all-stats', 'aria-label': 'Toutes les stats', onclick: () => openSheet('Toutes les stats', statsSheet) }, icon('more'))),
    !stat().fixed && h('div', { class: 'bet' },
      h('div', { class: 'stepper' },
        h('button', { type: 'button', 'data-k': 'minus', 'aria-label': 'Baisser le seuil', onclick: () => setN(n - 1) }, icon('minus')),
        h('input', { class: 'num', type: 'number', min: 0, max: MAX_N, inputmode: 'numeric', 'data-k': 'n', 'aria-label': 'Seuil', value: n, onfocus: (e) => e.target.select(), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, onchange: (e) => setN(e.target.value) }),
        h('button', { type: 'button', 'data-k': 'plus', 'aria-label': 'Monter le seuil', onclick: () => setN(n + 1) }, icon('plus'))),
      seg('Sens', [['over', 'ou plus'], ['under', 'ou moins']], dir, (v) => { S.bet = { ...S.bet, dir: v }; render(); })),
    ladderView(list));
}

// Sur quels matchs on compte : la période, une vieille saison, des filtres.
function scopeView() {
  const quick = sport().quickSeasons(S.seasons);
  const others = S.seasons.filter((y) => !quick.includes(y));
  const old = others.includes(Number(S.period));
  const worn = [...sport().filters.map((f) => f.key), 'opp', 'mate'].filter(active);
  return h('div', { class: 'scope' },
    seg('Période', [...quick.map((y) => [String(y), sport().seasonName(y)]), ['last10', '10 derniers'], ['last20', '20 derniers']], S.period, (v) => setPeriod(v), 'periods'),
    h('div', { class: others.length ? 'two' : '' },
      others.length > 0 && h('select', { class: `soft ${old ? 'on' : ''}`, 'data-k': 'season', 'aria-label': 'Autre saison', onchange: (e) => e.target.value && setPeriod(e.target.value) },
        h('option', { value: '', selected: !old }, 'Autre saison'), others.map((y) => h('option', { value: String(y), selected: S.period === String(y) }, sport().seasonName(y)))),
      h('button', { type: 'button', class: `soft ${worn.length ? 'on' : ''}`, 'data-k': 'filters', onclick: () => openSheet('Filtres', filtersSheet) }, icon('tune'), worn.length ? `Filtres (${worn.length})` : 'Filtres')),
    worn.length > 0 && h('div', { class: 'worn' }, worn.map((k, i) => h('button', { type: 'button', 'aria-label': `Enlever le filtre ${filterNames()[i]}`, onclick: update(() => { S.filters = { ...S.filters, [k]: 'all' }; }) }, filterNames()[i], icon('close')))));
}

// Le taux de réussite à chaque seuil : on voit d'un coup d'œil où placer le pari.
function ladderView(list) {
  const st = stat(), { n, dir } = S.bet;
  if (st.fixed || !list.length) return null;
  const values = list.map(st.get);
  return h('div', { class: 'scrollx ladder', role: 'group', 'aria-label': 'Réussite à chaque seuil', 'data-rail': `ladder-${S.bet.stat}` }, rungs(values, [n]).map((v) => {
    const rate = Math.round((values.filter((x) => (dir === 'over' ? x >= v : x <= v)).length / values.length) * 100);
    return h('button', { type: 'button', class: 'rung', 'data-k': `rung-${v}`, 'aria-pressed': String(v === n), 'aria-label': `${v} ou ${dir === 'over' ? 'plus' : 'moins'}, ${rate} %`, onclick: () => setN(v) },
      h('b', { class: 'num' }, `${v}${dir === 'over' ? '+' : '−'}`), h('small', null, `${rate} %`), track(rate));
  }));
}

function statsSheet() {
  const all = lastN() ? visible() : S.games.filter((g) => keep(g));
  const mean = (st) => (st.fixed ? null : average(all, st.get));
  return [h('div', { class: 'choices' }, Object.entries(stats()).map(([k, st]) => h('button', { type: 'button', 'data-k': `all-${k}`, 'aria-pressed': String(k === S.bet.stat), onclick: () => { dismiss(); setStat(k); } },
    st.chip, mean(st) && h('small', null, `${mean(st)} en moyenne`))))];
}

function filtersSheet() {
  const row = (k, label, options) => h('label', { class: 'item' }, h('span', null, label),
    h('select', { 'data-k': `f-${k}`, class: active(k) ? 'on' : null, onchange: (e) => { S.filters = { ...S.filters, [k]: e.target.value }; S.showAll = false; render(); } },
      options.map(([v, t]) => h('option', { value: v, selected: v === (S.filters[k] || 'all') }, t))));
  const teams = new Map((lastN() || sport().teams ? [...S.recent, ...S.games] : S.games).map((g) => [g.opp, g.oppName]));
  if (active('opp')) teams.set(S.filters.opp, oppName(S.filters.opp));
  const n = visible().length;
  return [
    h('div', { class: 'list' }, sport().filters.map((f) => row(f.key, f.label, f.options)),
      row('opp', 'Adversaire', [['all', 'Tous'], ...[...teams].sort((a, b) => a[1].localeCompare(b[1]))])),
    h('button', { type: 'button', class: 'primary', onclick: dismiss }, n > 1 ? `Voir les ${n} matchs` : n ? 'Voir le match' : 'Aucun match'),
    ...(filtersOn() ? [h('button', { type: 'button', class: 'link', onclick: resetFilters }, 'Enlever les filtres')] : []),
  ];
}

let shownScore = null; // dernier résultat affiché, point de départ de l'animation
const RING = 2 * Math.PI * 52;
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
  const fact = (k, v) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v));
  const circle = (cls, dash) => s('circle', { class: cls, cx: 60, cy: 60, r: 52, 'stroke-dasharray': dash });
  return h('section', { class: 'card result', 'aria-label': 'Résultat' },
    h('div', { class: 'line' }, h('h2', null, betName()),
      h('div', { class: 'acts' }, list.length > 0 && h('button', { type: 'button', class: 'star only', 'data-k': 'share', 'aria-label': 'Partager', onclick: () => share(hits, list.length, rate) }, icon('share')),
        h('button', { type: 'button', class: 'star', 'data-k': 'follow', 'aria-label': on ? 'Suivi' : 'Suivre', 'aria-pressed': String(on), onclick: toggleFollow }, icon('star'), h('span', null, on ? 'Suivi' : 'Suivre')))),
    h('div', { class: 'score' },
      h('div', { class: 'ring' }, s('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, circle(list.length ? 'r-ko' : 'r-no'), rate > 0 && circle('r-ok', `${(RING * rate) / 100} ${RING}`)),
        h('span', { class: 'num' }, list.length ? [h('b', { 'data-to': rate }, String(rate)), '%'] : '–')),
      h('div', { class: 'tally' }, h('div', { class: 'big' }, h('span', { 'data-to': hits }, String(hits)), h('small', null, `/${list.length}`)),
        h('p', { class: 'label', role: 'status' }, [periodName(), ...filterNames()].join(', ')))),
    h('div', { class: 'offer-slot' }, PARIS.offer()),
    scopeView(),
    recent.length > 0 && h('div', { class: 'form' },
      h('div', { class: 'line' }, h('h3', null, '10 derniers'), h('span', { class: run.good ? 'good' : 'bad' }, `Série : ${streakText(st, run, run.run === recent.length && S.data?.partial ? '+' : '')}`)),
      beads(recent.slice(-10), passes, st),
      h('p', { class: 'note' }, `Dernier match joué ${sport().lastText(recent.at(-1))}${run.good && best && run.run > best ? '. La série a commencé avant la période affichée.' : ''}`)),
    h('dl', { class: 'facts' },
      st.fixed ? fact(st.words ? 'Défaites' : 'Ratés', String(list.length - hits)) : fact('Moyenne', average(list, st.get)),
      !st.fixed && fact('Mini, maxi', list.length ? `${Math.min(...values)} à ${Math.max(...values)}` : '–'),
      fact('Série max', String(best))));
}

let counting = 0; // une nouvelle animation arrête la précédente, qui réécrirait sinon l'ancien résultat
function animateResult() {
  const box = main.querySelector('.result'), mine = ++counting;
  if (!box || S.busy) return;
  const nums = [...box.querySelectorAll('[data-to]')];
  const to = nums.map((el) => Number(el.dataset.to));
  const same = shownScore?.id === S.player.id && shownScore.to.length === 2;
  const start = same ? shownScore.to : [0, 0];
  shownScore = { id: S.player.id, to };
  if (calm.matches || document.hidden || to.length < 2 || to.every((v, i) => v === start[i])) return;
  const time = same ? 350 : 800;
  const arc = (rate) => ({ strokeDasharray: `${(RING * rate) / 100} ${RING}` });
  box.querySelector('.r-ok')?.animate([arc(start[0]), arc(to[0])], { duration: time, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  const t0 = performance.now();
  const write = (x) => mine === counting && nums.forEach((el, i) => { el.textContent = String(Math.round(start[i] + (to[i] - start[i]) * (1 - (1 - x) ** 3))); });
  const frame = (t) => { const x = Math.min(1, Math.max(0, (t - t0) / time)); write(x); if (x < 1) requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  setTimeout(() => write(1), time + 80); // chiffre juste même si l'animation est coupée
}

const share = (hits, total, rate) => { flushHash(); sendOut(`${S.player.name}, ${betName()} : ${hits}/${total} (${rate} %), ${[periodName(), ...filterNames()].join(', ')}`, location.href); };
async function sendOut(text, url) {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'CoteCote', text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Copié, colle-le où tu veux'); }
  } catch (e) { if (e.name !== 'AbortError') toast('Le partage n\'a pas marché'); }
}

/* ---------- Comparer : domicile ou extérieur, surface, adversaire… ---------- */
function splitsView() {
  const st = stat();
  const pool = (skip) => {
    const list = (lastN() ? S.recent : S.games).filter((g) => keep(g, skip) && has(g));
    return lastN() ? list.slice(-lastN()) : list;
  };
  const groups = sport().filters.filter((f) => !(f.key === 'res' && st.words)).map((f) => {
    const list = pool(f.key);
    return { key: f.key, label: f.label, note: f.note, rows: f.options.slice(1).map(([v, t]) => [v, t, list.filter((g) => f.test(g, v))]) };
  });
  const met = new Map(), soon = sport().next?.(S.player), nx = soon?.opp, last = S.recent.at(-1);
  // Ce que sera le prochain match : la ligne qui lui ressemble porte une étiquette.
  const like = soon && { venue: soon.home ? 'home' : 'away', opp: nx, def: sport().foe?.(nx), rest: last && soon.date - last.date < (sport().tiredAt || 36 * 36e5) ? 'no' : 'yes' };
  for (const g of pool('opp')) { if (!met.has(g.opp)) met.set(g.opp, [g.opp, g.oppName, []]); met.get(g.opp)[2].push(g); }
  groups.push({ key: 'opp', label: 'Adversaire', rows: [...met.values()].sort((a, b) => (b[0] === nx) - (a[0] === nx) || b[2].length - a[2].length).slice(0, 6) });
  const useful = groups.map((g) => ({ ...g, rows: g.rows.filter(([, , l]) => l.length) })).filter((g) => g.rows.length > 1);
  if (!useful.length) return null;
  const squad = sport().mates && S.player.active && S.player.team && S.player.kind !== 'G' && S.games.length > 0;
  if (squad) useful.splice(useful.findIndex((g) => g.key === 'venue') + 1, 0, { key: 'mate', label: 'Sans un coéquipier', rows: (S.mates?.list || []).map((x) => [x.id, `Sans ${x.name}`, pool('mate').filter((g) => x.off.includes(g.id)), x]).filter(([, , l]) => l.length) });
  const now = useful.find((g) => g.key === S.split) || useful.find((g) => g.key === 'venue') || useful[0], alone = now.key === 'mate';
  if (alone && !S.busy) queueMicrotask(() => { if (S.player && !S.mates?.error) loadMates(); });
  const about = (l, x) => bits([x.out && `${x.out} en ce moment`, !st.fixed && `${average(l, st.get)} en moyenne`, !st.fixed && pool('mate').some((g) => x.on.includes(g.id)) && `${average(pool('mate').filter((g) => x.on.includes(g.id)), st.get)} avec lui`]);
  return h('section', { class: 'card splits' }, h('h2', null, 'Comparer'),
    h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Comparer par', 'data-rail': 'splits' }, useful.map((g) => h('button', { type: 'button', class: 'chip', 'data-k': `split-${g.key}`, 'aria-pressed': String(g === now), onclick: update(() => { S.split = g.key; if (S.mates?.error) S.mates = null; }) }, g.label))),
    alone && !now.rows.length && h('p', { class: 'empty' }, S.mates?.error ? 'Les coéquipiers n\'ont pas pu être chargés, touche à nouveau « Sans un coéquipier ».' : S.mates?.list ? 'Aucun de ses principaux coéquipiers n\'a manqué plusieurs matchs sur cette période.' : 'Recherche des matchs manqués par ses coéquipiers…'),
    h('div', { class: 'rows' }, now.rows.map(([v, t, l, x]) => {
      const hits = l.filter(passes).length, rate = Math.round((hits / l.length) * 100), on = S.filters[now.key] === v;
      return h('button', { type: 'button', class: 'cmp', 'data-k': `cmp-${v}`, 'aria-pressed': String(on), onclick: update(() => { S.filters = { ...S.filters, [now.key]: on ? 'all' : v }; S.showAll = false; }) },
        h('span', { class: 'c-name' }, t), h('span', { class: 'c-hits' }, `${hits}/${l.length}`), h('b', { class: 'num' }, `${rate} %`), x ? h('small', { class: 'c-more' }, about(l, x)) : like?.[now.key] === v && h('small', { class: 'c-more next-up' }, now.key === 'opp' ? 'Prochain adversaire' : 'Comme au prochain match'), track(rate));
    })),
    now.rows.length > 0 && explain(['Touche une ligne pour ne garder que ces matchs.', alone ? 'Ici, les matchs qu\'un coéquipier a manqués alors qu\'il était dans l\'équipe ; ceux qui sont absents en ce moment passent en premier.' : now.note].filter(Boolean).join(' ')));
}

function meansView() {
  const all = lastN() ? visible() : S.games.filter(keep);
  return h('section', { class: 'card' }, h('dl', { class: 'means', 'aria-label': 'Moyennes sur la période' },
    sport().headline.map(([t, fn]) => h('div', null, h('dt', null, t), h('dd', { class: 'num' }, fn(all))))));
}

/* ---------- Graphique ---------- */
const legendView = (list) => {
  const hits = list.filter(passes).length;
  return h('div', { class: 'legend' }, h('span', null, h('i', { class: 'dot ok' }), `Passé (${hits})`), h('span', null, h('i', { class: 'dot ko' }), `Raté (${list.length - hits})`));
};
function chartView(list) {
  const none = missing();
  return h('section', { class: 'card chart' },
    h('div', { class: 'line' }, h('h2', null, stat().title || stat().chip), legendView(list)),
    h('div', { class: 'plot', 'data-solid': true }, s('svg', { class: 'yaxis', 'aria-hidden': 'true' }), h('div', { class: 'scroll' }), !stat().fixed && knobView()),
    !stat().fixed && h('p', { class: 'note' }, 'Tire l\'étiquette bleue pour changer le seuil, touche une pastille pour voir le match.'),
    none > 0 && h('p', { class: 'note' }, `${none} match${none > 1 ? 's' : ''} sans cette stat, non compté${none > 1 ? 's' : ''}.`));
}

// L'étiquette du seuil se tire de haut en bas ; tout se recalcule pendant le geste.
let chart = null;
function knobView() {
  let held = null;
  const slide = (e) => {
    if (!held) return;
    const at = e.clientY - knob.parentElement.getBoundingClientRect().top;
    const v = held.min - 0.5 + ((held.bottom - at) / (held.bottom - held.top)) * (held.max - held.min + 1);
    const n = Math.min(held.max, Math.max(held.min, Math.round(S.bet.dir === 'over' ? v + 0.5 : v - 0.5)));
    if (n === S.bet.n) return;
    S.bet = { ...S.bet, n };
    const list = visible();
    swap(main.querySelector('.side'), sideNodes(list));
    main.querySelector('.legend').replaceWith(legendView(list));
    setTitle();
    drawChart(list, held);
  };
  const drop = () => {
    if (!held) return;
    held = null;
    knob.classList.remove('held');
    const box = main.querySelector('.result');
    shownScore = { id: S.player.id, to: [...box.querySelectorAll('[data-to]')].map((el) => Number(el.dataset.to)) };
    render();
  };
  const knob = h('button', { type: 'button', class: 'knob num', 'data-k': 'knob', role: 'slider', 'aria-label': 'Seuil', 'aria-orientation': 'vertical', 'aria-valuemin': 0, 'aria-valuemax': MAX_N,
    onkeydown: (e) => { const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); setN(S.bet.n + by); } },
    onpointerdown: (e) => { held = { ...chart }; counting += 1; knob.setPointerCapture(e.pointerId); knob.classList.add('held'); hideTip(); },
    onpointermove: slide, onpointerup: drop, onpointercancel: drop });
  return knob;
}

function drawChart(list, held) {
  const box = main.querySelector('.scroll');
  const axis = main.querySelector('.yaxis');
  const knob = main.querySelector('.knob');
  const { n, dir } = S.bet;
  const { get, show: showValue } = stat();
  const H = showValue ? 160 : wide.matches ? 320 : 260, top = 16, bottom = H - 32, axisW = showValue ? 34 : 54;
  const avail = box.parentElement.clientWidth - axisW;
  const step = Math.min(90, Math.max(avail > 700 ? 10 : 14, avail / list.length)); // au doigt, il faut des pastilles plus espacées
  const roomy = step >= 25 && !showValue; // assez de place pour écrire la valeur dans la pastille
  const radius = roomy ? 12 : Math.min(6.5, step * 0.46);
  const W = Math.max(avail, step * list.length);
  // La ligne passe entre deux valeurs : une pastille n'est jamais dessus.
  const limit = dir === 'over' ? n - 0.5 : n + 0.5;
  const values = list.map(get);
  // Les grandes valeurs (pourcentages, minutes) ne partent pas de zéro, pour rester lisibles.
  const low = Math.min(...values, n);
  const peak = showValue ? 1 : Math.max(...values, n + 1, 3);
  const span = low > 25 ? peak - low + 5 : peak;
  const tick = held?.tick || [1, 2, 5, 10, 20, 50].find((t) => span / t <= 5) || 100;
  const min = held?.min ?? (low > 25 ? Math.max(0, Math.floor((low - 2) / tick) * tick) : 0);
  const max = held?.max ?? Math.ceil(peak / tick) * tick;
  const y = (v) => bottom - ((v - min + 0.5) / (max - min + 1)) * (bottom - top);
  const x = (i) => step * (i + 0.5);

  // Même graphique qu'avant (seul le seuil a bougé) : on garde le défilement et la ligne glisse.
  const key = [S.sport, S.player.id, S.period, S.bet.stat, JSON.stringify(S.filters), W].join('|');
  const before = chart?.key === key ? chart : null;
  const scrolled = before ? before.left : W;
  const svg = s('svg', { class: before ? null : 'fresh', width: W, height: H, tabindex: 0, role: 'img', 'aria-label': `${betName()} : ${list.filter(passes).length} matchs réussis sur ${list.length}. Flèches gauche et droite pour parcourir, détail dans la liste.` });
  const band = s('rect', { class: 'hover', y: top, width: step, height: bottom - top, rx: 6, visibility: 'hidden' });
  svg.append(s('rect', { class: 'zone', x: 0, width: W, y: dir === 'over' ? 0 : y(limit), height: Math.max(0, dir === 'over' ? y(limit) : bottom - y(limit)) }), band);
  axis.setAttribute('width', axisW);
  axis.setAttribute('height', H);
  axis.replaceChildren();
  if (!showValue) {
    for (let v = min; v <= max; v += tick) {
      svg.append(s('line', { class: 'grid', x1: 0, x2: W, y1: y(v), y2: y(v) }));
      if (Math.abs(y(v) - y(limit)) > 20) axis.append(s('text', { x: axisW - 10, y: y(v) + 4, 'text-anchor': 'end' }, String(v)));
    }
    const label = `${n}${dir === 'over' ? '+' : '−'}`;
    if (knob) {
      knob.textContent = label;
      knob.style.top = `${y(limit)}px`;
      knob.setAttribute('aria-valuenow', n);
      knob.setAttribute('aria-valuetext', betName());
    } else axis.append(s('text', { class: 'th', x: axisW - 10, y: y(limit) + 4, 'text-anchor': 'end' }, label));
  } else {
    [['✓', 1], ['✗', 0]].forEach(([t, v]) => axis.append(s('text', { class: 'th', x: axisW - 10, y: y(v) + 5, 'text-anchor': 'end' }, t)));
  }

  let month = '', labelX = -99;
  const late = (i) => (before ? null : `animation-delay:${Math.round((i / list.length) * 350)}ms`);
  list.forEach((g, i) => {
    const m = sport().month(g);
    if (step >= 26) svg.append(s('text', { class: 'opp', x: x(i), y: H - 12, 'text-anchor': 'middle' }, sport().axisLabel(g)));
    else if (m !== month) {
      if (x(i) - labelX > 38 && W - x(i) > 24) { svg.append(s('text', { x: x(i) - 5, y: H - 12 }, m)); labelX = x(i); }
      month = m;
    }
    svg.append(s('line', { class: `stem ${passes(g) ? 'ok' : 'ko'}-s`, style: late(i), x1: x(i), x2: x(i), y1: y(limit), y2: y(get(g)) }));
  });
  const line = s('line', { class: 'limit', x1: 0, x2: W, y1: y(limit), y2: y(limit) });
  svg.append(line);
  list.forEach((g, i) => {
    svg.append(s('circle', { class: `pt ${roomy ? 'full ' : ''}${passes(g) ? 'ok' : 'ko'}-f`, style: late(i), cx: x(i), cy: y(get(g)), r: radius }));
    if (roomy) svg.append(s('text', { class: 'in', style: late(i), x: x(i), y: y(get(g)) + 4, 'text-anchor': 'middle' }, String(get(g))));
  });
  if (before && !held && !calm.matches && before.line !== y(limit) && before.min === min && before.max === max) {
    const from = before.line - y(limit), how = { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' };
    line.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], how);
    knob?.animate([{ transform: `translateY(calc(-50% + ${from}px))` }, { transform: 'translateY(-50%)' }], how);
  }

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
  const mine = { key, left: scrolled, line: y(limit), min, max, tick, top, bottom };
  chart = mine;
  box.replaceChildren(svg);
  box.scrollLeft = scrolled; // les matchs les plus récents d'abord
  box.onscroll = () => { mine.left = box.scrollLeft; if (at >= 0 && document.activeElement !== svg) clear(); };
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
const mark = (g, ok = passes(g)) => h('span', { class: `mark num ${ok ? 'ok' : 'ko'}`, role: 'img', 'aria-label': `${stat().fixed ? '' : `${stat().get(g)}, `}${ok ? 'passé' : 'raté'}` }, beadText(g, stat(), ok));
const th = (t, left) => h('th', { scope: 'col', class: left ? 'l' : null }, t);

function matchesView(list) {
  const rows = [...list].reverse();
  const shown = S.showAll ? rows : rows.slice(0, 15);
  const { columns, row, badge } = sport();
  const asRow = (g) => h('tr', null, h('td', { class: 'l' }, mark(g)), columns.map(([, fn, left]) => h('td', { class: left ? 'l' : null }, String(fn(g)))));
  // Sur téléphone, toucher un match déplie toutes ses stats.
  const asItem = (g) => {
    const [title, sub] = row(g);
    return h('details', { class: 'match', 'data-k': `m-${Number(g.date)}-${g.opp}` },
      h('summary', { class: 'item' }, badge(g), h('span', { class: 'txt' }, h('b', null, title), h('small', null, sub)), mark(g)),
      h('dl', null, columns.filter(([, , left]) => left !== true).map(([t, fn]) => h('div', null, h('dt', null, t), h('dd', null, String(fn(g)))))));
  };
  return h('section', { class: 'body', 'aria-label': 'Tous les matchs' },
    wide.matches
      ? h('div', { class: 'tablebox' }, h('table', null, h('thead', null, h('tr', null, th(stat().fixed ? '' : stat().chip, true), columns.map(([t, , left]) => th(t, left)))), h('tbody', null, shown.map(asRow))))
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
    c.failed > 0 && done === c.total && h('div', { class: 'card empty' }, `${c.failed > 1 ? `${c.failed} saisons n'ont pas pu être chargées` : 'Une saison n\'a pas pu être chargée'}, le total est incomplet.`, h('button', { type: 'button', class: 'primary', onclick: () => { S.career = null; loadCareer(); render(); } }, 'Réessayer')),
    done < c.total && h('p', { class: 'note', role: 'status' }, `Chargement ${done}/${c.total}`),
    seasons.length > 0 && (wide.matches
      ? h('div', { class: 'tablebox' }, h('table', null, h('thead', null, h('tr', null, th('Saison', true), th('Matchs'), th('Réussis'), th('Taux', true), cols.map(([t]) => th(t)))), h('tbody', null, total && line(total), seasons.map(line))))
      : h('div', { class: 'list' }, total && item(total), seasons.map(item))));
}

/* ---------- Feuille du bas ---------- */
const sheet = $('sheet'), finder = $('finder'), grab = $('grab');
let sheetView = null, sheetNow = null, sheetBack = null;
// keep : la feuille s'ouvre par-dessus la précédente, et « Retour » y ramène.
function openSheet(title, view, { tall = false, kind = '', keep = false } = {}) {
  sheetBack = keep && sheet.open && sheetNow?.kind !== kind ? { ...sheetNow, top: $('sheet-body').scrollTop, before: sheetBack } : null;
  sheetNow = { title, view, tall, kind };
  sheetView = view;
  sheet.classList.toggle('tall', tall);
  sheet.dataset.kind = kind;
  $('sheet-title').textContent = title;
  $('sheet-back').hidden = !sheetBack;
  $('sheet-body').replaceChildren();
  sheet.classList.remove('scrolled', 'stuck');
  spot = '';
  swap($('sheet-body'), view());
  sheet.style.transform = '';
  leaving?.cancel();
  if (!sheet.open) sheet.showModal();
  $('sheet-body').scrollTop = 0;
}
const freeToast = (d) => { if (!d.open && d.contains($('toast'))) document.body.append($('toast')); };
function closeDialogs() { leaving?.cancel(); [sheet, finder].forEach((d) => { if (d.open) d.close(); freeToast(d); }); }
// Fermeture par l'utilisateur : la feuille redescend au lieu de disparaître d'un coup.
let leaving = null;
function dismiss() {
  if (leaving || !sheet.open) return;
  if (calm.matches || document.hidden) { sheet.close(); return; }
  const now = getComputedStyle(sheet).transform, timing = { duration: 240, easing: 'cubic-bezier(.4, 0, .7, .2)', fill: 'forwards' };
  const moves = [sheet.animate(wide.matches ? { opacity: [1, 0] } : { transform: [now === 'none' ? 'translateY(0)' : now, 'translateY(100%)'] }, timing)];
  try { moves.push(sheet.animate({ opacity: [1, 0] }, { ...timing, pseudoElement: '::backdrop' })); } catch { /* fond non animé sur ce navigateur */ }
  const timer = setTimeout(() => { leaving?.cancel(); sheet.close(); }, 235);
  leaving = { cancel() { clearTimeout(timer); moves.forEach((m) => m.cancel()); leaving = null; } };
}
[sheet, finder].forEach((d) => d.addEventListener('close', () => freeToast(d)));
sheet.addEventListener('close', () => { if (!sheet.open) { sheetView = null; sheetBack = null; sheet.style.transform = ''; } });
[sheet, finder].forEach((d) => d.addEventListener('click', (e) => {
  if (e.target !== d) return; // clic sur le fond
  const r = d.getBoundingClientRect();
  if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) { if (d === sheet) dismiss(); else d.close(); }
}));
$('sheet-body').addEventListener('scroll', (e) => { sheet.classList.toggle('scrolled', e.target.scrollTop > 110); spy(); }, { passive: true });

/* Longue fiche : une barre qui reste en haut mène droit à chaque partie, et dit où on en est. */
const SHORT = { 'Qui va gagner ?': 'Vainqueur', 'Points du match': 'Points', 'Buts du match': 'Buts', 'Combiné du match': 'Combiné', 'Qui joue ?': 'Absents', 'Over les plus probables': 'Over', 'Qui passe sa ligne ?': 'Lignes', 'Duel de joueurs': 'Duel', 'Au-dessus ou en dessous d\'habitude': 'En hausse',
  'Profils qui devraient ressortir': 'Profils', 'Paris les plus probables': 'Paris', 'Paris proposés avant le match': 'Proposés', 'Le match attendu': 'Attendu', 'Handicap en jeux': 'Handicap', 'Les meilleurs pour l\'instant': 'Meilleurs', 'Les meilleurs': 'Meilleurs', 'Mes paris sur ce match': 'Mes paris', 'Chances en direct': 'Chances', 'Paris proposés par le site': 'Proposés', 'Score par quart-temps': 'Score', 'Score par tiers-temps': 'Score', 'Score par mi-temps': 'Score', 'Les deux équipes marquent ?': 'Scores', 'Composition probable': 'Équipes', 'Composition officielle': 'Équipes', 'Buts et cartons rouges': 'Les buts', 'Buteurs les plus probables': 'Buteurs' };
let spot = '', aim = ''; // la partie affichée, celle qu'on vient de toucher
for (const how of ['pointerdown', 'wheel']) $('sheet-body').addEventListener(how, () => { aim = ''; }, { passive: true });
function jumps(parts) {
  const names = parts.flatMap((el) => {
    const title = el.querySelector?.(':scope > h2, :scope > .line > h2')?.textContent.replaceAll('\u00a0', ' ');
    if (!title) return [];
    el.dataset.jump = SHORT[title] || title;
    return el.dataset.jump;
  });
  if (names.length < 4) return null;
  if (!names.includes(spot)) spot = names[0];
  return h('nav', { class: 'jumps', 'data-k': 'jumps', 'aria-label': 'Aller à' }, h('div', { class: 'scrollx', 'data-rail': 'jumps' },
    names.map((name) => h('button', { type: 'button', class: 'chip', 'data-k': `j-${name}`, 'aria-current': name === spot ? 'true' : null, onclick: () => jump(name) }, name))));
}
const partOf = (name) => [...$('sheet-body').children].find((el) => el.dataset.jump === name);
function jump(name) {
  const body = $('sheet-body'), bar = body.querySelector('.jumps'), part = partOf(name);
  aim = name;
  if (part) body.scrollTo({ top: body.scrollTop + part.getBoundingClientRect().top - grab.getBoundingClientRect().bottom - bar.offsetHeight - 4, behavior: calm.matches ? 'instant' : 'smooth' });
  spy(); // déjà tout en bas : rien ne défile
}
function spy() {
  const body = $('sheet-body'), bar = body.querySelector('.jumps');
  if (!bar) return;
  const { top, bottom } = bar.getBoundingClientRect(), all = [...body.children].filter((el) => el.dataset.jump);
  sheet.classList.toggle('stuck', top <= grab.getBoundingClientRect().bottom + 1);
  const name = (body.scrollTop + body.clientHeight > body.scrollHeight - 4 ? partOf(aim) || all.at(-1) : all.findLast((el) => el.getBoundingClientRect().top < bottom + 60) || all[0])?.dataset.jump;
  if (!name || name === spot) return;
  spot = name;
  const rail = bar.firstElementChild;
  for (const b of rail.children) { if (b.dataset.k === `j-${name}`) { b.setAttribute('aria-current', 'true'); rail.scrollTo({ left: b.offsetLeft - (rail.clientWidth - b.offsetWidth) / 2, behavior: calm.matches ? 'instant' : 'smooth' }); } else b.removeAttribute('aria-current'); }
}
$('sheet-ok').addEventListener('click', dismiss);
sheet.addEventListener('cancel', (e) => { e.preventDefault(); dismiss(); }); // touche Échap
$('sheet-back').addEventListener('click', () => {
  const { title, view, tall, kind, top, before } = sheetBack;
  openSheet(title, view, { tall, kind });
  sheetBack = before;
  $('sheet-back').hidden = !before;
  $('sheet-body').scrollTop = top;
});
// Sur iPhone, toucher un bouton ne quitte pas le champ en cours de saisie : on le fait ici.
sheet.addEventListener('click', (e) => { const el = document.activeElement; if (e.target.closest('button') && el?.matches('input[type="text"]')) el.blur(); }, true);
// Glisser vers le bas pour fermer.
let from = null, last = null, speed = 0;
grab.addEventListener('pointerdown', (e) => { if (!wide.matches && !e.target.closest('button')) { from = e.clientY; last = { y: from, t: e.timeStamp }; speed = 0; grab.setPointerCapture(e.pointerId); } });
grab.addEventListener('pointermove', (e) => {
  if (from == null) return;
  if (e.timeStamp > last.t) { speed = (e.clientY - last.y) / (e.timeStamp - last.t); last = { y: e.clientY, t: e.timeStamp }; }
  sheet.style.transform = `translateY(${Math.max(0, e.clientY - from)}px)`;
});
['pointerup', 'pointercancel'].forEach((t) => grab.addEventListener(t, (e) => {
  if (from == null) return;
  const gone = e.clientY - from, now = sheet.style.transform;
  from = null;
  if (t === 'pointerup' && (gone > 110 || (gone > 20 && speed > 0.5))) { dismiss(); return; } // tirée assez bas, ou d'un geste vif
  sheet.style.transform = '';
  if (now && !calm.matches) sheet.animate({ transform: [now, 'translateY(0)'] }, { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}));

/* ---------- Recherche, dans tous les sports à la fois ---------- */
const input = $('q'), results = $('results');
let options = [], picked = -1, timer, abort;

// Choisir un joueur pour un autre écran (duel) : { sport, test, list, title, run }.
let picking = null;
const choose = (key, p, bet) => { if (!picking) { visit(key, p, bet); return; } const { run } = picking; finder.close(); run(p); };
function openFinder(why) {
  picking = why?.run ? why : null;
  input.value = '';
  input.placeholder = picking?.title || 'Joueur, équipe ou pari';
  showRecents();
  finder.showModal();
  input.focus();
}
finder.addEventListener('close', () => { if (finder.open) return; clearTimeout(timer); abort?.abort(); });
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
    o.p ? avatar(o.p) : o.badge?.(), h('span', { class: 'txt' }, h('b', null, o.title), o.sub && h('small', null, o.sub)), chevron());
  const nodes = groups.filter(([, list]) => list.length).flatMap(([title, list]) => [
    ...(title ? [h('h3', { role: 'presentation' }, title)] : []),
    h('div', { class: 'list', role: 'group', 'aria-label': title || 'Résultats' }, list.map(option)),
  ]);
  if (note) nodes.push(h('p', { class: 'empty', role: 'status' }, note));
  results.replaceChildren(...nodes);
}
const sportsFirst = () => (picking ? [picking.sport] : [S.sport, ...Object.keys(SPORTS).filter((k) => k !== S.sport)]);
const starCount = () => Object.values(SPORTS).filter((x) => x.stars()).length;
let starsShown = 0;
function showRecents() {
  const groups = sportsFirst().map((key) => [`${TABS[key]}, vus récemment`, recentsOf(key).filter((p) => !picking || picking.test(p)).slice(0, 5).map((p) => ({ p, title: p.name, sub: p.team, run: () => choose(key, p) }))]);
  if (picking) { listOptions([...groups, ['Les mieux classés', picking.list.map((p) => ({ p, title: p.name, sub: p.team, run: () => choose(picking.sport, p) }))]], ''); return; }
  listOptions(groups, '');
  const ideas = sportsFirst().flatMap((key) => SPORTS[key].examples);
  results.prepend(h('h3', null, 'Tape un nom, ou directement un pari'), h('div', { class: 'scrollx' }, ideas.map((t) => h('button', { type: 'button', class: 'pill', onclick: () => { input.value = t; input.dispatchEvent(new Event('input')); input.focus(); } }, t))));
  starsShown = starCount();
  results.append(...sportsFirst().filter((key) => SPORTS[key].stars()).flatMap((key) => [h('h3', null, `${TABS[key]}, ${SPORTS[key].starsTitle.toLowerCase()}`),
    h('div', { class: 'scrollx heads' }, SPORTS[key].stars().map((p) => h('button', { type: 'button', class: 'head', 'aria-label': p.name, onclick: () => visit(key, p, p.bet) }, avatar({ ...p, s: key }), h('span', null, tail(p.name)))))]));
}

async function lookup(keys, parsed) {
  abort = new AbortController();
  const { signal } = abort;
  const found = new Map(), failed = [], teams = new Map(); // les équipes, avant les joueurs
  const paint = () => {
    if (signal.aborted) return;
    const groups = keys.filter((key) => found.has(key) || teams.has(key)).map((key) => [TABS[key], [...(teams.get(key) || []), ...(found.get(key) || []).slice(0, keys.length > 1 ? 5 : 10).map((p) => ({
      p, title: p.name, sub: [p.team, parsed[key].bet && betName(parsed[key].bet, key)].filter(Boolean).join(' · '), run: () => choose(key, p, parsed[key].bet),
    }))]]);
    let note = '';
    if (!groups.some(([, l]) => l.length)) {
      if (found.size + failed.length < keys.length) note = 'Recherche…';
      else if (failed.length) note = navigator.onLine ? 'La recherche a échoué, réessaie.' : 'Tu es hors ligne.';
      else note = `Rien trouvé pour « ${parsed[keys[0]].name} ».`;
    }
    listOptions(groups, note);
  };
  paint();
  keys.forEach((key) => { if (!parsed[key].bet && !picking) SPORTS[key].squads?.(parsed[key].name).then((l) => { if (l.length) { teams.set(key, l.slice(0, 4)); paint(); } }, () => {}); });
  await Promise.all(keys.map(async (key) => {
    try { const list = await SPORTS[key].search(parsed[key].name, signal); found.set(key, picking ? list.filter(picking.test) : list); } catch { failed.push(key); }
    paint();
  }));
}

input.addEventListener('input', () => {
  clearTimeout(timer);
  abort?.abort();
  options = []; // « Entrée » ne doit pas ouvrir un joueur de la liste d'avant
  picked = -1;
  const raw = input.value;
  if (!raw.trim()) { showRecents(); return; }
  const parsed = Object.fromEntries(Object.keys(SPORTS).map((key) => [key, parseQuery(raw, key)]));
  const here = parsed[S.sport];
  if (!picking && !here.name && here.bet && S.player?.name && Object.hasOwn(stats(), here.bet.stat)) {
    listOptions([['', [{ title: betName(here.bet), sub: `Appliquer à ${S.player.name}`, run: () => { closeDialogs(); S.bet = here.bet; fit(); render(); } }]]]);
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
  if (e.key === 'Enter') { e.preventDefault(); const hit = options[picked < 0 && input.value.trim() ? 0 : picked]; if (hit) hit.run(); else input.blur(); }
});
results.addEventListener('touchmove', () => { if (document.activeElement === input) input.blur(); }, { passive: true }); // faire défiler range le clavier

/* ---------- Démarrage ---------- */
$('back').addEventListener('click', goBack);
$('home').addEventListener('click', (e) => { e.preventDefault(); goTab('accueil'); });
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => goTab(b.dataset.tab !== 'sports' ? b.dataset.tab : SPORTS[S.root] ? S.root : S.sport)));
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
  const asked = q.get('s') || (id ? 'nba' : 'accueil');
  if (!/^((atp|wta):[a-z0-9-]+|\d+)$/.test(id || '') || !Object.hasOwn(SPORTS, asked)) {
    Object.assign(S, { root: Object.hasOwn(TABS, asked) ? asked : 'accueil', token: S.token + 1, player: null, error: null, busy: false });
    if (SPORTS[S.root]) setSport(S.root);
    render();
    scrollTo({ top: S.rootY, behavior: 'instant' });
    const { again } = S; // on venait de la fiche d'un match : on la rouvre
    S.again = null;
    again?.();
    if (q.has('pari')) PARIS.receive(q.get('pari')); // lien envoyé par quelqu'un
    return;
  }
  setSport(asked);
  S.root = Object.hasOwn(TABS, history.state?.from || '') ? history.state.from : asked;
  const { stats: known, firstBet } = SPORTS[asked];
  const chosen = Object.hasOwn(known, q.get('stat')) ? q.get('stat') : firstBet.stat;
  const raw = Number(q.get('n') || NaN);
  const n = known[chosen].fixed ?? (Number.isInteger(raw) && raw >= 0 && raw <= MAX_N ? raw : known[chosen].def);
  openPlayer(id, { stat: chosen, n, dir: q.get('sens') === 'under' && !known[chosen].fixed ? 'under' : 'over' }, q.get('p'), recentsOf(asked).find((p) => p.id === id));
}
history.scrollRestoration = 'manual';
addEventListener('popstate', (e) => { backAt = 0; clearTimeout(lateAt); late = null; if (e.hasUAVisualTransition) fromHash(); else move(S.player ? 'pop' : 'push', fromHash); });
darkMode.addEventListener('change', render);
// Scores en direct tant que l'écran est ouvert.
const tick = () => {
  if (document.hidden || finder.open) return;
  const here = SPORTS[S.root] ? [SPORTS[S.player ? S.sport : S.root]] : Object.values(SPORTS); // Suivis et Paris : tous les sports
  here.forEach((x) => x.tick?.());
  redraw();
  if (S.player?.name && !S.busy && Date.now() - S.at > 12e5) { S.at = Date.now(); renew(true); } // fiche restée ouverte : le match de la nuit s'ajoute
};
setInterval(tick, 26e3);
document.addEventListener('visibilitychange', tick); // au retour dans l'appli
wide.addEventListener('change', render);
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; hideTip(); if (main.querySelector('.scroll')) drawChart(visible()); } });
// En descendant, la barre du bas se réduit pour laisser la place au contenu ; elle revient dès qu'on remonte.
let lastY = 0, going = 0;
addEventListener('scroll', () => {
  hideTip();
  const y = Math.max(0, scrollY), by = y - lastY;
  document.body.classList.toggle('scrolled', y > (S.player ? 150 : 72));
  going = Math.sign(by) === Math.sign(going) ? going + by : by;
  lastY = y;
  if (y < 120 || going < -24) document.body.classList.remove('compact');
  else if (going > 60) document.body.classList.add('compact');
}, { passive: true });
fromHash();
PARIS.refresh();
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('ready'))); // pas d'animation au tout premier affichage

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const sw = navigator.serviceWorker, first = !sw.controller;
  let newer = false, asked = Date.now();
  sw.register('sw.js').catch(() => { /* le site marche aussi sans mode hors ligne */ });
  sw.addEventListener('controllerchange', () => { newer = !first; });
  // Nouvelle version publiée : elle se charge toute seule au retour dans l'appli, sur le même écran.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (newer && !document.querySelector('dialog[open]')) { location.reload(); return; }
    if (Date.now() - asked > 18e5) { asked = Date.now(); sw.getRegistration().then((r) => r?.update()).catch(() => {}); }
  });
}
