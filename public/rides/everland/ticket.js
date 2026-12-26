// The day ticket: one for both parks (they sell two).
import { fare } from './hours.js';
const KEY = 'seoulworld-rpg:everland-pass', day = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);

export function createTicket({ g, say, hour, people }) {
  let pass = null; try { pass = localStorage.getItem(KEY); } catch {}
  const has = () => pass === day(), price = () => fare(+(people()?.life?.n?.age ?? 30), hour());
  async function buy() {
    if (has()) return; const n = price(), q = await g()?.ensureQuests?.().catch(() => null);
    if (q?.addWon && ((q.stats?.().won ?? 0) < n || q.addWon(-n) === false)) say('지갑에 {n}원이 없어서, 오늘은 신의 권능으로 그냥 들어왔어요.', { n: n.toLocaleString() });
    else say('종합이용권을 {n}원에 샀어요. 오늘 하루 모든 놀이기구를 탈 수 있어요.', { n: n.toLocaleString() });
    pass = day(); try { localStorage.setItem(KEY, pass); } catch {}
  }

  return { has, price, buy };
}
