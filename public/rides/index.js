// Rides that move, out of the bundle. This small part only measures the way to Magic Island in Seokchon Lake and to Everland and fetches the rest when near.
export const ISLAND = [10754.93, 6359.88], EVERLAND = [37.2918, 127.2021], SEE = 900;
const PARKS = [
  { at: () => ISLAND, see: SEE, name: 'rides', open: ctx => import('./magic-island.js').then(m => m.createIsland(ctx)) },
  // Everland and Caribbean Bay lie outside the city, so their place is worked out from the origin of the map
  { at: () => { const o = globalThis.__game?.manifest?.origin; return o && [(EVERLAND[1] - o.lon) * o.kx, (o.lat - EVERLAND[0]) * o.kz]; }, see: 1100, name: 'everland', open: ctx => import('./everland/index.js').then(m => m.createEverland(ctx)) },
];
export function createRides(ctx) {
  const parks = PARKS.map(p => ({ ...p, live: null, asked: false, place: null })); let gone = false;
  return {
    get live() { return parks[0].live; }, get parks() { return parks; },
    update(dt, P, tod) {
      if (!P) return;
      for (const p of parks) {
        const at = p.place ||= p.at(); if (!at) continue; const d = Math.hypot(P.x - at[0], P.z - at[1]);
        if (d < p.see && !p.asked) { p.asked = true; p.open(ctx).then(r => { if (gone) return r.dispose(); p.live = r; if (globalThis.__game) globalThis.__game[p.name] = r; }).catch(e => { console.warn('[rides]', e); }); }
        p.live?.update(dt, P, tod, d < p.see * 1.15);
      }
    },
    dispose() { gone = true; for (const p of parks) { p.live?.dispose(); p.live = null; } },
  };
}
