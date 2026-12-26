"""Build the Indus-line terrain assets from open data.

Elevation: AWS Terrain Tiles (terrarium encoding; SRTM/GMTED/ETOPO1 sources).
Imagery:   EOX Sentinel-2 cloudless 2016 (CC BY 4.0), contains modified Copernicus Sentinel data 2016.

Outputs (into OUT): base height PNG (16-bit split into R/G), base satellite WEBP, and per-station
high-resolution patches (satellite WEBP + height PNG), plus a JSON manifest.
Usage: python -I build_indus_terrain.py <tile_cache_dir> <out_dir> [patch_id]
With a patch id, only that station's patch is rebuilt: its height PNG goes to out_dir and its entry in the
existing manifest is replaced; its raw satellite mosaic goes to tile_cache_dir/patch-<id>.webp, for
stylize_landcover.py to paint (the raw photograph itself is not served).
"""
import concurrent.futures as cf
import json
import math
import os
import ssl
import sys
import time
import urllib.request

import numpy as np
from PIL import Image

CACHE, OUT = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)

BOUNDS = dict(minLng=66.0, maxLng=76.6, minLat=23.4, maxLat=38.4)
KM_LNG, KM_LAT = 96.0, 111.0
OFFSET = 1000  # stored = metres + OFFSET

STATIONS = [
    ("karachi", 24.86, 67.02, 11), ("makli-thatta", 24.75, 67.90, 8), ("mohenjo-daro", 27.329, 68.138, 7),
    ("lahore", 31.588, 74.31, 9), ("islamabad", 33.7295, 73.0372, 10),
    # Fairy Meadows reaches south past Nanga Parbat's summit (35.2375 N, 8,126 m) to the Rupal valley, so
    # the mountain the meadow looks at is drawn from the 30 m elevation tiles, not the 2 km base map.
    ("fairy-meadows", 35.33, 74.60, 14, 21, 289),
    # Hunza is one wide patch from Karimabad up past Attabad Lake to Hussaini, so the low flight along the
    # Karakoram Highway stays on high-resolution ground the whole way.
    ("hunza", 36.35, 74.765, 22, 15, 289), ("khunjerab", 36.85, 75.43, 12),
]  # id, lat, lng, half-width km[, half-height km, grid]

SOURCES = {
    "dem": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
    "sat": "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg",
}
CTX = ssl.create_default_context()


def fetch(kind, z, x, y):
    ext = "png" if kind == "dem" else "jpg"
    path = os.path.join(CACHE, kind, str(z), f"{x}_{y}.{ext}")
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    url = SOURCES[kind].format(z=z, x=x, y=y)
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "terrain-asset-builder/1.0"})
            with urllib.request.urlopen(req, context=CTX, timeout=40) as r:
                data = r.read()
            with open(path, "wb") as f:
                f.write(data)
            return path
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise RuntimeError(f"{url}: {e}")
            time.sleep(1.5 * (attempt + 1))


def lon2x(lon, z):
    return (lon + 180.0) / 360.0 * (2 ** z)


def lat2y(lat, z):
    r = math.radians(lat)
    return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * (2 ** z)


