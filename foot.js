'use strict';
/* Le football : ses compétitions, ses stats, son calcul des chances, ses textes. Le reste (calendrier, écrans) est dans ligue.js.
   Plusieurs championnats à la fois : ce fichier va chercher ses données lui-même (own, tout en bas).
   Tous les paris sur un match se règlent à la fin des 90 minutes, arrêts de jeu compris : jamais avec la prolongation. */
league({ key: 'foot', label: 'Foot', of: 'de foot', title: 'Football', path: 'soccer/all', soccer: true, size: 20, opens: [6, 10], saved: 'jour-foot', playoffs: 'Coupes' }, (E) => {
const { total, big, once, solve, absent, choice, pick, CURRENT, ORDER } = E;
const ROOT = 'https://site.api.espn.com/apis/site/v2/sports/soccer', CORE = 'https://sports.core.api.espn.com/v2/sports/soccer', WEB = 'https://site.web.api.espn.com/apis/common/v3/sports/soccer';
const sideNo = (w) => (w === 'home' ? 1 : 0), other = (w) => (w === 'home' ? 'away' : 'home');

/* ---------- Compétitions ---------- */
// Nom, poids (l'ordre à l'accueil), genre : l championnat, e coupe continentale, c autre coupe, n équipes nationales ; puis le numéro d'ESPN.
const CUPS = {
  'fifa.world': ['Coupe du monde', 100, 'n', 606], 'uefa.euro': ['Euro', 98, 'n', 781], 'uefa.champions': ['Ligue des champions', 96, 'e', 775], 'fra.1': ['Ligue 1', 90, 'l', 710], 'eng.1': ['Premier League', 88, 'l', 700], 'esp.1': ['Liga', 84, 'l', 740],
  'ita.1': ['Serie A', 82, 'l', 730], 'ger.1': ['Bundesliga', 80, 'l', 720], 'uefa.europa': ['Ligue Europa', 78, 'e', 776], 'uefa.nations': ['Ligue des nations', 76, 'n', 2395], 'caf.nations': ['CAN', 75, 'n', 3908], 'fifa.worldq.uefa': ['Qualifs Coupe du monde', 74, 'n', 786],
  'uefa.euroq': ['Qualifs Euro', 73, 'n', 3947], 'conmebol.america': ['Copa América', 72, 'n', 780], 'fifa.cwc': ['Mondial des clubs', 71, 'c', 5501], 'uefa.europa.conf': ['Ligue Conférence', 70, 'e', 20296], 'fra.super_cup': ['Trophée des champions', 69, 'c', 8357], 'uefa.super_cup': ['Supercoupe d\'Europe', 68, 'c', 5462],
  'fifa.intercontinental_cup': ['Coupe intercontinentale', 67, 'c', 22902], 'fra.coupe_de_france': ['Coupe de France', 66, 'c', 3952], 'uefa.champions_qual': ['Qualifs C1', 62, 'e', 19874], 'eng.fa': ['FA Cup', 60, 'c', 3918], 'esp.copa_del_rey': ['Coupe du Roi', 58, 'c', 3951], 'ita.coppa_italia': ['Coupe d\'Italie', 56, 'c', 3956],
  'ger.dfb_pokal': ['Coupe d\'Allemagne', 55, 'c', 3954], 'eng.league_cup': ['Coupe de la Ligue anglaise', 54, 'c', 3920], 'esp.super_cup': ['Supercoupe d\'Espagne', 53, 'c', 8102], 'ita.super_cup': ['Supercoupe d\'Italie', 53, 'c', 8103], 'ger.super_cup': ['Supercoupe d\'Allemagne', 53, 'c', 8101], 'eng.charity': ['Community Shield', 53, 'c', 5329],
  'por.1': ['Liga Portugal', 50, 'l', 715], 'ned.1': ['Eredivisie', 48, 'l', 725], 'bel.1': ['Pro League', 46, 'l', 3901], 'tur.1': ['Süper Lig', 44, 'l', 3946], 'fra.2': ['Ligue 2', 43, 'l', 3926], 'eng.2': ['Championship', 42, 'l', 3914], 'ger.2': ['Bundesliga 2', 41, 'l', 3927], 'esp.2': ['Liga 2', 40, 'l', 3921], 'ita.2': ['Serie B', 39, 'l', 3931],
  'conmebol.libertadores': ['Copa Libertadores', 38, 'e', 783], 'uefa.europa_qual': ['Qualifs C3', 37, 'e', 19887], 'sco.1': ['Premiership écossaise', 36, 'l', 735], 'ksa.1': ['Saudi Pro League', 34, 'l', 21231], 'bra.1': ['Brasileirão', 33, 'l', 630], 'usa.1': ['MLS', 32, 'l', 770], 'arg.1': ['Liga argentine', 31, 'l', 745],
  'afc.asian.cup': ['Coupe d\'Asie', 29, 'n', 20219], 'caf.nations_qual': ['Qualifs CAN', 28, 'n', 8315], 'fifa.worldq.caf': ['Qualifs Mondial, Afrique', 27, 'n', 790], 'fifa.worldq.conmebol': ['Qualifs Mondial, Am. du Sud', 27, 'n', 787], 'fifa.worldq.afc': ['Qualifs Mondial, Asie', 26, 'n', 789], 'fifa.worldq.concacaf': ['Qualifs Mondial, Am. du Nord', 26, 'n', 788],
  'concacaf.gold': ['Gold Cup', 25, 'n', 4004], 'mex.1': ['Liga MX', 24, 'l', 760], 'gre.1': ['Super League grecque', 24, 'l', 3955], 'aut.1': ['Bundesliga autrichienne', 23, 'l', 3907], 'den.1': ['Superliga danoise', 22, 'l', 3913], 'swe.1': ['Allsvenskan', 21, 'l', 3945], 'nor.1': ['Eliteserien', 21, 'l', 3960],
  'fifa.friendly': ['Matchs amicaux', 20, 'n', 3922], 'rus.1': ['Premier Liga russe', 19, 'l', 3939], 'eng.3': ['League One', 18, 'l', 3915], 'por.taca.portugal': ['Coupe du Portugal', 18, 'c', 20922], 'ned.cup': ['Coupe des Pays-Bas', 18, 'c', 3957], 'conmebol.sudamericana': ['Copa Sudamericana', 17, 'e', 5454], 'uefa.europa.conf_qual': ['Qualifs C4', 17, 'e', 20221],
  'caf.champions': ['Ligue des champions africaine', 16, 'e', 2391], 'afc.champions': ['Ligue des champions asiatique', 16, 'e', 3902], 'concacaf.champions': ['Coupe des champions, Am. du Nord', 16, 'e', 5699], 'concacaf.nations.league': ['Ligue des nations, Am. du Nord', 15, 'n', 19267], 'jpn.1': ['J1 League', 14, 'l', 750], 'col.1': ['Liga colombienne', 13, 'l', 650],
  'chi.1': ['Liga chilienne', 12, 'l', 640], 'uru.1': ['Liga uruguayenne', 11, 'l', 680], 'ecu.1': ['LigaPro Équateur', 10, 'l', 660], 'per.1': ['Liga 1 Pérou', 9, 'l', 670], 'par.1': ['Liga paraguayenne', 8, 'l', 3934], 'rsa.1': ['Premiership sud-africaine', 7, 'l', 3937], 'aus.1': ['A-League', 6, 'l', 3906], 'chn.1': ['Super League chinoise', 5, 'l', 8376], 'ind.1': ['Super League indienne', 4, 'l', 8316],
};
const BIG = ['fra.1', 'eng.1', 'esp.1', 'ger.1', 'ita.1'], BY_ID = new Map(Object.entries(CUPS).map(([lg, [, , , n]]) => [String(n), lg]));
const OLD = { 'fra.coupe_de_la_ligue': 'Coupe de la Ligue', 'fifa.confederations': 'Coupe des Confédérations', 'uefa.super_cup_qual': 'Supercoupe d\'Europe' }; // vues seulement dans l'historique d'un joueur
const LANDS = { fra: 'France', eng: 'Angleterre', esp: 'Espagne', ita: 'Italie', ger: 'Allemagne', por: 'Portugal', ned: 'Pays-Bas', bel: 'Belgique', tur: 'Turquie', sco: 'Écosse', ksa: 'Arabie saoudite', usa: 'États-Unis', bra: 'Brésil', arg: 'Argentine', ind: 'Inde', aut: 'Autriche', nor: 'Norvège', sui: 'Suisse', den: 'Danemark', swe: 'Suède', gre: 'Grèce', cro: 'Croatie', rus: 'Russie', ukr: 'Ukraine', cze: 'Tchéquie', pol: 'Pologne', rou: 'Roumanie', srb: 'Serbie', isr: 'Israël', cyp: 'Chypre', jpn: 'Japon', kor: 'Corée', chn: 'Chine', aus: 'Australie', qat: 'Qatar', uae: 'Émirats', mex: 'Mexique', col: 'Colombie', uru: 'Uruguay', chi: 'Chili', ecu: 'Équateur', par: 'Paraguay', per: 'Pérou', rsa: 'Afrique du Sud', mar: 'Maroc', tun: 'Tunisie', alg: 'Algérie', egy: 'Égypte' };
// « Championnat allemand », « ligue espagnole » : comment on les demande dans la recherche.
const SAID = { fra: 'francais', eng: 'anglais', esp: 'espagnol', ita: 'italien', ger: 'allemand', por: 'portugais', ned: 'neerlandais hollandais hollande', bel: 'belge', tur: 'turc turque', sco: 'ecossais', ksa: 'saoudien arabe', usa: 'americain', bra: 'bresilien', arg: 'argentin', mex: 'mexicain', gre: 'grec', aut: 'autrichien', den: 'danois', swe: 'suedois', nor: 'norvegien', rus: 'russe', jpn: 'japonais', chn: 'chinois', aus: 'australien', ind: 'indien', rsa: 'sud-africain', col: 'colombien', chi: 'chilien', uru: 'uruguayen', per: 'peruvien', ecu: 'equatorien', par: 'paraguayen' };
const landOf = (lg) => (/^[a-z]{3}\./.test(lg) && LANDS[lg.slice(0, 3)]) || '';
const cupName = (lg) => CUPS[lg]?.[0] || OLD[lg] || (/^[a-z]{3}\.\d$/.test(lg) && LANDS[lg.slice(0, 3)] ? `D${lg.at(-1)} ${LANDS[lg.slice(0, 3)]}` : 'Autre compétition');
const SMALL = { 'uefa.champions': 'C1', 'uefa.europa': 'C3', 'uefa.europa.conf': 'C4', 'fifa.intercontinental_cup': 'Interconti.', 'fra.super_cup': 'Supercoupe', 'uefa.super_cup': 'Supercoupe', 'esp.super_cup': 'Supercoupe', 'ita.super_cup': 'Supercoupe', 'ger.super_cup': 'Supercoupe', 'eng.league_cup': 'Coupe Ligue', 'fifa.worldq.uefa': 'Qualifs Mondial', 'caf.champions': 'C1 Afrique', 'afc.champions': 'C1 Asie', 'conmebol.libertadores': 'Libertadores', 'conmebol.sudamericana': 'Sudamericana', 'concacaf.champions': 'C1 Am. du Nord', 'concacaf.nations.league': 'Ligue des nations', 'fifa.confederations': 'Confédérations' }; // sur une ligne de téléphone
const SHOWS = /^club\.friendly|joan_gamper|champs_cup|friendly.*club/; // tournois amicaux entre clubs : pas de vrais matchs
const kindOfCup = (lg) => CUPS[lg]?.[2] || (/cwc|intercontinental|super_cup/.test(lg) ? 'c' : /^(fifa|uefa\.(nations|euro)|conmebol\.america|caf\.nations|afc\.asian|concacaf\.(gold|nations))/.test(lg) ? 'n' : /^(uefa|conmebol|afc|caf|concacaf)\./.test(lg) ? 'e' : /\.\d$/.test(lg) ? 'l' : 'c');
const CALENDAR = ['usa.1', 'bra.1', 'arg.1', 'swe.1', 'nor.1', 'col.1', 'chi.1', 'uru.1', 'per.1', 'ecu.1', 'par.1', 'chn.1']; // championnats joués sur une année civile
const yearOf = (lg) => (CALENDAR.includes(lg) ? new Date().getFullYear() : CURRENT);

// Douze téléchargements à la fois, pour ne pas saturer la connexion.
const lanes = { free: 12, wait: [] };
async function pooled(url) {
  if (lanes.free) lanes.free -= 1; else await new Promise((go) => { lanes.wait.push(go); });
  try { return await getJSON(url); } finally { const next = lanes.wait.shift(); if (next) next(); else lanes.free += 1; }
}

/* ---------- Équipes ---------- */
// Les noms de pays en français, tirés du navigateur ; les quatre nations britanniques et quelques noms propres à ESPN à la main.
let lands = null;
function french(name) {
  if (!lands) {
    lands = new Map();
    try {
      const [en, fr] = ['en', 'fr'].map((x) => new Intl.DisplayNames([x], { type: 'region' })), abc = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
      for (const a of abc) for (const b of abc) { const n = en.of(a + b); if (n && n !== a + b) lands.set(plain(n), fr.of(a + b)); }
    } catch { /* vieux navigateur : les noms restent en anglais */ }
    Object.entries({ england: 'Angleterre', scotland: 'Écosse', wales: 'Pays de Galles', 'northern ireland': 'Irlande du Nord', 'republic of ireland': 'Irlande', turkey: 'Turquie', turkiye: 'Turquie', 'czech republic': 'Tchéquie', 'bosnia-herzegovina': 'Bosnie', 'bosnia and herzegovina': 'Bosnie', 'ivory coast': 'Côte d\'Ivoire',
      'south korea': 'Corée du Sud', 'north korea': 'Corée du Nord', 'congo dr': 'RD Congo', 'dr congo': 'RD Congo', 'cape verde': 'Cap-Vert', 'united states': 'États-Unis', usa: 'États-Unis', 'faroe islands': 'Îles Féroé', 'hong kong': 'Hong Kong', palestine: 'Palestine', macau: 'Macao' }).forEach(([k, v]) => lands.set(k, v));
  }
  return lands.get(plain(name)) || name;
}
const flagOf = (t) => /countries\/500(?:-dark)?\/([a-z]{2,5})\.png/.exec(t.logo || t.logos?.[0]?.href || '')?.[1];
// Rouge ou bleu pur : adouci, pour ne pas crier à l'écran.
const calm = (hex) => { const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)), max = Math.max(...c); return max > 215 && Math.min(...c) < 40 ? c.map((v) => Math.round(v * 0.74 + 20).toString(16).padStart(2, '0')).join('') : hex; };
const inks = new Map(); // couleurs vues dans les programmes : le calendrier d'une équipe ne les donne pas
function who(t) {
  const id = String(t.id), flag = flagOf(t), full = flag ? french(t.displayName) : t.displayName, known = t.color && calm(E.teamInk(t));
  if (known) inks.set(id, known);
  return { id, abbr: (t.abbreviation || t.shortDisplayName || '?').trim().slice(0, 5), name: flag ? full : t.shortDisplayName || t.displayName, full, color: known || inks.get(id) || '2a313c', ...(flag && { flag }) };
}
// Les équipes qu'on peut chercher, et le championnat de chacune.
const SOURCES = [...BIG, 'por.1', 'ned.1', 'bel.1', 'fra.2', 'tur.1', 'sco.1', 'ksa.1', 'usa.1', 'uefa.nations', 'fifa.world'];
let booked = null;
const readTeams = async (list) => {
  const all = await Promise.allSettled(list.map(async (lg) => (await pooled(`${ROOT}/${lg}/teams?limit=60`)).sports[0].leagues[0].teams.map(({ team }) => ({ ...who(team), ...(kindOfCup(lg) === 'l' && { lg }) })))), out = new Map();
  if (all.filter((x) => x.status === 'rejected').length > list.length / 5) throw all.find((x) => x.status === 'rejected').reason;
  all.flatMap((x) => x.value || []).forEach((t) => { if (!out.has(t.id)) out.set(t.id, t); });
  return [...out.values()];
};
const book = () => once('equipes', 864e5, () => disk.use('foot-equipes', 864e6, () => readTeams(SOURCES))).then((list) => { if (!booked) { booked = new Map(list.map((t) => [t.id, t])); list.forEach((t) => { if (!inks.has(t.id)) inks.set(t.id, t.color); }); } return list; });
// Les clubs des autres championnats, demandés seulement pour la recherche.
const MORE = Object.keys(CUPS).filter((lg) => CUPS[lg][2] === 'l' && !SOURCES.includes(lg));
const everyone = async () => {
  const [, more] = await Promise.all([book(), once('equipes-plus', 864e5, () => disk.use('foot-equipes-plus', 864e6, () => readTeams(MORE))).catch(() => [])]);
  more.forEach((t) => { if (!booked.has(t.id)) booked.set(t.id, t); });
  return [...booked.values()];
};
let asking = false;
const homes = new Map(); // le championnat d'un club, appris en lisant les programmes
const homeLeague = (id) => { if (!booked && !asking) { asking = true; book().then(redraw, () => {}).then(() => { asking = false; }); } return booked?.get(id)?.lg || homes.get(id) || null; };

