'use strict';
/* Moteur commun aux ligues suivies par ESPN (NBA, NHL, football) : calendrier, effectifs, écran de match, paris du jour.
   Chaque ligue apporte ses stats, son calcul des chances et ses textes : voir nba.js, nhl.js et foot.js.
   Le football suit plusieurs championnats à la fois : il va chercher ses données lui-même (C.own).
   Le résultat est un objet SPORTS.xxx, le même pour chaque sport, utilisé par app.js et paris.js. */
const SPORTS = {};

// base : l'identité de la ligue. setup(E) renvoie ce qui lui est propre (C) ; E = les outils du moteur.
function league(base, setup) {
const { key, size: SIZE } = base;
const API = 'https://site.web.api.espn.com/apis';
const V3 = `${API}/common/v3/sports/${base.path}`;
const ATHLETES = `${V3}/athletes`;
const SITE = `https://site.api.espn.com/apis/site/v2/sports/${base.path}`;
const now = new Date();
const CURRENT = (now >= new Date(now.getFullYear(), ...base.opens) ? now.getFullYear() + 1 : now.getFullYear()) - (base.soccer ? 1 : 0); // 2027 = saison 2026-27 ; au foot, ESPN la nomme 2026
// À partir d'avril, ESPN répond par défaut avec les seuls playoffs : les moyennes et la force des équipes restent celles de la saison.
const LATE = !base.soccer && now.getMonth() >= 3 && now < new Date(now.getFullYear(), ...base.opens), REG = LATE ? `&season=${CURRENT}&seasontype=2` : '';
const FIRST = 1994; // ESPN n'a pas le match par match avant 1993-94
const DRAW = Boolean(base.soccer); // le match nul existe, et l'équipe qui reçoit est citée en premier
const ORDER = DRAW ? ['home', 'away'] : ['away', 'home'], sideNo = (where) => (where === 'home' ? 1 : 0);
const SINCE = DRAW ? 'comme titulaire' : 'cette saison'; // les matchs comptés dans « 8/10 »

const total = (list) => list.reduce((a, b) => a + b, 0);
const several = (t) => /s$/.test(t.name); // les Knicks, le Heat, l'Avalanche
const named = (t, many, one, vowel) => (several(t) ? `${many} ${t.name}` : /^[AEIOU]/.test(t.name) ? `${vowel}${t.name}` : `${one} ${t.name}`);
const the = (t) => named(t, 'les', 'le', 'l\''), ofThe = (t) => (DRAW ? (/^(PSG|Havre)/.test(t.name) ? `du ${t.name}` : /^[AEIOUYÉÎ]/.test(t.name) ? `d'${t.name}` : `de ${t.name}`) : named(t, 'des', 'du', 'de l\'')), toThe = (t) => named(t, 'aux', 'au', 'à l\'');
const big = (text) => text[0].toUpperCase() + text.slice(1);
const nth = (n) => (n === 1 ? 'le' : `${n}e`);

/* ---------- Joueurs ---------- */
const face = (id) => (DRAW ? `foot:${id}` : `https://a.espncdn.com/combiner/i?img=/i/headshots/${key}/players/full/${id}.png&w=350&h=254`); // au football, voir FACES dans app.js

async function searchPlayers(name, signal) {
  const q = encodeURIComponent(name), [sport, code] = base.path.split('/');
  // La recherche générale connaît les retraités, celle de la ligue est plus complète pour les actifs.
  const [all, own] = await Promise.allSettled([
    getJSON(`${API}/search/v2?query=${q}&limit=50&type=player`, signal),
    getJSON(`${API}/common/v3/search?query=${q}&limit=20&type=player&sport=${sport}&league=${code}`, signal),
  ]);
  if (all.status === 'rejected' && own.status === 'rejected') throw all.reason;
  const found = new Map(), mine = new RegExp(`~l:${base.uid}~a:(\\d+)`);
  for (const group of all.value?.results || []) {
    for (const c of group.contents || []) {
      const id = mine.exec(c.uid || '')?.[1];
      if (id) found.set(id, { id, name: c.displayName, team: c.subtitle || '' });
    }
  }
  for (const c of own.value?.items || []) {
    if (!found.has(c.id)) found.set(c.id, { id: c.id, name: c.displayName, team: c.teamRelationships?.[0]?.displayName || '' });
  }
  return [...found.values()].slice(0, 10).map((p) => ({ ...p, photo: face(p.id) }));
}

// Une saison finie ne change plus. Celle en cours est relue après 20 minutes ; calme : l'équipe du joueur n'a pas fini
// de match depuis ce matin, donc une copie du jour suffit.
const cache = new Map();
function loadSeason(id, season, calme) { // calme : précisé seulement par l'analyse d'un match, qui passe par la file d'attente
  const k = `${id}/${season || 'latest'}`, name = `${key}-log3-${id}-${season || 'latest'}`;
  const good = (at) => Date.now() - at < (season && season < CURRENT ? 12e8 : 12e5) || (calme && codeOf(at) === dayCode());
  const hit = cache.get(k);
  if (hit && good(hit.at)) return hit.p;
  const box = { at: Date.now() };
  box.p = (async () => {
    const old = await disk.get(name), copy = () => { box.at = old.at; return { ...old.v, games: old.v.games.map((g) => ({ ...g, date: new Date(g.date) })) }; };
    if (old && good(old.at)) return copy();
    try {
      const log = parseLog(await (calme == null ? getJSON : pooled)(`${ATHLETES}/${id}/gamelog${season ? `?season=${season}` : ''}`));
      disk.set(name, log);
      return log;
    } catch (e) { if (old && !e.status) return copy(); throw e; } // hors ligne : la dernière copie
  })();
  box.p.catch(() => cache.delete(k));
  cache.set(k, box);
  return box.p;
}

// Pour chaque saison, les équipes en trois groupes : les 10 meilleures défenses (def) et attaques (att), les 10 moins bonnes, les autres.
let ranksNow = null;
const ranks = (y) => once(`rangs-${y}`, 216e5, () => disk.use(`${key}-rangs-${y}`, y === CURRENT ? 432e5 : 26e8, async () => {
  const data = await getJSON(`https://site.web.api.espn.com/apis/v2/sports/${base.path}/standings?season=${y}&type=0&level=2`), out = { def: {}, att: {} };
  const rows = (data.children || []).flatMap((c) => c.standings?.entries || []).map((e) => {
    const v = (n) => e.stats.find((x) => x.name === n)?.value || 0, n = v('gamesPlayed') || v('wins') + v('losses') + v('otLosses');
    return { ids: [e.team.id, e.team.abbreviation?.trim()], n, def: v('pointsAgainst') / n, att: -v('pointsFor') / n };
  });
  if (rows.length < 20 || rows.some((r) => !(r.n >= 8) || !r.def)) return out; // début de saison : trop tôt pour classer
  for (const k of ['def', 'att']) rows.sort((a, b) => a[k] - b[k]).forEach((r, i) => r.ids.forEach((id) => { out[k][id] = i < 10 ? 'top' : i >= rows.length - 10 ? 'low' : 'mid'; }));
  return out;
})).then((r) => { if (y === CURRENT) ranksNow = r; return r; });
const stamp = async (games) => {
  const years = [...new Set(games.map((g) => g.season))], all = await Promise.all(years.map((y) => ranks(y).catch(() => null)));
  for (const g of games) { const r = all[years.indexOf(g.season)]; g.def = r?.def[g.foe]; g.att = r?.att[g.foe]; }
  return games;
};

// Sans saison précisée, ESPN répond 500 pour beaucoup d'anciens (Jordan, Shaq, Iverson).
// N'importe quelle saison jouée donne la liste complète : on en sonde quelques-unes.
async function loadLatest(id) {
  const last = await disk.get(`${key}-fin-${id}`); // ancien joueur déjà ouvert : on connaît sa dernière saison
  if (last) return loadSeason(id, last.v);
  try {
    return await loadSeason(id);
  } catch (e) {
    if (!e.status) throw e;
    // Dès qu'une saison répond, on a la liste : inutile d'attendre les autres.
    const years = Array.from({ length: 11 }, (_, i) => 2014 - 2 * i), asked = years.map((y) => loadSeason(id, y));
    const first = await Promise.any(asked.map((p) => p.then((l) => (l.seasons.length ? l : Promise.reject(l))))).catch(() => null);
    if (first) { disk.set(`${key}-fin-${id}`, first.seasons[0]); return loadSeason(id, first.seasons[0]); }
    const tries = await Promise.allSettled(asked);
    const logs = tries.filter((x) => x.status === 'fulfilled').map((x) => x.value);
    if (!logs.length) {
      if (tries.every((x) => x.reason.status === 404)) return { season: null, seasons: [], games: [] }; // carrière trop ancienne
      throw e;
    }
    return logs[0];
  }
}

function parseLog(data) {
  const filter = data.filters?.find((f) => f.name === 'season');
  const seasons = (filter?.options || []).map((o) => Number(o.value)).filter((y) => y >= FIRST).sort((a, b) => b - a);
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
        const line = C.row((n) => row.stats[col[n]], row.stats);
        if (!line) continue; // pas entré en jeu
        const home = ev.atVs !== '@';
        games.push({
          id: row.eventId, date: new Date(ev.gameDate), season, playoff, home, us: ev.homeTeamId === ev.opponent?.id ? ev.awayTeamId : ev.homeTeamId,
          foe: ev.opponent?.id, opp: ev.opponent?.abbreviation || '?', oppName: ev.opponent?.displayName || ev.opponent?.abbreviation || '?',
          win: ev.gameResult === 'W', tie: ev.gameResult === 'T',
          score: home ? `${ev.homeTeamScore}-${ev.awayTeamScore}` : `${ev.awayTeamScore}-${ev.homeTeamScore}`, ...line,
        });
      }
    }
  }
  games.sort((a, b) => a.date - b.date);
  games.forEach((g, i) => { g.tired = i > 0 && g.date - games[i - 1].date < 36 * 36e5; }); // a joué la veille
  return { season, seasons, games };
}

/* ---------- Équipes, matchs du jour, meilleurs joueurs ---------- */
const teamLogo = (abbr, dark) => `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${key}/500${dark ? '-dark' : ''}/${abbr.toLowerCase()}.png&w=160&h=160&transparent=true`;
const INJURIES = { out: 'Absent', 'day-to-day': 'Incertain', questionable: 'Incertain', doubtful: 'Peu probable', suspension: 'Suspendu', 'injured reserve': 'Absent' };
const injury = (list) => INJURIES[(list?.[0]?.status || '').toLowerCase()] || null;
// Une couleur trop claire (jaune, blanc) laisse la place à la seconde couleur de l'équipe.
const teamInk = (team) => {
  const ok = (c) => /^[0-9a-f]{6}$/i.test(c || '');
  if (!ok(team?.color)) return '2a313c';
  return luminance(team.color) > 0.3 && ok(team.alternateColor) && luminance(team.alternateColor) < 0.3 ? team.alternateColor : team.color;
};

// Où en est le match, en court.
const clockNote = (status, season) => ({ STATUS_POSTPONED: 'Reporté', STATUS_CANCELED: 'Annulé', STATUS_SUSPENDED: 'Interrompu' }[status.type.name] || C.clock(status, season?.type === 3)); // 3 : playoffs

// La journée suit l'heure de New York (Paris au football) et change à 4 h là-bas (10 h à Paris), une fois les matchs de la nuit finis.
const ZONE = DRAW ? 'Europe/Paris' : 'America/New_York';
const NEW_YORK = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const codeOf = (ms) => NEW_YORK.format(ms - 144e5);
const dayCode = (off = 0) => codeOf(Date.now() + off * 864e5);
// Cote américaine (-125, +105) en probabilité, marge du bookmaker enlevée.
const implied = (o) => { const v = Number(String(o ?? '').replace(/^even$/i, '100')); return v ? (v < 0 ? -v / (100 - v) : 100 / (100 + v)) : null; };
const fair = (a, b) => { const [x, y] = [implied(a), implied(b)]; return x && y ? x / (x + y) : null; };
// ESPN retire les cotes de la liste des matchs dès le coup d'envoi : on garde les dernières vues, une semaine.
let quotes = null;
function quote(gid, now) {
  quotes ||= store.get(`cotes-${key}`, {});
  if (now?.line && (!quotes[gid] || JSON.stringify({ ...quotes[gid], at: 0 }) !== JSON.stringify({ ...now, at: 0 }))) {
    quotes[gid] = { ...now, at: Date.now() };
    for (const id in quotes) if (Date.now() - quotes[id].at > 6048e5) delete quotes[id];
    store.set(`cotes-${key}`, quotes);
  }
  if (!quotes[gid]) return {};
  const { at, ...odds } = quotes[gid];
  return odds;
}
// Les équipes de la ligue : nom, sigle, couleur. Une des deux adresses refuse parfois les navigateurs : on essaie l'autre.
const listTeams = () => getJSON(`${API}/site/v2/sports/${base.path}/teams?limit=32`).catch(() => getJSON(`${SITE}/teams?limit=32`));
const book = () => C.own?.book() || once('equipes', 864e5, () => disk.use(`${key}-equipes`, 864e6, async () => (await listTeams()).sports[0].leagues[0].teams
  .map(({ team: t }) => ({ id: t.id, abbr: t.abbreviation, name: t.shortDisplayName || t.name, full: t.displayName, color: teamInk(t) }))));
