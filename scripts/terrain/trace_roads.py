"""
Traces mountain highways over a station patch's own elevation data, the way an engineer lays a road out:
the cheapest path between two places where every step costs its length, more as the grade steepens
past a few percent, much more across steep side slopes, and a great deal over water. The patch grid is
resampled 2x first (about 58 m steps) and the result is smoothed and thinned.

  python trace_roads.py <terrain_dir> <out.json>

Writes { id: [[lat, lng], ...] } for the Karakoram Highway at Hunza and through the Khunjerab Pass.
"""
import heapq
import json
import math
import sys

import numpy as np
from PIL import Image

TERRAIN = sys.argv[1]
OUT = sys.argv[2]
manifest = json.load(open(f"{TERRAIN}/indus-terrain.json", encoding="utf-8"))
OFFSET = manifest["heightOffset"]


def load(pid):
    p = next(q for q in manifest["patches"] if q["id"] == pid)
    rgb = np.asarray(Image.open(f"{TERRAIN}/{p['heightFile']}").convert("RGB")).astype(np.float64)
    h = rgb[..., 0] * 256 + rgb[..., 1] - OFFSET
    cls = np.asarray(Image.open(f"{TERRAIN}/{p['classMap']}").convert("RGBA"))[..., 0]
    # Resample 2x (heights bilinear, classes nearest) for finer steps.
    H = np.asarray(Image.fromarray(h.astype(np.float32), mode="F").resize((h.shape[1] * 2 - 1, h.shape[0] * 2 - 1), Image.BILINEAR), dtype=np.float64)
    C = np.asarray(Image.fromarray(cls).resize((H.shape[1], H.shape[0]), Image.NEAREST))
    return p["bounds"], H, C


def solver(bounds, H, C):
    ny, nx = H.shape
    lat_km = 111.0
    lng_km = 111.0 * math.cos(math.radians((bounds["minLat"] + bounds["maxLat"]) / 2))
    dx = (bounds["maxLng"] - bounds["minLng"]) * lng_km * 1000 / (nx - 1)  # metres per column
    dy = (bounds["maxLat"] - bounds["minLat"]) * lat_km * 1000 / (ny - 1)
    gy, gx = np.gradient(H, dy, dx)
    side = np.hypot(gx, gy)  # the ground's own slope

    def ij(lat, lng):
        return (round((bounds["maxLat"] - lat) / (bounds["maxLat"] - bounds["minLat"]) * (ny - 1)),
                round((lng - bounds["minLng"]) / (bounds["maxLng"] - bounds["minLng"]) * (nx - 1)))

    def ll(i, j):
        return (bounds["maxLat"] - i / (ny - 1) * (bounds["maxLat"] - bounds["minLat"]),
                bounds["minLng"] + j / (nx - 1) * (bounds["maxLng"] - bounds["minLng"]))

    steps = [(di, dj) for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj] + [(-2, -1), (-2, 1), (2, -1), (2, 1), (-1, -2), (1, -2), (-1, 2), (1, 2)]

    def path(a, b):
        # b is a place, or a list of places: the path ends at whichever is cheapest to reach.
        si, sj = ij(*a)
        targets = {ij(*q) for q in (b if isinstance(b, list) else [b])}
        dist = np.full(H.shape, np.inf)
        prev = {}
        dist[si, sj] = 0
        heap = [(0.0, si, sj)]
        while heap:
            d, i, j = heapq.heappop(heap)
            if (i, j) in targets:
                ti, tj = i, j
                break
            if d > dist[i, j]:
                continue
            for di, dj in steps:
                k, l = i + di, j + dj
                if not (0 <= k < ny and 0 <= l < nx):
                    continue
                run = math.hypot(di * dy, dj * dx)
                grade = abs(H[k, l] - H[i, j]) / run
                s = 0.5 * (side[i, j] + side[k, l])
                cost = run * (1 + (grade / 0.07) ** 4 + 1.6 * (s / 0.45) ** 2)
                if C[k, l] == 0:
                    cost *= 60  # water: bridges only where there is no other way
                nd = d + cost
                if nd < dist[k, l]:
                    dist[k, l] = nd
                    prev[(k, l)] = (i, j)
                    heapq.heappush(heap, (nd, k, l))
        out = [(ti, tj)]
        while out[-1] != (si, sj):
            out.append(prev[out[-1]])
        out.reverse()
        return [ll(i, j) for i, j in out]

    return path


def smooth(pts, n=3, keep=2):
    arr = np.array(pts)
    sm = arr.copy()
    for i in range(len(arr)):
        lo, hi = max(0, i - n), min(len(arr), i + n + 1)
        sm[i] = arr[lo:hi].mean(axis=0)
    sm[0], sm[-1] = arr[0], arr[-1]
    thin = [tuple(p) for p in sm[::keep]]
    if thin[-1] != tuple(sm[-1]):
        thin.append(tuple(sm[-1]))
    return [[round(a, 5), round(b, 5)] for a, b in thin]


roads = {}
# Hunza: the highway along the north bank of the Hunza river, from downstream of Aliabad, past Ganish,
# to the Attabad landslide dam; and the Karimabad road up to Baltit.
b, H, C = load("hunza")
P = solver(b, H, C)
kkh = P((36.2543, 74.5375), (36.3076, 74.6178)) + P((36.3076, 74.6178), (36.2985, 74.8250))[1:]
link = P((36.3205, 74.6625), [tuple(q) for q in kkh])
roads["hunza"] = [smooth(kkh), smooth(link, 2, 1)]
# Khunjerab: through the gate on the pass, down the valleys either side, to the edges of the patch.
b, H, C = load("khunjerab")
P = solver(b, H, C)
gate = (36.85, 75.43)
roads["khunjerab"] = [smooth(P((36.8241, 75.3065), gate) + P(gate, (36.93, 75.5535))[1:])]
json.dump(roads, open(OUT, "w"), indent=0)
for k, v in roads.items():
    print(k, [len(x) for x in v])
