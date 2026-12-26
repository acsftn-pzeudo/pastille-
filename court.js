'use strict';
/* Écran d'accueil du tennis : matchs du jour en direct, fiche d'un match, classement de la semaine. */
const COURT = (() => {
const SURFACE = { H: 'dur', C: 'terre battue', G: 'gazon' };
const LONG = { R128: '64e de finale', R64: '32e de finale', R32: '16e de finale', R16: '8e de finale', QF: 'Quart de finale', SF: 'Demi-finale', F: 'Finale', RR: 'Poule', BR: 'Match pour la 3e place' };
const color = (tour) => (tour === 'atp' ? '12406b' : '5a2a78');
const face = ([id, name], tour) => ({ name, color: color(tour), photo: CIRCUIT.head(id) });
const view = { tour: 'atp', off: 0, all: false, ranks: 20 };
const setTour = (v) => { Object.assign(view, { tour: v, all: false, ranks: 20 }); render(); };

/* ---------- Un match en une ligne ---------- */
const late = (m) => m.st === 'pre' && m.how !== 'OFF' && m.sure && m.at < Date.now();
function state(m) {
  if (m.how === 'WO') return 'Forfait';
  if (m.how === 'OFF') return m.st === 'post' ? 'Annulé' : 'Reporté';
  if (m.st === 'post') return m.how === 'RET' ? 'Abandon' : 'Terminé';
  if (m.st === 'in') return m.s.length > 1 ? `${m.s.length}e set` : '1er set';
  return !m.sure ? 'Heure à venir' : late(m) ? 'Imminent' : hour(new Date(m.at));
}
const sets = (m, i) => m.s.map((x, k) => {
  const [mine, his] = i ? [x[1], x[0]] : [x[0], x[1]], over = m.st === 'post' || k < m.s.length - 1;
  return h('b', { class: over && mine < his ? 'low' : over ? null : 'now', 'data-roll': '' }, String(mine), x.length > 2 && mine < his && h('sup', null, String(x[2 + i])));
});
function line(e, m) {
  const who = (i) => h('span', { class: `tm-p ${m.win != null && m.win !== i ? 'out' : ''}` }, avatar(face(m.p[i], e.tour)), h('b', null, m.p[i][1]), m.p[i][2] && h('small', { class: 'num' }, String(m.p[i][2])), h('span', { class: 'tm-sets num' }, sets(m, i)));
  return h('button', { type: 'button', class: 'item tm', 'data-k': `tm-${m.i}`, 'aria-label': `${m.p[0][1]} contre ${m.p[1][1]}, ${state(m)}`, onclick: () => open(e, m) },
    h('span', { class: 'tm-top' }, h('span', { class: m.st === 'in' ? 'onair' : null }, state(m)), h('span', null, LONG[m.r] || '')), who(0), who(1));
}

/* ---------- Matchs du jour ---------- */
const turn = { in: 0, pre: 1, post: 2 };
function day() {
  const { value, error } = CIRCUIT.day(view.tour, view.off), date = CIRCUIT.localDay(view.off);
  const list = (value || []).map((e) => ({ ...e, m: [...e.m].sort((a, b) => turn[a.st] - turn[b.st] || (a.st === 'post' ? b.at - a.at : a.at - b.at)) }));
  const count = list.reduce((n, e) => n + e.m.length, 0), room = view.all || count <= 10 ? 1e3 : 8;
  let left = room;
  const blocks = list.map((e) => { const some = e.m.slice(0, Math.max(0, left)); left -= some.length; return some.length > 0 && h('div', { class: 'event', 'data-k': e.id }, h('h3', null, h('span', { class: `dot-s s-${e.surface}` }), `${e.name}, ${SURFACE[e.surface]}`), h('div', { class: 'list' }, some.map((m) => line(e, m)))); });
  const word = date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' });
  return h('section', { 'data-k': 'tennis-jour' }, h('h2', null, view.off ? `Matchs du ${word}` : 'Matchs du jour'),
    dayStrip(view.off, CIRCUIT.localDay, (off) => () => { Object.assign(view, { off, all: false }); render(); }),
    !value ? (error ? h('p', { class: 'note' }, 'Les matchs n\'ont pas pu être chargés, nouvel essai dans un instant.') : skeletonList(3)) : count ? blocks : nothing(),
    count > room && h('button', { type: 'button', class: 'more', 'data-k': 'tm-all', onclick: () => { view.all = true; render(); } }, `Voir les ${count} matchs`));
}
// Entre deux tournois : le programme à venir plutôt qu'un écran vide.
function nothing() {
  const next = CIRCUIT.coming(view.tour).value || [];
  return h('div', { class: 'card empty none' }, `Pas de match ${view.tour.toUpperCase()} ${view.off ? 'ce jour-là' : 'aujourd\'hui'}.`,
    next.length > 0 && h('div', { class: 'coming' }, h('b', null, 'Prochains tournois'), next.map((e) => h('span', null, h('span', { class: `dot-s s-${e.surface}` }), h('span', null, e.name), h('small', null, `${SURFACE[e.surface]}, ${new Date(e.from).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`)))));
}

/* ---------- Classement ---------- */
function ranks(fallback) {
  const { value, error } = CIRCUIT.ranking(view.tour);
  if (!value) return error ? fallback() : h('section', { 'data-k': 'rang' }, h('h2', null, `Classement ${view.tour.toUpperCase()}`), h('div', { class: 'podium' }, [0, 1, 2].map(() => h('div', { class: 'tile ghost' }))));
  const { tour } = view, rows = value.rows, points = (x) => `${x.points.toLocaleString('fr-FR')} pts`;
  const p = (x) => face([x.e, x.name], tour), move = (x) => x.was > 0 && x.was !== x.rank && h('span', { class: `move num ${x.was > x.rank ? 'good' : 'bad'}`, 'aria-label': `${Math.abs(x.was - x.rank)} place${Math.abs(x.was - x.rank) > 1 ? 's' : ''} ${x.was > x.rank ? 'gagnées' : 'perdues'}` }, `${x.was > x.rank ? '▲' : '▼'} ${Math.abs(x.was - x.rank)}`);
  return h('section', { 'data-k': 'rang' }, h('h2', null, `Classement ${tour.toUpperCase()}`),
    h('div', { class: 'podium', 'data-k': `podium-${tour}` }, rows.slice(0, 3).map((x) => tile(p(x), String(x.rank), points(x), () => go(tour, x.e, x.name), x.rank === 1 ? (tour === 'wta' ? 're' : 'er') : 'e'))),
    h('div', { class: 'list ranks', 'data-k': `ranks-${tour}` }, rows.slice(3, view.ranks).map((x) => h('button', { type: 'button', class: 'item', 'data-k': `r-${x.e}`, onclick: () => go(tour, x.e, x.name) },
      h('b', { class: 'rank num' }, String(x.rank)), avatar(p(x)), h('span', { class: 'txt' }, h('b', null, x.name), h('small', null, points(x))), move(x), chevron()))),
    view.ranks < rows.length && h('button', { type: 'button', class: 'more', 'data-k': 'rank-more', onclick: () => { view.ranks = view.ranks < 50 ? 50 : 150; render(); } }, `Voir le top ${view.ranks < 50 ? 50 : 150}`),
    value.at && h('p', { class: 'note' }, `Classement du ${new Date(value.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.`));
}
async function go(tour, number, name, bet = { stat: 'win', n: 1, dir: 'over' }) {
  try {
    const p = await SPORTS.tennis.person(tour, number, name);
    if (p) visit('tennis', { id: p.id, name: p.name, color: color(tour), photo: CIRCUIT.head(number) }, bet); else toast(`Pas encore de matchs pour ${name}`);
  } catch { toast('Chargement impossible, réessaie dans un instant'); }
}

/* ---------- Fiche d'un match ---------- */
const YEAR = 365 * 864e5;
const wins = (list) => `${list.filter((g) => g.win).length}/${list.length}`;
const rate = (list) => (list.length ? list.filter((g) => g.win).length / list.length : null);
function open(e, m0) {
  const { tour } = e, facts = live(`tennis-match-${m0.i}`, 9e5, async () => {
    const people = await Promise.all(m0.p.map(([number, name]) => SPORTS.tennis.person(tour, number, name)));
    return Promise.all(people.map(async (p) => ({ id: p?.id || null, games: p ? (await SPORTS.tennis.history(p.id)).filter((g) => g.date < m0.at - 432e5) : [] })));
  });
  const now = () => { for (const off of [view.off, 0]) { const m = CIRCUIT.day(tour, off).value?.flatMap((x) => x.m).find((x) => x.i === m0.i); if (m) return m; } return m0; };
  openSheet(`${tail(m0.p[0][1])} - ${tail(m0.p[1][1])}`, () => {
    const m = now(), box = stock.get(`tennis-match-${m0.i}`) || facts;
    const side = (i) => h('button', { type: 'button', class: 'bd-team', onclick: () => go(tour, m.p[i][0], m.p[i][1]) }, avatar(face(m.p[i], tour)), h('b', null, tail(m.p[i][1])), h('small', { class: 'num' }, m.p[i][2] ? `tête de série ${m.p[i][2]}` : '\u00a0'));
    const board = h('header', { class: 'board tennis', style: `--a:${deep(color(tour))};--b:${deep({ H: '2566ad', C: 'b4501f', G: '3b7a2c' }[e.surface])}` },
      h('p', { class: `bd-state ${m.st === 'in' ? 'onair' : ''}` }, m.st === 'pre' && m.sure && !late(m) ? `${dayWord(new Date(m.at))} ${hour(new Date(m.at))}` : state(m)),
      h('div', { class: 'bd-main' }, side(0), h('div', { class: 'bd-mid' }, m.s.length ? h('div', { class: 'bd-sets num' }, h('span', null, sets(m, 0)), h('span', null, sets(m, 1))) : h('b', { class: 'bd-num' }, 'vs')), side(1)),
      h('p', { class: 'bd-line' }, [e.name, LONG[m.r], SURFACE[e.surface]].filter(Boolean).join(', ')));
    return [board, ...(box.value ? cards(e, m, box.value) : box.error ? [h('p', { class: 'empty' }, 'Les statistiques n\'ont pas pu être chargées, réessaie dans un instant.')] : [180, 240].map((px) => h('div', { class: 'ghost', style: `height:${px}px` })))];
  }, { tall: true, kind: 'game' });
}
function cards(e, m, [a, b]) {
  const names = m.p.map((p) => tail(p[1])), both = [a, b], year = (g) => m.at - g.date < YEAR;
  const met = a.games.filter((g) => b.id && g.opp === b.id).reverse(), won = met.filter((g) => g.win).length;
  const row = (label, get, show, better = 1) => { // better : 1 = plus haut c'est mieux, 0 = simple information
    const v = both.map((x) => get(x.games)); if (v.every((x) => x == null)) return null;
    const best = (i) => better && v[0] != null && v[1] != null && v[i] > v[1 - i];
    return h('div', null, h('div', { class: best(0) ? 'best' : null }, h('b', { class: 'num' }, show(v[0], a.games))), h('span', null, label), h('div', { class: best(1) ? 'best' : null }, h('b', { class: 'num' }, show(v[1], b.games))));
  };
  const pc = (v) => (v == null ? '–' : `${Math.round(100 * v)} %`), one = (v) => (v == null ? '–' : dec(v));
  const mean = (k, test = () => true) => (games) => { const v = games.filter((g) => year(g) && test(g)).map(SPORTS.tennis.stats[k].get).filter((x) => x != null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const on = (g) => g.surface === e.surface;
  return [
    h('section', { class: 'card stack' }, h('h2', null, 'Forme'), both.map((x, i) => h('div', { class: 'x-form' }, h('span', null, names[i]), x.games.length ? h('span', { class: 'beads' }, x.games.slice(-6).map((g) => h('i', { class: `bead ${g.win ? 'ok' : 'ko'}` }, g.win ? 'V' : 'D'))) : h('small', { class: 'note' }, 'Pas de match connu')))),
    h('section', { class: 'card stack' }, h('h2', null, 'Face à face'),
      met.length ? [h('div', { class: 'x-score' }, h('div', { class: 'x-team' }, h('b', { class: 'num' }, String(won)), h('small', null, names[0])), h('div', { class: 'x-mid' }, h('small', null, met.length > 1 ? `${met.length} matchs` : '1 match')), h('div', { class: 'x-team' }, h('b', { class: 'num' }, String(met.length - won)), h('small', null, names[1]))),
        h('div', { class: 'meets' }, met.slice(0, 6).map((g) => h('div', null, h('span', { class: 'txt' }, h('b', null, `${names[g.win ? 0 : 1]} ${g.score.split(' ').map((s) => (g.win ? s : s.replace(/^(\d+)-(\d+)/, '$2-$1'))).join(' ')}`), h('small', null, `${g.tourney}, ${SURFACE[g.surface] || ''}, ${g.date.getUTCFullYear()}`)))))]
        : h('p', { class: 'note' }, 'Ils ne se sont jamais affrontés, d\'après les matchs connus du site.')),
    h('section', { class: 'card stack' }, h('h2', null, 'Sur un an'),
      h('div', { class: 'duel' }, h('div', { class: 'd-top' }, h('b', null, names[0]), h('span', null, ''), h('b', null, names[1])),
        row('Victoires', (l) => rate(l.filter(year)), (v, l) => (v == null ? '–' : wins(l.filter(year)))),
        row(`Sur ${SURFACE[e.surface]}`, (l) => rate(l.filter((g) => year(g) && on(g))), (v, l) => (v == null ? '–' : wins(l.filter((g) => year(g) && on(g))))),
        row('1er set gagné', mean('s1'), pc), row('Jeux par match', mean('tg'), one, 0), row('Tie-breaks par match', mean('tb'), one, 0), row('Aces par match', mean('ace'), one, 0), row('Breaks par match', mean('bk'), one)),
      h('p', { class: 'note' }, 'Les aces et les breaks viennent des matchs où ils ont été relevés.')),
    h('div', { class: 'two' }, m.p.map((p, i) => h('button', { type: 'button', class: 'soft', onclick: () => go(e.tour, p[0], p[1]) }, `Stats de ${names[i]}`))),
  ];
}

return { home: (fallback) => [h('div', { class: 'tour-seg', 'data-k': 'circuit' }, seg('Circuit', [['atp', 'Hommes'], ['wta', 'Femmes']], view.tour, setTour, 'plain')), day(), ranks(fallback)], tour: () => view.tour };
})();
