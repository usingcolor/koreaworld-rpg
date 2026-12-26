#!/usr/bin/env python3
"""Fit the north approach to the four-arm roundabout in Sejong and its eastern connections.

Use local files only. From the project root, with Python 3.11+, NumPy, SciPy and Pillow,
run python3 scripts/bake-sejong-grade.py --dem PATH [--check].
PATH is the unmodified AWS Terrain Tiles Terrarium image at 14/13986/6405.
The processed NGII survey is read from a local commit or --survey-tile 7_29.jsonl.gz.
See docs/ASSETS.md for attribution. Only the fitted 10 m terrain cells belong in the atlas.
"""
import argparse
import gzip
import hashlib
from io import BytesIO
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import zlib

for variable in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = "1"

import numpy as np
from PIL import Image
from scipy import sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

SURVEY = "657649b55caa501460f009686f20dc0753d8617b"
CENTER = np.array([30388.61, 119066.30])
X, Z = np.meshgrid(np.arange(30170, 30741, 10), np.arange(118430, 119211, 10))
GRID = np.column_stack((X.ravel(), Z.ravel()))
ATLAS = Path("public/data/korea-atlas.json")


def checked(data, expected, name):
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"Unexpected {name}. Check source and local coverage before rebaking.")
    return data


def survey(tile):
    # NGII HD road map, processed survey collected on 2026-12-13. Coordinates are delta cm.
    data = tile.read_bytes() if tile else subprocess.check_output(
        ["git", "--no-lazy-fetch", "show", SURVEY + ":survey-3d/tiles/7_29.jsonl.gz"])
    checked(data, "ba3195f709d9c4f84da0d97680e714c84403a9922e771afa5a6b1d1105dfb6e2", "survey tile")
    points = {"A2": [], "B2": []}
    x, z = CENTER
    for line in gzip.decompress(data).splitlines():
        layer, _, box, flags, _, paths = json.loads(line)
        if flags or layer not in points:
            continue
        x0, z0, x1, z1 = np.array(box) / 100
        if max(x0-x, z0-z, x-x1, z-z1) > 780:
            continue
        for path in paths:
            if len(path) > 3:
                points[layer].append(np.cumsum(np.reshape(path, (-1, 3)), axis=0) / 100)
    return np.vstack(points["A2"]), np.vstack(points["B2"])


def terrain(path):
    # Same decimeter texels and pixel centers as sampleH16 in korea-stream.js.
    data = checked(path.read_bytes(), "733d7435fc2a74d6e48e2eaf9f42a0054bf9351af66e93fd66f413c697ddf84a", "DEM")
    rgb = np.array(Image.open(BytesIO(data)).convert("RGB"), dtype=float)
    pixels = np.floor(((rgb[:, :, 0]-128)*256 + rgb[:, :, 1] + rgb[:, :, 2]/256)*10 + .5) / 10
    heights = []
    for x, z in GRID:
        lat, lon = math.radians(37.5665 - z/110950), 126.978 + x/88237.38064104556
        tx, tz = (lon+180)/360*16384, (1-math.asinh(math.tan(lat))/math.pi)*8192
        if (math.floor(tx), math.floor(tz)) != (13986, 6405):
            raise ValueError("Terrain window must stay inside the reference DEM tile")
        u, v = [min(255, max(0, (t % 1)*256 - .5)) for t in (tx, tz)]
        h = sum(pixels[min(255, int(v)+j), min(255, int(u)+i)] * abs(1-i-u%1) * abs(1-j-v%1)
                for i in (0, 1) for j in (0, 1))
        heights.append(round(h, 1))
    return np.array(heights)


def centerlines():
    # Only the ground-level segments used for the fit. Slot IDs refer to the regional pack.
    packed = Path("public/korea/r_1_7.bin").read_bytes()
    buf = zlib.decompress(packed, -15)
    result = {}
    for tx, tz, ids in [(60, 237, [0, 4, 5]), (61, 237, [0, 1, 2, 6, 7, 8]),
                        (60, 238, [1, 3]), (61, 238, [0, 1, 2])]:
        slot = (tz-224)*32 + tx-32
        start, end = struct.unpack_from("<II", buf, 4 + 4*slot)
        cursor = start + 2
        for index in range(struct.unpack_from("<H", buf, start)[0]):
            _, flags, _, size = struct.unpack_from("<BBHH", buf, cursor)
            cursor += 6
            if index in ids:
                if flags:
                    raise ValueError("Road flags changed. Check bridge and tunnel clearance.")
                pts = np.frombuffer(buf, "<i2", 2*size, cursor).reshape(-1, 2) / 10
                pts += [tx*500+250, tz*500+250]
                samples = [np.linspace(a, b, math.ceil(math.dist(a, b)/2)+1) for a, b in zip(pts, pts[1:])]
                result[tx, tz, index] = np.vstack(samples)
            cursor += size*4
        if cursor != end:
            raise ValueError("Unexpected regional road format")
    return result


