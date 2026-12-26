// Surface detail for the scene's buildings, drawn in the shader so it stays sharp at any distance: - archDetail
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SKY_MIRROR } from './indusAir.js';

// How much of a mirror each surface carries over its body: glazed tile and polished marble a clear coat, stone hardly any.
const ARCH_GLOSS = { marble: 0.75, tile: 1, copper: 0.8, plaza: 0.3, musalla: 0.35, paving: 0.12, concrete: 0.1, sandstone: 0.1, plaster: 0.06, timber: 0.12 };
export const ARCH_KINDS = {
  marble: 1, sandstone: 2, brick: 3, plaster: 4, concrete: 5, timber: 6, copper: 7, rock: 8, paving: 9, tile: 10, grass: 11, shingle: 12,
  plaza: 13, musalla: 14, ground: 15,
};

const ARCH_NOISE = /* glsl */`
  float archHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
  float archNoise( vec2 p ) {
    vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( archHash( i ), archHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( archHash( i + vec2( 0.0, 1.0 ) ), archHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
  }
  // Four octaves of value noise, read from a texture baked once (see archNoiseTexture): the same values
  // archFbm used to sum in the shader, filtered for free, and a fraction of the compile time (summed in
  // the shader, every call inlined three times over cost seconds of compile per material on Windows).
  float archFbm( vec2 p ) { return texture2D( uArchNoise, p * 0.125 ).r; }
  // How much of a pixel (footprint fw, in metres) a joint line of half width w covers, d metres from the
  // line's centre: the box-filtered coverage, resolving to the line's mean share of the period once the
  // period itself drops under a pixel or two.
  float archLine( float d, float w, float fw, float period ) {
    fw = max( fw, 1e-5 );
    float c = max( 0.0, min( d + fw * 0.5, w ) - max( d - fw * 0.5, -w ) ) / fw;
    return mix( c, 2.0 * w / period, smoothstep( 0.3, 0.9, fw / period ) );
  }
  // How visible per-cell detail of a given size still is (1 when resolved, 0 when sub-pixel).
  float archSeen( float size, vec2 fw ) { return 1.0 - smoothstep( 0.25, 0.75, max( fw.x, fw.y ) / size ); }
  // Courses: rows of height ch, blocks of length bl, each row shifted at random (x: joint cover, yz: cell hashes).
  vec3 archCourses( vec2 uv, float ch, float bl, vec2 fw, float jw ) {
    float row = floor( uv.y / ch );
    float u = uv.x + archHash( vec2( row, 3.7 ) ) * bl;
    float col = floor( u / bl );
    float dv = abs( fract( uv.y / ch + 0.5 ) - 0.5 ) * ch;
    float du = abs( fract( u / bl + 0.5 ) - 0.5 ) * bl;
    float j = max( archLine( dv, jw, fw.y, ch ), archLine( du, jw, fw.x, bl ) );
    return vec3( j, archHash( vec2( col, row ) ), archHash( vec2( row + 11.0, col ) ) );
  }
  vec3 archTiles( vec2 uv, vec2 size, vec2 fw, float jw ) {
    vec2 id = floor( uv / size );
    vec2 d = abs( fract( uv / size + 0.5 ) - 0.5 ) * size;
    float j = max( archLine( d.x, jw, fw.x, size.x ), archLine( d.y, jw, fw.y, size.y ) );
    return vec3( j, archHash( id ), archHash( id.yx + 7.0 ) );
  }
`;

