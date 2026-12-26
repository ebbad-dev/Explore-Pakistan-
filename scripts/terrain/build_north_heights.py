"""Rebuild the ~650 m heights of the mountains along the northern flight from files already in the terrain folder.

The country grid has a height every 2 km, which turns the peaks beyond a station patch into flat-topped blocks.
indus-detail.webp keeps the ground's true slope at every ~650 m texel (its colours are surface normals, see
bake_terrain_detail.py). This finds the surface that has those slopes and still follows the 2 km grid at large, and writes it
as north-height.png (same 16-bit red/green coding as the other height files).

Usage: python -I build_north_heights.py <terrain_dir> [reach_km]
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

D = sys.argv[1]
REACH = float(sys.argv[2]) if len(sys.argv) > 2 else 45.0
STOPS = ("islamabad", "fairy-meadows", "hunza", "khunjerab")
# The flight follows the Karakoram Highway: a stop's id, or a way-point as (lng, lat) (see VIA in indusScene.js).
LINE = ("islamabad", (73.21, 34.15), (72.87, 34.93), (74.1, 35.42), (74.45, 35.47), "fairy-meadows", (74.31, 35.92), "hunza",
        (74.89, 36.47), (74.82, 36.69), "khunjerab", (76.51, 35.88))  # and on to K2, the last view
V = 0.0022
path = os.path.join(D, "indus-terrain.json")
man = json.load(open(path, encoding="utf-8"))
B, KX, KY, OFF = man["bounds"], man["kmPerDegLng"], man["kmPerDegLat"], man["heightOffset"]
px = np.asarray(Image.open(os.path.join(D, man["height"]["file"])).convert("RGB"), dtype=np.float64)
base = np.maximum(px[..., 0] * 256 + px[..., 1] - OFF, 0)
GH, GW = base.shape
detail = np.asarray(Image.open(os.path.join(D, "indus-detail.webp"))).astype(np.float64)
W, H = GW * 3, GH * 3
assert detail.shape[:2] == (H, W)
n = detail[..., :3] / 127.5 - 1
up_n = np.maximum(n[..., 1], 0.08)
# Metres of height per scene km, east and south. The bake's source tiles soften slopes; GAIN is the factor that comes closest
# to the 110-150 m ground of the station patches.
GAIN = float(os.environ.get("GAIN", "1.7"))
slope_x, slope_z = -n[..., 0] / up_n / V * GAIN, -n[..., 2] / up_n / V * GAIN

by_id = {p["id"]: p["bounds"] for p in man["patches"]}
mid = [(q[0] * KX, q[1] * KY) if isinstance(q, tuple) else
       ((by_id[q]["minLng"] + by_id[q]["maxLng"]) / 2 * KX, (by_id[q]["minLat"] + by_id[q]["maxLat"]) / 2 * KY) for q in LINE]
lo_lng = (min(q[0] for q in mid) - REACH) / KX
hi_lng = (max(q[0] for q in mid) + REACH) / KX
lo_lat = (min(q[1] for q in mid) - REACH) / KY
hi_lat = (max(q[1] for q in mid) + REACH) / KY
i0 = int(math.floor((lo_lng - B["minLng"]) / (B["maxLng"] - B["minLng"]) * GW)) - 1
i1 = int(math.ceil((hi_lng - B["minLng"]) / (B["maxLng"] - B["minLng"]) * GW)) + 1
j0 = int(math.floor((B["maxLat"] - hi_lat) / (B["maxLat"] - B["minLat"]) * GH)) - 1
j1 = int(math.ceil((B["maxLat"] - lo_lat) / (B["maxLat"] - B["minLat"]) * GH)) + 1
i1, j1 = min(i1, GW), min(j1, GH)
print("grid cells", i0, i1, j0, j1)

PAD = 40  # solved a little wider than it is kept, so the edges settle
a0, a1, b0, b1 = max(0, i0 - PAD), min(GW, i1 + PAD), max(0, j0 - PAD), min(GH, j1 + PAD)
g = base[b0:b1, a0:a1]
sx, sz = slope_x[b0 * 3:b1 * 3, a0 * 3:a1 * 3], slope_z[b0 * 3:b1 * 3, a0 * 3:a1 * 3]


def up(c):
    """The 2 km samples spread smoothly over the fine grid (sample k sits on fine texel 3k + 1)."""
    def axis(m):
        n = m.shape[0]
        t = (np.arange(n * 3) - 1) / 3.0
        k = np.floor(t).astype(int)
        f = (t - k)[:, None]
        at = lambda d: m[np.clip(k + d, 0, n - 1)]
        p0, p1, p2, p3 = at(-1), at(0), at(1), at(2)
        return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)))
    return axis(axis(c).T).T


dx = (B["maxLng"] - B["minLng"]) * KX / W
dz = (B["maxLat"] - B["minLat"]) * KY / H
low = up(g)
# Least squares in the frequency domain, on the difference from the smooth surface: the slopes decide the detail, the grid
# decides everything wider than a few kilometres. The slopes were central differences, so they are matched as such.
rx = sx - np.gradient(low, dx, axis=1)
rz = sz - np.gradient(low, dz, axis=0)
win = np.minimum(1, np.minimum.outer(np.minimum(np.arange(rx.shape[0]), np.arange(rx.shape[0])[::-1]), np.full(rx.shape[1], 1e9)) / 30) * np.minimum(1, np.minimum(np.arange(rx.shape[1]), np.arange(rx.shape[1])[::-1])[None, :] / 30)
kx = 2 * np.pi * np.fft.fftfreq(rx.shape[1])[None, :]
kz = 2 * np.pi * np.fft.fftfreq(rx.shape[0])[:, None]
tx, tz = 1j * np.sin(kx) / dx, 1j * np.sin(kz) / dz
k2 = (kx / dx) ** 2 + (kz / dz) ** 2
TRUST = float(os.environ.get("TRUST", "1.0"))  # per km: how firmly the grid holds the wide shapes
hold = TRUST ** 2 * np.exp(-k2 / 1.2 ** 2) + 0.02
y = low + np.real(np.fft.ifft2((np.conj(tx) * np.fft.fft2(rx * win) + np.conj(tz) * np.fft.fft2(rz * win)) / (np.abs(tx) ** 2 + np.abs(tz) ** 2 + hold)))
for _ in range(3):
    y = y + up(g - y[1::3, 1::3])  # the 2 km samples themselves are true: pass through them
print("summit", round(float(y.max())))
y = y[(j0 - b0) * 3:(j1 - b0) * 3, (i0 - a0) * 3:(i1 - a0) * 3]
# Only the ground within reach of the flight line is kept; the rest is left blank, which costs nothing in the file.
fx = (B["minLng"] + (i0 * 3 + np.arange(y.shape[1]) + 0.5) / W * (B["maxLng"] - B["minLng"])) * KX
fy = (B["maxLat"] - (j0 * 3 + np.arange(y.shape[0]) + 0.5) / H * (B["maxLat"] - B["minLat"])) * KY
FX, FY = np.meshgrid(fx, fy)
away = np.full(y.shape, np.inf)
for (ax, ay), (bx, by) in zip(mid, mid[1:]):
    t = np.clip(((FX - ax) * (bx - ax) + (FY - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
    away = np.minimum(away, np.hypot(FX - ax - t * (bx - ax), FY - ay - t * (by - ay)))
y = np.where(away < REACH + 1.5, y, 0)
STEP = 8  # metres: far below what shows at this distance, and it halves the file
v = np.round((np.clip(y, 0, 8600) + OFF) / STEP) * STEP
v = v.astype(np.uint32)
out = np.zeros(v.shape + (3,), dtype=np.uint8)
out[..., 0], out[..., 1] = v >> 8, v & 255
name = "north-height.png"
Image.fromarray(out, "RGB").save(os.path.join(D, name), optimize=True)
lng = lambda i: B["minLng"] + i / GW * (B["maxLng"] - B["minLng"])
lat = lambda j: B["maxLat"] - j / GH * (B["maxLat"] - B["minLat"])
man["north"] = {"file": name, "stops": list(STOPS), "reachKm": REACH, "line": [[round(a / KX, 5), round(b / KY, 5)] for a, b in mid], "col": i0, "row": j0, "cols": i1 - i0, "rows": j1 - j0,
                "bounds": {"minLng": lng(i0), "maxLng": lng(i1), "minLat": lat(j1), "maxLat": lat(j0)}}
with open(path, "w", encoding="utf-8") as f:
    json.dump(man, f, indent=2)
print(name, v.shape, os.path.getsize(os.path.join(D, name)) // 1024, "KB")
