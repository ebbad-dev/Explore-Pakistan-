# Indus line terrain

Assets for the homepage 3D ride, built by `scripts/terrain/build_indus_terrain.py` and
`scripts/terrain/stylize_landcover.py`.

- `indus-height.png`, `patch-*-height.png`: elevation in metres + 1000, split across the red (high byte) and
  green (low byte) channels. Source: Terrain Tiles (Mapzen, AWS Open Data), including SRTM (NASA/USGS),
  GMTED2010 (USGS) and ETOPO1 (NOAA). Base grid about 2 km; station patches about 33 m source resolution.
- `north-height.png`: the same coding at about 650 m, along the highway from Islamabad to Khunjerab and on to K2. Rebuilt
  by `scripts/terrain/build_north_heights.py` from the slopes in `indus-detail.webp` and the 2 km grid, so it carries
  the same sources; peaks can differ from survey heights by a few hundred metres.
- `indus-cover.webp`, `patch-*-cover.webp`, `patch-*-class.png`: illustrated land cover classified from
  Sentinel-2 cloudless 2016 by EOX IT Services GmbH (https://s2maps.eu), CC BY 4.0; contains modified
  Copernicus Sentinel data 2016. The satellite imagery itself is not shipped; rerun the build script to
  regenerate it.

Grids are linear in longitude and latitude over the bounds in `indus-terrain.json`, row 0 at the north edge.
Not for navigation.
