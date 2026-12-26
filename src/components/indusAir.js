// The ride's air and film: one sun, haze that thickens with distance and glows towards it, a sky with high cirrus,
// and a filmic curve that keeps every colour's hue. All of it is shader code: nothing here is downloaded.
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(0.6, 0.5, 0.62).normalize(); // low, from the south-east
const v3 = (v) => `vec3( ${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)} )`;
const SUN = v3(SUN_DIR);

// Light scattered towards you by the air, for a view ray: the same in the sky and in the haze, so land and sky meet.
const AIR_GLOW = /* glsl */`
  vec3 airGlow( vec3 dir ) {
    float s = max( dot( dir, ${SUN} ), 0.0 );
    float s2 = s * s; float s4 = s2 * s2; float s8 = s4 * s4; float s16 = s8 * s8; float s32 = s16 * s16;
    return vec3( 1.0, 0.694, 0.392 ) * ( s8 * 0.35 + s32 * s32 * 0.6 );
  }`;

// What a polished surface mirrors along a ray: ground below the horizon, haze at it, deep blue overhead.
export const SKY_MIRROR = /* glsl */`
  vec3 skyMirror( vec3 r ) {
    vec3 up = mix( vec3( 0.6, 0.66, 0.72 ), vec3( 0.2, 0.36, 0.62 ), smoothstep( 0.0, 0.7, r.y ) );
    return mix( vec3( 0.2, 0.165, 0.12 ), up, smoothstep( -0.12, 0.06, r.y ) );
  }
  // The sun's own image in a clear coat over the surface.
  float coatGlint( vec3 r, float tight ) { return pow( max( dot( r, ${SUN} ), 0.0 ), tight ); }`;

// A face turned from the sun, or already in the shade, gets none of its light, so its shadow is not looked up either. Done as
// the module loads: the ground's, the water's and the clouds' shaders are cut from this chunk as theirs do.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
  'directLight.color *= ( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 && directLight.color.r > 0.004 ) ? getShadow( directionalShadowMap',
);

let installed = false;
/** Swaps three's flat fog and its unused custom tone curve for the ride's own. Run once, before any material compiles. */
export function installAir() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying vec3 vFogView;\n#endif\n';
  C.fog_vertex = '#ifdef USE_FOG\n\tvFogView = mvPosition.xyz;\n#endif\n';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec3 vFogView;
    ${AIR_GLOW}
    vec3 throughAir( vec3 col ) {
      float d = length( vFogView );
      vec3 dir = ( vec4( vFogView / d, 0.0 ) * viewMatrix ).xyz;
      vec3 haze = fogColor * ( fogColor * ( fogColor * 0.305306 + 0.682171 ) + 0.012523 ); // three hands it over in sRGB
      // Air close to the ground is thickest: valleys below you fill with it, peaks above you stand clear.
      float low = clamp( 1.0 - dir.y * d * 0.26, 0.3, 1.45 );
      // Looking down from high up, only the last stretch of the view runs through it.
      float path = dir.y < -0.02 ? min( d, 6.5 / -dir.y ) : d;
      float air = path / ( path + fogFar * 0.42 ) * 0.52 * low;
      vec3 glow = airGlow( dir );
      col = mix( col, haze * vec3( 0.8, 0.92, 1.06 ) + glow * 0.7, clamp( air, 0.0, 0.8 ) );
      return mix( col, haze + glow, smoothstep( fogNear, fogFar, d ) );
    }
  #endif
`;
  C.fog_fragment = '';
  // The haze goes in while the light is still linear, before the film sees it.
  C.tonemapping_fragment = `
  #ifdef USE_FOG
    gl_FragColor.rgb = throughAir( gl_FragColor.rgb );
  #endif
  #if defined( TONE_MAPPING )
    gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
  #endif
`;
  // The shape of the ACES curve with a softer toe (shade keeps its detail), half on each channel and half on brightness
  // alone: highlights roll off like film, while the flag's green and the boards' yellow stay themselves.
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
  vec3 filmCurve( vec3 x ) { return ( x * ( 2.51 * x + 0.17 ) ) / ( x * ( 2.43 * x + 0.65 ) + 0.18 ); }
  vec3 CustomToneMapping( vec3 color ) {
    vec3 c = max( color * toneMappingExposure, vec3( 0.0 ) );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = max( mix( vec3( l ), c, 1.13 ), vec3( 0.0 ) );
    vec3 keep = c * ( filmCurve( vec3( l ) ).x / max( l, 1e-4 ) );
    keep = mix( keep, vec3( 1.0 ), smoothstep( 0.9, 1.6, max( keep.r, max( keep.g, keep.b ) ) ) * 0.6 );
    return clamp( mix( filmCurve( c ), keep, 0.5 ), 0.0, 1.0 );
  }`);
}