const sideOf = (e, where, ink) => {
  const c = e.competitions[0].competitors.find((x) => x.homeAway === where);
  return { id: c.team.id, abbr: c.team.abbreviation, name: c.team.shortDisplayName || c.team.displayName, color: ink(c.team), score: Number(c.score?.value ?? c.score) || 0, record: (c.records?.[0]?.summary ?? c.record?.[0]?.displayValue) || '' };
};
// Un match tel que le donne le calendrier d'une équipe.
function gameFrom(e, teams) {
  if (C.own) return C.own.gameFrom(e, teams);
  const { status } = e.competitions[0], side = (where) => sideOf(e, where, (t) => teams.find((x) => x.id === t.id)?.color || '2a313c');
  if (!status || e.competitions[0].competitors.length < 2) return null;
  return { id: e.id, date: new Date(e.date), state: status.type.state, done: Boolean(status.type.completed), home: side('home'), away: side('away'), line: null, spread: 0, note: clockNote(status, e.seasonType) || (status.type.state === 'post' ? 'Terminé' : ''), ...quote(e.id) };
}
const loadDay = async (code = dayCode()) => (await disk.last(`${key}-programme-${code}`, () => readDay(code))).map((g) => ({ ...g, date: new Date(g.date) }));
async function readDay(code) {
  if (C.own) return C.own.readDay(code);
  const data = await getJSON(`${SITE}/scoreboard?dates=${code.replaceAll('-', '')}`);
  return (data.events || []).map((e) => {
    const side = (where) => sideOf(e, where, (t) => teamInk(t));
    const odds = e.competitions[0].odds?.find((o) => o?.overUnder);
    const g = {
      id: e.id, date: new Date(e.date), state: e.status.type.state, home: side('home'), away: side('away'), line: odds?.overUnder || null, spread: odds?.spread || 0,
      note: clockNote(e.status, e.season) || (e.status.type.state === 'post' ? 'Terminé' : ''), ...C.more?.(e.competitions[0], odds),
    };
    const { line, spread, win = null, over = null } = g;
    return Object.assign(g, quote(e.id, g.state === 'pre' && { line, spread, win, over }));
  });
}
// Scores relus toutes les 25 s quand un match se joue ou va commencer, toutes les 5 min sinon.
const TODAY = `${key}-jour`;
let dayIs = dayCode();
const day = () => {
  if (dayIs !== dayCode()) { dayIs = dayCode(); stock.delete(TODAY); } // appli restée ouverte : la liste de la veille ne passe pas pour celle du jour
  const old = stock.get(TODAY)?.value;
  const hot = !old || old.some((g) => g.state === 'in' || (g.state === 'pre' && !g.note && g.date - Date.now() < 3e5));
  return live(TODAY, hot ? 25e3 : 3e5, () => loadDay());
};
// Un autre jour que celui en cours : off = -1 pour la veille, 1 pour le lendemain.
function dayAt(off) {
  if (!off) return day();
  const code = dayCode(off), old = stock.get(`${TODAY}-${code}`)?.value;
  return live(`${TODAY}-${code}`, old?.some((g) => g.state === 'in') ? 25e3 : off < 0 ? 36e5 : 6e5, () => loadDay(code));
}
const findGame = (gid) => { for (const [k, box] of stock) { const g = k.startsWith(TODAY) && box.value?.find((x) => x.id === gid); if (g) return g; } return null; };
// Un jour sans match, ou une fois les matchs de la nuit tous finis, les paris proposés sont ceux du programme suivant.
const nextOff = () => (day().value?.every((g) => g.state === 'post' || (g.state === 'pre' && g.note)) ? 1 : 0);
const soon = () => dayAt(nextOff()).value;
// Ces matchs sont-ils pour demain ? À 8 h du matin, ceux de la nuit suivante sont encore ceux du jour.
const nightOf = (ms) => new Date(ms - 18e6).toDateString();
const ahead = () => { const g = nextOff() && soon()?.[0]; return Boolean(g) && nightOf(Number(g.date)) !== nightOf(Date.now()); };

async function loadTops(k) {
  if (C.own) return C.own.tops(k);
  const [group, name] = C.tops[k];
  const [data, inks] = await Promise.all([getJSON(`${V3}/statistics/byathlete?isqualified=true&limit=12${REG}&sort=${group}.${name}:desc`), C.inks?.().catch(() => null)]); // sans les couleurs, un gris fait l'affaire
  const read = ({ categories }, g, n) => Number(categories.find((c) => c.name === g).totals[data.categories.find((c) => c.name === g).names.indexOf(n)]);
  return data.athletes.map((row) => {
    const a = row.athlete, t = a.teams?.[0];
    return { id: a.id, name: a.displayName, color: inks?.[a.teamId] || teamInk(t), photo: face(a.id), team: t?.displayName || a.teamName || '', value: read(row, group, name), games: read(row, 'general', 'games') };
  });
}

// L'effectif d'une équipe, des joueurs les plus importants aux autres.
async function loadTeam(team) {
  if (C.own) return C.own.team(team);
  const [roster, stats, more] = await Promise.allSettled([getJSON(`${SITE}/teams/${team.id}/roster`), getJSON(`${SITE}/teams/${team.id}/athletes/statistics?${REG.slice(1)}`), C.means?.()]);
  if (roster.status === 'rejected') throw roster.reason;
  const means = new Map(more.value || []);
  for (const l of stats.value?.results?.[0]?.leaders || []) {
    means.set(l.athlete.id, C.mean(Object.fromEntries((l.statistics || []).flatMap((c) => c.stats || []).map((x) => [x.name, x.value]))));
  }
  return roster.value.athletes.flatMap((a) => a.items || [a]).map((a) => ({
    id: a.id, name: a.displayName, color: team.color, photo: face(a.id), team: team.name, out: injury(a.injuries), pos: C.positions[a.position?.abbreviation] || '', mean: means.get(a.id), ...C.kindOf?.(a.position?.abbreviation),
  })).sort(C.order);
}

const logoImg = (t, dark) => (C.own ? C.own.logo(t, dark) : h('img', { alt: '', loading: 'lazy', src: teamLogo(t.abbr ?? t, dark), onerror: (e) => e.target.remove() }));
// board : sur la couleur de l'équipe. Deux logos s'y perdent (rouge sur rouge, bleu sur bleu) : ils passent en blanc.
const teamBadge = (t, board = false) => { const abbr = t.abbr ?? t; return h('span', { class: board && ['nba HOU', 'nhl STL'].includes(`${key} ${abbr}`) ? 'crest white' : 'crest', 'aria-hidden': 'true' }, abbr, logoImg(t, board || darkMode.matches)); }; // t : une équipe, ou son sigle

let shownDay = 0; // jour affiché à l'accueil, 0 = aujourd'hui
const whenWord = (g) => (g.date < Date.now() ? 'Imminent' : dayWord(g.date)); // l'heure est passée, le match va commencer
const brief = (note) => note.replace(/^(\de) tiers /, '$1 ').replace(/prolongation/i, (x) => `${x[0]}rol.`); // « 3e 11:27 » : la place manque entre deux logos
// mini : deux par ligne, pour les journées chargées.
function gameCard(g, mini = false, titled = shownDay) { // titled : le jour est déjà écrit au-dessus
  const [one, two] = ORDER.map((w) => g[w]), side = (t) => h('span', { class: 'g-side' }, teamBadge(t, true), h('b', null, mini ? t.abbr : t.name), !mini && h('small', null, t.record));
  const pts = (t) => h('span', { 'data-roll': '' }, String(t.score));
  const night = g.date.getHours() < 8, when = !titled ? whenWord(g) : !night ? '' : mini ? 'nuit' : 'Dans la nuit';
  // Le favori des bookmakers prend la place du jour quand il n'apprend rien (« Cette nuit » sur tous les matchs).
  const best = !g.win ? null : DRAW ? { t: g.win >= g.loss ? g.home : g.away, p: Math.max(g.win, g.loss) } : { t: g.win >= 0.5 ? g.home : g.away, p: Math.max(g.win, 1 - g.win) };
  const top = best && (titled || ['Aujourd\'hui', 'Ce soir', 'Cette nuit'].includes(when)) ? best.t : null, odds = top && percent(best.p);
  const middle = g.state === 'pre' && !g.note ? [h('b', { class: 'num' }, hour(g.date)), top ? h('small', { class: 'num' }, `${top.abbr} ${odds}`) : when && h('small', null, when)]
    : [g.state !== 'pre' && h('b', { class: 'num' }, pts(one), ' - ', pts(two)), h('small', { class: g.state === 'in' ? 'onair' : null }, mini ? brief(g.note) : g.note)];
  return h('button', { type: 'button', class: mini ? 'game mini' : 'game', style: `--a:${deep(one.color)};--b:${deep(two.color)}`, 'data-k': `game-${g.id}`,
    'aria-label': `${DRAW ? `${one.name} contre ${two.name}` : `${g.away.name} chez ${g.home.name}`}, ${g.state === 'pre' && !g.note ? `${dayWord(g.date)} ${hour(g.date)}${top ? `, ${top.name} à ${odds}` : ''}` : `${one.score} à ${two.score}, ${g.note}`}`, onclick: () => openGame(g, null, true) }, // depuis la page d'un championnat, « Retour » y ramène
  side(one), h('span', { class: 'g-mid' }, middle), side(two), !mini && h('span', { class: 'g-more' }, g.state === 'pre' ? 'Voir l\'analyse' : 'Voir le match', chevron()));
}

/* ---------- Analyse d'un match : données ---------- */
// Une même donnée demandée par plusieurs écrans n'est chargée qu'une fois.
const kept = new Map();
function once(name, ttl, load) {
  const hit = kept.get(name);
  if (hit && Date.now() - hit.at < ttl) return hit.p;
  const p = load();
  kept.set(name, { at: Date.now(), p });
  p.catch(() => kept.delete(name));
  return p;
}
// Toutes les équipes : ce qu'elles font (own) et ce que leurs adversaires font contre elles (opp).
const allTeams = () => once('ligue', 36e5, () => disk.use(`${key}-ligue`, 36e5, () => getJSON(`${V3}/statistics/byteam?limit=${SIZE}${REG}`).then(C.teams)));
const leagueMean = (teams, side, k) => { const all = Object.values(teams); return total(all.map((t) => t[side][k])) / all.length; };
// 1 = la plus grande valeur de la ligue.
const rankOf = (teams, id, side, k) => 1 + Object.values(teams).filter((t) => t[side][k] > teams[id][side][k]).length;

// Saison régulière, et en fin d'année le play-in et les playoffs à la suite.
const schedule = (id) => once(`calendrier-${id}`, 6e5, async () => {
  if (C.own) return C.own.schedule(id);
  const get = (more) => getJSON(`${SITE}/teams/${id}/schedule?season=${CURRENT}${more}`);
  if (!LATE) return get('');
  const [all, ...rest] = await Promise.all([get('&seasontype=2'), ...[5, 3].map((t) => get(`&seasontype=${t}`).catch(() => null))]);
  return { ...all, events: [...(all.events || []), ...rest.flatMap((x) => x?.events || [])] };
});
async function loadResults(team, until) {
  const data = await schedule(team.id);
  return data.events.filter((e) => e.competitions[0].status.type.completed && new Date(e.date) < until).map((e) => {
    const both = e.competitions[0].competitors, us = both.find((c) => c.team.id === team.id), them = both.find((c) => c.team.id !== team.id);
    return { date: new Date(e.date), opp: them.team.id, us: Number(us.score?.value), them: Number(them.score?.value) };
  }).filter((r) => DRAW || r.us || r.them).sort((a, b) => a.date - b.date);
}
const teamOf = (t) => once(`equipe-${t.id}`, 6e5, () => loadTeam(t));

// Les lignes des bookmakers sur les joueurs, publiées le jour du match : « 24,5 points », et la chance qu'elles donnent au « plus ».
// Deux cotes se suivent, plus puis moins ; leur somme dépasse 100 %, c'est la marge, qu'on retire.
async function loadLines(g) {
  const { items = [] } = await getJSON(`https://sports.core.api.espn.com/v2/sports/${base.path.replace('/', '/leagues/')}/events/${g.id}/competitions/${g.id}/odds/100/propBets?limit=400`), out = new Map(), wait = new Map();
  for (const x of items) {
    const k = C.market[x.type?.name], id = /athletes\/(\d+)/.exec(x.athlete?.$ref || '')?.[1], at = x.current?.target?.value, odd = Number(x.odds?.decimal?.value), name = `${id}|${k}`;
    if (!k || !id || !(at > 0) || !(odd > 1) || out.has(name)) continue;
    const over = wait.get(`${name}|${at}`);
    if (over) out.set(name, { at, p: odd / (odd + over) }); else wait.set(`${name}|${at}`, odd);
  }
  return out;
}
async function loadMatch(g) {
  if (C.own) return C.own.match(g);
  const [teams, lines, ...rosters] = await Promise.all([allTeams(), C.market ? loadLines(g).catch(() => null) : null, teamOf(g.away), teamOf(g.home), C.before?.()]);
  const core = rosters.slice(0, 2).flatMap((list, side) => C.core(list, g, side).map((p) => ({ ...p, side })));
  const played = (t) => (stock.get(TODAY)?.value || []).some((x) => x.state === 'post' && (x.home.id === t.id || x.away.id === t.id)), done = [g.away, g.home].map(played);
  const logs = await Promise.allSettled(core.map((p) => loadSeason(p.id, CURRENT, !done[p.side])));
  if (core.length && logs.every((l) => l.status === 'rejected')) throw logs[0].reason;
  const players = core.map((p, i) => ({ ...p, games: (logs[i].value?.games || []).filter((x) => x.date < g.date) })).filter((p) => p.games.length)
    .map((p) => ({ ...p, ids: new Set(p.games.map((x) => x.id)), avg: Object.fromEntries(C.averages.map((k) => [k, total(p.games.map((x) => x[k])) / p.games.length])) }));
  return { league: teams, players, lines };
}
// Une fois le match commencé, l'analyse d'avant-match ne change plus : on ne la recharge pas.
const match = (g) => live(`${key}-match-${g.id}`, g.state === 'pre' ? C.own?.pace(g) || 12e5 : 432e5, () => loadMatch(g));

/* ---------- Paris d'un match ---------- */
const CEILING = { 0.8: 0.92, 0.65: 0.8, 0.5: 0.65 }; // au-delà, le pari est trop évident pour rapporter
const GONE = ['Absent', 'Suspendu'];
const flips = new Map(); // « et s'il ne jouait pas ? » : choix faits à la main, prioritaires sur l'annonce
const announced = (p) => Boolean(p.bench) || GONE.includes(p.out);
const absent = (p) => flips.get(p.id) ?? announced(p);
const goneText = (p) => (p.bench ? 'Remplaçant annoncé' : 'Annoncé absent');
const chanceOf = (f, n, dir) => (dir === 'under' ? 1 - C.chance(f, n + 1) : C.chance(f, n));

// Dans quels matchs passés ce pari aurait été réussi : sert à lier deux paris sur le même joueur.
function hitWeights(p, k, dir, c) {
  const x = p.games.map(C.stats[k].get), out = x.map(() => 0);
  let need = c * x.length;
  for (const v of [...new Set(x)].sort((a, b) => (dir === 'under' ? a - b : b - a))) {
    const ties = x.flatMap((w, i) => (w === v ? [i] : [])), part = Math.min(1, need / ties.length);
    ties.forEach((i) => { out[i] = Math.round(part * 100) / 100; });
    need -= part * ties.length;
    if (need < 0.001) break;
  }
  return out;
}
const matchName = (g) => ORDER.map((w) => g[w].name).join(' - ');
const legOf = (g, p, k, n, dir, c) => ({
  t: 'p', s: key, id: p.id, name: p.name, color: p.color, gid: g.id, date: Number(g.date), match: matchName(g), k, n, dir,
  p: c, u: c != null && p.games ? hitWeights(p, k, dir, c) : null, side: p.side,
});
/* Lien entre deux paris d'un même match, de −1 à 1. Chaque pari est placé sur deux axes indépendants : l'écart au score et le total.
   Mesuré sur la saison en cours, puis vérifié sur des matchs qui n'avaient pas servi à la mesure. */
const axes = (l) => {
  if (l.t === 'd') return l.side == null ? [0, 0] : [(l.side ? 1 : -1) * Math.SQRT2 * (C.pull[l.k]?.[0] || 0), 0]; // duel entre adversaires : lié à l'écart au score, pas au total
  if (C.sport.bets?.[l.t]?.axes) return C.sport.bets[l.t].axes(l);
  if (l.t === 'w' || l.t === 'r') { const k = l.reg ? C.leadTie[l.reg] : 1; return [l.who === 'home' ? k : l.who === 'away' ? -k : 0, 0]; }
  if (l.t === 'g') { const k = C.total.parts[l.reg]?.tie || 1, way = l.who === 'home' ? k : -k; return l.who === 'both' ? [0, k] : [way * C.split[0], k * C.split[1]]; } // une mi-temps ne dit qu'une partie du total final
  const [gap, total] = C.pull[l.k] || [0, 0];
  return l.side == null ? [0, total] : [l.side ? gap : -gap, total];
};
function tie(a, b) {
  if (a.t === 'p' && b.t === 'p' && (a.id === b.id || a.side == null || b.side == null)) return 0; // même joueur : voir hitWeights
  const [x, y] = [axes(a), axes(b)], r = a.t === 'p' && b.t === 'p' ? C.mates?.(a.k, b.k, a.side === b.side) || 0 : x[0] * y[0] + x[1] * y[1];
  return Math.max(-0.95, Math.min(0.95, a.dir === b.dir ? r : -r));
}

