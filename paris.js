'use strict';
/* Ticket en préparation, paris enregistrés et leur résultat. Tout reste sur l'appareil (localStorage).
   Une ligne de pari (leg) : t = 'p' joueur, 'd' duel de deux joueurs, 'w' vainqueur ou handicap, 'r' résultat à la 60e minute (hockey), 'g' points d'un match, 'm' écrite à la main.
   Un sport peut avoir ses propres lignes, ou sa façon de régler les autres : SPORTS.xxx.bets (foot : double chance, les deux équipes marquent, score exact, corners). */
const PARIS = (() => {
  const euro = (v, sign) => `${sign && v > 0 ? '+' : ''}${v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}`.replace('-', '−');
  const number = (text) => { const v = Number(String(text).replace(',', '.').replace(/[\s€]/g, '')); return Number.isFinite(v) ? v : NaN; };
  const at = (v) => `cote ${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const show = (v) => (v ? String(v).replace('.', ',') : '');

  /* ---------- Ticket ---------- */
  const piece = (l) => l.reg && !(l.s === 'nhl' && l.reg === 1); // les 60 minutes du hockey, c'est presque tout le match
  const own = (l) => SPORTS[l.s]?.bets?.[l.t], cut90 = (l) => Boolean(l.reg || SPORTS[l.s].ninety); // foot : tout se règle à la 90e minute, même s'il y a prolongation
  const slot = (l) => (own(l)?.slot ? `${l.gid}|${own(l).slot(l)}` : l.t === 'd' ? `${l.gid}|${[l.id, l.id2].sort().join('-')}|${l.k}` : l.t === 'p' ? `${l.gid}|${l.id}|${l.k}` : `${l.gid}|${l.t === 'w' || l.t === 'r' ? piece(l) ? 'part' : 'w' : l.who}`); // un pari sur le résultat du match, et un sur celui d'un morceau : « mène à la mi-temps et gagne »
  const same = (a, b) => slot(a) === slot(b) && a.t === b.t && (a.reg || 0) === (b.reg || 0) && a.id === b.id && a.who === b.who && a.n === b.n && a.dir === b.dir;
  const plus = (v, show = String) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${show(Math.abs(v))}`, edge = (n) => plus(0.5 - n, dec); // écart minimum 5 = handicap −4,5
  const legs = () => store.get('ticket', []).filter((l) => l.date > Date.now() - 432e5); // les vieux matchs sortent tout seuls
  const typed = { odds: '', stake: '', name: '' };
  const has = (leg) => legs().some((l) => same(l, leg));
  const FIELDS = ['t', 's', 'id', 'who', 'name', 'color', 'gid', 'date', 'match', 'k', 'n', 'dir', 'p', 'parts', 'side', 'u', 'id2', 'reg'];
  function setLegs(list) {
    store.set('ticket', list);
    typed.odds = ''; // autre combiné, autre cote
    render();
  }
  function toggle(leg) {
    const list = legs(), clean = Object.fromEntries(FIELDS.filter((f) => leg[f] != null).map((f) => [f, leg[f]]));
    const at = list.findIndex((l) => slot(l) === slot(leg));
    if (has(leg)) setLegs(list.filter((l) => !same(l, leg)));
    else if (at >= 0) setLegs(list.with ? list.with(at, clean) : list.map((l, i) => (i === at ? clean : l)));
    else setLegs([...list, clean]);
    document.querySelectorAll('.tkt').forEach((b) => b.animate?.([{ transform: 'scale(1.05)' }, { transform: 'none' }], { duration: calm.matches ? 0 : 260, easing: 'ease-out' }));
  }

  // Remplace le ticket par une idée toute faite ; l'ancien reste récupérable.
  function fill(list) {
    const before = legs();
    setLegs(list.map((leg) => Object.fromEntries(FIELDS.filter((f) => leg[f] != null).map((f) => [f, leg[f]]))));
    openTicket();
    if (before.length) toast('Ancien ticket remplacé', 'Annuler', () => { closeDialogs(); setLegs(before); });
  }

  /* Partager : le lien contient les paris eux-mêmes (ni mise, ni cote, ni rien d'autre), et rouvre le même ticket. */
  const SENT = ['t', 's', 'id', 'who', 'name', 'color', 'gid', 'date', 'match', 'k', 'n', 'dir', 'p', 'side', 'parts', 'id2', 'reg'];
  function send(list, p) {
    const data = JSON.stringify(list.map((l) => SENT.map((f) => (f === 'p' && l.p != null ? Math.round(1e3 * l.p) / 1e3 : l[f] ?? null))));
    const code = btoa(String.fromCharCode(...new TextEncoder().encode(data))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    const text = [list.length > 1 ? `Mon combiné, ${list.length} paris` : 'Mon pari', ...list.map((l) => `• ${l.name}, ${legText(l)} (${l.match})`), p >= 5e-4 && `Chance : ${percent(p)}, cote juste ${cote(p)}`].filter(Boolean).join('\n');
    sendOut(text, `${location.origin}${location.pathname}#s=${list[0].s}&pari=${code}`);
  }
  const shareLink = (list, p) => list.length > 0 && list.every((l) => l.gid) && h('button', { type: 'button', class: 'link', 'data-k': 'send', onclick: () => send(list, p) }, 'Partager');
  function receive(code) {
    let list = [];
    try {
      const bytes = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
      list = JSON.parse(new TextDecoder().decode(bytes)).slice(0, 12).map((row) => cleanLeg(Object.fromEntries(SENT.map((f, i) => [f, row[i]])))).filter((l) => l && l.t !== 'm').map(({ res, ...l }) => l);
    } catch { /* lien coupé en route */ }
    if (list.length) fill(list); else toast('Ce lien de pari est incomplet');
  }

  // Chance que tout passe. Entre joueurs différents on multiplie (vérifié sur la saison) ;
  // pour un même joueur, on regarde aussi les matchs où les deux seraient passés ensemble.
  // Chance que des paris liés passent tous : loi normale à plusieurs dimensions, calculée en 300 tirages réguliers (toujours les mêmes, le chiffre ne tremble pas).
  const bell = (z) => { const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x), end = (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)) / 2; return z > 0 ? 1 - end : end; };
  const unbell = (p) => { let low = -6, high = 6; for (let i = 0; i < 26; i += 1) { const mid = (low + high) / 2; if (bell(mid) < p) low = mid; else high = mid; } return (low + high) / 2; };
  const STEPS = [2, 3, 5, 7, 11, 13, 17, 19].map(Math.sqrt);
  function allPass(ps, tie) {
    const L = [], z = ps.map((p) => unbell(Math.min(0.999, Math.max(0.001, p))));
    for (let i = 0; i < z.length; i += 1) {
      L[i] = [];
      for (let j = 0; j <= i; j += 1) {
        let v = i === j ? 1 : tie(i, j);
        for (let k = 0; k < j; k += 1) v -= L[i][k] * L[j][k];
        L[i][j] = i === j ? Math.sqrt(Math.max(v, 0.05)) : v / L[j][j];
      }
    }
    let sum = 0;
    for (let n = 1; n <= 300; n += 1) {
      const y = []; let all = 1;
      for (let i = 0; i < z.length; i += 1) {
        const e = bell((z[i] - y.reduce((a, v, j) => a + v * L[i][j], 0)) / L[i][i]);
        all *= e;
        if (i < z.length - 1) y.push(unbell(Math.min(0.99999, Math.max(1e-5, e * ((n * STEPS[i % 8]) % 1)))));
      }
      sum += all;
    }
    return sum / 300;
  }
  // Un joueur marque plus souvent quand son équipe gagne : ce lien change la chance d'un combiné fait sur un seul match.
  const lifts = new Map();
  function lift(list) {
    const { tie } = SPORTS[list[0].s] || {};
    if (!tie || list.length < 2 || list.length > 8) return 1;
    const ties = list.map((a, i) => list.slice(0, i).map((b) => tie(a, b)));
    if (!ties.flat().some(Boolean)) return 1;
    const name = JSON.stringify([list.map((l) => l.p.toFixed(3)), ties]);
    if (!lifts.has(name)) { if (lifts.size > 200) lifts.clear(); lifts.set(name, allPass(list.map((l) => l.p), (i, j) => ties[i][j]) / allPass(list.map((l) => l.p), () => 0)); }
    return lifts.get(name);
  }
  function together(list) {
    if (!list.length || list.some((l) => l.p == null)) return null;
    const games = new Map();
    list.forEach((l, i) => { const key = l.gid ? `${l.s}|${l.gid}` : `x${i}`; games.set(key, [...(games.get(key) || []), l]); });
    let all = 1;
    for (const game of games.values()) {
      if (game.some((d) => d.t === 'd' && game.some((l) => l !== d && [l.id, l.id2].some((x) => x && [d.id, d.id2].includes(x))))) return null; // un duel et un autre pari sur le même joueur : lien trop fort, jamais mesuré
      const joint = SPORTS[game[0].s]?.joint, groups = new Map();
      game.forEach((l, i) => { const key = joint ? 'match' : l.t === 'p' ? l.id : `x${i}`; groups.set(key, [...(groups.get(key) || []), l]); });
      let one = joint ? 1 : lift(game);
      for (const g of groups.values()) {
        let c = g.reduce((a, l) => a * l.p, 1);
        const n = g[0].u?.length, tied = g.length > 1 && joint?.(g);
        if (typeof tied === 'number') c *= tied; // 0 : ils ne peuvent pas passer ensemble
        else if (g.length > 1 && n && g.every((l) => l.u?.length === n)) {
          const seen = g[0].u.reduce((a, _, i) => a + g.reduce((b, l) => b * l.u[i], 1), 0) / n, trust = n / (n + 10);
          c = trust * seen + (1 - trust) * c;
        }
        one *= Math.min(c, ...g.map((l) => l.p));
      }
      all *= Math.min(one, ...game.map((l) => l.p));
    }
    return all;
  }

  const legText = (l) => (own(l)?.text ? own(l).text(l) : l.t === 'd' ? `Duel, ${SPORTS[l.s].stats[l.k].chip.toLowerCase()}` : l.t === 'r' ? l.reg ? `${l.who === 'draw' ? 'Égalité' : 'Victoire'} ${SPORTS[l.s].spanSay[l.reg]}` : l.who === 'draw' ? 'Au bout de 60 minutes' : 'Victoire en 60 minutes' : l.t === 'w' ? `${l.n === 1 ? 'Victoire' : `Handicap ${edge(l.n)}`}${l.reg ? ` ${SPORTS[l.s].spanSay[l.reg]}` : ''}` : l.t === 'p' ? betName({ stat: l.k, n: l.n, dir: l.dir }, l.s) : l.t === 'g' ? `${l.n} ${SPORTS[l.s].goal[l.n > 1 ? 1 : 0]} ou ${l.dir === 'over' ? '+' : 'moins'}${l.reg ? ` ${SPORTS[l.s].spanSay[l.reg]}` : ''}` : '');
  const face = (l) => (l.t === 'd' || (l.t === 'p' && !SPORTS[l.s]?.shared?.(l.k)) ? avatar({ name: l.name, color: l.color, photo: SPORTS[l.s]?.face?.(l.id) }) : h('span', { class: 'glyph', 'aria-hidden': 'true' }, icon(l.t === 'm' ? 'ticket' : l.s)));

  const addButton = (leg, label = `${leg.name}, ${legText(leg)}`) => {
    const on = has(leg);
    return h('button', { type: 'button', class: 'add', 'data-k': `add-${slot(leg)}-${leg.n}`, 'aria-pressed': String(on), 'aria-label': `${on ? 'Retirer du' : 'Ajouter au'} ticket : ${label}`, onclick: () => toggle(leg) }, icon(on ? 'check' : 'plus'));
  };
  // Une proposition : toucher la ligne ouvre le joueur, toucher + l'ajoute au ticket.
  const row = (l, sub, onopen) => h('div', { class: 'pick' },
    h('button', { type: 'button', class: 'pick-in', onclick: onopen }, face(l),
      h('span', { class: 'txt' }, h('b', null, l.name), h('b', { class: 'x-bet' }, legText(l)), h('small', null, sub)),
      h('span', { class: 'x-odds' }, h('b', { class: 'num' }, percent(l.p)), h('small', null, `cote ${cote(l.p)}`))),
    !SPORTS[l.s].started?.(l.gid) && addButton(l));

  // Le ticket avec les dernières infos connues (absents, matchs joués depuis) ; load = aller les chercher.
  const fresh = (load) => legs().map((l) => { const f = SPORTS[l.s]?.refresh?.(l, load); return f ? { ...l, p: f.p, u: f.u, side: f.side, gone: f.gone } : l; });

  // Barre du ticket : au-dessus des onglets, et en bas de la feuille ouverte.
  let painted = '';
  function paintBar() {
    const list = fresh(false), c = together(list), look = `${list.length}/${c}`;
    if (look === painted) return;
    painted = look;
    document.body.classList.toggle('has-ticket', list.length > 0);
    const bar = () => h('button', { type: 'button', class: 'tkt', onclick: openTicket }, h('span', { class: 'tkt-n num' }, String(list.length)),
      h('span', { class: 'txt' }, h('b', null, list.length > 1 ? 'Mon combiné' : 'Mon ticket'), h('small', null, c == null ? 'Chance inconnue' : c < 5e-4 ? 'Ces paris se contredisent' : `${percent(c)} de chance · cote juste ${cote(c)}`)), h('span', { class: 'tkt-go' }, 'Voir'), chevron());
    ['ticket', 'sheet-ticket'].forEach((id) => { $(id).hidden = !list.length; $(id).replaceChildren(...(list.length ? [bar()] : [])); });
  }

  const field = (label, key, value, oninput, more = {}) => h('label', { class: 'entry' }, h('span', null, label),
    h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', 'data-k': key, value, oninput: (e) => { oops = ''; $('sheet-body').querySelector('[role=alert]')?.remove(); oninput(e.target.value); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, ...more }));

  // Ce que vaut la cote proposée face à la chance estimée.
  function verdict(c, live) {
    const odds = number(typed.odds), stake = number(typed.stake), out = [];
    if (odds > 1 && stake > 0) out.push(h('p', { class: 'win' }, 'Si ça passe : ', h('b', { class: 'num' }, euro(odds * stake)), ` (${euro((odds - 1) * stake, true)})`));
    if (odds > 1 && c >= 5e-4) {
      const edge = c * odds - 1, per = Math.round(Math.abs(edge) * 100);
      if (edge > 0.03) out.push(h('p', { class: 'verdict v-ok' }, h('b', null, 'Bonne cote'), ` : au-dessus de la cote juste (${cote(c)}).`, edge > 0.2 && (live ? ' L\'écart est très grand : le score affiché ici est sans doute en retard, vérifie-le.' : ' L\'écart est très grand : vérifie les blessures, le bookmaker sait peut-être quelque chose.')));
      else if (edge >= -0.03) out.push(h('p', { class: 'verdict' }, h('b', null, 'Cote correcte'), ` : à peu près la cote juste (${cote(c)}), sans avantage pour toi.`));
      else out.push(h('p', { class: 'verdict v-ko' }, h('b', null, 'Cote trop basse'), ` : il faudrait au moins ${cote(c)}. En la jouant souvent, tu perdrais environ ${per} € pour 100 € misés.`));
    }
    return out;
  }

  let oops = '';
  function check(needName) {
    const odds = number(typed.odds), stake = number(typed.stake);
    oops = needName && !typed.name.trim() ? 'Écris le pari.' : !(odds > 1 && odds <= 10000) ? 'Entre la cote du bookmaker, par exemple 1,85.' : !(stake > 0 && stake <= 1e6) ? 'Entre ta mise en euros.' : '';
    return oops ? null : { odds: Math.round(odds * 100) / 100, stake: Math.round(stake * 100) / 100 };
  }
  const oopsLine = () => h('p', { class: 'bad', role: 'alert' }, oops);

  const toPlayer = (l) => visit(l.s, { id: l.id, name: l.name, color: l.color, photo: SPORTS[l.s].face?.(l.id) }, { stat: l.k, n: l.n, dir: l.dir });
  // Vider ou retirer se rattrape toujours.
  const without = (list, text) => { const before = legs(); setLegs(list); toast(text, 'Annuler', () => setLegs(before)); };
  // Dans un combiné de trois paris ou plus : celui qui fait le plus baisser la chance, s'il se détache.
  function weakest(now, c) {
    if (c == null || now.length < 3) return null;
    const [a, b] = now.map((l) => ({ l, p: together(now.filter((x) => x !== l)) })).sort((x, y) => y.p - x.p);
    return a.p - b.p > 0.015 ? a : null;
  }

  function ticketView() {
    const now = fresh(true);
    if (!now.length) return [h('div', { class: 'empty' }, h('b', null, 'Ticket vide'), 'Touche + à côté d\'un pari pour l\'ajouter ici. Ajoutes-en plusieurs pour faire un combiné.')];
    const c = together(now), never = c != null && c < 5e-4, weak = !never && weakest(now, c);
    const box = h('div', { id: 'verdict', class: 'stack', 'data-solid': true }, verdict(c));
    const again = () => box.replaceChildren(...verdict(c));
    const save = () => {
      const ok = check(false);
      if (!ok) { paintSheet(); return; }
      add({ ...ok, p: c, legs: now.map(({ u, gone, ...l }) => l) });
      Object.assign(typed, { odds: '', stake: '' });
      closeDialogs();
      setLegs([]);
    };
    return [
      h('div', { class: 'card legs' }, now.map((l) => h('div', { class: 'leg' }, h(l.t === 'p' ? 'button' : 'div', l.t === 'p' ? { type: 'button', class: 'pick-in', 'data-k': `see-${slot(l)}`, onclick: () => toPlayer(l) } : { class: 'pick-in' }, face(l),
        h('span', { class: 'txt' }, h('b', null, l.name), h('b', { class: 'x-bet' }, legText(l)), h('small', null, l.gone ? h('span', { class: 'bad' }, l.gone) : SPORTS[l.s]?.started?.(l.gid) ? h('span', { class: 'bad' }, 'Match commencé') : l.match))),
        h('b', { class: 'num leg-p' }, l.p == null ? '–' : percent(l.p)),
        h('button', { type: 'button', class: 'drop', 'data-k': `drop-${slot(l)}`, 'aria-label': `Retirer ${l.name}, ${legText(l)}`, onclick: () => without(legs().filter((x) => !same(x, l)), 'Pari retiré du ticket') }, icon('close'))))),
      h('div', { class: 'card stack' },
        h('dl', { class: 'chances' }, h('div', null, h('dt', null, now.length > 1 ? 'Chance que tout passe' : 'Chance que ça passe'), h('dd', { class: 'num' }, c == null ? '–' : never ? '0 %' : percent(c))), h('div', null, h('dt', null, 'Cote juste'), h('dd', { class: 'num' }, c == null || never ? '–' : cote(c)))),
        never && h('p', { class: 'note bad' }, 'Ces paris se contredisent : ils ne peuvent pas passer ensemble. Retires-en un.'),
        weak && h('p', { class: 'note' }, `Le plus risqué : ${weak.l.name}. Sans ce pari : ${percent(weak.p)} de chance, cote juste ${cote(weak.p)}.`),
        c == null && h('p', { class: 'note' }, 'Un des paris ne peut pas être estimé (stat rare, trop peu de matchs, ou duel avec un joueur déjà dans le ticket). Tu peux quand même l\'enregistrer.'),
        now.some((l, i) => l.gid && now.findIndex((x) => x.gid === l.gid) < i) && h('p', { class: 'note' }, 'Plusieurs paris sur le même match : le calcul tient compte de leur lien.'),
        h('div', { class: 'two' }, field('Cote du bookmaker', 'odds', typed.odds, (v) => { typed.odds = v; again(); }, { placeholder: '1,85' }), field('Mise (€)', 'stake', typed.stake, (v) => { typed.stake = v; again(); }, { placeholder: '10' })),
        box, oops && oopsLine(),
        h('button', { type: 'button', class: 'primary', 'data-k': 'save', onclick: save }, 'Enregistrer dans Mes paris')),
      h('p', { class: 'note' }, 'Le site ne place pas le pari chez un bookmaker, il le garde pour suivre ton résultat.'),
      h('div', { class: 'two' }, h('button', { type: 'button', class: 'link', 'data-k': 'empty', onclick: () => { closeDialogs(); without([], 'Ticket vidé'); } }, 'Vider le ticket'), shareLink(now, c))].filter(Boolean);
  }
  function openTicket() { oops = ''; openSheet(legs().length > 1 ? 'Mon combiné' : 'Mon ticket', ticketView, { kind: 'ticket', keep: true }); }

  /* ---------- Paris enregistrés ---------- */
  const bets = () => store.get('paris', []);
  const saveBets = (list) => store.set('paris', list);
  function add(bet) {
    if (!saveBets([{ id: `${Date.now()}`, at: Date.now(), force: null, ...bet }, ...bets()])) { toast('Pari non enregistré : la mémoire du navigateur est pleine ou bloquée'); return; }
    navigator.storage?.persist?.().catch(() => {});
    toast('Pari enregistré', 'Voir', () => goTab('paris'));
  }
  const edit = (id, change) => { saveBets(bets().map((b) => (b.id === id ? { ...b, ...change } : b))); render(); };

  // won, lost, void (remboursé), fix (gagné mais un joueur n'a pas joué : cote à corriger), open.
  function status(b) {
    if (b.force) return b.force;
    if (b.legs.some((l) => l.res?.ok === false)) return 'lost';
    if (!b.legs.every((l) => l.res)) return 'open';
    const off = b.legs.filter((l) => l.res.ok == null).length;
    return off === b.legs.length ? 'void' : off && !b.fixed ? 'fix' : 'won';
  }
  const DONE = ['won', 'lost', 'void'];
  const gain = (b) => ({ won: b.stake * (b.odds - 1), lost: -b.stake }[status(b)] || 0);
  const endOf = (b) => Math.max(b.at, ...b.legs.map((l) => l.date || 0));

  const blind = (l) => Boolean(SPORTS[l.s]?.blind?.(l.k));
  // Où en est une ligne : valeur du moment, chance recalculée, résultat dès qu'il est sûr.
  function follow(l) {
    if (l.res) return { ...l.res, done: true };
    const r = l.gid && SPORTS[l.s].peek(l.gid);
    if (!r || r.state === 'pre') return {};
    if (r.state === 'off') return { note: r.note };
    if (blind(l) && (r.state !== 'post' || r.players[l.id])) return r.state === 'post' ? { note: 'Match terminé, à toi de dire si c\'est passé', wait: true } : { note: r.note }; // pas de relevé en direct
    const line = r.players[l.id], done = r.state === 'post', live = !done;
    if ((l.t === 'p' || l.t === 'd') && done && Object.keys(r.players).length < (SPORTS[l.s].least || 0)) return { note: 'Terminé, stats pas encore publiées' }; // sinon le joueur passerait pour absent
    if (own(l)?.follow) return own(l).follow(l, r);
    if (l.t === 'd') {
      if (r.extra) return { note: 'Prolongation : à toi de dire si c\'est passé en 90 minutes', wait: true };
      const [a, b] = [line, r.players[l.id2]], of = (x) => (x ? SPORTS[l.s].stats[l.k].get(x) : 0);
      if (done && !(a && b)) return { v: null, ok: null, done, note: 'N\'a pas joué' };
      const v = of(a) - of(b);
      return { v, ok: !done ? undefined : v ? v > 0 : null, done, live, note: done && !v ? 'Égalité' : r.note };
    }
    if (l.t === 'r') { // décidé dès la fin du troisième tiers
      const s = l.reg ? SPORTS[l.s].spanOf(r, l.reg) : r, over = l.reg ? s.done : Boolean(r.sixty), gap = !l.reg && r.sixty === 'draw' ? 0 : s.home - s.away, v = l.who === 'draw' ? Math.abs(gap) : l.who === 'home' ? gap : -gap;
      return { v, ok: over ? (gap > 0 ? 'home' : gap < 0 ? 'away' : 'draw') === l.who : undefined, done: over, live: !over && live, note: r.note, p: over ? null : SPORTS[l.s].chanceNow(l, r) };
    }
    if (l.t === 'w') { // rien n'est sûr avant la fin (du match, ou du morceau choisi) : une avance se perd
      const s = cut90(l) ? SPORTS[l.s].spanOf(r, l.reg) : r, end = cut90(l) ? s.done : done, v = l.who === 'home' ? s.home - s.away : s.away - s.home;
      return { v, ok: end ? v >= l.n : undefined, done: end, live: live && !end, note: r.note, p: live && !end ? SPORTS[l.s].chanceNow(l, r) : null };
    }
    if (l.t === 'p' && line && r.extra) return SPORTS[l.s].late(l, r, line); // foot : la prolongation ne compte pas
    const part = l.t === 'g' && cut90(l) ? SPORTS[l.s].spanOf(r, l.reg) : null, cut = part?.done, [H, A] = part ? [part.home, part.away] : [r.home, r.away]; // un morceau du match : 60 minutes, mi-temps, quart-temps, tiers-temps
    const v = l.t === 'g' ? { both: H + A, home: H, away: A }[l.who] : line ? SPORTS[l.s].stats[l.k].get(line) : null;
    if (v == null) return { v, line, done, live, ok: done ? null : undefined, note: done ? 'N\'a pas joué' : r.note, p: live && !line && r.at < SPORTS[l.s].bench ? SPORTS[l.s].chanceNow(l, r) : null };
    const sure = SPORTS[l.s].stats[l.k]?.swing && (!done || r.cut) ? undefined : l.dir === 'over' ? (v >= l.n ? true : undefined) : v > l.n ? false : undefined; // un over atteint ne se perd plus
    if (r.cut && sure === undefined && r.sure?.(l) === undefined) return { v, line, ok: null, done, note: 'Abandon' };
    const ok = sure ?? r.sure?.(l) ?? (done || cut ? l.dir !== 'over' : undefined);
    return { v, line, ok, done: done || Boolean(cut), live: live && !cut, note: r.note, p: live && ok === undefined ? SPORTS[l.s].chanceNow(l, r) : null };
  }
  // Chance que tout le pari passe, maintenant. null si on ne sait pas (stat rare, ou même joueur dans deux lignes encore ouvertes).
  function chanceOfBet(b) {
    const seen = new Set(), open = [];
    let all = 1, going = false;
    for (const l of b.legs) {
      const f = follow(l);
      going ||= Boolean(f.live || f.done);
      if (f.ok === false) return { going: true, p: 0 };
      if (f.ok || (f.done && f.ok === null)) continue;
      const p = f.live ? f.p : l.p, key = l.t === 'p' ? `${l.s}|${l.id}` : slot(l);
      if (p == null || seen.has(key)) all = null;
      seen.add(key);
      if (l.gid) open.push({ ...l, p });
      if (all != null) all *= p;
    }
    if (all) for (const gid of new Set(open.map((l) => l.gid))) all *= lift(open.filter((l) => l.gid === gid));
    return { going, p: all && Math.min(all, ...open.map((l) => l.p)) };
  }
  // La ligue corrige parfois une stat après le match (une passe donnée à un autre) : une heure plus tard ou plus, on relit une fois.
  const again = (l) => Boolean(l.gid && l.res?.at && Date.now() - l.res.at > 36e5);
  const reread = (l) => again(l) && SPORTS[l.s].readAt(l.gid) > l.res.at + 36e5;
  // À suivre : les paris en cours, ceux à relire, et les combinés déjà perdus dont une ligne attend encore son résultat (trois jours au plus).
  const due = (b) => status(b) === 'open' || b.legs.some(again) || (!b.force && status(b) === 'lost' && b.legs.some((l) => l.gid && !l.res && Date.now() - l.date < 2592e5));
  // Va chercher les matchs des paris en cours, quatre à la fois ; vrai si un résultat vient d'être enregistré.
  function refresh() {
    let busy = 0;
    for (const [gid, key] of new Map(bets().filter(due).flatMap((b) => b.legs.filter((l) => l.gid && (l.res ? again(l) : l.date < Date.now() + (SPORTS[l.s].early || 0))).map((l) => [l.gid, l.s])))) {
      if (busy < 4 && SPORTS[key].watch(gid).busy) busy += 1;
    }
    return settle();
  }
  function settle() {
    const ended = [], fixed = [];
    let changed = false;
    const after = bets().map((b) => {
      if (!due(b)) return b;
      const next = { ...b, legs: b.legs.map((l) => {
        const f = l.res && !reread(l) ? null : follow({ ...l, res: null });
        if (!f?.done) return l;
        changed = true;
        return { ...l, res: { v: f.v ?? null, ok: f.ok ?? null, note: f.note || '', ...(!l.res && SPORTS[l.s].readAt && { at: Date.now() }) } };
      }) };
      if (DONE.includes(status(b)) && status(next) !== status(b)) fixed.push(Object.assign(next, { unseen: true }));
      if (status(b) !== 'open' || status(next) === 'open') return next;
      next.unseen = true; // gardé en vue sur l'accueil jusqu'à la prochaine visite de « Mes paris »
      ended.push(next);
      return next;
    });
    if (!changed) return false;
    saveBets(after);
    if (fixed.length) toast(`Stat corrigée après le match, ${WORDS[status(fixed[0])].toLowerCase()} : ${nameOf(fixed[0])}`, 'Voir', () => goTab('paris'));
    if (ended.length) {
      const sum = ended.reduce((a, b) => a + gain(b), 0), one = ended[0];
      const text = ended.length > 1 ? `${ended.length} paris terminés : ${euro(sum, true)}` : `${{ won: 'Gagné', lost: 'Perdu', void: 'Remboursé', fix: 'À corriger' }[status(one)]} : ${nameOf(one)}${sum ? `, ${euro(sum, true)}` : ''}`;
      if (S.root === 'paris' && !S.player) toast(text); else toast(text, 'Voir', () => goTab('paris'));
    }
    return true;
  }

  const nameOf = (b) => (b.legs.length > 1 ? `Combiné, ${b.legs.length} paris` : b.legs[0].name);
  const mark = (state, text) => h('i', { class: `bead ${{ true: 'ok', false: 'ko' }[state] || 'off'}`, 'data-roll': 'pop' }, text);
  // Ce qu'il reste à faire, en clair. Double-double : pas de seuil, on montre les stats qui comptent.
  const fixed = (l) => l.t === 'p' && SPORTS[l.s].stats[l.k].fixed;
  const totals = (x) => x.text ?? `${x.pts} pts, ${x.reb} reb, ${x.ast} pas`;
  const ticked = (l) => fixed(l) || Boolean(own(l)?.ticked); // oui ou non : une coche, pas un nombre
  const byGap = (l) => l.t === 'w' || l.t === 'd' || l.t === 'r'; // on montre une avance, pas un total
  function left(l, f) {
    if (f.ok === true) return 'C\'est passé';
    if (f.ok === false) return 'Raté';
    if (f.left) return f.left;
    if (f.v == null) return l.t !== 'p' ? '' : f.line ? 'Décidé à la fin du match' : 'Pas encore en jeu';
    if (l.who === 'draw' && f.v) return `${f.v} but${f.v > 1 ? 's' : ''} d'écart`;
    if (byGap(l)) return f.v === 0 ? 'À égalité' : f.v > 0 ? 'Devant' : 'Derrière'; // l'écart est dans la pastille
    if (fixed(l)) return totals(f.line);
    if (l.dir === 'over' ? f.v >= l.n : f.v > l.n) return l.dir === 'over' ? 'Bon pour l\'instant' : 'Dépassé pour l\'instant'; // une avance peut encore fondre
    return l.dir === 'over' ? `Encore ${l.n - f.v}` : f.v === l.n ? 'Limite atteinte' : `Marge de ${l.n - f.v}`;
  }
  // Avancée en direct : chrono, ce qu'il reste, et la barre jusqu'au seuil.
  const run = (l, f, quiet = false) => h('span', { class: `run ${f.ok === true ? 'r-ok' : f.ok === false ? 'r-ko' : ''}` },
    h('span', { class: 'run-top' }, !quiet && h('small', { class: 'onair num' }, f.note), h('small', { class: 'left' }, left(l, f))),
    f.v != null && !ticked(l) && !byGap(l) && track(l.n ? Math.min(100, (100 * f.v) / l.n) : 100));
  // big : ligne détaillée qu'on peut toucher (ou ce qu'il faut faire au toucher). quiet : même match que la ligne d'avant, rien à répéter.
  function legLine(l, big = false, quiet = false, alone = false) {
    const f = follow(l), when = l.date ? new Date(l.date) : null;
    const text = f.done && f.ok == null ? l.t === 'd' && f.v === 0 ? 'Égalité : vois la règle de ton bookmaker' : f.note === 'Abandon' ? 'Abandon, souvent remboursé' : 'Pas joué, pari annulé' : f.wait ? f.note : quiet ? '' : f.done ? l.match : f.note || (l.t === 'm' ? '' : when > Date.now() ? bits([`${dayWord(when)} ${hour(when)}`, l.match]) : l.match);
    const bead = ticked(l) && f.v != null ? (f.ok ? '✓' : f.done ? '✗' : '…') : f.v != null ? byGap(l) && l.who !== 'draw' ? plus(f.v) : String(f.v) : f.done ? '–' : '';
    const kids = [mark(f.ok === true ? 'true' : f.ok === false ? 'false' : '', bead),
      h('span', { class: 'txt' }, big && l.t !== 'm' ? [h('b', null, l.name), h('b', { class: 'x-bet' }, legText(l))] : h('b', null, l.t === 'm' ? l.name : `${l.t !== 'p' || l.name.length + legText(l).length < 32 ? l.name : `${l.name[0]}.\u00a0${tail(l.name)}`}, ${legText(l).replaceAll(' ', '\u00a0')}`), f.live ? run(l, f, quiet) : text && h('small', null, text)),
      f.live && f.p != null && !alone && h('b', { class: 'num b-now', 'data-roll': '', 'aria-label': `Chance en direct ${percent(f.p)}` }, percent(f.p))];
    if (!big || l.t !== 'p') return h('span', { class: 'b-leg' }, kids);
    const go = () => (typeof big === 'function' ? big : toPlayer)(l);
    return h('button', { type: 'button', class: 'b-leg', 'data-k': `leg-${slot(l)}`, onclick: go }, kids, chevron());
  }
  const WORDS = { won: 'Gagné', lost: 'Perdu', void: 'Remboursé', fix: 'Cote à corriger', open: 'En cours' };
  // Le coin en haut à droite : le résultat, ou la chance du moment.
  function headline(b, st) {
    if (st === 'won' || st === 'lost') return h('span', { class: `b-word ${st === 'won' ? 'good' : 'bad'}` }, h('b', { class: 'num' }, euro(gain(b), true)));
    if (st !== 'open') return h('span', { class: 'b-word' }, st === 'void' ? h('b', null, WORDS.void) : WORDS[st]);
    const { going, p } = chanceOfBet(b);
    if (p !== 0 && b.legs.some((l) => follow(l).wait)) return h('span', { class: 'b-word' }, h('b', null, 'À compléter'));
    if (!going) return h('span', { class: 'b-word' }, b.legs.every((l) => l.date > Date.now()) ? 'À venir' : WORDS.open);
    if (p === 0) return h('span', { class: 'b-word bad' }, h('b', null, 'Raté'));
    if (p === 1) return h('span', { class: 'b-word good' }, h('b', null, 'C\'est passé'));
    return h('span', { class: 'b-word' }, p == null ? h('span', { class: 'onair' }, 'En direct') : [h('b', { class: 'num strong', 'data-roll': '' }, percent(p)), ' en direct']);
  }
  function betCard(b) {
    const st = status(b), manual = b.legs.some((l) => l.t === 'm' || blind(l) || follow(l).wait);
    return h('button', { type: 'button', class: `card bet-card b-${st}`, 'data-k': `bet-${b.id}`, onclick: () => openBet(b.id) },
      h('span', { class: 'b-top' }, h('b', null, b.legs.length > 1 ? nameOf(b) : `${euro(b.stake)}, ${at(b.odds)}`), headline(b, st)),
      b.legs.map((l, i) => legLine(l, false, i > 0 && b.legs[i - 1].gid === l.gid, b.legs.length === 1)),
      h('span', { class: 'b-foot' }, b.legs.length > 1 && h('span', null, `${euro(b.stake)}, ${at(b.odds)}`),
        st === 'open' && h('span', null, manual ? 'Touche pour donner le résultat' : `Si ça passe : ${euro(b.stake * b.odds)}`),
        st === 'fix' && h('span', { class: 'bad' }, 'Un des paris est annulé : entre la cote recalculée par ton bookmaker'),
        DONE.includes(st) && h('span', null, dateText(new Date(endOf(b)), { day: 'numeric', month: 'short' })), b.p != null && h('span', null, `Estimé ${percent(b.p)}`)));
  }
  const running = () => bets().filter((b) => status(b) === 'open' && b.legs.some((l) => follow(l).live));
  function removeBet(id) {
    const all = bets();
    closeDialogs();
    saveBets(all.filter((x) => x.id !== id));
    render();
    toast('Pari supprimé', 'Annuler', () => { saveBets(all); render(); });
  }
  const group = (title, list, more, link) => list.length > 0 && h('section', { 'data-k': title }, link ? h('div', { class: 'line head-line' }, h('h2', null, title), link) : h('h2', null, title), h('div', { class: 'bets' }, list.map((b) => swipe(`sw-${b.id}`, betCard(b), `Supprimer le pari ${nameOf(b)}`, () => removeBet(b.id)))), more);
  // En haut des Suivis : tous les paris en direct. Sur l'accueil d'un sport : les siens, deux au plus, pour laisser voir le reste.
  function now(key) {
    const all = running(), shown = key ? all.filter((b) => b.legs.some((l) => l.s === key)).slice(0, 2) : all;
    return group('Mes paris en direct', shown, null, shown.length < all.length && h('button', { type: 'button', class: 'link', 'data-k': 'all-live', onclick: () => goTab('paris') }, `Voir les ${all.length}`));
  }
  // Sur l'accueil : ce qui s'est terminé depuis ta dernière visite de « Mes paris ».
  function ended() {
    const list = bets().filter((b) => b.unseen);
    if (!list.length) return null;
    const sum = list.reduce((a, b) => a + gain(b), 0), count = [['won', 'gagné'], ['lost', 'perdu'], ['void', 'remboursé'], ['fix', 'à corriger']].map(([k, word]) => [list.filter((b) => status(b) === k).length, word]).filter(([n]) => n);
    const said = list.length > 1 ? count.map(([n, word]) => `${n} ${word}${n > 1 && !word.includes(' ') ? 's' : ''}`).join(', ') : WORDS[status(list[0])];
    return h('div', { class: 'list', 'data-k': 'ended' }, h('button', { type: 'button', class: 'item', onclick: () => goTab('paris') },
      h('span', { class: 'glyph', 'aria-hidden': 'true' }, icon('ticket')), h('span', { class: 'txt' }, h('b', null, list.length > 1 ? `${list.length} paris terminés` : nameOf(list[0])), h('small', null, said)),
      h('span', { class: `val num ${sum > 0 ? 'good' : sum < 0 ? 'bad' : ''}` }, Math.abs(sum) < 1000 ? euro(sum, true) : euro(Math.round(sum), true).replace(',00', '')), chevron()));
  }
  const on = (gid) => group('Mes paris sur ce match', bets().filter((b) => b.legs.some((l) => l.gid === gid)));

  // Pendant le match : ce que vaut le pari à cet instant, pour juger une offre de retrait anticipé.
  function cash(b) {
    const { going, p } = status(b) === 'open' ? chanceOfBet(b) : {};
    if (!going || !p || p === 1) return null;
    return h('div', { class: 'card stack' }, h('dl', { class: 'chances' }, h('div', null, h('dt', null, 'Chance en direct'), h('dd', { class: 'num' }, percent(p))), h('div', null, h('dt', null, 'Valeur du pari'), h('dd', { class: 'num' }, euro(b.stake * b.odds * p)))),
      explain(`Si ton bookmaker propose un cash out, compare avec cette valeur (gain possible x chance). La chance tient compte du score, du temps restant et des stats déjà faites${b.p != null ? `, elle était de ${percent(b.p)} ${b.live ? 'quand tu l\'as pris' : 'avant le match'}` : ''}.`));
  }
  function openBet(id) {
    const typedHere = {};
    openSheet('Mon pari', () => {
      const b = bets().find((x) => x.id === id);
      if (!b) return [h('p', { class: 'empty' }, 'Pari supprimé.')];
      const put = (key, min) => (e) => { const v = number(e.target.value); if (v > min) edit(id, { [key]: Math.round(v * 100) / 100, ...(key === 'odds' && status(b) === 'fix' ? { fixed: true } : {}) }); else { e.target.value = show(b[key]); toast('Valeur non valable'); } };
      const auto = b.legs.some((l) => l.t === 'm' || blind(l) || follow(l).wait) ? 'En cours' : 'Auto';
      return [
        h('div', { class: 'card b-detail' }, b.legs.map((l, i) => legLine(l, true, i > 0 && b.legs[i - 1].gid === l.gid))),
        cash(b),
        h('div', { class: 'card stack' }, h('div', { class: 'two' }, field('Cote', 'e-odds', show(b.odds), (v) => { typedHere.odds = v; }, { onchange: put('odds', 1) }), field('Mise (€)', 'e-stake', show(b.stake), (v) => { typedHere.stake = v; }, { onchange: put('stake', 0) })),
          status(b) === 'fix' && h('p', { class: 'note' }, 'Un joueur du combiné n\'a pas joué. Ton bookmaker a baissé la cote : recopie la nouvelle ici.'),
          h('div', { class: 'stack tight' }, h('h3', null, 'Résultat'), seg('Résultat', [['', auto], ['won', 'Gagné'], ['lost', 'Perdu'], ['void', 'Remboursé']], b.force || '', (v) => edit(id, { force: v || null }), 'small')),
          auto === 'Auto' && h('p', { class: 'note' }, 'En Auto, le site valide tout seul à la fin du match.')),
        shareLink(b.legs, b.p),
        h('button', { type: 'button', class: 'link bad', onclick: () => removeBet(id) }, 'Supprimer ce pari')].filter(Boolean);
    }, { kind: 'bet', keep: true });
  }

  function openManual() {
    oops = '';
    Object.assign(typed, { name: '', odds: '', stake: '' });
    openSheet('Autre pari', () => {
      const box = h('div', { class: 'stack', 'data-solid': true }, verdict(null));
      const again = () => box.replaceChildren(...verdict(null));
      const save = () => { const ok = check(true); if (!ok) { paintSheet(); return; } add({ ...ok, p: null, legs: [{ t: 'm', name: typed.name.trim().slice(0, 120) }] }); Object.assign(typed, { name: '', odds: '', stake: '' }); closeDialogs(); render(); };
      return [h('p', { class: 'note' }, 'Pour un pari que le site ne connaît pas : rugby, Formule 1, vainqueur d\'un tournoi… Tu donneras le résultat toi-même.'),
        h('div', { class: 'card stack' }, field('Le pari', 'm-name', typed.name, (v) => { typed.name = v; }, { inputmode: 'text', placeholder: 'Toulouse gagne', maxlength: 120, class: 'left' }),
          h('div', { class: 'two' }, field('Cote', 'm-odds', typed.odds, (v) => { typed.odds = v; again(); }, { placeholder: '1,85' }), field('Mise (€)', 'm-stake', typed.stake, (v) => { typed.stake = v; again(); }, { placeholder: '10' })),
          box, oops && oopsLine(), h('button', { type: 'button', class: 'primary', onclick: save }, 'Enregistrer'))];
    });
  }

  // Un pari pris pendant le match : la chance retenue est celle du moment, le résultat se règle tout seul à la fin.
  function openLive(leg) {
    oops = '';
    Object.assign(typed, { odds: '', stake: '' });
    openSheet('Pari en direct', () => {
      const f = follow(leg), c = f.live && f.ok === undefined && f.p != null ? f.p : null;
      if (c == null) return [h('div', { class: 'card b-detail' }, legLine(leg, true)), h('p', { class: 'empty' }, f.ok === undefined ? 'La chance en direct n\'est pas disponible pour l\'instant.' : 'Ce pari est déjà joué.')];
      const box = h('div', { id: 'verdict', class: 'stack', 'data-solid': true }, verdict(c, true)), again = () => box.replaceChildren(...verdict(c, true));
      const save = () => { const ok = check(false); if (!ok) { paintSheet(); return; } add({ ...ok, p: c, live: true, legs: [leg] }); Object.assign(typed, { odds: '', stake: '' }); closeDialogs(); render(); };
      return [
        h('div', { class: 'card b-detail' }, legLine(leg, true)),
        h('div', { class: 'card stack' },
          h('dl', { class: 'chances' }, h('div', null, h('dt', null, 'Chance en ce moment'), h('dd', { class: 'num', 'data-roll': '' }, percent(c))), h('div', null, h('dt', null, 'Cote juste'), h('dd', { class: 'num' }, cote(c)))),
          h('div', { class: 'two' }, field('Cote du bookmaker', 'l-odds', typed.odds, (v) => { typed.odds = v; again(); }, { placeholder: '1,85' }), field('Mise (€)', 'l-stake', typed.stake, (v) => { typed.stake = v; again(); }, { placeholder: '10' })),
          box, oops && oopsLine(),
          h('button', { type: 'button', class: 'primary', 'data-k': 'save', onclick: save }, 'Enregistrer dans Mes paris')),
        h('p', { class: 'note' }, 'Le site ne place pas le pari chez un bookmaker, il le garde pour suivre ton résultat. Le direct a un peu de retard : vérifie le score avant de miser.')];
    }, { kind: 'bet', keep: true });
  }

  /* ---------- Bilan ---------- */
  let span = 'all';
  // Gains cumulés, pari après pari : une seule courbe autour de zéro.
  function curve(list) {
    if (list.length < 3) return null;
    let sum = 0;
    const pts = [{ v: 0 }, ...list.map((b) => ({ v: sum += gain(b), b }))];
    const top = Math.max(0, ...pts.map((p) => p.v)), low = Math.min(0, ...pts.map((p) => p.v)), size = top - low || 1;
    const x = (i) => (100 * i) / (pts.length - 1), y = (v) => 6 + (88 * (top - v)) / size;
    const dot = h('i', { class: 'c-dot', style: `left:${x(pts.length - 1)}%;top:${y(sum)}%` });
    const point = (e) => {
      const r = box.getBoundingClientRect(), i = Math.max(1, Math.min(pts.length - 1, Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1))));
      dot.style.left = `${x(i)}%`;
      dot.style.top = `${y(pts[i].v)}%`;
      showTip(r.left + (r.width * x(i)) / 100, r.top + (r.height * y(pts[i].v)) / 100, h('b', null, euro(pts[i].v, true)), h('div', null, nameOf(pts[i].b)), h('div', { class: gain(pts[i].b) >= 0 ? 'good' : 'bad' }, euro(gain(pts[i].b), true)));
    };
    const leave = () => { hideTip(); dot.style.left = '100%'; dot.style.top = `${y(sum)}%`; };
    const box = h('div', { class: 'curve', 'data-solid': true, role: 'img', 'aria-label': `Gains cumulés sur ${list.length} paris : ${euro(sum, true)}`, onpointermove: point, onpointerdown: point, onpointerleave: leave, onpointercancel: leave },
      s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('line', { class: 'c-zero', x1: 0, x2: 100, y1: y(0), y2: y(0) }), s('polyline', { class: 'c-line', points: pts.map((p, i) => `${x(i)},${y(p.v)}`).join(' ') })), dot);
    return h('div', { class: 'curve-box' }, h('div', { class: 'c-axis num', 'aria-hidden': 'true' }, [0, top, low].filter((v, i) => !i || Math.abs(v) > size * 0.16).map((v) => h('span', { style: `top:${y(v)}%` }, `${Math.round(v)} €`.replace('-', '−')))), box);
  }
  // Les paris gagnés ou perdus de la période, du plus ancien au plus récent.
  function playedOf(all) {
    const since = { week: 7, month: 30 }[span];
    return all.filter((b) => ['won', 'lost'].includes(status(b)) && (!since || endOf(b) > Date.now() - since * 864e5)).sort((a, b) => endOf(a) - endOf(b) || a.at - b.at);
  }
  // Où on gagne, où on perd.
  const SPORT = { nba: 'Basket', nhl: 'Hockey', foot: 'Football', tennis: 'Tennis', m: 'Autres' };
  const CUTS = {
    sport: (b) => { const all = [...new Set(b.legs.map((l) => l.s || 'm'))]; return all.length > 1 ? 'Plusieurs sports' : SPORT[all[0]]; },
    type: (b) => ['Paris simples', 'Combinés de 2', 'Combinés de 3'][b.legs.length - 1] || 'Combinés de 4 et plus',
    odds: (b) => (b.odds < 1.5 ? 'Moins de 1,50' : b.odds < 2 ? 'De 1,50 à 2' : b.odds < 3 ? 'De 2 à 3' : '3 et plus'),
  };
  let cut = 'sport';
  function cuts(all) {
    const played = playedOf(all), groups = new Map();
    if (played.length < 8) return null;
    for (const b of played) { const k = CUTS[cut](b), g = groups.get(k) || { n: 0, won: 0, stake: 0, net: 0, odds: 0 }; groups.set(k, { n: g.n + 1, won: g.won + (status(b) === 'won'), stake: g.stake + b.stake, net: g.net + gain(b), odds: b.odds }); }
    const rows = [...groups].sort(cut === 'odds' ? ([, a], [, b]) => a.odds - b.odds : ([, a], [, b]) => b.net - a.net);
    return h('section', { class: 'card stack', 'data-k': 'cuts' }, h('h2', null, 'Où tu gagnes, où tu perds'), seg('Ranger par', [['sport', 'Sport'], ['type', 'Type'], ['odds', 'Cote']], cut, (v) => { cut = v; render(); }),
      h('div', { class: 'cuts' }, rows.map(([k, g]) => h('div', { 'data-k': k }, h('b', null, k), h('b', { class: `num ${g.net > 0 ? 'good' : g.net < 0 ? 'bad' : ''}` }, euro(g.net, true)), h('small', null, `${g.won} sur ${g.n}, misé ${euro(g.stake)}`), h('small', { class: 'num' }, `${g.net > 0 ? '+' : ''}${Math.round((100 * g.net) / g.stake)} %`.replace('-', '−'))))),
      played.length < 40 && h('p', { class: 'note' }, 'Avec peu de paris, la chance pèse encore beaucoup dans ces chiffres.'));
  }
  function summary(all) {
    if (!all.some((b) => DONE.includes(status(b)))) { // rien de terminé : ce qui est en jeu parle plus qu'un bilan vide
      const stake = all.reduce((a, b) => a + b.stake, 0), back = all.reduce((a, b) => a + b.stake * b.odds, 0), many = all.length > 1;
      return h('section', { class: 'card' }, h('dl', { class: 'chances' }, h('div', null, h('dt', null, `En jeu, ${all.length} pari${many ? 's' : ''}`), h('dd', { class: 'num' }, euro(stake))), h('div', null, h('dt', null, many ? 'Si tout passe' : 'Si ça passe'), h('dd', { class: 'num' }, euro(back)))));
    }
    const played = playedOf(all), won = played.filter((b) => status(b) === 'won').length;
    const stake = played.reduce((a, b) => a + b.stake, 0), net = played.reduce((a, b) => a + gain(b), 0), known = played.filter((b) => b.p != null);
    const fact = (k, v) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v));
    const rate = (v) => `${Math.round(v)} %`;
    return h('section', { class: 'card stack bilan' }, seg('Période du bilan', [['week', '7 jours'], ['month', '30 jours'], ['all', 'Tout']], span, (v) => { span = v; render(); }),
      played.length ? [
        h('div', null, h('p', { class: 'over' }, net >= 0 ? 'Gains' : 'Pertes'), h('div', { class: `net num ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}` }, euro(net, true))),
        h('dl', { class: 'facts' }, fact('Réussis', `${won}/${played.length}`), fact('Misé', euro(stake)), fact('Rendement', `${net > 0 ? '+' : ''}${rate((100 * net) / stake)}`.replace('-', '−'))),
        curve(played),
        known.length >= 5 && h('p', { class: 'note' }, `Sur ${known.length} paris estimés, le site en attendait ${rate((100 * known.reduce((a, b) => a + b.p, 0)) / known.length)} de réussis. Tu en as ${rate((100 * known.filter((b) => status(b) === 'won').length) / known.length)}.`),
      ] : h('p', { class: 'empty' }, 'Aucun pari terminé sur cette période.'));
  }

  // Sur l'accueil : le mois en une ligne, avec sa courbe.
  function brief() {
    const all = bets(), ended = all.filter((b) => ['won', 'lost'].includes(status(b))).sort((a, b) => endOf(a) - endOf(b) || a.at - b.at), open = all.filter((b) => !DONE.includes(status(b)));
    const month = ended.filter((b) => endOf(b) > Date.now() - 30 * 864e5), list = month.length ? month : ended, still = open.length > 0 && `${open.length} en cours`;
    if (!all.length || (!ended.length && !open.length)) return null;
    const card = (title, value, tone, sub, more) => h('button', { type: 'button', class: 'card gains', 'data-k': 'gains', onclick: () => goTab('paris') }, h('span', { class: 'txt' }, h('small', null, title), h('b', { class: `num ${tone}` }, value), h('small', null, bits(sub))), more, chevron());
    if (!ended.length) return card('En jeu', euro(open.reduce((a, b) => a + b.stake, 0)), '', [`${open.length} pari${open.length > 1 ? 's' : ''}`, `${euro(open.reduce((a, b) => a + b.stake * b.odds, 0))} si tout passe`]);
    const net = list.reduce((a, b) => a + gain(b), 0), won = list.filter((b) => status(b) === 'won').length;
    let sum = 0;
    const pts = [0, ...list.map((b) => sum += gain(b))], top = Math.max(...pts), size = top - Math.min(...pts) || 1, y = (v) => (4 + (32 * (top - v)) / size).toFixed(1);
    const line = list.length > 2 && s('svg', { class: 'spark', viewBox: '0 0 100 40', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('line', { class: 'c-zero', x1: 0, x2: 100, y1: y(0), y2: y(0) }), s('polyline', { class: 'c-line', points: pts.map((v, i) => `${((100 * i) / (pts.length - 1)).toFixed(1)},${y(v)}`).join(' ') }));
    return card(month.length ? 'Mes gains, 30 jours' : 'Mes gains', euro(net, true), net > 0 ? 'good' : net < 0 ? 'bad' : '', [`${won} réussi${won > 1 ? 's' : ''} sur ${list.length}`, still], line);
  }

  let shown = 12;
  function view() {
    if (bets().some((b) => b.unseen)) saveBets(bets().map(({ unseen, ...b }) => b)); // c'est vu
    queueMicrotask(() => { if (refresh()) render(); });
    const hot = running(), all = bets(), open = all.filter((b) => !DONE.includes(status(b)) && !hot.some((x) => x.id === b.id)), done = all.filter((b) => DONE.includes(status(b))).sort((a, b) => endOf(b) - endOf(a) || b.at - a.at);
    const head = h('div', { class: 'pagehead' }, h('h1', { class: 'large' }, 'Mes paris'), all.length > 0 && h('button', { type: 'button', class: 'link', 'data-k': 'manual', onclick: openManual }, 'Autre pari'));
    const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const foot = h('div', { class: 'stack tight' },
      safe(),
      h('p', { class: 'note' }, app ? 'Tes paris sont enregistrés sur cet appareil.' : 'Tes paris sont enregistrés sur cet appareil. En navigation privée, ils disparaissent quand tu fermes la page : ajoute le site à l\'écran d\'accueil pour les garder.'),
      h('p', { class: 'note' }, 'Les jeux d\'argent peuvent rendre dépendant. Besoin d\'en parler ? Joueurs Info Service : ', h('a', { href: 'tel:0974751313' }, '09 74 75 13 13'), '.'));
    if (!all.length) {
      return h('div', { class: 'page' }, h('div', null, head, h('div', { class: 'card empty' }, h('span', { class: 'glyph big-glyph' }, icon('ticket')), h('b', null, 'Suis tes vrais résultats'), 'Touche + à côté d\'un pari, entre la cote et ta mise. Après le match, le site le valide tout seul et calcule tes gains.',
        h('button', { type: 'button', class: 'primary', onclick: () => goTab('accueil') }, 'Voir les paris du jour'), h('button', { type: 'button', class: 'link', onclick: openManual }, 'Écrire un pari moi-même'))), foot);
    }
    return h('div', { class: 'page wide' }, h('div', null, head, !hot.length && h('div', { class: 'duo' }, summary(all), cuts(all))),
      group('En direct', hot), hot.length > 0 && h('div', { class: 'duo' }, summary(all), cuts(all)),
      group('En cours', open),
      group('Terminés', done.slice(0, shown), done.length > shown && h('button', { type: 'button', class: 'more', onclick: () => { shown = 999; render(); } }, `Afficher les ${done.length} paris`)), foot);
  }

  /* ---------- Sauvegarde ---------- */
  const safe = () => h('div', { class: 'list', 'data-k': 'safe' }, h('button', { type: 'button', class: 'item', onclick: openBackup }, h('span', { class: 'glyph' }, icon('sync')), h('span', { class: 'txt' }, h('b', null, 'Sauvegarder ou restaurer'), h('small', null, 'Tes paris et tes suivis')), chevron()));
  // On ne garde d'un fichier ou d'un lien que ce qu'on sait relire.
  function cleanLeg(l) {
    if (!l || typeof l.name !== 'string') return null;
    const res = l.res ? { v: Number.isFinite(l.res.v) ? l.res.v : null, ok: typeof l.res.ok === 'boolean' ? l.res.ok : null, note: '' } : undefined;
    if (l.t === 'm') return { t: 'm', name: l.name.slice(0, 120), res };
    if (!/^((atp|wta)-\d{8}-)?\d+$/.test(l.gid) || !Number.isFinite(l.date) || !Number.isFinite(l.n) || !['over', 'under'].includes(l.dir)) return null;
    const from = SPORTS[l.s]?.peek ? l.s : 'nba';
    const common = { t: l.t, s: from, name: l.name.slice(0, 120), color: /^[0-9a-f]{3,6}$/i.test(l.color) ? l.color : '8e8e93', gid: l.gid, date: l.date, match: String(l.match || '').slice(0, 80), n: l.n, dir: l.dir, p: Number.isFinite(l.p) ? l.p : null, res };
    const special = SPORTS[from].bets?.[l.t];
    if (special) { const more = special.clean(l); return more ? { ...common, ...more } : null; }
    if (l.t === 'p') return /^((atp|wta):[a-z0-9-]+|\d+)$/.test(l.id) && SPORTS[from].stats[l.k] ? { ...common, id: l.id, k: l.k, ...([0, 1].includes(l.side) && { side: l.side }), ...(Array.isArray(l.parts) && l.parts.length === 3 && l.parts.every((x) => x >= 0 && x <= 1) && { parts: l.parts }) } : null;
    if (l.t === 'd') return [l.id, l.id2].every((x) => /^\d+$/.test(x)) && SPORTS[from].stats[l.k] ? { ...common, id: l.id, id2: l.id2, k: l.k, ...([0, 1].includes(l.side) && { side: l.side }) } : null;
    if (l.t === 'w') return ['home', 'away'].includes(l.who) && Number.isInteger(l.n) ? { ...common, who: l.who, ...([1, 2].includes(l.reg) && (SPORTS[from].leads || SPORTS[from].ninety) && { reg: l.reg }) } : null;
    if (l.t === 'r') return from === 'nhl' && ['home', 'draw', 'away'].includes(l.who) ? { ...common, who: l.who, ...(l.reg === 2 && { reg: 2 }) } : null;
    return l.t === 'g' && ['both', 'home', 'away'].includes(l.who) ? { ...common, who: l.who, ...([1, 2].includes(l.reg) && SPORTS[from]?.spanSay && { reg: l.reg }) } : null;
  }
  function cleanBet(b) {
    const ok = b && typeof b === 'object' && /^\d+$/.test(b.id) && b.at > 0 && b.odds > 1 && b.stake > 0 && Array.isArray(b.legs) && b.legs.length && b.legs.length <= 30;
    if (!ok) return null;
    const list = b.legs.map(cleanLeg);
    return list.includes(null) ? null : { id: b.id, at: b.at, odds: b.odds, stake: b.stake, p: Number.isFinite(b.p) ? b.p : null, force: DONE.includes(b.force) ? b.force : null, fixed: Boolean(b.fixed), ...(b.live && { live: true }), legs: list };
  }
  function cleanFollow(f) {
    const ok = f && Object.hasOwn(SPORTS, f.s) && /^((atp|wta):[a-z0-9-]+|\d+)$/.test(f.id) && typeof f.name === 'string' && Object.hasOwn(SPORTS[f.s].stats, f.stat) && Number.isInteger(f.n) && ['over', 'under'].includes(f.dir);
    return ok ? { s: f.s, id: f.id, name: f.name.slice(0, 80), color: /^[0-9a-f]{3,6}$/i.test(f.color) ? f.color : null, photo: /^https:\/\/a\.espncdn\.com\//.test(f.photo) ? f.photo : null, stat: f.stat, n: f.n, dir: f.dir } : null;
  }
  function cleanTeam(t) {
    const ok = t && SPORTS[t.s]?.teamCard && Object.hasOwn(SPORTS, t.s) && /^\d+$/.test(t.id) && /^[A-Z0-9]{2,5}$/i.test(t.abbr) && typeof t.name === 'string';
    return ok ? { s: t.s, id: t.id, abbr: t.abbr, name: t.name.slice(0, 60), full: String(t.full || t.name).slice(0, 60), color: /^[0-9a-f]{6}$/i.test(t.color) ? t.color : null, ...(/^[a-z]{2,5}$/.test(t.flag) && { flag: t.flag }) } : null;
  }
  function openBackup() {
    const some = (n, one, many = one) => (n ? `${n} ${n > 1 ? many : one}` : ''), count = (a, b, c) => [some(a, 'pari', 'paris'), some(b, 'joueur suivi', 'joueurs suivis'), some(c, 'équipe suivie', 'équipes suivies')].filter(Boolean).join(', ');
    const mineNow = () => count(bets().length, follows().length, myTeams().length);
    const send = async () => {
      const file = new File([JSON.stringify({ app: 'cotecote', paris: bets(), suivis: follows(), equipes: myTeams() })], `cotecote-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
      try {
        if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { await navigator.share({ files: [file] }); return; }
      } catch (e) { if (e.name === 'AbortError') return; }
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1e4);
    };
    const read = async (e) => {
      try {
        const kept = JSON.parse(await e.target.files[0].text()), found = kept.paris.map(cleanBet).filter(Boolean), mine = bets();
        const stars = follows(), back = (Array.isArray(kept.suivis) ? kept.suivis : []).map(cleanFollow).filter((f) => f && !stars.some((x) => sameBet(x, f)));
        store.set('suivis', [...stars, ...back]);
        const squads = myTeams(), more = (Array.isArray(kept.equipes) ? kept.equipes : []).map(cleanTeam).filter((t) => t && !squads.some((x) => sameTeam(x, t)));
        store.set('equipes', [...squads, ...more]);
        const fresh = found.filter((b) => !mine.some((x) => x.id === b.id));
        saveBets([...fresh, ...mine].sort((a, b) => b.at - a.at));
        closeDialogs();
        render();
        toast(fresh.length + back.length + more.length ? `Restauré : ${count(fresh.length, back.length, more.length)}` : 'Rien de nouveau dans ce fichier');
      } catch { closeDialogs(); toast('Ce fichier n\'est pas une sauvegarde CoteCote'); }
    };
    openSheet('Sauvegarde', () => [h('p', { class: 'note' }, 'La sauvegarde est un petit fichier à garder où tu veux (Fichiers, message à toi-même). Restaurer ajoute ce qu\'il contient à ce qui est déjà là. À faire avant de supprimer l\'appli de ton écran d\'accueil ou de changer de téléphone : sinon tout est perdu.'),
      h('button', { type: 'button', class: 'primary', disabled: !mineNow(), onclick: send }, mineNow() ? `Sauvegarder ${mineNow()}` : 'Rien à sauvegarder'),
      h('label', { class: 'more filebtn' }, 'Restaurer un fichier', h('input', { type: 'file', class: 'file', accept: '.json,application/json', onchange: read }))]);
  }

  /* ---------- Sur la fiche joueur : ce pari, pour le match du jour ---------- */
  function offer() {
    const o = SPORTS[S.sport].offer?.(S.player, S.bet);
    if (o === undefined && SPORTS[S.sport].offer) return h('div', { class: 'offer ghost' });
    if (!o) return null;
    const { leg } = o;
    if (o.started) {
      const f = follow(leg), st = SPORTS[S.sport].stats[S.bet.stat];
      if ((!f.live && !f.done) || (f.done && (f.v == null || S.recent.some((g) => g.id === leg.gid)))) return null; // déjà dans la liste des matchs
      const score = f.v == null ? left(leg, f) : st.fixed && (!st.show || (f.live && f.line.text)) ? totals(f.line) : units(st, f.v);
      if (f.done) return h('div', { class: 'offer' }, mark(f.ok ? 'true' : 'false', st.fixed ? (f.ok ? '✓' : '✗') : String(f.v)), h('span', { class: 'txt' }, h('small', null, `Terminé ${o.text}`), h('b', null, `${score}, ${f.ok ? 'ça passe' : 'raté'}`)));
      return h('div', { class: 'offer o-live' }, h('span', { class: 'txt' }, h('span', { class: 'line' }, h('small', { class: 'onair' }, `En direct ${o.text}`), f.p != null && h('b', { class: 'num b-now' }, percent(f.p))), h('b', null, score)), run(leg, f),
        f.p != null && f.ok === undefined && h('button', { type: 'button', class: 'link', 'data-k': 'take', onclick: () => openLive({ ...Object.fromEntries(FIELDS.filter((x) => leg[x] != null && x !== 'u').map((x) => [x, leg[x]])) }) }, 'Enregistrer ce pari en direct'));
    }
    return h('div', { class: 'offer' }, h('span', { class: 'txt' }, h('small', null, o.text), h('b', null, o.gone ? o.gone : leg.p == null ? 'Pas d\'estimation pour ce pari' : `${percent(leg.p)} de chance, cote juste ${cote(leg.p)}`),
      o.why && !o.gone && leg.p != null && h('small', null, o.why),
      o.line > 0 && !o.gone && h('button', { type: 'button', class: 'o-line', 'aria-label': `Ligne des bookmakers : ${dec(o.line)}. Régler le pari dessus`, onclick: () => { S.bet = { ...S.bet, dir: 'over' }; setN(Math.ceil(o.line)); } }, 'Ligne des bookmakers : ', h('b', { class: 'num' }, dec(o.line)))), !o.gone && addButton(leg));
  }

  // Une carte des Suivis pendant le match : l'avancée du seuil suivi.
  const progress = (f, gid) => {
    const leg = { t: 'p', s: f.s, id: f.id, gid, k: f.stat, n: f.n, dir: f.dir }, x = follow(leg);
    return x.live ? h('span', { class: 'f-live' }, mark(x.ok === true ? 'true' : x.ok === false ? 'false' : '', fixed(leg) ? (x.ok ? '✓' : '…') : String(x.v ?? '–')), run(leg, x)) : null;
  };

  return { has, toggle, edge, fill, openLive, receive, row, chance: together, paintBar, view, refresh, offer, now, brief, ended, on, progress, follow, legLine, safe, hot: () => running().length };
})();