// One projection of the surface: uv in metres on walls, plan on floors and roofs.
const ARCH_SURFACE = /* glsl */`
  void archSurface( vec2 uv, vec2 fw, bool plan, float w, inout vec3 tone, inout float joint, inout vec4 paint, inout float rough ) {
    // No early way out for a faint projection: the noise is read from a texture, which needs its
    // neighbouring pixels to have run the same code.
    vec3 t = vec3( 1.0 ); float j = 0.0; vec4 pa = vec4( 0.0 ); float r = 0.0;
    float macro = archFbm( uv * 0.045 + 3.1 );
    float mid = archNoise( uv * 0.6 + 1.7 );
  #if ARCH_KIND == 1
    // Marble: large slabs (paving on top), each a slightly different white, with faint grey veins; polished.
    vec3 c = plan ? archTiles( uv, vec2( 1.5 ), fw, 0.005 ) : archCourses( uv, 0.75, 1.5, fw, 0.005 );
    float seen = archSeen( 1.0, fw );
    float vein = abs( archFbm( uv * 0.5 + c.yz * 23.0 ) - 0.5 );
    vein = ( 1.0 - smoothstep( 0.0, 0.03, vein ) ) * archSeen( 0.12, fw );
    t *= 1.0 + ( ( c.y - 0.5 ) * 0.045 - vein * 0.06 ) * seen + ( macro - 0.5 ) * 0.05;
    t *= mix( vec3( 1.0 ), vec3( 1.0, 0.982, 0.95 ), c.z * seen );
    j = c.x * 0.2;
    r = ( c.y - 0.5 ) * 0.14 * seen;
  #elif ARCH_KIND == 2
    // Dressed sandstone in courses, each block its own shade of red or buff, with weathering streaks.
    vec3 c = plan ? archTiles( uv, vec2( 1.1, 0.9 ), fw, 0.008 ) : archCourses( uv, 0.46, 1.05, fw, 0.008 );
    float seen = archSeen( 0.5, fw );
    t *= 1.0 + ( c.y - 0.5 ) * 0.16 * seen + ( macro - 0.5 ) * 0.12 + ( mid - 0.5 ) * 0.05;
    t *= mix( vec3( 1.0 ), vec3( 1.04, 0.97, 0.92 ), c.z * seen );
    if ( ! plan ) {
      float streak = archNoise( vec2( uv.x * 1.9, uv.y * 0.04 ) ) * archNoise( vec2( uv.x * 0.31, uv.y * 0.09 + 4.0 ) );
      t *= 1.0 - streak * 0.22;
    }
    j = c.x * 0.22;
  #elif ARCH_KIND == 3
    // Fired or mud brick: small bricks in courses, worn into darker and paler patches, salt bloom low down.
    vec3 c = plan ? archTiles( uv, vec2( 0.3, 0.15 ), fw, 0.008 ) : archCourses( uv, 0.085, 0.3, fw, 0.008 );
    float seen = archSeen( 0.08, fw );
    t *= 1.0 + ( c.y - 0.5 ) * 0.24 * seen + ( macro - 0.5 ) * 0.22 + ( mid - 0.5 ) * 0.08;
    float wear = smoothstep( 0.55, 0.75, archFbm( uv * 0.25 + 9.0 ) );
    pa = vec4( 0.55, 0.45, 0.33, wear * 0.35 );
    j = c.x * 0.3;
  #elif ARCH_KIND == 4
    // Whitewash over rubble: blotchy, streaked, patched.
    float blot = archFbm( uv * 0.35 + 5.0 );
    t *= 1.0 + ( blot - 0.5 ) * 0.1 + ( macro - 0.5 ) * 0.08;
    if ( ! plan ) {
      float streak = archNoise( vec2( uv.x * 2.3, uv.y * 0.05 ) ) * archNoise( vec2( uv.x * 0.4, uv.y * 0.12 + 2.0 ) );
      t *= 1.0 - streak * 0.2;
    }
    pa = vec4( 0.55, 0.5, 0.42, smoothstep( 0.62, 0.8, archFbm( uv * 0.18 + 1.0 ) ) * 0.4 );
  #elif ARCH_KIND == 5
    // Board-marked concrete clad in white: panels with fine seams, faint run marks.
    vec3 c = plan ? archTiles( uv, vec2( 2.4 ), fw, 0.01 ) : archCourses( uv, 1.2, 2.4, fw, 0.01 );
    float seen = archSeen( 1.0, fw );
    t *= 1.0 + ( c.y - 0.5 ) * 0.05 * seen + ( macro - 0.5 ) * 0.06;
    if ( ! plan ) t *= 1.0 - archNoise( vec2( uv.x * 1.4, uv.y * 0.05 ) ) * archNoise( vec2( uv.x * 0.2, uv.y * 0.1 ) ) * 0.14;
    j = c.x * 0.16;
  #elif ARCH_KIND == 6
    // Timber: horizontal boards, each its own brown, with grain.
    vec3 c = archCourses( uv, 0.24, 3.0, fw, 0.012 );
    float seen = archSeen( 0.2, fw );
    float grain = archNoise( vec2( uv.x * 0.7, uv.y * 18.0 + c.y * 9.0 ) );
    t *= 1.0 + ( c.y - 0.5 ) * 0.3 * seen + ( grain - 0.5 ) * 0.22 * archSeen( 0.06, fw ) + ( macro - 0.5 ) * 0.1;
    j = c.x * 0.35;
  #elif ARCH_KIND == 7
    // Copper and bronze gone to verdigris where the rain runs.
    float pat = smoothstep( 0.4, 0.72, archFbm( uv * 0.6 + vec2( 0.0, uv.y * 0.4 ) ) );
    pa = vec4( 0.1, 0.3, 0.22, pat * 0.75 );
    t *= 1.0 + ( mid - 0.5 ) * 0.2;
    r = pat * 0.3;
  #elif ARCH_KIND == 8
    // Rock: strata that wander, joints, lichen and desert varnish.
    float bend = archFbm( vec2( uv.x * 0.05, uv.y * 0.11 ) + 2.0 );
    float strata = sin( ( uv.y + bend * 9.0 ) * 1.4 ) * 0.5 + 0.5;
    float crack = 1.0 - smoothstep( 0.0, 0.035, abs( archFbm( uv * 0.22 + 4.0 ) - 0.5 ) );
    t *= 0.84 + 0.18 * strata * ( plan ? 0.4 : 1.0 ) + ( macro - 0.5 ) * 0.3 + ( mid - 0.5 ) * 0.12;
    t *= 1.0 - crack * 0.35 * archSeen( 0.2, fw );
    pa = vec4( 0.12, 0.1, 0.08, smoothstep( 0.6, 0.85, archFbm( uv * 0.12 + 7.0 ) ) * 0.4 );
  #elif ARCH_KIND == 9
    // Paving: square slabs in a grid, worn paler along the walkways.
    vec3 c = archTiles( uv, vec2( 1.2 ), fw, 0.012 );
    float seen = archSeen( 0.8, fw );
    t *= 1.0 + ( c.y - 0.5 ) * 0.09 * seen + ( macro - 0.5 ) * 0.1 + ( mid - 0.5 ) * 0.04;
    j = c.x * 0.3;
  #elif ARCH_KIND == 10
    // Glazed tile: small squares, a little uneven in colour, glossy.
    vec3 c = archTiles( uv, vec2( 0.22 ), fw, 0.008 );
    float seen = archSeen( 0.18, fw );
    t *= 1.0 + ( c.y - 0.5 ) * 0.22 * seen + ( macro - 0.5 ) * 0.1;
    pa = vec4( 0.88, 0.9, 0.86, step( 0.86, c.z ) * 0.5 * seen );
    j = c.x * 0.25;
    r = -0.25;
  #elif ARCH_KIND == 11
    // Mown lawn: the mower's stripes, worn and dry patches.
    float sw = 4.5;
    float d = abs( fract( uv.x / sw ) - 0.5 ) * sw;
    float stripe = 0.5 + 0.5 * ( archLine( d, sw * 0.25, fw.x, sw ) * 2.0 - 1.0 );
    t *= 1.0 + ( stripe - 0.5 ) * 0.14 + ( macro - 0.5 ) * 0.16 + ( mid - 0.5 ) * 0.08;
    pa = vec4( 0.3, 0.27, 0.1, smoothstep( 0.6, 0.85, archFbm( uv * 0.07 + 3.0 ) ) * 0.4 );
  #elif ARCH_KIND == 12
    // Shingles: overlapping courses of short boards.
    vec3 c = archCourses( uv, 0.3, 0.45, fw, 0.02 );
    float seen = archSeen( 0.25, fw );
    t *= 1.0 + ( c.y - 0.5 ) * 0.3 * seen + ( macro - 0.5 ) * 0.14;
    j = c.x * 0.4;
  #elif ARCH_KIND == 13
    // An open plaza (Faisal Mosque): white marble slabs, and on top a grid of grey granite bands 1.8 m
    // wide on 16 m centres, laid from the plaza's centre line (x = 0, z = -8). Drawn, not modelled, so the
    // bands have no ink outline and blend to the plaza's average tone from far away instead of piling up.
    vec3 c = plan ? archTiles( uv, vec2( 1.6 ), fw, 0.004 ) : archCourses( uv, 0.8, 1.6, fw, 0.006 );
    float seen = archSeen( 1.0, fw );
    float vein = abs( archFbm( uv * 0.45 + c.yz * 19.0 ) - 0.5 );
    vein = ( 1.0 - smoothstep( 0.0, 0.025, vein ) ) * archSeen( 0.12, fw );
    t *= 1.0 + ( ( c.y - 0.5 ) * 0.035 - vein * 0.05 ) * seen + ( macro - 0.5 ) * 0.04;
    j = c.x * 0.14;
    r = -0.12 + ( c.y - 0.5 ) * 0.12 * seen;
    if ( plan ) {
      vec2 g = abs( fract( ( uv - vec2( 0.0, -8.0 ) ) / 16.0 + 0.5 ) - 0.5 ) * 16.0;
      float band = max( archLine( g.x, 0.9, fw.x, 16.0 ), archLine( g.y, 0.9, fw.y, 16.0 ) );
      float speck = archNoise( uv * 7.0 ) * archSeen( 0.15, fw );
      pa = vec4( vec3( 0.26, 0.25, 0.235 ) * ( 0.9 + speck * 0.25 ), band );
      j *= 1.0 - band * 0.6;
    }
  #elif ARCH_KIND == 14
    // A mosque court laid for prayer (Badshahi Mosque): red sandstone slabs ruled by white marble into
    // rows of prayer places (musalla) 1.2 m wide and 2.4 m deep, each outlined by a pointed-arch niche
    // facing the prayer hall (-z), inside squares of broad marble bands 22.5 m apart.
    vec3 c = plan ? archTiles( uv, vec2( 0.6 ), fw, 0.006 ) : archCourses( uv, 0.46, 1.05, fw, 0.008 );
    float seen = archSeen( 0.45, fw );
    t *= 1.0 + ( c.y - 0.5 ) * 0.13 * seen + ( macro - 0.5 ) * 0.12 + ( mid - 0.5 ) * 0.05;
    t *= mix( vec3( 1.0 ), vec3( 1.05, 0.96, 0.92 ), c.z * seen );
    j = c.x * 0.2;
    if ( plan ) {
      float f1 = max( fw.x, fw.y );
      vec2 cell = vec2( 1.2, 2.4 );
      vec2 q = fract( uv / cell );
      vec2 e = abs( q - 0.5 ) * cell;                    // metres from the place's centre lines
      float rows = max( archLine( cell.x * 0.5 - e.x, 0.03, fw.x, cell.x ), archLine( cell.y * 0.5 - e.y, 0.035, fw.y, cell.y ) );
      // The niche: sides 0.45 m out from the centre, springing 0.75 m from the head, a two-centred arch.
      float u = abs( ( q.x - 0.5 ) * cell.x );
      float s = q.y * cell.y;                            // metres back from the head (the hall's side)
      float nw = 0.45; float kp = 0.35; float s0 = 0.75; float R = nw * ( 1.0 + kp );
      float dn = s < s0 ? abs( length( vec2( u + kp * nw, s0 - s ) ) - R ) : ( s < cell.y - 0.2 ? abs( u - nw ) : 1.0 );
      float niche = archLine( dn, 0.022, f1, 1.2 );
      vec2 g = abs( fract( uv / 22.5 + 0.5 ) - 0.5 ) * 22.5;
      float band = max( archLine( g.x, 0.5, fw.x, 22.5 ), archLine( g.y, 0.5, fw.y, 22.5 ) );
      float lines = max( band, max( rows, niche ) * ( 1.0 - band ) );
      pa = vec4( vec3( 0.84, 0.82, 0.77 ), lines );
      j *= 1.0 - lines;
    }
  #elif ARCH_KIND == 15
    // Stony desert ground (Makli's limestone ridge): pale earth with patches of redder soil and grey grit,
    // pebbles and gravel in two sizes, each its own shade, and hairline cracks.
    float f1 = max( fw.x, fw.y );
    float patchy = archFbm( uv * 0.08 + 5.0 );
    t *= 1.0 + ( macro - 0.5 ) * 0.2 + ( mid - 0.5 ) * 0.1 + ( patchy - 0.5 ) * 0.16;
    t *= mix( vec3( 1.0 ), vec3( 1.06, 0.97, 0.88 ), smoothstep( 0.56, 0.74, patchy ) );
    t *= mix( vec3( 1.0 ), vec3( 0.92, 0.94, 0.97 ), smoothstep( 0.6, 0.8, archFbm( uv * 0.05 + 2.0 ) ) );
    for ( int l = 0; l < 2; l ++ ) {
      float cs = l == 0 ? 0.55 : 1.5;
      vec2 id = floor( uv / cs ); vec2 fr = fract( uv / cs ) - 0.5;
      vec2 jt = vec2( archHash( id + float( l ) * 17.0 ), archHash( id.yx + 3.3 ) ) - 0.5;
      float rad = ( 0.1 + archHash( id + 9.1 ) * 0.15 ) * cs;
      float dd = length( ( fr - jt * 0.5 ) * cs );
      float on = step( l == 0 ? 0.3 : 0.55, archHash( id + 5.7 ) );
      float sn = archSeen( cs * 0.7, fw );
      float stone = ( 1.0 - smoothstep( rad - f1 * 0.5, rad + f1 * 0.5, dd ) ) * on * sn;
      float rim = ( 1.0 - smoothstep( rad, rad * 1.35 + f1 * 0.5, dd ) ) * on * sn - stone;
      t *= mix( 1.0, mix( 0.74, 1.2, archHash( id + 2.2 ) ), stone );
      t *= 1.0 - rim * 0.18;
    }
    float crack = 1.0 - smoothstep( 0.0, 0.018, abs( archFbm( uv * 0.32 + 8.0 ) - 0.5 ) );
    t *= 1.0 - crack * 0.22 * archSeen( 0.15, fw );
  #endif
    tone += t * w;
    joint += j * w;
    paint += vec4( pa.rgb * pa.a, pa.a ) * w;
    rough += r * w;
  }
`;

