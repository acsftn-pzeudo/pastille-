'use strict';
/* Circuits ATP et WTA, demandés à ESPN par chaque appareil et gardés pour lui (rien de tout ça n'est publié avec le site) :
   résultats depuis la fin de l'archive, classement semaine par semaine, matchs du jour en direct. */
const CIRCUIT = (() => {
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/tennis', CORE = 'https://sports.core.api.espn.com/v2/sports/tennis/leagues';
const START = Date.UTC(2026, 5, 1); // l'archive s'arrête à Roland-Garros 2026
const SLUG = { atp: 'mens-singles', wta: 'womens-singles' }, LIST = { atp: 1, wta: 2 };
const DAY = 864e5;

// Les tournois gardent le même numéro chaque année. Surface : tout ce qui n'est pas ici se joue sur dur.
const set = (text) => new Set(text.split(' '));
const CLAY = set('7 12 22 28 42 145 172 199 228 231 237 254 299 304 306 338 375 396 400 413 414 524 525 620 770 786 864 867 870 871 873 874 896 897 900 904 942 947 974 976 995 998 1002 1007 1012 1013 1017 1019 1020 1027 1034 1037 1038 1058 1061 1062 1064 1065 1066 1072 1073 1076 1079 1080 1084');
const GRASS = set('27 49 129 188 227 415 444 635 636 637 866 997 1015 1018');
const SLAMS = set('154 172 188 189'), FINALS = set('339 382 865');
const BIG = { atp: set('13 42 315 411 413 414 421 713 718'), wta: set('25 256 381 411 413 414 421 713 718 959') };
const NAMES = { 129: 'Queen\'s', 997: 'Queen\'s', 154: 'Open d\'Australie', 172: 'Roland Garros', 188: 'Wimbledon', 189: 'US Open', 339: 'ATP Finals', 382: 'WTA Finals', 865: 'Next Gen Finals', 414: 'Rome', 421: 'Canada', 415: 'Bois-le-Duc' };
const surfaceOf = (no) => (CLAY.has(no) ? 'C' : GRASS.has(no) ? 'G' : 'H');
const compOf = (tour, no) => (SLAMS.has(no) ? 'G' : BIG[tour].has(no) ? 'M' : FINALS.has(no) ? 'F' : 'T');

/* ---------- Lire un tableau ESPN ---------- */
const nameOf = (c) => c.round?.displayName || '';
function read(data, tour) {
  return (data.events || []).map((e) => {
    const all = (e.groupings || []).filter((g) => g.grouping.slug === SLUG[tour]).flatMap((g) => g.competitions).filter((c) => !/qualif/i.test(nameOf(c)));
    const last = Math.max(0, ...all.map((c) => Number(/^Round (\d)/.exec(nameOf(c))?.[1] || 0))); // le dernier tour numéroté est le 8e de finale
    const round = (c) => ({ Final: 'F', Semifinal: 'SF', Quarterfinal: 'QF', 'Group Stage': 'RR' })[nameOf(c)] || (/^Round/.test(nameOf(c)) ? ['R16', 'R32', 'R64', 'R128'][last - Number(nameOf(c).slice(6))] || 'R128' : /3rd|bronze/i.test(nameOf(c)) ? 'BR' : 'RR');
    const no = e.id.split('-')[0], place = all.find((c) => c.venue?.fullName)?.venue.fullName || '';
    return {
      id: e.id, no, tour, name: NAMES[no] || place.split(',')[0] || e.name, from: Date.parse(e.date), to: Date.parse(e.endDate), surface: surfaceOf(no), comp: compOf(tour, no),
      m: all.filter((c) => c.competitors?.length === 2 && c.competitors.every((k) => Number(k.id) > 0)).map((c) => {
        const who = [...c.competitors].sort((a, b) => a.order - b.order), { type } = c.status, win = who.findIndex((k) => k.winner);
        const how = /RETIRED/.test(type.name) ? 'RET' : /WALKOVER/.test(type.name) ? 'WO' : /CANCEL|POSTPONED|SUSPENDED|ABANDON/.test(type.name) ? 'OFF' : '';
        return {
          i: c.id, at: Date.parse(c.date), sure: c.timeValid !== false, r: round(c), st: type.state, how, win: win < 0 ? null : win,
          p: who.map((k) => [k.id, k.athlete.displayName, k.curatedRank?.current || null]),
          s: (who[0].linescores || []).map((x, i) => { const y = who[1].linescores?.[i] || {}; return [x.value ?? 0, y.value ?? 0, ...(x.tiebreak != null || y.tiebreak != null ? [x.tiebreak ?? 0, y.tiebreak ?? 0] : [])]; }),
          court: c.venue?.court || '', note: type.state === 'in' ? type.detail || type.shortDetail || '' : '',
        };
      }),
    };
  });
}
// « 6-4 3-6 7-6(5) », écrit du côté du joueur i.
const scoreOf = (m, i) => m.s.map(([a, b, ta, tb]) => `${i ? b : a}-${i ? a : b}${ta == null ? '' : `(${Math.min(ta, tb)})`}`).join(' ') + (m.how === 'RET' ? ' RET' : '');

/* ---------- Résultats depuis juin 2026 ---------- */
const box = {}, running = {}, FRESH = 18e5;
const shelf = () => caches.open('cotecote-tennis');
function stored(tour) {
  box[tour] ||= (async () => {
    try { const hit = await (await shelf()).match(`/resultats-1-${tour}`); if (hit) return await hit.json(); } catch { /* stockage interdit : on redemandera */ }
    return { at: 0, events: {}, ranks: {} };
  })();
  return box[tour];
}
const stamp = (ms) => new Date(ms).toISOString().slice(0, 10).replaceAll('-', '');
// Semaine du calendrier (norme ISO) : « 2026-23 ». Le classement qui compte est celui publié avant le tournoi.
function week(ms) {
  const d = new Date(ms), thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)));
  return `${thursday.getUTCFullYear()}-${1 + Math.floor((thursday - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / (7 * DAY))}`;
}
async function several(list, run, size = 6) {
  const queue = [...list];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await run(queue.shift()); }));
}
// Demande ce qui manque. Renvoie vrai si quelque chose a changé ; une seule demande à la fois, une par demi-heure au plus.
function update(tour) {
  running[tour] ||= (async () => {
    const mine = await stored(tour);
    if (Date.now() - mine.at < FRESH) return false;
    const before = JSON.stringify(mine.events), since = Math.max(START, mine.at - 3 * DAY);
    const data = await getJSON(`${SITE}/${tour}/scoreboard?dates=${stamp(since)}-${stamp(Date.now() + DAY)}&limit=1000`);
    for (const e of read(data, tour)) {
      const m = e.m.filter((x) => x.st === 'post' && x.win != null && x.s.length && !['WO', 'OFF'].includes(x.how)).map(({ st, note, court, sure, ...x }) => x);
      if (m.length && e.from > START - 3 * DAY) mine.events[e.id] = { ...e, m, start: Math.min(...m.map((x) => x.at)) };
    }
    const weeks = [], now = Date.now();
    for (let t = START - 14 * DAY; t < now; t += 7 * DAY) weeks.push([week(t), t]);
    await several(weeks.filter(([w]) => !mine.ranks[w]), async ([w, t]) => {
      const [y, n] = w.split('-');
      try {
        const list = (await getJSON(`${CORE}/${tour}/seasons/${y}/types/2/weeks/${n}/rankings/${LIST[tour]}`)).ranks || [];
        if (list.length || now - t > 21 * DAY) mine.ranks[w] = Object.fromEntries(list.map((x) => [/athletes\/(\d+)/.exec(x.athlete.$ref)[1], x.current]));
      } catch (e) { if (e.status === 404 && now - t > 21 * DAY) mine.ranks[w] = {}; } // semaine sans classement : on ne redemande pas
    });
    mine.at = now;
    try { await (await shelf()).put(`/resultats-1-${tour}`, new Response(JSON.stringify(mine))); } catch { /* pas de place : ça reste en mémoire */ }
    return JSON.stringify(mine.events) !== before;
  })().finally(() => { setTimeout(() => { running[tour] = null; }, 2e4); }); // après un échec, on attend un peu
  return running[tour];
}
// Classement d'un joueur au début du tournoi : un nombre, 151 s'il était plus loin que le 150e, null si on ne sait pas.
function rankAt(mine, e, id) {
  const w = [-1, 0, -2, -3].map((k) => mine.ranks[week(e.start + DAY + k * 7 * DAY)]).find((x) => x && Object.keys(x).length);
  return w ? w[id] || 151 : null;
}

