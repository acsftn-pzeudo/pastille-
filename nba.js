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
  // La saison en cours bouge : on la recharge après 20 minutes, même si l'appli est restée ouverte.
  if (!cache.has(key) || ((!season || season === CURRENT) && Date.now() - cache.get(key).at > 12e5)) {
    const p = getJSON(`${ATHLETES}/${id}/gamelog${season ? `?season=${season}` : ''}`).then(parseLog);
    p.catch(() => cache.delete(key));
    cache.set(key, { at: Date.now(), p });
  }
  return cache.get(key).p;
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
// Une même donnée demandée par plusieurs écrans n'est chargée qu'une fois.
const kept = new Map();
function once(key, ttl, load) {
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.p;
  const p = load();
  kept.set(key, { at: Date.now(), p });
  p.catch(() => kept.delete(key));
  return p;
}
// Les 30 équipes : ce qu'elles font (own) et ce que leurs adversaires font contre elles (opp).
async function loadLeague() {
  const data = await getJSON(`${API}/common/v3/sports/basketball/nba/statistics/byteam?limit=30`);
  const names = Object.fromEntries(data.categories.filter((c) => c.names).map((c) => [c.name, c.names]));
  const read = (cats, split) => {
    const v = Object.fromEntries(cats.filter((c) => c.splitId === split).flatMap((c) => names[c.name].map((n, i) => [n, c.values[i]])));
    return {
      pts: v.avgPoints, reb: v.avgRebounds, ast: v.avgAssists, tpm: v.avgThreePointFieldGoalsMade, stl: v.avgSteals, blk: v.avgBlocks,
      pace: v.avgFieldGoalsAttempted + 0.44 * v.avgFreeThrowsAttempted - v.avgOffensiveRebounds + v.avgTurnovers,
    };
  };
  return Object.fromEntries(data.teams.map((t) => [t.team.id, { own: read(t.categories, '0'), opp: read(t.categories, '900') }]));
}
const total = (list) => list.reduce((a, b) => a + b, 0);
const leagueMean = (league, side, k) => { const all = Object.values(league); return total(all.map((t) => t[side][k])) / all.length; };
// 1 = la plus grande valeur des 30 équipes.
const rankOf = (league, id, side, k) => 1 + Object.values(league).filter((t) => t[side][k] > league[id][side][k]).length;

async function loadResults(team, until) {
  const data = await getJSON(`${SITE}/teams/${team.id}/schedule?season=${CURRENT}`);
  return data.events.filter((e) => e.competitions[0].status.type.completed && new Date(e.date) < until).map((e) => {
    const both = e.competitions[0].competitors, us = both.find((c) => c.team.id === team.id), them = both.find((c) => c.team.id !== team.id);
    return { date: new Date(e.date), opp: them.team.id, us: Number(us.score?.value), them: Number(them.score?.value) };
  }).filter((r) => r.us && r.them).sort((a, b) => a.date - b.date);
}
const teamOf = (t) => once(`equipe-${t.id}`, 6e5, () => loadTeam(t));

async function loadMatch(g) {
  const [league, ...rosters] = await Promise.all([once('ligue', 36e5, loadLeague), teamOf(g.away), teamOf(g.home)]);
  const core = rosters.flatMap((list, side) => list.filter((p) => p.mean?.min >= 16).map((p) => ({ ...p, side })));
  const logs = await Promise.allSettled(core.map((p) => loadSeason(p.id, CURRENT)));
  if (core.length && logs.every((l) => l.status === 'rejected')) throw logs[0].reason;
  const players = core.map((p, i) => ({ ...p, games: (logs[i].value?.games || []).filter((x) => x.date < g.date) })).filter((p) => p.games.length)
    .map((p) => ({ ...p, ids: new Set(p.games.map((x) => x.id)), avg: Object.fromEntries(['pts', 'reb', 'ast'].map((k) => [k, total(p.games.map((x) => x[k])) / p.games.length])) }));
  return { league, players };
}
const match = (g) => live(`nba-match-${g.id}`, 12e5, () => loadMatch(g));

/* Chance de dépasser un seuil. Réglages choisis en rejouant les 453 premiers matchs de 2026-27 :
   - moyenne pondérée, un match compte moitié moins tous les 10 matchs ;
   - corrigée de la moitié de l'écart entre la défense adverse et la ligue ;
   - corrigée des absents : ce qui manque ce soir dans l'équipe, moins ce qui manquait d'habitude, fois « lift » ;
   - loi binomiale négative, puis rapprochée un peu de 50 % (les tout premiers choix étaient annoncés trop haut).
   Essayés et écartés parce qu'ils dégradaient les prévisions : défense par poste, écart avec / sans un coéquipier.
   typ = variance habituelle pour une moyenne donnée ; by = ce qu'on compte chez les absents. */