const ARCH_FRAG = /* glsl */`
  float archRough = 0.0;
  {
    vec3 an = normalize( vArchN );
    vec3 aw = pow( abs( an ), vec3( 6.0 ) ); aw /= ( aw.x + aw.y + aw.z );
    vec3 fp = fwidth( vArchP );
    vec3 tone = vec3( 0.0 ); float joint = 0.0; vec4 paint = vec4( 0.0 );
    archSurface( vec2( vArchP.z, vArchP.y ), fp.zy, false, aw.x, tone, joint, paint, archRough );
    archSurface( vec2( vArchP.x, vArchP.y ), fp.xy, false, aw.z, tone, joint, paint, archRough );
    archSurface( vec2( vArchP.x, vArchP.z ), fp.xz, true, aw.y, tone, joint, paint, archRough );
    vec3 col = diffuseColor.rgb * tone;
    if ( paint.a > 0.001 ) col = mix( col, paint.rgb / paint.a * tone, clamp( paint.a, 0.0, 1.0 ) );
    col *= 1.0 - joint;
    // Grime where the walls meet the ground: splash, dust and damp.
    float gy = vArchP.y - uArchGround;
    float grime = ( 1.0 - smoothstep( 0.0, 2.2, gy ) ) * step( -1.5, gy ) * ( 1.0 - aw.y );
    col = mix( col, col * vec3( 0.8, 0.75, 0.68 ), grime * 0.55 );
    diffuseColor.rgb = col;
  }
`;