const SKY_VERT = /* glsl */`
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4( position, 1.0 );
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
    gl_Position.z = gl_Position.w * 0.99999; // always at the far plane
  }`;
const SKY_FRAG = /* glsl */`
  uniform vec3 uHorizon; uniform vec3 uZenith; uniform sampler2D uNoise; uniform float uTime; uniform float uCirrus;
  varying vec3 vWorld;
  ${AIR_GLOW}
  void main() {
    vec3 dir = normalize( vWorld - cameraPosition );
    float e = max( dir.y, 0.0 );
    // Below the horizon the sky is exactly the haze's colour, so the far edge of the map dissolves.
    vec3 col = mix( uHorizon, uZenith, pow( e, 0.5 ) );
    float s = max( dot( dir, ${SUN} ), 0.0 );
    // Cirrus: ice drawn out into long streaks by the high wind, and broken into ripples across it.
    vec2 q = dir.xz / ( e + 0.16 );
    vec2 w = vec2( q.x * 0.8 + q.y * 0.6, q.y * 0.8 - q.x * 0.6 ) + vec2( uTime * 0.0012, 0.0 );
    vec2 bend = ( texture2D( uNoise, w * 0.07 ).ra - 0.5 ) * 0.5;
    float broad = texture2D( uNoise, w * vec2( 0.05, 0.1 ) + bend * 0.25 + 0.31 ).r;
    float streak = texture2D( uNoise, w * vec2( 0.13, 0.62 ) + bend ).r;
    float fine = texture2D( uNoise, w * vec2( 0.52, 1.9 ) + bend * 2.0 ).a;
    float ice = smoothstep( 0.46, 0.78, broad ) * smoothstep( 0.3, 0.85, streak * 0.68 + fine * 0.36 );
    ice += smoothstep( 0.6, 0.9, streak * 0.7 + fine * 0.35 ) * 0.25;
    ice *= smoothstep( 0.01, 0.16, dir.y ) * uCirrus;
    col = mix( col, mix( vec3( 0.86, 0.91, 0.97 ), vec3( 1.25, 1.08, 0.88 ), s * s * s ), clamp( ice, 0.0, 1.0 ) * 0.8 );
    col += airGlow( dir );
    col += vec3( 1.0, 0.95, 0.85 ) * smoothstep( 0.9993, 0.9997, s ) * 6.0;
    gl_FragColor = vec4( col, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function skyMaterial({ horizon, noise, time, cirrus }) {
  return new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
    uniforms: { uHorizon: horizon, uZenith: { value: new THREE.Color(0x2563b0) }, uNoise: noise, uTime: time, uCirrus: cirrus },
  });
}

// ---- Leaves ----
/**
 * Crowns that read as foliage instead of facets: light and dark clumps, a surface that catches the sun leaf by leaf, and a
 * ragged outline, all from the noise already on the GPU. Marked per vertex by aLeaf (0 on trunks).
 */
export function foliageMaterial(noise) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = noise;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLeaf;\nvarying float vLeaf; varying vec3 vLeafP; varying vec3 vLeafN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLeaf = aLeaf; vLeafP = position; vLeafN = normal;
        #ifdef USE_INSTANCING
          vLeafP += fract( instanceMatrix[ 3 ].xzx * vec3( 7.13, 5.37, 3.71 ) ) * 4.0;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nvarying float vLeaf; varying vec3 vLeafP; varying vec3 vLeafN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lw = abs( normalize( vLeafN ) ); lw /= lw.x + lw.y + lw.z;
        vec4 la = texture2D( uNoise, vLeafP.zy * 0.62 ); vec4 lb = texture2D( uNoise, vLeafP.xy * 0.62 + 0.37 ); vec4 lc = texture2D( uNoise, vLeafP.xz * 0.62 + 0.71 );
        vec4 leafT = la * lw.x + lb * lw.z + lc * lw.y;
        float clump = leafT.r;
        // Seen edge-on a crown is a fringe of leaves with sky between them.
        float rim = 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
        if ( vLeaf > 0.5 && clump < smoothstep( 0.42, 1.0, rim ) * 0.66 ) discard;
        float lit = smoothstep( 0.3, 0.72, clump );
        diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.36, 0.44, 0.4 ), vec3( 1.22, 1.2, 0.98 ), lit ), vLeaf );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 ls = ( leafT.gb - 0.5 ) * 2.6 * vLeaf;
          vec3 lt = normalize( cross( abs( normal.y ) > 0.9 ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 ), normal ) );
          normal = normalize( normal + lt * ls.x + cross( normal, lt ) * ls.y );
        }`);
  };
  m.customProgramCacheKey = () => 'indus-foliage-1';
  return m;
}
