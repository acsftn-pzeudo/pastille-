'use strict';
/* Classement d'une ligue et fiche d'une équipe : forme, résultats, matchs à venir, effectif.
   E : les outils de ligue.js, et C.places / C.cols : l'ordre et les colonnes propres à la ligue. Au football, un classement par championnat : C.own. */
function teamPages(E) {
const { key, label, C, book } = E, { own } = C;
const line = (e, n) => e.stats.find((x) => x.name === n);

/* ---------- Classement ---------- */
const HALF = { Eastern: 'Est', Western: 'Ouest' };
// « W3 » devient « 3 V », « L9 » « 9 D ».
const run = (t) => { const [, way, n] = /^(W|L|OT\w*)(\d+)$/.exec(t) || []; return n ? `${n} ${way === 'W' ? 'V' : 'D'}` : '–'; };
const table = () => (own ? own.table() : live(`${key}-classement`, 9e5, () => disk.use(`${key}-classement`, 9e5, async () => {
  const [data, teams] = await Promise.all([getJSON(`https://site.web.api.espn.com/apis/v2/sports/${E.path}/standings?level=3`), book()]);
  return data.children.map((half) => ({
    name: HALF[half.name.split(' ')[0]] || half.name,
    rows: half.children.flatMap((d) => d.standings.entries.map((e) => {
      const v = (n) => line(e, n)?.value ?? 0, t = (n) => line(e, n)?.displayValue || '–', n = v('gamesPlayed') || v('wins') + v('losses');
      return { ...teams.find((x) => x.id === e.team.id), div: d.name.split(' ')[0], n, w: v('wins'), l: v('losses'), otl: v('otLosses'), pts: v('points'), rw: v('regWins'), seed: v('playoffSeed'), ten: t('Last Ten Games').split(',')[0], run: run(t('streak')), home: t('Home'), road: t('Road'), us: v('pointsFor') / (n || 1), them: v('pointsAgainst') / (n || 1) };
    })).filter((r) => r.id).sort(C.better).map((r, i) => ({ ...r, rank: i + 1 })),
  }));
})));
const rowOf = (id) => { if (own) return own.rowOf(id); for (const half of table().value || []) { const r = half.rows.find((x) => x.id === id); if (r) return { ...r, half: half.name }; } return null; };
const inside = (name) => (/^Groupe/.test(name) ? `du ${name.replace('G', 'g')}` : /^(?:Est|Ouest)$/.test(name) ? `à l'${name}` : /^[AEÉIOU]/.test(name) ? `d'${name}` : `de ${name}`);
const place = (r) => `${E.nth(r.rank).replace('le', '1er')} ${own ? inside(r.half) : `à l'${r.half}`}`;

let half = 0;
const tableRow = (r) => h('button', { type: 'button', class: 'item', 'data-k': `rk-${r.id}`, 'aria-label': `${r.rank}. ${r.full}, ${C.cols.map(([t, get]) => `${t} ${get(r)}`).join(', ')}`, onclick: () => openTeam(r, { keep: true }) },
  h('span', { class: 'rank num' }, String(r.rank)), E.teamBadge(r), h('span', { class: 'txt' }, h('b', null, r.name)), C.cols.map(([, get], i) => h('span', { class: `bx num ${i ? '' : 'main'}` }, get(r))));
const tableParts = (parts) => [...parts.filter(([, rows]) => rows.length).map(([title, rows], i) => h('div', { class: `list boxscore table ${own ? 'slim' : ''}`, 'data-k': `t-${i}-${title}` },
  h('div', { class: 'bx-head', 'aria-hidden': 'true' }, h('span', null, title), C.cols.map(([t]) => h('span', null, i ? '' : t))), rows.map(tableRow))), h('p', { class: 'note' }, C.tableNote)];
const noTable = (box) => (box.error ? h('p', { class: 'empty' }, 'Le classement n\'a pas pu être chargé, nouvel essai dans un instant.') : skeletonList(9));
function openTable() {
  if (own) { openLeague(own.champ(), 'table'); return; }
  openSheet(`Classement ${label}`, () => {
    const box = table(), all = box.value;
    if (!all) return noTable(box);
    half = Math.min(half, all.length - 1);
    return [seg('Conférence', all.map((x, i) => [i, x.name]), half, (v) => { half = v; redraw(); }), ...tableParts(C.places(all[half].rows))];
  }, { tall: true, kind: 'table' });
}

/* ---------- Un championnat de football : ses matchs, son classement, ses buteurs ---------- */
let part = 'matchs', longer = false;
function openLeague(lg, first = 'matchs', { keep = false, back = null } = {}) {
  own.setChamp(lg);
  part = back?.part || first;
  longer = back?.longer || false;
  const open = E.opener((top) => openLeague(own.champ(), 'matchs', { back: { part, longer, top } }));
  openSheet(own.cupName(lg), () => {
    const now = own.champ(), tabs = [['matchs', 'Matchs'], ...(own.ranked(now) ? [['table', 'Classement']] : []), ['buts', 'Buteurs']], on = tabs.some(([k]) => k === part) ? part : 'matchs';
    $('sheet-title').textContent = own.cupName(now);
    return [own.picker(), seg('Voir', tabs, on, (v) => { part = v; redraw(); }), ...(on === 'table' ? leagueTable() : on === 'buts' ? leagueGoals(now, open) : leagueDays(now))];
  }, { tall: true, kind: 'table', keep });
  const rail = $('sheet-body').querySelector('[data-rail="champs"]'), chip = rail.querySelector('[aria-pressed="true"]');
  rail.scrollLeft = chip.offsetLeft - rail.offsetLeft - (rail.clientWidth - chip.offsetWidth) / 2; // la ligue ouverte, au milieu de la rangée
  if (back) $('sheet-body').scrollTop = back.top;
}
function leagueTable() {
  const box = table(), all = box.value;
  if (!all) return [noTable(box)];
  const fresh = all.every((x) => x.rows.every((r) => !r.n));
  return [fresh && h('p', { class: 'note' }, 'La nouvelle saison n\'a pas encore commencé.'), ...tableParts(all.flatMap((x) => C.places(x.rows, all.length > 1 && x.name)))].filter(Boolean);
}
function leagueGoals(lg, open) {
  const { value, error } = own.scorers(lg);
  if (!value) return [error ? h('p', { class: 'empty' }, 'Les buteurs n\'ont pas pu être chargés, nouvel essai dans un instant.') : skeletonList(8)];
  const list = (title, k, one, many) => value[k].length > 0 && h('section', { 'data-k': `top-${k}` }, h('h3', null, title), h('div', { class: 'list' }, value[k].map((p) => personRow({ ...p, s: key }, bits([p.team, `${p.games} match${p.games > 1 ? 's' : ''}`]), () => open(p, k, 1, 'over'), h('span', { class: 'val num', 'aria-label': `${p.value} ${p.value > 1 ? many : one}` }, String(p.value))))));
  const parts = [list('Meilleurs buteurs', 'g', 'but', 'buts'), list('Meilleurs passeurs', 'a', 'passe décisive', 'passes décisives')].filter(Boolean);
  return parts.length ? parts : [h('p', { class: 'empty' }, 'Pas encore de buteurs pour cette compétition.')];
}
// Les matchs, jour par jour : ceux qui viennent, puis les derniers résultats.
function leagueDays(lg) {
  const { ready, error, next, past } = own.leagueGames(lg);
  if (!ready) return [error ? h('p', { class: 'empty' }, 'Les matchs n\'ont pas pu être chargés, nouvel essai dans un instant.') : skeletonList(6)];
  const byDay = (list, most) => { // des journées entières, jusqu'à « most » matchs environ
    const days = new Map();
    for (const g of list) { const name = dayWord(g.date).replace('Ce soir', 'Aujourd\'hui'); if (!days.has(name) && total(days) >= most) break; days.set(name, [...(days.get(name) || []), g]); }
    return [...days].map(([name, some]) => h('div', { class: 'cup', 'data-k': `d-${name}` }, h('h3', null, name), h('div', { class: 'minis' }, some.sort((a, b) => a.date - b.date).map((g) => E.gameCard(g, true, true)))));
  };
  const total = (days) => [...days.values()].reduce((a, l) => a + l.length, 0), soon = byDay(next, longer ? 60 : 9);
  return [
    next.length > 0 ? h('section', { 'data-k': 'next' }, h('h2', null, 'Prochains matchs'), soon, !longer && next.length > 9 && h('button', { type: 'button', class: 'more', 'data-k': 'longer', onclick: () => { longer = true; redraw(); } }, 'Voir la suite')) : h('p', { class: 'card empty none' }, 'Pas de match annoncé pour l\'instant.'),
    past.length > 0 && h('section', { 'data-k': 'past' }, h('h2', null, 'Derniers résultats'), byDay(past, 8)),
  ].filter(Boolean);
}
// L'accueil : les championnats d'abord, même quand ils sont en pause, avec la date de leur prochaine journée.
function cups() {
  const one = (lg, i) => { const s = own.stateOf(lg, i < 5), land = own.landOf(lg); return h('button', { type: 'button', class: 'head league', 'data-k': `lg-${lg}`, 'aria-label': [own.cupName(lg), land, s?.text].filter(Boolean).join(', '), onclick: () => openLeague(lg) },
    h('span', { class: 'round-crest' }, own.mark(lg)), h('span', null, own.cupName(lg), h('small', { class: s?.on ? 'onair' : null }, s?.text || land || 'Coupe d\'Europe'))); };
  return h('section', { 'data-k': 'cups' }, h('div', { class: 'line head-line' }, h('h2', null, 'Championnats'), h('button', { type: 'button', class: 'link', 'data-k': 'all-cups', onclick: openCups }, 'Tout voir')),
    h('div', { class: 'scrollx heads', 'data-rail': 'leagues' }, own.rail.map(one)));
}
// Toutes les compétitions, celles qui jouent aujourd'hui en premier.
function openCups() {
  openSheet('Toutes les compétitions', () => {
    const today = [...new Set((E.day().value || []).filter((g) => g.state !== 'pre' || !g.note).map((g) => g.lg))];
    const row = (lg) => { const s = own.stateOf(lg); return h('button', { type: 'button', class: 'item', 'data-k': `all-${lg}`, onclick: () => openLeague(lg, 'matchs', { keep: true }) }, own.mark(lg), h('span', { class: 'txt' }, h('b', null, own.cupName(lg)), own.landOf(lg) && h('small', null, own.landOf(lg))), s && h('span', { class: `tag calm ${s.on ? 'onair' : ''}` }, s.text), chevron()); };
    const block = (title, list, i) => list.length > 0 && h('section', { 'data-k': `cg-${i}` }, h('h3', null, title), h('div', { class: 'list' }, list.map(row)));
    return [block('Jouent aujourd\'hui', own.order(today), 'now'), ...own.groups.map(([title, list], i) => block(title, list, i))].filter(Boolean);
  }, { tall: true, kind: 'cups' });
}

/* ---------- Fiche d'une équipe ---------- */
const season = (t) => live(`${key}-saison-${t.id}`, 6e5, async () => {
  const [data, teams] = await Promise.all([E.schedule(t.id), book()]);
  return data.events.map((e) => E.gameFrom(e, teams)).filter(Boolean);
});
// Série en cours, du plus ancien au plus récent. Comptée sur les matchs joués : le classement officiel oublie la finale de la Coupe NBA.
const inRow = (list) => { let n = 0; while (n < list.length && list.at(-1 - n) === list.at(-1)) n += 1; return n; };
// Une équipe : « us » contre « them » dans un match, et ce que ça a donné (V, N ou D).
const sidesOf = (g, id) => (g.home.id === id ? [g.home, g.away] : [g.away, g.home]);
const issue = (g, id) => { const [us, them] = sidesOf(g, id), w = us.won != null && us.score === them.score ? (us.won ? 1 : them.won ? -1 : 0) : us.score - them.score; return w > 0 ? 'V' : w < 0 ? 'D' : 'N'; };
const TONE = { V: 'ok', N: 'off', D: 'ko' }, WORD = { V: 'victoire', N: 'match nul', D: 'défaite' };
const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const shortDay = (d) => dateText(d, { weekday: 'short', day: 'numeric', month: 'short' });

let tab = 'matchs', every = false;
function openTeam(t, { keep = false, back = null } = {}) {
  tab = back?.tab || 'matchs';
  every = back?.every || false;
  const open = E.opener((top) => openTeam(t, { back: { tab, every, top } }));
  openSheet(t.full || t.name, () => {
    const r = rowOf(t.id);
    const banner = h('header', { class: 'board solo', style: `--a:${deep(t.color)};--b:${deep(t.color)}` }, E.teamBadge(t, true),
      h('div', null, h('b', null, t.full || t.name), h('p', { class: 'num' }, r ? `${C.record(r)}, ${place(r)}` : ' ')));
    const mine = { s: key, id: t.id, abbr: t.abbr, name: t.name, full: t.full || r?.full || t.name, color: t.color, ...(t.flag && { flag: t.flag }) }, on = myTeams().some((x) => sameTeam(x, mine));
    const page = (...parts) => [banner, h('div', { class: 'team-line' }, seg('Voir', [['matchs', 'Matchs'], ['joueurs', 'Joueurs']], tab, (v) => { tab = v; redraw(); }),
      h('button', { type: 'button', class: 'star', 'data-k': 'follow-team', 'aria-label': on ? 'Équipe suivie' : 'Suivre cette équipe', 'aria-pressed': String(on), onclick: () => toggleTeam(mine) }, icon('star'), h('span', null, on ? 'Suivie' : 'Suivre'))), ...parts.flat(2)];
    return page(tab === 'joueurs' ? E.people(t, open) : gamesTab(t, r));
  }, { tall: true, kind: 'team', keep });
  if (back) $('sheet-body').scrollTop = back.top;
}

function gamesTab(t, r) {
  const box = season(t);
  if (!box.value) return box.error ? [h('p', { class: 'empty' }, 'Les matchs n\'ont pas pu être chargés, nouvel essai dans un instant.')] : [h('div', { class: 'card ghost', style: 'height:120px' }), skeletonList(6)];
  const today = (g) => E.findGame(g.id) || g, all = box.value.map(today);
  const past = all.filter((g) => g.done || (g.state === 'post' && !/Reporté|Annulé/.test(g.note))).reverse(), next = all.filter((g) => g.state !== 'post' && (g.state === 'in' || g.date > Date.now() - 36e5));
  const mine = (g) => sidesOf(g, t.id), won = (g) => issue(g, t.id);
  const versus = (g) => `${g.home.id === t.id ? 'vs' : '@'} ${mine(g)[1].name}`;
  const row = (g) => { const [us, them] = mine(g), on = g.state !== 'pre';
    return h('button', { type: 'button', class: 'item', 'data-k': `sg-${g.id}`, 'aria-label': `${versus(g)}, ${on ? `${us.score} à ${them.score}, ${g.state === 'in' ? g.note : WORD[won(g)]}` : `${dayWord(g.date)} ${hour(g.date)}`}`, onclick: () => E.openGame(g, null, true) },
      E.teamBadge(them), h('span', { class: 'txt' }, h('b', null, versus(g)), h('small', { class: g.state === 'in' ? 'onair' : null }, bits([g.state === 'in' ? g.note : on ? `${shortDay(g.date)}${/prol|t\.a\.b/.test(g.note) ? g.note.replace('Terminé', '') : ''}` : shortDay(g.date), g.cup]))),
      h('span', { class: 'val num' }, on ? `${us.score} - ${them.score}` : g.note || hour(g.date)), g.state === 'post' && h('i', { class: `bead ${TONE[won(g)]}`, 'aria-hidden': 'true' }, won(g))); };
  const fact = (k, v) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v)), last = past.slice(0, 10);
  const tally = (home) => { const list = past.filter((g) => (g.home.id === t.id) === home).map(won); return list.length ? ['V', 'N', 'D'].map((x) => list.filter((y) => y === x).length + x).join(' ') : '–'; };
  const line = (title, list) => { const us = mean(list.map((g) => mine(g)[0].score)), them = mean(list.map((g) => mine(g)[1].score)); return h('div', { role: 'row' }, h('span', { role: 'rowheader' }, title), [us, them, us + them].map((v) => h('b', { role: 'cell', class: 'num' }, dec(v)))); };
  return [
    last.length > 0 && h('section', { class: 'card stack', 'data-k': 'form' }, h('h2', null, last.length < 10 ? 'Derniers matchs' : 'Les 10 derniers matchs'),
      h('span', { class: 'beads', role: 'img', 'aria-label': `Du plus ancien au plus récent : ${[...last].reverse().map((g) => WORD[won(g)]).join(', ')}` }, [...last].reverse().map((g) => h('i', { class: `bead ${TONE[won(g)]}` }, won(g)))),
      (r || own) && h('dl', { class: 'facts' }, fact('Domicile', own ? tally(true) : r.home), fact('Extérieur', own ? tally(false) : r.road), fact('Série', last.length ? `${inRow(past.map(won).reverse())} ${won(past[0])}` : '–'))),
    past.length > 0 && h('section', { class: 'card stack', 'data-k': 'means' }, h('h2', null, `${C.unit} par match`),
      h('div', { class: 'grid4', role: 'table' }, h('div', { role: 'row' }, h('span', { role: 'columnheader' }), ['Marqués', 'Encaissés', 'Total'].map((x) => h('small', { role: 'columnheader' }, x))),
        line('Saison', past), past.length > 14 && line('10 derniers', last), ['Domicile', 'Extérieur'].map((x, i) => { const list = past.filter((g) => (g.home.id === t.id) === !i); return list.length > 4 && line(x, list); })),
      h('p', { class: 'note' }, `Pratique pour juger le total de ${C.unit.toLowerCase()} proposé par ton site de paris.`)),
    next.length > 0 && h('section', { 'data-k': 'soon' }, h('h3', null, 'À venir'), h('div', { class: 'list' }, next.slice(0, 4).map(row))),
    past.length > 0 && h('section', { 'data-k': 'past' }, h('h3', null, 'Résultats'), h('div', { class: 'list' }, (every ? past : last).map(row)),
      past.length > 10 && !every && h('button', { type: 'button', class: 'more', 'data-k': 'every', onclick: () => { every = true; redraw(); } }, `Voir les ${past.length} matchs de la saison`)),
    !past.length && !next.length && h('p', { class: 'empty' }, 'Le calendrier de la saison n\'est pas encore connu.'),
  ].filter(Boolean);
}

