"""Forecasts written down before anyone can know the answer.

    python live.py lock  --data DIR data/live/2026-12-25.targets.json     # writes ....lock.json and prints its sha256
    python live.py check --data DIR data/live/2026-12-25.lock.json        # after the headcounts are out

The targets file names the places, the days and one worded forecast each. ``lock`` adds what the past alone says
(the latest past event and the mean of all past events). The lock file must be in the git history, or its hash posted,
before the day it speaks about is published.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from grid import within
from judge import HOLIDAYS, HOURS, City, day_add, read, weekday


def measure(city, t, day, skip):
    """Peak above an ordinary day inside the target's hours: (people, hour)."""
    if t.get("reference") != "sundays":
        r = read(city, {"day": day, "at": t["at"]}, skip, core=t["core"], span=t["span"])
        return r["size"], r["hour"]
    inside = within(city.xy, *t["at"], t["core"])                # a holiday morning is compared with Sundays
    ref = [d for n in range(-35, 36) if (d := day_add(day, n)) in city.at and weekday(d) == 6
           and d not in HOLIDAYS and d not in skip]
    if len(ref) < 2:
        raise ValueError(f"{day}: only {len(ref)} Sundays to compare with")
    base = np.nanmedian([city.night(d)[:, inside].sum(1) for d in ref], 0)
    ex = city.night(day)[:, inside].sum(1) - base
    a, b = t["span"]
    s = a + int(np.nanargmax(ex[a:b + 1]))
    return float(ex[s]), HOURS[s]


def digest(d):
    return hashlib.sha256(json.dumps(d, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def lock(city, sheet):
    busy = {d for t in sheet["targets"] for d in (*t["past"], t["day"])}
    out = {k: v for k, v in sheet.items() if k != "targets"}
    out["targets"] = []
    for t in sheet["targets"]:
        past = {d: measure(city, t, d, busy) for d in t["past"]}
        last = past[max(past)]
        out["targets"].append({**t, "past_measured": {d: [round(s), h] for d, (s, h) in past.items()}, "forecasts": {
            "no change": {"size": 0}, "nearest past event": {"size": round(last[0]), "hour": last[1]},
            "average of past events": {"size": round(float(np.mean([s for s, _ in past.values()]))), "hour": last[1]},
            "words": t["words"]}})
    return {"body": out, "sha256": digest(out)}


def check(city, locked):
    if digest(locked["body"]) != locked["sha256"]:
        raise SystemExit("the lock file was changed after it was written")
    busy = {d for t in locked["body"]["targets"] for d in (*t["past"], t["day"])}
    rows = []
    for t in locked["body"]["targets"]:
        try:
            size, hour = measure(city, t, t["day"], busy)
        except (ValueError, KeyError) as e:
            rows.append({"id": t["id"], "open": str(e)})
            continue
        rows.append({"id": t["id"], "measured": round(size), "hour": hour, "factor": {
            k: None if f["size"] <= 0 or size <= 0 else round(float(np.exp(abs(np.log(f["size"] / size)))), 2)
            for k, f in t["forecasts"].items()}, "in_range": t["words"]["low"] <= size <= t["words"]["high"]})
    return rows


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=["lock", "check"])
    ap.add_argument("file", type=Path)
    ap.add_argument("--data", type=Path, required=True)
    a = ap.parse_args()
    d = json.loads(a.file.read_text(encoding="utf-8"))
    c = City(a.data)
    if a.what == "lock":
        out = a.file.with_name(a.file.name.replace(".targets.json", ".lock.json"))
        if out.exists():
            raise SystemExit(f"{out} exists already; a lock is written once")
        r = lock(c, d)
        out.write_text(json.dumps(r, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        for t in r["body"]["targets"]:
            print(t["id"], t["past_measured"], {k: v["size"] for k, v in t["forecasts"].items()})
        print("sha256", r["sha256"])
    else:
        for r in check(c, d):
            print(json.dumps(r, ensure_ascii=False))
