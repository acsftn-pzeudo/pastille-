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
  return [...found.values()].slice(0, 10).map((p) => ({ ...p, photo: `https://a.espncdn.com/i/headshots/nba/players/full/${p.id}.png` }));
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


const nbaDay = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => d.toLocaleDateString('fr-FR', { timeZone: 'America/New_York', ...opts });

SPORTS.nba = {
  label: 'NBA',
  stats: STATS,
  main: ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'pra', 'dd'],
  firstBet: { stat: 'pts', n: 10, dir: 'over' },
  aliases: ALIASES,
  special: [[/(?:^|\s)(?:triple[ -]?double|td)(?=\s|$)/, 'td'], [/(?:^|\s)(?:double[ -]?double|dd)(?=\s|$)/, 'dd']],
  nicknames: NICKNAMES,
  placeholder: 'Joueur, ou « LeBron 25 pts »',
  hero: ['Est-ce que ça passe, match après match ?', 'Cherche un joueur NBA et une stat. Chaque match devient une pastille : verte si le seuil est atteint, rouge sinon.'],
  examples: ['LeBron James 20 pts', 'Wembanyama 3 contres', 'Stephen Curry 5 tirs à 3', 'Jokic triple-double'],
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
        color: /^[0-9a-f]{6}$/i.test(a.team?.color || '') ? a.team.color : '2a313c',
        photo: `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`,
        info: [a.team?.displayName, a.displayJersey, a.position?.abbreviation, a.active === false && 'plus en activité'],
      },
      seasons: latest.seasons,
      recent: [...(previous?.games || []), ...latest.games],
      partial: latest.seasons.length > 2, // la série peut remonter avant les deux saisons chargées
    };
  },

  // Par défaut : la saison dernière, sinon la plus récente disponible.
  defaultSeason: (seasons) => (seasons.includes(CURRENT - 1) ? CURRENT - 1 : seasons[0]),
  quickSeasons: (seasons) => {
    const quick = seasons.filter((y) => y >= CURRENT - 1).sort((a, b) => a - b);
    return quick.length ? quick : seasons.slice(0, 1);
  },
  seasonName: (y) => `${y - 1}-${String(y).slice(-2)}`,
  seasonLabel: (y) => `${y - 1}-${String(y).slice(-2)}${y === CURRENT ? ' (en cours)' : ''}`,

  filters: [
    { key: 'comp', label: 'Compétition', options: [['all', 'Saison + playoffs'], ['reg', 'Saison régulière'], ['po', 'Playoffs et play-in']], test: (g, v) => (v === 'po') === g.playoff },
    { key: 'venue', label: 'Lieu', options: [['all', 'Domicile + extérieur'], ['home', 'Domicile'], ['away', 'Extérieur']], test: (g, v) => (v === 'home') === g.home },
  ],
  month: (g) => nbaDay(g.date, { month: 'short' }),
  axisLabel: (g) => g.opp,
  lastText: (g) => `jusqu'au ${nbaDay(g.date)}`,
  tip: (g) => [`${g.home ? 'contre' : 'chez'} ${g.oppName}`, `${nbaDay(g.date)}, ${g.win ? 'victoire' : 'défaite'} ${g.score}`, `${g.min} min${g.playoff ? ', playoffs' : ''}`],
  headline: [['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes'], ['min', 'Minutes']].map(([k, t]) => [t, (list) => average(list, STATS[k].get)]),
  columns: [
    ['Date', (g) => nbaDay(g.date), true], ['Adversaire', (g) => `${g.home ? 'vs' : '@'} ${g.opp}`, true], ['Score', (g) => `${g.win ? 'V' : 'D'} ${g.score}`, true],
    ['Min', (g) => g.min], ['Pts', (g) => g.pts], ['Reb', (g) => g.reb], ['Pas', (g) => g.ast], ['3 pts', (g) => `${g.tpm}/${g.tpa}`],
    ['Int', (g) => g.stl], ['Ctr', (g) => g.blk], ['BP', (g) => g.to], ['Tirs', (g) => `${g.fgm}/${g.fga}`], ['LF', (g) => `${g.ftm}/${g.fta}`],
  ],
  career: [['pts', 'Pts'], ['reb', 'Reb'], ['ast', 'Pas'], ['tpm', '3 pts'], ['stl', 'Int'], ['blk', 'Ctr'], ['min', 'Min']].map(([k, t]) => [t, (list) => average(list, STATS[k].get)]),
};
}
