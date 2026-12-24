#!/usr/bin/env node
// Seongsu Bridge south and Hannam Bridge south: Olympic-daero and the riverside below it. Hannam-daero up to the Namsan tunnels. Lowers the terrain, and
// raises it only on the bank of Hannam-daero at the north end of Hannam Bridge and at the ends listed in viaduct-ends.mjs. Leaves the
// cover bytes alone. Same vertices in every tile halo and in the overview. Idempotent.
// Run after raise-han-levee.mjs, then build-deck-profiles.mjs.
//   node scripts/grade-seongsu-south.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { decodeTerrainTile, encodeTerrainTile } from '../src/chunk-format.js';
import { propTerrainVertices } from './lib/prop-terrain-protect.mjs';
import * as seongsu from './lib/seongsu-grade.mjs';
import * as hannam from './lib/hannam-grade.mjs';
import * as daero from './lib/hannam-daero-grade.mjs';
import { areas as ramps, hannamRampsCeiling, hannamRampsFloor } from './lib/hannam-ramps-grade.mjs';
import { approachAreas, approachCeiling, approachFloor } from './lib/viaduct-ends.mjs';

const root = path.resolve(import.meta.dirname, '..'), chunks = path.join(root, 'public/chunks'), check = process.argv.includes('--check');
const { max, min, round, floor } = Math, areas = [seongsu, hannam, daero, ...ramps, ...approachAreas];
// The streets below the viaducts may not pull the ground from under a railway beside them.
const rails = new Set();
for (const f of fs.readdirSync(path.join(root, 'public/rail'))) for (const rows of Object.values(JSON.parse(fs.readFileSync(path.join(root, 'public/rail', f))).t)) for (const [, p] of rows) {
  let x = 0, z = 0, s = 0;
  for (let i = 0; i < p.length; i += 3) {
    x += p[i]; z += p[i+1]; s += p[i+2];
    if ((s&3) !== 1) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) rails.add((round(x/100)+a)+','+(round(z/100)+b));
  }
}
const railway = (x, z) => rails.has(round(x/10)+','+round(z/10));
// Nor may they drop the bank of a stream below its water.
const wet = new Map();
function water(x, z) {
  const k = floor(x/1000)+'_'+floor(z/1000);
  if (!wet.has(k)) {
    const f = path.join(chunks, `height_${k}.bin`), q = fs.existsSync(f) ? decodeTerrainTile(new Uint8Array(fs.readFileSync(f)).buffer) : null, m = new Map();
    if (q) for (let i = 0; i < q.heights.length; i++) if (q.cover[i] === 3) m.set((q.x0+(i%q.n)*q.cell)+','+(q.z0+floor(i/q.n)*q.cell), q.heights[i]);
    wet.set(k, m);
  }
  return wet.get(k).get(x+','+z) ?? -Infinity;
}
function street(x, z) {
  let y = approachCeiling(x, z);
  if (y === Infinity || railway(x, z)) return Infinity;
  for (let a = -10; a <= 10; a += 10) for (let b = -10; b <= 10; b += 10) y = max(y, water(x+a, z+b)+.3);
  return y;
}
const ceiling = (x, z) => min(seongsu.seongsuCeiling(x, z), hannam.hannamCeiling(x, z), daero.hannamDaeroCeiling(x, z), hannamRampsCeiling(x, z), street(x, z));
const lowest = (x, z) => max(hannamRampsFloor(x, z), railway(x, z) ? -Infinity : approachFloor(x, z));

// The levee step stamps its crest lines again on a rebuild. Hold them to the same grade, or it would bring the humps back.
const leveeFile = path.join(root, 'data/hangang/han-levee.json'), leveeText = fs.readFileSync(leveeFile, 'utf8'), levee = JSON.parse(leveeText);
let crests = 0;
for (const l of levee.lines) for (let i = 1; i < l.length; i += 3) {
  const h = round(ceiling(l[i], l[i+1])*10)/10;
  if (l[i+2] > h) { l[i+2] = h; crests++; }
}
if (crests && !check) fs.writeFileSync(leveeFile, JSON.stringify(levee)+(leveeText.endsWith('\n') ? '\n' : ''));

const keep = new Set(), P = propTerrainVertices(root);
for (let i = 0; i < P.length; i += 2) keep.add(P[i]+','+P[i+1]);
let changes = 0, raised = 0, coarse = 0, deepest = 0;
for (const { X0, X1, Z0, Z1 } of areas) for (let tx = floor(X0/1000)-1; tx <= floor(X1/1000)+1; tx++) for (let tz = floor(Z0/1000)-1; tz <= floor(Z1/1000)+1; tz++) {
  const file = path.join(chunks, `height_${tx}_${tz}.bin`);
  if (!fs.existsSync(file)) continue;
  const raw = fs.readFileSync(file), t = decodeTerrainTile(new Uint8Array(raw).buffer);
  if (!Buffer.from(encodeTerrainTile(t)).equals(raw)) throw Error('DEM round trip '+file);
  let n = 0;
  for (let i = 0; i < t.heights.length; i++) {
    const x = t.x0+(i%t.n)*t.cell, z = t.z0+floor(i/t.n)*t.cell;
    if (t.cover[i] === 3 || keep.has(x+','+z)) continue;
    const h = round(ceiling(x, z)*10)/10, low = round(lowest(x, z)*10)/10;
    if (t.heights[i] < low-.05) { t.heights[i] = low; n++; raised++; }
    else if (t.heights[i] > max(h, low)+.05) { deepest = max(deepest, t.heights[i]-max(h, low)); t.heights[i] = max(h, low); n++; }
  }
  if (n && !check) fs.writeFileSync(file, Buffer.from(encodeTerrainTile(t)));
  changes += n;
}
// The worker reads this coarse copy as the datum of the elevated roads.
const file = path.join(chunks, 'terrain_overview.bin'), o = fs.readFileSync(file);
const step = o.readUInt16LE(6), ox = o.readFloatLE(8), oz = o.readFloatLE(12), nx = o.readUInt16LE(16), nz = o.readUInt16LE(18);
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const x = ox+i*step, z = oz+j*step, low = lowest(x, z), h = max(ceiling(x, z), low), at = 20+2*(j*nx+i);
  const old = o.readInt16LE(at), y = max(round(low*10), min(round(h*10), old));
  if (y === old || o[20+2*nx*nz+j*nx+i] === 3) continue;
  o.writeInt16LE(y, at);
  coarse++;
}
if (coarse && !check) fs.writeFileSync(file, o);
console.log(`[bridge-south] ${changes} terrain vertices changed, lowered at most ${deepest.toFixed(1)} m, ${raised} raised, ${coarse} in the overview, ${crests} levee crest points`);
if (check && (changes || coarse || crests)) process.exitCode = 1;