def clip(t):
    return np.clip(t, 0, 1)


def smoothness(distance):
    # Penalize abrupt slopes and changes in slope, more strongly on road corridors.
    size = len(GRID)
    basis = sparse.eye(size, format="csr")
    idx = np.arange(size).reshape(X.shape)
    costs = []
    triples = [(idx[:, 2:], idx[:, 1:-1], idx[:, :-2]), (idx[2:], idx[1:-1], idx[:-2]),
               (idx[2:, 2:], idx[1:-1, 1:-1], idx[:-2, :-2]), (idx[2:, :-2], idx[1:-1, 1:-1], idx[:-2, 2:])]
    for step, triple in enumerate(triples):
        i, j, k = (m.ravel() for m in triple)
        bend, slope = basis[i] - 2*basis[j] + basis[k], basis[i] - basis[j]
        road = clip((26-distance[j])/14)
        weight = .25 if step >= 2 else 1
        costs.append(bend.T @ sparse.diags((4+25*road)*weight) @ bend)
        costs.append(slope.T @ sparse.diags((.24+2.1*road)*weight) @ slope)
    return sum(costs)


def fit(raw, a2, roads):
    def distance(*ids):
        return cKDTree(np.vstack([roads[i] for i in ids])).query(GRID)[0]

    north = distance((60,237,4), (60,238,1))
    west = distance((60,237,5))
    main = distance((60,237,0), (61,237,1))
    east = distance((60,238,3), (61,238,1))
    outer = distance((61,237,2), (61,238,2), (61,237,8))
    diagonal = distance((61,237,0), (61,238,0))
    top = distance((61,237,7))
    spine = np.minimum.reduce([north, west, main, east])
    road = np.minimum.reduce([spine, diagonal, outer, top, distance((61,237,6))])

    # West bridge landing, eastern hillside, southern limit of this DEM tile stay fixed.
    x, z = (GRID-CENTER).T
    area = (x > -156) & (x < 330) & (z > -600) & (z < 142)
    area &= ((x < 175) | (z > -553)) & ((x < 209) | (z > -445))
    area &= ((x < 269) | (z < 115)) & ((x > 144) | (z < 98))
    area &= ((x < 301) | (z < 72)) & ((x < 315) | (z < -295))
    area &= (np.hypot(x+167, z+486) >= 19) & ~((x > 306) & (abs(z+124) < 25))

    # A2 relative heights. The 5.8 m local offset preserves the existing 28 m center.
    # B2 is withheld. All inferred offsets, tie grades, weights and cut limits are estimates.
    d, idx = cKDTree(a2[:, :2]).query(GRID, k=15)
    obs = np.median(a2[idx, 2], axis=1) - 5.8
    radius = np.hypot(x, z)
    anchor = clip((118-x)/90) * clip((38-spine)/21) * clip((36-d[:, 0])/18) * clip((x+135)/45) * clip((52-z)/29)
    anchor = np.maximum(anchor, clip((36-radius)/15)) * clip((z+588)/38)
    anchor *= 1-clip((x-22)/21)*clip((36-abs(z+134))/15)
    obs += (28 + .015*x + .004*z - obs)*clip((40-radius)/23)
    stay = .006 + .008*clip((x-80)/100)
    pull = anchor*11
    target = stay*raw + pull*obs

    def tie(support, height, weight):
        pull[:] += support*weight
        target[:] += support*weight*height

    # Estimated transitions back to the fixed game terrain, in meters relative to CENTER.
    # West and north meet the existing bridge approach and the uphill parallel street.
    tie(clip((-x-72)/29)*clip((155+x)/20)*clip((35-main)/16), 25.1-.029*(x+91), 8)
    tie(clip((x-86)/25)*clip((204-x)/28)*clip((27-top)/17), 25.9+.002*(x-96), 6)
    # Two east links and the north-south road between the neighboring junctions.
    tie(clip((x-20)/17)*clip((264-x)/20)*clip((23-abs(z+135-.044*(x-18)))/13), 27.61+.078*(x-24), 42)
    tie(clip((x-52)/24)*clip((242-x)/30)*clip((24-east)/12), 29.0+.053*(x-65), 13)
    tie(clip((z+395)/35)*clip((-z-131)/24)*clip((28-outer)/16), 45.5+.0735*(z+144), 22)
    tie(clip((z+119)/40)*clip((63-z)/26)*clip((28-outer)/16), 45.8-.037*(z+125), 10)
    tie(clip((31-np.hypot(x-270.88,z+125.05))/12), 45.85+.030*(x-271)-.004*(z+125), 57)
    tie(clip((28-np.hypot(x-246.16,z-71.26))/12), 38.55+.016*(x-246)-.022*(z-71), 32)
    tie(clip((x-267)/20)*clip((329-x)/12)*clip((23-diagonal)/15)*clip((-z-324)/21),
        30.0-.075*(z+354)+.018*(x-286), 15)

    system = sparse.diags(stay+pull) + smoothness(road)
    h = raw.copy()
    h[area] = spsolve(system[area][:, area], target[area] - system[area][:, ~area] @ raw[~area])
    # Avoid a new lip at the foot of the unmodified hill beyond the eastern ring.
    ramp = (x > 297) & (abs(z+124) < 21)
    h[ramp] = np.maximum(h[ramp], raw[ramp])
    return np.round(h, 1), area