// Un double-double garde ses trois morceaux, pour recalculer la chance pendant le match.
const withParts = (leg, f) => (f?.parts ? { ...leg, parts: f.parts.map((x) => Math.round(1e3 * x) / 1e3) } : leg);

// La série en cours la plus étonnante d'un joueur sur une stat : au moins 6 matchs d'affilée, et rare pour lui
// (moins d'une chance sur sept, vu sa réussite de la saison à ce seuil).
function streakOf(p, k, from, step) {
  const values = p.games.map((x) => C.stats[k].get(x)).reverse(), out = [];
  for (let n = from; n <= 80; n += step) {
    const run = values.findIndex((v) => !(v >= n)), len = run < 0 ? values.length : run;
    if (len < 6) break;
    out.push({ n, run: len, rare: -len * Math.log((values.filter((v) => v >= n).length + 1) / (values.length + 2)) });
  }
  const best = out.sort((a, b) => b.rare - a.rare)[0];
  return best?.rare > 2 ? best : null;
}
// Les joueurs attendus loin de leur moyenne de la saison, d'après la ligne des bookmakers et les absents.
// C.moves : la moyenne à partir de laquelle un écart veut dire quelque chose. Une ligne par joueur, son plus gros écart.
function movesOf(g, m) {
  if (!m.lines || !C.moves) return [];
  return m.players.filter((p) => C.regular(p) && !absent(p)).flatMap((p) => {
    const best = Object.keys(C.moves).filter((k) => m.lines.has(`${p.id}|${k}`)).map((k) => { const f = C.forecast(g, m, p, k), avg = total(p.games.map(C.stats[k].get)) / p.games.length; return { k, f, avg, gap: f.mean / avg - 1 }; })
      .filter((x) => x.avg >= C.moves[x.k] && Math.abs(x.gap) >= 0.15).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))[0];
    if (!best) return [];
    // La raison, quand elle se voit : un coéquipier important qui manque, ou qui revient.
    const last = p.games.slice(-10), beside = (q) => last.filter((x) => q.ids.has(x.id)).length / last.length;
    const star = m.players.filter((q) => q.side === p.side && q.id !== p.id && q.avg.pts >= 12 && (best.gap > 0 ? absent(q) && beside(q) >= 0.4 : !absent(q) && q.games.length >= 5 && beside(q) <= 0.3)).sort((a, b) => b.avg.pts - a.avg.pts)[0];
    const n = Math.floor(best.avg) + 1, r1 = (v) => Math.round(10 * v) / 10;
    return [{ level: 'hausse', ...legOf(g, p, best.k, n, 'over', C.chance(best.f, n)), out: p.out, foe: p.side ? `vs ${g.away.name}` : `@ ${g.home.name}`, gap: best.gap, avg: r1(best.avg), mean: r1(best.f.mean), why: star ? `${best.gap > 0 ? 'sans' : 'retour de'} ${tail(star.name)}` : '' }];
  });
}
// Pourquoi la chance s'écarte de la réussite de la saison : la moyenne attendue, et les raisons qui pèsent le plus.
const REASONS = {
  form: ['derniers matchs au-dessus', 'derniers matchs en dessous'], base: ['plus haut sur deux saisons', 'plus bas sur deux saisons'], ice: ['plus de temps de glace récemment', 'moins de temps de glace récemment'],
  foe: ['l\'adversaire en laisse beaucoup', 'l\'adversaire en laisse peu'], team: ['coéquipiers absents', 'coéquipiers de retour'], book: ['bookmakers plus optimistes', 'bookmakers plus prudents'],
};
function whyOf(g, m, p, k) {
  const st = C.stats[k], reasons = { ...REASONS, ...C.reasons }, f = C.lines[k] && !st.fixed && C.forecast(g, m, p, k), avg = total(p.games.map(st.get)) / p.games.length;
  if (!(f?.mean > 0 && avg > 0)) return '';
  const far = Math.abs(f.mean / avg - 1) >= 0.03 && dec(f.mean) !== dec(avg), up = f.mean > avg;
  const why = far ? Object.entries(f.why || {}).map(([x, v]) => [x, Math.log(v)]).filter(([x, v]) => reasons[x] && v > 0 === up && Math.abs(v) >= 0.02).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2) : [];
  return `Attendu : ${dec(f.mean)} ${f.mean < 1.95 ? st.one : st.many}, ${far ? `pour ${dec(avg)} d'habitude` : 'comme d\'habitude'}${why.length ? ` (${why.map(([x]) => reasons[x][up ? 0 : 1]).join(', ')})` : ''}`;
}
const moves = (list, up) => list.filter((l) => l.level === 'hausse' && l.gap > 0 === up).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
const moveLine = (l, open, late) => h('div', { class: 'pick' }, h('button', { type: 'button', class: 'pick-in', onclick: () => open({ id: l.id, name: l.name, color: l.color, photo: face(l.id) }, l.k, l.n) },
  avatar({ name: l.name, color: l.color, photo: face(l.id) }), h('span', { class: 'txt' }, h('b', null, l.name), h('b', { class: 'x-bet' }, `${dec(l.mean)} ${C.stats[l.k].many} attendu${/passes/.test(C.stats[l.k].many) ? 'e' : ''}s`),
    h('small', null, l.out && h('span', { class: 'maybe' }, l.out), bits([`${dec(l.avg)} d'habitude`, l.why, late && `${l.foe} ${hour(new Date(l.date))}`]))),
  h('span', { class: 'x-odds' }, h('b', { class: `num ${l.gap > 0 ? 'good' : 'bad'}` }, `${l.gap > 0 ? '+' : '−'}${Math.round(100 * Math.abs(l.gap))} %`))));
const moveCard = (title, list, open, late, more, kind = '') => list.length > 0 && h('section', { 'data-k': title }, h('div', { class: 'line head-line' }, h('h2', null, title), more), h('div', { class: 'card' }, h('div', { class: `picks flush ${kind}` }, list.map((l) => moveLine(l, open, late)))));
// Tous les paris intéressants d'un match : pour chaque joueur et chaque stat, le plus haut seuil à chaque niveau de risque.
// C.rare : les stats trop rares pour ces niveaux (marquer un but, double-double), classées à part ; C.solo : celle qui a sa place sur l'accueil.
const kinds = () => [...new Set([...C.picks, ...Object.keys(C.rare)])];
function picksOf(g, m) {
  const foes = [`@ ${g.home.name}`, `vs ${g.away.name}`];
  return m.players.filter((p) => C.regular(p) && !absent(p)).flatMap((p) => kinds().filter((k) => C.stats[k].get(p.games[0]) != null).flatMap((k) => {
    const f = C.forecast(g, m, p, k), { step, from } = C.lines[k];
    const pari = (level, n, c) => ({ level, ...withParts(legOf(g, p, k, n, 'over', c), f), hits: p.games.filter((x) => C.stats[k].get(x) >= n).length, played: p.games.length, ten: p.games.slice(-10).map((x) => Number(C.stats[k].get(x) >= n)).join(''), out: p.out, foe: foes[p.side] });
    if (C.stats[k].fixed) return [pari('solo', from, C.chance(f, from))];
    const list = Object.keys(CEILING).map(Number).flatMap((level) => {
      let best = null;
      for (let n = from; n <= 80; n += step) { const c = C.chance(f, n); if (c < level) break; best = { n, c }; }
      return best && best.c <= CEILING[level] ? [pari(level, best.n, best.c)] : [];
    });
    const run = streakOf(p, k, from, step);
    if (run) list.push({ ...pari('serie', run.n, C.chance(f, run.n)), run: run.run });
    return C.rare[k] ? [...list, pari('solo', from, C.chance(f, from))] : list;
  })).concat(movesOf(g, m));
}
// Même match, mêmes absents : inutile de tout recalculer à chaque affichage.
const ready = new Map();
function picksNow(g, box) {
  const look = `${box.at}|${g.line}|${g.win}|${[...flips].join()}`;
  if (ready.get(g.id)?.look !== look) ready.set(g.id, { look, list: picksOf(g, box.value) });
  return ready.get(g.id).list;
}
const choice = { reg: null, total: 'both', dir: 'over', kind: 'all', level: 0.8, game: 'all', shown: 0, line: '', way: 'over' };
const pick = (k, v) => () => { choice[k] = v; if (k !== 'shown') choice.shown = 0; redraw(); };
// Le meilleur pari de chaque joueur, du plus probable au moins probable.
function rankPicks(list, kind = choice.kind, level = C.rare[kind] ? 'solo' : kind === 'serie' ? 'serie' : choice.level) {
  const seen = new Set();
  return list.filter((l) => l.level === level && (kind === 'serie' ? l.p >= 0.5 : level === 'solo' ? l.k === kind && l.p >= 0.08 : kind === 'all' || l.k === kind)).sort((a, b) => (kind === 'serie' && b.run - a.run) || b.p - a.p)
    .filter((l) => !seen.has(l.id) && seen.add(l.id));
}

/* ---------- Analyse d'un match : cartes ---------- */
// La règle de ton bookmaker ne change pas d'un match à l'autre : le choix est retenu.
const spanNow = () => (choice.reg ??= C.sixty && !DRAW ? store.get('duree', 0) : 0); // 0 : tout le match, sinon un morceau (voir C.total.spans)
const spanSeg = (value, list = C.total.spans) => seg('Durée comptée', list, value, (v) => { if (C.sixty && !DRAW && v < 2) store.set('duree', v); pick('reg', v)(); });
function totalCard(g, m, results) {
  const T = C.total, e = T.expected(g, m.league, results), { dir } = choice, both = choice.total === 'both', reg = spanNow(), part = T.parts[reg];
  const line = e.line ?? e.total, name = T.word[0].toUpperCase() + T.word.slice(1);
  const over = (list) => { const ten = list.slice(-10); return `${ten.filter((r) => r.us + r.them > line).length}/${ten.length}`; };
  const met = results[0].filter((r) => r.opp === g.home.id);
  const team = (t, v) => h('div', { class: 'x-team' }, teamBadge(t), h('b', { class: 'num' }, T.show(v)), h('small', null, t.name));
  const who = both ? null : g[choice.total];
  const rung = (n) => {
    const c = dir === 'over' ? T.over(e, choice.total, n, reg) : 1 - T.over(e, choice.total, n + 1, reg);
    const leg = { t: 'g', s: key, who: choice.total, name: who ? `${name} ${ofThe(who)}` : `Total de ${T.word}`, color: (who || g.home).color, gid: g.id, date: Number(g.date), match: matchName(g), n, dir, p: c, ...(reg && { reg }) };
    return h('button', { type: 'button', class: 'rung', 'data-k': `t-${n}`, disabled: g.state !== 'pre', 'aria-pressed': String(PARIS.has(leg)), 'aria-label': `${T.say?.(n, dir) || `${n} ${T.word} ou ${dir === 'over' ? 'plus' : 'moins'}`}, ${percent(c)}, ajouter au ticket`, onclick: () => PARIS.toggle(leg) },
      h('b', { class: 'num' }, T.label?.(n, dir) || `${n}${dir === 'over' ? '+' : '−'}`), h('small', null, percent(c)), track(c * 100));
  };
  return h('section', { class: 'card stack' },
    h('div', { class: 'line' }, h('h2', null, `${name} du match`), seg('Sens', [['over', 'Plus'], ['under', 'Moins']], dir, (v) => pick('dir', v)(), 'mini')),
    h('div', { class: 'x-score' }, team(g[ORDER[0]], T.mean(e, ORDER[0], reg)), h('div', { class: 'x-mid' }, h('small', null, 'Total attendu'), h('b', { class: 'num' }, T.sum(reg ? { ...e, total: T.mean(e, 'both', reg) } : e))), team(g[ORDER[1]], T.mean(e, ORDER[1], reg))),
    spanSeg(reg),
    seg(`${name} de`, [['both', 'Les deux'], ...ORDER.map((w) => [w, g[w].name])], choice.total, (v) => pick('total', v)()),
    h('div', { class: 'scrollx ladder', role: 'group', 'aria-label': 'Chance à chaque total', 'data-rail': `x-${choice.total}` }, T.marks(e, choice.total, dir, reg).sort((a, b) => a - b).map(rung)),
    !part && results[0].length > 0 && h('dl', { class: 'x-facts' },
      h('div', null, h('dt', null, `Plus de ${dec(line)} ${T.word}, 10 derniers`), h('dd', null, ORDER.map((w) => `${g[w].name} ${over(results[sideNo(w)])}`).join(', '))),
      met.length > 0 && h('div', null, h('dt', null, 'Déjà joué cette saison'), h('dd', null, met.map((r) => (r.us === r.them ? `nul ${r.us}-${r.them}` : r.us > r.them ? `${g.away.name} ${r.us}-${r.them}` : `${g.home.name} ${r.them}-${r.us}`)).join(', ')))),
    explain(`Touche un palier pour l'ajouter au ticket. ${T.note(e, reg)}`));
}

/* Vainqueur et handicap. n = l'écart minimum pour que le pari passe : 1 = victoire, 5 = handicap −4,5, −4 = handicap +4,5.
   C.margin(e, g, n) = chance que l'équipe à domicile finisse avec au moins n d'avance. */
