'use strict';
/* Partie NBA : données ESPN. Chaque sport fournit le même objet, utilisé par app.js. */
const SPORTS = {};

{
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
  dd: { chip: 'Double-double', one: 'catégorie à 10+', many: 'catégories à 10+', fixed: 2, title: 'Catégories à 10 ou +', get: tens },
  td: { chip: 'Triple-double', one: 'catégorie à 10+', many: 'catégories à 10+', fixed: 3, title: 'Catégories à 10 ou +', get: tens },
  fgm: { chip: 'Tirs réussis', one: 'tir réussi', many: 'tirs réussis', def: 5, get: (g) => g.fgm },
  fga: { chip: 'Tirs tentés', one: 'tir tenté', many: 'tirs tentés', def: 10, get: (g) => g.fga },
  tpa: { chip: '3 pts tentés', one: 'tir à 3 pts tenté', many: 'tirs à 3 pts tentés', def: 5, get: (g) => g.tpa },
  ftm: { chip: 'Lancers réussis', one: 'lancer réussi', many: 'lancers réussis', def: 3, get: (g) => g.ftm },
  to: { chip: 'Balles perdues', one: 'balle perdue', many: 'balles perdues', def: 3, get: (g) => g.to },
  pf: { chip: 'Fautes', one: 'faute', many: 'fautes', def: 3, get: (g) => g.pf },
  min: { chip: 'Minutes', one: 'minute', many: 'minutes', def: 30, get: (g) => g.min },
};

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
];
const NICKNAMES = { wemby: 'wembanyama', sga: 'gilgeous-alexander', shai: 'gilgeous-alexander', kd: 'kevin durant', bron: 'lebron james', steph: 'stephen curry', greek: 'giannis' };

const API = 'https://site.web.api.espn.com/apis';
const ATHLETES = `${API}/common/v3/sports/basketball/nba/athletes`;

const now = new Date();
const CURRENT = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();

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
  return [...found.values()].slice(0, 10).map((p) => ({ ...p, photo: face(p.id) }));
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
  games.forEach((g, i) => { g.tired = i > 0 && g.date - games[i - 1].date < 36 * 36e5; }); // a joué la veille
  return { season, seasons, games };
}

/* ---------- Équipes, matchs du jour, meilleurs joueurs ---------- */
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const face = (id) => `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=350&h=254`;
const teamLogo = (abbr, dark) => `https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500${dark ? '-dark' : ''}/${abbr.toLowerCase()}.png&w=160&h=160&transparent=true`;
const POSITIONS = { G: 'arrière', F: 'ailier', C: 'pivot', PG: 'meneur', SG: 'arrière', SF: 'ailier', PF: 'ailier fort', GF: 'arrière-ailier', FC: 'ailier-pivot' };
const INJURIES = { out: 'Absent', 'day-to-day': 'Incertain', questionable: 'Incertain', doubtful: 'Peu probable', suspension: 'Suspendu', 'injured reserve': 'Absent' };
const injury = (list) => INJURIES[(list?.[0]?.status || '').toLowerCase()] || null;
// Une couleur trop claire (jaune, blanc) laisse la place à la seconde couleur de l'équipe.
const teamInk = (team) => {
  const ok = (c) => /^[0-9a-f]{6}$/i.test(c || '');
  if (!ok(team?.color)) return '2a313c';
  return luminance(team.color) > 0.3 && ok(team.alternateColor) && luminance(team.alternateColor) < 0.3 ? team.alternateColor : team.color;
};

async function loadDay() {
  const data = await getJSON(`${SITE}/scoreboard`);
  return (data.events || []).map((e) => {
    const side = (where) => {
      const c = e.competitions[0].competitors.find((x) => x.homeAway === where);
      return { id: c.team.id, abbr: c.team.abbreviation, name: c.team.shortDisplayName || c.team.displayName, color: teamInk(c.team), score: Number(c.score) || 0, record: c.records?.[0]?.summary || '' };
    };
    const { type, period, displayClock } = e.status;
    const odds = e.competitions[0].odds?.find((o) => o?.overUnder);
    const late = { STATUS_HALFTIME: 'Mi-temps', STATUS_POSTPONED: 'Reporté', STATUS_CANCELED: 'Annulé' }[type.name];
    return {
      id: e.id, date: new Date(e.date), state: type.state, home: side('home'), away: side('away'), line: odds?.overUnder || null, spread: odds?.spread || 0,
      note: late || (type.state === 'in' ? `${period > 4 ? 'Prol.' : `QT${period}`} ${displayClock}` : type.state === 'post' ? 'Terminé' : ''),
    };
  });
}
const day = () => live('nba-jour', 45e3, loadDay);

