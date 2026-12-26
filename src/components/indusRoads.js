/**
 * Roads for the Indus line, drawn into the ground rather than laid on it: each station gets a texture
 * the terrain shader paints over its own colour, so roads take the land's light, baked shadow and cloud
 * shadow and never flicker against it. Real arterials are traced from the map (lat, lng), cities add a
 * grid of streets at their own bearing, parks are painted in, and the Karakoram Highway follows the
 * line an engineer would take over the elevation data (see src/data/indusHighways.js).
 *
 * Widths are in km at the towns' scale: their houses are shown about four times life size, so the
 * streets between them are too.
 */
import * as THREE from 'three';
import { KKH_HUNZA, KARIMABAD_ROAD, KKH_KHUNJERAB } from '../data/indusHighways.js';

const rect = (lat0, lng0, lat1, lng1) => [[lat0, lng0], [lat0, lng1], [lat1, lng1], [lat1, lng0]];

// box: the side of the square drawn round the station (km); px: its texture size. near: the side of a sharper
// square (2048 px) round the landmark, where the camera comes down to eye level.
export const ROADS = {
  karachi: {
    box: 5.6, px: 2048, near: 2.4,
    ways: [
      { kind: 'avenue', w: 0.05, pts: [[24.8495, 66.9946], [24.856, 67.0075], [24.8635, 67.0215], [24.8702, 67.0345]] }, // M.A. Jinnah Road
      { kind: 'avenue', w: 0.05, pts: [[24.8702, 67.0345], [24.8655, 67.046], [24.8605, 67.0585], [24.856, 67.07]] }, // Shahrah-e-Quaideen
      { kind: 'avenue', w: 0.045, pts: [[24.879, 67.0445], [24.885, 67.056], [24.8925, 67.068], [24.901, 67.08]] }, // University Road
      { kind: 'avenue', w: 0.055, pts: [[24.85, 67.028], [24.856, 67.05], [24.862, 67.068], [24.87, 67.085]] }, // Shahrah-e-Faisal
    ],
    grid: { bearing: 58.6, step: 0.2, reach: 2.6, w: 0.022 },
    parks: [{ kind: 'lawn', pts: rect(24.872, 67.0362, 24.8786, 67.0436) }], // the gardens of the Quaid's Mazar
  },
  'makli-thatta': {
    box: 4.4, px: 1024,
    ways: [{ kind: 'road', w: 0.032, pts: [[24.738, 67.855], [24.747, 67.88], [24.759, 67.896], [24.7565, 67.912], [24.748, 67.925], [24.742, 67.945]] }], // N-5 to Thatta
    grid: { bearing: 12, step: 0.16, reach: 1.5, w: 0.014, kind: 'lane' },
  },
  'mohenjo-daro': {
    box: 4.4, px: 1024,
    ways: [
      { kind: 'road', w: 0.028, pts: [[27.36, 68.172], [27.348, 68.159], [27.338, 68.149], [27.3305, 68.1445]] }, // from Dokri and the airport
      { kind: 'track', w: 0.016, pts: [[27.315, 68.12], [27.325, 68.133], [27.333, 68.14]] },
    ],
  },
  lahore: {
    box: 5.4, px: 2048, near: 2.4,
    ways: [
      { kind: 'avenue', w: 0.045, pts: [[31.5868, 74.305], [31.58, 74.304], [31.5745, 74.3085], [31.5712, 74.317], [31.5725, 74.327], [31.579, 74.333], [31.586, 74.33], [31.5905, 74.323]] }, // Circular Road
      { kind: 'avenue', w: 0.045, pts: [[31.5868, 74.305], [31.593, 74.3025], [31.601, 74.3], [31.61, 74.2985]] }, // Ravi Road
      { kind: 'avenue', w: 0.045, pts: [[31.58, 74.304], [31.573, 74.3], [31.565, 74.306], [31.556, 74.315]] }, // Lower Mall
      { kind: 'road', w: 0.032, pts: [[31.596, 74.303], [31.5975, 74.315], [31.594, 74.326], [31.5905, 74.323]] }, // round Iqbal Park
    ],
    grid: { bearing: 18, step: 0.19, reach: 2.4, w: 0.02 },
    parks: [{ kind: 'lawn', pts: rect(31.5898, 74.3048, 31.5958, 74.314) }], // Iqbal Park, round Minar-e-Pakistan
  },
  islamabad: {
    box: 5.4, px: 2048, near: 2.4,
    ways: [
      { kind: 'avenue', w: 0.055, pts: [[33.7262, 73.0392], [33.715, 73.0455], [33.702, 73.053], [33.688, 73.061]] }, // Faisal Avenue
      { kind: 'avenue', w: 0.045, pts: [[33.729, 73.005], [33.7275, 73.025], [33.729, 73.048], [33.735, 73.07]] }, // Margalla Road
    ],
    grid: { bearing: 57, step: 0.22, reach: 2.6, w: 0.022, major: 9 }, // the sectors' streets; every ninth an avenue
  },
  hunza: {
    box: 6, px: 1024,
    ways: [
      { kind: 'highway', w: 0.034, pts: KKH_HUNZA, slope: 9 },
      { kind: 'road', w: 0.024, pts: KARIMABAD_ROAD, slope: 9 },
    ],
  },
  khunjerab: {
    box: 6, px: 1024,
    ways: [{ kind: 'highway', w: 0.036, pts: KKH_KHUNJERAB, slope: 9, through: true }], // through the gate
  },
};

