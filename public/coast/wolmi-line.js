// Wolmi Sea Train, static guideway and elevated station shells. No vehicles or interactions.
// Alignment and pier provenance in wolmi-way.js. Heights are estimates above the local game terrain.
// Visual references: Incheon Transit Corporation /main/wst/facility.jsp, Incheon report 10773493,
// iTour 160_spot_82_01.jpg and OhmyNews IE002555861. No imagery, logos or text are embedded.
import { way, piers } from './wolmi-way.js';

const ranges = [[[0, 42], [226, 281]], [[42, 109]], [[109, 162]], [[162, 226]]];
// The out-and-back section ends at Wolmi Park. Node 226 is the return face of 42.
// [stop, lateral positions of the columns, limits of the platform, track elevation above grade]
const stations = [
  [1, -13.4, 4.3, -21.7, 17.8, 13.5], [42, 0, 0, -23, 12.8, 10.5],
  [87, -13.8, 6.4, -19.6, 21, 7.8], [145, -17.3, 2.4, -19.4, 20.2, 8.4]
];
const lerp = (a, b, t) => a + (b - a) * t;
function frame(x, z, u, v) {
  const d = Math.hypot(u, v);
  return { x, z, u: u / d, v: v / d };
}
const at = ({ x, z, u, v }, s, w) => [x + s * u - w * v, z + s * v + w * u];
function layout(section, xz) {
  const nodes = way.map(([a, b]) => xz((a + 374700000) / 1e7, (b + 1266000000) / 1e7));
  const parts = ranges[section].map(([a, b]) => {
    const path = [];
    let s = 0;
    for (let i = a; i <= b; i++) {
      const [x, z] = nodes[i], [ax, az] = nodes[i - 1] || nodes[i], [bx, bz] = nodes[i + 1] || nodes[i];
      const pre = frame(x, z, i ? x - ax : bx - x, i ? z - az : bz - z);
      const next = frame(x, z, nodes[i + 1] ? bx - x : x - ax, nodes[i + 1] ? bz - z : z - az);
      // Same miter at a boundary even if the next section is still asleep.
      const d = 1 + pre.u * next.u + pre.v * next.v;
      const ux = (pre.u + next.u) / d, uz = (pre.v + next.v) / d;
      const length = Math.hypot(bx - x, bz - z), n = i < b ? Math.ceil(length / 38) : 1;
      for (let j = 0; j < n; j++) {
        const t = j / n;
        path.push({ i, node: j === 0, x: lerp(x, bx, t), z: lerp(z, bz, t), s: s + length * t,
          u: j ? next.u : ux, v: j ? next.v : uz });
      }
      s += length;
    }
    const knots = path.filter(p => p === path[0] || p === path.at(-1) ||
      p.node && stations.some(([i]) => i === p.i));
    const controls = [knots[0]];
    for (let k = 1; k < knots.length; k++) {
      for (const p of path) if (p.s - controls.at(-1).s > 40 && knots[k].s - p.s > 22) controls.push(p);
      controls.push(knots[k]);
    }
    return { path, controls };
  });
  const [a, b] = ranges[section][0];
  const feet = piers.filter(([i]) => i >= a && i < b).map(([i, t, w, other = 0]) => {
    const [x, z] = nodes[i], [u, v] = nodes[i + 1];
    const base = frame(lerp(x, u, t), lerp(z, v, t), u - x, v - z);
    const origin = parts[0].path.find(p => p.i === i);
    return { base, pos: at(base, 0, w), w, other, s: origin.s + t * Math.hypot(u - x, v - z) };
  });
  const stops = stations.filter(([i]) => i >= a && i <= b && (i !== 42 || !section)).map(([i, left, right, start, end]) => {
    const [x, z] = nodes[i], [u, v] = nodes[i - 1], [w, h] = nodes[i + 1];
    const base = frame(x, z, w - u, h - v), legs = [];
    // Wolmi Park has an existing above-ground building. Keep its footprint clear.
    if (i !== 42) for (const s of [-17, -1, 16]) for (const n of [left, right]) legs.push({ s, n, pos: at(base, s, n) });
    return { i, base, left, right, start, end, legs };
  });
  const controls = parts[0].controls;
  for (const c of controls) c.pos = c.i === 226 ? nodes[42] : [c.x, c.z];
  return { parts, feet, stops, controls };
}