const LINES = {
  pts: { step: 5, from: 10, lift: 0.4, by: 'pts', typ: (m) => 1.9 * m + 8 }, reb: { step: 1, from: 4, lift: 0.5, by: 'reb', typ: (m) => 1.4 * m + 0.3 },
  ast: { step: 1, from: 3, lift: 0.8, by: 'ast', typ: (m) => 1.35 * m + 0.2 }, tpm: { step: 1, from: 1, lift: 0.2, by: 'pts', typ: (m) => 1.05 * m + 0.15 },
  pra: { step: 5, from: 15, lift: 0.4, by: 'pts', of: ['pts', 'reb', 'ast'], typ: (m) => 2 * m + 10 },
  pr: { lift: 0.4, by: 'pts', of: ['pts', 'reb'], typ: (m) => 1.95 * m + 9 }, pa: { lift: 0.45, by: 'pts', of: ['pts', 'ast'], typ: (m) => 1.95 * m + 9 },
  ra: { lift: 0.6, by: 'reb', of: ['reb', 'ast'], typ: (m) => 1.5 * m + 0.6 }, stl: { lift: 0, by: 'pts', typ: (m) => 1.05 * m + 0.02 },
  blk: { lift: 0, by: 'pts', typ: (m) => 1.1 * m + 0.02 }, sb: { lift: 0, by: 'pts', of: ['stl', 'blk'], typ: (m) => 1.1 * m + 0.03 },
};
const PICKS = ['pts', 'reb', 'ast', 'tpm', 'pra'];
const CEILING = { 0.8: 0.92, 0.65: 0.8, 0.5: 0.65 }; // au-delà, le pari est trop évident pour rapporter

const GONE = ['Absent', 'Suspendu'];
const flips = new Map(); // « et s'il ne jouait pas ? » : choix faits à la main, prioritaires sur l'annonce
const absent = (p) => flips.get(p.id) ?? GONE.includes(p.out);
const regular = (p) => p.games.length >= 8 && total(p.games.slice(-10).map((x) => x.min)) / Math.min(10, p.games.length) >= 20;
const mates = (m, p) => m.players.filter((q) => q.side === p.side && q.id !== p.id && q.games.length >= 5);
const age = (i, n) => 0.5 ** ((n - 1 - i) / 10);

// Production des coéquipiers absents : ce soir, et en moyenne dans les matchs du joueur.
function missing(m, p, by) {
  const team = mates(m, p), n = p.games.length;
  let past = 0, weight = 0;
  p.games.forEach((x, i) => { const w = age(i, n); weight += w; past += w * total(team.filter((q) => !q.ids.has(x.id)).map((q) => q.avg[by])); });
  return { now: total(team.filter(absent).map((q) => q.avg[by])), past: past / weight };
}
function forecast(g, m, p, k) {
  const { lift, by, typ, of = [k] } = LINES[k];
  const x = p.games.map(STATS[k].get), n = x.length;
  let sum = 0, weight = 0;
  x.forEach((v, i) => { sum += age(i, n) * v; weight += age(i, n); });
  const flat = total(x) / n, own = total(x.map((v) => (v - flat) ** 2)) / Math.max(1, n - 1);
  const foe = m.league[p.side ? g.away.id : g.home.id].opp;
  const defense = total(of.map((s) => foe[s])) / total(of.map((s) => leagueMean(m.league, 'opp', s)));
  const gap = lift ? missing(m, p, by) : { now: 0, past: 0 };
  const boost = Math.min(1.35, Math.max(0.8, 1 + (lift * (gap.now - gap.past)) / 100));
  return { mean: (sum / weight) * (1 + (defense - 1) / 2) * boost, spread: ((n * own + 8 * typ(flat)) / (n + 8)) * (1 + 1 / n) };
}
function chance({ mean, spread }, n) {
  if (n <= 0) return 1;
  if (mean <= 0) return 0.001;
  const r = (mean * mean) / (Math.max(spread, mean * 1.02) - mean), q = r / (r + mean);
  let p = q ** r, below = 0;
  for (let i = 0; i < n; i += 1) { below += p; p *= ((i + r) / (i + 1)) * (1 - q); }
  const raw = Math.min(0.999, Math.max(0.001, 1 - below));
  return 1 / (1 + ((1 - raw) / raw) ** 0.92);
}
const chanceOf = (f, n, dir) => (dir === 'under' ? 1 - chance(f, n + 1) : chance(f, n));

