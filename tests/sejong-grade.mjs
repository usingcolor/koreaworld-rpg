// The road network uses the common 10 m terrain. Check its grade data without fetching DEMs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { cfg } = JSON.parse(readFileSync('public/data/korea-atlas.json', 'utf8'));
const pads = cfg.pads.filter(([x, z, q]) => x === 30 && ((z === 118 && q === 10647) || (z === 119 && q === 147)));
assert.deepEqual(pads.map(p => p[1]).sort(), [118, 119]);
const heights = new Map(), seam = [], key = (x, z) => x + ',' + z;
for (const [tx, tz, q, cells, needsDem, wet, sand, level, paint = []] of pads) {
  const corner = i => [tx * 1000 + 10 * (i % 105 - 2), tz * 1000 + 10 * (Math.floor(i / 105) - 2)];
  assert.equal(needsDem, 1);
  assert.deepEqual(corner(q), [30400, 118990], 'both pads use the same DEM anchor');
  assert.equal(wet.length + sand.length + paint.length, 0, 'no water or cover edits');
  const shared = new Map();
  for (const [offset, rise] of cells) {
    const i = q + offset, [x, z] = corner(i), h = level + rise / 10;
    assert.ok(Number.isInteger(i) && i >= 0 && i < 105 * 105 && Number.isInteger(rise));
    assert.ok(x >= 30240 && x <= 30710 && z >= 118470 && z <= 119200, 'site bounds');
    assert.ok(Math.hypot(x - 30221.6, z - 118580.3) >= 19, 'western bridge landing');
    if (z >= 118980 && z <= 119020) shared.set(key(x, z), h);
    heights.set(key(x, z), h);
  }
  seam.push(shared);
}
assert.ok(seam[0].size >= 200);
assert.deepEqual(seam[0], seam[1], 'all five shared terrain rows agree');

function at(x, z) {
  const a = 10 * Math.floor(x / 10), b = 10 * Math.floor(z / 10), u = (x - a) / 10, v = (z - b) / 10;
  let y = 0;
  for (const [dx, wx] of [[0, 1-u], [10, u]]) for (const [dz, wz] of [[0, 1-v], [10, v]]) {
    const h = heights.get(key(a + dx, b + dz));
    assert.ok(Number.isFinite(h), 'missing terrain control at ' + key(a + dx, b + dz));
    y += h * wx * wz;
  }
  return y;
}

for (const [x, z, h] of [[30388.61,119066.3,28], [30402,118967,27.5], [30406,118933,27.4],
  [30405,118856,26.9], [30403,118706,25.9], [30378,118547,25.1]]) {
  assert.ok(Math.abs(at(x, z) - h) < .35, 'north approach level at ' + key(x, z));
}

for (const [x, z, inner, outer, limit] of [[30388.61,119066.30,10.57,15.45,.8],
  [30659.49,118941.25,10.90,20.05,1.8], [30634.77,119137.56,10.92,15.36,1.5]]) {
  const ring = [];
  for (let i = 0; i < 128; i++) for (const r of [inner, (inner + outer) / 2, outer]) {
    const theta = i * Math.PI / 64;
    ring.push(at(x + r * Math.cos(theta), z + r * Math.sin(theta)));
  }
  assert.ok(Math.max(...ring) - Math.min(...ring) < limit, 'ring height range at ' + key(x, z));
}

// Center, wheel paths, outer lanes and both road edges, at intervals of at most 2 m.
function checkRoad(halfWidth, limit, points) {
  for (let j = 1; j < points.length; j++) {
    const [a, b] = points[j - 1], dx = points[j][0] - a, dz = points[j][1] - b;
    const d = Math.hypot(dx, dz), n = Math.ceil(d / 2);
    for (const off of [-halfWidth, -3.6, -1.2, 0, 1.2, 3.6, halfWidth]) {
      let prev;
      for (let i = 0; i <= n; i++) {
        const x = a + dx*i/n - dz*off/d, z = b + dz*i/n + dx*off/d, h = at(x, z);
        if (i) assert.ok(Math.abs(h - prev)*n/d < limit, 'grade near ' + key(x, z));
        prev = h;
      }
    }
  }
}
checkRoad(7.4, .035, [[30391.4,119053.8], [30393.5,119040.2], [30398.4,119005.6], [30406.1,118930.6],
  [30409.4,118851], [30407.5,118760], [30405.7,118733.5], [30401.3,118691.9], [30390.3,118614.4], [30378.1,118547.4]]);
checkRoad(5.75, .095, [[30406.3,118931.2], [30477.9,118935.1], [30658.7,118942.3]]);
checkRoad(8.85, .075, [[30394.3,119069.4], [30634.77,119137.56]]);
checkRoad(9, .095, [[30651,118680.7], [30656.7,118737.3], [30659.9,118799.6], [30660.7,118896.2],
  [30657.8,118960.5], [30652.1,119024.6], [30643.8,119088.4], [30636,119137.5]]);
console.log('Sejong north grade, both east connections and shared terrain rows OK');
