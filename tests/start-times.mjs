// Step times of the start (public/app-ext/start-times.js, ?times=1). No browser. node tests/start-times.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { builds, calls, steps, watch } from '../public/app-ext/start-times.js';

let t = 0; const on = new Set();
const w = watch([['a', () => on.has('a')], ['b', () => on.has('b')], ['c', () => { throw Error('not there yet'); }]], () => t);
t = 100; w.frame(); assert.equal(w.look(), false);
t = 900; w.frame(); on.add('b'); w.look(); // steps may end in another order
t = 950; w.frame(); on.add('a'); w.look();
assert.deepEqual(w.rows.map(r => [r.at, r.gap]), [[950, 50], [900, 800], [0, 0]]);
assert.ok(steps.length > 5 && steps.every(([, done]) => { try { return !done(); } catch { return true; } }), 'a step counts as done on an empty page');

{ // Time inside graphics calls is counted by name, and results and errors pass through.
  let at = 0;
  const proto = { ask(n) { at += n; return n * 2; }, fail() { throw Error('lost'); }, quick() {} }, c = calls(proto, () => at);
  assert.equal(proto.ask(300), 600); proto.ask(200); proto.quick(); assert.throws(() => proto.fail(), /lost/);
  assert.deepEqual(c.take(3), [['ask', 500]]); assert.deepEqual(c.take(3), []); assert.deepEqual(c.whole(3), [['ask', 500]]);
}
{ // WebGPU spreads its calls over several kinds of object.
  let at = 0;
  const device = { createShaderModule() { at += 90; } }, queue = { writeBuffer() { at += 200; } }, c = calls([device, queue], () => at);
  device.createShaderModule(); queue.writeBuffer(); assert.deepEqual(c.take(3), [['writeBuffer', 200], ['createShaderModule', 90]]);
}
assert.equal(builds({ info: {} }), '', 'the WebGL page has no such line');
assert.equal(builds({ unfinished: 4, shaders: { asked: 90, made: 85, busy: 21400, slowest: 1310, failed: 1 }, shelf: { stats: { taken: 60 } } }),
  'built 85 of 90 in 21.4, slowest 1.3, left 4, refused 1, from last visit 60');

const main = readFileSync('src/main.js', 'utf8'), page = readFileSync('index.html', 'utf8');
assert.match(main, /made: k => !!R\[k\]/);
assert.match(page, /\[\?&\]times=1\\b\/\.test\(location\.search\)\) import\(new URL\('app-ext\/start-times\.js'/, 'players without ?times=1 must not download it');
console.log('[PASS] the start shows how long each step takes, only when asked');
