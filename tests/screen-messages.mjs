// 화면 메시지 거르기와 접히는 카드(public/ui/messages.js): 받는 정도마다 보일 것, 경찰과 부상은 늘 보임, 되풀이와 1분 한도, 지난 메시지, 3초 뒤 접힘.
// Message levels, the repeat and per-minute limits, the list of past messages and cards that fold after 3 s.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMessages, folding, kindOf, steady, readMs, KEY, BUDGET, REPEAT, LEVELS, tuckIcon } from '../public/ui/messages.js';
import { readLevel, sceneLevel } from '../public/journey/toast-level.js';

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
let t = 1e6; const now = () => t, make = level => { const s = mem(); if (level) s.setItem(KEY, level); return createMessages({ store: s, now }); };

// 경찰, 테이저, 특공대, 정지 명령, 사고, 폭발: 글 원본에서 뽑아 어느 정도에서도 보인다
const life = JSON.parse(fs.readFileSync('data/shaders/traffic-meta/index.json', 'utf8')).toast ?? {};
const vital = ['wanted', 'busted', 'heli', 'block', 'foot', 'swat', 'swatFoot', 'stopCall1', 'stopCall2', 'stopCall3', 'stopRefused', 'tased', 'taserWarn', 'copStop', 'baton', 'swatHit', 'smoke', 'fire', 'boom'].map(k => life[k]);
assert.ok(vital.every(Boolean), 'police and vehicle lines found');
vital.push('💥 접촉사고가 났어요. 차를 세우면 상대 운전자와 처리할 수 있어요', '😵 차에 치였습니다!', '⛽ 연료가 떨어졌어요.', '🛞 연석에 부딪혀 타이어가 터졌어요.', '🚑 구급대원이 응급처치를 하고 있습니다', '🔌 함께하기 연결이 끊겼어요.');
for (const level of LEVELS) { const M = make(level); for (const m of vital) for (let i = 0; i < 2; i++) assert.ok(M.gate(m), `${level}: ${m}`); assert.ok(M.gate('🚕 택시가 도착했어요', 'must')); assert.ok(M.gate('📻 라디오', undefined, true), '누른 일의 답'); assert.ok(M.gate('🦾 변신!', true)); }

// 정도마다
const news = '📰 강남대로 정체', mood = '😣 기분이 지쳤어요', step = '🛵 픽업 완료! 역삼동에 배달하세요', pay = '🛵 배달 완료! ₩4,000 + 40 XP', fail = '가게 정보를 불러오지 못했어요. 다시 시도해 주세요.';
const seen = level => { const M = make(level); return [M.gate(news), M.gate(mood, 'tip'), M.gate(step), M.gate(pay), M.gate(fail)]; };
assert.deepEqual(seen('all'), [true, true, true, true, true]); assert.deepEqual(seen(), [false, false, true, true, true]); assert.deepEqual(seen('min'), [false, false, false, false, true]);
assert.equal(make('garbage').level, 'normal');
assert.equal(kindOf('⚡ 졸려요', 'info'), 'info');

// 보통: 숫자만 다른 같은 말은 한 번, 1분 한도, 지난 메시지에는 모두
{ const M = make(); assert.ok(M.gate('🚏 1번 정류장')); t += 6e4; assert.ok(!M.gate('🚏 2번 정류장')); t += REPEAT; assert.ok(M.gate('🚏 3번 정류장')); t += 7e4;
  const n = ['가', '나', '다', '라', '마', '바'].map(c => M.gate('🧺 ' + c)).filter(Boolean).length; assert.equal(n, BUDGET); assert.ok(M.gate(vital[0]), '한도와 상관없이'); t += 61e3; assert.ok(M.gate('🧺 사'));
  assert.equal(M.log[0].msg, '🧺 사'); assert.ok(M.log.some(q => q.msg === '🧺 바' && !q.shown)); for (let i = 0; i < 90; i++) M.gate('📰 ' + 'ㄱ'.repeat(i + 1)); assert.equal(M.log.length, 40); }