const TOPS = { pts: ['offensive', 'avgPoints'], reb: ['general', 'avgRebounds'], ast: ['offensive', 'avgAssists'], tpm: ['offensive', 'avgThreePointFieldGoalsMade'], stl: ['defensive', 'avgSteals'], blk: ['defensive', 'avgBlocks'] };
async function loadTops(k) {
  const [group, name] = TOPS[k];
  const data = await getJSON(`${API}/common/v3/sports/basketball/nba/statistics/byathlete?isqualified=true&limit=12&sort=${group}.${name}:desc`);
  const at = data.categories.find((c) => c.name === group).names.indexOf(name);
  return data.athletes.map(({ athlete: a, categories }) => ({
    id: a.id, name: a.displayName, color: teamInk(a.teams?.[0]), photo: face(a.id), team: a.teams?.[0]?.displayName || a.teamName || '',
    value: Number(categories.find((c) => c.name === group).totals[at]),
  }));
}

// L'effectif d'une équipe, des plus gros marqueurs aux autres.
async function loadTeam(team) {
  const [roster, stats] = await Promise.allSettled([getJSON(`${SITE}/teams/${team.id}/roster`), getJSON(`${SITE}/teams/${team.id}/athletes/statistics`)]);
  if (roster.status === 'rejected') throw roster.reason;
  const means = new Map();
  for (const l of stats.value?.results?.[0]?.leaders || []) {
    const all = Object.fromEntries((l.statistics || []).flatMap((c) => c.stats || []).map((x) => [x.name, x.value]));
    means.set(l.athlete.id, { pts: all.avgPoints || 0, reb: all.avgRebounds || 0, ast: all.avgAssists || 0, min: all.avgMinutes || 0 });
  }
  return roster.value.athletes.map((a) => ({
    id: a.id, name: a.displayName, color: team.color, photo: face(a.id), team: team.name, out: injury(a.injuries), pos: POSITIONS[a.position?.abbreviation] || '', mean: means.get(a.id),
  })).sort((a, b) => (b.mean?.pts ?? -1) - (a.mean?.pts ?? -1));
}

const logoImg = (abbr, dark) => h('img', { alt: '', src: teamLogo(abbr, dark), onload: (e) => e.target.parentElement?.classList.add('has'), onerror: (e) => e.target.remove() });
const teamBadge = (abbr, dark = darkMode.matches) => h('span', { class: 'crest', 'aria-hidden': 'true' }, abbr, logoImg(abbr, dark));

function gameCard(g) {
  const side = (t) => h('span', { class: 'g-side' }, teamBadge(t.abbr, true), h('b', null, t.name), h('small', null, t.record));
  const middle = g.state === 'pre' && !g.note ? [h('b', { class: 'num' }, hour(g.date)), h('small', null, dayWord(g.date))]
    : [g.state !== 'pre' && h('b', { class: 'num' }, `${g.away.score} - ${g.home.score}`), h('small', { class: g.state === 'in' ? 'onair' : null }, g.note)];
  return h('button', { type: 'button', class: 'game', style: `--a:${deep(g.away.color)};--b:${deep(g.home.color)}`, 'data-k': `game-${g.id}`,
    'aria-label': `${g.away.name} chez ${g.home.name}, ${g.state === 'pre' && !g.note ? `${dayWord(g.date)} ${hour(g.date)}` : `${g.away.score} à ${g.home.score}, ${g.note}`}`, onclick: () => openGame(g) },
  side(g.away), h('span', { class: 'g-mid' }, middle), side(g.home), h('span', { class: 'g-more' }, 'Voir l\'analyse', chevron()));
}

/* ---------- Analyse d'un match ---------- */
// Les 30 équipes : ce qu'elles font (own) et ce que leurs adversaires font contre elles (opp).
async function loadLeague() {
  const data = await getJSON(`${API}/common/v3/sports/basketball/nba/statistics/byteam?limit=30`);
  const names = Object.fromEntries(data.categories.filter((c) => c.names).map((c) => [c.name, c.names]));
  const read = (cats, split) => {
    const v = Object.fromEntries(cats.filter((c) => c.splitId === split).flatMap((c) => names[c.name].map((n, i) => [n, c.values[i]])));
    return {
      pts: v.avgPoints, reb: v.avgRebounds, ast: v.avgAssists, tpm: v.avgThreePointFieldGoalsMade, stl: v.avgSteals, blk: v.avgBlocks, pra: v.avgPoints + v.avgRebounds + v.avgAssists,
      pace: v.avgFieldGoalsAttempted + 0.44 * v.avgFreeThrowsAttempted - v.avgOffensiveRebounds + v.avgTurnovers,
    };
  };
  return Object.fromEntries(data.teams.map((t) => [t.team.id, { own: read(t.categories, '0'), opp: read(t.categories, '900') }]));
}
const leagueMean = (league, side, k) => { const all = Object.values(league); return all.reduce((a, t) => a + t[side][k], 0) / all.length; };
// 1 = la plus grande valeur des 30 équipes.
const rankOf = (league, id, side, k) => 1 + Object.values(league).filter((t) => t[side][k] > league[id][side][k]).length;