// Enumerates every call to height(), in order. Both tracks share the Wolmi Park elevation.
export function samples({ section, xz }) {
  const { controls, feet, stops } = layout(section, xz);
  return [...controls, ...feet, ...stops.flatMap(p => p.legs)].map(p => p.pos);
}

function grade(plan, height) {
  const { controls, parts } = plan;
  for (const p of controls) p.ground = height(...p.pos);
  for (let j = 0; j < controls.length; ++j) {
    const p = controls[j], i = p.i === 226 ? 42 : p.i;
    const station = stations.find(([id]) => id === i && p.node);
    let lift = 10.5;
    for (const [id, , , , , h] of stations) {
      const stop = controls.find(q => q.i === id && q.node);
      if (stop && Math.abs(p.s - stop.s) < 150) lift = lerp(h, lift, Math.max(0, Math.abs(p.s - stop.s) - 22) / 128);
    }
    const ground = !j || !controls[j + 1] || station ? p.ground :
      (controls[j - 1].ground + p.ground * 2 + controls[j + 1].ground) / 4;
    p.platform = !!station;
    p.y = ground + (station ? station[5] : lift);
  }
  const end = controls.at(-1).s;
  function level(s) {
    const j = controls.findIndex(p => p.s > s);
    if (j < 0) return controls.at(-1).y;
    if (!j) return controls[0].y;
    const a = controls[j - 1], b = controls[j];
    // Hold the approach level through each platform, including the terminal buffer stops.
    const from = a.s + (a.platform ? 22 : 0), to = b.s - (b.platform ? 22 : 0);
    if (s <= from) return a.y;
    if (s >= to) return b.y;
    return lerp(a.y, b.y, (s - from) / (to - from));
  }
  for (const [k, { path }] of parts.entries())
    for (const p of path) p.y = level(k ? end * (1 - p.s / path.at(-1).s) : p.s);
  // A bearing must touch the straight girder between vertices, including at a grade transition.
  const axis = parts[0].path;
  return s => {
    const i = axis.findIndex(p => p.s >= s);
    if (i < 0) return axis.at(-1).y;
    if (!i) return axis[0].y;
    const a = axis[i - 1], b = axis[i];
    return lerp(a.y, b.y, (s - a.s) / (b.s - a.s));
  };
}

// Build one indexed mesh per section with flat face normals, linear vertex colours and no atlas.
const steel = 0x468dc4, shadow = 0x25537d, zinc = 0xd9e1e3, rail = 0xa3b2bd;
const concrete = 0xe1d4ac, sand = 0xc3ae86, glass = 0x416279, trim = 0xe4e5df;
function model(THREE, x, z) {
  const positions = [], normals = [], colors = [], indices = [], solids = [];
  const palette = new Map();
  function face(a, b, c, d, color) {
    const i = positions.length / 3;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const r = 127 / Math.hypot(nx, ny, nz);
    let rgb = palette.get(color);
    if (!rgb) {
      const tint = new THREE.Color(color);
      palette.set(color, rgb = [tint.r, tint.g, tint.b].map(v => Math.round(v * 255)));
    }
    for (const p of [a, b, c, d]) {
      positions.push(p[0] - x, p[1], p[2] - z);
      normals.push(Math.round(nx * r), Math.round(ny * r), Math.round(nz * r));
      colors.push(...rgb);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(normals), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(colors), 3, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(indices), 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: .76, side: THREE.DoubleSide
    }));
    mesh.position.set(x, 0, z);
    return { mesh, solids };
  }
  function solid(pts, bottom, top) {
    const X = pts.map(p => p[0]), Z = pts.map(p => p[1]);
    solids.push({ x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z), bottom, top, pts });
  }
  // Two lateral intervals allow both straight piers and their flaring branches.
  function block(f, s, t, l, r, low, high, color, collide = false, L = l, R = r, open = false) {
    const p = (a, b, y) => [f.x + a * f.u - b * f.v, y, f.z + a * f.v + b * f.u];
    const a = p(s, l, low), b = p(t, l, low), c = p(t, r, low), d = p(s, r, low);
    const A = p(s, L, high), B = p(t, L, high), C = p(t, R, high), D = p(s, R, high);
    face(a, A, B, b, color); face(d, c, C, D, color);
    face(a, d, D, A, color); face(b, B, C, c, color);
    if (!open) { face(a, b, c, d, color); face(A, D, C, B, color); }
    if (collide) solid([at(f, s, l), at(f, t, l), at(f, t, r), at(f, s, r)], low, high);
  }
  return { face, block, solid, finish };
}

