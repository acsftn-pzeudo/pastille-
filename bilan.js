'use strict';
/* Bilan des paris proposés : les 5 meilleurs de chaque jour, notés avant les matchs, puis ce qu'ils ont donné, ratés compris.
   data/bilan.json : les jours d'avant, rejoués avec le même calcul. Ensuite, chaque appareil tient son propre carnet.
   Un pari terminé tient en une ligne : [joueur, stat, seuil, chance annoncée, fait, 1 si « ou moins »]. */
const BILAN = (() => {
  const LEVELS = [[0.8, 'Prudent 80 %'], [0.65, 'Moyen 65 %'], [0.5, 'Osé 50 %']];
  const ROOM = 5, KEEP = 60; // paris par jour, jours gardés
  let book = null, shown = 7, level = 0.8;
  const log = () => (book ||= store.get('bilan', {}));
  const past = () => live('bilan', 1e9, () => getJSON('data/bilan.json')).value;

  // lists : { niveau: paris }. Tant qu'aucun match du jour n'a commencé, la liste suit les annonces ; après, elle ne bouge plus.
  function keep(key, code, lists, early) {
    const mine = log()[key] ||= {};
    if (mine[code] && !early) return;
    const next = Object.fromEntries(Object.entries(lists).map(([k, list]) => [k, list.slice(0, ROOM).map((l) => ({ t: 'p', s: l.s, id: l.id, name: l.name, gid: l.gid, date: Number(l.date), k: l.k, n: l.n, dir: l.dir, p: l.p }))]));
    if (JSON.stringify(mine[code]) === JSON.stringify(next)) return;
    mine[code] = next;
    for (const old of Object.keys(mine).sort().slice(0, -KEEP)) delete mine[old];
    store.set('bilan', book);
  }
  // Va lire les résultats des matchs finis, trois à la fois.
  function settle(key) {
    const asked = new Set(), now = Date.now();
    let changed = false;
    for (const day of Object.values(log()[key] || {})) for (const list of Object.values(day)) list.forEach((l, i) => {
      if (!l || Array.isArray(l) || now - l.date < 9e6) return;
      if (!asked.has(l.gid) && asked.size < 3 && SPORTS[l.s].watch(l.gid).busy) asked.add(l.gid);
      const f = PARIS.follow(l), lost = now - l.date > 6048e5; // une semaine sans résultat : on oublie
      if (!f.done && !lost) return;
      list[i] = f.done && f.ok != null ? [l.name, l.k, l.n, Math.round(100 * l.p), f.v, ...(l.dir === 'under' ? [1] : [])] : null; // pas joué : ne compte pas
      changed = true;
    });
    if (changed) store.set('bilan', book);
    return asked.size;
  }

  const rate = ({ hits, n }) => (n < 20 ? `${hits}/${n}` : `${Math.round((100 * hits) / n)}\u00a0%`); // trop peu de paris : un pourcentage ne voudrait rien dire
  const good = ([, , n, , v, under]) => (under ? v <= n : v >= n);
  const sum = (list) => ({ n: list.length, hits: list.filter(good).length, said: list.reduce((a, l) => a + l[3], 0) / list.length / 100 });
  function days(key, at) {
    const file = past()?.[key] || {}, mine = log()[key] || {};
    return Object.keys({ ...file, ...mine }).sort().reverse().map((code) => [code, ((mine[code] || file[code])[at] || []).filter(Array.isArray)]).filter(([, l]) => l.length);
  }
  const date = (code, how) => dateText(new Date(`${code}T12:00`), how).replace(/^./, (x) => x.toUpperCase());

  function card(key, at, s = key) {
    settle(key);
    const list = days(key, at);
    if (!list.length) return null;
    const all = sum(list.flatMap(([, l]) => l)), [code, last] = list[0], { hits, n } = sum(last);
    return h('div', { class: 'list', 'data-k': 'bilan' }, h('button', { type: 'button', class: 'item', onclick: () => { level = at; shown = 7; open(key, s); } },
      h('span', { class: 'glyph' }, icon('check')), h('span', { class: 'txt' }, h('b', null, 'Bilan des paris proposés'), h('small', null, `${hits} sur ${n} le ${date(code, { day: 'numeric', month: 'long' })}`)),
      h('span', { class: 'val num' }, rate(all)), chevron()));
  }

  // Sur l'accueil : ce que le site annonçait, et ce qui s'est passé, tous sports réunis.
  const SPORT = { nba: 'Basket', nhl: 'Hockey', foot: 'Foot', 'tennis-atp': 'Tennis H', 'tennis-wta': 'Tennis F' }, sportOf = (key) => key.split('-')[0];
  const known = () => Object.keys(SPORT).filter((key) => LEVELS.some(([at]) => days(key, at).length));
  function trust() {
    if (!past()) return null;
    Object.keys(SPORT).some(settle); // un sport à la fois
    const rows = LEVELS.map(([at, name]) => ({ at, name: name.split(' ')[0], ...sum(known().flatMap((key) => days(key, at).flatMap(([, l]) => l))) })), n = rows.reduce((a, x) => a + x.n, 0);
    if (n < 60) return null;
    return h('section', { 'data-k': 'trust' }, h('div', { class: 'line head-line' }, h('h2', null, 'Fiabilité du site'), h('button', { type: 'button', class: 'link', 'data-k': 'trust-all', onclick: () => { level = 0.8; shown = 7; open(known()[0], sportOf(known()[0])); } }, 'Détail')),
      h('div', { class: 'card stack' }, h('div', { class: 'trust' }, rows.filter((x) => x.n).map((x) => h('div', { 'data-k': x.name }, h('b', null, x.name), h('span', { class: 'num' }, h('b', null, percent(x.hits / x.n)), ' passés'),
        h('span', { class: 't-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${(100 * x.hits) / x.n}%` }), h('u', { style: `left:${100 * x.said}%` })), h('small', null, `${x.hits} sur ${x.n}`), h('small', { class: 'num' }, `annoncé ${percent(x.said)}`)))),
        explain(`Le trait marque la chance annoncée avant les matchs, la barre ce qui est vraiment passé. Les ${ROOM} meilleurs paris de chaque jour comptent, ratés compris. Passer souvent ne suffit pas pour gagner : il faut une cote plus haute que la cote juste.`)));
  }

  function open(key, s) {
    openSheet('Bilan', () => {
      const all = known(), sports = all.length > 1 && seg('Sport', all.map((k) => [k, SPORT[k]]), key, (v) => { key = v; s = sportOf(v); shown = 7; redraw(); }, all.length > 3 ? 'small' : '');
      const list = days(key, level), whole = sum(list.flatMap(([, l]) => l));
      const row = (l) => h('span', { class: 'b-leg' }, h('i', { class: `bead num ${good(l) ? 'ok' : 'ko'}` }, SPORTS[s].stats[l[1]].fixed ? (good(l) ? '✓' : '✗') : String(l[4])),
        h('span', { class: 'txt' }, h('b', null, l[0]), h('small', null, betName({ stat: l[1], n: l[2], dir: l[5] ? 'under' : 'over' }, s))), h('small', { class: 'num' }, `${l[3]} %`));
      return [sports, seg('Risque', LEVELS, level, (v) => { level = v; redraw(); }),
        !list.length ? h('p', { class: 'empty' }, 'Pas encore de résultat à ce niveau.') : h('div', { class: 'card stack', 'data-k': 'total' },
          h('dl', { class: 'chances' }, h('div', null, h('dt', null, 'Passés'), h('dd', { class: 'num' }, rate(whole))), h('div', null, h('dt', null, 'Annoncé'), h('dd', { class: 'num' }, percent(whole.said)))),
          track((100 * whole.hits) / whole.n),
          h('p', { class: 'note' }, `${whole.hits} paris passés sur ${whole.n} : les ${ROOM} meilleurs de chaque jour depuis le ${date(list.at(-1)[0], { day: 'numeric', month: 'long' })}.`)),
        ...list.slice(0, shown).map(([code, l]) => h('section', { 'data-k': code }, h('div', { class: 'line head-line' }, h('h3', null, date(code, { weekday: 'long', day: 'numeric', month: 'long' })), h('b', { class: 'num' }, `${sum(l).hits}/${l.length}`)), h('div', { class: 'card b-detail' }, l.map(row)))),
        list.length > shown && h('button', { type: 'button', class: 'more', 'data-k': 'bilan-more', onclick: () => { shown += 14; redraw(); } }, 'Jours précédents'),
        explain('Passer souvent ne suffit pas pour gagner de l\'argent : il faut une cote plus haute que la cote juste. Les jours où tu ouvres l\'appli avant les matchs, les paris sont notés sur ton appareil. Les plus anciens ont été rejoués après coup avec le même calcul, en connaissant les absents.')].filter(Boolean);
    }, { tall: true, kind: 'bilan' });
  }
  return { keep, card, trust };
})();
