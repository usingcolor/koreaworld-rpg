// 화면 메시지를 한곳에서 거른다 (번들 밖 모듈, src/main.js가 시작할 때 받는다). 알림 줄(#toast)로 가는 글은 모두 gate()를 지난다.
//   받는 정도(설정, 알림):  all 모두 | normal 보통(기본) | min 최소
//   글의 종류:  answer 방금 누른 일의 답 | must 경찰, 부상, 사고, 연료처럼 놓치면 안 되는 것 | info 하던 일의 진행 | reward 보상 | tip 소식, 혼잣말, 구경거리
//     all     모두 보인다
//     normal  tip은 지난 메시지로만. info와 reward는 1분에 BUDGET개까지, 같은 말(숫자만 다른 것 포함)은 REPEAT 동안 한 번
//     min     answer와 must만
//   화면에 띄우지 않은 글도 지난 메시지(설정)에 남는다. 물음, 카드, 경찰의 정지 명령과 붙잡힘(#subdue), 쓰러짐(#health)은 여기서 숨기지 않는다.
// 오래 떠 있는 안내 카드는 3초 뒤 제자리에서 작은 단추로 접힌다. 누르거나 글이 바뀌면 다시 펼쳐지고, 만지는 동안은 접히지 않는다.
//
//   toast(msg, 'must' | 'tip')   the caller may name the kind when the leading emoji does not tell it.   toast(msg, true): an answer
//   <card>.dataset.fold = 1      #carried and #bus-bar say themselves when they may fold: never while they ask for something
//
// Every line for the message slot passes gate(). Whatever a level holds back is kept in the list of past messages, and long-standing cards fold into a button.
export const LEVELS = ['all', 'normal', 'min'], KEY = 'koopMessages', BUDGET = 4, REPEAT = 6e5, KEEP = 40, FOLD = 3000, OPEN = 8000;
const MUST = /^(🚨|👮|🚔|🛡|📢|⚡|🚑|🚒|🔥|💥|💨|🚁|🚧|⚠|🔌|😵|🏥|⛽|🔋|🛞|🧊|🚫|😡|⚖|💸)/u, TIP = /^(📰|💡|🌫|📻|🏄|👪)/u, REWARD = /XP|\d원|^(🎉|🏆|🗺|🎁|💰|🏅|🥇)/u;
// 접힌 단추의 그림. 다른 단추(ui/exploration.js의 draw)와 같은 24칸 흰 선으로만 그린다. 이모지는 혼자 색이 있어 쓰지 않는다
const DRAW = {
  ride: 'M5 5l7 7-7 7M12 5l7 7-7 7',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 8h.01',
  bus: 'M5 17V5q0-2 2-2h10q2 0 2 2v12q0 2-2 2H7q-2 0-2-2ZM5 7h14M5 13h14M8 16h1m6 0h1M7 19v2m10-2v2M2 9v3m20-3v3',
  skip: 'M20 6a3.5 2 0 1 1-7 0 3.5 2 0 1 1 7 0M13 8Q10 8 9 13 7 9 4 15M2 19q2.5-2 5 0t5 0 5 0 5 0',
  cat: 'M4 14V4l4 3.5q4-1.5 8 0L20 4v10q0 7-8 7t-8-7ZM9 13h.01M15 13h.01M10.5 16.5l1.5 1 1.5-1',
  errand: 'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10',
  jegi: 'M9 18h6v3H9ZM12 18V11M9.5 18 5 5q5 1 7 6 2-5 7-6l-4.5 13',
  yut: 'M4 3h3v18H4ZM10.5 3h3v18h-3ZM17 3h3v18h-3ZM4 8l3 2M10.5 13l3 2M17 8l3 2',
  kite: 'M12 2 5 10l7 8 7-8ZM12 2v16M5 10h14M12 18q3 2 0 4',
  fish: 'M3 12q6-8 13-1l5-4v10l-5-4Q9 20 3 12ZM7.5 11h.01',
  busk: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  picnic: 'M3 10h18l-2 11H5ZM6 10a6 6 0 0 1 12 0M9 14v4M15 14v4',
  snow: 'M15.5 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M17.5 16a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0M12 14h.01M12 18h.01M7 13 3 10M17 13l4-3',
  fire: 'M12 9V3M12 21v-6M9 12H3M21 12h-6M9.9 9.9 5.6 5.6M18.4 18.4l-4.3-4.3M9.9 14.1l-4.3 4.3M18.4 5.6l-4.3 4.3',
  stone: 'M15 5.5a3 2 0 1 1-6 0 3 2 0 1 1 6 0M17 11a5 2.6 0 1 1-10 0 5 2.6 0 1 1 10 0M20 18a8 3.3 0 1 1-16 0 8 3.3 0 1 1 16 0',
  puddle: 'M12 2Q8 7 8 10a4 4 0 0 0 8 0q0-3-4-8ZM20 18.5a8 2.8 0 1 1-16 0 8 2.8 0 1 1 16 0',
  bubble: 'M15 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0M21 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M19 5h.01M6.5 9q.5-2 2.5-2.5',
  plane: 'M21 3 3 10l6 3 2 7 3-5 4 3ZM21 3 9 13l5 2',
  top: 'M12 2v4M5 6h14q1 8-7 15Q4 14 5 6ZM5.5 11h13',
  pinwheel: 'M12 10V3l5 3.5ZM12 10h7l-3.5 5ZM12 10v7l-5-3.5ZM12 10H5l3.5-5ZM12 17v5',
  tuho: 'M8 10h8l-1 3q3 3 1 8H8q-2-5 1-8ZM12 10V2M9.5 10 7 3M14.5 10 17 3',
  meteor: 'M8 11l1.4 3 3.2.4-2.4 2.2.7 3.3L8 18.3 5.1 19.9l.7-3.3-2.4-2.2 3.2-.4ZM12.5 10.5 21 3M15.5 14 21 9.5M10 7l4.5-4',
  bell: 'M6 17v-7a6 6 0 0 1 12 0v7l2 2H4ZM10 22h4M12 4V2',
  boat: 'M2 14h20l-4 6H6ZM6 14l6-10 6 10M12 4v10',
  echo: 'M2 19 9 6l4 7 2-3 7 9Z',
};
export const tuckIcon = k => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${DRAW[k] || DRAW.info}"/></svg>`)}")`;
const FOLDS = ['skip', 'cat', 'errand', 'jegi', 'yut', 'kite', 'fish', 'busk', 'picnic', 'snow', 'fire', 'stone', 'puddle', 'bubble', 'plane', 'top', 'pinwheel', 'tuho', 'meteor', 'bell', 'boat', 'echo'];

export const kindOf = (msg, tag, answer) => answer || tag === true ? 'answer' : tag === 'must' || tag === 'tip' || tag === 'info' ? tag : MUST.test(msg) ? 'must' : TIP.test(msg) ? 'tip' : REWARD.test(msg) ? 'reward' : 'info';
/** 숫자만 바뀐 같은 말 */
export const same = s => String(s).replace(/\d[\d.,:]*/g, '#');
/** 카드의 글에서 남은 거리와 시간만 뺀 것: 이것이 바뀌면 다시 펼친다 */
export const steady = s => String(s).replace(/\d[\d.,:]*\s*(km|m|초|분|s|min)?(?![\d번])/g, '#').replace(/\s+/g, ' ').trim();
/** 읽을 시간: 3초, 긴 글은 14자에 1초, 6초까지 */
export const readMs = s => Math.min(6000, Math.max(FOLD, String(s).length / 14 * 1000));

export function createMessages({ store = globalThis.localStorage, now = () => performance.now(), onLevel = null } = {}) {
  let level = 'normal'; try { const v = store?.getItem(KEY); if (LEVELS.includes(v)) level = v; } catch {}
  const log = [], said = new Map(); let shown = [];
  const allow = (msg, kind) => {
    if (kind === 'answer' || kind === 'must' || level === 'all') return true;
    if (level === 'min') return kind === 'info' && !/^\p{Extended_Pictographic}/u.test(msg); // 그림 글자 없는 글은 대개 '저장하지 못했어요' 같은 실패 안내다
    if (kind === 'tip') return false;
    const t = now(), k = same(msg); if (t - (said.get(k) ?? -1e9) < REPEAT) return false;
    shown = shown.filter(x => t - x < 6e4); return shown.length < BUDGET;
  };
  return {
    log, allow,
    get level() { return level; },
    /** 전국 여정(journey/toast-level.js)의 정도. 여정 창에서 따로 고르면 그쪽이 먼저다 */
    get journey() { return level === 'all' ? 'all' : level === 'min' ? 'off' : 'quiet'; },
    setLevel(v) { if (!LEVELS.includes(v)) return false; level = v; try { store?.setItem(KEY, v); store?.removeItem?.('koreaJourneyToasts'); } catch {} onLevel?.(v); return true; },
    /** 알림 줄에 띄울까. 띄우지 않아도 지난 메시지에 남긴다 */
    gate(msg, tag, answer = false) {
      msg = String(msg); const kind = kindOf(msg, tag, answer), ok = allow(msg, kind), t = now(), k = same(msg);
      if (ok) { said.set(k, t); if (said.size > 200) said.delete(said.keys().next().value); if (kind === 'info' || kind === 'reward') shown.push(t); }
      if (kind !== 'answer' && !(log[0] && same(log[0].msg) === k)) { log.unshift({ msg, at: Date.now(), kind, shown: ok }); log.length = Math.min(log.length, KEEP); }
      return ok;
    },
  };
}

/** 카드 하나가 접히는 때. play: 놀이 칸(연, 낚시처럼 글이 줄곧 바뀌는 것)은 만진 뒤 글이 움직이는 동안 펼쳐 둔다. see()를 자주 불러 준다. 'open' | 'tucked' | '' (떠 있지 않음) */
export function folding(play = false) {
  let key = null, raw = '', until = 0, used = -1e9, tucked = false;
  return {
    get tucked() { return tucked; },
    see(on, text, t) {
      if (!on) { key = null; tucked = false; used = -1e9; return ''; }
      const k = steady(text);
      if (k !== key) { key = k; tucked = false; until = t + readMs(text); }
      if (raw !== text) { raw = text; if (play && t - used < 1500) { used = t; tucked = false; until = t + OPEN; } }
      if (!tucked && t > until) tucked = true;
      return tucked ? 'tucked' : 'open';
    },
    /** 펼치거나, 펼친 카드를 만졌다 */
    touch(t) { used = t; tucked = false; until = t + OPEN; }, press(t) { if (key != null) used = t; },
  };
}

const CSS = `.msg-tuck{box-sizing:border-box!important;display:grid;place-items:center!important;place-content:center!important;gap:0!important;width:44px!important;min-width:0!important;height:44px!important;min-height:0!important;max-width:none!important;padding:0!important;border-radius:50%!important;
border:1px solid #ffffff66!important;background:#07152668!important;box-shadow:inset 0 0 10px #fff1,0 2px 5px #09152644!important;color:#f6f9fd!important;font-size:0!important;cursor:pointer;pointer-events:auto!important;touch-action:manipulation}
.msg-tuck>*{display:none!important}.msg-tuck::before{content:'';width:23px;height:23px;background:#fff;-webkit-mask:var(--tuck) center/contain no-repeat;mask:var(--tuck) center/contain no-repeat}.msg-tuck:is(:hover,:active){background:rgb(10 17 28 / 88%)!important}
.msg-tuck:focus-visible{outline:2px solid #9ed0ff;outline-offset:2px}
body.ui-modal :is(.msg-tuck,#carried){display:none!important}
body.mb-touch:not(.mb-land) :is(#carried,#bus-bar).msg-tuck{left:16px!important;right:auto!important;transform:none!important}
body.msg-min :is(#nw-here,#gov-chip,#rail-card,#view-hint,#god-me-peek,#god-wake){display:none!important}`;

export function installMessages(D = document) {
  const mark = v => D.body.classList.toggle('msg-min', v === 'min');
  const M = createMessages({ onLevel: v => { mark(v); dispatchEvent(new CustomEvent('koop:messages', { detail: v })); } });
  D.head.append(Object.assign(D.createElement('style'), { textContent: CSS })); mark(M.level);
  const cards = [['carried', 'ride'], ['bus-bar', 'bus'], ...FOLDS.map(k => ['journey-' + k, k])].map(([id, icon]) => ({ id, icon, f: folding(id[0] === 'j'), el: null }));
  const word = s => globalThis.__i18n?.tr?.(s) ?? s;
  function paint(c, on) {
    const e = c.el; if (e.classList.contains('msg-tuck') === on) return;
    e.classList.toggle('msg-tuck', on);
    if (!on) { e.removeAttribute('tabindex'); e.removeAttribute('aria-label'); e.setAttribute('role', 'status'); return; }
    const text = e.textContent.trim(), skip = c.id !== 'carried' || [...e.querySelectorAll('button')].some(b => !b.hidden);
    e.dataset.tuck = skip ? c.icon : 'info'; e.style.setProperty('--tuck', tuckIcon(e.dataset.tuck));
    e.setAttribute('role', 'button'); e.tabIndex = 0; e.setAttribute('aria-label', `${word('안내 펼치기')}: ${e.querySelector('strong, b, span')?.textContent || text.slice(0, 40)}`);
  }
  // '주변 활동' 목록(ui/side-dock.js) 안의 놀이 칸은 목록이 이미 접어 두므로 여기서 접지 않는다
  const look = () => {
    const t = performance.now();
    for (const c of cards) {
      const e = c.el?.isConnected ? c.el : c.el = D.getElementById(c.id); if (!e) continue;
      const on = c.id[0] === 'j' ? e.classList.contains('on') && !e.closest('#ui-nearby') : !e.hidden && !!e.dataset.fold;
      paint(c, c.f.see(on, on ? e.textContent : '', t) === 'tucked');
    }
  };
  setInterval(look, 300);
  const owner = e => { const x = e.target.closest?.('#carried,#bus-bar,[id^="journey-"]'); return x && cards.find(c => c.el === x); };
  // 접힌 단추를 누르면 펼치기만 한다. 그 안의 단추(건너뛰기)는 펼친 뒤에 누른다
  let opened = false; // 펼친 손짓의 click이 막 나타난 건너뛰기 단추에 닿지 않게
  const press = e => {
    const same = e.type === 'click' && opened; opened = false;
    const c = owner(e); if (!c) return;
    const was = c.el.classList.contains('msg-tuck') || same; c.f.touch(performance.now());
    if (was && e.type === 'pointerdown') opened = true;
    if (was) { e.preventDefault(); e.stopImmediatePropagation(); if (e.type !== 'pointerdown') paint(c, false); }
  };
  addEventListener('pointerdown', press, true); addEventListener('click', press, true);
  addEventListener('keydown', e => {
    if ((e.code === 'Enter' || e.code === 'Space') && e.target.classList?.contains('msg-tuck')) return press(e);
    if (!e.repeat && e.shiftKey && /^Key[^WASD]/.test(e.code)) for (const c of cards) c.f.press(performance.now());
  }, true);
  return globalThis.__koopMsg = M;
}
