// 휴대폰 랜드마크 부품 합치기(src/landmarks/merge-glb.js): 같은 셰이더 부품만 한 메시로, 위치,부품 값은 그대로
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeLandmarkGlb, mergeReady } from '../src/landmarks/merge-glb.js';
import { facade } from '../src/surface-highlights.js';

assert.ok(mergeReady(), 'shader hooks found');
const g = new THREE.Group(), mats = new Set();
const box = () => { const b = new THREE.BoxGeometry(1, 1, 1); b.clearGroups(); return b; };
const mk = (r, x, f) => { const m = new THREE.MeshStandardMaterial({ roughness: r, metalness: r / 2 }); if (f) m.onBeforeCompile = facade; mats.add(m); const o = new THREE.Mesh(box(), m); o.position.x = x; g.add(o); return o; };
mk(.3, 0); mk(.6, 3, 1); const t = mk(.9, 6); t.scale.x = -1;
const glow = mk(.5, 9); glow.castShadow = true; // 그림자 설정이 다르면 따로 둔다
const before = new THREE.Box3().setFromObject(g);
assert.equal(mergeLandmarkGlb(g, mats), 2);
assert.equal(g.children.length, 2);
const m = g.children.find(o => o.material.name === 'lm-merged');
assert.deepEqual(m.userData.lmParts.length, 3);
assert.ok(new THREE.Box3().setFromObject(g).equals(before), 'same bounds');
// 부품 번호, 뒤집힌 부품은 감기 방향을 바꿈
const L = m.geometry.attributes.lmI.array;
assert.deepEqual([L[0], L[24], L[48]], [0, 1, 2]);
// All three parts still have a coherent normal after reflection and
// rebasing the index buffer, including triangles beyond the first part.
{
  const { index, attributes: { position, normal } } = m.geometry;
  const read = (a, i) => new THREE.Vector3().fromBufferAttribute(a, index.getX(i));
  for (let i = 0; i < index.count; i += 3) {
    const p = read(position, i);
    const n = read(position, i + 1).sub(p).cross(read(position, i + 2).sub(p)).normalize();
    for (let j = i; j < i + 3; j++) assert.ok(n.dot(read(normal, j)) > .99999);
  }
}
const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
m.material.onBeforeCompile(sh);
for (const s of ['lmT[li]', 'lmTe[li]']) assert.ok(THREE.ShaderChunk.uv_vertex.includes('mapTransform') && sh.vertexShader.includes('#include <uv_vertex>') === false || sh.vertexShader.includes(s), s);
for (const s of ['lmP[li].x', 'lmP[li].y', 'emissive * lmE[li]', 'if (lmP[li].z > .5)']) assert.ok(sh.fragmentShader.includes(s), s);
assert.deepEqual(Array.from(sh.uniforms.lmP.value.slice(0, 12)).map(v => +v.toFixed(3)), [.3, .15, 0, 0, .6, .3, 1, 0, .9, .45, 0, 0]);
assert.equal(mats.size, 2);

// A part with fine triangles for near by merges too. The far set of every part comes first, so one shorter draw still shows it whole.
const group = new THREE.Group(), surfaces = new Set();
const part = (emissive = 0) => {
  const item = new THREE.Mesh(box(), new THREE.MeshStandardMaterial({ emissive }));
  surfaces.add(item.material);
  group.add(item);
  return item;
};
const trim = part(), other = part();
Object.assign(trim.userData, { standardCount: 24, detailWithin: 170 });
// A lit part casts no shadow: it joins the wall that does. A picture part takes the plain ones in, and they skip its picture.
trim.castShadow = trim.receiveShadow = other.castShadow = other.receiveShadow = true;
const lamp = part(0xffffff); lamp.material._em = 2; lamp.position.x = 5;
const picture = part(0xffffff), sheet = new THREE.DataTexture(new Uint8Array(4), 1, 1);
Object.assign(picture.material, { map: sheet, emissiveMap: sheet.clone(), _em: 1 }); picture.material.emissiveMap.channel = 1;
picture.castShadow = picture.receiveShadow = true;
picture.geometry.setAttribute('uv1', picture.geometry.attributes.uv.clone());
trim.material.vertexColors = true;
trim.geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(24 * 3).fill(51), 3, true));
assert.equal(mergeLandmarkGlb(group, surfaces), 3);
const [all] = group.children, G = all.geometry, A = G.attributes, row = (a, i) => Array.from({ length: 3 }, (_, k) => a.getComponent(i, k));
assert.equal(group.children.length, 1);
assert.ok(all.castShadow && all.receiveShadow && all.material.map && all.material._em === 2);
assert.deepEqual([all.userData.standardCount, all.userData.detailWithin, G.index.count], [24 + 36 * 3, 170, 36 * 4]);
for (let i = 0; i < G.index.count; i++) assert.equal(A.lmI.getX(G.index.getX(i)), i < 24 ? 0 : i < 132 ? Math.floor((i - 24) / 36) + 1 : 0, 'corner ' + i);
assert.deepEqual(row(A.color, 0).map(v => +v.toFixed(3)), [.2, .2, .2], 'vertex colour kept');
assert.deepEqual(row(A.color, 30), [1, 1, 1], 'white where a part has none');
assert.ok(A.color.array instanceof Uint8Array && A.color.itemSize === 4, 'bytes stay bytes');
assert.ok(A.uv1);
// Short positions on one grid lead back to the places of the parts.
assert.ok(A.position.array instanceof Int16Array);
all.updateMatrix();
for (const [i, x] of [[0, trim.position.x], [48, lamp.position.x]]) {
  const mid = new THREE.Vector3(), q = new THREE.Vector3();
  for (let k = 0; k < 24; k++) mid.add(q.fromBufferAttribute(A.position, i + k).applyMatrix4(all.matrix));
  assert.ok(Math.abs(mid.x / 24 - x) < .001, 'part at its place');
}
const lit = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
all.material.onBeforeCompile(lit);
assert.deepEqual([0, 1, 2, 3].map(k => lit.uniforms.lmP.value[k * 4 + 3]), [1, 1, 1, 0], 'plain parts skip the picture');
assert.deepEqual([0, 1, 2, 3].map(k => lit.uniforms.lmE.value[k * 3]), [0, 0, 1, .5], 'walls stay dark, lights keep their strength');
for (const s of ['mix(sampledDiffuseColor, vec4(1.), lmP[li].w)', 'mix(emissiveColor.rgb, vec3(1.), lmP[li].w)']) assert.ok(lit.fragmentShader.includes(s), s);