// Dans quels matchs passés ce pari aurait été réussi : sert à lier deux paris sur le même joueur.
function hitWeights(p, k, dir, c) {
  const x = p.games.map(STATS[k].get), out = x.map(() => 0);
  let need = c * x.length;
  for (const v of [...new Set(x)].sort((a, b) => (dir === 'under' ? a - b : b - a))) {
    const ties = x.flatMap((w, i) => (w === v ? [i] : [])), part = Math.min(1, need / ties.length);
    ties.forEach((i) => { out[i] = Math.round(part * 100) / 100; });
    need -= part * ties.length;
    if (need < 0.001) break;
  }
  return out;
}
const matchName = (g) => `${g.away.name} - ${g.home.name}`;
const legOf = (g, p, k, n, dir, c) => ({
  t: 'p', s: 'nba', id: p.id, name: p.name, color: p.color, gid: g.id, date: Number(g.date), match: matchName(g), k, n, dir,
  p: c, u: c != null && p.games ? hitWeights(p, k, dir, c) : null,
});

// Tous les paris intéressants d'un match : pour chaque joueur et chaque stat, le plus haut seuil à chaque niveau de risque.
function picksOf(g, m) {
  const foes = [`@ ${g.home.name}`, `vs ${g.away.name}`];
  return m.players.filter((p) => regular(p) && !absent(p)).flatMap((p) => PICKS.flatMap((k) => {
    const f = forecast(g, m, p, k), { step, from } = LINES[k];
    return Object.keys(CEILING).map(Number).flatMap((level) => {
      let best = null;
      for (let n = from; n <= 80; n += step) { const c = chance(f, n); if (c < level) break; best = { n, c }; }
      return best && best.c <= CEILING[level] ? [{ level, ...legOf(g, p, k, best.n, 'over', best.c), hits: p.games.filter((x) => STATS[k].get(x) >= best.n).length, played: p.games.length, out: p.out, foe: foes[p.side] }] : [];
    });
  }));
}
// Le meilleur pari de chaque joueur, du plus probable au moins probable.
function rankPicks(list) {
  const seen = new Set();
  return list.filter((l) => l.level === choice.level && (choice.kind === 'all' || l.k === choice.kind)).sort((a, b) => b.p - a.p)
    .filter((l) => !seen.has(l.id) && seen.add(l.id));
}

// Points attendus : la ligne des bookmakers quand elle existe (mon calcul ne fait pas mieux), sinon l'attaque et la défense des deux équipes.
function expected(g, league, [a, b]) {
  if (g.line) return { total: g.line, away: (g.line + g.spread) / 2, home: (g.line - g.spread) / 2, book: true };
  const mu = leagueMean(league, 'own', 'pts');
  const form = (list, get) => { let sum = 10 * mu, weight = 10; list.forEach((r, i) => { const w = 0.5 ** ((list.length - 1 - i) / 8); sum += w * get(r); weight += w; }); return sum / weight; };
  const us = (r) => r.us, them = (r) => r.them;
  const away = form(a, us) + form(b, them) - mu, home = form(b, us) + form(a, them) - mu;
  return { total: away + home, away, home, book: false };
}
const above = (center, sd, n) => { // P(points >= n), loi normale
  const z = Math.abs((n - 0.5 - center) / sd) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const end = (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z)) / 2;
  return n - 0.5 >= center ? end : 1 - end;
};

const several = (t) => /s$/.test(t.name); // les Knicks, le Heat
const nth = (n) => (n === 1 ? 'le' : `${n}e`);
const choice = { total: 'both', dir: 'over', kind: 'all', level: 0.8, game: 'all', shown: 0 };
const pick = (k, v) => () => { choice[k] = v; if (k !== 'shown') choice.shown = 0; redraw(); };