async function loadResults(team, until) {
  const data = await getJSON(`${SITE}/teams/${team.id}/schedule?season=${CURRENT}`);
  return data.events.filter((e) => e.competitions[0].status.type.completed && new Date(e.date) < until).map((e) => {
    const both = e.competitions[0].competitors, us = both.find((c) => c.team.id === team.id), them = both.find((c) => c.team.id !== team.id);
    return { date: new Date(e.date), opp: them.team.id, us: Number(us.score?.value), them: Number(them.score?.value) };
  }).filter((r) => r.us && r.them).sort((a, b) => a.date - b.date);
}

const GONE = ['Absent', 'Suspendu'];
async function loadMatch(g) {
  const sides = [g.away, g.home];
  const [league, rosters, results] = await Promise.all([loadLeague(), Promise.all(sides.map(loadTeam)), Promise.all(sides.map((t) => loadResults(t, g.date)))]);
  sides.forEach((t, i) => stock.set(`nba-equipe-${t.id}`, { at: Date.now(), value: rosters[i] }));
  const likely = rosters.flatMap((list, side) => list.filter((p) => p.mean?.min >= 16 && !GONE.includes(p.out)).map((p) => ({ ...p, side })));
  const logs = await Promise.allSettled(likely.map((p) => loadSeason(p.id, CURRENT)));
  if (likely.length && logs.every((l) => l.status === 'rejected')) throw logs[0].reason;
  const players = likely.map((p, i) => ({ ...p, games: (logs[i].value?.games || []).filter((x) => x.date < g.date) }));
  return { league, results, players, out: rosters.map((list) => list.filter((p) => p.out && p.mean?.min >= 14)) };
}

/* Chance de dépasser un seuil. Réglages choisis en rejouant les 453 premiers matchs de 2026-27 :
   moyenne pondérée (un match compte moitié moins tous les 10 matchs), corrigée de la moitié de l'écart
   de la défense adverse avec la ligue, puis loi binomiale négative. La défense par poste a été essayée :
   elle dégradait les prévisions. typ = variance habituelle pour une moyenne donnée. */
const LINES = {
  pts: { step: 5, from: 10, typ: (m) => 1.9 * m + 8 }, reb: { step: 1, from: 4, typ: (m) => 1.4 * m + 0.3 }, ast: { step: 1, from: 3, typ: (m) => 1.35 * m + 0.2 },
  tpm: { step: 1, from: 1, typ: (m) => 1.05 * m + 0.15 }, pra: { step: 5, from: 15, typ: (m) => 2 * m + 10 },
};
const CEILING = { 0.8: 0.92, 0.65: 0.8, 0.5: 0.65 };
function forecast(games, k, factor = 1) {
  const x = games.map(STATS[k].get), n = x.length;
  let sum = 0, weight = 0;
  x.forEach((v, i) => { const w = 0.5 ** ((n - 1 - i) / 10); sum += w * v; weight += w; });
  const flat = x.reduce((a, b) => a + b, 0) / n, own = x.reduce((a, v) => a + (v - flat) ** 2, 0) / Math.max(1, n - 1);
  const mean = (sum / weight) * (1 + (factor - 1) / 2);
  return { mean, spread: ((n * own + 8 * LINES[k].typ(flat)) / (n + 8)) * (1 + 1 / n) };
}
function chance({ mean, spread }, n) {
  if (mean <= 0) return 0;
  const r = (mean * mean) / (Math.max(spread, mean * 1.02) - mean), q = r / (r + mean);
  let p = q ** r, below = 0;
  for (let i = 0; i < n; i += 1) { below += p; p *= ((i + r) / (i + 1)) * (1 - q); }
  return Math.min(1, Math.max(0, 1 - below));
}
// Le plus haut seuil qui garde au moins la chance demandée ; s'il est presque certain, il n'a pas d'intérêt.
function bestLine(p, k, floor, factor) {
  const f = forecast(p.games, k, factor), { step, from } = LINES[k];
  let best = null;
  for (let n = from; n <= 80; n += step) { const c = chance(f, n); if (c < floor) break; best = { p, k, n, chance: c }; }
  return best && best.chance <= CEILING[floor] && { ...best, hits: p.games.filter((x) => STATS[k].get(x) >= best.n).length };
}
const regular = (p) => p.games.length >= 8 && p.games.slice(-10).reduce((a, x) => a + x.min, 0) / Math.min(10, p.games.length) >= 20;

