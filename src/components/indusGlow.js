// Glow: the brightest light (snow in the sun, marble, glitter on water) bleeds a little into its surroundings, as it does in
// a lens. It reads the finished frame back, so the scene's own shaders and its smooth edges are untouched, and it can be
// started late or switched off at any moment.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

export function makeGlow(renderer, { strength = 0.34 } = {}) {
  const target = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, generateMipmaps: false });
  const quarter = target(); const a = target(); const b = target();
  let frame = null;
  const tFrame = { value: null };
  const px = { value: new THREE.Vector2() };
  const bright = pass(/* glsl */`
    uniform sampler2D tFrame; uniform vec2 uPx; varying vec2 vUv;
    void main() {
      vec3 c = ( texture2D( tFrame, vUv + uPx * vec2( -1.0, -1.0 ) ).rgb + texture2D( tFrame, vUv + uPx * vec2( 1.0, -1.0 ) ).rgb
        + texture2D( tFrame, vUv + uPx * vec2( -1.0, 1.0 ) ).rgb + texture2D( tFrame, vUv + uPx ).rgb ) * 0.25;
      gl_FragColor = vec4( c * c * smoothstep( 0.72, 0.98, dot( c, vec3( 0.299, 0.587, 0.114 ) ) ), 1.0 );
    }`, { tFrame, uPx: px });
  const blur = pass(/* glsl */`
    uniform sampler2D tIn; uniform vec2 uStep; varying vec2 vUv;
    void main() {
      vec3 c = texture2D( tIn, vUv ).rgb * 0.1964;
      c += ( texture2D( tIn, vUv + uStep * 1.41 ).rgb + texture2D( tIn, vUv - uStep * 1.41 ).rgb ) * 0.2969;
      c += ( texture2D( tIn, vUv + uStep * 3.29 ).rgb + texture2D( tIn, vUv - uStep * 3.29 ).rgb ) * 0.0945;
      c += ( texture2D( tIn, vUv + uStep * 5.2 ).rgb + texture2D( tIn, vUv - uStep * 5.2 ).rgb ) * 0.0104;
      gl_FragColor = vec4( c, 1.0 );
    }`, { tIn: { value: null }, uStep: { value: new THREE.Vector2() } });
  // Laid over the frame as light: it can brighten, never pass white.
  const lay = pass('uniform sampler2D tIn; uniform float uK; varying vec2 vUv; void main() { gl_FragColor = vec4( texture2D( tIn, vUv ).rgb * uK, 1.0 ); }',
    { tIn: { value: b.texture }, uK: { value: strength } },
    { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bright);
  quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  let born = 0;
  const run = (mat, out) => { quad.material = mat; renderer.setRenderTarget(out); renderer.render(scene, cam); };
  // Compiles off the main thread, each pass for the target it will draw to.
  const prepare = () => Promise.all([[bright, quarter], [blur, a], [lay, null]].map(([mat, out]) => {
    quad.material = mat; renderer.setRenderTarget(out);
    const done = renderer.compileAsync(scene, cam);
    renderer.setRenderTarget(null);
    return done;
  }));
  return {
    on: true,
    prepare,
    /** Once per frame, straight after the scene is drawn. */
    apply(now) {
      if (!this.on) return;
      renderer.getDrawingBufferSize(size);
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
        frame?.dispose();
        frame = new THREE.FramebufferTexture(size.x, size.y);
        frame.minFilter = THREE.LinearFilter; frame.magFilter = THREE.LinearFilter;
        tFrame.value = frame; px.value.set(1 / size.x, 1 / size.y);
        const w = Math.max(2, size.x >> 2); const h = Math.max(2, size.y >> 2);
        quarter.setSize(w, h); a.setSize(w >> 1, h >> 1); b.setSize(w >> 1, h >> 1);
      }
      if (!born) born = now;
      lay.uniforms.uK.value = strength * Math.min(1, (now - born) / 900); // eases in, never a switch
      const auto = renderer.autoClear; const shadows = renderer.shadowMap.needsUpdate;
      renderer.copyFramebufferToTexture(frame);
      renderer.autoClear = false; renderer.shadowMap.needsUpdate = false;
      run(bright, quarter);
      blur.uniforms.tIn.value = quarter.texture; blur.uniforms.uStep.value.set(1 / a.width, 0); run(blur, a);
      blur.uniforms.tIn.value = a.texture; blur.uniforms.uStep.value.set(0, 1 / a.height); run(blur, b);
      run(lay, null);
      renderer.autoClear = auto; renderer.shadowMap.needsUpdate = shadows;
    },
    dispose() { frame?.dispose(); [quarter, a, b].forEach((t) => t.dispose()); [bright, blur, lay].forEach((m) => m.dispose()); quad.geometry.dispose(); },
  };
}
