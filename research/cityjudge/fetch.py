"""Download Seoul Living Population files (hourly headcounts on 250 m cells) from the Seoul open data portal.

    python fetch.py --out DIR 2511 2603          # whole months, about 0.5 GB each
    python fetch.py --out DIR 261217 261220      # single days, about 15 MB each

Dataset OA-22784, "Seoul living population, 250 m cells, Korean nationals". Files appear four days after the day
they describe. The portal cuts long downloads now and then and cannot resume, so a cut file is fetched again.
Terms: derived statistics may be published with the source line in README.md; the raw files stay out of this repository.
"""
from __future__ import annotations

import argparse
import subprocess
import time
import zipfile
from pathlib import Path

URL = "https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false"
PAGE = "https://data.seoul.go.kr/dataList/OA-22784/F/1/datasetView.do"


def good(path: Path) -> bool:
    try:
        with zipfile.ZipFile(path) as z:
            return bool(z.namelist())
    except (OSError, zipfile.BadZipFile):
        return False


def fetch(seq: str, out: Path, tries: int = 12, wait: float = 5.0) -> Path:
    if not (seq.isdigit() and len(seq) in (4, 6)):
        raise ValueError(f"expected yymm or yymmdd, got {seq!r}")
    out.mkdir(parents=True, exist_ok=True)
    done, part = out / f"{seq}.zip", out / f"{seq}.part"
    if good(done):
        return done
    for k in range(tries):
        subprocess.run(["curl", "-sS", "-m", "3000", "-o", str(part), "-X", "POST", URL, "-e", PAGE,
                        "--data", f"infId=OA-22784&seqNo=&seq={seq}&infSeq=1"], check=False)
        if good(part):
            part.replace(done)
            return done
        print(f"{seq}: cut at {part.stat().st_size if part.exists() else 0} bytes, try {k + 1}")
        time.sleep(wait)
    raise RuntimeError(f"{seq}: no complete file after {tries} tries")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("seq", nargs="+")
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    for s in a.seq:
        print(fetch(s, a.out))