function span({ face, solid }, a, b) {
  const end = (p, w, h) => [p.x - w * p.v, p.y + h, p.z + w * p.u];
  const strip = (l, low, r, high, color) =>
    face(end(a, l, low), end(b, l, low), end(b, r, high), end(a, r, high), color);
  // Box girder, bottom flange, two running strips and a single service walkway.
  strip(-.58, -1.35, .58, -1.35, shadow);
  strip(-.58, -.16, -.58, -1.35, steel);
  strip(.58, -1.35, .58, -.16, steel);
  strip(.68, -.16, -.68, -.16, shadow);
  for (const n of [-.46, .46]) {
    strip(n + .1, -.16, n + .1, 0, rail);
    strip(n + .1, 0, n - .1, 0, zinc);
  }
  strip(1.21, -.31, .6, -.31, rail);
  strip(1.21, -.43, 1.21, -.31, zinc);
  strip(1.2, .56, 1.2, .63, rail);
  const n = Math.ceil((b.s - a.s) / 6);
  const p = end(a, 1.2, -.31), q = end(b, 1.2, -.31);
  for (let j = 0; j < n; j++) {
    const x = lerp(p[0], q[0], j / n), y = lerp(p[1], q[1], j / n), z = lerp(p[2], q[2], j / n);
    const u = .07 * a.u, v = .07 * a.v;
    face([x, y, z], [x + u, y, z + v], [x + u, y + .93, z + v], [x, y + .93, z], rail);
  }
  solid([at(a, 0, -.68), at(b, 0, -.68), at(b, 0, 1.21), at(a, 0, 1.21)],
    Math.min(a.y, b.y) - 1.35, Math.max(a.y, b.y));
}

function pier({ block }, { base, w, other }, ground, y) {
  const top = y - 1.33, h = top - .44, neck = h - 1.85;
  const left = Math.min(w - 1.08, other - .61), right = Math.max(w + 1.08, .61);
  block(base, -.46, .46, w - .42, w + .42, Math.min(neck - .4, ground - 1.2), neck, concrete, true, w - .42, w + .42, true);
  for (const side of [left + .36, right - .36])
    block(base, -.4, .4, w - .35, w + .35, neck - .05, h, concrete, false, side - .26, side + .26, true);
  block(base, -.59, .59, left, right, h, top, sand, true);
}

