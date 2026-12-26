/**
 * The cloud layer over the Karachi coast: fair-weather cumulus at a fixed height, as it really lies on
 * a sunny day there. One coverage field (how thick the cloud is at each point, 0 to 1) drives
 * everything, so all of it agrees:
 *  - the layer seen from orbit and on the way down: white heaps with real relief from above (a short
 *    ray march over the field as a height map), flat grey bases from below, as cumulus have;
 *  - the puffs you fly through, placed only where the field is thick;
 *  - the white-out when the camera is inside a cloud;
 *  - the cloud shadows on the ground and the buildings, cast along the sun's direction.
 * The field drifts with the wind (south-westerly, the sea breeze), and so do the puffs and shadows.
 *
 * The field is baked once on the CPU into a texture: broad weather (wetter over the sea and coast,
 * drier inland), cumulus cells from two octaves of the shared tileable noise, a thick patch where the
 * descent crosses the layer (so you pass through cloud) and sunny gaps over the stations.
 */
import * as THREE from 'three';

// Wind, in scene units (km) per second: towards the north-east (+x east, -z north), about 12 m/s.
export const CLOUD_WIND = new THREE.Vector2(0.011, -0.005);

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Bilinear, wrapping samples of the shared 256x256 noise's height channel, from a mip pyramid (box
// filtered, as the GPU's), so an octave finer than the bake's texels is averaged, not aliased.
function noisePyramid(data, N = 256) {
  const levels = [];
  let cur = new Float32Array(N * N);
  for (let k = 0; k < N * N; k += 1) cur[k] = data[k * 4] / 255;
  let n = N;
  levels.push({ d: cur, n });
  while (n > 8) {
    const m = n / 2; const nx = new Float32Array(m * m);
    for (let j = 0; j < m; j += 1) for (let i = 0; i < m; i += 1) {
      nx[j * m + i] = (cur[(2 * j) * n + 2 * i] + cur[(2 * j) * n + 2 * i + 1] + cur[(2 * j + 1) * n + 2 * i] + cur[(2 * j + 1) * n + 2 * i + 1]) / 4;
    }
    cur = nx; n = m; levels.push({ d: cur, n });
  }
  // texels: how many noise texels (at mip 0) one bake step spans.
  return (texels) => {
    const { d, n: L } = levels[Math.max(0, Math.min(levels.length - 1, Math.round(Math.log2(Math.max(1, texels)))))];
    return (u, v) => {
      const x = u * L - 0.5; const y = v * L - 0.5;
      const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
      const at = (i, j) => d[(((j % L) + L) % L) * L + (((i % L) + L) % L)];
      return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    };
  };
}

// The octaves, in world km per noise tile, each turned so they never line up: two for the cumulus cells,
// a finer one for the heave of their tops.
const K1 = 1 / 41; const K2 = 1 / 13.7; const K3 = 1 / 5.3;
const R1 = [0.8, 0.6]; const R2 = [-0.28, 0.96]; const R3 = [0.6, -0.8];

/**
 * Bakes the coverage field over a box (scene units) around the coast.
 * wells: [{ x, z, sigma, amount }] thick (positive) or clear (negative) patches.
 */
