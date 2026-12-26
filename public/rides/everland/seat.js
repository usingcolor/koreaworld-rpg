// Getting on, the ride itself and getting off. The player holds a seat of the ride (st.seat) and sees through the rider's eyes (st.airView).
import { SIT } from '../visitors.js';
const { hypot, sin, cos, atan2, PI, min, max, ceil, abs } = Math;
const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'], EYE = .72; // the rider's eyes above the seat (estimate)

/** @param host { THREE, g, say, park, gateOf, ticket, riders, now(kind), start(kind): a run by the player's own power, pose(kind), seat(kind, i) -> { p, q } } */
export function createSeat({ THREE, g, say, park, gateOf, ticket, riders, now, start, pose, seat }) {
  let ride = null, told = 0;
  const look = new THREE.Vector3(), eye = new THREE.Vector3(), face = new THREE.Vector3(), U = new THREE.Vector3();
  function leave(note) {
    const r = ride; if (!r) return; ride = null; const G = g(), st = G.st, who = G.getPerson?.();
    if (st.seat === r.ctl) st.seat = null; if (st.airView === r.view) st.airView = null; if (who) who.visible = st.mode !== 'drive'; st.camPitch = max(-.6, min(.5, st.camPitch)); if (r.dist) st.camDist = r.dist;
    if (st.mode === 'walk') { st.pos.set(...r.from); st.vy = 0; st.onGround = true; st.yaw = r.back; }
    if (note) say(note);
  }
  async function board(kind) {
    const G = g(), st = G.st, free = () => !ride && !st.seat && st.mode === 'walk'; if (!free()) return; if (!ticket.has()) await ticket.buy(); if (!free()) return;
    let s = now(kind); if (s.shut) { start(kind); s = now(kind); } if (s.on) return say('운행 중이에요. {n}초 뒤에 탈 수 있어요.', { n: ceil(s.left) });
    pose(kind); let i = 0, best = 1e9; // in a train the first free row, for the view; elsewhere the nearest seat
     park.seats[kind].forEach((_, k) => { if (riders.taken(kind, k)) return; const { p } = seat(kind, k), d = park.isWay(kind) ? k : hypot(p.x - st.pos.x, p.z - st.pos.z); if (d < best) { best = d; i = k; } });
    const at = gateOf[kind], r = ride = { kind, i, inside: true, went: false, from: [st.pos.x, st.pos.y, st.pos.z], back: atan2(st.pos.x - at.x, st.pos.z - at.z), yaw: null, dist: st.camDist, q: new THREE.Quaternion(), p: new THREE.Vector3() };
    r.view = { model: null, inside: true, act: () => true, step() {}, next() { r.inside = r.view.inside = !r.inside; st.camDist = r.inside ? r.dist : max(r.dist, 9); }, dispose: () => leave(), apply(cam, tgt) {
      if (ride !== r || !r.inside) return; const a = st.camYaw - r.yaw, cp = cos(st.camPitch);
      eye.set(0, EYE, .12).applyQuaternion(r.q).add(r.p); look.set(-sin(a) * cp, -sin(st.camPitch), -cos(a) * cp).applyQuaternion(r.q); cam.position.copy(eye); tgt.copy(eye).addScaledVector(look, 10); cam.up.set(0, 1, 0).applyQuaternion(r.q);
    } };
    st.camPitch = .1;
    r.ctl = () => {
      if (ride !== r) return false; if (st.mode !== 'walk') { leave(); return false; }
      const s = now(kind); if (s.on) r.went = true;
      if (!s.on && (r.went || MOVE.some(k => G.keys.has(k)))) { leave(r.went ? '도착했어요. 한 번 더 탈까요?' : null); if (r.went) dispatchEvent(new CustomEvent('koop:act', { detail: { fx: 'fun', icon: '🎢' } })); return false; }
      step(st); return true;
    };
    r.ctl.focusY = 1.15; r.ctl.doing = { sit: SIT }; st.seat = r.ctl; st.airView = r.view; step(st); st.camYaw = r.yaw + PI;
    say(told++ ? '{n}초 뒤에 출발해요.' : '{n}초 뒤에 출발해요. C 키로 밖에서 볼 수 있고, 출발 전에 움직이면 내려요.', { n: max(1, ceil(s.left)) });
  }
  function step(st) {
    const r = ride, G = g(); pose(); const { p, q } = seat(r.kind, r.i); r.q.copy(q); r.p.copy(p);
    face.set(0, 0, 1).applyQuaternion(r.q); U.set(0, 1, 0).applyQuaternion(r.q); const yaw = r.yaw != null && (abs(face.y) > .9 || U.y < .1) ? r.yaw : atan2(face.x, face.z); // upside down the heading of before holds
    if (r.yaw != null && r.inside) st.camYaw += atan2(sin(yaw - r.yaw), cos(yaw - r.yaw)); r.yaw = yaw;
    U.multiplyScalar(-SIT); st.pos.copy(r.p).add(U); st.yaw = yaw; st.vy = 0; st.onGround = true; G.velVec?.set(0, 0, 0);
    const who = G.getPerson?.(), av = typeof G.avatar === 'function' ? G.avatar() : G.avatar; if (who) { who.position.copy(st.pos); who.quaternion.copy(r.q); who.visible = !r.inside; } av?.sit?.(SIT);
  }

  return { board, leave, get ride() { return ride; } };
}
