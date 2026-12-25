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
    const late = { STATUS_HALFTIME: 'Mi-temps', STATUS_POSTPONED: 'Reporté', STATUS_CANCELED: 'Annulé' }[type.name];
    return {
      id: e.id, date: new Date(e.date), state: type.state, home: side('home'), away: side('away'),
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
    means.set(l.athlete.id, { pts: all.avgPoints || 0, reb: all.avgRebounds || 0, ast: all.avgAssists || 0 });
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
  side(g.away), h('span', { class: 'g-mid' }, middle), side(g.home));
}

let shownTeam = null;
function openGame(g) {
  shownTeam = g.away.id;
  openSheet(`${g.away.name} - ${g.home.name}`, () => {
    const team = [g.away, g.home].find((t) => t.id === shownTeam);
    const box = live(`nba-equipe-${team.id}`, 3e5, () => loadTeam(team));
    const line = (p) => personRow({ ...p, s: 'nba' }, p.mean ? `${dec(p.mean.pts)} pts · ${dec(p.mean.reb)} reb · ${dec(p.mean.ast)} pas` : `${p.pos ? `${p.pos}, ` : ''}pas encore joué`,
      () => visit('nba', p, { stat: 'pts', n: Math.max(5, Math.floor((p.mean?.pts || 10) / 5) * 5), dir: 'over' }, p.mean && String(CURRENT)), p.out && h('span', { class: 'tag' }, p.out));
    return [
      seg('Équipe', [[g.away.id, g.away.name], [g.home.id, g.home.name]], shownTeam, (v) => { shownTeam = v; redraw(); }),
      box.value ? h('div', { class: 'list' }, box.value.map(line))
        : box.error ? h('p', { class: 'empty' }, 'L\'effectif n\'a pas pu être chargé, réessaie dans un instant.') : skeletonList(7),
    ];
  });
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

  // Par défaut : la saison dernière, sinon la plus récente disponible.
  defaultSeason: (seasons) => (seasons.includes(CURRENT - 1) ? CURRENT - 1 : seasons[0]),
  quickSeasons: (seasons) => {
    const quick = seasons.filter((y) => y >= CURRENT - 1).sort((a, b) => a - b);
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
