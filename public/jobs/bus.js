// 버스 기사 근무(번들 밖, jobs/duty.js가 부른다): 실제 노선의 정류장을 차례로 돌며 손님을 태우고 내려 준다.
// 정류장의 자리와 차례는 교통이 쓰는 실제 노선 자료(traffic-ext/bus-service.js)에서 온다. 노선 자료가 없는 곳에서는 가까운 정류소를 이어 돈다(추정).
// 기다리는 사람 수, 타고 내리는 시간, 보수는 놀이를 위한 추정이다. 손님은 차 안에 따로 보이지 않는다(단순화).
import { createCrew } from '../traffic-ext/emergency-crew.js';
import { citizenWear } from '../npc/citizen-double.js';
import { crew as uniform } from './wear.js';
import { rng } from './roles.js';

const { sin, cos, hypot, max, abs } = Math, G = () => globalThis.__game;
export const RUN = 5, REACH = 17, SLOW = .6, PAY = 18000, FAR = 1800; // 한 번 운행의 정류장 수, 서야 하는 거리(m), 멈춘 속도(m/s), 보수(추정), 다음 정류장까지의 가장 먼 거리(m)
/** 노선 하나에서 여기부터 이어서 설 정류장들. stops [{ name, x, z, i }] */
export function nextStops(stops, x, z, n = RUN) {
  const S = [...stops].sort((a, b) => a.i - b.i); let k = -1, d = Infinity; S.forEach((s, i) => { const q = hypot(s.x - x, s.z - z); if (q < d) { d = q; k = i; } });
  if (k < 0) return null; const out = [S[k]];
  for (let i = k + 1; i < S.length && out.length < n; i++) { const a = out.at(-1), b = S[i]; if (b.i !== S[i - 1].i + 1 || hypot(a.x - b.x, a.z - b.z) > FAR) break; if (b.name !== a.name && hypot(a.x - b.x, a.z - b.z) > 60) out.push(b); }
  return { d, list: out };
}

