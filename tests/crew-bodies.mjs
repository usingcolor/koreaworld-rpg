// 구급대원, 소방대원, 경찰의 몸을 못 만들 때(거리의 사람이 가득 찼거나 파일을 놓쳤을 때): 인형을 대신 세우지 않고, 일은 시작하고, 몸은 되는 대로 나타난다.
// When the crowd has no room for a medic: no dummy stands in, the work starts anyway, and the proper body appears as soon as there is one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createCrew } from '../public/traffic-ext/emergency-crew.js';
import { loadPerson, releaseCitizen } from '../public/npc/citizen-double.js';

const wait = ms => new Promise(ok => setTimeout(ok, ms)), dress = () => ({ profile: { body: 'm' }, opts: {} });
let asked = 0, full = 2; const made = [];
globalThis.__game = { avatar: { makeDouble: async () => { asked++; if (asked <= full) return null; const d = { obj: new THREE.Group(), step() {}, dispose() { d.gone = true; } }; d.obj.name = 'person'; made.push(d); return d; } } };
const meshes = o => { let n = 0; o.traverse(m => { if (m.isMesh) n++; }); return n; };
{
  const scene = new THREE.Scene(), crew = createCrew({ THREE, scene, surf: () => 0, ground: () => 0, agents: [], coll: null }), m = crew.add({ id: 'medic', dress, x: 1, z: 2 });
  await wait(50); assert.ok(m.ready, 'the work does not wait'); assert.equal(asked, 1); assert.equal(meshes(m.o), 0, 'no dummy'); assert.equal(m.n.d, undefined);
  await wait(4900); assert.equal(asked, 3); assert.ok(m.n.d && m.o.children.includes(m.n.d.obj), 'the body appears on its own'); assert.equal(m.n.failed, false);
  crew.dispose(); assert.ok(made[0].gone); assert.equal(scene.children.length, 0);
}
{ // somebody who has left is not asked for again, and those who do not have to be there still fail at once
  asked = 0; full = 99; const a = { o: new THREE.Group(), keep: true }, b = { o: new THREE.Group() }; await Promise.all([loadPerson(a, dress), loadPerson(b, dress)]);
  assert.equal(a.failed, false); assert.equal(b.failed, true); releaseCitizen(a); const n = asked; await wait(1700); assert.equal(asked, n);
}
assert.ok(!/(?:Cylinder|Sphere)Geometry/.test(fs.readFileSync('public/traffic-ext/emergency-crew.js', 'utf8')), 'no figure of cylinders and balls');
console.log('crew bodies ok: no dummies, late bodies appear'); process.exit(0);
