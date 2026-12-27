'use strict';
/* L'accueil de l'appli : tous les sports sur un écran. Les matchs à l'affiche, les paris les plus probables, tes gains, tes joueurs du jour.
   Chaque sport donne sa part par SPORTS[clé].desk (voir ligue.js et court.js) :
   count() : { all, live, late } sans rien recharger ; games() : ses matchs en cartes ; picks(niveau, place) : ses paris, « place » matchs analysés à la fois. */
const HOME = (() => {
  const LEVELS = [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']];
  const view = { sport: 'all', level: 0.8, sort: 'p', shown: 0 };
  const keys = () => Object.keys(SPORTS);
  const many = (n, one) => `${n} ${one}${n > 1 ? 's' : ''}`;

  /* ---------- Les quatre sports ---------- */
  // Où ça joue, et combien de matchs. Sur l'accueil et en haut de chaque sport : on passe de l'un à l'autre d'un geste.
  function sports() {
    const text = (x) => (!x ? '\u00a0' : x.live ? `${x.live} en direct` : !x.all ? 'Repos' : x.late ? `${x.all} demain` : many(x.all, 'match'));
    return h('nav', { class: 'sports', 'data-k': 'sports', 'aria-label': 'Sports' }, keys().map((k) => {
      const x = SPORTS[k].desk.count();
      return h('button', { type: 'button', 'data-k': `sp-${k}`, 'aria-current': S.root === k ? 'page' : null, onclick: () => goTab(k) }, icon(k), h('b', null, TABS[k]), h('small', { class: x?.live ? 'num live' : 'num' }, text(x)));
    }));
  }

  /* ---------- À l'affiche ---------- */
  // Les matchs en cours d'abord, puis les plus attendus de chaque sport, par heure.
  function bill() {
    const all = keys().map((k) => SPORTS[k].desk.games()), wait = all.some((x) => !x);
    const list = all.flatMap((x) => (x || []).filter((g) => g.state !== 'post').sort((a, b) => (b.state === 'in') - (a.state === 'in') || b.rank - a.rank).slice(0, 4))
      .sort((a, b) => (b.state === 'in') - (a.state === 'in') || a.at - b.at).slice(0, 10);
    const live = keys().reduce((n, k) => n + (SPORTS[k].desk.count()?.live || 0), 0);
    if (!list.length && !wait) return h('section', { 'data-k': 'affiche' }, h('h2', null, 'À l\'affiche'), h('div', { class: 'card empty none' }, keys().every((k) => SPORTS[k].desk.count()) ? 'Plus de match pour l\'instant. Le prochain programme arrive bientôt.' : 'Les matchs n\'ont pas pu être chargés, nouvel essai dans un instant.'));
    return h('section', { 'data-k': 'affiche' }, h('div', { class: 'line head-line' }, h('h2', null, 'À l\'affiche'), live > 0 && h('span', { class: 'onair' }, `${live} en direct`)),
      h('div', { class: 'scrollx rail', 'data-rail': 'affiche', 'data-k': `rail-${all.map((x) => Number(Boolean(x))).join('')}` }, list.length ? list.map((g) => g.el()) : [0, 1].map((i) => h('div', { class: 'game ghost', 'data-k': `gw-${i}` }))));
  }

  /* ---------- Paris du jour, tous sports réunis ---------- */
  // Un sport à la fois, deux matchs à la fois : la source des données refuse les rafales. Le sport choisi passe en premier.
  function gather(level) {
    const got = new Map(), sum = { done: 0, total: 0, failed: 0 };
    let room = 2, wait = false;
    for (const k of keys().sort((a, b) => (b === view.sport) - (a === view.sport))) {
      const d = SPORTS[k].desk.picks(level, room);
      if (d === undefined) { wait = true; continue; } // le programme du jour n'est pas encore là
      if (!d) continue;
      got.set(k, d);
      if (d.done < d.total) room = 0;
      if (view.sport === 'all' || view.sport === k) for (const x in sum) sum[x] += d[x];
    }
    if (view.sport !== 'all' && !got.has(view.sport) && !wait) { view.sport = 'all'; return gather(level); } // plus de match dans ce sport
    return { got, wait, ...sum };
  }
  const SORTS = { p: (a, b) => b.leg.p - a.leg.p, at: (a, b) => a.leg.date - b.leg.date || b.leg.p - a.leg.p, ten: (a, b) => form(b.leg) - form(a.leg) || b.leg.p - a.leg.p };
  const form = (l) => (l.ten ? [...l.ten].filter((x) => x === '1').length / l.ten.length : -1);
  const chosen = ({ got }) => (view.sport === 'all' ? [...got.values()] : [got.get(view.sport)].filter(Boolean));
  const filter = (d, again) => d.got.size > 1 && h('div', { class: 'scrollx chips', role: 'group', 'aria-label': 'Sport', 'data-rail': 'h-sports' },
    [['all', 'Tous'], ...keys().filter((k) => d.got.has(k)).map((k) => [k, TABS[k]])].map(([k, t]) => h('button', { type: 'button', class: 'chip', 'data-k': `hs-${k}`, 'aria-pressed': String(k === view.sport), onclick: () => { Object.assign(view, { sport: k, shown: 0 }); again(); } }, t)));
  const risk = (again) => seg('Risque', LEVELS, view.level, (v) => { Object.assign(view, { level: v, shown: 0 }); again(); });
  const busy = (d) => d.done < d.total && [h('p', { class: 'note', role: 'status' }, `Analyse des matchs : ${d.done} sur ${d.total}`), track((100 * d.done) / d.total)];

  function radar() {
    const d = gather(view.level);
    if (!d.got.size && !d.wait) return null;
    const lists = chosen(d).filter((x) => x.list.length), room = Math.max(2, Math.ceil(6 / (lists.length || 1))); // chaque sport a sa place
    const top = lists.flatMap((x) => x.list.slice(0, room)).sort(SORTS.p).slice(0, 6), ready = d.total > 0 && d.done === d.total;
    return h('section', { 'data-k': 'radar' }, h('div', { class: 'line head-line' }, h('h2', null, 'Meilleurs paris du jour'), h('button', { type: 'button', class: 'link', 'data-k': 'radar-all', onclick: () => openRadar() }, 'Tout voir')),
      filter(d, render),
      h('div', { class: 'card stack' }, risk(render), busy(d),
        top.length ? h('div', { class: 'picks' }, top.map((x) => x.el())) : ready ? h('p', { class: 'empty' }, 'Rien d\'assez probable à ce niveau.') : skeletonList(4),
        top.length > 0 && h('p', { class: 'note' }, 'Touche + pour ajouter au ticket. Le pourcentage est la chance estimée, la cote est la cote juste.')));
  }
  // La liste complète, à trier et à filtrer.
  function openRadar(top = 0) {
    if (!top) Object.assign(view, { sort: 'p', shown: 0 });
    const again = () => { if (!S.player) S.again = ((at) => () => openRadar(at))($('sheet-body').scrollTop || 1); };
    openSheet('Meilleurs paris du jour', () => {
      const d = gather(view.level), list = chosen(d).flatMap((x) => x.list).sort(SORTS[view.sort]), shown = list.slice(0, view.shown || 15);
      return [filter(d, redraw), risk(redraw), ...(busy(d) || []),
        h('div', { class: 'line sorter', 'data-k': 'sorter' }, h('span', { class: 'note num' }, list.length ? many(list.length, 'pari') : ''), h('select', { class: 'soft', 'data-k': 'radar-sort', 'aria-label': 'Trier par', onchange: (e) => { Object.assign(view, { sort: e.target.value, shown: 0 }); redraw(); } },
          [['p', 'Les plus probables'], ['ten', 'Meilleure forme'], ['at', 'Heure du match']].map(([v, t]) => h('option', { value: v, selected: v === view.sort }, t)))),
        list.length ? h('div', { class: 'card' }, h('div', { class: 'picks flush' }, shown.map((x) => x.el(again)))) : d.total > 0 && d.done === d.total ? h('p', { class: 'empty' }, 'Rien d\'assez probable avec ces réglages.') : skeletonList(6),
        list.length > shown.length && h('button', { type: 'button', class: 'more', 'data-k': 'radar-more', onclick: () => { view.shown = 999; redraw(); } }, `Afficher les ${list.length} paris`),
        d.failed > 0 && h('p', { class: 'note' }, `${many(d.failed, 'match')} n'${d.failed > 1 ? 'ont' : 'a'} pas pu être analysé${d.failed > 1 ? 's' : ''}.`),
        explain('Un seul pari par joueur, son plus haut seuil à ce niveau de risque. Les pastilles montrent ses 10 derniers matchs, le plus récent à droite. Une bonne série ne suffit pas : la chance tient surtout compte de l\'adversaire, des absents et du temps de jeu, et la cote du bookmaker aussi.')].filter(Boolean);
    }, { tall: true, kind: 'radar' });
    if (top) $('sheet-body').scrollTop = top;
  }

  /* ---------- Tes joueurs du jour ---------- */
  function mine() {
    if (!following()) return h('div', { class: 'list news', 'data-k': 'start' }, newsRow('star', 'Suis tes joueurs et tes équipes', 'Leurs matchs du jour et leur forme arrivent ici', openFinder, 'start-go'));
    queueMicrotask(loadForms);
    const list = follows().map((f) => [f, SPORTS[f.s].tonight?.(forms.get(followKey(f))?.player)]).filter(([, t]) => t);
    return list.length > 0 && h('section', { 'data-k': 'mine' }, h('div', { class: 'line head-line' }, h('h2', null, 'Tes joueurs du jour'), h('button', { type: 'button', class: 'link', 'data-k': 'mine-all', onclick: () => goTab('suivis') }, 'Tout voir')),
      h('div', { class: `scrollx rail ${list.length > 1 ? 'f-rail' : 'f-one'}`, 'data-rail': 'mine' }, list.slice(0, 8).map(([f, t]) => followCard(f, t, true))));
  }

  /* ---------- Vérifier une cote ---------- */
  // Les cotes d'un même pari réunies donnent la marge du bookmaker ; sans elle, il reste la chance qu'il donne à chaque issue.
  const odds = { n: 2, v: ['', '', ''] };
  const read = (t) => Number(String(t).replace(',', '.').replace(/\s/g, ''));
  function margin() {
    const list = odds.v.slice(0, odds.n).map(read);
    if (!list.every((x) => x > 1 && x <= 1000)) return [h('p', { class: 'note' }, `Entre les ${odds.n} cotes du même pari, par exemple ${odds.n === 2 ? '1,85 et 1,95' : '2,10, 3,40 et 3,60'}.`)];
    const sum = list.reduce((a, x) => a + 1 / x, 0), keep = 1 - 1 / sum, names = odds.n === 2 ? ['1er choix', '2e choix'] : ['1', 'N', '2'];
    if (sum < 0.97) return [h('p', { class: 'verdict' }, 'Ces cotes ne vont pas ensemble : vérifie qu\'elles viennent bien du même pari et du même bookmaker.')];
    return [h('dl', { class: 'chances' }, h('div', null, h('dt', null, 'Marge du bookmaker'), h('dd', { class: 'num' }, `${dec(Math.max(0, 100 * keep))} %`)), h('div', null, h('dt', null, 'Il te rend'), h('dd', { class: 'num' }, `${dec(Math.min(100, 100 / sum))} %`))),
      h('div', { class: 'fair' }, h('div', { class: 'fair-h' }, h('span', null, ''), h('span', null, 'Chance'), h('span', null, 'Cote juste')), list.map((x, i) => h('div', null, h('b', null, `${names[i]}, à ${x.toLocaleString('fr-FR', { minimumFractionDigits: 2 })}`), h('b', { class: 'num' }, `${dec(100 / x / sum)} %`), h('b', { class: 'num' }, cote(1 / x / sum))))),
      h('p', { class: `verdict ${keep > 0.07 ? 'v-ko' : keep < 0.04 ? 'v-ok' : ''}` }, h('b', null, keep > 0.07 ? 'Marge élevée' : keep < 0.04 ? 'Petite marge' : 'Marge habituelle'), ` : sur 100 € joués au hasard, ce bookmaker en garde environ ${Math.max(0, Math.round(100 * keep))}.`)];
  }
  function openOdds() {
    const paint = () => $('odds-out')?.replaceChildren(...margin());
    openSheet('Vérifier une cote', () => [
      seg('Issues', [[2, '2 issues'], [3, '3 issues (1 N 2)']], odds.n, (v) => { odds.n = v; redraw(); }),
      h('div', { class: `card odds n${odds.n}`, 'data-k': `odds-${odds.n}` }, Array.from({ length: odds.n }, (_, i) => h('label', { class: 'entry' }, h('span', null, odds.n === 2 ? ['1re cote', '2e cote'][i] : ['Cote 1', 'Cote N', 'Cote 2'][i]),
        h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', 'data-k': `odd-${i}`, placeholder: '1,90', value: odds.v[i], oninput: (e) => { odds.v[i] = e.target.value; paint(); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })))),
      h('div', { class: 'card stack', id: 'odds-out', 'aria-live': 'polite' }, margin()),
      explain('Plus la marge est petite, mieux tu es payé. Pour « plus de 2,5 buts » et « moins de 2,5 buts », entre les deux cotes : la chance affichée est celle que le bookmaker leur donne vraiment, une fois sa marge retirée. Compare-la à la chance estimée par l\'appli.'),
    ], { kind: 'odds' });
  }

  function tools() {
    const team = [view.sport, ...keys()].find((k) => SPORTS[k]?.desk.combo && SPORTS[k].desk.count()?.all), one = (glyph, title, text, run) => h('button', { type: 'button', class: 'card tool', 'data-k': `tool-${title}`, onclick: run }, h('span', { class: 'glyph', 'aria-hidden': 'true' }, icon(glyph)), h('b', null, title), h('small', null, text));
    return h('section', { 'data-k': 'tools' }, h('h2', null, 'Outils'), h('div', { class: 'tools' },
      one('percent', 'Vérifier une cote', 'La marge de ton bookmaker', openOdds),
      team && one('ticket', 'Idée de combiné', `${TABS[team]}, à la cote que tu vises`, () => SPORTS[team].desk.combo()),
      one('foot', 'Championnats', 'Classements et buteurs', () => SPORTS.foot.desk.cups()),
      one('tennis', 'Duel de tennis', 'Deux joueurs, une surface', () => COURT.openDuel())));
  }

  /* ---------- L'écran ---------- */
  const page = () => h('div', { class: 'page wide' },
    h('div', null,
      h('div', { class: 'pagehead' }, h('div', null, h('p', { class: 'over' }, dateText(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', { class: 'large' }, 'Aujourd\'hui'))),
      h('button', { type: 'button', class: 'field', onclick: openFinder }, icon('find'), 'Joueur, équipe ou pari'), sports()),
    newsCard(), PARIS.ended(), PARIS.now(), PARIS.brief(), bill(), mine(), radar(), BILAN.trust(), tools());

  return { page, sports, openRadar, openOdds };
})();
