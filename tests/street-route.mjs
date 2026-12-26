// The way along the streets to a place chosen on the map (public/nav/street-graph.js): real Seoul roads and small made up ones.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { streetGraph, findWay, along } from '../public/nav/street-graph.js';
import { routeRounds } from '../public/nav/street-roundabouts.js';
import { ringLine } from '../public/structs/roundabouts/ring.js';

const read = f => JSON.parse(fs.readFileSync(new URL('../public/' + f, import.meta.url)));
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);

// A square block of 100 m sides. The south side is one way to the east.
{
  const roads = [[4, 6, 0, 0, 100, 0], [4, 6, 100, 0, 100, -100], [4, 6, 100, -100, 0, -100], [4, 6, 0, -100, 0, 0]];
  const G = streetGraph([{ roads, ow: '1000' }]);
  near(findWay(G, [10, 0], [90, 0], { mode: 'drive' }).len, 80, 2);
  near(findWay(G, [90, 0], [10, 0], { mode: 'walk' }).len, 80, 2);
  near(findWay(G, [90, 0], [10, 0], { mode: 'drive' }).len, 320, 4);
  const w = findWay(G, [10, 0], [100, -50], { mode: 'drive' }), at = along(w, 60, 3, 1);
  near(at.off, 3, .5); near(at.left, w.len - 50, 2);
}
// Nobody walks along a motorway, and a place without a road has no way.
{
  const G = streetGraph([{ roads: [[0, 20, 0, 0, 1000, 0]] }]);
  assert.ok(findWay(G, [0, 0], [1000, 0], { mode: 'drive' }));
  const w = findWay(G, [0, 0], [1000, 0], { mode: 'walk' });
  assert.ok(!w || w.len < 1, 'on foot along a motorway');
}

// The local chunk has the ring, the raw pack and the long-distance atlas still cross its island.
{
  const r = { x: 3999, z: 5000, inner: 9, outer: 15, start: .7, lanes: 1, c: 2 };
  const raw = [2, 8, 3959, 5000, 4039, 5000], atlas = Float32Array.from(raw);
  const ring = Float32Array.from([r.c, 6, ...ringLine(r)]);
  const base = [{ roads: [atlas], reach: 600, regional: true }, { roads: [raw], reach: 25, regional: true }];
  assert.equal(routeRounds(base, []), base, 'missing survey keeps the old inputs');
  const regional = { roads: [ring, ring], regional: true };
  const combined = routeRounds([...base, regional], [r]);
  assert.equal(combined[0].roads.length, 1);
  assert.equal(combined[0].roads[0], ring, 'reuse the streamed polygon');
  assert.equal(combined[0].ow, '1');
  assert.deepEqual(Array.from(atlas), raw, 'atlas is unchanged');
  for (const sets of [combined, routeRounds(base, [r])]) {
    const g = streetGraph(sets);
    for (const [a, b] of [[3959, 4039], [4039, 3959]]) {
      const q = findWay(g, [a, 5000], [b, 5000], { mode: 'drive' });
      assert.ok(q && q.end < .1 && q.len > 88);
      const arc = q.pts.filter(([x,z]) => Math.hypot(x-r.x, z-r.z) < 13);
      assert.ok(arc.length > 3);
      for (let j = 1; j < arc.length; j++) {
        const [x,z] = arc[j-1], [u,v] = arc[j];
        assert.ok((x-r.x)*(v-r.z) < (z-r.z)*(u-r.x), 'anticlockwise');
        assert.ok(Math.hypot((x+u)/2-r.x, (z+v)/2-r.z) > r.inner, 'outside the island');
      }
    }
  }
  for (const flags of [1, 64, 50]) {
    const held = { roads: [Object.assign([...raw], { flags })], regional: true };
    assert.deepEqual(routeRounds([held], [r]), [held], 'other levels keep their lines');
  }
}

// Two arm points both snap onto a small ring. The atlas also has a loose end nearby.
{
  const r = { x: 0, z: 0, inner: 5, outer: 11, start: 5.42, lanes: 1, c: 3 };
  const arms = [[3, 8, 0, 0, -64, -48], [3, 8, 54, -72, -6.5, -6.5, -7, -4.5, 0, 0]];
  const atlas = { roads: [[3, 8, 22, 0, 900, 0]], reach: 600, regional: true };
  const a = [-20, -15], b = [10, -24];
  for (const extra of [[], [atlas]]) {
    const g = streetGraph(routeRounds([...extra, { roads: arms, reach: 25, regional: true }], [r]));
    const q = findWay(g, a, b);
    assert.ok(q && q.end < 2 && q.pts.length > 6, 'no reverse shortcut along a snapped arm');
    assert.ok(q.pts.slice(1, -1).every(([x, z]) => Math.hypot(x, z) < r.outer), 'loose end stays off the ring');
    assert.ok(findWay(g, b, a).len < q.len && findWay(g, a, b, { mode: 'walk' }).len < q.len);
    if (extra.length) assert.ok(findWay(g, a, [51, 0]).end < 1, 'the branch is still reachable');
  }
}

const m = read('chunks/manifest.json'), l = read('data/road-links.json'), s = read('data/side-roads.json'), t = read('data/tunnel-roads.json'), a = read('data/korea-atlas.json');
const G = streetGraph([{ roads: m.mapRoads, ow: m.mapOW }, { roads: t }, l.roads && { roads: l.roads, ow: l.ow }, { roads: s.roads, ow: s.ow }, { roads: a.roads, reach: 600 }].filter(Boolean));
const at = (lat, lon) => [(lon - m.origin.lon) * m.origin.kx, -(lat - m.origin.lat) * m.origin.kz];
const spots = { snu: at(37.4812, 126.9527), gangnam: at(37.4979, 127.0276), hongdae: at(37.5563, 126.9236), city: at(37.5665, 126.978), busan: at(35.1577, 129.0592) };
for (const [from, to, most] of [['snu', 'gangnam', 1.7], ['snu', 'hongdae', 1.7], ['hongdae', 'city', 1.8], ['snu', 'busan', 1.6]]) for (const mode of ['drive', 'walk']) {
  if (to === 'busan' && mode === 'walk') continue;
  const p = spots[from], q = spots[to], w = findWay(G, p, q, { mode }), straight = Math.hypot(p[0] - q[0], p[1] - q[1]);
  assert.ok(w, `${from} to ${to} (${mode})`);
  assert.ok(w.len > straight * .95 && w.len < straight * most, `${from} to ${to} (${mode}): ${Math.round(w.len)} m, straight ${Math.round(straight)} m`);
  assert.ok(w.end < 1500, 'the line ends at the place');
}
console.log('street route ok');
