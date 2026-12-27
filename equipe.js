'use strict';
/* Classement d'une ligue et fiche d'une équipe : forme, résultats, matchs à venir, effectif.
   E : les outils de ligue.js, et C.places / C.cols : l'ordre et les colonnes propres à la ligue. */
function teamPages(E) {
const { key, label, C, book } = E;
const line = (e, n) => e.stats.find((x) => x.name === n);

/* ---------- Classement ---------- */
const HALF = { Eastern: 'Est', Western: 'Ouest' };
// « W3 » devient « 3 V », « L9 » « 9 D ».
const run = (t) => { const [, way, n] = /^(W|L|OT\w*)(\d+)$/.exec(t) || []; return n ? `${n} ${way === 'W' ? 'V' : 'D'}` : '–'; };
const table = () => live(`${key}-classement`, 9e5, () => disk.use(`${key}-classement`, 9e5, async () => {
  const [data, teams] = await Promise.all([getJSON(`https://site.web.api.espn.com/apis/v2/sports/${E.path}/standings?level=3`), book()]);
  return data.children.map((half) => ({
    name: HALF[half.name.split(' ')[0]] || half.name,
    rows: half.children.flatMap((d) => d.standings.entries.map((e) => {
      const v = (n) => line(e, n)?.value ?? 0, t = (n) => line(e, n)?.displayValue || '–', n = v('gamesPlayed') || v('wins') + v('losses');
      return { ...teams.find((x) => x.id === e.team.id), div: d.name.split(' ')[0], n, w: v('wins'), l: v('losses'), otl: v('otLosses'), pts: v('points'), rw: v('regWins'), seed: v('playoffSeed'), ten: t('Last Ten Games').split(',')[0], run: run(t('streak')), home: t('Home'), road: t('Road'), us: v('pointsFor') / (n || 1), them: v('pointsAgainst') / (n || 1) };
    })).filter((r) => r.id).sort(C.better).map((r, i) => ({ ...r, rank: i + 1 })),
  }));
}));
const rowOf = (id) => { for (const half of table().value || []) { const r = half.rows.find((x) => x.id === id); if (r) return { ...r, half: half.name }; } return null; };
const place = (r) => `${E.nth(r.rank).replace('le', '1er')} à l'${r.half}`;

let half = 0;
function openTable() {
  openSheet(`Classement ${label}`, () => {
    const box = table(), all = box.value;
    if (!all) return box.error ? h('p', { class: 'empty' }, 'Le classement n\'a pas pu être chargé, nouvel essai dans un instant.') : skeletonList(9);
    const row = (r) => h('button', { type: 'button', class: 'item', 'data-k': `rk-${r.id}`, 'aria-label': `${r.rank}. ${r.full}, ${C.cols.map(([t, get]) => `${t} ${get(r)}`).join(', ')}`, onclick: () => openTeam(r, { keep: true }) },
      h('span', { class: 'rank num' }, String(r.rank)), E.teamBadge(r.abbr), h('span', { class: 'txt' }, h('b', null, r.name)), C.cols.map(([, get], i) => h('span', { class: `bx num ${i ? '' : 'main'}` }, get(r))));
    return [seg('Conférence', all.map((x, i) => [i, x.name]), half, (v) => { half = v; redraw(); }),
      ...C.places(all[half].rows).filter(([, rows]) => rows.length).map(([title, rows], i) => h('div', { class: 'list boxscore table', 'data-k': `t-${title}` },
        h('div', { class: 'bx-head', 'aria-hidden': 'true' }, h('span', null, title), C.cols.map(([t]) => h('span', null, i ? '' : t))), rows.map(row))),
      h('p', { class: 'note' }, C.tableNote)];
  }, { tall: true, kind: 'table' });
}

/* ---------- Fiche d'une équipe ---------- */
const season = (t) => live(`${key}-saison-${t.id}`, 6e5, async () => {
  const [data, teams] = await Promise.all([E.schedule(t.id), book()]);
  return data.events.map((e) => E.gameFrom(e, teams)).filter(Boolean);
});
// Série en cours, du plus ancien au plus récent. Comptée sur les matchs joués : le classement officiel oublie la finale de la Coupe NBA.
const inRow = (list) => { let n = 0; while (n < list.length && list.at(-1 - n) === list.at(-1)) n += 1; return n; };
const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const shortDay = (d) => dateText(d, { weekday: 'short', day: 'numeric', month: 'short' });

let tab = 'matchs', every = false;
function openTeam(t, { keep = false, back = null } = {}) {
  tab = back?.tab || 'matchs';
  every = back?.every || false;
  const open = E.opener((top) => openTeam(t, { back: { tab, every, top } }));
  openSheet(t.full || t.name, () => {
    const r = rowOf(t.id);
    const banner = h('header', { class: 'board solo', style: `--a:${deep(t.color)};--b:${deep(t.color)}` }, E.teamBadge(t.abbr, true),
      h('div', null, h('b', null, t.full || t.name), h('p', { class: 'num' }, r ? `${C.record(r)}, ${place(r)}` : ' ')));
    const mine = { s: key, id: t.id, abbr: t.abbr, name: t.name, full: t.full || r?.full || t.name, color: t.color }, on = myTeams().some((x) => sameTeam(x, mine));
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
  const mine = (g) => (g.home.id === t.id ? [g.home, g.away] : [g.away, g.home]), won = (g) => { const [us, them] = mine(g); return us.score > them.score; };
  const versus = (g) => `${g.home.id === t.id ? 'vs' : '@'} ${mine(g)[1].name}`;
  const row = (g) => { const [us, them] = mine(g), on = g.state !== 'pre';
    return h('button', { type: 'button', class: 'item', 'data-k': `sg-${g.id}`, 'aria-label': `${versus(g)}, ${on ? `${us.score} à ${them.score}, ${g.state === 'in' ? g.note : won(g) ? 'victoire' : 'défaite'}` : `${dayWord(g.date)} ${hour(g.date)}`}`, onclick: () => E.openGame(g, null, true) },
      E.teamBadge(them.abbr), h('span', { class: 'txt' }, h('b', null, versus(g)), h('small', { class: g.state === 'in' ? 'onair' : null }, g.state === 'in' ? g.note : on ? `${shortDay(g.date)}${/prol|t\.a\.b/.test(g.note) ? g.note.replace('Terminé', '') : ''}` : shortDay(g.date))),
      h('span', { class: 'val num' }, on ? `${us.score} - ${them.score}` : g.note || hour(g.date)), g.state === 'post' && h('i', { class: `bead ${won(g) ? 'ok' : 'ko'}`, 'aria-hidden': 'true' }, won(g) ? 'V' : 'D')); };
  const fact = (k, v) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v)), last = past.slice(0, 10);
  const line = (title, list) => { const us = mean(list.map((g) => mine(g)[0].score)), them = mean(list.map((g) => mine(g)[1].score)); return h('div', { role: 'row' }, h('span', { role: 'rowheader' }, title), [us, them, us + them].map((v) => h('b', { role: 'cell', class: 'num' }, dec(v)))); };
  return [
    last.length > 0 && h('section', { class: 'card stack', 'data-k': 'form' }, h('h2', null, last.length < 10 ? 'Derniers matchs' : 'Les 10 derniers matchs'),
      h('span', { class: 'beads', role: 'img', 'aria-label': `Du plus ancien au plus récent : ${[...last].reverse().map((g) => (won(g) ? 'victoire' : 'défaite')).join(', ')}` }, [...last].reverse().map((g) => h('i', { class: `bead ${won(g) ? 'ok' : 'ko'}` }, won(g) ? 'V' : 'D'))),
      r && h('dl', { class: 'facts' }, fact('Domicile', r.home), fact('Extérieur', r.road), fact('Série', last.length ? `${inRow(past.map(won).reverse())} ${won(past[0]) ? 'V' : 'D'}` : '–'))),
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
  const sides = (g) => (g.home.id === t.id ? [g.home, g.away] : [g.away, g.home]), won = (g) => { const [us, them] = sides(g); return us.score > them.score; };
  const all = (box.value || []).map((g) => E.findGame(g.id) || g), past = all.filter((g) => g.done || (g.state === 'post' && !/Reporté|Annulé/.test(g.note))), ten = past.slice(-10);
  const g = E.day().value?.find((x) => plays(x) && x.state !== 'post') || E.soon()?.find((x) => plays(x) && x.state !== 'post') || all.find((x) => plays(x) && x.state === 'pre' && x.date > Date.now() - 36e5);
  const text = g && (() => { const [us, them] = sides(g), foe = `${us === g.home ? 'vs' : '@'} ${them.name}`; return g.state === 'in' ? `${us.score} - ${them.score} ${foe}` : `${dayWord(g.date)} ${hour(g.date)} ${foe}`; })();
  const n = inRow(past.map(won)), end = g?.state !== 'in' && past.at(-1), [mine, foe] = end ? sides(end) : [];
  const good = past.length > 0 && won(past.at(-1)), word = good ? 'victoire' : 'défaite';
  return h('button', { type: 'button', class: 'card f-card', onclick: () => openTeam(t) },
    h('span', { class: 'f-top' }, E.teamBadge(t.abbr), h('span', { class: 'txt' }, h('b', null, t.full), h('small', null, r ? `${C.record(r)}, ${place(r)}` : E.label)), h('span', { class: 'val' }, ten.length ? `${ten.filter(won).length}/${ten.length}` : '')),
    end && isFresh(end.date) && freshLine(end.date, `${mine === end.home ? 'vs' : '@'} ${foe.name}`, won(end) ? 'good' : 'bad', `${mine.score} - ${foe.score}`),
    box.value ? ten.length > 0 && h('span', { class: 'beads' }, ten.map((x) => h('i', { class: `bead ${won(x) ? 'ok' : 'ko'}` }, won(x) ? 'V' : 'D'))) : box.error ? h('span', { class: 'note' }, 'Chargement impossible, nouvel essai dans un instant') : h('span', { class: 'beads' }, Array.from({ length: 10 }, () => h('i', { class: 'bead wait' }))),
    (n > 0 || g) && h('span', { class: 'f-foot' }, n > 0 && h('span', { class: good ? 'good' : 'bad' }, `Série : ${n} ${word}${n > 1 ? 's' : ''}`), g && h('span', { class: g.state === 'in' ? 'onair' : null }, text)));
}

/* ---------- Accueil et recherche ---------- */
// Les équipes dans l'ordre du classement, les deux conférences mêlées.
function strip() {
  const all = table().value;
  if (!all) return null;
  const list = all.flatMap((x) => x.rows).sort((a, b) => a.rank - b.rank);
  return h('section', { 'data-k': 'teams' }, h('div', { class: 'line head-line' }, h('h2', null, 'Équipes'), h('button', { type: 'button', class: 'link', 'data-k': 'table', onclick: openTable }, 'Classement')),
    h('div', { class: 'scrollx heads', 'data-rail': 'teams' }, list.map((r) => h('button', { type: 'button', class: 'head', 'data-k': `team-${r.id}`, 'aria-label': `${r.full}, ${place({ ...r, half: all.find((x) => x.rows.includes(r)).name })}`, onclick: () => openTeam(r) }, h('span', { class: 'round-crest' }, E.teamBadge(r.abbr)), h('span', null, r.name)))));
}
// « lakers », « los angeles », « LAL », et les villes à la française (« philadelphie »).
async function squads(name) {
  const q = plain(name), near = q.length > 6 ? q.slice(0, -1) : q;
  return (await book()).filter((t) => { const full = plain(t.full); return t.abbr.toLowerCase() === q || full.startsWith(near) || full.split(' ').some((w, i, all) => all.slice(i).join(' ').startsWith(near)); })
    .map((t) => { const r = rowOf(t.id); return { badge: () => E.teamBadge(t.abbr), title: t.full, sub: r ? `Équipe · ${C.record(r)}, ${place(r)}` : 'Équipe', run: () => { closeDialogs(); openTeam(t); } }; });
}
// Équipe d'un joueur, par son numéro.
async function openId(id) { const t = (await book()).find((x) => x.id === id); if (t) openTeam(t); }

return { strip, squads, openTeam, openId, rowOf, place, card };
}
