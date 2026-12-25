// Samhwan Hipex, 230 and 240 Pangyoyeok-ro: two blocks of 93 by 37 m, 10 storeys and 43 m, block A with a low rounded annex
// of 3 storeys (OpenStreetMap, ODbL). Blue glass and a wedge of grey stone on one side follow a photograph noted in
// data/pangyo-lots.json. Which side the wedge is on, its slope, bays, entrances, roof and storey heights are estimates.
import { offset, groundSpan, roundCorner } from '../../site.mjs';
import { planter } from '../../../lib/district/facades.mjs';
import { punched, roof, shrink } from '../../../lib/district/offices.mjs';
import { sheet, entrance, shopfront } from './walls.mjs';

const A = [[11644, 18217.6], [11644.3, 18254.8], [11737.3, 18254.1], [11737.1, 18217.1]], B = [[11643.7, 18320.8], [11643.9, 18358.4], [11737.2, 18358], [11737.1, 18320.3]];
const LOW = [[11706.6, 18254.3], [11706.7, 18268.3], [11709.6, 18271.1], [11728.2, 18271], [11731.1, 18268.3], [11731, 18254.1]];
const H = 4.15, SHOP = 5.4, FLOORS = 9, STONE = 0xa3a5a4, WEDGE = 20;

function tower(a, ring, tones, flip) {
  const [lo, hi] = groundSpan(ring), y0 = hi + .15 + SHOP, top = y0 + FLOORS * H, inner = offset(ring, -1.4);
  a.walls(inner, e => shopfront(a, e, { low: lo - 2, top: y0, bay: 4.1, lit: .5, glow: 0x6d6a60 }));
  a.slab(ring, y0, 0xa9adae, { down: true });
  a.walls(offset(ring, -.3), e => { const n = Math.round(e.len / 8.2); for (let c = 0; c <= n; c++) { const s = Math.min(e.len - .8, c * e.len / n); a.post(e, s, .8, lo - 2, y0, STONE); } });
  a.walls(ring, e => {
    const p = e.p(0, 0)[0] + a.X, q = e.p(e.len, 0)[0] + a.X, west = Math.min(p, q) < 11646;
    if (e.len < 50) return west ? punched(a, e, { y0, floors: FLOORS, h: H, bay: 4.1, win: .4, tall: .5, wall: STONE, glass: 0x33485a }) : sheet(a, e, { y0, floors: FLOORS, h: H, tones });
    // On the long sides the stone narrows from the street corner upward, one storey after the other.
    for (let f = 0; f < FLOORS; f++) {
      const w = WEDGE * (1 - (flip ? f : FLOORS - 1 - f) / FLOORS), y = y0 + f * H, [g0, g1, s0, s1] = p < q ? [w, e.len, 0, w] : [0, e.len - w, e.len - w, e.len];
      sheet(a, e, { s0: g0, s1: g1, y0: y, floors: 1, h: H, tones }); punched(a, e, { s0, s1, y0: y, floors: 1, h: H, bay: 4.1, win: .4, tall: .5, wall: STONE, glass: 0x33485a });
    }
  });
  roof(a, offset(ring, .1), top, { hex: 0xb3bbbf, h: 1.2, core: shrink(ring, .5, .42), coreH: 4, sun: [[[ring[0][0] + 58, ring[0][1] + 4], [ring[0][0] + 88, ring[0][1] + 4]], { rows: 3 }] });
  a.mass(inner, lo - 2, y0, 0x7d868a); a.mass(ring, y0, top + 1.2, 0x54809f, { open: true });
  return { lo, top };
}
const front = (a, ring, i) => {
  const p = ring[i], q = ring[(i + 1) % 4]; entrance(a, ring, i, .5, { y: a.ground((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), w: 10 });
};
export const a = {
  lot: [[11639.5, 18213], [11639.8, 18259.3], [11702, 18259], [11702, 18275.5], [11735.6, 18275.5], [11735.6, 18258.8], [11741.8, 18258.6], [11741.6, 18212.6]],
  build(k) {
    const { lo, top } = tower(k, A, [0x54768b, 0x4f7083, 0x5a7e93], false); front(k, A, 0); front(k, A, 3);
    // The annex: two storeys of ribbon glass over shops, on the slope to the south.
    let ring = LOW; const base = groundSpan(ring)[0], y1 = k.ground(11719, 18256) + 12.6;
    ring = roundCorner(roundCorner(ring, 4, 3, 3), 1, 3, 3);
    k.walls(ring, e => { if (e.len < 3) return e.quad(k.b, 0, e.len, k.up(base - 2), k.up(y1), 0, STONE); shopfront(k, e, { low: base - 2, top: y1 - 8, bay: 3.4, lit: .6 }); sheet(k, e, { y0: y1 - 8, floors: 2, h: 4, bay: 3.4, tones: [0x5b7f93, 0x55788c] }); });
    roof(k, ring, y1, { hex: STONE, h: 1, core: null, green: offset(ring, -2.5) }); k.mass(LOW, base - 2, y1 + 1, 0x7b919e);
    return { h: top + 1.2 - lo };
  },
};
export const b = {
  lot: offset(B, 4.5),
  build(k) {
    const { lo, top } = tower(k, B, [0x4a6c84, 0x46667d, 0x50748c], true); front(k, B, 0); front(k, B, 3);
    for (const x of [11664, 11682, 11704]) planter(k, [x, 18316.6], [x + 11, 18316.6], Math.max(k.ground(x, 18316.6), k.ground(x + 11, 18316.6)) + .02);
    return { h: top + 1.2 - lo };
  },
};
