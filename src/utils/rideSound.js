// The journey's sound, synthesised in the browser with Web Audio: nothing to download, nothing to license

const clamp01 = (v) => Math.min(1, Math.max(0, v));

let ctx = null;
let graph = null;
let timer = 0;
let on = false;
const listeners = new Set();
// On by default: the visitor's choice is remembered. Browsers only start audio after a real tap, click or key.
const PREF = 'ep:journey-sound';
let wanted = (() => { try { return window.localStorage.getItem(PREF) !== 'off'; } catch { return true; } })();
const remember = (v) => { wanted = v; try { window.localStorage.setItem(PREF, v ? 'on' : 'off'); } catch { /* private mode */ } };
let armed = false;
const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'];
const status = () => (on ? 'on' : wanted ? 'armed' : 'off');
const notify = () => listeners.forEach((f) => f(status()));
function onGesture(e) {
  if (e.target?.closest?.('.ride-sound')) return; // the switch handles its own click
  if (navigator.userActivation && !navigator.userActivation.isActive) return; // Escape, a hotkey, a touch still down
  disarm();
  if (wanted && !on) rideSound.start();
}
function disarm() {
  if (!armed) return;
  armed = false;
  GESTURES.forEach((t) => window.removeEventListener(t, onGesture, true));
}
// Where the ride is: phase, the stop index, the leg's fraction f, the height in metres
const ride = { phase: 'none', index: -1, f: 0, heightM: 0, p: 0, leg: 'rail' };
let lastP = 0; let speed = 0; let lastTick = 0; let arrivedAt = -1; let nextClack = 0; let clackCount = 0;

function noise(c, seconds, kind) {
  const n = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0; let b1 = 0; let b2 = 0; let last = 0;
  for (let i = 0; i < n; i += 1) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else {
      // Paul Kellet's economical pink filter
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11;
    }
  }
  // Fade the loop's seam.
  for (let i = 0; i < 256; i += 1) { const k = i / 256; d[i] *= k; d[n - 1 - i] *= k; }
  return buf;
}

function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const c = ctx;
  const master = c.createGain(); master.gain.value = 0;
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -18; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.3;
  master.connect(glue).connect(c.destination);
  const pink = noise(c, 4, 'pink'); const brown = noise(c, 4, 'brown');
  const loop = (buf) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 3); return s; };
  const filter = (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; };

  const windF = filter('bandpass', 520, 0.7); const windG = gain();
  loop(pink).connect(windF).connect(windG).connect(master);
  const whistleF = filter('bandpass', 1500, 10); const whistleG = gain();
  loop(pink).connect(whistleF).connect(whistleG).connect(master);
  const surfF = filter('lowpass', 650, 0.5); const surfG = gain();
  loop(brown).connect(surfF).connect(surfG).connect(master);
  const lapF = filter('bandpass', 850, 1.1); const lapG = gain();
  loop(brown).connect(lapF).connect(lapG).connect(master);
  // The road legs' engine: two low saws, muffled.
  const engF = filter('lowpass', 170, 0.8); const engG = gain();
  const e1 = c.createOscillator(); e1.type = 'sawtooth'; e1.frequency.value = 46;
  const e2 = c.createOscillator(); e2.type = 'sawtooth'; e2.frequency.value = 92.6;
  e1.connect(engF); e2.connect(engF); engF.connect(engG).connect(master); e1.start(); e2.start();
  const railG = gain(); railG.connect(master);
  const chimeF = filter('lowpass', 2600, 0.4); const chimeG = gain(0.5); chimeF.connect(chimeG).connect(master);
  return { master, windF, windG, whistleF, whistleG, surfG, lapG, engG, e1, e2, railG, chimeF, pink };
}

// One rail joint under one wheelset: a short metallic tick and a dull thump.
function clack(t, strength) {
  const c = ctx; const g = graph;
  const s = c.createBufferSource(); s.buffer = g.pink;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700 + Math.random() * 500; bp.Q.value = 2.5;
  const tg = c.createGain();
  tg.gain.setValueAtTime(0.0001, t); tg.gain.linearRampToValueAtTime(0.9 * strength, t + 0.003); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  s.connect(bp).connect(tg).connect(g.railG); s.start(t, Math.random() * 3, 0.09);
  const o = c.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  const og = c.createGain();
  og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(1.1 * strength, t + 0.006); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(og).connect(g.railG); o.start(t); o.stop(t + 0.18);
}

// The station chime: a descending major third, each note two soft partials with a long fade.
function chime() {
  const c = ctx; const t0 = c.currentTime + 0.05;
  [[784, 0], [659.3, 0.42]].forEach(([f, dt]) => {
    [[f, 1], [f * 2.01, 0.25]].forEach(([fr, amp]) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
      const g = c.createGain(); const t = t0 + dt;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * amp, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(g).connect(graph.chimeF); o.start(t); o.stop(t + 1.9);
    });
  });
}