// The fBm the surfaces read: four octaves of value noise, 0.5 + 0.25 + 0.125 + 0.0625 in amplitude
const ARCH_NOISE_TEX = { value: null };
function bakeArchNoise() {
  const N = 512;
  const acc = new Float32Array(N * N);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let amp = 0.5;
  for (let o = 0; o < 4; o += 1) {
    const period = 8 << o;
    const g = new Float32Array(period * period);
    for (let i = 0; i < g.length; i += 1) g[i] = rnd();
    const cell = N / period;
    const ox = rnd() * period; const oy = rnd() * period; // each octave's lattice shifted, so none line up
    for (let y = 0; y < N; y += 1) {
      const fy = y / cell + oy; const j = Math.floor(fy); let v = fy - j; v = v * v * (3 - 2 * v);
      const j0 = (j % period) * period; const j1 = ((j + 1) % period) * period;
      for (let x = 0; x < N; x += 1) {
        const fx = x / cell + ox; const i = Math.floor(fx); let u = fx - i; u = u * u * (3 - 2 * u);
        const i0 = i % period; const i1 = (i + 1) % period;
        const a = g[j0 + i0]; const b = g[j0 + i1]; const c = g[j1 + i0]; const d = g[j1 + i1];
        acc[y * N + x] += amp * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
      }
    }
    amp *= 0.5;
  }
  const data = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k += 1) data[k] = Math.max(0, Math.min(255, Math.round(acc[k] * 255)));
  const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Gives a landmark material its kind of surface.
