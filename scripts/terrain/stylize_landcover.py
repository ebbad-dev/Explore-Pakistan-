"""Turn the satellite mosaics into an illustrated land-cover map in the Station-boards palette.

Each pixel is classified (water, snow, rock, forest, irrigated, urban, dry hill, plain, desert) from its colour
and the elevation beneath it, the class map is smoothed into clean regions, then painted with flat palette
colours and lightly anti-aliased. Also writes a small class-index PNG per station patch for placing trees
and houses. Usage: python -I stylize_landcover.py <terrain_dir> [patch_id raw_image_path]
With a patch id, only that patch is painted, from the raw mosaic build_indus_terrain.py left at raw_image_path.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

D = sys.argv[1]
ONLY, RAW = (sys.argv[2], sys.argv[3]) if len(sys.argv) > 3 else (None, None)
man = json.load(open(os.path.join(D, "indus-terrain.json"), encoding="utf-8"))
OFF = man["heightOffset"]

# class -> colour (sRGB)
PALETTE = {
    0: (0x2C, 0x6E, 0x91),  # water
    1: (0xF4, 0xF2, 0xEC),  # snow and ice
    2: (0x9C, 0x93, 0x88),  # bare rock
    3: (0x3E, 0x78, 0x4C),  # forest
    4: (0x9F, 0xC6, 0x7F),  # irrigated fields
    5: (0xE3, 0xDD, 0xD0),  # town
    6: (0xB7, 0xA0, 0x7E),  # dry hills and light scree: a muted tan that sits with the rock
    7: (0xDA, 0xC6, 0x8E),  # dry plain
    8: (0xEC, 0xDC, 0xA8),  # desert sand
}


def load_height(name, size):
    a = np.asarray(Image.open(os.path.join(D, name)).convert("RGB"), dtype=np.float32)
    m = a[..., 0] * 256 + a[..., 1] - OFF
    return np.asarray(Image.fromarray(m).resize(size, Image.BILINEAR), dtype=np.float32)


def classify(rgb, m):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    bright = (r + g + b) / 3
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / (mx + 1)
    green = g - (r + b) / 2
    veg = (green > 5) & (sat > 0.12) & (g >= r - 2)
    cls = np.full(r.shape, 7, dtype=np.uint8)
    cls[(bright > 165) & (r > g) & (g > b) & (m < 1500)] = 8
    cls[(bright < 150) & (r >= g) & (m > 250)] = 6
    cls[(m > 2200) & ~veg] = 2
    cls[(m > 2200) & ~veg & (bright > 150) & (r > b + 18)] = 6
    cls[(sat < 0.13) & (bright > 115) & (bright < 205) & (m < 1300) & ~veg] = 5
    cls[veg & (bright < 140)] = 4
    cls[veg & (bright < 82) & (green > 9) & (m < 3600)] = 3
    cls[(bright > 180) & (sat < 0.16) & (m > 2400)] = 1
    cls[(bright > 200) & (sat < 0.12) & (m > 3000)] = 1
    cls[(b > g + 2) & (b > r + 12) & (bright < 130) & (sat > 0.18)] = 0
    cls[(b > r + 25) & (g > r + 15) & (sat > 0.3) & (m < 3000)] = 0
    cls[m < -1] = 0
    return cls


def paint(cls, mode_size, blur):
    img = Image.fromarray(cls, "L").filter(ImageFilter.ModeFilter(mode_size))
    c = np.asarray(img)
    out = np.zeros(c.shape + (3,), dtype=np.uint8)
    for k, col in PALETTE.items():
        out[c == k] = col
    pic = Image.fromarray(out, "RGB").filter(ImageFilter.GaussianBlur(blur))
    return pic, c


if not ONLY:
    sat = Image.open(os.path.join(D, man["imagery"]["file"])).convert("RGB")
    rgb = np.asarray(sat, dtype=np.float32)
    m = load_height(man["height"]["file"], sat.size)
    pic, _ = paint(classify(rgb, m), 5, 0.7)
    pic.save(os.path.join(D, "indus-cover.webp"), "WEBP", quality=88, method=6)
    man["cover"] = {"file": "indus-cover.webp", "width": sat.size[0], "height": sat.size[1]}

for p in man["patches"]:
    if ONLY and p["id"] != ONLY:
        continue
    sat = Image.open(RAW if ONLY else os.path.join(D, p["image"])).convert("RGB")
    rgb = np.asarray(sat, dtype=np.float32)
    m = load_height(p["heightFile"], sat.size)
    pic, c = paint(classify(rgb, m), 11, 0.8)  # 2048 px: a wider mode filter keeps regions clean
    pic.save(os.path.join(D, f"patch-{p['id']}-cover.webp"), "WEBP", quality=88, method=6)
    Image.fromarray(c, "L").resize((sat.size[0] // 8, sat.size[1] // 8), Image.NEAREST).save(os.path.join(D, f"patch-{p['id']}-class.png"), optimize=True)
    p["cover"] = f"patch-{p['id']}-cover.webp"
    p["classMap"] = f"patch-{p['id']}-class.png"
    print("patch", p["id"], {int(k): int(v) for k, v in zip(*np.unique(c, return_counts=True))})

man["classes"] = ["water", "snow", "rock", "forest", "irrigated", "town", "dryHill", "plain", "desert"]
json.dump(man, open(os.path.join(D, "indus-terrain.json"), "w", encoding="utf-8"), indent=2)
print("done")
