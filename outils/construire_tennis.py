"""Convertit l'archive OpenTennisData (Parquet) en petits fichiers JSON pour l'appli.

    python outils/construire_tennis.py <dossier avec matches/players.parquet> data/tennis

Source : Jeff Sackmann / Tennis Abstract, CC BY-NC-SA 4.0, via OpenTennisData.
Ne jamais y mettre les fichiers TennisMyLife : leur redistribution est interdite.
Chaque joueur est rangé dans le fichier <circuit>/<id % 128>.json.
"""
import collections
import json
import shutil
import sys
from pathlib import Path

import duckdb

SHARDS = 128
STATS = ["ace", "df", "svpt", "1stIn", "1stWon", "2ndWon", "SvGms", "bpSaved", "bpFaced"]
src, out = Path(sys.argv[1]).as_posix(), Path(sys.argv[2])


def comp(tour, level, name):
    if "Finals" in name:
        return "F"
    if name in ("Olympics", "Team event") or level == "O":
        return "E"
    if level in ("G", "D"):
        return level
    return "M" if level in ("M", "PM", "T1") else "T"


cols = ["tour", "tourney_id", "tourney_name", "year", "strftime(tourney_date, '%Y%m%d') as day", "surface", "level",
        "level_name", "round", "best_of", "minutes", "score", "outcome",
        "winner_id", "winner_name", "winner_rank", "loser_id", "loser_name", "loser_rank"]
cols += [f'"{side}_{s}"' for side in "wl" for s in STATS]
cur = duckdb.connect().execute(f"select {', '.join(cols)} from '{src}/matches.parquet' "
                 "where tour_level and outcome not in ('walkover', 'abandoned') order by tourney_date, round_order, match_num")
names = [c[0].strip('"') for c in cur.description]


def shard():
    return {"t": [], "o": [], "p": collections.defaultdict(list), "_t": {}, "_o": {}}


def ref(box, kind, key, value):
    seen = box["_" + kind]
    if key not in seen:
        seen[key] = len(box[kind])
        box[kind].append(value)
    return seen[key]


boxes = collections.defaultdict(shard)
count, last = collections.Counter(), {}
while rows := cur.fetchmany(20000):
    for row in rows:
        m = dict(zip(names, row))
        w = [m["w_" + s] for s in STATS]
        l = [m["l_" + s] for s in STATS]
        for me, other, win, mine, theirs in (("winner", "loser", 1, w, l), ("loser", "winner", 0, l, w)):
            pid, oid = (m[f"{x}_id"].split(":")[1] for x in (me, other))
            box = boxes[m["tour"], int(pid) % SHARDS]
            t = ref(box, "t", m["tourney_id"], [m["tourney_name"], m["year"], int(m["day"]), (m["surface"] or "?")[0], comp(m["tour"], m["level"], m["level_name"])])
            o = ref(box, "o", oid, [int(oid), m[f"{other}_name"]])
            line = [t, m["round"], o, m[f"{other}_rank"], win, m["best_of"], m["minutes"], m["score"], *mine, *theirs]
            while line[-1] is None:
                line.pop()
            box["p"][pid].append(line)
            count[m["tour"], pid] += 1
            last[m["tour"], pid] = max(m["year"], last.get((m["tour"], pid), 0))

if out.exists():
    shutil.rmtree(out)
dump = lambda path, data: path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
for (tour, n), box in boxes.items():
    (out / tour).mkdir(parents=True, exist_ok=True)
    dump(out / tour / f"{n}.json", {k: box[k] for k in "top"})
for tour in ("atp", "wta"):
    people = duckdb.sql(f"select source_id, name, country, best_rank, hand, height_cm, year(dob) from '{src}/players.parquet' where tour = '{tour}'").fetchall()
    rows = [[i, n, c, count[tour, str(i)], last[tour, str(i)], r, d, h, y] for i, n, c, r, d, h, y in people if count[tour, str(i)]]
    dump(out / f"index-{tour}.json", sorted(rows, key=lambda x: -x[3]))
(out / "LICENCE.txt").write_text(
    "Données : Jeff Sackmann / Tennis Abstract (tennis_atp, tennis_wta), via OpenTennisData 2026.12.22.\n"
    "Modifications : conversion en JSON, un point de vue par joueur, forfaits retirés.\n"
    "Licence : CC BY-NC-SA 4.0, usage non commercial. https://creativecommons.org/licenses/by-nc-sa/4.0/\n", encoding="utf8")
