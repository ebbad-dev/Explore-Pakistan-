/*
 * X1 Hunza terrain renderer. Loaded only through a dynamic import from AtlasPreview.jsx after the
 * visitor explicitly opts in. Uses three@0.180.0 and no other dependency.
 *
 * Grid convention (documented assumption): the 192 x 192 samples span the bounds corner to corner,
 * so column 0 is the west bound, the last column the east bound, row 0 the north bound and the last
 * row the south bound. Sample spacing is about 200 m east-west and about 175 m north-south.
 * Scene units are metres. +x is east, -z is north, +y is up, and the default view looks north.
 * The data is a surface model (DSM) and is not for navigation.
 *
 * Source: Copernicus DEM GLO-30 public DSM. produced using Copernicus WorldDEM-30 © DLR e.V.
 * 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European
 * Union and ESA; all rights reserved.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';

export const TERRAIN_EXPECTED = Object.freeze({
  bounds: Object.freeze([74.45, 36.18, 74.88, 36.48]),
  width: 192,
  height: 192,
  minElevation: 1847,
  maxElevation: 7578,
});
import { terrainAssetUrl, ASSET_DIR } from './atlasAssets.js';
export { ASSET_DIR };
export const ASSET_NAMES = Object.freeze({ meta: 'hunza-terrain.json', elevation: 'hunza-elevation.u16' });
export const VERTICAL_EXAGGERATION = 1;
export const MAX_PIXEL_RATIO = 1.5;
export const HEADING_STEP_DEG = 15;
export const ZOOM_STEP = 0.8;
export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 1.6;
export const PITCH_DEG = 38;
export const FOV_DEG = 35;

const RANGE_TOLERANCE_M = 10;
const MAX_PLAUSIBLE_ELEVATION_M = 9000;
const EARTH_RADIUS_M = 6371008.8;
const METRES_PER_DEGREE = (EARTH_RADIUS_M * Math.PI) / 180;

export class TerrainDataError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TerrainDataError';
    this.code = code;
  }
}

function abortError() {
  if (typeof DOMException === 'function') return new DOMException('Terrain load aborted.', 'AbortError');
  const error = new Error('Terrain load aborted.');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal) {
  if (signal && signal.aborted) throw abortError();
}

// Resolves a bundled asset against BASE_URL and refuses anything that is not same-origin.
export function resolveAssetUrl(name, baseUrl = '/') {
  try { return terrainAssetUrl(name, baseUrl).href; }
  catch { throw new TerrainDataError('remote', 'Terrain assets must be served from this origin.'); }
}

function readBounds(value) {
  let list = null;
  if (Array.isArray(value) && value.length === 4) list = value;
  else if (value && typeof value === 'object') list = [value.west, value.south, value.east, value.north];
  if (!list || !list.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    throw new TerrainDataError('meta', 'Terrain bounds are missing or invalid.');
  }
  const [west, south, east, north] = list;
  if (!(west < east && south < north)) throw new TerrainDataError('meta', 'Terrain bounds are not ordered west to east and south to north.');
  return [west, south, east, north];
}

// The JSON is a sanity check against the bundled grid: present fields must match, absent ones fall back.
export function normalizeMeta(json) {
  const source = json && typeof json === 'object' ? json : {};
  const expected = TERRAIN_EXPECTED;
  const bounds = readBounds(source.bounds === undefined ? expected.bounds : source.bounds);
  if (!bounds.every((n, i) => Math.abs(n - expected.bounds[i]) < 1e-6)) {
    throw new TerrainDataError('meta', 'Terrain bounds do not match the bundled Hunza grid.');
  }
  ['width', 'height', 'minElevation', 'maxElevation'].forEach((key) => {
    if (source[key] !== undefined && source[key] !== expected[key]) {
      throw new TerrainDataError('meta', `Terrain metadata field ${key} does not match the bundled grid.`);
    }
  });
  return {
    bounds,
    width: expected.width,
    height: expected.height,
    minElevation: expected.minElevation,
    maxElevation: expected.maxElevation,
  };
}

// Decodes unsigned little-endian metres, north-to-south rows. Validates length and range.
export function decodeElevation(buffer, meta = TERRAIN_EXPECTED) {
  const { width, height } = meta;
  let view;
  if (ArrayBuffer.isView(buffer)) view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  else if (Object.prototype.toString.call(buffer) === '[object ArrayBuffer]') view = new DataView(buffer);
  else throw new TerrainDataError('type', 'Elevation data must be an ArrayBuffer.');
  const expectedBytes = width * height * 2;
  if (view.byteLength !== expectedBytes) {
    throw new TerrainDataError('length', `Expected ${expectedBytes} bytes of elevation data, received ${view.byteLength}.`);
  }
  const count = width * height;
  const elevation = new Uint16Array(count);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const value = view.getUint16(i * 2, true);
    if (value > MAX_PLAUSIBLE_ELEVATION_M) throw new TerrainDataError('range', `Elevation ${value} m is outside the plausible range.`);
    elevation[i] = value;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (min < meta.minElevation - RANGE_TOLERANCE_M || max > meta.maxElevation + RANGE_TOLERANCE_M) {
    throw new TerrainDataError('range', 'Elevation values fall outside the range declared for this grid.');
  }
  return { elevation, min, max };
}

async function fetchLocal(url, init, doFetch) {
  const response = await doFetch(url, init);
  if (!response || !response.ok) throw new TerrainDataError('http', `Request failed for ${url}.`);
  if (response.url && new URL(response.url).origin !== new URL(url).origin) {
    throw new TerrainDataError('remote', 'Terrain assets must be served from this origin.');
  }
  return response;
}

// Fetches the local metadata and elevation grid. Aborts with the supplied signal.
export async function loadTerrainData({ baseUrl, signal, fetchImpl } = {}) {
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : (url, init) => globalThis.fetch(url, init);
  const init = { signal, credentials: 'same-origin' };
  throwIfAborted(signal);
  const metaResponse = await fetchLocal(resolveAssetUrl(ASSET_NAMES.meta, baseUrl), init, doFetch);
  let json;
  try {
    json = await metaResponse.json();
  } catch (error) {
    throwIfAborted(signal);
    throw new TerrainDataError('meta', 'Terrain metadata is not valid JSON.');
  }
  throwIfAborted(signal);
  const meta = normalizeMeta(json);
  const dataResponse = await fetchLocal(resolveAssetUrl(ASSET_NAMES.elevation, baseUrl), init, doFetch);
  const buffer = await dataResponse.arrayBuffer();
  throwIfAborted(signal);
  const decoded = decodeElevation(buffer, meta);
  return { meta, elevation: decoded.elevation };
}

// Real-world footprint from the bounds: east-west scales by the cosine of the mid latitude.
export function terrainDimensions(bounds, width, height) {
  const [west, south, east, north] = bounds;
  const midLat = (south + north) / 2;
  const widthM = (east - west) * METRES_PER_DEGREE * Math.cos((midLat * Math.PI) / 180);
  const depthM = (north - south) * METRES_PER_DEGREE;
  return {
    widthM,
    depthM,
    midLat,
    spacingX: widthM / (width - 1),
    spacingZ: depthM / (height - 1),
    ratio: widthM / depthM,
  };
}

export function geoToGrid(lon, lat, bounds, width, height) {
  const [west, south, east, north] = bounds;
  const u = (lon - west) / (east - west);
  const v = (north - lat) / (north - south);
  return { col: u * (width - 1), row: v * (height - 1), inside: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
}

// Grid position to scene metres: north (row 0) is -z, east is +x.
export function gridToLocal(col, row, dims) {
  return { x: -dims.widthM / 2 + col * dims.spacingX, z: -dims.depthM / 2 + row * dims.spacingZ };
}

// Height of the rendered mesh surface (same diagonal split as the triangle indices).
export function sampleElevation(elevation, width, height, col, row) {
  const c = Math.min(Math.max(col, 0), width - 1);
  const r = Math.min(Math.max(row, 0), height - 1);
  const c0 = Math.min(Math.floor(c), width - 2);
  const r0 = Math.min(Math.floor(r), height - 2);
  const fx = c - c0;
  const fy = r - r0;
  const h00 = elevation[r0 * width + c0];
  const h10 = elevation[r0 * width + c0 + 1];
  const h01 = elevation[(r0 + 1) * width + c0];
  const h11 = elevation[(r0 + 1) * width + c0 + 1];
  if (fx + fy <= 1) return h00 + fx * (h10 - h00) + fy * (h01 - h00);
  return h11 + (1 - fx) * (h01 - h11) + (1 - fy) * (h10 - h11);
}

const RAMP = [
  [0, 75, 93, 74],
  [0.18, 124, 127, 92],
  [0.38, 165, 143, 107],
  [0.6, 185, 173, 160],
  [0.8, 220, 214, 204],
  [1, 251, 248, 241],
];

export function elevationColor(t) {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < RAMP.length; i += 1) {
    if (x <= RAMP[i][0]) {
      const a = RAMP[i - 1];
      const b = RAMP[i];
      const k = (x - a[0]) / (b[0] - a[0]);
      return [1, 2, 3].map((j) => (a[j] + (b[j] - a[j]) * k) / 255);
    }
  }
  return [251 / 255, 248 / 255, 241 / 255];
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

// Builds real triangles from the elevation grid. Pure: no three.js objects and no WebGL.
export function buildTerrainMesh(elevation, meta = TERRAIN_EXPECTED, options = {}) {
  const { width, height, bounds } = meta;
  const count = width * height;
  if (width < 2 || height < 2) throw new TerrainDataError('meta', 'Terrain grid must be at least 2 x 2.');
  if (!elevation || elevation.length !== count) throw new TerrainDataError('length', 'Elevation grid does not match the declared size.');
  const vex = Number.isFinite(options.verticalExaggeration) ? options.verticalExaggeration : VERTICAL_EXAGGERATION;
  const dims = terrainDimensions(bounds, width, height);

  let min = Infinity;
  let max = -Infinity;
  let minIndex = 0;
  let maxIndex = 0;
  for (let i = 0; i < count; i += 1) {
    const value = elevation[i];
    if (value < min) {
      min = value;
      minIndex = i;
    }
    if (value > max) {
      max = value;
      maxIndex = i;
    }
  }
  const span = Math.max(1, max - min);

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let r = 0; r < height; r += 1) {
    const r0 = Math.max(0, r - 1);
    const r1 = Math.min(height - 1, r + 1);
    for (let c = 0; c < width; c += 1) {
      const c0 = Math.max(0, c - 1);
      const c1 = Math.min(width - 1, c + 1);
      const i = r * width + c;
      const o = i * 3;
      positions[o] = -dims.widthM / 2 + c * dims.spacingX;
      positions[o + 1] = elevation[i] * vex;
      positions[o + 2] = -dims.depthM / 2 + r * dims.spacingZ;
      const dx = ((elevation[r * width + c1] - elevation[r * width + c0]) * vex) / ((c1 - c0) * dims.spacingX);
      const dz = ((elevation[r1 * width + c] - elevation[r0 * width + c]) * vex) / ((r1 - r0) * dims.spacingZ);
      const length = Math.hypot(dx, 1, dz);
      normals[o] = -dx / length;
      normals[o + 1] = 1 / length;
      normals[o + 2] = -dz / length;
      const rgb = elevationColor((elevation[i] - min) / span);
      colors[o] = srgbToLinear(rgb[0]);
      colors[o + 1] = srgbToLinear(rgb[1]);
      colors[o + 2] = srgbToLinear(rgb[2]);
    }
  }

  const IndexArray = count <= 65535 ? Uint16Array : Uint32Array;
  const indices = new IndexArray((width - 1) * (height - 1) * 6);
  let k = 0;
  for (let r = 0; r < height - 1; r += 1) {
    for (let c = 0; c < width - 1; c += 1) {
      const a = r * width + c;
      const b = a + 1;
      const d = a + width;
      const e = d + 1;
      indices[k] = a;
      indices[k + 1] = d;
      indices[k + 2] = b;
      indices[k + 3] = b;
      indices[k + 4] = d;
      indices[k + 5] = e;
      k += 6;
    }
  }

  const describe = (index) => {
    const col = index % width;
    const row = Math.floor(index / width);
    return {
      col,
      row,
      elevation: elevation[index],
      lon: bounds[0] + (col / (width - 1)) * (bounds[2] - bounds[0]),
      lat: bounds[3] - (row / (height - 1)) * (bounds[3] - bounds[1]),
      position: { x: positions[index * 3], y: positions[index * 3 + 1], z: positions[index * 3 + 2] },
    };
  };

  return {
    positions,
    normals,
    colors,
    indices,
    dims,
    stats: {
      vertexCount: count,
      triangleCount: indices.length / 3,
      minElevation: min,
      maxElevation: max,
      verticalExaggeration: vex,
      peak: describe(maxIndex),
      low: describe(minIndex),
    },
  };
}

// Marker for the one known locator. Same grid point, same surface height as the mesh. Null when
// the coordinates fall outside the bundled bounds (nothing is invented).
export function buildLocatorMarker(elevation, meta, dims, locator, verticalExaggeration = VERTICAL_EXAGGERATION) {
  if (!locator || !Number.isFinite(locator.lat) || !Number.isFinite(locator.lon)) return null;
  const grid = geoToGrid(locator.lon, locator.lat, meta.bounds, meta.width, meta.height);
  if (!grid.inside) return null;
  const metres = sampleElevation(elevation, meta.width, meta.height, grid.col, grid.row);
  const local = gridToLocal(grid.col, grid.row, dims);
  return {
    lat: locator.lat,
    lon: locator.lon,
    col: grid.col,
    row: grid.row,
    elevation: metres,
    position: { x: local.x, y: metres * verticalExaggeration, z: local.z },
  };
}

// Line-of-sight test against the mesh surface, used to dim pins hidden behind relief.
export function isOccluded({ elevation, meta, dims, camera, point, verticalExaggeration = VERTICAL_EXAGGERATION, steps = 96, margin = 20 }) {
  const { width, height } = meta;
  for (let i = 1; i < steps; i += 1) {
    const t = (i / steps) * 0.985;
    const x = camera.x + (point.x - camera.x) * t;
    const y = camera.y + (point.y - camera.y) * t;
    const z = camera.z + (point.z - camera.z) * t;
    const col = (x + dims.widthM / 2) / dims.spacingX;
    const row = (z + dims.depthM / 2) / dims.spacingZ;
    if (col >= 0 && row >= 0 && col <= width - 1 && row <= height - 1) {
      const ground = sampleElevation(elevation, width, height, col, row) * verticalExaggeration;
      if (ground > y + margin) return true;
    }
  }
  return false;
}

export function clampPixelRatio(value) {
  const ratio = Number(value);
  return Number.isFinite(ratio) && ratio > 0 ? Math.min(ratio, MAX_PIXEL_RATIO) : 1;
}

export function normalizeHeading(degrees) {
  const wrapped = degrees % 360;
  return (wrapped < 0 ? wrapped + 360 : wrapped) + 0;
}

function clampZoom(value) {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 10000) / 10000));
}

// Button-driven view state. No pointer, wheel or touch listeners, so nothing can hijack scroll.
export function createViewControls({ onChange } = {}) {
  let listener = typeof onChange === 'function' ? onChange : null;
  let disposed = false;
  let heading = 0;
  let zoom = 1;
  const emit = () => {
    if (!disposed && listener) listener({ heading, zoom });
  };
  return {
    getState: () => ({ heading, zoom }),
    rotate(direction) {
      if (disposed) return;
      heading = normalizeHeading(heading + (direction < 0 ? -HEADING_STEP_DEG : HEADING_STEP_DEG));
      emit();
    },
    zoomBy(direction) {
      if (disposed) return;
      zoom = clampZoom(zoom * (direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP));
      emit();
    },
    reset() {
      if (disposed) return;
      heading = 0;
      zoom = 1;
      emit();
    },
    dispose() {
      disposed = true;
      listener = null;
    },
  };
}

// Oblique camera. Heading is the compass bearing of the view direction (0 looks north).
export function computeCameraPose({ dims, aspect = 1.6, heading = 0, zoom = 1, centerY = 0, reliefM = 0, pitchDeg = PITCH_DEG, fovDeg = FOV_DEG }) {
  const safeAspect = Math.max(0.2, Number.isFinite(aspect) ? aspect : 1);
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  const pitch = (pitchDeg * Math.PI) / 180;
  const diag = Math.hypot(dims.widthM, dims.depthM);
  const halfWide = diag * 0.42;
  const halfTall = 0.5 * (diag * 0.8 * Math.sin(pitch) + reliefM * Math.cos(pitch));
  const fit = Math.max(halfWide / (tanHalf * safeAspect), halfTall / tanHalf);
  const distance = fit * zoom;
  const theta = (-heading * Math.PI) / 180;
  const flat = distance * Math.cos(pitch);
  return {
    target: { x: 0, y: centerY, z: 0 },
    position: { x: Math.sin(theta) * flat, y: centerY + Math.sin(pitch) * distance, z: Math.cos(theta) * flat },
    distance,
    near: Math.max(50, distance * 0.02),
    far: distance + diag * 2,
  };
}

// Loads local data, builds the scene and renders on demand. Rejects (after cleaning up) on any failure.
export async function mountTerrain(options) {
  const {
    container,
    baseUrl,
    signal,
    locator,
    label,
    onProject,
    onView,
    onContextLost,
    onContextRestored,
    onError,
    fetchImpl,
    restoreTimeoutMs = 4000,
  } = options || {};
  if (!container) throw new TerrainDataError('container', 'A container element is required.');
  throwIfAborted(signal);
  const { meta, elevation } = await loadTerrainData({ baseUrl, signal, fetchImpl });
  throwIfAborted(signal);

  const mesh = buildTerrainMesh(elevation, meta);
  const { dims } = mesh;
  const vex = mesh.stats.verticalExaggeration;
  const marker = locator ? buildLocatorMarker(elevation, meta, dims, locator, vex) : null;
  const pins = [];
  if (marker) pins.push({ id: 'locator', ...marker.position });
  pins.push({ id: 'peak', ...mesh.stats.peak.position });
  pins.push({ id: 'low', ...mesh.stats.low.position });
  const centerY = ((mesh.stats.minElevation + mesh.stats.maxElevation) / 2) * vex;
  const reliefM = (mesh.stats.maxElevation - mesh.stats.minElevation) * vex;
  const diag = Math.hypot(dims.widthM, dims.depthM);

  const publicStats = {
    minElevation: mesh.stats.minElevation,
    maxElevation: mesh.stats.maxElevation,
    verticalExaggeration: vex,
    vertexCount: mesh.stats.vertexCount,
    triangleCount: mesh.stats.triangleCount,
    footprint: { widthM: dims.widthM, depthM: dims.depthM },
    spacing: { x: dims.spacingX, z: dims.spacingZ },
    peak: { elevation: mesh.stats.peak.elevation, lat: mesh.stats.peak.lat, lon: mesh.stats.peak.lon },
    low: { elevation: mesh.stats.low.elevation, lat: mesh.stats.low.lat, lon: mesh.stats.low.lon },
    locator: marker ? { lat: marker.lat, lon: marker.lon, elevation: marker.elevation } : null,
  };

  const scene = new Scene();
  scene.background = new Color('#101B20');
  const camera = new PerspectiveCamera(FOV_DEG, 1, 100, 200000);
  const projected = new Vector3();
  const view = { heading: 0, zoom: 1 };
  let width = 1;
  let height = 1;
  let disposed = false;
  let lost = false;
  let frame = 0;
  let restoreTimer = 0;
  let observer = null;
  let controls = null;
  let renderer = null;
  let canvas = null;
  let geometry = null;
  let material = null;

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    clearTimeout(restoreTimer);
    if (signal) signal.removeEventListener('abort', dispose);
    window.removeEventListener('resize', resize);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (canvas) {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    }
    if (controls) controls.dispose();
    scene.clear();
    if (geometry) geometry.dispose();
    if (material) material.dispose();
    if (renderer) {
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch (error) {
        // The context is already gone.
      }
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
  }

  function currentPose() {
    return computeCameraPose({ dims, aspect: width / height, heading: view.heading, zoom: view.zoom, centerY, reliefM });
  }

  function emitView() {
    if (onView) onView({ heading: view.heading, zoom: view.zoom, distance: currentPose().distance });
  }

  function project() {
    if (!onProject) return;
    camera.updateMatrixWorld();
    const points = pins.map((pin) => {
      projected.set(pin.x, pin.y, pin.z).project(camera);
      const visible = projected.z > -1 && projected.z < 1 && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1;
      return {
        id: pin.id,
        x: ((projected.x + 1) / 2) * width,
        y: ((1 - projected.y) / 2) * height,
        visible,
        occluded: visible ? isOccluded({ elevation, meta, dims, camera: camera.position, point: pin, verticalExaggeration: vex }) : false,
      };
    });
    onProject(points);
  }

  function draw() {
    frame = 0;
    if (disposed || lost) return;
    try {
      const pose = currentPose();
      camera.aspect = width / height;
      camera.near = pose.near;
      camera.far = pose.far;
      camera.updateProjectionMatrix();
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      renderer.render(scene, camera);
      project();
    } catch (error) {
      if (onError) onError(error);
    }
  }

  // Render on demand: one frame is scheduled per change, never a continuous loop.
  function requestRender() {
    if (disposed || lost || frame) return;
    frame = requestAnimationFrame(draw);
  }

  function resize() {
    if (disposed || !renderer) return;
    const box = container.getBoundingClientRect();
    width = Math.max(1, Math.round(box.width || container.clientWidth || 1));
    height = Math.max(1, Math.round(box.height || container.clientHeight || 1));
    renderer.setPixelRatio(clampPixelRatio(window.devicePixelRatio));
    renderer.setSize(width, height, false);
    emitView();
    requestRender();
  }

  function onLost(event) {
    event.preventDefault();
    if (disposed) return;
    lost = true;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (onContextLost) onContextLost();
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(() => {
      if (!disposed && lost && onError) onError(new TerrainDataError('context-lost', 'The graphics context was not restored.'));
    }, restoreTimeoutMs);
  }

  function onRestored() {
    if (disposed) return;
    lost = false;
    clearTimeout(restoreTimer);
    resize();
    if (onContextRestored) onContextRestored();
    requestRender();
  }

  try {
    try {
      renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (error) {
      throw new TerrainDataError('webgl', 'WebGL is not available on this device.');
    }
    canvas = renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label || 'Interactive 3D terrain model of the Hunza area');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
    geometry.setAttribute('color', new BufferAttribute(mesh.colors, 3));
    geometry.setIndex(new BufferAttribute(mesh.indices, 1));
    geometry.computeBoundingSphere();
    material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    scene.add(new Mesh(geometry, material));
    scene.add(new HemisphereLight('#dfe9e6', '#2b3430', 1.1));
    const sun = new DirectionalLight('#fff0d4', 2.4);
    sun.position.set(-0.6 * diag, 0.5 * diag, 0.7 * diag);
    scene.add(sun);

    controls = createViewControls({
      onChange: (state) => {
        view.heading = state.heading;
        view.zoom = state.zoom;
        emitView();
        requestRender();
      },
    });

    container.appendChild(canvas);
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(() => resize());
      observer.observe(container);
    }
    window.addEventListener('resize', resize);
    resize();

    if (signal) {
      if (signal.aborted) throw abortError();
      signal.addEventListener('abort', dispose, { once: true });
    }
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    stats: publicStats,
    rotateLeft: () => controls.rotate(-1),
    rotateRight: () => controls.rotate(1),
    zoomIn: () => controls.zoomBy(1),
    zoomOut: () => controls.zoomBy(-1),
    reset: () => controls.reset(),
    refresh: requestRender,
    dispose,
  };
}
