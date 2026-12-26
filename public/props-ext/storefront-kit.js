// Shapes of individual shop fronts: wood, painted, brick, tiled and dark glass fronts, canopies, awnings, decks, plants, boards, lamps.
//   storefronts.js reads which bay has which front (public/data/storefronts/*.json) and draws them. How to choose: scripts/snu-station/FRONTS.md.
//   One bay is drawn in its own frame: a = metres from the viewer's left end of the bay, y = height, d = metres off the wall.
//   The game's glass wall, room, door and sign stay where they are. Nothing here covers the door leaf, so a shop can still be entered.
//   Sizes are common ones for small Korean shops (estimates). No logos and no letters: menu boards show made up blocks.
// Surfaces. The number goes to the shader (storefronts.js SURFACE).
export const S = { paint: 0, wood: 1, planks: 2, brick: 3, tile: 4, corrugated: 5, glass: 6, stripes: 7, print: 8, lamp: 9, leaf: 10, stucco: 11, stone: 12, shingle: 13, cloth: 14, steel: 15 };
export const rgb = h => { const n = typeof h === 'string' ? parseInt(h.slice(1), 16) : h; return [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => (v / 255) ** 2.2); };
export const rnd = (s, k) => { const v = Math.sin(s * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
const mul = (c, k) => c.map(v => Math.min(1, v * k));

/** Growing vertex lists. put(frame) sets where the next shapes go: { x, y, z, rx, rz, nx, nz, ky } */
export function writer() {
  const P = [], N = [], C = [], U = [], F = [], I = [];
  let f = null, shade = 1, seed = 0, foot = null;
  const vert = (a, y, d, na, ny, nd, c, u, v, s) => {
    const { x, z, rx, rz, nx, nz } = f;
    P.push(x + rx * a + nx * d, foot === null ? f.y + y * f.ky : foot + y, z + rz * a + nz * d); N.push(rx * na + nx * nd, ny, rz * na + nz * nd); C.push(c[0], c[1], c[2]); U.push(u, v); F.push(s, seed, shade);
    return P.length / 3 - 1;
  };
  // corners counterclockwise as seen from outside, uv in metres
  const quad = (p, n, c, s, uv, two = false) => {
    const i = p.map((q, k) => vert(...q, ...n, c, ...uv[k], s)); I.push(i[0], i[1], i[2], i[0], i[2], i[3]);
    if (two) { const j = p.map((q, k) => vert(...q, -n[0], -n[1], -n[2], c, ...uv[k], s)); I.push(j[0], j[2], j[1], j[0], j[3], j[2]); }
  };
  // a box on the wall. Its back is never seen. skip: letters of further sides to leave out: b(ottom) t(op) l(eft) r(ight)
  const box = (a0, a1, y0, y1, d0, d1, c, s = 0, skip = '') => {
    if (a1 - a0 < .004 || y1 - y0 < .004) return;
    quad([[a0, y0, d1], [a1, y0, d1], [a1, y1, d1], [a0, y1, d1]], [0, 0, 1], c, s, [[a0, y0], [a1, y0], [a1, y1], [a0, y1]]);
    if (!skip.includes('l')) quad([[a0, y0, d0], [a0, y0, d1], [a0, y1, d1], [a0, y1, d0]], [-1, 0, 0], c, s, [[d0, y0], [d1, y0], [d1, y1], [d0, y1]]);
    if (!skip.includes('r')) quad([[a1, y0, d1], [a1, y0, d0], [a1, y1, d0], [a1, y1, d1]], [1, 0, 0], c, s, [[d1, y0], [d0, y0], [d0, y1], [d1, y1]]);
    if (!skip.includes('t')) quad([[a0, y1, d1], [a1, y1, d1], [a1, y1, d0], [a0, y1, d0]], [0, 1, 0], c, s, [[a0, d1], [a1, d1], [a1, d0], [a0, d0]]);
    if (!skip.includes('b')) quad([[a0, y0, d0], [a1, y0, d0], [a1, y0, d1], [a0, y0, d1]], [0, -1, 0], c, s, [[a0, d0], [a1, d0], [a1, d1], [a0, d1]]);
  };
  // free standing: also the back
  const block = (a0, a1, y0, y1, d0, d1, c, s = 0) => { box(a0, a1, y0, y1, d0, d1, c, s, 'b'); quad([[a1, y0, d0], [a0, y0, d0], [a0, y1, d0], [a1, y1, d0]], [0, 0, -1], c, s, [[a1, y0], [a0, y0], [a0, y1], [a1, y1]]); };
  // sloping sheet from (y0, d0) at the wall to (y1, d1), t thick
  const slope = (a0, a1, y0, d0, y1, d1, t, c, s, under = c) => {
    const L = Math.hypot(d1 - d0, y1 - y0), ny = (d1 - d0) / L, nd = (y0 - y1) / L;
    quad([[a0, y1, d1], [a1, y1, d1], [a1, y0, d0], [a0, y0, d0]], [0, ny, nd], c, s, [[a0, L], [a1, L], [a1, 0], [a0, 0]]);
    quad([[a0, y0 - t, d0], [a1, y0 - t, d0], [a1, y1 - t, d1], [a0, y1 - t, d1]], [0, -ny, -nd], mul(under, .7), 0, [[a0, 0], [a1, 0], [a1, L], [a0, L]]);
    quad([[a0, y1 - t, d1], [a1, y1 - t, d1], [a1, y1, d1], [a0, y1, d1]], [0, 0, 1], mul(c, .9), 0, [[a0, 0], [a1, 0], [a1, t], [a0, t]]);
    quad([[a0, y0 - t, d0], [a0, y1 - t, d1], [a0, y1, d1], [a0, y0, d0]], [-1, 0, 0], mul(c, .8), 0, [[0, 0], [L, 0], [L, t], [0, t]]);
    quad([[a1, y1 - t, d1], [a1, y0 - t, d0], [a1, y0, d0], [a1, y1, d1]], [1, 0, 0], mul(c, .8), 0, [[0, 0], [L, 0], [L, t], [0, t]]);
  };
  // upright tube or cone standing at (a, d)
  const cyl = (a, d, y0, y1, r0, r1, n, c, s = 0, cap = true) => {
    for (let i = 0; i < n; i++) {
      const p = i / n * 6.28319, q = (i + 1) / n * 6.28319, A = [Math.sin(p), Math.cos(p)], B = [Math.sin(q), Math.cos(q)], m = [Math.sin((p + q) / 2), Math.cos((p + q) / 2)], u = r0 * 6.28 / n;
      quad([[a + A[0] * r0, y0, d + A[1] * r0], [a + B[0] * r0, y0, d + B[1] * r0], [a + B[0] * r1, y1, d + B[1] * r1], [a + A[0] * r1, y1, d + A[1] * r1]], [m[0], 0, m[1]], c, s, [[u * i, y0], [u * i + u, y0], [u * i + u, y1], [u * i, y1]]);
      if (cap && i % 2 === 0 && n % 2 === 0) { const e = (i + 2) / n * 6.28319, E = [Math.sin(e), Math.cos(e)]; quad([[a, y1, d], [a + A[0] * r1, y1, d + A[1] * r1], [a + B[0] * r1, y1, d + B[1] * r1], [a + E[0] * r1, y1, d + E[1] * r1]], [0, 1, 0], c, s, [[0, 0], [r1, 0], [r1, r1], [0, r1]]); }
    }
  };
  const bulb = (a, y, d, r, c) => { for (let i = 0; i < 4; i++) { const p = i * 1.5708, q = p + 1.5708, A = [Math.sin(p) * r, Math.cos(p) * r], B = [Math.sin(q) * r, Math.cos(q) * r], m = [Math.sin(p + .785), Math.cos(p + .785)]; quad([[a, y - r, d], [a + B[0], y, d + B[1]], [a, y + r, d], [a + A[0], y, d + A[1]]], [m[0], 0, m[1]], c, S.lamp, [[0, 0], [1, 0], [1, 1], [0, 1]]); } };
  // shrub: a dark core and leaf cards that break its outline. n cards of 4 triangles
  const bush = (a, y, d, ra, ry, rd, c, n = 14, size = .16) => {
    cyl(a, d, y - ry * .8, y + ry * .55, ra * .62, ra * .35, 5, mul(c, .35), S.leaf, false);
    for (let i = 0; i < n; i++) {
      const h = k => rnd(seed + i * 7.3 + a * 3.1, k), t = i * 2.39996, up = 1 - (i + .5) / n * 1.7, w = Math.sqrt(Math.max(0, 1 - up * up));
      const N1 = [Math.sin(t) * w, up * .8 + .35, Math.cos(t) * w], o = .8 + .3 * h(1), ca = a + Math.sin(t) * w * ra * o, cy = y + up * ry * o, cd = Math.max(.03, d + Math.cos(t) * w * rd * o);
      const p = t + (h(2) - .5) * 1.6, ux = Math.cos(p), uz = -Math.sin(p), lean = (h(3) - .4) * 1.1, s = size * (.75 + .6 * h(4)), q = Math.hypot(...N1), nn = N1.map(v => v / q), k = (.55 + .45 * up) * (.8 + .5 * h(5));
      const at = (u, v) => [ca + ux * u * s + Math.sin(p) * v * s * lean, cy + v * s, Math.max(.02, cd + uz * u * s + Math.cos(p) * v * s * lean)];
      quad([at(-.3, -1), at(.9, -.1), at(.3, 1), at(-.9, .1)], nn, mul(c, Math.max(.35, k)), S.leaf, [[0, 0], [1, 0], [1, 1], [0, 1]], true);
    }
  };
  return { P, N, C, U, F, I, quad, box, block, slope, cyl, bulb, bush, put(frame, s = 0) { f = frame; seed = s; shade = 1; foot = null; },
    // things on the pavement stand on the ground there, not at the foot of the wall
    stand(a, d) { foot = a === null ? null : f.ground ? f.ground(f.x + f.rx * a + f.nx * d, f.z + f.rz * a + f.nz * d) : f.y; }, set shade(v) { shade = v; }, get triangles() { return I.length / 3; } };
}

// The glass door of the bay stands at [from, to] (public/props/shop-fronts.js): never cover it.
// The wall starts at the ground in its middle. On a slope the lower end would hang in the air: fronts reach this far below.
const FOOT = -.6;
export const doorOf = (w, bay) => ((bay % 2) + 2) % 2 === 1 ? [.325, 1.275] : [w - 1.275, w - .325];

const LEAF = [rgb('#3f5f2b'), rgb('#4d6b35'), rgb('#2f4f2c'), rgb('#5b7540')], WARM = rgb('#ffd9a0'), POT = ['#8a4b32', '#d9d6cc', '#3a3c3f', '#5f7f8f', '#b89a3a'].map(rgb), BLACK = rgb('#1f2022');

/** Ready made fronts. Every field can be overruled in the data. Fields:
 *  wall: surface, c: its colour, trim: colour of posts and window bars, win: how the window beside the door is made, sill: height of the wall under it,
 *  top: what covers the band behind the sign (surface name or null = leave the game's board), hood: canopy, hc: its colour, deep: its depth in metres,
 *  out: list of things on the pavement, lamp: lamps */
export const KINDS = {
  izakaya: { wall: 'wood', c: '#3d2517', trim: '#2a1a10', win: 'grid', sill: .7, top: 'wood', hood: 'shingle', hc: '#3a3a3c', deep: .8, out: ['bench', 'pots'], lamp: 'lanterns' },
  pub: { wall: 'planks', c: '#1d1d1f', trim: '#5c564a', win: 'dark', sill: .1, top: 'planks', hood: 'metal', hc: '#262729', deep: .9, out: ['board'], lamp: 'bulbs' },
  cafe: { wall: 'stucco', c: '#e8e2d5', trim: '#7a5534', win: 'big', sill: .45, top: 'stucco', hood: 'cloth', hc: '#d8cfbd', deep: 1, out: ['bench', 'pots', 'board'], lamp: 'goose' },
  painted: { wall: 'paint', c: '#4fb3b0', trim: '#2f8f8e', win: 'big', sill: .8, top: 'paint', hood: null, out: ['step', 'board'], lamp: 'goose' },
  bistro: { wall: 'wood', c: '#24443a', trim: '#1b332b', win: 'grid', sill: .6, top: 'wood', hood: 'cloth', hc: '#24443a', deep: 1, out: ['planter', 'board'], lamp: 'goose' },
  brick: { wall: 'brick', c: '#8a4530', trim: '#2b2420', win: 'grid', sill: .9, top: 'brick', hood: 'flat', hc: '#2b2420', deep: .7, out: ['pots'], lamp: 'globes' },
  grill: { wall: 'steel', c: '#8b8d8c', trim: '#6e716f', win: 'fold', sill: .25, top: 'corrugated', hood: 'metal', hc: '#7d8a92', deep: 1.1, out: ['crates', 'board'], lamp: 'bulbs' },
  snack: { wall: 'tile', c: '#e9e6dc', trim: '#c23a2b', win: 'counter', sill: .95, top: 'paint', hood: 'stripes', hc: '#c4352b', deep: 1.1, out: ['crates'], lamp: 'strip' },
  noodle: { wall: 'planks', c: '#b98a52', trim: '#6b4a2a', win: 'grid', sill: .75, top: 'planks', hood: 'shingle', hc: '#5a4a3f', deep: .75, out: ['bench', 'pots'], lamp: 'lanterns' },
  shop: { wall: 'paint', c: '#f0eee8', trim: '#33363a', win: 'big', sill: .3, top: null, hood: 'cloth', hc: '#33506b', deep: .9, out: ['planter'], lamp: null },
  old: { wall: 'tile', c: '#b9b3a4', trim: '#9aa0a0', win: 'fold', sill: .3, top: null, hood: 'metal', hc: '#5f87a0', deep: .9, out: ['pots', 'crates'], lamp: null },
  clean: { wall: 'stone', c: '#b7b2a8', trim: '#2c2e31', win: 'big', sill: .2, top: null, hood: null, out: ['step'], lamp: null },
  dark: { wall: 'steel', c: '#2a2c2f', trim: '#1b1c1e', win: 'dark', sill: .1, top: 'steel', hood: 'flat', hc: '#1b1c1e', deep: .7, out: ['planter'], lamp: 'strip' },
};
export const WINDOWS = ['grid', 'big', 'fold', 'dark', 'counter', 'solid', 'none'], HOODS = ['shingle', 'metal', 'cloth', 'stripes', 'flat'], OUT = ['bench', 'pots', 'planter', 'board', 'banner', 'crates', 'step', 'deck', 'menu', 'tub'], LAMPS = ['goose', 'bulbs', 'lanterns', 'globes', 'strip'];

// Many of the game's signs are bare white letters. On a pale front the band behind them is a darker shade of the wall, or the colour of the posts.
const light = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
export const behindSign = (c, trim) => light(c) < .3 ? c : Math.min(...c) < Math.max(...c) * .45 ? mul(c, .42) : light(trim) < .2 ? trim : rgb('#3a3c3f');

/** One bay. w its width, bay its number (which side the door is on), lv 2 near, 1 middle, 0 far.
 *  can(a, d): may something stand there (not on the carriageway). open: false while the shutter is down. */
export function front(W, o, w, bay, lv = 2, can = () => true, open = true) {
  const k = { ...KINDS[o.k], ...o }, wall = S[k.wall] ?? 0, c = rgb(k.c), trim = rgb(k.trim), [da, db] = doorOf(w, bay), left = da < w / 2, e = .19;
  const near = lv > 1, x0 = left ? db + .05 : e, x1 = left ? w - e : da - .05, seed = o.s || 0, H = 3.06, hood = k.hood && k.hood !== 'none' ? k.hood : null, dep = .11;
  let deep = hood ? k.deep || .9 : 0;
  while (deep > .4 && !can(w / 2, deep)) deep -= .2;
  if (hood) W.shade = .72; // the canopy's own shade on the wall
  // Posts at both ends, a strip between the door and the end, the head over door and window.
  W.box(0, e, FOOT, H, 0, dep, c, wall, 'b'); W.box(w - e, w, FOOT, H, 0, dep, c, wall, 'b');
  if (left) W.box(e, da - .03, FOOT, H, 0, dep - .02, c, wall, 'btlr'); else W.box(db + .03, w - e, FOOT, H, 0, dep - .02, c, wall, 'btlr');
  W.box(e, w - e, 2.42, H, 0, dep - .01, c, wall, 'lrt');
  if (k.top) { W.shade = 1; W.box(0, w, H, 4.12, 0, .13, k.tc ? rgb(k.tc) : behindSign(c, trim), S[k.top] ?? 0, near ? '' : 'b'); if (hood) W.shade = .72; }
  else W.box(0, w, H, 3.2, 0, .12, trim, 0);
  // The window beside the door.
  const win = k.win, sill = Math.min(1.3, k.sill ?? .4), span = x1 - x0;
  if (span > .4 && win !== 'none') {
    if (win === 'solid') {
      W.box(x0, x1, FOOT, 2.42, 0, dep - .01, c, wall, 'btlr');
      if (near) { const m = (x0 + x1) / 2; W.box(m - .5, m + .5, 1.15, 1.85, dep - .01, dep + .03, trim, S.wood); W.box(m - .42, m + .42, 1.22, 1.78, dep, dep + .035, rgb('#2a241c'), S.glass, 'lrtb'); }
    } else {
      if (sill > .05) W.box(x0, x1, FOOT, sill, 0, dep - .01, win === 'counter' && k.c2 ? rgb(k.c2) : c, wall, 'blr');
      const n = win === 'grid' ? Math.max(2, Math.round(span / .62)) : win === 'fold' ? Math.max(2, Math.round(span / .72)) : win === 'dark' ? Math.max(1, Math.round(span / .95)) : 1, b = win === 'fold' ? .045 : win === 'big' ? .04 : .032;
      if (win === 'dark') W.box(x0, x1, sill, 2.42, 0, .035, rgb('#0d1012'), S.glass, 'btlr');
      if (lv > 0) {
        for (let i = 0; i <= n; i++) { const m = x0 + span * i / n, q = i && i < n ? b : b * 1.5; W.box(Math.max(x0, m - q), Math.min(x1, m + q), sill, 2.42, 0, .075, trim, 0, near ? 'bt' : 'btlr'); }
        W.box(x0, x1, 2.34, 2.42, 0, .08, trim, 0, 'tlr'); W.box(x0, x1, sill, sill + .07, 0, .1, trim, 0, 'blr');
        if (near && win === 'grid') for (const y of [sill + (2.38 - sill) * .36, sill + (2.38 - sill) * .7]) W.box(x0, x1, y - .016, y + .016, 0, .06, trim, 0, 'btlr');
        if (near && win === 'fold') W.box(x0, x1, .82, .86, 0, .07, trim, 0, 'btlr');
        if (near && win === 'dark') for (let i = 0; i < n; i++) { const m = x0 + span * (i + .5) / n + (i & 1 ? -1 : 1) * span / n * .36; W.box(m - .015, m + .015, .9, 1.5, .09, .115, rgb('#a58a55'), 0, 'bt'); }
        if (win === 'counter') { W.box(x0 - .02, x1 + .02, sill + .02, sill + .08, 0, .38, rgb('#b8a37c'), S.wood); }
      }
    }
  }
  // Canopy: below the sign, so the sign stays readable.
  if (hood) {
    const hc = rgb(k.hc || '#444444'), a0 = .04, a1 = w - .04, y0 = 3.1, drop = hood === 'flat' ? 0 : hood === 'metal' ? .22 : hood === 'shingle' ? .38 : .52, y1 = y0 - drop * deep;
    W.shade = 1;
    if (hood === 'flat') W.box(a0, a1, y0 - .1, y0, 0, deep, hc, S.paint);
    else W.slope(a0, a1, y0, .1, y1, deep, hood === 'cloth' || hood === 'stripes' ? .02 : .06, hc, hood === 'metal' ? S.corrugated : hood === 'shingle' ? S.shingle : hood === 'cloth' ? S.cloth : S.stripes, hood === 'shingle' ? rgb('#5a3d26') : hc);
    if (hood === 'cloth' || hood === 'stripes') W.quad([[a0, y1 - .22, deep], [a1, y1 - .22, deep], [a1, y1, deep], [a0, y1, deep]], [0, 0, 1], hc, hood === 'cloth' ? S.cloth : S.stripes, [[a0, 9], [a1, 9], [a1, 8.8], [a0, 8.8]], near);
    else if (near && hood !== 'flat') for (const a of [a0 + .25, a1 - .25]) W.box(a - .025, a + .025, y1 - .16, y1 - .06, .1, deep - .08, rgb('#2f2620'), S.wood, 't');
    if (near && hood === 'flat') for (const a of [a0 + .3, a1 - .3]) W.slope(a - .012, a + .012, y0 + .55, .13, y0, deep - .1, .024, hc, 0);
  }
  if (lv < 1) return;
  // Lamps.
  const lampD = hood ? Math.min(deep - .1, .75) : .3, ly = hood ? 2.62 : 2.9, L = k.lamp;
  W.shade = 1;
  if (L === 'goose' && near) for (const a of [w * .25, w * .75]) { W.box(a - .012, a + .012, 4.16, 4.19, .1, .42, BLACK, 0); W.cyl(a, .42, 4.02, 4.17, .1, .03, 6, BLACK, 0, false); W.bulb(a, 4.02, .42, .045, WARM); }
  if (L === 'bulbs') { const n = Math.round(w / .55); for (let i = 0; i < n; i++) { const a = w * (i + .5) / n; if (near) W.box(a - .004, a + .004, ly, ly + .28, lampD, lampD + .008, BLACK, 0, 'btlr'); W.bulb(a, ly - .03, lampD, .05, WARM); } }
  if (L === 'lanterns') { const col = rgb(k.lc || '#e8512f'), n = Math.max(2, Math.round(w / 1.3)); for (let i = 0; i < n; i++) { const a = w * (i + .5) / n; W.cyl(a, lampD, ly - .27, ly, .1, .1, 6, col, S.lamp, false); if (near) { W.cyl(a, lampD, ly, ly + .035, .07, .07, 6, BLACK); W.cyl(a, lampD, ly - .3, ly - .27, .07, .07, 6, BLACK); } } }
  if (L === 'globes') for (const a of [e / 2, w - e / 2]) { W.box(a - .02, a + .02, 2.16, 2.2, .1, .26, BLACK, 0); W.bulb(a, 2.3, .24, .11, WARM); }
  if (L === 'strip') W.box(x0, x1, 2.44, 2.48, .1, .14, WARM, S.lamp, 'lrt');
  // Things on the pavement, from the end post towards the door. They never stand before the door.
  const far = left ? w - .12 : .12, sgn = left ? -1 : 1, room = (left ? w - .1 : da - .1) - (left ? db + .15 : .1);
  let at = 0;
  const place = (len, d) => { if (at + len > room) return null; const a = far + sgn * (at + len / 2); if (!can(a - len / 2, d) || !can(a + len / 2, d)) return null; at += len + .08; W.stand(a, d * .6); return a; };
  const list = [k.out, ...(k.more ? [k.more] : [])].flat().filter(Boolean);
  if (list.includes('deck') && can(w / 2, 1.1)) W.box(Math.min(x0, x1) - .1, Math.max(x0, x1) + .1, -.3, .1, 0, 1.05, rgb('#7c5a3a'), S.planks);
  if (list.includes('step')) W.box(0, w, -.3, .06, 0, .34, k.wall === 'paint' ? mul(c, .9) : rgb('#8f8c86'), k.wall === 'paint' ? 0 : S.stone);
  for (const [i, t] of list.entries()) {
    const h = q => rnd(seed + i * 17.7, q);
    if (t === 'bench') { const a = place(1.25, .5); if (a === null) continue; const b = rgb(h(1) < .5 ? '#9a6b3c' : '#5a3c24'); W.block(a - .6, a + .6, .38, .43, .16, .48, b, S.wood); for (const q of [-.5, .5]) W.block(a + q - .03, a + q + .03, 0, .38, .2, .44, mul(b, .7), S.wood); }
    if (t === 'pots') for (let j = 0, m = 1 + (h(2) < .7) + (h(3) < .35); j < m; j++) {
      const r = .13 + .07 * h(10 + j), a = place(r * 2 + .12, .5); if (a === null) break; const y = .2 + .22 * h(20 + j), col = POT[Math.floor(h(30 + j) * POT.length)], d = .3 + .06 * h(5 + j), g = LEAF[Math.floor(h(40 + j) * 4)], tall = .22 + .4 * h(50 + j);
      W.cyl(a, d, 0, y, r * .75, r, near ? 8 : 5, col, S.paint, false); if (near) W.cyl(a, d, y - .04, y - .03, r * .95, r * .95, 8, rgb('#2c211a')); W.bush(a, y + tall * .8, d, r * 1.25, tall, r * 1.2, g, near ? 13 : 5, near ? .12 : .2);
    }
    if (t === 'planter') { const len = Math.min(1.6, room - at - .05); if (len < .7) continue; const a = place(len, .45); if (a === null) continue; const col = k.pc ? rgb(k.pc) : h(1) < .5 ? BLACK : rgb('#6b4a2e'); W.block(a - len / 2, a + len / 2, 0, .46, .12, .45, col, S.planks); for (let j = 0, m = Math.round(len / .4); j < m; j++) W.bush(a - len / 2 + len * (j + .5) / m, .62, .28, .24, .2 + .1 * h(6 + j), .18, LEAF[Math.floor(h(7) * 4)], near ? 9 : 4, near ? .12 : .2); }
    if (t === 'tub') { const a = place(.75, .7); if (a === null) continue; W.cyl(a, .42, 0, .42, .24, .3, near ? 10 : 6, POT[Math.floor(h(1) * 5)], 0, false); W.cyl(a, .42, .42, .75, .03, .025, 4, rgb('#5a4632'), 0, false); W.bush(a, 1.15, .42, .36, .5, .32, LEAF[Math.floor(h(2) * 4)], near ? 26 : 8, near ? .15 : .28); }
    if (t === 'board') { const a = place(.62, 1); if (a === null) continue; const col = h(1) < .6 ? BLACK : rgb('#7a5534'); for (const q of [-1, 1]) W.quad([[a - .27 * q, 0, .62 + q * .2], [a + .27 * q, 0, .62 + q * .2], [a + .27 * q, .95, .62 + q * .03], [a - .27 * q, .95, .62 + q * .03]], [0, .2 * q, .98 * q], col, 0, [[0, 0], [1, 0], [1, 1], [0, 1]], true); W.quad([[a - .22, .12, .81], [a + .22, .12, .81], [a + .22, .88, .665], [a - .22, .88, .665]], [0, .19, .98], rgb(h(2) < .5 ? '#22312a' : '#efe9da'), S.print, [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    if (t === 'banner') { const a = place(.7, .8); if (a === null) continue; const col = rgb(k.bc || ['#c22f4f', '#2f7a55', '#e4b23a', '#f2efe8'][Math.floor(h(1) * 4)]); W.quad([[a - .3, .12, .45], [a + .3, .12, .45], [a + .3, 1.85, .4], [a - .3, 1.85, .4]], [0, 0, 1], col, S.print, [[0, 0], [1, 0], [1, 2.6], [0, 2.6]], true); W.block(a - .3, a + .3, 0, .07, .3, .6, BLACK); W.box(a - .012, a + .012, .07, 1.9, .38, .4, rgb('#8b8d8f'), 15, 'bt'); }
    if (t === 'crates') { const a = place(.5, .5); if (a === null) continue; const m = 1 + Math.floor(h(1) * 3); for (let j = 0; j < m; j++) W.block(a - .21, a + .21, j * .27, j * .27 + .255, .14, .46, rgb(['#1f6b45', '#b3392c', '#d4a127', '#2f5f9a'][Math.floor(h(2 + (j >> 1)) * 4)]), S.corrugated); }
    if (t === 'menu') { W.stand(null); const a = left ? w - e / 2 - .28 : e / 2 + .28; W.box(a - .3, a + .3, 1.15, 1.95, dep, dep + .03, BLACK); W.box(a - .26, a + .26, 1.19, 1.91, dep, dep + .034, rgb('#f1ead9'), S.print, 'btlr'); }
  }
}
