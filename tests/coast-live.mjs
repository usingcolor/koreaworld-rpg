// Exercise the real worker's messages, a stale arrival, DEM refinement,
// a new collider, a metro journey and a second visit to the west coast.
import assert from 'node:assert/strict';
import { Worker as Thread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import * as THREE from '../src/three-ns.js';
import { ChunkCollider } from '../src/streamer.js';
import { createCoast } from '../public/coast/index.js';

if (parentPort) {
  globalThis.self = globalThis;
  globalThis.postMessage = (out, move) => parentPort.postMessage(out, move);
  await import(workerData);
  parentPort.on('message', data => self.onmessage({data}));
} else {
  let built = 0, sent = 0, hold = true, tidied = 0, kit, job;
  const pending = [];
  globalThis.Worker = class {
    constructor(url) {
      assert.match(String(url), /aside-worker\.js$/);
      job = new Thread(new URL(import.meta.url), { workerData: String(url) });
      job.on('message', data => {
        assert.equal(data.error, undefined);
        const wake = () => { built++; this.onmessage({data}); };
        if (hold) pending.push(wake); else wake();
      });
    }
    postMessage(m, move) { sent++; job.postMessage(m, move); }
    terminate() { job.terminate(); }
  };
  const scene = new THREE.Scene(), watched = new Set();
  scene.addEventListener('childadded', ({child: m}) => {
    watched.add(m);
    for (const obj of [m.geometry,m.material]) obj.addEventListener('dispose', () => tidied++);
    assert.ok(m.name.startsWith('coast-') && m.material.vertexColors && !m.material.map);
    const g=m.geometry, {position,normal,color}=g.attributes;
    assert.ok(!g.attributes.uv && g.index.count/3 < 13000);
    assert.ok(position.array.every(Number.isFinite) && Number.isFinite(g.boundingSphere.radius));
    assert.ok(normal.array instanceof Int8Array && color.array instanceof Uint8Array);
    assert.ok(normal.normalized && color.normalized && normal.count===position.count && color.count===position.count);
  });
  const origin=JSON.parse(readFileSync(new URL('../public/chunks/manifest.json',import.meta.url))).origin;
  const pos=new THREE.Vector3();
  let level=2.6, ready=false;
  const g=globalThis.__game={ st:{pos,mode:'walk',onGround:true}, scene, heightAt:()=>level,
    streamer:{collider:new ChunkCollider(),groundReady:()=>ready},manifest:{origin} };
  const sceneryKit=new URL('../src/props/scenery-kit.js',import.meta.url);
  const tick=()=>scene.userData.nearby.step(.8,pos);
  const go=(a,b)=>{pos.set((b-origin.lon)*origin.kx,level,(origin.lat-a)*origin.kz);tick();};
  const until=async fn=>{
    for(let i=0; i<2000&&!fn(); i++) {tick(); await wait(6);}
    assert.ok(fn(),'coast did not settle');
  };
  const empty=(c=g.streamer.collider)=>{
    assert.equal(c.extra.length,0);
    assert.equal(c.solids?.list.length || 0,0);
  };
  function gone() {
    empty();
    assert.equal(scene.children.length,0);
    assert.equal(tidied,watched.size*2);
  }
  try {
    kit=createCoast({THREE,sceneryKit},scene);
    for (let i=0;i<120;i++) tick();
    assert.equal(job,undefined);
    const lighthouse=()=>go(37.34563,126.68747);
    lighthouse();
    await wait(15);
    assert.equal(sent,0);
    ready=true;
    await until(()=>pending.length===1);
    go(37.5665,126.978);
    hold=false;
    pending.pop()();
    await wait(2);
    gone();
    assert.equal(watched.size,0,'a departed visit must never install geometry');
    lighthouse();
    await until(()=>scene.children.length===1);
    const first=scene.children[0], old=g.streamer.collider;
    assert.equal(first.name,'coast-oido');
    const fires=sent;
    for(let i=0;i<90;i++) tick();
    // Hysteresis keeps one copy through a reversal at the visibility edge.
    pos.x+=625; tick(); pos.x-=40; tick(); lighthouse();
    assert.equal(scene.children[0],first);
    assert.equal(sent,fires);
    level=4.5;
    await until(()=>scene.children[0]!==first);
    assert.ok(Math.abs(scene.children[0].position.y-first.position.y-1.9)<.001);
    assert.equal(tidied,2);
    g.streamer.collider=new ChunkCollider();
    await until(()=>g.streamer.collider.solids?.list.length===1);
    empty(old);
    go(37.3405024,126.6880488);
    await until(()=>scene.children.length===2);
    assert.equal(g.streamer.collider.solids.list.length,2);
    const owner=g.streamer.collider, remove=owner.removeExtra;
    let scans=0;
    owner.removeExtra=function(walls){ scans++; remove.call(this,walls); };
    g.st.metro={}; tick(); gone();
    assert.equal(scans,1,'one removal pass for all shore walls on this collider');
    go(37.33553,126.69096); gone();
    g.st.metro=null; tick();
    await until(()=>scene.children.some(m=>m.name==='coast-museum'));
    go(37.312811,126.609269);
    await until(()=>scene.children.length===1 && scene.children[0].name==='coast-sihwa' && built===sent);
    assert.equal(owner.extra.length,38);
    assert.equal(owner.solids.list.length,1);
    g.st.metro={}; tick(); gone();
    g.st.metro=null;
    go(37.471793,126.595781);
    await until(()=>scene.children.some(m=>m.name==='coast-wolmi') && built===sent);
    assert.ok(!scene.children.some(m=>/oido|oasis|museum|sihwa/.test(m.name)));
    assert.equal(g.streamer.collider.solids.list.length,1);
    for (const [a,b] of [[37.4769392,126.6114356],[37.4766217,126.6018494],[37.4722243,126.5989266],[37.471897,126.6047035]]) {
      go(a,b);
      await until(()=>scene.children.some(m=>m.name.startsWith('coast-line')) && built===sent);
    }
    go(35.1577,129.0592); gone();
    lighthouse();
    await until(()=>scene.children.length===1);
    kit.dispose(); kit.dispose();
    gone();
    assert.ok(!scene.userData.nearby);
    console.log('Coast worker passed', { built, visits:watched.size, tidied });
  } finally {
    kit?.dispose();
    await job?.terminate();
    delete globalThis.__game;
    delete globalThis.Worker;
  }
}
