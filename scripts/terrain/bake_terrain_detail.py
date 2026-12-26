"""Bake surface detail for each station patch from the full-resolution elevation tiles.

The patch meshes sample the ground every 110-150 m, which smooths away the ridges, gullies and scree fans
that make mountains read as mountains. This reads the same SRTM tiles at their native ~30 m (zoom 12) and
writes, per patch, patch-<id>-detail.webp:
  RGB = the surface normal at the scene's 2.2x height exaggeration (x east, y up, z south), 0.5-biased;
  A   = cavity: how far the ground sits above (ridge, bright) or below (gully, dark) its 150 m surroundings.
The scene swaps this normal in for the mesh's own, so light and shadow pick out the real landforms.

It also writes indus-detail.webp for the wide map from the zoom-8 tiles, with the same channels.

Usage: python -I bake_terrain_detail.py <tile_cache_dir> <terrain_dir> [all|base|patches|patch:<id>]
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

CACHE, D = sys.argv[1], sys.argv[2]
man = json.load(open(os.path.join(D, "indus-terrain.json"), encoding="utf-8"))
KM_LNG, KM_LAT = man["kmPerDegLng"], man["kmPerDegLat"]
V = 0.0022


def lon2x(lon, z):
    return (lon + 180.0) / 360.0 * (2 ** z)


def lat2y(lat, z):
    r = math.radians(lat)
    return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * (2 ** z)


def mosaic(b, Z):
    x0, x1 = int(math.floor(lon2x(b["minLng"], Z))), int(math.floor(lon2x(b["maxLng"], Z)))
    y0, y1 = int(math.floor(lat2y(b["maxLat"], Z))), int(math.floor(lat2y(b["minLat"], Z)))
    arr = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), dtype=np.float32)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            p = os.path.join(CACHE, "dem", str(Z), f"{x}_{y}.png")
            t = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)
            arr[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    return arr, x0 * 256, y0 * 256


def reproject(arr, ox, oy, b, W, H, Z):
    """Cubic (Catmull-Rom) resampling of the mercator mosaic onto a lng/lat grid, row 0 = north."""
    lng = b["minLng"] + (np.arange(W) + 0.5) / W * (b["maxLng"] - b["minLng"])
    lat = b["maxLat"] - (np.arange(H) + 0.5) / H * (b["maxLat"] - b["minLat"])
    px = lon2x(lng, Z) * 256 - ox - 0.5
    rad = np.radians(lat)
    py = (1 - np.log(np.tan(rad) + 1 / np.cos(rad)) / np.pi) / 2 * (2 ** Z) * 256 - oy - 0.5
    PX, PY = np.meshgrid(px, py)
    i0 = np.floor(PX).astype(int)
    j0 = np.floor(PY).astype(int)
    fx = PX - i0
    fy = PY - j0

    def w(t):
        return [((-t + 2) * t - 1) * t / 2, (((3 * t - 5) * t) * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, ((t - 1) * t * t) / 2]

    wx, wy = w(fx), w(fy)
    out = np.zeros(PX.shape, dtype=np.float32)
    for m in range(4):
        jj = np.clip(j0 - 1 + m, 0, arr.shape[0] - 1)
        row = np.zeros(PX.shape, dtype=np.float32)
        for n in range(4):
            ii = np.clip(i0 - 1 + n, 0, arr.shape[1] - 1)
            row += arr[jj, ii] * wx[n]
        out += row * wy[m]
    return out


def blur(a, radius):
    """Three box passes per axis: close to a Gaussian of sigma ~ radius * 0.9."""
    r = max(1, int(round(radius)))
    out = a
    for axis in (0, 1):
        for _ in range(3):
            pad = [(0, 0), (0, 0)]
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis)
            if axis == 0:
                out = (c[2 * r + 1:, :] - c[:-2 * r - 1, :]) / (2 * r + 1)
            else:
                out = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return out


def bake(b, W, H, z, cav_km, cav_scale, name):
    wkm = (b["maxLng"] - b["minLng"]) * KM_LNG
    hkm = (b["maxLat"] - b["minLat"]) * KM_LAT
    arr, ox, oy = mosaic(b, z)
    m = np.maximum(reproject(arr, ox, oy, b, W, H, z), 0)
    # SRTM speckle is a few metres; soften it below one native sample before taking slopes.
    y = blur(m, 0.6) * V
    dx = wkm / W
    dz = hkm / H
    gx = np.zeros_like(y)
    gz = np.zeros_like(y)
    gx[:, 1:-1] = (y[:, 2:] - y[:, :-2]) / (2 * dx)
    gx[:, 0], gx[:, -1] = gx[:, 1], gx[:, -2]
    gz[1:-1, :] = (y[2:, :] - y[:-2, :]) / (2 * dz)  # rows run south, which is +z
    gz[0, :], gz[-1, :] = gz[1, :], gz[-2, :]
    n = np.stack([-gx, np.ones_like(y), -gz], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # Cavity against the surroundings, compressed so cliffs do not saturate it.
    cav = y - blur(y, cav_km / dx)
    cav = np.tanh(cav / cav_scale) * 0.5 + 0.5
    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(np.round((n * 0.5 + 0.5) * 255), 0, 255)
    rgba[..., 3] = np.clip(np.round(cav * 255), 0, 255)
    Image.fromarray(rgba, "RGBA").save(os.path.join(D, name), "WEBP", quality=88, alpha_quality=92, method=6)
    print("detail", name, W, H, os.path.getsize(os.path.join(D, name)) // 1024, "KB", flush=True)


only = sys.argv[3] if len(sys.argv) > 3 else "all"
if only in ("all", "base"):
    # The wide map from the zoom-8 tiles (~500 m), at about 670 m a texel: three times the mesh's detail.
    bw = int(round(man["height"]["width"] * 3))
    bh = int(round(man["height"]["height"] * 3))
    bake(man["bounds"], bw, bh, 8, 3.0, 0.4, "indus-detail.webp")
if only in ("all", "patches") or only.startswith("patch:"):
    for p in man["patches"]:
        if only.startswith("patch:") and p["id"] != only.split(":", 1)[1]:
            continue
        b = p["bounds"]
        wkm = (b["maxLng"] - b["minLng"]) * KM_LNG
        hkm = (b["maxLat"] - b["minLat"]) * KM_LAT
        W = int(min(2048, round(wkm / 0.026)))
        H = int(round(W * hkm / wkm))
        # Cavity against the ground ~150 m away.
        bake(b, W, H, 12, 0.15, 0.035, f"patch-{p['id']}-detail.webp")

# Re-read the manifest before recording the files, in case another bake updated it meanwhile.
man = json.load(open(os.path.join(D, "indus-terrain.json"), encoding="utf-8"))
if os.path.exists(os.path.join(D, "indus-detail.webp")):
    man["detail"] = {"file": "indus-detail.webp"}
for p in man["patches"]:
    p["detail"] = f"patch-{p['id']}-detail.webp"
with open(os.path.join(D, "indus-terrain.json"), "w", encoding="utf-8") as f:
    json.dump(man, f, indent=2)
print("done")