/* ---------- Une équipe suivie : sa carte dans les Suivis ---------- */
function card(t) {
  const r = rowOf(t.id), box = season(t), plays = (g) => (g.home.id === t.id || g.away.id === t.id) && !(g.state === 'pre' && g.note);
  const sides = (g) => sidesOf(g, t.id), won = (g) => issue(g, t.id);
  const all = (box.value || []).map((g) => E.findGame(g.id) || g), past = all.filter((g) => g.done || (g.state === 'post' && !/Reporté|Annulé/.test(g.note))), ten = past.slice(-10);
  const g = E.day().value?.find((x) => plays(x) && x.state !== 'post') || E.soon()?.find((x) => plays(x) && x.state !== 'post') || all.find((x) => plays(x) && x.state === 'pre' && x.date > Date.now() - 36e5);
  const text = g && (() => { const [us, them] = sides(g), foe = `${us === g.home ? 'vs' : '@'} ${them.name}`; return g.state === 'in' ? `${us.score} - ${them.score} ${foe}` : `${dayWord(g.date)} ${hour(g.date)} ${foe}`; })();
  const n = inRow(past.map(won)), end = g?.state !== 'in' && past.at(-1), [mine, foe] = end ? sides(end) : [];
  const end1 = past.length > 0 && won(past.at(-1)), word = n > 1 ? { V: 'victoires', N: 'matchs nuls', D: 'défaites' }[end1] : WORD[end1];
  return h('button', { type: 'button', class: 'card f-card', onclick: () => openTeam(t) },
    h('span', { class: 'f-top' }, E.teamBadge(t), h('span', { class: 'txt' }, h('b', null, t.full), h('small', null, r ? `${C.record(r)}, ${place(r)}` : E.title)), h('span', { class: 'val' }, ten.length ? `${ten.filter((x) => won(x) === 'V').length}/${ten.length}` : '')),
    end && isFresh(end.date) && freshLine(end.date, `${mine === end.home ? 'vs' : '@'} ${foe.name}`, { V: 'good', D: 'bad' }[won(end)] || '', `${mine.score} - ${foe.score}`),
    box.value ? ten.length > 0 && h('span', { class: 'beads' }, ten.map((x) => h('i', { class: `bead ${TONE[won(x)]}` }, won(x)))) : box.error ? h('span', { class: 'note' }, 'Chargement impossible, nouvel essai dans un instant') : h('span', { class: 'beads' }, Array.from({ length: 10 }, () => h('i', { class: 'bead wait' }))),
    (n > 0 || g) && h('span', { class: 'f-foot' }, n > 0 && h('span', { class: { V: 'good', D: 'bad' }[end1] || null }, `Série : ${n} ${word}`), g && h('span', { class: g.state === 'in' ? 'onair' : null }, text)));
}

