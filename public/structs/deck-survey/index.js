// The surveyed decks of one place: which ones a chunk needs (page), and which one a drawn road is (worker).
import { REACH } from './level.js';
export { TILE, tileOf, encodeDecks, decodeDecks } from './codec.js';
export { REACH, levelDeck, shiftAt } from './level.js';
const { hypot, floor, max, min, abs } = Math;
const CHUNK = 500, ON = 1.2;
const PAST = 240; // a chunk owns whole road records, and the longest reaches this far over its edge (tests/regional-decks.mjs)

// Page: decks by the chunks they run through, anchors by 500 m cell.
export function deckIndex({ decks, anchors }) {
  const D = new Map(), A = new Map(), push = (m, k, v) => { const l = m.get(k); if (l) { if (l.at(-1) !== v) l.push(v); } else m.set(k, [v]); }, key = (x, z) => floor(x / CHUNK) + ',' + floor(z / CHUNK);
  for (const d of decks) for (let i = 1; i < d.Q.length; i++) {
    const [ax, az] = d.Q[i - 1], [bx, bz] = d.Q[i], n = max(1, Math.ceil(hypot(bx - ax, bz - az) / 60));
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
      for (let a = floor((x - PAST) / CHUNK); a <= floor((x + PAST) / CHUNK); a++) for (let b = floor((z - PAST) / CHUNK); b <= floor((z + PAST) / CHUNK); b++) push(D, a + ',' + b, d);
    }
  }
  for (const a of anchors) push(A, key(a[0], a[1]), a);
  return { decks: (tx, tz) => D.get(tx + ',' + tz) || [], anchors: (tx, tz) => A.get(tx + ',' + tz) || [] };
}

// What travels to the worker with one chunk: its decks and the anchors within reach of them.
export function handOver(decks, anchors) {
  if (!decks.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const d of decks) for (const [x, z] of d.Q) { x0 = min(x0, x); x1 = max(x1, x); z0 = min(z0, z); z1 = max(z1, z); }
  const near = anchors.filter(([x, z]) => x > x0 - REACH && x < x1 + REACH && z > z0 - REACH && z < z1 + REACH);
  return near.length ? { decks, anchors: near } : null;
}

// Worker: the surveyed deck a drawn line follows, with survey(x, z) and which ends come to the ground. A line cut short at a
// tunnel or a tile still lies on its deck, but an end that is not the deck's own is no landing.
export function findDeck(decks, P) {
  const A = P[0], B = P.at(-1), M = P[P.length >> 1];
  for (const d of decks) {
    const on = q => place(d.Q, q[0], q[1]);
    if (!d.box) { d.box = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of d.Q) { d.box = [min(d.box[0], x), min(d.box[1], z), max(d.box[2], x), max(d.box[3], z)]; } }
    if (A[0] < d.box[0] - ON || A[0] > d.box[2] + ON || A[1] < d.box[1] - ON || A[1] > d.box[3] + ON) continue;
    if (on(A)[1] > ON || on(B)[1] > ON || on(M)[1] > ON) continue;
    const end = q => [d.Q[0], d.Q.at(-1)].findIndex(e => abs(e[0] - q[0]) < 1.5 && abs(e[1] - q[1]) < 1.5);
    return { land: [A, B].map(q => { const e = end(q); return e >= 0 && d.land[e]; }), survey: (x, z) => { const [y, off] = place(d.Q, x, z); return off < 3 ? y : null; } };
  }
  return null;
}
function place(Q, x, z) {
  let best = Infinity, y = 0;
  for (let i = 1; i < Q.length; i++) {
    const a = Q[i - 1], b = Q[i], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0, d = hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < best) { best = d; y = a[2] + (b[2] - a[2]) * t; }
  }
  return [y, best];
}
