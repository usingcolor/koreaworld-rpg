#!/usr/bin/env node
// The cycle tracks on both banks of the Cheonggyecheon (청계천 자전거 전용도로, 청계광장 to 고산자교, 5.94 km a side) from the surveyed
// A4 polygons of the NGII HD road map (국토지리정보원 정밀도로지도, KOGL Type 1; SubType 4, cycle track). The game keeps two numbers per
// side every 5 m of the stream: the edge towards the water and the edge towards the cars, metres from the mapped centre line.
// East of about s 2750 the survey names the same strip 보도 while its type stays 4. Seoul describes a cycle track all the way to
// Gosanja Bridge (news.seoul.go.kr/traffic/archives/505817), so the type is followed.
// Input: a folder with the survey tiles 0_-1.jsonl.gz and 1_-1.jsonl.gz ... of the data-hdmap branch (survey-3d/tiles).
// Usage: node scripts/import-cheonggye-cycle.mjs <folder>   writes data/cheonggye-cycle.json
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { centreLine, normalAt, STEP, TRACK_FILE } from './lib/cheonggye-line.mjs';

const dir = process.argv[2]; if (!dir) throw Error('Usage: node scripts/import-cheonggye-cycle.mjs <folder with survey tiles>');
const END = 5440, REACH = 45, WIDE = [.8, 6];
const { S } = centreLine(), rings = [];
const each = (g, f) => typeof g[0] === 'number' ? f(g) : g.forEach(a => each(a, f));
for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.jsonl.gz')).sort())
  for (const line of zlib.gunzipSync(fs.readFileSync(path.join(dir, f))).toString().split('\n')) {
    if (!line.startsWith('["A4"')) continue;
    const r = JSON.parse(line); if (r[4][1] !== '4') continue;
    each(r[5], q => { let x = 0, z = 0; const P = []; for (let i = 0; i + 2 < q.length; i += 3) { x += q[i]; z += q[i + 1]; P.push([x / 100, z / 100]); } rings.push(P); });
  }
// where the normal of each sample crosses a strip
const side = sg => S.slice(0, END / STEP + 1).map((p, i) => {
  const [nx, nz] = normalAt(S, i), ux = nx * sg, uz = nz * sg, spans = [];
  for (const P of rings) {
    const hit = [];
    for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
      const ax = P[a][0] - p[0], az = P[a][1] - p[1], bx = P[b][0] - p[0], bz = P[b][1] - p[1];
      const ka = ax * uz - az * ux, kb = bx * uz - bz * ux; if (ka > 0 === kb > 0) continue;
      const t = ka / (ka - kb), o = (ax + (bx - ax) * t) * ux + (az + (bz - az) * t) * uz; if (o > 1 && o < REACH) hit.push(o);
    }
    hit.sort((a, b) => a - b); for (let k = 0; k + 1 < hit.length; k += 2) if (hit[k + 1] - hit[k] > WIDE[0] && hit[k + 1] - hit[k] < WIDE[1]) spans.push([hit[k], hit[k + 1]]);
  }
  spans.sort((a, b) => a[0] - b[0]); return spans.length ? spans[0].map(v => Math.round(v * 10)) : null;
});
const out = { source: '국토지리정보원 정밀도로지도 (NGII HD road map, KOGL Type 1), A4 SubType 4', unit: 'dm from the mapped centre line, [towards the water, towards the cars]', step: STEP, north: side(-1), south: side(1) };
fs.writeFileSync(TRACK_FILE, JSON.stringify(out) + '\n');
for (const k of ['north', 'south']) { const a = out[k].filter(Boolean), w = a.map(v => v[1] - v[0]).sort((x, y) => x - y); console.log(`${k}: ${a.length} of ${out[k].length} samples, width ${w[0] / 10} to ${w.at(-1) / 10} m, median ${w[w.length >> 1] / 10} m`); }