function station({ face, block }, stop, height, y) {
  const { i, base: f, start: a, end: b, legs } = stop;
  const box = (...args) => block(f, ...args);
  const end = (s, w, h) => [f.x + s * f.u - w * f.v, y + h, f.z + s * f.v + w * f.u];
  if (i === 42) {
    // Existing Wolmi Park station. Frame its four portals without a second building or any street-level prop.
    for (const u of [a - .46, b + .32]) {
      box(u - .27, u + .27, -13, 2.16, y + 3.44, y + 4.36, 0x926656);
      box(u - .25, u + .25, -8.9, -2, y + .14, y + 3.5, glass);
      for (let w = -8.4; w < -2; w += 1.5) box(u - .28, u + .28, w, w + .1, y + .1, y + 3.51, rail);
      for (const w of [-10.88, 0]) {
        box(u - .19, u + .19, w - 1.8, w + 1.8, y - .8, y + 3.6, 0x1a2830);
        for (const side of [-1.96, 1.96]) box(u - .36, u + .36, w + side - .17, w + side + .17, y - 1, y + 4.2, sand);
        box(u - .38, u + .38, w - 2.14, w + 2.14, y + 3.5, y + 4.4, 0x906e5b);
        for (const side of [-1, 1]) {
          const edge = w + side * 2.42;
          face(end(u - .2, edge, 4.2), end(u + .2, edge, 4.2), end(u + .2, w, 5.5), end(u - .2, w, 5.5), zinc);
        }
      }
    }
    return;
  }
  const l = stop.left - .54, r = stop.right + .54;
  const rim = i === 87 ? 0xe6914b : i === 1 ? 0xcca763 : 0x657d8c;
  const top = y + (i === 1 ? 5.2 : 4.1);
  // The street passes below these three stations. Only the six outer posts touch the ground.
  for (const { pos, s, n } of legs)
    box(s - .53, s + .53, n - .45, n + .45, Math.min(height(...pos) - .7, y - 2.4), y - 1.86, concrete, true, n - .45, n + .45, true);
  box(a, b, l, r, y - 1.9, y - .18, trim, true);
  box(a - .28, b + .28, l - .22, r + .22, top, top + .38, trim, true);
  for (const w of [l + .25, r - .25]) {
    box(a, b, w - .22, w + .22, y - .18, y + .84, rail);
    box(a, b, w - .31, w + .31, y - 1.76, y - 1.54, rim);
    box(a, b, w - .25, w + .25, top - .65, top, rim);
    for (let j = 0; j <= 10; ++j) {
      const u = lerp(a, b, j / 10);
      box(u - .12, u + .12, w - .3, w + .3, y - .17, top + .08, j % 5 ? trim : rim, false, w - .3, w + .3, true);
      if (j) face(end(lerp(a, b, (j - 1) / 10), w, .8), end(u, w, .8),
        end(u, w, top - y - .5), end(lerp(a, b, (j - 1) / 10), w, top - y - .5), j % 3 ? glass : 0x52788c);
    }
  }
  for (const u of [a, b]) {
    box(u - .3, u + .3, l, r, top - .8, top + .3, zinc);
    for (const w of [l + .45, r - .45]) box(u - .39, u + .39, w - .42, w + .42, y - 1.27, top + 1.34, rim);
    if (i === 1 && u === a) box(u - .25, u + .25, l + .45, r - .45, y - .17, top - .75, glass);
    else {
      const edge = i === 1 ? -6.7 : -2.4;
      box(u - .2, u + .2, l + .48, edge, y - .18, y + .52, zinc);
      box(u - .17, u + .17, l + .48, edge, y + .52, top - .79, glass);
      for (const t of [.3, .6, .9]) {
        const w = lerp(l + .5, edge, t);
        box(u - .27, u + .27, w - .08, w + .08, y + .45, top - .78, trim);
      }
      for (const h of [.75, 1.04]) box(u - .14, u + .14, l + .48, edge, y + h, y + h + .065, zinc);
    }
  }
  if (i === 87) {
    // Copper-coloured concentric fins around the western platform opening.
    for (let j = 0; j < 3; ++j) {
      const u = b + .38 + j * .46;
      const arc = (a, r) => end(u, Math.sin(a) * r, 1.18 + Math.cos(a) * r);
      for (let k = 0; k < 24; ++k) {
        const a = k * Math.PI / 12, c = (k + 1) * Math.PI / 12;
        face(arc(a, 3.24), arc(c, 3.24), arc(c, 3.55), arc(a, 3.55), j === 1 ? 0xad592c : rim);
      }
    }
    for (const w of [-3.32, 3.32]) box(b - .02, b + 1.38, w - .12, w + .12, y + .98, y + 1.36, rim);
    box(b - .28, b + .28, l + .46, r - .46, top + 1.34, top + 1.49, zinc);
    for (let j = 0; j < 9; ++j) {
      const w = lerp(l + 1, r - 1, j / 8);
      box(b - 4, b + .15, w - .05, w + .05, top + .45, top + 1.35, rail);
    }
  }
}

export function build({ THREE, section, x, z, xz, height }) {
  const plan = layout(section, xz), level = grade(plan, height), m = model(THREE, x, z);
  for (const { path } of plan.parts) for (let j = 1; j < path.length; ++j) span(m, path[j - 1], path[j]);
  for (const foot of plan.feet) pier(m, foot, height(...foot.pos), level(foot.s));
  for (const stop of plan.stops) station(m, stop, height, plan.controls.find(p => p.i === stop.i && p.node).y);
  return m.finish();
}