// Layers from the kerb in (colour, share of the width), a median, and painted lines (offsets as shares of
// the width, line width, dash on/off in km; no dash: solid).
// Sun-aged, dusty asphalt reflects about 15% of the light (fresh black tar ~5%): darker than the soil
// around it, never so dark it reads as a shadow. Kerbs and shoulders are paler dust and concrete.
const STYLE = {
  avenue: { layers: [['#9a948a', 1], ['#6c6a66', 0.86]], median: ['#a9a68c', 0.07], lines: [{ col: '#e9e6dc', at: [-0.24, 0.24], w: 0.0024, dash: [0.012, 0.016] }] },
  highway: { layers: [['#968f82', 1], ['#6e6c68', 0.88]], lines: [{ col: '#e3e0d6', at: [-0.4, 0.4], w: 0.002 }, { col: '#e2bf4c', at: [0], w: 0.002, dash: [0.014, 0.02] }] },
  road: { layers: [['#77736c', 1]], lines: [{ col: '#e2dfd6', at: [0], w: 0.0018, dash: [0.01, 0.016] }] },
  street: { layers: [['#7e776c', 1]] },
  // Unpaved town lanes (Thatta's back streets): packed earth, a shade paler and greyer than the fields.
  lane: { layers: [['rgba(184,166,132,0.8)', 1]] },
  track: { layers: [['rgba(160,138,104,0.92)', 1]] },
};
const ORDER = ['track', 'lane', 'street', 'road', 'avenue', 'highway'];

/**
 * Builds every station's road texture and an index of the roads for placing buildings.
 * `stations`: [{ stop, ground, siteDist }]; returns { textures: { id: { tex, box } }, near(x, z), inPark(x, z) }.
 */
