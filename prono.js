'use strict';
/* Pronostics de tennis. Réglés sur 2012-2022, vérifiés sur les 18 000 matchs suivants (2023 à Roland-Garros 2026) :
   quand le modèle annonce 65 %, ça arrive 64 % du temps ; 75 % : 73 à 78 % ; 85 % : 84 %.
   1. Force de chaque joueur (part de jeux gagnés, résultats par surface) et classement : la chance de gagner.
   2. Cette chance et la qualité de service donnent les chances de garder chaque jeu, donc la loi des jeux, sets et tie-breaks.
      La forme du jour varie : on mélange un jour sans, un jour normal et un jour avec.
   3. Aces : rythme du joueur x ce que l'adversaire concède x surface x jeux de service attendus. */
const PRONO = (() => {
const MODEL = {
  atp: { w: [0.1882, 0.2464, 0.1789, 0.197], form: 0.14, serve: { H: 1.6, C: 1.55, G: 1.66 }, ace: { H: 1.12, C: 0.778, G: 1.228 }, more: 1.04 },
  wta: { w: [0.1348, 0.2562, 0.1311, 0], form: 0.2, serve: { H: 1.28, C: 1.23, G: 1.34 }, ace: { H: 1.132, C: 0.87, G: 1.267 }, more: 1.02 },
};
const DAYS = [[-1.2, 0.3], [0, 0.4], [1.2, 0.3]]; // jour sans, normal, avec

/* ---------- Forces, de la fin de l'archive à aujourd'hui ---------- */
const jobs = {}, ready = {};
const fresh = () => ({ H: 1500, C: 1500, G: 1500, g: 1500, n: 0, nH: 0, nC: 0, nG: 0, u: 0, ace: null, con: 1 });
const odds = (x) => 1 / (1 + 10 ** (-x / 400));
function learn(a, b, surface, games) { // a a battu b ; games : part des jeux gagnés par a
  const s = `n${surface}`, pace = (k, n) => k / (n + 5) ** 0.3, gap = odds(a[surface] - b[surface]);
  if (games != null) { const more = games - (0.5 + (odds(a.g - b.g) - 0.5) * 0.42), [x, y] = [pace(700, a.n), pace(700, b.n)]; a.g += x * more; b.g -= y * more; }
  const [x, y] = [pace(130, a[s]), pace(130, b[s])];
  a[surface] += x * (1 - gap);
  b[surface] -= y * (1 - gap);
  for (const p of [a, b]) { p.n += 1; p[s] += 1; }
}
// idOf(numéro ESPN) : la fiche de l'archive.
async function build(tour, idOf) {
  const all = new Map((await getJSON('data/tennis/forces.json'))[tour].map(([id, H, C, G, g, n, nH, nC, nG, u, ace, con]) => [`${tour}:${id}`, { H, C, G, g, n, nH, nC, nG, u: u / 1000, ace: ace && ace / 1000, con: con / 100 }]));
  const mine = await CIRCUIT.stored(tour), list = Object.values(mine.events).flatMap((e) => e.m.map((m) => ({ e, m }))).sort((a, b) => a.m.at - b.m.at);
  const of = (number) => { const id = idOf(number) || `?${number}`; if (!all.has(id)) all.set(id, fresh()); return all.get(id); };
  for (const { e, m } of list) {
    const won = m.s.reduce((x, s) => x + s[m.win], 0), sum = m.s.reduce((x, s) => x + s[0] + s[1], 0);
    learn(of(m.p[m.win][0]), of(m.p[1 - m.win][0]), e.surface, sum ? won / sum : null);
  }
  return all;
}

/* ---------- Loi d'un set, puis d'un match ---------- */
const sets = new Map();
// a, b : chances de garder son service ; i0-j0 : score du set en cours. On ne sait pas qui sert, on fait la moyenne.
function setLaw(a, b, i0 = 0, j0 = 0) {
  const key = `${a.toFixed(4)}|${b.toFixed(4)}|${i0}|${j0}`;
  if (sets.has(key)) return sets.get(key);
  const out = new Map(), end = (i, j, p) => out.set(i * 8 + j, (out.get(i * 8 + j) || 0) + p);
  for (const first of [0, 1]) {
    let now = [[i0, j0, 0.5]];
    while (now.length) {
      const next = new Map();
      for (const [i, j, p] of now) {
        if (i === 6 && j === 6) { const t = Math.min(0.95, Math.max(0.05, 0.5 + 0.62 * (a - b))); end(7, 6, p * t); end(6, 7, p * (1 - t)); continue; }
        const w = (i + j + first) % 2 ? 1 - b : a;
        for (const [x, y, q] of [[i + 1, j, p * w], [i, j + 1, p * (1 - w)]]) {
          if (Math.max(x, y) === 7 || (Math.max(x, y) === 6 && Math.abs(x - y) > 1)) end(x, y, q);
          else { const k = x * 8 + y; next.set(k, [x, y, (next.get(k)?.[2] || 0) + q]); }
        }
      }
      now = [...next.values()];
    }
  }
  const list = [...out].map(([k, p]) => [k >> 3, k & 7, p]);
  if (sets.size > 4000) sets.clear();
  sets.set(key, list);
  return list;
}
const holds = (level, gap) => [Math.min(0.985, (level + gap) / 2), Math.max(0.05, (level - gap) / 2)];
const isWon = (list) => list.reduce((s, [i, j, p]) => (i > j ? s + p : s), 0);
// La forme du jour pèse jusqu'au set décisif ; là, chacun revient à sa vraie force (à un set partout, le favori gagne 65 fois sur 100, pas 60).
const sway = (need) => 2 * need - 2;
function winFrom(day, calm, need, x = 0, y = 0) { // day, calm : chance de gagner un set avec la forme du jour, puis sans
  if (x === need) return 1;
  if (y === need) return 0;
  const p = x + y < sway(need) ? day : calm;
  return p * winFrom(day, calm, need, x + 1, y) + (1 - p) * winFrom(day, calm, need, x, y + 1);
}
// Écart de service qui redonne la chance de gagner annoncée, forme du jour comprise.
const gaps = new Map();
function gapFor(p, level, form, need) {
  const key = `${p.toFixed(3)}|${level.toFixed(2)}|${form}|${need}`;
  if (!gaps.has(key)) {
    const calm = form ? isWon(setLaw(...holds(level, gapFor(p, level, 0, need)))) : null;
    let [low, high] = [-0.8, 0.8];
    for (let i = 0; i < 14; i += 1) {
      const mid = (low + high) / 2, w = DAYS.reduce((s, [k, q]) => { const one = isWon(setLaw(...holds(level, mid + k * form))); return s + q * winFrom(one, calm ?? one, need); }, 0);
      if (w < p) low = mid; else high = mid;
    }
    gaps.set(key, (low + high) / 2);
  }
  return gaps.get(key);
}
const add = (map, k, p) => map.set(k, (map.get(k) || 0) + p);
/* La loi du match, depuis le début ou depuis le score actuel (done : sets finis ; cur : set en cours).
   Les sets déjà joués disent si c'est un jour avec ou sans. Rend la chance de chaque pari. */
function lawOf({ p, level, form, need }, done = [], cur = null) {
  const gap = gapFor(p, level, form, need), calm = holds(level, gapFor(p, level, 0, need)), still = setLaw(...calm), out = { win: 0, s1: 0, tg: new Map(), gd: new Map(), a: new Map(), b: new Map(), sets: new Map(), tb: new Map(), need };
  const days = DAYS.map(([k, q]) => { const [x, y] = holds(level, gap + k * form); return { x, y, q: done.slice(0, sway(need)).reduce((s, [i, j]) => s * Math.max(1e-4, setLaw(x, y).find((o) => o[0] === i && o[1] === j)?.[2] || 0), q) }; });
  const all = days.reduce((s, d) => s + d.q, 0);
  for (const { x, y, q } of days) {
    const whole = setLaw(x, y), start = done.reduce((s, [i, j]) => [s[0] + (i > j), s[1] + (j > i), s[2] + i, s[3] + j, s[4] + (i + j === 13)], [0, 0, 0, 0, 0]);
    out.s1 += (q / all) * (done.length ? Number(done[0][0] > done[0][1]) : isWon(cur ? setLaw(x, y, ...cur) : whole));
    let now = new Map([[start.join(), [...start, q / all]]]), first = true, set = done.length;
    while (now.size) {
      const next = new Map(), one = set < sway(need) ? [x, y] : calm, law = first && cur ? setLaw(...one, ...cur) : set < sway(need) ? whole : still;
      for (const [sa, sb, ga, gb, tb, w] of now.values()) {
        if (sa === need || sb === need) {
          if (sa === need) out.win += w;
          add(out.tg, ga + gb, w); add(out.gd, ga - gb, w); add(out.a, ga, w); add(out.b, gb, w); add(out.sets, sa * 4 + sb, w); add(out.tb, tb, w);
          continue;
        }
        for (const [i, j, r] of law) {
          if (w * r < 1e-7) continue;
          const to = [sa + (i > j), sb + (j > i), ga + i, gb + j, tb + (i + j === 13)], k = to.join();
          const old = next.get(k);
          if (old) old[5] += w * r; else next.set(k, [...to, w * r]);
        }
      }
      now = next;
      first = false;
      set += 1;
    }
  }
  return out;
}
const least = (map, n) => { let s = 0; for (const [k, p] of map) if (k >= n) s += p; return Math.min(1, s); };
const meanOf = (map) => { let s = 0; for (const [k, p] of map) s += k * p; return s; };
// Au moins n aces : binomiale négative, plus étalée que le hasard pur.
function acesLeast(m, n) {
  if (n <= 0) return 1;
  const v = m * (1 + 0.13 * m), r = (m * m) / (v - m), q = r / (r + m);
  let p = q ** r, s = 0;
  for (let k = 0; k < n; k += 1) { s += p; p *= ((k + r) / (k + 1)) * (1 - q); }
  return Math.min(1, Math.max(0, 1 - s));
}

/* ---------- Un match ---------- */
const memo = new Map();
const over = ([a, b]) => Math.max(a, b) >= 6 && (Math.abs(a - b) > 1 || Math.max(a, b) === 7);
/* e : tournoi, m : match, ids : fiches des deux joueurs, ranks : classements. null si on ne connaît pas assez un des deux.
   Rend { p, law, chance(k, i, n) } : i = joueur, k = stat de tennis.js, n = seuil « ou plus ». */
function match(forces, e, m, ids, ranks, live = false) {
  const [a, b] = ids.map((id) => forces.get(id)), M = MODEL[e.tour];
  if (!a || !b || a.n < 5 || b.n < 5) return null;
  const five = e.tour === 'atp' && e.comp === 'G', rank = (r) => Math.log(Math.min(r || 220, 220)), su = e.surface;
  const x = [(a[su] - b[su]) / 100, (a.g - b.g) / 100, rank(ranks[1]) - rank(ranks[0]), five ? (a.g - b.g) / 100 : 0].reduce((s, v, i) => s + v * M.w[i], 0);
  const p = 1 / (1 + Math.exp(-x)), base = { p: Math.min(0.985, Math.max(0.015, p)), level: Math.min(1.85, Math.max(1.02, M.serve[su] + a.u + b.u)), form: M.form, need: five ? 3 : 2 };
  const score = live ? m.s.map((s) => [s[0], s[1]]) : [], last = score.at(-1), cur = last && !over(last) ? score.pop() : null;
  const key = `${m.i}|${base.p.toFixed(3)}|${JSON.stringify([score, cur])}`;
  const law = () => { if (!memo.has(key)) { if (memo.size > 300) memo.clear(); memo.set(key, lawOf(base, score, cur)); } return memo.get(key); };
  const flip = (map, i, n) => { let s = 0; for (const [k, q] of map) if ((i ? k % 4 : k >> 2) >= n) s += q; return Math.min(1, s); };
  const rate = (i) => { const [me, foe] = i ? [b, a] : [a, b]; return me.ace == null ? null : me.ace * foe.con * M.ace[su] * M.more; };
  const chance = (k, i, n) => {
    if (k === 'win') { const w = live ? law().win : p; return i ? 1 - w : w; }
    if (k === 's1') return i ? 1 - law().s1 : law().s1;
    if (k === 'tg') return least(law().tg, n);
    if (k === 'gw') return least(i ? law().b : law().a, n);
    if (k === 'gd') { let s = 0; for (const [d, q] of law().gd) if ((i ? -d : d) >= n) s += q; return Math.min(1, s); }
    if (k === 'cl') return Math.min(1, law().sets.get(i ? base.need : base.need * 4) || 0);
    if (k === 'sw') return flip(law().sets, i, n);
    if (k === 'st') { let s = 0; for (const [z, q] of law().sets) if ((z >> 2) + (z % 4) >= n) s += q; return Math.min(1, s); }
    if (k === 'tb') return least(law().tb, n);
    if (k === 'ace' && !live) { const r = rate(i); return r == null ? null : acesLeast((r * meanOf(law().tg)) / 2, n); }
    return null;
  };
  return {
    p, chance, need: base.need, law,
    games: () => meanOf(law().tg),
    aces: () => [0, 1].map((i) => { const r = rate(i); return r == null ? null : (r * meanOf(law().tg)) / 2; }),
    // Plusieurs paris sur le même match sont liés : on joue le match 4000 fois et on compte. tests : [(jeux, i) → chance que ça passe].
    joint(tests) {
      const days = DAYS.map(([x, q]) => [q, setLaw(...holds(base.level, gapFor(base.p, base.level, base.form, base.need) + x * base.form))]), still = setLaw(...holds(base.level, gapFor(base.p, base.level, 0, base.need)));
      let seed = 7, all = 0;
      const dice = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, each = tests.map(() => 0);
      const draw = (list, at) => { let u = dice(); for (const o of list) { u -= o[at]; if (u <= 0) return o; } return list.at(-1); };
      for (let t = 0; t < 4000; t += 1) {
        const [, one] = draw(days, 0), done = [];
        for (let x = 0, y = 0; x < base.need && y < base.need;) { const [i, j] = draw(done.length < sway(base.need) ? one : still, 2); done.push([i, j]); if (i > j) x += 1; else y += 1; }
        let ok = 1;
        tests.forEach((test, i) => { const c = Number(test(done)); each[i] += c; ok *= c; });
        all += ok;
      }
      return { all: all / 4000, each: each.map((x) => x / 4000) };
    },
    acesIn: (i, n, games) => { const r = rate(i); return r == null ? 0 : acesLeast((r * games) / 2, n); },
  };
}

return {
  match, learn, fresh, over, MODEL,
  // Prépare les forces d'un circuit ; forget() après de nouveaux résultats.
  load: (tour, idOf) => { jobs[tour] ||= build(tour, idOf).then((f) => { ready[tour] = f; return f; }, (e) => { delete jobs[tour]; throw e; }); return jobs[tour]; },
  now: (tour) => ready[tour] || null,
  forget: () => { delete jobs.atp; delete jobs.wta; },
};
})();
