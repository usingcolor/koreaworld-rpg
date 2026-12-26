// Decode the affected regional cells with the shipped buildings and roads.
// An address can cover more than one building. In particular keep the lower
// floor of the Park station and the small building south of Oido Museum.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createKoreaStreamer } from '../src/korea-stream.js';
import { decodeChunk } from '../src/chunk-decode.js';

const asset = name => readFileSync(new URL('../public/'+name,import.meta.url));
const saved = globalThis.fetch;
globalThis.fetch = async file => {
  if (!/^https?:/.test(file)) {
    try { return new Response(asset(file)); } catch {}
  }
  return new Response(null,{ status:404 });
};
try {
  const manifest=JSON.parse(asset('chunks/manifest.json'));
  const kr=createKoreaStreamer({manifest,assetUrl:x=>x});
  await kr.readyP;
  const {lat,lon,kx,kz}=manifest.origin;
  const cache=new Map();
  async function buildings(tx,tz) {
    const key=tx+','+tz;
    if (!cache.has(key)) {
      const {raw}=await kr.buildChunk(tx,tz);
      const ch=decodeChunk(raw);
      assert.ok(ch.buildings.length>0 && ch.roads.length>0, 'missing cell '+key);
      cache.set(key,ch.buildings.map(({pts,h})=>{
        let x=0,z=0;
        for(let i=0;i<pts.length;i+=2) { x+=pts[i]; z+=pts[i+1]; }
        return {x:x*2/pts.length,z:z*2/pts.length,h};
      }));
    }
    return cache.get(key);
  }
  for (const [tx,tz,x,z] of [
    [-52,49,-25635.55,24505.98],[-52,49,-25630.69,24512.82],
    [-52,50,-25592.52,25075.58],[-64,20,-31882.91,10100.4],[-66,20,-32884.1,10022.3],
    [-67,19,-33423.6,9890.2],[-68,21,-33578.2,10665.4],
  ]) {
    assert.ok(!(await buildings(tx,tz)).some(b=>Math.hypot(b.x-x,b.z-z)<.25), 'old shore box at '+x+','+z);
  }
  assert.ok((await buildings(-66,20)).some(b=>b.h===17.5 && Math.hypot(b.x+32809.33,b.z-10019.38)<.25));
  const x=(126.691168483-lon)*kx,z=(lat-37.335043903)*kz;
  assert.ok((await buildings(Math.floor(x/500),Math.floor(z/500))).some(b=>b.h===5.5 && Math.hypot(b.x-x,b.z-z)<.25));
  console.log('Coastal replacement footprints passed',cache.size,'cells');
} finally { globalThis.fetch=saved; }