export function create(c, D) {
  const { st } = c, crew = createCrew(c), leavers = []; let L = null, told = '', serial = 0, look = 0, first = true;
  const bus = () => st.mode === 'drive' && G()?.fleet?.currentId === 'shuttle' ? st.car : null, at = () => D.me();
  function routes() {
    const out = []; for (const r of c.routes?.() || []) {
      const S = r.r?.stops || (r.seq || []).filter(e => e.stopS > 0 && e.sn).map((e, i) => { const o = [0, 0, 0, 0]; c.sample(e, [e.stopS], o); return { name: e.sn, x: o[0], z: o[1], i }; });
      if (S.length > 2) out.push({ no: r.showNo ?? (r.est ? '' : r.no) ?? '', name: r.showName || r.name || '', key: `${r.id ?? r.no}|${r.name}`, S });
    }
    return out;
  }
  function plan(after = null, skip = '') { // after: 막 마친 노선의 마지막 정류장. 이어서 돈다. skip: 다른 노선을 고를 때 빼는 노선
    const p = after || at(), all = []; for (const r of routes()) { const q = nextStops(r.S, p.x, p.z); if (q && q.list.length >= 3 && q.d < 900) all.push({ ...r, ...q, w: q.d + (after?.key === r.key ? -1e4 : 0) + (skip === r.key ? 1e4 : 0) + 40 * ((r.key.length * 7 + serial * 13) % 5) }); }
    all.sort((a, b) => a.w - b.w); let r = all[0];
    if (!r) { const S = (G()?.traffic?.graph?.busStops || []).filter(s => hypot(s.x - p.x, s.z - p.z) < 6000), list = []; let q = p; while (list.length < RUN && S.length) { S.sort((a, b) => hypot(a.x - q.x, a.z - q.z) - hypot(b.x - q.x, b.z - q.z)); q = S.shift(); list.push(q); } if (list.length > 1) r = { no: '', name: '', key: '', list }; }
    if (!r) return null; let list = r.list; if (after && list.length > 3 && hypot(list[0].x - after.x, list[0].z - after.z) < 60) list = list.slice(1);
    return { key: r.key, no: r.no, name: r.name, list, k: 0, got: 0, miss: 0, on: 0, t: 0, near: Infinity, pass: null, roll: rng(`bus${++serial}|${r.key}`) };
  }
  const title = () => L.no ? `${L.no}번 ${L.name}` : L.name || '버스 운행';
  // 정류장에 서서 기다리는 사람들
  function waiting(s) {
    const n = 1 + (L.roll() * 3 | 0), r = G()?.streamer?.nearestRoad?.(s.x, s.z, 60), tx = r?.dx ?? 1, tz = r?.dz ?? 0, side = r && (s.x - r.x) * -tz + (s.z - r.z) * tx < 0 ? -1 : 1, edge = r ? max(hypot(s.x - r.x, s.z - r.z), (r.w || 8) / 2 + 1.1) : 0;
    const X = r ? r.x - tz * side * edge : s.x, Z = r ? r.z + tx * side * edge : s.z;
    return Array.from({ length: n }, (_, i) => { const id = `bus-rider-${serial}-${L.k}-${i}`, x = X + tx * (i - 1) * 1.1, z = Z + tz * (i - 1) * 1.1; return crew.add({ id, dress: citizenWear(id), x, z, y: c.surf(x, z, c.ground(x, z) + 1.5), yaw: Math.atan2(r ? r.x - x : 0, r ? r.z - z : 1), color: 0x5a6675 }); });
  }
  const door = (C, f) => { const s = sin(C.yaw), k = cos(C.yaw); return [C.pos.x - s * f + k * 1.75, C.pos.z - k * f - s * 1.75]; }; // f: 앞으로 m, 오른쪽 문 곁
  const clear = () => { for (const m of L?.pass || []) m.remove(); if (L) L.pass = null; };
  function leave(C, s) { for (let i = 0, n = Math.min(L.on, L.roll() * 3 | 0); i < n; i++) { const [x, z] = door(C, -.5 - i * .7), id = `bus-off-${serial}-${L.k}-${i}`, m = crew.add({ id, dress: citizenWear(id), x, z, y: c.surf(x, z, C.pos.y + 1), yaw: C.yaw, color: 0x5a6675 }), a = L.roll() * 6.28; m.go(s.x + sin(a) * 14, s.z + cos(a) * 14, { speed: 1.35 }); leavers.push({ m, t: 0 }); L.on--; } }
  function next(stopped) {
    clear(); if (stopped) L.got++; else { L.miss++; D.say('정류장을 그냥 지나쳤습니다'); } L.k++; L.t = 0; L.near = Infinity; L.open = false;
    if (L.k < L.list.length) return;
    const last = { ...L.list.at(-1), key: L.key }; settle(); L = plan(last);
  }
  function settle() { // 다닌 정류장만큼 받는다
    const n = L.list.length, got = L.got, r = title(); clear(); L = null;
    if (got) D.done({ base: Math.round(PAY * got / RUN / 100) * 100, xp: 40 * got, tip: got === n ? 3000 : 0, text: `🚌 ${r} 정류장 ${got}곳 운행` }); else D.lost('');
  }
  function other() { if (!L) return; const { key } = L; settle(); L = plan(null, key); } // 너무 멀거나 가기 싫은 노선은 바꾼다
  function rest() {
    if (!L) return { name: '버스 기사', line: first ? '노선을 받고 있습니다' : '근처에 도는 노선이 없습니다' };
    const s = L.list[L.k]; return { name: `${L.k + 1}/${L.list.length} ${s.name}`, line: !bus() ? '버스에 타세요' : L.open ? '손님이 타고 있습니다. 그대로 기다리세요' : `${title()}, 손님 ${L.on}명`, x: s.x, z: s.z, acts: L.open ? [] : [['other', '다른 노선', other]] };
  }
  return {
    wear: uniform({ shirt: '#b9c7d6', vest: '#22324a' }), crew, rest, get run() { return L; },
    start() { L = null; look = 0; },
    step(dt) {
      if (!L) { if ((look -= dt) <= 0) { look = 2; L = plan(); if (L || serial > 3) first = false; } }
      const m = rest(), s = [m.name, m.line, m.x | 0, m.z | 0, m.acts?.length].join('|'); if (s !== told) { told = s; D.show(m); }
    },
    frame(dt, now, addOb) {
      if (!dt) return; for (const l of [...leavers]) if ((l.t += dt) > 30 || l.t > 9 && hypot(l.m.x - at().x, l.m.z - at().z) > 40) { l.m.remove(); leavers.splice(leavers.indexOf(l), 1); }
      if (L) {
        const s = L.list[L.k], C = bus(), p = at(), d = hypot(p.x - s.x, p.z - s.z); L.near = Math.min(L.near, d);
        if (!L.pass && d < 130) L.pass = waiting(s);
        if (C && d < REACH && abs(C.speed) < SLOW) {
          if (!L.open) { L.open = true; L.t = 0; globalThis.__koopSfx?.cue?.('door_open', .45, p.x, p.z); leave(C, s); }
          L.t += dt; for (const m of [...L.pass || []]) if (m.ready && m.go(...door(C, 3.7), { speed: 1.5, near: .7 })) { m.remove(); L.pass.splice(L.pass.indexOf(m), 1); L.on++; }
          if (L.t > 3 && !L.pass?.length || L.t > 14) { L.on += L.pass?.length || 0; globalThis.__koopSfx?.cue?.('door_close', .45, p.x, p.z); next(true); }
        } else if (L.open) { L.open = false; for (const m of L.pass || []) m.stop(); D.say('손님이 아직 타는 중입니다. 다시 세워 주세요'); }
        else if (L.near < 40 && d > 140) next(false);
      }
      crew.frame(dt, addOb);
    },
    stop() { clear(); L = null; leavers.length = 0; crew.dispose(); },
  };
}