// Points attendus : la ligne des bookmakers quand elle existe (mon calcul ne fait pas mieux), sinon l'attaque et la défense des deux équipes.
function expected(g, m) {
  if (g.line) return { total: g.line, away: (g.line + g.spread) / 2, home: (g.line - g.spread) / 2, book: true };
  const mu = leagueMean(m.league, 'own', 'pts');
  const form = (list, get) => { let sum = 10 * mu, weight = 10; list.forEach((r, i) => { const w = 0.5 ** ((list.length - 1 - i) / 8); sum += w * get(r); weight += w; }); return sum / weight; };
  const [a, b] = m.results, us = (r) => r.us, them = (r) => r.them;
  const away = form(a, us) + form(b, them) - mu, home = form(b, us) + form(a, them) - mu;
  return { total: away + home, away, home, book: false };
}
const above = (center, sd, n) => { // P(points >= n), loi normale
  const z = Math.abs((n - 0.5 - center) / sd) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const tail = (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z)) / 2;
  return n - 0.5 >= center ? tail : 1 - tail;
};

const percent = (v) => `${Math.min(99, Math.max(1, Math.round(v * 100)))} %`;
const surname = (name) => name.split(' ').slice(1).join(' ') || name;
const several = (t) => /s$/.test(t.name); // les Knicks, le Heat
const nth = (n) => (n === 1 ? 'le' : `${n}e`);
const choice = { total: 'both', kind: 'all', level: 0.8, more: false };
const pick = (k, v) => () => { choice[k] = v; if (k !== 'more') choice.more = false; redraw(); };

function totalCard(g, m) {
  const e = expected(g, m), center = { both: e.total, away: e.away, home: e.home }[choice.total], sd = choice.total === 'both' ? 18 : 11.5;
  const mid = Math.round(center / 5) * 5, marks = [-20, -15, -10, -5, 0, 5, 10, 15, 20].map((d) => mid + d);
  const over = (list) => { const ten = list.slice(-10); return `${ten.filter((r) => r.us + r.them > e.total).length}/${ten.length}`; };
  const met = m.results[0].filter((r) => r.opp === g.home.id);
  const team = (t, v) => h('div', { class: 'x-team' }, teamBadge(t.abbr), h('b', { class: 'num' }, String(Math.round(v))), h('small', null, t.name));
  return h('section', { class: 'card stack' },
    h('h2', null, 'Points du match'),
    h('div', { class: 'x-score' }, team(g.away, e.away), h('div', { class: 'x-mid' }, h('small', null, 'Total attendu'), h('b', { class: 'num' }, e.total.toLocaleString('fr-FR', { maximumFractionDigits: e.book ? 1 : 0 }))), team(g.home, e.home)),
    seg('Points de', [['both', 'Les deux'], ['away', g.away.name], ['home', g.home.name]], choice.total, (v) => pick('total', v)()),
    h('div', { class: 'scrollx ladder', 'data-rail': `x-${choice.total}` }, marks.map((n) => { const c = above(center, sd, n); return h('div', { class: 'rung' }, h('b', { class: 'num' }, `${n}+`), h('small', null, percent(c)), track(c * 100)); })),
    h('dl', { class: 'x-facts' },
      h('div', null, h('dt', null, `Plus de ${dec(e.total)} points, 10 derniers`), h('dd', null, `${g.away.name} ${over(m.results[0])}, ${g.home.name} ${over(m.results[1])}`)),
      met.length > 0 && h('div', null, h('dt', null, 'Déjà joué cette saison'), h('dd', null, met.map((r) => `${r.us}-${r.them}`).join(', ')))),
    h('p', { class: 'note' }, e.book ? 'Basé sur la ligne des bookmakers. Pile sur cette ligne, c\'est du 50/50.' : 'Estimé avec les scores des deux équipes : pas encore de ligne des bookmakers.'));
}

