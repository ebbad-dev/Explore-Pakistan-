// The homepage "Indus line": a flight over real Pakistan, from the Arabian Sea to the Khunjerab Pass, driven by scroll.
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LOW_RUN, buildTimeline, sampleTimeline, easeInOut, DIVE_OPEN } from './indusTimeline.js';
import { buildLandmark, landmarkExtras } from './indusLandmarks.js';
import { buildRoads, ROADS } from './indusRoads.js';
import { facadeMaterial } from './indusMaterials.js';
import { CLOUD_COVER_GLSL, CLOUD_WIND, bakeCloudCover, makeCloudUniforms, setCloudCover, addCloudShadows, makeCloudLayer } from './indusClouds.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SUN_DIR, installAir, skyMaterial, foliageMaterial } from './indusAir.js';
import { makeGlow } from './indusGlow.js';
import { lakeMaterial, buildBoat, cascadeMaterial, mistTexture, smoothXZ, BOAT_COUNT } from './indusWater.js';

const ASSETS = '/terrain/indus/';
const LAT0 = 30;
const LNG0 = 70.5;
const KM_LNG = 96;
const KM_LAT = 111;
const V = 0.0022; // scene units per metre of height (2.2x exaggeration)
const BOARD = '#F2C200';

const toXZ = (lat, lng) => [(lng - LNG0) * KM_LNG, -(lat - LAT0) * KM_LAT];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const deg = Math.PI / 180;

// The camera's view of each station: which way it looks, then two shots.
const SHOTS = {
  karachi: { heading: 35, turn: 30, dist: 5.6, pitch: 16, eye: { dist: 1.55, h: 0.1, aim: 0.08, orbit: 34, lift: 2 } },
  'makli-thatta': { heading: 15, turn: 0, dist: 3.6, pitch: 17, eye: { dist: 1.25, h: 0.07, aim: 0.05, orbit: 36, lift: 1 } },
  'mohenjo-daro': { heading: 330, turn: -30, dist: 3.6, pitch: 18, eye: { dist: 1.3, h: 0.08, aim: 0.05, orbit: 34, lift: 1 } },
  // From the south-south-east: Minar-e-Pakistan (half a kilometre north) rises behind the mosque.
  lahore: { heading: 340, turn: 40, dist: 3.8, pitch: 15, eye: { dist: 1.75, h: 0.08, aim: 0.1, orbit: 30, lift: 2 } },
  islamabad: { heading: 355, turn: 0, dist: 4.2, pitch: 13, eye: { dist: 1.5, h: 0.07, aim: 0.14, orbit: 30, lift: 6 } },
  'fairy-meadows': { heading: 172, turn: 0, dist: 3.6, pitch: 12, eye: { dist: 0.86, h: 0.07, aim: 0.03, orbit: 30, lift: 13, zoom: 0.74 } }, // a wide lens: the cabins below, Nanga Parbat's summit 33 degrees up
  hunza: { heading: 38, turn: 35, dist: 3.6, pitch: 13, eye: { dist: 1.2, h: 0.07, aim: 0.09, orbit: 30, lift: 4 } }, // Baltit under Ultar Sar
  // The gate straddles the highway, which runs about 73/253 degrees through the pass: its axis is laid along the road
  khunjerab: { heading: 30, turn: -43, dist: 4.4, pitch: 13, eye: { dist: 1.2, h: 0.035, aim: 0.18, orbit: 34, lift: 5 } }, // low, so the gate and its flag stand up against the peaks
};
// Attabad Lake, formed by the 2010 landslide: its axis up the Hunza valley and a surface level that floods the pre-lake
const ATTABAD = { level: 2425, halfKm: 1.2, axis: [[36.299, 74.834], [36.31, 74.849], [36.322, 74.866], [36.336, 74.869], [36.35, 74.861], [36.366, 74.858], [36.384, 74.869], [36.402, 74.877]] };
// Summits that belong in a station's picture along with its landmark: [lat, lng, metres].
const VISTAS = { 'fairy-meadows': [35.2375, 74.5891, 8126] };
// Trees by station where the land-cover class alone would mislead: Hunza's green is orchards, not pine.
const ORCHARDS = new Set(['hunza']);
const TREELESS = new Set(['khunjerab']);
const PINES = new Set(['fairy-meadows']); // alpine meadow: its green is grass between pines, not fields
// How strongly green land reads as a patchwork of fields, and the field block size
const FIELDS = {
  karachi: [0.5, 0.2], 'makli-thatta': [0.85, 0.2], 'mohenjo-daro': [1, 0.25], lahore: [0.9, 0.2],
  islamabad: [0.6, 0.125], 'fairy-meadows': [0, 0.2], hunza: [0.85, 0.0625], khunjerab: [0, 0.2],
};
const K2 = [35.8808, 76.5155, 8611];
// Levelled sites (km): flat out to the first radius, blended into the land by the second; a third number raises the
// site that many metres above the ground around it.
const SITE_PADS = {
  karachi: [0.56, 0.9], 'makli-thatta': [0.82, 1.15], 'mohenjo-daro': [0.9, 1.3], lahore: [0.62, 1.0], islamabad: [0.62, 1.0],
  // The meadow itself is a terrace on the slope above the Raikot gorge: the cabins stand on it, not on a pillar.
  'fairy-meadows': [0.34, 0.66],
  // Baltit Fort stands on a spur above its village, which falls away into the valley's own slope.
  hunza: [0.24, 0.62, 40],
};

// Real route through the stations: main railway line to Islamabad, then the Karakoram Highway.
const VIA = {
  'makli-thatta': [], 'mohenjo-daro': [[25.4, 68.37], [26.25, 68.1]], lahore: [[27.7, 68.86], [29.4, 71.68], [30.2, 71.47], [31.1, 73.4]],
  islamabad: [[32.6, 73.4]], 'fairy-meadows': [[34.15, 73.21], [34.93, 72.87], [35.42, 74.1], [35.47, 74.45]],
  hunza: [[35.92, 74.31]], khunjerab: [[36.305, 74.76], [36.31, 74.849], [36.336, 74.869], [36.366, 74.858], [36.402, 74.877], [36.47, 74.89], [36.69, 74.82]],
};

// Files asked for before the ride mounts (by the page's head, see index.html, or by prefetchIndus): each is handed over
// once, then fetched normally; a failed early fetch is simply fetched again.
const early = new Map();
const quiet = (p) => { p.catch(() => {}); return p; };
const headStart = () => (typeof window !== 'undefined' && window.__epEarly) || null;
const takeEarly = (key) => {
  const own = early.get(key);
  if (own) { early.delete(key); return own; }
  const head = headStart();
  const got = head?.get(key);
  if (got) { head.delete(key); return got; }
  return null;
};
function fetchBlob(url) {
  const fresh = () => fetch(url).then((res) => { if (!res.ok) throw new Error(`terrain ${res.status}`); return res.blob(); });
  const ready = takeEarly(url);
  return ready ? ready.catch(fresh) : fresh();
}
// The list of files is always checked with the server: a copy cached from an older release would not name the newer files.
const fetchManifest = () => {
  const fresh = () => fetch(`${ASSETS}indus-terrain.json`, { cache: 'no-cache' }).then((r) => r.json());
  const ready = takeEarly('manifest');
  return ready ? ready.catch(fresh) : fresh();
};

/** Starts the downloads the ride waits on first (the manifest, base and patch terrain, the opening imagery), before it mounts. */
export function prefetchIndus() {
  if (early.size || typeof fetch !== 'function' || headStart()) return;
  const manifest = quiet(fetch(`${ASSETS}indus-terrain.json`, { cache: 'no-cache' }).then((r) => r.json()));
  early.set('manifest', manifest);
  manifest.then((m) => {
    const files = [m.height?.file, m.cover?.file, ...(m.patches || []).flatMap((p) => [p.heightFile, p.cover, p.classMap]), m.sat?.file];
    files.filter(Boolean).forEach((f) => { if (!early.has(ASSETS + f)) early.set(ASSETS + f, quiet(fetchBlob(ASSETS + f))); });
  }).catch(() => {});
}