export function archDetail(material, kind, frame, ground) {
  const id = ARCH_KINDS[kind];
  const gloss = ARCH_GLOSS[kind] || 0;
  if (!id) return material;
  if (!ARCH_NOISE_TEX.value) ARCH_NOISE_TEX.value = bakeArchNoise();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uArchFrame = frame;
    shader.uniforms.uArchGround = ground;
    shader.uniforms.uArchNoise = ARCH_NOISE_TEX;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uArchFrame;\nvarying vec3 vArchP;\nvarying vec3 vArchN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 aw4 = vec4( transformed, 1.0 );
          vec3 an3 = objectNormal;
          #ifdef USE_INSTANCING
            aw4 = instanceMatrix * aw4;
            an3 = mat3( instanceMatrix ) * an3;
          #endif
          aw4 = modelMatrix * aw4;
          vArchP = ( uArchFrame * aw4 ).xyz;
          vArchN = mat3( uArchFrame ) * ( mat3( modelMatrix ) * an3 );
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#define ARCH_KIND ${id}\n#include <common>\nuniform float uArchGround;\nuniform sampler2D uArchNoise;\nvarying vec3 vArchP;\nvarying vec3 vArchN;\n${gloss ? SKY_MIRROR : ''}\n${ARCH_NOISE}\n${ARCH_SURFACE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ARCH_FRAG}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + archRough, 0.04, 1.0 );');
    if (gloss) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        {
          // The clear coat: the sky (and the ground, from below) by the angle you see it at, and the sun's own spark in it.
          vec3 cv = normalize( vViewPosition );
          vec3 cr = ( vec4( reflect( -cv, normal ), 0.0 ) * viewMatrix ).xyz;
          float cf = 0.04 + 0.96 * pow( 1.0 - clamp( dot( cv, normal ), 0.0, 1.0 ), 5.0 );
          float sunlit = smoothstep( 0.05, 0.3, dot( reflectedLight.directDiffuse, vec3( 0.34 ) ) );
          float coat = ${gloss.toFixed(2)} * ( 1.0 - clamp( archRough * 3.0, 0.0, 0.6 ) );
          outgoingLight = mix( outgoingLight, skyMirror( cr ), cf * coat * 0.8 );
          outgoingLight += vec3( 1.0, 0.92, 0.78 ) * coatGlint( cr, 220.0 ) * coat * sunlit * 1.6;
        }
        #include <opaque_fragment>`);
    }
  };
  material.customProgramCacheKey = () => `arch2-${id}`;
  return material;
}

// ---- Edges ----
const EDGE_FADE = { value: new THREE.Vector2(2.6, 7.5) };
function edgeMaterial(color, opacity) {
  const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uEdgeFade = EDGE_FADE;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vEdgeD;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvEdgeD = -mvPosition.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uEdgeFade;\nvarying float vEdgeD;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= 1.0 - smoothstep( uEdgeFade.x, uEdgeFade.y, vEdgeD );');
  };
  m.customProgramCacheKey = () => 'arch-edge';
  return m;
}

