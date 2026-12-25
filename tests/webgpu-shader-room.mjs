// Shaders stay within the 8,192 bytes that WebGPU gives their variables, and mean the same afterwards (src/webgpu/lean-wgsl.js).
// Runs without a browser. tests/webgpu-parity.mjs draws with these shaders and compares the pixels.
import assert from 'node:assert/strict';
import { leanShader, leanShaders, privateBytes, sizeOf, watchShaders } from '../src/webgpu/lean-wgsl.js';

assert.deepEqual(['f32', 'vec2<f32>', 'vec3<f32>', 'mat4x4<f32>', 'array< vec4<f32>, 10 >'].map(sizeOf), [4, 8, 16, 64, 160]);

const declare = names => names.map(n => `var<private> ${n} : f32;`).join('\n');
const shader = (names, body, codes = '') => `// vars\n${declare(names)}\n\n// codes\n${codes}\n@fragment\nfn main( @location( 0 ) p : f32 ) -> OutputStruct {\n\n${body}\n\treturn output;\n\n}\n`;
const kept = code => [...leanShader(code).matchAll(/var<private> (\w+) :/g)].map(m => m[1]).join(' ');

const body = `	once = ( p * 2.0 );
	twice = 1.0;
	twice = ( twice + once );

	if ( ( once > 0.5 ) ) {

		inner = once;
		either = ( inner * 2.0 );
		leaks = 3.0;

	} else {

		either = 0.0;

	}

	added = 1.0;
	added += 2.0;
	lane = 0.0;
	lane.x = 2.0;
	same = ( p * 3.0 );
	test = select( 0.0, 1.0, ( same == once ) );

	for ( var i = 0; i < 4; i ++ ) {

		sum = ( last + 1.0 );
		last = sum;
		step1 = ( sum * 2.0 );
		output.color = step1;

	}

	output.color = ( leaks + either + shared1 + test );
	shared1 = 1.0;
`;
const names = ['once', 'twice', 'inner', 'either', 'leaks', 'added', 'lane', 'same', 'test', 'sum', 'last', 'step1', 'shared1', 'helper', 'local', 'unused'];
const code = shader(names, body + '	helper = 1.0;\n	local = 1.0;\n', 'fn f( a : f32 ) -> f32 {\n\tvar local : f32;\n\tlocal = a;\n\treturn local + helper;\n}\n');
// Changed later, set in two branches, read outside of its block, read before it is set, or shared with a function: still a variable.
assert.equal(kept(code), 'twice either leaks added lane last shared1 helper');
const lean = leanShader(code);
assert.ok(lean.includes('let once : f32 = ( p * 2.0 );') && lean.includes('\t\tlet inner : f32 = once;') && lean.includes('let local : f32 = 1.0;'));
assert.ok(lean.includes('var local : f32;\n\tlocal = a;'), 'a variable of a function was touched');
assert.equal(leanShader('@compute @workgroup_size(1) fn main() {}'), '@compute @workgroup_size(1) fn main() {}');

// The ground had about this many. It has to fit, and Three must find its own text again afterwards.
{
  const many = Array.from({ length: 2400 }, (_, i) => 'v' + i), big = shader(many, many.map((n, i) => `\t${n} = ${i ? `( ${many[i - 1]} + 1.0 )` : 'p'};`).join('\n'));
  assert.ok(privateBytes(big) > 9000);
  let sent = ''; const backend = { createProgram(p) { sent = p.code; } }, program = { code: big, name: 'ground' };
  leanShaders(backend); backend.createProgram(program);
  assert.equal(program.code, big); assert.equal(privateBytes(sent), 0); assert.equal(globalThis.__koopRoom.bytes, 0);
}
// A refused shader is told once, and one that works never.
{
  const data = new Map(), get = o => data.get(o) || data.set(o, {}).get(o), told = [], list = [];
  const backend = { get, createRenderPipeline(o, promises) { promises.push(Promise.resolve().then(() => { if (o.bad) get(o.pipeline).error = true; })); } };
  const stats = watchShaders(backend, name => told.push(name));
  for (const [name, bad] of [['car', false], ['ground', true], ['wall', true]]) backend.createRenderPipeline({ bad, pipeline: { name }, material: { name } }, list);
  await Promise.all(list); await new Promise(r => setTimeout(r));
  assert.deepEqual([told, stats.failed, stats.asked], [['ground'], 2, 3]);
}
console.log('webgpu shader room: ok');