function totalCard(g, m, results) {
  const e = expected(g, m.league, results), center = { both: e.total, away: e.away, home: e.home }[choice.total], sd = choice.total === 'both' ? 18 : 11.5;
  const mid = Math.round(center / 5) * 5, { dir } = choice;
  const marks = new Set([-20, -15, -10, -5, 0, 5, 10, 15, 20].map((d) => mid + d));
  if (e.book && choice.total === 'both') marks.add(dir === 'over' ? Math.ceil(e.total) : Math.floor(e.total));
  const over = (list) => { const ten = list.slice(-10); return `${ten.filter((r) => r.us + r.them > e.total).length}/${ten.length}`; };
  const met = results[0].filter((r) => r.opp === g.home.id);
  const team = (t, v) => h('div', { class: 'x-team' }, teamBadge(t.abbr), h('b', { class: 'num' }, String(Math.round(v))), h('small', null, t.name));
  const who = choice.total === 'both' ? null : g[choice.total];
  const rung = (n) => {
    const c = dir === 'over' ? above(center, sd, n) : 1 - above(center, sd, n + 1);
    const leg = { t: 'g', s: 'nba', who: choice.total, name: who ? `Points ${several(who) ? 'des' : 'du'} ${who.name}` : 'Total de points', color: (who || g.home).color, gid: g.id, date: Number(g.date), match: matchName(g), n, dir, p: c };
    return h('button', { type: 'button', class: 'rung', 'data-k': `t-${n}`, disabled: g.state !== 'pre', 'aria-pressed': String(PARIS.has(leg)), 'aria-label': `${n} points ou ${dir === 'over' ? 'plus' : 'moins'}, ${percent(c)}, ajouter au ticket`, onclick: () => PARIS.toggle(leg) },
      h('b', { class: 'num' }, `${n}${dir === 'over' ? '+' : '−'}`), h('small', null, percent(c)), track(c * 100));
  };
  return h('section', { class: 'card stack' },
    h('h2', null, 'Points du match'),
    h('div', { class: 'x-score' }, team(g.away, e.away), h('div', { class: 'x-mid' }, h('small', null, 'Total attendu'), h('b', { class: 'num' }, e.total.toLocaleString('fr-FR', { maximumFractionDigits: e.book ? 1 : 0 }))), team(g.home, e.home)),
    seg('Points de', [['both', 'Les deux'], ['away', g.away.name], ['home', g.home.name]], choice.total, (v) => pick('total', v)()),
    seg('Sens', [['over', 'ou plus'], ['under', 'ou moins']], dir, (v) => pick('dir', v)()),
    h('div', { class: 'scrollx ladder', role: 'group', 'aria-label': 'Chance à chaque total', 'data-rail': `x-${choice.total}` }, [...marks].sort((a, b) => a - b).map(rung)),
    results[0].length > 0 && h('dl', { class: 'x-facts' },
      h('div', null, h('dt', null, `Plus de ${dec(e.total)} points, 10 derniers`), h('dd', null, `${g.away.name} ${over(results[0])}, ${g.home.name} ${over(results[1])}`)),
      met.length > 0 && h('div', null, h('dt', null, 'Déjà joué cette saison'), h('dd', null, met.map((r) => `${r.us}-${r.them}`).join(', ')))),
    h('p', { class: 'note' }, `${e.book ? 'Basé sur la ligne des bookmakers : pile dessus, c\'est du 50/50.' : 'Estimé avec les scores des deux équipes, pas encore de ligne des bookmakers.'} Touche un palier pour l'ajouter au ticket.`));
}

// Qui joue ? Chaque joueur se coche ou se décoche, et toutes les chances se recalculent.
function absentCard(g, m) {
  const flip = (p, gone) => { if (gone === GONE.includes(p.out)) flips.delete(p.id); else flips.set(p.id, gone); redraw(); };
  const known = m.players.filter((p) => p.out || flips.has(p.id)).sort((a, b) => b.avg.pts - a.avg.pts);
  const others = m.players.filter((p) => !known.includes(p)).sort((a, b) => a.side - b.side || b.avg.pts - a.avg.pts);
  // Matchs du joueur avec cette équipe, joués avec ou sans l'absent.
  const helped = (q) => mates(m, q).filter((p) => !absent(p)).map((p) => {
    const here = p.games.filter((x) => m.players.some((r) => r.side === p.side && r.id !== p.id && r.id !== q.id && r.ids.has(x.id)));
    const [wi, wo] = [here.filter((x) => q.ids.has(x.id)), here.filter((x) => !q.ids.has(x.id))].map((l) => ({ n: l.length, v: total(l.map((x) => x.pts)) / (l.length || 1) }));
    return { p, wi, wo };
  }).filter(({ wi, wo }) => wo.n >= 5 && wi.n >= 5 && wo.v - wi.v >= 2).sort((a, b) => (b.wo.v - b.wi.v) - (a.wo.v - a.wi.v)).slice(0, 2);
  const row = (p) => {
    const gone = absent(p), up = gone ? helped(p) : [];
    return h('div', { class: 'who' }, avatar(p), h('span', { class: 'txt' }, h('b', null, p.name), h('small', null, `${p.team} · ${dec(p.avg.pts)} pts${p.out ? ` · ${p.out}` : ''}`)),
      h('button', { type: 'button', class: 'switch', role: 'switch', 'data-k': `who-${p.id}`, 'aria-checked': String(!gone), 'aria-label': `${p.name} joue`, onclick: () => flip(p, !gone) }, h('span', { 'aria-hidden': 'true' }, gone ? 'Absent' : 'Joue'), h('i')),
      up.length > 0 && h('p', { class: 'who-up' }, `Sans ${tail(p.name)} : `, up.map(({ p: u, wi, wo }, i) => [i > 0 && ', ', h('b', null, tail(u.name)), ` ${dec(wo.v)} pts au lieu de ${dec(wi.v)} (${wo.n} matchs)`])));
  };
  const effect = [g.away, g.home].map((t, side) => {
    const squad = m.players.filter((p) => p.side === side && regular(p) && !absent(p));
    if (!squad.length || !m.players.some((p) => p.side === side && absent(p))) return null;
    const gaps = squad.map((p) => missing(m, p, 'pts')), now = total(gaps.map((x) => x.now)) / gaps.length, past = total(gaps.map((x) => x.past)) / gaps.length;
    const up = Math.round((now - past) * LINES.pts.lift);
    return h('p', { class: 'x-hard' }, h('b', null, `${t.name} : `), up >= 1 || up <= -1 ? `${Math.round(now)} pts manquent ce soir, ${Math.round(past)} d'habitude. Environ ${up > 0 ? '+' : '−'}${Math.abs(up)} % de points pour les autres.` : 'ces absences sont déjà dans les moyennes des autres.');
  });
  return h('section', { class: 'card stack' }, h('h2', null, 'Qui joue ?'),
    known.length > 0 ? h('div', { class: 'whos' }, known.map(row)) : h('p', { class: 'note' }, 'Aucun absent annoncé parmi les joueurs importants.'),
    effect,
    others.length > 0 && h('select', { class: 'soft', 'data-k': 'who-more', 'aria-label': 'Et si un autre joueur était absent ?', onchange: (e) => { const p = others.find((x) => x.id === e.target.value); if (p) flip(p, true); } },
      h('option', { value: '', selected: true }, 'Et si un autre était absent ?'), others.map((p) => h('option', { value: p.id }, `${p.name} (${p.team})`))),
    h('p', { class: 'note' }, `Coche ou décoche un joueur : les paris se recalculent.${m.players.some((p) => absent(p) && helped(p).length) ? ' Les écarts « sans » sont un constat : testés seuls, ils ne prédisent pas mieux. Le calcul utilise les points qui manquent à toute l\'équipe.' : ''}`));
}