/* ---------- Accueil et recherche ---------- */
// Les équipes dans l'ordre du classement, les deux conférences mêlées.
function strip() {
  const all = table().value;
  if (!all && !own) return null;
  const list = (all || []).flatMap((x) => x.rows).sort((a, b) => a.rank - b.rank);
  return h('section', { 'data-k': 'teams' }, h('div', { class: 'line head-line' }, h('h2', null, 'Équipes'), h('button', { type: 'button', class: 'link', 'data-k': 'table', onclick: openTable }, 'Classement')), own && own.picker(),
    h('div', { class: 'scrollx heads', 'data-rail': 'teams' }, list.map((r) => h('button', { type: 'button', class: 'head', 'data-k': `team-${r.id}`, 'aria-label': `${r.full}, ${place({ ...r, half: all.find((x) => x.rows.includes(r)).name })}`, onclick: () => openTeam(r) }, h('span', { class: 'round-crest' }, E.teamBadge(r)), h('span', null, r.name)))));
}
// « lakers », « los angeles », « LAL », et les villes à la française (« philadelphie »).
async function squads(name) {
  const q = plain(name), near = q.length > 6 ? q.slice(0, -1) : q;
  const found = (await (own?.everyone || book)()).filter((t) => { const full = plain(t.full); return t.abbr.toLowerCase() === q || full.startsWith(near) || full.split(' ').some((w, i, all) => all.slice(i).join(' ').startsWith(near)); })
    .map((t) => { const r = rowOf(t.id); return { badge: () => E.teamBadge(t), title: t.full, sub: r ? `Équipe · ${C.record(r)}, ${place(r)}` : 'Équipe', run: () => { closeDialogs(); openTeam(t); } }; });
  if (!own) return found;
  return [...own.findCups(name).map(({ lg, name: title, sub }) => ({ badge: () => own.mark(lg), title, sub, run: () => { closeDialogs(); openLeague(lg); } })), ...found];
}
// Équipe d'un joueur, par son numéro.
async function openId(id) { const t = (await book()).find((x) => x.id === id); if (t) openTeam(t); }

return { strip, cups, openCups, squads, openTeam, openId, rowOf, place, card };
}