/* ---------- Classement et matchs du jour ---------- */
const ranks = (tour) => disk.use(`tennis-rang-${tour}`, 216e5, async () => {
  const { ranks: list, update: at } = (await getJSON(`${SITE}/${tour}/rankings`)).rankings[0];
  return { at, rows: list.map((x) => ({ e: x.athlete.id, name: x.athlete.displayName, rank: x.current, was: x.previous, points: x.points, country: x.athlete.flag?.alt || '' })) };
});
const ranking = (tour) => live(`tennis-rang-${tour}`, 216e5, () => ranks(tour));
const localDay = (off) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + off); };
const code = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
// Tous les tournois en cours ce jour-là, réduits aux matchs du jour ; relu plus souvent quand un match se joue.
const day = (tour, off = 0) => at(tour, localDay(off));
function at(tour, d) {
  const past = d < localDay(0), key = `tennis-jour-${tour}-${code(d)}`, now = stock.get(key)?.value;
  const playing = now?.some((e) => e.m.some((m) => m.st === 'in' || (m.st === 'pre' && m.at < Date.now())));
  return live(key, playing ? 45e3 : past ? 36e5 : 3e5, () => disk.last(key, async () => read(await getJSON(`${SITE}/${tour}/scoreboard?dates=${code(d)}`), tour)
    .map((e) => ({ ...e, m: e.m.filter((m) => new Date(m.at).toDateString() === d.toDateString() && !(m.st !== 'post' && m.how === 'OFF')) })).filter((e) => e.m.length)));
}
// Entre deux saisons : les prochains tournois.
const coming = (tour) => live(`tennis-suite-${tour}`, 216e5, () => disk.use(`tennis-suite-${tour}`, 216e5, async () => read(await getJSON(`${SITE}/${tour}/scoreboard?dates=${code(localDay(1))}-${code(localDay(24))}`), tour)
  .filter((e) => e.from > Date.now()).sort((a, b) => a.from - b.from).slice(0, 4).map(({ m, ...e }) => e)));

return { stored, update, rankAt, scoreOf, ranks, ranking, day, at, code, coming, localDay, head: (id) => `https://a.espncdn.com/i/headshots/tennis/players/full/${id}.png` };
})();