export function buildRoads({ stations, toXZ, heightAt, classAt, latlng, keep, maxAniso = 8 }) {
  let seed = 4242;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const CELL = 0.25;
  const hash = new Map();
  const segs = [];
  const parks = [];
  const addSeg = (ax, az, bx, bz, hw) => {
    const s = { ax, az, dx: bx - ax, dz: bz - az, hw };
    s.l2 = s.dx * s.dx + s.dz * s.dz || 1e-9;
    s.rot = Math.atan2(-s.dz, s.dx); // turns a building's +x along the road
    segs.push(s);
    for (let i = Math.floor((Math.min(ax, bx) - hw) / CELL); i <= Math.floor((Math.max(ax, bx) + hw) / CELL); i += 1) {
      for (let j = Math.floor((Math.min(az, bz) - hw) / CELL); j <= Math.floor((Math.max(az, bz) + hw) / CELL); j += 1) {
        const k = i * 73856093 + j;
        if (!hash.has(k)) hash.set(k, []);
        hash.get(k).push(s);
      }
    }
  };
  // How far (km) a point lies outside the nearest road's edge (negative on it), and that road's turn.
  const near = (x, z) => {
    let d = Infinity; let rot = 0;
    const i0 = Math.floor(x / CELL); const j0 = Math.floor(z / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i += 1) for (let j = j0 - 1; j <= j0 + 1; j += 1) {
      const list = hash.get(i * 73856093 + j);
      if (!list) continue;
      for (const s of list) {
        const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2));
        const e = Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t) - s.hw;
        if (e < d) { d = e; rot = s.rot; }
      }
    }
    return { d, rot };
  };
  const inside = (poly, x, z) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      const [xi, zi] = poly[i]; const [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const inPark = (x, z) => parks.some((p) => inside(p, x, z));

  const textures = {};
  stations.forEach((st) => {
    const cfg = ROADS[st.stop.id];
    if (!cfg) return;
    const { x: sx, z: sz } = st.ground;
    const half = cfg.box / 2; const W = cfg.px;
    const minX = sx - half; const minZ = sz - half;
    const stParks = (cfg.parks || []).map((p) => ({ ...p, xz: p.pts.map(([la, ln]) => toXZ(la, ln)) }));
    stParks.forEach((p) => parks.push(p.xz));
    const slopeAt = (x, z) => Math.hypot(heightAt(x + 0.03, z) - heightAt(x - 0.03, z), heightAt(x, z + 0.03) - heightAt(x, z - 0.03)) / 0.06;
    const ok = (x, z, way) => {
      if (Math.abs(x - sx) > half - 0.02 || Math.abs(z - sz) > half - 0.02) return false;
      if (!way.through && st.siteDist(x, z) < 0.03) return false;
      const c = classAt(...latlng(x, z));
      if (c === 0) return false; // no road over water
      if ((way.kind === 'street' || way.kind === 'lane') && (c === 1 || c === 2 || c === 3 || stParks.some((p) => inside(p.xz, x, z)))) return false;
      return slopeAt(x, z) < (way.slope ?? 0.3);
    };
    // Densify, then split into runs where the road may go.
    const runsOf = (way, xz) => {
      const dense = [];
      for (let i = 0; i < xz.length - 1; i += 1) {
        const [ax, az] = xz[i]; const [bx, bz] = xz[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.03));
        for (let k = 0; k < n; k += 1) dense.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
      }
      dense.push(xz[xz.length - 1]);
      const runs = []; let cur = [];
      dense.forEach(([x, z]) => {
        if (ok(x, z, way)) cur.push([x, z]);
        else { if (cur.length > 1) runs.push(cur); cur = []; }
      });
      if (cur.length > 1) runs.push(cur);
      return runs;
    };
    const drawn = []; // [kind, way, run]
    (cfg.ways || []).forEach((way) => runsOf(way, way.pts.map(([la, ln]) => toXZ(la, ln))).forEach((r) => drawn.push([way.kind, way, r])));
    if (cfg.grid) {
      const { bearing, step, reach, w, major, kind = 'street' } = cfg.grid;
      const a = (bearing * Math.PI) / 180;
      const u = [Math.sin(a), -Math.cos(a)]; const v = [Math.cos(a), Math.sin(a)];
      const n = Math.ceil(reach / step);
      [[u, v], [v, u]].forEach(([U, Vv]) => {
        for (let i = -n; i <= n; i += 1) {
          const isMajor = major && i % major === 0;
          const way = isMajor ? { kind: 'avenue', w: 0.045 } : { kind, w };
          for (let j = -n; j < n; j += 1) {
            if (!isMajor && rnd() < 0.1) continue; // a block missing its street
            const mid = [sx + Vv[0] * i * step + U[0] * (j + 0.5) * step, sz + Vv[1] * i * step + U[1] * (j + 0.5) * step];
            const ang = Math.atan2(mid[1] - sz, mid[0] - sx);
            const edge = reach * (0.72 + 0.28 * (0.5 + 0.5 * Math.sin(ang * 3 + 1.3) * Math.cos(ang * 5 - 0.4)));
            if (Math.hypot(mid[0] - sx, mid[1] - sz) > edge) continue;
            const p0 = [sx + Vv[0] * i * step + U[0] * j * step, sz + Vv[1] * i * step + U[1] * j * step];
            const p1 = [p0[0] + U[0] * step, p0[1] + U[1] * step];
            runsOf(way, [p0, p1]).forEach((r) => drawn.push([way.kind, way, r]));
          }
        }
      });
    }
    drawn.forEach(([, way, run]) => { for (let i = 0; i < run.length - 1; i += 1) addSeg(run[i][0], run[i][1], run[i + 1][0], run[i + 1][1], way.w / 2); });

    // ---- Paint ----
    // One square of the map, minX0/minZ0 its corner and side its size (km), at W0 pixels.
    const paint = (minX0, minZ0, side, W0) => {
      const P0 = W0 / side;
      const cv = document.createElement('canvas');
      cv.width = W0; cv.height = W0;
      const g = cv.getContext('2d');
      g.lineCap = 'round'; g.lineJoin = 'round';
      const px = ([x, z]) => [(x - minX0) * P0, (z - minZ0) * P0];
      stParks.forEach((p) => {
        const pts = p.xz.map(px);
        g.fillStyle = '#6d8b48';
        g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
        // Paths: a loop inside the railings, and the diagonals.
        const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length; const cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
        g.strokeStyle = '#d8cfb7'; g.lineWidth = Math.max(1.5, 0.012 * P0);
        g.beginPath(); pts.forEach(([x, y], i) => { const q = [cx + (x - cx) * 0.86, cy + (y - cy) * 0.86]; if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); g.stroke();
        g.beginPath(); g.moveTo(...pts[0]); g.lineTo(...pts[2]); g.moveTo(...pts[1]); g.lineTo(...pts[3]); g.stroke();
      });
      const path = (run, off = 0) => {
        g.beginPath();
        run.forEach((p, i) => {
          let [x, y] = px(p);
          if (off) {
            const a = run[Math.max(0, i - 1)]; const b = run[Math.min(run.length - 1, i + 1)];
            const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1;
            x += (-dz / l) * off * P0; y += (dx / l) * off * P0;
          }
          if (i) g.lineTo(x, y); else g.moveTo(x, y);
        });
    };
    ORDER.forEach((kind) => {
      const list = drawn.filter((d) => d[0] === kind);
      const s = STYLE[kind];
      s.layers.forEach(([col, share]) => list.forEach(([, way, run]) => { g.strokeStyle = col; g.lineWidth = Math.max(1, way.w * share * P0); g.setLineDash([]); path(run); g.stroke(); }));
      if (s.median) list.forEach(([, way, run]) => { g.strokeStyle = s.median[0]; g.lineWidth = Math.max(1, way.w * s.median[1] * P0); path(run); g.stroke(); });
    });
    ORDER.forEach((kind) => {
      (STYLE[kind].lines || []).forEach((ln) => drawn.filter((d) => d[0] === kind).forEach(([, way, run]) => {
        g.strokeStyle = ln.col; g.lineWidth = Math.max(1, ln.w * P0);
        g.setLineDash(ln.dash ? ln.dash.map((q) => q * P0) : []);
        ln.at.forEach((o) => { path(run, o * way.w); g.stroke(); });
      }));
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.premultiplyAlpha = true; // so its mipmaps average coverage and colour together, with no dark fringe
    tex.anisotropy = maxAniso;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    keep(tex);
    return tex;
    };
    const tex = paint(minX, minZ, cfg.box, W);
    // Round the landmark, where the camera comes down to eye level, a second, sharper square (about a
    // metre a pixel), so kerbs, medians and markings stay crisp underfoot.
    const nb = cfg.near || 0;
    const nearTex = nb ? paint(sx - nb / 2, sz - nb / 2, nb, 2048) : null;
    textures[st.stop.id] = { tex, box: new THREE.Vector4(minX, minZ, cfg.box, cfg.box), nearTex, nearBox: nb ? new THREE.Vector4(sx - nb / 2, sz - nb / 2, nb, nb) : null };
  });
  return { textures, near, inPark };
}