const lead = (e, g, who, n, reg) => (who === 'home' ? C.margin(e, g, n, reg) : 1 - C.margin(e, g, 1 - n, reg));
const winLeg = (e, g, side, n, reg) => ({ t: 'w', s: key, who: side, name: g[side].name, color: g[side].color, gid: g.id, date: Number(g.date), match: matchName(g), n, dir: 'over', p: lead(e, g, side, n, reg), ...(reg && { reg }) });
// Une équipe qui a joué la veille arrive fatiguée : dit en haut de l'analyse, pas seulement dans le face-à-face.
const tiredOne = (g, list) => list.length > 0 && g.date - list.at(-1).date < 36 * 36e5;
function tiredText(g, results) {
  const out = [g.away, g.home].filter((t, i) => tiredOne(g, results[i]));
  if (out.length === 2) return 'Les deux équipes ont joué la veille.';
  return out.length === 1 && `${big(the(out[0]))} ${several(out[0]) ? 'ont' : 'a'} joué la veille, pas l'équipe d'en face.`;
}
// Hockey : 1 N 2 à la fin des 60 minutes. odds : avant le match ; now : la chance du moment, pendant le match.
const thirdSeg = (reg) => seg('Durée du 1 N 2', [[0, '60 minutes'], [2, '1er tiers']], reg, (v) => pick('third', v)());
const sixtyRow = (g, odds, act, now, reg) => h('div', { class: 'winner three' }, [ORDER[0], 'draw', ORDER[1]].map((who) => {
  const t = who === 'draw' ? null : g[who], leg = { t: 'r', s: key, who, name: t ? t.name : 'Match nul', color: (t || g.home).color, gid: g.id, date: Number(g.date), match: matchName(g), n: 1, dir: 'over', p: odds[who], ...(reg && { reg }) }, p = now ? now(leg) : leg.p;
  return h('button', { type: 'button', 'data-k': `r-${who}`, 'aria-label': `${t ? `Victoire ${t.name}` : 'Match nul'} ${reg ? C.sport.spanSay[reg] : DRAW ? 'à la fin du match' : 'au bout de 60 minutes'}, ${percent(p)}, ${now ? 'enregistrer ce pari en direct' : 'ajouter au ticket'}`, ...act(leg) },
    h('span', null, t ? t.name : 'Nul'), h('b', { class: 'num' }, percent(p)), h('small', { class: 'num' }, `cote ${cote(p)}`));
}));
function issueCard(g, m, results) {
  if (C.issue) return C.issue(g, m, results);
  const reg = C.sport.leads && choice.ahead || 0, e = C.total.expected(g, m.league, results), home = lead(e, g, 'home', 1), who = choice.side || (home >= 0.5 ? 'home' : 'away');
  const winner = (side) => {
    const leg = winLeg(e, g, side, 1, reg);
    return h('button', { type: 'button', 'data-k': `w-${side}`, disabled: g.state !== 'pre', 'aria-pressed': String(PARIS.has(leg)), 'aria-label': `Victoire ${g[side].name}${reg ? ` ${C.sport.spanSay[reg]}` : ''}, ${percent(leg.p)}, ajouter au ticket`, onclick: () => PARIS.toggle(leg) },
      teamBadge(g[side]), h('span', null, g[side].name), h('b', { class: 'num' }, percent(leg.p)), h('small', { class: 'num' }, `cote ${cote(leg.p)}`));
  };
  const rung = (n) => {
    const leg = winLeg(e, g, who, n, reg), sign = PARIS.edge(n);
    return h('button', { type: 'button', class: 'rung', 'data-k': `w-${who}-${n}`, disabled: g.state !== 'pre', 'aria-pressed': String(PARIS.has(leg)), 'aria-label': `${g[who].name}, handicap ${sign}, ${percent(leg.p)}, ajouter au ticket`, onclick: () => PARIS.toggle(leg) },
      h('b', { class: 'num' }, sign), h('small', null, percent(leg.p)), track(leg.p * 100));
  };
  const third = choice.third || 0, three = C.sixty?.(e, third);
  return h('section', { class: 'card stack' }, h('h2', null, 'Qui va gagner ?'), C.sport.leads && seg('Sur quelle durée', C.sport.leads, reg, (v) => pick('ahead', v)()), h('div', { class: 'winner' }, winner('away'), winner('home')), tiredText(g, results) && h('p', { class: 'note' }, tiredText(g, results)),
    three && [h('h3', { class: 'sub' }, 'Victoire, nul ou défaite (1 N 2)'), thirdSeg(third), sixtyRow(g, three, (leg) => ({ disabled: g.state !== 'pre', 'aria-pressed': String(PARIS.has(leg)), onclick: () => PARIS.toggle(leg) }), null, third), explain(third ? C.thirdNote : C.sixtyNote)],
    seg('Handicap pour', [['away', g.away.name], ['home', g.home.name]], who, (v) => pick('side', v)()),
    h('div', { class: 'scrollx ladder', role: 'group', 'aria-label': 'Chance à chaque handicap', 'data-rail': `w-${who}` }, C.edges(e, g, who, reg).map(rung)),
    reg ? explain(`${C.leadNote[reg]}. Égalité : ${percent(1 - lead(e, g, 'home', 1, reg) - lead(e, g, 'away', 1, reg))} de chance, comptée perdue ici. Si ton bookmaker rembourse dans ce cas, sa cote sera un peu plus basse. Testé sur 458 matchs : 75 % annoncé, 75 % en vrai.`)
      : explain(`Handicap −${C.edge},5 : l'équipe doit gagner de ${C.edge + 1} ou plus. +${C.edge},5 : elle peut perdre de ${C.edge}, pas plus. ${g.win ? C.issueNote : 'Pas encore de cote des bookmakers : estimé avec les résultats des deux équipes.'}`));
}

// Qui joue ? Chaque joueur se coche ou se décoche, et toutes les chances se recalculent.
// rank = importance d'un joueur, sub = son résumé, up = ce que son absence change, effect = bilan par équipe.
function whoCard(m, list, { rank, sub, up = () => null, effect = null, note }) {
  const flip = (p, gone) => { if (gone === GONE.includes(p.out)) flips.delete(p.id); else flips.set(p.id, gone); redraw(); };
  const known = list.filter((p) => p.out || flips.has(p.id)).sort((a, b) => rank(b) - rank(a));
  const others = list.filter((p) => !known.includes(p)).sort((a, b) => a.side - b.side || rank(b) - rank(a));
  const seen = known.length > 6 && !choice.who ? known.filter((p, i) => i < 5 || flips.has(p.id)) : known; // les plus importants d'abord ; un joueur touché reste toujours visible
  const row = (p) => {
    const gone = absent(p);
    return h('div', { class: 'who' }, avatar({ photo: face(p.id), ...p }), h('span', { class: 'txt' }, h('b', null, p.name), h('small', null, bits([p.team, ...sub(p).split(/\s·\s/), !(gone && p.out === 'Absent') && p.out]))),
      h('button', { type: 'button', class: 'switch', role: 'switch', 'data-k': `who-${p.id}`, 'aria-checked': String(!gone), 'aria-label': `${p.name} joue`, onclick: () => flip(p, !gone) }, h('span', { 'aria-hidden': 'true' }, gone ? 'Absent' : 'Joue'), h('i')),
      gone && up(p));
  };
  return h('section', { class: 'card stack' }, h('h2', null, 'Qui joue ?'),
    known.length > 0 ? h('div', { class: 'whos' }, seen.map(row)) : h('p', { class: 'note' }, 'Aucun absent annoncé parmi les joueurs importants.'),
    known.length > seen.length && h('button', { type: 'button', class: 'soft', 'data-k': 'who-all', onclick: pick('who', true) }, `Voir les ${known.length} joueurs`),
    effect,
    others.length > 0 && h('select', { class: 'soft', 'data-k': 'who-more', 'aria-label': 'Et si un autre joueur était absent ?', onchange: (e) => { const p = others.find((x) => x.id === e.target.value); if (p) flip(p, true); } },
      h('option', { value: '', selected: true }, 'Et si un autre était absent ?'), others.map((p) => h('option', { value: p.id }, `${p.name} (${p.team})`))),
    explain(note));
}

