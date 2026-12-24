// Short viaducts fitted to the survey (scripts/lib/viaduct-ends.mjs): decks that meet stay level with each other, an end that
// a street joins lies on it, grades stay drivable and a car passes under every crossing.
import assert from 'node:assert/strict';
import { roadWorker, terrainY } from '../scripts/lib/seoul-road-worker.mjs';
import { inspectProfile } from '../scripts/lib/deck-grades.mjs';
import { approachSites } from '../scripts/lib/viaduct-ends.mjs';
import { viaductControls } from '../scripts/lib/viaduct-controls.mjs';

const { abs, floor, hypot, min } = Math, build = await roadWorker();
const nameOf = P => [...P[0], ...P.at(-1)].map(v => Math.round(v*10)/10).join(','), met = new Set();
let decks = 0, joints = 0, ends = 0, crossings = 0, lowest = Infinity;
for (const { name, box:[X0, Z0, X1, Z1] } of approachSites) {
  const rows = [], streets = [], seen = new Set();
  for (let tx = floor(X0/500); tx <= floor(X1/500); tx++) for (let tz = floor(Z0/500); tz <= floor(Z1/500); tz++) {
    for (const s of build(tx, tz, true)?.roadSegs || []) {
      const P = s.pts, key = [...P[0], ...P.at(-1), s.w].map(v => v.toFixed(1)).join();
      if (s.c > 4 || seen.has(key)) continue;
      seen.add(key);
      if (!s.ys) streets.push(s);
      else if (s.f&128 && P.some(([x, z]) => x > X0 && x < X1 && z > Z0 && z < Z1)) rows.push(s);
    }
  }
  assert.ok(rows.length, 'No deck at '+name);
  for (const r of rows) {
    if (!viaductControls.has(nameOf(r.pts))) continue;
    if (!met.has(nameOf(r.pts))) decks++;
    met.add(nameOf(r.pts));
    const { pts:P, ys:Y } = r, d = [0];
    for (let i = 1; i < P.length; i++) d.push(d[i-1]+hypot(P[i][0]-P[i-1][0], P[i][1]-P[i-1][1]));
    assert.ok(inspectProfile(d, Array.from(Y)).peak <= .10, name+' grade at '+P[0]);
    for (const k of [0, -1]) {
      const [x, z] = P.at(k);
      for (const q of rows) for (const j of [0, -1]) if (q !== r && hypot(q.pts.at(j)[0]-x, q.pts.at(j)[1]-z) < .6) {
        assert.ok(abs(q.ys.at(j)-Y.at(k)) < .2, `${name} step ${q.ys.at(j)-Y.at(k)} at ${x},${z}`);
        joints++;
      }
      if (streets.some(s => [0, -1].some(j => hypot(s.pts.at(j)[0]-x, s.pts.at(j)[1]-z) < .6))) {
        assert.ok(abs(terrainY(x, z)-Y.at(k)) < .5, `${name} end ${Y.at(k)-terrainY(x, z)} above the street at ${x},${z}`);
        ends++;
      }
    }
    // Transverse streets: at grade or with room for a car.
    for (let i = 1; i < P.length; i++) for (const s of streets) for (let j = 1; j < s.pts.length; j++) {
      const [ax, az] = P[i-1], dx = P[i][0]-ax, dz = P[i][1]-az, [bx, bz] = s.pts[j-1], ex = s.pts[j][0]-bx, ez = s.pts[j][1]-bz, det = dx*ez-dz*ex;
      if (abs(det) < .3*hypot(dx, dz)*hypot(ex, ez)) continue;
      const u = ((bx-ax)*ez-(bz-az)*ex)/det, v = ((bx-ax)*dz-(bz-az)*dx)/det;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const x = ax+u*dx, z = az+u*dz, gap = Y[i-1]+(Y[i]-Y[i-1])*u-terrainY(x, z);
      if (gap < .5) continue;
      crossings++;
      lowest = min(lowest, gap);
      assert.ok(gap > 3.9, `${name} gap ${gap.toFixed(2)} at ${x.toFixed()},${z.toFixed()}`);
    }
  }
}
assert.deepEqual([...viaductControls.keys()].filter(k => !met.has(k)), [], 'Decks outside every site');
console.log(`Viaduct ends ${approachSites.length} sites, ${decks} decks, ${joints} joints, ${ends} street ends, ${crossings} crossings, lowest ${lowest.toFixed(2)} m`);