function absentCard(m) {
  const names = (test) => m.out.flat().filter((p) => test(p.out)).sort((a, b) => b.mean.pts - a.mean.pts).map((p) => `${p.name} (${p.team}, ${dec(p.mean.pts)} pts)`);
  const gone = names((o) => GONE.includes(o)), maybe = names((o) => !GONE.includes(o));
  if (!gone.length && !maybe.length) return null;
  return h('section', { class: 'card stack' }, h('h2', null, 'Absents et incertains'),
    gone.length > 0 && h('p', { class: 'x-out' }, h('span', { class: 'tag' }, 'Absents'), gone.join(', ')),
    maybe.length > 0 && h('p', { class: 'x-out' }, h('span', { class: 'tag' }, 'Incertains'), maybe.join(', ')));
}

function oversCard(g, m, open) {
  const foes = [g.home.id, g.away.id];
  const factor = (p, k) => m.league[foes[p.side]].opp[k] / leagueMean(m.league, 'opp', k);
  const kinds = choice.kind === 'all' ? Object.keys(LINES) : [choice.kind];
  const lines = m.players.filter(regular).map((p) => kinds.map((k) => bestLine(p, k, choice.level, factor(p, k))).filter(Boolean).sort((a, b) => b.chance - a.chance)[0]).filter(Boolean).sort((a, b) => b.chance - a.chance);
  const shown = choice.more ? lines : lines.slice(0, 6);
  return h('section', { class: 'card stack' }, h('h2', null, 'Over les plus probables'),
    seg('Risque', [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']], choice.level, (v) => pick('level', v)()),
    h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Stat', 'data-rail': 'x-kinds' }, [['all', 'Tout'], ...Object.keys(LINES).map((k) => [k, STATS[k].chip])].map(([k, t]) => h('button', { type: 'button', class: 'chip', 'data-k': `x-${k}`, 'aria-pressed': String(k === choice.kind), onclick: pick('kind', k) }, t))),
    lines.length ? h('div', { class: 'picks' }, shown.map((l) => h('button', { type: 'button', class: 'item', onclick: () => open(l.p, l.k, l.n) }, avatar(l.p),
      h('span', { class: 'txt' }, h('b', null, l.p.name), h('small', { class: 'x-bet' }, `${l.n}+ ${l.n > 1 ? STATS[l.k].many : STATS[l.k].one}`), h('small', null, `${l.p.out ? `${l.p.out} · ` : ''}${l.hits}/${l.p.games.length} cette saison`)),
      h('span', { class: 'x-odds' }, h('b', { class: 'num' }, percent(l.chance)), h('small', null, `cote ${(1 / l.chance).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)), chevron())))
      : h('p', { class: 'empty' }, m.players.some(regular) ? 'Rien d\'assez probable avec ces réglages.' : 'Il faut au moins 8 matchs joués cette saison pour estimer.'),
    lines.length > shown.length && h('button', { type: 'button', class: 'soft', 'data-k': 'x-more', onclick: pick('more', true) }, `Voir les ${lines.length} joueurs`),
    h('p', { class: 'note' }, 'La cote affichée est la cote juste : si un bookmaker propose moins, il paie moins que le risque.'));
}

const PROFILES = { pts: ['Scoreurs', 'points'], tpm: ['Tireurs à 3 points', 'paniers à 3 points'], reb: ['Rebondeurs', 'rebonds'], ast: ['Passeurs', 'passes'], stl: ['Voleurs de ballon', 'interceptions'], blk: ['Contreurs', 'contres'] };
function profilesCard(g, m, open) {
  const block = (us, foe, side) => {
    const all = Object.keys(PROFILES).map((k) => ({ k, rank: rankOf(m.league, foe.id, 'opp', k) })).sort((a, b) => a.rank - b.rank);
    const mean = (p, k) => p.games.reduce((a, x) => a + STATS[k].get(x), 0) / p.games.length;
    const good = all.filter((x) => x.rank <= 8).slice(0, 3), hard = all.filter((x) => x.rank >= 23);
    return h('div', { class: 'x-block' }, h('div', { class: 'x-head' }, teamBadge(us.abbr), h('h3', null, `${us.name} face ${several(foe) ? 'aux' : 'au'} ${foe.name}`)),
      good.map(({ k, rank }) => h('div', { class: 'x-prof' }, h('b', null, PROFILES[k][0]),
        h('p', { class: 'note' }, `Les adversaires ${several(foe) ? 'des' : 'du'} ${foe.name} font ${dec(m.league[foe.id].opp[k])} ${PROFILES[k][1]} par match, ${nth(rank)} plus gros total des 30 équipes.`),
        h('div', { class: 'x-names' }, m.players.filter((p) => p.side === side && regular(p) && mean(p, k) >= 0.8).sort((a, b) => mean(b, k) - mean(a, k)).slice(0, 3).map((p) => h('button', { type: 'button', class: 'chip', onclick: () => open(p, k, Math.max(1, Math.floor(mean(p, k)))) }, surname(p.name), h('b', { class: 'num' }, dec(mean(p, k)))))))),
      !good.length && h('p', { class: 'note' }, 'Aucun profil nettement avantagé : cette défense ne laisse pas de point faible clair.'),
      hard.length > 0 && h('p', { class: 'x-hard' }, h('b', null, 'Plus dur pour : '), hard.reverse().map((x) => PROFILES[x.k][0].toLowerCase()).join(', ')));
  };
  return h('section', { class: 'card stack' }, h('h2', null, 'Profils qui devraient ressortir'), block(g.away, g.home, 0), block(g.home, g.away, 1));
}

function duelCard(g, m) {
  const rows = [['Points marqués', 'own', 'pts', 1], ['Points encaissés', 'opp', 'pts', -1], ['Rythme', 'own', 'pace', 0], ['Rebonds', 'own', 'reb', 1], ['Passes', 'own', 'ast', 1], ['3 points réussis', 'own', 'tpm', 1]];
  const side = (t, [, s, k, way]) => { const r = rankOf(m.league, t.id, s, k); return { v: m.league[t.id][s][k], rank: way < 0 ? 31 - r : r }; };
  const cell = (x, best) => h('div', { class: best ? 'best' : null }, h('b', { class: 'num' }, dec(x.v)), h('small', null, x.rank === 1 ? '1er' : `${x.rank}e`));
  const form = (t, list) => h('div', { class: 'x-form' }, h('span', null, t.name), h('span', { class: 'beads' }, list.slice(-5).map((r) => h('i', { class: `bead ${r.us > r.them ? 'ok' : 'ko'}` }, r.us > r.them ? 'V' : 'D'))),
    list.length > 0 && g.date - list.at(-1).date < 36 * 36e5 && h('span', { class: 'tag' }, 'A joué la veille'));
  return h('section', { class: 'card stack' }, h('h2', null, 'Face à face'),
    h('div', { class: 'duel' }, h('div', { class: 'd-top' }, teamBadge(g.away.abbr), h('span', null, 'par match, rang sur 30'), teamBadge(g.home.abbr)),
      rows.map((row) => { const a = side(g.away, row), b = side(g.home, row); return h('div', null, cell(a, row[3] && a.rank < b.rank), h('span', null, row[0]), cell(b, row[3] && b.rank < a.rank)); })),
    form(g.away, m.results[0]), form(g.home, m.results[1]));
}

function analysis(g, open) {
  const box = live(`nba-match-${g.id}`, 6e5, () => loadMatch(g)), m = box.value;
  if (!m) return [box.error ? h('p', { class: 'empty' }, 'L\'analyse n\'a pas pu être chargée, réessaie dans un instant.') : [230, 380, 300].map((px) => h('div', { class: 'ghost', style: `height:${px}px` }))];
  return [
    g.state !== 'pre' && h('p', { class: 'note' }, 'Analyse d\'avant-match, elle ne suit pas le score.'),
    totalCard(g, m), absentCard(m), oversCard(g, m, open), profilesCard(g, m, open), duelCard(g, m),
    h('p', { class: 'note' }, 'Les chances viennent des matchs du joueur cette saison (les récents comptent plus) et de la défense en face. Testé sur les matchs déjà joués : quand le site annonce 75 %, ça passe environ 75 % du temps. Il ne tient pas compte des absents ni d\'un temps de jeu réduit. Même à 80 %, ça rate 1 fois sur 5.'),
  ].filter(Boolean);
}

let shownTab = 'analyse';
function openGame(g, back = null) {
  shownTab = back?.tab || 'analyse';
  if (!back) Object.assign(choice, { total: 'both', more: false });
  // En revenant du joueur, on retrouve l'analyse là où on l'avait laissée.
  const open = (p, stat, n) => { S.again = ((at) => () => openGame(g, at))({ tab: shownTab, top: $('sheet-body').scrollTop }); visit('nba', p, { stat, n, dir: 'over' }, p.mean && String(CURRENT)); };
  openSheet(`${g.away.name} - ${g.home.name}`, () => {
    const tabs = seg('Voir', [['analyse', 'Analyse'], [g.away.id, g.away.name], [g.home.id, g.home.name]], shownTab, (v) => { shownTab = v; redraw(); $('sheet-body').scrollTop = 0; });
    if (shownTab === 'analyse') return [tabs, ...analysis(g, open).flat()];
    const team = [g.away, g.home].find((t) => t.id === shownTab);
    const box = live(`nba-equipe-${team.id}`, 3e5, () => loadTeam(team));
    const line = (p) => personRow({ ...p, s: 'nba' }, p.mean ? `${dec(p.mean.pts)} pts · ${dec(p.mean.reb)} reb · ${dec(p.mean.ast)} pas` : `${p.pos ? `${p.pos}, ` : ''}pas encore joué`,
      () => open(p, 'pts', Math.max(5, Math.floor((p.mean?.pts || 10) / 5) * 5)), p.out && h('span', { class: 'tag' }, p.out));
    return [tabs, box.value ? h('div', { class: 'list' }, box.value.map(line))
      : box.error ? h('p', { class: 'empty' }, 'L\'effectif n\'a pas pu être chargé, réessaie dans un instant.') : skeletonList(7)];
  }, true);
  if (back) $('sheet-body').scrollTop = back.top;
}

let topStat = 'pts';
function nbaHome() {
  const games = day(), tops = live(`nba-top-${topStat}`, 36e5, () => loadTops(topStat));
  const out = [];
  if (!games.error || games.value) {
    out.push(h('section', null, h('h2', null, 'Matchs du jour'),
      games.value && !games.value.length ? h('p', { class: 'note' }, 'Pas de match NBA aujourd\'hui.')
        : h('div', { class: 'scrollx rail', 'data-rail': 'jour' }, games.value ? games.value.map(gameCard) : [0, 1].map(() => h('div', { class: 'game ghost' })))));
  }
  if (!tops.error || tops.value) {
    out.push(h('section', null, h('h2', null, 'Meilleurs de la saison'),
      h('div', { class: 'scrollx chips', role: 'group', 'aria-label': 'Classer par' }, Object.keys(TOPS).map((k) => h('button', { type: 'button', class: 'chip', 'data-k': `top-${k}`, 'aria-pressed': String(k === topStat), onclick: () => { topStat = k; render(); } }, STATS[k].chip))),
      h('div', { class: 'scrollx rail', 'data-rail': `top-${topStat}` }, tops.value ? tops.value.map((p) => tile(p, dec(p.value), STATS[topStat].many, () => visit('nba', p, { stat: topStat, n: Math.max(1, Math.floor(p.value)), dir: 'over' }, String(CURRENT))))
        : [0, 1, 2].map(() => h('div', { class: 'tile ghost' })))));
  }
  return out;
}

async function loadNext(id, team) {
  const data = await getJSON(`${ATHLETES}/${id}/overview`);
  const ev = data.nextGame?.league?.events?.[0];
  if (!ev || ev.status === 'post' || !ev.competitors) return null;
  const them = ev.competitors.find((c) => c.id !== team), us = ev.competitors.find((c) => c.id === team);
  if (!them || !us) return null;
  return { date: new Date(ev.date), home: us.homeAway === 'home', opp: them.abbreviation, oppName: them.displayName, short: them.name, onair: ev.status === 'in' };
}

const nbaDay = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => d.toLocaleDateString('fr-FR', { timeZone: 'America/New_York', ...opts });

SPORTS.nba = {
  label: 'NBA',
  stats: STATS,
  main: ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'pra', 'dd'],
  firstBet: { stat: 'pts', n: 10, dir: 'over' },
  aliases: ALIASES,
  special: [[/(?:^|\s)(?:triple[ -]?double|td)(?=\s|$)/, 'td'], [/(?:^|\s)(?:double[ -]?double|dd)(?=\s|$)/, 'dd']],
  nicknames: NICKNAMES,
  title: 'Basket',
  placeholder: 'Joueur, ou « LeBron 25 pts »',
  examples: ['LeBron 20 pts', 'Wembanyama 3 contres', 'Jokic triple-double'],
  footer: ['Données ESPN, match par match depuis 1993-94. Présaison et All-Star Game exclus. Dates américaines.'],
  noData: (name) => `Pas de matchs détaillés pour ${name}. ESPN fournit le match par match à partir de la saison 1993-94.`,
  search: searchPlayers,
  games: (id, y) => loadSeason(id, y).then((log) => log.games),

  async open(id) {
    const [info, latest] = await Promise.all([getJSON(`${ATHLETES}/${id}`), loadLatest(id)]);
    const a = info.athlete;
    const before = latest.seasons.find((y) => y < latest.season);
    const previous = before ? await loadSeason(id, before) : null;
    return {
      player: {
        id, name: a.displayName, active: a.active !== false,
        color: teamInk(a.team), photo: face(id), team: a.team?.id || null, out: a.active !== false ? injury(a.injuries) : null,
        crest: a.active !== false && a.team?.abbreviation ? teamLogo(a.team.abbreviation, true) : null,
        info: [a.team?.displayName, a.displayJersey, POSITIONS[a.position?.abbreviation], a.active === false && 'plus en activité'],
      },
      seasons: latest.seasons,
      recent: [...(previous?.games || []), ...latest.games],
      partial: latest.seasons.length > 2, // la série peut remonter avant les deux saisons chargées
    };
  },

  home: nbaHome,
  tick: day,
  badge: (g, dark) => teamBadge(g.opp, dark),
  // undefined : en cours de chargement ; null : pas de match prévu.
  next(p) {
    if (!p.active || !p.team) return null;
    const box = live(`nba-suite-${p.id}`, 6e5, () => loadNext(p.id, p.team));
    return box.error ? null : box.value;
  },
  // Le match du jour de l'équipe du joueur, s'il n'est pas fini.
  tonight(p) {
    const g = p?.team && day().value?.find((x) => x.state !== 'post' && (x.home.id === p.team || x.away.id === p.team));
    return g ? { date: g.date, onair: g.state === 'in', text: g.home.id === p.team ? `vs ${g.away.name}` : `@ ${g.home.name}` } : null;
  },

  // Par défaut : la saison en cours, sinon la dernière jouée.
  defaultSeason: (seasons) => seasons[0],
  quickSeasons: (seasons) => {
    const quick = seasons.filter((y) => y >= CURRENT - 1).sort((a, b) => b - a);
    return quick.length ? quick : seasons.slice(0, 1);
  },
  seasonName: (y) => `${y - 1}-${String(y).slice(-2)}`,

  filters: [
    { key: 'comp', label: 'Compétition', options: [['all', 'Saison + playoffs'], ['reg', 'Saison régulière'], ['po', 'Playoffs et play-in']], test: (g, v) => (v === 'po') === g.playoff },
    { key: 'venue', label: 'Lieu', options: [['all', 'Domicile + extérieur'], ['home', 'Domicile'], ['away', 'Extérieur']], test: (g, v) => (v === 'home') === g.home },
    { key: 'res', label: 'Résultat', options: [['all', 'Victoires + défaites'], ['w', 'Victoire'], ['l', 'Défaite']], test: (g, v) => (v === 'w') === g.win },
    { key: 'rest', label: 'Repos', options: [['all', 'Tous'], ['no', 'A joué la veille'], ['yes', 'Reposé']], test: (g, v) => (v === 'no') === g.tired },
  ],
  month: (g) => nbaDay(g.date, { month: 'short' }),
  axisLabel: (g) => g.opp,
  lastText: (g) => `le ${nbaDay(g.date)}`,
  tip: (g) => [`${g.home ? 'contre' : 'chez'} ${g.oppName}`, `${nbaDay(g.date)}, ${g.win ? 'victoire' : 'défaite'} ${g.score}`, `${g.min} min${g.playoff ? ', playoffs' : ''}`],
  row: (g) => [`${g.home ? 'vs' : '@'} ${g.oppName}`, `${g.win ? 'V' : 'D'} ${g.score} · ${nbaDay(g.date)}${g.playoff ? ' · playoffs' : ''}`],
  headline: [['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes'], ['min', 'Minutes']].map(([k, t]) => [t, (list) => average(list, STATS[k].get)]),
  columns: [
    ['Date', (g) => nbaDay(g.date), true], ['Adversaire', (g) => `${g.home ? 'vs' : '@'} ${g.opp}`, true], ['Score', (g) => `${g.win ? 'V' : 'D'} ${g.score}`, true],
    ['Min', (g) => g.min], ['Pts', (g) => g.pts], ['Reb', (g) => g.reb], ['Pas', (g) => g.ast], ['3 pts', (g) => `${g.tpm}/${g.tpa}`],
    ['Int', (g) => g.stl], ['Ctr', (g) => g.blk], ['BP', (g) => g.to], ['Tirs', (g) => `${g.fgm}/${g.fga}`], ['LF', (g) => `${g.ftm}/${g.fta}`],
  ],
  career: [['pts', 'Pts'], ['reb', 'Reb'], ['ast', 'Pas'], ['tpm', '3 pts'], ['stl', 'Int'], ['blk', 'Ctr'], ['min', 'Min']].map(([k, t]) => [t, (list) => average(list, STATS[k].get)]),
};
}
