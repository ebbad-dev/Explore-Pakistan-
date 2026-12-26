// Water for the Indus line's Attabad Lake: the lake surface itself, the wooden boats that ferry visitors across it
import * as THREE from 'three';
import './indusAir.js'; // first: it edits the light chunk used below
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLOUD_COVER_GLSL } from './indusClouds.js';

const SCALE = 0.004; // metres to scene km, at the landmarks' 4x
export const BOAT_COUNT = 4;
// The boats are drawn half as large again as the landmarks' 4x, so they read from the drone's height over the lake.
const BOAT_SCALE = SCALE * 1.5;
export const BOAT_LENGTH = 11 * BOAT_SCALE;

// Direct sunlight scaled by the baked mountain shade and the cloud above (tSun, set in the shader).
const LIGHTS_WITH_SUN = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= tSun;',
);

// The lake's material.
export function lakeMaterial({ shared, local, patchKm, boats, fall, inflow, flow, mirror }) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: shared.time,
      uSunW: shared.sun,
      uNoise: shared.noise,
      uLight: local.light,
      uSat: local.sat,
      uSatOn: local.satOn,
      uPatchKm: { value: patchKm },
      uMirror: { value: mirror },
      uBoats: boats,
      uFall: fall,
      uInflow: { value: inflow },
      uFlow: { value: flow },
      ...shared.clouds,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aDepth;
        attribute vec2 aPatchUv;
        varying float vDepth;
        varying vec2 vPUv;
        varying vec3 vLakeW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDepth = aDepth;
        vPUv = aPatchUv;
        vLakeW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform vec3 uSunW;
        uniform sampler2D uNoise;
        uniform sampler2D uLight;
        uniform sampler2D uSat;
        uniform float uSatOn;
        uniform vec2 uPatchKm;
        uniform highp sampler2D uMirror;
        uniform vec4 uBoats[ ${BOAT_COUNT} ];
        uniform vec3 uFall;
        uniform vec3 uInflow;
        uniform vec2 uFlow;
        varying float vDepth;
        varying vec2 vPUv;
        varying vec3 vLakeW;
        ${CLOUD_COVER_GLSL}
        const mat2 L1 = mat2( 0.6, 0.8, -0.8, 0.6 );
        const mat2 L2 = mat2( 0.384615, -0.923077, 0.923077, 0.384615 );
        const mat2 L3 = mat2( -0.470588, 0.882353, -0.882353, -0.470588 );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wp = vLakeW.xz;
        float px = length( fwidth( wp ) ); // scene km across one pixel here
        vec3 sunW = normalize( uSunW );
        // Cat's paws: slow patches where gusts roughen the water, between glassy slicks; and the long thin
        // wind lines a lake shows from the air, where the surface film gathers, drifting down the gorge.
        float gust = smoothstep( 0.3, 0.72, texture2D( uNoise, wp * 0.42 + uFlow * uTime * 0.004 ).a );
        vec2 wa = vec2( dot( wp, uFlow ), dot( wp, vec2( -uFlow.y, uFlow.x ) ) );
        float lines = smoothstep( 0.55, 0.8, texture2D( uNoise, vec2( wa.x * 0.7 - uTime * 0.0025, wa.y * 16.0 ) ).r );
        // Waves in four sizes, from wind-wave groups a few hundred metres across down to the chop, each the
        // grain's slopes scrolled in its own direction and at its own speed (the small ones slowest), so
        // they cross and re-form instead of sliding as one sheet. The grain is mipmapped: far off, where a
        // pixel spans many waves, they calm to a sheen.
        vec2 r0 = ( texture2D( uNoise, L3 * wp * 2.3 + uFlow * uTime * 0.011 ).gb - 0.5 ) * L3;
        vec2 r1 = ( texture2D( uNoise, L1 * wp * 6.5 + uFlow * uTime * 0.021 ).gb - 0.5 ) * L1;
        vec2 r2 = ( texture2D( uNoise, L2 * wp * 18.0 + vec2( 0.034, -0.019 ) * uTime ).gb - 0.5 ) * L2;
        vec2 r3 = ( texture2D( uNoise, L3 * wp * 51.0 - vec2( 0.027, 0.052 ) * uTime ).gb - 0.5 ) * L3;
        float calm = smoothstep( 0.0, 5.0, vDepth ) * ( 1.0 - 0.6 * lines ); // the shallows and the wind lines lie still
        vec2 wg = ( r0 * 1.6 + r1 * 1.5 + r2 * 1.5 + r3 * 1.2 ) * mix( 0.35, 1.0, gust ) * mix( 0.4, 1.0, calm );
        wg /= max( 1.0, length( wg ) / 0.42 ); // no slope steeper than real wind waves (about 23 degrees)
        float fn = texture2D( uNoise, wp * 85.0 + vec2( uTime * 0.012, -uTime * 0.008 ) ).r;
        float fn2 = texture2D( uNoise, L2 * wp * 210.0 - vec2( uTime * 0.021, uTime * 0.017 ) ).r;

        float foam = 0.0;
        // The waterline: a wet edge where the lake meets the rock (at least a pixel or two wide, so it holds
        // from the air), and lapping bands just off it.
        float edgeW = max( 1.2, fwidth( vDepth ) * 1.6 );
        foam += ( 1.0 - smoothstep( 0.0, edgeW, vDepth ) ) * 0.7;
        float lap = 0.5 + 0.5 * sin( vDepth * 1.7 - uTime * 1.2 + fn * 5.0 );
        foam += ( 1.0 - smoothstep( edgeW, edgeW * 3.5, vDepth ) ) * smoothstep( 0.62, 0.95, lap ) * 0.4;

        // Boats: a churned trail behind the stern and the two arms of the wake, 19.5 degrees either side of
        // the track (the Kelvin angle, the same at any speed), with the wake's cross-waves between them.
        vec2 wakeG = vec2( 0.0 );
        for ( int i = 0; i < ${BOAT_COUNT}; i ++ ) {
          vec2 d = wp - uBoats[ i ].xy;
          vec2 f = uBoats[ i ].zw;
          float back = -dot( d, f ) + ${(BOAT_LENGTH / 2).toFixed(4)}; // behind the bow
          float side = dot( d, vec2( -f.y, f.x ) );
          float bk = max( back, 0.0 );
          float ahead = step( 0.0, back );
          float fade = 1.0 - smoothstep( 0.02, 0.3, bk );
          float armW = 0.005 + bk * 0.03;
          float arm = abs( abs( side ) - bk * 0.354 );
          // The arms break into short crests rather than running as two clean lines.
          float arms = ( 1.0 - smoothstep( 0.0, armW, arm ) ) * fade * ahead * smoothstep( 0.3, 0.7, fn2 + 0.25 );
          float sb = back - ${BOAT_LENGTH.toFixed(4)}; // behind the stern
          float trail = ( 1.0 - smoothstep( 0.0, 0.007 + max( sb, 0.0 ) * 0.06, abs( side ) ) ) * ( 1.0 - smoothstep( 0.0, 0.2, sb ) ) * step( -0.012, sb );
          float inWedge = ( 1.0 - smoothstep( -armW, armW, abs( side ) - bk * 0.354 ) ) * fade * ahead;
          foam += arms * ( 0.4 + 0.5 * fn ) + trail * ( 0.85 + 0.35 * fn );
          wakeG += f * cos( bk * 80.0 ) * 0.22 * inWedge + vec2( -f.y, f.x ) * sign( side ) * arms * 0.25;
        }
        // The plunge pool under the cascade: churned white, with rings running out over the lake.
        float fd = length( wp - uFall.xy );
        float plunge = 1.0 - smoothstep( 0.0, uFall.z, fd );
        float rings = 0.5 + 0.5 * sin( fd * 240.0 - uTime * 3.2 + fn * 4.0 );
        foam += plunge * ( 0.45 + 0.55 * rings * fn2 + 0.4 * plunge );
        wakeG += ( wp - uFall.xy ) / max( fd, 1e-4 ) * sin( fd * 240.0 - uTime * 3.2 ) * 0.3 * plunge;

        // Attabad's colour: milky with rock flour, which scatters the turquoise back, so it is opaque past a
        // few metres; paler and greener over the shallows; grey-green where the Hunza brings its silt in at
        // the north end, drawn out in streaks by the current.
        float tone = texture2D( uNoise, wp * 0.85 + vec2( uTime * 0.0012, 0.0 ) ).a;
        vec3 wc = mix( vec3( 0.035, 0.5, 0.45 ), vec3( 0.06, 0.6, 0.53 ), smoothstep( 0.25, 0.8, tone ) );
        wc = mix( vec3( 0.16, 0.6, 0.5 ), wc, smoothstep( 0.4, 8.0, vDepth ) );
        float plume = ( 1.0 - smoothstep( 0.15, uInflow.z, length( wp - uInflow.xy ) ) ) * smoothstep( 0.3, 0.7, texture2D( uNoise, L1 * wp * vec2( 2.2, 7.5 ) + uFlow * uTime * 0.006 ).r );
        wc = mix( wc, vec3( 0.2, 0.33, 0.29 ), plume * 0.55 );
        float foamA = clamp( foam, 0.0, 1.0 ) * smoothstep( 0.15, 0.55, fn * 0.7 + foam * 0.5 );
        diffuseColor.rgb = mix( wc, vec3( 0.86, 0.9, 0.9 ), foamA );

        vec3 tN = normalize( vec3( -wg.x - wakeG.x, 1.0, -wg.y - wakeG.y ) );
        vec2 baked = texture2D( uLight, vPUv ).rg;
        float tSun = baked.r * cloudSun( vLakeW, sunW );
        float tSky = mix( 0.7, 1.0, baked.g );`)
      // The body of the water scatters light from within, so the ripples shade it only in part.
      .replace('#include <normal_fragment_maps>', `
        normal = normalize( ( viewMatrix * vec4( normalize( mix( vec3( 0.0, 1.0, 0.0 ), tN, 0.6 ) ), 0.0 ) ).xyz );`)
      .replace('#include <lights_fragment_begin>', LIGHTS_WITH_SUN)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= tSky;
        #include <aomap_fragment>`)
      .replace('#include <opaque_fragment>', `
        vec3 vd = normalize( cameraPosition - vLakeW );
        float rough = smoothstep( 0.002, 0.05, px );
        vec3 rw = reflect( -vd, tN );
        rw.y = abs( rw.y );
        // The mirrored picture lies calmer than the glitter: ripples stretch and break it without scattering it.
        vec3 mw = reflect( -vd, normalize( mix( vec3( 0.0, 1.0, 0.0 ), tN, 0.26 ) ) );
        mw.y = max( abs( mw.y ), 0.015 ); mw = normalize( mw );
        float fres = 0.02 + 0.98 * pow( 1.0 - clamp( dot( vd, normalize( mix( vec3( 0.0, 1.0, 0.0 ), tN, 0.55 ) ) ), 0.0, 1.0 ), 5.0 );
        // What the water mirrors: the ray is followed up the gorge through the land's own heights until it meets a
        // wall (coloured by the imagery there, in its own shade) or clears the rim and finds the sky.
        vec2 go = vec2( mw.x, -mw.z ) / uPatchKm;
        float rt = 0.02 + 0.012 * fn2; float rp = 0.0; float met = 0.0;
        for ( int i = 0; i < 17; i ++ ) {
          if ( textureLod( uMirror, vPUv + go * rt, 0.0 ).r > mw.y * rt ) { met = 1.0; break; }
          rp = rt; rt *= 1.4;
        }
        for ( int i = 0; i < 4; i ++ ) {
          float m = ( rp + rt ) * 0.5;
          if ( textureLod( uMirror, vPUv + go * m, 0.0 ).r > mw.y * m ) rt = m; else rp = m;
        }
        vec2 ruv = vPUv + go * rt;
        vec3 wall = mix( vec3( 0.2, 0.17, 0.12 ), textureLod( uSat, ruv, 1.0 ).rgb, uSatOn ) * ( 0.55 + 0.85 * textureLod( uLight, ruv, 0.0 ).r );
        vec3 skyC = mix( vec3( 0.66, 0.74, 0.82 ), vec3( 0.32, 0.48, 0.72 ), smoothstep( 0.02, 0.7, mw.y ) );
        #ifdef USE_FOG
          skyC = mix( skyC, fogColor, 0.2 );
        #endif
        // The flour-milky water lends its own colour to what it mirrors, so a dark slope never prints black on it.
        vec3 refl = mix( skyC, mix( mix( wall, wc * 0.8, 0.3 ), skyC, smoothstep( 1.5, 9.0, rt ) * 0.45 ), met );
        float clear = 1.0 - foamA;
        // The milky water scatters so much light back that the mirror never takes it over entirely.
        outgoingLight = mix( outgoingLight, refl, clamp( fres * 0.85 + 0.05, 0.0, 0.54 ) * clear );
        // The sun's glitter: tight sparks up close that twinkle as the ripples turn, a broad soft sheen far
        // off; brighter where a gust has roughened the water.
        float sp = pow( max( dot( rw, sunW ), 0.0 ), mix( 420.0, 30.0, rough ) ) * mix( 3.4, 0.55, rough );
        float sparkle = mix( 1.0, 0.35 + 2.4 * smoothstep( 0.55, 0.85, fn2 ), 1.0 - rough );
        outgoingLight += vec3( 1.0, 0.95, 0.82 ) * sp * sparkle * tSun * clear * mix( 0.55, 1.0, gust );
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'indus-lake-2';
  mat.userData.cloudShadows = true; // its own, above
  return mat;
}

// ---- The boats ----

// A non-indexed piece of a boat in one flat colour, in metres.
const piece = (g, hex) => {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng.attributes.uv) ng.deleteAttribute('uv');
  if (!ng.attributes.normal) ng.computeVertexNormals();
  const c = new THREE.Color(hex); const n = ng.attributes.position.count; const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return ng;
};
const boxAt = (w, h, d, x, y, z, hex) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);

// One of Attabad's wooden passenger boats, about 11 m long: a painted plank hull with a raised bow
export function buildBoat({ hull = 0xe9e4d8, band = 0xb0322a, canopy = 0xd8a21e, canopyStripe = 0x1f6f4a } = {}) {
  const L = 11; const B = 2.3;
  const NS = 22; const K = 10;
  const halfBeam = (u) => (B / 2) * (0.8 + 0.2 * Math.sin(u * Math.PI * 0.9)) * (1 - Math.max(0, (u - 0.55) / 0.45) ** 1.7);
  const top = (u) => 0.6 + 0.55 * u ** 3; // the sheer, rising to the bow
  const keel = (u) => -0.4 + 0.5 * u ** 4;
  const ring = (u) => {
    const out = [];
    const b = Math.max(0.002, halfBeam(u)); const yt = top(u); const yb = keel(u);
    for (let k = 0; k <= K; k += 1) {
      const phi = ((k / K) * 2 - 1) * (Math.PI / 2);
      out.push([u * L - L / 2, yt - (yt - yb) * Math.cos(phi) ** 0.7, b * Math.sin(phi)]);
    }
    return out;
  };
  const rings = Array.from({ length: NS + 1 }, (_, i) => ring(i / NS));
  const outer = []; const outerC = []; const inner = []; const innerC = [];
  const hullC = new THREE.Color(hull); const bandC = new THREE.Color(band); const woodC = new THREE.Color(0x8a6440);
  const colourAt = (p, u) => (p[1] > top(u) - 0.22 ? bandC : hullC);
  const tri = (arr, cols, a, b, c, ca, cb, cc) => { arr.push(...a, ...b, ...c); cols.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b); };
  for (let i = 0; i < NS; i += 1) {
    const u0 = i / NS; const u1 = (i + 1) / NS;
    for (let k = 0; k < K; k += 1) {
      const a = rings[i][k]; const b = rings[i][k + 1]; const c = rings[i + 1][k]; const d = rings[i + 1][k + 1];
      tri(outer, outerC, a, c, b, colourAt(a, u0), colourAt(c, u1), colourAt(b, u0));
      tri(outer, outerC, b, c, d, colourAt(b, u0), colourAt(c, u1), colourAt(d, u1));
      tri(inner, innerC, a, b, c, woodC, woodC, woodC);
      tri(inner, innerC, b, d, c, woodC, woodC, woodC);
    }
  }
  const sheet = (pos, col) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  };
  // The transom: the flat stern board.
  const tr = []; const trC = [];
  const r0 = rings[0]; const mid = [-L / 2, top(0), 0];
  for (let k = 0; k < K; k += 1) { tri(tr, trC, mid, r0[k], r0[k + 1], hullC, hullC, hullC); tri(tr, trC, mid, r0[k + 1], r0[k], woodC, woodC, woodC); }
  const parts = [sheet(outer, outerC), sheet(inner, innerC), sheet(tr, trC)];
  // Floorboards, a gunwale cap, benches.
  parts.push(boxAt(L * 0.82, 0.05, B * 0.72, -0.35, 0.12, 0, 0x9b7650));
  for (const x of [-2.6, -1.0, 0.6, 2.2]) parts.push(boxAt(0.32, 0.06, B * 0.86, x, 0.46, 0, 0x6f4c2e));
  // The canopy: four posts and a striped cloth roof.
  const cy = 2.05;
  for (const x of [-3.0, 2.6]) for (const z of [-0.95, 0.95]) parts.push(boxAt(0.07, cy - 0.3, 0.07, x, 0.3, z, 0x5b3f26));
  for (let s = 0; s < 6; s += 1) {
    const x0 = -3.15 + (s * 5.9) / 6;
    parts.push(boxAt(5.9 / 6, 0.06, 2.25, x0 + 5.9 / 12, cy, 0, s % 2 ? canopyStripe : canopy));
  }
  parts.push(boxAt(5.95, 0.12, 0.05, -0.2, cy - 0.1, 1.13, canopy), boxAt(5.95, 0.12, 0.05, -0.2, cy - 0.1, -1.13, canopy));
  // The outboard motor on the transom.
  parts.push(boxAt(0.42, 0.55, 0.36, -L / 2 - 0.12, 0.55, 0, 0x2a2b2e), boxAt(0.12, 0.7, 0.12, -L / 2 - 0.12, -0.15, 0, 0x3a3b3e));
  // Passengers in orange life jackets, two to a bench.
  [[-2.6, -0.5], [-2.6, 0.5], [-1.0, 0.45], [0.6, -0.5], [0.6, 0.5], [2.2, 0.1]].forEach(([x, z], i) => {
    parts.push(boxAt(0.42, 0.62, 0.36, x, 0.52, z, 0xe8662a));
    parts.push(boxAt(0.24, 0.26, 0.24, x, 1.14, z, i % 3 === 0 ? 0x2b2b2b : 0x6a4a35));
  });
  // A small flag on the bow.
  parts.push(boxAt(0.05, 1.1, 0.05, L / 2 - 1.1, top(0.9), 0, 0xdedede));
  parts.push(boxAt(0.6, 0.38, 0.02, L / 2 - 1.1 - 0.32, top(0.9) + 0.7, 0, 0x115740));
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false);
  parts.forEach((p) => p.dispose());
  g.scale(BOAT_SCALE, BOAT_SCALE, BOAT_SCALE);
  return g;
}

// ---- The cascade ----

// White water running down a gully: streaks pour down its length, its edges fray, and it thins where the slope eases.
export function cascadeMaterial({ shared, local, length }) {
  // Pulled towards the camera in depth, so the rock it runs over never pokes through it.
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.time, uNoise: shared.noise, uLight: local.light, uLen: { value: length } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aAcross;
        attribute float aAlong;
        attribute float aSteep;
        attribute vec2 aPatchUv;
        varying float vAcross;
        varying float vAlong;
        varying float vSteep;
        varying vec2 vPUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAcross = aAcross; vAlong = aAlong; vSteep = aSteep; vPUv = aPatchUv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform float uLen;
        uniform sampler2D uNoise;
        uniform sampler2D uLight;
        varying float vAcross;
        varying float vAlong;
        varying float vSteep;
        varying vec2 vPUv;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float s1 = texture2D( uNoise, vec2( vAcross * 0.3 + 0.37, vAlong * 7.0 - uTime * 0.55 ) ).r;
        float s2 = texture2D( uNoise, vec2( vAcross * 0.9 + 0.11, vAlong * 21.0 - uTime * 1.25 ) ).g;
        float s3 = texture2D( uNoise, vec2( vAcross * 1.7 + 0.63, vAlong * 55.0 - uTime * 2.6 ) ).r;
        // A solid white core with frayed edges; the streaks pour down it as light and shade.
        float edge = 1.0 - smoothstep( 0.62, 1.05, abs( vAcross ) + ( s1 - 0.5 ) * 0.6 + ( s3 - 0.5 ) * 0.3 );
        float ends = smoothstep( 0.0, 0.04, vAlong ) * ( 1.0 - smoothstep( uLen - 0.03, uLen, vAlong ) * 0.5 );
        float body = smoothstep( 0.3, 0.7, s2 * 0.6 + s3 * 0.55 );
        float shade = 0.6 + 0.4 * texture2D( uLight, vPUv ).r;
        diffuseColor.rgb = mix( vec3( 0.74, 0.82, 0.86 ), vec3( 1.0 ), body ) * shade;
        diffuseColor.a = edge * ends * mix( 0.78, 1.0, body ) * mix( 0.72, 1.0, vSteep );`);
  };
  mat.customProgramCacheKey = () => 'indus-cascade-1';
  mat.userData.cloudShadows = true; // unlit: nothing to shade
  return mat;
}

/** A soft round puff for the spray over the plunge pool. */
export function mistTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true }); // survives a GPU reset (see drawBoard in indusScene)
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Smooths a run of points in place (x and z only), a moving Gaussian; closed runs wrap around. */
export function smoothXZ(pts, passes, radius, closed = false) {
  for (let p = 0; p < passes; p += 1) {
    const src = pts.map((v) => [v.x, v.z]);
    const n = src.length;
    pts.forEach((v, i) => {
      let sx = 0; let sz = 0; let ws = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const j = closed ? (i + k + n) % n : Math.min(n - 1, Math.max(0, i + k));
        const w = Math.exp(-(k * k) / (radius * radius * 0.5));
        sx += src[j][0] * w; sz += src[j][1] * w; ws += w;
      }
      v.x = sx / ws; v.z = sz / ws;
    });
  }
}
