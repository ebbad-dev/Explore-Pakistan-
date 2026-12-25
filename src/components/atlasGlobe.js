/*
 * Decorative atlas globe: a stylized, self-lit globe used behind the splash screen and (later)
 * other cinematic moments. Not a geographic instrument — unlike atlasTerrain.js, this makes no
 * claim to real landmass geometry. Its surface is an abstract lat/long dot grid with concentric
 * contour rings (the same ring motif as ContourArt) centred on one real coordinate: Pakistan's
 * approximate centroid. Everything is drawn procedurally onto a CanvasTexture; nothing is fetched.
 * Uses three@0.180.0 and no other dependency, matching atlasTerrain.js.
 */
import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';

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

  // Faint lat/long dot grid.
  ctx.fillStyle = 'rgba(248, 239, 223, .16)';
  for (let lat = -80; lat <= 80; lat += 10) {
    for (let lon = -180; lon < 180; lon += 10) {
      const { x, y } = toXY(lat, lon);
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Concentric contour rings around the locator, fading outward. Ring radius is expressed in
  // degrees of (dLat, dLon * cos(lat)) so rings stay roughly circular near the locator's latitude.
  const cosLat = Math.cos((locator.lat * Math.PI) / 180);
  const ringSteps = 7;
  for (let i = ringSteps; i >= 1; i -= 1) {
    const degRadius = i * 6.5;
    const alpha = 0.09 + (1 - i / ringSteps) * 0.22;
    ctx.beginPath();
    for (let a = 0; a <= 360; a += 4) {
      const rad = (a * Math.PI) / 180;
      const dLat = Math.sin(rad) * degRadius;
      const dLon = (Math.cos(rad) * degRadius) / Math.max(cosLat, 0.35);
      const { x, y } = toXY(locator.lat + dLat, locator.lon + dLon);
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(201, 150, 56, ${alpha.toFixed(3)})`;
    ctx.lineWidth = i === 1 ? 2.4 : 1.2;
    ctx.stroke();
  }

  // A small solid, glowing marker at the locator itself.
  const mark = toXY(locator.lat, locator.lon);
  const glow = ctx.createRadialGradient(mark.x, mark.y, 0, mark.x, mark.y, 22);
  glow.addColorStop(0, 'rgba(222, 152, 113, .9)');
  glow.addColorStop(1, 'rgba(222, 152, 113, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(mark.x - 22, mark.y - 22, 44, 44);
  ctx.fillStyle = '#DE9871';
  ctx.beginPath();
  ctx.arc(mark.x, mark.y, 3.4, 0, Math.PI * 2);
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

// Mounts a small ambient, auto-rotating globe into `container`. Render loop runs continuously
// (this is decorative, not render-on-demand) but pauses while the tab or element is hidden.
// Resolves once the first frame is drawn; throws (without leaving listeners attached) if WebGL
// is unavailable. `reduced` stops the rotation but still renders one static frame.
export function mountGlobe({ container, locator, reduced = false, onError } = {}) {
  if (!container) throw new Error('A container element is required.');
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1, 0.1, 10);
  camera.position.set(0, 0, 2.7);

  const texture = buildGlobeTexture({ locator });
  const geometry = new SphereGeometry(1, 48, 48);
  const material = new MeshBasicMaterial({ map: texture });
  const globe = new Mesh(geometry, material);
  globe.rotation.y = -Math.PI / 2.4;
  scene.add(globe);

  let renderer = null;
  let canvas = null;
  let disposed = false;
  let frame = 0;
  let paused = document.visibilityState === 'hidden';
  let width = 1;
  let height = 1;
  let observer = null;
  let io = null;

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    if (observer) observer.disconnect();
    if (io) io.disconnect();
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
    if (!reduced) globe.rotation.y += 0.0016;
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
