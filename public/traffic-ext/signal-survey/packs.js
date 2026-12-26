// The tiles around the player: loaded when a street graph outside Seoul is about to be built, a few kept.
import { decodeSignals, TILE } from './codec.js';

const KEEP = 6;       // tiles in memory. A graph reaches 1.7 km, so four can be in use at a corner
const REACH = 2600;   // the graph and the way to the next one
const PATIENCE = 2500; // a slow line does not hold the cars back longer (ms). The estimate serves until the next graph

// get(file): ArrayBuffer or JSON of public/data/regional-signals, null when it cannot be had
export function createSignalPacks(get, now = () => performance.now()) {
  const tiles = new Map(); // id: { t, data, settled }
  let index = null, asked = null;
  const list = () => asked ||= Promise.resolve(get('index.json')).then(j => { index = new Set(j?.tiles || []); }, () => { index = new Set(); asked = null; });
  const load = id => {
    const e = { t: now(), data: null, settled: false };
    tiles.set(id, e);
    list().then(() => index.has(id) ? get(id + '.bin') : null).then(b => { if (b) e.data = decodeSignals(id, b); }).catch(() => {}).then(() => { e.settled = true; });
    return e;
  };
  const around = (x, z, r) => {
    const out = [], c = v => Math.floor(v / TILE);
    for (let i = c(x - r); i <= c(x + r); i++) for (let j = c(z - r); j <= c(z + r); j++) out.push(i + '_' + j);
    return out;
  };
  return {
    // Asks for the tiles of a place. False while they are on their way, for PATIENCE at most.
    ready(x, z) {
      let ok = true;
      for (const id of around(x, z, REACH)) {
        const e = tiles.get(id) || load(id);
        tiles.delete(id); tiles.set(id, e); // last used
        if (!e.settled && now() - e.t < PATIENCE) ok = false;
      }
      while (tiles.size > KEEP) tiles.delete(tiles.keys().next().value);
      return ok;
    },
    junctions(x, z, r) {
      const out = [];
      for (const id of around(x, z, r)) for (const J of tiles.get(id)?.data?.junctions || []) if (Math.abs(J.x - x) <= r && Math.abs(J.z - z) <= r) out.push(J);
      return out;
    },
    empty: (x, z) => !!tiles.get(Math.floor(x / TILE) + '_' + Math.floor(z / TILE))?.data?.empty(x, z),
    get size() { return tiles.size; },
  };
}
