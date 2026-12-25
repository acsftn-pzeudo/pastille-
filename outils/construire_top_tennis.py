"""Écrit data/tennis/top.json : les 12 mieux classés de chaque circuit à la fin de l'archive,
avec leur bilan de la dernière saison et leur photo ESPN. À relancer après construire_tennis.py."""
import json
import pathlib
import re
import unicodedata
import urllib.parse
import urllib.request

BASE = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'tennis'
SEARCH = 'https://site.web.api.espn.com/apis/search/v2?limit=10&type=player&query='


def key(name):
    text = unicodedata.normalize('NFD', name.lower())
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return ' '.join(sorted(re.sub(r'[^a-z ]+', ' ', text).split()))


def photo(name):
    with urllib.request.urlopen(SEARCH + urllib.parse.quote(name), timeout=20) as res:
        data = json.load(res)
    for group in data.get('results', []):
        for hit in group.get('contents', []):
            uid = hit.get('uid') or ''
            if uid.startswith('s:850~') and key(hit['displayName']) == key(name):
                url = f"https://a.espncdn.com/i/headshots/tennis/players/full/{uid.split('~a:')[1]}.png"
                try:
                    urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=20).close()
                    return url
                except OSError:
                    return None
    return None


out = {}
for tour in ('atp', 'wta'):
    ranks, seasons = {}, {}
    for path in (BASE / tour).glob('*.json'):
        box = json.loads(path.read_text(encoding='utf8'))
        for pid, matches in box['p'].items():
            for match in matches:
                # les valeurs vides de fin de ligne ne sont pas écrites
                t, _round, o, opp_rank, win, _best, _minutes, _score, aces = (match + [None] * 9)[:9]
                _name, season, day, *_ = box['t'][t]
                opp = str(box['o'][o][0])
                if opp_rank and day > ranks.get(opp, (0, 0))[0]:
                    ranks[opp] = (day, opp_rank)
                seasons.setdefault((pid, season), []).append((win, aces))
    last = max(day for day, _ in ranks.values())
    year = last // 10000
    fresh = sorted((rank, pid) for pid, (day, rank) in ranks.items() if day > last - 200)
    names = {str(row[0]): row for row in json.loads((BASE / f'index-{tour}.json').read_text(encoding='utf8'))}
    rows = []
    for rank, pid in fresh:
        games = seasons.get((pid, year), [])
        if len(games) < 8 or any(r[1] == rank for r in rows):
            continue
        wins = sum(1 for w, _ in games if w)
        aces = [a for _, a in games if a is not None]
        rows.append([pid, rank, names[pid][1], names[pid][2], wins, len(games) - wins,
                     round(sum(aces) / len(aces), 1) if aces else None, photo(names[pid][1])])
        if len(rows) == 12:
            break
    out[tour] = {'year': year, 'rows': rows}
    for r in rows:
        print(tour, r)
(BASE / 'top.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
