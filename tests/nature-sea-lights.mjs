// Lighthouse beams of the islands and capes: the tower each belongs to, its rhythm and cost
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIGHTS, beams, heading, MOST as BEAMS, SEEN as LIT } from '../public/nature/sea-lights.js';

const K = 111320 * Math.cos(37.5665 * Math.PI / 180), xz = (lat, lon) => [(lon - 126.978) * K, (37.5665 - lat) * 110950];
// lights: the landmark of each, its rhythm seen from a fixed place, and no more beams together than the mesh holds
const S = JSON.parse(readFileSync('public/data/world-static.json', 'utf8')), hero = new Map(S.heroLandmarks.map(h => [h.id, h]));
for (const [id, lat, lon, h, , , , y] of LIGHTS) { const q = hero.get(id); assert(q, id); assert(q.lat === lat && q.lon === lon && q.h === h, `${id} stands where its model does`); assert.equal(y, Math.round(S.landmarkDemY[id]), id); }
const flashes = (id, sec) => { const B = beams(LIGHTS.find(l => l[0] === id)); let n = 0; for (const b of B) for (let t = 0; t < sec; t += .02) { const a = heading(t, b.turn, b.behind), c = heading(t + .02, b.turn, b.behind); if (a <= 2 && c > 2) n++; } return n; };
assert.equal(flashes('ulleung-dokdo-lighthouse', 60), 6); assert.equal(flashes('sinan-hongdo-lighthouse', 60), 18); assert.equal(flashes('seogwipo-marado-lighthouse', 60), 6); assert.equal(flashes('ongjin-socheongdo-lighthouse', 40), 4);
for (const a of LIGHTS) { const [x, z] = xz(a[1], a[2]), n = LIGHTS.filter(b => { const [u, v] = xz(b[1], b[2]); return Math.hypot(u - x, v - z) < LIT * 2; }).reduce((s, b) => s + b[5], 0); assert(n <= BEAMS); }
console.log(`[OK] ${LIGHTS.length} lighthouses keep their rhythm`);