def mosaic(kind, z, minLng, maxLng, minLat, maxLat):
    x0, x1 = int(math.floor(lon2x(minLng, z))), int(math.floor(lon2x(maxLng, z)))
    y0, y1 = int(math.floor(lat2y(maxLat, z))), int(math.floor(lat2y(minLat, z)))
    jobs = [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    with cf.ThreadPoolExecutor(8) as ex:
        paths = dict(zip(jobs, ex.map(lambda xy: fetch(kind, z, *xy), jobs)))
    w, h = (x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256
    if kind == "dem":
        arr = np.zeros((h, w), dtype=np.float32)
        for (x, y), p in paths.items():
            t = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)
            arr[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    else:
        arr = np.zeros((h, w, 3), dtype=np.float32)
        for (x, y), p in paths.items():
            t = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)
            arr[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t
    return arr, x0 * 256, y0 * 256, len(jobs)


def reproject(arr, ox, oy, z, minLng, maxLng, minLat, maxLat, W, H):
    """Sample the mercator mosaic onto a grid linear in lng/lat (row 0 = north), bilinear."""
    lng = minLng + (np.arange(W) + 0.5) / W * (maxLng - minLng)
    lat = maxLat - (np.arange(H) + 0.5) / H * (maxLat - minLat)
    px = lon2x(lng, z) * 256 - ox - 0.5
    rad = np.radians(lat)
    py = (1 - np.log(np.tan(rad) + 1 / np.cos(rad)) / np.pi) / 2 * (2 ** z) * 256 - oy - 0.5
    PX, PY = np.meshgrid(px, py)
    i0 = np.clip(np.floor(PX).astype(int), 0, arr.shape[1] - 2)
    j0 = np.clip(np.floor(PY).astype(int), 0, arr.shape[0] - 2)
    fx = np.clip(PX - i0, 0, 1)
    fy = np.clip(PY - j0, 0, 1)
    if arr.ndim == 3:
        fx, fy = fx[..., None], fy[..., None]
    a, b = arr[j0, i0], arr[j0, i0 + 1]
    c, d = arr[j0 + 1, i0], arr[j0 + 1, i0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def save_height(m, path):
    v = np.clip(np.round(np.maximum(m, -200) + OFFSET), 0, 65535).astype(np.uint16)
    rgb = np.zeros(v.shape + (3,), dtype=np.uint8)
    rgb[..., 0] = v >> 8
    rgb[..., 1] = v & 255
    Image.fromarray(rgb, "RGB").save(path, optimize=True)
    return float(m.min()), float(m.max())


def save_sat(rgb, path, q):
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    img.save(path, "WEBP", quality=q, method=6)


def build_patch(sid, lat, lng, half, rest, image_path):
    halfY = rest[0] if rest else half
    grid = rest[1] if len(rest) > 1 else 193
    dlat = halfY / KM_LAT
    dlng = half / KM_LNG
    cw = int(min(3072, max(2048, round(2 * half * 85))))
    ch = int(round(cw * halfY / half))
    pb = dict(minLng=lng - dlng, maxLng=lng + dlng, minLat=lat - dlat, maxLat=lat + dlat)
    dem, ox, oy, n1 = mosaic("dem", 12, pb["minLng"], pb["maxLng"], pb["minLat"], pb["maxLat"])
    hp = reproject(dem, ox, oy, 12, pb["minLng"], pb["maxLng"], pb["minLat"], pb["maxLat"], grid, grid)
    pmn, pmx = save_height(hp, os.path.join(OUT, f"patch-{sid}-height.png"))
    sat, ox, oy, n2 = mosaic("sat", 13, pb["minLng"], pb["maxLng"], pb["minLat"], pb["maxLat"])
    sp = reproject(sat, ox, oy, 13, pb["minLng"], pb["maxLng"], pb["minLat"], pb["maxLat"], cw, ch)
    save_sat(sp, image_path, 72)
    print("patch", sid, "dem", n1, "sat", n2, "range", round(pmn), round(pmx))
    return {"id": sid, "bounds": pb, "halfKm": half, "halfKmY": halfY, "heightFile": f"patch-{sid}-height.png", "grid": grid, "min": pmn, "max": pmx}


if ONLY:
    path = os.path.join(OUT, "indus-terrain.json")
    man = json.load(open(path, encoding="utf-8"))
    sid, lat, lng, half, *rest = next(s for s in STATIONS if s[0] == ONLY)
    entry = build_patch(sid, lat, lng, half, rest, os.path.join(CACHE, f"patch-{sid}.webp"))
    # Keep the order of the patches; the bakes that follow fill in cover, classMap, sat, detail and light.
    man["patches"] = [entry if p["id"] == sid else p for p in man["patches"]]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(man, f, indent=2)
    print("done", sid)
    sys.exit(0)

manifest = {
    "bounds": BOUNDS, "kmPerDegLng": KM_LNG, "kmPerDegLat": KM_LAT, "heightOffset": OFFSET,
    "attribution": {
        "elevation": "Terrain Tiles (Mapzen, AWS Open Data): SRTM (NASA/USGS), GMTED2010 (USGS), ETOPO1 (NOAA)",
        "imagery": "Sentinel-2 cloudless 2016 by EOX IT Services GmbH (https://s2maps.eu), CC BY 4.0; contains modified Copernicus Sentinel data 2016",
    },
}
b = BOUNDS
span_km_x = (b["maxLng"] - b["minLng"]) * KM_LNG
span_km_z = (b["maxLat"] - b["minLat"]) * KM_LAT

# Base elevation: about 1 km per sample.
dem, ox, oy, n = mosaic("dem", 8, b["minLng"], b["maxLng"], b["minLat"], b["maxLat"])
EW, EH = int(round(span_km_x / 2)), int(round(span_km_z / 2))
h = reproject(dem, ox, oy, 8, b["minLng"], b["maxLng"], b["minLat"], b["maxLat"], EW, EH)
mn, mx = save_height(h, os.path.join(OUT, "indus-height.png"))
manifest["height"] = {"file": "indus-height.png", "width": EW, "height": EH, "min": mn, "max": mx}
print("dem tiles", n, "->", EW, "x", EH, "range", round(mn), round(mx))

# Base imagery.
sat, ox, oy, n = mosaic("sat", 8, b["minLng"], b["maxLng"], b["minLat"], b["maxLat"])
SW = 2048
SH = int(round(SW * span_km_z / span_km_x))
s = reproject(sat, ox, oy, 8, b["minLng"], b["maxLng"], b["minLat"], b["maxLat"], SW, SH)
save_sat(s, os.path.join(OUT, "indus-sat.webp"), 74)
manifest["imagery"] = {"file": "indus-sat.webp", "width": SW, "height": SH}
print("sat tiles", n, "->", SW, "x", SH)

# Station patches.
manifest["patches"] = []
for sid, lat, lng, half, *rest in STATIONS:
    entry = build_patch(sid, lat, lng, half, rest, os.path.join(OUT, f"patch-{sid}.webp"))
    entry["image"] = f"patch-{sid}.webp"
    manifest["patches"].append(entry)

with open(os.path.join(OUT, "indus-terrain.json"), "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2)
print("done")