const riskSeg = () => (C.rare[choice.kind] || choice.kind === 'serie' ? null : seg('Risque', [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']], choice.level, (v) => pick('level', v)()));
const kindChips = () => h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Stat', 'data-rail': 'x-kinds' }, [['all', 'Tout'], ...(DRAW ? [] : [['serie', 'Séries']]), ...kinds().map((k) => [k, C.stats[k].chip])].map(([k, t]) => h('button', { type: 'button', class: 'chip', 'data-k': `x-${k}`, 'aria-pressed': String(k === choice.kind), onclick: pick('kind', k) }, t)));
const pickLine = (l, open, sub) => PARIS.row(l, [l.out && !flips.has(l.id) && h('span', { class: 'maybe' }, l.out), bits(sub)], () => open({ id: l.id, name: l.name, color: l.color, photo: face(l.id) }, l.k, l.n, l.dir));

function oversCard(g, m, open) {
  const lines = rankPicks(picksOf(g, m)), shown = lines.slice(0, choice.shown || 6);
  return h('section', { class: 'card stack' }, h('h2', null, 'Over les plus probables'), riskSeg(), kindChips(),
    lines.length ? h('div', { class: 'picks' }, shown.map((l) => pickLine(l, open, [l.level === 'serie' ? `${l.run} matchs de suite` : `${l.hits}/${l.played} ${SINCE}`])))
      : h('p', { class: 'empty' }, m.players.some(C.regular) ? 'Rien d\'assez probable avec ces réglages.' : DRAW ? 'Il faut au moins 3 matchs comme titulaire pour estimer.' : 'Il faut au moins 8 matchs joués cette saison pour estimer.'),
    lines.length > shown.length && h('button', { type: 'button', class: 'soft', 'data-k': 'x-more', onclick: pick('shown', 99) }, `Voir les ${lines.length} joueurs`),
    explain(['La cote affichée est la cote juste : plus bas, le pari paie moins que le risque ; plus haut, reste prudent.', C.oddsNote].filter(Boolean).join(' ')));
}

// La ligne des bookmakers de chaque joueur, et combien de fois il l'a passée : 10 derniers matchs, puis la saison.
function linesCard(g, m, open) {
  const all = m.lines ? m.players.filter((p) => C.regular(p) && !absent(p)) : [], known = [...new Set(Object.values(C.market || {}))].filter((k) => C.stats[k] && all.some((p) => m.lines.has(`${p.id}|${k}`)));
  if (!known.length) return null;
  const k = known.includes(choice.line) ? choice.line : known[0], under = choice.way === 'under';
  const list = all.filter((p) => m.lines.has(`${p.id}|${k}`)).map((p) => {
    const { at } = m.lines.get(`${p.id}|${k}`), n = under ? Math.floor(at) : Math.ceil(at), past = p.games.map(C.stats[k].get).map((v) => (under ? v <= n : v >= n)), hits = (l) => l.filter(Boolean).length, ten = past.slice(-10);
    return { leg: { ...legOf(g, p, k, n, choice.way, chanceOf(C.forecast(g, m, p, k), n, choice.way)), out: p.out }, rate: hits(ten) / ten.length, sub: [dots(ten.map(Number).join('')), DRAW ? '' : `${percent(hits(past) / past.length)} cette saison`] };
  }).sort((a, b) => (DRAW ? 0 : b.rate - a.rate) || b.leg.p - a.leg.p);
  const shown = choice.lines ? list : list.slice(0, 6);
  return h('section', { class: 'card stack' }, h('h2', null, 'Qui passe sa ligne ?'),
    seg('Sens', [['over', 'Au-dessus'], ['under', 'En dessous']], choice.way, (v) => pick('way', v)()),
    h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Stat', 'data-rail': 'l-kinds' }, known.map((x) => h('button', { type: 'button', class: 'chip', 'data-k': `l-${x}`, 'aria-pressed': String(x === k), onclick: pick('line', x) }, C.stats[x].chip))),
    h('div', { class: 'picks' }, shown.map((x) => pickLine(x.leg, open, x.sub))),
    list.length > shown.length && h('button', { type: 'button', class: 'soft', 'data-k': 'l-more', onclick: pick('lines', true) }, `Voir les ${list.length} joueurs`),
    explain(C.linesNote || 'Une bonne série ne suffit pas : après 8 réussites sur 10, la ligne repasse 55 fois sur 100. Et la cote en tient déjà compte (vérifié sur 33 600 lignes de cette saison). Les pastilles montrent les 10 derniers matchs, le plus récent à droite.'));
}

// Dans la fiche du match : ses joueurs attendus loin de leur moyenne.
function movesCard(g, m, open) {
  const list = movesOf(g, m), all = [...moves(list, true), ...moves(list, false)];
  return all.length > 0 && h('section', { class: 'card stack' }, h('h2', null, 'Au-dessus ou en dessous d\'habitude'), h('div', { class: 'picks' }, all.map((l) => moveLine(l, open))), explain(C.moveNote));
}

/* Duel de joueurs : lequel en fera le plus ? Les chances de chaque valeur de l'un, croisées avec celles de l'autre, sans rien régler.
   Rejoué sur la saison : 46 880 duels NBA (65 % annoncé, 64 % réel ; 75 pour 74 ; 88 pour 89) et 11 564 sur les tirs NHL (54 pour 53 ; 63 pour 64).
   C.contest : les stats proposées, et de combien l'égalité est plus fréquente entre coéquipiers (au hockey, deux points sur le même but). */
const table = (f) => Array.from({ length: 131 }, (_, n) => (n > 129 ? 0 : n ? C.chance(f, n) : 1));
function contestOf(g, m, a, b, k) {
  const [x, y] = [a, b].map((p) => table(C.forecast(g, m, p, k)));
  let win = 0, tie = 0;
  for (let n = 0; n < 130; n += 1) { const at = x[n] - x[n + 1]; win += at * (1 - y[n]); tie += at * (y[n] - y[n + 1]); }
  const even = Math.min(0.9, tie * (a.side === b.side ? C.contest[k] : 1)), rest = (1 - even) / (1 - tie);
  return { win: win * rest, tie: even, lose: (1 - win - tie) * rest };
}
const contestLeg = (g, a, b, k, p) => ({ t: 'd', s: key, id: a.id, id2: b.id, name: `${tail(a.name)} devant ${tail(b.name)}`, color: a.color, gid: g.id, date: Number(g.date), match: matchName(g), k, n: 1, dir: 'over', p, ...(a.side !== b.side && { side: a.side }) });
function contestCard(g, m) {
  if (g.state !== 'pre' || !C.contest) return null;
  const k = C.contest[choice.vs] ? choice.vs : Object.keys(C.contest)[0];
  const list = m.players.filter((p) => p.kind !== 'G' && C.regular(p) && !absent(p)).map((p) => ({ p, mean: C.forecast(g, m, p, k).mean })).sort((x, y) => y.mean - x.mean).map((x) => x.p);
  if (list.length < 2) return null;
  const known = (id) => list.find((p) => p.id === id), a = known(choice.vsA) || list.find((p) => p.side === sideNo(ORDER[0]) && p.id !== choice.vsB) || list.find((p) => p.id !== choice.vsB);
  const b = (known(choice.vsB) !== a && known(choice.vsB)) || list.find((p) => p.side !== a.side) || list.find((p) => p !== a), odds = contestOf(g, m, a, b, k);
  const set = (one, two) => { Object.assign(choice, { vsA: one, vsB: two }); redraw(); };
  const menu = (me, name, onpick) => h('select', { class: 'soft', 'data-k': name, 'aria-label': 'Joueur du duel', onchange: (e) => onpick(e.target.value) },
    ORDER.map((w) => h('optgroup', { label: g[w].name }, list.filter((p) => p.side === sideNo(w)).map((p) => h('option', { value: p.id, selected: p === me }, p.name)))));
  const side = (one, two, p) => {
    const leg = contestLeg(g, one, two, k, p);
    return h('button', { type: 'button', 'data-k': `vs-${one === a ? 'a' : 'b'}`, 'aria-pressed': String(PARIS.has(leg)), 'aria-label': `${one.name} devant ${two.name}, ${percent(p)}, ajouter au ticket`, onclick: () => PARIS.toggle(leg) },
      avatar({ ...one, photo: face(one.id) }), h('span', null, tail(one.name)), h('b', { class: 'num' }, percent(p)), h('small', { class: 'num' }, `cote ${cote(p)}`));
  };
  return h('section', { class: 'card stack' }, h('h2', null, 'Duel de joueurs'),
    h('div', { class: 'scrollx', role: 'group', 'aria-label': 'Stat du duel', 'data-rail': 'vs' }, Object.keys(C.contest).map((x) => h('button', { type: 'button', class: 'chip', 'data-k': `vs-${x}`, 'aria-pressed': String(x === k), onclick: pick('vs', x) }, C.stats[x].chip))),
    h('div', { class: 'two' }, menu(a, 'vs-one', (id) => set(id, id === b.id ? a.id : b.id)), menu(b, 'vs-two', (id) => set(id === a.id ? b.id : a.id, id))),
    h('div', { class: 'winner' }, side(a, b, odds.win), side(b, a, odds.lose)),
    explain(`Égalité : ${percent(odds.tie)}, comptée ici comme perdue. Si ton bookmaker la rembourse, les cotes justes sont ${cote(odds.win / (1 - odds.tie))} et ${cote(odds.lose / (1 - odds.tie))}.`));
}

// Ce que l'équipe d'en face laisse faire plus, ou moins, que les autres.
function profilesCard(g, m, open) {
  if (!C.profiles) return null;
  const block = (us, foe, side) => {
    const all = C.profiles.map((x) => ({ ...x, rank: rankOf(m.league, foe.id, 'opp', x.of || x.k) })).sort((a, b) => a.rank - b.rank);
    const mean = (p, k) => total(p.games.map(C.stats[k].get)) / p.games.length;
    const good = all.filter((x) => x.rank <= 8).slice(0, 3), hard = all.filter((x) => x.rank >= SIZE - 7);
    const text = (x, v) => (x.text ? x.text(foe, dec(v), nth(x.rank)) : `Les adversaires ${ofThe(foe)} font ${dec(v)} ${x.word} par match, ${nth(x.rank)} plus gros total des ${SIZE} équipes.`);
    return h('div', { class: 'x-block' }, h('div', { class: 'x-head' }, teamBadge(us), h('h3', null, `${us.name} face ${toThe(foe)}`)),
      good.map((x) => h('div', { class: 'x-prof' }, h('b', null, x.who), h('p', { class: 'note' }, text(x, m.league[foe.id].opp[x.of || x.k])),
        h('div', { class: 'x-names' }, m.players.filter((p) => p.side === side && C.regular(p) && !absent(p) && mean(p, x.k) >= (x.min ?? 0.8)).sort((a, b) => mean(b, x.k) - mean(a, x.k)).slice(0, 3).map((p) => h('button', { type: 'button', class: 'chip', onclick: () => open(p, x.k, Math.max(1, Math.floor(mean(p, x.k)))) }, tail(p.name), h('b', { class: 'num' }, dec(mean(p, x.k)))))))),
      !good.length && h('p', { class: 'note' }, 'Aucun profil nettement avantagé : cette défense ne laisse pas de point faible clair.'),
      hard.length > 0 && h('p', { class: 'x-hard' }, h('b', null, 'Plus dur pour : '), hard.reverse().map((x) => x.who.toLowerCase()).join(', ')));
  };
  return h('section', { class: 'card stack' }, h('h2', null, 'Profils qui devraient ressortir'), block(g.away, g.home, 0), block(g.home, g.away, 1));
}

const formRow = (g, t, list) => list.length > 0 && h('div', { class: 'x-form' }, h('span', null, t.name, tiredOne(g, list) && h('small', null, 'A joué la veille')), h('span', { class: 'beads' }, list.slice(-5).map((r) => { const [cls, x] = r.us > r.them ? ['ok', 'V'] : r.us < r.them ? ['ko', 'D'] : ['off', 'N']; return h('i', { class: `bead ${cls}` }, x); })));
function duelCard(g, m, results) { // C.duel : [titre, own ou opp, stat, 1 = plus c'est haut mieux c'est, unité]
  const side = (t, [, s, k, way]) => { const r = rankOf(m.league, t.id, s, k); return { v: m.league[t.id][s][k], rank: way < 0 ? SIZE + 1 - r : r }; };
  const cell = (x, best, unit = '') => h('div', { class: best ? 'best' : null }, h('b', { class: 'num' }, dec(x.v) + unit), h('small', null, x.rank === 1 ? '1er' : `${x.rank}e`));
  if (C.duelCard) return C.duelCard(g, m, results);
  return h('section', { class: 'card stack' }, h('h2', null, 'Face à face'),
    h('div', { class: 'duel' }, h('div', { class: 'd-top' }, teamBadge(g.away), h('span', null, `par match, rang sur ${SIZE}`), teamBadge(g.home)),
      C.duel.map((row) => { const a = side(g.away, row), b = side(g.home, row); return h('div', null, cell(a, row[3] && a.rank < b.rank, row[4]), h('span', null, row[0]), cell(b, row[3] && b.rank < a.rank, row[4])); })),
    formRow(g, g.away, results[0]), formRow(g, g.home, results[1]));
}

function analysis(g, open) {
  const box = match(g), m = box.value;
  const results = live(`${key}-scores-${g.id}`, 36e5, () => Promise.all([g.away, g.home].map((t) => loadResults(t, g.date)))).value || [[], []];
  if (!m) return [box.error ? h('p', { class: 'empty' }, 'L\'analyse n\'a pas pu être chargée, réessaie dans un instant.') : [230, 380, 300].map((px) => h('div', { class: 'ghost', style: `height:${px}px` }))];
  return [
    g.state !== 'pre' && h('p', { class: 'note' }, 'Analyse d\'avant-match, elle ne suit pas le score.'),
    issueCard(g, m, results), totalCard(g, m, results), ...(C.bonus?.(g, m, results) || []), mixCard(g, box, results, open), ...C.lineup(g, m, open), oversCard(g, m, open), linesCard(g, m, open), movesCard(g, m, open), contestCard(g, m), profilesCard(g, m, open), duelCard(g, m, results),
    explain(C.method),
  ].filter(Boolean);
}

// Depuis une feuille, on ouvre le joueur ; en revenant, on retrouve la feuille là où on l'avait laissée.
const go = (p, stat, n, dir = 'over') => visit(key, p, { stat, n, dir }, String(CURRENT));
const opener = (again) => (p, stat, n, dir) => { if (!S.player) S.again = ((top) => () => again(top))($('sheet-body').scrollTop); go(p, stat, n, dir); };

/* ---------- Écran d'un match : tableau d'affichage, direct, équipes, analyse ---------- */
const began = (g) => g.state !== 'pre';

function board(g, r, lost) {
  const on = began(g), here = { ...g, ...(r ? { note: r.note || (r.state === 'post' ? 'Terminé' : g.note), state: r.state } : {}) };
  const score = (where) => (r ? r[where] : g[where].score);
  const [first, second] = ORDER, lead = Math.sign(score(first) - score(second));
  const team = (t) => h('button', { type: 'button', class: 'bd-team', 'data-k': `bd-${t.id}`, 'aria-label': `Fiche équipe : ${t.name}`, onclick: () => T.openTeam(t, { keep: true }) }, teamBadge(t, true), h('b', null, t.name), h('small', { class: 'num' }, t.record));
  const points = (where, way) => h('b', { class: `bd-num num ${here.state === 'post' && lead === -way ? 'dim' : ''}`, 'data-roll': '' }, String(score(where)));
  const odds = here.state !== 'post' && C.win(g, r, here.state), win = odds && Math.round((1 - odds.home) * 100), line = !on && C.preview(g);
  const three = odds?.draw != null && ORDER.concat('draw').map((w) => Math.max(1, Math.round(100 * odds[w])));
  if (three) three[three.indexOf(Math.max(...three))] += 100 - total(three); // l'arrondi ne doit pas donner 101 %
  return h('header', { class: 'board', style: `--a:${deep(g[first].color)};--b:${deep(g[second].color)}` },
    h('p', { class: `bd-state ${here.state === 'in' ? 'onair' : ''}` }, C.eyebrow ? bits([C.eyebrow(g), on || g.note ? here.note : whenWord(g)]) : on || g.note ? here.note : whenWord(g)),
    h('div', { class: 'bd-main' }, team(g[first]),
      h('div', { class: 'bd-mid' }, on ? [points(first, 1), h('i', null, '–'), points(second, -1)] : h('b', { class: 'bd-num num' }, hour(g.date))),
      team(g[second])),
    three && h('div', { class: 'bd-win bd-three', role: 'img', 'aria-label': `${odds.text} : ${g[first].name} ${three[0]} %, nul ${three[2]} %, ${g[second].name} ${three[1]} %` },
      h('b', { class: 'num' }, `${three[0]} %`), h('b', { class: 'num' }, `Nul ${three[2]} %`), h('b', { class: 'num' }, `${three[1]} %`),
      h('span', { class: 'bd-bar' }, h('i', { style: `width:${three[0]}%` }), h('i', { style: `width:${three[2]}%` }), h('i')), h('small', null, odds.text)),
    odds && !three && h('div', { class: 'bd-win', role: 'img', 'aria-label': `${odds.text} : ${g.away.name} ${win} %, ${g.home.name} ${100 - win} %` },
      h('b', { class: 'num' }, `${win} %`), h('span', { class: 'bd-bar' }, h('i', { style: `width:${win}%` })), h('b', { class: 'num' }, `${100 - win} %`), h('small', null, odds.text)),
    lost && h('p', { class: 'bd-line' }, 'Connexion perdue, le score a peut-être bougé.'),
    line && h('p', { class: 'bd-line' }, line));
}

// Total et handicap recalculés pendant le match, avec la cote juste : à comparer aux cotes en direct du bookmaker.
function nowCard(g, r) {
  if (r.state !== 'in' || !g.line || !g.win) return null;
  const T = C.total, e = T.expected(g, null), who = choice.now || 'both', all = who === 'both', under = all && choice.dir === 'under', spans = (DRAW || all ? T.spans : C.sport.leads || []).filter(([v]) => !v || !C.sport.spanOf(r, v).done), reg = spans.some(([v]) => v === spanNow()) ? choice.reg : 0, now = reg ? C.sport.spanOf(r, reg) : r, early = C.sixty && !DRAW && !C.sport.spanOf(r, 2).done, third = early && choice.third || 0, score = all ? now.home + now.away : who === 'home' ? now.home - now.away : now.away - now.home;
  const at = (n) => { // chance d'avoir au moins n (total, ou écart pour l'équipe choisie)
    const p = Math.min(0.9999, Math.max(1e-4, all ? T.over(e, 'both', n, reg) : lead(e, g, who, n, reg)));
    return C.sport.chanceNow(all ? { t: 'g', who, n, dir: 'over', p, reg } : { t: 'w', who, n, dir: 'over', p, reg }, r);
  };
  // Premier palier qui n'est pas déjà quasi sûr, trouvé par moitiés : en début de match il est à 180 points du score.
  const list = [];
  let from = all ? score + 1 : score - 80, last = score + (all ? 400 : 80);
  while (from < last) { const mid = Math.floor((from + last) / 2); if (at(mid) < 0.97) last = mid; else from = mid + 1; }
  for (let n = from; n <= from + 120; n += 1) {
    if (!all && !reg && !DRAW && n === 0) continue; // jamais d'égalité à la fin : « au moins 0 » et « victoire » sont le même pari
    const c = at(n);
    if (c < 0.04) break;
    if (c < 0.97) list.push({ n, c });
  }
  const best = [0.85, 0.75, 0.65, 0.5, 0.35, 0.25, 0.15].map((t) => [...list].sort((a, b) => Math.abs(a.c - t) - Math.abs(b.c - t))[0]), shown = list.filter((x) => best.includes(x) || (!all && x.n === 1));
  const leg = (n) => {
    if (!all) return winLeg(e, g, who, n, reg);
    const p = T.over(e, 'both', n, reg);
    return { t: 'g', s: key, who, name: `Total de ${T.word}`, color: g.home.color, gid: g.id, date: Number(g.date), match: matchName(g), n: under ? n - 1 : n, dir: under ? 'under' : 'over', p: under ? 1 - p : p, ...(reg && { reg }) };
  };
  const rung = ({ n, c }) => { const p = under ? 1 - c : c, name = all ? `${under ? n - 1 : n} ${T.word} ou ${under ? 'moins' : 'plus'}` : n === 1 ? 'victoire' : `handicap ${PARIS.edge(n)}`; return h('button', { type: 'button', class: 'rung still', 'data-k': `now-${n}`, 'aria-label': `${name}, ${percent(p)}, enregistrer ce pari en direct`, onclick: () => PARIS.openLive(leg(n)) }, h('b', { class: 'num' }, all ? T.label?.(under ? n - 1 : n, under ? 'under' : 'over') || (under ? `${n - 1}−` : `${n}+`) : n === 1 ? 'Victoire' : PARIS.edge(n)), h('small', null, percent(p)), h('small', { class: 'odd' }, `cote ${cote(p)}`)); };
  return h('section', { class: 'card stack', 'data-k': 'now' }, h('h2', null, 'Chances en direct'),
    seg('Pari en direct', [['both', `Total ${T.word}`], ...ORDER.map((w) => [w, g[w].name])], who, (v) => pick('now', v)()),
    spans.length > 1 && spanSeg(reg, spans),
    all && seg('Sens', T.label ? [['over', 'Plus de'], ['under', 'Moins de']] : [['over', 'ou plus'], ['under', 'ou moins']], choice.dir, (v) => pick('dir', v)()),
    shown.length ? h('div', { class: 'scrollx ladder', 'data-rail': `now-${who}` }, shown.map(rung)) : h('p', { class: 'empty' }, 'Plus rien à jouer sur ce pari.'),
    C.nowMore?.(g, r, e),
    C.sixty && !DRAW && !r.sixty && r.at < 3600 && [h('h3', { class: 'sub' }, early ? 'Victoire, nul ou défaite (1 N 2)' : 'Au bout des 60 minutes (1 N 2)'), early && thirdSeg(third), sixtyRow(g, C.sixty(e, third), (leg) => ({ onclick: () => PARIS.openLive(leg) }), (leg) => C.sport.chanceNow(leg, r), third)],
    explain(`${all ? 'Touche' : `Handicap ${reg ? C.sport.spanSay[reg] : 'à la fin du match'} : touche`} un palier pour enregistrer un pari pris en direct. La cote affichée est la cote juste : un pari ne vaut le coup que si ton bookmaker propose plus. ${T.parts[reg] ? C.partNote : C.liveNote}`));
}

// Direct ou résultat : mes paris sur ce match, meilleurs joueurs, score par période, comparaison des équipes.
const roster = (r, side) => Object.entries(r.players).filter(([, p]) => p.side === side).map(([id, p]) => ({ id, ...p }));
const boxPerson = (g, p) => ({ id: p.id, name: p.name, color: g[p.side].color, photo: face(p.id), team: g[p.side].name });
function liveTab(g, r, open) {
  const best = (side, k) => roster(r, side).filter((p) => p[k] > 0).sort((a, b) => b[k] - a[k] || b[C.time] - a[C.time])[0];
  const duels = C.duels.map(([k, t]) => [k, t, best(ORDER[0], k), best(ORDER[1], k)]).filter(([, , a, b]) => a || b);
  const { periods } = C, lines = Math.max(periods.count, r.lines.away.length, r.lines.home.length);
  const cells = (side) => [h('b', null, g[side].abbr), ...Array.from({ length: lines }, (_, i) => h('span', null, r.lines[side][i] ?? '–')), h('b', null, String(r[side]))];
  const kicks = C.kicks?.(g, r);
  return [
    r.state !== 'post' && kicks,
    duels.length > 0 && h('section', { class: 'card stack' }, h('h2', null, r.state === 'post' ? 'Les meilleurs' : 'Les meilleurs pour l\'instant'),
      h('div', { class: 'tops' }, duels.map(([k, t, a, b]) => {
        const one = (p, cls) => !p ? h('i') : h('button', { type: 'button', class: `top ${cls}`, 'aria-label': `${p.name}, ${p[k]} ${t.toLowerCase()}`, onclick: () => open(boxPerson(g, p), k, Math.max(1, C.stats[k].get(p))) }, avatar(boxPerson(g, p)), h('b', { class: 'num' }, String(p[k])), h('small', null, tail(p.name)));
        return h('div', null, one(a, 't-a'), h('span', null, t), one(b, 't-b'));
      }))),
    nowCard(g, r),
    C.story?.(g, r, open),
    r.state === 'post' && kicks,
    tipsCard(g, open),
    h('section', { class: 'card stack' }, h('h2', null, periods.title),
      h('div', { class: 'quarters num', style: `--q:${lines}` }, h('span', null, ''), Array.from({ length: lines }, (_, i) => h('small', null, i < periods.count ? periods.names?.[i] || String(i + 1) : periods.extra(i - periods.count, r))), h('small', null, 'Total'), cells(ORDER[0]), cells(ORDER[1]))),
    ORDER.some((w) => r.teams[w][C.versus[0][0]] > 0) && h('section', { class: 'card stack' }, h('div', { class: 'line' }, teamBadge(g[ORDER[0]]), h('h2', null, 'Équipes'), teamBadge(g[ORDER[1]])),
      h('div', { class: 'versus' }, C.versus.map(([k, t, unit, lower]) => { // lower : mieux vaut en avoir peu
        const [a, b] = ORDER.map((w) => r.teams[w][k]), sum = a + b || 1, better = lower ? b - a : a - b;
        return h('div', null, h('b', { class: `num ${better >= 0 ? '' : 'low'}` }, `${a}${unit && ` ${unit}`}`), h('span', null, t), h('b', { class: `num ${better <= 0 ? '' : 'low'}` }, `${b}${unit && ` ${unit}`}`),
          h('i', { class: 'v-bar', 'aria-hidden': 'true' }, h('i', { class: better >= 0 ? 'top-side' : null, style: `width:${(100 * a) / sum}%` }), h('i', { class: better <= 0 ? 'top-side' : null, style: `width:${(100 * b) / sum}%` })));
      }))),
  ];
}
// Les paris que le site proposait avant le match, et où ils en sont.
function tipsCard(g, open) {
  const box = match(g), seen = new Set();
  if (!box.value) return box.error ? null : h('div', { class: 'ghost', style: 'height:320px' });
  const list = picksNow(g, box).filter((l) => l.level === choice.level).sort((a, b) => b.p - a.p).filter((l) => !seen.has(l.id) && seen.add(l.id)).slice(0, 6);
  const state = list.map(PARIS.follow), out = state.filter((f) => f.done && f.ok == null).length;
  return h('section', { class: 'card stack', 'data-k': 'tips' }, h('div', { class: 'line' }, h('h2', null, 'Paris proposés par le site'), list.length > 0 && h('b', { class: 'num' }, `${state.filter((f) => f.ok).length}/${list.length - out}`)),
    seg('Risque', [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']], choice.level, (v) => pick('level', v)()),
    list.length ? h('div', { class: 'b-detail' }, list.map((l) => PARIS.legLine(l, () => open({ id: l.id, name: l.name, color: l.color, photo: face(l.id) }, l.k, l.n), true))) : h('p', { class: 'empty' }, 'Rien n\'était assez probable à ce niveau.'),
    g.state === 'post' && h('p', { class: 'note' }, 'Calculés avec les matchs joués avant celui-ci.'));
}
// C.box : un tableau par type de joueur, { title, keep, sort, cols: [[titre, stat]], sub, say, bet }.
function boxTab(g, r, side, open) {
  const all = roster(r, side);
  if (!all.length) return null;
  return C.box.map((b) => [b, all.filter(b.keep || Boolean).sort(b.sort)]).filter(([, list]) => list.length).map(([b, list]) => h('div', { class: 'list boxscore', 'data-k': `bx-${b.title}` },
    h('div', { class: 'bx-head', 'aria-hidden': 'true' }, h('span', null, b.title), b.cols.map(([t]) => h('span', null, t))),
    list.map((p) => h('button', { type: 'button', class: 'item', 'data-k': `bx-${p.id}`, 'aria-label': `${p.name}, ${b.say(p)}`, onclick: () => open(boxPerson(g, p), ...b.bet(p)) }, avatar(boxPerson(g, p)),
      h('span', { class: 'txt' }, h('b', null, p.short || p.name), h('small', null, b.sub(p))), b.cols.map(([, k], i) => h('span', { class: `bx num ${i ? '' : 'main'}` }, String(p[k] ?? '–')))))));
}

let shownTab = 'analyse';
// L'effectif, avec la moyenne de chacun.
function people(team, open) {
  const box = live(`${key}-equipe-${team.id}`, 6e5, () => teamOf(team));
  const line = (p) => personRow({ ...p, s: key }, p.mean ? C.summary(p) : `${p.pos ? `${p.pos}, ` : ''}pas encore joué`, () => open(p, ...C.openWith(p)), p.out && h('span', { class: 'tag' }, p.out));
  return box.value ? h('div', { class: 'list' }, box.value.map(line)) : box.error ? h('p', { class: 'empty' }, 'L\'effectif n\'a pas pu être chargé, réessaie dans un instant.') : skeletonList(7);
}
function openGame(from, back = null, keep = false) {
  const fresh = () => { day(); return findGame(from.id) || from; };
  shownTab = back?.tab || (began(fresh()) ? 'match' : 'analyse');
  if (!back) Object.assign(choice, { total: 'both', kind: 'all', shown: 0, lines: false, who: false, side: '', now: 'both', mix: 0, vsA: '', vsB: '' });
  const open = opener((top) => openGame(from, { tab: shownTab, top }));
  openSheet(matchName(from), () => {
    const g = fresh(), box = began(g) ? watch(g.id) : {}, r = box.value?.state === 'pre' ? null : box.value; // le score arrive parfois avant les stats
    $('sheet-title').textContent = r ? `${g[ORDER[0]].name} ${r[ORDER[0]]} - ${r[ORDER[1]]} ${g[ORDER[1]].name}` : matchName(g);
    const tabs = seg('Voir', [...(began(g) ? [['match', 'Match']] : [['analyse', 'Analyse']]), ...ORDER.map((w) => [g[w].id, g[w].name]), ...(began(g) ? [['analyse', 'Analyse']] : [])], shownTab, (v) => { shownTab = v; redraw(); const body = $('sheet-body'); body.scrollTop = Math.min(body.scrollTop, 150); }, 'small');
    const page = (...parts) => { const list = parts.flat(2).filter(Boolean); return [board(g, r, Boolean(r && box.error)), tabs, jumps(list), ...list]; };
    if (shownTab === 'match') return page(PARIS.on(g.id), r ? liveTab(g, r, open) : box.value ? h('p', { class: 'empty' }, 'Le match commence, les stats arrivent.') : box.error ? h('p', { class: 'empty' }, 'Le direct n\'a pas pu être chargé, nouvel essai dans un instant.') : [180, 200, 260].map((px) => h('div', { class: 'ghost', style: `height:${px}px` })));
    if (shownTab === 'analyse') return page(analysis(g, open));
    const team = [g.away, g.home].find((t) => t.id === shownTab);
    const score = r && boxTab(g, r, team === g.away ? 'away' : 'home', open), rk = T.rowOf(team.id);
    const card = h('div', { class: 'list' }, h('button', { type: 'button', class: 'item', 'data-k': 'to-team', onclick: () => T.openTeam(team, { keep: true }) }, teamBadge(team), h('span', { class: 'txt' }, h('b', null, 'Fiche équipe'), h('small', null, rk ? `${C.record(rk)}, ${T.place(rk)}` : 'Résultats et matchs à venir')), chevron()));
    return page(card, score || people(team, open));
  }, { tall: true, kind: 'game', keep });
  if (back) $('sheet-body').scrollTop = back.top;
}

/* ---------- Meilleurs paris du jour, tous matchs confondus ---------- */
const FRESH = 12e5;
let savedPicks = null; // lus une seule fois sur l'appareil
// Les paris sont gardés 20 minutes sur l'appareil : rouvrir l'appli ne recharge pas tout.
// room : combien de matchs analyser à la fois, pour ne pas saturer la connexion ; 0 = seulement ce qui est déjà là.
function dayPicks(room = 3) {
  const all = (soon() || []).filter((g) => g.state === 'pre' && !g.note && g.date > Date.now()), games = C.own ? C.own.main(all) : all;
  const saved = savedPicks ||= store.get(base.saved, {}), keepers = {};
  let busy = 0, failed = 0, changed = false;
  const lists = games.map((g) => {
    const old = saved[g.id], done = stock.get(`${key}-match-${g.id}`)?.value;
    const known = !done && old?.v === 3 && Date.now() - old.at < 216e5 ? old : null; // une visite d'il y a moins de 6 h : affichée tout de suite, puis mise à jour
    if (known) keepers[g.id] = known;
    if (known && Date.now() - known.at < FRESH) return known.list;
    if (busy >= room && !done) return known?.list || null;
    const box = match(g);
    if (!box.value) {
      if (box.busy) { busy += 1; return known?.list || null; }
      failed += known ? 0 : 1;
      return known?.list || [];
    }
    const list = picksNow(g, box);
    if (!flips.size && box.at) { keepers[g.id] = { v: 3, at: box.at, list: list.map(({ u, ...l }) => l) }; if (old?.at !== box.at) changed = true; }
    return list;
  });
  if (changed) store.set(base.saved, savedPicks = keepers);
  return { games, failed, done: lists.filter(Boolean).length, list: lists.filter(Boolean).flat() };
}
const pickSub = (l, late) => (l.level === 'serie' ? [`${l.run} de suite`, `${l.foe} ${hour(new Date(l.date))}`] : [dots(l.ten), `${l.foe} ${late ? `${dateText(new Date(l.date), { weekday: 'long' })} ` : ''}${hour(new Date(l.date))}`]);
const waiting = (d, n) => [h('p', { class: 'note', role: 'status' }, `Analyse des matchs : ${d.done} sur ${d.games.length}`), track((100 * d.done) / d.games.length), skeletonList(n)];
const dayTitle = () => `Meilleurs paris ${ahead() ? 'de demain' : 'du jour'}`;
const allLink = (kind) => h('button', { type: 'button', class: 'link', 'data-k': `day-${kind}`, onclick: () => openDay(null, kind) }, 'Tout voir');

// Le carnet du bilan : les 5 meilleurs paris du jour à chaque niveau, une fois tous les matchs analysés.
function note(d) {
  if (d.done === d.games.length && !d.failed && !flips.size) BILAN.keep(key, codeOf(d.games[0].date), Object.fromEntries(Object.keys(CEILING).map((x) => [x, rankPicks(d.list, 'all', Number(x)).slice(0, 5)])), soon().every((g) => g.state === 'pre'));
}
/* ---------- Pour l'accueil de l'appli (voir accueil.js) ---------- */
const strength = (t) => { const [w, l] = t.record.split('-').map(Number); return w + l > 0 ? w / (w + l) : 0.5; }; // « 20-8 » : 0,71
const desk = {
  count() {
    const box = stock.get(TODAY);
    if (!box?.value || Date.now() - box.at > 3e5) day();
    const list = box?.value && soon();
    return list ? { all: list.length, live: list.filter((g) => g.state === 'in').length, late: ahead() } : null;
  },
  games() {
    const list = day().value && soon();
    if (!list) return day().error ? [] : null;
    return (C.own ? C.own.main(list) : list.filter((g) => g.state !== 'pre' || !g.note)).map((g, i) => ({ state: g.state, at: Number(g.date), rank: C.own ? -i : strength(g.home) + strength(g.away), el: () => gameCard(g, false, 0) }));
  },
  picks(level, room) {
    if (!day().value) return day().error ? null : undefined;
    const d = dayPicks(room);
    if (!d.games.length) return null;
    note(d);
    return { done: d.done, total: d.games.length, failed: d.failed, list: rankPicks(d.list, 'all', level).map((leg) => ({ leg, el: (again) => pickLine(leg, again ? (...a) => { again(); go(...a); } : go, pickSub(leg, ahead())) })) };
  },
  combo: () => openCombo(),
  cups: () => T.openCups(),
};

function daySection() {
  if (!day().value) return null;
  const d = dayPicks();
  if (!d.games.length) return null;
  const top = rankPicks(d.list, 'all').slice(0, 5);
  note(d);
  return h('section', { 'data-k': 'propositions' }, h('div', { class: 'line head-line' }, h('h2', null, dayTitle()), allLink('all')),
    h('div', { class: 'card stack' }, seg('Risque', [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']], choice.level, (v) => pick('level', v)()),
      d.done < d.games.length ? waiting(d, 3)
        : [top.length ? h('div', { class: 'picks' }, top.map((l) => pickLine(l, go, pickSub(l)))) : h('p', { class: 'empty' }, `Rien d'assez probable à ce niveau ${ahead() ? 'demain' : 'aujourd\'hui'}.`),
          h('p', { class: 'note' }, 'Touche + pour ajouter au ticket. Le pourcentage est la chance estimée, la cote est la cote juste.'),
          d.games.length > 1 && h('button', { type: 'button', class: 'more', 'data-k': 'combo', onclick: () => openCombo() }, 'Idée de combiné')]));
}
// Les joueurs les plus proches de réussir la stat rare de la ligue (marquer un but).
function soloSection() {
  const d = C.solo && day().value && dayPicks();
  if (!d || !d.games.length || d.done < d.games.length) return null;
  const top = rankPicks(d.list, C.solo).slice(0, 5);
  return top.length > 0 && h('section', { 'data-k': 'solo' }, h('div', { class: 'line head-line' }, h('h2', null, C.soloTitle), allLink(C.solo)),
    h('div', { class: 'card stack' }, h('div', { class: 'picks' }, top.map((l) => pickLine(l, go, pickSub(l)))), h('p', { class: 'note' }, C.rare[C.solo])));
}

// Les joueurs du soir qui enchaînent, la plus longue série d'abord.
function serieSection() {
  const d = !DRAW && day().value && dayPicks(); // au football, 8 matchs ne suffisent pas pour parler de série
  if (!d || !d.games.length || d.done < d.games.length) return null;
  const top = rankPicks(d.list, 'serie').slice(0, 4); // le quatrième ne se voit que sur deux colonnes
  return top.length > 0 && h('section', { 'data-k': 'serie' }, h('div', { class: 'line head-line' }, h('h2', null, 'En pleine série'), allLink('serie')),
    h('div', { class: 'card' }, h('div', { class: 'picks flush trio' }, top.map((l) => pickLine(l, go, pickSub(l))))));
}

// Les joueurs attendus au-dessus de leur moyenne ce soir, et la liste complète, baisses comprises.
function moveSection() {
  const d = day().value && dayPicks();
  if (!C.moves || !d || !d.games.length || d.done < d.games.length) return null;
  return moveCard('En hausse ce soir', moves(d.list, true).slice(0, 4), go, true, h('button', { type: 'button', class: 'link', 'data-k': 'all-moves', onclick: () => openMoves() }, 'Tout voir'), 'trio');
}
function openMoves(top = 0) {
  const open = opener((at) => openMoves(at));
  openSheet('Attendus ce soir', () => {
    const { list } = dayPicks(), up = moves(list, true), down = moves(list, false);
    return [moveCard('En hausse', up, open, true), moveCard('En baisse', down, open, true), !up.length && !down.length && h('p', { class: 'empty' }, 'Personne loin de sa moyenne pour l\'instant.'), explain(C.moveNote)].filter(Boolean);
  }, { tall: true });
  $('sheet-body').scrollTop = top;
}

/* ---------- Idée de combiné ---------- */
// Des paris de matchs différents, donc indépendants, dont les chances réunies donnent la cote visée.
// Peu de paris : chacun coûte la marge du bookmaker. À chance égale, d'abord ceux que le joueur réussit le plus souvent.
const COMBOS = { 2: 2, 3: 3, 5: 4 };
const solid = (l) => (l.t !== 'p' ? 1 : (l.hits + 3) / (l.played + 6)); // + 3 et + 6 : dix matchs pèsent moins que trente
// Combinés sur un seul match : la victoire du favori quand elle a le bon risque, et les joueurs les plus réguliers. Quatre idées au plus, bien différentes.
function mixesOf(list, win, odds) {
  const n = COMBOS[odds], want = odds ** (-1 / n), seen = new Set(), all = [], out = [];
  const near = list.filter((l) => typeof l.level === 'number' && !l.out && Math.abs(l.p - want) < 0.08).sort((a, b) => solid(b) - solid(a)).filter((l) => !seen.has(l.id) && seen.add(l.id)).slice(0, 9);
  if (win && Math.abs(win.p - want) < 0.12) near.unshift(win);
  const grow = (from, set) => { if (set.length === n) all.push(set); else for (let i = from; i < near.length; i += 1) grow(i + 1, [...set, near[i]]); };
  grow(0, []);
  const worth = (set) => total(set.map(solid));
  for (const set of all.sort((a, b) => worth(b) - worth(a))) {
    const flat = odds * set.reduce((a, l) => a * l.p, 1);
    if (flat < 0.65 || flat > 1.12 || out.some((x) => x.set.filter((l) => set.includes(l)).length > n - 2)) continue;
    const p = PARIS.chance(set);
    if (p * odds > 0.93 && p * odds < 1.1 && out.push({ set, p }) === 4) break;
  }
  return out;
}
const mixes = new WeakMap(); // une liste de paris = un état du match : inutile de rechercher à chaque affichage
function mixCard(g, box, results, open) {
  if (g.state !== 'pre' || g.date < Date.now()) return null;
  const list = picksNow(g, box), e = C.total.expected(g, box.value.league, results), odds = choice.odds || 2, known = mixes.get(list) || mixes.set(list, {}).get(list);
  const fav = g.win && (C.fav ? C.fav(g, e) : winLeg(e, g, g.win >= 0.5 ? 'home' : 'away', 1)), found = (known[odds] ||= mixesOf(list, fav, odds)), idea = found[(choice.mix || 0) % (found.length || 1)];
  return h('section', { class: 'card stack' }, h('h2', null, 'Combiné du match'), seg('Cote visée', Object.keys(COMBOS).map((x) => [Number(x), `Cote ${x}`]), odds, (v) => { Object.assign(choice, { odds: v, mix: 0 }); redraw(); }),
    ...(!idea ? [h('p', { class: 'note' }, 'Pas assez de paris réguliers dans ce match pour viser cette cote.')] : [
      h('div', { class: 'picks' }, idea.set.map((l) => (l.t !== 'p' ? PARIS.row(l, 'Favori des bookmakers', () => PARIS.toggle(l)) : pickLine(l, open, [`${l.hits}/${l.played} ${SINCE}`])))),
      h('dl', { class: 'chances' }, h('div', null, h('dt', null, 'Chance que tout passe'), h('dd', { class: 'num' }, percent(idea.p))), h('div', null, h('dt', null, 'Cote juste'), h('dd', { class: 'num' }, cote(idea.p)))),
      h('button', { type: 'button', class: 'primary', 'data-k': 'mix-fill', onclick: () => PARIS.fill(idea.set) }, 'Mettre dans mon ticket'),
      found.length > 1 && h('button', { type: 'button', class: 'link', 'data-k': 'mix-next', onclick: () => { choice.mix = (choice.mix || 0) + 1; redraw(); } }, 'Une autre idée'),
      explain(`La chance compte aussi le lien entre les paris. Elle peut être plus basse que la réussite de la saison : elle suit surtout la forme récente, l'adversaire et les absents, et c'est elle la plus juste. ${C.mixNote}`)]));
}
function comboOf(list, odds, turn = 0) {
  const n = COMBOS[odds], want = odds ** (-1 / n), out = [];
  const near = list.filter((l) => typeof l.level === 'number' && !l.out && Math.abs(l.p - want) < 0.05).sort((a, b) => solid(b) - solid(a));
  const from = near.length ? (turn * n) % near.length : 0;
  for (const l of [...near.slice(from), ...near.slice(0, from)]) if (out.length < n && !out.some((x) => x.gid === l.gid)) out.push(l);
  return out.length === n ? out : null;
}
function openCombo(top = null) {
  if (top == null) choice.turn = 0;
  const open = opener((at) => openCombo(at));
  openSheet('Idée de combiné', () => {
    const d = dayPicks(), odds = choice.odds || 2, list = d.done === d.games.length && comboOf(d.list, odds, choice.turn), all = list && list.reduce((a, l) => a * l.p, 1);
    return [seg('Cote visée', Object.keys(COMBOS).map((x) => [Number(x), `Cote ${x}`]), odds, (v) => { Object.assign(choice, { odds: v, turn: 0 }); redraw(); }),
      ...(d.done < d.games.length ? waiting(d, 3) : !list ? [h('p', { class: 'empty' }, `Pas assez de matchs ${ahead() ? 'demain' : 'aujourd\'hui'} pour viser cette cote.`)] : [
        h('div', { class: 'card' }, h('div', { class: 'picks flush' }, list.map((l) => pickLine(l, open, pickSub(l))))),
        h('div', { class: 'card stack' }, h('dl', { class: 'chances' }, h('div', null, h('dt', null, 'Chance que tout passe'), h('dd', { class: 'num' }, percent(all))), h('div', null, h('dt', null, 'Cote juste'), h('dd', { class: 'num' }, cote(all)))),
          h('p', { class: 'note' }, `Sur 10 combinés comme celui-là, ${Math.round(10 * all)} passent. Il ne vaut le coup que si ton bookmaker propose plus de ${cote(all)}.`),
          h('button', { type: 'button', class: 'primary', onclick: () => PARIS.fill(list) }, 'Mettre dans mon ticket')),
        h('button', { type: 'button', class: 'more', 'data-k': 'combo-next', onclick: () => { choice.turn += 1; redraw(); } }, 'Une autre idée')])].filter(Boolean);
  }, { tall: true });
  if (top != null) $('sheet-body').scrollTop = top;
}

function openDay(top = null, kind = 'all') {
  if (top == null) Object.assign(choice, { game: 'all', kind, shown: 0 });
  const open = opener((at) => openDay(at));
  openSheet(dayTitle(), () => {
    const d = dayPicks();
    const lines = rankPicks(d.list.filter((l) => choice.game === 'all' || l.gid === choice.game)), shown = lines.slice(0, choice.shown || 12);
    return [riskSeg(), kindChips(),
      d.games.length > 1 && h('select', { class: `soft ${choice.game === 'all' ? '' : 'on'}`, 'data-k': 'day-game', 'aria-label': 'Match', onchange: (e) => pick('game', e.target.value)() },
        h('option', { value: 'all', selected: choice.game === 'all' }, 'Tous les matchs'), d.games.map((g) => h('option', { value: g.id, selected: choice.game === g.id }, `${matchName(g)}, ${hour(g.date)}`))),
      ...(d.done < d.games.length ? waiting(d, 6) : [
        lines.length ? h('div', { class: 'card' }, h('div', { class: 'picks flush' }, shown.map((l) => pickLine(l, open, pickSub(l))))) : h('p', { class: 'empty' }, 'Rien d\'assez probable avec ces réglages.'),
        lines.length > shown.length && h('button', { type: 'button', class: 'more', 'data-k': 'day-more', onclick: pick('shown', 999) }, `Afficher les ${lines.length} paris`),
        d.failed > 0 && h('p', { class: 'note' }, `${d.failed} match${d.failed > 1 ? 's n\'ont' : ' n\'a'} pas pu être analysé${d.failed > 1 ? 's' : ''}.`)]),
      explain(C.rare[choice.kind] ? C.rare[choice.kind] : choice.kind === 'serie' ? `Au moins 6 matchs de suite, ce qui est rare pour ces joueurs. ${C.serieNote}` : C.claim)].filter(Boolean);
  }, { tall: true });
  if (top != null) $('sheet-body').scrollTop = top;
}

/* ---------- Pari sur le match du jour, depuis la fiche du joueur ou le ticket ---------- */
function legFor(g, m, p, { stat, n, dir }) {
  const f = C.lines[stat] && C.regular(p) ? C.forecast(g, m, p, stat) : null;
  return withParts(legOf(g, p, stat, n, dir, f && chanceOf(f, n, dir)), f);
}
// Le score et les stats d'un match, en direct ou terminé.
async function loadResult(gid) {
  if (C.own) return C.own.result(gid);
  const data = await getJSON(`${SITE}/summary?event=${gid}`);
  const c = data.header.competitions[0], { type } = c.status;
  const sides = Object.fromEntries(c.competitors.map((x) => [x.team.id, x.homeAway])), rival = (where) => c.competitors.find((x) => x.homeAway === where);
  const lines = (where) => (rival(where)?.linescores || []).map((x) => x.displayValue);
  const score = (where) => Math.max(Number(rival(where)?.score) || 0, total(lines(where).map((x) => Number(x) || 0))); // le total arrive parfois après le détail
  const off = /POSTPONED|CANCELED|SUSPENDED/.test(type.name);
  const r = {
    state: off ? 'off' : type.completed ? 'post' : type.state === 'post' ? 'off' : type.state, note: clockNote(c.status, data.header.season),
    home: score('home'), away: score('away'), lines: { home: lines('home'), away: lines('away') }, teams: { home: {}, away: {} },
  };
  // Appli ouverte après le coup d'envoi : la feuille du match a encore les cotes d'avant-match.
  const p = data.pickcenter?.find((x) => x.overUnder), g = findGame(gid);
  if (p && g && !g.line) Object.assign(g, quote(gid, { line: p.overUnder, spread: p.spread || 0, win: fair(p.homeTeamOdds?.moneyLine, p.awayTeamOdds?.moneyLine), over: fair(p.overOdds, p.underOdds) }));
  return { ...r, ...C.read(data, r, sides, c.status) };
}
const peek = (gid) => stock.get(`${key}-direct-${gid}`)?.value;
const readAt = (gid) => { const box = stock.get(`${key}-direct-${gid}`); return box && !box.error ? box.at : 0; };
const watch = (gid, ttl = 25e3) => live(`${key}-direct-${gid}`, peek(gid)?.state === 'post' ? 36e5 : ttl, () => loadResult(gid));

// Valeur pour laquelle un calcul croissant (test) redonne la chance annoncée.
const solved = new Map();
function solve(name, low, high, test) {
  if (!solved.has(name)) {
    let [a, b] = [low, high];
    for (let i = 0; i < 24; i += 1) { const mid = (a + b) / 2; if (test(mid)) a = mid; else b = mid; }
    solved.set(name, (a + b) / 2);
  }
  return solved.get(name);
}

/* ---------- Accueil ---------- */
let allGames = false;
const dateOf = (off) => { const [y, m, d] = dayCode(off).split('-').map(Number); return new Date(y, m - 1, d); };
// Après minuit, les matchs du soir continuent : on le dit, au lieu d'afficher la date du lendemain.
function nightName() {
  const eve = dateOf(0), now = new Date();
  if (eve.toDateString() === now.toDateString() || eve > now) return null;
  const month = (d) => d.toLocaleDateString('fr-FR', { month: 'long' }), day = (d) => (d.getDate() === 1 ? '1er' : d.getDate());
  return `Nuit du ${day(eve)}${month(eve) === month(now) ? '' : ` ${month(eve)}`} au ${day(now)} ${month(now)}`;
}
// Les jours où la ligue joue, demandés seulement quand il n'y a rien aujourd'hui (pause du All-Star, été).
const agenda = () => live(`${key}-agenda`, 36e5, () => disk.use(`${key}-agenda`, 216e5, async () => (await getJSON(`${SITE}/scoreboard?dates=${dayCode().replaceAll('-', '')}`)).leagues[0].calendar.map((x) => String(x).slice(0, 10)))).value;
function whenNext() {
  if (C.own) return null;
  const code = agenda()?.find((x) => x > dayCode(1)), month = new Date().getMonth();
  if (code) return `Prochains matchs : ${dateText(new Date(`${code}T12:00:00`), { weekday: 'long', day: 'numeric', month: 'long' })}.`;
  return month > 5 && month < 9 && agenda() ? 'La nouvelle saison commence en octobre.' : null;
}
const showDay = (off) => () => { shownDay = off; allGames = false; choice.cup = ''; render(); };
function gamesSection() {
  const { value, error } = dayAt(shownDay), turn = { in: 0, pre: 1, post: 2 }; // les matchs en cours d'abord
  const list = [...(value || [])].sort((a, b) => turn[a.state] - turn[b.state] || a.date - b.date), many = list.length > 5;
  const word = dateText(dateOf(shownDay), { weekday: 'long', day: 'numeric' });
  const after = !shownDay && value && !list.length && dayAt(1).value?.length; // rien aujourd'hui : on montre le chemin vers demain
  const later = !shownDay && value && !list.length && dayAt(1).value?.length === 0 && whenNext();
  const cups = C.own && list.length > 0 ? C.own.sort(list, choice.cup, allGames) : null;
  return h('section', { 'data-k': 'jour' }, h('h2', null, shownDay ? `Matchs du ${word}` : 'Matchs du jour'), dayStrip(shownDay, dateOf, showDay),
    cups?.chips.length > 2 && h('div', { class: 'scrollx chips cups', role: 'group', 'aria-label': 'Compétition', 'data-rail': `cups${shownDay}` }, cups.chips.map(([k, t]) => h('button', { type: 'button', class: 'chip', 'data-k': `cup-${k}`, 'aria-pressed': String(k === cups.on), onclick: () => { choice.cup = k; allGames = false; render(); } }, t))),
    !value ? (error ? h('p', { class: 'note' }, 'Les matchs n\'ont pas pu être chargés, nouvel essai dans un instant.') : h('div', { class: 'scrollx rail', 'data-k': 'wait' }, [0, 1].map(() => h('div', { class: 'game ghost' }))))
      : !list.length ? h('div', { class: 'card empty none' }, shownDay ? `Pas de match ${base.of || base.label} ce jour-là.` : `Pas de match ${base.of || base.label} aujourd'hui.`, after > 0 && h('button', { type: 'button', class: 'soft', 'data-k': 'tomorrow', onclick: showDay(1) }, after > 1 ? `Voir les ${after} matchs de demain` : 'Voir le match de demain'), later && h('small', null, later))
        : cups ? cups.groups.map(([title, some]) => h('div', { class: 'cup', 'data-k': `cup-${title}` }, h('h3', null, title), h('div', { class: some.length > 1 ? 'minis' : 'minis lone' }, some.map((g) => gameCard(g, some.length > 1)))))
        : many ? h('div', { class: allGames ? 'minis' : 'minis few', 'data-k': `minis${shownDay}` }, list.map((g) => gameCard(g, true)))
          : h('div', { class: 'scrollx rail', 'data-rail': `jour${shownDay}` }, list.map((g) => gameCard(g))),
    cups?.rest > 0 && h('button', { type: 'button', class: 'more', 'data-k': 'all-games', onclick: () => { allGames = true; render(); } }, `Voir les ${cups.total} matchs`),
    many && !cups && !allGames && list.length > 6 && h('button', { type: 'button', class: 'more all-games', 'data-k': 'all-games', onclick: () => { allGames = true; render(); } }, `Voir les ${list.length} matchs`),
    shownDay > 0 && list.length > 0 && h('p', { class: 'note' }, 'Ouvre un match pour voir son analyse et les paris les plus probables.'));
}

const tops = (k) => live(`${key}-top-${k}`, 36e5, () => disk.use(`${key}-top-${k}`, 108e5, () => loadTops(k)));
let topStat = null;
function home() {
  topStat ||= Object.keys(C.tops)[0];
  const box = tops(topStat);
  const out = [PARIS.now(key), C.own && T.cups(), gamesSection(), daySection(), ...(C.moves ? [moveSection()] : []), serieSection(), ...(C.solo ? [soloSection()] : []), BILAN.card(key, choice.level)];
  if (!box.error || box.value) {
    out.push(h('section', { 'data-k': 'tops' }, h('h2', null, 'Meilleurs de la saison'),
      h('div', { class: 'scrollx chips', role: 'group', 'aria-label': 'Classer par' }, Object.keys(C.tops).map((k) => h('button', { type: 'button', class: 'chip', 'data-k': `top-${k}`, 'aria-pressed': String(k === topStat), onclick: () => { topStat = k; render(); } }, C.stats[k].chip))),
      h('div', { class: 'scrollx rail', 'data-rail': `top-${topStat}` }, box.value ? box.value.map((p) => tile({ ...p, s: key }, C.topValue(p), C.stats[topStat].many, () => visit(key, p, C.topBet(topStat, p), String(CURRENT))))
        : [0, 1, 2].map(() => h('div', { class: 'tile ghost' })))));
  }
  out.push(T.strip());
  return out;
}

async function loadNext(id, team) {
  if (C.own) return C.own.next(id, team);
  const data = await getJSON(`${ATHLETES}/${id}/overview`).catch(() => ({}));
  const ev = data.nextGame?.league?.events?.[0];
  if (!ev || ev.status === 'post' || !ev.competitors || new Date(ev.date) < Date.now() - 216e5) { // le lendemain d'un match, ESPN donne encore celui de la veille : le calendrier de l'équipe prend le relais
    const [plan, teams] = await Promise.all([schedule(team), book()]);
    const g = (plan.events || []).map((e) => gameFrom(e, teams)).filter((x) => x?.state === 'pre' && x.date > Date.now() - 36e5).sort((a, b) => a.date - b.date)[0];
    if (!g) return null;
    const home = g.home.id === team, them = home ? g.away : g.home;
    return { date: g.date, home, opp: them.abbr, oppName: teams.find((x) => x.id === them.id)?.full || them.name, short: them.name, onair: false };
  }
  const them = ev.competitors.find((c) => c.id !== team), us = ev.competitors.find((c) => c.id === team);
  if (!them || !us) return null;
  return { date: new Date(ev.date), home: us.homeAway === 'home', opp: them.abbreviation, oppName: them.displayName, short: them.name, onair: ev.status === 'in' };
}

const usDay = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => dateText(d, { timeZone: ZONE, ...opts });
const letter = (g) => (g.win ? 'V' : g.tie ? 'N' : 'D');
const isMine = (t, p) => t.id === p.team || (p.nation && t.id === p.nation); // au football, un joueur a aussi son équipe nationale
const plays = (g, p) => isMine(g.home, p) || isMine(g.away, p);
// Les colonnes communes à tous les tableaux de matchs, puis celles de la ligue.
const columns = (list) => [['Date', (g) => usDay(g.date), true], ['Adversaire', (g) => `${g.home ? 'vs' : '@'} ${g.opp}`, true], ['Score', (g) => `${letter(g)} ${g.score}`, true], ...list];

const C = setup({ V3, CURRENT, REG, total, several, the, big, once, leagueMean, solve, teamInk, absent, announced, flips, whoCard, boxPerson, columns, SITE, letter, fair, book,
  API, ZONE, nth, implied, quote, clockNote, dayCode, codeOf, findGame, day, schedule, loadResults, usDay, choice, pick, lead, winLeg, sixtyRow, spanSeg, matchName, teamBadge, formRow, tiredOne, ORDER });
const T = teamPages({ key, label: base.label, title: base.title || base.label, path: base.path, C, book, nth, schedule, gameFrom, findGame, day, soon, teamBadge, opener, openGame, people, gameCard });

SPORTS[key] = {
  label: base.label,
  teams: true, // sport d'équipe suivi en direct
  stats: C.stats,
  noData: (name) => `Pas de matchs détaillés pour ${name}. ESPN fournit le match par match à partir de la saison 1993-94.`,
  search: searchPlayers,
  squads: T.squads,
  team: T.openId,
  teamCard: T.card,
  games: async (id, y, bare) => { const [log] = await Promise.all([loadSeason(id, y), bare || ranks(y).catch(() => null)]); return bare ? log.games : stamp(log.games); },
  foe: (abbr, side = 'def') => ranksNow?.[side][abbr], // le groupe du prochain adversaire
  // Les principaux coéquipiers, et pour chacun les matchs du joueur qu'il a manqués alors qu'il était dans l'équipe (off) ou joués avec lui (on).
  async mates(p, games) {
    const team = (await book()).find((t) => t.id === p.team), years = [...new Set(games.map((g) => g.season))];
    const list = (await teamOf(team)).filter((x) => x.id !== p.id && x.kind !== 'G').slice(0, 8);
    const logs = await Promise.allSettled(list.map((x) => Promise.all(years.map((y) => loadSeason(x.id, y)))));
    if (logs.every((l) => l.status === 'rejected')) throw logs[0]?.reason || new Error('effectif vide');
    return list.map(({ id, name, out }, i) => {
      const log = (logs[i].value || []).flatMap((l) => l.games).sort((a, b) => a.date - b.date), off = [], on = [];
      for (const g of games) {
        const same = log.find((x) => x.id === g.id), before = log.findLast((x) => x.date < g.date), after = log.find((x) => x.date > g.date);
        if (same) { if (same.us === g.us) on.push(g.id); } else if ((before || after)?.us === g.us) off.push(g.id);
      }
      return { id, name, out, off, on };
    }).filter((x) => x.off.length > (x.out ? 0 : 1)).sort((a, b) => Boolean(b.out) - Boolean(a.out) || b.off.length - a.off.length); // un seul match ne dit rien
  },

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
        info: [a.team?.displayName, a.displayJersey, C.positions[a.position?.abbreviation], a.active === false && 'plus en activité'],
        ...C.kindOf?.(a.position?.abbreviation),
      },
      seasons: latest.seasons,
      recent: await stamp([...(previous?.games || []), ...latest.games]),
      partial: latest.seasons.length > 2, // la série peut remonter avant les deux saisons chargées
    };
  },

  home,
  desk,
  nightName,
  tick: day,
  badge: (g, dark) => teamBadge(g.opp, dark),
  // undefined : en cours de chargement ; null : pas de match prévu.
  next(p) {
    if (!p.active || !p.team) return null;
    const g = day().value?.find((x) => x.state === 'in' && plays(x, p));
    if (g) {
      const [us, them] = isMine(g.home, p) ? [g.home, g.away] : [g.away, g.home];
      return { date: g.date, home: us === g.home, opp: C.own ? them.id : them.abbr, abbr: them.abbr, foe: them.id, flag: them.flag, oppName: them.name, short: them.name, onair: true, score: `${us.score} - ${them.score}, ${g.note}` };
    }
    const box = live(`${key}-suite-${p.id}`, 6e5, () => loadNext(p.id, p.team));
    return box.error ? null : box.value;
  },
  // Le pari affiché, pour le match du jour, avant, pendant ou après : null s'il n'y a pas de match, undefined pendant le chargement.
  offer(p, bet) {
    const mine = (list) => list?.find((x) => !(x.state === 'pre' && x.note) && plays(x, p)), g = p.active && p.team && (mine(soon()) || mine(day().value));
    if (!g) return null;
    const box = match(g), known = box.value?.players.find((x) => x.id === p.id), run = began(g) ? watch(g.id) : {};
    if ((!box.value && !box.error) || (began(g) && !run.value && !run.error)) return undefined;
    return {
      leg: known ? legFor(g, box.value, known, bet) : legOf(g, p, bet.stat, bet.n, bet.dir, null), gone: !began(g) && (known ? absent(known) && goneText(known) : GONE.includes(p.out) && goneText(p)),
      why: known && !began(g) && !absent(known) && whyOf(g, box.value, known, bet.stat),
      line: known && box.value.lines?.get(`${p.id}|${bet.stat}`)?.at, started: began(g), text: `${began(g) ? '' : `${dayWord(g.date)} `}${isMine(g.home, p) ? 'vs' : '@'} ${(isMine(g.home, p) ? g.away : g.home).name}`,
    };
  },
  tie,
  // Recalcule un pari du ticket avec les dernières infos ; null si on ne peut pas (encore).
  refresh(leg, load) {
    const g = (day(), findGame(leg.gid));
    const known = () => g?.state === 'pre' && (load ? match(g) : stock.get(`${key}-match-${g.id}`))?.value;
    if (leg.t === 'd') {
      const m = known(), [a, b] = [leg.id, leg.id2].map((id) => m && m.players.find((x) => x.id === id)), out = a && b && [a, b].find(absent);
      return a && b ? { ...leg, p: contestOf(g, m, a, b, leg.k).win, gone: out && `${tail(out.name)} : ${goneText(out).toLowerCase()}` } : null;
    }
    if (leg.t !== 'p') { // vainqueur, handicap, total : d'après les cotes du moment
      if (g?.state !== 'pre' || !g.line || (leg.t !== 'g' && !g.win)) return null;
      const e = C.total.expected(g, null);
      if (C.price) return { ...leg, p: C.price(leg, e, g) };
      return { ...leg, p: leg.t === 'r' ? C.sixty(e, leg.reg)[leg.who] : leg.t === 'w' ? lead(e, g, leg.who, leg.n, leg.reg) : leg.dir === 'over' ? C.total.over(e, leg.who, leg.n, leg.reg) : 1 - C.total.over(e, leg.who, leg.n + 1, leg.reg) };
    }
    const m = known(), p = m && m.players.find((x) => x.id === leg.id);
    return p ? { ...legFor(g, m, p, { stat: leg.k, n: leg.n, dir: leg.dir }), gone: absent(p) && goneText(p) } : null;
  },
  watch,
  peek, readAt, least: 12, // moins de 12 joueurs sur la feuille finale : elle n'est pas complète
  started: (gid) => { const g = findGame(gid); return Boolean(g && began(g)); },
  stars: () => { const k = Object.keys(C.tops)[0]; return tops(k).value?.slice(0, 10).map((p) => ({ ...p, bet: C.topBet(k, p) })); },
  recentsAt: 6, // les matchs et les paris du jour passent avant « Vus récemment »
  face,
  // Le match du jour de l'équipe du joueur, s'il n'est pas fini.
  tonight(p) {
    const mine = (list) => list?.find((x) => x.state !== 'post' && plays(x, p)), g = p?.team && (mine(day().value) || (nextOff() && !ahead() && mine(soon())));
    return g ? { gid: g.id, date: g.date, onair: g.state === 'in', text: isMine(g.home, p) ? `vs ${g.away.name}` : `@ ${g.home.name}` } : null;
  },

  // Par défaut : la saison en cours, sinon la dernière jouée.
  defaultSeason: (seasons) => seasons[0],
  quickSeasons: (seasons) => {
    const quick = seasons.filter((y) => y >= CURRENT - 1).sort((a, b) => b - a);
    return quick.length ? quick : seasons.slice(0, 1);
  },
  seasonName: (y) => `${y - 1}-${String(y).slice(-2)}`,

  filters: [
    { key: 'comp', label: 'Compétition', options: [['all', 'Saison + playoffs'], ['reg', 'Saison régulière'], ['po', base.playoffs]], test: (g, v) => (v === 'po') === g.playoff },
    { key: 'venue', label: 'Lieu', options: [['all', 'Domicile + extérieur'], ['home', 'Domicile'], ['away', 'Extérieur']], test: (g, v) => (v === 'home') === g.home },
    { key: 'def', label: 'Défense adverse', note: `Défenses classées selon les ${base.path.startsWith('hockey') ? 'buts' : 'points'} encaissés par match, dans la saison du match.`, options: [['all', 'Toutes les défenses'], ['top', '10 meilleures défenses'], ['mid', 'Défenses moyennes'], ['low', '10 moins bonnes défenses']], test: (g, v) => g.def === v },
    { key: 'res', label: 'Résultat', options: [['all', 'Victoires + défaites'], ['w', 'Victoire'], ['l', 'Défaite']], test: (g, v) => !g.tie && (v === 'w') === g.win },
    { key: 'rest', label: 'Repos', options: [['all', 'Tous'], ['no', 'A joué la veille'], ['yes', 'Reposé']], test: (g, v) => (v === 'no') === g.tired },
  ],
  month: (g) => usDay(g.date, { month: 'short' }),
  axisLabel: (g) => g.opp,
  lastText: (g) => `le ${usDay(g.date)}`,
  timed: true, // l'heure de chaque match est connue
  tip: (g) => [`${g.home ? 'contre' : 'chez'} ${g.oppName}`, `${usDay(g.date)}, ${g.win ? 'victoire' : g.tie ? 'match nul' : 'défaite'} ${g.score}`, [g[C.time] && `${g[C.time]} min`, g.playoff && 'playoffs'].filter(Boolean).join(', ')].filter(Boolean),
  row: (g) => [`${g.home ? 'vs' : '@'} ${g.oppName}`, `${letter(g)} ${g.score} · ${usDay(g.date)}${g.playoff ? ' · playoffs' : ''}`],
  ...C.sport,
};
}
