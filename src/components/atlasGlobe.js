/*
 * Atlas globe: a lit, lightly stylized globe used behind the splash screen and the home hero.
 * Not atlasTerrain.js's DEM-accurate elevation model — this carries no elevation claim — but its
 * surface does draw Pakistan's actual national border, not an abstract blob: a simplified public
 * boundary polygon (community-maintained world.geo.json, itself derived from Natural Earth),
 * centred on the country's approximate centroid. Hovering (or, with no hover input, a tap) eases
 * the camera in and turns the sphere to face Pakistan, so the border reads clearly up close.
 * Everything is drawn procedurally onto a CanvasTexture; nothing is fetched at runtime.
 * Uses three@0.180.0 and no other dependency, matching atlasTerrain.js.
 */
import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { PAKISTAN_BORDER } from '../data/pakistanBorder.js';

export const PAKISTAN_CENTROID = Object.freeze({ lat: 30.3753, lon: 69.3451 });
export const MAX_PIXEL_RATIO = 1.5;

function clampPixelRatio(value) {
  const ratio = Number(value);
  return Number.isFinite(ratio) && ratio > 0 ? Math.min(ratio, MAX_PIXEL_RATIO) : 1;
}

// Shortest signed distance between two longitudes, in degrees, wrapped to [-180, 180].
function lonDelta(a, b) {
  let d = a - b;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

// Draws the equirectangular surface texture: faint lat/long dot grid, ink base, and concentric
// contour rings radiating from the given locator (plain Euclidean distance in degree-space — a
// stylized ornament, not a projection-correct distance field).
export function paintGlobeTexture(canvas, { locator = PAKISTAN_CENTROID } = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#19110C';
  ctx.fillRect(0, 0, w, h);

  const toXY = (lat, lon) => ({ x: ((lon + 180) / 360) * w, y: ((90 - lat) / 180) * h });

  // Lat/long dot grid — bright enough to read once the sphere is actually lit (see mountGlobe).
  ctx.fillStyle = 'rgba(248, 239, 223, .3)';
  for (let lat = -80; lat <= 80; lat += 10) {
    for (let lon = -180; lon < 180; lon += 10) {
      const { x, y } = toXY(lat, lon);
      ctx.beginPath();
      ctx.arc(x, y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Pakistan's actual border: a filled, lit landmass sitting on the dot-grid "ocean" beneath it —
  // what makes the globe a real place rather than a decorated sphere.
  ctx.beginPath();
  PAKISTAN_BORDER.forEach(([lon, lat], i) => {
    const { x, y } = toXY(lat, lon);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(224, 180, 84, .82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(252, 232, 184, .98)';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Concentric contour rings around the locator, fading outward. Ring radius is expressed in
  // degrees of (dLat, dLon * cos(lat)) so rings stay roughly circular near the locator's latitude.
  const cosLat = Math.cos((locator.lat * Math.PI) / 180);
  const ringSteps = 7;
  for (let i = ringSteps; i >= 1; i -= 1) {
    const degRadius = i * 6.5;
    const alpha = 0.16 + (1 - i / ringSteps) * 0.38;
    ctx.beginPath();
    for (let a = 0; a <= 360; a += 4) {
      const rad = (a * Math.PI) / 180;
      const dLat = Math.sin(rad) * degRadius;
      const dLon = (Math.cos(rad) * degRadius) / Math.max(cosLat, 0.35);
      const { x, y } = toXY(locator.lat + dLat, locator.lon + dLon);
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(222, 170, 70, ${alpha.toFixed(3)})`;
    ctx.lineWidth = i === 1 ? 3.2 : 1.8;
    ctx.stroke();
  }

  // A small solid, glowing marker at the locator itself.
  const mark = toXY(locator.lat, locator.lon);
  const glow = ctx.createRadialGradient(mark.x, mark.y, 0, mark.x, mark.y, 34);
  glow.addColorStop(0, 'rgba(230, 170, 125, 1)');
  glow.addColorStop(1, 'rgba(230, 170, 125, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(mark.x - 34, mark.y - 34, 68, 68);
  ctx.fillStyle = '#F0B38C';
  ctx.beginPath();
  ctx.arc(mark.x, mark.y, 5.2, 0, Math.PI * 2);
  ctx.fill();

  return ctx;
}

export function buildGlobeTexture({ locator } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  paintGlobeTexture(canvas, { locator });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// Mounts an ambient, auto-rotating globe into `container`. Render loop runs continuously (this
// is decorative, not render-on-demand) but pauses while the tab or element is hidden. On a
// hover-capable pointer, hovering (on touch, tapping) eases the camera in and the sphere toward
// facing Pakistan; `reduced` disables both the ambient rotation and this interaction, rendering
// one static frame instead. Resolves once that frame is drawn; throws (without leaving listeners
// attached) if WebGL is unavailable.
export function mountGlobe({ container, locator, reduced = false, onError } = {}) {
  if (!container) throw new Error('A container element is required.');
  const scene = new Scene();
  const camera = new PerspectiveCamera(46, 1, 0.1, 10);
  camera.position.set(0, 0, 2.3);

  const texture = buildGlobeTexture({ locator });
  const geometry = new SphereGeometry(1, 48, 48);
  // Real lighting (not self-lit) so the sphere's terminator actually reads as a sphere at
  // badge size, not a flat disc; a touch of transparency lets the ContourArt fallback show
  // faintly through rather than being fully hidden behind the canvas (see file header).
  const material = new MeshStandardMaterial({ map: texture, roughness: 0.55, metalness: 0.12, transparent: true, opacity: 0.94 });
  const globe = new Mesh(geometry, material);
  // Face the Pakistan-centroid hemisphere (contour rings + glow marker) toward the camera, so
  // the globe reads as a specific place, not an unbroken dot-grid disc from every angle.
  const faceY = -(Math.PI * (90 + PAKISTAN_CENTROID.lon)) / 180;
  const faceX = (PAKISTAN_CENTROID.lat * Math.PI) / 180;
  globe.rotation.y = faceY;
  globe.rotation.x = faceX;
  const ambient = new AmbientLight(0xf8efdf, 0.62);
  const key = new DirectionalLight(0xf4c87c, 2.2);
  key.position.set(1.5, 1.1, 1.8);
  scene.add(globe, ambient, key);

  let renderer = null;
  let canvas = null;
  let disposed = false;
  let frame = 0;
  let paused = document.visibilityState === 'hidden';
  let width = 1;
  let height = 1;
  let observer = null;
  let io = null;
  // Zoom-on-hover (or zoom-on-tap where there's no hover): eased, not snapped, and only wired up
  // when motion is allowed. `focus` 0 = ambient idle, 1 = dollied in and facing Pakistan.
  const CAM_FAR = 2.3;
  const CAM_NEAR = 1.55;
  let focus = 0;
  let focusTarget = 0;
  const interactive = !reduced;
  const hoverCapable = interactive && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover)').matches;

  function onPointerEnter() { focusTarget = 1; }
  function onPointerLeave() { focusTarget = 0; }
  function onTap() { focusTarget = focusTarget ? 0 : 1; }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    if (observer) observer.disconnect();
    if (io) io.disconnect();
    if (hoverCapable) {
      container.removeEventListener('pointerenter', onPointerEnter);
      container.removeEventListener('pointerleave', onPointerLeave);
    } else if (interactive) {
      container.removeEventListener('click', onTap);
    }
    scene.clear();
    geometry.dispose();
    material.dispose();
    texture.dispose();
    if (renderer) {
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch { /* context already gone */ }
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
  }

  function resize() {
    if (disposed || !renderer) return;
    const box = container.getBoundingClientRect();
    width = Math.max(1, Math.round(box.width || container.clientWidth || 1));
    height = Math.max(1, Math.round(box.height || container.clientHeight || 1));
    renderer.setPixelRatio(clampPixelRatio(window.devicePixelRatio));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function onVisibility() {
    paused = document.visibilityState === 'hidden';
    if (!paused && !frame) frame = requestAnimationFrame(tick);
  }

  function tick() {
    frame = 0;
    if (disposed || paused) return;
    if (focusTarget > 0 || focus > 0.001) {
      // Zoomed in (or easing out of it): steer toward facing Pakistan instead of ambient-rotating.
      const dy = ((faceY - globe.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
      globe.rotation.y += dy * 0.08 * focusTarget;
      globe.rotation.x += (faceX - globe.rotation.x) * 0.08 * focusTarget;
      focus += (focusTarget - focus) * 0.1;
      camera.position.z = CAM_FAR + (CAM_NEAR - CAM_FAR) * focus;
    } else if (!reduced) {
      globe.rotation.y += 0.0016;
    }
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  }

  try {
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (error) {
      throw new Error('WebGL is not available on this device.');
    }
    canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);
    renderer.setClearColor(0x000000, 0);
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(resize);
      observer.observe(container);
    }
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    if (hoverCapable) {
      container.addEventListener('pointerenter', onPointerEnter);
      container.addEventListener('pointerleave', onPointerLeave);
      container.style.cursor = 'pointer';
    } else if (interactive) {
      container.addEventListener('click', onTap);
      container.style.cursor = 'pointer';
    }
    if (typeof IntersectionObserver === 'function') {
      io = new IntersectionObserver(([entry]) => {
        paused = !entry.isIntersecting || document.visibilityState === 'hidden';
        if (!paused && !frame) frame = requestAnimationFrame(tick);
      }, { threshold: 0.05 });
      io.observe(container);
    }
    resize();
    renderer.render(scene, camera);
    if (!paused) frame = requestAnimationFrame(tick);
  } catch (error) {
    dispose();
    if (onError) onError(error);
    throw error;
  }

  return { dispose };
}
