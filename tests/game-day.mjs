// 31차 비평: 시계를 세 밤 넘겨도 날짜가 '2026-12-25'에 멈춰 같은 하루, 같은 요약이 되풀이되고 일하는 날이 오지 않았다.
//   public/lib/game-day.js의 게임 날짜 하나를 날짜 열쇠(달력, 요일, 일과, 연속 기록, 일기)가 함께 쓰는지 본다.
//   실제 시각은 2026-12-25 12:00 KST(금, 성탄절)로 고정한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const T0 = Date.UTC(2026, 11, 25, 3);
Date.now = () => T0;
globalThis.__game = {};
const GD = await import('../public/lib/game-day.js');
const { kstDate, isRestDay, lifeWeekday } = await import('../public/lib/kr-holidays.js');
const { kday } = await import('../public/lib/streak.js');
const { dayKey, planForDay } = await import('../public/npc/work-day.js');
const { today } = await import('../public/npc/npc-sim.js');

// 게임 시계가 없거나 예전 저장(gd 없음)이면 실제 날짜
assert.equal(GD.setGameDay(undefined), '2026-12-25', 'old save without a game day loads as the real date');
assert.equal(GD.gameDay(), '2026-12-25');
assert.equal(GD.savedKey(), null, 'nothing extra is saved while the game day is the real day');
assert.equal(kday(), '2026-12-25'); assert.equal(dayKey(), '2026-12-25');
assert.equal(GD.setGameDay('garbage'), '2026-12-25', 'a broken value falls back to the real date');
assert.equal(GD.setGameDay('2026-12-20'), '2026-12-25', 'the game date never lags the real calendar');

// 밤을 넘길 때마다 하루씩 (금 > 토 > 일 > 월)
const seen = [];
globalThis.dispatchEvent = e => seen.push(e.detail?.day);
globalThis.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };
const days = [GD.gameDay()];
for (let i = 0; i < 3; i++) days.push(GD.nextGameDay());
assert.deepEqual(days, ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']);
assert.deepEqual(seen, ['2026-12-26', '2026-12-27', '2026-12-28'], 'each new day is announced (life.js saves it in the body slot)');
assert.equal(GD.savedKey(), '2026-12-28');
assert.equal(GD.gameWeekday(), 1, 'Monday');
assert.equal(GD.dayLabel('2026-12-26', true), 'Sat, Dec 26');
assert.equal(GD.dayLabel('2026-12-26', false), '12월 26일 (토)');
// 날짜를 읽는 자리가 모두 같은 날을 본다 (달력, 연속 기록, 일과 날짜, 인구 모형의 날)
assert.equal(kstDate().key, '2026-12-28'); assert.equal(kday(), '2026-12-28'); assert.equal(dayKey(), '2026-12-28');
assert.equal(today(), today(Date.UTC(2026, 11, 28, 3)), 'census day number follows the game day');
assert.equal(kday(T0), '2026-12-25', 'an explicit real instant keeps its own date (welcome back after a real absence)');
assert.equal(new Date(GD.gameNow() + 9 * 36e5).toISOString().slice(11, 16), '12:00', 'gameNow keeps the time of day');
// 요일 규칙: 성탄절(금), 토, 일은 쉬는 날, 월요일은 일하는 날
const restBy = {};
for (const k of days) { GD.setGameDay(k, 1); restBy[k] = isRestDay(); }
assert.deepEqual(restBy, { '2026-12-25': true, '2026-12-26': true, '2026-12-27': true, '2026-12-28': false });
assert.equal(lifeWeekday(), 1);
// 일하는 시민의 일과: 쉬는 날에는 근무가 없고 월요일에는 있다 (깃든 몸의 newDay가 같은 식으로 고른다)
const J = f => JSON.parse(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const R = J('public/data/npc/routines.json'), C = J('public/data/npc/seoul-citizens.json').citizens;
let checked = 0;
for (const c0 of C) {
  const W = R.plans[c0.uuid], Rr = R.plansRest?.[c0.uuid];
  if (!W?.some(r => r[2] === 'work_focus') || !Rr || Rr.some(r => r[2] === 'work_focus') || c0.occupation === '어르신 일자리') continue;
  const c = { ...c0, planW: W, planR: Rr };
  GD.setGameDay('2026-12-27', 1);
  assert.ok(!planForDay(c, isRestDay(), dayKey()).some(r => r[2] === 'work_focus'), c.uuid + ': no work on Sunday');
  GD.setGameDay('2026-12-28', 1);
  const mon = planForDay(c, isRestDay(), dayKey());
  if (mon === W) assert.ok(mon.some(r => r[2] === 'work_focus'), c.uuid + ': work on Monday');
  if (++checked >= 20) break;
}
assert.ok(checked >= 10, 'working citizens checked ' + checked);
// 함께하기(실제 시각)에서는 실제 날짜
GD.setGameDay('2026-12-28', 1); globalThis.__game.online = { hour: 12 };
assert.equal(GD.gameDay(), '2026-12-25'); assert.equal(kday(), '2026-12-25');
delete globalThis.__game.online;
// 실제 날짜가 게임 날짜를 따라잡으면 실제 날짜
Date.now = () => T0 + 5 * 864e5;
assert.equal(GD.gameDay(), '2026-12-30');
Date.now = () => T0;

// 날짜 열쇠를 쓰던 자리가 이제 실제 날짜를 직접 읽지 않는다
const src = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const REAL = /Date\.now\(\) \+ 9 \* 36e5\)\.toISOString\(\)\.slice\(0, 10\)/;
for (const f of ['public/life/life.js', 'public/god/night.js', 'public/god/visit.js', 'public/god/heart.js', 'public/god/ripple.js', 'public/god/sighting.js']) assert.doesNotMatch(src(f), REAL, f + ' still keys days by the real date');
assert.match(src('public/life/life.js'), /setGameDay\(sv\.gd\)/, 'life.js loads the body game day');
assert.match(src('public/life/life.js'), /const g = savedKey\(\); if \(g\) sv\.gd = g; else delete sv\.gd;/, 'life.js saves the game day per body (old shape when equal to the real day)');
const ui = src('public/npc/npc-ui.js');
assert.match(ui, /dayTurn\(life\)\) \{ newDay\(life\); dayEnd\(life\); \}/, 'the possessed clock passing midnight advances the game day');
assert.match(ui, /n\.plan = planForDay\(n, isRestDay\(\), k\)/, 'the body plan is chosen again for the new day');
assert.match(ui, /restoreCensus\(n\.uuid, \{ u: n\.uuid, cell: l\.cell/, 'census bodies read their plan for the new day');
assert.match(ui, /setGameDay\(ldJ\(LIFE_KEY, \{\}\)\?\.gd\)/, 'switching bodies loads that body game day');
assert.match(ui, /onToast\?\.\(distinct\(pre \+ \(m\.won/, 'the skip summary never repeats word for word');
assert.match(src('public/phone/phone.js'), /new Date\(GD\?\.gameNow\?\.\(\) \?\? Date\.now\(\)\)\.toLocaleDateString/, 'phone home date shows the game date');
assert.match(src('public/god/day.js'), /kday\(seen\) < kday\(Date\.now\(\)\)/, 'welcome back still uses the real date');
console.log('game-day ok', { checked });
