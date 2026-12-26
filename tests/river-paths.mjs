// Walks and cycle paths along the rivers of Seoul, the grass of their terraces and the water between terrain tiles
// (scripts/add-river-paths.mjs, scripts/paint-stream-terraces.mjs, RIVER_CORNERS in src/streamer.js)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { decodeChunk } from '../src/chunk-format.js';
import { setHanRiverData } from '../src/hanriver.js';
import { buildTerrainTileMesh, decodeSurfaceTile } from '../src/streamer.js';
import { stationSignature } from '../public/structs/road-paint.js';

const root = new URL('../', import.meta.url), read = p => readFileSync(new URL(p, root)), { abs, hypot, round } = Math;
const checks = ['paint-stream-terraces', 'add-river-paths'].map(s => new Promise((ok, no) => execFile('node', [`scripts/${s}.mjs`, '--check'], { cwd: root }, (e, out, err) => e ? no(new Error(s + ': ' + err + out)) : ok())));

// Water surfaces of neighbouring tiles meet. 0.4 m is the step a weir on the shared edge may leave.
setHanRiverData(JSON.parse(read('public/data/han-river.json')));
const edge = new Map();
for (const name of ['8_0', '8_1', '7_0', '7_1', '8_-1', '8_-5', '8_-4', '-9_9', '-10_8', '-8_4', '4_1', '5_2']) {
  const [tx, tz] = name.split('_').map(Number), buf = read(`public/chunks/height_${name}.bin`), lake = (await buildTerrainTileMesh(buf, true, true, null, decodeSurfaceTile(buf))).lake;
  if (lake) for (let i = 0; i < lake.pos.length; i += 3) {
    const [x, y, z] = lake.pos.slice(i, i + 3);
    if (x !== tx * 1000 && x !== tx * 1000 + 1000 && z !== tz * 1000 && z !== tz * 1000 + 1000) continue;
    const k = round(x) + ',' + round(z), e = edge.get(k) || edge.set(k, {}).get(k); (e[name] ||= []).push(y);
  }
}
let met = 0;
for (const [k, e] of edge) { const [a, b] = Object.values(e); if (!b) continue; met++; assert.ok(abs(a[0] - b[0]) < .4, `water step of ${abs(a[0] - b[0]).toFixed(2)} m at ${k}`); }
assert.ok(met > 20, met + ' shared points of water');

// Cycle paths are 3 m (added) or 3.1 m (known as footpaths before), added walks 2.7 m
let cycle = 0, walk = 0;
for (const f of readdirSync(new URL('public/chunks', root))) if (/^c_/.test(f)) for (const r of decodeChunk(read('public/chunks/' + f)).roads) {
  if (r.c !== 7 || r.w < 2.65 || r.w > 3.15) continue;
  let l = 0; for (let i = 2; i < r.pts.length; i += 2) l += hypot(r.pts[i] - r.pts[i - 2], r.pts[i + 1] - r.pts[i - 1]);
  if (r.w > 2.95) cycle += l; else if (r.w < 2.75) walk += l;
}
assert.ok(cycle > 260e3 && cycle < 300e3, `${(cycle / 1e3).toFixed(1)} km of cycle paths`);
assert.ok(walk > 50e3 && walk < 62e3, `${(walk / 1e3).toFixed(1)} km of added walks`);

// Added paths leave the surveyed crossings of a tile as they are
const some = { stops: [], crossings: [] }, roads = [{ c: 2, w: 12, flags: 0, pts: [0, 0, 50, 0] }];
for (const w of [2.7, 3]) assert.equal(stationSignature({ roads: [...roads, { c: 7, w, flags: 0, pts: [5, 9, 5, 20] }] }, some), stationSignature({ roads }, some));
await Promise.all(checks);
console.log(`river paths ok: ${(cycle / 1e3).toFixed(1)} km cycle, ${(walk / 1e3).toFixed(1)} km walks added, ${met} water points between tiles`);