const noDark = new Set(), noLogo = new Set(); // logos absents chez ESPN : on ne les redemande pas à chaque affichage
function logo(t, dark) {
  const { id, flag } = t;
  if (!id || noLogo.has(id)) return null;
  const src = (d) => `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${flag ? `countries/500/${flag}` : `soccer/500${d ? '-dark' : ''}/${id}`}.png&w=160&h=160&transparent=true`, night = dark && !flag && !noDark.has(id);
  return h('img', { alt: '', loading: 'lazy', class: flag ? 'flag' : null, src: src(night), onerror: (e) => { if (night && !noDark.has(id)) { noDark.add(id); e.target.src = src(false); } else { noLogo.add(id); e.target.remove(); } } });
}

/* ---------- Stats ---------- */
const yesNo = (yes, no) => ({ fixed: 1, show: (v) => (v ? yes : no) });
const FIELD = {
  g: { chip: 'Buts', one: 'but', many: 'buts', def: 1, get: (g) => g.g },
  a: { chip: 'Passes déc.', one: 'passe décisive', many: 'passes décisives', def: 1, title: 'Passes décisives', get: (g) => g.a },
  ga: { chip: 'But ou passe', one: 'but ou passe décisive', many: 'buts ou passes décisives', def: 1, title: 'Buts + passes décisives', get: (g) => (g.g == null ? null : g.g + g.a) },
  sh: { chip: 'Tirs', one: 'tir', many: 'tirs', def: 2, get: (g) => g.sh },
  sot: { chip: 'Tirs cadrés', one: 'tir cadré', many: 'tirs cadrés', def: 1, get: (g) => g.sot },
  fc: { chip: 'Fautes', one: 'faute commise', many: 'fautes commises', def: 1, title: 'Fautes commises', get: (g) => g.fc },
  fs: { chip: 'Fautes subies', one: 'faute subie', many: 'fautes subies', def: 1, get: (g) => g.fs },
  tk: { chip: 'Tacles', one: 'tacle', many: 'tacles', def: 2, get: (g) => g.tk },
  pa: { chip: 'Passes réussies', one: 'passe réussie', many: 'passes réussies', def: 30, get: (g) => g.pa },
  yc: { chip: 'Carton', one: 'carton jaune', many: 'cartons jaunes', def: 1, title: 'Cartons jaunes', get: (g) => g.yc },
  of: { chip: 'Hors-jeu', one: 'hors-jeu', many: 'hors-jeu', def: 1, get: (g) => g.of },
  min: { chip: 'Minutes', one: 'minute', many: 'minutes', def: 60, get: (g) => g.min },
};
const KEEPER = {
  sv: { chip: 'Arrêts', one: 'arrêt', many: 'arrêts', def: 3, get: (g) => g.sv },
  gc: { chip: 'Buts encaissés', one: 'but encaissé', many: 'buts encaissés', def: 1, get: (g) => g.gc },
  cs: { chip: 'Sans encaisser', one: 'match sans encaisser', many: 'matchs sans encaisser', title: 'Matchs sans encaisser', ...yesNo('N\'encaisse pas', 'Au moins un but encaissé'), get: (g) => g.cs },
};
const STATS = { ...FIELD, ...KEEPER };
const FINE = ['tk', 'pa']; // absentes de la feuille de match : lues joueur par joueur

const ALIASES = [ // l'ordre compte : les expressions longues d'abord
  ['ga', 'buteurs? ou passeurs?|buts? ou (?:passes?|assists?)|buts? ?(?:\\+|et) ?passes?'], ['gc', 'buts? (?:encaisses?|contre)'], ['fs', 'fautes? (?:subies?|obtenues?|provoquees?)'], ['fc', 'fautes?(?: commises?)?'],
  ['sot', '(?:tirs?|frappes?|shoots?) (?:cadres?|cadrees?)|cadres?'], ['sh', 'tirs?(?: au but)?|frappes?|shoots?|shots?'], ['pa', 'passes? (?:reussies?|completes?)'], ['a', 'passes? d(?:ecisives?|e)?|assists?|passes?|pas'],
  ['tk', 'tacles?(?: reussis?)?'], ['yc', 'cartons?(?: jaunes?)?|jaunes?'], ['of', 'hors[- ]?jeux?'], ['sv', 'arrets?|parades?'], ['min', 'min(?:ute)?s?'], ['g', 'buts?|goals?'],
];
const NICKNAMES = { cr7: 'cristiano ronaldo', kyky: 'kylian mbappe', km10: 'kylian mbappe', dembouz: 'ousmane dembele', leo: 'lionel messi', ney: 'neymar', kdb: 'kevin de bruyne', vini: 'vinicius junior', 'vini jr': 'vinicius junior', lewy: 'robert lewandowski' };
const POSITIONS = { G: 'gardien', D: 'défenseur', M: 'milieu', F: 'attaquant' };
const groupOf = (a) => (!a || a === 'SUB' ? null : a === 'G' ? 'G' : /^(CD|LB|RB|D|LWB|RWB|SW)\b/.test(a) ? 'D' : /^(CF|F|LF|RF|S|ST|AML|AMR|LW|RW)\b/.test(a) ? 'F' : 'M');

/* ---------- Programme du jour ---------- */
const minutes = (text) => String(text || '').replace(/'\s*\+\s*(\d+)'?/, '\'+$1'); // « 90'+3' » devient « 90'+3 »
function clock({ type, period, displayClock }) {
  if (type.state === 'post') return /PEN/.test(type.name) ? 'Terminé, t.a.b.' : /AET/.test(type.name) ? 'Terminé, prol.' : type.name === 'STATUS_ABANDONED' ? 'Arrêté' : 'Terminé';
  if (type.state !== 'in') return type.name === 'STATUS_DELAYED' ? 'Retardé' : '';
  if (/HALFTIME/.test(type.name)) return period > 2 ? 'Pause, prol.' : 'Mi-temps';
  if (/SHOOTOUT/.test(type.name) || period > 4) return 'Tirs au but';
  return `${period > 2 ? 'Prol. ' : ''}${minutes(displayClock)}`;
}
// Cotes 1 N 2 et total de buts, marge du bookmaker enlevée. Deux formes : celle du programme, celle de la feuille de match.
function oddsOf(o) {
  if (!o) return null;
  const said = (w) => o.moneyline?.[w]?.close?.odds ?? o.moneyline?.[w]?.open?.odds, three = [said('home') ?? o.homeTeamOdds?.moneyLine, said('draw') ?? o.drawOdds?.moneyLine, said('away') ?? o.awayTeamOdds?.moneyLine].map(E.implied);
  if (three.some((x) => !x)) return null;
  const [win, draw, loss] = three.map((x) => x / total(three));
  return { line: o.overUnder || 2.5, spread: 0, over: o.overUnder ? E.fair(o.total?.over?.close?.odds ?? o.overOdds, o.total?.under?.close?.odds ?? o.underOdds) : null, win, draw, loss };
}
function gameOf(e, lg) {
  const c = e.competitions?.[0], status = c?.status || e.status, [one, two] = ['home', 'away'].map((w) => c?.competitors.find((x) => x.homeAway === w));
  if (!status || !one?.team || !two?.team) return null;
  const { type } = status, side = (x) => ({ ...who(x.team), score: Number(x.score?.value ?? x.score) || 0, record: (x.records?.[0]?.summary || '').replace(/^(\d+)-(\d+)-(\d+)$/, '$1V $2N $3D'), ...(type.completed && { won: Boolean(x.winner) }) });
  if (kindOfCup(lg) === 'l' && Math.abs(Date.now() - new Date(e.date)) < 1e10) [one, two].forEach((x) => homes.set(String(x.team.id), lg));
  return { id: String(e.id), date: new Date(e.date), state: /POSTPONED|CANCELED/.test(type.name) ? 'pre' : type.state, done: Boolean(type.completed), home: side(one), away: side(two), lg, cup: cupName(lg), line: null, spread: 0, note: E.clockNote(status) || (type.state === 'post' ? 'Terminé' : '') };
}
// Un match du programme ; ses cotes sont gardées au passage.
function readGame(e, lg) {
  const g = gameOf(e, lg);
  if (g?.state === 'pre') E.quote(g.id, oddsOf(e.competitions[0].odds?.find((o) => o?.moneyline || o?.drawOdds)));
  return g;
}
// Une seule demande donne les matchs du jour de toutes les compétitions, relue toutes les 30 minutes. Entre-temps, seules celles qui jouent sont relues.
const days = new Map();
async function readDay(code) {
  const box = days.get(code) || days.set(code, { at: 0, cups: new Map() }).get(code), date = code.replaceAll('-', ''), list = () => [...box.cups.values()].flatMap((x) => x.list);
  const hot = (g) => g.state === 'in' || (g.state === 'pre' && !g.note && g.date - Date.now() < 6e5), put = (lg, events) => box.cups.set(lg, { at: Date.now(), list: events.map((e) => readGame(e, lg)).filter(Boolean) });
  if (Date.now() - box.at > 18e5) {
    try {
      const by = new Map();
      for (const e of (await getJSON(`${ROOT}/all/scoreboard?dates=${date}&limit=500`)).events || []) { const lg = BY_ID.get(/~l:(\d+)/.exec(e.uid || '')?.[1]); if (lg) by.set(lg, [...(by.get(lg) || []), e]); }
      box.cups.clear();
      by.forEach((events, lg) => put(lg, events));
      box.at = Date.now();
    } catch (e) { if (!box.at) throw e; }
  }
  const need = [...box.cups].filter(([, x]) => x.list.some(hot) && Date.now() - x.at > 15e3).map(([lg]) => lg);
  const got = await Promise.allSettled(need.map(async (lg) => put(lg, (await pooled(`${ROOT}/${lg}/scoreboard?dates=${date}`)).events || [])));
  if (got.length && got.every((x) => x.status === 'rejected') && list().some((g) => g.state === 'in')) throw got[0].reason; // le direct ne répond plus : on le dit
  return list().map((g) => ({ ...g, ...E.quote(g.id) })).sort((a, b) => a.date - b.date);
}
// À l'accueil : le direct d'abord, puis tes équipes, puis une compétition après l'autre, de la plus suivie à la moins suivie.
const weight = (lg) => CUPS[lg]?.[1] || 0;
function sort(list, cup, all) {
  const by = new Map(), mine = new Set(myTeams().filter((t) => t.s === 'foot').map((t) => t.id));
  for (const g of list) by.set(g.lg, [...(by.get(g.lg) || []), g]);
  const order = [...by.keys()].sort((a, b) => weight(b) - weight(a)), on = by.has(cup) ? cup : '', chips = [['', 'Tout'], ...order.map((lg) => [lg, cupName(lg)])];
  if (on) return { chips, on, groups: [[cupName(on), by.get(on)]], rest: 0, total: list.length };
  const top = [], put = (title, some) => { if (some.length) top.push([title, some]); };
  const ranked = [...list].sort((a, b) => weight(b.lg) - weight(a.lg));
  put('En direct', ranked.filter((g) => g.state === 'in'));
  put('Tes équipes', list.filter((g) => g.state !== 'in' && (mine.has(g.home.id) || mine.has(g.away.id))));
  const seen = new Set(top.flatMap(([, some]) => some));
  order.forEach((lg) => put(cupName(lg), by.get(lg).filter((g) => !seen.has(g))));
  let left = all ? Infinity : 14;
  const groups = top.map(([title, some]) => { const part = some.slice(0, Math.max(0, left)); left -= part.length; return [title, part]; }).filter(([, some]) => some.length);
  return { chips, on, groups, rest: list.length - total(groups.map(([, some]) => some.length)), total: list.length };
}