/**
 * The same lines as THREE.EdgesGeometry, in the same order, without its string hashing: corners are welded on positions
 * rounded to 1e-4, as three does, through an integer hash table, and edges are keyed by the welded corner ids.
 */
export function creaseEdges(geometry, thresholdAngle = 1) {
  const thresholdDot = Math.cos(THREE.MathUtils.DEG2RAD * thresholdAngle);
  const index = geometry.getIndex();
  const pos = geometry.getAttribute('position');
  const count = index ? index.count : pos.count;
  // Corner ids: an open-addressing table of rounded positions, sized to stay under half full.
  let cap = 1024; while (cap < pos.count * 2) cap <<= 1;
  const mask = cap - 1;
  const slots = new Int32Array(cap).fill(-1);
  const qs = new Int32Array(pos.count * 3);
  let ids = 0;
  const cornerOf = new Int32Array(pos.count).fill(-1);
  const corner = (v) => {
    const known = cornerOf[v];
    if (known >= 0) return known;
    const qx = Math.round(pos.getX(v) * 1e4); const qy = Math.round(pos.getY(v) * 1e4); const qz = Math.round(pos.getZ(v) * 1e4);
    let h = (Math.imul(qx, 73856093) ^ Math.imul(qy, 19349663) ^ Math.imul(qz, 83492791)) & mask;
    for (;;) {
      const id = slots[h];
      if (id < 0) { slots[h] = ids; qs[ids * 3] = qx; qs[ids * 3 + 1] = qy; qs[ids * 3 + 2] = qz; cornerOf[v] = ids; return ids++; }
      if (qs[id * 3] === qx && qs[id * 3 + 1] === qy && qs[id * 3 + 2] === qz) { cornerOf[v] = id; return id; }
      h = (h + 1) & mask;
    }
  };
  // Open edges: key -> slot in the typed arrays below, or -1 once matched by its twin.
  const open = new Map();
  const edgeV = []; const edgeN = [];
  const out = [];
  const tri = [0, 0, 0]; const cid = [0, 0, 0];
  const P = new Float64Array(9);
  const SHIFT = 2 ** 26;
  for (let i = 0; i < count; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const v = index ? index.getX(i + k) : i + k;
      tri[k] = v; cid[k] = corner(v);
      P[k * 3] = pos.getX(v); P[k * 3 + 1] = pos.getY(v); P[k * 3 + 2] = pos.getZ(v);
    }
    if (cid[0] === cid[1] || cid[1] === cid[2] || cid[2] === cid[0]) continue;
    // Triangle.getNormal: (c - b) x (a - b), normalised.
    const ux = P[6] - P[3]; const uy = P[7] - P[4]; const uz = P[8] - P[5];
    const wx = P[0] - P[3]; const wy = P[1] - P[4]; const wz = P[2] - P[5];
    let nx = uy * wz - uz * wy; let ny = uz * wx - ux * wz; let nz = ux * wy - uy * wx;
    const l2 = nx * nx + ny * ny + nz * nz;
    if (l2 > 0) { const f = 1 / Math.sqrt(l2); nx *= f; ny *= f; nz *= f; } else { nx = 0; ny = 0; nz = 0; }
    for (let j = 0; j < 3; j += 1) {
      const jn = (j + 1) % 3;
      const back = open.get(cid[jn] * SHIFT + cid[j]);
      if (back !== undefined && back >= 0) {
        if (nx * edgeN[back * 3] + ny * edgeN[back * 3 + 1] + nz * edgeN[back * 3 + 2] <= thresholdDot) {
          out.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2], P[jn * 3], P[jn * 3 + 1], P[jn * 3 + 2]);
        }
        open.set(cid[jn] * SHIFT + cid[j], -1);
      } else {
        const key = cid[j] * SHIFT + cid[jn];
        if (!open.has(key)) {
          open.set(key, edgeV.length / 2);
          edgeV.push(tri[j], tri[jn]);
          edgeN.push(nx, ny, nz);
        }
      }
    }
  }
  // Edges no other face shares are always drawn.
  for (const slot of open.values()) {
    if (slot < 0) continue;
    const a = edgeV[slot * 2]; const b = edgeV[slot * 2 + 1];
    out.push(pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}

/** Draws every crease sharper than `threshold` degrees of the meshes under root as one set of fine lines. */
export function addEdges(root, keep, { threshold = 26, color = 0x2a2219, opacity = 0.36 } = {}) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const parts = [];
  const m = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.noEdges || !o.geometry?.attributes.position) return;
    const e = creaseEdges(o.geometry, threshold);
    e.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
    parts.push(e);
  });
  if (!parts.length) return null;
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  const lines = new THREE.LineSegments(keep(merged), keep(edgeMaterial(color, opacity)));
  lines.raycast = () => {};
  lines.renderOrder = 2;
  root.add(lines);
  return lines;
}