// 저장, 전국 여정이 따라간다
{ const s = mem(), M = createMessages({ store: s, now }); s.setItem('koreaJourneyToasts', 'all'); assert.ok(M.setLevel('min')); assert.equal(s.getItem(KEY), 'min'); assert.equal(s.getItem('koreaJourneyToasts'), null); assert.ok(!M.setLevel('loud'));
  globalThis.__koopMsg = M; assert.equal(readLevel(s), 'off'); M.setLevel('normal'); assert.equal(readLevel(s), 'quiet'); s.setItem('koreaJourneyToasts', 'all'); assert.equal(readLevel(s), 'all'); delete globalThis.__koopMsg; }

// 접힘: 3초 뒤, 남은 거리만 바뀌면 그대로, 글이 바뀌면 다시 펼침, 누르면 8초
{ const f = folding(), ride = d => `경찰서로 연행 중서울종로경찰서, ${d} 남음건너뛰기`; let c = 0; assert.ok(readMs(ride('900m')) === 3000 && readMs('가'.repeat(200)) === 6000);
  assert.equal(f.see(true, ride('1.2km'), c), 'open'); assert.equal(f.see(true, ride('990m'), c = 2900), 'open'); assert.equal(f.see(true, ride('980m'), c = 3100), 'tucked'); assert.equal(f.see(true, ride('40m'), c = 9e4), 'tucked');
  f.touch(c); assert.equal(f.see(true, ride('30m'), c += 7000), 'open'); assert.equal(f.see(true, ride('20m'), c += 1100), 'tucked');
  assert.equal(f.see(true, '경찰서에 도착했습니다', c), 'open'); assert.equal(f.see(false, '', c), ''); assert.equal(f.see(true, '경찰서에 도착했습니다', c += 9e4), 'open');
  assert.notEqual(steady('143번 버스 문이 열렸어요'), steady('150번 버스 문이 열렸어요')); assert.equal(steady('30초 뒤에 풀려납니다'), steady('9초 뒤에 풀려납니다')); }

// 놀이 칸: 만진 뒤 글이 움직이는 동안은 접지 않는다
{ const f = folding(true); let c = 0; f.see(true, '연 1 m', c); assert.equal(f.see(true, '연 1 m', c = 4000), 'tucked'); f.touch(c); for (let i = 0; i < 40; i++) assert.equal(f.see(true, `연 ${i} m`, c += 1000), 'open'); assert.equal(f.see(true, '연 39 m', c += 8100), 'tucked'); }

// 답을 기다리는 카드는 접히지 않는다
{ const el = () => { const e = { dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, append() {}, set innerHTML(v) {}, q: {}, querySelector(s) { return this.q[s] ||= el(); } }; return e; }, made = [];
  globalThis.document = { createElement: () => { const e = el(); made.push(e); return e; }, head: { append() {} }, body: { append() {}, classList: { toggle() {} } } }; globalThis.addEventListener = () => {};
  const { card } = await import('../public/life/carried.js'), run = () => {}; card.show({ title: '유치장', onPress: run }); const box = made.find(e => e.id === 'carried'), fold = () => !!box.dataset.fold;
  assert.ok(fold(), '건너뛰기'); card.show({ title: '택시가 기다리고 있어요', button: '뒷문 열고 타기', onPress: run }); assert.ok(!fold()); card.show({ title: '출동', onPress: run, alt: { button: '넘기기', run } }); assert.ok(!fold(), '둘 가운데 고르기'); card.show({ title: '체포되었습니다' }); assert.ok(fold(), '알려 주기만 하는 글'); }
// 도시 첫 도착 장면: 보통에서도 보이고, 최소이거나 여정에서 따로 줄였으면 쉰다
{ const s = mem(), M = globalThis.__koopMsg = createMessages({ store: s, now }); assert.equal(sceneLevel(s), 'all'); M.setLevel('min'); assert.equal(sceneLevel(s), 'off'); M.setLevel('normal'); s.setItem('koreaJourneyToasts', 'quiet'); assert.equal(sceneLevel(s), 'quiet'); delete globalThis.__koopMsg; }

// 접힌 단추마다 제 그림이 있고, 이모지는 쓰지 않는다
{ const src = fs.readFileSync(new URL('../public/ui/messages.js', import.meta.url), 'utf8'), keys = ['ride', 'info', 'bus', ...[...src.match(/const FOLDS = \[([^\]]+)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1])];
  assert.equal(new Set(keys.map(tuckIcon)).size, keys.length); for (const k of keys) assert.ok(!/\p{Extended_Pictographic}/u.test(decodeURIComponent(tuckIcon(k)))); }
console.log('screen-messages ok');