async function loadPixels(url) {
  const bmp = await createImageBitmap(await fetchBlob(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width; canvas.height = bmp.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
  bmp.close?.();
  return { d, w: canvas.width, h: canvas.height };
}

async function loadHeightPng(url, offset) {
  const bmp = await createImageBitmap(await fetchBlob(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width; canvas.height = bmp.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
  const out = new Float32Array(bmp.width * bmp.height);
  for (let i = 0; i < out.length; i += 1) out[i] = d[i * 4] * 256 + d[i * 4 + 1] - offset;
  bmp.close?.();
  return { data: out, w: canvas.width, h: canvas.height };
}

// A grid sampled linearly in lng/lat; row 0 is the northern edge, samples at pixel centres.
function gridSampler(grid, b) {
  const { data, w, h } = grid;
  return (lat, lng) => {
    const fx = Math.min(w - 1.001, Math.max(0, ((lng - b.minLng) / (b.maxLng - b.minLng)) * w - 0.5));
    const fy = Math.min(h - 1.001, Math.max(0, ((b.maxLat - lat) / (b.maxLat - b.minLat)) * h - 0.5));
    const i = Math.floor(fx); const j = Math.floor(fy); const u = fx - i; const v = fy - j;
    const at = (ii, jj) => data[jj * w + ii];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

// A tileable 256x256 noise: R = height, G/B = its slope along u/v, A = a second, unrelated noise for colour.
function noiseTexture() {
  const N = 256;
  const fbm = (seed) => {
    const out = new Float32Array(N * N);
    let amp = 1;
    for (const period of [4, 8, 16, 32, 64]) {
      let s = (seed * 7919 + period * 104729) % 2147483647;
      const g = new Float32Array(period * period);
      for (let i = 0; i < g.length; i += 1) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
      const cell = N / period;
      for (let y = 0; y < N; y += 1) {
        const fy = y / cell; const j = Math.floor(fy); const v = fy - j; const sv = v * v * v * (v * (v * 6 - 15) + 10);
        const j0 = (j % period) * period; const j1 = ((j + 1) % period) * period;
        for (let x = 0; x < N; x += 1) {
          const fx = x / cell; const i = Math.floor(fx); const u = fx - i; const su = u * u * u * (u * (u * 6 - 15) + 10);
          const a = g[j0 + (i % period)]; const b = g[j0 + ((i + 1) % period)]; const c = g[j1 + (i % period)]; const d = g[j1 + ((i + 1) % period)];
          out[y * N + x] += amp * (a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv);
        }
      }
      amp *= 0.55;
    }
    let mn = Infinity; let mx = -Infinity;
    out.forEach((v) => { mn = Math.min(mn, v); mx = Math.max(mx, v); });
    return out.map((v) => (v - mn) / (mx - mn));
  };
  const h = fbm(1); const c = fbm(2);
  const data = new Uint8Array(N * N * 4);
  const clamp8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const k = y * N + x;
      const dx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) / 2;
      const dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) / 2;
      data[k * 4] = clamp8(h[k] * 255); data[k * 4 + 1] = clamp8(128 + dx * 8 * 255);
      data[k * 4 + 2] = clamp8(128 + dy * 8 * 255); data[k * 4 + 3] = clamp8(c[k] * 255);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// A phone's screen cannot show more than 2,048 texels across a texture, and its GPU shares the phone's memory:
// there the largest terrain images are drawn at that size. Desktops keep every image at full size.
const PHONE = typeof window !== 'undefined' && Math.min(window.screen?.width || 1e4, window.screen?.height || 1e4) < 600;
const LOW_MEMORY = typeof navigator !== 'undefined' && (navigator.deviceMemory || 8) <= 3;
const TEX_CAP = LOW_MEMORY ? 1536 : PHONE ? 2048 : Infinity;

// Every terrain image is decoded off the main thread, so its upload is a plain copy.
async function loadDataTexture(url, renderer, colorSpace = THREE.NoColorSpace) {
  let bmp = await createImageBitmap(await fetchBlob(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' });
  const cap = Math.min(TEX_CAP, renderer.capabilities.maxTextureSize || 4096);
  const big = Math.max(bmp.width, bmp.height);
  if (big > cap) {
    try {
      const k = cap / big;
      const small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' });
      bmp.close?.();
      bmp = small;
    } catch { /* drawn at full size */ }
  }
  const tex = new THREE.Texture(bmp);
  tex.flipY = false;
  tex.colorSpace = colorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}
const flatTexture = (r, g, b, a) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
};

// Direct sunlight is scaled by the baked cast shadow (tSun); sky light by the baked openness (tSky).
const LIGHTS_WITH_BAKED_SUN = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= tSun;',
);

// The ground.
function terrainMaterial(keep, map, patchTex, waterTex, shared, local) {
  const mat = new THREE.MeshLambertMaterial({
    map,
    polygonOffset: Boolean(patchTex),
    polygonOffsetFactor: patchTex ? -2 : 0,
    polygonOffsetUnits: patchTex ? -4 : 0,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPatch: { value: patchTex || null },
      uWater: { value: waterTex || null },
      uTime: shared.time,
      uSunW: shared.sun,
      uNoise: shared.noise,
      uLight: shared.light,
      uDetail: shared.detail,
      uPatchLight: local.light,
      uPatchDetail: local.detail,
      uSat: shared.sat,
      uSatOn: shared.satOn,
      uPatchSat: local.sat,
      uPatchSatOn: local.satOn,
      ...shared.clouds,
      uOrigin: { value: local.origin },
      uFields: { value: local.fields },
      uFieldSize: { value: local.fieldSize },
      uRoads: local.roads,
      uRoadsBox: local.roadsBox,
      uRoadsNear: local.roadsNear,
      uRoadsNearBox: local.roadsNearBox,
      uPad: { value: local.pad || null },
      uMeadow: { value: local.meadow || 0 },
    });
    if (patchTex) shader.defines = { ...(shader.defines || {}), PATCH: '' };
    if (local.clip) {
      shader.defines = { ...(shader.defines || {}), CLIP_PATCHES: local.clip.length };
      shader.uniforms.uClip = { value: local.clip };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 uvPatch;
        attribute float aEdge;
        attribute float aWater;
        varying vec2 vUvPatch;
        varying float vEdge;
        varying float vMetres;
        varying float vSlope;
        varying float vWaterA;
        varying vec3 vWorldP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUvPatch = uvPatch;
        vEdge = aEdge;
        vWaterA = aWater;
        vWorldP = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
        vMetres = position.y / ${V.toFixed(6)};
        vSlope = 1.0 - normal.y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uPatch;
        uniform sampler2D uWater;
        uniform sampler2D uNoise;
        uniform sampler2D uLight;
        uniform sampler2D uDetail;
        uniform sampler2D uPatchLight;
        uniform sampler2D uPatchDetail;
        uniform sampler2D uSat;
        uniform sampler2D uPatchSat;
        uniform float uSatOn;
        uniform float uPatchSatOn;
        uniform float uTime;
        uniform vec3 uSunW;
        uniform vec2 uOrigin;
        uniform float uFields;
        uniform float uFieldSize;
        uniform sampler2D uRoads;
        uniform vec4 uRoadsBox;
        uniform sampler2D uRoadsNear;
        uniform vec4 uRoadsNearBox;
        uniform vec4 uPad; // a levelled site: centre, then flat and blended radii (km)
        uniform float uMeadow;
        varying vec2 vUvPatch;
        varying float vEdge;
        varying float vMetres;
        varying float vSlope;
        varying float vWaterA;
        varying vec3 vWorldP;
        float hash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
        #ifdef CLIP_PATCHES
          uniform vec4 uClip[ CLIP_PATCHES ];
        #endif
        ${CLOUD_COVER_GLSL}`)
      .replace('#include <map_fragment>', `
        #ifdef CLIP_PATCHES
          // The country's cells along a patch's edge: only the part outside the patch is drawn.
          for ( int i = 0; i < CLIP_PATCHES; i ++ ) {
            vec4 r = uClip[ i ];
            if ( vWorldP.x > r.x && vWorldP.x < r.z && vWorldP.z > r.y && vWorldP.z < r.w ) discard;
          }
        #endif
        // Well inside a station patch its own maps cover the country's completely, so the country's are not read there.
        float wide = 1.0;
        #ifdef PATCH
          wide = step( vEdge * uPatchSatOn, 0.998 );
        #endif
        vec4 sampledDiffuseColor = vec4( 1.0 );
        if ( wide > 0.5 ) sampledDiffuseColor = texture2D( map, vMapUv );
        #ifdef PATCH
          sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, texture2D( uPatch, vUvPatch ).rgb, vEdge );
        #endif
        vec3 cover = sampledDiffuseColor.rgb;
        // The ground's true colour, from the Sentinel-2 mosaic (the station's own 20 m image inside a patch),
        // with the sea depth in its alpha. The land-cover palette stays the map of what each place is.
        vec4 satB = vec4( 0.0 );
        if ( wide > 0.5 ) satB = texture2D( uSat, vMapUv );
        vec3 albedo = mix( cover, satB.rgb, uSatOn );
        float seaD = ( 1.0 - satB.a ) * uSatOn; // alpha is stored inverted: opaque land
        float satK = uSatOn;
        #ifdef PATCH
          vec4 satP = texture2D( uPatchSat, vUvPatch );
          float pk = vEdge * uPatchSatOn;
          albedo = mix( albedo, satP.rgb, pk );
          seaD = mix( seaD, 1.0 - satP.a, pk );
          satK = max( satK, pk );
        #endif
        float seaM = seaD * seaD * 200.0; // metres below sea level
        // Water: the sea (to the fine coastline once the imagery is in) and, inside a station patch, the
        // rivers and lakes of the land-cover map.
        float wMask = mix( vWaterA, smoothstep( 0.035, 0.11, seaD ), uSatOn );
        #ifdef PATCH
          wMask = max( wMask, smoothstep( 0.3, 0.7, texture2D( uWater, vUvPatch ).a ) * vEdge );
        #endif
        float land = 1.0 - wMask;

        // Relief: the mesh's normal, then the wide map's ~670 m relief, then the station's 30 m relief.
        vec3 tN = normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz );
        vec3 meshN = tN;
        vec4 dWide = texture2D( uDetail, vMapUv );
        tN = normalize( mix( tN, dWide.xyz * 2.0 - 1.0, 0.85 ) );
        float cav = dWide.a;
        vec2 baked = vec2( 1.0 );
        if ( wide > 0.5 ) baked = texture2D( uLight, vMapUv ).rg;
        #ifdef PATCH
          vec4 dNear = texture2D( uPatchDetail, vUvPatch );
          vec3 nNear = dNear.xyz * 2.0 - 1.0;
          // On the flat plains the radar data's "relief" is mostly buildings and noise: use it lightly there.
          tN = normalize( mix( tN, nNear, vEdge * mix( 0.35, 0.92, smoothstep( 0.03, 0.16, 1.0 - nNear.y ) ) ) );
          cav = mix( cav, dNear.a, vEdge );
          baked = mix( baked, texture2D( uPatchLight, vUvPatch ).rg, vEdge );
          // A levelled site is no longer the slope its relief and shade were measured from: it takes the level ground's.
          float padK = 1.0 - smoothstep( uPad.z * 0.8, uPad.w, distance( vWorldP.xz, uPad.xy ) );
          tN = normalize( mix( tN, meshN, padK * 0.85 ) );
          cav = mix( cav, 0.52, padK * 0.7 );
          baked = max( baked, vec2( padK * 0.95 ) );
        #endif

        // Grain at four scales, each turned so the tiles never line up. Scales and (rational) rotations are
        // chosen so that every layer repeats exactly on a 10 km grid: each patch measures from its own
        // origin on that grid (for precision far from the map centre) yet matches the wide map at its edge.
        vec2 wp = vWorldP.xz - uOrigin;
        const mat2 R1 = mat2( 0.6, 0.8, -0.8, 0.6 );
        const mat2 R2 = mat2( 0.384615, -0.923077, 0.923077, 0.384615 );
        const mat2 R3 = mat2( -0.470588, 0.882353, -0.882353, -0.470588 );
        vec4 nA = texture2D( uNoise, wp * 0.3 );
        vec4 nB = texture2D( uNoise, R1 * wp * 2.0 );
        float vdist = length( vViewPosition );
        // Far off, a pixel is wider than the fine layers' whole repeat and they come to their average: not read there at all.
        vec4 nC = vec4( 0.5 ); vec4 nD = vec4( 0.5 );
        if ( vdist < 110.0 ) nC = texture2D( uNoise, R2 * wp * 6.5 );
        if ( vdist < 28.0 ) nD = texture2D( uNoise, R3 * wp * 25.5 );
        float macro = nA.a - 0.5;
        // The 500 m layer would show its repeat from high up: it fades out over the first ~10 km of view.
        float midK = 1.0 - smoothstep( 3.0, 12.0, vdist );

        // What the cover is, read from its painted colour.
        float minc = min( cover.r, min( cover.g, cover.b ) );
        float snow = smoothstep( 0.62, 0.78, minc ) * land;
        // With the imagery in, snow is where the photograph is white, high enough up to be snow and not salt.
        float minS = min( albedo.r, min( albedo.g, albedo.b ) );
        snow = mix( snow, smoothstep( 0.42, 0.58, minS + ( nA.r - 0.5 ) * 0.22 + ( nB.r - 0.5 ) * 0.16 * midK ) * smoothstep( 2500.0, 3700.0, vMetres + ( nA.r - 0.5 ) * 700.0 ) * land, satK );
        float green = smoothstep( 0.03, 0.09, cover.g - max( cover.r, cover.b ) ) * land;
        float forest = green * ( 1.0 - smoothstep( 0.24, 0.36, cover.g ) );
        float crops = green - forest;
        float bare = clamp( land - snow - green, 0.0, 1.0 );

        vec3 col = albedo;
        // Painted cover needs all the grain it can get; the photograph has its own, and from high up the
        // grain's few-kilometre repeat would show through it, so there it adds only the finest layer.
        float grainK = 1.0 - 0.8 * satK;
        col *= 1.0 + ( macro * 0.24 + ( nB.a - 0.5 ) * 0.16 * midK ) * grainK + ( nD.a - 0.5 ) * 0.1;
        col *= mix( vec3( 1.0 ), mix( vec3( 0.97, 1.0, 1.04 ), vec3( 1.05, 1.0, 0.92 ), clamp( 0.5 + macro * 1.6, 0.0, 1.0 ) ), grainK );

        #ifdef PATCH
          // Alpine meadow: deep summer grass in drifts of light and dark, with flowers scattered through it up close.
          float turf = uMeadow * smoothstep( 0.0, 0.55, padK + ( nB.r - 0.5 ) * 0.3 ) * land;
          vec3 grass = mix( vec3( 0.085, 0.17, 0.035 ), vec3( 0.2, 0.29, 0.07 ), smoothstep( 0.3, 0.72, nB.a * 0.55 + nC.r * 0.45 ) ) * ( 0.82 + nD.a * 0.36 );
          float bloom = smoothstep( 0.8, 0.88, nD.r ) * smoothstep( 0.45, 0.7, nC.a ) * ( 1.0 - smoothstep( 0.5, 1.8, vdist ) );
          grass = mix( grass, nC.b > 0.5 ? vec3( 0.75, 0.6, 0.12 ) : vec3( 0.72, 0.7, 0.78 ), bloom * 0.55 );
          col = mix( col, grass, turf );
          snow *= 1.0 - turf; bare *= 1.0 - turf;
        #endif

        // Bare rock where the ground is too steep to hold soil, snow or trees, banded with strata.
        float slope = 1.0 - tN.y;
        // Ribs and gullies down every steep face, the way water and avalanches cut them: the grain laid on the face itself,
        // drawn out downhill, in two sizes (some 400 m and 200 m across). Ribs stand bare; gullies lie dark and hold snow.
        // (Outside the stations the relief is measured over ~650 m and slopes come out gentler, so there it starts sooner.)
        float fineK = 0.0;
        #ifdef PATCH
          fineK = vEdge;
        #endif
        float steep = smoothstep( mix( 0.02, 0.1, fineK ), mix( 0.2, 0.34, fineK ), slope ) * land * smoothstep( 300.0, 900.0, vMetres );
        float rib = 0.5; vec2 ribG = vec2( 0.0 );
        if ( steep > 0.02 && vdist < 130.0 ) {
          float kx = smoothstep( 0.3, 0.7, tN.z * tN.z / max( tN.x * tN.x + tN.z * tN.z, 1e-4 ) );
          // They lean, branch and die out as they fall, never straight as combed hair.
          float lean = vWorldP.y * 0.07 + ( nB.r - 0.5 ) * 0.09 + ( nC.r - 0.5 ) * 0.025;
          vec2 ux = vec2( wp.x * 0.6 + lean, vWorldP.y * 0.115 ); vec2 uz = vec2( wp.y * 0.6 - lean, vWorldP.y * 0.115 + 0.37 );
          steep *= 0.35 + 0.95 * smoothstep( 0.3, 0.7, nA.a * 0.6 + nB.a * 0.4 );
          vec4 r1 = mix( texture2D( uNoise, uz ), texture2D( uNoise, ux ), kx );
          vec4 r2 = mix( texture2D( uNoise, uz * vec2( 2.0, 3.0 ) + 0.21 ), texture2D( uNoise, ux * vec2( 2.0, 3.0 ) + 0.21 ), kx );
          rib = mix( r1.r, r2.r, 0.38 );
          float tilt = ( r1.g - 0.5 ) + ( r2.g - 0.5 ) * 0.7;
          ribG = vec2( tilt * kx, tilt * ( 1.0 - kx ) ) * steep;
        }
        float strata = sin( vMetres * 0.021 + ( nB.r - 0.5 ) * 7.0 + ( nC.r - 0.5 ) * 2.5 );
        float cliff = smoothstep( 0.36, 0.6, slope + ( nC.r - 0.5 ) * 0.2 ) * land * step( 40.0, vMetres );
        vec3 rock = mix( vec3( 0.24, 0.19, 0.15 ), vec3( 0.29, 0.28, 0.27 ), smoothstep( 2200.0, 5200.0, vMetres + macro * 800.0 ) );
        rock *= ( 0.78 + nB.a * 0.3 + ( nC.a - 0.5 ) * 0.25 ) * ( 1.0 + strata * 0.09 );
        col *= 1.0 + strata * 0.05 * bare * smoothstep( 0.12, 0.32, slope );
        // On the photograph, cliffs keep the rock's real colour and only take the banding.
        rock = mix( rock, col * ( 0.86 + strata * 0.08 ) * ( 0.9 + ( nC.a - 0.5 ) * 0.25 ), 0.7 * satK );
        col = mix( col, rock, cliff * ( 1.0 - 0.5 * forest ) );
        // Snow slides off steep faces, but high up, ice and hanging glaciers plaster all but the sheerest
        // ribs: how steep a face can hold snow rises with altitude. Above ~4,800 m snow lies wherever it can
        // hold, whatever the summer photograph shows (its north faces sit in shadow and read as grey rock).
        float high = smoothstep( 4200.0, 6200.0, vMetres );
        float hold0 = mix( 0.4, 0.62, high );
        float holds = 1.0 - smoothstep( hold0, hold0 + 0.2, slope + ( nC.r - 0.5 ) * 0.06 + ( rib - 0.5 ) * 0.7 * steep );
        snow = max( snow * holds, smoothstep( 4300.0, 5000.0, vMetres + ( mix( nA.r, nB.r, midK * 0.6 ) - 0.5 ) * 900.0 ) * holds * land );
        // Snow or rock, not a grey wash between them; far off, where one pixel spans many snow patches, the
        // edge stays soft (sharpened there it breaks into halftone dots).
        snow = mix( smoothstep( 0.15, 0.85, snow ), snow, smoothstep( 6.0, 22.0, length( vViewPosition ) ) );
        // Sun-lit snow is white with a little warmth, its shaded side faintly blue; the grain only ripples it.
        vec3 snowCol = mix( vec3( 0.9, 0.93, 0.97 ), vec3( 0.97, 0.97, 0.95 ), smoothstep( 0.2, 0.7, dot( tN, normalize( uSunW ) ) ) );
        col = mix( col, snowCol * ( 0.96 + nC.r * 0.05 ), snow );
        // Within a few kilometres the photograph is stretched over many pixels: a fifth, 16 m grain (it too repeats on
        // the 10 km grid) carries the surface there, broken rock and scree on bare ground, wind-crust on snow.
        float closeE = 1.0 - smoothstep( 1.2, 4.5, length( vViewPosition ) );
        if ( closeE > 0.001 ) {
          vec4 nE = texture2D( uNoise, R1 * wp * 61.0 );
          float roughGround = clamp( bare + cliff, 0.0, 1.0 ) * ( 1.0 - snow );
          col *= 1.0 + ( ( nE.a - 0.5 ) * 0.22 + ( nD.a - 0.5 ) * 0.12 ) * roughGround * closeE;
          col *= 1.0 + ( nE.r - 0.5 ) * 0.07 * snow * closeE;
        }
        // Forest canopy: clumps and gaps.
        float canopy = smoothstep( 0.25, 0.75, nC.r ) * 0.6 + nD.r * 0.4;
        col = mix( col, col * ( 0.55 + canopy * 0.8 ), forest * ( 1.0 - cliff ) * mix( 1.0, 0.55, satK ) );
        // Fields: blocks split into strips of different crops, with darker bunds, fading out with distance.
        // Field sizes divide 10 km, so cells count from the same grid everywhere (uOrigin / uFieldSize is whole).
        // Holdings come in two sizes by district, so the patchwork never reads as one regular grid.
        float fsz = uFieldSize * ( nA.r > 0.55 ? 2.0 : 1.0 );
        vec2 fp = ( wp + vec2( nA.a, nB.a ) * 0.08 ) / fsz;
        vec2 fw = fwidth( fp );
        float fwm = max( fw.x, fw.y );
        float farmable = ( 1.0 - smoothstep( 2600.0, 3300.0, vMetres ) ) * ( 1.0 - smoothstep( 0.1, 0.24, slope ) );
        float fieldAmt = ( 1.0 - smoothstep( 0.05, 0.16, fwm ) ) * crops * uFields * farmable * mix( 1.0, 0.65, satK );
        if ( fieldAmt > 0.001 ) {
          vec2 cell = floor( fp ) + floor( uOrigin / fsz + 0.5 ); vec2 fr = fract( fp );
          float h1 = hash12( cell );
          float strips = 2.0 + floor( h1 * 4.0 );
          float along = h1 > 0.5 ? fr.x : fr.y;
          float sid = floor( along * strips );
          float h2 = hash12( cell + vec2( sid * 0.37, 7.1 ) );
          vec3 tint = h2 < 0.4 ? vec3( 0.74, 0.9, 0.68 ) : h2 < 0.62 ? vec3( 1.0 ) : h2 < 0.84 ? vec3( 1.32, 1.1, 0.6 ) : vec3( 1.06, 0.8, 0.6 );
          float e1 = min( min( fr.x, 1.0 - fr.x ), min( fr.y, 1.0 - fr.y ) );
          float e2 = abs( fract( along * strips + 0.5 ) - 0.5 ) / strips;
          float bund = 1.0 - smoothstep( 0.0, fwm * 1.2 + 0.012, min( e1, e2 ) );
          col = mix( col, col * tint * ( 1.0 - bund * 0.3 ) * ( 0.92 + nD.r * 0.16 ), fieldAmt );
        }
        // Open ground up close: damp and dry patches, tufts of dry grass and scattered stones.
        float closeC = 1.0 - smoothstep( 1.5, 6.0, vdist );
        float closeD = 1.0 - smoothstep( 0.4, 2.2, vdist );
        float open = bare * ( 1.0 - cliff ) * ( 1.0 - snow );
        float damp = smoothstep( 0.4, 0.75, nB.r * 0.6 + nA.r * 0.4 );
        col = mix( col, col * vec3( 0.76, 0.72, 0.68 ), open * damp * 0.5 * midK );
        float tuft = smoothstep( 0.6, 0.74, nC.a * 0.7 + nD.r * 0.3 ) * ( 1.0 - smoothstep( 1800.0, 4400.0, vMetres ) );
        col = mix( col, vec3( 0.16, 0.18, 0.07 ) * ( 0.75 + nD.a * 0.5 ), open * tuft * 0.5 * closeC );
        float stones = smoothstep( 0.8, 0.88, nD.a );
        col = mix( col, col * mix( 0.55, 1.25, nD.r ), open * stones * 0.65 * closeD );
        // Roads and parks, painted into the ground (premultiplied: their colour already carries coverage),
        // worn and patched a little by the grain. Ploughed roads carry no snow.
        float roadA = 0.0;
        #ifdef PATCH
          // The station's square, and inside it the sharper square round the landmark, eased into each
          // other over its last 3%. Both are read everywhere (no reads inside a branch) and masked.
          vec2 rUv = vec2( ( vWorldP.x - uRoadsBox.x ) / uRoadsBox.z, 1.0 - ( vWorldP.z - uRoadsBox.y ) / uRoadsBox.w );
          vec2 nUv = vec2( ( vWorldP.x - uRoadsNearBox.x ) / uRoadsNearBox.z, 1.0 - ( vWorldP.z - uRoadsNearBox.y ) / uRoadsNearBox.w );
          vec2 rIn = min( rUv, 1.0 - rUv ); vec2 nIn = min( nUv, 1.0 - nUv );
          vec4 rd = mix( texture2D( uRoads, rUv ), texture2D( uRoadsNear, nUv ), smoothstep( 0.0, 0.03, min( nIn.x, nIn.y ) ) );
          rd *= step( 0.0, min( rIn.x, rIn.y ) );
          roadA = rd.a * land;
          col = col * ( 1.0 - roadA ) + rd.rgb * land * ( 0.93 + nD.a * 0.1 + ( nB.a - 0.5 ) * 0.08 );
          snow *= 1.0 - roadA;
        #endif
        // Gullies darker, ridges lighter (only faintly under snow, which fills the gullies).
        col *= 1.0 + ( cav - 0.5 ) * mix( 0.55, 0.32, satK ) * land * ( 1.0 - 0.75 * snow );
        col *= 1.0 + ( rib - 0.5 ) * 0.95 * steep * ( 1.0 - 0.7 * snow );

        // Fine relief from the grain, strongest on rock, faint on snow and fields.
        float bumpK = land * clamp( 0.3 + 0.65 * bare * mix( 0.45, 1.0, smoothstep( 0.04, 0.3, slope ) ) + 0.4 * forest - 0.2 * crops - 0.3 * snow + 0.5 * cliff, 0.0, 1.2 ) * ( 1.0 - 0.85 * roadA );
        // Only below the 30 m data: the two finest layers, fading out with distance (where they would only
        // show their tiling) and varied in strength by the coarser layers so no repeat lines up.
        float aC = closeC * ( 0.45 + nB.a * 1.1 );
        float aD = closeD * ( 0.45 + nA.r * 1.1 );
        vec2 g = ( ( nC.gb - 0.5 ) * R2 * aC * 1.3 + ( nD.gb - 0.5 ) * R3 * aD ) * 1.6 * bumpK;
        g += ribG * 1.9 * ( 1.0 - 0.45 * snow );
        tN = normalize( tN - vec3( g.x, 0.0, g.y ) );

        float tSun = baked.r;
        // Micro-shadows: the grain's humps and clods shade the ground behind them from the low sun.
        if ( closeC * bumpK > 0.01 ) {
          vec2 sunH = normalize( uSunW.xz );
          float rise = uSunW.y / length( uSunW.xz );
          float ampC = 0.0104 * aC * bumpK;
          float occ = 0.0;
          for ( int i = 1; i <= 3; i ++ ) {
            float d = 0.006 * float( i * i );
            float h = texture2D( uNoise, R2 * ( wp + sunH * d ) * 6.5 ).r;
            occ = max( occ, ( h - nC.r ) * ampC - d * rise );
          }
          float ampD = 0.0025 * aD * bumpK;
          float hD = texture2D( uNoise, R3 * ( wp + sunH * 0.004 ) * 25.5 ).r;
          occ = max( occ, ( hD - nD.r ) * ampD - 0.004 * rise );
          tSun *= 1.0 - smoothstep( 0.0, 0.0035, occ ) * 0.85;
          tSun *= mix( 1.0, 0.82 + nC.r * 0.3, aC * bumpK * 0.6 );
        }
        float tSky = mix( 0.5, 1.0, baked.g ) * clamp( 0.72 + cav * 0.56, 0.0, 1.1 ) * mix( 1.0, 0.8 + nC.r * 0.35, closeC * bumpK * 0.5 );

        diffuseColor.rgb *= col;
        // The sea and the rivers. Swell and wind chop come from the grain scrolling with time; the grain is
        // mipmapped, so with distance the waves calm to a sheen rather than aliasing into stripes. Water takes
        // none of the land's relief, baked shade or radar noise: it lies flat and open to the sky.
        float inland = smoothstep( 2.0, 30.0, vMetres );
        if ( wMask > 0.001 ) {
          vec2 sw1 = R2 * wp * 2.6 + vec2( uTime * 0.021, uTime * 0.012 );
          vec2 sw2 = R3 * wp * 6.8 - vec2( uTime * 0.036, -uTime * 0.019 );
          vec2 wg = ( texture2D( uNoise, sw1 ).gb - 0.5 ) * R2 * 1.25 + ( texture2D( uNoise, sw2 ).gb - 0.5 ) * R3 * 0.85;
          vec3 wN = normalize( vec3( -wg.x, 1.0, -wg.y ) );
          // Deeper and lighter water in broad drifts and streaks laid down by the wind, drawn across the whole
          // map (so no repeat ever shows from high up); the shallows take the photograph's own turquoise and
          // silt, deepening to open blue over the first tens of metres; rivers run brown with silt.
          float tone = texture2D( uNoise, vMapUv * vec2( 9.0, 14.7 ) + vec2( uTime * 0.0004, 0.0 ) ).a * 0.65 + nA.a * 0.35;
          float streak = texture2D( uNoise, vec2( vMapUv.x * 40.0, vMapUv.y * 12.0 ) + vec2( 0.0, uTime * 0.0006 ) ).r;
          vec3 wc = mix( vec3( 0.045, 0.17, 0.26 ), vec3( 0.075, 0.26, 0.35 ), smoothstep( 0.3, 0.75, tone ) );
          wc *= 0.9 + streak * 0.2;
          float shallowN = 1.0 - smoothstep( 0.5, 1.0, wMask );
          float shallowS = 1.0 - smoothstep( 1.5, 38.0, seaM );
          vec3 shoal = mix( vec3( 0.12, 0.36, 0.38 ), albedo * vec3( 0.9, 1.0, 1.02 ), 0.55 );
          wc = mix( wc, vec3( 0.27, 0.34, 0.28 ), clamp( shallowN * ( 0.4 + 0.45 * nB.a ) * ( 1.0 - satK ) + inland * 0.55, 0.0, 0.85 ) );
          wc = mix( wc, shoal, shallowS * satK * ( 1.0 - inland ) * 0.85 );
          #ifdef PATCH
            // Surf where the sea meets the shore, broken into sets by the grain.
            float surf = smoothstep( 0.4, 0.95, 1.0 - abs( wMask - 0.5 ) * 2.0 ) * smoothstep( 0.42, 0.68, texture2D( uNoise, R3 * wp * 6.8 + vec2( uTime * 0.05, 0.0 ) ).r );
            wc = mix( wc, vec3( 0.86, 0.9, 0.9 ), surf * 0.65 * ( 1.0 - inland ) * closeC );
          #endif
          diffuseColor.rgb = mix( diffuseColor.rgb, wc, wMask );
          tN = normalize( mix( tN, wN, wMask ) );
          tSun = mix( tSun, 1.0, wMask );
          tSky = mix( tSky, 1.0, wMask );
        }
        // Shadows of the clouds overhead, cast along the sun (on the sea too: they dull its glitter).
        tSun *= cloudSun( vWorldP, normalize( uSunW ) );
      `)
      .replace('#include <normal_fragment_maps>', `
        normal = normalize( ( viewMatrix * vec4( tN, 0.0 ) ).xyz );
      `)
      .replace('#include <lights_fragment_begin>', LIGHTS_WITH_BAKED_SUN)
      .replace('#include <aomap_fragment>', `
        // Snow fills its own hollows with light, so they darken far less than bare ground's; but a face
        // turned from the sun still reads as shade, never as a patch of the sky behind it.
        reflectedLight.indirectDiffuse *= mix( tSky, max( tSky, 0.8 ), snow * 0.7 );
        // Light bounced off the sunlit slopes opposite fills the shaded side of a valley: warm off rock and
        // soil, cool and bright off snow (a shaded snow face reads blue-white, never beige).
        reflectedLight.indirectDiffuse += diffuseColor.rgb * mix( vec3( 0.34, 0.27, 0.2 ), vec3( 0.36, 0.38, 0.42 ), snow ) * ( 1.0 - tSun ) * ( 1.15 - baked.g ) * land;
        #include <aomap_fragment>
      `)
      .replace('#include <opaque_fragment>', `
        vec3 vd = normalize( cameraPosition - vWorldP );
        // Sun glinting off snowfields.
        float sheen = pow( max( dot( reflect( -vd, tN ), uSunW ), 0.0 ), 18.0 ) * snow * tSun;
        outgoingLight += vec3( 1.0, 0.97, 0.9 ) * sheen * 0.22;
        if ( wMask > 0.01 ) {
          // The sky in the water (Fresnel), and the sun's glitter: tight and bright up close, a broad soft
          // sheen far off, where one pixel spans many waves.
          float px = length( fwidth( vWorldP.xz ) );
          float rough = smoothstep( 0.003, 0.06, px );
          vec3 rw = reflect( -vd, tN );
          float fres = 0.02 + 0.98 * pow( 1.0 - clamp( dot( vd, tN ), 0.0, 1.0 ), 5.0 );
          vec3 skyRef = mix( vec3( 0.66, 0.75, 0.84 ), vec3( 0.4, 0.55, 0.74 ), clamp( rw.y * 1.6, 0.0, 1.0 ) );
          #ifdef USE_FOG
            skyRef = mix( skyRef, fogColor, 0.35 );
          #endif
          outgoingLight = mix( outgoingLight, skyRef, clamp( fres, 0.0, 1.0 ) * wMask * 0.8 );
          float glint = pow( max( dot( rw, uSunW ), 0.0 ), mix( 260.0, 16.0, rough ) ) * mix( 2.6, 0.45, rough );
          outgoingLight += vec3( 1.0, 0.94, 0.8 ) * glint * tSun * wMask;
        }
        #include <opaque_fragment>
      `);
  };
  mat.customProgramCacheKey = () => (patchTex ? 'indus-terrain-patch-4' : local.clip ? 'indus-terrain-edge-3' : 'indus-terrain-base-3');
  mat.userData.cloudShadows = true; // its own, above
  return keep(mat);
}

// Cloud puffs: camera-facing quads.
const PUFF = 7;
const CLOUD_VERT = /* glsl */`
  attribute vec4 aPuff;
  attribute vec2 aSeed;
  attribute float aFloor;
  uniform float uTime;
  uniform vec2 uWind;
  uniform mat4 uCamWorld;
  varying vec2 vUv;
  varying float vSeed;
  varying float vAlpha;
  varying float vDepth;
  varying float vLift;
  void main() {
    vUv = uv * 2.0 - 1.0;
    vSeed = aSeed.x;
    vec3 centre = aPuff.xyz + vec3( uWind.x, 0.0, uWind.y ) * uTime; // with the layer's wind
    vec4 cv = viewMatrix * vec4( centre, 1.0 );
    float s = aPuff.w;
    // Coming inside a puff it thins away instead of clipping at the lens.
    vAlpha = aSeed.y * smoothstep( s * 0.1, s * 0.7, -cv.z );
    vec3 p = cv.xyz + vec3( position.x * s, position.y * s * 0.62, 0.0 );
    vDepth = -p.z;
    // Height of this point of the quad above the ground under the puff, in fifths of its size: the base
    // melts away before it can meet a slope or the sea, never a cut edge. (Linear across the quad.)
    vLift = ( ( uCamWorld * vec4( p, 1.0 ) ).y - aFloor ) / ( s * 0.2 );
    gl_Position = projectionMatrix * vec4( p, 1.0 );
  }
`;
const CLOUD_FRAG = /* glsl */`
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform vec3 uSunView;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vSeed;
  varying float vAlpha;
  varying float vDepth;
  varying float vLift;
  void main() {
    vec2 p = vUv;
    vec2 o = vec2( vSeed * 17.3, vSeed * 9.1 );
    vec2 drift = vec2( uTime * 0.006, uTime * 0.0025 );
    float n1 = texture2D( uNoise, p * 0.32 + o + drift ).r;
    float n2 = texture2D( uNoise, p * 0.78 + o * 1.7 + n1 * 0.28 - drift ).r;
    float n3 = texture2D( uNoise, p * 1.9 + o * 2.3 + n2 * 0.2 + drift * 2.0 ).r;
    float billow = n1 * 0.5 + n2 * 0.33 + n3 * 0.17;
    // A cauliflower crown over a flatter base.
    float r = length( p * vec2( 1.0, p.y < 0.0 ? 1.55 : 1.0 ) );
    float dens = 1.0 - smoothstep( 0.18, 1.0, r + ( 0.52 - billow ) * 1.15 );
    float alpha = dens * vAlpha * uOpacity * smoothstep( 0.0, 1.0, vLift );
    if ( alpha < 0.003 ) discard;
    float bz = sqrt( max( 0.0, 1.0 - min( 1.0, r * r ) ) );
    vec3 n = normalize( vec3( p * 0.9 + ( vec2( n2, n3 ) - 0.5 ) * 1.0, bz + 0.2 ) );
    float lit = clamp( dot( n, uSunView ) * 0.55 + 0.5, 0.0, 1.0 );
    lit *= mix( 0.6, 1.0, smoothstep( -0.9, 0.45, p.y + ( billow - 0.5 ) * 0.7 ) );
    float rim = pow( 1.0 - dens, 2.0 ) * max( -uSunView.z, 0.0 ) * 1.3;
    vec3 col = mix( vec3( 0.5, 0.57, 0.7 ), vec3( 1.0, 0.975, 0.93 ), lit ) + vec3( 1.0, 0.9, 0.74 ) * rim;
    float fogF = smoothstep( uFogNear, uFogFar, vDepth );
    col = mix( col, uFogColor, fogF );
    gl_FragColor = vec4( col, alpha * ( 1.0 - fogF * 0.6 ) );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Drawn at twice the size it was laid out in, so the lettering stays crisp when the camera stops close to it.
function drawBoard(stop, maxAniso = 8) {
  const S = PHONE || LOW_MEMORY ? 1.5 : 2;
  const canvas = document.createElement('canvas');
  canvas.width = 1024 * S; canvas.height = 400 * S;
  // Kept in ordinary memory, as every canvas the ride draws a texture on: a GPU-backed canvas is wiped if the GPU
  // resets, and three.js would re-upload it blank (a black board) when the WebGL context comes back.
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.scale(S, S);
  g.fillStyle = '#111'; g.fillRect(0, 0, 1024, 400);
  g.fillStyle = BOARD; g.fillRect(22, 22, 980, 356);
  g.fillStyle = '#111';
  g.textAlign = 'center';
  g.direction = 'rtl';
  g.font = '600 72px "Noto Nastaliq Urdu", serif';
  if ('wordSpacing' in g) g.wordSpacing = '22px'; // Nastaliq words cascade into each other without it
  g.fillText(stop.urdu, 512, 128);
  if ('wordSpacing' in g) g.wordSpacing = '0px';
  g.direction = 'ltr';
  g.font = '900 136px "Big Shoulders Display", sans-serif';
  g.fillText(stop.name.toUpperCase(), 512, 278, 940);
  g.font = '800 40px "Big Shoulders Display", sans-serif';
  g.fillText(`HEIGHT ABOVE MEAN SEA LEVEL  ${stop.heightM.toLocaleString('en-PK')} M`, 512, 352, 900);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export async function mountIndusScene({ container, stops, onProgress, signal }) {
  // Honest loading progress for the page, 0 to 1: every file the scene fetches counts for 55%
  let filesTotal = 0; let filesDone = 0; let built = 0;
  const report = () => onProgress?.(Math.min(1, 0.55 * (filesTotal ? filesDone / filesTotal : 0) + 0.45 * built));
  const track = (p) => {
    filesTotal += 1;
    return Promise.resolve(p).finally(() => { filesDone += 1; report(); });
  };
  // A page that leaves before the world is built stops the build at the next step and frees what it made
  const checkAbort = () => {
    if (!signal?.aborted) return;
    disposables.forEach((d) => d.dispose?.());
    renderer.dispose();
    renderer.forceContextLoss?.();
    throw new DOMException('The ride was left before it was built.', 'AbortError');
  };
  const step = (f) => { checkAbort(); built = Math.max(built, f); report(); };
  // Between the long stretches of building, hand the main thread back for a moment
  const breathe = () => new Promise((r) => { setTimeout(r, 0); });
  // Shaders compile on the browser's own threads, so each finished stretch starts compiling while the next is built.
  // Each material gets its cloud shadows before its first compile, so no program is compiled twice.
  const shadeClouds = () => scene.traverse((o) => {
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach((m) => { if (m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) addCloudShadows(m, shared.clouds, atmos.uSun); });
  });
  const precompile = () => { shadeClouds(); renderer.compileAsync(scene, camera).catch(() => {}); };
  // Named marks on the page's performance timeline, so the build can be timed on any device.
  const mark = (n) => { try { performance.mark(`ep:${n}`); } catch { /* no timeline */ } };
  const stage = async (f) => { mark(`stage ${f}`); step(f); precompile(); await breathe(); checkAbort(); };
  installAir();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.CustomToneMapping; // the film curve in indusAir.js
  renderer.toneMappingExposure = 0.68;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Reading each shader's log waits for its compile to finish; the shipped shaders are checked in development.
  if (import.meta.env?.PROD) renderer.debug.checkShaderErrors = false;
  renderer.domElement.className = 'indus-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };

  // ---- Data ----
  const manifest = await track(fetchManifest());
  const [baseGrid, northGrid, baseTex, patchData] = await Promise.all([
    track(loadHeightPng(ASSETS + manifest.height.file, manifest.heightOffset)),
    track(loadHeightPng(ASSETS + manifest.north.file, manifest.heightOffset)),
    track(loadDataTexture(ASSETS + manifest.cover.file, renderer, THREE.SRGBColorSpace)),
    Promise.all(manifest.patches.map(async (p) => {
      const [grid, tex, cls] = await Promise.all([
        track(loadHeightPng(ASSETS + p.heightFile, manifest.heightOffset)),
        track(loadDataTexture(ASSETS + p.cover, renderer, THREE.SRGBColorSpace)),
        track(loadPixels(ASSETS + p.classMap)),
      ]);
      return { meta: p, grid, tex, cls };
    })),
  ]);
  keep(baseTex);
  mark('data');
  const B = manifest.bounds;
  const baseM = gridSampler(baseGrid, B);
  const patches = patchData.map(({ meta, grid, tex, cls }) => ({ ...meta, tex: keep(tex), sample: gridSampler(grid, meta.bounds), heights: grid, cls }));
  // Land-cover class at a point inside a patch (see manifest.classes), or -1 outside every patch.
  const classAt = (lat, lng) => {
    for (const p of patches) {
      const b = p.bounds;
      if (lat < b.minLat || lat > b.maxLat || lng < b.minLng || lng > b.maxLng) continue;
      const i = Math.min(p.cls.w - 1, Math.floor(((lng - b.minLng) / (b.maxLng - b.minLng)) * p.cls.w));
      const j = Math.min(p.cls.h - 1, Math.floor(((b.maxLat - lat) / (b.maxLat - b.minLat)) * p.cls.h));
      return p.cls.d[(j * p.cls.w + i) * 4];
    }
    return -1;
  };

  // Metres at a point, preferring the high-resolution patch, blended into the base towards its edge.
  const edgeOf = (p, lat, lng) => {
    const b = p.bounds;
    const ex = Math.min(lng - b.minLng, b.maxLng - lng) * KM_LNG;
    const ey = Math.min(lat - b.minLat, b.maxLat - lat) * KM_LAT;
    return Math.min(ex, ey) / 24;
  };
  // The mountains along the northern flight, at ~650 m where the country grid has 2 km: ridges, not blocks, on their skylines.
  // They fade back to the grid at the outer rim and along each patch's edge, so the pieces of ground still meet.
  const NORTH = manifest.north;
  const northM = gridSampler(northGrid, NORTH.bounds);
  const northPatches = patches.filter((p) => NORTH.stops.includes(p.id));
  const legs = NORTH.line.slice(1).map(([lng, lat], i) => {
    const ax = NORTH.line[i][0] * KM_LNG; const ay = NORTH.line[i][1] * KM_LAT; const dx = lng * KM_LNG - ax; const dy = lat * KM_LAT - ay;
    return { ax, ay, dx, dy, inv: 1 / (dx * dx + dy * dy) };
  });
  const offFlight = (lat, lng) => { // km from the line between the stops
    const x = lng * KM_LNG; const y = lat * KM_LAT; let best = Infinity;
    for (let i = 0; i < legs.length; i += 1) {
      const s = legs[i]; const px = x - s.ax; const py = y - s.ay;
      const t = Math.min(1, Math.max(0, (px * s.dx + py * s.dy) * s.inv));
      const ex = px - s.dx * t; const ey = py - s.dy * t; const d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  const edgeKm = (p, lat, lng) => { // km to a patch's edge, from either side of it
    const b = p.bounds;
    const ex = Math.max(b.minLng - lng, lng - b.maxLng) * KM_LNG; const ey = Math.max(b.minLat - lat, lat - b.maxLat) * KM_LAT;
    return Math.abs(ex > 0 && ey > 0 ? Math.hypot(ex, ey) : Math.max(ex, ey));
  };
  const groundM = (lat, lng) => {
    const base = baseM(lat, lng);
    const nb = NORTH.bounds;
    if (lat < nb.minLat || lat > nb.maxLat || lng < nb.minLng || lng > nb.maxLng) return base;
    let k = 1 - smooth(NORTH.reachKm - 9, NORTH.reachKm - 0.5, offFlight(lat, lng));
    for (const p of northPatches) if (k > 0) k *= smooth(0, 1.6, edgeKm(p, lat, lng));
    return k > 0 ? base + (northM(lat, lng) - base) * k : base;
  };
  const naturalAt = (lat, lng) => {
    for (const p of patches) {
      const e = edgeOf(p, lat, lng);
      if (e >= 0.22) return p.sample(lat, lng);
      if (e > 0) { const base = groundM(lat, lng); return base + (p.sample(lat, lng) - base) * smooth(0, 0.22, e); }
    }
    return groundM(lat, lng);
  };
  // Where a landmark stands on open ground its site is levelled, as a real one is
  const pads = stops.filter((s) => SITE_PADS[s.id]).map((s) => {
    const [cx, cz] = toXZ(s.coords.lat, s.coords.lng);
    const [rIn, rOut, raise = 0] = SITE_PADS[s.id];
    let sum = 0; let n = 0;
    for (let a = 0; a < 24; a += 1) for (const f of [0, 0.35, 0.7, 1]) {
      const x = cx + Math.cos((a / 24) * Math.PI * 2) * rIn * f; const z = cz + Math.sin((a / 24) * Math.PI * 2) * rIn * f;
      const m = naturalAt(-z / KM_LAT + LAT0, x / KM_LNG + LNG0);
      if (m >= -1) { sum += m; n += 1; }
    }
    return { id: s.id, cx, cz, rIn, rOut, level: (n ? Math.max(1, sum / n) : 1) + raise };
  });
  const metresAt = (lat, lng) => {
    const m = naturalAt(lat, lng);
    if (!pads.length || m < -1) return m; // the sea and rivers (the water mask's own test) stay where they are
    const x = (lng - LNG0) * KM_LNG; const z = -(lat - LAT0) * KM_LAT;
    for (const p of pads) {
      const d = Math.hypot(x - p.cx, z - p.cz);
      if (d < p.rOut) return p.level + (m - p.level) * smooth(p.rIn, p.rOut, d);
    }
    return m;
  };
  const heightAt = (x, z) => Math.max(0, metresAt(-z / KM_LAT + LAT0, x / KM_LNG + LNG0)) * V;

  // ---- Scene, sky, light ----
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.12, 6000);
  // Low sun from the south-east: long shadows that model every ridge.
  const sunDir = SUN_DIR.clone();
  const atmos = {
    uSun: { value: sunDir },
    uHorizon: { value: new THREE.Color(0xbfd3e6) },
  };
  const time = { value: 0 };
  const noise = { value: keep(noiseTexture()) };
  const cirrus = { value: 1 };
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(4000, 48, 24)), keep(skyMaterial({ horizon: atmos.uHorizon, noise, time, cirrus })));
  sky.frustumCulled = false;
  sky.renderOrder = 10; // after the solid world, so only the sky that shows is ever painted
  scene.add(sky);
  // Cool sky fill, warm sun: shade turns blue, sunlit faces glow.
  scene.add(new THREE.HemisphereLight(0xb4cbe6, 0xb59f7c, 1.2));
  const sunLight = new THREE.DirectionalLight(0xffe7c6, 3.0);
  sunLight.position.copy(sunDir).multiplyScalar(40);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left: -5.5, right: 5.5, top: 5.5, bottom: -5.5, near: 1, far: 90 });
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.012;
  let shadowSpan = 5.5; let shadowAge = 1e3; const shadowAt = new THREE.Vector3();
  scene.add(sunLight, sunLight.target);
  scene.fog = new THREE.Fog(atmos.uHorizon.value.clone(), 20, 400);

  // Baked light and relief stream in after the first frame
  const white = keep(flatTexture(255, 255, 255, 255));
  const flatUp = keep(flatTexture(128, 255, 128, 128));
  const noSat = keep(flatTexture(0, 0, 0, 0));
  const shared = {
    time, sun: atmos.uSun, noise,
    light: { value: white }, detail: { value: flatUp },
    sat: { value: noSat }, satOn: { value: 0 },
    // The coastal cloud layer (filled in once its field is baked, below): its shadows fall on the ground.
    clouds: makeCloudUniforms(time),
  };
  const terrainMat = (patchTex, waterTex, local) => terrainMaterial(keep, baseTex, patchTex, waterTex, shared, local);
  const lateLoads = [];
  const late = (file, slot, on = null) => {
    if (!file) return;
    // Imagery is colour (sRGB, decoded on the GPU); the baked maps are data.
    const space = on ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    lateLoads.push(track(loadDataTexture(ASSETS + file, renderer, space)).then((tex) => {
      slot.value = keep(tex);
      if (on) on.value = 1;
      // On the GPU now, while it is not yet in view, rather than in the frame that first shows it.
      try { renderer.initTexture(tex); } catch { /* uploaded at first use instead */ }
    }).catch(() => {}));
  };
  // The true-colour imagery first: the opening satellite view through the O is made of it.
  late(manifest.sat?.file, shared.sat, shared.satOn);
  late(manifest.light?.file, shared.light);
  late(manifest.detail?.file, shared.detail);
  // A soft water mask per patch from its land-cover classes (class 0 is water).
  const waterMask = (cls) => {
    const src = document.createElement('canvas');
    src.width = cls.w; src.height = cls.h;
    const sg = src.getContext('2d', { willReadFrequently: true });
    const img = sg.createImageData(cls.w, cls.h);
    for (let i = 0; i < cls.w * cls.h; i += 1) { img.data[i * 4 + 3] = cls.d[i * 4] === 0 ? 255 : 0; }
    sg.putImageData(img, 0, 0);
    const out = document.createElement('canvas');
    out.width = cls.w * 2; out.height = cls.h * 2;
    const og = out.getContext('2d', { willReadFrequently: true }); // survives a GPU reset (see drawBoard)
    og.filter = 'blur(1.6px)';
    og.drawImage(src, 0, 0, out.width, out.height);
    const tex = new THREE.CanvasTexture(out);
    tex.colorSpace = THREE.NoColorSpace;
    return keep(tex);
  };

  // ---- Base terrain: one vertex per 2 km sample; triangles fully under a patch are left out. ----
  const { w: GW, h: GH } = baseGrid;
  const pos = new Float32Array(GW * GH * 3);
  const uv = new Float32Array(GW * GH * 2);
  const water = new Float32Array(GW * GH);
  const latOf = (row) => B.maxLat - ((row + 0.5) / GH) * (B.maxLat - B.minLat);
  const lngOf = (col) => B.minLng + ((col + 0.5) / GW) * (B.maxLng - B.minLng);
  for (let j = 0; j < GH; j += 1) {
    for (let i = 0; i < GW; i += 1) {
      const k = j * GW + i;
      const lat = latOf(j); const lng = lngOf(i);
      const m = baseGrid.data[k];
      const [x, z] = toXZ(lat, lng);
      pos[k * 3] = x; pos[k * 3 + 1] = Math.max(0, m) * V; pos[k * 3 + 2] = z;
      uv[k * 2] = (i + 0.5) / GW; uv[k * 2 + 1] = 1 - (j + 0.5) / GH;
      water[k] = m < -1 ? 1 : 0;
    }
  }
  const covered = (lat, lng) => patches.some((p) => edgeOf(p, lat, lng) > 0.04);
  const index = [];
  for (let j = 0; j < GH - 1; j += 1) {
    for (let i = 0; i < GW - 1; i += 1) {
      if (covered(latOf(j + 0.5), lngOf(i + 0.5))) continue;
      const a = j * GW + i; const b = a + 1; const c = a + GW; const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const baseGeo = keep(new THREE.BufferGeometry());
  baseGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  baseGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  baseGeo.setAttribute('uvPatch', new THREE.BufferAttribute(new Float32Array(GW * GH * 2), 2));
  baseGeo.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(GW * GH), 1));
  baseGeo.setAttribute('aWater', new THREE.BufferAttribute(water, 1));
  baseGeo.setIndex(index);
  baseGeo.computeVertexNormals();
  const baseMat = terrainMat(null, null, { light: { value: white }, detail: { value: flatUp }, sat: { value: noSat }, satOn: { value: 0 }, origin: new THREE.Vector2(), fields: 1, fieldSize: 0.2, roads: { value: noSat }, roadsBox: { value: new THREE.Vector4(0, 0, 1, 1) }, roadsNear: { value: noSat }, roadsNearBox: { value: new THREE.Vector4(-1e5, -1e5, 1, 1) } });
  // The country is drawn in tiles that share one set of vertices, so the ones off screen are skipped.
  const TILE = 80; const COARSE = 4;
  const baseTiles = [];
  // Every piece of ground also keeps its triangles in the opposite order.
  const reversed = (geo) => {
    const g = keep(new THREE.BufferGeometry());
    Object.entries(geo.attributes).forEach(([name, attr]) => g.setAttribute(name, attr));
    const a = geo.index.array; const n = a.length / 3; const b = new a.constructor(a.length);
    for (let t = 0; t < n; t += 1) { const k = (n - 1 - t) * 3; b[t * 3] = a[k]; b[t * 3 + 1] = a[k + 1]; b[t * 3 + 2] = a[k + 2]; }
    g.setIndex(new THREE.BufferAttribute(b, 1));
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    if (!geo.boundingBox) geo.computeBoundingBox();
    g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;
    return g;
  };
  const groundOrders = []; // [mesh, north-first, south-first]
  // Each 2 x 3 km cell of the country against the station patches: clear of them, crossing an edge or wholly under one.
  const cellKind = new Uint8Array((GW - 1) * (GH - 1));
  for (let j = 0; j < GH - 1; j += 1) {
    const top = latOf(j); const bottom = latOf(j + 1);
    for (let i = 0; i < GW - 1; i += 1) {
      const west = lngOf(i); const east = lngOf(i + 1);
      let kind = 0;
      for (const p of patches) {
        const b = p.bounds;
        if (east <= b.minLng || west >= b.maxLng || top <= b.minLat || bottom >= b.maxLat) continue;
        if (west >= b.minLng && east <= b.maxLng && bottom >= b.minLat && top <= b.maxLat) { kind = 2; break; }
        kind = 1;
      }
      cellKind[j * (GW - 1) + i] = kind;
    }
  }
  // The finer ground along the northern flight takes these cells over: 3 where a cell is clear of every patch, 4 where it
  // crosses an edge. It is drawn in tiles, so only those in view cost anything.
  const FINE = 3; const FINE_TILE = 16;
  const fineCells = new Map();
  for (let j = NORTH.row; j < NORTH.row + NORTH.rows - 1; j += 1) {
    for (let i = NORTH.col; i < NORTH.col + NORTH.cols - 1; i += 1) {
      const c = j * (GW - 1) + i;
      if (cellKind[c] > 1 || offFlight(latOf(j + 0.5), lngOf(i + 0.5)) > NORTH.reachKm) continue;
      cellKind[c] = cellKind[c] === 1 ? 4 : 3;
      const tile = `${Math.floor(i / FINE_TILE)},${Math.floor(j / FINE_TILE)}`;
      if (!fineCells.has(tile)) fineCells.set(tile, []);
      fineCells.get(tile).push(i, j);
    }
  }
  const tileIndex = (i0, j0, i1, j1, s) => {
    const out = [];
    for (let j = j0; j < j1; j += s) {
      for (let i = i0; i < i1; i += s) {
        const jn = Math.min(j + s, j1); const iN = Math.min(i + s, i1);
        const kind = cellKind[Math.min(GH - 2, Math.floor((j + jn) / 2)) * (GW - 1) + Math.min(GW - 2, Math.floor((i + iN) / 2))];
        if (s === 1 ? kind !== 0 : kind === 2) continue;
        const a = j * GW + i; const b = j * GW + iN; const c = jn * GW + i; const d = jn * GW + iN;
        out.push(a, c, b, b, c, d);
      }
    }
    return out;
  };
  for (let j0 = 0; j0 < GH - 1; j0 += TILE) {
    for (let i0 = 0; i0 < GW - 1; i0 += TILE) {
      const j1 = Math.min(j0 + TILE, GH - 1); const i1 = Math.min(i0 + TILE, GW - 1);
      const fineIdx = tileIndex(i0, j0, i1, j1, 1);
      if (!fineIdx.length) continue;
      const box = new THREE.Box3(); const v = new THREE.Vector3();
      for (let j = j0; j <= j1; j += 1) for (let i = i0; i <= i1; i += 1) { const k = (j * GW + i) * 3; box.expandByPoint(v.set(pos[k], pos[k + 1], pos[k + 2])); }
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const make = (idx) => {
        const g = keep(new THREE.BufferGeometry());
        Object.entries(baseGeo.attributes).forEach(([name, attr]) => g.setAttribute(name, attr));
        g.setIndex(idx);
        g.boundingBox = box; g.boundingSphere = sphere;
        return g;
      };
      const fine = make(fineIdx);
      const coarse = make(tileIndex(i0, j0, i1, j1, COARSE));
      const fineS = reversed(fine); const coarseS = reversed(coarse);
      const mesh = new THREE.Mesh(fine, baseMat);
      // The ground's own shadows are baked; the live shadow map is kept for what stands on it.
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      scene.add(mesh);
      baseTiles.push({ mesh, fine: [fine, fineS], coarse: [coarse, coarseS], box });
    }
  }
  const fineTiles = [];
  const addFineGround = (edgeMat) => {
    const cols = NORTH.cols * FINE + 1; const rows = NORTH.rows * FINE + 1;
    const latAt = (gj) => latOf(NORTH.row + gj / FINE); const lngAt = (gi) => lngOf(NORTH.col + gi / FINE);
    const seen = new Float32Array(cols * rows).fill(NaN);
    const yAt = (gi, gj) => {
      const k = Math.min(rows - 1, Math.max(0, gj)) * cols + Math.min(cols - 1, Math.max(0, gi));
      if (Number.isNaN(seen[k])) seen[k] = Math.max(0, groundM(latAt(gj), lngAt(gi))) * V;
      return seen[k];
    };
    const [x0, z0] = toXZ(latAt(0), lngAt(0)); const [x1, z1] = toXZ(latAt(1), lngAt(1));
    const stepX = x1 - x0; const stepZ = z1 - z0;
    const ids = new Int32Array(cols * rows); const owner = new Int32Array(cols * rows); let tileNo = 0;
    const all = new THREE.Group();
    scene.add(all);
    fineCells.forEach((cells) => {
      tileNo += 1;
      const P = []; const N = []; const UV = [];
      const vert = (gi, gj) => {
        const key = gj * cols + gi;
        let id = ids[key];
        if (owner[key] !== tileNo) {
          id = P.length / 3; ids[key] = id; owner[key] = tileNo;
          const lat = latAt(gj); const lng = lngAt(gi);
          P.push(x0 + gi * stepX, yAt(gi, gj), z0 + gj * stepZ);
          const nx = (yAt(gi - 1, gj) - yAt(gi + 1, gj)) / (2 * stepX); const nz = (yAt(gi, gj - 1) - yAt(gi, gj + 1)) / (2 * stepZ);
          const l = Math.sqrt(nx * nx + 1 + nz * nz); N.push(nx / l, 1 / l, nz / l);
          UV.push((lng - B.minLng) / (B.maxLng - B.minLng), (lat - B.minLat) / (B.maxLat - B.minLat));
        }
        return id;
      };
      const clear = []; const crossing = [];
      for (let k = 0; k < cells.length; k += 2) {
        const out = cellKind[cells[k + 1] * (GW - 1) + cells[k]] === 4 ? crossing : clear;
        for (let v = 0; v < FINE; v += 1) for (let u = 0; u < FINE; u += 1) {
          const gi = (cells[k] - NORTH.col) * FINE + u; const gj = (cells[k + 1] - NORTH.row) * FINE + v;
          const a = vert(gi, gj); const b = vert(gi + 1, gj); const c = vert(gi, gj + 1); const d = vert(gi + 1, gj + 1);
          // Split along the shorter diagonal, so a ridge runs along an edge instead of being notched by it.
          if (Math.abs(P[a * 3 + 1] - P[d * 3 + 1]) < Math.abs(P[b * 3 + 1] - P[c * 3 + 1])) out.push(a, c, d, a, d, b); else out.push(a, c, b, b, c, d);
        }
      }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      g.setIndex([...clear, ...crossing]);
      if (clear.length) g.addGroup(0, clear.length, 0);
      if (crossing.length) g.addGroup(clear.length, crossing.length, 1);
      g.computeBoundingBox(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, [baseMat, edgeMat]);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.userData.ground = true;
      all.add(mesh);
      fineTiles.push({ mesh, box: g.boundingBox });
    });
  };
  {
    const idx = [];
    for (let j = 0; j < GH - 1; j += 1) {
      for (let i = 0; i < GW - 1; i += 1) {
        if (cellKind[j * (GW - 1) + i] !== 1) continue;
        const a = j * GW + i; const b = a + 1; const c = a + GW; const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    if (idx.length) {
      // Each patch's square in world x/z, drawn in 10 m so the ground overlaps its edge by a hair.
      const clip = patches.map((p) => {
        const [x0, z0] = toXZ(p.bounds.maxLat, p.bounds.minLng); const [x1, z1] = toXZ(p.bounds.minLat, p.bounds.maxLng);
        return new THREE.Vector4(Math.min(x0, x1) + 0.01, Math.min(z0, z1) + 0.01, Math.max(x0, x1) - 0.01, Math.max(z0, z1) - 0.01);
      });
      const g = keep(new THREE.BufferGeometry());
      Object.entries(baseGeo.attributes).forEach(([name, attr]) => g.setAttribute(name, attr));
      g.setIndex(idx);
      g.computeBoundingSphere = () => {}; // the shared vertices span the country; the edges are scattered across it
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
      const edgeMat = terrainMat(null, null, { light: { value: white }, detail: { value: flatUp }, sat: { value: noSat }, satOn: { value: 0 }, origin: new THREE.Vector2(), fields: 1, fieldSize: 0.2, roads: { value: noSat }, roadsBox: { value: new THREE.Vector4(0, 0, 1, 1) }, roadsNear: { value: noSat }, roadsNearBox: { value: new THREE.Vector4(-1e5, -1e5, 1, 1) }, clip });
      const edge = new THREE.Mesh(g, edgeMat);
      edge.receiveShadow = true;
      edge.castShadow = false;
      edge.frustumCulled = false;
      edge.userData.ground = true;
      scene.add(edge);
      addFineGround(edgeMat);
    }
  }

  await stage(0.04);
  // ---- Station patches ----
  const patchLocals = new Map();
  patches.forEach((p) => {
    const N = p.grid;
    const b = p.bounds;
    const P = new Float32Array(N * N * 3); const UVb = new Float32Array(N * N * 2); const UVp = new Float32Array(N * N * 2);
    const E = new Float32Array(N * N); const Wt = new Float32Array(N * N);
    for (let j = 0; j < N; j += 1) {
      for (let i = 0; i < N; i += 1) {
        const k = j * N + i;
        const lat = b.maxLat - (j / (N - 1)) * (b.maxLat - b.minLat);
        const lng = b.minLng + (i / (N - 1)) * (b.maxLng - b.minLng);
        const m = metresAt(lat, lng);
        const [x, z] = toXZ(lat, lng);
        P[k * 3] = x; P[k * 3 + 1] = Math.max(0, m) * V; P[k * 3 + 2] = z;
        UVb[k * 2] = (lng - B.minLng) / (B.maxLng - B.minLng); UVb[k * 2 + 1] = (lat - B.minLat) / (B.maxLat - B.minLat);
        UVp[k * 2] = i / (N - 1); UVp[k * 2 + 1] = 1 - j / (N - 1);
        E[k] = smooth(0, 0.22, edgeOf(p, lat, lng));
        Wt[k] = m < -1 ? 1 : 0;
      }
    }
    const geo = keep(new THREE.PlaneGeometry(1, 1, N - 1, N - 1));
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(UVb, 2));
    geo.setAttribute('uvPatch', new THREE.BufferAttribute(UVp, 2));
    geo.setAttribute('aEdge', new THREE.BufferAttribute(E, 1));
    geo.setAttribute('aWater', new THREE.BufferAttribute(Wt, 1));
    // PlaneGeometry's row order (north first, west to east) with its own index already winds faces upwards.
    geo.computeVertexNormals();
    const [ox, oz] = toXZ((b.minLat + b.maxLat) / 2, (b.minLng + b.maxLng) / 2);
    const [fields, fieldSize] = FIELDS[p.id] || [0.6, 0.2];
    const local = { light: { value: white }, detail: { value: flatUp }, sat: { value: noSat }, satOn: { value: 0 }, origin: new THREE.Vector2(Math.round(ox / 10) * 10, Math.round(oz / 10) * 10), fields, fieldSize, roads: { value: noSat }, roadsBox: { value: new THREE.Vector4(0, 0, 1, 1) }, roadsNear: { value: noSat }, roadsNearBox: { value: new THREE.Vector4(-1e5, -1e5, 1, 1) } };
    const pad = pads.find((q) => q.id === p.id);
    local.pad = pad ? new THREE.Vector4(pad.cx, pad.cz, pad.rIn, pad.rOut) : new THREE.Vector4(1e5, 1e5, 0.1, 0.2);
    local.meadow = PINES.has(p.id) ? 1 : 0;
    patchLocals.set(p.id, local); // its roads are painted once the stations stand
    late(p.sat, local.sat, local.satOn);
    late(p.light, local.light);
    late(p.detail, local.detail);
    const mesh = new THREE.Mesh(geo, terrainMat(p.tex, waterMask(p.cls), local));
    mesh.renderOrder = 1;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.userData.ground = true; // never culled: the base tiles leave a hole beneath it
    scene.add(mesh);
    groundOrders.push([mesh, geo, reversed(geo)]);
  });

  // Attabad Lake: a level turquoise surface the gorge walls trim to shape, with its boats and a meltwater cascade.
  const tickers = [];
  let lakeLine = null; // the deep channel up the lake: the boats' lane, and the line the camera flies
  {
    const hp = patches.find((p) => p.id === 'hunza');
    const hz = patchLocals.get('hunza');
    const hb = hp.bounds;
    const patchKm = new THREE.Vector2((hb.maxLng - hb.minLng) * KM_LNG, (hb.maxLat - hb.minLat) * KM_LAT);
    const llAt = (x, z) => [-z / KM_LAT + LAT0, x / KM_LNG + LNG0];
    const puv = (lat, lng) => [(lng - hb.minLng) / (hb.maxLng - hb.minLng), (lat - hb.minLat) / (hb.maxLat - hb.minLat)];
    const depthAt = (x, z) => { const [lat, lng] = llAt(x, z); return ATTABAD.level - metresAt(lat, lng); };
    // The patch mesh's own height at a point: its grid's two triangles per cell, split the way PlaneGeometry splits them.
    const meshY = (x, z) => {
      const [lat, lng] = llAt(x, z); const N = hp.grid;
      const gx = ((lng - hb.minLng) / (hb.maxLng - hb.minLng)) * (N - 1); const gy = ((hb.maxLat - lat) / (hb.maxLat - hb.minLat)) * (N - 1);
      const i = Math.min(N - 2, Math.max(0, Math.floor(gx))); const j = Math.min(N - 2, Math.max(0, Math.floor(gy)));
      const u = gx - i; const v = gy - j;
      const h = (a, b) => Math.max(0, metresAt(hb.maxLat - (b / (N - 1)) * (hb.maxLat - hb.minLat), hb.minLng + (a / (N - 1)) * (hb.maxLng - hb.minLng))) * V;
      const ha = h(i, j); const hb2 = h(i, j + 1); const hc = h(i + 1, j + 1); const hd = h(i + 1, j);
      return u + v <= 1 ? ha + (hd - ha) * u + (hb2 - ha) * v : hc + (hb2 - hc) * (1 - u) + (hd - hc) * (1 - v);
    };
    const y = ATTABAD.level * V;
    const axis = ATTABAD.axis.map(([lat, lng]) => { const [x, z] = toXZ(lat, lng); return new THREE.Vector3(x, 0, z); });
    const NL = 220; const NC = 28;
    const pts = new THREE.CatmullRomCurve3(axis).getSpacedPoints(NL);
    const sides = pts.map((pt, i) => {
      const a = pts[Math.min(NL, i + 1)]; const b = pts[Math.max(0, i - 1)];
      const l = Math.hypot(a.x - b.x, a.z - b.z) || 1;
      return [-(a.z - b.z) / l, (a.x - b.x) / l];
    });
    // A grid across the gorge, each vertex knowing the depth of water over the bed there.
    const P = []; const D = []; const UV = []; const idx = [];
    pts.forEach((pt, i) => {
      const [sx, sz] = sides[i];
      const taper = Math.sin(Math.min(1, Math.min(i, NL - i) / 22) * Math.PI / 2);
      const hw = ATTABAD.halfKm * (0.35 + 0.65 * taper);
      for (let c = 0; c <= NC; c += 1) {
        const s = (c / NC) * 2 - 1;
        const x = pt.x + sx * hw * s; const z = pt.z + sz * hw * s;
        const [lat, lng] = llAt(x, z);
        P.push(x, y, z);
        D.push(ATTABAD.level - metresAt(lat, lng));
        UV.push(...puv(lat, lng));
        if (i && c) { const r0 = (i - 1) * (NC + 1); const r1 = i * (NC + 1); idx.push(r0 + c - 1, r1 + c - 1, r0 + c, r0 + c, r1 + c - 1, r1 + c); }
      }
    });
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(D, 1));
    g.setAttribute('aPatchUv', new THREE.Float32BufferAttribute(UV, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }

    // The boats run a loop up the deep channel and back, keeping to the right, a lane either side of it.
    const chan = pts.map((pt, i) => {
      const [sx, sz] = sides[i];
      let best = pt.clone(); let bd = -Infinity;
      for (let o = -0.6; o <= 0.6001; o += 0.03) {
        const x = pt.x + sx * o; const z = pt.z + sz * o; const d = depthAt(x, z);
        if (d > bd) { bd = d; best = new THREE.Vector3(x, y, z); }
      }
      return best;
    });
    smoothXZ(chan, 3, 6);
    lakeLine = chan;
    const i0 = Math.round(NL * 0.06); const i1 = Math.round(NL * 0.95);
    const lane = (i, off) => {
      const [sx, sz] = sides[i];
      for (let o = off; Math.abs(o) > 0.005; o *= 0.6) {
        const x = chan[i].x + sx * o; const z = chan[i].z + sz * o;
        if (depthAt(x, z) > 4) return new THREE.Vector3(x, y, z);
      }
      return chan[i].clone();
    };
    const loopPts = [];
    for (let i = i0; i <= i1; i += 2) loopPts.push(lane(i, -0.08));
    for (let i = i1; i >= i0; i -= 2) loopPts.push(lane(i, 0.08));
    smoothXZ(loopPts, 2, 3, true);
    const loop = new THREE.CatmullRomCurve3(loopPts, true, 'centripetal');
    loop.arcLengthDivisions = 3000;
    const loopLen = loop.getLength();
    const boatU = { value: Array.from({ length: BOAT_COUNT }, () => new THREE.Vector4(1e5, 1e5, 1, 0)) };

    // A meltwater cascade down a gully of the east wall, which faces the camera as it comes up the lake
    const fallPath = [];
    {
      let [x, z] = toXZ(36.336, 74.884);
      for (let s = 0; s < 400; s += 1) {
        fallPath.push(new THREE.Vector3(x, heightAt(x, z), z));
        if (depthAt(x, z) >= 0) break;
        const e = 0.02;
        const gx = heightAt(x + e, z) - heightAt(x - e, z); const gz = heightAt(x, z + e) - heightAt(x, z - e);
        const n = Math.hypot(gx, gz) || 1;
        x -= (gx / n) * 0.008; z -= (gz / n) * 0.008;
      }
      smoothXZ(fallPath, 2, 3);
    }
    const foot = fallPath[fallPath.length - 1];
    const fallU = { value: new THREE.Vector3(foot.x, foot.z, 0.05) };
    const north = axis[axis.length - 1];
    // The gorge's heights above the water, for the lake to trace its reflections through: the land already loaded, as a small texture.
    const { data: land, w: MW, h: MH } = hp.heights;
    const mirror = new Uint16Array(MW * MH);
    for (let j = 0; j < MH; j += 1) for (let i = 0; i < MW; i += 1) mirror[j * MW + i] = THREE.DataUtils.toHalfFloat((land[(MH - 1 - j) * MW + i] - ATTABAD.level) * V);
    const mirrorTex = keep(new THREE.DataTexture(mirror, MW, MH, THREE.RedFormat, THREE.HalfFloatType));
    mirrorTex.unpackAlignment = 2; // an odd number of two-byte texels to a row
    mirrorTex.minFilter = THREE.LinearFilter; mirrorTex.magFilter = THREE.LinearFilter; mirrorTex.needsUpdate = true;
    const lake = new THREE.Mesh(g, keep(lakeMaterial({
      mirror: mirrorTex,
      shared, local: hz, patchKm, boats: boatU, fall: fallU,
      inflow: new THREE.Vector3(north.x, north.z, 1.6),
      flow: new THREE.Vector2(axis[0].x - north.x, axis[0].z - north.z).normalize(),
    })));
    lake.receiveShadow = true;
    lake.userData.ground = true;
    scene.add(lake);

    // The boats: two liveries, rocking gently on the chop, bows lifted a touch under way.
    const boatMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
    const liveries = [
      keep(buildBoat()),
      keep(buildBoat({ hull: 0x2f6f9a, band: 0xf0eadc, canopy: 0xb0322a, canopyStripe: 0xf0eadc })),
    ];
    const boats = Array.from({ length: BOAT_COUNT }, (_, k) => {
      const m = new THREE.Mesh(liveries[k % 2], boatMat);
      m.rotation.order = 'YXZ';
      m.castShadow = true;
      scene.add(m);
      return m;
    });
    const speed = 0.024; // scene km a second: about 22 km/h, at the models' 4x
    const tp = new THREE.Vector3();
    // Each time the camera comes down onto the lake the boats are set out ahead of it on the channel, three going up the
    // lake as it does and one coming down, so the low run always passes over them; then they simply run at their speed.
    const SAMPLES = 800;
    const lanePts = loop.getSpacedPoints(SAMPLES);
    const half = SAMPLES / 2; // the up-lake lane is the loop's first half, the way back its second
    const nearestU = (x, z, from, to) => {
      let best = from; let bd = Infinity;
      for (let i = from; i < to; i += 1) { const d = (lanePts[i].x - x) ** 2 + (lanePts[i].z - z) ** 2; if (d < bd) { bd = d; best = i; } }
      return { u: best / SAMPLES, d: Math.sqrt(bd) };
    };
    const base = Array.from({ length: BOAT_COUNT }, (_, k) => k / BOAT_COUNT);
    let staged = false;
    tickers.push((t) => {
      const cp = camera.position;
      const over = nearestU(cp.x, cp.z, 0, half);
      const onLake = over.d < 1.4 && cp.y - y < 1.8;
      if (onLake && !staged) {
        staged = true;
        const run = (t * speed) / loopLen;
        for (let k = 0; k < BOAT_COUNT - 1; k += 1) base[k] = over.u + (0.55 + 0.95 * k) / loopLen - run;
        const ahead = lanePts[Math.min(half - 1, Math.round((over.u + 2 / loopLen) * SAMPLES))];
        base[BOAT_COUNT - 1] = nearestU(ahead.x, ahead.z, half, SAMPLES).u - run;
      } else if (!onLake && over.d > 3) staged = false;
      boats.forEach((m, k) => {
        const u = (((t * speed) / loopLen + base[k]) % 1 + 1) % 1;
        loop.getPointAt(u, m.position);
        loop.getTangentAt(u, tp);
        const l = Math.hypot(tp.x, tp.z) || 1; const fx = tp.x / l; const fz = tp.z / l;
        m.position.y = y + 0.0006 * Math.sin(t * 1.7 + k * 2.1);
        m.rotation.set(0.035 * Math.sin(t * 1.3 + k), Math.atan2(-fz, fx), 0.05 + 0.02 * Math.sin(t * 1.7 + k * 2.1));
        boatU.value[k].set(m.position.x, m.position.z, fx, fz);
      });
    });

    // The cascade's ribbon lies just off the rock, fraying wider as it falls; spray hangs over its foot.
    if (fallPath.length > 4) {
      const FP = []; const FA = []; const FL = []; const FS = []; const FU = []; const fIdx = [];
      let along = 0;
      fallPath.forEach((p, i) => {
        const a = fallPath[Math.min(fallPath.length - 1, i + 1)]; const b = fallPath[Math.max(0, i - 1)];
        const dx = a.x - b.x; const dz = a.z - b.z; const run = Math.hypot(dx, dz) || 1e-6;
        if (i) along += p.distanceTo(fallPath[i - 1]);
        const steep = Math.min(1, Math.abs(a.y - b.y) / run / 1.6);
        const k = i / (fallPath.length - 1);
        const hw = 0.018 + 0.02 * k;
        const sx = -dz / run; const sz = dx / run;
        for (const s of [-1, 0, 1]) {
          const x = p.x + sx * hw * s; const z = p.z + sz * hw * s;
          FP.push(x, meshY(x, z) + 0.005, z);
          FA.push(s); FL.push(along); FS.push(steep);
          FU.push(...puv(...llAt(x, z)));
        }
        if (i) { const r0 = (i - 1) * 3; const r1 = i * 3; for (let c = 0; c < 2; c += 1) fIdx.push(r0 + c, r1 + c, r0 + c + 1, r0 + c + 1, r1 + c, r1 + c + 1); }
      });
      const fg = keep(new THREE.BufferGeometry());
      fg.setAttribute('position', new THREE.Float32BufferAttribute(FP, 3));
      fg.setAttribute('aAcross', new THREE.Float32BufferAttribute(FA, 1));
      fg.setAttribute('aAlong', new THREE.Float32BufferAttribute(FL, 1));
      fg.setAttribute('aSteep', new THREE.Float32BufferAttribute(FS, 1));
      fg.setAttribute('aPatchUv', new THREE.Float32BufferAttribute(FU, 2));
      fg.setIndex(fIdx);
      const fall = new THREE.Mesh(fg, keep(cascadeMaterial({ shared, local: hz, length: along })));
      fall.renderOrder = 2;
      scene.add(fall);
      const mistMat = keep(new THREE.SpriteMaterial({ map: keep(mistTexture()), transparent: true, depthWrite: false, opacity: 0.4 }));
      const puffs = Array.from({ length: 5 }, (_, k) => {
        const sp = new THREE.Sprite(mistMat.clone());
        keep(sp.material);
        scene.add(sp);
        return { sp, k };
      });
      tickers.push((t) => {
        puffs.forEach(({ sp, k }) => {
          const ph = (t * 0.12 + k / puffs.length) % 1; // each puff rises, swells and fades, then starts again
          sp.position.set(foot.x + Math.sin(k * 2.4) * 0.02, y + 0.01 + ph * 0.09, foot.z + Math.cos(k * 2.4) * 0.02);
          sp.scale.setScalar(0.05 + ph * 0.09);
          sp.material.opacity = 0.42 * Math.sin(ph * Math.PI);
        });
      });
    }
  }

  await stage(0.1);
  // ---- Stations, boards and landmarks ----
  await Promise.race([
    Promise.all([
      document.fonts?.load('900 136px "Big Shoulders Display"'),
      document.fonts?.load('600 72px "Noto Nastaliq Urdu"', stops.map((s) => s.urdu).join('')),
    ]).catch(() => {}),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
  const legGeo = keep(new THREE.BoxGeometry(0.045, 1, 0.045));
  const backGeo = keep(new THREE.BoxGeometry(1.47, 0.6, 0.04));
  const faceGeo = keep(new THREE.PlaneGeometry(1.4, 0.547));
  const blackMat = keep(new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 }));
  const buildStation = (s) => {
    const [x, z] = toXZ(s.coords.lat, s.coords.lng);
    const shot = SHOTS[s.id] || { heading: 0, dist: 5, pitch: 14 };
    const fwd = new THREE.Vector3(Math.sin(shot.heading * deg), 0, -Math.cos(shot.heading * deg));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const ground = new THREE.Vector3(x, heightAt(x, z), z);
    // The board stands to the left of the landmark, a little beyond its centre
    const bx = x - right.x * 0.36 + fwd.x * 0.22; const bz = z - right.z * 0.36 + fwd.z * 0.22;
    const group = new THREE.Group();
    const face = new THREE.Mesh(faceGeo, keep(new THREE.MeshBasicMaterial({ map: keep(drawBoard(s, renderer.capabilities.getMaxAnisotropy())), toneMapped: false })));
    face.position.set(0, 1.05, 0.021);
    const back = new THREE.Mesh(backGeo, blackMat); back.position.set(0, 1.05, 0);
    const legL = new THREE.Mesh(legGeo, blackMat); legL.scale.y = 0.8; legL.position.set(-0.5, 0.4, 0);
    const legR = new THREE.Mesh(legGeo, blackMat); legR.scale.y = 0.8; legR.position.set(0.5, 0.4, 0);
    group.add(face, back, legL, legR);
    [back, legL, legR].forEach((m) => { m.castShadow = true; });
    group.position.set(bx, heightAt(bx, bz) - 0.02, bz);
    group.scale.setScalar(0.15);
    scene.add(group);
    // Stands the board just clear of the landmark's left edge as the camera sees it.
    const placeBoard = (box) => {
      let left = Infinity;
      [box.min.x, box.max.x].forEach((cx) => [box.min.z, box.max.z].forEach((cz) => {
        left = Math.min(left, (cx - x) * right.x + (cz - z) * right.z);
      }));
      const off = Math.min(-0.36, left - 0.14);
      const ahead = landmark?.userData.boardFwd ?? 0.22;
      const px = x + right.x * off + fwd.x * ahead; const pz = z + right.z * off + fwd.z * ahead;
      group.position.set(px, heightAt(px, pz) - 0.02, pz);
    };
    const landmark = buildLandmark(s.id, keep, { time: shared.time });
    let clearR = 0.42; // how far round the landmark the town and trees keep clear (km)
    // How far a point lies outside the landmark's whole site, measured against its own rectangle
    let siteDist = (px, pz) => Math.hypot(px - x, pz - z) - 0.3;
    if (landmark) {
      // Still unplaced: its own frame, at scene scale.
      const site = landmark.userData.site;
      const own = site ? new THREE.Box3(new THREE.Vector3(site[0] * 0.004, 0, site[2] * 0.004), new THREE.Vector3(site[1] * 0.004, 0.1, site[3] * 0.004)) : new THREE.Box3().setFromObject(landmark);
      const hx = (own.max.x - own.min.x) / 2; const hz = (own.max.z - own.min.z) / 2;
      const cx = (own.max.x + own.min.x) / 2; const cz = (own.max.z + own.min.z) / 2;
      landmark.position.copy(ground).add(new THREE.Vector3(0, -0.01, 0));
      landmark.rotation.y = (-shot.heading + (shot.turn || 0)) * deg; // its front (+z) faces the camera, turned for the light
      const cr = Math.cos(landmark.rotation.y); const sr = Math.sin(landmark.rotation.y);
      siteDist = (px, pz) => {
        const dx = px - x; const dz = pz - z;
        return Math.max(Math.abs(dx * cr - dz * sr - cx) - hx, Math.abs(dx * sr + dz * cr - cz) - hz);
      };
      landmark.traverse((o) => { if (o.isMesh) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; } });
      scene.add(landmark);
      // Settle it on sloping ground: a rocky plinth from the lowest ground under its footprint up to its base.
      landmark.updateMatrixWorld(true);
      landmark.userData.archFrame?.value.copy(landmark.matrixWorld).invert();
      const box = new THREE.Box3();
      if (site) { for (const a of [site[0], site[1]]) for (const b of [site[2], site[3]]) box.expandByPoint(new THREE.Vector3(a, 0, b).applyMatrix4(landmark.matrixWorld)); } else box.setFromObject(landmark);
      // The board stands beside the building itself, not at the edge of its gardens or graveyard.
      const fp = landmark.userData.footprint;
      if (fp) {
        const core = new THREE.Box3();
        for (const a of [-1, 1]) for (const b of [-1, 1]) core.expandByPoint(new THREE.Vector3(a * fp[0], 0, b * fp[1]).applyMatrix4(landmark.matrixWorld));
        placeBoard(core);
      } else placeBoard(box);
      const rx = (box.max.x - box.min.x) / 2; const rz = (box.max.z - box.min.z) / 2;
      clearR = Math.max(0.42, Math.hypot(rx, rz) * 0.86);
      let low = ground.y;
      for (let a = 0; a < 16; a += 1) {
        for (const f of [0.35, 0.7, 1]) {
          const px = x + Math.cos((a / 16) * Math.PI * 2) * rx * f; const pz = z + Math.sin((a / 16) * Math.PI * 2) * rz * f;
          low = Math.min(low, heightAt(px, pz));
        }
      }
      if (ground.y - low > 0.004) {
        const r = Math.min(rx, rz) * 0.92;
        const depth = ground.y - low + 0.02;
        const pg = keep(new THREE.CylinderGeometry(r, r * 1.35, depth, 9, 1));
        const pp = pg.attributes.position;
        for (let i = 0; i < pp.count; i += 1) { const n = 1 + Math.sin(i * 12.9898) * 0.07; pp.setX(i, pp.getX(i) * n); pp.setZ(i, pp.getZ(i) * n); }
        pg.computeVertexNormals();
        const plinth = new THREE.Mesh(pg, keep(new THREE.MeshLambertMaterial({ color: 0x8b7f72, flatShading: true })));
        plinth.position.set(x, ground.y - depth / 2 - 0.004, z);
        plinth.castShadow = true; plinth.receiveShadow = true;
        scene.add(plinth);
      }
    }
    // Other monuments at the station, each on its own ground, on its real bearing from the main one.
    landmarkExtras(s.id).forEach((ex) => {
      const eg = buildLandmark(ex.id, keep, { time: shared.time });
      if (!eg) return;
      const ob = new THREE.Box3().setFromObject(eg);
      let [ex0, ez0] = toXZ(ex.lat, ex.lng);
      {
        const reach = Math.max(ob.max.x - ob.min.x, ob.max.z - ob.min.z) / 2 + 0.05;
        const len = Math.hypot(ex0 - x, ez0 - z) || 1;
        const ux = (ex0 - x) / len; const uz = (ez0 - z) / len;
        for (let i = 0; i < 200 && siteDist(ex0, ez0) < reach; i += 1) { ex0 += ux * 0.01; ez0 += uz * 0.01; }
      }
      eg.position.set(ex0, heightAt(ex0, ez0) - 0.01, ez0);
      eg.rotation.y = (ex.turn || 0) * deg;
      eg.traverse((o) => { if (o.isMesh) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; } });
      scene.add(eg);
      eg.updateMatrixWorld(true);
      eg.userData.archFrame?.value.copy(eg.matrixWorld).invert();
      const ecr = Math.cos(eg.rotation.y); const esr = Math.sin(eg.rotation.y);
      const ehx = (ob.max.x - ob.min.x) / 2; const ehz = (ob.max.z - ob.min.z) / 2;
      const ecx = (ob.max.x + ob.min.x) / 2; const ecz = (ob.max.z + ob.min.z) / 2;
      const prev = siteDist;
      siteDist = (px, pz) => {
        const dx = px - ex0; const dz = pz - ez0;
        return Math.min(prev(px, pz), Math.max(Math.abs(dx * ecr - dz * esr - ecx) - ehx, Math.abs(dx * esr + dz * ecr - ecz) - ehz));
      };
    });
    return { stop: s, shot, fwd, right, ground, board: group, landmark, clearR, siteDist };
  };
  const stations = [];
  for (const s of stops) { stations.push(buildStation(s)); await breathe(); checkAbort(); }

  await stage(0.14);
  // ---- Roads, drawn into each station's patch; the towns and trees below keep off them ----
  const roads = buildRoads({ stations, toXZ, heightAt, classAt, latlng: (x, z) => [-z / KM_LAT + LAT0, x / KM_LNG + LNG0], keep, maxAniso: renderer.capabilities.getMaxAnisotropy() });
  Object.entries(roads.textures).forEach(([id, { tex, box, nearTex, nearBox }]) => {
    const loc = patchLocals.get(id);
    if (loc) { loc.roads.value = tex; loc.roadsBox.value.copy(box); }
    if (loc && nearTex) { loc.roadsNear.value = nearTex; loc.roadsNearBox.value.copy(nearBox); }
  });
  // ---- Trees and towns, placed where the land cover says they are ----
  const paint = (g, color) => {
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g.toNonIndexed ? g : g;
  };
  const prep = (g) => { const ng = g.index ? g.toNonIndexed() : g; ng.deleteAttribute('uv'); return ng; };
  const leafy = (g, k) => { g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; };
  const trunkGeo = () => leafy(paint(prep(new THREE.CylinderGeometry(0.05, 0.08, 0.34, 5).translate(0, 0.17, 0)), 0x6b4a2f), 0);
  // Crowns, lighter towards the top; their leaves are drawn in the shader (see foliageMaterial).
  const shade = (g, lo, hi) => {
    const a = new THREE.Color(lo); const b = new THREE.Color(hi);
    const p2 = g.attributes.position; const arr = new Float32Array(p2.count * 3);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const c = new THREE.Color();
    for (let i = 0; i < p2.count; i += 1) {
      c.copy(a).lerp(b, (p2.getY(i) - min.y) / (max.y - min.y || 1));
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const crown = (g, lo = 0x9aa892, hi = 0xffffff) => leafy(shade(prep(g), lo, hi), 1);
  // A round clump, lit as the sphere it stands for whatever its facets.
  const clump = (r, detail) => {
    const g = new THREE.IcosahedronGeometry(r, detail); const p = g.attributes.position; const n = g.attributes.normal; const q = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 1) { q.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, q.x, q.y, q.z); }
    return g;
  };
  const coniferGeo = keep(mergeGeometries([
    trunkGeo(),
    // Boughs in five tiers, narrowing to a spire.
    ...[[0.4, 0.34, 0.4], [0.34, 0.33, 0.58], [0.27, 0.32, 0.77], [0.2, 0.3, 0.96], [0.12, 0.32, 1.17]].map(([r, h, at], i) => crown(new THREE.ConeGeometry(r, h, 8, 1).rotateY(i * 0.7).translate(i % 2 ? 0.012 : -0.012, at, 0))),
  ]));
  const broadGeo = keep(mergeGeometries([
    trunkGeo(),
    crown(clump(0.36, 1).translate(0, 0.68, 0)),
    crown(clump(0.28, 0).translate(0.21, 0.56, 0.08)),
    crown(clump(0.26, 0).translate(-0.19, 0.6, -0.1)),
    crown(clump(0.22, 0).translate(0.02, 0.55, 0.24)),
  ]));
  const poplarGeo = keep(mergeGeometries([
    trunkGeo(),
    crown(clump(0.2, 1).scale(1, 3.4, 1).translate(0, 1.0, 0)),
  ]));
  // Flat-roofed houses with a parapet, a stair room and the black water tanks every Pakistani roof carries; their windows
  const DARK = 0x2b2b2a;
  const facade = (g, f) => { g.setAttribute('aFacade', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(f), 1)); return g; };
  const part = (w, h, d, x, y, z, color, f = 0) => facade(paint(prep(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z)), color), f);
  const tank = (x, z, y = 1) => facade(paint(prep(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10).translate(x, y + 0.07, z)), DARK), 0);
  const parapet = (y, c) => [part(1.04, 0.12, 0.06, 0, y, 0.49, c), part(1.04, 0.12, 0.06, 0, y, -0.49, c), part(0.06, 0.12, 0.92, 0.49, y, 0, c), part(0.06, 0.12, 0.92, -0.49, y, 0, c)];
  const houseGeo = keep(mergeGeometries([
    part(1, 1, 1, 0, 0, 0, 0xffffff, 1),
    ...parapet(1, 0xe6e0d4),
    part(0.32, 0.26, 0.3, 0.24, 1, -0.22, 0xf4f1ea),
    tank(-0.22, -0.2), tank(-0.05, -0.28),
  ]));
  const towerGeo = keep(mergeGeometries([
    part(1, 1, 1, 0, 0, 0, 0xffffff, 2),
    ...parapet(1, 0xe6e0d4),
    part(0.4, 0.12, 0.4, 0, 1, 0, 0xd8d2c6),
    tank(-0.3, 0.3), tank(-0.12, 0.32), tank(0.3, -0.3),
  ]));
  const vegMat = keep(foliageMaterial(shared.noise));
  const townMat = keep(facadeMaterial());
  const TOWNS = {
    karachi: { r: 2.5, n: 2400, palette: [0xf3eee4, 0xe8dfcc, 0xdccdb1, 0xf6f4ef, 0xd9c3a0], tall: 0.07 },
    'makli-thatta': { r: 1.1, n: 160, palette: [0xe5d6b8, 0xd9c3a0, 0xeee5d2], tall: 0 },
    lahore: { r: 2.3, n: 2300, palette: [0xd8b08c, 0xc98d6a, 0xe6d3b8, 0xeee2cf, 0xb9765a], tall: 0 },
    islamabad: { r: 2.4, n: 1400, palette: [0xf2efe8, 0xe7e0d2, 0xdcd3c1, 0xf7f5f0], tall: 0.02 },
    hunza: { r: 1.2, n: 220, palette: [0xe7dcc8, 0xd9c8aa, 0xf0e9dc], tall: 0 },
  };
  let seed = 90210;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  stations.forEach((st) => {
    const { x: sx, z: sz } = st.ground;
    const bp = st.board.position;
    // Clear of the board, and of the landmark's whole site (its courts and gardens included).
    const free = (x, z, r, margin = 0.03) => Math.hypot(sx - x, sz - z) > r && st.siteDist(x, z) > margin && Math.hypot(bp.x - x, bp.z - z) > r;
    // Keep the eye-level walk-round clear: nothing tall between the camera's arc and the landmark.
    const eye = st.shot.eye;
    const back = Math.atan2(-st.fwd.x, -st.fwd.z);
    const inView = (x, z) => {
      const r = Math.hypot(x - sx, z - sz);
      if (r < 0.25 || r > eye.dist + 0.3) return false;
      let a = Math.atan2(x - sx, z - sz) - back;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      return Math.abs(a) < (eye.orbit / 2 + 9) * deg;
    };
    // Where the camera stands during the walk-round: nothing may grow or stand right there.
    const camPts = [0, 0.25, 0.5, 0.75, 1].map((u) => {
      const dir = st.fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (u - 0.5) * eye.orbit * deg);
      return st.ground.clone().addScaledVector(dir, -eye.dist * (1 - 0.12 * u));
    });
    const clearOfCamera = (x, z, r) => camPts.every((c) => Math.hypot(c.x - x, c.z - z) > r);
    const latlng = (x, z) => [-z / KM_LAT + LAT0, x / KM_LNG + LNG0];
    const pools = { conifer: [], broad: [], poplar: [], house: [], tower: [] };
    // The cheap tests run first and the land is read only for points that pass them; the draws from rnd() are unchanged.
    const treeless = TREELESS.has(st.stop.id);
    for (let k = 0; k < 9000; k += 1) {
      const a = rnd() * Math.PI * 2; const d = Math.sqrt(rnd()) * 4.6;
      if (treeless) continue;
      const x = sx + Math.cos(a) * d; const z = sz + Math.sin(a) * d;
      if (!free(x, z, 0.42) || !clearOfCamera(x, z, 0.2)) continue;
      const [lat, lng] = latlng(x, z);
      const c = classAt(lat, lng);
      // Only a point in front of the walk-round and off its ring draws from rnd() below: any other point that is not
      // woodland is turned away whatever the roads say, so it skips the road lookup.
      const view = inView(x, z);
      const ring = view && Math.abs(Math.hypot(x - sx, z - sz) - eye.dist) < 0.35;
      if (c !== 3 && c !== 4 && !(view && !ring)) continue;
      if (roads.near(x, z, 0.022).d < 0.022) continue;
      if (view && (ring || rnd() < 0.6)) continue;
      if (c !== 3 && c !== 4) continue;
      const m = metresAt(lat, lng);
      if (c === 3 && ORCHARDS.has(st.stop.id)) { if (rnd() < 0.55) (rnd() < 0.6 ? pools.poplar : pools.broad).push([x, z]); } else if (c === 3 && rnd() < 0.85) (m > 1400 ? pools.conifer : pools.broad).push([x, z]);
      else if (c === 4 && PINES.has(st.stop.id)) { if (rnd() < 0.3) pools.conifer.push([x, z]); } else if (c === 4 && rnd() < (m > 1500 ? 0.5 : 0.22)) (m > 1500 ? pools.poplar : pools.broad).push([x, z]);
    }
    const town = TOWNS[st.stop.id];
    if (town) {
      // Buildings line the streets: each turns to face the nearest road, stands clear of it, and most stand close to one
      const grid = ROADS[st.stop.id]?.grid;
      const gridRot = grid ? Math.atan2(Math.cos(grid.bearing * deg), Math.sin(grid.bearing * deg)) : 0.2;
      for (let k = 0; k < town.n * 10 && pools.house.length + pools.tower.length < town.n; k += 1) {
        const a = rnd() * Math.PI * 2; const d = 0.5 + Math.pow(rnd(), 0.8) * town.r;
        const x = sx + Math.cos(a) * d; const z = sz + Math.sin(a) * d;
        if (!free(x, z, 0.5, 0.1) || !clearOfCamera(x, z, 0.38)) continue;
        const [lat, lng] = latlng(x, z);
        const c = classAt(lat, lng);
        if (c === 0 || c === 1 || c === 2 || c === 3) continue;
        // In front of the walk-round only low roofs, and none right under the camera.
        const low = inView(x, z);
        if (low && Math.hypot(x - sx, z - sz) > eye.dist - 0.4) continue;
        if (heightAt(x + 0.05, z) - heightAt(x - 0.05, z) > 0.05) continue; // too steep to build
        if (roads.inPark(x, z)) continue;
        const tall = !low && rnd() < town.tall;
        const w = 0.03 + rnd() * 0.035; const dp = 0.028 + rnd() * 0.035;
        const h = tall ? 0.07 + rnd() * 0.08 : low ? 0.012 + rnd() * 0.012 : 0.018 + rnd() * rnd() * 0.035;
        const rn = roads.near(x, z, 0.2); // nothing below asks past 200 m
        if (rn.d < Math.hypot(w, dp) * 0.43 + 0.004) continue;
        if (rn.d < Infinity && rn.d > 0.1 && rnd() < 0.55) continue;
        const rot = rn.d < 0.2 ? rn.rot + (rnd() - 0.5) * 0.05 : gridRot + Math.round(rnd() * 4) * (Math.PI / 2);
        (tall ? pools.tower : pools.house).push([x, z, low, rot, w, h, dp]);
      }
    }
    const make = (geo, list, shape) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, shape === 'house' || shape === 'tower' ? townMat : vegMat, list.length);
      list.forEach(([x, z, , rot, w, h, dp], i) => {
        const y = heightAt(x, z);
        const r = rnd();
        if (shape === 'house' || shape === 'tower') {
          dummy.scale.set(w, h, dp);
          dummy.position.set(x, y - 0.004, z);
          dummy.rotation.set(0, rot, 0);
          tint.setHex(town.palette[Math.floor(rnd() * town.palette.length)]);
        } else {
          const sc = (shape === 'poplar' ? 0.075 : 0.062) * (0.7 + r * 0.6);
          dummy.scale.set(sc, sc * (0.9 + rnd() * 0.3), sc);
          dummy.position.set(x, y - 0.005, z);
          dummy.rotation.set(0, rnd() * Math.PI, 0);
          const base = shape === 'conifer' ? 0x2f5f3e : shape === 'poplar' ? 0x86a64a : 0x5f8f45;
          tint.setHex(base).offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.08);
        }
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        im.setColorAt(i, tint);
      });
      im.castShadow = true;
      im.receiveShadow = shape === 'house' || shape === 'tower';
      im.computeBoundingSphere();
      disposables.push(im);
      scene.add(im);
    };
    make(coniferGeo, pools.conifer.slice(0, 2600), 'conifer');
    make(broadGeo, pools.broad.slice(0, 1800), 'broad');
    make(poplarGeo, pools.poplar.slice(0, 1400), 'poplar');
    make(houseGeo, pools.house, 'house');
    make(towerGeo, pools.tower, 'tower');
  });

  await stage(0.18);
  // ---- The line: drawn behind you as you travel, with a marker for where you are. ----
  const ctrl = [];
  const [seaX, seaZ] = toXZ(24.45, 66.75);
  ctrl.push(new THREE.Vector3(seaX, 0, seaZ));
  const stationCtrl = [];
  stops.forEach((s) => {
    (VIA[s.id] || []).forEach(([lat, lng]) => { const [x, z] = toXZ(lat, lng); ctrl.push(new THREE.Vector3(x, 0, z)); });
    const [x, z] = toXZ(s.coords.lat, s.coords.lng);
    stationCtrl.push(new THREE.Vector3(x, 0, z));
    ctrl.push(new THREE.Vector3(x, 0, z));
  });
  const ROUTE_N = 4000;
  const routeCurve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const routePts = routeCurve.getSpacedPoints(ROUTE_N).map((p) => new THREE.Vector3(p.x, heightAt(p.x, p.z) + 0.06, p.z));
  const nearestIndex = (target) => {
    let best = 0; let bd = Infinity;
    routePts.forEach((p, i) => { const d = (p.x - target.x) ** 2 + (p.z - target.z) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const stopIdx = stationCtrl.map(nearestIndex);
  const lineGeo = keep(new LineGeometry());
  // The drawn line sinks into the ground as it reaches each site, so it never runs through a building. In the mountains it
  // clears the ground to every side of it, not only the point below, or a ridge between two points would cut it.
  const over = (p) => (p.y < 1500 * V ? p.y : Math.max(p.y, ...[[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].map(([x, z]) => heightAt(p.x + x, p.z + z) + 0.05)));
  // Up there it also takes four steps for each one on the plains, and rounds off, so it bends over a shoulder instead of folding.
  const drawn = []; const drawnFrom = [];
  routePts.forEach((p, i) => {
    drawnFrom.push(drawn.length);
    drawn.push(p);
    const next = routePts[i + 1];
    if (!next || Math.max(p.y, next.y) < 1500 * V) return;
    for (let j = 1; j < 4; j += 1) {
      const q = routeCurve.getPointAt((i + j / 4) / ROUTE_N);
      drawn.push(new THREE.Vector3(q.x, heightAt(q.x, q.z) + 0.06, q.z));
    }
  });
  const lifted = drawn.map(over);
  lineGeo.setPositions(drawn.flatMap((p, i) => {
    let y = p.y;
    if (y >= 1500 * V) {
      let sum = 0; let n = 0;
      for (let k = Math.max(0, i - 4); k <= Math.min(drawn.length - 1, i + 4); k += 1) { sum += lifted[k]; n += 1; }
      y = Math.max(y, sum / n);
    }
    let dip = 0;
    stations.forEach((st) => { if (st.landmark) dip = Math.max(dip, 1 - smooth(0, 0.3, st.siteDist(p.x, p.z))); });
    return [p.x, p.y + (y - p.y) * (1 - dip) - dip * 0.16, p.z];
  }));
  const lineMat = keep(new LineMaterial({ color: new THREE.Color(BOARD), linewidth: 3.5, worldUnits: false, toneMapped: false, transparent: true, opacity: 0.95 }));
  const line = new Line2(lineGeo, lineMat);
  line.computeLineDistances();
  line.renderOrder = 3;
  scene.add(line);
  // The rest of the line, faint and dashed, so you can see where it goes next.
  const aheadMat = keep(new LineMaterial({ color: new THREE.Color(0xffffff), linewidth: 1.6, worldUnits: false, toneMapped: false, transparent: true, opacity: 0.55, dashed: true, dashSize: 1.2, gapSize: 0.9 }));
  const ahead = new Line2(lineGeo, aheadMat);
  ahead.computeLineDistances();
  ahead.renderOrder = 2;
  scene.add(ahead);
  const segCount = routePts.length - 1;
  const marker = new THREE.Group();
  const markerCore = new THREE.Mesh(keep(new THREE.SphereGeometry(0.07, 24, 16)), keep(new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false })));
  const markerRing = new THREE.Mesh(keep(new THREE.RingGeometry(0.1, 0.15, 40)), keep(new THREE.MeshBasicMaterial({ color: BOARD, toneMapped: false, side: THREE.DoubleSide, transparent: true })));
  markerRing.rotation.x = -Math.PI / 2;
  marker.add(markerCore, markerRing);
  scene.add(marker);

  const up = new THREE.Vector3(0, 1, 0);
  // Clouds: lit, slowly boiling puffs.
  const cloudUniforms = {
    uNoise: shared.noise, uTime: time, uSunView: { value: new THREE.Vector3() },
    uFogColor: { value: scene.fog.color }, uFogNear: { value: 20 }, uFogFar: { value: 400 },
    uCamWorld: { value: camera.matrixWorld }, uWind: { value: CLOUD_WIND },
  };
  const makeCloudMesh = (max, order) => {
    const plane = keep(new THREE.PlaneGeometry(1, 1));
    const g = keep(new THREE.InstancedBufferGeometry());
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('uv', plane.attributes.uv);
    const puffAttr = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    const seedAttr = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    const floorAttr = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    puffAttr.setUsage(THREE.DynamicDrawUsage); seedAttr.setUsage(THREE.DynamicDrawUsage); floorAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPuff', puffAttr); g.setAttribute('aSeed', seedAttr); g.setAttribute('aFloor', floorAttr);
    g.instanceCount = 0;
    const m = new THREE.Mesh(g, keep(new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false,
      uniforms: { ...cloudUniforms, uOpacity: { value: 1 } },
    })));
    m.frustumCulled = false;
    m.renderOrder = order;
    m.visible = false;
    m.userData.max = max;
    scene.add(m);
    return m;
  };
  const deckMesh = makeCloudMesh(1000, 5);
  const wispMesh = makeCloudMesh(40, 6);
  // Close wisps, placed relative to the camera and streaming towards it.
  const WISP_DEPTH = 30;
  const wisps = Array.from({ length: 40 }, (_, k) => {
    const side = k % 3 === 0;
    return {
      x: side ? (rnd() < 0.5 ? -1 : 1) * (2.5 + rnd() * 5) : (rnd() - 0.5) * 12,
      y: side ? -1 + rnd() * 3 : -0.6 - rnd() * 3.5,
      z0: rnd() * WISP_DEPTH, s: 2.2 + rnd() * 3.4, seed: rnd(),
    };
  });
  const cloudWhite = new THREE.Color(0xe9eef3);
  const baseHorizon = atmos.uHorizon.value.clone();
  const zenith = sky.material.uniforms.uZenith.value;
  const baseZenith = zenith.clone();
  const camFwd = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const sortList = [];
  // Fills the deck mesh with the puffs of the decks in view, farthest first so they blend correctly.
  const fillDeck = (active) => {
    camFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const cp = camera.position;
    sortList.length = 0;
    active.forEach(({ deck, opacity }) => {
      if (opacity < 0.01) return;
      const a = deck.puffs;
      for (let i = 0; i < a.length; i += PUFF) {
        const depth = (a[i] - cp.x) * camFwd.x + (a[i + 1] - cp.y) * camFwd.y + (a[i + 2] - cp.z) * camFwd.z;
        if (depth > -a[i + 3]) sortList.push({ depth, i, a, opacity });
      }
    });
    sortList.sort((p, q) => q.depth - p.depth);
    const g = deckMesh.geometry;
    const P = g.attributes.aPuff.array; const S = g.attributes.aSeed.array; const F = g.attributes.aFloor.array;
    const n = Math.min(sortList.length, deckMesh.userData.max);
    for (let j = 0; j < n; j += 1) {
      const { i, a, opacity } = sortList[j];
      P[j * 4] = a[i]; P[j * 4 + 1] = a[i + 1]; P[j * 4 + 2] = a[i + 2]; P[j * 4 + 3] = a[i + 3];
      S[j * 2] = a[i + 4]; S[j * 2 + 1] = a[i + 5] * opacity;
      F[j] = a[i + 6];
    }
    g.instanceCount = n;
    g.attributes.aPuff.needsUpdate = true; g.attributes.aSeed.needsUpdate = true; g.attributes.aFloor.needsUpdate = true;
    deckMesh.visible = n > 0;
  };
  // Wisps and the white-out: `density` is how deep inside cloud the camera is; `travel` streams them past.
  const updateClouds = (density, travel) => {
    const g = wispMesh.geometry;
    const P = g.attributes.aPuff.array; const S = g.attributes.aSeed.array; const F = g.attributes.aFloor.array;
    const list = wisps.map((w) => ({ w, z: 1 + ((((w.z0 - travel) % WISP_DEPTH) + WISP_DEPTH) % WISP_DEPTH) }));
    list.sort((p, q) => q.z - p.z);
    list.forEach(({ w, z }, j) => {
      tmpV.set(w.x, w.y, -z).applyMatrix4(camera.matrixWorld);
      P[j * 4] = tmpV.x; P[j * 4 + 1] = tmpV.y; P[j * 4 + 2] = tmpV.z; P[j * 4 + 3] = w.s * (0.8 + 0.4 * (1 - z / WISP_DEPTH));
      S[j * 2] = w.seed; S[j * 2 + 1] = density * smooth(1.5, 5, z) * (1 - smooth(WISP_DEPTH - 8, WISP_DEPTH, z)) * 0.9;
      F[j] = density > 0.01 ? heightAt(tmpV.x, tmpV.z) : -1e4;
    });
    g.instanceCount = density > 0.01 ? list.length : 0;
    g.attributes.aPuff.needsUpdate = true; g.attributes.aSeed.needsUpdate = true; g.attributes.aFloor.needsUpdate = true;
    wispMesh.visible = density > 0.01;
    // Inside the cloud the world turns to white: the haze closes in and the sky pales.
    scene.fog.color.copy(baseHorizon).lerp(cloudWhite, density);
    atmos.uHorizon.value.copy(baseHorizon).lerp(cloudWhite, density);
    zenith.copy(baseZenith).lerp(cloudWhite, density * 0.12);
  };

  await stage(0.2);
  // ---- Camera choreography from the shared timeline ----
  const segs = buildTimeline(stops);
  const pointOf = ([lat, lng, m]) => { const [x, z] = toXZ(lat, lng); return new THREE.Vector3(x, m * V, z); };
  // Lifts the camera until nothing stands between it and what it is looking at.
  const clearView = (pos, look) => {
    for (let iter = 0; iter < 8; iter += 1) {
      let worst = 0;
      for (let k = 1; k < 30; k += 1) {
        const t = k / 30;
        if (t > 0.88) break;
        const x = pos.x + (look.x - pos.x) * t; const z = pos.z + (look.z - pos.z) * t;
        const y = pos.y + (look.y - pos.y) * t;
        worst = Math.max(worst, heightAt(x, z) + 0.06 - y);
      }
      if (worst <= 0) break;
      pos.y += worst * 1.25 + 0.02;
    }
    return pos;
  };
  const poseCache = new Map();
  const cached = (key, make) => {
    if (!poseCache.has(key)) { if (poseCache.size > 6000) poseCache.clear(); poseCache.set(key, make()); }
    const c = poseCache.get(key);
    return { pos: c.pos.clone(), look: c.look.clone() };
  };
  // The landmark sits a little left of centre, so the caption on the right never covers it.
  // On a wide screen the place sits left of centre, clear of the plate on the right; held upright, it is centred.
  let thirds = 1;
  const aimAt = (st, dir, d, aim) => {
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    const t = st.ground.clone().addScaledVector(right, 0.16 * d * thirds);
    t.y = st.ground.y + aim;
    return t;
  };
  // Arriving out of the sky: high, three-quarter view of the place.
  const aerialPose = (i) => cached(`a${i}`, () => {
    const st = stations[i];
    const dir = st.fwd.clone().applyAxisAngle(up, -14 * deg);
    const d = st.shot.dist;
    const t = aimAt(st, dir, d, 0.25);
    const pos = t.clone().addScaledVector(dir, -d * Math.cos(st.shot.pitch * deg));
    pos.y = t.y + d * Math.sin(st.shot.pitch * deg);
    pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + 0.4);
    clearView(pos, t);
    return { pos, look: t };
  });
  // Standing at the place: a slow walk-round at eye level, the gaze lifted towards the peaks.
  const eyePose = (i, u) => cached(`e${i}:${u.toFixed(3)}`, () => {
    const st = stations[i];
    const e = st.shot.eye;
    const dir = st.fwd.clone().applyAxisAngle(up, (u - 0.5) * e.orbit * deg);
    const d = e.dist * (1 - 0.12 * u);
    const t = aimAt(st, dir, d, e.aim);
    const pos = t.clone().addScaledVector(dir, -d);
    pos.y = Math.max(heightAt(pos.x, pos.z) + e.h, t.y - d * 0.02);
    clearView(pos, t);
    const look = t.clone();
    look.y += d * Math.tan(e.lift * deg);
    return { pos, look };
  });
  const SWOOP = 0.32; // share of each stop spent descending from the approach to eye level
  const dwellPose = (i, f) => {
    if (f >= SWOOP) return eyePose(i, (f - SWOOP) / (1 - SWOOP));
    const a = aerialPose(i); const b = eyePose(i, 0);
    const e = easeInOut(f / SWOOP);
    // A crane move: travel across first, drop late, so the place grows into the frame.
    const pos = a.pos.clone().lerp(b.pos, e);
    pos.y = a.pos.y + (b.pos.y - a.pos.y) * smooth(0.1, 1, e);
    return { pos, look: a.look.lerp(b.look, smooth(0, 0.85, e)) };
  };
  const routeAt = (fi) => {
    const i = Math.min(segCount, Math.max(0, fi));
    const a = Math.floor(i); const b = Math.min(segCount, a + 1);
    return routePts[a].clone().lerp(routePts[b], i - a);
  };
  // Highest ground along each hop, so the cruise clears every ridge.
  const legTop = stopIdx.slice(0, -1).map((i0, k) => {
    let top = 0;
    for (let i = i0; i <= stopIdx[k + 1]; i += 4) top = Math.max(top, routePts[i].y);
    return top;
  });
  // Low hops fly a path traced along the valley floor, high enough to clear the slopes under the camera
  const gauss = (arr, get, set, passes, radius) => {
    for (let p2 = 0; p2 < passes; p2 += 1) {
      const src = arr.map(get);
      arr.forEach((v, i) => {
        let sum = 0; let wsum = 0;
        for (let k = -radius; k <= radius; k += 1) {
          const j = Math.min(src.length - 1, Math.max(0, i + k));
          const w = Math.exp(-(k * k) / (radius * radius * 0.5));
          sum += src[j] * w; wsum += w;
        }
        set(v, sum / wsum);
      });
    }
  };
  const visible = (from, to) => {
    for (let k = 1; k < 24; k += 1) {
      const t = k / 24;
      const x = from.x + (to.x - from.x) * t; const z = from.z + (to.z - from.z) * t;
      if (heightAt(x, z) > from.y + (to.y - from.y) * t - 0.03) return false;
    }
    return true;
  };
  const lowPaths = new Map();
  const routeIndexAt = ([lat, lng]) => { const [x, z] = toXZ(lat, lng); return nearestIndex(new THREE.Vector3(x, 0, z)); };
  const lakeStart = routeIndexAt(ATTABAD.axis[0]);
  const lakeEnd = routeIndexAt(ATTABAD.axis[ATTABAD.axis.length - 1]);
  stations.forEach((st, k) => {
    if (!st.stop.flyLow || k >= stations.length - 1) return;
    // The low run is the lake: from the landslide dam up to Hussaini, plus a little road beyond.
    const fStart = Math.max(stopIdx[k] + 2, lakeStart);
    const fEnd = Math.min(stopIdx[k + 1] - 2, lakeEnd + 2); // past the lake the valley bends: the climb starts here
    const N = 260;
    const lakeY = ATTABAD.level * V;
    const centre = new THREE.CatmullRomCurve3(lakeLine.filter((_, i) => i % 4 === 0)).getSpacedPoints(N);
    gauss(centre, (v) => v.x, (v, a) => { v.x = a; }, 2, 6);
    gauss(centre, (v) => v.z, (v, a) => { v.z = a; }, 2, 6);
    const surface = (x, z) => Math.max(lakeY, heightAt(x, z));
    // Low over the water, so the lake runs away to the horizon between its walls, with the boats and the peaks in frame.
    const cam = centre.map((c) => new THREE.Vector3(c.x, surface(c.x, c.z) + 0.24, c.z));
    // Clear the ground well round the camera, so no slope fills the frame close up; then smooth the climb and dip.
    cam.forEach((c) => {
      let need = 0;
      for (let a = 0; a < 8; a += 1) {
        for (const r of [0, 0.12, 0.24]) need = Math.max(need, heightAt(c.x + Math.cos(a * 0.785) * r, c.z + Math.sin(a * 0.785) * r) + 0.12 - c.y);
      }
      c.y += Math.max(0, need);
    });
    const ys = cam.map((c) => c.y);
    cam.forEach((c, i) => { let m = 0; for (let j = Math.max(0, i - 10); j <= Math.min(cam.length - 1, i + 10); j += 1) m = Math.max(m, ys[j]); c.y = m; });
    gauss(cam, (v) => v.y, (v, a) => { v.y = a; }, 3, 8);
    // Look as far up the lake as shows before the next bend hides it, just under level; past its head the gaze carries
    // on the way it was going. The gaze's bearing is what is smoothed, so it swings round the bends like a pilot's.
    const END = centre.length - 1;
    const onward = centre[END].clone().sub(centre[END - 24]).divideScalar(24);
    const gaze = cam.map((c, n) => {
      let to = null;
      for (let k = 14; k <= 60; k += 2) {
        const j = Math.min(END, n + k);
        const p = centre[j].clone().addScaledVector(onward, n + k - j);
        p.y = surface(p.x, p.z) + 0.1;
        if (to && !visible(c, p)) break;
        to = p;
      }
      return to.sub(c).setY(0).normalize();
    });
    gauss(gaze, (v) => v.x, (v, a) => { v.x = a; }, 4, 9);
    gauss(gaze, (v) => v.z, (v, a) => { v.z = a; }, 4, 9);
    const look = cam.map((c, n) => c.clone().addScaledVector(gaze[n].normalize(), 3).add(new THREE.Vector3(0, -0.21, 0)));
    lowPaths.set(k, { cam, look, N, fStart, fEnd });
  });
  const lowAt = (lp, u) => {
    const f = Math.min(1, Math.max(0, u)) * lp.N; const a = Math.floor(f); const b = Math.min(lp.N, a + 1); const t = f - a;
    return { pos: lp.cam[a].clone().lerp(lp.cam[b], t), look: lp.look[a].clone().lerp(lp.look[b], t) };
  };

  // ---- Cloud decks: one per hop, lying between the two stations' altitudes and below the cruise. ----
  const decks = stopIdx.slice(0, -1).map((i0, k) => {
    const i1 = stopIdx[k + 1];
    const A = stations[k]; const Bs = stations[k + 1];
    const gA = A.ground.y; const gB = Bs.ground.y;
    // The cloud base sits clear above both approach shots, so each place is seen from under it
    const lift = Math.max(aerialPose(k).pos.y - gA, aerialPose(k + 1).pos.y - gB) + 1.0;
    const deckAt = (u) => gA + (gB - gA) * Math.min(1, Math.max(0, u)) + lift;
    const cruiseY = Math.max(legTop[k] + 1.8, Math.max(gA, gB) + lift + 1.5);
    const puffs = [];
    const put = (x, z, y, size, opacity) => {
      // Keep each puff's base clear of the ground under it and around it
      const r = size * 0.45;
      const top = Math.max(heightAt(x, z), heightAt(x + r, z), heightAt(x - r, z), heightAt(x, z + r), heightAt(x, z - r));
      if (top > y - size * 0.3) return;
      puffs.push(x, y, z, size, rnd(), opacity, top);
    };
    // Around each place, where you climb and drop through it: close-packed puffs.
    const ends = stations[k].stop.flyLow ? [[Bs, 1]] : [[A, 0], [Bs, 1]];
    ends.forEach(([st, u]) => {
      for (let n = 0; n < 90; n += 1) {
        const a = rnd() * Math.PI * 2; const r = 0.6 + Math.sqrt(rnd()) * 9;
        put(st.ground.x + Math.cos(a) * r, st.ground.z + Math.sin(a) * r, deckAt(u) + (rnd() - 0.5) * 0.5, 1.1 + rnd() * 1.7, 0.92);
      }
    });
    // The crossing: a broad sea of cloud along the line, with the peaks standing out of it.
    if (!stations[k].stop.flyLow) {
      for (let n = 0; n < 300; n += 1) {
        const u = 0.05 + rnd() * 0.9;
        const fi = i0 + (i1 - i0) * u;
        const p = routeAt(fi);
        const d = routeAt(fi + 6).sub(routeAt(fi - 6)).setY(0).normalize();
        const lat = (rnd() - 0.5) * 30;
        put(p.x - d.z * lat, p.z + d.x * lat, deckAt(u) + (rnd() - 0.5) * 0.45, 3.4 + rnd() * 5, 0.88);
      }
    }
    return { puffs, deckAt, cruiseY, i0, i1 };
  });

  // The hop between two places, as one continuous camera move Lift-off: rising straight up from where you stood
  const LIFT = 0.42; const DROP = 0.58;
  const logLerp = (a, b, t) => { const la = Math.log(Math.max(1e-3, a)); const lb = Math.log(Math.max(1e-3, b)); return Math.exp(la + (lb - la) * t); };
  const flat2 = (v) => new THREE.Vector3(v.x, 0, v.z);
  const nlerp = (a, b, t) => a.clone().lerp(b, t).normalize();
  const travelPaths = new Map();
  const buildTravel = (k) => {
    const a = dwellPose(k, 1); const b = aerialPose(k + 1);
    const A = stations[k]; const Bs = stations[k + 1];
    const { cruiseY, i0, i1 } = decks[k];
    const refA = Math.min(A.ground.y, a.pos.y) - 0.05;
    const refB = Math.min(Bs.ground.y, b.pos.y) - 0.05;
    const backA = flat2(a.pos).sub(flat2(A.ground)).normalize();
    const backB = flat2(b.pos).sub(flat2(Bs.ground)).normalize();
    const focusA = A.ground.clone().add(new THREE.Vector3(0, A.shot.eye.aim, 0));
    const focusB = Bs.ground.clone().add(new THREE.Vector3(0, 0.1, 0));
    const N = 360;
    const P = []; const F = [];
    for (let n = 0; n <= N; n += 1) {
      const q = n / N;
      const yL = refA + logLerp(a.pos.y - refA, cruiseY - refA, smooth(0, LIFT, q));
      const yD = refB + logLerp(cruiseY - refB, b.pos.y - refB, smooth(DROP, 1, q));
      const fi = i0 + (i1 - i0) * smooth(0.12, 0.88, q);
      const liftP = a.pos.clone().addScaledVector(backA, (yL - a.pos.y) * 0.6);
      const dropP = b.pos.clone().addScaledVector(backB, (yD - b.pos.y) * 0.6);
      const p = liftP.lerp(routeAt(fi), smooth(0.16, 0.44, q)).lerp(dropP, smooth(0.56, 0.84, q));
      p.y = q < 0.5 ? yL : yD;
      p.y = Math.max(p.y, heightAt(p.x, p.z) + 0.2);
      if (q > 0.02 && q < LIFT) clearView(p, focusA);
      if (q > DROP && q < 0.98) clearView(p, focusB);
      P.push(p); F.push(fi);
    }
    // Iron out the bumps from clearing ridges, keeping both ends exactly on the stops.
    const raw = P.map((p) => p.y);
    P.forEach((p, i) => { let m = -Infinity; for (let j = Math.max(0, i - 6); j <= Math.min(N, i + 6); j += 1) m = Math.max(m, raw[j]); p.y = m; });
    gauss(P, (v) => v.y, (v, y) => { v.y = y; }, 3, 9);
    P.forEach((p, i) => { const pin = 1 - smooth(0, 0.03, i / N) * (1 - smooth(0.97, 1, i / N)); p.y += (raw[i] - p.y) * pin; });
    // The gaze: from the last look at the place, down onto it as you rise, out along the line, down onto the next place
    const D = P.map((p, n) => {
      const q = n / N;
      const toward = (t) => t.clone().sub(p).normalize();
      const ahead = routeAt(F[n] + 220); ahead.y = cruiseY - 2.4;
      let d = nlerp(a.look.clone().sub(a.pos).normalize(), toward(focusA), smooth(0, 0.1, q));
      d = nlerp(d, toward(ahead), smooth(0.24, 0.46, q));
      d = nlerp(d, toward(focusB), smooth(0.54, 0.8, q));
      return nlerp(d, b.look.clone().sub(b.pos).normalize(), smooth(0.84, 1, q));
    });
    gauss(D, (v) => v.x, (v, x) => { v.x = x; }, 2, 5);
    gauss(D, (v) => v.y, (v, y) => { v.y = y; }, 2, 5);
    gauss(D, (v) => v.z, (v, z) => { v.z = z; }, 2, 5);
    D[0] = a.look.clone().sub(a.pos).normalize(); D[N] = b.look.clone().sub(b.pos).normalize();
    return { P, D, F, N };
  };
  const travelAt = (k, q) => {
    if (!travelPaths.has(k)) travelPaths.set(k, buildTravel(k));
    const tp = travelPaths.get(k);
    const f = Math.min(1, Math.max(0, q)) * tp.N; const i = Math.floor(f); const j = Math.min(tp.N, i + 1); const t = f - i;
    const pos = tp.P[i].clone().lerp(tp.P[j], t);
    const dir = tp.D[i].clone().lerp(tp.D[j], t).normalize();
    return { pos, look: pos.clone().addScaledVector(dir, 12), fi: tp.F[i] + (tp.F[j] - tp.F[i]) * t };
  };

  // The dive.
  const introEnd = aerialPose(0);
  const introAz = new THREE.Vector3(introEnd.pos.x - introEnd.look.x, 0, introEnd.pos.z - introEnd.look.z).normalize();
  const INTRO_H = 250; const INTRO_R = 115;
  const introH1 = introEnd.pos.y - introEnd.look.y;
  const introR1 = Math.hypot(introEnd.pos.x - introEnd.look.x, introEnd.pos.z - introEnd.look.z);
  const introZoom = (f) => {
    const J = DIVE_OPEN; const zJ = 0.2; const k = 1.35;
    if (f <= J) return zJ * Math.pow(f / J, k);
    const t = (f - J) / (1 - J);
    const m0 = (zJ * k / J) * (1 - J);
    return (2 * t ** 3 - 3 * t ** 2 + 1) * zJ + (t ** 3 - 2 * t ** 2 + t) * m0 + (-2 * t ** 3 + 3 * t ** 2);
  };
  // Each board, kept in frame A board stands left of its landmark.
  const boardHome = stations.map((st) => st.board.position.clone());
  const fitBoards = (aspect) => {
    // Held upright there is no room beside the building, and a board pulled into frame would stand in front of it:
    // the plate on the page names the station instead.
    const room = aspect >= 1.05;
    stations.forEach((st, i) => { st.board.visible = room || !st.landmark; st.board.position.copy(boardHome[i]); });
    if (!room) return;
    const fitCam = camera.clone();
    fitCam.clearViewOffset(); fitCam.zoom = 1;
    fitCam.aspect = aspect;
    fitCam.updateProjectionMatrix();
    const corners = [[-0.74, 0], [0.74, 0], [-0.74, 1.36], [0.74, 1.36]].map(([cx, cy]) => new THREE.Vector3(cx, cy, 0));
    const pt = new THREE.Vector3();
    const worst = (st) => {
      st.board.updateMatrixWorld(true);
      let lo = Infinity; let hi = -Infinity;
      for (let k = 0; k <= 10; k += 1) {
        const { pos, look } = dwellPose(stations.indexOf(st), k / 10);
        fitCam.position.copy(pos); fitCam.up.set(0, 1, 0); fitCam.lookAt(look); fitCam.updateMatrixWorld();
        for (const c of corners) {
          pt.copy(c).applyMatrix4(st.board.matrixWorld).project(fitCam);
          if (pt.z < 1) { lo = Math.min(lo, pt.x); hi = Math.max(hi, pt.x); }
        }
      }
      return { lo, hi };
    };
    stations.forEach((st) => {
      if (!st.landmark) return;
      for (let i = 0; i < 60; i += 1) {
        const { lo, hi } = worst(st);
        if (lo >= -0.93 || hi > 0.2) break; // in frame, or already as far in as the caption allows
        const b = st.board.position;
        b.addScaledVector(st.right, 0.02);
        b.y = heightAt(b.x, b.z) - 0.02;
      }
    });
  };
  if (container.clientWidth && container.clientHeight) fitBoards(container.clientWidth / container.clientHeight);

  // Framing on small screens. The page says which part of the stage its plates leave clear; each place is then centred
  // and sized in that part by moving and zooming the lens, never the camera, so the flight itself stays the same.
  let width = 0; let height = 0;
  let clear = null;
  let frames = null; // per station: zoom and picture offset (px), for the eye-level view
  const subjectOf = (st) => {
    const pts = [];
    const g = st.ground;
    if (st.landmark) {
      const box = new THREE.Box3().setFromObject(st.landmark);
      const fp = st.landmark.userData.footprint;
      const core = new THREE.Box3();
      if (fp) for (const a of [-1, 1]) for (const b of [-1, 1]) core.expandByPoint(new THREE.Vector3(a * fp[0], 0, b * fp[1]).applyMatrix4(st.landmark.matrixWorld));
      else core.copy(box);
      for (const px of [core.min.x, core.max.x]) for (const pz of [core.min.z, core.max.z]) pts.push(new THREE.Vector3(px, g.y, pz), new THREE.Vector3(px, box.max.y, pz));
    }
    const vista = VISTAS[st.stop.id];
    if (vista) pts.push(pointOf(vista));
    return pts;
  };
  const frameAll = () => {
    if (!clear || !width || !height) { frames = null; return; }
    const cam = camera.clone();
    cam.clearViewOffset(); cam.zoom = 1; cam.updateProjectionMatrix();
    const cw = clear.right - clear.left; const ch = clear.bottom - clear.top;
    const pt = new THREE.Vector3();
    frames = stations.map((st, i) => {
      const pts = subjectOf(st);
      let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
      for (const u of [0, 0.5, 1]) {
        const { pos, look } = eyePose(i, u);
        cam.position.copy(pos); cam.up.set(0, 1, 0); cam.lookAt(look); cam.updateMatrixWorld();
        for (const p of pts) {
          pt.copy(p).project(cam);
          if (pt.z >= 1) continue;
          x0 = Math.min(x0, pt.x); x1 = Math.max(x1, pt.x); y0 = Math.min(y0, pt.y); y1 = Math.max(y1, pt.y);
        }
      }
      if (!(x1 > x0) || !(y1 > y0)) return { zoom: 1, x: 0, y: 0 };
      const w = ((x1 - x0) / 2) * width; const h = ((y1 - y0) / 2) * height;
      const zoom = THREE.MathUtils.clamp(Math.min((cw * 0.92) / w, (ch * 0.74) / h), 0.72, 2.1);
      // Where the subject's middle would land, against where it should: a touch below the middle, so it has sky.
      const mx = width / 2 + ((x0 + x1) / 4) * width * zoom; const my = height / 2 - ((y0 + y1) / 4) * height * zoom;
      // Where it is too tall to fit, its foot stays in the picture: the landmark comes before the summit over it.
      const foot = height / 2 - (y0 / 2) * height * zoom;
      return { zoom, x: mx - (clear.left + cw / 2), y: Math.max(my - (clear.top + ch * 0.56), foot - (clear.bottom - ch * 0.07)) };
    });
  };
  const lens = { zoom: 1, x: 0, y: 0 };
  const setLens = (s) => {
    const air = frames ? { x: width / 2 - (clear.left + clear.right) / 2, y: height / 2 - (clear.top + clear.bottom) / 2 } : { x: 0, y: 0 };
    const at = frames ? frames[s.index] : { zoom: stations[s.index].shot.eye.zoom || 1, x: 0, y: 0 };
    let k = 0; let inside = 1;
    if (s.phase === 'intro') inside = smooth(0.55, 1, s.f);
    else if (s.phase === 'dwell') k = smooth(0, SWOOP * 1.15, s.f);
    else if (s.phase === 'travel') k = 1 - smooth(0, 0.3, s.f);
    else k = 1 - smooth(0, 0.6, s.f);
    lens.zoom = Math.exp(Math.log(at.zoom) * k * inside);
    lens.x = (air.x + (at.x - air.x) * k) * inside;
    lens.y = (air.y + (at.y - air.y) * k) * inside;
  };

  // The coastal cloud layer Fair-weather cumulus over Karachi and the coast to Makli: base about 1,180 m
  const C_BASE = decks[0].deckAt(0) - 0.2;
  const C_THICK = Math.max(0.9, decks[0].cruiseY - 0.6 - C_BASE);
  const C_MID = C_BASE + C_THICK * 0.5;
  // Where the descent's path crosses the middle of the layer (bisection on its height).
  const introPosAt = (z) => {
    const lk = stations[0].ground.clone().lerp(introEnd.look, smooth(0, 1, z));
    const p = lk.clone().addScaledVector(introAz, logLerp(INTRO_R, introR1, z));
    p.y = lk.y + logLerp(INTRO_H, introH1, z);
    return p;
  };
  let zLo = 0; let zHi = 1;
  for (let i = 0; i < 40; i += 1) { const zm = (zLo + zHi) / 2; if (introPosAt(zm).y > C_MID) zLo = zm; else zHi = zm; }
  const crossing = introPosAt((zLo + zHi) / 2);
  const kGround = stations[0].ground; const mGround = stations[1].ground;
  const cover = bakeCloudCover({
    box: { x0: kGround.x - 150, x1: kGround.x + 150, z0: kGround.z - 150, z1: kGround.z + 150 },
    noiseData: shared.noise.value.image.data,
    heightAt,
    wells: [
      { x: crossing.x, z: crossing.z, sigma: 2.6, amount: 0.3 },
      { x: kGround.x, z: kGround.z, sigma: 2.4, amount: -0.5 },
      { x: mGround.x, z: mGround.z, sigma: 3.0, amount: -0.5 },
    ],
  });
  keep(cover.tex);
  setCloudCover(shared.clouds, cover, C_BASE, C_THICK);
  const cloudLayer = makeCloudLayer({ cover, uniforms: shared.clouds, noise: shared.noise, sun: atmos.uSun, fog: scene.fog, keep });
  cloudLayer.position.y = C_BASE;
  scene.add(cloudLayer);
  const topAt = (x, z, t = 0) => C_BASE + C_THICK * cover.top(x, z, t);
  // How deep inside an actual cloud a point is, 0 to 1: the field where it is
  const insideCloud = (p) => {
    const c = cover.sample(p.x, p.z, time.value);
    if (c < 0.05) return 0;
    const out = Math.max(C_BASE - p.y, p.y - topAt(p.x, p.z, time.value), 0);
    return smooth(0.06, 0.45, c) * (1 - smooth(0, 0.35, out));
  };
  // The first hop's puffs, re-placed on the field: only inside its clouds, sized and lifted by how thick the cloud is
  {
    const puffs = [];
    const putC = (x, z, big) => {
      const c = cover.sample(x, z, 0);
      if (c < 0.42) return;
      const y = C_BASE + (topAt(x, z) - C_BASE) * (0.3 + rnd() * 0.45);
      const size = (big ? 1.1 : 0.7) + c * (big ? 2.4 : 1.6) * (0.75 + rnd() * 0.5);
      const r = size * 0.45;
      const top = Math.max(heightAt(x, z), heightAt(x + r, z), heightAt(x - r, z), heightAt(x, z + r), heightAt(x, z - r));
      if (top > y - size * 0.3) return;
      puffs.push(x, y, z, size, rnd(), 0.9, top);
    };
    // Thick where the descent goes through, and around both stations.
    for (let n = 0; n < 1400 && puffs.length < 260 * PUFF; n += 1) {
      const a = rnd() * Math.PI * 2; const r = Math.sqrt(rnd()) * 7;
      putC(crossing.x + Math.cos(a) * r, crossing.z + Math.sin(a) * r, false);
    }
    [kGround, mGround].forEach((g) => {
      for (let n = 0; n < 900; n += 1) {
        const a = rnd() * Math.PI * 2; const r = 2 + Math.sqrt(rnd()) * 12;
        putC(g.x + Math.cos(a) * r, g.z + Math.sin(a) * r, false);
      }
    });
    // Along the crossing, wider.
    const d0 = decks[0];
    for (let n = 0; n < 2200 && puffs.length < 900 * PUFF; n += 1) {
      const u = 0.05 + rnd() * 0.9;
      const fi = d0.i0 + (d0.i1 - d0.i0) * u;
      const p = routeAt(fi);
      const d = routeAt(fi + 6).sub(routeAt(fi - 6)).setY(0).normalize();
      const lat = (rnd() - 0.5) * 34;
      putC(p.x - d.z * lat, p.z + d.x * lat, true);
    }
    d0.puffs = puffs;
  }

  const aperture = { x: 0, y: 0, k: 0 };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let progressRoute = 0;
  let wispStream = 0;
  let lastCam = null;
  let cloudsAlive = false;

  function place(progress) {
    const s = sampleTimeline(segs, stops, progress);
    setLens(s);
    const last = stops.length - 1;
    let pos; let look; let bank = 0; let cloud = 0;
    if (s.phase === 'intro') {
      const z = introZoom(s.f);
      look = stations[0].ground.clone().lerp(introEnd.look, smooth(0, 1, z));
      pos = look.clone().addScaledVector(introAz, logLerp(INTRO_R, introR1, z));
      pos.y = look.y + logLerp(INTRO_H, introH1, z);
      progressRoute = 0;
      // Down through the coastal cloud layer: white-out only while actually inside one of its clouds.
      cloud = insideCloud(pos) * 0.85;
    } else if (s.phase === 'dwell') {
      ({ pos, look } = dwellPose(s.index, s.f));
      progressRoute = stopIdx[s.index];
      if (s.index <= 1) cloud = insideCloud(pos) * 0.85;
    } else if (s.phase === 'travel' && !lowPaths.has(s.index)) {
      const tp = travelAt(s.index, s.f);
      pos = tp.pos; look = tp.look; progressRoute = tp.fi;
      // How deep in the deck the camera is: the white-out as you pass through it.
      const deck = decks[s.index];
      const u = (tp.fi - deck.i0) / (deck.i1 - deck.i0);
      // The first hop climbs through the coastal layer's real clouds; the others through their decks.
      cloud = s.index === 0 ? insideCloud(pos) * 0.85 : (1 - smooth(0.3, 1.0, Math.abs(pos.y - deck.deckAt(u)))) * 0.78;
      // A gentle bank into the turns while crossing.
      const g0 = routeAt(tp.fi); const t0 = routeAt(tp.fi - 30); const t1 = routeAt(tp.fi + 30);
      const d0 = g0.clone().sub(t0).normalize(); const d1 = t1.clone().sub(g0).normalize();
      bank = Math.max(-1, Math.min(1, (d0.x * d1.z - d0.z * d1.x) * 6)) * 4 * deg * smooth(0.3, 0.42, s.f) * (1 - smooth(0.58, 0.7, s.f));
    } else if (s.phase === 'travel') {
      // A hop flown low: over the ridge from the fort, down the valley, then up through the cloud.
      const a = dwellPose(s.index, 1); const b = aerialPose(s.index + 1);
      const i0 = stopIdx[s.index]; const i1 = stopIdx[s.index + 1];
      const lp = lowPaths.get(s.index);
      const deck = decks[s.index];
      // Linger over the valley, then speed up towards the next stop.
      const [Q0, LOW_Q] = LOW_RUN;
      const q = s.f;
      const rs = (lp.fStart - i0) / (i1 - i0); const re = (lp.fEnd - i0) / (i1 - i0);
      let rf;
      if (q < Q0) rf = rs * (q / Q0);
      else if (q < LOW_Q) rf = rs + (re - rs) * ((q - Q0) / (LOW_Q - Q0));
      else { const t = (q - LOW_Q) / (1 - LOW_Q); const m0 = ((re - rs) / (LOW_Q - Q0)) * (1 - LOW_Q) / (1 - re); rf = re + (1 - re) * ((t ** 3 - 2 * t ** 2 + t) * m0 + (-2 * t ** 3 + 3 * t ** 2)); }
      const fi = i0 + (i1 - i0) * rf;
      progressRoute = fi;
      const ground = routeAt(fi);
      // The climb out starts from the low run's own height, so the camera never sinks towards the slopes on the way up.
      const lowTop = Math.max(0.5, lp.cam[lp.N].y - ground.y);
      const alt = lowTop + (deck.cruiseY - ground.y - lowTop) * smooth(LOW_Q, 0.8, q); // straight up, clear of the open ridges
      look = routeAt(fi + 60 + 200 * smooth(LOW_Q, 0.86, q));
      look.y = Math.max(look.y, ground.y + alt * 0.75); // out over the ridges towards the peaks, not down into the slope ahead
      const backPt = routeAt(fi - 40);
      const behind = new THREE.Vector3(backPt.x - ground.x, 0, backPt.z - ground.z).normalize().multiplyScalar(alt * 0.5);
      pos = new THREE.Vector3(ground.x + behind.x, ground.y + alt, ground.z + behind.z);
      const v = lowAt(lp, (q - Q0) / (LOW_Q - Q0));
      if (q < Q0) {
        // Up and over the ridge from the fort, already looking for the lake.
        const t = q / Q0; const e = easeInOut(t);
        const p0 = a.pos; const p1 = lowAt(lp, 0).pos;
        v.pos = p0.clone().lerp(p1, e);
        v.pos.y = p0.y + (p1.y - p0.y) * e + Math.sin(Math.PI * t) * 1.4;
        v.look = a.look.clone().lerp(lowAt(lp, 0.12).look, smooth(0.05, 0.7, t));
      }
      const up2 = smooth(LOW_Q - 0.04, LOW_Q + 0.1, q);
      pos = v.pos.lerp(pos, up2);
      look = v.look.lerp(look, up2);
      const arrive = smooth(0.88, 1, q);
      pos.lerp(b.pos, arrive); look.lerp(b.look, arrive);
      pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + 0.1);
      cloud = (1 - smooth(0.3, 1.0, Math.abs(pos.y - deck.deckAt(rf)))) * 0.78 * smooth(LOW_Q - 0.05, LOW_Q + 0.05, q);
      // A gentle bank into the turns.
      const t0 = routeAt(fi - 30); const t1 = routeAt(fi + 30);
      const d0 = new THREE.Vector3().subVectors(ground, t0).normalize(); const d1 = new THREE.Vector3().subVectors(t1, ground).normalize();
      bank = Math.max(-1, Math.min(1, (d0.x * d1.z - d0.z * d1.x) * 6)) * 6 * deg * (1 - arrive);
    } else {
      const e = easeInOut(s.f);
      const d = dwellPose(last, 1);
      const st = stations[last];
      pos = d.pos.clone().addScaledVector(st.fwd, -9 * e).add(new THREE.Vector3(0, 7.5 * e, 0));
      // Turn from the pass towards the Karakoram and K2 as the line ends.
      look = d.look.clone().lerp(pointOf(K2), smooth(0.15, 1, e));
      progressRoute = segCount;
    }
    // Pointer look-around: strongest when standing at a station, where there is most to see.
    pointer.x += (pointer.tx - pointer.x) * 0.12;
    pointer.y += (pointer.ty - pointer.y) * 0.12;
    const viewDist = pos.distanceTo(look);
    const side = new THREE.Vector3().subVectors(look, pos).cross(up).normalize();
    const sway = s.phase === 'dwell' ? 0.07 : 0.03;
    look.addScaledVector(side, pointer.x * viewDist * sway).add(new THREE.Vector3(0, -pointer.y * viewDist * sway * 0.6, 0));

    camera.position.copy(pos);
    camera.up.set(Math.sin(bank), Math.cos(bank), 0);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    // Wisps stream with the camera's own motion along its view: towards you as you push forward or drop into cloud
    camFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (lastCam) wispStream += tmpV.subVectors(camera.position, lastCam).dot(camFwd) * 1.4;
    lastCam = (lastCam || new THREE.Vector3()).copy(camera.position);
    updateClouds(cloud, wispStream);
    // The decks in view: the hop's own, gathering in the sky as you are about to leave a place and thinning away as you
    const decksInView = [];
    if (s.phase === 'travel') decksInView.push({ deck: decks[s.index], opacity: 1 });
    // On the way in, the first deck's coastal cloud is what you drop through
    if (s.phase === 'intro') decksInView.push({ deck: decks[0], opacity: 1 - smooth(1.2, 6, camera.position.y - (C_BASE + C_THICK)) });
    if (s.phase === 'dwell') {
      if (s.index > 0) decksInView.push({ deck: decks[s.index - 1], opacity: 1 - smooth(0, 0.4, s.f) });
      if (s.index < decks.length) decksInView.push({ deck: decks[s.index], opacity: s.index === 0 ? Math.max(1 - smooth(0, 0.4, s.f), smooth(0.7, 1, s.f)) : smooth(0.7, 1, s.f) });
    }
    fillDeck(decksInView);
    cloudUniforms.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
    // The coastal layer is there from orbit, over Karachi and on the hop to Makli, and breaks up as you settle at Makli.
    let layerOn = 0;
    if (s.phase === 'intro' || (s.phase === 'dwell' && s.index === 0) || (s.phase === 'travel' && s.index === 0)) layerOn = 1;
    else if (s.phase === 'dwell' && s.index === 1) layerOn = 1 - smooth(0, 0.6, s.f);
    shared.clouds.uCloudLayer.value.z = layerOn;
    cloudLayer.visible = layerOn > 0.002;
    cloudsAlive = deckMesh.visible || wispMesh.visible;

    // Haze: close and soft at eye level, thinning as you climb so the long views stay clear.
    const above = Math.max(0.05, camera.position.y - heightAt(camera.position.x, camera.position.z));
    const near = 6 + above * 2.4; const far = 120 + above * 9 + (s.phase === 'outro' ? 260 * s.f : 0);
    scene.fog.near = near * (1 - cloud) + 3 * cloud;
    scene.fog.far = far * (1 - cloud) + 26 * cloud;
    cloudUniforms.uFogNear.value = scene.fog.near;
    cloudUniforms.uFogFar.value = scene.fog.far;
    const lu = cloudLayer.material.uniforms;
    lu.uFogNear.value = scene.fog.near; lu.uFogFar.value = scene.fog.far;
    lu.uPixel.value = (2 * Math.tan((camera.fov * deg) / 2)) / Math.max(1, renderer.domElement.height || 900);
    // Shadows follow what you are looking at.
    const focus = look.clone();
    if (s.phase === 'dwell' || s.phase === 'intro') focus.copy(stations[s.index].ground);
    sunLight.target.position.copy(focus);
    sunLight.position.copy(focus).addScaledVector(sunDir, 40);
    sunLight.target.updateMatrixWorld();
    // The shadow map covers only as much ground as the shot needs
    const span = Math.round(THREE.MathUtils.clamp(camera.position.distanceTo(focus) * 1.35, 2.2, 5.5) * 10) / 10;
    // Nearly everything that casts a shadow stands still, so the map is redrawn when the shot moves off it, and now and
    // then for what does move (the boats, the flag), rather than on every frame.
    const still = s.phase === 'dwell' && s.index < stations.length - 1;
    shadowAge += 1;
    const respan = Math.abs(span - shadowSpan) > 0.4 || (span !== shadowSpan && shadowAge > 20);
    if (respan || shadowAge > (still ? 30 : 5) || shadowAt.distanceTo(focus) > shadowSpan * 0.06) {
      shadowAge = 0; shadowAt.copy(focus);
      renderer.shadowMap.needsUpdate = true;
    }
    cirrus.value = 1 - smooth(6, 40, camera.position.y); // seen from under it, never from orbit
    if (respan) {
      shadowSpan = span;
      const sc = sunLight.shadow.camera;
      sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span;
      sc.updateProjectionMatrix();
      sunLight.shadow.normalBias = 0.012 * (span / 5.5);
    }

    // The bright line is drawn only as far as you have travelled; the dashed line shows the rest.
    const reached = Math.min(segCount, Math.max(0, progressRoute)); const at = Math.min(segCount - 1, Math.floor(reached));
    const shown = Math.max(1, Math.round(drawnFrom[at] + (reached - at) * (drawnFrom[at + 1] - drawnFrom[at])));
    lineMat.dashed = false;
    line.geometry.instanceCount = shown;
    aheadMat.opacity = s.phase === 'travel' ? 0.5 : 0.2;
    line.visible = s.phase !== 'dwell' || s.f < SWOOP;
    ahead.visible = line.visible;
    marker.position.copy(routeAt(progressRoute)).add(new THREE.Vector3(0, 0.02, 0));
    const lowLeg = s.phase === 'travel' && lowPaths.has(s.index);
    // The train's marker steps off the line where it reaches a site, rather than perching on a monument.
    marker.visible = s.phase === 'travel' && cloud < 0.3 && !lowLeg && !stations.some((st) => st.landmark && st.siteDist(marker.position.x, marker.position.z) < 0.05);
    if (lowLeg) { line.visible = false; ahead.visible = false; }
    marker.scale.setScalar(Math.max(0.6, camera.position.distanceTo(marker.position) / 7));
    stations.forEach((st) => { st.board.lookAt(camera.position.x, st.board.position.y, camera.position.z); });
  }

  // The camera trails the scroll position a little, so wheel steps and trackpad flicks glide.
  let current = 0;
  let goal = 0;
  let boardAspect = 0;
  const clock = new THREE.Clock();
  let lastT = 0;
  const render = () => {
    const t = clock.getElapsedTime();
    const dt = Math.min(0.1, t - lastT || 0.016);
    lastT = t;
    time.value = t;
    tickers.forEach((f) => f(t));
    current += (goal - current) * (1 - Math.exp(-dt * 7));
    if (Math.abs(goal - current) < 0.00002) current = goal;
    place(current);
    hazeCull();
    // Close to the ground the lens starts drawing closer in, or a tall phone screen sees through the ground at its feet.
    const nearer = THREE.MathUtils.clamp((camera.position.y - heightAt(camera.position.x, camera.position.z)) * 0.5, 0.025, 0.12);
    if (Math.abs(nearer - camera.near) > camera.near * 0.04) { camera.near = nearer; camera.updateProjectionMatrix(); }
    // The optical centre follows the board's O while it is a small window, then returns to the middle.
    const k = aperture.k;
    const offX = (width / 2 - aperture.x) * k + lens.x * (1 - k); const offY = (height / 2 - aperture.y) * k + lens.y * (1 - k);
    if (camera.zoom !== lens.zoom) { camera.zoom = lens.zoom; camera.updateProjectionMatrix(); }
    if (width && height && (Math.abs(offX) > 0.05 || Math.abs(offY) > 0.05)) {
      camera.setViewOffset(width, height, offX, offY, width, height);
    } else if (camera.view?.enabled) {
      camera.clearViewOffset();
    }
    renderer.render(scene, camera);
    glow?.apply(performance.now());
  };
  let glow = null;
  const resize = () => {
    const w = container.clientWidth; const h = container.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w; height = h;
    renderer.setSize(w, h, false);
    lineMat.resolution.set(w, h);
    camera.aspect = w / h;
    const framing = THREE.MathUtils.clamp((camera.aspect - 0.8) / 0.8, 0, 1);
    if (Math.abs(framing - thirds) > 0.01) { thirds = framing; poseCache.clear(); travelPaths.clear(); }
    // A portrait screen keeps more of the landscape across: a taller lens, up to half as wide again.
    const widen = THREE.MathUtils.clamp(Math.sqrt(1.6 / camera.aspect), 1, 1.5);
    camera.fov = 2 * Math.atan(Math.tan((45 * deg) / 2) * widen) / deg;
    camera.updateProjectionMatrix();
    if (Math.abs(camera.aspect - boardAspect) > 0.02) { boardAspect = camera.aspect; fitBoards(boardAspect); }
    frameAll();
    render();
  };
  // Compile every shader before the first frame, one group at a time and off the main thread
  shadeClouds();
  place(0);
  // What the haze hides is not drawn.
  const hazeItems = [];
  {
    const exempt = new Set();
    [line, ahead, marker, sky, deckMesh, wispMesh, cloudLayer].forEach((root) => root?.traverse((o) => exempt.add(o)));
    baseTiles.forEach((t) => exempt.add(t.mesh));
    scene.updateMatrixWorld(true);
    const s = new THREE.Sphere();
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite) || exempt.has(o) || o.userData.ground || o.frustumCulled === false) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (!mats.every((m) => m && m.fog === true && !m.isShaderMaterial)) return; // unfogged things stay in sight
      let local = null;
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); local = o.boundingSphere; }
      else if (o.geometry) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); local = o.geometry.boundingSphere; }
      if (!local || !Number.isFinite(local.radius)) return;
      if (s.copy(local).applyMatrix4(o.matrixWorld).radius > 15) return; // big things are left to the frustum
      hazeItems.push({ o, local, hidden: false });
    });
  }
  const hazeSphere = new THREE.Sphere();
  const hazeDir = new THREE.Vector3();
  function hazeCull() {
    const far = scene.fog.far + 0.5;
    const eye = camera.position;
    for (const it of hazeItems) {
      hazeSphere.copy(it.local).applyMatrix4(it.o.matrixWorld);
      // Nor what stands on the ground from so high that a whole building is less than a pixel.
      const hide = eye.distanceTo(hazeSphere.center) - hazeSphere.radius > Math.min(far, 260);
      if (hide === it.hidden) continue;
      it.hidden = hide;
      if (hide) it.o.layers.disableAll(); else it.o.layers.set(0);
    }
    // Looking north (-z), the southern rows are the near ones.
    const s = camera.getWorldDirection(hazeDir).z < 0 ? 1 : 0;
    for (const t of baseTiles) {
      const g = (t.box.distanceToPoint(eye) > far ? t.coarse : t.fine)[s];
      if (t.mesh.geometry !== g) t.mesh.geometry = g;
    }
    for (const t of fineTiles) t.mesh.visible = t.box.distanceToPoint(eye) <= far;
    for (const [mesh, ...orders] of groundOrders) if (mesh.geometry !== orders[s]) mesh.geometry = orders[s];
  }
  // All at once, so the browser's compiler threads all have work; progress counts groups as they finish.
  mark('built');
  const groups = scene.children.slice();
  let compiled = 0;
  // While the GPU's compiler threads work, every texture is put on the GPU: the main thread is otherwise idle then.
  const uploadAll = async () => {
    const found = new Set();
    const add = (v) => { if (v?.isTexture && v.image) found.add(v); };
    disposables.forEach(add);
    scene.traverse((o) => {
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      ms.forEach((m) => { Object.values(m).forEach(add); if (m.uniforms) Object.values(m.uniforms).forEach((u) => add(u?.value)); });
    });
    for (const t of found) {
      try { renderer.initTexture(t); } catch { /* uploaded at first use instead */ }
      await breathe();
      checkAbort();
    }
  };
  await Promise.all([
    uploadAll(),
    ...groups.map((g) => renderer.compileAsync(g, camera, scene).catch(() => {}).then(() => {
      compiled += 1;
      if (!signal?.aborted) step(0.2 + 0.7 * (compiled / groups.length));
    })),
  ]);
  mark('compiled');
  // Warm-up, before the ride opens: each part of the world is drawn once, whole and unculled
  {
    const saved = [];
    scene.traverse((o) => { saved.push([o, o.visible, o.frustumCulled]); });
    const parts = scene.children.filter((g) => !g.isLight && g !== sky);
    for (let i = 0; i < parts.length; i += 1) {
      parts.forEach((g, k) => { g.visible = k === i; });
      parts[i].traverse((o) => { o.visible = true; o.frustumCulled = false; });
      try { renderer.render(scene, camera); } catch { /* it compiles at its first real frame instead */ }
      if (i % 3 === 2) { step(0.9 + 0.1 * (i / parts.length)); await breathe(); checkAbort(); }
    }
    saved.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; });
  }
  renderer.shadowMap.autoUpdate = false; // from here the ride says when (see place)
  shadowAge = 1e3;
  mark('warm');
  step(1);
  container.appendChild(renderer.domElement);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  ro?.observe(container);
  resize();
  render();

  // Resolution follows the frame rate: a slower GPU draws fewer pixels rather than drop frames.
  // It never draws fewer pixels than the screen shows, so the boards, stone and snow stay sharp; it starts at full
  // resolution and only the frame rate measured while really moving may lower it.
  const basePR = renderer.getPixelRatio();
  const MIN_SCALE = Math.min(1, 1 / basePR);
  let prScale = 1;
  const setScale = (k) => {
    const next = THREE.MathUtils.clamp(k, MIN_SCALE, 1);
    if (Math.abs(next - prScale) < 0.02) return false;
    prScale = next;
    renderer.setPixelRatio(basePR * prScale);
    renderer.domElement.dataset.pixelRatio = (basePR * prScale).toFixed(2);
    if (width && height) renderer.setSize(width, height, false);
    return true;
  };
  renderer.domElement.dataset.pixelRatio = basePR.toFixed(2);
  // A new scale is a new drawing buffer, which stalls a frame, so it is applied when the camera comes to rest
  let ema = 0; let measured = 0; let lastMoving = -1; let calm = 0; let offerEvery = 240; let offered = false;
  let pending = 0; let restSince = 0;
  const adapt = (now) => {
    const dt = lastMoving < 0 ? 0 : now - lastMoving;
    lastMoving = now;
    if (!dt || dt > 150) { measured = 0; return; } // a fresh start or a stall (a tab switch, a late texture) says nothing about the GPU
    ema = measured ? ema * 0.88 + dt * 0.12 : dt;
    measured += 1;
    if (measured < 20) return;
    if (ema > 21) {
      if (offered) { offerEvery = Math.min(offerEvery * 2, 3600); offered = false; }
      if (glow?.on && prScale <= MIN_SCALE + 0.02 && ema > 24) glow.on = false; // a GPU with nothing left to give
      const k = prScale * Math.max(0.78, Math.sqrt(15.5 / ema));
      pending = pending ? Math.min(pending, k) : k;
      if (ema > 30 && setScale(pending)) { pending = 0; measured = 0; }
      calm = 0;
      return;
    }
    if (offered && measured > 90) offered = false; // the step up held
    if (ema < 18.5 && prScale < 1 && !pending && (calm += 1) > offerEvery) { calm = 0; pending = prScale / 0.88; offered = true; }
  };
  const atRest = (now) => {
    if (!restSince) restSince = now;
    if (pending && now - restSince > 180) { setScale(pending); pending = 0; measured = 0; }
  };

  // The world is alive while it is on screen: clouds boil and drift, the sea runs, the flag flies.
  let frame = 0;
  let settle = 0;
  let onScreen = true;
  let lastDraw = 0;
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; if (onScreen) kick(2); })
    : null;
  io?.observe(container);
  const onVisibility = () => { if (!document.hidden) kick(2); };
  document.addEventListener('visibilitychange', onVisibility);
  const loop = (now = performance.now()) => {
    frame = 0;
    const moving = settle > 0 || current !== goal || Math.abs(pointer.tx - pointer.x) > 0.002 || Math.abs(pointer.ty - pointer.y) > 0.002;
    if (moving) { render(); lastDraw = now; adapt(now); restSince = 0; } else {
      lastMoving = -1;
      atRest(now);
      if (now - lastDraw > 31) { render(); lastDraw = now; }
    }
    if (moving || (onScreen && !document.hidden)) {
      settle -= 1;
      frame = requestAnimationFrame(loop);
    }
  };
  const kick = (frames = 2) => { settle = Math.max(settle, frames); if (!frame) frame = requestAnimationFrame(loop); };
  const onPointer = (e) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    kick(1);
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  let disposed = false;
  // The glow is not part of the wait: its three small shaders compile in the background once the ride is open.
  const glowTimer = window.setTimeout(async () => {
    if (disposed) return;
    const g = makeGlow(renderer);
    try { await g.prepare(); } catch { g.dispose(); return; }
    if (disposed) { g.dispose(); return; }
    glow = g; kick(1);
  }, 1600);
  lateLoads.forEach((p) => p.then(() => { if (!disposed) kick(1); }));

  return {
    setProgress(p, { jump = false } = {}) {
      goal = p;
      if (jump) current = p;
      kick(2);
    },
    /** Where the board's O is on the canvas (CSS px) and how strongly the camera should centre on it (0-1). */
    setAperture(x, y, k) {
      if (aperture.x === x && aperture.y === y && aperture.k === k) return;
      aperture.x = x; aperture.y = y; aperture.k = Math.min(1, Math.max(0, k));
      kick(1);
    },
    /** The part of the stage the page's plates leave clear (stage px), or null to use the whole of it. */
    setClear(rect) {
      const same = clear && rect ? ['left', 'right', 'top', 'bottom'].every((k) => Math.abs(clear[k] - rect[k]) < 1) : clear === rect;
      if (same) return;
      clear = rect && rect.right - rect.left > 80 && rect.bottom - rect.top > 80 ? rect : null;
      frameAll();
      kick(2);
    },
    dispose() {
      disposed = true;
      window.clearTimeout(glowTimer);
      glow?.dispose();
      Promise.all(lateLoads).then(() => disposables.forEach((d) => d.dispose?.()));
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      ro?.disconnect();
      io?.disconnect();
      disposables.forEach((d) => d.dispose?.());
      renderer.dispose();
      renderer.forceContextLoss?.();
      renderer.domElement.remove();
    },
  };
}
