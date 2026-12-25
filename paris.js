'use strict';
/* Ticket en préparation, paris enregistrés et leur résultat. Tout reste sur l'appareil (localStorage).
   Une ligne de pari (leg) : t = 'p' joueur, 'g' points d'un match, 'm' écrite à la main. */
const PARIS = (() => {
  const euro = (v, sign) => `${sign && v > 0 ? '+' : ''}${v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}`.replace('-', '−');
  const number = (text) => { const v = Number(String(text).replace(',', '.').replace(/[\s€]/g, '')); return Number.isFinite(v) ? v : NaN; };
  const at = (v) => `cote ${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const show = (v) => (v ? String(v).replace('.', ',') : '');

  /* ---------- Ticket ---------- */
  const slot = (l) => (l.t === 'p' ? `${l.gid}|${l.id}|${l.k}` : `${l.gid}|${l.who}`);
  const same = (a, b) => slot(a) === slot(b) && a.n === b.n && a.dir === b.dir;
  const legs = () => store.get('ticket', []).filter((l) => l.date > Date.now() - 432e5); // les vieux matchs sortent tout seuls
  const typed = { odds: '', stake: '', name: '' };
  const has = (leg) => legs().some((l) => same(l, leg));
  const FIELDS = ['t', 's', 'id', 'who', 'name', 'color', 'gid', 'date', 'match', 'k', 'n', 'dir', 'p', 'u'];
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

  // Chance que tout passe. Entre joueurs différents on multiplie (vérifié sur la saison) ;
  // pour un même joueur, on regarde aussi les matchs où les deux seraient passés ensemble.
  function together(list) {
    if (!list.length || list.some((l) => l.p == null)) return null;
    const groups = new Map();
    list.forEach((l, i) => { const key = l.t === 'p' ? l.id : `x${i}`; groups.set(key, [...(groups.get(key) || []), l]); });
    let all = 1;
    for (const g of groups.values()) {
      let c = g.reduce((a, l) => a * l.p, 1);
      const n = g[0].u?.length;
      if (g.length > 1 && n && g.every((l) => l.u?.length === n)) {
        const seen = g[0].u.reduce((a, _, i) => a + g.reduce((b, l) => b * l.u[i], 1), 0) / n, trust = n / (n + 10);
        c = Math.min(trust * seen + (1 - trust) * c, ...g.map((l) => l.p));
      }
      all *= c;
    }
    return all;
  }

  const legText = (l) => (l.t === 'p' ? betName({ stat: l.k, n: l.n, dir: l.dir }, l.s) : l.t === 'g' ? `${l.n} points ou ${l.dir === 'over' ? '+' : 'moins'}` : '');
  const face = (l) => (l.t === 'p' ? avatar({ name: l.name, color: l.color, photo: SPORTS[l.s]?.face?.(l.id) }) : h('span', { class: 'glyph', 'aria-hidden': 'true' }, icon(l.t === 'g' ? 'nba' : 'ticket')));

  const addButton = (leg, label = `${leg.name}, ${legText(leg)}`) => {
    const on = has(leg);
    return h('button', { type: 'button', class: 'add', 'data-k': `add-${slot(leg)}-${leg.n}`, 'aria-pressed': String(on), 'aria-label': `${on ? 'Retirer du' : 'Ajouter au'} ticket : ${label}`, onclick: () => toggle(leg) }, icon(on ? 'check' : 'plus'));
  };
  // Une proposition : toucher la ligne ouvre le joueur, toucher + l'ajoute au ticket.
  const row = (l, sub, onopen) => h('div', { class: 'pick' },
    h('button', { type: 'button', class: 'pick-in', onclick: onopen }, face(l),
      h('span', { class: 'txt' }, h('b', null, l.name), h('b', { class: 'x-bet' }, legText(l)), h('small', null, sub)),
      h('span', { class: 'x-odds' }, h('b', { class: 'num' }, percent(l.p)), h('small', null, `cote ${cote(l.p)}`))),
    addButton(l));

  // Le ticket avec les dernières infos connues (absents, matchs joués depuis) ; load = aller les chercher.
  const fresh = (load) => legs().map((l) => { const f = SPORTS[l.s]?.refresh?.(l, load); return f ? { ...l, p: f.p, u: f.u, gone: f.gone } : l; });

  // Barre du ticket : au-dessus des onglets, et en bas de la feuille ouverte.
  let painted = '';
  function paintBar() {
    const list = fresh(false), c = together(list), look = `${list.length}/${c}`;
    if (look === painted) return;
    painted = look;
    document.body.classList.toggle('has-ticket', list.length > 0);
    const bar = () => h('button', { type: 'button', class: 'tkt', onclick: openTicket }, h('span', { class: 'tkt-n num' }, String(list.length)),
      h('span', { class: 'txt' }, h('b', null, list.length > 1 ? 'Mon combiné' : 'Mon ticket'), h('small', null, c == null ? 'Chance inconnue' : `${percent(c)} de chance · cote juste ${cote(c)}`)), h('span', { class: 'tkt-go' }, 'Voir'), chevron());
    ['ticket', 'sheet-ticket'].forEach((id) => { $(id).hidden = !list.length; $(id).replaceChildren(...(list.length ? [bar()] : [])); });
  }

  const field = (label, key, value, oninput, more = {}) => h('label', { class: 'entry' }, h('span', null, label),
    h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', 'data-k': key, value, oninput: (e) => { oops = ''; $('sheet-body').querySelector('[role=alert]')?.remove(); oninput(e.target.value); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, ...more }));

  // Ce que vaut la cote proposée face à la chance estimée.
  function verdict(c) {
    const odds = number(typed.odds), stake = number(typed.stake), out = [];
    if (odds > 1 && stake > 0) out.push(h('p', { class: 'win' }, 'Si ça passe : ', h('b', { class: 'num' }, euro(odds * stake)), ` (${euro((odds - 1) * stake, true)})`));
    if (odds > 1 && c != null) {
      const edge = c * odds - 1, per = Math.round(Math.abs(edge) * 100);
      if (edge > 0.03) out.push(h('p', { class: 'verdict v-ok' }, h('b', null, 'Bonne cote'), ` : au-dessus de la cote juste (${cote(c)}).`, edge > 0.2 && ' L\'écart est très grand : vérifie les blessures, le bookmaker sait peut-être quelque chose.'));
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

  function ticketView() {
    const now = fresh(true);
    if (!now.length) return [h('div', { class: 'empty' }, h('b', null, 'Ticket vide'), 'Touche + à côté d\'un pari pour l\'ajouter ici. Ajoutes-en plusieurs pour faire un combiné.')];
    const c = together(now);
    const games = now.map((l) => l.gid), players = now.filter((l) => l.t === 'p').map((l) => l.id);
    const linked = now.some((l) => l.t === 'g' && games.filter((x) => x === l.gid).length > 1);
    const box = h('div', { id: 'verdict', class: 'stack' }, verdict(c));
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
      h('div', { class: 'card legs' }, now.map((l) => h('div', { class: 'leg' }, face(l),
        h('span', { class: 'txt' }, h('b', null, l.name), h('b', { class: 'x-bet' }, legText(l)), h('small', null, l.gone ? h('span', { class: 'bad' }, 'Annoncé absent') : l.match)),
        h('b', { class: 'num leg-p' }, l.p == null ? '–' : percent(l.p)),
        h('button', { type: 'button', class: 'drop', 'data-k': `drop-${slot(l)}`, 'aria-label': `Retirer ${l.name}, ${legText(l)}`, onclick: () => setLegs(legs().filter((x) => !same(x, l))) }, icon('close'))))),
      h('div', { class: 'card stack' },
        h('dl', { class: 'chances' }, h('div', null, h('dt', null, now.length > 1 ? 'Chance que tout passe' : 'Chance que ça passe'), h('dd', { class: 'num' }, c == null ? '–' : percent(c))), h('div', null, h('dt', null, 'Cote juste'), h('dd', { class: 'num' }, c == null ? '–' : cote(c)))),
        c == null && h('p', { class: 'note' }, 'Un des paris ne peut pas être estimé (stat rare ou trop peu de matchs). Tu peux quand même l\'enregistrer.'),
        new Set(players).size < players.length && h('p', { class: 'note' }, 'Plusieurs paris sur le même joueur : ils passent souvent ensemble, le calcul en tient compte.'),
        linked && h('p', { class: 'note' }, 'Des paris de ce ticket dépendent du même match : la vraie chance peut être un peu différente.'),
        h('div', { class: 'two' }, field('Cote du bookmaker', 'odds', typed.odds, (v) => { typed.odds = v; again(); }, { placeholder: '1,85' }), field('Mise (€)', 'stake', typed.stake, (v) => { typed.stake = v; again(); }, { placeholder: '10' })),
        box, oops && oopsLine(),
        h('button', { type: 'button', class: 'primary', 'data-k': 'save', onclick: save }, 'Enregistrer dans Mes paris')),
      h('p', { class: 'note' }, 'Le site ne place pas le pari chez un bookmaker, il le garde pour suivre ton résultat.'),
      h('button', { type: 'button', class: 'link', 'data-k': 'empty', onclick: () => { closeDialogs(); setLegs([]); } }, 'Vider le ticket')].filter(Boolean);
  }
  function openTicket() { oops = ''; openSheet(legs().length > 1 ? 'Mon combiné' : 'Mon ticket', ticketView, { kind: 'ticket', keep: true }); }

  /* ---------- Paris enregistrés ---------- */
  const bets = () => store.get('paris', []);
  const saveBets = (list) => store.set('paris', list);
  function add(bet) {
    saveBets([{ id: `${Date.now()}`, at: Date.now(), force: null, ...bet }, ...bets()]);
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

  const results = new Map(); // résultats des matchs suivis, relus toutes les 40 secondes
  function follow(l) {
    if (l.res) return { ...l.res, done: true };
    const r = results.get(l.gid)?.value;
    if (l.t === 'm' || !r || r.state === 'pre') return {};
    if (r.state === 'off') return { note: r.note };
    const line = r.players[l.id];
    const v = l.t === 'g' ? { both: r.home + r.away, home: r.home, away: r.away }[l.who] : line ? SPORTS[l.s].stats[l.k].get(line) : null;
    const done = r.state === 'post';
    if (v == null) return { v, done, ok: null, note: done ? 'N\'a pas joué' : r.note };
    const ok = l.dir === 'over' ? (v >= l.n ? true : done ? false : undefined) : v > l.n ? false : done ? true : undefined; // un over atteint ne se perd plus
    return { v, ok, done, note: r.note };
  }
  let checking = false;
  async function refresh() {
    if (checking) return;
    checking = true;
    try {
      const due = [...new Set(bets().filter((b) => status(b) === 'open').flatMap((b) => b.legs.filter((l) => l.gid && !l.res && l.date < Date.now()).map((l) => l.gid)))]
        .filter((gid) => !(results.get(gid)?.at > Date.now() - 4e4));
      if (!due.length) return;
      for (let i = 0; i < due.length; i += 4) {
        await Promise.all(due.slice(i, i + 4).map(async (gid) => { try { results.set(gid, { at: Date.now(), value: await SPORTS.nba.result(gid) }); } catch { /* on réessaiera au prochain passage */ } }));
      }
      settle();
    } finally { checking = false; }
  }
  function settle() {
    const before = bets(), ended = [];
    let changed = false;
    const after = before.map((b) => {
      if (status(b) !== 'open') return b;
      const next = { ...b, legs: b.legs.map((l) => { const f = l.res ? null : follow(l); if (!f?.done) return l; changed = true; return { ...l, res: { v: f.v ?? null, ok: f.ok ?? null, note: f.note || '' } }; }) };
      if (status(next) !== 'open') ended.push(next);
      return next;
    });
    if (changed) saveBets(after);
    if (S.root === 'paris' && !S.player) render();
    if (!ended.length) return;
    const sum = ended.reduce((a, b) => a + gain(b), 0), one = ended[0];
    const text = ended.length > 1 ? `${ended.length} paris terminés : ${euro(sum, true)}` : `${{ won: 'Gagné', lost: 'Perdu', void: 'Remboursé', fix: 'À corriger' }[status(one)]} : ${nameOf(one)}${sum ? `, ${euro(sum, true)}` : ''}`;
    if (S.root === 'paris' && !S.player) toast(text); else toast(text, 'Voir', () => goTab('paris'));
  }

  const nameOf = (b) => (b.legs.length > 1 ? `Combiné, ${b.legs.length} paris` : b.legs[0].name);
  const mark = (state, text) => h('i', { class: `bead ${{ true: 'ok', false: 'ko' }[state] || 'off'}` }, text);
  function legLine(l) {
    const f = follow(l), live = !f.done && f.v !== undefined;
    const when = l.date ? new Date(l.date) : null;
    const text = f.done ? (f.ok == null ? 'Pas joué, pari annulé' : l.match) : live ? f.note : f.note || (l.t === 'm' ? '' : when > Date.now() ? `${dayWord(when)} ${hour(when)} · ${l.match}` : l.match);
    const state = f.ok === true ? 'true' : f.ok === false ? 'false' : '';
    return h('span', { class: 'b-leg' }, mark(state, f.v != null ? String(f.v) : f.done ? '–' : ''),
      h('span', { class: 'txt' }, h('b', null, l.t === 'm' ? l.name : `${l.name}, ${legText(l)}`), text && h('small', { class: live ? 'onair' : null }, text)));
  }
  const WORDS = { won: 'Gagné', lost: 'Perdu', void: 'Remboursé', fix: 'Cote à corriger', open: 'En cours' };
  function betCard(b) {
    const st = status(b), g = gain(b), manual = b.legs.some((l) => l.t === 'm');
    return h('button', { type: 'button', class: `card bet-card b-${st}`, 'data-k': `bet-${b.id}`, onclick: () => openBet(b.id) },
      h('span', { class: 'b-top' }, h('b', null, b.legs.length > 1 ? nameOf(b) : `${euro(b.stake)}, ${at(b.odds)}`), h('span', { class: `b-word ${st === 'won' ? 'good' : st === 'lost' ? 'bad' : ''}` }, DONE.includes(st) ? h('b', { class: 'num' }, st === 'void' ? 'Remboursé' : euro(g, true)) : WORDS[st])),
      b.legs.map(legLine),
      h('span', { class: 'b-foot' }, b.legs.length > 1 && h('span', null, `${euro(b.stake)}, ${at(b.odds)}`),
        st === 'open' && h('span', null, manual ? 'Touche pour donner le résultat' : `Si ça passe : ${euro(b.stake * b.odds)}`),
        st === 'fix' && h('span', { class: 'bad' }, 'Un joueur n\'a pas joué : entre la cote recalculée par ton bookmaker'),
        DONE.includes(st) && h('span', null, new Date(endOf(b)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })), b.p != null && h('span', null, `Estimé ${percent(b.p)}`)));
  }

  function openBet(id) {
    const typedHere = {};
    openSheet('Mon pari', () => {
      const b = bets().find((x) => x.id === id);
      if (!b) return [h('p', { class: 'empty' }, 'Pari supprimé.')];
      const put = (key, min) => (e) => { const v = number(e.target.value); if (v > min) edit(id, { [key]: Math.round(v * 100) / 100, ...(key === 'odds' && status(b) === 'fix' ? { fixed: true } : {}) }); else { e.target.value = show(b[key]); toast('Valeur non valable'); } };
      const drop = () => { const all = bets(); closeDialogs(); saveBets(all.filter((x) => x.id !== id)); render(); toast('Pari supprimé', 'Annuler', () => { saveBets(all); render(); }); };
      const auto = b.legs.some((l) => l.t === 'm') ? 'En cours' : 'Auto';
      return [
        h('div', { class: 'card b-detail' }, b.legs.map(legLine)),
        h('div', { class: 'card stack' }, h('div', { class: 'two' }, field('Cote', 'e-odds', show(b.odds), (v) => { typedHere.odds = v; }, { onchange: put('odds', 1) }), field('Mise (€)', 'e-stake', show(b.stake), (v) => { typedHere.stake = v; }, { onchange: put('stake', 0) })),
          status(b) === 'fix' && h('p', { class: 'note' }, 'Un joueur du combiné n\'a pas joué. Ton bookmaker a baissé la cote : recopie la nouvelle ici.'),
          h('div', { class: 'stack tight' }, h('h3', null, 'Résultat'), seg('Résultat', [['', auto], ['won', 'Gagné'], ['lost', 'Perdu'], ['void', 'Remboursé']], b.force || '', (v) => edit(id, { force: v || null }), 'small')),
          auto === 'Auto' && h('p', { class: 'note' }, 'En Auto, le site valide tout seul à la fin du match.')),
        h('button', { type: 'button', class: 'link bad', onclick: drop }, 'Supprimer ce pari')];
    });
  }

  function openManual() {
    oops = '';
    Object.assign(typed, { name: '', odds: '', stake: '' });
    openSheet('Autre pari', () => {
      const box = h('div', { class: 'stack' }, verdict(null));
      const again = () => box.replaceChildren(...verdict(null));
      const save = () => { const ok = check(true); if (!ok) { paintSheet(); return; } add({ ...ok, p: null, legs: [{ t: 'm', name: typed.name.trim().slice(0, 120) }] }); Object.assign(typed, { name: '', odds: '', stake: '' }); closeDialogs(); render(); };
      return [h('p', { class: 'note' }, 'Pour un pari que le site ne connaît pas : tennis, foot, vainqueur d\'un match… Tu donneras le résultat toi-même.'),
        h('div', { class: 'card stack' }, field('Le pari', 'm-name', typed.name, (v) => { typed.name = v; }, { inputmode: 'text', placeholder: 'Sinner gagne 3 sets à 0', maxlength: 120, class: 'left' }),
          h('div', { class: 'two' }, field('Cote', 'm-odds', typed.odds, (v) => { typed.odds = v; again(); }, { placeholder: '1,85' }), field('Mise (€)', 'm-stake', typed.stake, (v) => { typed.stake = v; again(); }, { placeholder: '10' })),
          box, oops && oopsLine(), h('button', { type: 'button', class: 'primary', onclick: save }, 'Enregistrer'))];
    });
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
    const box = h('div', { class: 'curve', role: 'img', 'aria-label': `Gains cumulés sur ${list.length} paris : ${euro(sum, true)}`, onpointermove: point, onpointerdown: point, onpointerleave: leave, onpointercancel: leave },
      s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('line', { class: 'c-zero', x1: 0, x2: 100, y1: y(0), y2: y(0) }), s('polyline', { class: 'c-line', points: pts.map((p, i) => `${x(i)},${y(p.v)}`).join(' ') })), dot);
    return h('div', { class: 'curve-box' }, h('div', { class: 'c-axis num', 'aria-hidden': 'true' }, [0, top, low].filter((v, i) => !i || Math.abs(v) > size * 0.16).map((v) => h('span', { style: `top:${y(v)}%` }, `${Math.round(v)} €`.replace('-', '−')))), box);
  }
  function summary(all) {
    const since = { week: 7, month: 30 }[span];
    const done = all.filter((b) => DONE.includes(status(b)) && (!since || endOf(b) > Date.now() - since * 864e5)).sort((a, b) => endOf(a) - endOf(b) || a.at - b.at);
    const played = done.filter((b) => status(b) !== 'void'), won = played.filter((b) => status(b) === 'won').length;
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

  let shown = 12;
  function view() {
    queueMicrotask(refresh);
    const all = bets(), open = all.filter((b) => !DONE.includes(status(b))), done = all.filter((b) => DONE.includes(status(b))).sort((a, b) => endOf(b) - endOf(a) || b.at - a.at);
    const head = h('div', { class: 'pagehead' }, h('h1', { class: 'large' }, 'Mes paris'), all.length > 0 && h('button', { type: 'button', class: 'link', 'data-k': 'manual', onclick: openManual }, 'Autre pari'));
    const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const foot = h('div', { class: 'stack tight' },
      h('div', { class: 'list' }, h('button', { type: 'button', class: 'item', onclick: openBackup }, h('span', { class: 'glyph' }, icon('sync')), h('span', { class: 'txt' }, h('b', null, 'Sauvegarder ou restaurer'), h('small', null, 'Pour ne pas perdre tes paris')), chevron())),
      h('p', { class: 'note' }, app ? 'Tes paris sont enregistrés sur cet appareil.' : 'Tes paris sont enregistrés sur cet appareil. En navigation privée, ils disparaissent quand tu fermes la page : ajoute le site à l\'écran d\'accueil pour les garder.'),
      h('p', { class: 'note' }, 'Les jeux d\'argent peuvent rendre dépendant. Besoin d\'en parler ? Joueurs Info Service : ', h('a', { href: 'tel:0974751313' }, '09 74 75 13 13'), '.'));
    if (!all.length) {
      return h('div', { class: 'page' }, h('div', null, head, h('div', { class: 'card empty' }, h('span', { class: 'glyph big-glyph' }, icon('ticket')), h('b', null, 'Suis tes vrais résultats'), 'Touche + à côté d\'un pari, entre la cote et ta mise. Après le match, le site le valide tout seul et calcule tes gains.',
        h('button', { type: 'button', class: 'primary', onclick: () => goTab('nba') }, 'Voir les paris du jour'), h('button', { type: 'button', class: 'link', onclick: openManual }, 'Écrire un pari moi-même'))), foot);
    }
    const block = (title, list, more) => list.length > 0 && h('section', null, h('h2', null, title), h('div', { class: 'bets' }, list.map(betCard)), more);
    return h('div', { class: 'page wide' }, h('div', null, head, summary(all)),
      block('En cours', open),
      block('Terminés', done.slice(0, shown), done.length > shown && h('button', { type: 'button', class: 'more', onclick: () => { shown = 999; render(); } }, `Afficher les ${done.length} paris`)), foot);
  }

  /* ---------- Sauvegarde ---------- */
  // On ne garde d'un fichier que ce qu'on sait relire.
  function cleanBet(b) {
    const ok = b && typeof b === 'object' && /^\d+$/.test(b.id) && b.at > 0 && b.odds > 1 && b.stake > 0 && Array.isArray(b.legs) && b.legs.length && b.legs.length <= 30;
    if (!ok) return null;
    const list = b.legs.map((l) => {
      if (!l || typeof l.name !== 'string') return null;
      const res = l.res ? { v: Number.isFinite(l.res.v) ? l.res.v : null, ok: typeof l.res.ok === 'boolean' ? l.res.ok : null, note: '' } : undefined;
      if (l.t === 'm') return { t: 'm', name: l.name.slice(0, 120), res };
      if (!/^\d+$/.test(l.gid) || !Number.isFinite(l.date) || !Number.isFinite(l.n) || !['over', 'under'].includes(l.dir)) return null;
      const common = { t: l.t, s: 'nba', name: l.name.slice(0, 120), color: String(l.color), gid: l.gid, date: l.date, match: String(l.match || ''), n: l.n, dir: l.dir, p: Number.isFinite(l.p) ? l.p : null, res };
      if (l.t === 'p') return /^\d+$/.test(l.id) && SPORTS.nba.stats[l.k] ? { ...common, id: l.id, k: l.k } : null;
      return l.t === 'g' && ['both', 'home', 'away'].includes(l.who) ? { ...common, who: l.who } : null;
    });
    return list.includes(null) ? null : { id: b.id, at: b.at, odds: b.odds, stake: b.stake, p: Number.isFinite(b.p) ? b.p : null, force: DONE.includes(b.force) ? b.force : null, fixed: Boolean(b.fixed), legs: list };
  }
  function openBackup() {
    const send = async () => {
      const file = new File([JSON.stringify({ app: 'cotecote', paris: bets() })], `mes-paris-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
      try {
        if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { await navigator.share({ files: [file] }); return; }
      } catch (e) { if (e.name === 'AbortError') return; }
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1e4);
    };
    const read = async (e) => {
      try {
        const found = JSON.parse(await e.target.files[0].text()).paris.map(cleanBet).filter(Boolean), mine = bets();
        const fresh = found.filter((b) => !mine.some((x) => x.id === b.id));
        saveBets([...fresh, ...mine].sort((a, b) => b.at - a.at));
        closeDialogs();
        render();
        toast(fresh.length ? `${fresh.length} paris restaurés` : 'Rien de nouveau dans ce fichier');
      } catch { closeDialogs(); toast('Ce fichier n\'est pas une sauvegarde CoteCote'); }
    };
    openSheet('Sauvegarde', () => [h('p', { class: 'note' }, 'La sauvegarde est un petit fichier à garder où tu veux (Fichiers, message à toi-même). Restaurer ajoute ses paris à ceux déjà là.'),
      h('button', { type: 'button', class: 'primary', disabled: !bets().length, onclick: send }, bets().length ? `Sauvegarder mes ${bets().length} paris` : 'Rien à sauvegarder'),
      h('label', { class: 'more filebtn' }, 'Restaurer un fichier', h('input', { type: 'file', class: 'file', accept: '.json,application/json', onchange: read }))]);
  }

  /* ---------- Sur la fiche joueur : ce pari, pour le match du jour ---------- */
  function offer() {
    const o = SPORTS[S.sport].offer?.(S.player, S.bet);
    if (o === undefined && SPORTS[S.sport].offer) return h('div', { class: 'offer ghost' });
    if (!o) return null;
    const { leg } = o;
    return h('div', { class: 'offer' }, h('span', { class: 'txt' }, h('small', null, o.text), h('b', null, o.gone ? 'Annoncé absent' : leg.p == null ? 'Pas d\'estimation pour ce pari' : `${percent(leg.p)} de chance, cote juste ${cote(leg.p)}`)), !o.gone && addButton(leg));
  }

  return { has, toggle, row, paintBar, view, refresh, offer };
})();
