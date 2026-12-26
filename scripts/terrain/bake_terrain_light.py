"""Bake terrain lighting for the Indus line: cast shadows from the scene's sun and ambient occlusion.

The 3D scene only has real-time shadows for a few kilometres around the camera, so distant ridges would never
shade the valleys behind them. This marches a soft shadow ray from every texel towards the sun across the
height field (at the scene's 2.2x height exaggeration, so the shadows match what is drawn) and measures how
open the sky is above it (horizon-based ambient occlusion over eight directions).

Writes patch-<id>-light.webp per patch and indus-light.webp for the base map: R = sun visibility, G = sky
openness. The sun must match sunDir in src/components/indusScene.js.
Usage: python -I bake_terrain_light.py <terrain_dir> <part>   (part: base, a patch id, or manifest)
Parts are independent, so they can run in parallel; "manifest" records the files once they all exist.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

D = sys.argv[1]
PART = sys.argv[2] if len(sys.argv) > 2 else "manifest"
man = json.load(open(os.path.join(D, "indus-terrain.json"), encoding="utf-8"))
OFF = man["heightOffset"]
KM_LNG, KM_LAT = man["kmPerDegLng"], man["kmPerDegLat"]
V = 0.0022  # scene km per metre of height
SUN = np.array([0.6, 0.5, 0.62])  # late-afternoon-low: about 30 degrees up, from the south-east
SUN = SUN / np.linalg.norm(SUN)
SUN_H = SUN[[0, 2]] / np.linalg.norm(SUN[[0, 2]])  # east, south
SUN_RISE = SUN[1] / np.linalg.norm(SUN[[0, 2]])  # height gained per horizontal km


def load_height(name):
    a = np.asarray(Image.open(os.path.join(D, name)).convert("RGB"), dtype=np.float32)
    return a[..., 0] * 256 + a[..., 1] - OFF  # metres


def sampler(grid, b):
    """Bilinear sampler matching gridSampler in indusScene.js: samples at pixel centres, clamped at the edge."""
    h, w = grid.shape

    def at(lng, lat):
        fx = np.clip((lng - b["minLng"]) / (b["maxLng"] - b["minLng"]) * w - 0.5, 0, w - 1.001)
        fy = np.clip((b["maxLat"] - lat) / (b["maxLat"] - b["minLat"]) * h - 0.5, 0, h - 1.001)
        i = fx.astype(np.int32)
        j = fy.astype(np.int32)
        u = fx - i
        v = fy - j
        return (grid[j, i] * (1 - u) + grid[j, i + 1] * u) * (1 - v) + (grid[j + 1, i] * (1 - u) + grid[j + 1, i + 1] * u) * v

    return at


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


base_b = man["bounds"]
base_at = sampler(load_height(man["height"]["file"]), base_b)
patches = [(p, sampler(load_height(p["heightFile"]), p["bounds"])) for p in man["patches"]]


def height(lng, lat):
    """Scene height (km), as metresAt + heightAt in indusScene.js: patches blend into the base over 5 km."""
    m = base_at(lng, lat)
    done = np.zeros(m.shape, dtype=bool)
    for p, at in patches:
        b = p["bounds"]
        ex = np.minimum(lng - b["minLng"], b["maxLng"] - lng) * KM_LNG
        ey = np.minimum(lat - b["minLat"], b["maxLat"] - lat) * KM_LAT
        e = np.minimum(ex, ey) / 24
        sel = (e > 0) & ~done
        if not sel.any():
            continue
        mb = m[sel]
        m[sel] = mb + (at(lng[sel], lat[sel]) - mb) * smooth(0, 0.22, e[sel])
        done |= sel
    return np.maximum(m, 0) * V


def bake(b, W, H, max_km):
    lng = b["minLng"] + (np.arange(W) + 0.5) / W * (b["maxLng"] - b["minLng"])
    lat = b["maxLat"] - (np.arange(H) + 0.5) / H * (b["maxLat"] - b["minLat"])
    LNG, LAT = np.meshgrid(lng, lat)
    h0 = height(LNG, LAT)
    # Soft shadow: the worst clearance of the sun ray over the terrain, relative to how far it has gone.
    s = np.full(h0.shape, 4.0, dtype=np.float32)
    d = 0.06
    while d < max_km:
        x = LNG + SUN_H[0] * d / KM_LNG
        y = LAT - SUN_H[1] * d / KM_LAT  # south is decreasing latitude
        clear = h0 + 0.004 + SUN_RISE * d - height(x, y)
        s = np.minimum(s, clear / (0.05 * d + 0.012))
        d *= 1.12
    sun = np.clip(0.5 + 0.5 * s, 0, 1)
    sun = sun * sun * (3 - 2 * sun)
    # Sky openness: average sine of the horizon angle in eight directions.
    occl = np.zeros(h0.shape, dtype=np.float32)
    for k in range(8):
        a = k * math.pi / 4
        dx, dy = math.cos(a), math.sin(a)
        worst = np.zeros(h0.shape, dtype=np.float32)
        r = 0.08
        while r < max_km * 0.5:
            hh = height(LNG + dx * r / KM_LNG, LAT + dy * r / KM_LAT)
            worst = np.maximum(worst, (hh - h0) / np.sqrt((hh - h0) ** 2 + r * r))
            r *= 1.35
        occl += np.maximum(worst, 0)
    sky = np.clip(1 - occl / 8 * 1.15, 0, 1)
    out = np.zeros((H, W, 3), dtype=np.uint8)
    out[..., 0] = np.round(sun * 255)
    out[..., 1] = np.round(sky * 255)
    return out


if PART == "base":
    # Base map: twice the elevation grid, shadows reaching 45 km.
    bw, bh = man["height"]["width"] * 2, man["height"]["height"] * 2
    Image.fromarray(bake(base_b, bw, bh, 45), "RGB").save(os.path.join(D, "indus-light.webp"), "WEBP", quality=86, method=6)
    print("base light", bw, bh, flush=True)
elif PART == "manifest":
    if os.path.exists(os.path.join(D, "indus-light.webp")):
        man["light"] = {"file": "indus-light.webp"}
    for p, _ in patches:
        name = f"patch-{p['id']}-light.webp"
        if os.path.exists(os.path.join(D, name)):
            p["light"] = name
    with open(os.path.join(D, "indus-terrain.json"), "w", encoding="utf-8") as f:
        json.dump(man, f, indent=2)
    print("manifest updated")
else:
    p = next(p for p, _ in patches if p["id"] == PART)
    b = p["bounds"]
    wkm = (b["maxLng"] - b["minLng"]) * KM_LNG
    hkm = (b["maxLat"] - b["minLat"]) * KM_LAT
    W = int(min(1024, round(wkm * 34)))
    H = int(round(W * hkm / wkm))
    Image.fromarray(bake(b, W, H, 32), "RGB").save(os.path.join(D, f"patch-{PART}-light.webp"), "WEBP", quality=86, method=6)
    print("patch light", PART, W, H, flush=True)