// Two pictures, or two distances for the fine triangles, stay apart.
{
  const g = new THREE.Group(), mats = new Set();
  for (const near of [170, 420]) { const o = part(); o.userData = { standardCount: 24, detailWithin: near }; g.add(o); }
  for (let i = 0; i < 2; i++) { const o = part(); o.material.map = new THREE.DataTexture(new Uint8Array(4), 1, 1); g.add(o); }
  assert.equal(mergeLandmarkGlb(g, mats), 2);
  assert.equal(g.children.length, 2);
}
// Parts that other modules find by the name of their material keep it.
{
  const g = new THREE.Group();
  for (const name of ['Plaza_Pave', 'Plaza_Water', 'SquareStone', 'Fountain_Water_Pool', 'Gold_Trim_Ironwork', 'frame', 'windows']) { const o = part(); o.material.name = name; g.add(o); }
  assert.equal(mergeLandmarkGlb(g, new Set()), 1);
  assert.deepEqual(g.children.map(o => o.material.name).slice(0, 5), ['Plaza_Pave', 'Plaza_Water', 'SquareStone', 'Fountain_Water_Pool', 'Gold_Trim_Ironwork']);
}
// Exercise the actual near-model loader. Warming the original scene can link
// programs for materials that are disposed immediately by the merge.
{
  await import('../scripts/lib/world-static.mjs');
  const { localLandmarkFiles } = await import('./helpers/landmark-meshes.mjs');
  const restore = localLandmarkFiles();
  const files = globalThis.fetch;
  globalThis.fetch = async path => {
    const response = await files(path);
    if (path !== 'data/landmarks-meta.json') return response;
    const data = await response.json();
    data.meta = data.meta.filter(m => m.id === 'coex');
    return Response.json(data);
  };
  try {
    const { createLandmarkManager } = await import('../src/landmarks/index.js');
    const { createZeroHitch } = await import('../src/zero-hitch.js');
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const warmed = new Set();
    const renderer = { shadowMap: { enabled: false, never: true }, compileAsync(group) {
      group.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) warmed.add(m); });
    } };
    createZeroHitch({ scene, renderer, camera });
    const lm = createLandmarkManager({ scene, heightAt: () => 12, mergeParts: () => true });
    const site = lm.get('coex');
    await lm.ensureNear(site);
    assert.ok(site.merged > 0 && warmed.size > 0, 'fixture merges several parts');
    assert.ok([...warmed].every(m => site.glbMats.has(m)), 'only linked materials still in use');
    assert.equal(warmed.size, site.glbMats.size);
    lm.dispose();

    const cancelled = createLandmarkManager({ scene, heightAt: () => 12, mergeParts: () => true });
    const other = cancelled.get('coex');
    const released = new Set();
    renderer.compileAsync = group => {
      group.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) {
        released.add(m);
        m.addEventListener('dispose', () => released.delete(m));
      } });
      assert.ok(released.size > 0);
      cancelled.dispose();
    };
    await cancelled.ensureNear(other);
    assert.equal(released.size, 0, 'cancelled load releases the merged materials');
    assert.ok(!other.nearLoaded && !other.nearObj?.parent && !scene.children.length);
  } finally { restore(); }
}
console.log('landmark merge ok');