// ---- The town's facades ----
const FACADE_FRAG = /* glsl */`
  {
    vec3 fm = vFacL * vFacS;                 // metres in the building's own box
    vec3 ffw = fwidth( fm );
    vec3 an = abs( vFacN );
    if ( vFacade > 0.5 && an.y < 0.5 ) {
      bool alongX = an.z > an.x;
      float width = alongX ? vFacS.x : vFacS.z;
      float u01 = ( alongX ? vFacL.x : vFacL.z ) + 0.5;
      float fwu = alongX ? ffw.x : ffw.z;
      float v = fm.y - 1.0;                   // the box is sunk a metre into the ground
      float fwv = ffw.y;
      float top = vFacS.y - 1.0;
      float faceId = ( alongX ? 0.0 : 2.0 ) + ( ( alongX ? vFacN.z : vFacN.x ) > 0.0 ? 1.0 : 0.0 );
      float blank = step( archHashF( vec2( vFacSeed * 37.0, faceId ) ), 0.22 ) * step( vFacade, 1.5 );
      vec3 wall = diffuseColor.rgb;
      vec3 col = wall;
      float floorH = vFacade > 1.5 ? 3.5 : 3.2;
      float fl = floor( v / floorH );
      float fv = fract( v / floorH ) * floorH; // metres above this floor's slab
      float bays = max( 1.0, floor( width / ( vFacade > 1.5 ? 1.6 : 3.3 ) + 0.5 ) );
      float bu = fract( u01 * bays );
      float bayW = width / bays;
      float bm = abs( bu - 0.5 ) * bayW;      // metres from the bay's centre line
      float bayId = floor( u01 * bays );
      float wh = archHashF( vec2( bayId + vFacSeed * 13.0, fl + faceId * 7.0 ) );
      float resolved = 1.0 - smoothstep( 0.35, 0.9, fwv / floorH );
      float inBody = step( 0.0, v ) * step( v, top - 0.7 );
      // Floor slabs show as a faint line, the parapet's coping as a darker band.
      float slab = archLineF( abs( fract( v / floorH + 0.5 ) - 0.5 ) * floorH, 0.08, fwv, floorH );
      col *= 1.0 - slab * 0.18 * step( floorH * 0.5, v );
      col *= 1.0 - smoothstep( top - 0.7, top - 0.6, v ) * 0.12;
      float glassMix = 0.0; vec3 glass = vec3( 0.0 );
      if ( vFacade > 1.5 ) {
        // Towers: ribbon windows behind mullions.
        float band = archBoxF( fv, 1.0, 2.9, fwv ) * step( floorH * 0.9, v );
        float mull = archLineF( ( 0.5 - abs( bu - 0.5 ) ) * bayW, 0.06, fwu, bayW );
        glassMix = band * ( 1.0 - mull * 0.8 );
        glass = mix( vec3( 0.16, 0.22, 0.28 ), vec3( 0.42, 0.52, 0.6 ), smoothstep( 1.0, 2.9, fv ) * 0.6 + wh * 0.25 );
      } else {
        // Houses: a window per bay with a frame, a sunshade above casting its shadow, a sill below.
        float hw = min( 0.75, bayW * 0.3 );
        float win = archBoxF( bm, -hw, hw, fwu ) * archBoxF( fv, 0.95, 2.35, fwv );
        float frame = archBoxF( bm, -hw - 0.12, hw + 0.12, fwu ) * archBoxF( fv, 0.85, 2.45, fwv ) - win;
        float shade = archBoxF( bm, -hw - 0.3, hw + 0.3, fwu ) * archBoxF( fv, 2.45, 2.75, fwv );
        float streak = archBoxF( bm, -hw * 0.9, hw * 0.9, fwu ) * ( 1.0 - smoothstep( 0.0, 0.85, 0.85 - fv ) ) * step( fv, 0.85 );
        float upper = step( floorH, v );
        // Ground floor: a door in one bay, roller shutters or a small window in the others.
        float door = archBoxF( bm, -0.55, 0.55, fwu ) * archBoxF( fv, 0.0, 2.2, fwv ) * step( v, floorH ) * step( abs( bayId - floor( bays * 0.5 ) ), 0.5 );
        float shutter = archBoxF( bm, -bayW * 0.38, bayW * 0.38, fwu ) * archBoxF( fv, 0.1, 2.5, fwv ) * step( v, floorH ) * step( 0.62, wh ) * ( 1.0 - door );
        win *= upper + ( 1.0 - upper ) * step( wh, 0.62 ) * ( 1.0 - door );
        frame *= upper;
        shade *= upper;
        glassMix = win;
        float lit = step( 0.8, archHashF( vec2( bayId * 3.1 + vFacSeed, fl ) ) );
        glass = mix( vec3( 0.11, 0.13, 0.15 ), vec3( 0.3, 0.36, 0.42 ), smoothstep( 0.95, 2.35, fv ) * 0.7 );
        glass = mix( glass, vec3( 0.58, 0.52, 0.42 ), step( 0.55, wh ) * step( wh, 0.72 ) ); // curtains drawn
        glass = mix( glass, vec3( 0.2, 0.33, 0.27 ), step( 0.88, wh ) * 0.8 );                // green grille
        glass += lit * vec3( 0.04, 0.03, 0.0 );
        col = mix( col, col * 1.12 + 0.04, frame * resolved );
        col *= 1.0 - shade * 0.38 * resolved;
        col *= 1.0 - streak * 0.14 * resolved * ( 0.5 + wh );
        col = mix( col, vec3( 0.16, 0.12, 0.09 ), door * resolved );
        col = mix( col, wall * 0.62 + vec3( 0.05 ), shutter * resolved );
      }
      glassMix *= resolved * ( 1.0 - blank ) * inBody;
      col = mix( col, glass, glassMix );
      // Unresolved: the facade's average, so the town never flickers from altitude.
      vec3 avg = mix( wall, vFacade > 1.5 ? vec3( 0.25, 0.31, 0.37 ) : vec3( 0.2, 0.2, 0.21 ), ( vFacade > 1.5 ? 0.42 : 0.14 ) * ( 1.0 - blank ) );
      col = mix( avg, col, resolved );
      facGlass = max( glassMix, ( 1.0 - resolved ) * ( vFacade > 1.5 ? 0.35 : 0.0 ) );
      // Weather: rain streaks from the parapet, damp at the foot.
      float rain = archNoiseF( vec2( u01 * width * 1.1, v * 0.05 ) ) * archNoiseF( vec2( u01 * width * 0.23 + vFacSeed * 9.0, v * 0.13 ) );
      col *= 1.0 - rain * 0.2;
      col *= 1.0 - ( 1.0 - smoothstep( 0.0, 1.4, v ) ) * 0.18;
      diffuseColor.rgb = col;
    } else if ( vFacade > 0.5 && vFacN.y > 0.5 ) {
      // Flat concrete roofs: grey, patched and stained.
      float n = archNoiseF( fm.xz * 0.25 + vFacSeed * 31.0 );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.6, 0.58, 0.55 ), 0.45 ) * ( 0.86 + n * 0.2 );
    }
  }
`;

