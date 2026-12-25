// Salt pans: the hectares of every township, blocks on open ground by the sea, strips that do not touch, and the salt year
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { CELL, layBlock, probes } from '../public/nature/farmland-plan.js';
import { PAN, STORE, WIDTH, making, saltBlocks } from '../public/nature/salt-pans.js';
import { SECTIONS, PIECE_PAINT, outline } from '../public/nature/farmland-shapes.js';
import { HECTARES, choose, openGround, landAt, toXZ } from '../scripts/bake-salt-pans.mjs';

execFileSync(process.execPath, ['scripts/bake-salt-pans.mjs', '--check']);
const data = JSON.parse(readFileSync('public/data/nature/salt-pans.json', 'utf8'));
const { places } = JSON.parse(readFileSync('data/sea/salterns.json', 'utf8'));

// ---- how many ----

const blocks = saltBlocks(data);
assert.equal(blocks.size, data.at.length / 2, 'no block twice');
const shinan = places.filter(p => ['shinan', 'share'].includes(p.source));
assert.equal(shinan.reduce((n, p) => n + p.ha, 0), 1869, 'Shinan County in 2025');
const taken = new Set();
let short = 0;
for (const place of places) {
  const { blocks: own, ha } = choose(place, taken);
  for (const { i, j } of own) {
    assert(blocks.has(i + ',' + j));
    taken.add(i + ',' + j);
    const [x, z] = toXZ(place.lat, place.lon);
    assert(Math.hypot((i + .5) * CELL - x, (j + .5) * CELL - z) <= place.km * 1000);
  }
  assert(ha < place.ha + HECTARES, `${place.name}: more pans than there are`);
  if (ha < place.ha - HECTARES) short += place.ha - ha;
}
// The land cover shows some of the pans of Sinuido and Hauido as water, and nothing is laid on water
assert(short < 260, `${short.toFixed(0)} ha did not fit`);

// ---- where ----

for (let k = 0; k < data.at.length; k += 2) {
  const [i, j] = [data.at[k], data.at[k + 1]];
  assert(openGround(i, j) >= .5);
  assert(!landAt((i + .5) * CELL, (j + .5) * CELL)?.sea, 'not in the sea');
}

// ---- a block ----

for (const angle of [0, .5, 1.3, 2.4]) {
  const P = layBlock(-361, 1329, 'salt', { fruit: 0, straw: 0, lit: 0 }, angle, 200);
  const pans = P.filter(p => p.kind === PAN);
  const stores = P.filter(p => p.kind === STORE);
  assert(pans.length >= 4 && stores.length >= 1 && stores.length < pans.length, `${pans.length} strips, ${stores.length} stores`);
  assert.equal(P.length, pans.length + stores.length);
  for (const p of P) {
    assert(p.salt, 'may lie on bare soil as well');
    for (const [x, z] of probes(p)) assert(Math.abs(x + 360.5 * CELL) < CELL / 2 && Math.abs(z - 1329.5 * CELL) < CELL / 2, 'inside its block');
  }
  // seen along the strips: across and along distance of two pieces
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  for (const p of P) for (const q of P) {
    if (p === q) continue;
    const u = Math.abs(c * (p.x - q.x) - s * (p.z - q.z)) - (p.l + q.l) / 2;
    const v = Math.abs(s * (p.x - q.x) + c * (p.z - q.z)) - (p.w + q.w) / 2;
    assert(Math.max(u, v) > .5, `two pieces meet: ${u.toFixed(1)}, ${v.toFixed(1)}`);
  }
}

// ---- year and shape ----

assert(making(200) && !making(355) && !making(20));
const pan = outline(PAN, WIDTH, .3);
assert(pan.some(([, y]) => y < -.4), 'the bank reaches into the ground');
assert(Math.max(...pan.map(([, y]) => y)) <= .3001);
assert(SECTIONS.length > STORE, 'both kinds have a section');
assert(PIECE_PAINT.indexOf('void frmPan(') < PIECE_PAINT.indexOf('void frmPaint('), 'declared before its use');
console.log(`[OK] ${blocks.size} blocks of salt pans, ${short.toFixed(0)} ha without room`);