def verify_north(h, roads, points, layer):
    line = np.vstack([roads[60, 237, 4], roads[60, 238, 1]])
    north = CENTER[1] - points[:, 1]
    near = cKDTree(line).query(points[:, :2])[0] < 8
    sample = points[near & (north > 10) & (north < 519)]
    u, v = ((sample[:, :2] - GRID[0]) / 10).T
    i = u.astype(int) + v.astype(int)*X.shape[1]
    j = i + X.shape[1]
    u, v = u % 1, v % 1
    ground = (h[i]*(1-u)+h[i+1]*u)*(1-v) + (h[j]*(1-u)+h[j+1]*u)*v
    errors = abs(ground - (sample[:, 2] - 5.8))
    if len(sample) < 500 or errors.mean() > .15 or errors.max() > .6:
        raise ValueError(f"Recheck {layer} alignment on the north approach")
    print(f"{layer} north: {len(errors)} points, mean absolute residual {errors.mean():.3f} m")


def pads(h, area):
    # Both 105 by 105 tiles reference one physical DEM cell. Their five shared halo rows match.
    for tz in (118, 119):
        def index(x, z):
            return int(((z-1000*tz+20)//10)*105 + (x-30000+20)//10)
        q = index(30400, 118990)
        # Write matching interior samples too. Earlier terrain processing can change their DEM values.
        cells = [[index(x, z)-q, round(float(y)*10)-280] for (x, z), y in zip(GRID[area], h[area])
                 if 1000*tz-20 <= z <= 1000*tz+1020]
        yield [30, tz, q, cells, 1, [], [], 28]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dem", type=Path, required=True)
    parser.add_argument("--survey-tile", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = terrain(args.dem)
    a2, b2 = survey(args.survey_tile)
    roads = centerlines()
    h, area = fit(raw, a2, roads)
    verify_north(h, roads, a2, "A2")
    verify_north(h, roads, b2, "B2")
    rows = list(pads(h, area))
    text = ATLAS.read_text(encoding="utf-8")
    old = json.loads(text)["cfg"]["pads"]
    keys = {tuple(p[:3]) for p in rows}
    own = [p for p in old if tuple(p[:3]) in keys]
    if args.check:
        if len(own) != len(rows) or any(p not in own for p in rows):
            raise ValueError("Stale Sejong grades. Rebuild without --check.")
    elif own != rows:
        new = [p for p in old if tuple(p[:3]) not in keys] + rows
        def dump(obj):
            return json.dumps(obj, separators=(",", ":"))
        if text.count(dump(old)) != 1:
            raise ValueError("Unexpected atlas encoding")
        ATLAS.write_text(text.replace(dump(old), dump(new)), encoding="utf-8")
    print(f"Sejong: {area.sum()} terrain cells ({np.sum(h != raw)} adjusted) in {len(rows)} pads")


if __name__ == "__main__":
    main()