const FACADE_HELPERS = /* glsl */`
  float facGlass = 0.0; // how much of this pixel is window glass
  ${SKY_MIRROR}
  float archHashF( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
  float archNoiseF( vec2 p ) {
    vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( archHashF( i ), archHashF( i + vec2( 1.0, 0.0 ) ), f.x ), mix( archHashF( i + vec2( 0.0, 1.0 ) ), archHashF( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
  }
  float archLineF( float d, float w, float fw, float period ) {
    fw = max( fw, 1e-5 );
    float c = max( 0.0, min( d + fw * 0.5, w ) - max( d - fw * 0.5, -w ) ) / fw;
    return mix( c, 2.0 * w / period, smoothstep( 0.3, 0.9, fw / period ) );
  }
  // Box-filtered coverage of the interval [a, b] by a pixel of width fw centred on x.
  float archBoxF( float x, float a, float b, float fw ) {
    fw = max( fw, 1e-5 );
    return clamp( ( min( x + fw * 0.5, b ) - max( x - fw * 0.5, a ) ) / fw, 0.0, 1.0 );
  }
`;

/** The houses' and towers' material: vertex colours tinted per instance, facades drawn in the shader. */
export function facadeMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aFacade;
        varying float vFacade; varying vec3 vFacL; varying vec3 vFacS; varying vec3 vFacN; varying float vFacSeed;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFacade = aFacade;
        vFacL = position;
        vFacN = normal;
        #ifdef USE_INSTANCING
          vFacS = vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) ) / 0.004;
          vFacSeed = fract( dot( instanceMatrix[ 3 ].xz, vec2( 0.7071, 1.3137 ) ) * 3.17 );
        #else
          vFacS = vec3( 10.0 ); vFacSeed = 0.5;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vFacade; varying vec3 vFacL; varying vec3 vFacS; varying vec3 vFacN; varying float vFacSeed;
        ${FACADE_HELPERS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FACADE_FRAG}`)
      .replace('#include <opaque_fragment>', `
        if ( facGlass > 0.01 ) {
          vec3 cv = normalize( vViewPosition );
          vec3 cr = ( vec4( reflect( -cv, normal ), 0.0 ) * viewMatrix ).xyz;
          float cf = 0.12 + 0.88 * pow( 1.0 - clamp( dot( cv, normal ), 0.0, 1.0 ), 5.0 );
          outgoingLight = mix( outgoingLight, skyMirror( cr ), facGlass * clamp( cf * 1.6, 0.0, 0.9 ) );
          outgoingLight += vec3( 1.0, 0.9, 0.72 ) * coatGlint( cr, 90.0 ) * facGlass * 2.0;
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'town-facade-2';
  return m;
}
