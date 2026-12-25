// The paving must not climb over the ground floor windows of a building beside the street (scripts/settle-fronts.mjs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { decodeTerrainTile } from '../src/chunk-decode.js';

const b = fs.readFileSync(new URL('../public/chunks/height_-5_6.bin', import.meta.url));
const t = decodeTerrainTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), true);
const ground = (x, z) => {
  const u = (x - t.x0) / 10, v = (z - t.z0) / 10, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, o = j * t.n + i, h = t.heights;
  return (h[o] * (1 - p) + h[o + 1] * p) * (1 - q) + (h[o + t.n] * (1 - p) + h[o + t.n + 1] * p) * q;
};
// Daebang-dong: the wall runs from one corner to the other, 60 m along the pavement
const [ax, az, bx, bz] = [-4736, 6386, -4680, 6404];
for (let k = 1; k < 10; k++) {
  const s = k / 10, over = ground(ax + (bx - ax) * s, az + (bz - az) * s) - ground(ax, az) * (1 - s) - ground(bx, bz) * s;
  assert.ok(over < .8, `Daebang-dong, ${k * 6} m along the wall: the ground bulges ${over.toFixed(1)} m`);
}
const r = spawnSync(process.execPath, [new URL('../scripts/settle-fronts.mjs', import.meta.url).pathname, '--check'], { encoding: 'utf8', maxBuffer: 1e8 });
const banks = +/ (\d+) with a bank/.exec(r.stdout)?.[1];
assert.ok(banks < 300, `${banks} walls in Seoul have a bank in front, run scripts/settle-fronts.mjs: ${r.stdout}${r.stderr}`);
console.log(`[PASS] ground at the walls: Daebang-dong level, ${banks} banks left in Seoul`);