/* ---------- Feuille de match ---------- */
// Part des buts par tranche de 5 minutes (2 693 matchs) ; la dernière de chaque mi-temps compte les arrêts de jeu.
const PACE = [[0.036, 0.045, 0.047, 0.044, 0.044, 0.046, 0.049, 0.049, 0.079], [0.051, 0.058, 0.056, 0.056, 0.056, 0.051, 0.054, 0.053, 0.125]], HALF = [0.44, 0.56];
function stillToCome(half, t) { // t : minutes jouées dans cette mi-temps ; part de ses buts encore à venir
  const list = PACE[half], end = 45 + (half ? 5.5 : 3);
  return Math.max(0.015, total(list.map((v, i) => { const from = 5 * i, to = i === 8 ? end : from + 5; return v * Math.min(1, Math.max(0, (to - t) / (to - from))); })) / total(list));
}
const statsOf = (list) => Object.fromEntries((list || []).map((x) => [x.name, x.value ?? (Number(x.displayValue) || 0)]));
function parse(data) {
  const c = data.header.competitions[0], { status } = c, { type } = status, rival = (w) => c.competitors.find((x) => x.homeAway === w), sides = Object.fromEntries(c.competitors.map((x) => [String(x.team.id), x.homeAway]));
  const off = /POSTPONED|CANCELED|SUSPENDED|ABANDONED/.test(type.name), done = Boolean(type.completed) && !off, events = data.keyEvents || [], period = status.period || (done ? 2 : 0);
  const state = off ? 'off' : done ? 'post' : type.state === 'post' ? 'off' : type.state, extra = /AET|PEN|EXTRA|SHOOTOUT|OVERTIME/.test(type.name) || period > 2 || events.some((k) => k.period?.number > 2 && !k.shootout);
  const pause = /HALFTIME/.test(type.name) && period < 3, [clockMin, added] = (/^(\d+)'?(?:\s*\+\s*(\d+))?/.exec(status.displayClock || '') || [0, 0, 0]).slice(1).map((x) => Number(x) || 0);
  const minute = done || extra ? 90 : pause ? 45 : Math.min(period > 1 ? 90 : 45, clockMin || 0), half = done || period > 1 || pause;
  const score = Object.fromEntries(['home', 'away'].map((w) => [w, Number(rival(w)?.score) || 0])), when = (k) => Math.min({ 1: 45, 2: 90 }[k.period?.number] || 120, Math.max(1, Math.round((k.clock?.value || 0) / 60)));
  const run = { home: 0, away: 0 }, person = (x) => (x?.athlete ? { id: String(x.athlete.id), name: x.athlete.displayName } : null);
  const goals = events.filter((k) => k.scoringPlay && !k.shootout && sides[k.team?.id]).map((k) => {
    const side = sides[k.team.id], [by, from] = (k.participants || []).map(person);
    run[side] += 1;
    return { id: String(k.id || `${k.clock?.value}-${side}`), at: minutes(k.clock?.displayValue), half: k.period?.number, side, who: by, from: from || null, home: run.home, away: run.away, how: /own/i.test(k.type?.type) ? 'contre son camp' : /penalty/i.test(k.type?.type) ? 'sur penalty' : '' };
  });
  const cards = events.filter((k) => /red/.test(k.type?.type || '') && sides[k.team?.id]).map((k) => ({ id: `r-${k.id}`, at: minutes(k.clock?.displayValue), side: sides[k.team.id], who: person(k.participants?.[0]), red: true, half: k.period?.number, t: when(k) })).filter((x) => x.who);
  // Score à la mi-temps et à la 90e : compté sur les buts, plus sûr que le détail d'ESPN après une prolongation.
  const told = run.home === score.home && run.away === score.away, until = (n, w) => goals.filter((x) => x.half <= n && x.side === w).length, first = (w) => (told ? until(1, w) : Number(rival(w)?.linescores?.[0]?.displayValue) || 0);
  const ft = Object.fromEntries(['home', 'away'].map((w) => [w, extra ? until(2, w) : score[w]])), ht = Object.fromEntries(['home', 'away'].map((w) => [w, half ? Math.min(ft[w], first(w)) : ft[w]]));
  const into = {}, out = {};
  for (const k of events) {
    const type = k.type?.type || '', [a, b] = (k.participants || []).map((x) => String(x.athlete?.id));
    if (type === 'substitution') { if (a) into[a] = when(k); if (b) out[b] = when(k); }
    if (/red/.test(type) && a) out[a] ??= when(k);
  }
  const end = done ? (extra ? 120 : 90) : extra ? Math.max(90, Math.min(120, clockMin)) : minute, players = {}, bench = [], xi = {};
  for (const t of data.rosters || []) {
    const side = t.homeAway, starters = (t.roster || []).filter((p) => p.starter);
    xi[side] = { formation: t.formation || '', ids: starters.map((p) => String(p.athlete.id)), places: Object.fromEntries(starters.map((p) => [String(p.athlete.id), Number(p.formationPlace) || 0])) };
    for (const p of t.roster || []) {
      const id = String(p.athlete.id), v = statsOf(p.stats), place = p.position?.abbreviation || '', keeper = place === 'G' || (!p.starter && v.saves != null && v.totalShots == null);
      if (state === 'pre' || !(p.starter || p.subbedIn || into[id] != null)) { bench.push(id); continue; }
      const from = p.starter ? 0 : into[id] ?? Math.max(0, end - 20), to = Math.min(out[id] ?? end, end), n = (k) => v[k] || 0;
      const line = { name: p.athlete.displayName, short: p.athlete.shortName || p.athlete.displayName, side, start: Boolean(p.starter), min: Math.max(1, to - from), place, out: out[id] != null, yc: n('yellowCards'), rc: n('redCards'), fc: n('foulsCommitted'), fs: n('foulsSuffered') };
      const conceded = n('goalsConceded');
      players[id] = keeper ? { ...line, kind: 'G', sv: n('saves'), gc: conceded, cs: done ? Number(conceded === 0) : null, g: n('totalGoals') || null, a: null }
        : { ...line, kind: 'S', g: n('totalGoals'), a: n('goalAssists'), sh: n('totalShots'), sot: n('shotsOnTarget'), of: n('offsides') };
    }
  }
  const teams = Object.fromEntries(['home', 'away'].map((w) => {
    const v = statsOf((data.boxscore?.teams || []).find((t) => (t.homeAway || sides[t.team?.id]) === w)?.statistics), n = (k) => Math.round(v[k] || 0);
    return [w, { poss: n('possessionPct'), sh: n('totalShots'), sot: n('shotsOnTarget'), ck: n('wonCorners'), pass: n('accuratePasses'), fc: n('foulsCommitted'), yc: n('yellowCards'), rc: n('redCards'), of: n('offsides'), sv: n('saves') }];
  }));
  if (teams.home.poss) teams.away.poss = 100 - teams.home.poss;
  const shoot = ['home', 'away'].map((w) => rival(w)?.shootoutScore), over90 = done || extra || /END_OF_REG|FULL_TIME/.test(type.name);
  const lines = Object.fromEntries(['home', 'away'].map((w) => [w, state === 'pre' ? [] : [String(ht[w]), ...(half && !pause ? [String(ft[w] - ht[w])] : []), ...(extra ? [String(Math.max(0, score[w] - ft[w]))] : [])]]));
  return {
    state, note: shoot.every((x) => x != null) ? `${done ? 'Terminé' : 'Tirs au but'}, t.a.b. ${shoot[0]}-${shoot[1]}` : E.clockNote(status) || (done ? 'Terminé' : ''), ...score, lines, teams, players, bench, xi, goals, cards, extra,
    ft, ht, half, at: over90 ? 5400 : 60 * minute, left: [half ? 0 : stillToCome(0, clockMin + added), over90 ? 0 : period > 1 ? stillToCome(1, Math.max(0, clockMin - 45) + added) : 1],
    sixty: over90 ? (ft.home > ft.away ? 'home' : ft.home < ft.away ? 'away' : 'draw') : null,
  };
}
// Le score d'un morceau du match, et s'il est fini. 0 : les 90 minutes, 1 et 2 : les mi-temps.
function spanOf(r, reg) {
  const get = (w) => (reg === 1 ? r.ht[w] : reg === 2 ? r.ft[w] - r.ht[w] : r.ft[w]);
  return { home: get('home'), away: get('away'), done: r.state === 'post' || (reg === 1 ? r.half : Boolean(r.sixty)) };
}
// Une feuille terminée ne change plus : réduite à l'essentiel et gardée sur l'appareil, pour les deux équipes et leurs prochains matchs.
const PACK = ['side', 'start', 'min', 'place', 'kind', 'g', 'a', 'sh', 'sot', 'fc', 'fs', 'of', 'yc', 'sv', 'gc', 'cs'];
const sheetOf = (e) => { const id = String(e.id), at = Number(new Date(e.date)); return once(`feuille-${id}`, 864e5, () => disk.use(`foot-fiche-${id}`, Date.now() - at < 864e5 ? 36e5 : 26e9, async () => {
  const r = parse(await pooled(`${ROOT}/all/summary?event=${id}`));
  return { id, at, ft: r.ft, home: r.home, away: r.away, teams: r.teams, xi: r.xi, players: Object.fromEntries(Object.entries(r.players).map(([pid, p]) => [pid, [p.name, ...PACK.map((k) => p[k] ?? null)]])) };
})); };
const unpack = ([name, ...v]) => ({ name, ...Object.fromEntries(PACK.map((k, i) => [k, v[i]])) });

/* ---------- Buts d'un match ----------
   Tous les scores possibles selon les buts attendus h et a. rho : les petits scores nuls sont un peu plus fréquents que le hasard (réglé sur 293 matchs). */
const RHO = -0.08, MU = 1.42, SIZE = 11;
const law = (m, size = SIZE) => { const out = [Math.exp(-m)]; for (let i = 1; i < size; i += 1) out.push((out[i - 1] * m) / i); return out; };
const grids = new Map();
function grid(h, a, rho = 0) {
  const name = `${h.toFixed(3)}|${a.toFixed(3)}|${rho.toFixed(3)}`;
  if (grids.has(name)) return grids.get(name);
  const H = law(h), A = law(a), out = H.map((x) => A.map((y) => x * y));
  out[0][0] *= 1 - h * a * rho; out[0][1] *= 1 + h * rho; out[1][0] *= 1 + a * rho; out[1][1] *= 1 - rho;
  const sum = total(out.map(total)), M = out.map((row) => row.map((v) => v / sum));
  if (grids.size > 600) grids.clear();
  grids.set(name, M);
  return M;
}
const sumOf = (M, test) => { let s = 0; for (let i = 0; i < SIZE; i += 1) for (let j = 0; j < SIZE; j += 1) if (test(i, j)) s += M[i][j]; return s; };
const threeOf = (M) => ({ home: sumOf(M, (i, j) => i > j), draw: sumOf(M, (i, j) => i === j), away: sumOf(M, (i, j) => i < j) });
const halve = (low, high, test) => { let [a, b] = [low, high]; for (let i = 0; i < 18; i += 1) { const mid = (a + b) / 2; if (test(mid)) a = mid; else b = mid; } return (a + b) / 2; };
// Les buts attendus qui redonnent les cotes des bookmakers : le total, puis le partage entre les deux équipes.
const solvedGoals = new Map();
function goalsFrom({ win, loss, line, over }) {
  const name = [win, loss, line, over].join('|');
  if (solvedGoals.has(name)) return solvedGoals.get(name);
  let sum = 2.75, part = 0.55;
  for (let i = 0; i < 4; i += 1) {
    if (over) sum = halve(0.6, 7, (x) => { const M = grid(x * part, x * (1 - part), RHO), up = sumOf(M, (p, q) => p + q > line), down = sumOf(M, (p, q) => p + q < line); return up / (up + down) < over; });
    part = halve(0.04, 0.96, (x) => { const t = threeOf(grid(sum * x, sum * (1 - x), RHO)); return t.home / (t.home + t.away) < win / (win + loss); });
  }
  solvedGoals.set(name, [sum * part, sum * (1 - part)]);
  return solvedGoals.get(name);
}
// Sans cotes : les buts marqués et encaissés par les deux équipes cette saison, prudemment. results : [celui qui se déplace, celui qui reçoit].
const guesses = new Map();
function expected(g, league = null, results = null) {
  const form = !g.win && results?.some((l) => l.length) ? results : [[], []], name = [g.id, g.win, g.loss, g.line, g.over, ...form.map((l) => l.length)].join('|');
  if (guesses.has(name)) return guesses.get(name);
  const rate = (list, k) => (total(list.map((r) => r[k])) + 8 * MU) / (list.length + 8) / MU;
  const [h, a] = g.win ? goalsFrom(g) : [1.55 * rate(form[1], 'us') * rate(form[0], 'them'), 1.28 * rate(form[0], 'us') * rate(form[1], 'them')];
  const e = { h, a, total: h + a, home: h, away: a, line: g.line || 2.5, book: Boolean(g.win), odds: g.win ? { home: g.win, draw: g.draw, away: g.loss } : null, M: [grid(h, a, RHO), grid(HALF[0] * h, HALF[0] * a), grid(HALF[1] * h, HALF[1] * a, -0.03)] };
  if (guesses.size > 300) guesses.clear();
  guesses.set(name, e);
  return e;
}
const three = (e, reg) => (!reg && e.odds) || threeOf(e.M[reg || 0]);
const totalOf = (who, i, j) => (who === 'both' ? i + j : who === 'home' ? i : j);
const half = (v) => `${v},5`;
const GOALS = {
  word: 'buts', expected,
  spans: [[0, 'Match'], [1, '1re mi-temps'], [2, '2e mi-temps']],
  parts: { 1: { tie: 0.66 }, 2: { tie: 0.75 } },
  mean: (e, w, reg) => (reg ? HALF[reg - 1] : 1) * e[w === 'both' ? 'total' : w], show: (v) => dec(v), sum: (e) => dec(e.total),
  over: (e, w, n, reg) => (n <= 0 ? 1 : sumOf(e.M[reg || 0], (i, j) => totalOf(w, i, j) >= n)),
  marks: (e, w, dir, reg) => (w === 'both' && !reg ? [1, 2, 3, 4, 5, 6] : w === 'both' ? [1, 2, 3, 4] : reg ? [1, 2, 3] : [1, 2, 3, 4]).map((n) => (dir === 'over' ? n : n - 1)),
  label: (n, dir) => (dir === 'over' ? `+${half(n - 1)}` : `−${half(n)}`), say: (n, dir) => (dir === 'over' ? `Plus de ${half(n - 1)} buts` : `Moins de ${half(n)} buts`),
  note: (e, reg) => `${e.book ? 'Calculé à partir des cotes des bookmakers.' : 'Estimé avec les buts des deux équipes cette saison, pas encore de cotes des bookmakers.'} Seuls comptent les buts des 90 minutes et des arrêts de jeu, pas ceux d'une prolongation.${reg ? ' La première mi-temps donne 44 % des buts, la seconde 56 % (mesuré sur 5 392 matchs).' : ' Testé sur 293 matchs : plus de 1,5 but, 80 % annoncé, 80 % en vrai ; plus de 2,5 buts, 57 % annoncé, 52 % en vrai.'}`,
};

/* ---------- Ce que chaque pari demande ---------- */
const WHO = { home: ['home'], draw: ['draw'], away: ['away'], '1x': ['home', 'draw'], 12: ['home', 'away'], x2: ['draw', 'away'] };
const issueOf = (i, j) => (i > j ? 'home' : i < j ? 'away' : 'draw');
// Le pari passe-t-il sur ce score (celui du morceau de match choisi) ? null pour ce que le score ne dit pas.
function test(l) {
  const up = l.dir !== 'under';
  if (l.t === 'r') return (i, j) => WHO[l.who].includes(issueOf(i, j));
  if (l.t === 'w') return (i, j) => (l.who === 'home' ? i - j : j - i) >= l.n;
  if (l.t === 'g') return (i, j) => (up ? totalOf(l.who, i, j) >= l.n : totalOf(l.who, i, j) <= l.n);
  if (l.t === 'b') return (i, j) => (i > 0 && j > 0) === up;
  if (l.t === 's') return (i, j) => i === Math.floor(l.n / 10) && j === l.n % 10;
  return null;
}
const price = (l, e) => { if (l.t === 'r' && !l.reg && e.odds) return total(WHO[l.who].map((w) => e.odds[w])); const ok = test(l); return ok ? sumOf(e.M[l.reg || 0], ok) : l.p; };
const margin = (e, g, n, reg) => sumOf(e.M[reg || 0], (i, j) => i - j >= n);

/* ---------- Corners ----------
   Corners obtenus et concédés par les deux équipes sur leurs derniers matchs, ramenés vers la moyenne du championnat. Testé sur 3 900 matchs. */
const CORNERS = { 'fra.1': 9.58, 'eng.1': 9.9, 'esp.1': 9.81, 'ita.1': 9.19, 'ger.1': 9.87, 'uefa.champions': 9.67, 'uefa.europa': 9.43, 'por.1': 9.37, 'ned.1': 10.26 };
function cornersOf(g, m) {
  const mu = CORNERS[g.lg] || 9.67, rate = (side, k) => { const l = m.sides[side].ck; return (total(l.map((x) => x[k])) + 4.83 * 10) / (l.length + 10) / 4.83; };
  const home = 0.551 * mu * rate(1, 0) * rate(0, 1), away = 0.449 * mu * rate(0, 0) * rate(1, 1), sum = mu * ((home + away) / mu) ** 0.5;
  return { home, away, both: sum };
}
const WIDE = { both: 1.19, home: 1.5, away: 1.5 }; // variance divisée par la moyenne
function atLeast(mean, n, spread = 1) { // chance d'avoir au moins n
  if (n <= 0) return 1;
  if (!(mean > 0)) return 0;
  const r = spread > 1.0001 ? mean / (spread - 1) : 0, q = r / (r + mean);
  let p = r ? q ** r : Math.exp(-mean), below = 0;
  for (let i = 0; i < n; i += 1) { below += p; p *= r ? ((i + r) / (i + 1)) * (1 - q) : mean / (i + 1); }
  return Math.min(1, Math.max(0, 1 - below));
}

/* ---------- Chances d'un joueur, s'il est titulaire ----------
   Réglages choisis sur 293 matchs et leurs 6 446 titulaires :
   - ses stats de la saison, complétées par la saison passée puis par la moyenne de son poste ;
   - ses minutes habituelles quand il commence ;
   - les buts attendus pour son équipe dans ce match (d'après les cotes), comparés à sa moyenne de buts ;
   - pour les buts, surtout ses tirs et ses tirs cadrés, plus stables que les buts eux-mêmes ;
   - enfin la cote du bookmaker sur ce joueur quand elle existe : le mélange se trompe moins que chacun des deux. */
const LINES = { sh: { step: 1, from: 1 }, sot: { step: 1, from: 1 }, fc: { step: 1, from: 1 }, fs: { step: 1, from: 1 }, sv: { step: 1, from: 1 }, g: { step: 1, from: 1 }, a: { step: 1, from: 1 }, ga: { step: 1, from: 1 }, yc: { step: 1, from: 1 }, of: { step: 1, from: 1 }, gc: { step: 1, from: 1 }, cs: { step: 1, from: 1 } };
const BASE = {
  D: { g: 0.04, a: 0.047, sh: 0.608, sot: 0.165, fc: 0.973, fs: 0.77, yc: 0.177, of: 0.065 }, M: { g: 0.122, a: 0.115, sh: 1.493, sot: 0.464, fc: 1.253, fs: 1.302, yc: 0.18, of: 0.135 }, F: { g: 0.374, a: 0.15, sh: 2.436, sot: 0.998, fc: 1.197, fs: 1.337, yc: 0.136, of: 0.465 },
  G: { g: 0.001, a: 0.005, sh: 0.01, sot: 0.005, fc: 0.05, fs: 0.2, yc: 0.06, of: 0.001 },
};
const PLAYED = { G: 90, D: 85, M: 79.6, F: 77.4 }, USUAL = { G: 90, D: 81, M: 74, F: 75 }; // minutes d'un titulaire
const WAVE = { sh: 0.2, sot: 0.2, g: 0.2, a: 0.1, ga: 0.15, of: 0.35, sv: 0.05 }; // écart au hasard pur
const MIX = { g: [-0.01, 0.32, 0.91], a: [0.05, 0.32, 0.94], sh: [-0.39, 0.45, 0.58], sot: [-0.36, 0.34, 0.74], fc: [-0.37, 0.45, 0.72], yc: [-0.01, 0.39, 0.71], of: [-0.41, 0.34, 0.63], sv: [-0.12, 0.49, 0.59] };
const MARKET = { 'Shots Milestones': 'sh', 'Shots on Target Milestones': 'sot', 'Anytime Goalscorer': 'g', 'Assists Milestones': 'a', 'Fouls Committed Milestones': 'fc', 'Offsides Milestones': 'of', 'To Receive a Card': 'yc', 'Goalkeeper Saves Milestones': 'sv' };
const logit = (p) => Math.log(p / (1 - p)), back = (x) => 1 / (1 + Math.exp(-x)), chances = (mean, wave, n) => Math.min(0.999, Math.max(0.001, atLeast(mean, n, 1 + (wave || 0) * mean)));
const chance = (f, n) => (n <= 0 ? 1 : f.none ? (n > 1 ? 0.001 : Math.exp(-f.mean)) : f.once && n > 1 ? 0.003 : chances(f.mean, f.wave, n)); // none : ne rien encaisser

const regular = (p) => !p.bench && p.games.length >= 3 && p.likely >= 0.34;
function forecast(g, m, p, k) {
  const e = expected(g, null, m.past), [us, them] = p.side ? [e.h, e.a] : [e.a, e.h], why = {};
  if (k === 'gc' || k === 'cs') return { mean: them, wave: 0, why, ...(k === 'cs' && { none: true }) };
  if (k === 'sv') {
    const shots = m.sides[p.side ? 0 : 1].sot, faced = (total(shots) + 4.4 * 6) / (shots.length + 6) / 4.4;
    why.foe = (them / MU) ** 0.7 * faced ** 0.6;
    return withBook(m, p, k, 2.973 * why.foe, why);
  }
  const usual = BASE[p.grp], t = p.tot, last = p.old, spent = (x) => (x.st * PLAYED[p.grp] + (x.n - x.st) * 22) / 90, now = spent(t), before = last ? spent(last) : 0;
  const mine = p.starts.slice(-8), em = (total(mine) + 3 * USUAL[p.grp]) / (mine.length + 3) / 90, side = m.sides[p.side], lift = us / ((side.gf + MU * 8) / (side.n + 8));
  const rate = (s, K1, K0, al) => { const start = ((last?.[s] || 0) + K0 * usual[s]) / (before + K0); return ((t[s] + K1 * start) / (now + K1)) * em * lift ** al; };
  why.min = em / (PLAYED[p.grp] / 90);
  why.foe = lift ** ({ sh: 0.6, sot: 0.9, g: 1.2, a: 1, ga: 1.1, of: 0.3 }[k] || 0);
  const goal = () => 0.25 * rate('g', 22, 10, 1.2) + 0.375 * ((rate('sh', 14, 10, 0.85) * usual.g) / usual.sh + (rate('sot', 22, 10, 1.2) * usual.g) / usual.sot);
  const pass = () => 0.46 * (rate('a', 22, 10, 1.2) + (rate('sh', 14, 10, 0.6) * usual.a) / usual.sh);
  if (k === 'ga') return { mean: withBook(m, p, 'g', goal(), {}).mean + withBook(m, p, 'a', pass(), {}).mean, wave: WAVE.ga, why };
  const mean = k === 'g' ? goal() : k === 'a' ? pass() : { sh: () => rate('sh', 8, 10, 0.6), sot: () => rate('sot', 22, 10, 0.9), fc: () => rate('fc', 14, 10, 0), fs: () => rate('fs', 8, 8, 0), yc: () => rate('yc', 22, 10, 0), of: () => rate('of', 22, 10, 0.3) }[k]();
  return { ...withBook(m, p, k, mean, why), ...(k === 'yc' && { once: true }) }; // un deuxième jaune, c'est un rouge
}
// La cote du bookmaker corrige la moyenne : on cherche celle qui donne la chance mélangée au palier coté.
function withBook(m, p, k, mean, why) {
  const said = m.lines?.get(`${p.id}|${k}`), mix = MIX[k], wave = WAVE[k] || 0;
  if (!said || !mix) return { mean, wave, why };
  const want = back(mix[0] + mix[1] * logit(chances(mean, wave, said.n)) + mix[2] * logit(Math.min(0.97, Math.max(0.01, said.p))));
  const best = halve(0.001, 4 * said.n + 6, (x) => atLeast(x, said.n, 1 + wave * x) < want);
  why.book = best / mean;
  return { mean: best, wave, why };
}
// Les cotes des bookmakers sur les joueurs : une par palier (« 2 tirs ou plus »). On garde le palier le plus proche d'une chance sur deux.
async function loadLines(g) {
  const { items = [] } = await pooled(`${CORE}/leagues/${g.lg}/events/${g.id}/competitions/${g.id}/odds/100/propBets?limit=1000`), out = new Map();
  for (const x of items) {
    const k = MARKET[x.type?.name], id = /athletes\/(\d+)/.exec(x.athlete?.$ref || '')?.[1], odd = Number(x.current?.over?.value), n = Math.round(Number(x.current?.target?.value)) || 1, name = `${id}|${k}`;
    if (!k || !id || !(odd > 1)) continue;
    const old = out.get(name);
    if (!old || Math.abs(odd - 2) < Math.abs(1 / old.p - 2)) out.set(name, { at: n - 0.5, n, p: 1 / odd });
  }
  return out.size ? out : null;
}

/* ---------- Avant le match : effectifs, titulaires probables ---------- */
const COLS = ['n', 'st', 'g', 'a', 'sh', 'sot', 'fc', 'fs', 'yc', 'of', 'sv', 'gc'];
const NAMES = { g: 'totalGoals', a: 'goalAssists', sh: 'totalShots', sot: 'shotsOnTarget', fc: 'foulsCommitted', fs: 'foulsSuffered', yc: 'yellowCards', of: 'offsides', sv: 'saves', gc: 'goalsConceded' };
// L'effectif d'une équipe dans une compétition, avec les totaux de chacun.
const rosterOf = (lg, id, y) => once(`effectif-${lg}-${id}-${y}`, 36e5, () => disk.use(`foot-effectif-${lg}-${id}-${y}`, y < CURRENT ? 26e8 : 108e5, async () => {
  const data = await pooled(`${ROOT}/${lg}/teams/${id}/roster?season=${y}`);
  return (data.athletes || []).flatMap((a) => a.items || [a]).map((a) => {
    FACES.born(String(a.id), a.dateOfBirth);
    const v = Object.fromEntries((a.statistics?.splits?.categories || []).flatMap((c) => c.stats.map((x) => [x.name, x.value]))), n = v.appearances || 0;
    return [String(a.id), a.displayName, a.position?.abbreviation || '', a.jersey || '', n, n - (v.subIns || 0), ...COLS.slice(2).map((k) => v[NAMES[k]] || 0)];
  });
}));
// Les compétitions que l'équipe a jouées cette saison, la plus jouée d'abord.
function cupsOf(events) {
  const count = {};
  for (const e of events) if (['l', 'e', 'n'].includes(kindOfCup(e.league.slug))) count[e.league.slug] = (count[e.league.slug] || 0) + 1;
  return Object.keys(count).sort((a, b) => count[b] - count[a]);
}
const isDone = (e) => Boolean(e.competitions[0].status?.type.completed), before = (plan, date) => plan.events.filter((e) => isDone(e) && new Date(e.date) < date).sort((a, b) => new Date(b.date) - new Date(a.date));
async function squadOf(id, events, withPast) {
  const cups = cupsOf(events).slice(0, 3), main = homeLeague(id) || cups.find((lg) => kindOfCup(lg) === 'l') || cups[0], list = [...new Set([main, ...cups])].filter(Boolean);
  const [past, ...now] = await Promise.all([withPast && main ? rosterOf(main, id, yearOf(main) - 1).catch(() => []) : [], ...list.map((lg) => rosterOf(lg, id, yearOf(lg)).catch(() => null))]);
  if (list.length && now.every((x) => !x)) throw new Error('effectif introuvable');
  const all = new Map(), read = (v) => Object.fromEntries(COLS.map((k, i) => [k, v[i]])), before = new Map(past.map(([pid, , , , ...v]) => [pid, read(v)]));
  for (const [pid, name, pos, jersey, ...v] of now.flatMap((x) => x || [])) {
    const one = all.get(pid) || all.set(pid, { id: pid, name, pos: groupOf(pos) || 'M', jersey, tot: read(COLS.map(() => 0)), old: before.get(pid) || null }).get(pid), more = read(v);
    COLS.forEach((k) => { one.tot[k] += more[k]; });
  }
  return all;
}
// Titulaire ? Ses 6 derniers matchs, le plus récent compte le plus. Vérifié sur 293 matchs : toujours titulaire = 9 fois sur 10 au match suivant.
const WEIGHTS = [0.32, 0.22, 0.16, 0.12, 0.1, 0.08], LIKELY = [[0, 0.08], [0.1, 0.16], [0.3, 0.34], [0.5, 0.51], [0.7, 0.66], [0.9, 0.8], [1, 0.9]];
const likelyFrom = (x) => { const i = Math.max(1, LIKELY.findIndex(([v]) => x <= v + 1e-9)), [a, b] = [LIKELY[i - 1], LIKELY[i]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); };
async function sideOfMatch(g, w) {
  const t = g[w], side = sideNo(w), past = before(await E.schedule(t.id), g.date), last = past.slice(0, 8);
  const [sheets, squad, named] = await Promise.all([Promise.all(last.map((e) => sheetOf(e).catch(() => null))), squadOf(t.id, past, true).catch(() => new Map()), official(g, w).catch(() => null)]);
  const known = sheets.filter((s) => s?.xi.home?.ids.length); // une feuille sans composition ne dit rien
  if (last.length && !known.length) throw new Error('feuilles introuvables');
  const us = (s) => (last.find((e) => String(e.id) === s.id).competitions[0].competitors.find((c) => c.homeAway === 'home').team.id === t.id ? 'home' : 'away'), seen = new Map();
  known.forEach((s, i) => { const mine = us(s); for (const [pid, v] of Object.entries(s.players)) { const x = unpack(v); if (x.side === mine) seen.set(pid, [...(seen.get(pid) || []), { i, s, mine, ...x }]); } });
  const scale = total(WEIGHTS.slice(0, known.length)) || 1;
  const list = [...new Set([...seen.keys(), ...(named?.ids || [])])].filter((pid) => !squad.size || squad.has(pid) || named?.ids.includes(pid)).map((pid) => {
    const rows = seen.get(pid) || [], info = squad.get(pid), started = rows.filter((x) => x.start), places = started.map((x) => groupOf(x.place)).filter(Boolean);
    const grp = [...'GDMF'].sort((a, b) => places.filter((x) => x === b).length - places.filter((x) => x === a).length)[0], pos = places.length ? grp : info?.pos || 'M';
    const score = total(started.filter((x) => x.i < 6).map((x) => WEIGHTS[x.i])) / scale, use = (started.length >= 3 ? started : rows).sort((a, b) => a.s.at - b.s.at);
    const games = use.map((x) => ({ ...x, id: x.s.id, date: new Date(x.s.at), season: CURRENT, home: x.mine === 'home', s: undefined }));
    const likely = named ? Number(named.ids.includes(pid)) : likelyFrom(score);
    return { id: pid, name: info?.name || rows[0]?.name || named?.names?.[pid] || 'Joueur', color: t.color, team: t.name, side, grp: pos, pos: POSITIONS[pos], kind: pos === 'G' ? 'G' : 'S', jersey: info?.jersey || '', score, likely, place: started[0]?.place || '',
      bench: Boolean(named) && !likely, out: named || likely >= 0.6 ? null : 'Titulaire incertain', tot: info?.tot || Object.fromEntries(COLS.map((k) => [k, 0])), old: info?.old || null, starts: started.map((x) => x.min).reverse(), games, ids: new Set(rows.map((x) => x.s.id)) };
  }).filter((p) => p.games.length || p.likely === 1).sort((a, b) => b.likely - a.likely || b.tot.st - a.tot.st);
  const nets = list.filter((p) => p.kind === 'G').slice(0, 1), field = list.filter((p) => p.kind !== 'G'), picked = named ? field.filter((p) => p.likely || p.score >= 0.5) : field.filter((p, i) => i < 10 || p.likely >= 0.34).slice(0, 16);
  const scored = past.map((e) => { const both = e.competitions[0].competitors, a = both.find((c) => String(c.team.id) === t.id), b = both.find((c) => c !== a); return { us: Number(a?.score?.value) || 0, them: Number(b?.score?.value) || 0 }; });
  return {
    players: [...nets, ...picked].map((p) => ({ ...p, avg: { sh: total(p.games.map((x) => x.sh || 0)) / (p.games.length || 1) } })), past: scored, xi: named ? { ...named, official: true } : { official: false, formation: '', places: {}, ...known[0]?.xi[us(known[0])] },
    side: { n: scored.length, gf: total(scored.map((x) => x.us)), sot: known.map((s) => s.teams[us(s)].sot), ck: known.filter((s) => s.teams.home.ck + s.teams.away.ck > 0).map((s) => [s.teams[us(s)].ck, s.teams[other(us(s))].ck]) },
  };
}
// La composition officielle, publiée environ une heure avant : adresse légère, sans les stats.
async function official(g, w) {
  if (g.date - Date.now() > 54e5) return null;
  const data = await pooled(`${CORE}/leagues/${g.lg}/events/${g.id}/competitions/${g.id}/competitors/${g[w].id}/roster`), first = (data.entries || []).filter((x) => x.starter);
  return first.length < 11 ? null : { ids: first.map((x) => String(x.playerId)), places: Object.fromEntries(first.map((x) => [String(x.playerId), Number(x.formationPlace) || 0])), formation: data.formation?.name || '' };
}
async function match(g) {
  await book().catch(() => {}); // le championnat de chaque équipe
  const [lines, away, home] = await Promise.all([g.date - Date.now() < 5184e5 ? loadLines(g).catch(() => null) : null, sideOfMatch(g, 'away'), sideOfMatch(g, 'home')]);
  return { league: null, lines, players: [...away.players, ...home.players], sides: [away.side, home.side], past: [away.past, home.past], xi: [away.xi, home.xi] };
}

/* ---------- En direct ----------
   Buts restants : ceux attendus avant le match, selon la part de buts encore à venir à cette minute.
   Vérifié sur 293 matchs rejoués au quart d'heure, à la demi-heure, à la pause, à l'heure de jeu et à la 75e. */
const NEUTRAL = [1.5, 1.25];
function liveGrid(r, reg) {
  const [h, a] = r.lam || NEUTRAL, left = reg === 1 ? HALF[0] * r.left[0] : reg === 2 ? HALF[1] * r.left[1] : HALF[0] * r.left[0] + HALF[1] * r.left[1];
  return grid(h * left, a * left, reg === 1 ? 0 : RHO * left);
}
const chanceOnScore = (l, r) => { const s = spanOf(r, l.reg), ok = test(l); return s.done ? Number(ok(s.home, s.away)) : Math.min(0.997, Math.max(0.003, sumOf(liveGrid(r, l.reg), (i, j) => ok(i + s.home, j + s.away)))); }; // tant que ça joue, rien n'est impossible
// Minutes qu'un titulaire encore en jeu va jouer : les sorties tombent presque toutes en seconde mi-temps.
const stay = (grp, t) => { const full = PLAYED[grp] || 80; return t < 45 ? full - t : (90 - t) * (1 - ((90 - full) / 45) * ((90 - t) / 45)); };
function personNow(l, r) {
  if (!LINES[l.k] || l.p == null) return null;
  const line = r.players[l.id], t = r.at / 60, up = l.dir === 'over', need = up ? l.n : l.n + 1, first = up ? l.p : 1 - l.p, goalsLeft = HALF[0] * r.left[0] + HALF[1] * r.left[1], v = line ? STATS[l.k].get(line) || 0 : 0, side = line?.side || (l.side ? 'home' : 'away');
  let c;
  if (l.k === 'cs' || l.k === 'gc') {
    const conceded = r.ft[other(side)], lam = (r.lam || NEUTRAL)[side === 'home' ? 1 : 0] * goalsLeft;
    c = l.k === 'cs' ? (conceded ? 0 : Math.exp(-lam)) : atLeast(lam, need - conceded);
    return up ? c : 1 - c;
  }
  if (v >= need) c = 1;
  else if (line?.out || r.sixty) c = 0;
  else {
    const wave = WAVE[l.k] || 0, mean = solve(`${l.k}|${need}|${first.toFixed(4)}`, 0.001, 4 * need + 6, (x) => atLeast(x, need, 1 + wave * x) < first), grp = line?.kind === 'G' || l.k === 'sv' ? 'G' : groupOf(line?.place) || 'M';
    const time = line ? (line.start ? stay(grp, t) / PLAYED[grp] : (90 - t) / PLAYED[grp]) : (0.5 * Math.min(19, 90 - t)) / PLAYED[grp], late = goalsLeft / Math.max(0.02, 1 - t / 90); // il se marque plus de buts en fin de match
    const left = mean * time * (['g', 'a', 'ga', 'sot', 'sv'].includes(l.k) ? Math.min(1.6, late) : 1);
    c = atLeast(left, need - v, 1 + wave * left);
  }
  return up ? c : 1 - c;
}
function cornersNow(l, r) {
  if (l.p == null) return null;
  const up = l.dir === 'over', need = up ? l.n : l.n + 1, first = up ? l.p : 1 - l.p, now = totalOf(l.who, r.teams.home.ck, r.teams.away.ck), left = Math.max(0.01, 1 - r.at / 5700);
  const mean = solve(`ck|${l.who}|${need}|${first.toFixed(4)}`, 0.05, 30, (x) => atLeast(x, need, WIDE[l.who]) < first), c = r.sixty ? Number(now >= need) : atLeast(mean * left, need - now, WIDE[l.who]);
  return up ? c : 1 - c;
}
function chanceNow(l, r) {
  if (r?.state !== 'in') return null;
  return l.t === 'p' ? personNow(l, r) : l.t === 'c' ? cornersNow(l, r) : test(l) ? chanceOnScore(l, r) : null;
}

/* ---------- Paris liés d'un même match ----------
   On parcourt tous les scores possibles (mi-temps par mi-temps s'il le faut) : un buteur ne passe que si son équipe marque,
   un tir cadré compte aussi comme un tir, et ainsi de suite. Rend ce par quoi multiplier le produit des chances. */
const joints = new Map();
function person(legs, lam) { // chance que ces paris sur un même joueur passent tous, selon les buts de son équipe (us) et de l'autre (them)
  const by = (k) => legs.find((l) => l.k === k), meanOf = (l) => { const up = l.dir === 'over', need = up ? l.n : l.n + 1, p = Math.min(0.995, Math.max(0.002, up ? l.p : 1 - l.p)); return solve(`j|${need}|${p.toFixed(4)}`, 0.001, 4 * need + 8, (x) => atLeast(x, need) < p); };
  const m = Object.fromEntries(['g', 'a', 'ga', 'sot', 'sh'].filter(by).map((k) => [k, meanOf(by(k))]));
  const mg = Math.min(m.g ?? (m.ga ? 0.65 * m.ga : 0), 0.9 * (m.sot ?? 9), 0.7 * (m.sh ?? 9)), ma = m.a ?? (m.ga ? Math.max(0.01, m.ga - mg) : 0), ms = m.sot != null ? Math.max(0.02, m.sot - mg) : 0, mo = m.sh != null ? Math.max(0.05, m.sh - mg - ms) : 0;
  const rest = legs.filter((l) => !m[l.k]), pass = (l, v) => (l.dir === 'over' ? v >= l.n : v <= l.n), fouls = by('fc') && by('yc') && by('fc').dir === 'over' && by('yc').dir === 'over' ? [1, 1.39, 1.74, 1.84][Math.min(3, by('fc').n)] : 1; // une faute amène souvent le carton
  const draw = (n, q) => { const out = [(1 - q) ** n]; for (let i = 1; i <= Math.min(n, 5); i += 1) out.push((out[i - 1] * (n - i + 1) * q) / (i * (1 - q))); return out; };
  return (us, them) => {
    const push = us - lam, G = mg ? draw(us, Math.min(0.85, mg / lam)) : [1], A = ma ? draw(us, Math.min(0.85, ma / lam)) : [1], S = ms ? law(ms * Math.max(0.4, 1 + 0.08 * push), 9) : [1], O = mo ? law(mo * Math.max(0.5, 1 + 0.03 * push), 11) : [1];
    let sum = 0;
    if (mg || ma || ms || mo) G.forEach((pg, x) => A.forEach((pa, y) => S.forEach((ps, z) => O.forEach((po, w) => { const v = { g: x, a: y, ga: x + y, sot: x + z, sh: x + z + w }; if (Object.keys(m).every((k) => pass(by(k), v[k]))) sum += pg * pa * ps * po; }))));
    else sum = 1;
    for (const l of rest) sum *= l.k === 'cs' ? Number((them === 0) === (l.dir === 'over')) : l.k === 'gc' ? Number(pass(l, them)) : l.p;
    return sum * fouls;
  };
}
function joint(list) {
  const g = E.findGame(list[0].gid), [lh, la] = g?.win ? goalsFrom(g) : NEUTRAL, name = JSON.stringify([lh, la, list.map((l) => [l.t, l.id, l.k, l.who, l.n, l.dir, l.reg, l.side, l.p?.toFixed(3)])]);
  if (joints.has(name)) return joints.get(name);
  const teams = list.filter(test), folk = list.filter((l) => l.t === 'p' && l.side != null), halves = teams.some((l) => l.reg), rules = teams.map((l) => [l, test(l)]);
  const ids = [...new Set(folk.map((l) => l.id))], groups = ids.map((id) => { const legs = folk.filter((l) => l.id === id), side = legs[0].side, lam = side ? lh : la; return { side, all: person(legs, lam), each: legs.map((l) => person([l], lam)), scorer: legs.find((l) => l.k === 'g' && l.dir === 'over' && l.n === 1) }; });
  // Deux buteurs d'une même équipe ne peuvent pas marquer le même but.
  const crowd = [0, 1].map((side) => { const some = groups.filter((x) => x.side === side && x.scorer), lam = side ? lh : la; return some.length < 2 ? null : (n) => { const q = some.map((x) => Math.min(0.45, -Math.log(1 - Math.min(0.9, x.scorer.p)) / lam)); let both = 0, apart = 1; for (let set = 0; set < 2 ** q.length; set += 1) { const inside = q.filter((_, i) => set & (1 << i)); both += (-1) ** inside.length * Math.max(0, 1 - total(inside)) ** n; } q.forEach((x) => { apart *= 1 - (1 - x) ** n; }); return apart > 0 ? Math.max(0, both) / apart : 0; }; });
  const alone = rules.map(() => 0), solo = groups.map((x) => x.each.map(() => 0)), memo = new Map();
  let all = 0, sum = 0;
  const visit = (i, j, w, spans) => {
    const key = i * 20 + j, folkNow = memo.get(key) || memo.set(key, (() => { const parts = groups.map((x) => { const [us, them] = x.side ? [i, j] : [j, i]; return [x.all(us, them), x.each.map((f) => f(us, them))]; }); let p = parts.reduce((s, x) => s * x[0], 1); if (crowd[1]) p *= crowd[1](i); if (crowd[0]) p *= crowd[0](j); return { p, each: parts.map((x) => x[1]) }; })()).get(key);
    let ok = true;
    rules.forEach(([l, rule], at) => { if (rule(...spans[l.reg || 0])) alone[at] += w; else ok = false; });
    folkNow.each.forEach((x, a) => x.forEach((v, b) => { solo[a][b] += w * v; }));
    if (ok) all += w * folkNow.p;
    sum += w;
  };
  if (halves) {
    const [H1, A1, H2, A2] = [lh * HALF[0], la * HALF[0], lh * HALF[1], la * HALF[1]].map((x) => law(x, 7));
    H1.forEach((a, i1) => A1.forEach((b, j1) => H2.forEach((c, i2) => A2.forEach((d, j2) => visit(i1 + i2, j1 + j2, a * b * c * d, [[i1 + i2, j1 + j2], [i1, j1], [i2, j2]])))));
  } else grid(lh, la, RHO).forEach((row, i) => row.forEach((w, j) => { if (i < 9 && j < 9) visit(i, j, w, [[i, j]]); }));
  const flat = [...alone, ...solo.flat()].reduce((s, x) => s * (x / sum), 1), out = flat > 0 ? all / sum / flat : 1;
  if (joints.size > 400) joints.clear();
  joints.set(name, out);
  return out;
}

/* ---------- Cartes d'un match ---------- */
const act = (g) => (leg) => ({ disabled: g.state !== 'pre', 'aria-pressed': String(PARIS.has(leg)), onclick: () => PARIS.toggle(leg) });
const legFor = (g, more) => ({ s: 'foot', gid: g.id, date: Number(g.date), match: E.matchName(g), color: g.home.color, n: 1, dir: 'over', ...more });
const box = (leg, title, attrs, p = leg.p) => h('button', { type: 'button', 'data-k': `b-${leg.t}-${leg.who || ''}-${leg.n}-${leg.dir}`, 'aria-label': `${leg.name}, ${percent(p)}, ajouter au ticket`, ...attrs(leg) }, h('span', null, title), h('b', { class: 'num' }, percent(p)), h('small', { class: 'num' }, `cote ${cote(p)}`));
const rung = (leg, title, attrs) => h('button', { type: 'button', class: 'rung', 'data-k': `${leg.t}-${leg.who}-${leg.n}-${leg.dir}`, 'aria-label': `${leg.name}, ${title}, ${percent(leg.p)}, ajouter au ticket`, ...attrs(leg) }, h('b', { class: 'num' }, title), h('small', null, percent(leg.p)), track(leg.p * 100));
const ladder = (name, label, kids) => h('div', { class: 'scrollx ladder', role: 'group', 'aria-label': label, 'data-rail': name }, kids);

const doubles = (g) => [['1x', `${g.home.name} ou nul`], ['12', 'Pas de nul'], ['x2', `${g.away.name} ou nul`]];
function issue(g, m, results) {
  const e = expected(g, null, results), reg = choice.part || 0, odds = three(e, reg), go = act(g), who = choice.side || (odds.home >= odds.away ? 'home' : 'away');
  const leg = (w, name) => legFor(g, { t: 'r', who: w, name, p: total(WHO[w].map((x) => odds[x])), ...(reg && { reg }) });
  return h('section', { class: 'card stack' }, h('h2', null, 'Qui va gagner ?'), seg('Sur quelle durée', GOALS.spans, reg, (v) => pick('part', v)()),
    E.sixtyRow(g, odds, go, null, reg),
    h('h3', { class: 'sub' }, 'Double chance'), h('div', { class: 'winner three' }, doubles(g).map(([w, name]) => box(leg(w, name), name, go))),
    !reg && [h('h3', { class: 'sub' }, 'Handicap'), seg('Handicap pour', ORDER.map((w) => [w, g[w].name]), who, (v) => pick('side', v)()),
      ladder(`w-${who}`, 'Chance à chaque handicap', [-2, -1, 2, 3].map((n) => { const x = E.winLeg(e, g, who, n); return rung({ ...x, t: 'w' }, PARIS.edge(n), go); }))],
    explain(`${g.win && !reg ? 'D\'après la cote des bookmakers.' : g.win ? 'Calculé à partir des cotes des bookmakers.' : 'Pas encore de cote des bookmakers : estimé avec les buts des deux équipes cette saison.'} ${reg ? 'Le nul est plus fréquent sur une mi-temps : 39 % des matchs sont à égalité à la pause (5 392 matchs).' : 'Handicap −1,5 : l\'équipe doit gagner de deux buts ou plus. +1,5 : elle peut perdre d\'un but. Un quart des matchs finissent sur un nul.'} Le résultat compté est celui des 90 minutes, même s'il y a une prolongation.`));
}
function scoresCard(g, m, results) {
  const e = expected(g, null, results), go = act(g), both = (dir) => { const l = legFor(g, { t: 'b', who: 'both', name: 'Les deux équipes marquent', dir }); return { ...l, p: price(l, e) }; };
  const list = e.M[0].flatMap((row, i) => row.map((p, j) => ({ i, j, p }))).filter((x) => x.i < 10 && x.j < 10).sort((a, b) => b.p - a.p).slice(0, 10);
  return h('section', { class: 'card stack' }, h('h2', null, 'Les deux équipes marquent ?'), h('div', { class: 'winner' }, box(both('over'), 'Oui', go), box(both('under'), 'Non', go)),
    h('h3', { class: 'sub' }, 'Scores les plus probables'), ladder('scores', 'Scores exacts', list.map((x) => rung(legFor(g, { t: 's', who: 'both', name: 'Score exact', n: 10 * x.i + x.j, p: x.p }), `${x.i}-${x.j}`, go))),
    explain(`Le score se lit ${g.home.name} puis ${g.away.name}. Même le plus probable tombe rarement : un score exact se joue pour le plaisir. Les deux équipes ont marqué dans 54 % des 293 matchs testés, pour 57 % annoncés.`));
}
function cornersCard(g, m) {
  if (m.sides.some((x) => x.ck.length < 4)) return null;
  const mean = cornersOf(g, m), w = choice.ckWho || 'both', dir = choice.ckDir || 'over', go = act(g), mid = Math.round(mean[w]);
  const marks = [-3, -2, -1, 0, 1, 2, 3].map((d) => mid + d).filter((n) => n > 0).map((n) => (dir === 'over' ? n : n - 1));
  const one = (n) => { const over = (x) => atLeast(mean[w], x, WIDE[w]), l = legFor(g, { t: 'c', who: w, name: w === 'both' ? 'Total de corners' : `Corners ${g[w].name}`, color: (g[w] || g.home).color, n, dir, p: dir === 'over' ? over(n) : 1 - over(n + 1) }); return rung(l, GOALS.label(n, dir), go); };
  return h('section', { class: 'card stack' }, h('div', { class: 'line' }, h('h2', null, 'Corners'), seg('Sens des corners', [['over', 'Plus'], ['under', 'Moins']], dir, (v) => pick('ckDir', v)(), 'mini')),
    h('div', { class: 'x-score' }, ORDER.map((x, i) => [i > 0 && h('div', { class: 'x-mid' }, h('small', null, 'Total attendu'), h('b', { class: 'num' }, dec(mean.both))), h('div', { class: 'x-team' }, E.teamBadge(g[x]), h('b', { class: 'num' }, dec(mean[x])), h('small', null, g[x].name))])),
    seg('Corners de', [['both', 'Les deux'], ...ORDER.map((x) => [x, g[x].name])], w, (v) => pick('ckWho', v)()), ladder(`ck-${w}`, 'Chance à chaque total de corners', marks.map(one)),
    explain('Calculé avec les corners obtenus et concédés par les deux équipes sur leurs derniers matchs. Testé sur 3 900 matchs : plus de 8,5 corners, 61 % annoncé, 61 % en vrai. Les corners restent très irréguliers d\'un match à l\'autre.'));
}

// Le onze sur le terrain : officiel dès qu'il est publié, probable avant.
// Le poste de chaque numéro de place, selon le schéma : de la défense à l'attaque, de gauche à droite.
const SHAPES = {
  '4-2-3-1': [[3, 6, 5, 2], [4, 8], [11, 10, 7], [9]], '4-3-3': [[3, 6, 5, 2], [8, 4, 7], [11, 9, 10]], '4-4-2': [[3, 6, 5, 2], [11, 8, 4, 7], [9, 10]], '4-1-4-1': [[3, 6, 5, 2], [4], [11, 10, 8, 7], [9]], '4-1-2-1-2': [[3, 6, 5, 2], [4], [11, 7], [8], [9, 10]],
  '3-4-2-1': [[4, 5, 6], [3, 8, 7, 2], [11, 10], [9]], '3-4-3': [[4, 5, 6], [3, 8, 7, 2], [11, 9, 10]], '3-5-2': [[4, 5, 6], [3, 8, 11, 7, 2], [9, 10]], '3-1-4-2': [[6, 4, 5], [8], [3, 11, 7, 2], [10, 9]], '5-4-1': [[3, 4, 5, 6, 2], [11, 10, 8, 7], [9]], '5-3-2': [[3, 4, 5, 6, 2], [11, 8, 7], [9, 10]],
};
// Range les dix joueurs de champ. Composition probable : le schéma du dernier match, les nouveaux prennent les places libres à leur poste.
function shape(field, { formation, places }) {
  const rows = SHAPES[formation], line = (p) => 'DMF'.indexOf(p.grp);
  if (!rows || field.length !== 10) return ['D', 'M', 'F'].map((x) => field.filter((p) => p.grp === x)).filter((l) => l.length).flatMap((l) => (l.length > 5 ? [l.slice(0, Math.floor(l.length / 2)), l.slice(Math.floor(l.length / 2))] : [l]));
  const at = new Map(), spots = rows.flat(), depth = (n) => { const i = rows.findIndex((r) => r.includes(n)); return i === 0 ? 0 : i === rows.length - 1 ? 2 : 1; };
  field.forEach((p) => { const n = places[p.id]; if (spots.includes(n) && !at.has(n)) at.set(n, p); });
  const late = field.filter((p) => ![...at.values()].includes(p)).sort((a, b) => line(a) - line(b)), free = spots.filter((n) => !at.has(n));
  for (const p of late) { const best = free.sort((a, b) => Math.abs(depth(a) - line(p)) - Math.abs(depth(b) - line(p)))[0]; at.set(best, p); free.splice(free.indexOf(best), 1); }
  return rows.map((r) => r.map((n) => at.get(n)));
}
function pitchCard(g, m, open) {
  const w = choice.xi || ORDER[0], side = sideNo(w), info = m.xi[side], all = m.players.filter((p) => p.side === side), net = all.filter((p) => p.kind === 'G' && !absent(p)).slice(0, 1), field = all.filter((p) => p.kind !== 'G' && !absent(p) && !(info.official && p.bench)).slice(0, 10);
  if (field.length < 8) return null;
  const dot = (p) => h('button', { type: 'button', class: 'pl', 'data-k': `xi-${p.id}`, 'aria-label': `${p.name}, ${p.pos}${info.official ? '' : `, titulaire à ${percent(p.likely)}`}`, onclick: () => open({ id: p.id, name: p.name, color: p.color, photo: `foot:${p.id}` }, p.kind === 'G' ? 'sv' : p.grp === 'F' ? 'g' : 'sh', p.kind === 'G' ? 3 : 1) }, avatar({ ...p, photo: `foot:${p.id}` }), h('b', null, tail(p.name)), !info.official && h('small', { class: 'num' }, percent(p.likely)));
  return h('section', { class: 'card stack' }, h('div', { class: 'line' }, h('h2', null, info.official ? 'Composition officielle' : 'Composition probable'), info.official && info.formation && h('b', { class: 'num' }, info.formation)),
    seg('Équipe', ORDER.map((x) => [x, g[x].name]), w, (v) => pick('xi', v)()),
    h('div', { class: 'pitch', 'data-k': `pitch-${w}` }, [net, ...shape(field, info)].reverse().map((l) => h('div', { class: 'pl-row' }, l.map(dot)))),
    explain(info.official ? 'Publiée par les équipes. Les remplaçants sont retirés des paris proposés.' : 'D\'après les 6 derniers matchs, le plus récent compte le plus. Le pourcentage est la chance d\'être titulaire : un joueur toujours aligné l\'est encore 9 fois sur 10 au match suivant. ESPN ne donne pas les blessés : vérifie la composition officielle, publiée environ une heure avant le match.'));
}
const lineup = (g, m, open) => [pitchCard(g, m, open), !m.xi.every((x) => x.official) && E.whoCard(m, m.players, {
  rank: (p) => p.likely * 10 + (p.tot.sh + 3 * p.tot.g) / (p.tot.st + 1), sub: (p) => `titulaire à ${percent(p.likely)}`,
  note: 'Décoche un joueur blessé, suspendu ou ménagé pour le retirer des paris proposés. Les chances des autres ne changent pas.',
})].filter(Boolean);

function duelCard(g, m, results) {
  const rows = ORDER.map((w) => rowOf(g[w].id)), same = rows[0] && rows[1] && rows[0].half === rows[1].half, mean = (l, k) => (l.length ? total(l.map((x) => (k == null ? x : x[k]))) / l.length : null), per = (w, k) => mean(results[sideNo(w)], k), of = (w) => m.sides[sideNo(w)];
  const lines = [same && ['Classement', (w, i) => rows[i].rank, -1, (v) => (v === 1 ? '1er' : `${v}e`)], rows[0]?.n && rows[1]?.n && ['Points par match', (w, i) => rows[i].pts / rows[i].n, 1], ['Buts marqués', (w) => per(w, 'us'), 1], ['Buts encaissés', (w) => per(w, 'them'), -1], ['Tirs cadrés', (w) => mean(of(w).sot), 1], ['Corners obtenus', (w) => mean(of(w).ck, 0), 1]].filter(Boolean)
    .map(([title, get, way, show = dec]) => ({ title, way, show, v: ORDER.map(get) })).filter((x) => x.v.every((v) => v != null));
  const cell = (x, i) => h('div', { class: way(x) === i ? 'best' : null }, h('b', { class: 'num' }, x.show(x.v[i]))), way = (x) => (x.v[0] === x.v[1] ? -1 : (x.v[0] > x.v[1]) === (x.way > 0) ? 0 : 1);
  return lines.length > 0 && h('section', { class: 'card stack' }, h('h2', null, 'Face à face'),
    h('div', { class: 'duel' }, h('div', { class: 'd-top' }, E.teamBadge(g[ORDER[0]]), h('span', null, 'par match'), E.teamBadge(g[ORDER[1]])), lines.map((x) => h('div', null, cell(x, 0), h('span', null, x.title), cell(x, 1)))),
    ORDER.map((w) => E.formRow(g, g[w], results[sideNo(w)])),
    h('p', { class: 'note' }, 'Buts : toute la saison, toutes compétitions. Tirs cadrés et corners : les 8 derniers matchs.'));
}
const fav = (g, e) => { const odds = three(e, 0), w = odds.home >= odds.away ? 'home' : 'away'; return legFor(g, { t: 'r', who: w, name: g[w].name, color: g[w].color, p: odds[w] }); };

function win(g, r, state) {
  if (state === 'pre') return g.win ? { home: g.win, draw: g.draw, away: g.loss, text: 'Chances selon les cotes' } : null;
  if (state !== 'in' || !r || r.sixty || !r.lam) return null;
  const s = spanOf(r, 0), M = liveGrid(r, 0), at = (w) => Math.min(0.995, Math.max(0.005, sumOf(M, (i, j) => issueOf(i + s.home, j + s.away) === w)));
  return { home: at('home'), draw: at('draw'), away: at('away'), text: 'Chances estimées en direct' };
}
function nowMore(g, r, e) {
  if (r.sixty) return null;
  const early = !spanOf(r, 1).done, reg = early && choice.part === 1 ? 1 : 0, s = spanOf(r, 0), live = (leg) => ({ onclick: () => PARIS.openLive(leg) }), now = (leg) => chanceNow(leg, r);
  const both = (dir) => { const l = legFor(g, { t: 'b', who: 'both', name: 'Les deux équipes marquent', dir }); return { ...l, p: price(l, e) }; };
  return [h('h3', { class: 'sub' }, 'Victoire, nul ou défaite'), early && seg('Durée du résultat', [[0, 'Match'], [1, '1re mi-temps']], reg, (v) => pick('part', v)()), E.sixtyRow(g, three(e, reg), live, now, reg),
    !(s.home && s.away) && [h('h3', { class: 'sub' }, 'Les deux équipes marquent'), h('div', { class: 'winner' }, ['over', 'under'].map((d) => box(both(d), d === 'over' ? 'Oui' : 'Non', live, now(both(d)))))]];
}
// Les buts et les cartons rouges, l'un après l'autre.
function story(g, r, open) {
  const list = [...r.goals, ...r.cards].filter((x) => x.who);
  if (!list.length) return null;
  const place = (x) => { const [, a, b] = /^(\d+)'?(?:\+(\d+))?/.exec(x.at) || [0, 0, 0]; return 1000 * (x.half || 0) + Number(a) + Number(b || 0) / 100; };
  return h('section', { class: 'card stack', 'data-k': 'goals' }, h('h2', null, r.cards.length ? 'Buts et cartons rouges' : 'Les buts'), h('div', { class: 'goals' }, list.sort((a, b) => place(a) - place(b)).map((x) => h('button', { type: 'button', class: 'goal', 'data-k': `goal-${x.id}`, onclick: () => open(E.boxPerson(g, { ...x.who, side: x.side }), 'g', 1) },
    E.teamBadge(g[x.side]), h('span', { class: 'txt' }, h('b', null, x.who.name), h('small', null, [x.at, x.red ? 'carton rouge' : x.how].filter(Boolean).join(', ')), x.from && h('small', null, `Passe de ${tail(x.from.name)}`)),
    x.red ? h('i', { class: 'red-card', 'aria-hidden': 'true' }) : h('b', { class: 'num g-score' }, `${x.home} - ${x.away}`)))));
}

/* ---------- Classements ---------- */
const TABLES = [...BIG, 'uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'por.1', 'ned.1', 'bel.1', 'fra.2', 'tur.1', 'sco.1', 'ksa.1', 'usa.1', 'uefa.nations'];
const ZONES = [[/champions league.*(qual|play)/i, 'Barrages C1'], [/champions league/i, 'Ligue des champions'], [/europa league/i, 'Ligue Europa'], [/conference/i, 'Ligue Conférence'], [/releg.*(play|qual)/i, 'Barrage de maintien'], [/releg/i, 'Relégation'], [/promot.*(play|qual)|play.?off.*promot/i, 'Barrages de montée'], [/promot/i, 'Montée'],
  [/round of 16|knockout(?!.*play)|1\/8/i, 'Huitièmes de finale'], [/play.?off/i, 'Barrages'], [/elimin/i, 'Éliminés'], [/advance|qualif/i, 'Qualifiés']];
const zoneOf = (note) => (note ? ZONES.find(([re]) => re.test(note))?.[1] || '' : '');
const tableOf = (lg) => live(`foot-classement-${lg}`, 9e5, () => disk.use(`foot-classement-${lg}`, 9e5, async () => {
  const data = await getJSON(`https://site.api.espn.com/apis/v2/sports/soccer/${lg}/standings`), all = (data.children || []).filter((c) => c.standings?.entries?.length);
  if (!all.length) throw new Error('classement vide');
  return all.map((c) => ({
    name: all.length > 1 ? c.name.replace(/^Group\b/, 'Groupe').replace(/^Eastern.*/, 'Est').replace(/^Western.*/, 'Ouest') : cupName(lg), cup: cupName(lg),
    rows: c.standings.entries.map((e) => { const v = (n) => e.stats.find((x) => x.name === n)?.value || 0; return { ...who(e.team), n: v('gamesPlayed'), w: v('wins'), d: v('ties'), l: v('losses'), pts: v('points'), gf: v('pointsFor'), ga: v('pointsAgainst'), at: v('rank'), zone: zoneOf(e.note?.description) }; })
      .sort((a, b) => a.at - b.at || b.pts - a.pts).map((r, i) => ({ ...r, rank: i + 1 })),
  }));
}));
const champ = () => { const lg = store.get('foot-champ', 'fra.1'); return CUPS[lg] ? lg : 'fra.1'; };
const ranked = (lg) => CUPS[lg][2] !== 'c' && !/friendly|_qual$/.test(lg); // les coupes à élimination directe n'ont pas de classement
function rowOf(id) {
  const lg = homeLeague(id), all = lg && tableOf(lg).value;
  for (const part of all || []) { const r = part.rows.find((x) => x.id === id); if (r) return { ...r, half: part.name }; }
  return null;
}
const picker = () => h('div', { class: 'scrollx chips', role: 'group', 'aria-label': 'Championnat', 'data-rail': 'champs' }, [...(TABLES.includes(champ()) ? [] : [champ()]), ...TABLES].map((lg) => h('button', { type: 'button', class: 'chip', 'data-k': `ch-${lg}`, 'aria-pressed': String(lg === champ()), onclick: () => { store.set('foot-champ', lg); redraw(); } }, cupName(lg))));

/* ---------- Page d'un championnat ---------- */
const GROUPS = [
  ['Les grands championnats', BIG], ['Coupes d\'Europe', ['uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'uefa.super_cup', 'uefa.champions_qual', 'uefa.europa_qual', 'uefa.europa.conf_qual']],
  ['Autres championnats d\'Europe', ['por.1', 'ned.1', 'bel.1', 'tur.1', 'sco.1', 'gre.1', 'aut.1', 'den.1', 'swe.1', 'nor.1', 'rus.1']], ['Deuxièmes et troisièmes divisions', ['fra.2', 'eng.2', 'ger.2', 'esp.2', 'ita.2', 'eng.3']],
  ['Coupes nationales', ['fra.coupe_de_france', 'fra.super_cup', 'eng.fa', 'eng.league_cup', 'eng.charity', 'esp.copa_del_rey', 'esp.super_cup', 'ita.coppa_italia', 'ita.super_cup', 'ger.dfb_pokal', 'ger.super_cup', 'por.taca.portugal', 'ned.cup']],
  ['Équipes nationales', ['fifa.world', 'uefa.euro', 'uefa.nations', 'fifa.worldq.uefa', 'uefa.euroq', 'caf.nations', 'caf.nations_qual', 'conmebol.america', 'afc.asian.cup', 'concacaf.gold', 'concacaf.nations.league', 'fifa.worldq.caf', 'fifa.worldq.conmebol', 'fifa.worldq.afc', 'fifa.worldq.concacaf', 'fifa.friendly']],
  ['Amériques', ['bra.1', 'arg.1', 'usa.1', 'mex.1', 'col.1', 'chi.1', 'uru.1', 'ecu.1', 'per.1', 'par.1', 'conmebol.libertadores', 'conmebol.sudamericana', 'concacaf.champions']], ['Asie, Afrique, Océanie', ['ksa.1', 'jpn.1', 'chn.1', 'ind.1', 'aus.1', 'rsa.1', 'caf.champions', 'afc.champions']], ['Entre continents', ['fifa.cwc', 'fifa.intercontinental_cup']],
];
const RAIL = [...BIG, 'uefa.champions', 'uefa.europa', 'por.1', 'ned.1', 'bel.1', 'tur.1', 'ksa.1'];
// Le drapeau du pays, ou le logo de la compétition.
const MARKS = { 'fifa.world': 4, 'uefa.euro': 74, 'uefa.champions': 2, 'uefa.europa': 2310, 'uefa.europa.conf': 20296, 'uefa.nations': 2395, 'fifa.worldq.uefa': 67, 'uefa.euroq': 56, 'uefa.super_cup': 1272, 'fifa.friendly': 53, 'conmebol.libertadores': 58, 'conmebol.sudamericana': 1208, 'concacaf.champions': 2298, 'afc.champions': 2200, 'caf.champions': 2391, 'fifa.cwc': 1932, 'caf.nations': 76, 'conmebol.america': 83, 'afc.asian.cup': 2243, 'concacaf.gold': 59, 'concacaf.nations.league': 2406, 'fifa.worldq.conmebol': 65, 'fifa.worldq.caf': 63, 'fifa.worldq.afc': 62, 'fifa.worldq.concacaf': 64, 'uefa.champions_qual': 2, 'uefa.europa_qual': 2310, 'uefa.europa.conf_qual': 20296, 'caf.nations_qual': 76 };
const mark = (lg) => {
  const land = landOf(lg), src = land ? `countries/500/${lg.slice(0, 3)}` : MARKS[lg] && `leaguelogos/soccer/500${matchMedia('(prefers-color-scheme: dark)').matches ? '-dark' : ''}/${MARKS[lg]}`;
  return h('span', { class: 'crest', 'aria-hidden': 'true' }, SMALL[lg]?.slice(0, 3) || cupName(lg).slice(0, 3).toUpperCase(), src && h('img', { alt: '', loading: 'lazy', class: land ? 'flag' : null, src: `https://a.espncdn.com/combiner/i?img=/i/${land ? 'teamlogos/' : ''}${src}.png&w=160&h=160&transparent=true`, onerror: (e) => e.target.remove() }));
};
// Les jours où un championnat joue. Les coupes ne donnent que des périodes : rien à en tirer.
const agenda = (lg) => live(`foot-agenda-${lg}`, 36e5, () => disk.use(`foot-agenda-${lg}`, 432e5, async () => ((await pooled(`${ROOT}/${lg}/scoreboard?dates=${E.dayCode().replaceAll('-', '')}`)).leagues?.[0]?.calendar || []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 10)))).value;
// Ce qui attend un championnat : en direct, aujourd'hui, ou la date de sa prochaine journée.
function stateOf(lg, ask) {
  const now = (E.day().value || []).filter((g) => g.lg === lg);
  if (now.some((g) => g.state === 'in')) return { on: true, text: 'En direct' };
  if (now.some((g) => g.state === 'pre' && !g.note)) return { text: 'Aujourd\'hui' };
  const code = ask && agenda(lg)?.find((x) => x > E.dayCode());
  return code ? { text: dateText(new Date(`${code}T12:00:00`), { weekday: 'short', day: 'numeric', month: 'short' }) } : null;
}
// Ses matchs, lus mois par mois : celui-ci et le suivant, puis plus loin s'il est en pause.
const over = (g) => g.state === 'post' && !/Reporté|Annulé/.test(g.note), coming = (g) => g.state !== 'post' && !/Reporté|Annulé/.test(g.note) && (g.state === 'in' || g.date > Date.now() - 72e5);
const matchesOf = (lg) => live(`foot-mois-${lg}`, 6e5, async () => (await disk.use(`foot-mois-${lg}`, 6e5, async () => {
  const month = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const read = async (n) => ((await pooled(`${ROOT}/${lg}/scoreboard?dates=${month(n)}&limit=300`)).events || []).map((e) => readGame(e, lg)).filter(Boolean);
  const list = (await Promise.all([read(0), read(1)])).flat();
  for (let n = 2; n < 5 && !list.some(coming); n += 1) list.push(...await read(n));
  for (let n = -1; n > -4 && !list.some(over); n -= 1) list.push(...await read(n));
  return [...new Map(list.map((g) => [g.id, g])).values()].sort((a, b) => a.date - b.date);
})).map((g) => ({ ...g, date: new Date(g.date), ...E.quote(g.id) })));
function leagueGames(lg) {
  const box = matchesOf(lg), all = (box.value || []).map((g) => E.findGame(g.id) || g);
  return { ready: Boolean(box.value), error: box.error, next: all.filter(coming), past: all.filter(over).reverse() };
}
// La recherche : « ligue 1 », « bundesliga », « championnat espagnol », « ligue allemande ».
function findCups(name) {
  const q = plain(name), word = q.replace(/\b(?:ligues?|liga|league|championnats?|foot(?:ball)?|coupe|de|du|d'|la|le|l'|en)(?![a-z0-9])\s*/g, '').trim();
  if (q.length < 3) return [];
  const asks = /ligue|championnat|league|division|foot/.test(q) && word.length > 2;
  return Object.keys(CUPS).map((lg) => {
    const full = plain(CUPS[lg][0]), land = plain(landOf(lg)), said = (SAID[lg.slice(0, 3)] || '').split(' ').filter(Boolean);
    const hit = full === q ? 4 : full.startsWith(q) ? 3 : full.split(' ').some((w) => w.length > 3 && w.startsWith(q)) ? 2 : land && CUPS[lg][2] === 'l' && ((asks && (land.startsWith(word) || said.some((w) => word.startsWith(w)))) || land === q) ? 1 : 0;
    return { lg, hit };
  }).filter((x) => x.hit).sort((a, b) => (b.hit > 3) - (a.hit > 3) || CUPS[b.lg][1] - CUPS[a.lg][1]).slice(0, 3).map(({ lg }) => ({ lg, name: cupName(lg), sub: ['Compétition', landOf(lg)].filter(Boolean).join(' · ') }));
}

// Les 5 meilleures et les 5 moins bonnes défenses (et attaques) d'un championnat, saison par saison.
const ranksNow = {};
const ranksOf = (lg, y) => once(`rangs-${lg}-${y}`, 216e5, () => disk.use(`foot-rangs-${lg}-${y}`, y < CURRENT ? 26e8 : 432e5, async () => {
  const data = await pooled(`https://site.api.espn.com/apis/v2/sports/soccer/${lg}/standings?season=${y}`), out = { def: {}, att: {} };
  const rows = (data.children || []).flatMap((c) => c.standings?.entries || []).map((e) => { const v = (n) => e.stats.find((x) => x.name === n)?.value || 0, n = v('gamesPlayed'); return { id: String(e.team.id), n, def: v('pointsAgainst') / n, att: -v('pointsFor') / n }; });
  if (rows.length < 14 || rows.some((r) => !(r.n >= 6))) return out; // début de saison : trop tôt pour classer
  for (const k of ['def', 'att']) rows.sort((a, b) => a[k] - b[k]).forEach((r, i) => { out[k][r.id] = i < 5 ? 'top' : i >= rows.length - 5 ? 'low' : 'mid'; });
  return out;
})).then((r) => { if (y === yearOf(lg)) ranksNow[lg] = r; return r; });
const foe = (id, side = 'def') => ranksNow[booked?.get(id)?.lg]?.[side][id];

/* ---------- Fiche d'un joueur ----------
   ESPN n'a pas de liste toute faite : on part de ses clubs, de leur calendrier, des matchs où il est entré en jeu, puis de sa feuille dans chacun. */
const FROM = 2015;
const nations = new Map(); // son équipe nationale, par numéro de joueur
const bioOf = (id) => disk.use(`foot-clubs-${id}`, 432e5, async () => ((await getJSON(`${WEB}/all/athletes/${id}/bio`)).teamHistory || []).filter((t) => !/u\d\d/i.test(t.slug || '')).map((t) => {
  const [from, to = from] = String(t.seasons || '').split('-');
  return { id: String(t.id), slug: t.slug || '', club: (t.slug || '').includes('.'), from: Number(from) || CURRENT, to: to === 'CURRENT' ? 9999 : Number(to) || CURRENT, on: Boolean(t.isActive) || to === 'CURRENT' };
}));
// Le calendrier d'une équipe sur une saison, réduit à ce qu'il faut pour situer un match.
const planOf = (id, y) => once(`plan-${id}-${y}`, 6e5, () => disk.use(`foot-plan-${id}-${y}`, y && y < CURRENT ? 26e8 : 6e5, async () => ((await pooled(`${ROOT}/all/teams/${id}/schedule${y ? `?season=${y}` : ''}`)).events || []).filter((e) => !SHOWS.test(e.league?.slug || '') && isDone(e)).map((e) => brief(e)).filter(Boolean)));
function brief(e, lg = e.league?.slug) {
  const g = gameOf(e, lg);
  return g && { id: g.id, at: Number(g.date), lg, y: e.season?.year || CURRENT, home: g.home, away: g.away };
}
const NATIONAL = /^(fifa\.(world|friendly|confed)|uefa\.(nations|euro)|conmebol\.america|caf\.nations|afc\.asian|concacaf\.(gold|nations))(?!.*u\d\d)/;
const yearly = (at) => { const d = new Date(at), cut = new Date(d.getFullYear(), 6, 21); return d >= cut ? d.getFullYear() : d.getFullYear() - 1; }; // sélections : la saison change le 21 juillet, après la finale du Mondial
const missingOk = (e) => { if (e.status === 404) return null; throw e; };
async function loadSeason(id, y) {
  const teams = await bioOf(id), clubs = teams.filter((t) => t.club && t.from <= y && y <= t.to), lands = teams.filter((t) => !t.club), where = new Map(), asks = new Map();
  const add = (e, team) => { where.set(e.id, { ...e, team }); asks.set(`${e.lg}|${e.y}`, [e.lg, e.y]); };
  // Le Mondial des clubs de juin 2025 termine la saison 2024-25, même si ESPN le range dans la suivante.
  await Promise.all([...clubs.map(async (t) => [...(await planOf(t.id, y)), ...(y === 2024 ? (await planOf(t.id, 2025)).filter((e) => e.lg === 'fifa.cwc') : [])].filter((e) => e.lg !== 'fifa.cwc' || yearly(e.at) === y).forEach((e) => add(e, t.id))),
    ...lands.map(async (t) => {
      const plan = await planOf(t.id, 0), first = Math.min(...plan.map((e) => e.at));
      plan.filter((e) => yearly(e.at) === y).forEach((e) => add(e, t.id));
      if (!plan.length || yearly(first) < y) return;
      const { items = [] } = await disk.use(`foot-ligues-${id}`, 26e8, () => pooled(`${CORE}/athletes/${id}/leagues?limit=60`)); // ces matchs-là ne sont plus dans le calendrier de la sélection
      items.map((x) => /leagues\/([^?/]+)/.exec(x.$ref)?.[1]).filter((lg) => NATIONAL.test(lg || '')).forEach((lg) => [y, y + 1].forEach((n) => asks.set(`${lg}|${n}`, [lg, n])));
    })]);
  const played = new Map();
  await Promise.all([...asks.values()].map(async ([lg, year]) => {
    const log = await pooled(`${CORE}/leagues/${lg}/seasons/${year}/athletes/${id}/eventlog?limit=200`).catch(missingOk);
    for (const x of log?.events?.items || []) { const eid = /events\/(\d+)/.exec(x.event?.$ref || '')?.[1]; if (x.played && eid) played.set(eid, { lg, team: String(x.teamId) }); }
  }));
  const old = await disk.get(`foot-joueur-${id}-${y}`), kept = new Map((old?.v.list || []).map((x) => [x.id, x]));
  const list = await Promise.all([...played].map(async ([eid, { lg, team }]) => {
    const known = kept.get(eid);
    if (known && (known.at < Date.now() - 1728e5 || old.at - known.at > 432e5)) return known;
    const e = where.get(eid) || (NATIONAL.test(lg) ? brief(await disk.use(`foot-match-${eid}`, 26e9, () => pooled(`${ROOT}/all/scoreboard/${eid}`)), lg) : null);
    if (!e || (!where.has(eid) && yearly(e.at) !== y)) return null;
    const data = await pooled(`${CORE}/leagues/${lg}/events/${eid}/competitions/${eid}/competitors/${team}/roster/${id}/statistics/0`).catch(missingOk);
    if (!data) return null;
    const v = Object.fromEntries((data.splits?.categories || []).flatMap((c) => c.stats.map((x) => [x.name, x.value]))), n = (k) => Math.round(v[k] || 0);
    if (!(v.appearances > 0 || v.minutes > 0)) return null;
    return { ...e, lg, team, s: { min: v.minutes ? n('minutes') : null, start: !n('subIns'), g: n('totalGoals'), a: n('goalAssists'), sh: n('totalShots'), sot: n('shotsOnTarget'), fc: n('foulsCommitted'), fs: n('foulsSuffered'), of: n('offsides'), yc: n('yellowCards'), rc: n('redCards'), tk: v.totalTackles == null ? null : n('totalTackles'), pa: v.accuratePasses == null ? null : n('accuratePasses'), xg: v.expectedGoals || null, sv: n('saves'), gc: n('goalsConceded') } };
  }));
  const out = { list: list.filter(Boolean).sort((a, b) => a.at - b.at) };
  disk.set(`foot-joueur-${id}-${y}`, out);
  return out;
}
const seasons = new Map();
async function seasonOf(id, y, keeper) {
  const name = `${id}|${y}`, hit = seasons.get(name), ttl = y < CURRENT ? 864e5 : 12e5;
  if (!hit || Date.now() - hit.at > ttl) {
    const box = { at: Date.now() };
    box.p = (async () => {
      const old = await disk.get(`foot-joueur-${id}-${y}`);
      if (old && Date.now() - old.at < (y < CURRENT ? 26e8 : 12e5)) return old.v;
      try { return await loadSeason(id, y); } catch (e) { if (old && !e.status) return old.v; throw e; }
    })();
    box.p.catch(() => seasons.delete(name));
    seasons.set(name, box);
  }
  const { list } = await seasons.get(name).p;
  return list.map(({ s, team, ...e }, i) => {
    const home = e.home.id === team, [us, them] = home ? [e.home, e.away] : [e.away, e.home], { sv, gc, ...field } = s;
    return { id: e.id, date: new Date(e.at), season: y, lg: e.lg, year: e.y, type: kindOfCup(e.lg), cup: cupName(e.lg), home, us: team, foe: them.id, opp: them.id, abbr: them.abbr, flag: them.flag, oppName: them.name, win: us.score > them.score, tie: us.score === them.score, score: `${us.score}-${them.score}`, tired: i > 0 && e.at - list[i - 1].at < 3456e5,
      ...(keeper ? { min: s.min, start: s.start, yc: s.yc, sv, gc, cs: Number(gc === 0) } : field) };
  });
}
const stamp = async (games) => {
  const asks = new Map(games.filter((g) => g.type === 'l').map((g) => [`${g.lg}|${g.year}`, [g.lg, g.year]])), got = new Map(await Promise.all([...asks].map(async ([k, [lg, y]]) => [k, await ranksOf(lg, y).catch(() => null)])));
  for (const g of games) { const r = g.type === 'l' && got.get(`${g.lg}|${g.year}`); g.def = r ? r.def[g.foe] : undefined; g.att = r ? r.att[g.foe] : undefined; }
  return games;
};
const keepers = new Map(); // gardien ou non, par numéro de joueur
async function open(id) {
  const [info, teams] = await Promise.all([getJSON(`${WEB}/all/athletes/${id}`), bioOf(id).catch(() => [])]), a = info.athlete, now = a.team?.slug?.includes('.') !== false ? a.team : null, club = now?.id ? String(now.id) : teams.find((t) => t.club && t.on)?.id || null;
  const keeper = a.position?.abbreviation === 'G', years = new Set();
  keepers.set(id, keeper);
  nations.set(id, teams.find((t) => !t.club && t.on)?.id || null);
  book().catch(() => {});
  teams.filter((t) => t.club).forEach((t) => { for (let y = Math.max(FROM, t.from); y <= Math.min(CURRENT, t.to); y += 1) years.add(y); });
  if (!years.size && club) years.add(CURRENT);
  let list = [...years].sort((x, y) => y - x);
  const [first, second] = list, last = first ? await seasonOf(id, first, keeper) : [], before = second && (last.length < 20 || !last.length) ? await seasonOf(id, second, keeper) : [];
  if (!last.length && before.length) list = list.slice(1); // la saison n'a pas commencé pour lui
  const active = a.active !== false && Boolean(club);
  return {
    player: {
      id, name: a.displayName, active, color: now ? who(now).color : inks.get(club) || '2a313c', photo: `foot:${id}`, team: club, nation: nations.get(id), out: null, kind: keeper ? 'G' : 'S',
      crest: active ? `https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500-dark/${club}.png&w=300&h=300&transparent=true` : null, info: [now?.displayName, a.displayJersey, POSITIONS[a.position?.abbreviation?.[0]] || POSITIONS[groupOf(a.position?.abbreviation)], !active && 'plus en activité'],
    },
    seasons: list, recent: await stamp([...before, ...last]), partial: list.length > (before.length ? 2 : 1),
  };
}
async function next(id, team) {
  const plans = await Promise.all([E.schedule(team), nations.get(id) ? E.schedule(nations.get(id)).catch(() => null) : null]), teams = await book().catch(() => []);
  const g = plans.flatMap((x) => x?.events || []).map((e) => own.gameFrom(e, teams)).filter((x) => x?.state === 'pre' && !x.note && x.date > Date.now() - 36e5).sort((a, b) => a.date - b.date)[0];
  if (!g) return null;
  const home = [team, nations.get(id)].includes(g.home.id), them = home ? g.away : g.home;
  return { date: g.date, home, opp: them.id, abbr: them.abbr, flag: them.flag, oppName: them.name, short: them.name, onair: false };
}

/* ---------- Les données, à la place d'ESPN pour une seule ligue ---------- */
const scorersOf = async (lg) => {
  const data = await pooled(`${ROOT}/${lg}/statistics`), list = (name) => (data.stats?.find((x) => x.name === name)?.leaders || []).slice(0, 12).map(({ value, displayValue, athlete: a }) => ({ id: String(a.id), name: a.displayName, color: a.team ? who(a.team).color : '2a313c', photo: `foot:${a.id}`, team: a.team ? (kindOfCup(lg) === 'n' ? french(a.team.displayName) : a.team.displayName) : cupName(lg), value, games: Number(/Matches: (\d+)/.exec(displayValue)?.[1]) || 1 }));
  return { g: list('goalsLeaders'), a: list('assistsLeaders') };
};
const leaders = () => once('buteurs', 36e5, async () => {
  const all = await Promise.allSettled(BIG.map(scorersOf)), good = all.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  if (!good.length) throw all[0].reason;
  return good;
});
const own = {
  book, everyone, readDay, sort, logo, match, next, rowOf, picker, mark, stateOf, leagueGames, findCups, ranked, champ, rail: RAIL, groups: GROUPS, order: (list) => [...list].sort((a, b) => weight(b) - weight(a)), cupName, landOf, setChamp: (lg) => store.set('foot-champ', lg),
  scorers: (lg) => live(`foot-buteurs-${lg}`, 36e5, () => disk.use(`foot-buteurs-${lg}`, 108e5, () => scorersOf(lg))),
  table: () => tableOf(champ()),
  gameFrom: (e, teams) => { const g = e.competitions?.[0]?.status && gameOf(e, e.league?.slug || ''); if (!g) return null; for (const w of ORDER) { const t = teams.find((x) => x.id === g[w].id); if (t) g[w].color = t.color; } return { ...g, ...E.quote(g.id) }; },
  // Les matchs joués et à venir d'une équipe. Les amicaux entre clubs ne comptent pas.
  async schedule(id) {
    await book().catch(() => {});
    const at = `${ROOT}/all/teams/${id}/schedule`, [past, soon] = await Promise.all([pooled(`${at}?season=${yearOf(homeLeague(id))}`), pooled(`${at}?fixture=true`).catch(() => null)]), all = new Map();
    // Championnat sur une année civile : au printemps, la saison d'avant compte encore.
    const before = CALENDAR.includes(homeLeague(id)) && new Date().getMonth() < 5 ? await pooled(`${at}?season=${yearOf(homeLeague(id)) - 1}`).catch(() => null) : null;
    for (const e of [...(before?.events || []), ...(past.events || []), ...(soon?.events || [])]) if (!SHOWS.test(e.league?.slug || '') && e.competitions?.[0]?.competitors?.length === 2) all.set(String(e.id), e);
    return { events: [...all.values()].sort((a, b) => new Date(a.date) - new Date(b.date)) };
  },
  // Les compositions tombent environ une heure avant : l'analyse est alors refaite plus souvent.
  pace: (g) => (g.date - Date.now() < 54e5 ? 24e4 : 12e5),
  main: (list) => list.filter((g) => g.win && !g.note.match(/Reporté|Annulé/) && weight(g.lg) >= 30).sort((a, b) => weight(b.lg) - weight(a.lg) || a.date - b.date).slice(0, 6),
  async tops(k) { return (await leaders()).flatMap((x) => x[k]).sort((a, b) => b.value - a.value || a.games - b.games).slice(0, 12); },
  async team(t) {
    const { events } = await E.schedule(t.id), squad = await squadOf(t.id, before({ events }, new Date()), false);
    return [...squad.values()].map((p) => ({ id: p.id, name: p.name, color: t.color, photo: `foot:${p.id}`, team: t.name, out: null, pos: POSITIONS[p.pos], kind: p.pos === 'G' ? 'G' : 'S', grp: p.pos, mean: p.tot.n ? p.tot : null })).sort((a, b) => (b.mean?.st || 0) - (a.mean?.st || 0) || (b.mean?.n || 0) - (a.mean?.n || 0));
  },
  async result(gid) {
    const data = await getJSON(`${ROOT}/all/summary?event=${gid}`), r = parse(data), odds = oddsOf(data.pickcenter?.find((x) => x.homeTeamOdds?.moneyLine)), g = E.findGame(gid);
    if (odds && g && !g.win) Object.assign(g, E.quote(gid, odds)); // appli ouverte après le coup d'envoi : la feuille a encore les cotes d'avant-match
    r.lam = odds ? goalsFrom(odds) : g?.win ? goalsFrom(g) : null;
    // Tacles et passes réussies ne sont pas sur la feuille : lus à part, seulement pour les joueurs sur qui tu as parié.
    const lg = data.header.league?.slug, asked = new Set(store.get('paris', []).flatMap((b) => b.legs || []).filter((l) => l.s === 'foot' && l.gid === gid && FINE.includes(l.k)).map((l) => l.id));
    await Promise.all([...asked].filter((id) => r.players[id] && lg).map(async (id) => {
      const team = data.header.competitions[0].competitors.find((x) => x.homeAway === r.players[id].side).team.id, d = await pooled(`${CORE}/leagues/${lg}/events/${gid}/competitions/${gid}/competitors/${team}/roster/${id}/statistics/0`);
      const v = Object.fromEntries((d.splits?.categories || []).flatMap((c) => c.stats.map((x) => [x.name, x.value])));
      Object.assign(r.players[id], { tk: Math.round(v.totalTackles || 0), pa: Math.round(v.accuratePasses || 0) });
    }));
    return r;
  },
};

/* ---------- Lignes de pari propres au foot ---------- */
const EXTRA_TIME = 'Prolongation : à toi de dire si c\'est passé en 90 minutes';
// Après une prolongation, la feuille compte 120 minutes, le pari seulement 90. Les buts ont leur minute ; pour le reste, un total pas atteint en 120 minutes est sûr, un total atteint ne l'est pas.
function late(l, r, line) {
  const goals = r.goals.filter((x) => x.half <= 2 && x.how !== 'contre son camp'), g = goals.filter((x) => x.who?.id === l.id).length, a = goals.filter((x) => x.from?.id === l.id).length, conceded = r.ft[other(line.side)];
  const known = { g, a, ga: g + a, gc: conceded, cs: Number(conceded === 0) }[l.k], v = known ?? STATS[l.k].get(line), passed = v != null && v >= (l.dir === 'over' ? l.n : l.n + 1);
  return v == null || (known == null && passed) ? { v, line, note: EXTRA_TIME, wait: true } : { v, line, ok: passed === (l.dir === 'over'), done: true, note: r.note };
}
const SPAN = { 1: 'en 1re mi-temps', 2: 'en 2e mi-temps' }, inSpan = (l) => (l.reg ? ` ${SPAN[l.reg]}` : '');
const piece = (l) => ([1, 2].includes(l.reg) ? { reg: l.reg } : {}), oneOf = (list, l) => (list.includes(l.who) ? { who: l.who, ...piece(l) } : null);
// Un pari jugé sur le score : bon ou pas pour l'instant, et joué d'avance quand plus rien ne peut le changer.
const onScore = (sure) => (l, r) => {
  const s = spanOf(r, l.reg), good = test(l)(s.home, s.away), fixed = s.done || sure(l, s);
  return { v: Number(good), ok: fixed ? good : undefined, done: s.done, live: r.state === 'in' && !s.done, note: r.note, p: fixed ? null : chanceNow(l, r), left: good ? 'Bon pour l\'instant' : 'Pas encore' };
};
const bets = {
  r: { ticked: true, clean: (l) => oneOf(Object.keys(WHO), l), follow: onScore(() => false), text: (l) => (l.who === 'draw' ? (l.reg ? big(SPAN[l.reg]) : 'À la fin du match') : l.who.length < 3 ? `Double chance${inSpan(l)}` : `Victoire${inSpan(l)}`),
    axes: (l) => { const k = l.reg ? GOALS.parts[l.reg].tie : 1; return [{ home: k, away: -k, '1x': 0.8 * k, x2: -0.8 * k }[l.who] || 0, 0]; } },
  g: { slot: (l) => `g|${l.who}|${l.reg || 0}`, clean: (l) => oneOf(['both', 'home', 'away'], l), text: (l) => `${GOALS.say(l.n, l.dir)}${inSpan(l)}`, axes: (l) => { const k = GOALS.parts[l.reg]?.tie || 1; return l.who === 'both' ? [0, k] : [(l.who === 'home' ? k : -k) * 0.7, 0.7 * k]; } },
  b: { ticked: true, slot: () => 'b', clean: () => ({ who: 'both' }), follow: onScore((l, s) => s.home > 0 && s.away > 0), text: (l) => (l.dir === 'over' ? 'Oui' : 'Non'), axes: () => [0, 0.7] },
  s: { ticked: true, slot: () => 's', clean: (l) => (l.n >= 0 && l.n < 100 ? { who: 'both' } : null), follow: onScore((l, s) => s.home > Math.floor(l.n / 10) || s.away > l.n % 10), text: (l) => `${Math.floor(l.n / 10)}-${l.n % 10}`, axes: () => [0, 0] },
  c: { slot: (l) => `c|${l.who}`, clean: (l) => oneOf(['both', 'home', 'away'], l), text: (l) => GOALS.say(l.n, l.dir).replace('buts', 'corners'), axes: () => [0, 0],
    follow(l, r) {
      const v = totalOf(l.who, r.teams.home.ck, r.teams.away.ck), over = Boolean(r.sixty), passed = v >= (l.dir === 'over' ? l.n : l.n + 1);
      if (r.extra && passed) return { v, note: EXTRA_TIME, wait: true }; // atteint, mais peut-être seulement en prolongation
      const ok = passed ? l.dir === 'over' : over ? l.dir !== 'over' : undefined;
      return { v, ok, done: over, live: r.state === 'in' && !over, note: r.note, p: ok === undefined ? chanceNow(l, r) : null, left: l.dir === 'over' ? `Encore ${l.n - v}` : `Marge de ${l.n - v}` };
    } },
};

const mean = (k) => (list) => average(list, STATS[k].get), sum = (k) => (list) => { const v = list.map(STATS[k].get).filter((x) => x != null); return v.length ? String(total(v)) : '–'; }, dash = (v) => v ?? '–';
const signed = (v) => (v > 0 ? `+${v}` : String(v).replace('-', '−')), rival = (g) => `${g.home ? 'vs' : '@'} ${g.oppName}`;
const seasonName = (y) => `${y}-${String(y + 1).slice(-2)}`;
const columns = (list) => [['Date', (g) => E.usDay(g.date), true], ['Adversaire', (g) => `${g.home ? 'vs' : '@'} ${g.abbr}`, true], ['Score', (g) => `${E.letter(g)} ${g.score}`, true], ['Compétition', (g) => g.cup, 'l'], ...list];
const role = { key: 'start', label: 'Rôle', options: [['all', 'Titulaire + remplaçant'], ['yes', 'Titulaire'], ['no', 'Entré en jeu']], test: (g, v) => (v === 'yes') === g.start };

return {
  own, stats: STATS, lines: LINES, market: MARKET, picks: ['sh', 'sot', 'fc', 'fs', 'sv'], averages: ['sh'], positions: POSITIONS, time: 'min',
  regular, forecast, chance, total: GOALS, margin, edges: () => [-2, -1, 2, 3], edge: 1, sixty: three, price,
  pull: { g: [0.27, 0.27], a: [0.22, 0.22], ga: [0.34, 0.34], sot: [0.1, 0.1], sh: [0.04, 0.04], cs: [0.5, -0.6], gc: [-0.55, 0.6] }, split: [0.7, 0.7], leadTie: { 1: 0.66, 2: 0.75 },
  lineup, issue, bonus: (g, m, results) => [scoresCard(g, m, results), cornersCard(g, m)], duelCard, fav, eyebrow: (g) => g.cup, nowMore, win, story, clock, reasons: { min: ['reste souvent jusqu\'au bout', 'souvent remplacé'], foe: ['match favorable à son équipe', 'match difficile pour son équipe'] },
  preview: (g) => (g.win ? `${dec(expected(g).total)} buts attendus` : null),
  partNote: 'Testé sur 5 392 matchs : 39 % de nuls à la pause annoncés, 39 % en vrai.',
  liveNote: 'Testé sur 293 matchs rejoués à cinq moments : 77 % annoncé, 78 % en vrai.',
  mixNote: 'Un buteur et la victoire de son équipe vont souvent ensemble : la chance en tient compte.',
  issueNote: '', thirdNote: '', sixtyNote: '',
  order: (a, b) => (b.mean?.n || 0) - (a.mean?.n || 0),
  summary: ({ kind, mean: v }) => (kind === 'G' ? `Gardien · ${v.n} match${v.n > 1 ? 's' : ''} · ${dec(v.sv / v.n)} arrêts` : `${v.n} match${v.n > 1 ? 's' : ''} · ${v.g} but${v.g > 1 ? 's' : ''} · ${v.a} passe${v.a > 1 ? 's' : ''}`),
  openWith: (p) => (p.kind === 'G' ? ['sv', 3] : p.grp === 'F' ? ['g', 1] : ['sh', 1]),
  solo: 'g', soloTitle: 'Buteurs les plus probables',
  rare: {
    g: 'Marquer reste rare, même pour les meilleurs. Chances valables si le joueur est titulaire.',
    ga: 'Un but ou une passe décisive. Testé sur 293 matchs : 17 % annoncé en moyenne, 17 % en vrai. Chances valables si le joueur est titulaire.',
    a: 'Une passe décisive dépend aussi du tireur : même les meilleurs passeurs n\'en font qu\'une tous les trois ou quatre matchs. Chances valables si le joueur est titulaire.',
    yc: 'Un carton jaune tombe pour un titulaire sur sept environ. Chances valables si le joueur est titulaire.',
  },
  tops: { g: 1, a: 1 }, topValue: (p) => String(p.value), topBet: (k) => ({ stat: k, n: 1, dir: 'over' }),
  method: 'Même à 80 %, un pari rate 1 fois sur 5. Les chances d\'un joueur valent s\'il est titulaire. Elles viennent de ses stats cette saison et la saison dernière, de ses minutes, des buts attendus pour son équipe et, quand elles existent, des cotes des bookmakers sur lui. Le site ne connaît pas les blessés avant la composition officielle.',
  serieNote: '', claim: 'Chances valables si le joueur est titulaire. Seuls les 6 matchs les plus suivis du jour sont analysés ici ; ouvre un autre match pour voir ses paris.',
  linesNote: 'Méfie-toi des paris de joueurs au foot : sur 293 matchs, miser 100 € sur chacun rendait seulement 55 à 76 € selon la stat. Les pastilles montrent ses derniers matchs comme titulaire, le plus récent à droite.',
  oddsNote: 'Au foot, les bookmakers prennent une grosse marge sur les joueurs : la cote proposée est souvent bien plus basse que la cote juste.',
  contest: { sh: 1, sot: 1, fc: 1 }, duels: [['sh', 'Tirs'], ['sot', 'Cadrés'], ['sv', 'Arrêts']],
  periods: { count: 2, title: 'Score par mi-temps', names: ['1re', '2e'], extra: () => 'Prol.' },
  versus: [['poss', 'Possession', '%'], ['sh', 'Tirs', ''], ['sot', 'Tirs cadrés', ''], ['ck', 'Corners', ''], ['pass', 'Passes réussies', ''], ['sv', 'Arrêts', ''], ['of', 'Hors-jeu', '', true], ['fc', 'Fautes', '', true], ['yc', 'Cartons jaunes', '', true]],
  box: [
    { title: 'Joueur', keep: (p) => p.kind !== 'G', sort: (a, b) => b.start - a.start || b.g - a.g || b.a - a.a || b.sh - a.sh || b.min - a.min, cols: [['B', 'g'], ['P', 'a'], ['Tirs', 'sh'], ['Cad', 'sot']], sub: (p) => [`${p.min} min`, !p.start && 'entré en jeu', p.rc ? 'exclu' : p.yc ? 'averti' : ''].filter(Boolean).join(', '), say: (p) => `${p.g} buts, ${p.a} passes, ${p.sh} tirs dont ${p.sot} cadrés, ${p.min} minutes`, bet: (p) => (p.g ? ['g', 1] : ['sh', Math.max(1, p.sh)]) },
    { title: 'Gardien', keep: (p) => p.kind === 'G', sort: (a, b) => b.min - a.min, cols: [['Arr', 'sv'], ['Enc', 'gc']], sub: (p) => `${p.min} min`, say: (p) => `${p.sv} arrêts, ${p.gc} buts encaissés`, bet: (p) => ['sv', Math.max(1, p.sv)] },
  ],
  // Le classement, coupé là où une place change quelque chose : coupes d'Europe, barrages, relégation.
  places(rows, name) {
    const out = [];
    for (const r of rows) { const title = r.zone || (out.length && rows.some((x) => x.zone) ? 'Milieu de tableau' : name || 'Équipe'); if (out.at(-1)?.[0] === title) out.at(-1)[1].push(r); else out.push([title, [r]]); }
    if (name) out.forEach((x, i) => { x[0] = i ? `${name}, ${x[0].toLowerCase()}` : name; });
    return out;
  },
  cols: [['Pts', (r) => String(r.pts)], ['J', (r) => String(r.n)], ['Diff', (r) => signed(r.gf - r.ga)]],
  record: (r) => `${r.pts} pts en ${r.n} matchs`, unit: 'Buts', tableNote: 'Pts : points. J : matchs joués. Diff : buts marqués moins buts encaissés.',

  sport: {
    main: ['g', 'a', 'ga', 'sh', 'sot', 'fc', 'fs', 'tk', 'pa', 'yc', 'of', 'min'],
    firstBet: { stat: 'g', n: 1, dir: 'over' }, aliases: ALIASES,
    special: [[/(?:^|\s)(?:clean ?sheets?|sans encaisser|cage inviolee)(?=\s|$)/, 'cs'], [/(?:^|\s)(?:buteur|marque)(?=\s|$)(?! ou)/, 'g', 1], [/(?:^|\s)(?:passeur)(?=\s|$)/, 'a', 1], [/(?:^|\s)(?:triples?|hat ?trick|coup du chapeau)(?=\s|$)/, 'g', 3], [/(?:^|\s)(?:double)(?=\s|$)/, 'g', 2]],
    nicknames: NICKNAMES, title: 'Football', placeholder: 'Joueur, équipe ou pari', examples: ['Mbappé 2 tirs cadrés', 'Dembélé buteur', 'Hakimi fautes'],
    footer: ['Données ESPN, match par match depuis 2015-16. Amicaux de clubs exclus. ESPN ne publie pas les blessures au foot. Photos : Wikimedia Commons, quand il y en a une. Heure de Paris.'],
    starsTitle: 'Meilleurs buteurs', goal: ['but', 'buts'], bench: 4500, ninety: true, chanceNow, spanOf, spanSay: SPAN, bets, joint, late, mates: undefined, blind: () => false, tiredAt: 3456e5,
    open, games: async (id, y, bare) => { if (!keepers.has(id)) keepers.set(id, S.player?.id === id && S.player.kind === 'G'); const list = await seasonOf(id, y, keepers.get(id)); return bare ? list : stamp(list); }, foe, seasonName,
    async search(name, signal) {
      const words = plain(name).split(/[\s-]+/).filter(Boolean);
      const data = await getJSON(`https://site.web.api.espn.com/apis/search/v2?query=${encodeURIComponent(name)}&limit=50&type=player`, signal);
      return (data.results || []).flatMap((x) => x.contents || []).map((c) => ({ id: /s:600~a:(\d+)/.exec(c.uid || '')?.[1], name: c.displayName, team: french(c.subtitle || '') })).filter((p) => p.id).map((p) => ({ ...p, photo: `foot:${p.id}` }))
        .map((p) => ({ p, off: words.filter((w) => !plain(p.name).split(/[\s-]+/).includes(w)).length })).sort((a, b) => a.off - b.off).map((x) => x.p).slice(0, 10); // « Raya » : David Raya avant Rayan
    },
    noData: (name) => `Pas de matchs détaillés pour ${name}. ESPN fournit le match par match à partir de la saison 2015-16.`,
    badge: (g, dark) => E.teamBadge({ id: g.foe || g.opp, abbr: g.abbr || '', flag: g.flag }, dark),
    axisLabel: (g) => g.abbr,
    tip: (g) => [`${g.home ? 'contre' : 'chez'} ${g.oppName}`, `${E.usDay(g.date)}, ${g.win ? 'victoire' : g.tie ? 'match nul' : 'défaite'} ${g.score}`, [g.min && `${g.min} min`, !g.start && 'entré en jeu', g.cup].filter(Boolean).join(', ')],
    row: (g) => [rival(g), `${E.letter(g)} ${g.score} · ${E.usDay(g.date, { day: 'numeric', month: 'short' })} · ${g.start ? SMALL[g.lg] || g.cup : 'entré en jeu'}`],
    filters: [
      { key: 'comp', label: 'Compétition', options: [['all', 'Toutes compétitions'], ['l', 'Championnat'], ['e', 'Coupes d\'Europe'], ['c', 'Autres coupes'], ['n', 'Équipe nationale']], test: (g, v) => g.type === v }, role,
      { key: 'venue', label: 'Lieu', options: [['all', 'Domicile + extérieur'], ['home', 'Domicile'], ['away', 'Extérieur']], test: (g, v) => (v === 'home') === g.home },
      { key: 'def', label: 'Défense adverse', note: 'En championnat seulement. Défenses classées selon les buts encaissés par match, dans la saison du match.', options: [['all', 'Toutes les défenses'], ['top', '5 meilleures défenses'], ['mid', 'Défenses moyennes'], ['low', '5 moins bonnes défenses']], test: (g, v) => g.def === v },
      { key: 'res', label: 'Résultat', options: [['all', 'Tous les résultats'], ['w', 'Victoire'], ['d', 'Match nul'], ['l', 'Défaite']], test: (g, v) => (g.win ? 'w' : g.tie ? 'd' : 'l') === v },
      { key: 'rest', label: 'Repos', options: [['all', 'Tous'], ['no', 'Moins de 4 jours'], ['yes', '4 jours ou plus']], test: (g, v) => (v === 'no') === g.tired },
    ],
    headline: [['Buts', mean('g')], ['Passes', mean('a')], ['Tirs', mean('sh')], ['Cadrés', mean('sot')]],
    columns: columns([['Min', (g) => dash(g.min)], ['B', (g) => g.g], ['P', (g) => g.a], ['Tirs', (g) => g.sh], ['Cad', (g) => g.sot], ['xG', (g) => (g.xg == null ? '–' : g.xg.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))], ['Tac', (g) => dash(g.tk)], ['Passes', (g) => dash(g.pa)], ['Fautes', (g) => g.fc], ['Subies', (g) => g.fs], ['HJ', (g) => g.of], ['Jaune', (g) => g.yc]]),
    career: [['B', sum('g')], ['P', sum('a')], ['Tirs', mean('sh')], ['Cad', mean('sot')], ['Min', mean('min')]],
    kinds: {
      S: { stats: FIELD },
      G: {
        stats: KEEPER, main: Object.keys(KEEPER), firstBet: { stat: 'sv', n: 3, dir: 'over' }, headline: [['Arrêts', mean('sv')], ['Encaissés', mean('gc')], ['Sans encaisser', sum('cs')]],
        columns: columns([['Min', (g) => dash(g.min)], ['Arr', (g) => g.sv], ['Enc', (g) => g.gc], ['Jaune', (g) => g.yc]]), career: [['Arr', mean('sv')], ['Enc', mean('gc')], ['Sans enc.', sum('cs')]], foe: (id) => foe(id, 'att'),
        swap: { key: 'def', label: 'Attaque adverse', note: 'En championnat seulement. Attaques classées selon les buts marqués par match, dans la saison du match.', options: [['all', 'Toutes les attaques'], ['top', '5 meilleures attaques'], ['mid', 'Attaques moyennes'], ['low', '5 moins bonnes attaques']], test: (g, v) => g.att === v },
      },
    },
  },
};
});
// Un gardien garde tout du foot, sauf ce qui lui est propre.
for (const [k, own] of Object.entries(SPORTS.foot.kinds)) {
  const { swap, ...rest } = own;
  SPORTS.foot.kinds[k] = Object.assign(Object.create(SPORTS.foot), rest, swap && { filters: SPORTS.foot.filters.map((f) => (f.key === swap.key ? swap : f)) });
}
