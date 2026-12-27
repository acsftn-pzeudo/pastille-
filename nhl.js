'use strict';
/* La NHL : ses stats, son calcul des chances, ses textes. Le reste (calendrier, écrans) est dans ligue.js.
   Joueurs de champ et gardiens n'ont pas les mêmes stats : voir SPORTS.nhl.kinds, tout en bas. */
league({ key: 'nhl', label: 'NHL', path: 'hockey/nhl', uid: 90, size: 32, opens: [8, 25], saved: 'jour-nhl', playoffs: 'Playoffs' }, (E) => {
const { total, several, the, big, once, leagueMean, solve, absent, flips } = E;

const yesNo = (yes, no) => ({ fixed: 1, show: (v) => (v ? yes : no) });
const SKATER = {
  pts: { chip: 'Points', one: 'point', many: 'points', def: 1, get: (g) => g.pts },
  g: { chip: 'Buts', one: 'but', many: 'buts', def: 1, get: (g) => g.g },
  a: { chip: 'Passes', one: 'passe', many: 'passes', def: 1, get: (g) => g.a },
  sog: { chip: 'Tirs cadrés', one: 'tir cadré', many: 'tirs cadrés', def: 2, get: (g) => g.sog },
  ppp: { chip: 'Supériorité', one: 'point en supériorité', many: 'points en supériorité', def: 1, title: 'Points en supériorité', get: (g) => g.ppp },
  toi: { chip: 'Temps de glace', one: 'minute de glace', many: 'minutes de glace', def: 18, get: (g) => (g.sv == null ? g.toi : null) },
  pim: { chip: 'Pénalités', one: 'minute de pénalité', many: 'minutes de pénalité', def: 2, title: 'Minutes de pénalité', get: (g) => g.pim },
};
const GOALIE = {
  sv: { chip: 'Arrêts', one: 'arrêt', many: 'arrêts', def: 25, get: (g) => g.sv },
  sa: { chip: 'Tirs subis', one: 'tir subi', many: 'tirs subis', def: 28, get: (g) => g.sa },
  ga: { chip: 'Buts encaissés', one: 'but encaissé', many: 'buts encaissés', def: 3, get: (g) => g.ga },
  won: { chip: 'Victoire', one: 'victoire', many: 'victoires', words: ['victoire', 'défaite'], title: 'Victoires', ...yesNo('Victoire', 'Défaite'), get: (g) => g.won },
  so: { chip: 'Blanchissage', one: 'blanchissage', many: 'blanchissages', title: 'Blanchissages', ...yesNo('Blanchissage', 'Au moins un but encaissé'), get: (g) => g.so },
};
const STATS = { ...SKATER, ...GOALIE };

// L'ordre compte : les expressions longues passent avant « tirs », « buts » et « points ».
const ALIASES = [
  ['ppp', '(?:points?|pts?) en (?:superiorite|avantage)(?: numerique)?|ppp'], ['pim', 'min(?:ute)?s? de penalites?|penalites?|pim'],
  ['toi', '(?:min(?:ute)?s? de |temps de )glace|minutes?|mins?'], ['sa', 'tirs? (?:subis?|recus?)'], ['ga', 'buts? (?:encaisses?|contre)'],
  ['sv', 'arrets?|saves?'], ['sog', 'tirs?(?: cadres?| au but)?|shots?|sog'], ['g', 'buts?|goals?'],
  ['a', 'passes? decisives?|passes?|pas|assists?|ast|aides?'], ['pts', 'points?|pts?'],
];
const NICKNAMES = { ovi: 'ovechkin', mcjesus: 'connor mcdavid', sid: 'sidney crosby', 'sid the kid': 'sidney crosby', vasy: 'vasilevskiy', nate: 'nathan mackinnon', kuch: 'kucherov', pasta: 'pastrnak', bob: 'bobrovsky' };
const POSITIONS = { C: 'centre', LW: 'ailier gauche', RW: 'ailier droit', W: 'ailier', F: 'attaquant', D: 'défenseur', G: 'gardien' };

/* ---------- Lecture des données ESPN ---------- */
const count = (t) => (/^-?\d/.test(t ?? '') ? Number.parseInt(t, 10) : null);
const ice = (t) => { const [m, s] = String(t ?? '').split(':').map(Number); return m || s ? m + (s || 0) / 60 : null; }; // « 21:30 » ; absent avant 1997
function row(text) {
  const n = (k) => count(text(k)), min = ice(text('timeOnIcePerGame')), time = { min, toi: min && Math.floor(min) };
  if (text('saves') != null) {
    const decided = ['wins', 'losses', 'ties', 'overtimeLosses'].some((k) => n(k) > 0);
    return { ...time, sv: n('saves'), sa: n('shotsAgainst'), ga: n('goalsAgainst'), won: decided ? Number(n('wins') > 0) : null, so: Number(n('shutouts') > 0), start: n('gameStarted') > 0 };
  }
  return { ...time, g: n('goals'), a: n('assists'), pts: n('points'), sog: n('shotsTotal'), pm: n('plusMinus'), pim: n('penaltyMinutes'), ppp: n('powerPlayGoals') + n('powerPlayAssists'), gwg: n('gameWinningGoals') };
}

const PERIODS = ['1er tiers', '2e tiers', '3e tiers'];
const periodName = (n, po) => PERIODS[n - 1] || (n < 5 ? 'Prolongation' : po ? `${n - 3}e prolongation` : 'Tirs au but');
// En direct, ESPN donne le chrono dans l'état du match ; terminé, seulement la façon dont il a fini.
function clock({ type, period, displayClock }, po) {
  if (type.state === 'post') return /OT$/.test(type.altDetail || '') ? 'Terminé, prol.' : type.altDetail === 'SO' ? 'Terminé, t.a.b.' : 'Terminé';
  if (type.state !== 'in' || !period) return '';
  const name = periodName(period, po);
  return type.name === 'STATUS_END_PERIOD' ? `Fin ${name.toLowerCase()}` : `${name}${(period < 5 || po) && displayClock && displayClock !== '0:00' ? ` ${displayClock}` : ''}`;
}

function more(comp, odds) {
  const net = (where) => {
    const p = comp.competitors.find((c) => c.homeAway === where)?.probables?.find((x) => x.name === 'probableStartingGoalie');
    return p?.athlete ? { id: String(p.athlete.id), sure: /confirmed/i.test(p.status?.type || p.status?.name || '') } : null;
  };
  const { moneyline: ml, total: t } = odds || {};
  return { nets: [net('away'), net('home')], win: E.fair(ml?.home?.close?.odds, ml?.away?.close?.odds), over: E.fair(t?.over?.close?.odds, t?.under?.close?.odds) };
}

function teams(data) {
  const names = Object.fromEntries(data.categories.map((c) => [c.name, c.names]));
  return Object.fromEntries(data.teams.map((t) => {
    const v = Object.fromEntries(t.categories.flatMap((c) => (names[c.name] || []).map((n, i) => [n, c.values[i]]))), n = v.games || 1;
    return [t.team.id, {
      own: { n, g: v.avgGoals, sog: v.shotsTotal / n, pp: v.powerPlayPct, pk: v.penaltyKillPct },
      opp: { g: v.avgGoalsAgainst, sog: v.shotsAgainst / n, sv: (v.shotsTotal - v.goals) / n, ppp: 100 - v.penaltyKillPct },
    }];
  }));
}

const table = (data) => { // ligne par ligne, avec le nom des colonnes
  const names = Object.fromEntries(data.categories.map((c) => [c.name, c.names]));
  return data.athletes.map(({ athlete, categories }) => ({ athlete, v: Object.fromEntries(categories.flatMap((c) => names[c.name].map((n, i) => [n, c.totals[i]]))) }));
};
// Les gardiens ne sont pas dans les stats d'équipe d'ESPN : on prend ceux de toute la ligue.
const goalies = () => once('gardiens', 36e5, async () => new Map(await disk.use('nhl-gardiens', 36e5, async () => table(await getJSON(`${E.V3}/statistics/byathlete?limit=110&isqualified=false${E.REG}&sort=defensive.saves:desc`)).filter((x) => x.athlete.position?.abbreviation === 'G').map(({ athlete, v }) => {
  const n = Number(v.games) || 1;
  return [athlete.id, { n, sv: v.saves / n, sa: v.shotsAgainst / n, ga: v.goalsAgainst / n, pct: (100 * v.saves) / (v.shotsAgainst || 1) }];
}))));
const inks = async () => Object.fromEntries((await E.book()).map((t) => [t.id, t.color]));
const DIVISION = { Atlantic: 'Division Atlantique', Metropolitan: 'Division Métropolitaine', Central: 'Division Centrale', Pacific: 'Division Pacifique' };

/* ---------- Chances d'un joueur ----------
   Réglages choisis en rejouant les 600 premiers matchs de 2026-27 :
   - moyenne du joueur cette saison, complétée par la saison passée (comptée comme 40 matchs), qui aide nettement ;
   - corrigée de son temps de glace sur les 5 derniers matchs ;
   - corrigée de l'équipe en face (tirs ou buts encaissés), de 2 % à domicile, de 5 % si l'équipe a joué la veille ;
   - buts : surtout tirs attendus x adresse sur deux saisons, plus stable que les buts eux-mêmes ;
   - loi de Poisson, un peu élargie pour les tirs et les arrêts.
   Essayés et écartés parce qu'ils n'apportaient rien : coéquipiers absents, gardien en face, attaque de l'équipe. */
const LINES = { sog: { step: 1, from: 2 }, pts: { step: 1, from: 1 }, g: { step: 1, from: 1 }, a: { step: 1, from: 1 }, sv: { step: 1, from: 15 }, ppp: { step: 1, from: 1 } };
const USUAL = { D: { pts: 0.356, g: 0.081, a: 0.274, sog: 1.27, ppp: 0.06, min: 19.2 }, F: { pts: 0.525, g: 0.221, a: 0.304, sog: 1.655, ppp: 0.13, min: 15.2 } };
const SAVES = 0.892; // part des tirs arrêtés dans la ligue
const wide = { sog: (m) => m * (1 + 0.05 * m), sv: (m) => 1.7 * m }; // variance ; les autres stats suivent une loi de Poisson

// La saison passée ne change plus : gardée sur l'appareil, elle n'est téléchargée qu'une fois.
let past = {};
async function before() {
  const year = E.CURRENT - 1;
  past = await once('avant', 864e5, async () => {
    const saved = store.get('nhl-avant', null);
    if (saved?.year === year) return saved.list;
    const data = await getJSON(`${E.V3}/statistics/byathlete?season=${year}&seasontype=2&limit=600&isqualified=false&sort=offensive.shotsTotal:desc`);
    const list = Object.fromEntries(table(data).map(({ athlete, v }) => {
      const n = Number(v.games) || 1, per = (x) => Math.round((1000 * x) / n) / 1000;
      return [athlete.id, { n, pts: per(v.points), g: per(v.goals), a: per(v.assists), sog: per(v.shotsTotal), ppp: per(Number(v.powerPlayGoals) + Number(v.powerPlayAssists)), min: Math.round(10 * ice(v.timeOnIcePerGame)) / 10 }];
    }));
    store.set('nhl-avant', { year, list });
    return list;
  }).catch(() => ({})); // sans elle, on complète avec la moyenne du poste
}

const regular = (p) => (p.kind === 'G' ? p.games.filter((x) => x.start).length >= 5 : p.games.length >= 8 && total(p.games.slice(-10).map((x) => x.min)) / Math.min(10, p.games.length) >= 14);
// Écart d'une équipe à la moyenne de la ligue, prudent en début de saison.
const versus = (m, id, side, k) => { const mu = leagueMean(m.league, side, k), t = m.league[id]; return (t.own.n * t[side][k] + 10 * mu) / (t.own.n + 10) / mu; };
const tiredTeam = (g, m, side) => m.players.some((q) => q.side === side && g.date - q.games.at(-1).date < 36 * 36e5);

/* La ligne des bookmakers, quand elle est connue, compte pour une part de la moyenne. Comparé sur 13 000 lignes de 363 matchs : ils se trompent
   moins que ce calcul sur les points et les passes, autant sur les tirs, et davantage sur les arrêts (là, on garde le nôtre). */
const BOOK = { pts: 0.6, a: 0.6, sog: 0.3 };
const MARKET = { 'Total Points': 'pts', 'Total Assists': 'a', 'Total Shots on Goal': 'sog', 'Total Saves': 'sv' };
function withBook(k, mean, line) {
  if (!line || !BOOK[k]) return mean;
  const said = E.solve(`ligne|${k}|${line.at}|${line.p}`, 0.02, 12, (x) => chance({ mean: x, spread: wide[k]?.(x) ?? x }, Math.ceil(line.at)) < line.p);
  return said > mean / 3 && said < mean * 3 ? BOOK[k] * said + (1 - BOOK[k]) * mean : mean;
}
function forecast(g, m, p, k) {
  const [us, foe] = p.side ? [g.home.id, g.away.id] : [g.away.id, g.home.id], near = p.side ? 1 : -1;
  if (k === 'sv') {
    const faced = total(p.games.map((x) => x.sa)), saved = total(p.games.map((x) => x.sv));
    const mean = 0.98 * ((saved + 1500 * SAVES) / (faced + 1500)) * leagueMean(m.league, 'own', 'sog') * (versus(m, us, 'opp', 'sog') * versus(m, foe, 'own', 'sog')) ** 0.8 * (1 - 0.02 * near);
    return { mean, spread: wide.sv(mean) };
  }
  const n = p.games.length, usual = USUAL[p.pos === POSITIONS.D ? 'D' : 'F'], last = past[p.id];
  const rate = (s) => {
    const start = last ? (last.n * last[s] + 20 * usual[s]) / (last.n + 20) : usual[s];
    let sum = 40 * start, weight = 40;
    p.games.forEach((x, i) => { const w = 0.5 ** ((n - 1 - i) / 60); sum += w * x[s]; weight += w; });
    return sum / weight;
  };
  let mean = rate(k);
  if (k === 'g') {
    const all = (s) => total(p.games.map((x) => x[s])) + (last ? last[s] * last.n : 0);
    mean = 1.06 * (0.3 * mean + 0.7 * rate('sog') * ((all('g') + (300 * usual.g) / usual.sog) / (all('sog') + 300))); // 1,06 : sur 6 700 matchs de joueurs, le calcul seul annonçait un peu trop bas
  }
  const lately = p.games.slice(-5), shots = k === 'sog', why = { base: mean / (total(p.games.map((x) => x[k])) / n) };
  mean *= why.ice = (total(lately.map((x) => x.min)) / lately.length / rate('min')) ** (shots ? 0.6 : 1);
  mean *= why.foe = shots ? versus(m, foe, 'opp', 'sog') : versus(m, foe, 'opp', 'g') ** 0.5;
  mean *= 1 + 0.02 * near;
  if (!shots && tiredTeam(g, m, p.side)) mean *= 0.95;
  const alone = mean;
  mean = withBook(k, mean, m.lines?.get(`${p.id}|${k}`));
  why.book = mean / alone;
  return { why, mean, spread: wide[k]?.(mean) ?? mean };
}
function chance({ mean, spread }, n) {
  if (n <= 0) return 1;
  if (!(mean > 0)) return 0.001;
  const r = spread > mean * 1.001 ? (mean * mean) / (spread - mean) : 0, q = r / (r + mean);
  let p = r ? q ** r : Math.exp(-mean), below = 0;
  for (let i = 0; i < n; i += 1) { below += p; p *= r ? ((i + r) / (i + 1)) * (1 - q) : mean / (i + 1); }
  return Math.min(0.999, Math.max(0.001, 1 - below));
}

/* ---------- Buts et vainqueur d'un match ----------
   Tous les scores possibles, buts attendus h et a, en partant du score sh - sa. À égalité, la prolongation ou les tirs
   au but ajoutent un but. Les égalités sont un peu plus fréquentes que le hasard (1,3) : les équipes assurent le point. */
function scores(h, a, sh = 0, sa = 0, even = 1.3) {
  const law = (m) => { const out = [Math.exp(-m)]; for (let i = 1; i < 15; i += 1) out.push((out[i - 1] * m) / i); return out; };
  const H = law(h), A = law(a), out = { both: [], home: [], away: [], win: 0 }, gap = {}, even60 = [];
  const put = (k, n, p) => { out[k][n] = (out[k][n] || 0) + p; };
  let sum = 0;
  H.forEach((ph, i) => A.forEach((pa, j) => {
    const x = sh + i, y = sa + j, tie = x === y, p = ph * pa * (tie ? even : 1);
    sum += p;
    put('both', x + y + (tie ? 1 : 0), p);
    if (tie) { put('home', x, p / 2); put('home', x + 1, p / 2); put('away', y, p / 2); put('away', y + 1, p / 2); } else { put('home', x, p); put('away', y, p); }
    if (tie) even60[x] = p;
    out.win += tie ? p / 2 : x > y ? p : 0;
    gap[x - y] = (gap[x - y] || 0) + p;
  }));
  const least = (k, n) => out[k].reduce((s, p, i) => (i >= n ? s + p : s), 0) / sum;
  /* Écart d'au moins n. Quand une équipe sort son gardien à la fin, l'autre marque souvent dans la cage vide : 10 % des avances
     d'un but en deviennent deux, 30 % des avances de deux en deviennent trois (réglé sur les 557 matchs de la saison). */
  const margin = (n, empty = 1) => {
    const at = (k) => gap[k] || 0, side = (k) => {
      const w = Math.sign(k), one = at(w), two = at(2 * w), a = Math.abs(k);
      return a === 1 ? one * (1 - 0.1 * empty) + at(0) / 2 : a === 2 ? two * (1 - 0.3 * empty) + 0.1 * empty * one : a === 3 ? at(k) + 0.3 * empty * two : at(k);
    };
    let s = 0;
    for (let k = Math.max(-25, n); k <= 25; k += 1) if (k) s += side(k);
    return s / sum;
  };
  const sixty = { home: 0, draw: 0, away: 0 }; // le score à la 60e minute, avant toute prolongation
  for (const [k, p] of Object.entries(gap)) sixty[k > 0 ? 'home' : k < 0 ? 'away' : 'draw'] += p / sum;
  // Le même total sans le but de la prolongation.
  const flat = (k, n) => least(k, n) - (k === 'both' ? (n % 2 ? even60[(n - 1) / 2] || 0 : 0) : (even60[n - 1] || 0) / 2) / sum;
  return { win: out.win / sum, sixty, margin, least, flat, mean: (k) => out[k].reduce((s, p, i) => s + i * p, 0) / sum };
}
// Buts attendus : on cherche ceux qui redonnent la ligne et les cotes des bookmakers. Sans cotes, le total moyen de la
// ligue (la force des équipes ne prédit pas mieux le total, testé) partagé selon l'attaque et la défense de chacun.
const guesses = new Map();
function expected(g, league = null) {
  const name = [g.id, g.line, g.over, g.win, Boolean(league)].join('|');
  if (guesses.has(name)) return guesses.get(name);
  const mu = league ? leagueMean(league, 'own', 'g') : 3.1, force = (id, side) => (league ? ((league[id].own.n * league[id][side].g + 20 * mu) / (league[id].own.n + 20) / mu) ** 0.75 : 1);
  let sum = 1.96 * mu, part = (1.02 * force(g.home.id, 'own') * force(g.away.id, 'opp')) / (1.02 * force(g.home.id, 'own') * force(g.away.id, 'opp') + 0.98 * force(g.away.id, 'own') * force(g.home.id, 'opp'));
  const halve = (low, high, test) => { let [a, b] = [low, high]; for (let i = 0; i < 18; i += 1) { const mid = (a + b) / 2; if (test(mid)) a = mid; else b = mid; } return (a + b) / 2; };
  for (let i = 0; i < 3 && (g.line || g.win); i += 1) {
    if (g.line) sum = halve(2, 12, (x) => { const s = scores(x * part, x * (1 - part)), up = s.least('both', Math.floor(g.line) + 1), down = 1 - s.least('both', Math.ceil(g.line)); return up / (up + down) < (g.over || 0.5); });
    if (g.win) part = halve(0.15, 0.85, (x) => scores(sum * x, sum * (1 - x)).win < g.win);
  }
  const s = scores(sum * part, sum * (1 - part));
  const e = { h: sum * part, a: sum * (1 - part), total: s.mean('both'), home: s.mean('home'), away: s.mean('away'), line: g.line || 5.5, win: s.win, least: s.least, book: Boolean(g.line) };
  guesses.set(name, e);
  return e;
}
// Le premier tiers-temps : 30 % des buts attendus, et une loi de Poisson (556 matchs).
const FIRST = 0.3;
const poisson = (mean, n) => { let p = Math.exp(-mean), c = 1; for (let i = 0; i < n; i += 1) { c -= p; p *= mean / (i + 1); } return Math.max(0, c); };
// Le score d'un morceau du match (1 : les 60 minutes, 2 : le premier tiers), et s'il est fini.
function spanOf(r, reg) {
  if (reg === 1) return r.sixty === 'draw' ? { home: Math.min(r.home, r.away), away: Math.min(r.home, r.away), done: true } : { home: r.home, away: r.away, done: Boolean(r.sixty) };
  const still = r.state === 'in' && r.at < 1200 && r.lines.home.length < 2, get = (side) => (still ? r[side] : Number(r.lines[side][0]) || 0);
  return { home: get('home'), away: get('away'), done: !still && r.lines.home.length > 0 };
}
const goals = {
  word: 'buts', expected,
  spans: [[0, 'Tout le match'], [1, '60 minutes'], [2, '1er tiers']],
  parts: { 2: { tie: 0.59 } },
  mean: (e, who, reg) => { const all = e[who === 'both' ? 'total' : who]; return reg === 2 ? FIRST * all : reg ? all - at60(e).sixty.draw / (who === 'both' ? 1 : 2) : all; }, show: dec1, sum: (e) => dec1(e.total),
  over: (e, who, n, reg) => (reg === 2 ? poisson(goals.mean(e, who, 2), n) : reg ? at60(e).flat(who, n) : e.least(who, n)),
  marks(e, who, dir, reg) { if (reg === 2) return who === 'both' ? [1, 2, 3, 4, 5] : [1, 2, 3]; const mid = Math.round(e[who === 'both' ? 'total' : who]); return (who === 'both' ? [-3, -2, -1, 0, 1, 2, 3, 4] : [-2, -1, 0, 1, 2, 3]).map((d) => mid + d).filter((n) => n > 0); },
  note: (e, reg) => (e.book ? 'Calculé à partir des cotes des bookmakers.' : 'Estimé avec la moyenne de la ligue et la force des équipes, pas encore de cotes des bookmakers.') + (reg === 2 ? ' Le premier tiers-temps donne 30 % des buts (mesuré sur 556 matchs).' : reg ? ' Seuls les buts des trois tiers-temps comptent.' : ' Prolongation et tirs au but comptent pour un but.'),
};
function dec1(v) { return dec(v); } // dec vient d'app.js, chargé après ce fichier

/* ---------- Avant le match : gardiens et absents ---------- */
const weight = (p) => (p.mean ? p.mean.pts + p.mean.sog / 2 : -1);
// Les 9 joueurs de champ les plus en vue de chaque équipe, les absents de ce niveau, et deux gardiens : le titulaire probable d'abord.
function core(list, g, side) {
  const field = list.filter((p) => p.kind !== 'G' && p.mean?.n >= 8 && p.mean.min >= 13).sort((a, b) => weight(b) - weight(a));
  const fit = (p) => !['Absent', 'Suspendu'].includes(p.out), top = field.filter(fit).slice(0, 9), bar = weight(top.at(-1) || {});
  const named = g.nets?.[side], nets = list.filter((p) => p.kind === 'G' && (p.id === named?.id || (fit(p) && p.mean))).sort((a, b) => (b.id === named?.id) - (a.id === named?.id) || (b.mean?.n || 0) - (a.mean?.n || 0)).slice(0, 2);
  return [...top, ...field.filter((p) => !fit(p) && weight(p) >= bar).slice(0, 4),
    ...nets.map((p, i) => ({ ...p, bench: i > 0, out: i > 0 || named?.sure ? null : 'À confirmer' }))];
}
function netsCard(g, m) {
  const block = (t, side) => {
    const list = m.players.filter((p) => p.side === side && p.kind === 'G').sort((a, b) => a.bench - b.bench), on = list.find((p) => !absent(p));
    if (!list.length) return null;
    const choose = (id) => { list.forEach((p) => { if (p.bench === (p.id !== id)) flips.delete(p.id); else flips.set(p.id, p.id !== id); }); redraw(); };
    const what = !on ? '' : flips.has(on.id) ? 'choisi par toi' : g.nets?.[side]?.sure ? 'confirmé' : g.nets?.[side] ? 'attendu, pas encore confirmé' : 'le plus utilisé, rien d\'annoncé';
    return h('div', { class: 'keeper' }, h('div', { class: 'x-head' }, teamCrest(t), h('h3', null, on ? on.name : t.name)),
      on && h('p', { class: 'note' }, `${dec(total(on.games.map((x) => x.sv)) / on.games.length)} arrêts par match, ${dec((100 * total(on.games.map((x) => x.sv))) / total(on.games.map((x) => x.sa)))} % des tirs arrêtés. ${what[0].toUpperCase()}${what.slice(1)}.`),
      list.length > 1 && seg(`Gardien ${t.abbr}`, list.map((p) => [p.id, tail(p.name)]), on?.id, choose));
  };
  const both = [block(g.away, 0), block(g.home, 1)].filter(Boolean);
  return both.length > 0 && h('section', { class: 'card stack' }, h('h2', null, 'Gardiens'), both);
}
const teamCrest = (t) => SPORTS.nhl.badge({ opp: t.abbr });
const lineup = (g, m) => [netsCard(g, m), E.whoCard(m, m.players.filter((p) => p.kind !== 'G'), {
  rank: weight, sub: (p) => `${dec(p.avg.sog)} tirs`,
  note: 'Décoche un joueur pour le retirer des paris proposés. Au hockey, l\'absence d\'un coéquipier ne change pas assez les autres pour être comptée (testé sur la saison).',
})];

/* ---------- Feuille de match ---------- */
const STRENGTH = { 'power-play': 'supériorité', 'short-handed': 'infériorité' };
function read(data, r, sides, status) {
  const players = {}, plays = data.plays || [], done = r.state === 'post', po = data.header.season?.type === 3;
  const spent = (p) => (p.period.number - 1) * 1200 + 60 * (ice(p.clock?.displayValue) || 0); // le chrono du déroulé compte le temps joué
  const end = plays.reduce((a, p) => (!a || spent(p) >= spent(a) ? p : a), null); // la plus avancée : une action corrigée après coup arrive en fin de liste
  for (const t of data.boxscore?.players || []) {
    const side = sides[t.team.id];
    for (const { keys, athletes = [] } of t.statistics || []) {
      for (const a of athletes) {
        const v = Object.fromEntries(keys.map((k, i) => [k, a.stats?.[i]])), n = (k) => count(v[k]) || 0, min = ice(v.timeOnIce);
        if (!min) continue; // sur la feuille, mais pas entré en jeu
        const who = { name: a.athlete.displayName, short: a.athlete.shortName, side, min, toi: Math.floor(min), out: Boolean(a.ejected) };
        players[a.athlete.id] = v.saves != null ? { ...who, kind: 'G', sv: n('saves'), sa: n('shotsAgainst'), ga: n('goalsAgainst'), won: null, so: null }
          : { ...who, g: n('goals'), a: n('assists'), pts: n('goals') + n('assists'), sog: n('shotsTotal'), pm: n('plusMinus'), pim: n('penaltyMinutes'), hits: n('hits'), blk: n('blockedShots'), ppp: 0 };
      }
    }
  }
  const list = plays.filter((p) => p.type?.text === 'Goal' && (po || p.period.number < 5)).sort((a, b) => spent(a) - spent(b)).map((p) => {
    const by = (role) => (p.participants || []).filter((x) => x.type === role).map((x) => ({ id: x.athlete.id, name: x.athlete.displayName }));
    const how = p.strength?.abbreviation;
    if (how === 'power-play') [...by('scorer'), ...by('assister')].forEach((x) => { if (players[x.id]) players[x.id].ppp += 1; });
    return { id: p.id, at: `${p.period.number > 3 ? 'Prol.' : `${PERIODS[p.period.number - 1].slice(0, -6)}`} ${p.clock.displayValue}`, side: sides[p.team?.id], who: by('scorer')[0], from: by('assister'), home: p.homeScore, away: p.awayScore, how: STRENGTH[how] || '' };
  }).filter((x) => x.who && x.side);
  const kicks = po ? [] : plays.filter((p) => p.period.number === 5 && sides[p.team?.id] && /goal|shot|missed/i.test(p.type?.text)).sort((a, b) => a.sequenceNumber - b.sequenceNumber)
    .map((p) => ({ side: sides[p.team.id], ok: Boolean(p.scoringPlay), who: p.participants?.find((x) => /scorer|shooter/.test(x.type))?.athlete.displayName || '' }));
  // Le chrono affiché descend de 20:00 à 0:00 ; il est souvent un peu en avance sur le déroulé.
  const left = status.type.name === 'STATUS_IN_PROGRESS' && status.period < 4 ? ice(status.displayClock) : null;
  const at = done ? 3600 : Math.max(end ? spent(end) : 0, left > 0 ? status.period * 1200 - 60 * left : 0);
  for (const side of ['home', 'away']) {
    const nets = Object.values(players).filter((p) => p.kind === 'G' && p.side === side), last = nets.length > 1 && [...nets].sort((a, b) => b.min - a.min)[0];
    nets.forEach((p) => {
      if (done) { p.won = nets.length > 1 && p !== last ? null : Number(r[side] > r[side === 'home' ? 'away' : 'home']); p.so = Number(nets.length === 1 && p.ga === 0); }
      else if (nets.length > 1 && p.min * 60 < at - 300 && p === last) p.out = true; // remplacé en cours de match
    });
  }
  const both = Object.fromEntries((data.boxscore?.teams || []).map((t) => {
    const v = Object.fromEntries((t.statistics || []).map((x) => [x.name, Number(x.displayValue)])), n = (k) => v[k] || 0;
    return [t.homeAway, { sog: n('shotsTotal'), pp: n('powerPlayGoals'), pps: n('powerPlayOpportunities'), fo: Math.round(n('faceoffPercent')), hits: n('hits'), blk: n('blockedShots'), pim: n('penaltyMinutes'), gv: n('giveaways') }];
  }));
  const base = r.note || (r.state === 'in' && end ? clock({ ...status, period: end.period.number, displayClock: '' }, po) : '');
  const note = r.state === 'in' && kicks.length ? `Tirs au but ${netted(kicks, 'away')}-${netted(kicks, 'home')}` : base;
  const extra = Math.max(status.period || 0, end?.period.number || 0, r.lines?.home.length || 0) > 3; // prolongation : égalité à la 60e minute
  const sixty = extra ? 'draw' : done ? (r.home > r.away ? 'home' : 'away') : null;
  return { at, po, sixty, players, kicks, goals: list, teams: { ...r.teams, ...both }, note };
}
// Séance de tirs au but : trois tirs par équipe, puis un par un. 27 % des tirs marqués sur les 47 séances de la saison, un peu plus d'habitude.
const KICK = 0.3;
const taken = (kicks, side) => kicks.filter((x) => x.side === side);
const netted = (kicks, side) => taken(kicks, side).filter((x) => x.ok).length;
function shootout(kicks = []) { // chance que l'équipe à domicile gagne la séance
  const [nh, na] = [taken(kicks, 'home').length, taken(kicks, 'away').length], end = Math.max(3, nh, na);
  const go = (us, them, left, foe) => {
    if (us > them + foe) return 1;
    if (them > us + left) return 0;
    if (left) return KICK * go(us + 1, them, left - 1, foe) + (1 - KICK) * go(us, them, left - 1, foe);
    return foe ? KICK * go(us, them + 1, left, foe - 1) + (1 - KICK) * go(us, them, left, foe - 1) : 0.5;
  };
  return go(netted(kicks, 'home'), netted(kicks, 'away'), end - nh, end - na);
}
function kicksCard(g, r) {
  if (!r.kicks?.length) return null;
  const rounds = Math.max(3, taken(r.kicks, 'home').length, taken(r.kicks, 'away').length), over = r.state === 'post';
  const row = (side) => {
    const list = taken(r.kicks, side), names = list.filter((x) => x.ok && x.who).map((x) => tail(x.who));
    return h('div', { class: 'kick', 'data-k': `kick-${side}` }, teamCrest(g[side]),
      h('span', { class: 'txt' }, h('b', null, g[side].name), h('small', null, names.length ? `Marqué : ${names.join(', ')}` : 'Aucun tir marqué')),
      h('span', { class: 'kick-dots', style: `--n:${Math.min(5, rounds)}`, role: 'img', 'aria-label': list.map((x) => (x.ok ? 'marqué' : 'raté')).join(', ') || 'pas encore tiré' },
        Array.from({ length: rounds }, (_, i) => h('i', { class: list[i] ? (list[i].ok ? 'ok' : 'ko') : null }))),
      h('b', { class: 'num', 'data-roll': '' }, String(netted(r.kicks, side))));
  };
  return h('section', { class: 'card stack', 'data-k': 'kicks' }, h('h2', null, 'Tirs au but'), h('div', { class: 'goals' }, row('away'), row('home')),
    h('p', { class: 'note' }, over ? `${(r.home > r.away ? g.home : g.away).name} l'emporte. La séance ne compte que pour un but dans le score.` : 'Trois tirs chacun, puis un par un jusqu\'à ce que l\'un marque et l\'autre non. La séance ne compte que pour un but dans le score.'));
}
// Les buts, l'un après l'autre.
function story(g, r, open) {
  if (!r.goals.length) return null;
  const shoot = r.state === 'post' && r.lines.home.length > 4 && !r.po && !r.kicks?.length && (r.home > r.away ? g.home : g.away);
  return h('section', { class: 'card stack', 'data-k': 'goals' }, h('h2', null, 'Les buts'), h('div', { class: 'goals' }, r.goals.map((x) => h('button', { type: 'button', class: 'goal', 'data-k': `goal-${x.id}`, onclick: () => open(E.boxPerson(g, { ...x.who, side: x.side }), 'g', 1) },
    teamCrest(g[x.side]), h('span', { class: 'txt' }, h('b', null, x.who.name), h('small', null, [x.at, x.how && `en ${x.how}`].filter(Boolean).join(', ')), x.from.length > 0 && h('small', null, `Passes : ${x.from.map((p) => tail(p.name)).join(', ')}`)),
    h('b', { class: 'num g-score' }, `${x.away} - ${x.home}`)))),
  shoot && h('p', { class: 'note' }, `${shoot.name} : victoire aux tirs au but.`));
}

/* La chance d'un pari pendant le match, vérifiée sur le déroulé de 220 matchs passés : quand elle annonce 57 % pour des tirs,
   ça passe 57 % du temps. Moyenne d'avant-match x temps restant ; ce que le joueur a déjà fait ne prédit presque rien,
   sauf pour les arrêts (l'équipe d'en face tire beaucoup ou peu ce soir-là). Les buts tombent plus vite en fin de match. */
const early = (f) => Math.min(1, 3 * f); // au coup d'envoi, on part exactement de la chance d'avant-match
// Buts en plus en fin de match : l'équipe menée sort son gardien, et il se marque 3 à 5 fois plus de buts dans les deux dernières
// minutes quand l'écart est d'un ou deux. Mesuré sur 557 matchs, selon les minutes restantes et l'écart.
const part = (x) => Math.min(1, Math.max(0, x));
const rush = (minutes, gap) => (gap === 1 ? 0.45 * part(minutes / 1.7) * part((20 - minutes) / 17) : gap === 2 ? 0.5 * part(minutes / 1.3) * part((24 - minutes) / 18) : gap === 3 ? 0.42 * part((minutes - 1) / 3.5) * part((24 - minutes) / 18) : 0);
// Écart final, déroulé quart de minute par quart de minute. Pour chaque fin de match (minutes restantes), les buts par heure de
// l'équipe devant puis de celle derrière, à égalité et à 1, 2, 3, 4 buts d'écart. Mesuré sur 557 matchs, testé sur ceux qui n'ont pas servi au réglage.
const LATE = [[1.5, [2.1, 19, 16.5, 3, 2.7], [2.1, 9.3, 7.3, 3, 2.7]], [2, [2.3, 9, 16, 4, 2.7], [2.3, 5, 3.5, 2.5, 2.7]], [3, [2.3, 3.7, 18.5, 8.5, 2.7], [2.3, 1.2, 3.1, 3, 2.7]],
  [5, [2.4, 1.6, 4.8, 5, 2.7], [2.4, 2.7, 5.2, 5.4, 2.7]], [20, Array(5).fill(2.7), Array(5).fill(2.7)], [60, Array(5).fill(3), Array(5).fill(3)]];
function unfold(x, minutes, gap) { // x : part des buts de l'équipe ; gap : son avance. p : chaque écart final, us : buts qu'elle marque encore
  let p = new Map([[gap, 1]]), us = 0;
  for (let m = minutes; m > 1e-6;) {
    const step = Math.min(m, m > 6 ? 1 : 0.25), [, ahead, behind] = LATE.find(([end]) => m <= end + 1e-6), next = new Map(), put = (k, v) => next.set(k, (next.get(k) || 0) + v);
    for (const [d, v] of p) {
      const i = Math.min(4, Math.abs(d)), up = 1 - Math.exp((-(d < 0 ? behind : ahead)[i] * 2 * x * step) / 60), down = 1 - Math.exp((-(d > 0 ? behind : ahead)[i] * 2 * (1 - x) * step) / 60);
      put(d + 1, v * up); put(d - 1, v * down); put(d, v * (1 - up - down));
      us += v * up;
    }
    p = next;
    m -= step;
  }
  return { p, us, tie: p.get(0) || 0 };
}
/* Ce qu'il reste à venir pour un joueur, en part de son match habituel, selon le score. À égalité il y aura une prolongation ; devant d'un ou deux
   buts, la cage d'en face se vide ; derrière, l'équipe tire davantage mais son propre gardien sort. Mesuré sur 557 matchs. */
const ends = new Map();
function rest(k, minutes, lead) {
  const name = `${k}|${Math.round(4 * minutes)}|${lead}`;
  if (ends.has(name)) return ends.get(name);
  const { us, tie } = unfold(0.5, minutes, lead), t = minutes / 60;
  const shots = (l) => ({ 0: 1, 1: 0.83, 2: 0.75, '-1': 1.05, '-2': 1.2 }[l] ?? (l > 0 ? 0.73 : 1.15));
  const push = (l) => ({ '-1': 0.024, '-2': 0.018 }[l] || 0) * Math.min(1, minutes / 2); // gardien sorti : six joueurs en attaque
  const v = k === 'sog' ? (shots(lead) * t + push(lead) + 0.06 * tie) * (lead > 0 ? 1 : 1.15) // les meilleurs tireurs jouent davantage quand il faut marquer
    : k === 'sv' ? shots(-lead) * Math.max(0, t - ({ '-1': 0.025, '-2': 0.03, '-3': 0.02 }[lead] || 0)) + push(-lead) + 0.045 * tie
      : ((us + 0.34 * tie) / 3) * (k !== 'g' && lead > 0 && lead < 4 ? 0.85 : 1); // un but en cage vide a moins de passes
  ends.set(name, v);
  return v;
}
function finish(x, minutes, gap, need) { // chance de finir avec au moins need
  const { p } = unfold(x, minutes, gap);
  let c = 0;
  for (const [d, v] of p) c += d ? (d >= need ? v : 0) : ((1 >= need) + (-1 >= need)) * v / 2; // à égalité, la prolongation donne un but à l'un ou à l'autre
  return c;
}
function chanceNow(leg, r) {
  if (leg.t === 'r') return leg.reg ? leg.p != null && r?.state === 'in' ? firstNow(leg, r) : null : sixtyNow(leg, r);
  if (leg.p == null || r?.state !== 'in') return null;
  const up = leg.dir === 'over', need = up ? leg.n : leg.n + 1, first = up ? leg.p : 1 - leg.p; // tout se calcule en « ou plus »
  const extra = r.at >= 3600, f = Math.min(1, r.at / 3600), span = r.po ? 1200 : 300;
  let c;
  if (leg.t === 'w') {
    const [us, them] = leg.who === 'home' ? [r.home, r.away] : [r.away, r.home];
    const toss = shootout(r.kicks);
    if (extra) c = us === them ? (need === 1 ? (leg.who === 'home' ? toss : 1 - toss) : Number(need < 1)) : Number(us - them >= need); // en prolongation, un but d'écart à la fin
    else {
      const x = solve(`w|${need}|${first}`, 0.05, 0.95, (v) => scores(6.1 * v, 6.1 * (1 - v)).margin(need) < first), left = (1 - f) * (1 + 0.1 * early(f));
      const late = part((f - 0.6) / 0.25); // le calcul de fin de match prend le relais pendant le troisième tiers
      c = (late < 1 ? (1 - late) * scores(6.1 * x * left, 6.1 * (1 - x) * left, us, them).margin(need) : 0) + (late > 0 ? late * finish(x, 60 * (1 - f), us - them, need) : 0);
    }
  } else if (leg.reg === 2) {
    const s = spanOf(r, 2), seen = leg.who === 'both' ? s.home + s.away : s[leg.who];
    if (seen >= need || s.done) c = Number(seen >= need);
    else c = poisson(solve(`p1|${need}|${first}`, 0.01, 12, (x) => poisson(x, need) < first) * (1 - Math.min(1, r.at / 1200)), need - seen);
  } else if (leg.t === 'g') {
    const { who, reg } = leg, here = who === 'both' ? r.home + r.away : r[who], fn = reg ? 'flat' : 'least', even = reg ? 1.5 : 1.3;
    if (here >= need) c = 1;
    else if (reg && extra) c = 0;
    else if (extra) c = here + 1 < need ? 0 : who === 'both' ? 1 : who === 'home' ? shootout(r.kicks) : 1 - shootout(r.kicks); // un seul but, il finit le match
    else {
      const law = (x) => (who === 'both' ? scores(x / 2, x / 2, 0, 0, even) : scores(x, 3.05, 0, 0, even))[fn](who === 'both' ? who : 'home', need);
      const x = solve(`${who}|${need}|${first}|${reg || ''}`, 0.2, 15, (v) => law(v) < first), left = (1 - f) * (1 + 0.1 * early(f));
      const own = who === 'both' ? x / 2 : x, foe = who === 'both' ? x / 2 : 3.05;
      const [h, a] = who === 'away' ? [foe, own] : [own, foe], more = rush(60 * (1 - f), Math.abs(r.home - r.away)), top = r.home > r.away ? 0.6 : 0.4; // l'équipe devant en marque un peu plus
      c = scores(h * left + top * more, a * left + (1 - top) * more, r.home, r.away, reg ? 1 + 0.5 * (1 - f) : 1.3)[fn](who, need);
    }
  } else {
    if (!LINES[leg.k]) return null;
    const line = r.players[leg.id], v = line ? STATS[leg.k].get(line) || 0 : 0;
    if (v >= need) c = 1;
    else if (line?.out) c = 0;
    else {
      const m = solve(`${leg.k}|${need}|${first}`, 0.01, need * 4 + 4, (x) => chance({ mean: x, spread: wide[leg.k]?.(x) ?? x }, need) < first);
      const late = line && !extra ? part((f - 0.6) / 0.25) : 0, usual = extra ? (span - ((r.at - 3600) % span)) / 7200 : 1 - f + (leg.k === 'sog' || leg.k === 'sv' ? 0.02 : 0.04) * early(f); // une part des matchs va en prolongation
      const left = late ? (1 - late) * usual + late * rest(leg.k, 60 * (1 - f), line.side === 'home' ? r.home - r.away : r.away - r.home) : usual;
      const mean = left * (leg.k === 'sv' ? (1 - 0.3 * f) * m + 0.3 * v : m);
      c = chance({ mean, spread: leg.k === 'sv' ? (1.7 - 0.3 * early(f)) * mean : wide[leg.k]?.(mean) ?? mean }, need - v);
    }
  }
  return up ? c : 1 - c;
}
const margin = (e, g, n) => scores(e.h, e.a).margin(n);
// 1 N 2 au bout des 60 minutes. Sur 4 500 matchs en quatre saisons, 22 sur 100 vont en prolongation : 1,5 redonne cette part.
const at60 = (e) => (e.flat60 ||= scores(e.h, e.a, 0, 0, 1.5));
/* 1 N 2 : à la 60e minute, ou à la fin du premier tiers-temps (reg 2). Le nul y est un peu plus fréquent que le hasard pur (34 fois sur 100).
   Vérifié sur 556 matchs : 28 % annoncé, 28 % réel ; 33 pour 34 ; 42 pour 45. */
const EVEN = 1.08;
const sixty = (e, reg) => (reg === 2 ? scores(FIRST * e.home, FIRST * e.away, 0, 0, EVEN) : at60(e)).sixty;
// En direct : le rythme monte un peu pendant le tiers, l'équipe menée marque un peu plus et l'autre un peu moins. Réglé sur 556 matchs : 84 % annoncé, 83 % réel.
function firstNow(leg, r) {
  const s = spanOf(r, 2);
  if (s.done) return Number(Math.sign(s.home - s.away) === { home: 1, draw: 0, away: -1 }[leg.who]);
  const draw = leg.who === 'draw', all = 6.1 * FIRST, f = r.at / 1200, left = (1 - f) * (1 + 0.11 * f), [us, them] = leg.who === 'away' ? [s.away, s.home] : [s.home, s.away];
  const x = draw ? 0.5 : solve(`t|${leg.p}`, 0.05, 0.95, (v) => scores(all * v, all * (1 - v), 0, 0, EVEN).sixty.home < leg.p);
  const push = 0.06 * Math.sign(them - us);
  return scores(all * x * left * (1 + push), all * (1 - x) * left * (1 - push), us, them, 1 + (EVEN - 1) * left).sixty[draw ? 'draw' : 'home'];
}
function sixtyNow(leg, r) {
  if (leg.p == null || r?.state !== 'in') return null;
  if (r.sixty) return Number(r.sixty === leg.who);
  const draw = leg.who === 'draw', f = Math.min(1, r.at / 3600), [us, them] = leg.who === 'away' ? [r.away, r.home] : [r.home, r.away];
  const x = draw ? 0.5 : solve(`r|${leg.p}`, 0.05, 0.95, (v) => scores(6.1 * v, 6.1 * (1 - v), 0, 0, 1.5).sixty.home < leg.p), left = (1 - f) * (1 + 0.1 * early(f)), late = part((f - 0.6) / 0.25);
  const soon = late < 1 ? scores(6.1 * x * left, 6.1 * (1 - x) * left, us, them, 1 + 0.5 * (1 - f)).sixty : null, end = late > 0 ? unfold(x, 60 * (1 - f), us - them) : null;
  const won = end && [...end.p].reduce((a, [d, v]) => a + (d > 0 ? v : 0), 0);
  return (soon ? (1 - late) * soon[draw ? 'draw' : 'home'] : 0) + (end ? late * (draw ? end.tie : won) : 0);
}
function win(g, r, state) {
  if (state === 'pre') return g.win ? { home: g.win, text: 'Chance de gagner, selon les cotes' } : null;
  if (state !== 'in' || !r) return null;
  if (r.at >= 3600) return r.home === r.away ? { home: shootout(r.kicks), text: 'Chance de gagner, estimée' } : null;
  const e = expected(g), f = r.at / 3600, left = (1 - f) * (1 + 0.1 * early(f));
  return { home: Math.min(0.995, Math.max(0.005, scores(e.h * left, e.a * left, r.home, r.away).win)), text: 'Chance de gagner, estimée' };
}

const sum = (k) => (list) => { const v = list.map(STATS[k].get).filter((x) => x != null); return v.length ? String(total(v)) : '–'; };
const mean = (k) => (list) => average(list, STATS[k].get);
const share = (list) => { const l = list.filter((x) => x.sa != null), shots = total(l.map((x) => x.sa)); return shots ? `${dec((100 * total(l.map((x) => x.sv))) / shots)} %` : '–'; };
const dash = (v) => v ?? '–';
const of = (p) => (p.kind === 'G' ? ['sv', Math.max(1, Math.floor(p.mean?.sv || 25))] : ['pts', 1]);

const MATES = { 'a,a': 0.09, 'a,g': 0.15, 'a,pts': 0.16, 'g,pts': 0.11, 'pts,pts': 0.2, 'ppp,ppp': 0.45, 'ppp,pts': 0.16, 'a,ppp': 0.13, 'g,ppp': 0.07 }; // un but a souvent deux passeurs
const RIVALS = { 'sog,sv': 0.26 }; // plus il y a de tirs, plus le gardien d'en face arrête

return {
  stats: STATS, lines: LINES, market: MARKET, picks: ['sog', 'pts', 'g', 'a', 'sv'], averages: ['pts', 'sog', 'sv'], positions: POSITIONS, time: 'toi',
  margin, sixty, edges: () => [-2, -1, 2, 3, 4], edge: 1,
  // Lien de chaque stat avec l'écart de son équipe et avec le total du match, puis entre deux joueurs (557 matchs).
  pull: { g: [0.24, 0.22], a: [0.29, 0.28], pts: [0.37, 0.35], ppp: [0.18, 0.24], sog: [0.03, 0.05], sv: [0.15, 0] },
  split: [0.73, 0.68],
  partNote: 'Testé sur 250 matchs rejoués : 76 % annoncé, 78 % en vrai.',
  liveNote: 'Testé sur 557 matchs rejoués : 75 % annoncé, 76 % en vrai.',
  mixNote: 'Sur 296 matchs rejoués, les combinés annoncés à 33 % sont passés 38 fois sur 100.',
  mates: (a, b, same) => (same ? MATES : RIVALS)[[a, b].sort().join()],
  leadTie: { 2: 0.55 },
  thirdNote: 'Le score à la fin du premier tiers-temps. Le nul y tombe une fois sur trois. Testé sur 556 matchs : 33 % annoncé, 34 % en vrai.',
  sixtyNote: 'Le résultat à la fin du troisième tiers. Une égalité à ce moment-là est un nul, même si une équipe gagne ensuite en prolongation : regarde bien quelle règle suit ton bookmaker.',
  issueNote: 'D\'après la cote des bookmakers, prolongation et tirs au but compris. Sur les 557 matchs de la saison, les favoris annoncés à 61 % ont gagné 64 % du temps.',
  row, clock, more, teams, read, regular, forecast, chance, lineup, core, before, total: goals, inks,
  means: goalies,
  // Trois qualifiés par division, puis les deux meilleurs des autres.
  better: (a, b) => b.pts - a.pts || a.n - b.n || b.rw - a.rw,
  places(rows) {
    const first = Object.keys(DIVISION).map((d) => [DIVISION[d], rows.filter((r) => r.div === d).slice(0, 3)]), rest = rows.filter((r) => !first.some(([, l]) => l.includes(r)));
    return [...first, ['Wild cards', rest.slice(0, 2)], ['Hors playoffs', rest.slice(2)]];
  },
  cols: [['Pts', (r) => String(r.pts)], ['V-D-P', (r) => `${r.w}-${r.l}-${r.otl}`], ['10 der.', (r) => r.ten]],
  record: (r) => `${r.w}-${r.l}-${r.otl}, ${r.pts} pts`,
  unit: 'Buts',
  tableNote: 'Le numéro est le rang dans la conférence. Qualifiés : les trois premiers de chaque division et deux wild cards. V-D-P : victoires, défaites, défaites en prolongation.',
  kindOf: (pos) => ({ kind: pos === 'G' ? 'G' : 'S' }),
  mean: (v) => { const n = v.games || 1; return { n, pts: v.points / n, g: v.goals / n, a: v.assists / n, sog: v.shotsTotal / n, min: v.timeOnIcePerGame / 60, all: v.points }; },
  order: (a, b) => (a.kind === 'G') - (b.kind === 'G') || (b.mean?.all ?? b.mean?.n ?? -1) - (a.mean?.all ?? a.mean?.n ?? -1),
  summary: ({ kind, mean: v }) => (kind === 'G' ? `Gardien · ${dec(v.sv)} arrêts · ${dec(v.pct)} %` : `${v.all} pt${v.all > 1 ? 's' : ''} en ${v.n} matchs`),
  openWith: of,

  solo: 'g',
  soloTitle: 'Buteurs les plus probables',
  rare: { g: 'Marquer reste rare, même pour les meilleurs : en rejouant 58 jours de cette saison, les 5 premiers buteurs du jour marquaient 43 % du temps, pour 42 % annoncés.' },
  tops: { pts: ['offensive', 'points'], g: ['offensive', 'goals'], a: ['offensive', 'assists'], sog: ['offensive', 'shotsTotal'], sv: ['defensive', 'saves'], won: ['general', 'wins'] },
  topValue: (p) => String(p.value),
  topBet: (k, p) => ({ stat: k, n: k === 'won' ? 1 : Math.max(1, Math.floor(p.value / (p.games || 1))), dir: 'over' }),

  profiles: [
    { k: 'sog', who: 'Tireurs', min: 2, word: 'tirs cadrés' },
    { k: 'pts', of: 'g', who: 'Buteurs et passeurs', min: 0.5, text: (t, v, place) => `${big(the(t))} encaisse${several(t) ? 'nt' : ''} ${v} buts par match, ${place} plus gros total des 32 équipes.` },
    { k: 'ppp', who: 'Joueurs de supériorité', min: 0.15, text: (t, v, place) => `${big(the(t))} encaisse${several(t) ? 'nt' : ''} un but sur ${v} % des supériorités adverses, ${place} plus fort taux des 32 équipes.` },
    { k: 'sv', who: 'Gardien', min: 1, text: (t, v, place) => `Contre ${the(t)}, les gardiens font ${v} arrêts par match, ${place} plus gros total des 32 équipes.` },
  ],
  duel: [['Buts marqués', 'own', 'g', 1], ['Buts encaissés', 'opp', 'g', -1], ['Tirs cadrés', 'own', 'sog', 1], ['Tirs subis', 'opp', 'sog', -1], ['Supériorités réussies', 'own', 'pp', 1, ' %'], ['Infériorités tenues', 'own', 'pk', 1, ' %']],
  method: 'Même à 80 %, un pari rate 1 fois sur 5. Les chances viennent des matchs du joueur cette saison et la saison dernière, de son temps de glace récent, de l\'équipe en face et, dès qu\'elles sortent, des lignes des bookmakers (points, passes, tirs). Testé sur les matchs déjà joués : quand le site annonce 75 %, ça passe environ 75 % du temps. Il ne connaît pas les changements de lignes de dernière minute.',
  serieNote: 'En rejouant 58 jours de cette saison, ces paris passaient à 66 % pour 64 % annoncés.',
  claim: 'En rejouant 58 jours de cette saison, les 10 premiers paris de la liste passaient à 86 % en Prudent, 74 % en Moyen et 70 % en Osé.',

  win,
  preview: (g) => (g.line ? `${dec(expected(g).total)} buts attendus` : null),
  periods: { count: 3, title: 'Score par tiers-temps', extra: (i, r) => (i && !r.po ? 'TAB' : `P${i ? i + 1 : ''}`) },
  contest: { sog: 1, pts: 1.18 },
  duels: [['pts', 'Points'], ['sog', 'Tirs'], ['sv', 'Arrêts']],
  versus: [['sog', 'Tirs cadrés', ''], ['pp', 'Buts en supériorité', ''], ['pps', 'Supériorités obtenues', ''], ['fo', 'Mises au jeu gagnées', '%'], ['hits', 'Mises en échec', ''], ['blk', 'Tirs bloqués', ''], ['gv', 'Palets perdus', '', true], ['pim', 'Minutes de pénalité', '', true]],
  story,
  kicks: kicksCard,
  box: [
    { title: 'Joueur', keep: (p) => p.kind !== 'G', sort: (a, b) => b.pts - a.pts || b.g - a.g || b.sog - a.sog || b.min - a.min, cols: [['Pts', 'pts'], ['B', 'g'], ['P', 'a'], ['Tirs', 'sog']], sub: (p) => `${p.toi} min${p.out ? ', exclu' : ''}`, say: (p) => `${p.pts} points, ${p.g} buts, ${p.a} passes, ${p.sog} tirs, ${p.toi} minutes`, bet: () => ['pts', 1] },
    { title: 'Gardien', keep: (p) => p.kind === 'G', sort: (a, b) => b.min - a.min, cols: [['Arr', 'sv'], ['Tirs', 'sa'], ['Enc', 'ga']], sub: (p) => `${p.toi} min${p.out ? ', remplacé' : ''}`, say: (p) => `${p.sv} arrêts sur ${p.sa} tirs, ${p.toi} minutes`, bet: (p) => ['sv', Math.max(1, p.sv)] },
  ],

  sport: {
    main: ['pts', 'g', 'a', 'sog', 'ppp', 'toi', 'pim'],
    firstBet: { stat: 'pts', n: 1, dir: 'over' },
    aliases: ALIASES,
    special: [[/(?:^|\s)(?:blanchissages?|shut ?outs?)(?=\s|$)/, 'so'], [/(?:^|\s)(?:victoires?|gagne)(?=\s|$)/, 'won'], [/(?:^|\s)(?:buteur|marque)(?=\s|$)/, 'g', 1], [/(?:^|\s)(?:triples?|hat ?trick|coup du chapeau)(?=\s|$)(?! ?double)/, 'g', 3]],
    nicknames: NICKNAMES,
    title: 'Hockey',
    placeholder: 'Joueur, équipe ou pari',
    examples: ['McDavid 1 point', 'Matthews tirs', 'Vasilevskiy 25 arrêts'],
    footer: ['Données ESPN, match par match depuis 1993-94. Présaison exclue. Dates américaines.'],
    starsTitle: 'Meilleurs pointeurs',
    goal: ['but', 'buts'],
    bench: 1200, // un joueur sans présence après un tiers-temps ne jouera sans doute pas
    chanceNow, spanOf, spanSay: { 1: 'en 60 minutes', 2: 'au 1er tiers-temps' },
    headline: [['Points', mean('pts')], ['Buts', mean('g')], ['Passes', mean('a')], ['Tirs', mean('sog')]],
    columns: E.columns([['Min', (g) => dash(g.toi)], ['Pts', (g) => g.pts], ['B', (g) => g.g], ['P', (g) => g.a], ['Tirs', (g) => dash(g.sog)], ['+/−', (g) => (g.pm > 0 ? `+${g.pm}` : String(dash(g.pm)).replace('-', '−'))], ['Sup', (g) => g.ppp], ['Pén', (g) => dash(g.pim)], ['But V', (g) => dash(g.gwg)]]),
    career: [['Pts', sum('pts')], ['B', sum('g')], ['P', sum('a')], ['Tirs', mean('sog')], ['Min', mean('toi')]],
    kinds: {
      S: { stats: SKATER },
      G: {
        stats: GOALIE, main: Object.keys(GOALIE), firstBet: { stat: 'sv', n: 25, dir: 'over' },
        headline: [['Arrêts', mean('sv')], ['Encaissés', mean('ga')], ['Arrêtés', share], ['Victoires', sum('won')]],
        columns: E.columns([['Min', (g) => dash(g.toi)], ['Arr', (g) => g.sv], ['Tirs', (g) => g.sa], ['Enc', (g) => g.ga], ['%', (g) => (g.sa ? dec((100 * g.sv) / g.sa) : '–')], ['Rôle', (g) => (g.start ? 'Titulaire' : 'Remplaçant')]]),
        career: [['Vic', sum('won')], ['Arr', mean('sv')], ['Enc', mean('ga')], ['%', share], ['Bl', sum('so')]],
        foe: (abbr) => SPORTS.nhl.foe(abbr, 'att'),
        swap: { key: 'def', label: 'Attaque adverse', note: 'Attaques classées selon les buts marqués par match, dans la saison du match.', options: [['all', 'Toutes les attaques'], ['top', '10 meilleures attaques'], ['mid', 'Attaques moyennes'], ['low', '10 moins bonnes attaques']], test: (g, v) => g.att === v },
        extra: { key: 'start', label: 'Rôle', options: [['all', 'Titulaire + remplaçant'], ['yes', 'Titulaire'], ['no', 'Entré en cours de match']], test: (g, v) => (v === 'yes') === g.start },
      },
    },
  },
};
});
// Un gardien ou un joueur de champ garde tout du hockey, sauf ce qui lui est propre.
for (const [k, own] of Object.entries(SPORTS.nhl.kinds)) {
  const { extra, swap, ...rest } = own;
  SPORTS.nhl.kinds[k] = Object.assign(Object.create(SPORTS.nhl), rest, extra && { filters: [...SPORTS.nhl.filters.map((f) => (f.key === swap?.key ? swap : f)), extra] });
}
