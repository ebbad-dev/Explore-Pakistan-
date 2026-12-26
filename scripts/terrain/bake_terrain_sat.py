"""Bake true-colour ground imagery for the Indus line from Sentinel-2 cloudless (2016, EOX, CC BY 4.0).

The land-cover palette paints each class one flat colour at 2 km, which reads as a flat image from the air.
This fetches the cloud-free Sentinel-2 mosaic and writes, on the same lng/lat grids as the height data:
  indus-sat.webp            the wide map (~0.5 km a texel, from zoom-9 tiles)
  patch-<id>-sat.webp       each station patch (~20 m a texel, from zoom-13 tiles)
  RGB = ground colour with the photograph's own hill shading divided out (the scene lights the relief
        itself, so leaving it in would shade every slope twice);
  A   = sea depth from the elevation tiles' bathymetry, inverted: 1 (opaque) on land, 1 - sqrt(depth / 200 m)
        at sea, so the scene has a fine coastline and can tint the shallows. (Land is opaque on purpose: WebP
        and browsers may discard the colour under fully transparent pixels.)

Attribution (required by the licence): "Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH
(Contains modified Copernicus Sentinel data 2016)".

Usage: python -I bake_terrain_sat.py <tile_cache_dir> <terrain_dir> [fetch|base|patches|patch:<id>|manifest|all]
"""
import concurrent.futures as cf
import json
import math
import os
import sys
import time
import urllib.request

import numpy as np
from PIL import Image

CACHE, D = sys.argv[1], sys.argv[2]
STEP = sys.argv[3] if len(sys.argv) > 3 else "all"
man = json.load(open(os.path.join(D, "indus-terrain.json"), encoding="utf-8"))
KM_LNG, KM_LAT = man["kmPerDegLng"], man["kmPerDegLat"]
URL = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"
UA = "terrain-bake/1.0 (one-time offline bake)"
BASE_Z, PATCH_Z = 9, 13
# The sun of the Sentinel-2 morning overpass, roughly: from the south-east, fairly high.
SAT_SUN_AZ, SAT_SUN_EL = 140.0, 55.0
ATTRIBUTION = "Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0"


def lon2x(lon, z):
    return (lon + 180.0) / 360.0 * (2 ** z)


def lat2y(lat, z):
    r = np.radians(lat)
    return (1 - np.log(np.tan(r) + 1 / np.cos(r)) / np.pi) / 2 * (2 ** z)


def tile_range(b, z):
    x0, x1 = int(math.floor(lon2x(b["minLng"], z))), int(math.floor(lon2x(b["maxLng"], z)))
    y0, y1 = int(math.floor(lat2y(b["maxLat"], z))), int(math.floor(lat2y(b["minLat"], z)))
    return x0, x1, y0, y1


def sat_path(z, x, y):
    return os.path.join(CACHE, "sat", str(z), f"{x}_{y}.jpg")


def fetch_one(z, x, y):
    p = sat_path(z, x, y)
    if os.path.exists(p) and os.path.getsize(p) > 0:
        return 0
    os.makedirs(os.path.dirname(p), exist_ok=True)
    for attempt in range(5):
        try:
            req = urllib.request.Request(URL.format(z=z, x=x, y=y), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
            with open(p + ".part", "wb") as f:
                f.write(data)
            os.replace(p + ".part", p)
            return 1
        except Exception as e:  # noqa: BLE001 - retried, then reported
            time.sleep(1.5 * (attempt + 1))
            err = e
    raise RuntimeError(f"tile {z}/{x}/{y}: {err}")


def fetch_all(only=None):
    jobs = []
    if not only:
        x0, x1, y0, y1 = tile_range(man["bounds"], BASE_Z)
        jobs += [(BASE_Z, x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    for p in man["patches"]:
        if only and p["id"] != only:
            continue
        x0, x1, y0, y1 = tile_range(p["bounds"], PATCH_Z)
        jobs += [(PATCH_Z, x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    jobs = sorted(set(jobs))
    got = 0
    with cf.ThreadPoolExecutor(max_workers=4) as ex:
        for n, k in enumerate(ex.map(lambda j: fetch_one(*j), jobs)):
            got += k
            if n % 100 == 0:
                print("fetch", n, "/", len(jobs), flush=True)
    print("fetched", got, "new of", len(jobs), flush=True)


def mosaic(b, z, kind):
    x0, x1, y0, y1 = tile_range(b, z)
    if kind == "sat":
        arr = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), dtype=np.float32)
    else:
        arr = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), dtype=np.float32)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            sl = (slice((y - y0) * 256, (y - y0 + 1) * 256), slice((x - x0) * 256, (x - x0 + 1) * 256))
            if kind == "sat":
                arr[sl] = np.asarray(Image.open(sat_path(z, x, y)).convert("RGB"), dtype=np.float32) / 255.0
            else:
                t = np.asarray(Image.open(os.path.join(CACHE, "dem", str(z), f"{x}_{y}.png")).convert("RGB"), dtype=np.float32)
                arr[sl] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    return arr, x0 * 256, y0 * 256


def blur(a, radius):
    """Three box passes per axis over the first two axes: close to a Gaussian of sigma ~ radius * 0.9."""
    r = int(round(radius))
    if r < 1:
        return a
    out = a
    for axis in (0, 1):
        for _ in range(3):
            pad = [(0, 0)] * out.ndim
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis)
            if axis == 0:
                out = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
            else:
                out = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return out


