// Real buildings farther out while the player looks over the city from the air, on computers that have time to spare.
// Smooth play comes first (player's choice, 2026-12-25): nothing widens before the full picture has held its pace for ten
// seconds, and the first time it does not, the usual circle is back and the next try waits longer each time.
// Off until it is wanted: ?far=1 switches it on. It adds far more triangles than a change may (CLAUDE.md, section 4).

// Metres and tiles, as in UI.lods of src/streamer.js. Counted over Gangnam at 260 m: 124 tiles instead of 48, 0.7 million
// triangles and 80 MB of buffers more.
export const FAR = { nearR: 1500, midR: 3200, evictR: 3900, cap: 260 };
const UP = 90, DOWN = 50, FAST = 60, CALM = 10, WAIT = 60, LONGEST = 960;

// Once a second. height: metres above the ground, speed: m/s, roomy: the full picture is drawn and holds its pace.
// Returns 'far', 'keep' (too fast to fetch more, but what is there stays) or '' for the usual circle.
export function farRule() {
  let on = false, calm = 0, wait = WAIT, rest = 0;
  return (height, speed, roomy) => {
    if (rest > 0) rest--;
    if (on && !roomy) { on = false; calm = 0; rest = wait; wait = Math.min(LONGEST, wait * 2); }
    if (on && height < DOWN) { on = false; calm = 0; }
    calm = roomy && height > UP && speed < FAST ? calm + 1 : on ? calm : 0;
    if (!on && calm >= CALM && !rest) on = true;
    return !on ? '' : speed < FAST ? 'far' : 'keep';
  };
}

export function createFarCity(city, { handheld }) {
  const on = new URLSearchParams(globalThis.location?.search || '').get('far') === '1';
  if (!on || handheld || !city?.setReach) return () => {};
  const rule = farRule();
  let next = 0, x = 0, z = 0, at = 0, now = '', smooth = true;
  // Every picture. time in ms.
  return (camera, time, full) => {
    smooth &&= full;
    if (time < next) return;
    const e = camera.matrixWorld.elements, speed = at ? Math.hypot(e[12] - x, e[14] - z) / Math.max(.1, (time - at) / 1e3) : 0;
    next = time + 1e3; at = time; x = e[12]; z = e[14];
    // Without the store on the graphics card every tile is a draw of its own.
    const want = globalThis.__koopCull ? rule(e[13] - (city.terrainHeightAt?.(x, z) || 0), speed, smooth) : '';
    smooth = true;
    // A quality picked meanwhile starts from its own circle again.
    if (want === now && !!want === !!city.circle.base) return;
    now = want;
    city.setReach(want === 'far' ? FAR : want ? { evictR: FAR.evictR, cap: FAR.cap } : null);
  };
}
