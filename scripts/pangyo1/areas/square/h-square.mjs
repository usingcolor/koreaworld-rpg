// H Square, 231 and 235 Pangyoyeok-ro: two slabs of 129 by 38 m, 10 storeys and 45 m each (OpenStreetMap, ODbL).
// Clear blue glass over dark lower storeys follows a photograph noted in data/pangyo-lots.json. The number of dark storeys,
// panes, entrances, the roof and the paving between the blocks are estimates.
import { offset, groundSpan, ringArea } from '../../site.mjs';
import { planter } from '../../../lib/district/facades.mjs';
import { roof, shrink } from '../../../lib/district/offices.mjs';
import { sheet, entrance, shopfront } from './walls.mjs';

const N = [[11591.8, 18229.4], [11462.8, 18229.7], [11462.9, 18268.3], [11591.8, 18268]], S = [[11592.3, 18307.5], [11463.2, 18307.9], [11463.3, 18346.2], [11592.4, 18345.8]];
const H = 4.3, SHOP = 5.2, DARK = 4.2, FLOORS = 8;

const slab = (ring, court) => ({
  lot: offset(ring, 4.5),
  build(a) {
    const [lo, hi] = groundSpan(ring), base = hi + .15, y1 = base + SHOP, y2 = y1 + DARK, top = y2 + FLOORS * H, inner = offset(ring, -1.6);
    // Shops behind a colonnade, one dark storey above them, then the clear box.
    a.walls(inner, e => shopfront(a, e, { low: lo - 2, top: y1, bay: 4.3, lit: .5, frame: 0x2c3338, glow: 0x6d6a60 }));
    a.slab(ring, y1, 0x9aa1a5, { down: true });
    a.walls(offset(ring, -.4), e => { const n = Math.round(e.len / 8.6); for (let c = 0; c <= n; c++) { const s = Math.min(e.len - .8, c * e.len / n); a.post(e, s, .8, lo - 2, y1, 0x454d53); } });
    a.walls(ring, e => sheet(a, e, { y0: y1, floors: 1, h: DARK, tones: [0x27323b, 0x2b3741, 0x303d47], spandrel: 0x20282e, line: 0x5b666d, post: 0x4b565d, lit: .3 }));
    a.walls(offset(ring, .3), e => sheet(a, e, { y0: y2, floors: FLOORS, h: H, tones: [0x587c94, 0x53758c, 0x5f849c, 0x567990], spandrel: 0x47667b, line: 0xc4d2da, post: 0xa9bac5 }));
    a.slab(offset(ring, .3), y2, 0x8c979d, { down: true });
    roof(a, offset(ring, .3), top, { hex: 0xaeb9bf, h: 1.3, core: shrink(ring, .62, .4), coreH: 3.8, coreHex: 0x9aa3a8, sun: [[[ring[1][0] + 5, ring[1][1] + 3], [ring[1][0] + 34, ring[1][1] + 3]], { rows: 3 }] });
    for (const i of [1, 3]) entrance(a, ring, i, .5, { y: a.ground(ring[i][0], (ring[i][1] + ring[(i + 1) % 4][1]) / 2), w: 11 });
    entrance(a, ring, court, .5, { y: a.ground(11527, ring[court][1]), w: 13, out: 4 });
    // Planting on the side that faces the other block.
    const z = ring[court][1] + (court ? 3.6 : -3.6);
    for (const x of [11474, 11490, 11545, 11562]) planter(a, [x, z], [x + 10, z], Math.max(a.ground(x, z), a.ground(x + 10, z)) + .02);
    a.mass(inner, lo - 2, y1, 0x3a444b); a.mass(offset(ring, .3), y1, top + 1.3, 0x5a83a2, { open: true });
    return { h: top + 1.3 - lo };
  },
});
if (Math.sign(ringArea(N)) !== Math.sign(ringArea(S))) throw Error('both rings must turn the same way');
export const north = slab(N, 2), south = slab(S, 0);
