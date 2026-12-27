'use strict';
/* Écran d'accueil du tennis : matchs du jour en direct, pronostics, fiche d'un match, classement de la semaine.
   Et ce qu'il faut au ticket : retrouver un match, dire où en est un pari. */
const COURT = (() => {
const SURFACE = { H: 'dur', C: 'terre battue', G: 'gazon' };
const LONG = { R128: '64e de finale', R64: '32e de finale', R32: '16e de finale', R16: '8e de finale', QF: 'Quart de finale', SF: 'Demi-finale', F: 'Finale', RR: 'Poule', BR: 'Match pour la 3e place' };
const color = (tour) => (tour === 'atp' ? '12406b' : '5a2a78');
const face = ([id, name], tour) => ({ name, color: color(tour), photo: CIRCUIT.head(id) });
const view = { tour: 'atp', off: 0, all: false, ranks: 20, level: 0.8, tips: false };
const setTour = (v) => { Object.assign(view, { tour: v, all: false, ranks: 20, tips: false }); render(); };

/* ---------- Pronostics ---------- */
// Tout ce qu'il faut pour prévoir un match : fiches, forces, classements. Relu quand de nouveaux résultats arrivent.
const facts = (tour) => live(`tennis-forces-${tour}`, 216e5, async () => {
  const [people, rank] = await Promise.all([SPORTS.tennis.people(), CIRCUIT.ranks(tour).catch(() => ({ rows: [] }))]);
  const forces = await PRONO.load(tour, (number) => people.numbers.get(`${tour}|${number}`));
  return { people, forces, ranks: new Map(rank.rows.map((x) => [x.e, x.rank])) };
});
function forget() {
  PRONO.forget();
  for (const k of [...stock.keys()]) if (/^tennis-(forces|match|tips)/.test(k)) stock.delete(k);
}
function idsOf(tour, m) {
  const f = facts(tour).value;
  if (!f) return null;
  const { numbers, find } = f.people;
  return m.p.map(([number, name]) => {
    const key = `${tour}|${number}`;
    if (!numbers.has(key)) { const id = find[tour](nameKey(name))?.id || null; numbers.set(key, id); if (id && !numbers.has(id)) numbers.set(id, number); }
    return numbers.get(key);
  });
}
function forecast(e, m, playing = false) {
  const ids = idsOf(e.tour, m);
  return ids && ids.every(Boolean) && e.surface in SURFACE ? PRONO.match(facts(e.tour).value.forces, e, m, ids, m.p.map(([n]) => facts(e.tour).value.ranks.get(n)), playing) : null;
}
const oneOf = (f, k, i, n, dir) => { const c = f?.chance(k, i, dir === 'over' ? n : n + 1); return c == null ? null : dir === 'over' ? c : 1 - c; };
const SHARED = new Set(['tg', 'st', 'tb']); // stats du match, pas d'un joueur
const pair = (m) => `${tail(m.p[0][1])} - ${tail(m.p[1][1])}`;
const gidOf = (e, m) => `${e.tour}-${CIRCUIT.code(new Date(m.at))}-${m.i}`;
const legOf = (e, m, i, k, n, dir, p) => ({ t: 'p', s: 'tennis', id: idsOf(e.tour, m)[i], name: SHARED.has(k) ? pair(m) : m.p[i][1], color: color(e.tour), gid: gidOf(e, m), date: m.at, match: pair(m), k, n, dir, p });

const CEILING = { 0.8: 0.92, 0.65: 0.8, 0.5: 0.65 }; // au-delà, le pari est trop évident pour rapporter
// Pour chaque stat, le seuil le plus haut qui garde la chance voulue.
function tipsOf(e, m) {
  const f = forecast(e, m);
  if (!f) return [];
  const out = [], five = f.need === 3, put = (level, i, k, n, dir, c) => { if (c != null && c >= level && c <= CEILING[level]) out.push({ level, ...legOf(e, m, i, k, n, dir, c) }); };
  for (const level of Object.keys(CEILING).map(Number)) {
    const climb = (i, k, from, to) => { let best = null; for (let n = from; n <= to; n += 1) { const c = f.chance(k, i, n); if (c == null || c < level) break; best = [n, c]; } if (best) put(level, i, k, best[0], 'over', best[1]); };
    for (const i of [0, 1]) {
      put(level, i, 'win', 1, 'over', f.chance('win', i, 1));
      put(level, i, 's1', 1, 'over', f.chance('s1', i, 1));
      put(level, i, 'cl', 1, 'over', f.chance('cl', i, 1));
      climb(i, 'sw', 1, f.need - 1);
      climb(i, 'gw', five ? 8 : 4, 30);
      climb(i, 'ace', 2, 30);
    }
    climb(0, 'tg', five ? 24 : 15, 60);
    put(level, 0, 'tb', 1, 'over', f.chance('tb', 0, 1));
    for (let n = five ? 22 : 14; n <= 60; n += 1) { const c = oneOf(f, 'tg', 0, n, 'under'); if (c >= level) { put(level, 0, 'tg', n, 'under', c); break; } }
  }
  return out;
}
const best = (list, level, room) => { const seen = new Set(); return list.filter((l) => l.level === level).sort((a, b) => b.p - a.p).filter((l) => { const k = `${l.k}|${l.id}`; return !seen.has(k) && seen.add(k); }).slice(0, room); };
const riskSeg = () => seg('Risque', [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']], view.level, (v) => { view.level = v; redraw(); });

/* ---------- Pour le ticket et Mes paris ---------- */
// Un match d'après son numéro. La pluie peut le repousser : on regarde aussi les jours d'après.
function boxes(gid) {
  const [, tour, y, mo, d] = /^(atp|wta)-(\d{4})(\d\d)(\d\d)-/.exec(gid) || [];
  if (!tour) return [];
  const first = new Date(y, mo - 1, d), last = CIRCUIT.localDay(1);
  return Array.from({ length: 5 }, (_, i) => new Date(y, mo - 1, Number(d) + i)).filter((x) => x <= last || +x === +first).map((x) => ({ tour, x }));
}
function find(gid, load = false) {
  const i = gid.split('-')[2];
  for (const { tour, x } of boxes(gid)) {
    const list = load ? CIRCUIT.at(tour, x).value : stock.get(`tennis-jour-${tour}-${CIRCUIT.code(x)}`)?.value;
    for (const e of list || []) { const m = e.m.find((o) => o.i === i); if (m && !(m.st === 'pre' && m.how === 'OFF')) return { e, m }; }
  }
  return null;
}
// Le score vu d'un joueur, avec les mêmes noms que ses matchs passés.
function lineOf(m, i) {
  const s = m.s.map((x) => (i ? [x[1], x[0]] : [x[0], x[1]])), done = s.filter((x) => PRONO.over(x)), sum = (k) => s.reduce((n, x) => n + x[k], 0);
  return { win: m.win === i, gw: sum(0), gl: sum(1), sw: done.filter((x) => x[0] > x[1]).length, sl: done.filter((x) => x[1] > x[0]).length, tb: s.filter((x) => x[0] + x[1] === 13).length,
    s1: s[0] && PRONO.over(s[0]) ? Number(s[0][0] > s[0][1]) : 0, me: {}, him: {}, min: null, text: s.map((x) => x.join('-')).join(' ') };
}
function peek(gid) {
  const hit = find(gid);
  if (!hit) return null;
  const { e, m } = hit, ids = idsOf(e.tour, m);
  if (m.st === 'pre') return { state: 'pre' };
  if (!ids) return null;
  if (m.how === 'OFF') return { state: 'off', note: state(m) };
  return { state: m.st, note: state(m), at: 1, e, m, ids, cut: m.how === 'RET' || (m.st === 'post' && m.win == null), players: m.s.length ? Object.fromEntries(ids.map((id, i) => [id, lineOf(m, i)])) : {},
    sure: (l) => (l.k === 's1' && m.s[0] && PRONO.over(m.s[0]) ? (m.s[0][ids.indexOf(l.id)] > m.s[0][1 - ids.indexOf(l.id)]) : l.k === 'cl' && lineOf(m, ids.indexOf(l.id)).sl > 0 ? false : undefined) };
}
const inBet = {
  peek,
  watch: (gid) => { facts(gid.slice(0, 3)); return { busy: boxes(gid).map(({ tour, x }) => CIRCUIT.at(tour, x)).some((b) => b.busy) }; },
  started: (gid) => { if (/-duel/.test(gid)) return true; const hit = find(gid); // un duel imaginaire ne se parie pas
    return Boolean(hit && (hit.m.st !== 'pre' || late(hit.m))); },
  shared: (k) => SHARED.has(k),
  blind: (k) => !['win', 's1', 'cl', 'gw', 'gd', 'tg', 'sw', 'st', 'tb'].includes(k), // ESPN ne donne que le score
  chanceNow: (l, r) => (r?.state === 'in' ? oneOf(forecast(r.e, r.m, true), l.k, r.ids.indexOf(l.id), l.n, l.dir) : null),
  refresh(l, load) {
    const hit = find(l.gid, load);
    if (!hit || hit.m.st !== 'pre') return null;
    const i = idsOf(hit.e.tour, hit.m)?.indexOf(l.id);
    return i >= 0 ? { p: oneOf(forecast(hit.e, hit.m), l.k, i, l.n, l.dir) ?? l.p, gone: hit.m.how === 'OFF' && 'Match reporté' } : null;
  },
  // Paris liés d'un même match : de combien leur chance commune s'écarte du simple produit.
  joint(list) {
    const hit = find(list[0].gid), f = hit && forecast(hit.e, hit.m), ids = hit && idsOf(hit.e.tour, hit.m);
    if (!f) return null;
    const tests = list.map((l) => {
      const i = ids.indexOf(l.id), side = i ? (x) => [x[1], x[0]] : (x) => x, over = l.dir === 'over', sum = (d, get) => d.reduce((n, x) => n + get(side(x)), 0);
      const value = { win: (d) => Number(side(d.at(-1))[0] > side(d.at(-1))[1]), s1: (d) => Number(side(d[0])[0] > side(d[0])[1]), cl: (d) => Number(d.every((x) => side(x)[0] > side(x)[1])), gd: (d) => sum(d, (x) => x[0] - x[1]), gw: (d) => sum(d, (x) => x[0]), tg: (d) => sum(d, (x) => x[0] + x[1]), sw: (d) => sum(d, (x) => Number(x[0] > x[1])), st: (d) => d.length, tb: (d) => sum(d, (x) => Number(x[0] + x[1] === 13)) }[l.k];
      if (value) return (d) => (over ? value(d) >= l.n : value(d) <= l.n);
      return l.k === 'ace' ? (d) => { const c = f.acesIn(i, over ? l.n : l.n + 1, d.reduce((n, x) => n + x[0] + x[1], 0)); return over ? c : 1 - c; } : null;
    });
    if (tests.some((x) => !x)) return null;
    const { all, each } = f.joint(tests), flat = each.reduce((a, x) => a * x, 1);
    return flat > 0 ? all / flat : null;
  },
  face: (id) => { const n = facts(id.slice(0, 3)).value?.people.numbers.get(id); return n ? CIRCUIT.head(n) : null; },
  tonight(p) { const x = p && nextOf(p.id); return x && x.m.st !== 'post' ? { gid: gidOf(x.e, x.m), date: new Date(x.m.at), onair: x.m.st === 'in', text: `contre ${tail(x.m.p[1 - x.i][1])}` } : null; },
  next(p) {
    const x = nextOf(p.id, [0, 1, 2]);
    if (!x || x.m.st === 'post') return null;
    const [number, name] = x.m.p[1 - x.i], s = lineOf(x.m, x.i);
    return { date: x.m.at, home: true, opp: idsOf(x.e.tour, x.m)[1 - x.i], oppName: name, short: tail(name), onair: x.m.st === 'in', score: `${s.text}, ${state(x.m)}`, badge: avatar(face([number, name], x.e.tour)), them: x.e.tour === 'atp' ? 'contre lui' : 'contre elle' };
  },
  offer(p, bet) {
    const x = nextOf(p.id);
    if (!x) return null;
    const { e, m, i } = x, began = m.st !== 'pre' || late(m);
    if (began && inBet.blind(bet.stat)) return null;
    return { leg: { ...legOf(e, m, i, bet.stat, bet.n, bet.dir, oneOf(forecast(e, m), bet.stat, i, bet.n, bet.dir)), name: p.name }, started: began, gone: m.how === 'OFF' && 'Match reporté', text: `${began ? '' : `${dayWord(new Date(m.at))} `}contre ${tail(m.p[1 - i][1])}${e.tour === 'atp' && forecast(e, m)?.need === 3 ? ', en 5 sets' : ''}` };
  },
};
// Le match du jour d'un joueur (en cours, à venir, sinon terminé), ou le prochain qu'on connaît.
function nextOf(id, days = [0, 1]) {
  const tour = id.slice(0, 3), found = [];
  for (const off of days) for (const e of CIRCUIT.day(tour, off).value || []) for (const m of e.m) { const i = idsOf(tour, m)?.indexOf(id) ?? -1; if (i >= 0) found.push({ e, m, i, off }); }
  return found.find((x) => x.m.st === 'in') || found.find((x) => x.m.st === 'pre') || found.findLast((x) => !x.off) || null;
}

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
  const f = m.st === 'post' || m.how ? null : forecast(e, m, m.st === 'in'), w = f?.chance('win', 0, 1);
  const who = (i) => h('span', { class: `tm-p ${m.win != null && m.win !== i ? 'out' : ''}` }, avatar(face(m.p[i], e.tour)), h('b', null, m.p[i][1]), m.p[i][2] && h('small', { class: 'num' }, String(m.p[i][2])), f && m.st === 'pre' ? h('span', { class: `tm-odds num ${(i ? 1 - w : w) >= 0.5 ? 'fav' : ''}` }, percent(i ? 1 - w : w)) : h('span', { class: 'tm-sets num' }, sets(m, i)));
  return h('button', { type: 'button', class: 'item tm', 'data-k': `tm-${m.i}`, 'aria-label': `${m.p[0][1]} contre ${m.p[1][1]}, ${state(m)}`, onclick: () => open(e, m) },
    h('span', { class: 'tm-top' }, h('span', { class: m.st === 'in' ? 'onair' : null }, state(m)), h('span', null, f && m.st === 'in' ? [`${tail(m.p[w >= 0.5 ? 0 : 1][1])} `, h('b', { class: 'num', 'data-roll': '' }, percent(Math.max(w, 1 - w)))] : LONG[m.r] || '')), who(0), who(1));
}

/* ---------- Matchs du jour ---------- */
const turn = { in: 0, pre: 1, post: 2 };
function day() {
  const { value, error } = CIRCUIT.day(view.tour, view.off), date = CIRCUIT.localDay(view.off);
  const list = (value || []).map((e) => ({ ...e, m: [...e.m].sort((a, b) => turn[a.st] - turn[b.st] || (a.st === 'post' ? b.at - a.at : a.at - b.at)) }));
  const count = list.reduce((n, e) => n + e.m.length, 0), room = view.all || count <= 10 ? 1e3 : 8;
  let left = room;
  const blocks = list.map((e) => { const some = e.m.slice(0, Math.max(0, left)); left -= some.length; return some.length > 0 && h('div', { class: 'event', 'data-k': e.id }, h('h3', null, h('span', { class: `dot-s s-${e.surface}` }), `${e.name}, ${SURFACE[e.surface]}`), h('div', { class: 'list' }, some.map((m) => line(e, m)))); });
  const word = dateText(date, { weekday: 'long', day: 'numeric' });
  return h('section', { 'data-k': 'tennis-jour' }, h('h2', null, view.off ? `Matchs du ${word}` : 'Matchs du jour'),
    dayStrip(view.off, CIRCUIT.localDay, (off) => () => { Object.assign(view, { off, all: false }); render(); }),
    !value ? (error ? h('p', { class: 'note' }, 'Les matchs n\'ont pas pu être chargés, nouvel essai dans un instant.') : skeletonList(3)) : count ? blocks : nothing(),
    count > room && h('button', { type: 'button', class: 'more', 'data-k': 'tm-all', onclick: () => { view.all = true; render(); } }, `Voir les ${count} matchs`));
}
// Les paris les plus sûrs du jour, un par match. Calculés par petits paquets pour ne pas bloquer l'écran.
let lastTips = {}; // un match commence, la liste se recalcule : en attendant, on garde l'ancienne sans ce match
function tipsFor(tour, off) {
  const list = (CIRCUIT.day(tour, off).value || []).flatMap((e) => e.m.filter((m) => m.st === 'pre' && !m.how && !late(m)).map((m) => [e, m]));
  if (!list.length || !facts(tour).value) return list.length && !facts(tour).error ? undefined : null; // undefined : les fiches arrivent
  const box = live(`tennis-tips-${tour}-${CIRCUIT.code(CIRCUIT.localDay(off))}-${list.length}`, 9e5, async () => {
    const out = [];
    for (const [i, [e, m]] of list.entries()) { out.push(...tipsOf(e, m)); if (i % 6 === 5) await new Promise((r) => { setTimeout(r); }); }
    return out;
  });
  const kept = `${tour}|${off}`, ids = new Set(list.map(([, m]) => m.i));
  if (box.value) lastTips = { ...lastTips, [kept]: box.value };
  const all = box.value || (lastTips[kept] || []).filter((l) => ids.has(l.gid.split('-')[2]));
  const perMatch = (level) => { const seen = new Set(); return all.filter((l) => l.level === level).sort((a, b) => b.p - a.p).filter((l) => !seen.has(l.gid) && seen.add(l.gid)); };
  // Au bilan : seulement ce que le score permet de vérifier (pas les aces).
  if (box.value && !off) BILAN.keep(`tennis-${tour}`, CIRCUIT.localDay(0).toLocaleDateString('en-CA'), Object.fromEntries(Object.keys(CEILING).map((x) => [x, perMatch(Number(x)).filter((l) => !inBet.blind(l.k))])), CIRCUIT.day(tour, 0).value.every((e) => e.m.every((m) => m.st === 'pre')));
  return { box, all, perMatch };
}
const tipLine = (l, keep) => { const hit = find(l.gid); return PARIS.row(l, `${l.match}, ${hit?.m.sure ? hour(new Date(l.date)) : 'heure à venir'}`, () => hit && open(hit.e, hit.m, keep)); };
function tips() {
  const got = tipsFor(view.tour, view.off);
  if (!got) return null;
  const { box, all, perMatch } = got;
  const top = perMatch(view.level), shown = top.slice(0, view.tips ? 40 : 5);
  return h('section', { 'data-k': 'tennis-tips' }, h('h2', null, view.off ? 'Paris les plus probables' : 'Meilleurs paris du jour'), h('div', { class: 'card stack' }, riskSeg(),
    !box.value && !all.length ? skeletonList(3) : shown.length ? h('div', { class: 'picks' }, shown.map((l) => tipLine(l))) : h('p', { class: 'empty' }, 'Rien d\'assez probable à ce niveau.')),
    top.length > shown.length && h('button', { type: 'button', class: 'more', 'data-k': 'tips-more', onclick: () => { view.tips = true; render(); } }, `Afficher les ${top.length} paris`));
}
// Entre deux tournois : le programme à venir plutôt qu'un écran vide.
function nothing() {
  const next = CIRCUIT.coming(view.tour).value || [];
  return h('div', { class: 'card empty none' }, `Pas de match ${view.tour.toUpperCase()} ${view.off ? 'ce jour-là' : 'aujourd\'hui'}.`,
    next.length > 0 && h('div', { class: 'coming' }, h('b', null, 'Prochains tournois'), next.map((e) => h('span', null, h('span', { class: `dot-s s-${e.surface}` }), h('span', null, e.name), h('small', null, `${SURFACE[e.surface]}, ${dateText(new Date(e.from), { day: 'numeric', month: 'short' })}`)))));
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
    value.at && h('p', { class: 'note' }, `Classement du ${dateText(new Date(value.at), { day: 'numeric', month: 'long' })}.`));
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
// Les matchs passés des deux joueurs, avant ce jour.
async function pastOf(tour, players, at) {
  const people = await Promise.all(players.map(([number, name]) => SPORTS.tennis.person(tour, number, name)));
  return Promise.all(people.map(async (p) => ({ id: p?.id || null, games: p ? (await SPORTS.tennis.history(p.id)).filter((g) => g.date < at - 432e5) : [] })));
}
const winBar = (p, odds, text) => odds != null && h('div', { class: 'bd-win', role: 'img', 'aria-label': `Chance de gagner : ${p[0][1]} ${percent(odds)}, ${p[1][1]} ${percent(1 - odds)}` },
  h('b', { class: 'num' }, percent(odds)), h('span', { class: 'bd-bar' }, h('i', { style: `width:${100 * odds}%` })), h('b', { class: 'num' }, percent(1 - odds)), h('small', null, text));
const fiche = (e, m, box) => (box.value ? cards(e, m, box.value) : box.error ? [h('p', { class: 'empty' }, 'Les statistiques n\'ont pas pu être chargées, réessaie dans un instant.')] : [180, 240].map((px) => h('div', { class: 'ghost', style: `height:${px}px` })));
function open(e, m0, keep = false) {
  const { tour } = e, facts = live(`tennis-match-${m0.i}`, 9e5, () => pastOf(tour, m0.p, m0.at));
  const now = () => { for (const off of [view.off, 0]) { const m = CIRCUIT.day(tour, off).value?.flatMap((x) => x.m).find((x) => x.i === m0.i); if (m) return m; } return m0; };
  openSheet(`${tail(m0.p[0][1])} - ${tail(m0.p[1][1])}`, () => {
    const m = now(), odds = m.st === 'post' || m.how ? null : forecast(e, m, m.st === 'in')?.chance('win', 0, 1), box = stock.get(`tennis-match-${m0.i}`) || facts;
    const side = (i) => h('button', { type: 'button', class: 'bd-team', onclick: () => go(tour, m.p[i][0], m.p[i][1]) }, avatar(face(m.p[i], tour)), h('b', null, tail(m.p[i][1])), h('small', { class: 'num' }, m.p[i][2] ? `tête de série ${m.p[i][2]}` : '\u00a0'));
    const board = h('header', { class: 'board tennis', style: `--a:${deep(color(tour))};--b:${deep(TINT[e.surface])}` },
      h('p', { class: `bd-state ${m.st === 'in' ? 'onair' : ''}` }, m.st === 'pre' && m.sure && !late(m) ? `${dayWord(new Date(m.at))} ${hour(new Date(m.at))}` : state(m)),
      h('div', { class: 'bd-main' }, side(0), h('div', { class: 'bd-mid' }, m.s.length ? h('div', { class: 'bd-sets num' }, h('span', null, sets(m, 0)), h('span', null, sets(m, 1))) : h('b', { class: 'bd-num' }, 'vs')), side(1)),
      winBar(m.p, odds, m.st === 'in' ? 'Chance de gagner en direct, estimée' : 'Chance de gagner, estimée'),
      h('p', { class: 'bd-line' }, [e.name, LONG[m.r], SURFACE[e.surface]].filter(Boolean).join(', ')));
    const list = [PARIS.on(gidOf(e, m0)), ...fiche(e, m, box)].filter(Boolean);
    return [board, jumps(list), ...list];
  }, { tall: true, kind: 'game', keep });
}
/* ---------- Pour l'accueil de l'appli (voir accueil.js) ---------- */
const TOURS = ['atp', 'wta'];
// Un match en carte, comme dans les autres sports.
function card(e, m) {
  const f = m.st === 'post' || m.how ? null : forecast(e, m, m.st === 'in'), w = f?.chance('win', 0, 1), won = [0, 1].map((i) => m.s.filter((x) => PRONO.over(x) && x[i] > x[1 - i]).length);
  const side = (i) => h('span', { class: 'g-side' }, avatar(face(m.p[i], e.tour)), h('b', null, tail(m.p[i][1])), h('small', null, m.p[i][2] ? `n° ${m.p[i][2]}` : '\u00a0'));
  const middle = m.st === 'pre' ? [h('b', { class: 'num' }, state(m)), w != null && h('small', { class: 'num' }, `${tail(m.p[w >= 0.5 ? 0 : 1][1]).slice(0, 9)} ${percent(Math.max(w, 1 - w))}`)] : [h('b', { class: 'num' }, `${won[0]} - ${won[1]}`), h('small', { class: m.st === 'in' ? 'onair' : null }, state(m))];
  return h('button', { type: 'button', class: 'game g-tennis', style: `--a:${deep(color(e.tour))};--b:${deep(TINT[e.surface] || '5b6170')}`, 'data-k': `tc-${m.i}`, 'aria-label': `${m.p[0][1]} contre ${m.p[1][1]}, ${state(m)}`, onclick: () => open(e, m) },
    side(0), h('span', { class: 'g-mid' }, middle), side(1), h('span', { class: 'g-more' }, m.st === 'pre' ? 'Voir l\'analyse' : 'Voir le match', chevron()));
}
const desk = {
  count() {
    const days = TOURS.map((t) => { const box = stock.get(`tennis-jour-${t}-${CIRCUIT.code(CIRCUIT.localDay(0))}`); if (!box?.value || Date.now() - box.at > 3e5) CIRCUIT.day(t, 0); return box?.value; });
    if (days.every((x) => !x)) return null;
    const all = days.flatMap((x) => x || []).flatMap((e) => e.m);
    return { all: all.length, live: all.filter((m) => m.st === 'in').length, late: false };
  },
  games() {
    const days = TOURS.map((t) => CIRCUIT.day(t, 0));
    if (days.every((b) => !b.value)) return days.every((b) => b.error) ? [] : null;
    const seed = (p) => Number(p[2]) || 40; // les têtes de série d'abord
    return days.flatMap((b) => b.value || []).flatMap((e) => e.m.filter((m) => m.how !== 'OFF').map((m) => ({ state: m.st, at: Number(m.at), rank: -seed(m.p[0]) - seed(m.p[1]), el: () => card(e, m) })));
  },
  picks(level) {
    const days = TOURS.map((t) => CIRCUIT.day(t, 0));
    if (days.every((b) => !b.value)) return days.every((b) => b.error) ? null : undefined;
    const got = TOURS.map((t) => tipsFor(t, 0)), list = got.filter(Boolean);
    if (!list.length) return got.includes(undefined) ? undefined : null;
    return { done: list.filter((x) => x.box.value || x.all.length).length, total: got.filter((x) => x !== null).length, failed: 0, list: list.flatMap((x) => x.perMatch(level)).sort((a, b) => b.p - a.p).map((leg) => ({ leg, el: (again) => tipLine(leg, Boolean(again)) })) };
  },
};
/* ---------- Duel imaginaire : deux joueurs, une surface ---------- */
const TINT = { H: '2566ad', C: 'b4501f', G: '3b7a2c' };
const duel = { tour: 'atp', p: [], surface: 'H', five: false, at: 0 };
// first : [numéro ESPN, nom] du joueur dont on vient. L'autre place revient au mieux classé.
async function openDuel(tour = view.tour, first = null) {
  facts(tour);
  const top = await CIRCUIT.ranks(tour).then((r) => r.rows.map((x) => [x.e, x.name]), () => []);
  if (first || duel.tour !== tour || duel.p.length < 2) Object.assign(duel, { tour, five: false, p: first ? [first, top.find((x) => x[0] !== first[0])] : top.slice(0, 2) });
  duel.at = Date.now();
  if (!duel.p[0] || !duel.p[1]) { toast('Le classement n\'a pas pu être chargé, réessaie dans un instant'); return; }
  const choose = (i) => () => openFinder({ sport: 'tennis', title: 'Choisis un joueur', test: (p) => p.id.startsWith(`${tour}:`), list: top.slice(0, 30).map(([e, name], k) => ({ ...face([e, name], tour), number: e, team: `${k + 1}${k ? 'e' : tour === 'atp' ? 'er' : 're'} mondial${tour === 'atp' ? '' : 'e'}` })),
    run(p) {
      const { numbers } = facts(tour).value?.people || { numbers: new Map() }, number = p.number || numbers.get(p.id) || `x-${p.id}`;
      if (!numbers.has(`${tour}|${number}`) && p.id) numbers.set(`${tour}|${number}`, p.id);
      if (duel.p[1 - i][0] === number) duel.p.reverse(); else duel.p[i] = [number, p.name];
      redraw();
    } });
  openSheet('Duel', () => {
    const { p, surface, five } = duel, list = [], e = { id: 'duel', tour, name: '', surface, comp: five ? 'G' : 'I' }, m = { i: `duel${p[0][0]}x${p[1][0]}${surface}${five ? 5 : 3}`, p, at: duel.at, st: 'pre', how: null, sure: false, s: [], win: null, r: null };
    const box = live(`tennis-match-duel-${tour}-${p[0][0]}-${p[1][0]}`, 9e5, () => pastOf(tour, p, duel.at)), odds = forecast(e, m)?.chance('win', 0, 1);
    const side = (i) => h('button', { type: 'button', class: 'bd-team', 'data-k': `duel-${i}`, 'aria-label': `${p[i][1]}, changer de joueur`, onclick: choose(i) }, avatar(face(p[i], tour)), h('b', null, tail(p[i][1])), h('small', { class: 'swap' }, 'Changer'));
    list.push(...fiche(e, m, box).filter(Boolean));
    return [h('header', { class: 'board tennis', style: `--a:${deep(color(tour))};--b:${deep(TINT[surface])}` }, h('p', { class: 'bd-state' }, 'Duel imaginaire'),
      h('div', { class: 'bd-main' }, side(0), h('div', { class: 'bd-mid' }, h('b', { class: 'bd-num' }, 'vs')), side(1)), winBar(p, odds, 'Chance de gagner, estimée')),
    seg('Surface', [['H', 'Dur'], ['C', 'Terre'], ['G', 'Gazon']], surface, (v) => { duel.surface = v; redraw(); }),
    tour === 'atp' && seg('Format', [[false, '2 sets gagnants'], [true, '3 sets gagnants']], five, (v) => { duel.five = v; redraw(); }),
    jumps(list), ...list].filter(Boolean);
  }, { tall: true, kind: 'game' });
}
// L'entrée de la page d'accueil.
const duelCard = () => h('section', { 'data-k': 'duel' }, h('div', { class: 'list' }, h('button', { type: 'button', class: 'item', onclick: () => openDuel(view.tour) }, h('span', { class: 'glyph' }, icon('tennis')), h('span', { class: 'txt' }, h('b', null, 'Comparer deux joueurs'), h('small', null, 'Qui gagnerait, sur quelle surface')), chevron())));

/* Handicap en jeux. n = l'écart minimum : 4 = handicap −3,5 ; −3 = handicap +3,5, qui revient à « 3 jeux d'avance ou moins » pour l'autre joueur. */
function gapCard(e, m, f, names) {
  const who = view.gap?.m === m.i ? view.gap.i : Number(f.p < 0.5), foe = 1 - who;
  const list = Array.from({ length: 22 }, (_, i) => i - 9).filter((n) => n < 0 || n > 1).map((n) => (n > 0 ? [n, legOf(e, m, who, 'gd', n, 'over', f.chance('gd', who, n))] : [n, legOf(e, m, foe, 'gd', -n, 'under', 1 - f.chance('gd', foe, 1 - n))])).filter(([, l]) => l.p >= 0.08 && l.p <= 0.93);
  return h('section', { class: 'card stack', 'data-k': 'gap' }, h('h2', null, 'Handicap en jeux'),
    seg('Handicap pour', names.map((x, i) => [i, x]), who, (i) => { view.gap = { m: m.i, i }; redraw(); }),
    h('div', { class: 'scrollx ladder', role: 'group', 'aria-label': 'Chance à chaque handicap', 'data-rail': `gap-${who}` }, list.map(([n, leg]) => h('button', { type: 'button', class: 'rung', 'data-k': `gap-${who}-${n}`, disabled: /^duel/.test(m.i), 'aria-pressed': String(PARIS.has(leg)), 'aria-label': `${names[who]}, handicap ${PARIS.edge(n)}, ${percent(leg.p)}, ajouter au ticket`, onclick: () => PARIS.toggle(leg) },
      h('b', { class: 'num' }, PARIS.edge(n)), h('small', null, percent(leg.p)), track(leg.p * 100)))),
    explain(`Handicap −3,5 : ${names[who]} doit gagner au moins 4 jeux de plus que l'autre sur tout le match. +3,5 : l'autre peut avoir 3 jeux d'avance, pas plus. Vérifié sur 3 125 matchs : 35 % annoncé, 34 % en vrai.`));
}
// Ce que le site attend du match, et les paris qui vont avec.
function outlook(e, m, both) {
  if (m.st === 'post' || m.how === 'OFF') return [];
  const f = forecast(e, m);
  if (!f) return idsOf(e.tour, m) ? [h('p', { class: 'note' }, 'Pas de pronostic : un des deux joueurs n\'a pas assez de matchs sur le circuit.')] : [];
  const names = m.p.map((p) => tail(p[1])), list = best(tipsOf(e, m), view.level, 7), aces = f.aces(), scores = [...f.law().sets].map(([k, p]) => ({ x: k >> 2, y: k % 4, p })).sort((a, b) => b.p - a.p).slice(0, 4);
  const past = (l) => { // sur ses derniers matchs où la stat est connue
    if (l.k === 'tg') return `${dec(f.games())} attendus`;
    const st = SPORTS.tennis.stats[l.k], long = (g) => (e.tour === 'atp' && g.comp === 'G') === (f.need === 3); // même format : 3 ou 5 sets
    const games = (both.find((x) => x.id === l.id)?.games || []).filter(long).map(st.get).filter((v) => v != null).slice(-20), ok = games.filter((v) => (l.dir === 'over' ? v >= l.n : v <= l.n)).length;
    return games.length > 4 && !SHARED.has(l.k) ? `Passé ${ok} fois sur ${games.length}${f.need === 3 ? ' en Grand Chelem' : ''}` : l.match;
  };
  const go2 = (l) => () => { const i = idsOf(e.tour, m).indexOf(l.id); go(e.tour, m.p[i][0], m.p[i][1], { stat: l.k, n: l.n, dir: l.dir }); };
  const fact = (k, v) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v));
  return [
    h('section', { class: 'card stack', 'data-k': 'tips' }, h('h2', null, m.st === 'in' ? 'Paris proposés avant le match' : 'Paris les plus probables'), riskSeg(),
      list.length ? (m.st === 'in' ? h('div', { class: 'b-detail' }, list.filter((l) => !inBet.blind(l.k)).map((l) => PARIS.legLine(l, go2(l), true))) : h('div', { class: 'picks' }, list.map((l) => PARIS.row(l, past(l), go2(l))))) : h('p', { class: 'empty' }, 'Rien d\'assez probable à ce niveau.')),
    m.st === 'pre' && h('section', { class: 'card stack', 'data-k': 'outlook' }, h('h2', null, 'Le match attendu'),
      h('dl', { class: 'facts' }, fact('Jeux', dec(f.games())), fact('Tie-break', percent(f.chance('tb', 0, 1))), fact(f.need === 3 ? '5 sets' : '3 sets', percent(f.chance('st', 0, 2 * f.need - 1)))),
      h('div', { class: 'scores' }, scores.map(({ x, y, p }) => h('div', { 'data-k': `${x}-${y}` }, h('span', null, `${names[x > y ? 0 : 1]} ${Math.max(x, y)}-${Math.min(x, y)}`), h('b', { class: 'num' }, percent(p)), track(100 * p)))),
      aces.every((x) => x != null) && h('p', { class: 'note' }, `Aces attendus : ${names[0]} ${dec(aces[0])}, ${names[1]} ${dec(aces[1])}.`),
      explain('Quand le site annonce 75 %, ça arrive environ 3 fois sur 4. Vérifié sur plus de 20 000 matchs depuis 2023. Calculé avec les résultats, la surface, le classement et la qualité de service.')),
    m.st === 'pre' && gapCard(e, m, f, names),
  ].filter(Boolean);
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
    ...outlook(e, m, [a, b]),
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

return { home: (fallback) => [h('div', { class: 'tour-seg', 'data-k': 'circuit' }, seg('Circuit', [['atp', 'Hommes'], ['wta', 'Femmes']], view.tour, setTour, 'plain')), PARIS.now('tennis'), day(), tips(), duelCard(), BILAN.card(`tennis-${view.tour}`, view.level, 'tennis'), ranks(fallback)], tour: () => view.tour, inBet, forget, openDuel, desk };
})();
