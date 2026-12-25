// Things that move in the street: banners in the wind, steam over winter stalls, walkers startled by a low pass of the sky suit.
// Wakes behind the Han boats and the suit are drawn by public/app-ext/vehicle-fx.js, not here.
// Run: node tests/street-motion.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FLUTTER, flutter } from '../public/props-ext/banner-boards.js';
import { PUFFS, STEAM } from '../public/props-ext/winter-stalls.js';
import { SWAY_U, SWAY_K } from '../src/tree-wind.js';

const read = f => readFileSync(f, 'utf8');
const streamer = read('src/streamer.js');

// 1. The wind of the street trees reaches modules outside the bundle.
assert.match(streamer, /\n    sway: SWAY_U,\n/);
assert.ok(SWAY_U.uWind.value.length === 2 && 'value' in SWAY_U.uSwayT);

// 2. Banners. The patch lands once in each chunk of the Lambert vertex shader.
const lambert = flutter(THREE.ShaderLib.lambert.vertexShader);
for (const part of FLUTTER) assert.equal(lambert.split(part).length, 2);
const [head, normal, move] = FLUTTER;
assert.ok(head.includes('uniform vec2 uWind;uniform float uSwayT;') && !/texture\w*\(/.test(head));
assert.equal(move, '#ifdef USE_INSTANCING\ntransformed.z=clothD/length(instanceMatrix[2].xyz);\n#endif', 'depth stays in metres whatever the atlas cell');
assert.ok(normal.includes('objectNormal=vec3(-clothS*length(instanceMatrix[0].xyz),0.,length(instanceMatrix[2].xyz));'));
// The same arithmetic as the shader, with its constants read from the text.
const num = re => { const m = re.exec(head); assert.ok(m, 'review the banner term: ' + re); return m.slice(1).map(Number); };
const [ripple, least, most] = num(/float k=6\.2832\*clamp\(wl\/([\d.]+),([\d.]+),([\d.]+)\)/);
const [cap, perPush, perGust] = num(/amp=min\(([\d.]+),([\d.]+)\*abs\(push\)\+([\d.]+)\*gust\)/);
const [pace0, pace1] = num(/uSwayT\*\(([\d.]+)\+([\d.]+)\*sqrt\(gust\)\)/);
const [belly, perBelly, sag] = num(/float d=sign\(push\)\*min\(([\d.]+),([\d.]+)\*abs\(push\)\)\+face\*\(([\d.]+)\+amp\*/);
assert.ok(head.includes('face=az.x+az.z*1.618<0.?-1.:1.') && head.includes('run=dot(w,ax)<0.?-1.:1.') && head.includes('env=cos(x*3.14159)'));
assert.ok(head.includes('abs(dot(im[3].xyz,ax))/wl*1.3+im[3].y*3.1+v*.9'), 'the phase is the same for both faces');
const cloth = (x, v, { pos, yaw, width, cell }, wind, t) => {
  const ax = [Math.cos(yaw) * width, -Math.sin(yaw) * width], az = [Math.sin(yaw), Math.cos(yaw)];
  const push = wind[0] * az[0] + wind[1] * az[1], gust = Math.hypot(...wind), run = wind[0] * ax[0] + wind[1] * ax[1] < 0 ? -1 : 1, face = az[0] + az[1] * 1.618 < 0 ? -1 : 1;
  const k = 6.2832 * Math.min(most, Math.max(least, width / ripple)), env = Math.cos(x * 3.14159), amp = Math.min(cap, perPush * Math.abs(push) + perGust * gust);
  const ph = k * x * run - t * (pace0 + pace1 * Math.sqrt(gust)) + Math.abs(pos[0] * ax[0] + pos[2] * ax[1]) / width * 1.3 + pos[1] * 3.1 + v * .9;
  const d = Math.sign(push) * Math.min(belly, perBelly * Math.abs(push)) + face * (sag + amp * (.6 * Math.sin(ph) + .4 * Math.sin(1.9 * ph + 1.3)));
  // world offset along the face normal, and where on the banner this vertex sits
  return { out: [az[0] * env * d, az[1] * env * d], at: [pos[0] + ax[0] * x, pos[2] + ax[1] * x], cell };
};
const speed = v => SWAY_K * v * v;
let deepest = 0;
for (const yaw of [0, .7, 2.2, 4]) for (const v of [0, 3.6, 8, 20]) for (const from of [0, 1.1, 2.9, 4.6]) {
  const wind = [Math.cos(from) * speed(v), Math.sin(from) * speed(v)], n = [Math.sin(yaw), Math.cos(yaw)];
  // the two faces of one banner: 1 cm to either side, the back one turned around
  const front = { pos: [10 + n[0] * .01, 3, 20 + n[1] * .01], yaw, width: 5.6, cell: 1 }, back = { pos: [10 - n[0] * .01, 3, 20 - n[1] * .01], yaw: yaw + Math.PI, width: 5.6, cell: 20 };
  for (const t of [0, .37, 4.1]) for (const x of [-.5, -.31, 0, .18, .5]) for (const row of [0, .5, 1]) {
    const a = cloth(x, row, front, wind, t), b = cloth(-x, row, back, wind, t);
    assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < .03, 'the same point of the cloth');
    assert.ok(Math.hypot(a.out[0] - b.out[0], a.out[1] - b.out[1]) < 1e-6, 'both faces move together');
    const depth = Math.hypot(...a.out);
    if (Math.abs(x) === .5) assert.ok(depth < 1e-5, 'tied at both ends');
    if (!v) assert.ok(Math.abs(depth - sag * Math.cos(x * 3.14159)) < 1e-6, 'no wind: only the sag');
    assert.ok(depth <= sag + belly + cap + 1e-9);
    deepest = Math.max(deepest, depth);
  }
}
assert.ok(deepest > .15 && sag === .04 && cap <= .15 && belly <= .1, 'a gale moves a banner by ' + deepest.toFixed(2) + ' m');
assert.ok(pace0 + pace1 * Math.sqrt(speed(3.6)) < 2 * Math.PI * 2 && pace0 + pace1 * Math.sqrt(speed(20)) < 2 * Math.PI * 5, 'ripples pass slower than five a second');
const boards = read('public/props-ext/banner-boards.js');
assert.match(boards, /new THREE\.PlaneGeometry\(1, 1, 24, 2\)/, 'three ripples need more than eight segments');
// The street light (prop-wear.js streetLit) wraps the material afterwards and calls this patch first.
assert.ok(boards.indexOf('s.vertexShader = flutter(s.vertexShader);') > 0 && boards.indexOf('s.vertexShader = flutter(s.vertexShader);') < boards.indexOf('streetLit(mat);'));

// 3. Steam over the stalls: one batch, driven by the shared clock and wind, nothing written per frame.
const [steamV, steamF] = STEAM, stalls = read('public/props-ext/winter-stalls.js');
assert.equal(PUFFS, 5);
assert.ok(steamV.includes('uniform float uSwayT,uNight;uniform vec2 uWind;attribute float aPuff;') && !/texture\w*\(/.test(steamV + steamF));
assert.ok(steamV.includes('vA=smoothstep(0.,.15,ph)*pow(1.-ph,1.5);'), 'a ball starts and ends clear');
assert.match(stalls, /uniforms: \{ uSwayT: sway\.uSwayT, uWind: sway\.uWind, uNight: night \}/);
assert.match(stalls, /transparent: true, depthWrite: false,/);
assert.match(stalls, /new steam\.instanceMatrix\.constructor\(puff, 1\)/, 'the module namespace has no InstancedBufferAttribute');
assert.ok(!/steam[^\n]*onBeforeRender|setInterval\([^)]*steam/.test(stalls));
// The snack stalls come first in the instance list and the pojangmacha tents follow: steam only over the stalls.
assert.match(stalls, /if \(steam\) for \(let j = 0; j < PUFFS; j\+\+\) steam\.setMatrixAt\(n \* PUFFS \+ j, o3\.matrix\);/);
assert.match(stalls, /\n    hot = n; \/\/ the tents follow in the same list\n/);
assert.match(stalls, /steam\.count = hot \* PUFFS;/);
assert.ok(stalls.indexOf('hot = n;') < stalls.indexOf('pochaSpots(st, nP)'), 'counted before the tents are added');
const phases = Array.from({ length: PUFFS }, (_, j) => (j < 3 ? 0 : 1) + (j < 3 ? j / 3 : (j - 3) / 2 + .08) * .999);
assert.deepEqual(phases.map(p => p < .9995), [true, true, true, false, false], 'three over the pot, two over the plate');
assert.equal(new Set(phases.map(p => (p % 1).toFixed(2))).size, PUFFS, 'no two balls rise together');

// 4. A low, fast pass startles the walkers beside it: the half step and the look of the personal space rule.
const npc = read('public/npc/npc.js');
assert.match(npc, /const skim = st\?\.mode === 'fly' && alt < 7 && !!st\.flyVel && hy\(st\.flyVel\.x, st\.flyVel\.z\) > 12;/);
assert.match(npc, /if \(skim && canStop\(a\) && !\(a\.spT > simT - 8\) && !a\.sit && !a\.st && !a\.kdT && !\(a\.wt > 99\)\) \{\n        const near = hy\(a\.x - px, a\.z - pz\);\n        if \(near < 9\) \{ a\.spX = \(a\.x - px\) \/ max\(near, \.05\); a\.spZ = \(a\.z - pz\) \/ max\(near, \.05\); a\.spT = simT \+ \.65; a\.bkT = simT; a\.wt = max\(a\.wt \|\| 0, 1\.6\); \}/);
// The step and the look it borrows are still there.
assert.ok(npc.includes('else if (a.spT > simT && !a.sit) {') && npc.includes('} else if (a.fr > simT - 5 || a.bkT > simT - 2) {'));
// A faster pass also makes people further off glance (street-events.js 'pass', from flight-feel.js). A glance returns no move
// from street-reacts.js, so the step aside still runs in the same frame.
assert.match(read('public/app-ext/flight-feel.js'), /if \(hv > 25 && f\.h < 40 && t - past > \.4\) \{ past = t; tell\('pass',/);
assert.match(read('public/npc/street-reacts.js'), /case 'glance': if \(R\.t > R\.wait \+ R\.dur\) finish\(a\); return null;/);
assert.ok(npc.indexOf('const re = kr || rw || a.ab ? null : reacts.step(a, dt, g, tx, tz);') < npc.indexOf('else if (a.spT > simT && !a.sit) {'));

console.log(`[PASS] street motion: banners up to ${deepest.toFixed(2)} m, ${PUFFS} steam balls a snack stall and none for a tent, startle step`);
