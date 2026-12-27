'use strict';
/* La NBA : ses stats, son calcul des chances, ses textes. Le reste (calendrier, écrans) est dans ligue.js. */
league({ key: 'nba', label: 'NBA', path: 'basketball/nba', uid: 46, size: 30, opens: [9, 1], saved: 'jour', playoffs: 'Playoffs et play-in' }, (E) => {
const { total, several, leagueMean, solve, absent, announced } = E;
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

function row(text, all) {
  if (all.every((v) => !/[1-9]/.test(v))) return null; // pas entré en jeu
  const num = (n) => Number.parseInt(text(n), 10) || 0;
  const pair = (n) => (text(n) || '0-0').split('-').map((v) => Number(v) || 0);
  const [fgm, fga] = pair('fieldGoalsMade-fieldGoalsAttempted');
  const [tpm, tpa] = pair('threePointFieldGoalsMade-threePointFieldGoalsAttempted');
  const [ftm, fta] = pair('freeThrowsMade-freeThrowsAttempted');
  return {
    min: num('minutes'), fgm, fga, tpm, tpa, ftm, fta, reb: num('totalRebounds'), ast: num('assists'),
    stl: num('steals'), blk: num('blocks'), pf: num('fouls'), to: num('turnovers'), pts: num('points'),
  };
}
const POSITIONS = { G: 'arrière', F: 'ailier', C: 'pivot', PG: 'meneur', SG: 'arrière', SF: 'ailier', PF: 'ailier fort', GF: 'arrière-ailier', FC: 'ailier-pivot' };

// Temps joué en secondes.
function played({ period, displayClock }) {
  if (!period) return 0;
  const [m, s] = /:/.test(displayClock || '') ? displayClock.split(':') : [0, displayClock || 0];
  return (period <= 4 ? period * 720 : 2880 + (period - 4) * 300) - (Number(m) * 60 + Number(s));
}
// Sous la minute, l'horloge arrive en secondes : « 14.9 » devient « 14,9 s ».
const ticks = (t) => (/^\d+\.\d$/.test(t || '') ? `${t.replace('.', ',')} s` : t || '');
function clock({ type, period, displayClock }) {
  if (type.name === 'STATUS_HALFTIME') return 'Mi-temps';
  if (type.state === 'post') return type.completed && /OT/.test(`${type.shortDetail} ${type.detail} ${type.altDetail}`) ? 'Terminé, prol.' : '';
  const name = period > 5 ? `${period - 4}e prol.` : period > 4 ? 'prol.' : `QT${period}`;
  if (type.name === 'STATUS_END_PERIOD' || (type.state === 'in' && displayClock === '0.0')) return `Fin ${name}`;
  return type.state === 'in' ? `${name.replace(/^p/, 'P')} ${ticks(displayClock)}`.trim() : '';
}

function teams(data) {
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

/* Chance de dépasser un seuil. Réglages choisis en rejouant les 453 premiers matchs de 2026-27 :
   - moyenne pondérée, un match compte moitié moins tous les 10 matchs ;
   - corrigée de la moitié de l'écart entre la défense adverse et la ligue ;
   - corrigée des absents : ce qui manque ce soir dans l'équipe, moins ce qui manquait d'habitude, fois « lift » ;
   - loi binomiale négative, puis rapprochée un peu de 50 % (les tout premiers choix étaient annoncés trop haut).
   Essayés et écartés parce qu'ils dégradaient les prévisions : défense par poste, écart avec / sans un coéquipier.
   Mesurés sur 422 matchs, rien à corriger : match la veille, domicile, total attendu par les bookmakers (écarts de 0 à 1 %).
   typ = variance habituelle pour une moyenne donnée ; by = ce qu'on compte chez les absents.
   Quand la ligne des bookmakers est connue, elle compte pour 85 % de la moyenne : comparée à la nôtre sur 29 000 lignes
   de 342 matchs, elle se trompe moins (ils savent qui jouera moins, qui revient). Elle est un peu haute (2,5 %), d'où BOOK.fix,
   et la chance n'a plus besoin d'être rapprochée de 50 %. Réglé sur la première moitié des matchs, vérifié sur la seconde. */
const BOOK = { part: 0.85, fix: 0.975 };
const MARKET = { 'Total Points': 'pts', 'Total Rebounds': 'reb', 'Total Assists': 'ast', 'Total 3-Point Field Goals': 'tpm', 'Total Steals': 'stl', 'Total Blocks': 'blk',
  'Total Points, Rebounds, and Assists': 'pra', 'Total Points and Assists': 'pa', 'Total Points and Rebounds': 'pr', 'Total Assists and Rebounds': 'ra' };
const LINES = {
  pts: { step: 5, from: 10, lift: 0.4, by: 'pts', typ: (m) => 1.9 * m + 8 }, reb: { step: 1, from: 4, lift: 0.5, by: 'reb', typ: (m) => 1.4 * m + 0.3 },
  ast: { step: 1, from: 3, lift: 0.8, by: 'ast', typ: (m) => 1.35 * m + 0.2 }, tpm: { step: 1, from: 1, lift: 0.2, by: 'pts', typ: (m) => 1.05 * m + 0.15 },
  pra: { step: 5, from: 15, lift: 0.4, by: 'pts', of: ['pts', 'reb', 'ast'], typ: (m) => 2 * m + 10 },
  pr: { lift: 0.4, by: 'pts', of: ['pts', 'reb'], typ: (m) => 1.95 * m + 9 }, pa: { lift: 0.45, by: 'pts', of: ['pts', 'ast'], typ: (m) => 1.95 * m + 9 },
  ra: { lift: 0.6, by: 'reb', of: ['reb', 'ast'], typ: (m) => 1.5 * m + 0.6 }, stl: { lift: 0, by: 'pts', typ: (m) => 1.05 * m + 0.02 },
  dd: { from: 2, tens: true }, td: { from: 3, tens: true },
  blk: { lift: 0, by: 'pts', typ: (m) => 1.1 * m + 0.02 }, sb: { lift: 0, by: 'pts', of: ['stl', 'blk'], typ: (m) => 1.1 * m + 0.03 },
};

const regular = (p) => p.games.length >= 8 && total(p.games.slice(-10).map((x) => x.min)) / Math.min(10, p.games.length) >= 20;
const mates = (m, p) => m.players.filter((q) => q.side === p.side && q.id !== p.id && q.games.length >= 5);
const age = (i, n) => 0.5 ** ((n - 1 - i) / 10);

// Production des coéquipiers absents : ce soir, et en moyenne dans les matchs du joueur.
function missing(m, p, by) {
  const team = mates(m, p), n = p.games.length;
  let past = 0, weight = 0;
  p.games.forEach((x, i) => { const w = age(i, n); weight += w; past += w * total(team.filter((q) => !q.ids.has(x.id)).map((q) => q.avg[by])); });
  const out = (test) => total(team.filter(test).map((q) => q.avg[by]));
  return { now: out(absent), told: out(announced), past: past / weight };
}
/* Double et triple-double : les chances de 10 points, 10 rebonds et 10 passes, mises ensemble comme si elles étaient indépendantes.
   Rejoué sur 3 743 matchs de joueurs : 16 % annoncé, 18 % réel ; 47 pour 50 ; 78 pour 80. Mieux que la fréquence du joueur, et rien à régler. */
const TENS = ['pts', 'reb', 'ast'];
const together = ([a, b, c], n) => (n >= 3 ? a * b * c : a * b + a * c + b * c - 2 * a * b * c);
function forecast(g, m, p, k) {
  if (LINES[k].tens) return { parts: TENS.map((s) => chance(forecast(g, m, p, s), 10)) };
  const { lift, by, typ, of = [k] } = LINES[k];
  const x = p.games.map(STATS[k].get), n = x.length;
  let sum = 0, weight = 0;
  x.forEach((v, i) => { sum += age(i, n) * v; weight += age(i, n); });
  const flat = total(x) / n, own = total(x.map((v) => (v - flat) ** 2)) / Math.max(1, n - 1);
  const foe = m.league[p.side ? g.away.id : g.home.id].opp;
  const defense = total(of.map((s) => foe[s])) / total(of.map((s) => leagueMean(m.league, 'opp', s)));
  const gap = lift ? missing(m, p, by) : { now: 0, told: 0, past: 0 };
  const boost = (out) => Math.min(1.35, Math.max(0.8, 1 + (lift * (out - gap.past)) / 100)), alone = (sum / weight) * (1 + (defense - 1) / 2);
  const f = { why: { form: sum / weight / flat, foe: 1 + (defense - 1) / 2, team: boost(gap.now) }, mean: alone * boost(gap.now), spread: ((n * own + 8 * typ(flat)) / (n + 8)) * (1 + 1 / n) }, line = m.lines?.get(`${p.id}|${k}`);
  return line && f.mean > 0 ? withBook(f, line, boost(gap.now) / boost(gap.told)) : f;
}
// La moyenne que suppose la ligne, puis le mélange. moved : effet d'un absent coché à la main, que la ligne ignore.
function withBook({ mean, spread, why }, { at, p }, moved) {
  const as = (x) => ({ mean: x, spread: (spread * x) / mean, book: true });
  let [low, high] = [0.02, 4 * mean + 3];
  for (let i = 0; i < 18; i += 1) { const mid = (low + high) / 2; if (chance(as(mid), Math.ceil(at)) < p) low = mid; else high = mid; }
  const said = (low + high) / 2;
  const mix = BOOK.part * BOOK.fix * said * moved + (1 - BOOK.part) * mean;
  return said > mean / 3 && said < mean * 3 ? { ...as(mix), why: { ...why, book: mix / mean } } : { mean, spread, why };
}
function chance({ mean, spread, book, parts }, n) {
  if (parts) return together(parts, n);
  if (n <= 0) return 1;
  if (mean <= 0) return 0.001;
  const r = (mean * mean) / (Math.max(spread, mean * 1.02) - mean), q = r / (r + mean);
  let p = q ** r, below = 0;
  for (let i = 0; i < n; i += 1) { below += p; p *= ((i + r) / (i + 1)) * (1 - q); }
  const raw = Math.min(0.999, Math.max(0.001, 1 - below));
  return book ? raw : 1 / (1 + ((1 - raw) / raw) ** 0.92);
}

// Points attendus : la ligne des bookmakers quand elle existe (mon calcul ne fait pas mieux), sinon l'attaque et la défense des deux équipes.
function expected(g, league, [a, b] = [[], []]) {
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

/* Écart final : une courbe en cloche d'écart type 13, centrée pour redonner la cote du vainqueur. Vérifié sur les 458 matchs
   de la saison, 4 580 handicaps : 25 % annoncé, 25 % réel ; 65 pour 61 ; 85 pour 83. Jamais d'égalité, d'où le cas n = 1. */
const GAP = 13, OVERTIME = 300 / 2880;
const atLeast = (center, sd, n) => above(center, sd, n === 1 || n === 0 ? 0.5 : n);
const middle = (e, g) => (g.win ? solve(`avance|${g.win}`, -45, 45, (x) => atLeast(x, GAP, 1) < g.win) : g.line ? -g.spread : e.home - e.away);
/* Écart à la mi-temps (1) ou à la fin du premier quart-temps (2) : une part de l'écart attendu, et son écart type. L'égalité existe, 4 et 5 fois sur 100.
   Vérifié sur 458 matchs, 8 244 paris par morceau : 75 % annoncé, 75 % puis 74 % réel ; 84 pour 84 ; 85 pour 87. */
const LEADS = { 1: { share: 0.56, sd: 11.1 }, 2: { share: 0.26, sd: 8.8 } };
const margin = (e, g, n, reg) => (reg ? above(LEADS[reg].share * middle(e, g), LEADS[reg].sd, n) : atLeast(middle(e, g), GAP, n));
// Les handicaps proposés : celui des bookmakers, et d'autres autour. 0 et 1 reviennent à la victoire.
function edges(e, g, who, reg) {
  if (reg) { const mid = Math.round((who === 'home' ? 1 : -1) * LEADS[reg].share * middle(e, g)); return [-9, -7, -5, -3, -2, -1, 0, 1, 2, 3, 5, 7, 9].map((d) => mid + d).filter((n) => n !== 1); }
  const way = who === 'home' ? 1 : -1, book = g.line ? Math.floor(-way * g.spread) + 1 : Math.round(way * middle(e, g));
  return [-12, -9, -6, -4, -2, 0, 2, 4, 6, 9, 12].map((d) => book + d).filter((n) => n !== 0 && n !== 1);
}

// Un morceau du match : sa part des points attendus, l'écart type du total puis d'une équipe, et son lien avec le total final. Mesuré sur 458 matchs.
const PARTS = { 1: { end: 1440, n: 2, share: 0.499, both: 11.5, one: 8.2, tie: 0.66 }, 2: { end: 720, n: 1, share: 0.249, both: 8.1, one: 6, tie: 0.45 } };
const partSd = (who, reg) => PARTS[reg][who === 'both' ? 'both' : 'one'];
// Le score de ce morceau, et s'il est fini.
function spanOf(r, reg) {
  const { end, n } = PARTS[reg], still = r.state === 'in' && r.at < end, sum = (side) => (still ? r[side] : r.lines[side].slice(0, n).reduce((a, v) => a + (Number(v) || 0), 0));
  return { home: sum('home'), away: sum('away'), done: !still && r.lines.home.length >= n };
}
// Un quart-temps démarre doucement et s'accélère (fautes, lancers francs) : points en plus selon les minutes qui lui restent. Mesuré sur 229 matchs.
const pace = (m) => (m > 10 ? 1.4 * (12 - m) / 2 : m > 1 ? 0.6 + 0.8 * Math.min(1, (m - 1) / 7) : 0.6 * m);
function gapNow(leg, r) { // vainqueur ou handicap sur un morceau du match
  const s = spanOf(r, leg.reg), now = leg.who === 'home' ? s.home - s.away : s.away - s.home, { sd } = LEADS[leg.reg];
  if (s.done) return Number(now >= leg.n);
  const left = Math.max(0, 1 - r.at / PARTS[leg.reg].end), center = solve(`g${leg.reg}|${leg.n}|${leg.p}`, leg.n - 60, leg.n + 60, (x) => above(x, sd, leg.n) < leg.p);
  return above(now + left * center, sd * Math.sqrt(left) + 0.3, leg.n);
}
function partNow(leg, r) {
  const over = leg.dir === 'over', need = over ? leg.n : leg.n + 1, before = over ? leg.p : 1 - leg.p, s = spanOf(r, leg.reg), seen = leg.who === 'both' ? s.home + s.away : s[leg.who];
  if (seen >= need || s.done) return Number(over === seen >= need);
  const sd = partSd(leg.who, leg.reg), f = r.at / PARTS[leg.reg].end, left = Math.max(0, 1 - f);
  const center = solve(`${leg.reg}|${leg.who}|${need}|${before}`, need - 60, need + 60, (x) => above(x, sd, need) < before);
  const more = pace(((PARTS[leg.reg].end - r.at) / 60) % 12) / (leg.who === 'both' ? 1 : 2);
  const c = above(seen + more + left * ((1 - 0.2 * f) * center + 0.2 * seen), 0.94 * sd * Math.sqrt(left) + 0.4, need);
  return over ? c : 1 - c;
}

const points = {
  word: 'points', expected,
  spans: [[0, 'Tout le match'], [1, '1re mi-temps'], [2, '1er quart']],
  parts: PARTS,
  mean: (e, who, reg) => (reg ? PARTS[reg].share : 1) * e[who === 'both' ? 'total' : who],
  show: (v) => String(Math.round(v)),
  sum: (e) => e.total.toLocaleString('fr-FR', { maximumFractionDigits: e.book ? 1 : 0 }),
  over: (e, who, n, reg) => above(points.mean(e, who, reg), reg ? partSd(who, reg) : who === 'both' ? 18 : 11.5, n),
  marks(e, who, dir, reg) {
    if (reg) return [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((d) => Math.round(points.mean(e, who, reg)) + d * (reg === 1 && who === 'both' ? 3 : 2));
    const mid = Math.round({ both: e.total, away: e.away, home: e.home }[who] / 5) * 5;
    const list = new Set([-20, -15, -10, -5, 0, 5, 10, 15, 20].map((d) => mid + d));
    if (e.book && who === 'both') list.add(dir === 'over' ? Math.ceil(e.total) : Math.floor(e.total));
    return [...list];
  },
  note: (e, reg) => (reg ? `${reg === 1 ? 'La première mi-temps compte pour la moitié' : 'Le premier quart-temps compte pour un quart'} des points attendus (mesuré sur 458 matchs).` : e.book ? 'Basé sur la ligne des bookmakers : pile dessus, c\'est du 50/50.' : 'Estimé avec les scores des deux équipes, pas encore de ligne des bookmakers.'),
};

// Les absents et ce que leur absence change.
function lineup(g, m) {
  // Matchs du joueur avec cette équipe, joués avec ou sans l'absent.
  const helped = (q) => mates(m, q).filter((p) => !absent(p)).map((p) => {
    const here = p.games.filter((x) => m.players.some((r) => r.side === p.side && r.id !== p.id && r.id !== q.id && r.ids.has(x.id)));
    const [wi, wo] = [here.filter((x) => q.ids.has(x.id)), here.filter((x) => !q.ids.has(x.id))].map((l) => ({ n: l.length, v: total(l.map((x) => x.pts)) / (l.length || 1) }));
    return { p, wi, wo };
  }).filter(({ wi, wo }) => wo.n >= 5 && wi.n >= 5 && wo.v - wi.v >= 2).sort((a, b) => (b.wo.v - b.wi.v) - (a.wo.v - a.wi.v)).slice(0, 2);
  const up = (p) => { const list = helped(p); return list.length > 0 && h('p', { class: 'who-up' }, `Sans ${tail(p.name)} : `, list.map(({ p: u, wi, wo }, i) => [i > 0 && ', ', h('b', null, tail(u.name)), ` ${dec(wo.v)} pts au lieu de ${dec(wi.v)} (${wo.n} matchs)`])); };
  const effect = [g.away, g.home].map((t, side) => {
    const squad = m.players.filter((p) => p.side === side && regular(p) && !absent(p));
    if (!squad.length || !m.players.some((p) => p.side === side && absent(p))) return null;
    const gaps = squad.map((p) => missing(m, p, 'pts')), now = total(gaps.map((x) => x.now)) / gaps.length, past = total(gaps.map((x) => x.past)) / gaps.length;
    const more = Math.round((now - past) * LINES.pts.lift);
    return h('p', { class: 'x-hard' }, h('b', null, `${t.name} : `), more >= 1 || more <= -1 ? `${Math.round(now)} pts manquent ce soir, ${Math.round(past)} d'habitude. Environ ${more > 0 ? '+' : '−'}${Math.abs(more)} % de points pour les autres.` : 'ces absences sont déjà dans les moyennes des autres.');
  });
  return [E.whoCard(m, m.players, { rank: (p) => p.avg.pts, sub: (p) => `${dec(p.avg.pts)} pts`, up, effect,
    note: `Coche ou décoche un joueur : les paris se recalculent.${m.players.some((p) => absent(p) && helped(p).length) ? ' Les écarts « sans » sont un constat : testés seuls, ils ne prédisent pas mieux. Le calcul utilise les points qui manquent à toute l\'équipe.' : ''}` })];
}

// La feuille de match.
function read(data, r, sides, status) {
  const players = {};
  for (const t of data.boxscore?.players || []) {
    const { keys, athletes = [] } = t.statistics?.[0] || {};
    for (const a of athletes) {
      if (!a.stats?.length) continue;
      const v = Object.fromEntries(keys.map((k, i) => [k, a.stats[i]])), num = (k) => Number.parseInt(v[k], 10) || 0;
      const [fgm, fga, tpm, tpa, ftm, fta] = ['fieldGoalsMade-fieldGoalsAttempted', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'freeThrowsMade-freeThrowsAttempted'].flatMap((k) => (v[k] || '0-0').split('-').map(Number));
      const line = { min: num('minutes'), pts: num('points'), reb: num('rebounds'), ast: num('assists'), stl: num('steals'), blk: num('blocks'), to: num('turnovers'), pf: num('fouls'), fgm, fga, tpm, tpa, ftm, fta };
      if (a.starter || Object.values(line).some(Boolean)) players[a.athlete.id] = { ...line, name: a.athlete.displayName, short: a.athlete.shortName, side: sides[t.team.id], out: a.ejected || line.pf >= 6 };
    }
  }
  const both = Object.fromEntries((data.boxscore?.teams || []).map((t) => {
    const v = Object.fromEntries((t.statistics || []).map((x) => [x.name, Number(x.displayValue)])), n = (k) => v[k] || 0;
    return [t.homeAway, { reb: n('totalRebounds'), fgp: n('fieldGoalPct'), tpp: n('threePointFieldGoalPct'), ast: n('assists'), to: n('totalTurnovers') || n('turnovers'), paint: n('pointsInPaint') }];
  }));
  // Chance de gagner selon ESPN à l'action la plus avancée : en direct, une action corrigée après coup se retrouve en fin de liste.
  const at = played(status), when = new Map((data.plays || []).map((p) => [p.id, played({ period: p.period?.number, displayClock: p.clock?.displayValue })]));
  let win = null, top = at - 45; // plus ancienne que 45 secondes, elle ne vaut plus rien
  for (const w of data.winprobability || []) { const t = when.get(w.playId); if (t >= top) { top = t; win = w.homeWinPercentage; } }
  return { at, players, teams: { ...r.teams, ...both }, win };
}

/* La chance d'un pari pendant le match, vérifiée sur le déroulé de 260 matchs passés (362 000 situations) :
   quand elle annonce 55 %, ça passe 55 % du temps, du premier quart-temps à la fin.
   Moyenne attendue d'avant-match x temps restant, à peine corrigée par ce que le joueur a déjà fait (0,1 : un bon départ
   ne prédit presque rien), et réduite quand le match est plié, parce que les titulaires sortent. */
// Points en plus dans les dernières minutes : fautes volontaires et lancers francs quand c'est serré, rien à jouer quand c'est plié.
// Mesuré sur 458 matchs, selon les minutes restantes et l'écart au score.
const part = (x) => Math.min(1, Math.max(0, x));
const rush = (minutes, gap) => (minutes <= 0 ? 0 : 2.4 * part((6 - minutes) / 4) * part((10 + 3 * minutes - gap) / 4) - 1.2 * part((10 - minutes) / 4) * part((gap - 16) / 6));
// Chance d'aller en prolongation selon l'écart (0 à 6 points), à une minute de la fin puis à 20 secondes. Relevé sur 458 matchs : mené de deux
// points, on égalise souvent ; mené d'un point, on gagne ou on perd.
const TIE = [[0.2, 0.17, 0.19, 0.12, 0.05, 0.05, 0.03], [0.6, 0.09, 0.28, 0.1, 0.03, 0, 0]];
const tied = (seconds, gap) => { const near = part((60 - seconds) / 40), at = (i) => TIE[i][gap] || 0; return part((300 - seconds) / 120) * ((1 - near) * at(0) + near * at(1)); };
function chanceNow(leg, r) {
  if (leg.p == null || r?.state !== 'in') return null;
  if (leg.reg) return leg.t === 'w' ? gapNow(leg, r) : partNow(leg, r);
  const over = leg.dir === 'over', need = over ? leg.n : leg.n + 1, before = over ? leg.p : 1 - leg.p; // tout se calcule en « ou plus »
  const f = Math.min(1, r.at / 2880), left = r.at < 2880 ? 1 - f : ((300 - ((r.at - 2880) % 300)) % 300) / 2880 || (r.home === r.away ? OVERTIME : 0);
  // Une fin de match serrée peut partir en prolongation : 5 minutes de points en plus.
  const lead = (1 - 0.35 * left) * (r.home - r.away), wide = GAP * left ** 0.4 + 0.3;
  const extra = r.at < 2880 ? tied(2880 - r.at, Math.abs(r.home - r.away)) : 0;
  let c;
  if (leg.t === 'w') {
    const start = solve(`w|${need}|${before}`, need - 60, need + 60, (x) => atLeast(x, GAP, need) < before), now = leg.who === 'home' ? r.home - r.away : r.away - r.home;
    const at = (n) => { // chance de finir avec au moins n d'avance, prolongation comprise
      const more = atLeast(OVERTIME * start, 5.5, n), base = atLeast((1 - 0.35 * left) * now + left * start, wide, n); // une avance prise tôt fond souvent (réglé sur 110 matchs rejoués)
      return base + (n > 1 ? extra * more : n < 0 ? -extra * (1 - more) : 0);
    };
    // Vainqueur : moyenne avec le calcul d'ESPN, aussi juste. Gagner de deux points, c'est aussi gagner : les handicaps restent du bon côté.
    const mine = Math.min(at(-1), Math.max(at(2), at(1))), wins = r.win == null ? mine : (mine + (leg.who === 'home' ? r.win : 1 - r.win)) / 2;
    c = need === 1 ? wins : need > 1 ? Math.min(at(need), wins) : Math.max(at(need), wins);
  } else if (leg.t === 'g') {
    const [sd, live, more] = leg.who === 'both' ? [18, 16, 1.5] : [11.5, 10.2, 1];
    const center = solve(`${leg.who}|${need}|${before}`, need - 90, need + 90, (x) => above(x, sd, need) < before);
    const seen = leg.who === 'both' ? r.home + r.away : r[leg.who], now = seen + rush(48 * (1 - f), Math.abs(r.home - r.away)) / (leg.who === 'both' ? 1 : 2);
    c = seen >= need ? 1 : above(now + left * ((1 - 0.2 * f) * center + 0.2 * seen), live * Math.sqrt(left) + more, need);
    if (c < 1) c += extra * (above(now + left * center + OVERTIME * center, live * Math.sqrt(left + OVERTIME) + more, need) - c);
  } else {
    if (!LINES[leg.k]) return null;
    const line = r.players[leg.id];
    const reach = (k, goal, start, time) => {
      const { typ } = LINES[k], v = line ? STATS[k].get(line) : 0;
      if (v >= goal) return 1;
      if (line?.out || !time) return 0;
      const m = solve(`${k}|${goal}|${start}`, 0.05, goal * 4 + 4, (x) => chance({ mean: x, spread: typ(x) }, goal) < start);
      const gap = Math.abs(r.home - r.away), rest = f > 0.5 ? 0.8 * Math.min(1, Math.max(0, gap - 10) / 15) * Math.min(1, (f - 0.5) / 0.375) : 0;
      const mean = time * ((1 - 0.1 * f) * m + 0.1 * v) * (1 - rest);
      return chance({ mean, spread: (mean * typ(m)) / m }, goal - v);
    };
    const { tens } = LINES[leg.k];
    if (tens && !leg.parts) return null;
    const end = (time) => (tens ? together(TENS.map((k, i) => reach(k, 10, leg.parts[i], time)), need) : reach(leg.k, need, before, time));
    c = end(left);
    if (c < 1 && extra > 0.01) c += extra * (end(left + OVERTIME) - c); // les stats de la prolongation comptent aussi
  }
  return over ? c : 1 - c;
}

const signed = (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const box = {
  title: 'Joueur', sort: (a, b) => b.pts - a.pts || b.min - a.min, cols: [['Pts', 'pts'], ['Reb', 'reb'], ['Pas', 'ast'], ['3 pts', 'tpm']],
  sub: (p) => `${p.min} min${p.out ? ', sorti' : ''}`, say: (p) => `${p.pts} points, ${p.reb} rebonds, ${p.ast} passes, ${p.min} minutes`, bet: (p) => ['pts', Math.max(5, Math.floor(p.pts / 5) * 5)],
};

return {
  stats: STATS, lines: LINES, market: MARKET, moves: { pts: 8, reb: 4, ast: 3 }, rare: { dd: 'En rejouant 43 jours de cette saison, les 5 premiers du jour étaient annoncés à 57 % : ils ont réussi leur double-double 60 % du temps.' }, picks: ['pts', 'reb', 'ast', 'tpm', 'pra'], averages: ['pts', 'reb', 'ast'], positions: POSITIONS, time: 'min',
  row, clock, teams, read, regular, forecast, chance, lineup, total: points,
  better: (a, b) => a.seed - b.seed || b.w / b.n - a.w / a.n,
  places: (rows) => [['Playoffs', rows.slice(0, 6)], ['Play-in', rows.slice(6, 10)], ['Hors playoffs', rows.slice(10)]],
  cols: [['V-D', (r) => `${r.w}-${r.l}`], ['10 der.', (r) => r.ten], ['Série', (r) => r.run]],
  record: (r) => `${r.w}-${r.l}`,
  unit: 'Points',
  tableNote: 'Les six premiers vont en playoffs, les quatre suivants jouent les barrages (play-in). V-D : victoires et défaites.',
  mean: (all) => ({ pts: all.avgPoints || 0, reb: all.avgRebounds || 0, ast: all.avgAssists || 0, min: all.avgMinutes || 0 }),
  order: (a, b) => (b.mean?.pts ?? -1) - (a.mean?.pts ?? -1),
  core: (list) => list.filter((p) => p.mean?.min >= 16),
  summary: ({ mean }) => `${dec(mean.pts)} pts · ${dec(mean.reb)} reb · ${dec(mean.ast)} pas`,
  openWith: (p) => ['pts', Math.max(5, Math.floor((p.mean?.pts || 10) / 5) * 5)],

  tops: { pts: ['offensive', 'avgPoints'], reb: ['general', 'avgRebounds'], ast: ['offensive', 'avgAssists'], tpm: ['offensive', 'avgThreePointFieldGoalsMade'], stl: ['defensive', 'avgSteals'], blk: ['defensive', 'avgBlocks'] },
  topValue: (p) => dec(p.value),
  topBet: (k, p) => ({ stat: k, n: Math.max(1, Math.floor(p.value)), dir: 'over' }),

  profiles: [{ k: 'pts', who: 'Scoreurs', word: 'points' }, { k: 'tpm', who: 'Tireurs à 3 points', word: 'paniers à 3 points' }, { k: 'reb', who: 'Rebondeurs', word: 'rebonds' }, { k: 'ast', who: 'Passeurs', word: 'passes' }, { k: 'stl', who: 'Voleurs de ballon', word: 'interceptions' }, { k: 'blk', who: 'Contreurs', word: 'contres' }],
  duel: [['Points marqués', 'own', 'pts', 1], ['Points encaissés', 'opp', 'pts', -1], ['Rythme', 'own', 'pace', 0], ['Rebonds', 'own', 'reb', 1], ['Passes', 'own', 'ast', 1], ['3 points réussis', 'own', 'tpm', 1]],
  method: 'Même à 80 %, un pari rate 1 fois sur 5. Les chances viennent des matchs du joueur cette saison (les récents comptent plus), de la défense en face, des absents et, dès qu\'elles sortent, des lignes des bookmakers. Testé sur les matchs déjà joués : quand le site annonce 75 %, ça passe environ 75 % du temps.',
  serieNote: 'En rejouant 49 jours de cette saison, ces paris passaient à 77 % pour 76 % annoncés.',
  claim: 'En rejouant 49 jours de cette saison, les 10 premiers paris de la liste passaient à 91 % en Prudent, 80 % en Moyen et 65 % en Osé.',
  moveNote: 'D\'après les lignes des bookmakers et les absents. En rejouant 47 jours, les joueurs attendus au moins 25 % au-dessus de leur moyenne de points (10,7) en ont mis 15,0, pour 14,4 prévus.',
  oddsNote: 'Sur 342 matchs vérifiés, jouer les 7 000 cotes qui semblaient trop généreuses aurait quand même fait perdre 4 % des mises.',

  more: (comp, odds) => ({ win: E.fair(odds?.moneyline?.home?.close?.odds, odds?.moneyline?.away?.close?.odds) }),
  margin, edges, edge: 4,
  // Lien de chaque stat avec l'écart de son équipe et avec le total du match (458 matchs). Deux coéquipiers ne sont pas liés : ce que l'un prend, l'autre ne l'a pas.
  pull: { pts: [0.13, 0.16], reb: [0.09, -0.09], ast: [0.13, 0.12], tpm: [0.12, 0.1], stl: [0.03, 0], blk: [0.04, 0], pa: [0.16, 0.18], pr: [0.15, 0.1], pra: [0.17, 0.12], ra: [0.14, 0] },
  split: [0.62, 0.78],
  partNote: 'Testé sur 229 matchs rejoués : 75 % annoncé, 73 % en vrai.',
  liveNote: 'Testé sur 248 fins de match rejouées : 75 % annoncé, 74 % en vrai.',
  mixNote: 'Sur 293 matchs rejoués, les combinés annoncés à 35 % sont passés 36 fois sur 100.',
  leadNote: { 1: 'Mener à la mi-temps', 2: 'Mener à la fin du premier quart-temps' }, leadTie: { 1: 0.66, 2: 0.4 },
  issueNote: 'D\'après la cote des bookmakers. Sur les 458 matchs de la saison, les favoris annoncés à 70 % ont gagné 68 % du temps.',
  win: (g, r, state) => (state === 'pre' ? g.win && { home: g.win, text: 'Chance de gagner, selon les cotes' } : state === 'in' && r && g.win ? { home: chanceNow({ t: 'w', who: 'home', n: 1, dir: 'over', p: g.win }, r), text: 'Chance de gagner, estimée' } : r?.win != null && state === 'in' ? { home: r.win, text: 'Chance de gagner, selon ESPN' } : null),
  preview(g) {
    const top = g.spread < 0 ? g.home : g.away;
    return g.line && `${g.spread ? `${top.name} favori${several(top) ? 's' : ''} de ${signed(Math.abs(g.spread))} · ` : ''}${signed(g.line)} points attendus`;
  },
  periods: { count: 4, title: 'Score par quart-temps', extra: (i) => `P${i ? i + 1 : ''}` },
  contest: { pts: 1, reb: 1, ast: 1, tpm: 1, pra: 1 },
  duels: [['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes']],
  versus: [['fgp', 'Tirs réussis', '%'], ['tpp', '3 points réussis', '%'], ['reb', 'Rebonds', ''], ['ast', 'Passes', ''], ['to', 'Balles perdues', '', true], ['paint', 'Points dans la raquette', '']],
  box: [box],

  sport: {
    main: ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk', 'pra', 'dd'],
    firstBet: { stat: 'pts', n: 10, dir: 'over' },
    aliases: ALIASES,
    special: [[/(?:^|\s)(?:triple[ -]?double|td)(?=\s|$)/, 'td'], [/(?:^|\s)(?:double[ -]?double|dd)(?=\s|$)/, 'dd']],
    mend: (b) => (b.stat === 'pts' && b.n === 3 && b.dir === 'over' ? { stat: 'tpm', n: 2, dir: 'over', auto: true } : null), // « curry 3pts » : les tirs à trois points
    nicknames: NICKNAMES,
    title: 'Basket',
    placeholder: 'Joueur, équipe ou pari',
    examples: ['LeBron 20 pts', 'Jokic rebonds', 'Wembanyama 3 contres', 'Curry 3pts'],
    footer: ['Données ESPN, match par match depuis 1993-94. Présaison et All-Star Game exclus. Dates américaines.'],
    starsTitle: 'Meilleurs marqueurs',
    goal: ['point', 'points'], // ce qu'on compte au tableau d'affichage
    bench: 1440, // toujours sur le banc après la mi-temps : il ne jouera sans doute pas
    chanceNow, spanOf, leads: [[0, 'Tout le match'], [1, '1re mi-temps'], [2, '1er quart']], spanSay: { 1: 'en 1re mi-temps', 2: 'au 1er quart-temps' },
    headline: [['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes'], ['min', 'Minutes']].map(([k, t]) => [t, (list) => average(list, STATS[k].get)]),
    columns: E.columns([
      ['Min', (g) => g.min], ['Pts', (g) => g.pts], ['Reb', (g) => g.reb], ['Pas', (g) => g.ast], ['3 pts', (g) => `${g.tpm}/${g.tpa}`],
      ['Int', (g) => g.stl], ['Ctr', (g) => g.blk], ['BP', (g) => g.to], ['Tirs', (g) => `${g.fgm}/${g.fga}`], ['LF', (g) => `${g.ftm}/${g.fta}`],
    ]),
    career: [['pts', 'Pts'], ['reb', 'Reb'], ['ast', 'Pas'], ['tpm', '3 pts'], ['stl', 'Int'], ['blk', 'Ctr'], ['min', 'Min']].map(([k, t]) => [t, (list) => average(list, STATS[k].get)]),
  },
};
});