export function bakeCloudCover({ box, size = 1536, noiseData, heightAt, wells = [], seed = 7 }) {
  const pyr = noisePyramid(noiseData);
  const W = box.x1 - box.x0; const D = box.z1 - box.z0;
  const step = W / size;
  const n1s = pyr(step * K1 * 256); const n2s = pyr(step * K2 * 256); const n3s = pyr(step * K3 * 256);
  // Broad weather on a coarse grid: how much of the land within ~25 km is sea (marine air, more
  // cumulus), plus a slow, non-repeating swell of cloudiness from a few random Gaussian blobs.
  const C = 160;
  const sea = new Float32Array(C * C);
  for (let j = 0; j < C; j += 1) {
    for (let i = 0; i < C; i += 1) {
      const x = box.x0 + ((i + 0.5) / C) * W; const z = box.z0 + ((j + 0.5) / C) * D;
      sea[j * C + i] = heightAt(x, z) <= 0.0004 ? 1 : 0;
    }
  }
  const blur = (src, r) => {
    const tmp = new Float32Array(C * C); const out = new Float32Array(C * C);
    for (let j = 0; j < C; j += 1) for (let i = 0; i < C; i += 1) {
      let s = 0; let n = 0;
      for (let k = -r; k <= r; k += 1) { const ii = Math.min(C - 1, Math.max(0, i + k)); s += src[j * C + ii]; n += 1; }
      tmp[j * C + i] = s / n;
    }
    for (let j = 0; j < C; j += 1) for (let i = 0; i < C; i += 1) {
      let s = 0; let n = 0;
      for (let k = -r; k <= r; k += 1) { const jj = Math.min(C - 1, Math.max(0, j + k)); s += tmp[jj * C + i]; n += 1; }
      out[j * C + i] = s / n;
    }
    return out;
  };
  const cellKm = W / C;
  const r = Math.max(1, Math.round(12 / cellKm));
  const seaNear = blur(blur(sea, r), r);
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const blobs = Array.from({ length: 22 }, () => ({ x: box.x0 + rnd() * W, z: box.z0 + rnd() * D, r: 18 + rnd() * 40, a: (rnd() - 0.5) * 0.36 }));
  const broadAt = (x, z) => {
    const fi = Math.min(C - 1.001, Math.max(0, ((x - box.x0) / W) * C - 0.5));
    const fj = Math.min(C - 1.001, Math.max(0, ((z - box.z0) / D) * C - 0.5));
    const i = Math.floor(fi); const j = Math.floor(fj); const u = fi - i; const v = fj - j;
    const at = (ii, jj) => seaNear[jj * C + ii];
    const seaF = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    let b = -0.1 + 0.24 * seaF;
    for (const o of blobs) { const dx = x - o.x; const dz = z - o.z; b += o.a * Math.exp(-(dx * dx + dz * dz) / (2 * o.r * o.r)); }
    for (const w of wells) { const dx = x - w.x; const dz = z - w.z; b += w.amount * Math.exp(-(dx * dx + dz * dz) / (2 * w.sigma * w.sigma)); }
    // Thin away towards the edges of the box.
    const edge = Math.min(x - box.x0, box.x1 - x, z - box.z0, box.z1 - z);
    return b - (1 - smoothstep(0, 22, edge)) * 0.8;
  };
  // The broad weather changes over kilometres (its narrowest well is 2.4 km across), so it is worked out
  // on a coarser grid and read back bilinearly: the same field at a tenth of the cost.
  const BG = Math.min(size, 512);
  const broad = new Float32Array(BG * BG);
  for (let j = 0; j < BG; j += 1) {
    const z = box.z0 + ((j + 0.5) / BG) * D;
    for (let i = 0; i < BG; i += 1) broad[j * BG + i] = broadAt(box.x0 + ((i + 0.5) / BG) * W, z);
  }
  const broadFast = (i, j) => {
    const fi = Math.min(BG - 1.001, Math.max(0, ((i + 0.5) / size) * BG - 0.5));
    const fj = Math.min(BG - 1.001, Math.max(0, ((j + 0.5) / size) * BG - 0.5));
    const i0 = Math.floor(fi); const j0 = Math.floor(fj); const u = fi - i0; const v = fj - j0;
    const k = j0 * BG + i0;
    return (broad[k] * (1 - u) + broad[k + 1] * u) * (1 - v) + (broad[k + BG] * (1 - u) + broad[k + BG + 1] * u) * v;
  };
  // The cumulus cells: two octaves of the noise, turned so they never line up.
  const oct = (f, K, R, x, z) => f((R[0] * x - R[1] * z) * K, (R[1] * x + R[0] * z) * K);
  const data = new Uint8Array(size * size * 2);
  const field = new Float32Array(size * size);
  const heave = new Float32Array(size * size);
  for (let j = 0; j < size; j += 1) {
    const z = box.z0 + ((j + 0.5) / size) * D;
    for (let i = 0; i < size; i += 1) {
      const x = box.x0 + ((i + 0.5) / size) * W;
      const n2 = oct(n2s, K2, R2, x, z);
      const t = smoothstep(0.5, 0.68, oct(n1s, K1, R1, x, z) * 0.5 + n2 * 0.5 + broadFast(i, j));
      const h = oct(n3s, K3, R3, x, z) * 0.6 + n2 * 0.4;
      const k = j * size + i;
      field[k] = t; heave[k] = h;
      data[k * 2] = Math.round(t * 255); data[k * 2 + 1] = Math.round(h * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4;
  tex.needsUpdate = true;
  // The same lookup as the GPU's at mip 0 (bilinear over the baked texels), shifted by the wind.
  const sampleBaked = (arr, x, z) => {
    const fi = ((x - box.x0) / W) * size - 0.5; const fj = ((z - box.z0) / D) * size - 0.5;
    if (fi < 0 || fj < 0 || fi > size - 1 || fj > size - 1) return 0;
    const i = Math.floor(fi); const j = Math.floor(fj); const u = fi - i; const v = fj - j;
    const i1 = Math.min(size - 1, i + 1); const j1 = Math.min(size - 1, j + 1);
    return (arr[j * size + i] * (1 - u) + arr[j * size + i1] * u) * (1 - v) + (arr[j1 * size + i] * (1 - u) + arr[j1 * size + i1] * u) * v;
  };
  const sample = (x, z, t = 0) => sampleBaked(field, x - CLOUD_WIND.x * t, z - CLOUD_WIND.y * t);
  // A cloud's top, as a fraction of the layer's thickness: domed by its thickness, heaving with the
  // finer octave. The same formula as cloudTop() in the GLSL.
  const top = (x, z, t = 0) => {
    const c = sample(x, z, t);
    return Math.pow(c * c * (3 - 2 * c), 0.75) * (0.55 + 0.45 * sampleBaked(heave, x - CLOUD_WIND.x * t, z - CLOUD_WIND.y * t));
  };
  return { tex, box, size, sample, top };
}

/** Shared GLSL: the coverage lookup and the cloud shadow on a point of the ground or a building. */
export const CLOUD_COVER_GLSL = /* glsl */`
  uniform sampler2D uCloudMap;
  uniform vec4 uCloudBox;   // x0, z0, 1 / width, 1 / depth (scene units)
  uniform vec3 uCloudLayer; // base height, full thickness, opacity (0 = no layer)
  uniform vec2 uCloudWind;
  uniform float uCloudTime;
  vec2 cloudUv( vec2 xz ) { return ( xz - uCloudWind * uCloudTime - uCloudBox.xy ) * uCloudBox.zw; }
  // Read at the top level of detail: the map is soft enough not to need filtering, and it is read inside
  // branches and the light loop, where a filtered read would need its neighbours' derivatives.
  float cloudCover( vec2 xz ) { return textureLod( uCloudMap, cloudUv( xz ), 0.0 ).r; }
  float cloudTop( vec2 m ) { return pow( m.r * m.r * ( 3.0 - 2.0 * m.r ), 0.75 ) * ( 0.55 + 0.45 * m.g ); } // m = the map's rg
  // Direct sun left after the cloud above a point (1 = clear). Measured where the sun's ray through
  // the point crosses the lower part of the layer; soft at the edges, and only as dark as a real
  // cumulus shadow (the sky still lights it).
  float cloudSun( vec3 wp, vec3 sun ) {
    if ( uCloudLayer.z < 0.002 || sun.y < 0.05 ) return 1.0;
    float hc = uCloudLayer.x + uCloudLayer.y * 0.3;
    if ( wp.y > hc ) return 1.0;
    float th = cloudCover( wp.xz + sun.xz / sun.y * ( hc - wp.y ) );
    return 1.0 - 0.8 * smoothstep( 0.06, 0.55, th ) * uCloudLayer.z;
  }
`;

/**
 * The uniforms that go with CLOUD_COVER_GLSL; one object shared by every material. Made empty (no
 * layer) before the field exists, so materials can be built first; setCloudCover fills it in.
 */
export function makeCloudUniforms(time) {
  const none = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  none.needsUpdate = true;
  return {
    uCloudMap: { value: none },
    uCloudBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uCloudLayer: { value: new THREE.Vector3(0, 1, 0) },
    uCloudWind: { value: CLOUD_WIND.clone() },
    uCloudTime: time,
  };
}
export function setCloudCover(u, cover, base, thickness) {
  const { box } = cover;
  u.uCloudMap.value = cover.tex;
  u.uCloudBox.value.set(box.x0, box.z0, 1 / (box.x1 - box.x0), 1 / (box.z1 - box.z0));
  u.uCloudLayer.value.set(base, thickness, 0);
}

const LIGHTS_UNDER_CLOUD = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= cloudSun( vCloudW, uCloudSunW );',
);

/**
 * Cloud shadows for ordinary lit materials (buildings, landmarks, trees, the flag): the sun's direct
 * light is dimmed by the same coverage as the ground's. Chains any onBeforeCompile already set.
 */
export function addCloudShadows(material, uniforms, sun) {
  if (material.userData.cloudShadows) return material;
  material.userData.cloudShadows = true;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms, { uCloudSunW: sun });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloudW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vCloudW = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
        #else
          vCloudW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        #endif`);
    // The light loop is still an #include at this point: swap in a copy that dims the sun.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCloudW;\nuniform vec3 uCloudSunW;\n${CLOUD_COVER_GLSL}`)
      .replace('#include <lights_fragment_begin>', LIGHTS_UNDER_CLOUD);
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|cloudsun`;
  material.needsUpdate = true;
  return material;
}

const LAYER_VERT = /* glsl */`
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4( position, 1.0 );
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// Seen from above, the layer's top is the coverage as a height map (domes: thickness^0.7), found by
// marching the view ray down through the slab; lit by the sun with soft self-shadow and a cool sky
// fill. Seen from below, the bases are flat, as cumulus bases are, grey where the cloud is thick and
// bright at the thin edges. Close to the layer it fades: the puffs and the white-out take over there.
const LAYER_FRAG = /* glsl */`
  ${CLOUD_COVER_GLSL}
  uniform sampler2D uNoise;
  uniform vec3 uSunW;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uPixel; // world size of one pixel at unit distance
  uniform float uMapTexel; // world size of one coverage texel
  varying vec3 vWorld;
  vec2 mapLod( vec2 xz, float lod ) { return textureLod( uCloudMap, cloudUv( xz ), lod ).rg; }
  float topLod( vec2 xz, float lod ) { return cloudTop( mapLod( xz, lod ) ); }
  void main() {
    float base = uCloudLayer.x; float H = uCloudLayer.y; float top = base + H;
    vec3 ro = cameraPosition; vec3 rd = normalize( vWorld - ro );
    float dist = length( vWorld - ro );
    // Coverage detail matched to the pixel: far off, the field's mip levels; close, the finest texels.
    float lod = max( 0.0, log2( max( 1e-4, dist * uPixel / uMapTexel ) ) );
    float above = ro.y - top; float below = base - ro.y;
    // Near the layer's height a flat slab would show its flatness up close: there it gives way to the
    // puffs and the white-out, while cloud farther off stays (seen level, as a band at eye height).
    float hd = length( vWorld.xz - ro.xz );
    float fade = max( smoothstep( 0.5, 2.2, max( above, below ) ), smoothstep( 4.0, 14.0, hd ) ) * uCloudLayer.z;
    if ( fade < 0.003 ) discard;
    vec3 sun = normalize( uSunW );
    vec3 col; float alpha; vec3 p;
    if ( ro.y > base ) {
      // March from where the ray enters the slab's top (or from the eye, inside it) down to the base
      // plane, which is this fragment.
      float t0 = max( 0.0, ( top - ro.y ) / rd.y ); float t1 = dist;
      const int STEPS = 22;
      float th = 0.0; float tp = t0; bool hit = false;
      // A per-pixel offset of the steps (interleaved gradient noise) turns stepping bands into fine grain.
      float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
      for ( int i = 0; i <= STEPS; i ++ ) {
        float t = min( t1, mix( t0, t1, ( float( i ) + jit ) / float( STEPS ) ) );
        vec3 q = ro + rd * t;
        vec2 m = mapLod( q.xz, lod );
        if ( q.y <= base + H * cloudTop( m ) + 1e-4 ) { hit = true; th = m.r; t1 = t; break; }
        tp = t;
      }
      if ( !hit ) discard;
      // Refine between the last miss and the hit.
      for ( int i = 0; i < 5; i ++ ) {
        float t = 0.5 * ( tp + t1 ); vec3 q = ro + rd * t; vec2 m = mapLod( q.xz, lod );
        if ( q.y <= base + H * cloudTop( m ) ) { t1 = t; th = m.r; } else { tp = t; }
      }
      p = ro + rd * t1;
      float relH = clamp( ( p.y - base ) / H, 0.0, 1.0 );
      // Frayed edges and cauliflower lumps from the fine noise (finer than the field's texels). It moves
      // with height too, so a heap's flanks billow instead of streaking straight down.
      vec2 dq = p.xz * 0.31 + vec2( p.y * 0.9 + uCloudTime * 0.004, -p.y * 0.6 );
      float fine = textureLod( uNoise, dq, max( 0.0, lod - 1.5 ) ).r * 0.6 + textureLod( uNoise, p.xz * 0.93 - dq * 0.3, max( 0.0, lod - 0.5 ) ).r * 0.4;
      // The noise only eats into a cloud's thin edge; it never makes cloud where the field has none.
      float thd = th - ( 1.0 - fine ) * 0.34 * ( 1.0 - smoothstep( 0.35, 0.85, th ) );
      alpha = smoothstep( 0.0, 0.3, thd );
      // Relief: the slope of the height map plus the lumps; self-shadow towards the sun.
      float e = uMapTexel * exp2( lod ) * 1.5;
      float hx = topLod( p.xz + vec2( e, 0.0 ), lod ) - topLod( p.xz - vec2( e, 0.0 ), lod );
      float hz = topLod( p.xz + vec2( 0.0, e ), lod ) - topLod( p.xz - vec2( 0.0, e ), lod );
      vec2 fg = vec2( textureLod( uNoise, dq, max( 0.0, lod - 1.5 ) ).g, textureLod( uNoise, dq, max( 0.0, lod - 1.5 ) ).b ) - 0.5;
      vec3 n = normalize( vec3( -H * hx / ( 2.0 * e ) - fg.x * 1.0, 1.0, -H * hz / ( 2.0 * e ) - fg.y * 1.0 ) );
      float occl = 0.0;
      for ( int i = 1; i <= 4; i ++ ) {
        // Steps of growing length along the sun's ray (d is the distance covered over the ground).
        float d = e * 1.4 * float( i * i );
        vec3 q = p + sun * ( d / max( 0.15, length( sun.xz ) ) );
        float hq = base + H * topLod( q.xz, lod );
        occl = max( occl, clamp( ( hq - q.y ) / ( H * 0.2 + 1e-3 ), 0.0, 1.0 ) );
      }
      float diff = clamp( dot( n, sun ) * 0.85 + 0.25, 0.0, 1.0 ) * ( 1.0 - occl * 0.6 );
      vec3 lit = vec3( 1.0, 0.98, 0.95 ); vec3 shade = vec3( 0.55, 0.61, 0.72 );
      col = mix( shade, lit, diff );
      // Lower down a heap is darker (less sky reaches its flanks); thin edges glow a little.
      col *= mix( 0.74, 1.0, smoothstep( 0.0, 0.8, relH ) );
      col += vec3( 0.07, 0.06, 0.04 ) * ( 1.0 - alpha );
    } else {
      p = vWorld;
      float th = mapLod( p.xz, lod ).r;
      vec2 dq = p.xz * 0.31 + vec2( uCloudTime * 0.004, 0.0 );
      float fine = textureLod( uNoise, dq, max( 0.0, lod - 1.5 ) ).r;
      float thd = th - ( 1.0 - fine ) * 0.3 * ( 1.0 - smoothstep( 0.35, 0.85, th ) );
      alpha = smoothstep( 0.02, 0.28, thd );
      // A flat base, darker under the thick middle, with a bright rim where the sun shines through.
      col = mix( vec3( 0.86, 0.88, 0.92 ), vec3( 0.47, 0.52, 0.6 ), smoothstep( 0.15, 0.9, thd ) );
      col += vec3( 0.12, 0.1, 0.07 ) * ( 1.0 - smoothstep( 0.05, 0.4, thd ) ) * max( 0.0, -dot( rd, sun ) );
    }
    alpha *= fade;
    if ( alpha < 0.004 ) discard;
    float fogF = smoothstep( uFogNear, uFogFar, length( p - ro ) );
    col = mix( col, uFogColor, fogF * 0.85 );
    gl_FragColor = vec4( col, alpha * ( 1.0 - fogF * 0.5 ) );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The layer mesh: one plane at the cloud base over the whole box. */
export function makeCloudLayer({ cover, uniforms, noise, sun, fog, keep }) {
  const { box, size } = cover;
  const W = box.x1 - box.x0; const D = box.z1 - box.z0;
  const geo = keep(new THREE.PlaneGeometry(W, D, 1, 1));
  geo.rotateX(-Math.PI / 2);
  const mat = keep(new THREE.ShaderMaterial({
    vertexShader: LAYER_VERT,
    fragmentShader: LAYER_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      ...uniforms,
      uNoise: noise,
      uSunW: sun,
      uFogColor: { value: fog.color },
      uFogNear: { value: 20 },
      uFogFar: { value: 400 },
      uPixel: { value: 0.001 },
      uMapTexel: { value: W / size },
    },
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((box.x0 + box.x1) / 2, 0, (box.z0 + box.z1) / 2);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  return mesh;
}