function tick() {
  if (!ctx || !graph) return;
  const now = ctx.currentTime;
  const dt = Math.max(0.001, now - lastTick || 0.05); lastTick = now;
  // Scroll speed in ride fractions a second, eased so a flick swells and settles.
  const inst = Math.abs(ride.p - lastP) / dt; lastP = ride.p;
  speed += (inst - speed) * (inst > speed ? 0.35 : 0.08);
  const sp = clamp01(speed / 0.03);
  const g = graph; const k = 0.25; // seconds to glide to each new level
  const onRide = ride.phase !== 'none';
  const alt = clamp01(ride.heightM / 4700);
  const dive = ride.phase === 'intro' ? 1 : 0;
  // Wind: the bed everywhere, stronger with height, speed and the dive; gusts wander its colour.
  const gust = 0.5 + 0.5 * Math.sin(now * 0.37) * Math.sin(now * 0.13 + 1.7);
  const wind = onRide ? 0.05 + 0.2 * alt + 0.22 * sp + 0.25 * dive * sp + 0.05 * gust : 0.045 + 0.03 * gust;
  g.windG.gain.setTargetAtTime(wind, now, k);
  g.windF.frequency.setTargetAtTime(360 + 380 * gust + 420 * sp + 300 * alt, now, 0.6);
  g.whistleG.gain.setTargetAtTime(onRide ? 0.035 * clamp01((ride.heightM - 2200) / 2500) * (0.6 + 0.4 * gust) : 0, now, 0.8);
  g.whistleF.frequency.setTargetAtTime(1300 + 500 * gust, now, 1.2);
  // The coast: the board, the dive and Karachi itself, plus the start of the first leg.
  const coast = onRide && (ride.phase === 'board' || ride.phase === 'intro' || (ride.index === 0 && (ride.phase === 'dwell' || (ride.phase === 'travel' && ride.f < 0.25))));
  const swell = Math.pow(0.5 + 0.5 * Math.sin(now * 0.85), 3) * 0.7 + 0.3;
  g.surfG.gain.setTargetAtTime(coast ? 0.3 * swell : 0, now, coast ? 0.5 : 1.2);
  // Attabad: the low flight over the lake (the start of the leg out of Hunza).
  const lake = onRide && ride.phase === 'travel' && ride.index === 6 && ride.f > 0.04 && ride.f < 0.6;
  const lap = 0.55 + 0.45 * Math.sin(now * 2.3) * Math.sin(now * 0.9 + 0.4);
  g.lapG.gain.setTargetAtTime(lake ? 0.2 * lap : 0, now, 0.3);
  // The line: rail joints or the engine while travelling; nothing at a standstill.
  const moving = onRide && ride.phase === 'travel';
  const byRail = moving && ride.leg === 'rail';
  g.railG.gain.setTargetAtTime(byRail ? 0.09 + 0.08 * sp : 0, now, 0.4);
  g.engG.gain.setTargetAtTime(moving && !byRail ? 0.05 + 0.05 * sp : 0, now, 0.5);
  g.e1.frequency.setTargetAtTime(44 + 14 * sp, now, 0.4); g.e2.frequency.setTargetAtTime(88.6 + 28 * sp, now, 0.4);
  if (byRail) {
    // A bogie crosses a joint: two wheelsets a beat apart, then a longer gap, quickening with speed.
    const gap = 0.95 - 0.5 * sp;
    if (nextClack < now) nextClack = now + 0.05;
    while (nextClack < now + 0.12) {
      const strength = clackCount % 2 ? 0.8 : 1;
      clack(nextClack, strength);
      nextClack += clackCount % 2 ? gap : 0.13;
      clackCount += 1;
    }
  }
  // Arrival: the chime, once per stop, as the train comes to rest at its board.
  if (onRide && ride.phase === 'dwell' && ride.index !== arrivedAt) { arrivedAt = ride.index; chime(); }
  // Leaving a stop (well under way, or back to the start) arms the chime for the next arrival.
  if ((ride.phase === 'travel' && ride.f > 0.1) || ride.phase === 'board' || ride.phase === 'intro') arrivedAt = -1;
}

function onVisibility() {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {}); else if (on) ctx.resume().catch(() => {});
}

export const rideSound = {
  get on() { return on; },
  /** 'on' playing, 'armed' waiting for the visitor's first gesture, 'off' turned off by the visitor. */
  get status() { return status(); },
  /** The visitor's switch: remembered for later visits. Call from a click. */
  async toggle() {
    disarm();
    if (on) { remember(false); this.stop(); return false; }
    remember(true);
    return this.start();
  },
  /** The ride is showing: play now if the page has had a gesture, else at the first one. */
  arm() {
    if (!wanted || on) return;
    if (navigator.userActivation?.hasBeenActive) { this.start(); return; }
    if (armed) return;
    armed = true;
    GESTURES.forEach((t) => window.addEventListener(t, onGesture, { capture: true, passive: true }));
    notify();
  },
  async start() {
    try {
      if (!ctx) { graph = build(); if (!graph) return false; document.addEventListener('visibilitychange', onVisibility); }
      await ctx.resume();
      on = true;
      lastTick = ctx.currentTime; lastP = ride.p;
      graph.master.gain.cancelScheduledValues(ctx.currentTime);
      graph.master.gain.setTargetAtTime(0.85, ctx.currentTime, 0.5);
      if (!timer) timer = window.setInterval(tick, 50);
      tick();
      notify();
      return true;
    } catch {
      return false;
    }
  },
  stop() {
    disarm();
    on = false;
    notify();
    if (!ctx) return;
    graph.master.gain.cancelScheduledValues(ctx.currentTime);
    graph.master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    window.setTimeout(() => {
      if (on) return;
      window.clearInterval(timer); timer = 0;
      ctx?.suspend().catch(() => {});
    }, 700);
  },
  /** Where the ride is now (from the homepage's scroll), or null when the ride is left. */
  update(state) {
    if (!state) { ride.phase = 'none'; ride.index = -1; return; }
    Object.assign(ride, state);
  },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
