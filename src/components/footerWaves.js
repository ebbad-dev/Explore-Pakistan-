/**
 * Footer waves: a stack of contour lines drawn on a 2D canvas. At rest they drift slowly like
 * the Indus at low water; the cursor pushes a travelling swell through the lines near it, and the
 * swell's energy comes from how fast the pointer moves, then decays. Paused off-screen. With
 * reduced motion the lines are drawn once and do not respond.
 */
export function mountFooterWaves({ canvas, host, reduceMotion = false }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dispose() {} };

  const LINES = 15;
  const STEP = 14; // px between samples along a line
  let w = 0; let h = 0; let dpr = 1;
  let raf = 0; let visible = false; let disposed = false;
  let last = 0; let t = 0;
  const pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999, energy: 0, inside: false };

  const resize = () => {
    const rect = host.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(rect.width));
    h = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  };

  // Lines occupy the band from 8% to 72% of the footer, denser towards the top like a contour map.
  const lineY = (i) => h * (0.08 + 0.64 * Math.pow(i / (LINES - 1), 1.15));

  function draw() {
    ctx.clearRect(0, 0, w, h);
    const sigmaX = Math.max(120, w * 0.11);
    const sigmaY = Math.max(90, h * 0.16);
    for (let i = 0; i < LINES; i += 1) {
      const y0 = lineY(i);
      const dy = y0 - pointer.y;
      const rowFalloff = Math.exp(-(dy * dy) / (2 * sigmaY * sigmaY));
      const amp = 5 + i * 0.55;
      const accent = i === 4;
      ctx.beginPath();
      for (let x = -STEP; x <= w + STEP; x += STEP) {
        const drift = Math.sin(x * 0.006 + t * 0.35 + i * 0.7) * amp + Math.sin(x * 0.017 - t * 0.6 + i * 1.3) * amp * 0.35;
        const dx = x - pointer.x;
        const colFalloff = Math.exp(-(dx * dx) / (2 * sigmaX * sigmaX));
        const swell = pointer.energy * rowFalloff * colFalloff * Math.sin(dx * 0.045 - t * 5 + i * 0.5) * 34;
        const y = y0 + drift + swell;
        if (x === -STEP) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineWidth = accent ? 2 : 1.25;
      ctx.strokeStyle = accent ? 'rgba(242, 194, 0, 0.9)' : `rgba(242, 194, 0, ${0.1 + 0.16 * (1 - i / LINES)})`;
      ctx.stroke();
    }
  }

  const frame = (now) => {
    raf = 0;
    if (disposed || !visible) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 10);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 10);
    pointer.energy *= Math.pow(0.18, dt); // loses ~82% of its energy per second
    draw();
    raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf && visible && !reduceMotion && !disposed) { last = 0; raf = requestAnimationFrame(frame); } };

  const onMove = (event) => {
    const rect = host.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (!pointer.inside) { pointer.x = x; pointer.y = y; pointer.inside = true; }
    const speed = Math.hypot(x - pointer.tx, y - pointer.ty);
    pointer.tx = x; pointer.ty = y;
    pointer.energy = Math.min(1, pointer.energy + speed / 260);
    start();
  };
  const onLeave = () => { pointer.inside = false; };

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
  }, { rootMargin: '80px 0px' });
  io.observe(host);
  if (!reduceMotion) {
    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave, { passive: true });
  }
  resize();

  return {
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
    },
  };
}