const riskSeg = () => seg('Risque', [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']], choice.level, (v) => pick('level', v)());
const kindChips = () => h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Stat', 'data-rail': 'x-kinds' }, [['all', 'Tout'], ...PICKS.map((k) => [k, STATS[k].chip])].map(([k, t]) => h('button', { type: 'button', class: 'chip', 'data-k': `x-${k}`, 'aria-pressed': String(k === choice.kind), onclick: pick('kind', k) }, t)));
const pickLine = (l, open, sub) => PARIS.row(l, [l.out && !flips.has(l.id) && l.out, ...sub].filter(Boolean).map((x) => x.replaceAll(' ', '\u00a0')).join('\u00a0· '), () => open({ id: l.id, name: l.name, color: l.color, photo: face(l.id) }, l.k, l.n));

function oversCard(g, m, open) {
  const lines = rankPicks(picksOf(g, m)), shown = lines.slice(0, choice.shown || 6);
  return h('section', { class: 'card stack' }, h('h2', null, 'Over les plus probables'), riskSeg(), kindChips(),
    lines.length ? h('div', { class: 'picks' }, shown.map((l) => pickLine(l, open, [`${l.hits}/${l.played} cette saison`])))
      : h('p', { class: 'empty' }, m.players.some(regular) ? 'Rien d\'assez probable avec ces réglages.' : 'Il faut au moins 8 matchs joués cette saison pour estimer.'),
    lines.length > shown.length && h('button', { type: 'button', class: 'soft', 'data-k': 'x-more', onclick: pick('shown', 99) }, `Voir les ${lines.length} joueurs`),
    h('p', { class: 'note' }, 'La cote affichée est la cote juste : si un bookmaker propose moins, il paie moins que le risque.'));
}

const PROFILES = { pts: ['Scoreurs', 'points'], tpm: ['Tireurs à 3 points', 'paniers à 3 points'], reb: ['Rebondeurs', 'rebonds'], ast: ['Passeurs', 'passes'], stl: ['Voleurs de ballon', 'interceptions'], blk: ['Contreurs', 'contres'] };
function profilesCard(g, m, open) {
  const block = (us, foe, side) => {
    const all = Object.keys(PROFILES).map((k) => ({ k, rank: rankOf(m.league, foe.id, 'opp', k) })).sort((a, b) => a.rank - b.rank);
    const mean = (p, k) => total(p.games.map(STATS[k].get)) / p.games.length;
    const good = all.filter((x) => x.rank <= 8).slice(0, 3), hard = all.filter((x) => x.rank >= 23);
    return h('div', { class: 'x-block' }, h('div', { class: 'x-head' }, teamBadge(us.abbr), h('h3', null, `${us.name} face ${several(foe) ? 'aux' : 'au'} ${foe.name}`)),
      good.map(({ k, rank }) => h('div', { class: 'x-prof' }, h('b', null, PROFILES[k][0]),
        h('p', { class: 'note' }, `Les adversaires ${several(foe) ? 'des' : 'du'} ${foe.name} font ${dec(m.league[foe.id].opp[k])} ${PROFILES[k][1]} par match, ${nth(rank)} plus gros total des 30 équipes.`),
        h('div', { class: 'x-names' }, m.players.filter((p) => p.side === side && regular(p) && !absent(p) && mean(p, k) >= 0.8).sort((a, b) => mean(b, k) - mean(a, k)).slice(0, 3).map((p) => h('button', { type: 'button', class: 'chip', onclick: () => open(p, k, Math.max(1, Math.floor(mean(p, k)))) }, tail(p.name), h('b', { class: 'num' }, dec(mean(p, k)))))))),
      !good.length && h('p', { class: 'note' }, 'Aucun profil nettement avantagé : cette défense ne laisse pas de point faible clair.'),
      hard.length > 0 && h('p', { class: 'x-hard' }, h('b', null, 'Plus dur pour : '), hard.reverse().map((x) => PROFILES[x.k][0].toLowerCase()).join(', ')));
  };
  return h('section', { class: 'card stack' }, h('h2', null, 'Profils qui devraient ressortir'), block(g.away, g.home, 0), block(g.home, g.away, 1));
}

function duelCard(g, m, results) {
  const rows = [['Points marqués', 'own', 'pts', 1], ['Points encaissés', 'opp', 'pts', -1], ['Rythme', 'own', 'pace', 0], ['Rebonds', 'own', 'reb', 1], ['Passes', 'own', 'ast', 1], ['3 points réussis', 'own', 'tpm', 1]];
  const side = (t, [, s, k, way]) => { const r = rankOf(m.league, t.id, s, k); return { v: m.league[t.id][s][k], rank: way < 0 ? 31 - r : r }; };
  const cell = (x, best) => h('div', { class: best ? 'best' : null }, h('b', { class: 'num' }, dec(x.v)), h('small', null, x.rank === 1 ? '1er' : `${x.rank}e`));
  const form = (t, list) => list.length > 0 && h('div', { class: 'x-form' }, h('span', null, t.name), h('span', { class: 'beads' }, list.slice(-5).map((r) => h('i', { class: `bead ${r.us > r.them ? 'ok' : 'ko'}` }, r.us > r.them ? 'V' : 'D'))),
    g.date - list.at(-1).date < 36 * 36e5 && h('span', { class: 'tag' }, 'A joué la veille'));
  return h('section', { class: 'card stack' }, h('h2', null, 'Face à face'),
    h('div', { class: 'duel' }, h('div', { class: 'd-top' }, teamBadge(g.away.abbr), h('span', null, 'par match, rang sur 30'), teamBadge(g.home.abbr)),
      rows.map((row) => { const a = side(g.away, row), b = side(g.home, row); return h('div', null, cell(a, row[3] && a.rank < b.rank), h('span', null, row[0]), cell(b, row[3] && b.rank < a.rank)); })),
    form(g.away, results[0]), form(g.home, results[1]));
}

function analysis(g, open) {
  const box = match(g), m = box.value;
  const results = live(`nba-scores-${g.id}`, 36e5, () => Promise.all([g.away, g.home].map((t) => loadResults(t, g.date)))).value || [[], []];
  if (!m) return [box.error ? h('p', { class: 'empty' }, 'L\'analyse n\'a pas pu être chargée, réessaie dans un instant.') : [230, 380, 300].map((px) => h('div', { class: 'ghost', style: `height:${px}px` }))];
  return [
    g.state !== 'pre' && h('p', { class: 'note' }, 'Analyse d\'avant-match, elle ne suit pas le score.'),
    totalCard(g, m, results), absentCard(g, m), oversCard(g, m, open), profilesCard(g, m, open), duelCard(g, m, results),
    h('p', { class: 'note' }, 'Les chances viennent des matchs du joueur cette saison (les récents comptent plus), de la défense en face et des absents. Testé sur les matchs déjà joués : quand le site annonce 75 %, ça passe environ 75 % du temps. Il ne connaît pas les minutes limitées. Même à 80 %, ça rate 1 fois sur 5.'),
  ].filter(Boolean);
}

// Depuis une feuille, on ouvre le joueur ; en revenant, on retrouve la feuille là où on l'avait laissée.
const opener = (again) => (p, stat, n) => { S.again = ((top) => () => again(top))($('sheet-body').scrollTop); visit('nba', p, { stat, n, dir: 'over' }, String(CURRENT)); };

let shownTab = 'analyse';
function openGame(g, back = null) {
  shownTab = back?.tab || 'analyse';
  if (!back) Object.assign(choice, { total: 'both', shown: 0 });
  const open = opener((top) => openGame(g, { tab: shownTab, top }));
  openSheet(matchName(g), () => {
    const tabs = seg('Voir', [['analyse', 'Analyse'], [g.away.id, g.away.name], [g.home.id, g.home.name]], shownTab, (v) => { shownTab = v; redraw(); $('sheet-body').scrollTop = 0; });
    if (shownTab === 'analyse') return [tabs, ...analysis(g, open).flat()];
    const team = [g.away, g.home].find((t) => t.id === shownTab);
    const box = live(`nba-equipe-${team.id}`, 6e5, () => teamOf(team));
    const line = (p) => personRow({ ...p, s: 'nba' }, p.mean ? `${dec(p.mean.pts)} pts · ${dec(p.mean.reb)} reb · ${dec(p.mean.ast)} pas` : `${p.pos ? `${p.pos}, ` : ''}pas encore joué`,
      () => open(p, 'pts', Math.max(5, Math.floor((p.mean?.pts || 10) / 5) * 5)), p.out && h('span', { class: 'tag' }, p.out));
    return [tabs, box.value ? h('div', { class: 'list' }, box.value.map(line))
      : box.error ? h('p', { class: 'empty' }, 'L\'effectif n\'a pas pu être chargé, réessaie dans un instant.') : skeletonList(7)];
  }, { tall: true });
  if (back) $('sheet-body').scrollTop = back.top;
}

/* ---------- Meilleurs paris du jour, tous matchs confondus ---------- */
const FRESH = 12e5;
// Les paris sont gardés 20 minutes sur l'appareil : rouvrir l'appli ne recharge pas tout.
function dayPicks() {
  const games = (day().value || []).filter((g) => g.state === 'pre' && !g.note && g.date > Date.now());
  const saved = store.get('jour', {}), keepers = {};
  let busy = 0, failed = 0, changed = false;
  const lists = games.map((g) => {
    const old = saved[g.id], ready = stock.get(`nba-match-${g.id}`)?.value;
    if (!ready && old && Date.now() - old.at < FRESH) { keepers[g.id] = old; return old.list; }
    if (busy >= 2 && !ready) return null; // deux matchs à la fois, pour ne pas saturer la connexion
    const box = match(g);
    if (!box.value) {
      if (box.busy) { busy += 1; return null; }
      failed += 1;
      return [];
    }
    const list = picksOf(g, box.value);
    if (!flips.size && box.at) { keepers[g.id] = { at: box.at, list: list.map(({ u, ...l }) => l) }; if (old?.at !== box.at) changed = true; }
    return list;
  });
  if (changed) store.set('jour', keepers);
  return { games, failed, done: lists.filter(Boolean).length, list: lists.filter(Boolean).flat() };
}
const pickSub = (l) => [`${l.foe} ${hour(new Date(l.date))}`, `${l.hits}/${l.played}`];
const waiting = (d, n) => [h('p', { class: 'note', role: 'status' }, `Analyse des matchs : ${d.done} sur ${d.games.length}`), track((100 * d.done) / d.games.length), skeletonList(n)];

function daySection() {
  if (!day().value) return null;
  const d = dayPicks();
  if (!d.games.length) return null;
  const top = rankPicks(d.list).slice(0, 5);
  const go = (p, stat, n) => visit('nba', p, { stat, n, dir: 'over' }, String(CURRENT));
  return h('section', null, h('div', { class: 'line head-line' }, h('h2', null, 'Meilleurs paris du jour'), h('button', { type: 'button', class: 'link', 'data-k': 'day-all', onclick: () => openDay() }, 'Tout voir')),
    h('div', { class: 'card stack' }, riskSeg(),
      d.done < d.games.length ? waiting(d, 3)
        : [top.length ? h('div', { class: 'picks' }, top.map((l) => pickLine(l, go, pickSub(l)))) : h('p', { class: 'empty' }, choice.kind === 'all' ? 'Rien d\'assez probable à ce niveau aujourd\'hui.' : `Rien en ${STATS[choice.kind].chip.toLowerCase()} à ce niveau.`),
          h('p', { class: 'note' }, 'Touche + pour ajouter au ticket. Le pourcentage est la chance estimée, la cote est la cote juste.')]));
}

function openDay(top = null) {
  if (top == null) Object.assign(choice, { game: 'all', kind: 'all', shown: 0 });
  const open = opener((at) => openDay(at));
  openSheet('Meilleurs paris du jour', () => {
    const d = dayPicks();
    const lines = rankPicks(d.list.filter((l) => choice.game === 'all' || l.gid === choice.game)), shown = lines.slice(0, choice.shown || 12);
    return [riskSeg(), kindChips(),
      d.games.length > 1 && h('select', { class: `soft ${choice.game === 'all' ? '' : 'on'}`, 'data-k': 'day-game', 'aria-label': 'Match', onchange: (e) => pick('game', e.target.value)() },
        h('option', { value: 'all', selected: choice.game === 'all' }, 'Tous les matchs'), d.games.map((g) => h('option', { value: g.id, selected: choice.game === g.id }, `${matchName(g)}, ${hour(g.date)}`))),
      ...(d.done < d.games.length ? waiting(d, 6) : [
        lines.length ? h('div', { class: 'card' }, h('div', { class: 'picks flush' }, shown.map((l) => pickLine(l, open, pickSub(l))))) : h('p', { class: 'empty' }, 'Rien d\'assez probable avec ces réglages.'),
        lines.length > shown.length && h('button', { type: 'button', class: 'more', 'data-k': 'day-more', onclick: pick('shown', 999) }, `Afficher les ${lines.length} paris`),
        d.failed > 0 && h('p', { class: 'note' }, `${d.failed} match${d.failed > 1 ? 's n\'ont' : ' n\'a'} pas pu être analysé${d.failed > 1 ? 's' : ''}.`)]),
      h('p', { class: 'note' }, 'En rejouant 48 jours de cette saison, les 10 premiers paris de la liste passaient à 88 % en Prudent, 77 % en Moyen et 64 % en Osé.')].filter(Boolean);
  }, { tall: true });
  if (top != null) $('sheet-body').scrollTop = top;
}

/* ---------- Pari sur le match du jour, depuis la fiche du joueur ou le ticket ---------- */
const nextOf = (team) => day().value?.find((g) => g.state === 'pre' && !g.note && (g.home.id === team || g.away.id === team));
function legFor(g, m, p, { stat, n, dir }) {
  return legOf(g, p, stat, n, dir, LINES[stat] && regular(p) ? chanceOf(forecast(g, m, p, stat), n, dir) : null);
}
// Le score et les stats d'un match, en direct ou terminé.
async function loadResult(gid) {
  const data = await getJSON(`${SITE}/summary?event=${gid}`);
  const c = data.header.competitions[0], { type, period, displayClock } = c.status;
  const players = {};
  for (const t of data.boxscore?.players || []) {
    const { keys, athletes = [] } = t.statistics?.[0] || {};
    for (const a of athletes) {
      if (!a.stats?.length) continue;
      const v = Object.fromEntries(keys.map((k, i) => [k, a.stats[i]])), num = (k) => Number.parseInt(v[k], 10) || 0;
      const [fgm, fga, tpm, tpa, ftm, fta] = ['fieldGoalsMade-fieldGoalsAttempted', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'freeThrowsMade-freeThrowsAttempted'].flatMap((k) => (v[k] || '0-0').split('-').map(Number));
      const line = { min: num('minutes'), pts: num('points'), reb: num('rebounds'), ast: num('assists'), stl: num('steals'), blk: num('blocks'), to: num('turnovers'), pf: num('fouls'), fgm, fga, tpm, tpa, ftm, fta };
      if (Object.values(line).some(Boolean)) players[a.athlete.id] = line;
    }
  }
  const score = (where) => Number(c.competitors.find((x) => x.homeAway === where)?.score) || 0;
  const off = /POSTPONED|CANCELED|SUSPENDED/.test(type.name);
  return {
    state: off ? 'off' : type.completed ? 'post' : type.state === 'post' ? 'off' : type.state, home: score('home'), away: score('away'), players,
    note: off ? 'Reporté' : type.name === 'STATUS_HALFTIME' ? 'Mi-temps' : type.state === 'in' ? `${period > 4 ? 'Prol.' : `QT${period}`} ${displayClock || ''}`.trim() : '',
  };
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
  out.push(daySection());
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
  // Le pari affiché, pour le match du jour : null s'il n'y a pas de match, undefined pendant le chargement.
  offer(p, bet) {
    const g = p.active && p.team && nextOf(p.team);
    if (!g) return null;
    const box = match(g), known = box.value?.players.find((x) => x.id === p.id);
    if (!box.value && !box.error) return undefined;
    return {
      leg: known ? legFor(g, box.value, known, bet) : legOf(g, p, bet.stat, bet.n, bet.dir, null), gone: known ? absent(known) : GONE.includes(p.out),
      text: `${dayWord(g.date)} ${g.home.id === p.team ? 'vs' : '@'} ${(g.home.id === p.team ? g.away : g.home).name}`,
    };
  },
  // Recalcule un pari du ticket avec les dernières infos ; null si on ne peut pas (encore).
  refresh(leg, load) {
    const g = leg.t === 'p' && day().value?.find((x) => x.id === leg.gid);
    const m = g && g.state === 'pre' && (load ? match(g) : stock.get(`nba-match-${g.id}`))?.value, p = m && m.players.find((x) => x.id === leg.id);
    return p ? { ...legFor(g, m, p, { stat: leg.k, n: leg.n, dir: leg.dir }), gone: absent(p) } : null;
  },
  result: loadResult,
  face,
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