def reproject(arr, ox, oy, b, W, H, z):
    """Catmull-Rom resampling of a mercator mosaic onto a lng/lat grid, row 0 = north."""
    lng = b["minLng"] + (np.arange(W) + 0.5) / W * (b["maxLng"] - b["minLng"])
    lat = b["maxLat"] - (np.arange(H) + 0.5) / H * (b["maxLat"] - b["minLat"])
    px = lon2x(lng, z) * 256 - ox - 0.5
    py = lat2y(lat, z) * 256 - oy - 0.5
    PX, PY = np.meshgrid(px, py)
    i0 = np.floor(PX).astype(int)
    j0 = np.floor(PY).astype(int)
    fx = PX - i0
    fy = PY - j0

    def w(t):
        return [((-t + 2) * t - 1) * t / 2, (((3 * t - 5) * t) * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, ((t - 1) * t * t) / 2]

    wx, wy = w(fx), w(fy)
    shape = PX.shape + arr.shape[2:]
    out = np.zeros(shape, dtype=np.float32)
    ext = (Ellipsis,) + (None,) * (arr.ndim - 2)
    for m in range(4):
        jj = np.clip(j0 - 1 + m, 0, arr.shape[0] - 1)
        row = np.zeros(shape, dtype=np.float32)
        for n in range(4):
            ii = np.clip(i0 - 1 + n, 0, arr.shape[1] - 1)
            row += arr[jj, ii] * wx[n][ext]
        out += row * wy[m][ext]
    return out


def bake(b, W, H, sat_z, dem_z, name):
    wkm = (b["maxLng"] - b["minLng"]) * KM_LNG
    hkm = (b["maxLat"] - b["minLat"]) * KM_LAT
    # Colour: pre-filter to the output texel so downsampling does not alias, then resample.
    sat, ox, oy = mosaic(b, sat_z, "sat")
    src_km = 40075.0 * math.cos(math.radians((b["minLat"] + b["maxLat"]) / 2)) / (2 ** sat_z * 256)
    ratio = (wkm / W) / src_km
    if ratio > 1.2:
        sat = blur(sat, 0.45 * ratio)
    rgb = np.clip(reproject(sat, ox, oy, b, W, H, sat_z), 0, 1)
    # Heights at the same grid, for the photograph's hill shading and the sea depth.
    dem, dox, doy = mosaic(b, dem_z, "dem")
    m = reproject(dem, dox, doy, b, W, H, dem_z)
    land = np.maximum(m, 0)
    # Hill shading as the satellite saw it, at the photo's own scale (true heights), relative to flat ground.
    y = blur(land, 0.8)
    dx = wkm * 1000 / W
    dz = hkm * 1000 / H
    gx = np.zeros_like(y)
    gz = np.zeros_like(y)
    gx[:, 1:-1] = (y[:, 2:] - y[:, :-2]) / (2 * dx)
    gz[1:-1, :] = (y[2:, :] - y[:-2, :]) / (2 * dz)
    n = np.stack([-gx, np.ones_like(y), -gz], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    az, el = math.radians(SAT_SUN_AZ), math.radians(SAT_SUN_EL)
    sun = np.array([math.sin(az) * math.cos(el), math.sin(el), -math.cos(az) * math.cos(el)])  # x east, z south
    hs = np.clip(n @ sun, 0.05, 1.0) / math.sin(el)
    # Divide most of it out, gently and bounded, so shaded faces regain their colour without blowing out.
    rel = np.clip(0.4 + 0.6 * hs, 0.55, 1.6)
    rgb = np.clip(rgb / rel[..., None], 0, 1)
    # A light grade: lift the haze out of the mosaic and keep the deserts warm.
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
    rgb = lum[..., None] + (rgb - lum[..., None]) * 1.12
    rgb = np.clip((rgb - 0.02) / 0.96, 0, 1)
    # Sea depth (bathymetry), square-rooted so the shallows get most of the precision.
    depth = np.sqrt(np.clip(-m, 0, 200) / 200.0)
    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(np.round(rgb * 255), 0, 255)
    rgba[..., 3] = np.clip(np.round((1.0 - depth) * 255), 0, 255)
    out = os.path.join(D, name)
    Image.fromarray(rgba).save(out, "WEBP", quality=86, alpha_quality=80, method=6, exact=True)
    print("sat", name, W, H, os.path.getsize(out) // 1024, "KB", flush=True)


if STEP in ("fetch", "all"):
    fetch_all()
if STEP.startswith("patch:"):
    fetch_all(STEP.split(":", 1)[1])
if STEP in ("base", "all"):
    bake(man["bounds"], 2048, int(round(2048 * man["height"]["height"] / man["height"]["width"])), BASE_Z, 8, "indus-sat.webp")
if STEP in ("patches", "all") or STEP.startswith("patch:"):
    only = STEP.split(":", 1)[1] if STEP.startswith("patch:") else None
    for p in man["patches"]:
        if only and p["id"] != only:
            continue
        b = p["bounds"]
        wkm = (b["maxLng"] - b["minLng"]) * KM_LNG
        hkm = (b["maxLat"] - b["minLat"]) * KM_LAT
        W = int(min(2048, round(wkm / 0.02)))
        H = int(round(W * hkm / wkm))
        bake(b, W, H, PATCH_Z, 12, f"patch-{p['id']}-sat.webp")
if STEP in ("manifest", "all"):
    man = json.load(open(os.path.join(D, "indus-terrain.json"), encoding="utf-8"))
    if os.path.exists(os.path.join(D, "indus-sat.webp")):
        man["sat"] = {"file": "indus-sat.webp", "attribution": ATTRIBUTION}
    for p in man["patches"]:
        if os.path.exists(os.path.join(D, f"patch-{p['id']}-sat.webp")):
            p["sat"] = f"patch-{p['id']}-sat.webp"
    with open(os.path.join(D, "indus-terrain.json"), "w", encoding="utf-8") as f:
        json.dump(man, f, indent=2)
    print("manifest updated", flush=True)
