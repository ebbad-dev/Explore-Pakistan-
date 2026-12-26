/**
 * Landmarks for the Indus line, modelled from their real proportions in metres and shown at 4x so they
 * read from the air at the scene's kilometre scale. Each model's front faces +z.
 *
 * They are built the way the buildings are: stepped plinths and flights of steps, walls whose arches are
 * cut back in two or three steps (a pishtaq's reveals), string courses, cornices, drums under the domes.
 * Every surface says what it is made of (see indusMaterials.js: marble slabs, sandstone courses, brick,
 * whitewash, concrete, timber, copper, glazed tile, rock), and a fine ink line follows every crease.
 * Pieces of one material are merged into one mesh, so a landmark is a handful of draw calls.
 * Simplified studies of the buildings, not survey models.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { archDetail, addEdges } from './indusMaterials.js';

const SCALE = 0.004; // metres to scene km, at 4x
// The ground's height in a landmark's own metres: the scene sets each one 10 m (2.5 m at 4x) into the
// ground, so everything stands from here up.
const GROUND = 2.5;

const C = {
  redstone: 0x9e4630, marble: 0xf2ede3, gold: 0xc8a14b, concrete: 0xe7e6e0, brick: 0xa86a44,
  sandstone: 0xc49a66, tile: 0x2f6f9a, whitewash: 0xece7dc, timber: 0x6b4a2f, stone: 0x8d8a82,
  pine: 0x24452f, poplar: 0x7a9a3c, roof: 0x5a3b26, water: 0x3f7f95, glass: 0x8fa9bb, dark: 0x1d1d1d,
  lawn: 0x5d8a3c, walk: 0xd8d0bf, platform: 0xe9e4d9, plinthGrey: 0xb9b2a6, bronze: 0x7a5a32,
  redPave: 0xb2654b, redCourt: 0xb4553b, redDeep: 0x7f3524, faisal: 0xeeede8, faisalPave: 0xe4e1d9,
};
const METAL = { metalness: 0.7, roughness: 0.3, kind: 'none' };
const WATER = { roughness: 0.06, metalness: 0.15, kind: 'none' };
// What each of the palette's colours is made of, unless a piece says otherwise.
const KIND_OF = {
  [C.redstone]: 'sandstone', [C.marble]: 'marble', [C.concrete]: 'concrete', [C.brick]: 'brick',
  [C.sandstone]: 'sandstone', [C.tile]: 'tile', [C.whitewash]: 'plaster', [C.timber]: 'timber',
  [C.stone]: 'rock', [C.roof]: 'shingle', [C.lawn]: 'grass', [C.walk]: 'paving', [C.platform]: 'marble',
  [C.plinthGrey]: 'marble', [C.bronze]: 'copper', [C.redPave]: 'paving', [C.redDeep]: 'sandstone',
  [C.faisal]: 'concrete', [C.faisalPave]: 'paving',
};

// ---- Geometry helpers (metres; y up; a wall's face looks along +z) ----
const boxG = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash2 = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
// Smooth value noise in [0, 1], for ground relief and scatter laid out in a landmark's own metres.
const vnoise = (x, z) => {
  const xi = Math.floor(x); const zi = Math.floor(z);
  const u = (x - xi) * (x - xi) * (3 - 2 * (x - xi)); const v = (z - zi) * (z - zi) * (3 - 2 * (z - zi));
  const a = hash2(xi, zi); const b = hash2(xi + 1, zi); const c = hash2(xi, zi + 1); const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
// Gives a non-indexed geometry one flat vertex colour.
const tintGeo = (geom, hex) => {
  const ng = geom.index ? geom.toNonIndexed() : geom;
  if (ng.attributes.uv) ng.deleteAttribute('uv');
  const c = new THREE.Color(hex); const n = ng.attributes.position.count; const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return ng;
};
const extrude = (shape, depth, z = 0) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, z);

// A pointed arch, as Mughal and Moorish builders drew it: two arcs struck from centres drawn in by kp
// times the half width (0 is a round arch, larger is more pointed), springing at height s. The outline
// runs from the left foot (at `base`) up, over the apex and down to the right foot.
function archOutline(w, s, kp = 0.35, base = 0, n = 14) {
  const c = kp * w; const R = w + c;
  const ta = Math.acos(-c / R);
  const left = [new THREE.Vector2(-w, base), new THREE.Vector2(-w, s)];
  for (let i = 1; i <= n; i += 1) { const t = Math.PI + (ta - Math.PI) * (i / n); left.push(new THREE.Vector2(c + R * Math.cos(t), s + R * Math.sin(t))); }
  left[left.length - 1].x = 0;
  const right = left.slice(0, -1).reverse().map((p) => new THREE.Vector2(-p.x, p.y));
  return left.concat(right);
}
const archApex = (w, s, kp = 0.35) => s + w * Math.sqrt(1 + 2 * kp);
const shiftPts = (pts, x) => pts.map((p) => new THREE.Vector2(p.x + x, p.y));

// A wall W by H with arched openings: those from the floor notch its foot, raised ones are holes.
function wallShape(W, H, openings = []) {
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0);
  openings.filter((o) => !o.base).sort((a, b) => a.x - b.x).forEach((o) => {
    shiftPts(archOutline(o.w, o.s, o.kp, 0), o.x).forEach((p) => shape.lineTo(p.x, p.y));
  });
  shape.lineTo(W / 2, 0); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.lineTo(-W / 2, 0);
  openings.filter((o) => o.base).forEach((o) => shape.holes.push(new THREE.Path(shiftPts(archOutline(o.w, o.s, o.kp, o.base), o.x))));
  return shape;
}
// The band between an opening and a smaller one inside it: one reveal of a stepped arch.
function ringShape(a, b) {
  const outer = shiftPts(archOutline(a.w, a.s, a.kp, a.base || 0), a.x);
  const inner = shiftPts(archOutline(b.w, b.s, b.kp, b.base || 0), b.x);
  if (a.base) {
    const s = new THREE.Shape(outer);
    s.holes.push(new THREE.Path(inner));
    return s;
  }
  return new THREE.Shape(outer.concat(inner.reverse()));
}
const inset = (o, d) => ({ ...o, w: o.w - d, base: o.base ? o.base + d * 0.5 : 0 });

// A flight of n steps climbing `rise` over n treads, `width` wide, leaving a platform edge at z = 0
// outwards along +z; optional cheek walls either side.
function flightGeos(width, rise, n, tread, y0, cheek = 0) {
  const s = new THREE.Shape();
  const L = n * tread; const r = rise / n;
  s.moveTo(0, y0 - 1); s.lineTo(L, y0 - 1);
  for (let i = 0; i < n; i += 1) { s.lineTo(L - i * tread, y0 + (i + 1) * r); s.lineTo(L - (i + 1) * tread, y0 + (i + 1) * r); }
  s.lineTo(0, y0 - 1);
  const steps = extrude(s, width, -width / 2).rotateY(-Math.PI / 2);
  const out = [steps];
  if (cheek) {
    const c = new THREE.Shape();
    c.moveTo(0, y0 - 1); c.lineTo(L + 0.4, y0 - 1); c.lineTo(L + 0.4, y0 + 0.9); c.lineTo(0, y0 + rise + 0.9); c.lineTo(0, y0 - 1);
    [-1, 1].forEach((sd) => out.push(extrude(c, cheek, -cheek / 2).rotateY(-Math.PI / 2).translate(sd * (width / 2 + cheek / 2), 0, 0)));
  }
  return out;
}

// A lattice (jali) or grille: bars over a dark ground, tiling every `cell` metres.
function latticeTexture(bg, bar, hi) {
  const N = 256; const c = document.createElement('canvas'); c.width = N; c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, N, N);
  g.lineCap = 'square';
  const stroke = (w, col, f) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); f(); g.stroke(); };
  // Diagonals both ways make lozenges; the square grid through their crossings turns them into stars.
  [[bar, 13], [hi, 4]].forEach(([col, w]) => {
    stroke(w, col, () => { for (let k = -2; k <= 2; k += 1) { g.moveTo(k * N / 2, 0); g.lineTo(k * N / 2 + N, N); g.moveTo(k * N / 2 + N, 0); g.lineTo(k * N / 2, N); } });
    stroke(w * 0.7, col, () => { g.moveTo(N / 2, 0); g.lineTo(N / 2, N); g.moveTo(0, N / 2); g.lineTo(N, N / 2); g.moveTo(0, 0); g.lineTo(N, 0); g.moveTo(0, 0); g.lineTo(0, N); });
    stroke(w * 0.8, col, () => { [[N / 4, N / 4], [3 * N / 4, N / 4], [N / 4, 3 * N / 4], [3 * N / 4, 3 * N / 4]].forEach(([x, y]) => { g.moveTo(x + N * 0.11, y); g.arc(x, y, N * 0.11, 0, Math.PI * 2); }); });
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// A copy of a (non-indexed) piece facing the other way, a couple of centimetres behind it, merged in:
// both sides show without a double-sided material. Set back so its creases never share the front's.
function withBackFaces(g) {
  const b = g.clone();
  Object.values(b.attributes).forEach((a) => {
    const s = a.itemSize; const arr = a.array;
    for (let t = 0; t + 2 < a.count; t += 3) {
      for (let c = 0; c < s; c += 1) { const i1 = (t + 1) * s + c; const i2 = (t + 2) * s + c; const tmp = arr[i1]; arr[i1] = arr[i2]; arr[i2] = tmp; }
    }
  });
  const p = b.attributes.position; const n = b.attributes.normal;
  if (n) {
    for (let i = 0; i < n.count; i += 1) {
      const nx = -n.getX(i); const ny = -n.getY(i); const nz = -n.getZ(i);
      n.setXYZ(i, nx, ny, nz);
      p.setXYZ(i, p.getX(i) + nx * 0.02, p.getY(i) + ny * 0.02, p.getZ(i) + nz * 0.02);
    }
  }
  const merged = mergeGeometries([g, b]);
  g.dispose(); b.dispose();
  return merged;
}

function kit(keep) {
  const frame = { value: new THREE.Matrix4() };
  const ground = { value: GROUND };
  const mats = new Map();
  const mat = (color, opts = {}) => {
    const { kind = KIND_OF[color], ...rest } = opts;
    const key = `${color}-${kind}-${JSON.stringify(rest)}`;
    if (!mats.has(key)) {
      // Faces sit a hair behind their ink lines, so the lines never flicker into them.
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...rest });
      mats.set(key, keep(archDetail(m, kind, frame, ground)));
    }
    return mats.get(key);
  };
  const geo = (g) => keep(g);
  const keepMat = (m) => keep(m);
  const mesh = (g, color, opts) => new THREE.Mesh(geo(g), mat(color, opts));
  const box = (w, h, d, color, x = 0, y = 0, z = 0, opts) => mesh(boxG(w, h, d, x, y, z), color, opts);

  // Collects pieces by material and merges each set into one mesh.
  const batch = () => {
    const lists = new Map();
    const push = (key, material, g, flat = false) => {
      if (!lists.has(key)) lists.set(key, { material, geos: [], flat });
      const ng = g.index ? g.toNonIndexed() : g;
      if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
      ng.clearGroups();
      lists.get(key).geos.push(ng);
    };
    const B = {
      // edges: false for flat inlays: no ink outline (at a distance their outlines pile up into a grey wash).
      // Facets and two-sided pieces are made in the geometry, not by flat-shaded or double-sided
      // variants of the material: the same look, and one shader per kind of surface to compile.
      add(g, color, opts = {}) {
        const { edges = true, flatShading = false, side, ...o } = opts;
        let ng = g.index ? g.toNonIndexed() : g;
        if (flatShading) ng.computeVertexNormals(); // unshared corners: every face keeps its own normal
        if (side === THREE.DoubleSide) ng = withBackFaces(ng);
        else if (side !== undefined) o.side = side;
        push(`c${color}${JSON.stringify(o)}${edges ? '' : '|flat'}`, () => mat(color, o), ng, !edges);
        return B;
      },
      addMat(g, material) { push(`m${material.uuid}`, () => material, g); return B; },
      // The same, with every piece moved by a matrix first.
      at(m) {
        return { add: (g, color, opts) => B.add(g.applyMatrix4(m), color, opts), addMat: (g, material) => B.addMat(g.applyMatrix4(m), material), at: (m2) => B.at(m.clone().multiply(m2)) };
      },
      flush(parent, setup) {
        lists.forEach(({ material, geos, flat }) => {
          const merged = mergeGeometries(geos);
          geos.forEach((gg) => gg.dispose());
          const me = new THREE.Mesh(geo(merged), material());
          if (flat) me.userData.noEdges = true;
          if (setup) setup(me);
          parent.add(me);
        });
        lists.clear();
        return parent;
      },
    };
    return B;
  };
  const M = (x = 0, y = 0, z = 0, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));

  // A wall `depth` thick whose face (z = 0, looking +z) has arched openings cut back in steps: the
  // first reveal is `face` deep, then each step [inset, depth, color, opts] is a band set further back;
  // the last opening is closed by a panel (`back`: [color, opts] or a material). Make the wall as thick
  // as the whole recess, so it is solid all round it.
  const arcade = (T, { W, H, depth, face = depth, color, opts, openings, steps = [], back }) => {
    T.add(extrude(wallShape(W, H, openings), depth, -depth), color, opts);
    let z = -face; let prev = openings; let total = 0;
    steps.forEach(([d, dd, col, op]) => {
      total += d;
      const cur = openings.map((o) => inset(o, total));
      prev.forEach((o, i) => T.add(extrude(ringShape(o, cur[i]), dd, z - dd), col, op));
      prev = cur; z -= dd;
    });
    if (back) {
      prev.forEach((o) => {
        const pg = new THREE.ShapeGeometry(new THREE.Shape(shiftPts(archOutline(o.w, o.s, o.kp, o.base || 0), o.x)), 1).translate(0, 0, z + 0.03);
        if (back.isMaterial) T.addMat(pg, back); else T.add(pg, back[0], back[1]);
      });
    }
    return -z;
  };

  // A bulbous Mughal dome on a lip, with a moulded ring at its foot and a finial of knops and a spike.
  const dome = (T, { r, h, x = 0, y = 0, z = 0, color = C.marble, opts, finial = C.gold, bulge = 0.16, segs = 56 }) => {
    const pts = [];
    for (let i = 0; i <= 28; i += 1) {
      const t = i / 28;
      const b = Math.sin(Math.min(1, t * 1.25) * Math.PI) * bulge;
      pts.push(new THREE.Vector2(Math.max(0.001, r * (1 + b) * Math.pow(1 - t, 0.62)), t * h));
    }
    T.add(new THREE.LatheGeometry(pts, segs).translate(x, y, z), color, opts);
    T.add(new THREE.CylinderGeometry(r * 0.99, r * 1.02, h * 0.14, segs).translate(x, y - h * 0.07, z), color, opts);
    T.add(new THREE.TorusGeometry(r * 1.02, r * 0.05, 6, segs).rotateX(Math.PI / 2).translate(x, y, z), color, opts);
    const fm = finial === color ? opts : METAL;
    T.add(new THREE.SphereGeometry(r * 0.09, 16, 12).translate(x, y + h * 1.0, z), finial, fm);
    T.add(new THREE.CylinderGeometry(r * 0.025, r * 0.035, h * 0.12, 8).translate(x, y + h * 1.08, z), finial, fm);
    T.add(new THREE.SphereGeometry(r * 0.06, 16, 12).translate(x, y + h * 1.15, z), finial, fm);
    T.add(new THREE.ConeGeometry(r * 0.03, h * 0.18, 8).translate(x, y + h * 1.27, z), finial, fm);
  };

  // An open pavilion (chhatri): eight posts under a projecting eave (chhajja) and a small dome.
  const chhatri = (T, { r, h, x = 0, y = 0, z = 0, color, opts, domeColor = C.marble, domeOpts }) => {
    T.add(new THREE.CylinderGeometry(r * 1.05, r * 1.1, h * 0.07, 8).translate(x, y + h * 0.035, z), color, opts);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      T.add(new THREE.CylinderGeometry(r * 0.07, r * 0.08, h * 0.5, 6).translate(x + Math.cos(a) * r * 0.82, y + h * 0.32, z + Math.sin(a) * r * 0.82), color, opts);
    }
    T.add(new THREE.CylinderGeometry(r * 1.28, r * 1.0, h * 0.08, 8).translate(x, y + h * 0.61, z), color, opts);
    dome(T, { r: r * 0.86, h: h * 0.42, x, y: y + h * 0.69, z, color: domeColor, opts: domeOpts, finial: domeColor === C.marble ? C.gold : domeColor });
  };

  // An octagonal minaret: a moulded base, a tapering shaft in storeys, a bracketed balcony at each, marble
  // rings, and a chhatri on top.
  const minaret = (T, { h, r, x = 0, y = 0, z = 0, color, opts, bands = 3, ring = C.marble }) => {
    T.add(new THREE.CylinderGeometry(r * 1.35, r * 1.45, h * 0.08, 8).translate(x, y + h * 0.04, z), color, opts);
    T.add(new THREE.CylinderGeometry(r * 1.42, r * 1.42, h * 0.012, 8).translate(x, y + h * 0.086, z), ring);
    let y0 = h * 0.092; let r0 = r * 1.0;
    for (let b = 1; b <= bands; b += 1) {
      const y1 = (h * b) / (bands + 0.55); const r1 = r * (1 - 0.07 * b);
      T.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, 8).translate(x, y + (y0 + y1) / 2, z), color, opts);
      T.add(new THREE.CylinderGeometry(r1 * 1.04, r1 * 1.04, h * 0.008, 8).translate(x, y + y0 + (y1 - y0) * 0.5, z), ring);
      T.add(new THREE.CylinderGeometry(r1 * 1.55, r1 * 1.08, h * 0.022, 8).translate(x, y + y1 - h * 0.011, z), ring);
      T.add(new THREE.CylinderGeometry(r1 * 1.58, r1 * 1.58, h * 0.016, 8).translate(x, y + y1 + h * 0.008, z), color, opts);
      y0 = y1 + h * 0.016; r0 = r1 * 0.96;
    }
    T.add(new THREE.CylinderGeometry(r0 * 0.9, r0, h - y0 - h * 0.002, 8).translate(x, y + (y0 + h) / 2, z), color, opts);
    chhatri(T, { r: r0 * 1.25, h: r0 * 4.2, x, y: y + h, z, color: ring, domeColor: C.marble });
  };

  // Crenellations along a wall top.
  const merlons = (T, { w, y, d, x = 0, z = 0, color, opts, step = 3.2 }) => {
    for (let px = -w / 2 + step / 2; px < w / 2 - step * 0.2; px += step) {
      T.add(boxG(step * 0.52, step * 0.5, d, x + px, y, z), color, opts);
      T.add(new THREE.ConeGeometry(step * 0.37, step * 0.45, 4).rotateY(Math.PI / 4).scale(1, 1, d / (step * 0.52)).translate(x + px, y + step * 0.5 + step * 0.225, z), color, opts);
    }
  };

  return { mat, geo, keepMat, mesh, box, batch, M, arcade, dome, chhatri, minaret, merlons, frame, ground };
}

// ---- Mazar-e-Quaid, Karachi ----
// White marble on a 75 m platform reached by flights of steps on all four sides; a 54 m cube whose every
// face is one tall, curved, pointed arch cut back in three steps to a copper grille over the doors; a
// cornice and string course; a stepped base, octagonal and round drums, and a tall pointed dome to about
// 43 m above the platform. Around it, its park: lawns, cross walks, the fountain avenue and palms.
function mazar(k) {
  const g = new THREE.Group();
  g.userData.footprint = [44, 44];
  const B = k.batch();
  const G = GROUND + 0.8;
  // Gardens.
  B.add(boxG(170, 1.6, 170, 0, G - 1.6, 0), C.lawn, { roughness: 0.95 });
  B.add(boxG(10, 0.12, 170, 0, G, 0), C.walk, { edges: false }).add(boxG(170, 0.12, 10, 0, G, 0), C.walk, { edges: false });
  B.add(boxG(30, 0.14, 50, 0, G, 60), C.walk, { edges: false });
  B.add(boxG(10.4, 0.55, 40.4, 0, G, 62), C.marble);
  B.add(boxG(8.6, 0.42, 38.6, 0, G + 0.02, 62), C.water, WATER);
  [-1, 1].forEach((s) => { for (let i = 0; i < 4; i += 1) B.add(new THREE.CylinderGeometry(0.9, 1.1, 0.7, 12).translate(0, G + 0.4, 46 + i * 10.5 + (s < 0 ? 0 : 5)), C.marble); });
  // Platform: 75 m square, 4 m high, a grey plinth course at its foot, steps on every side.
  const P = 75; const PT = G + 4;
  B.add(boxG(P, PT - G + 1.6, P, 0, G - 1.6, 0), C.platform);
  B.add(boxG(P + 0.6, 0.8, P + 0.6, 0, G, 0), C.plinthGrey);
  B.add(boxG(P + 0.3, 0.35, P + 0.3, 0, PT - 0.35, 0), C.marble);
  for (let side = 0; side < 4; side += 1) {
    const T = B.at(k.M(0, 0, 0, side * Math.PI / 2));
    flightGeos(24, 4, 14, 0.42, G, 1.3).forEach((fg, i) => T.add(fg.translate(0, 0, P / 2), i ? C.plinthGrey : C.platform));
  }
  // The cube: a core, then on each face the wall with its great arch and two reveals behind.
  const W = 54; const Hw = 21.5; const d0 = 1.6; const D = 4.0;
  const arch = { x: 0, w: 11.5, s: 3.6, kp: 0.35 };
  const grille = k.keepMat(new THREE.MeshStandardMaterial({ map: k.keepMat(latticeTexture('#15140f', '#5f7f6a', '#9bb39c')), metalness: 0.35, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  grille.map.repeat.set(1 / 2.2, 1 / 2.2);
  B.add(boxG(W - 2 * D, Hw, W - 2 * D, 0, PT, 0), C.marble);
  for (let side = 0; side < 4; side += 1) {
    const Wf = side % 2 ? W - 2 * D : W;
    const T = B.at(k.M(0, PT, 0, side * Math.PI / 2).multiply(k.M(0, 0, W / 2)));
    k.arcade(T, { W: Wf, H: Hw, depth: D, face: d0, color: C.marble, openings: [arch], steps: [[1.15, 1.2, 0xe6e0d4], [1.15, 1.2, 0xd9d2c4]], back: grille });
    // Bronze doors at the foot of the grille, under a marble lintel.
    T.add(boxG(5.6, 7.2, 0.5, 0, 0, -D + 0.3), C.bronze);
    T.add(boxG(6.6, 0.7, 0.7, 0, 7.2, -D + 0.35), C.marble);
  }
  // Cornice and string course.
  B.add(boxG(W + 1.6, 1.5, W + 1.6, 0, PT + Hw, 0), C.marble);
  B.add(boxG(W + 0.5, 0.45, W + 0.5, 0, PT + Hw - 2.1, 0), C.marble);
  B.add(boxG(W + 0.9, 0.6, W + 0.9, 0, PT, 0), C.plinthGrey);
  // The dome: a stepped square base, an octagonal and a round drum, a tangent ogive (vertical at its foot,
  // pointed at the top), a slender finial.
  const top = PT + Hw + 1.5;
  B.add(boxG(37, 1.3, 37, 0, top, 0), C.marble).add(boxG(33.5, 1.3, 33.5, 0, top + 1.3, 0), C.marble);
  B.add(new THREE.CylinderGeometry(16.4, 16.4, 1.2, 8).rotateY(Math.PI / 8).translate(0, top + 3.2, 0), C.marble);
  B.add(new THREE.CylinderGeometry(14.9, 14.9, 1.3, 72).translate(0, top + 4.45, 0), C.marble);
  const rb = 14.6; const dh = 16.6; const rho = (rb * rb + dh * dh) / (2 * rb);
  const prof = [new THREE.Vector2(rb + 0.35, -0.05), new THREE.Vector2(rb + 0.35, 0.35), new THREE.Vector2(rb, 0.35)];
  for (let i = 1; i <= 36; i += 1) { const y = (i / 36) * dh; prof.push(new THREE.Vector2(Math.max(0.001, Math.sqrt(Math.max(0, rho * rho - y * y)) + rb - rho), y + 0.35)); }
  const domeY = top + 5.1;
  B.add(new THREE.LatheGeometry(prof, 72).translate(0, domeY, 0), C.marble, { roughness: 0.45 });
  B.add(new THREE.SphereGeometry(0.8, 16, 12).translate(0, domeY + dh + 0.6, 0), C.marble);
  B.add(new THREE.ConeGeometry(0.32, 3.4, 12).translate(0, domeY + dh + 2.9, 0), C.marble);
  B.flush(g);
  // Palms along the avenue and the cross walks, and in clumps at the platform's corners.
  const spots = [];
  for (let i = 0; i < 5; i += 1) spots.push([-17, 44 + i * 9.5], [17, 44 + i * 9.5]);
  for (let i = 0; i < 4; i += 1) spots.push([-50 - i * 9, 8.5], [50 + i * 9, 8.5], [-50 - i * 9, -8.5], [50 + i * 9, -8.5], [8.5, -50 - i * 9], [-8.5, -50 - i * 9]);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => spots.push([a * 52, b * 52], [a * 58, b * 49], [a * 49, b * 58]));
  g.add(palms(k, spots, G));
  return g;
}

// Date palms: a slim ringed trunk leaning a little, a crown of arching fronds. One merged palm, instanced.
function palms(k, spots, y0) {
  const parts = [];
  const col = (geom, hex) => {
    const ng = geom.index ? geom.toNonIndexed() : geom; ng.deleteAttribute('uv');
    const c = new THREE.Color(hex); const n = ng.attributes.position.count; const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return ng;
  };
  const trunk = new THREE.CylinderGeometry(0.26, 0.42, 11, 7, 8);
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i += 1) { const y = tp.getY(i) + 5.5; tp.setX(i, tp.getX(i) + 0.012 * y * y); }
  trunk.translate(0, 5.5, 0); trunk.computeVertexNormals();
  parts.push(col(trunk, 0x8a7457));
  for (let i = 0; i < 11; i += 1) {
    const f = new THREE.PlaneGeometry(1.1, 6.2, 1, 6);
    const fp = f.attributes.position;
    for (let j = 0; j < fp.count; j += 1) { const t = (fp.getY(j) + 3.1) / 6.2; fp.setZ(j, -t * t * 2.6); fp.setX(j, fp.getX(j) * (1 - t * 0.85)); }
    f.translate(0, 3.1, 0).rotateX(-Math.PI / 2 + 0.35 + (i % 2) * 0.25).rotateY((i / 11) * Math.PI * 2).translate(1.45, 11, 0);
    f.computeVertexNormals();
    parts.push(col(f, i % 3 ? 0x4d7a2e : 0x5f8a36));
  }
  const geo = k.geo(mergeGeometries(parts));
  const im = new THREE.InstancedMesh(geo, k.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, kind: 'none', polygonOffset: false }), spots.length);
  const d = new THREE.Object3D();
  spots.forEach(([x, z], i) => {
    const s = 0.85 + ((i * 37) % 10) / 30;
    d.position.set(x, y0, z); d.rotation.set(0, i * 2.4, 0); d.scale.set(s, s * (0.9 + ((i * 13) % 7) / 25), s);
    d.updateMatrix(); im.setMatrixAt(i, d.matrix);
  });
  im.userData.noEdges = true;
  return im;
}

// ---- Badshahi Mosque, Lahore ----
// Red sandstone inlaid with white marble on a raised plinth: a gateway up a flight of steps, a courtyard
// of red sandstone paving round an ablution tank, cloisters of arched cells on all sides, the prayer hall
// on its terrace with a great central iwan, three marble domes on drums and four corner kiosks, and an
// octagonal minaret at each corner of the court.
function badshahi(k) {
  const g = new THREE.Group();
  const B = k.batch();
  const PT = GROUND + 3; // the plinth's top
  const F = PT + 0.3;    // the courtyard floor
  const red = C.redstone; const deep = C.redDeep;
  B.add(boxG(176, PT - GROUND + 1.5, 176, 0, GROUND - 1.5, 0), red);
  B.add(boxG(176.6, 0.5, 176.6, 0, PT - 0.5, 0), C.marble);
  // The court: red sandstone ruled by white marble into rows of prayer places and squares of broad bands
  // (drawn by its 'musalla' surface, so the inlay has no outlines to grey it from the air).
  B.add(boxG(161, 0.3, 161, 0, PT, 0), C.redCourt, { kind: 'musalla' });
  // Marble walks, laid flush: round the court's edge and from the gate to the tank and on to the hall.
  const walk = { edges: false };
  B.add(boxG(9, 0.34, 70, 0, PT, 46), C.marble, walk).add(boxG(9, 0.34, 26, 0, PT, -26), C.marble, walk);
  B.add(boxG(161, 0.32, 3, 0, PT, -76.5), C.marble, walk).add(boxG(161, 0.32, 3, 0, PT, 76.5), C.marble, walk);
  B.add(boxG(3, 0.32, 155, -79, PT, 0), C.marble, walk).add(boxG(3, 0.32, 155, 79, PT, 0), C.marble, walk);
  // The ablution tank: a marble rim round still water, a fountain jet's basin at its centre.
  B.add(boxG(18, 0.9, 18, 0, PT, -4), C.marble);
  B.add(boxG(15.5, 0.75, 15.5, 0, PT + 0.08, -4), C.water, WATER);
  B.add(new THREE.CylinderGeometry(1.2, 1.5, 1.1, 16).translate(0, PT + 0.3, -4), C.marble);
  // Cloisters: a solid outer wall and, facing the court, an arcade of cells cut back to dark doorways.
  const cloister = (T, L, n) => {
    T.add(boxG(L, 12, 4.4, 0, F, 0.9), red);
    const cell = L / n;
    const openings = []; for (let i = 0; i < n; i += 1) openings.push({ x: -L / 2 + cell * (i + 0.5), w: cell * 0.3, s: 5.2, kp: 0.3 });
    const Tin = T.at(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, F, -3.5));
    k.arcade(Tin, { W: L, H: 12, depth: 2.2, face: 1.4, color: red, openings, steps: [[0.45, 0.8, deep]], back: [0x3a1d14, { kind: 'none', roughness: 1 }] });
    // Outside, the same rhythm in blind arches: shallow panels framed in marble.
    const blind = openings.map((o) => ({ ...o, w: o.w * 1.1, s: 4.4, base: 1.6 }));
    k.arcade(T.at(k.M(0, F, 4.0)), { W: L, H: 11.4, depth: 0.9, face: 0.5, color: red, openings: blind, steps: [[0.3, 0.4, C.marble]], back: [deep, {}] });
    T.add(boxG(L, 0.6, 0.9, 0, F + 11.4, 3.55), red);
    k.merlons(T, { w: L, y: F + 12.2, d: 7.4, z: 0.25, color: red });
    T.add(boxG(L, 0.8, 7.8, 0, F + 11.4, 0.25), C.marble);
  };
  [[0, -85, Math.PI, 178, 24], [85, 0, Math.PI / 2, 178, 24], [-85, 0, -Math.PI / 2, 178, 24]].forEach(([x, z, r, L, n]) => cloister(B.at(k.M(x, 0, z, r)), L, n));
  [-1, 1].forEach((s) => cloister(B.at(k.M(s * 54, 0, 85, 0)), 62, 9));
  // The gateway: a tall block with a pishtaq cut back in two steps, a marble frame, turrets and merlons,
  // reached up a flight of steps.
  {
    const T = B.at(k.M(0, F, 88));
    T.add(boxG(46, 28, 10.6, 0, 0, -8.7), red);
    k.arcade(T.at(k.M(0, 0, 0.6)), { W: 46, H: 28, depth: 4, face: 1.2, color: red, openings: [{ x: 0, w: 8.6, s: 9, kp: 0.3 }], steps: [[1.2, 1.4, deep], [1.1, 1.4, deep]], back: [0x2a150f, { kind: 'none' }] });
    [[30, 1.6, 0, 26.4], [1.6, 26, -14.2, 13], [1.6, 26, 14.2, 13]].forEach(([w, h, x, y]) => T.add(boxG(w, h, 1.0, x, y - h / 2, 0.9), C.marble));
    T.add(boxG(46.6, 1, 15.2, 0, 27, -6.7), C.marble);
    k.merlons(T, { w: 46, y: 28, d: 14.6, z: -6.7, color: red, step: 3.6 });
    [-24, 24].forEach((x) => k.minaret(T, { h: 32, r: 2.1, x, y: -0.3, z: -7, color: red, bands: 1 }));
    flightGeos(30, 3.3, 12, 0.42, GROUND, 1.2).forEach((fg, i) => B.add(fg.translate(0, 0, 88.6), i ? C.marble : red));
  }
  // The prayer hall on its terrace.
  {
    const hz = -68; const HT = F + 1.5;
    B.add(boxG(104, 1.5, 36, 0, F, hz), red).add(boxG(104.6, 0.35, 36.6, 0, HT - 0.35, hz), C.marble);
    flightGeos(22, 1.5, 5, 0.4, F, 0).forEach((fg) => B.add(fg.translate(0, 0, hz + 18), red));
    B.add(boxG(84, 22, 22, 0, HT, hz - 2), red);
    const front = hz + 9;
    const bays = [-35, -26, -17, 17, 26, 35].map((x) => ({ x, w: 3.4, s: 9.5, kp: 0.3 }));
    k.arcade(B.at(k.M(0, HT, front + 2.8)), { W: 84, H: 22, depth: 2.8, face: 2, color: red, openings: bays, steps: [[0.6, 0.8, deep]], back: [0x2c1610, { kind: 'none' }] });
    // The central iwan, taller than the hall, its arch cut back in three steps, in a marble frame.
    const T = B.at(k.M(0, HT, front + 7.8));
    k.arcade(T, { W: 28, H: 34, depth: 5, face: 0.8, color: red, openings: [{ x: 0, w: 8.8, s: 13, kp: 0.3 }], steps: [[1.1, 1.2, deep], [1.0, 1.2, deep], [0.9, 1.0, deep]], back: [0x2a140e, { kind: 'none' }] });
    [[24, 1.6, 0, 32.2], [1.6, 32, -12.2, 16], [1.6, 32, 12.2, 16]].forEach(([w, h, x, y]) => T.add(boxG(w, h, 0.9, x, y - h / 2, 0.4), C.marble));
    k.merlons(T, { w: 28, y: 34, d: 5.4, z: -2.5, color: red, step: 3.5 });
    k.merlons(B, { w: 84, y: HT + 22, d: 22.4, z: hz - 2, color: red, step: 3.6 });
    B.add(boxG(84.6, 1, 22.6, 0, HT + 21, hz - 2), C.marble);
    // Domes on drums: the central one larger and higher.
    [[0, 10.5, 18, 6], [-27, 8, 13.5, 4.5], [27, 8, 13.5, 4.5]].forEach(([x, r, h, dh]) => {
      B.add(new THREE.CylinderGeometry(r * 1.04, r * 1.08, dh, 32).translate(x, HT + 22 + dh / 2, hz - 2), red);
      B.add(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.7, 32).translate(x, HT + 22 + dh, hz - 2), C.marble);
      k.dome(B, { r, h, x, y: HT + 22 + dh + 0.7, z: hz - 2, color: C.marble, bulge: 0.18 });
    });
    [[-42, front], [42, front], [-42, hz - 13], [42, hz - 13]].forEach(([x, z]) => k.minaret(B, { h: 34, r: 1.7, x, y: HT, z, color: red, bands: 1 }));
  }
  // The four great minarets at the court's corners.
  [[-85, -85], [85, -85], [-85, 85], [85, 85]].forEach(([x, z]) => k.minaret(B, { h: 54, r: 3.4, x, y: PT, z, color: red, bands: 3 }));
  // The board stands off the left flank, nearer the camera than the back-left minaret, so it is never
  // behind it (boardFwd is km along the view: negative comes towards the camera).
  g.userData.footprint = [76, 76];
  g.userData.boardFwd = -0.16;
  return B.flush(g);
}

// ---- Faisal Mosque, Islamabad ----
// A folded concrete tent clad in white: eight triangular faces rising to a point 40 m up from four
// corner legs, glazed lattice walls under its raised edges; four pencil minarets 88 m tall at the corners;
// in front, a court with a pool and low colonnades; all on a white plaza.
function faisal(k) {
  const g = new THREE.Group();
  const B = k.batch();
  const PL = GROUND + 1.6;
  B.add(boxG(172, PL - GROUND + 1.5, 210, 0, GROUND - 1.5, -8), C.faisalPave, { kind: 'plaza' });
  B.add(boxG(172.6, 0.4, 210.6, 0, PL - 0.42, -8), C.faisal); // the marble coping round its edge
  flightGeos(40, 1.6, 6, 0.42, GROUND, 0).forEach((fg) => B.add(fg.translate(0, 0, 97), C.faisalPave));
  // The white plaza's grid of grey granite bands (16 m squares) is drawn by its 'plaza' surface; laid on
  // it, a broad granite border, and the court before the hall in a warmer marble inside its own band.
  // Inlays carry no ink outline.
  const granite = 0x8f8b84;
  const inlay = { kind: 'paving', edges: false };
  [[168, 3, 0, 95], [168, 3, 0, -111], [3, 206, -84.5, -8], [3, 206, 84.5, -8]].forEach(([w, d, x, z]) => B.add(boxG(w, 0.05, d, x, PL, z), granite, inlay));
  B.add(boxG(122, 0.07, 88, 0, PL, 46), 0xe8dfcf, { kind: 'marble', edges: false });
  [[124, 2.4, 0, 46 - 45], [124, 2.4, 0, 46 + 45], [2.4, 92, -62, 46], [2.4, 92, 62, 46]].forEach(([w, d, x, z]) => B.add(boxG(w, 0.09, d, x, PL, z), granite, inlay));
  const hz = -40; // the hall's centre
  const HB = PL + 1.2; // the hall's base
  B.add(boxG(78, 1.2, 78, 0, PL, hz), C.faisal);
  // The tent.
  const A = new THREE.Vector3(0, HB + 40, hz);
  const cn = [[-31, -31], [31, -31], [31, 31], [-31, 31]].map(([x, z]) => new THREE.Vector3(x, HB, hz + z));
  const md = [[0, -36], [36, 0], [0, 36], [-36, 0]].map(([x, z]) => new THREE.Vector3(x, HB + 13, hz + z));
  const tri = [];
  for (let i = 0; i < 4; i += 1) {
    const a = cn[i]; const b = cn[(i + 1) % 4]; const m = md[i];
    tri.push(a, A, m, m, A, b);
  }
  const tentG = new THREE.BufferGeometry().setFromPoints(tri);
  tentG.computeVertexNormals();
  // Faces must look outward: flip any that face in.
  {
    const p = tentG.attributes.position; const n = tentG.attributes.normal; let flip = false;
    const c = new THREE.Vector3(); const v = new THREE.Vector3();
    c.set(p.getX(0) + p.getX(1) + p.getX(2), 0, p.getZ(0) + p.getZ(1) + p.getZ(2)).multiplyScalar(1 / 3).sub(new THREE.Vector3(0, 0, hz));
    v.set(n.getX(0), 0, n.getZ(0));
    if (v.dot(c) < 0) flip = true;
    if (flip) { for (let i = 0; i < p.count; i += 3) { const x = p.getX(i + 1); const y = p.getY(i + 1); const z = p.getZ(i + 1); p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, x, y, z); } tentG.computeVertexNormals(); }
  }
  B.add(tentG, C.faisal, { roughness: 0.5, side: THREE.DoubleSide });
  // Glazed walls under each raised edge, set back under the overhang, with a lattice over the glass.
  const glass = k.keepMat(new THREE.MeshStandardMaterial({ map: k.keepMat(latticeTexture('#1d2b35', '#d8d0b4', '#f2ecd8')), metalness: 0.3, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: THREE.DoubleSide }));
  glass.map.repeat.set(1 / 3, 1 / 3);
  for (let i = 0; i < 4; i += 1) {
    const a = cn[i]; const b = cn[(i + 1) % 4]; const m = md[i].clone();
    const back = new THREE.Vector3((a.x + b.x) / 2, m.y - 0.6, (a.z + b.z) / 2);
    const gg = new THREE.BufferGeometry().setFromPoints([a, back, b]);
    const along = new THREE.Vector3().subVectors(b, a);
    const len = along.length(); along.normalize();
    const uv = new Float32Array([0, 0, len / 2, back.y - a.y, len, 0]);
    gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    gg.computeVertexNormals();
    B.addMat(gg, glass);
  }
  // The legs at the four corners, and the finial: a gilded spire and crescent.
  cn.forEach((c) => B.add(boxG(5, 3, 5, c.x, HB - 1.2, c.z), C.faisal));
  B.add(new THREE.CylinderGeometry(0.35, 0.9, 9, 12).translate(A.x, A.y + 4.2, A.z), C.gold, METAL);
  B.add(new THREE.TorusGeometry(1.8, 0.3, 8, 24, Math.PI * 1.45).rotateZ(-Math.PI * 0.22).translate(A.x, A.y + 10.6, A.z), C.gold, METAL);
  // Minarets: square pedestals, tapering round shafts, a gallery high up, a pencil cone.
  [[-56, -56], [56, -56], [-56, 56], [56, 56]].forEach(([x, z]) => {
    const cz = hz + z;
    B.add(boxG(7, 4, 7, x, PL, cz), C.faisal);
    B.add(new THREE.CylinderGeometry(1.9, 2.6, 68, 16).translate(x, PL + 4 + 34, cz), C.faisal, { roughness: 0.55 });
    B.add(new THREE.CylinderGeometry(3.3, 2.2, 2.4, 16).translate(x, PL + 72.6, cz), C.faisal);
    B.add(new THREE.CylinderGeometry(1.7, 1.9, 4.6, 16).translate(x, PL + 76.1, cz), C.faisal);
    B.add(new THREE.ConeGeometry(1.75, 11, 16).translate(x, PL + 83.9, cz), C.faisal, { roughness: 0.5 });
    B.add(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6).translate(x, PL + 90.4, cz), C.gold, METAL);
  });
  // The court before the hall: a long pool, colonnades on three sides.
  const cz0 = 4; const cz1 = 88;
  B.add(boxG(12, 0.5, 46, 0, PL, 44), C.faisal).add(boxG(10.6, 0.42, 44.6, 0, PL + 0.03, 44), C.water, WATER);
  const colonnade = (T, L, n) => {
    const openings = []; for (let i = 0; i < n; i += 1) openings.push({ x: -L / 2 + (L / n) * (i + 0.5), w: (L / n) * 0.34, s: 4.2, kp: 0.55 });
    T.add(boxG(L, 8.6, 4.4, 0, PL, -3.8), C.faisal);
    k.arcade(T.at(k.M(0, PL, 0)), { W: L, H: 8.6, depth: 1.6, face: 1, color: C.faisal, openings, steps: [[0.5, 0.6, 0xdedcd5]], back: [0x3a4148, { kind: 'none' }] });
    T.add(boxG(L + 0.6, 0.7, 7.2, 0, PL + 8.6, -3), C.faisal);
  };
  colonnade(B.at(k.M(-64, 0, (cz0 + cz1) / 2, Math.PI / 2)), cz1 - cz0, 9);
  colonnade(B.at(k.M(64, 0, (cz0 + cz1) / 2, -Math.PI / 2)), cz1 - cz0, 9);
  // The court stays open to the plaza at its front: a low marble kerb and lamp posts, nothing to hide
  // the floor.
  [-1, 1].forEach((s) => {
    B.add(boxG(44, 0.9, 1.2, s * 40, PL, cz1 + 2), C.faisal);
    for (let i = 0; i < 4; i += 1) {
      B.add(new THREE.CylinderGeometry(0.18, 0.24, 7, 8).translate(s * (22 + i * 12), PL + 3.5, cz1 + 4), 0x4a4a48, { kind: 'none', metalness: 0.5, roughness: 0.4 });
      B.add(new THREE.SphereGeometry(0.7, 16, 12).translate(s * (22 + i * 12), PL + 7.3, cz1 + 4), 0xf4efe2, { kind: 'none', emissive: 0x332a18 });
    }
  });
  return B.flush(g);
}

// ---- Mohenjo-daro ----
// Laid out as the site lies (the model is not turned: +x east, +z south): the citadel mound to the west,
// its silt slopes cut by gullies, with the excavated Buddhist stupa and the cells of its monastery on the
// summit, the Great Bath (a dry brick tank, stairs at its north and south ends, a colonnade of piers and a
// ring of rooms), the Granary's podium of brick blocks split by air channels, and the pillared hall; to the
// east the lower town, dug down to its streets: First Street and its cross streets with covered brick
// drains, houses of thin burnt-brick walls standing to uneven heights round their courtyards, and the
// well shafts the excavators left standing as round brick towers. Spoil heaps frame the dig.
function mohenjo(k) {
  const g = new THREE.Group();
  // The board stands on the plain to the left of the citadel, a little towards you.
  g.userData.footprint = [48, 48];
  g.userData.boardFwd = -0.1;
  // The site itself (citadel, lower town and spoil), in its own metres: towns and trees keep out of it.
  g.userData.site = [-150, 200, -140, 125];
  const B = k.batch();
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const BR = 0xb08770; const BR2 = 0xc09a82; const BRD = 0x8a6753; // weathered burnt brick, salt-bloomed, the tank floor
  const bk = { kind: 'brick' };

  // ---- The ground ----
  const CIT = { x: -45, z: -25, a: 92, b: 105, h: 11 };
  const LT = { x0: 58, x1: 178, z0: -40, z1: 100 };
  const boxD = (x, z, cx, cz, hx, hz) => Math.max(Math.abs(x - cx) - hx, Math.abs(z - cz) - hz); // < 0 inside
  const ltD = (x, z) => boxD(x, z, (LT.x0 + LT.x1) / 2, (LT.z0 + LT.z1) / 2, (LT.x1 - LT.x0) / 2, (LT.z1 - LT.z0) / 2);
  const citE = (x, z) => Math.hypot((x - CIT.x) / CIT.a, (z - CIT.z) / CIT.b) * (1 + (vnoise(x / 18 + 4.1, z / 18 + 2.3) - 0.5) * 0.2);
  const STUPA = [-25, -45]; const BATH = [-70, -30]; const GRAN = [-66, 10]; const HALL = [-22, 4];
  // Excavated rectangles on the summit, dug to a flat floor: [cx, cz, hx, hz, depth].
  const digs = [[...STUPA, 23.5, 23.5, 1.6], [...BATH, 16.5, 28.5, 1.8], [...GRAN, 22, 11.5, 1.4], [...HALL, 16.5, 14.5, 1.2]];
  const floorOf = (dep) => 0.3 + CIT.h - dep;
  const paths = [[[58, 30], [38, 26], [14, 12], [-6, -4], [-20, -18]], [[178, 58], [232, 64]]];
  const pathDist = (x, z) => {
    let best = Infinity;
    paths.forEach((pl) => { for (let i = 0; i < pl.length - 1; i += 1) {
      const [ax, az] = pl[i]; const [bx, bz] = pl[i + 1]; const dx = bx - ax; const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    } });
    return best;
  };
  const mound = (x, z) => smooth(1.0, 0.68, citE(x, z)); // 0 at the foot of the citadel, 1 on its summit
  const relief = (x, z) => {
    let h = 0.3 + (vnoise(x / 30 + 1.3, z / 30 + 8.1) - 0.5) * 0.5 + (vnoise(x / 6, z / 6 + 3.3) - 0.5) * 0.14;
    const m = mound(x, z);
    if (m > 0) {
      // Gullies run down the slopes where the rain has cut the silt.
      const ang = Math.atan2((z - CIT.z) / CIT.b, (x - CIT.x) / CIT.a);
      const gully = Math.pow(Math.abs(Math.sin(ang * 7 + vnoise(x / 22, z / 22) * 3)), 6);
      h += CIT.h * m + (vnoise(x / 14 + 7.7, z / 14) - 0.5) * 1.6 * m - gully * m * (1 - m) * 9;
      digs.forEach(([cx, cz, hx, hz, dep]) => {
        const f = smooth(1.5, -1.0, boxD(x, z, cx, cz, hx, hz)) * m;
        h -= Math.max(0, h - floorOf(dep)) * f;
      });
    }
    const dl = ltD(x, z);
    if (dl < 0) return 0.24 + (vnoise(x / 5, z / 5) - 0.5) * 0.06; // the dig, down at the old street level
    h += Math.exp(-((dl - 7) ** 2) / 30) * (1.4 + vnoise(x / 9, z / 9 + 1.1) * 2.6); // spoil heaped round it
    h -= 0.25 * (1 - smooth(0, 2.6, pathDist(x, z))) * (1 - m);
    return Math.max(0.12, h);
  };
  const GX = 20; const GZ = -8; const SA = 268; const SB = 212;
  const edgeOf = (x, z) => Math.hypot((x - GX) / SA, (z - GZ) / SB) * (1 + (vnoise(x / 30 + 9.2, z / 30 + 1.7) - 0.5) * 0.3);
  const groundY = (x, z) => {
    const e = edgeOf(x, z); const f = 1 - smooth(0.86, 1, e);
    const h = 0.1 + (relief(x, z) - 0.1) * (1 - smooth(0.64, 0.84, e));
    return GROUND + h * f - (1 - f) * 6;
  };
  {
    const geo = new THREE.PlaneGeometry(SA * 2.5, SB * 2.5, 260, 210).rotateX(-Math.PI / 2).translate(GX, 0, GZ);
    const gp = geo.attributes.position;
    const cols = new Float32Array(gp.count * 4);
    // Matched to the lit terrain round it (whose own lighting runs brighter than a plain material's).
    const plain = new THREE.Color(0xe2d3a6); const silt = new THREE.Color(0xdcc4a2); const gullyC = new THREE.Color(0xc4a586);
    const dug = new THREE.Color(0xcfab8d); const spoil = new THREE.Color(0xe3d3b0); const c = new THREE.Color();
    for (let i = 0; i < gp.count; i += 1) {
      const x = gp.getX(i); const z = gp.getZ(i);
      gp.setY(i, groundY(x, z));
      const m = mound(x, z); const dl = ltD(x, z);
      c.copy(plain).lerp(silt, m);
      c.lerp(gullyC, Math.min(1, m * (1 - m) * 2.6) * smooth(0.25, 0.85, vnoise(x / 7, z / 7 + 2.0)));
      let dig = dl < 0 ? 1 : 0;
      digs.forEach(([cx, cz, hx, hz]) => { dig = Math.max(dig, smooth(1, -1, boxD(x, z, cx, cz, hx, hz)) * m); });
      c.lerp(dug, dig * 0.85);
      if (dl > 0) c.lerp(spoil, Math.exp(-((dl - 7) ** 2) / 30) * 0.45);
      c.lerp(spoil, (1 - smooth(0, 2.6, pathDist(x, z))) * 0.6);
      c.multiplyScalar(0.94 + vnoise(x / 9 + 2.2, z / 9) * 0.12);
      cols[i * 4] = c.r; cols[i * 4 + 1] = c.g; cols[i * 4 + 2] = c.b;
      cols[i * 4 + 3] = 1 - smooth(0.68, 0.86, edgeOf(x, z)); // dissolves (hashed alpha) into the terrain
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 4));
    geo.computeVertexNormals();
    const ground = k.mesh(geo, 0xffffff, { kind: 'ground', vertexColors: true, alphaHash: true, roughness: 0.97 });
    ground.userData.noEdges = true;
    ground.userData.noCast = true;
    g.add(ground);
  }

  // A ruined wall from (xa, za) to (xb, zb) (axis-aligned): stretches of 2.5-6 m standing to uneven heights
  // round h above the ground under them, footed below its lowest point, with doorways (fractions along
  // it) left open.
  const ruin = (xa, za, xb, zb, h, { t = 1.1, col = BR, doors = [], rag = 0.45, ink = true, lost = 0 } = {}) => {
    const len = Math.hypot(xb - xa, zb - za);
    if (len < 0.6) return;
    const ux = (xb - xa) / len; const uz = (zb - za) / len;
    const along = Math.abs(ux) > 0.5;
    const piece = (a, b) => {
      const gs = [a, (a + b) / 2, b].map((s) => groundY(xa + ux * s, za + uz * s));
      // Some stretches have fallen to a low course of rubble.
      const lo = Math.min(...gs) - 0.6; const top = Math.max(...gs) + (rnd() < lost ? 0.35 + rnd() * 0.3 : h * (1 - rag * 0.5 + rnd() * rag));
      const l = b - a; const mx = xa + ux * (a + b) / 2; const mz = za + uz * (a + b) / 2;
      B.add(boxG(along ? l : t, top - lo, along ? t : l, mx, lo, mz), col, ink ? bk : { ...bk, edges: false });
    };
    const gaps = doors.map((f) => [f * len - 0.75, f * len + 0.75]);
    let s = 0;
    while (s < len - 0.05) {
      let e = Math.min(len, s + 2.5 + rnd() * 3.5);
      if (len - e < 1.2) e = len;
      const gap = gaps.find(([ga, gb]) => gb > s && ga < e);
      if (gap) {
        if (gap[0] > s + 0.3) piece(s, gap[0]);
        s = Math.max(s, gap[1]);
        continue;
      }
      piece(s, e);
      s = e;
    }
  };
  // A rectangle of ruined walls, corners closed by the walls along x.
  const ring = (cx, cz, hx, hz, h, doors = [[], [], [], []], opts = {}) => {
    ruin(cx - hx - 0.55, cz - hz, cx + hx + 0.55, cz - hz, h, { ...opts, doors: doors[0] });
    ruin(cx - hx - 0.55, cz + hz, cx + hx + 0.55, cz + hz, h, { ...opts, doors: doors[1] });
    ruin(cx - hx, cz - hz + 0.55, cx - hx, cz + hz - 0.55, h, { ...opts, doors: doors[2] });
    ruin(cx + hx, cz - hz + 0.55, cx + hx, cz + hz - 0.55, h, { ...opts, doors: doors[3] });
  };

  // ---- The stupa on the summit, ruined, and the cells of its monastery round it ----
  {
    const [sx, sz] = STUPA; const y0 = GROUND + floorOf(1.6);
    B.add(boxG(25, 4.2, 25, sx, y0 - 0.6, sz), BR2, bk);
    B.add(boxG(18.5, 3.2, 18.5, sx, y0 + 3.4, sz), BR, bk);
    for (let i = 0; i < 3; i += 1) B.add(boxG(5, 1.8 + i * 1.2, 1.1, sx, y0 - 0.6, sz + 12.5 + 1.1 * (2 - i) + 0.55), BR2, bk); // a stair up its south face
    const drum = new THREE.CylinderGeometry(7.2, 8.4, 6.2, 22, 2);
    const dp = drum.attributes.position;
    for (let i = 0; i < dp.count; i += 1) if (dp.getY(i) > 2) dp.setY(i, dp.getY(i) - hash2(dp.getX(i), dp.getZ(i)) * 1.5);
    drum.computeVertexNormals();
    B.add(drum.translate(sx, y0 + 6.4 + 3.1, sz), BR, { kind: 'brick', flatShading: true });
    const cap = new THREE.SphereGeometry(7.2, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2);
    const cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i += 1) {
      const f = 0.82 + hash2(cp.getX(i) * 1.3, cp.getZ(i) * 0.7) * 0.3;
      cp.setXYZ(i, cp.getX(i) * f, cp.getY(i) * 0.6 * f, cp.getZ(i) * f);
    }
    cap.computeVertexNormals();
    B.add(cap.translate(sx, y0 + 11.4, sz), BR2, { kind: 'brick', flatShading: true });
    // The monastery: a ring of cells round the court, each entered from it.
    const o = 22; const n = 16;
    const cellDoors = [-12, -6, 0, 6, 12].map((c) => (c + n) / (2 * n));
    ring(sx, sz, o, o, 2.6, [[], [0.5], [], []]);
    ring(sx, sz, n, n, 2.0, [cellDoors, cellDoors, cellDoors, cellDoors]);
    [-9, -3, 3, 9].forEach((c) => {
      ruin(sx + c, sz - o + 0.55, sx + c, sz - n - 0.55, 2.2, { rag: 0.6 });
      ruin(sx + c, sz + n + 0.55, sx + c, sz + o - 0.55, 2.2, { rag: 0.6 });
      ruin(sx - o + 0.55, sz + c, sx - n - 0.55, sz + c, 2.2, { rag: 0.6 });
      ruin(sx + n + 0.55, sz + c, sx + o - 0.55, sz + c, 2.2, { rag: 0.6 });
    });
  }

  // ---- The Great Bath: a dry tank 12 m by 7 m, 2.4 m deep, stairs down at each end ----
  {
    const [bx, bz] = BATH; const y0 = GROUND + floorOf(1.8);
    B.add(boxG(7.2, 0.3, 12.2, bx, y0 - 0.2, bz), BRD, bk);
    [[-6, 0, 5, 22], [6, 0, 5, 22], [0, -8.5, 7, 5], [0, 8.5, 7, 5]].forEach(([x, z, w, d]) => B.add(boxG(w, 3.1, d, bx + x, y0 - 0.7, bz + z), BR2, bk));
    [-1, 1].forEach((s) => { for (let i = 0; i < 4; i += 1) B.add(boxG(4.4, 0.6 * (i + 1) + 0.1, 0.62, bx, y0 - 0.1, bz + s * (6 - 0.31 - (3 - i) * 0.62)), BR, bk); });
    // A colonnade of brick piers round the tank, then the corridor wall and the rooms beyond it.
    for (let z = -9.5; z <= 9.6; z += 3.8) [-1, 1].forEach((s) => B.add(boxG(1.4, 2.9, 1.4, bx + s * 7.6, y0 + 2.2, bz + z), BR, bk));
    [-3.8, 0, 3.8].forEach((x) => [-1, 1].forEach((s) => B.add(boxG(1.4, 2.9, 1.4, bx + x, y0 + 2.2, bz + s * 10.4), BR, bk)));
    ring(bx, bz, 15, 27, 3.1, [[0.5], [0.3], [0.5], [0.2, 0.8]]);
    ruin(bx + 10, bz - 26.4, bx + 10, bz + 26.4, 2.4, { doors: [0.1, 0.3, 0.5, 0.7, 0.9] });
    for (let z = -20; z <= 20; z += 8) ruin(bx + 10.6, bz + z, bx + 14.4, bz + z, 2.2);
    ruin(bx - 14.4, bz - 14, bx - 9.8, bz - 14, 2.4); ruin(bx - 14.4, bz + 14, bx - 9.8, bz + 14, 2.4);
  }

  // ---- The Granary (the Great Hall): podium blocks of brick split by air channels, a loading platform ----
  {
    const [gx, gz] = GRAN; const y0 = GROUND + floorOf(1.4);
    for (let i = 0; i < 6; i += 1) for (let j = 0; j < 3; j += 1) {
      B.add(boxG(5.4, 2.6 + rnd() * 0.6, 4.2, gx + (i - 2.5) * 6.6, y0 - 0.6, gz + (j - 1) * 5.4 - 1.2), (i + j) % 3 === 1 ? BR2 : BR, bk);
    }
    B.add(boxG(40, 2.2, 2.6, gx, y0 - 0.6, gz + 8.6), BR2, bk);
  }

  // ---- The pillared hall: rows of brick pier bases inside a low wall ----
  {
    const [hx, hz] = HALL; const y0 = GROUND + floorOf(1.2);
    for (let i = 0; i < 4; i += 1) for (let j = 0; j < 3; j += 1) B.add(boxG(1.6, 2.2, 1.6, hx + (i - 1.5) * 7, y0 - 0.6, hz + (j - 1) * 7), BR2, bk);
    ring(hx, hz, 15, 13, 1.7, [[0.5], [0.25, 0.75], [], [0.5]]);
  }

  // ---- The lower town ----
  const yT = GROUND + 0.24;
  const streetsX = [[107.5, 116.5], [150, 155]]; // First Street and East Street (N-S)
  const streetsZ = [[5, 11], [55, 61]];          // the cross streets (E-W)
  const blocksX = [[LT.x0 + 2, 107.5], [116.5, 150], [155, LT.x1 - 2]];
  const blocksZ = [[LT.z0 + 2, 5], [11, 55], [61, LT.z1 - 2]];
  const houses = [];
  const split = (x0, z0, x1, z1, depth) => {
    const w = x1 - x0; const d = z1 - z0;
    if ((w < 18 && d < 18) || depth > 6) { houses.push([x0, z0, x1, z1]); return; }
    const lane = rnd() < 0.3 ? 2.6 : 0;
    if (w > d) { const c = x0 + w * (0.35 + rnd() * 0.3); split(x0, z0, c - lane / 2, z1, depth + 1); split(c + lane / 2, z0, x1, z1, depth + 1); }
    else { const c = z0 + d * (0.35 + rnd() * 0.3); split(x0, z0, x1, c - lane / 2, depth + 1); split(x0, c + lane / 2, x1, z1, depth + 1); }
  };
  blocksX.forEach(([x0, x1]) => blocksZ.forEach(([z0, z1]) => split(x0, z0, x1, z1, 0)));
  const wells = [];
  houses.forEach(([x0, z0, x1, z1]) => {
    const hx = (x1 - x0) / 2 - 0.85; const hz = (z1 - z0) / 2 - 0.85;
    if (hx < 1.5 || hz < 1.5) return;
    const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
    // So many walls would pile their ink lines into a dark mass: the houses go without.
    const hh = 1.3 + rnd() * 1.7; const col = rnd() < 0.35 ? BR2 : BR; const lt = { col, ink: false, lost: 0.14 };
    const doors = [[], [], [], []]; doors[Math.floor(rnd() * 4)] = [0.25 + rnd() * 0.5];
    ring(cx, cz, hx, hz, hh, doors, lt);
    if (rnd() < 0.2 && hx > 3.5 && hz > 3.5) { wells.push([cx - hx + 2.4, cz + hz - 2.4, 4.5 + rnd() * 2.6]); return; }
    // Rooms round a courtyard.
    if (hx > 4.5) { const px = cx - hx + 2 * hx * (0.3 + rnd() * 0.15); ruin(px, cz - hz + 0.55, px, cz + hz - 0.55, hh * 0.78, { ...lt, doors: [0.5] }); }
    if (hz > 4.5 && rnd() < 0.7) { const pz = cz - hz + 2 * hz * (0.3 + rnd() * 0.2); ruin(cx + hx * 0.1, pz, cx + hx - 0.55, pz, hh * 0.72, { ...lt, doors: [0.4] }); }
  });
  // Wells: their shafts stand as round brick towers where the town round them was dug away.
  wells.forEach(([x, z, h]) => {
    B.add(new THREE.CylinderGeometry(1.45, 1.6, h + 0.7, 16).translate(x, yT - 0.7 + (h + 0.7) / 2, z), BR2, bk);
    B.add(new THREE.CylinderGeometry(0.8, 0.8, 0.06, 12).translate(x, yT + h + 0.02, z), 0x2a1d16, { kind: 'none', edges: false });
  });
  // Covered drains along both sides of the streets, a dark slot down their middle.
  streetsX.forEach(([a, b]) => [a + 0.8, b - 0.8].forEach((x) => blocksZ.forEach(([z0, z1]) => {
    B.add(boxG(1, 0.75, z1 - z0, x, yT - 0.4, (z0 + z1) / 2), BRD, bk);
    B.add(boxG(0.34, 0.03, z1 - z0 - 0.4, x, yT + 0.35, (z0 + z1) / 2), 0x2f221b, { kind: 'none', edges: false });
  })));
  streetsZ.forEach(([a, b]) => [a + 0.8, b - 0.8].forEach((z) => blocksX.forEach(([x0, x1]) => {
    B.add(boxG(x1 - x0, 0.75, 1, (x0 + x1) / 2, yT - 0.4, z), BRD, bk);
  })));
  B.flush(g);

  // ---- On the ground: brick rubble everywhere, kikar and ak on the plain and the slopes, dry grass ----
  const d = new THREE.Object3D();
  const occupied = (x, z) => ltD(x, z) < 1 || digs.some(([cx, cz, hx, hz]) => boxD(x, z, cx, cz, hx, hz) < 2);
  const scatter = (geom, material, count, pick, size, tilt = 0.5) => {
    const inst = new THREE.InstancedMesh(k.geo(geom), material, count);
    let m = 0;
    for (let tries = 0; tries < count * 12 && m < count; tries += 1) {
      const p = pick();
      if (!p || edgeOf(p[0], p[1]) > 0.8) continue;
      const [sx, sy, sz, sink] = size();
      d.position.set(p[0], groundY(p[0], p[1]) - sink, p[1]);
      d.rotation.set((rnd() - 0.5) * tilt, rnd() * Math.PI * 2, (rnd() - 0.5) * tilt);
      d.scale.set(sx, sy, sz);
      d.updateMatrix(); inst.setMatrixAt(m, d.matrix); m += 1;
    }
    inst.count = m;
    inst.userData.noEdges = true;
    g.add(inst);
  };
  const anywhere = () => [GX + (rnd() - 0.5) * SA * 1.7, GZ + (rnd() - 0.5) * SB * 1.7];
  const nearRuins = () => (rnd() < 0.55
    ? [LT.x0 - 8 + rnd() * (LT.x1 - LT.x0 + 16), LT.z0 - 8 + rnd() * (LT.z1 - LT.z0 + 16)]
    : [CIT.x + (rnd() - 0.5) * CIT.a * 1.9, CIT.z + (rnd() - 0.5) * CIT.b * 1.9]);
  scatter(boxG(1, 0.5, 0.62, 0, -0.25, 0), k.mat(BR, bk), 900, nearRuins, () => { const sc = 0.35 + rnd() * 0.7; return [sc, sc, sc, 0.05]; }, 0.6);
  const kikar = mergeGeometries([
    tintGeo(new THREE.CylinderGeometry(0.09, 0.16, 1.8, 5).translate(0, 0.9, 0).rotateZ(0.12), 0x5a4632),
    tintGeo(new THREE.IcosahedronGeometry(1.25, 0).scale(1.3, 0.42, 1.15).translate(0.18, 1.95, 0), 0x6c7442),
    tintGeo(new THREE.IcosahedronGeometry(0.9, 0).scale(1.2, 0.45, 1.1).translate(-0.6, 1.7, 0.4), 0x7a7f4b),
  ]);
  const shrubMat = k.mat(0xffffff, { kind: 'none', vertexColors: true, flatShading: true, roughness: 0.95 });
  const open = () => { const p = anywhere(); return !occupied(p[0], p[1]) && pathDist(p[0], p[1]) > 3 ? p : null; };
  scatter(kikar, shrubMat, 70, () => { const p = open(); return p && vnoise(p[0] / 45, p[1] / 45) > 0.45 ? p : null; }, () => { const sc = 1.6 + rnd() * 1.4; return [sc, sc * (0.85 + rnd() * 0.3), sc, 0.05]; }, 0.08);
  scatter(tintGeo(new THREE.IcosahedronGeometry(0.6, 0).scale(1, 0.75, 1).translate(0, 0.35, 0), 0x8d9a78), shrubMat, 160, open, () => { const sc = 0.8 + rnd() * 1.2; return [sc, sc, sc, 0.05]; }, 0.1);
  scatter(tintGeo(new THREE.ConeGeometry(0.32, 0.55, 5).translate(0, 0.27, 0), 0xd9c582), shrubMat, 900, open, () => { const sc = 0.7 + rnd() * 1.0; return [sc, sc * (0.7 + rnd() * 0.6), sc, 0.04]; }, 0.25);
  return g;
}

// ---- Makli necropolis ----
// Carved stone tombs along the ridge: stepped plinths, square chambers whose faces are arched recesses
// cut back in steps, carved string courses, bracketed cornices with a parapet of little merlons, drums
// and domes, corner kiosks on the grandest; one in brick with a glazed blue dome; a roofless enclosure;
// and carved cenotaphs scattered over the ground between.
function makli(k) {
  const g = new THREE.Group();
  // The board stands beside the central group, not out past the last tomb.
  g.userData.footprint = [75, 45];
  g.userData.site = [-170, 170, -150, 150]; // the ridge's tombs and graves, without the ground's dissolving edge
  const B = k.batch();
  const tombs = [
    { x: 0, z: 0, s: 24, color: C.sandstone, dome: 'stone', kiosks: true },
    { x: -66, z: 30, s: 16, color: C.brick, dome: 'tile' },
    { x: 58, z: 38, s: 18, color: C.sandstone, dome: 'stone', kiosks: true },
    { x: -34, z: -58, s: 15, color: 0xb88d5c, dome: 'none' },
    { x: 80, z: -38, s: 13, color: C.sandstone, dome: 'stone' },
    { x: -108, z: -18, s: 12, color: 0xb88d5c, dome: 'stone' },
    { x: 118, z: 66, s: 13, color: C.sandstone, dome: 'stone' },
    { x: 30, z: -96, s: 11, color: 0xb88d5c, dome: 'pavilion' },
  ];
  const sk = { kind: 'sandstone' };

  // ---- The ground of the ridge: humps and hollows of the limestone, aprons of rubble where the tombs
  // have shed their facing, footpaths worn between them. Everything else stands on this. ----
  const paths = [
    [[-170, 40], [-90, 8], [-40, 12], [0, 26], [44, 14], [96, 4], [170, -20]],
    [[-20, 150], [-8, 70], [0, 26], [12, -30], [8, -80], [30, -150]],
    [[-66, 30], [-60, -20], [-34, -58]],
  ];
  const pathDist = (x, z) => {
    let best = Infinity;
    paths.forEach((pl) => { for (let i = 0; i < pl.length - 1; i += 1) {
      const [ax, az] = pl[i]; const [bx, bz] = pl[i + 1];
      const dx = bx - ax; const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    } });
    return best;
  };
  const SA = 165; const SB = 142; // the ground's half extents (it sinks under the terrain at its ragged edge)
  const edgeOf = (x, z) => Math.hypot(x / SA, z / SB) * (1 + (vnoise(x / 26 + 9.2, z / 26 + 1.7) - 0.5) * 0.3);
  const fallOf = (x, z) => 1 - smooth(0.86, 1, edgeOf(x, z));
  const apron = (x, z) => {
    let a = 0;
    tombs.forEach((t) => { const d = Math.hypot(x - t.x, z - t.z) / t.s; a = Math.max(a, Math.exp(-((d - 0.98) ** 2) / 0.12)); });
    return a;
  };
  const relief = (x, z) => {
    let h = 0.55 + (vnoise(x / 52 + 3.1, z / 52 + 7.3) - 0.5) * 2.6 + (vnoise(x / 15 + 1.1, z / 15) - 0.5) * 0.9 + (vnoise(x / 4.2, z / 4.2 + 5.5) - 0.5) * 0.28;
    h += apron(x, z) * 0.9;
    h -= 0.3 * (1 - smooth(0, 2.4, pathDist(x, z)));
    return Math.max(0.12, h);
  };
  // Towards its ragged edge the relief settles to a hair above the terrain and the ground dissolves into
  // it (see the alpha below); past the edge it dives under the terrain.
  const groundY = (x, z) => {
    const e = edgeOf(x, z); const f = fallOf(x, z);
    const h = 0.1 + (relief(x, z) - 0.1) * (1 - smooth(0.5, 0.8, e));
    return GROUND + h * f - (1 - f) * 6;
  };
  // A tomb stands on the highest ground under its plinth, so rubble heaps against it, never under it.
  const seat = (t) => Math.max(...[[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => groundY(t.x + a * t.s * 0.75, t.z + b * t.s * 0.75))) - GROUND - 0.35;
  {
    const geo = new THREE.PlaneGeometry(SA * 2.5, SB * 2.5, 190, 164).rotateX(-Math.PI / 2);
    const gp = geo.attributes.position;
    const cols = new Float32Array(gp.count * 4);
    // Matched to the lit terrain around it (whose own lighting runs brighter than a plain material's).
    const base = new THREE.Color(0xe4d9a2); const pale = new THREE.Color(0xf0e8c6); const olive = new THREE.Color(0xbdb57c); const c = new THREE.Color();
    for (let i = 0; i < gp.count; i += 1) {
      const x = gp.getX(i); const z = gp.getZ(i);
      gp.setY(i, groundY(x, z));
      const rel = relief(x, z);
      c.copy(base).lerp(pale, Math.min(1, apron(x, z) * 0.7 + (1 - smooth(0, 2.4, pathDist(x, z))) * 0.65));
      c.lerp(olive, smooth(0.5, -0.4, rel - 0.55) * 0.45 * (1 - apron(x, z)));
      c.multiplyScalar(0.94 + vnoise(x / 9 + 2.2, z / 9) * 0.12);
      cols[i * 4] = c.r; cols[i * 4 + 1] = c.g; cols[i * 4 + 2] = c.b;
      cols[i * 4 + 3] = 1 - smooth(0.6, 0.84, edgeOf(x, z)); // dissolves (hashed alpha) into the terrain
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 4));
    geo.computeVertexNormals();
    const ground = k.mesh(geo, 0xffffff, { kind: 'ground', vertexColors: true, alphaHash: true, roughness: 0.97 });
    ground.userData.noEdges = true;
    ground.userData.noCast = true;
    g.add(ground);
  }

  tombs.forEach((t, i) => {
    const T = B.at(k.M(t.x, seat(t), t.z, i * 0.3));
    const { s, color } = t;
    const brick = color === C.brick;
    const op = brick ? { kind: 'brick' } : sk;
    const trim = brick ? C.sandstone : color;
    // The plinth: two steps, sunk well into the ground so slopes never show under it.
    T.add(boxG(s * 1.5, 4 + s * 0.08, s * 1.5, 0, -4, 0), trim, sk);
    T.add(boxG(s * 1.3, s * 0.08, s * 1.3, 0, s * 0.08, 0), trim, sk);
    const y0 = s * 0.16;
    if (t.dome === 'pavilion') {
      // An open canopy: twelve pillars under a carved entablature and a dome.
      for (let p = 0; p < 12; p += 1) { const a = (p / 12) * Math.PI * 2; T.add(new THREE.CylinderGeometry(s * 0.05, s * 0.06, s * 0.6, 8).translate(Math.cos(a) * s * 0.48, y0 + s * 0.3, Math.sin(a) * s * 0.48), trim, sk); }
      T.add(new THREE.CylinderGeometry(s * 0.6, s * 0.55, s * 0.1, 12).translate(0, y0 + s * 0.65, 0), trim, sk);
      k.dome(T, { r: s * 0.46, h: s * 0.55, y: y0 + s * 0.72, color: trim, opts: sk, finial: trim, bulge: 0.08 });
      return;
    }
    // The chamber: a core, and each face an arched recess cut back twice to a dark doorway.
    const W = s; const H = s * 0.78; const d0 = s * 0.06; const D = s * 0.16;
    T.add(boxG(W - 2 * D, H, W - 2 * D, 0, y0, 0), color, op);
    const o = { x: 0, w: s * 0.2, s: H * 0.42, kp: 0.3 };
    for (let side = 0; side < 4; side += 1) {
      const Wf = side % 2 ? W - 2 * D : W;
      const F = T.at(k.M(0, y0, 0, side * Math.PI / 2).multiply(k.M(0, 0, W / 2)));
      k.arcade(F, { W: Wf, H, depth: D, face: d0, color, opts: op, openings: [o], steps: [[s * 0.035, s * 0.05, trim, sk], [s * 0.035, s * 0.05, trim, sk]], back: [0x2b2118, { kind: 'none' }] });
      // Carved string courses either side of the arch, and a band of small blind arches above it.
      [0.18, 0.62].forEach((f) => F.add(boxG(Wf + 0.2, s * 0.025, s * 0.03, 0, H * f, s * 0.012), trim, sk));
      const apex = archApex(o.w, o.s, o.kp);
      F.add(boxG(Wf * 0.6, s * 0.02, s * 0.02, 0, apex + s * 0.04, s * 0.01), trim, sk);
    }
    // The cornice on brackets, and a parapet of little merlons.
    T.add(boxG(W + s * 0.14, s * 0.05, W + s * 0.14, 0, y0 + H, 0), trim, sk);
    for (let b = -4; b <= 4; b += 1) for (let side = 0; side < 4; side += 1) {
      T.add(boxG(s * 0.035, s * 0.05, s * 0.07, b * W / 9, y0 + H - s * 0.05, W / 2 + s * 0.035).applyMatrix4(new THREE.Matrix4().makeRotationY(side * Math.PI / 2)), trim, sk);
    }
    for (let side = 0; side < 4; side += 1) k.merlons(T.at(k.M(0, 0, 0, side * Math.PI / 2)), { w: W, y: y0 + H + s * 0.05, d: s * 0.04, z: W / 2 - s * 0.02, color: trim, opts: sk, step: s * 0.09 });
    if (t.dome === 'none') return;
    // An octagonal transition, a drum with a carved band, and the dome.
    const dy = y0 + H + s * 0.05;
    T.add(new THREE.CylinderGeometry(s * 0.44, s * 0.5, s * 0.12, 8).rotateY(Math.PI / 8).translate(0, dy + s * 0.06, 0), trim, sk);
    T.add(new THREE.CylinderGeometry(s * 0.39, s * 0.41, s * 0.16, 40).translate(0, dy + s * 0.2, 0), t.dome === 'tile' ? C.tile : trim, t.dome === 'tile' ? { kind: 'tile', roughness: 0.3 } : sk);
    T.add(new THREE.CylinderGeometry(s * 0.42, s * 0.42, s * 0.03, 40).translate(0, dy + s * 0.29, 0), trim, sk);
    if (t.dome === 'tile') k.dome(T, { r: s * 0.38, h: s * 0.5, y: dy + s * 0.31, color: C.tile, opts: { kind: 'tile', roughness: 0.3 }, finial: C.gold, bulge: 0.12 });
    else k.dome(T, { r: s * 0.38, h: s * 0.46, y: dy + s * 0.31, color: trim, opts: sk, finial: trim, bulge: 0.1 });
    if (t.kiosks) [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => k.chhatri(T, { r: s * 0.09, h: s * 0.34, x: a * (W / 2 - s * 0.08), y: y0 + H + s * 0.05, z: b * (W / 2 - s * 0.08), color: trim, opts: sk, domeColor: trim, domeOpts: sk }));
  });
  B.flush(g);
  // Cenotaphs: stepped carved stones over graves, by the hundred, between the tombs.
  const cen = mergeGeometries([boxG(2.4, 0.4, 1.3), boxG(2.0, 0.35, 0.95, 0, 0.4), boxG(1.6, 0.5, 0.55, 0, 0.75)].map((x) => x.toNonIndexed()));
  const n = 340; const im = new THREE.InstancedMesh(k.geo(cen), k.mat(0xb99a70, { kind: 'sandstone' }), n);
  const d = new THREE.Object3D(); let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let placed = 0;
  for (let tries = 0; tries < n * 8 && placed < n; tries += 1) {
    const x = (rnd() - 0.5) * 290; const z = (rnd() - 0.5) * 250;
    if (edgeOf(x, z) > 0.8 || pathDist(x, z) < 2.5 || tombs.some((t) => Math.hypot(t.x - x, t.z - z) < t.s * 1.05)) continue;
    d.position.set(x, groundY(x, z) - 0.2, z); d.rotation.set((rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.3 + 0.1, (rnd() - 0.5) * 0.06);
    const sc = 0.9 + rnd() * 0.5; d.scale.set(sc, sc, sc);
    d.updateMatrix(); im.setMatrixAt(placed, d.matrix); placed += 1;
  }
  im.count = placed;
  im.userData.noEdges = true;
  g.add(im);

  // ---- What lies on the ground: limestone rubble (heaped round the tombs, strewn between), fallen carved
  // blocks, kikar and ak scrub, and tufts of dry grass. ----
  const scatter = (geom, material, count, pick, size, tilt = 0.5) => {
    const inst = new THREE.InstancedMesh(k.geo(geom), material, count);
    let m = 0;
    for (let tries = 0; tries < count * 12 && m < count; tries += 1) {
      const p = pick();
      if (!p) continue;
      const [x, z] = p;
      if (edgeOf(x, z) > 0.86 || tombs.some((t) => Math.hypot(t.x - x, t.z - z) < t.s * 0.8)) continue;
      const [sx, sy, sz, sink] = size();
      d.position.set(x, groundY(x, z) - sink, z);
      d.rotation.set((rnd() - 0.5) * tilt, rnd() * Math.PI * 2, (rnd() - 0.5) * tilt);
      d.scale.set(sx, sy, sz);
      d.updateMatrix(); inst.setMatrixAt(m, d.matrix); m += 1;
    }
    inst.count = m;
    inst.userData.noEdges = true;
    g.add(inst);
    return inst;
  };
  const nearTomb = (spread) => () => {
    const t = tombs[Math.floor(rnd() * tombs.length)];
    const a = rnd() * Math.PI * 2; const r = t.s * (0.8 + Math.pow(rnd(), 1.6) * spread);
    return [t.x + Math.cos(a) * r, t.z + Math.sin(a) * r];
  };
  const anywhere = () => [(rnd() - 0.5) * SA * 2, (rnd() - 0.5) * SB * 2];
  const rock = new THREE.IcosahedronGeometry(1, 0);
  {
    const rp = rock.attributes.position;
    for (let i = 0; i < rp.count; i += 1) { const f = 0.75 + hash2(rp.getX(i) * 3.1, rp.getZ(i) * 2.7 + rp.getY(i)) * 0.5; rp.setXYZ(i, rp.getX(i) * f, rp.getY(i) * f, rp.getZ(i) * f); }
    rock.computeVertexNormals();
  }
  const rockMat = k.mat(0xe6dcc4, { kind: 'rock', roughness: 0.95 }); // an icosahedron's faces are flat already
  scatter(rock, rockMat, 420, nearTomb(1.1), () => { const r = 0.25 + Math.pow(rnd(), 2) * 0.9; return [r * (0.8 + rnd() * 0.6), r * (0.45 + rnd() * 0.35), r * (0.8 + rnd() * 0.6), r * 0.2]; });
  scatter(rock, rockMat, 420, anywhere, () => { const r = 0.15 + Math.pow(rnd(), 3) * 0.7; return [r, r * (0.5 + rnd() * 0.3), r * (0.8 + rnd() * 0.5), r * 0.25]; });
  scatter(boxG(1, 0.55, 0.6, 0, -0.27, 0), k.mat(0xd8c29a, { kind: 'sandstone' }), 60, nearTomb(0.7), () => { const sc = 0.6 + rnd() * 0.9; return [sc, sc, sc, 0.05]; });
  // Kikar: a crooked trunk under a flat, wind-thinned crown; ak: low grey-green clumps.
  const kikar = mergeGeometries([
    tintGeo(new THREE.CylinderGeometry(0.09, 0.16, 1.8, 5).translate(0, 0.9, 0).rotateZ(0.12), 0x5a4632),
    tintGeo(new THREE.IcosahedronGeometry(1.25, 0).scale(1.3, 0.42, 1.15).translate(0.18, 1.95, 0), 0x6c7442),
    tintGeo(new THREE.IcosahedronGeometry(0.9, 0).scale(1.2, 0.45, 1.1).translate(-0.6, 1.7, 0.4), 0x7a7f4b),
  ]);
  const shrubMat = k.mat(0xffffff, { kind: 'none', vertexColors: true, flatShading: true, roughness: 0.95 });
  const sparse = () => { const p = anywhere(); return pathDist(p[0], p[1]) > 3 && vnoise(p[0] / 40, p[1] / 40) > 0.42 ? p : null; };
  scatter(kikar, shrubMat, 46, sparse, () => { const sc = 0.8 + rnd() * 0.8; return [sc, sc * (0.85 + rnd() * 0.3), sc, 0.05]; }, 0.08);
  const ak = tintGeo(new THREE.IcosahedronGeometry(0.6, 0).scale(1, 0.75, 1).translate(0, 0.35, 0), 0x8d9a78);
  scatter(ak, shrubMat, 120, sparse, () => { const sc = 0.6 + rnd() * 0.9; return [sc, sc, sc, 0.05]; }, 0.1);
  const tuft = tintGeo(new THREE.ConeGeometry(0.32, 0.55, 5).translate(0, 0.27, 0), 0xd9c582);
  scatter(tuft, shrubMat, 900, () => { const p = anywhere(); return pathDist(p[0], p[1]) > 1.5 ? p : null; }, () => { const sc = 0.6 + rnd() * 0.9; return [sc, sc * (0.7 + rnd() * 0.6), sc, 0.04]; }, 0.25);
  return g;
}

// ---- Fairy Meadows: log cabins in a pine meadow below Nanga Parbat ----
function fairyMeadows(k) {
  const g = new THREE.Group();
  const B = k.batch();
  const spots = [[0, 0], [24, 10], [-22, 16], [10, 34], [-30, -14], [34, -18], [-6, -30], [46, 22]];
  spots.forEach(([x, z], i) => {
    const T = B.at(k.M(x, 0, z, i * 0.7));
    T.add(boxG(13, 2, 10, 0, -1, 0), C.stone);
    T.add(boxG(12, 6, 9, 0, 1, 0), C.timber);
    T.add(boxG(2.2, 3.6, 0.3, -2, 1, 4.6), 0x3b2a1c, { kind: 'timber' });
    [-4, 3].forEach((wx) => T.add(boxG(1.6, 1.4, 0.3, wx, 3.4, 4.6), C.dark, { kind: 'none', roughness: 0.3 }));
    // A pitched roof with deep eaves, a stone chimney, a little porch on posts.
    const roof = new THREE.Shape();
    roof.moveTo(-7.4, 0); roof.lineTo(7.4, 0); roof.lineTo(0, 4.6); roof.lineTo(-7.4, 0);
    T.add(extrude(roof, 11.2, -5.6).translate(0, 7, 0), C.roof);
    T.add(boxG(1.4, 7, 1.4, 4.2, 6, -2.4), C.stone);
    T.add(boxG(12.4, 0.4, 3, 0, 1, 6), C.timber);
    [-5.6, 5.6].forEach((px) => T.add(boxG(0.4, 5.8, 0.4, px, 1.2, 7.2), C.timber));
  });
  return B.flush(g);
}

// ---- Baltit Fort, Karimabad ----
// Whitewashed storeys stepped up a rock spur, dark timber balconies and window frames, a wooden lookout.
function baltit(k) {
  const g = new THREE.Group();
  // The spur: a crag of jointed rock, broken into ledges.
  const rock = new THREE.IcosahedronGeometry(44, 4);
  const rp = rock.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < rp.count; i += 1) {
    v.fromBufferAttribute(rp, i);
    const n = 1 + Math.sin(v.x * 0.21) * 0.07 + Math.cos(v.z * 0.17) * 0.07 + Math.sin(v.x * 0.6 + v.y * 0.4) * 0.03 + Math.sin(v.z * 0.9 - v.y * 0.7) * 0.02;
    const ledge = Math.round(v.y / 5) * 5 * 0.25 + v.y * 0.75; // terraced into ledges
    rp.setXYZ(i, v.x * 1.25 * n, Math.min(ledge, 6) * 0.55 * n, v.z * 0.95 * n);
  }
  rock.computeVertexNormals();
  const spur = k.mesh(rock, 0x8b7f72, { roughness: 1, kind: 'rock' }); // faceted by its own normals (above)
  spur.position.y = -6;
  spur.userData.noEdges = true;
  g.add(spur);
  const B = k.batch();
  const block = (w, h, d, x, y, z) => {
    B.add(boxG(w, h, d, x, y, z), C.whitewash);
    B.add(boxG(w + 1.2, 1.1, d + 1.2, x, y + h - 1.1, z), C.timber); // projecting roof beams
    B.add(boxG(w + 0.2, 0.5, d + 0.2, x, y + h, z), 0xb9ad98, { kind: 'plaster' }); // mud roof
  };
  block(58, 14, 40, 0, 0, 0);
  block(44, 12, 32, -4, 14, -2);
  block(30, 10, 24, -8, 26, -4);
  block(16, 9, 14, 12, 26, 6);
  const balcony = (w, x, y, z) => {
    B.add(boxG(w, 5, 0.6, x, y, z - 0.2), C.dark, { kind: 'none' });
    B.add(boxG(w + 1, 0.8, 3, x, y, z + 1.2), C.timber);
    B.add(boxG(w + 1, 0.8, 3, x, y + 5, z + 1.2), C.timber);
    B.add(boxG(w + 1, 1.2, 0.3, x, y + 0.8, z + 2.6), C.timber);
    for (let i = 0; i <= 4; i += 1) B.add(boxG(0.7, 5, 0.7, x - w / 2 + (i * w) / 4, y, z + 2.4), C.timber);
  };
  balcony(16, -6, 18, 14.2);
  balcony(10, 10, 6, 20.2);
  balcony(9, 12, 28, 13.2);
  [[-20, 6], [-12, 6], [20, 9], [-18, 18], [8, 18], [-14, 29], [-2, 29]].forEach(([x, y]) => {
    const z = y > 25 ? 8.3 : y > 14 ? 14.3 : 20.3;
    B.add(boxG(2.8, 3.2, 0.8, x, y, z), C.timber);
    B.add(boxG(1.6, 2, 0.9, x, y + 0.6, z + 0.1), C.dark, { kind: 'none' });
  });
  const lx = -8; const ly = 36; const lz = -4;
  for (const [a, b] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) B.add(boxG(0.9, 6, 0.9, lx + a, ly, lz + b), C.timber);
  B.add(boxG(9.6, 0.8, 9.6, lx, ly + 2, lz), C.timber);
  B.add(boxG(11, 1.2, 11, lx, ly + 6, lz), C.roof);
  return B.flush(g); // the village around it comes from the scene's instanced houses, settled on the real slope
}

// The national flag, drawn to the Pakistan Standard construction (PS 1700): 2:3; a white band at the hoist
// a quarter of the length; on the dark green, on the diagonal of the green from its lower hoist corner to
// its upper fly corner, the crescent (outer circle 3/10 of the hoist about the green's centre, inner circle
// 11/40 about a point 1/10 of the hoist further along) and the star, in a circle 1/10 of the hoist that
// touches the crescent's outer circle, with one point along the diagonal.
const FLAG_GREEN = '#01411c';
function pakistanFlagTexture() {
  const H = 1024; const L = 1536; const u = H / 20;
  const c = document.createElement('canvas'); c.width = L; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, L, H);
  g.fillStyle = FLAG_GREEN; g.fillRect(7.5 * u, 0, 22.5 * u, H);
  const dl = Math.hypot(22.5, 20); const ux = 22.5 / dl; const uy = -20 / dl; // up the diagonal (canvas y runs down)
  const ax = 18.75 * u; const ay = 10 * u;
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(ax, ay, 6 * u, 0, Math.PI * 2); g.fill();
  g.fillStyle = FLAG_GREEN;
  g.beginPath(); g.arc(ax + 2 * u * ux, ay + 2 * u * uy, 5.5 * u, 0, Math.PI * 2); g.fill();
  const sx = ax + 4 * u * ux; const sy = ay + 4 * u * uy; const R = 2 * u; const r = R * 0.381966;
  const a0 = Math.atan2(uy, ux);
  g.fillStyle = '#ffffff';
  g.beginPath();
  for (let i = 0; i < 10; i += 1) { const a = a0 + (i * Math.PI) / 5; const rr = i % 2 ? r : R; g.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); }
  g.closePath(); g.fill();
  // The canvas sleeve the pole runs through, and a faint weave so the cloth catches the light like cloth.
  g.fillStyle = 'rgba(0, 0, 0, 0.07)'; g.fillRect(0, 0, 0.45 * u, H);
  g.fillStyle = 'rgba(0, 0, 0, 0.035)';
  for (let y = 0; y < H; y += 6) g.fillRect(0, y, L, 2);
  for (let x = 0; x < L; x += 6) g.fillRect(x, 0, 2, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Cloth in the wind: travelling waves that grow from the hoist to the fly, with a slower gust swell and a
// little droop as it slackens. Lighting follows the folds (normals from the same wave), and the shadow
// moves with it.
const FLAG_WAVE = /* glsl */`
  uniform float uTime;
  uniform float uFlagL;
  vec3 flagWave( vec3 p, out vec3 n ) {
    float fx = clamp( p.x / uFlagL, 0.0, 1.0 );
    float gust = 0.75 + 0.25 * sin( uTime * 0.53 ) + 0.1 * sin( uTime * 1.37 );
    float amp = uFlagL * 0.075 * pow( fx, 1.15 ) * gust;
    float damp = uFlagL * 0.075 * 1.15 * pow( max( fx, 1e-3 ), 0.15 ) * gust / uFlagL;
    float k1 = 6.2831 / ( uFlagL * 0.55 ); float k2 = k1 * 2.3;
    float p1 = p.x * k1 - uTime * 4.6 + p.y * 0.22 * k1;
    float p2 = p.x * k2 - uTime * 7.9 - p.y * 0.4 * k1;
    float w = sin( p1 ) + 0.32 * sin( p2 );
    float dwdx = cos( p1 ) * k1 + 0.32 * cos( p2 ) * k2;
    float dwdy = cos( p1 ) * 0.22 * k1 - 0.32 * cos( p2 ) * 0.4 * k1;
    vec3 q = p;
    q.z += amp * w;
    q.x -= amp * 0.18 * abs( w ); // the cloth bunches as it folds
    q.y -= uFlagL * 0.035 * fx * fx * ( 1.1 - gust );
    n = normalize( vec3( -( damp * w + amp * dwdx ), -amp * dwdy, 1.0 ) );
    return q;
  }
`;
function flagMaterial(material, time, length) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uFlagL = { value: length };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${FLAG_WAVE}`);
    if (material.isMeshDepthMaterial) {
      // The shadow pass has no lighting normal (its normal chunk is compiled out): only the shape moves.
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'vec3 flagN; vec3 transformed = flagWave( position, flagN );');
    } else {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', `vec3 flagN; vec3 flagP = flagWave( position, flagN );\nvec3 objectNormal = flagN;\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif`)
        .replace('#include <begin_vertex>', 'vec3 transformed = flagP;');
    }
  };
  material.customProgramCacheKey = () => `pk-flag-${material.type}`;
  return material;
}

function pakistanFlag(k, time) {
  const g = new THREE.Group();
  const L = 13.5; const H = L / 1.5; const poleH = 30;
  // A tapered steel pole with a gilded finial.
  const pole = k.mesh(new THREE.CylinderGeometry(0.2, 0.34, poleH, 14), 0xd9dcdf, { metalness: 0.75, roughness: 0.32 });
  pole.position.y = poleH / 2;
  const cap = k.mesh(new THREE.SphereGeometry(0.62, 16, 12), C.gold, METAL);
  cap.position.y = poleH + 0.5;
  const tex = pakistanFlagTexture();
  const cloth = new THREE.PlaneGeometry(L, H, 36, 24);
  cloth.translate(L / 2, 0, 0);
  const mat = flagMaterial(new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.88, metalness: 0 }), time, L);
  const flag = new THREE.Mesh(k.geo(cloth), k.keepMat(mat));
  flag.customDepthMaterial = k.keepMat(flagMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), time, L));
  k.keepMat(tex);
  flag.position.set(0.3, poleH - 0.6 - H / 2, 0);
  flag.frustumCulled = false;
  flag.userData.noEdges = true;
  pole.userData.noEdges = true;
  g.add(pole, cap, flag);
  return g;
}

// Khunjerab Pass: the stone border gate on the highway, at 4,693 m.
function khunjerab(k, ctx) {
  const g = new THREE.Group();
  const B = k.batch();
  const st = 0xb9b2a4; const cap = 0x9a978e; const sk = { kind: 'sandstone' };
  B.add(boxG(90, 1.2, 26, 0, -0.5, 0), 0x3d3d3d, { kind: 'concrete' });
  [-30, 30].forEach((x) => {
    B.add(boxG(18, 36, 22, x, 0), st, sk);
    B.add(boxG(20, 4, 24, x, 36), cap, sk);
    B.add(boxG(18.8, 1.2, 22.8, x, 0), cap, sk);
    // Tall slit windows up each tower.
    [-4, 4].forEach((wx) => B.add(boxG(1.4, 14, 0.4, x + wx, 14, 11.1), C.dark, { kind: 'none' }));
  });
  B.add(boxG(78, 10, 22, 0, 26), st, sk);
  B.add(boxG(40, 5, 0.8, 0, 28.5, 11.3), 0x01411c, { kind: 'none', roughness: 0.5 }); // the green name panel over the road
  B.add(boxG(80, 2, 24, 0, 36), cap, sk);
  B.flush(g);
  const flag = pakistanFlag(k, ctx.time);
  flag.position.set(-30, 40, 0); // on the hoist-side tower
  g.add(flag);
  g.scale.setScalar(1.6); // the gate is a big structure; shown a little larger still
  const outer = new THREE.Group();
  outer.add(g);
  return outer;
}

// ---- Minar-e-Pakistan (Iqbal Park, Lahore; 1960-68) ----
// A tapering tower 62 m tall on a base 8 m high, rising out of the unfolding petals of a flower 9 m
// high, with a gallery, a lantern of arched openings and a small dome at its head (about 70 m in all).
// The base is four platforms, each smaller than the one below, of uncut stone, hammered stone,
// chiselled stone and polished white marble, laid out as five-pointed stars.
function minarPakistan(k) {
  const g = new THREE.Group();
  const B = k.batch();
  const white = 0xebe6da; const mk = { kind: 'marble' };
  const star = (R, r) => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2; const rr = i % 2 ? r : R;
      if (i) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    return s;
  };
  [[33, 0x9a8f7f, 'rock'], [28, 0xb3a891, 'sandstone'], [23, 0xcbc2ae, 'sandstone'], [18, white, 'marble']].forEach(([R, col, kind], i) => {
    const y0 = i ? GROUND + i * 2 : GROUND - 1.5; const h = i ? 2 : 3.5;
    B.add(new THREE.ExtrudeGeometry(star(R, R * 0.66), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0), col, { kind });
  });
  // Flights of steps up the front, from the lawn to the marble.
  for (let i = 0; i < 8; i += 1) B.add(boxG(9, 1 * (i + 1) + 1.5, 1.2, 0, GROUND - 1.5, 30.6 - i * 1.2), 0xb3a891, { kind: 'sandstone' });
  const yb = GROUND + 8;
  // The petals: eight curved marble leaves opening outwards, each rising to a point.
  const N = 8; const span = (Math.PI * 2 / N) * 0.84;
  for (let i = 0; i < N; i += 1) {
    const leaf = new THREE.LatheGeometry([[5.0, 0], [5.25, 2.4], [5.9, 4.8], [7.0, 7.0], [8.5, 9.0]].map(([r, y]) => new THREE.Vector2(r, y)), 12, 0, span);
    const p = leaf.attributes.position;
    for (let v = 0; v < p.count; v += 1) {
      const t = Math.min(1, Math.abs(Math.atan2(p.getX(v), p.getZ(v)) - span / 2) / (span / 2)); // 0 mid-leaf, 1 at its edge
      p.setY(v, p.getY(v) * (1 - 0.45 * Math.pow(t, 1.6)));
    }
    leaf.computeVertexNormals();
    B.add(leaf.rotateY((i / N) * Math.PI * 2).translate(0, yb, 0), white, { kind: 'marble', side: THREE.DoubleSide });
  }
  // The tower, tapering, ringed by bands; the gallery and its parapet; the lantern; the dome and finial.
  B.add(new THREE.CylinderGeometry(3.3, 4.88, 46, 36).translate(0, yb + 23, 0), white, mk);
  [12, 24, 36].forEach((h) => { const r = 4.88 - (4.88 - 3.3) * (h / 46) + 0.18; B.add(new THREE.CylinderGeometry(r, r, 0.5, 36).translate(0, yb + h, 0), 0xd9d3c6, mk); });
  B.add(new THREE.CylinderGeometry(4.6, 3.4, 1.2, 36).translate(0, yb + 46.4, 0), white, mk);
  B.add(new THREE.CylinderGeometry(4.6, 4.6, 1.1, 36, 1, true).translate(0, yb + 47.55, 0), white, { kind: 'marble', side: THREE.DoubleSide });
  B.add(new THREE.CylinderGeometry(2.9, 2.9, 5.6, 32).translate(0, yb + 49.8, 0), white, mk);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    B.add(new THREE.ExtrudeGeometry(new THREE.Shape(archOutline(0.45, 2.2, 0.35, 0, 6)), { depth: 0.12, bevelEnabled: false }).translate(0, 0, 2.86).rotateY(a).translate(0, yb + 47.6, 0), 0x2a2a2c, { kind: 'none', roughness: 0.4 });
  }
  B.add(new THREE.CylinderGeometry(3.3, 3.0, 0.6, 32).translate(0, yb + 52.9, 0), white, mk);
  B.add(new THREE.SphereGeometry(3.0, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.3, 1).translate(0, yb + 53.2, 0), white, mk);
  B.add(new THREE.CylinderGeometry(0.1, 0.36, 5.4, 12).translate(0, yb + 59.4, 0), 0xcfd3d6, METAL);
  B.add(new THREE.SphereGeometry(0.5, 14, 10).translate(0, yb + 58.0, 0), 0xcfd3d6, METAL);
  return B.flush(g);
}

const BUILDERS = {
  karachi: mazar, 'makli-thatta': makli, 'mohenjo-daro': mohenjo, lahore: badshahi,
  islamabad: faisal, 'fairy-meadows': fairyMeadows, hunza: baltit, khunjerab,
  'minar-e-pakistan': minarPakistan,
};

// Other monuments standing at a station, each at its own place (its real position, not the main
// landmark's frame); `turn` in degrees.
const EXTRAS = {
  lahore: [{ id: 'minar-e-pakistan', lat: 31.5925, lng: 74.3092, turn: 0 }],
};
export const landmarkExtras = (id) => EXTRAS[id] || [];

/**
 * `ctx.time` is the scene clock ({ value } in seconds) for anything that moves, such as the flag.
 * Once the landmark is placed, copy its inverse world matrix into `group.userData.archFrame.value`:
 * its materials lay their courses and joints out in its own metres through it.
 */
export function buildLandmark(id, keep, ctx = {}) {
  const build = BUILDERS[id];
  if (!build) return null;
  const k = kit(keep);
  const group = build(k, { time: ctx.time || { value: 0 } });
  addEdges(group, keep, { threshold: 28 });
  group.scale.setScalar(SCALE);
  group.userData.archFrame = k.frame;
  return group;
}
